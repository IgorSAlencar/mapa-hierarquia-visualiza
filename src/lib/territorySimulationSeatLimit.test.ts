import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, straightLineKm, type SimulationData, type SimulationOptions } from './territorySimulation.ts';
import { consolidationPlans } from './territorySimulationConsolidation.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';

const options: SimulationOptions = { managerKeys: [1, 2], metrics: ['stores', 'credit'], priority: 60, preserve: 100,
  radiusKm: null, relocate: true, flexibleConsolidation: true, allowCrossGestao: true, productiveProximity: true };
function fixture(): SimulationData {
  const managers: SimulationData['managers'] = [{ key: 1, name: 'Um', person: 'Pessoa 1', seat: [-46, -23] }, { key: 2, name: 'Dois', person: 'Pessoa 2', seat: [-40, -12] }];
  return { period: 202611, productionPeriods: [202610, 202611], available: true, productionAvailable: true, managers,
    municipalities: { type: 'FeatureCollection', features: [] }, agencies: managers.flatMap(manager => [.09, .3].map((offset, index) => {
      const id = `${manager.key}-${index}`, position: [number, number] = [manager.seat![0] + offset, manager.seat![1]];
      return { id, name: id, owner: manager.key, locked: false, position, stores: [{ id, name: id, agencyId: id,
        municipalityCode: '3550308', position, credit: index ? 1000 : 10, business: 1, accounting: 1, months: 2 }] };
    })) };
}

test('optional headquarters limit filters better but distant seats, preserves original seat at zero and leaves a blank limit unchanged', () => {
  const input = fixture(), original = structuredClone(input), unlimited = simulateTerritories(input, options);
  const blank = simulateTerritories(input, { ...options, maximumSeatMoveKm: null });
  assert.deepEqual(blank.seats, unlimited.seats); assert.deepEqual(blank.assignments, unlimited.assignments);
  const limited = simulateTerritories(input, { ...options, maximumSeatMoveKm: 15 });
  assert.ok(input.managers.every(manager => straightLineKm(manager.seat!, unlimited.seats[manager.key]) > 15));
  for (const manager of input.managers) {
    assert.ok(straightLineKm(manager.seat!, limited.seats[manager.key]) > 0);
    assert.ok(straightLineKm(manager.seat!, limited.seats[manager.key]) <= 15 + 1e-7);
  }
  const zero = simulateTerritories(input, { ...options, maximumSeatMoveKm: 0 });
  assert.equal(zero.movedSeats, 0);
  assert.deepEqual(zero.seats, Object.fromEntries(input.managers.map(manager => [manager.key, manager.seat])));
  assert.equal(limited.after.reduce((sum, row) => sum + row.stores, 0), 4);
  assert.equal(limited.after.reduce((sum, row) => sum + row.credit, 0), 2020);
  assert.deepEqual(input, original);
  for (const value of [-1, NaN, Infinity]) assert.throws(() => simulateTerritories(input, { ...options, maximumSeatMoveKm: value }), /distância máxima de troca/);
  assert.doesNotThrow(() => simulateTerritories(input, { ...options, relocate: false, maximumSeatMoveKm: -1 }));
});

test('consolidation cannot chain short seat changes beyond the registered original seat', () => {
  const input = fixture(), settings = { ...options, maximumSeatMoveKm: 15, reduceManagers: true, maximumManagers: 1 };
  const current = simulateTerritories(input, { ...settings, reduceManagers: false });
  // Each seeded seat is already near the limit. Another 10 km step would fit only if the origin drifted.
  for (const manager of input.managers) {
    current.seats[manager.key] = [manager.seat![0] + .09, manager.seat![1]];
    input.agencies.filter(agency => agency.owner === manager.key).forEach(agency => { agency.position = [manager.seat![0] + .18, manager.seat![1]]; });
  }
  const plans = consolidationPlans(input, settings, current);
  assert.ok(plans.length > 0);
  for (const plan of plans) for (const [key, seat] of Object.entries(plan.seats))
    assert.ok(straightLineKm(input.managers.find(manager => manager.key === Number(key))!.seat!, seat) <= 15 + 1e-7);
  const reduced = simulateTerritories(fixture(), settings);
  assert.equal(reduced.activeManagerKeys.length, 1);
  for (const key of reduced.activeManagerKeys) assert.ok(straightLineKm(input.managers.find(manager => manager.key === key)!.seat!, reduced.seats[key]) <= 15 + 1e-7);
});

test('an explicit service radius can make a limited headquarters change infeasible, and Excel records the separate constraint', async () => {
  const input = fixture();
  assert.throws(() => simulateTerritories(input, { ...options, radiusKm: 25, maximumSeatMoveKm: 0 }), /respeite esse raio/);
  const result = simulateTerritories(input, { ...options, maximumSeatMoveKm: 15 });
  const book = await buildTerritorySimulationWorkbook(input, result), summary = book.getWorksheet('Resumo')!;
  const row = summary.getRows(2, summary.rowCount - 1)!.find(row => row.getCell(1).value === 'Distância máxima da troca de sede (km · linha reta)')!;
  assert.equal(row.getCell(3).value, 15); assert.equal(row.getCell(3).alignment.horizontal, 'center');
});
