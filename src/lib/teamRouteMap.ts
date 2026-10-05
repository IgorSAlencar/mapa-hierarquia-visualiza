import type { VisitRoute } from '../data/visitRoutes.ts';
import type { PlannerOpportunity } from './routePlannerModel.ts';
import type { TeamRouteEndpoint } from './teamRoutePlanning.ts';
import type { SqlMapPoint } from './mapDataApi.ts';

export interface TeamRouteMapState {
  ownerKey: string;
  candidates: PlannerOpportunity[];
  selectedIds: string[];
  route: VisitRoute | null;
  origin: TeamRouteEndpoint;
  destination: TeamRouteEndpoint | null;
  focusedId: string | null;
  cameraTick: number;
  collapsed: boolean;
}
export interface TeamRouteMapSelection { ownerKey: string; id: string | null; tick: number }

const valid = (point: [number, number]) => point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
/** Preserva a origem, o destino e o corredor para usar os markers da jornada individual. */
export function teamRouteMapStores(state: TeamRouteMapState): SqlMapPoint[] {
  return state.candidates.filter(store => valid(store.lngLat))
    .map(store => ({ ...store.mapPoint, id: store.id, kind: 'loja', nome: store.nome, chaveLoja: store.chaveLoja,
      lngLat: store.lngLat, municipio: store.municipio, uf: store.uf, routeRole: store.routeRole ?? 'corridor' }));
}

/** Os números complementam as lojas padrão; não substituem suas interações. */
export function teamRouteMapGeoJson(state: TeamRouteMapState): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const geometry = state.route?.routeGeometry;
  if (geometry?.length > 1 && geometry.every(valid)) features.push({ type: 'Feature',
    properties: { kind: 'route' }, geometry: { type: 'LineString', coordinates: geometry } });
  state.selectedIds.forEach((id, index) => {
    const store = state.candidates.find(candidate => candidate.id === id);
    if (!store || !valid(store.lngLat)) return;
    features.push({ type: 'Feature', properties: { kind: 'stop-number', id, label: String(index + 1) },
      geometry: { type: 'Point', coordinates: store.lngLat } });
  });
  for (const [label, endpoint] of [['I', state.origin], ['F', state.destination]] as const) {
    if (endpoint && valid(endpoint.coordinates)) features.push({ type: 'Feature', properties: { kind: 'endpoint', label }, geometry: { type: 'Point', coordinates: endpoint.coordinates } });
  }
  return { type: 'FeatureCollection', features };
}

export function teamRouteMapBounds(state: TeamRouteMapState): [[number, number], [number, number]] | null {
  const points = [state.origin.coordinates, ...(state.destination ? [state.destination.coordinates] : []),
    ...(state.route?.routeGeometry ?? []),
    ...state.candidates.filter(store => state.selectedIds.includes(store.id) || !state.route).map(store => store.lngLat)].filter(valid);
  if (!points.length) return null;
  return [[Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1]))],
    [Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))]];
}
