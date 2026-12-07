import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, type SimulationData, type SimulationOptions, type Position } from './territorySimulation.ts';
import { consolidationPlans } from './territorySimulationConsolidation.ts';
import { storeBalancePenalty } from './territorySimulationStoreBalance.ts';
import { simulationStoreBalanceRows } from './territorySimulationSummary.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';

function fixture(sizes: number[][]): SimulationData {
  const managers = sizes.map((_, index) => ({ key: index + 1, name: `Gerência ${index + 1}`, person: `Pessoa ${index + 1}`,
    areaManagerKey: index + 10, seat: [0, 0] as Position }));
  return { period: 202611, productionPeriods: [202610, 202611], available: true, productionAvailable: true,
    managers, municipalities: { type: 'FeatureCollection', features: [] },
    agencies: sizes.flatMap((group, index) => group.map((count, agency) => {
      const id = `${index + 1}-${agency}`;
      return { id, name: `Agência ${id}`, owner: index + 1, locked: false, position: [0, 0] as Position,
        stores: Array.from({ length: count }, (_, store) => ({ id: `${id}-${store}`, name: `Loja ${id}-${store}`, agencyId: id,
          municipalityCode: '3550308', position: [0, 0] as Position, credit: 0, business: 0, accounting: 0, breakEven: 0, months: 2 })) };
    })) };
}
const options: SimulationOptions = { managerKeys: [1, 2], metrics: ['credit'], priority: 60, preserve: 0,
  radiusKm: null, relocate: false, flexibleConsolidation: true, allowCrossGestao: true, productiveProximity: true };

test('the automatic preference is zero inside the band and uses 0.15 times the mean squared relative excess', () => {
  assert.equal(storeBalancePenalty(80, 100, 2), 0);
  assert.equal(storeBalancePenalty(120, 100, 2), 0);
  assert.equal(storeBalancePenalty(100, 100, 2), 0);
  assert.ok(Math.abs(storeBalancePenalty(50, 100, 2) - .00675) < 1e-12);
  assert.ok(Math.abs(storeBalancePenalty(150, 100, 2) - .00675) < 1e-12);
  assert.equal(storeBalancePenalty(0, 0, 0), 0);
});

test('production-only simulations reduce store extremes across Gestões when production and geography are equivalent', () => {
  const input = fixture([[1], Array(9).fill(1)]), original = structuredClone(input);
  for (const priority of [0, 60, 100]) {
    const result = simulateTerritories(input, { ...options, priority });
    assert.equal(result.storeBalance!.before.averageStores, 5);
    assert.equal(result.storeBalance!.before.minimumStores, 1);
    assert.ok(result.after.every(row => row.stores >= 4 && row.stores <= 6));
    assert.deepEqual(result.storeBalance!.after.belowManagerKeys, []);
    assert.deepEqual(result.storeBalance!.after.aboveManagerKeys, []);
    assert.ok(result.movedAgencies > 0);
    assert.deepEqual(simulateTerritories(input, { ...options, priority }), result);
  }
  assert.deepEqual(input, original);
});

test('whole-agency swaps can balance store quantities while preserving an already equal selected production metric', () => {
  const input = fixture([[1, 1], [9, 9]]);
  input.agencies.forEach(agency => agency.stores.forEach(store => { store.breakEven = 1 / agency.stores.length; }));
  const result = simulateTerritories(input, { ...options, metrics: ['breakEven'], priority: 100 });
  assert.deepEqual(result.after.map(row => row.stores), [10, 10]);
  assert.ok(result.after.every(row => Math.abs(row.breakEven! - 2) < 1e-9));
  assert.equal(result.movedAgencies, 2);
  assert.ok(result.after.every(row => row.agencies === 2));
});

test('production can justify portfolios outside the band instead of making quantity a mandatory first priority', () => {
  const input = fixture([[1, 1], [9, 9]]);
  [100, 900, 500, 500].forEach((credit, index) => { input.agencies[index].stores[0].credit = credit; });
  const result = simulateTerritories(input, { ...options, priority: 100 });
  assert.deepEqual(result.after.map(row => row.credit), [1000, 1000]);
  assert.deepEqual(result.after.map(row => row.stores), [2, 18]);
  assert.equal(result.movedAgencies, 0);
  assert.deepEqual(result.storeBalance!.after.belowManagerKeys, [1]);
  assert.deepEqual(result.storeBalance!.after.aboveManagerKeys, [2]);
  assert.ok(result.warnings.some(warning => warning.includes('faixa orientativa')));
});

