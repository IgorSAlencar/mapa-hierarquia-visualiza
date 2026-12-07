import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, planStoreAgencies, validCoordinates } from './storeAgencyProximity.mjs';

const agencies = [
  { agencyKey: '20', agencyName: 'B', lat: -23, lng: -47 },
  { agencyKey: '10', agencyName: 'A', lat: -23, lng: -46 },
  { agencyKey: '30', agencyName: 'C', lat: -25, lng: -50 },
];

test('assigns geographically, leaves empty agencies, repairs names and is idempotent', () => {
  const stores = [{ storeKey: '1', agencyKey: '20', agencyName: 'B', lat: -23, lng: -46.01 },
    { storeKey: '2', agencyKey: '10', agencyName: 'A', lat: -23, lng: -47.01 }];
  const plan = planStoreAgencies(stores, agencies);
  assert.deepEqual(plan.assignments.map(row => [row.agencyKey, row.agencyName]), [['10', 'A'], ['20', 'B']]);
  assert.equal(plan.summary.agenciesWithoutStores, 1);
  assert.equal(plan.summary.changedAgencies, 2);
  assert.ok(plan.summary.meanDistanceKm < plan.summary.previousMeanDistanceKm);
  const after = stores.map((store, i) => ({ ...store, ...plan.assignments[i] }));
  assert.equal(planStoreAgencies(after, agencies).summary.changedAgencies, 0);
});

test('invalid or missing coordinates never become zero coordinates', () => {
  for (const point of [{ lat: null, lng: -46 }, { lat: 0, lng: 0 }, { lat: 91, lng: -46 }, { lat: NaN, lng: -46 }]) {
    assert.equal(validCoordinates(point), false);
    assert.deepEqual(planStoreAgencies([{ storeKey: '1', ...point }], agencies).skipped, ['1']);
  }
});

test('exact ties choose smaller numeric agency code, independent of input ordering', () => {
  const samePosition = agencies.slice(0, 2).map(a => ({ ...a, lat: -23, lng: -46 }));
  const store = [{ storeKey: '1', lat: -23, lng: -46 }];
  assert.equal(planStoreAgencies(store, samePosition).assignments[0].agencyKey, '10');
  assert.equal(planStoreAgencies(store, samePosition.reverse()).assignments[0].agencyKey, '10');
});

test('rejects ambiguous keys or an empty geographic agency universe', () => {
  assert.throws(() => planStoreAgencies([{ storeKey: '1' }, { storeKey: '1' }], agencies), /duplicada/);
  assert.throws(() => planStoreAgencies([], [agencies[0], agencies[0]]), /duplicada/);
  assert.throws(() => planStoreAgencies([], []), /Nenhuma agência/);
});

test('great-circle distance handles longitude wrap and known equatorial distance', () => {
  assert.ok(Math.abs(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 111.195) < .001);
  assert.ok(distanceKm({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 }) < 23);
});
