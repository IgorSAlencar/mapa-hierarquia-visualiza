import assert from 'node:assert/strict';
import test from 'node:test';
import { teamRouteMapBounds, teamRouteMapGeoJson, teamRouteMapStores, type TeamRouteMapState } from './teamRouteMap.ts';
import { toPlannerOpportunity } from './routePlannerModel.ts';
import type { VisitRoute } from '../data/visitRoutes.ts';

const store = (id: string, lngLat: [number, number]) => toPlannerOpportunity({ id, nome: id, chaveLoja: id, kind: 'loja', lngLat }, null, null);
const state: TeamRouteMapState = {
  ownerKey: 'ana:101', candidates: [store('101-a', [-46.61, -23.55]), store('101-b', [-46.62, -23.56]), store('101-c', [-46.63, -23.57])],
  selectedIds: ['101-b', '101-a', 'outside-scope'], route: null,
  origin: { id: 'origin', label: 'Origem', coordinates: [-46.6, -23.54] }, destination: null,
  focusedId: '101-b', cameraTick: 0, collapsed: false,
};

test('mapa usa somente candidatos da linha e preserva dados para os marcadores e popups padrão', () => {
  const features = teamRouteMapGeoJson(state).features;
  const stores = teamRouteMapStores(state);
  assert.deepEqual(stores.map(store => store.id), ['101-a', '101-b', '101-c']);
  assert.ok(stores.every(store => store.kind === 'loja'));
  assert.ok(stores.every(store => store.routeRole === 'corridor'));
  const rich = toPlannerOpportunity({ id: 'rich', nome: 'Loja', kind: 'loja', lngLat: [-46.6, -23.5], statusTablet: 'Ativo', cieloM0: true, gerenteComercial: 'Ana', routeRole: 'destination' }, null, null);
  const [point] = teamRouteMapStores({ ...state, candidates: [rich] });
  assert.equal(point.gerenteComercial, 'Ana');
  assert.equal(point.cieloM0, true);
  assert.equal(point.statusTablet, 'Ativo');
  assert.equal(point.routeRole, 'destination');
  assert.equal(features.filter(feature => feature.properties?.kind === 'store').length, 0);
  assert.equal(features.filter(feature => feature.properties?.kind === 'route').length, 0);
});

test('lojas próximas permanecem visíveis ao editar e não inventa percurso enquanto recalcula', () => {
  const features = teamRouteMapGeoJson(state).features;
  assert.equal(features.length, 3);
  assert.deepEqual(features.filter(feature => feature.properties?.kind === 'stop-number').map(feature => [feature.properties?.id, feature.properties?.label]), [['101-b', '1'], ['101-a', '2']]);
  assert.equal(features.filter(feature => feature.geometry.type === 'LineString').length, 0);
  assert.deepEqual(teamRouteMapStores({ ...state, selectedIds: [] }).map(store => store.id), ['101-a', '101-b', '101-c']);
});

test('geometria viária é preservada e destino fecha os limites do enquadramento', () => {
  const geometry: [number, number][] = [[-46.6, -23.54], [-46.64, -23.58], [-46.61, -23.55]];
  const route = { routeGeometry: geometry } as VisitRoute;
  const next = { ...state, route, destination: { id: 'end', label: 'Destino', coordinates: [-46.59, -23.53] as [number, number] } };
  const features = teamRouteMapGeoJson(next).features;
  assert.deepEqual(features.find(feature => feature.geometry.type === 'LineString')?.geometry, { type: 'LineString', coordinates: geometry });
  assert.deepEqual(features.filter(feature => feature.properties?.kind === 'endpoint').map(feature => feature.properties?.label), ['I', 'F']);
  assert.deepEqual(teamRouteMapBounds(next), [[-46.64, -23.58], [-46.59, -23.53]]);
});

test('coordenadas inválidas não quebram o mapa e prévia vazia inclui as oportunidades no enquadramento', () => {
  const next = { ...state, selectedIds: [], candidates: [...state.candidates, store('bad', [NaN, 95])], route: { routeGeometry: [[200, 95], [NaN, 0]] } as VisitRoute };
  const features = teamRouteMapGeoJson(next).features;
  assert.equal(features.filter(feature => feature.geometry.type === 'LineString').length, 0);
  assert.equal(teamRouteMapStores(next).some(store => store.id === 'bad'), false);
  assert.deepEqual(teamRouteMapBounds({ ...next, route: null }), [[-46.63, -23.57], [-46.6, -23.54]]);
});
