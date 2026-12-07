import type { TravelRouteResult } from './mapboxDirections';
import type { SimulationData, SimulationResult } from './territorySimulation';
import { straightLineKm } from './territorySimulationCoordinates.ts';

export type SeatDistanceSource = 'driving' | 'straight-line';

type Position = [number, number];
export interface TerritorySeatRoute {
  managerKey: number; name: string; from: Position; to: Position; cacheKey: string;
}
export interface TerritorySeatRouteResult {
  data: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  failed: number; completed: number; completedKeys: number[];
}
const validPosition = (value: number[]): value is Position => Array.isArray(value) && value.length === 2
  && value.every(Number.isFinite) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;

function seatRouteFeature(candidate: TerritorySeatRoute, route: TravelRouteResult | null = null): GeoJSON.Feature<GeoJSON.LineString> {
  const driving = route && Number.isFinite(route.distanceMeters) && route.distanceMeters > 0
    && Array.isArray(route.geometry) && route.geometry.length >= 2 && route.geometry.every(validPosition);
  const distanceKm = driving ? route.distanceMeters / 1000 : straightLineKm(candidate.from, candidate.to);
  const distanceSource: SeatDistanceSource = driving ? 'driving' : 'straight-line';
  return { type: 'Feature', id: candidate.managerKey, properties: { chave_supervisao: candidate.managerKey,
    name: candidate.name, distanceKm, distanceSource,
    label: `${distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km${driving ? '' : ' · linha reta'}` },
  geometry: { type: 'LineString', coordinates: driving ? route.geometry : [candidate.from, candidate.to] } };
}

/** Complete exports and snapshots even when a road lookup was not made or did not return a distance. */
export function withSeatRouteFallbacks(candidates: readonly TerritorySeatRoute[], routes?: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  const byKey = new Map((routes?.features ?? []).filter(feature => typeof feature.properties?.distanceKm === 'number'
    && Number.isFinite(feature.properties.distanceKm) && feature.properties.distanceKm >= 0)
    .map(feature => [Number(feature.properties!.chave_supervisao), feature]));
  return { type: 'FeatureCollection', features: [...byKey.values(), ...candidates.filter(candidate => !byKey.has(candidate.managerKey)).map(candidate => seatRouteFeature(candidate))] };
}

export function simulationSeatRouteCandidates(input: SimulationData, result: SimulationResult): TerritorySeatRoute[] {
  const seats = (simulated: boolean): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: input.managers.flatMap(manager => {
    const position = simulated ? result.seats[manager.key] : manager.seat;
    return position ? [{ type: 'Feature' as const, properties: { chave_supervisao: manager.key, name: manager.name,
      removed: result.removedManagerKeys.includes(manager.key) }, geometry: { type: 'Point' as const, coordinates: position } }] : [];
  }) });
  const candidates = territorySeatRouteCandidates(seats(false), seats(true), result.options.managerKeys);
  for (const manager of input.managers) {
    const to = result.seats[manager.key], from = manager.seat;
    if (result.options.managerKeys.includes(manager.key) && !result.removedManagerKeys.includes(manager.key)
      && result.seatAgencies[manager.key] != null && from && to && validPosition(from) && validPosition(to)
      && from[0] === to[0] && from[1] === to[1]) candidates.push({ managerKey: manager.key, name: manager.name, from, to,
      cacheKey: `territory-seat:driving:${from.join(',')};${to.join(',')}` });
  }
  return candidates;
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
  const completedKeys: number[] = [];
  let cursor = 0, completed = 0, failed = 0;
  const snapshot = (): TerritorySeatRouteResult => ({ data: { type: 'FeatureCollection', features: [...features] }, failed, completed, completedKeys: [...completedKeys] });
  const consume = async () => {
    while (!options.signal?.aborted && cursor < candidates.length) {
      const candidate = candidates[cursor++];
      let route: TravelRouteResult | null = null;
      try {
        if (candidate.from[0] !== candidate.to[0] || candidate.from[1] !== candidate.to[1]) route = await load(candidate.cacheKey, [candidate.from, candidate.to]);
      } catch { /* Fall back for this seat without discarding successful routes. */ }
      if (options.signal?.aborted) return;
      completed++;
      completedKeys.push(candidate.managerKey);
      const feature = seatRouteFeature(candidate, route);
      if (feature.properties?.distanceSource === 'straight-line') failed++;
      features.push(feature);
      options.onProgress?.(snapshot());
    }
  };
  // Bound Directions requests when many managers relocate; cancellation stops queued work.
  await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, consume));
  return snapshot();
}
