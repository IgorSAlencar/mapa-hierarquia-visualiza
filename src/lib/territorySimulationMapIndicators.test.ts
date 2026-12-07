import test from 'node:test';
import assert from 'node:assert/strict';
import { simulationIndicatorMapFilter } from './territorySimulationMapIndicators.ts';
import type { SimulationData, SimulationResult, SimulationStore } from './territorySimulation';

function fixture() {
  const store = (id: string, lng: number | null, credit: number, breakEven = 0): SimulationStore => ({
    id, name: id, agencyId: 'a', municipalityCode: '', position: lng == null ? null : [lng, 0], credit,
    business: credit > 0 ? 25 : 0, accounting: credit * 2, months: 2, breakEven,
  });
  const input: Pick<SimulationData, 'agencies' | 'managers'> = {
    managers: [{ key: 1, name: 'Um', person: '', seat: [0, 0] }, { key: 2, name: 'Dois', person: '', seat: [3, 0] }],
    agencies: [
      { id: 'a', name: 'A', owner: 1, locked: false, position: [0, 0], stores: [store('1', 1, 100, 1), store('2', 2, 0), store('3', null, 20, .5)] },
      { id: 'b', name: 'B', owner: 2, locked: false, position: [3, 0], stores: [store('4', 3, -10, 1)] },
      { id: 'outside', name: 'Fora', owner: 1, locked: false, position: [4, 0], stores: [store('5', 4, 1000)] },
    ],
  };
  const result: Pick<SimulationResult, 'assignments' | 'seats' | 'thresholds' | 'excludedDistanceStoreIds'> = {
    assignments: { a: 2, b: 1 }, seats: { 1: [1, 0] }, thresholds: { credit: 100, business: 25 }, excludedDistanceStoreIds: [],
  };
  return { input, result, filter: (metric: Parameters<typeof simulationIndicatorMapFilter>[3]['metric'], view: 'current' | 'proposed' = 'current', goodOnly = false) =>
    simulationIndicatorMapFilter(input, result, 1, { metric, view, goodOnly }) };
}

test('agencies and stores follow the clicked ownership baseline without out-of-scope agencies', () => {
  const { filter } = fixture();
  assert.deepEqual(filter('agencies').pointFilter, { agencies: ['a'], stores: [] });
  assert.deepEqual(filter('agencies', 'proposed').pointFilter, { agencies: ['b'], stores: [] });
  assert.deepEqual(filter('stores').pointFilter.stores, ['1', '2', '3']);
  assert.deepEqual(filter('stores', 'proposed').pointFilter.stores, ['4']);
  assert.deepEqual(filter('agencies').markerVisibility, { agencies: true, stores: false });
  assert.deepEqual(filter('credit').markerVisibility, { agencies: false, stores: true });
});

test('production clicks include contributors, negative adjustments, good stores and partial break-even', () => {
  const { filter } = fixture();
  assert.deepEqual(filter('credit').pointFilter.stores, ['1', '3']);
  assert.deepEqual(filter('credit', 'proposed').pointFilter.stores, ['4']);
  assert.deepEqual(filter('credit', 'current', true).pointFilter.stores, ['1']);
  assert.deepEqual(filter('credit', 'proposed', true).pointFilter.stores, []);
  assert.deepEqual(filter('business').pointFilter.stores, ['1', '3']);
  assert.deepEqual(filter('accounting', 'proposed').pointFilter.stores, ['4']);
  assert.deepEqual(filter('breakEven').pointFilter.stores, ['1', '3']);
});

test('distances use the clicked headquarters, ignore exclusions and retain every maximum-distance tie', () => {
  const { input, result, filter } = fixture();
  assert.deepEqual(filter('averageKm').pointFilter.stores, ['1', '2']);
  assert.deepEqual(filter('maximumKm').pointFilter.stores, ['2']);
  assert.deepEqual(filter('maximumKm', 'proposed').links.features[0].geometry, { type: 'LineString', coordinates: [[1, 0], [3, 0]] });
  result.excludedDistanceStoreIds = ['2'];
  assert.deepEqual(filter('maximumKm').pointFilter.stores, ['1']);
  result.excludedDistanceStoreIds = [];
  input.agencies[0].stores[1].position = [-1, 0];
  assert.deepEqual(filter('maximumKm').pointFilter.stores, ['1', '2']);
  input.managers[0].seat = null;
  assert.deepEqual(filter('averageKm').pointFilter.stores, []);
  assert.deepEqual(filter('averageKm').links.features, []);
});

test('click filters do not mutate the frozen simulation and handle empty/absorbed portfolios', () => {
  const { input, result, filter } = fixture();
  const baseline = structuredClone({ input, result });
  filter('maximumKm'); filter('credit', 'current', true); filter('breakEven', 'proposed');
  assert.deepEqual({ input, result }, baseline);
  result.assignments = { a: 2, b: 2 };
  assert.deepEqual(filter('stores', 'proposed').pointFilter, { stores: [], agencies: [] });
});
