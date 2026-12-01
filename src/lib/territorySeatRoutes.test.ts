import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTerritorySeatRoutes, territorySeatRouteCandidates, type TerritorySeatRoute } from './territorySeatRoutes.ts';
import type { TravelRouteResult } from './mapboxDirections';

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const seat = (key: number, position: number[], removed = false): GeoJSON.Feature => ({ type: 'Feature',
  properties: { chave_supervisao: key, name: `Gerência ${key}`, removed }, geometry: { type: 'Point', coordinates: position } });
const current = fc([seat(1, [-48, -23]), seat(2, [-49, -24]), seat(3, [-50, -25], true), seat(4, [-51, -26]), seat(5, [NaN, -20])]);
const proposed = fc([seat(1, [-47, -22]), seat(2, [-49, -24]), seat(4, [-52, -26]), seat(5, [-49, -20])]);
const candidates = () => territorySeatRouteCandidates(current, proposed, [1, 2, 3, 4, 5]);
const route: TravelRouteResult = { geometry: [[-48, -23], [-48.5, -22.5], [-47, -22]], distanceMeters: 234567,
  durationSeconds: 12345, legDurationsSeconds: [12345] };

test('seat routes pair actual and proposed seats, excluding unchanged, absorbed, invalid and hidden managers', () => {
  const snapshot = structuredClone({ current, proposed });
  assert.deepEqual(candidates().map(candidate => candidate.managerKey), [1, 4]);
  assert.deepEqual(territorySeatRouteCandidates(current, proposed, [1, 4], 4).map(candidate => candidate.managerKey), [4]);
  assert.deepEqual(territorySeatRouteCandidates(current, proposed, [1], 4).map(candidate => candidate.managerKey), [1]);
  assert.deepEqual(territorySeatRouteCandidates(current, proposed, []), []);
  assert.deepEqual({ current, proposed }, snapshot);
  const changedDestination = fc([seat(1, [-46, -22])]);
  assert.notEqual(candidates()[0].cacheKey, territorySeatRouteCandidates(current, changedDestination, [1])[0].cacheKey);
});

test('seat route distance labels and curved geometry come from the same driving response', async () => {
  const [candidate] = candidates();
  const result = await loadTerritorySeatRoutes([candidate], async (key, coordinates) => {
    assert.equal(key, candidate.cacheKey);
    assert.deepEqual(coordinates, [candidate.from, candidate.to]);
    return route;
  });
  assert.equal(result.failed, 0);
  assert.equal(result.completed, 1);
  assert.deepEqual(result.data.features[0].geometry.coordinates, route.geometry);
  assert.equal(result.data.features[0].properties?.distanceKm, 234.567);
  assert.equal(result.data.features[0].properties?.label, '234,6 km');
});

test('route failures preserve successful routes and never substitute a straight line or invented distance', async () => {
  const items = Array.from({ length: 5 }, (_, i) => ({ ...candidates()[0], managerKey: i, cacheKey: String(i) }));
  const result = await loadTerritorySeatRoutes(items, async key => {
    if (key === '0') return route;
    if (key === '1') return null;
    if (key === '2') throw new Error('Offline');
    if (key === '3') return { ...route, distanceMeters: NaN };
    return { ...route, geometry: [[-48, -23], [190, -23]] };
  });
  assert.equal(result.completed, 5);
  assert.equal(result.failed, 4);
  assert.equal(result.data.features.length, 1);
});

test('route loading bounds concurrency and cancellation stops queued work and late progress', async () => {
  const items: TerritorySeatRoute[] = Array.from({ length: 10 }, (_, i) => ({ ...candidates()[0], managerKey: i, cacheKey: String(i) }));
  const controller = new AbortController();
  const pending: (() => void)[] = [];
  let requests = 0, progress = 0;
  const loading = loadTerritorySeatRoutes(items, async () => {
    requests++;
    await new Promise<void>(resolve => pending.push(resolve));
    return route;
  }, { signal: controller.signal, onProgress: () => progress++ });
  assert.equal(requests, 3);
  controller.abort();
  pending.forEach(resolve => resolve());
  const result = await loading;
  assert.equal(requests, 3);
  assert.equal(progress, 0);
  assert.equal(result.data.features.length, 0);
});
