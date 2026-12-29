import test from 'node:test';
import assert from 'node:assert/strict';
import { countStoresWithinKm, radiusFeatureCollection, storeDistances } from './geographicRadius.ts';
import type { SqlMapPoint } from './mapDataApi';

const center: [number, number] = [-46, -23];
const store = (id: string, lngLat: [number, number], codAg = '1'): SqlMapPoint =>
  ({ kind: 'loja', nome: id, id, chaveLoja: id, lngLat, codAg });

test('agency radius counts distinct filtered stores regardless of linked agency, including the exact boundary', () => {
  const stores = [store('1', center), store('2', [-46, -23.1], '2'), store('3', [-46, -23.2]),
    store('1', center), store('4', [NaN, -23]), store('5', [200, -23]), { ...store('6', center), kind: 'agencia' as const }];
  const distances = storeDistances(center, stores);
  assert.equal(distances.length, 3);
  assert.equal(countStoresWithinKm(distances, 10), 1);
  assert.equal(countStoresWithinKm(distances, 12), 2);
  assert.equal(countStoresWithinKm(distances, 30), 3);
  assert.equal(countStoresWithinKm(storeDistances(center, stores.filter(p => p.codAg === '1')), 12), 1);
  assert.equal(countStoresWithinKm([], 30), 0);
});

test('planner and radius share a closed geodesic ring whose vertices match the inclusive cutoff', () => {
  for (const radiusKm of [1, 10, 100]) {
    const polygon = radiusFeatureCollection({ center, radiusKm }).features[0].geometry as GeoJSON.Polygon;
    const ring = polygon.coordinates[0];
    assert.deepEqual(ring[0], ring.at(-1));
    const distances = storeDistances(center, ring.map((point, i) => store(String(i), point as [number, number])));
    assert.equal(countStoresWithinKm(distances, radiusKm), ring.length);
    assert.equal(countStoresWithinKm(distances, radiusKm - 0.001), 0);
  }
  assert.deepEqual(radiusFeatureCollection(null).features, []);
});