test('productive proximity and preservation can outweigh the soft store preference without blocking a result', () => {
  const input = fixture([[1], Array(9).fill(1)]);
  input.managers[1].seat = [10, 0];
  input.agencies.filter(agency => agency.owner === 2).forEach((agency, index) => {
    agency.position = [10, 0]; agency.stores[0].position = [10, 0]; agency.stores[0].credit = index === 0 ? 100_000 : 1;
  });
  const result = simulateTerritories(input, { ...options, priority: 0 });
  assert.equal(result.movedAgencies, 0);
  assert.equal(result.productiveAverageAfter, 0);
  assert.equal(result.assignments['2-0'], 2, 'the most productive store stays next to its manager');
  assert.equal(result.storeBalance!.after.minimumStores, 1);
  const preserved = simulateTerritories(fixture([[1], Array(9).fill(1)]), { ...options, preserve: 100 });
  assert.equal(preserved.movedAgencies, 0);
  assert.ok(preserved.warnings.some(warning => warning.includes('faixa orientativa')));
});

test('scope and diagnostics exclude unselected and shared agencies but include stores without measured coordinates', () => {
  const input = fixture([[1], [9], [100]]);
  input.agencies[1].stores[0].position = null;
  input.agencies.push({ ...input.agencies[2], id: 'shared', owner: 1, owners: [1, 2], locked: true });
  const result = simulateTerritories(input, options);
  assert.equal(result.storeBalance!.before.averageStores, 5);
  assert.equal(result.storeBalance!.after.averageStores, 5);
  assert.equal(result.before.reduce((sum, row) => sum + row.stores, 0), 10);
  assert.equal(result.assignments.shared, undefined);
  assert.equal(result.assignments['3-0'], undefined);
  assert.equal(result.after.reduce((sum, row) => sum + row.mappedStores, 0), 9);
  assert.equal(result.storeBalance!.after.belowManagerKeys.length + result.storeBalance!.after.aboveManagerKeys.length, 2);
});

test('coordinate outliers excluded from distances still count toward the automatic store reference', () => {
  const input = fixture([[21], [21]]);
  const isolated = input.agencies[0].stores[0]; isolated.position = [30, 30];
  const result = simulateTerritories(input, { ...options, ignoreCoordinateOutliers: true });
  assert.ok(result.excludedDistanceStoreIds.includes(isolated.id));
  assert.equal(result.storeBalance!.after.averageStores, 21);
  assert.equal(result.after.reduce((sum, row) => sum + row.stores, 0), 42);
  assert.equal(result.after.reduce((sum, row) => sum + row.mappedStores, 0), 41);
});

test('receiver choice and removal ranking use the final retained-team penalty, preserving original distance and load scores', () => {
  const input = fixture([[9], [1], [2]]);
  const settings = { ...options, managerKeys: [1, 2, 3], priority: 0 };
  const current = simulateTerritories(input, settings);
  const plans = consolidationPlans(input, { ...settings, protectedManagerKeys: [1, 2] }, current);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].assignments['3-0'], 2, 'the incoming agency goes to the smaller receiver');
  assert.ok(Math.abs(plans[0].cost - .0135) < 1e-12, 'plan cost includes the whole final team penalty exactly once');
  const all = consolidationPlans(input, settings, current);
  assert.equal(all[0].removedKey, 2);
  assert.ok(Math.abs(all[0].cost - .0135) < 1e-12);
});

