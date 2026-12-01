import type { TravelRouteResult } from './mapboxDirections';
import type { SimulationData, SimulationResult } from './territorySimulation';

type Position = [number, number];
export interface TerritorySeatRoute {
  managerKey: number; name: string; from: Position; to: Position; cacheKey: string;
}
export interface TerritorySeatRouteResult {
  data: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  failed: number; completed: number;
}
const validPosition = (value: number[]): value is Position => value.length === 2
  && value.every(Number.isFinite) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;

export function simulationSeatRouteCandidates(input: SimulationData, result: SimulationResult): TerritorySeatRoute[] {
  const seats = (simulated: boolean): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: input.managers.flatMap(manager => {
    const position = simulated ? result.seats[manager.key] : manager.seat;
    return position ? [{ type: 'Feature' as const, properties: { chave_supervisao: manager.key, name: manager.name,
      removed: result.removedManagerKeys.includes(manager.key) }, geometry: { type: 'Point' as const, coordinates: position } }] : [];
  }) });
  return territorySeatRouteCandidates(seats(false), seats(true), result.options.managerKeys);
}

/** Compare the frozen seat snapshots; agencies changing owner are a separate layer. */
export function territorySeatRouteCandidates(current: GeoJSON.FeatureCollection, proposed: GeoJSON.FeatureCollection,
  selectedKeys: readonly number[], focusKey?: number | null): TerritorySeatRoute[] {
  const visible = new Set(focusKey != null && selectedKeys.includes(focusKey) ? [focusKey] : selectedKeys);
  const destinations = new Map(proposed.features.filter(feature => feature.geometry.type === 'Point')
    .map(feature => [Number(feature.properties?.chave_supervisao), feature]));
  const candidates = new Map<number, TerritorySeatRoute>();
  for (const feature of current.features) {
    const key = Number(feature.properties?.chave_supervisao), next = destinations.get(key);
    if (!visible.has(key) || feature.properties?.removed || feature.geometry.type !== 'Point' || next?.geometry.type !== 'Point') continue;
    const from = feature.geometry.coordinates, to = next.geometry.coordinates;
    if (!validPosition(from) || !validPosition(to) || from[0] === to[0] && from[1] === to[1]) continue;
    candidates.set(key, { managerKey: key, name: String(feature.properties?.name ?? key), from, to,
      cacheKey: `territory-seat:driving:${from.join(',')};${to.join(',')}` });
  }
  return [...candidates.values()];
}

export async function loadTerritorySeatRoutes(candidates: readonly TerritorySeatRoute[],
  load: (key: string, coordinates: Position[]) => Promise<TravelRouteResult | null>,
  options: { signal?: AbortSignal; onProgress?: (result: TerritorySeatRouteResult) => void } = {}): Promise<TerritorySeatRouteResult> {
  const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  let cursor = 0, completed = 0, failed = 0;
  const snapshot = (): TerritorySeatRouteResult => ({ data: { type: 'FeatureCollection', features: [...features] }, failed, completed });
  const consume = async () => {
    while (!options.signal?.aborted && cursor < candidates.length) {
      const candidate = candidates[cursor++];
      let route: TravelRouteResult | null = null;
      try { route = await load(candidate.cacheKey, [candidate.from, candidate.to]); } catch { /* Report this route without discarding successful ones. */ }
      if (options.signal?.aborted) return;
      completed++;
      if (!route || !Number.isFinite(route.distanceMeters) || route.distanceMeters < 0
        || route.geometry.length < 2 || !route.geometry.every(validPosition)) failed++;
      else {
        const distanceKm = route.distanceMeters / 1000;
        features.push({ type: 'Feature', id: candidate.managerKey, properties: { chave_supervisao: candidate.managerKey,
          name: candidate.name, distanceKm, label: `${distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km` },
        geometry: { type: 'LineString', coordinates: route.geometry } });
      }
      options.onProgress?.(snapshot());
    }
  };
  // Bound Directions requests when many managers relocate; cancellation stops queued work.
  await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, consume));
  return snapshot();
}