test('an unattainable band never blocks a valid reduction; averages exclude absorbed managers and keep fractional bounds', () => {
  const input = fixture([[1], [1], [9]]), original = structuredClone(input);
  input.agencies.forEach(agency => { agency.stores[0].credit = agency.stores.length; });
  const production = input.agencies.flatMap(agency => agency.stores).reduce((sum, store) => sum + store.credit, 0);
  const result = simulateTerritories(input, { ...options, managerKeys: [1, 2, 3], reduceManagers: true, maximumManagers: 2, protectedManagerKeys: [1, 2] });
  assert.deepEqual(result.activeManagerKeys, [1, 2]);
  assert.equal(result.storeBalance!.after.averageStores, 5.5);
  assert.equal(result.storeBalance!.after.lowerBound, 4.4);
  assert.equal(result.storeBalance!.after.upperBound, 6.6);
  assert.deepEqual(result.storeBalance!.after.belowManagerKeys.concat(result.storeBalance!.after.aboveManagerKeys).sort(), [1, 2]);
  assert.equal(result.after.find(row => row.key === 3)!.stores, 0);
  assert.equal(result.after.reduce((sum, row) => sum + row.stores, 0), 11);
  assert.equal(result.after.reduce((sum, row) => sum + row.credit, 0), production);
  assert.equal(Object.keys(result.assignments).length, 3);
  const single = simulateTerritories(original, { ...options, managerKeys: [1, 2, 3], reduceManagers: true, maximumManagers: 1 });
  assert.equal(single.storeBalance!.after.averageStores, 11);
  assert.equal(single.storeBalance!.after.minimumStores, 11);
  assert.deepEqual(single.storeBalance!.after.belowManagerKeys, []);
  assert.deepEqual(single.storeBalance!.after.aboveManagerKeys, []);
});

test('new diagnostics do not relax mandatory radius or seat-movement limits', () => {
  const input = fixture([[1], [1], [9]]);
  input.managers.forEach((manager, index) => { manager.seat = [index * 10, 0]; });
  input.agencies.forEach(agency => {
    agency.position = [10 * (agency.owner - 1), 0]; agency.stores.forEach(store => { store.position = agency.position; });
  });
  const result = simulateTerritories(input, { ...options, managerKeys: [1, 2, 3], radiusKm: 1, relocate: true, maximumSeatMoveKm: 0 });
  assert.equal(result.movedAgencies, 0);
  assert.equal(result.movedSeats, 0);
  assert.ok(result.warnings.some(warning => warning.includes('faixa orientativa')));
  assert.throws(() => simulateTerritories(input, { ...options, managerKeys: [1, 2, 3], radiusKm: 1, relocate: true,
    maximumSeatMoveKm: 0, reduceManagers: true, maximumManagers: 2 }), /no máximo 2 gerências/);
});

test('the saved Excel matches every store-balance indicator and identifies outside and absorbed portfolios', async () => {
  const input = fixture([[1], [1], [9]]);
  const result = simulateTerritories(input, { ...options, managerKeys: [1, 2, 3], reduceManagers: true, maximumManagers: 2, protectedManagerKeys: [1, 2] });
  const original = structuredClone({ input, result });
  const workbook = await buildTerritorySimulationWorkbook(input, result);
  const module = await import('exceljs'), Excel = module.default ?? module, saved = new Excel.Workbook();
  await saved.xlsx.load(await workbook.xlsx.writeBuffer());
  const summary = saved.getWorksheet('Resumo')!;
  for (const indicator of simulationStoreBalanceRows(result)) {
    const row = summary.getRows(2, summary.rowCount - 1)!.find(row => row.getCell(1).value === indicator.label)!;
    assert.deepEqual([row.getCell(2).value, row.getCell(3).value], [indicator.before, indicator.after]);
    assert.equal(row.getCell(3).numFmt, indicator.unit === 'count' ? '#,##0' : '#,##0.00');
  }
  const managers = saved.getWorksheet('Gerentes')!;
  const headers: string[] = [];
  managers.getRow(1).eachCell((cell, index) => { headers[index] = String(cell.value); });
  const statusColumn = headers.indexOf('Faixa orientativa de lojas na proposta');
  assert.ok(statusColumn > 0);
  assert.deepEqual(managers.getRows(2, 3)!.map(row => row.getCell(statusColumn).value).sort(), ['Abaixo da faixa', 'Absorvida', 'Acima da faixa'].sort());
  assert.deepEqual({ input, result }, original);
  const legacy = { ...result, storeBalance: undefined };
  assert.deepEqual(simulationStoreBalanceRows(legacy), []);
  assert.ok(await buildTerritorySimulationWorkbook(input, legacy));
});
