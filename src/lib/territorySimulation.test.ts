import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, straightLineKm, type SimulationData, type SimulationOptions, type SimulationResult } from './territorySimulation.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';
import { territorySimulationPreview, territorySimulationLinks, territorySimulationChanges } from './territorySimulationMap.ts';
import { simulationComparisonPoints, simulationPresentationFeatures } from './territorySimulationPresentation.ts';
import { territoryOverlayPoints } from './territoryOverlayPoints.ts';
import type { TerritorySimulationComparison } from './territoryApi';
import type { TerritoryData } from './territoryApi';
import { agencyComparison, managerAgencies, managerSeatMovement, goodStoreMetrics, storeDistance, simulationMapManagerSummary } from './territorySimulationManagement.ts';
import { simulationComparisonRows, simulationComparisonGeometry } from './territorySimulationComparison.ts';
import { filterSimulationManagers, simulationManagerListRows } from './territorySimulationManagerList.ts';
import { simulationSummaryRows } from './territorySimulationSummary.ts';
import { simulationStateDistribution, validSeatUf } from './territorySimulationStates.ts';
import { productiveStoreWeights, reductionTarget } from './territorySimulationPriority.ts';
import { SimulationDistances } from './territorySimulationDistances.ts';
import { commercialSeatLabel } from './commercialSeatLabel.ts';

test('manager seat displacement measures the two seat positions and distinguishes missing, maintained and absorbed seats', () => {
  const manager = { ...fixture().managers[0], seat: [0, 0] as [number, number] };
  const result: Pick<SimulationResult, 'removedManagerKeys' | 'seatAgencies' | 'seats'> = {
    removedManagerKeys: [], seatAgencies: { [manager.key]: 'new-seat' }, seats: { [manager.key]: [1, 0] },
  };
  const moved = managerSeatMovement(manager, result);
  assert.equal(moved.status, 'changed');
  assert.ok(Math.abs(moved.distanceKm! - 111.195) < .001, 'one longitude degree at the equator is measured in km');
  assert.deepEqual(managerSeatMovement(manager, result, 145.67), { status: 'changed', distanceKm: 145.67 }, 'driving distance takes precedence');
  for (const unavailable of [undefined, null, NaN, Infinity, -1]) {
    assert.deepEqual(managerSeatMovement(manager, result, unavailable), moved, 'failed/invalid driving distance falls back to the two seat coordinates');
  }
  result.seats[manager.key] = [0, 0];
  assert.deepEqual(managerSeatMovement(manager, result), { status: 'changed', distanceKm: 0 }, 'different agencies at the same location are a real zero');
  assert.equal(managerSeatMovement(manager, result, 145.67).distanceKm, 0, 'the same position never needs a driving displacement');
  result.seatAgencies = {}; result.seats = {};
  assert.deepEqual(managerSeatMovement(manager, result), { status: 'maintained', distanceKm: 0 });
  assert.deepEqual(managerSeatMovement({ ...manager, seat: null }, result), { status: 'unknown', distanceKm: null });
  result.seatAgencies[manager.key] = 'new-seat';
  assert.deepEqual(managerSeatMovement(manager, result), { status: 'changed', distanceKm: null }, 'a missing proposed position is never invented as zero');
  for (const position of [[NaN, 0], [181, 0], [0, 91]] as [number, number][]) {
    result.seats[manager.key] = position;
    assert.equal(managerSeatMovement(manager, result).distanceKm, null);
  }
  result.removedManagerKeys = [manager.key];
  assert.deepEqual(managerSeatMovement(manager, result), { status: 'absorbed', distanceKm: null });
});

test('seat markers identify the current or proposed headquarters UF and preserve source supervision names', () => {
  const input = fixture();
  input.managers[0].seatUf = 'SP'; input.managers[0].seatAgencyId = '1';
  input.agencies[0].uf = 'SP'; input.agencies[1].uf = 'PR';
  const result = simulateTerritories(input, { ...options, relocate: false });
  result.seatAgencies[1] = '2'; result.seats[1] = input.agencies[1].position!;
  const base = { items: [] } as unknown as TerritoryData;
  const marker = (simulated: boolean) => territorySimulationLinks(input, result, base, simulated).features
    .find(feature => feature.geometry.type === 'Point' && feature.properties?.chave_supervisao === 1)!.properties!;
  const current = marker(false), proposed = marker(true);
  assert.equal(commercialSeatLabel(current.name, current.seatUf), 'Gerente 1/SP');
  assert.equal(commercialSeatLabel(proposed.name, proposed.seatUf), 'Gerente 1/PR');
  assert.equal(proposed.name, input.managers[0].name);
  assert.equal(commercialSeatLabel('SUPERVISAO 092/SP', 'SP'), 'SUPERVISAO 092/SP');
  assert.equal(commercialSeatLabel('SUPERVISAO 092/SP', 'PR'), 'SUPERVISAO 092/PR');
  input.agencies[1].uf = null;
  assert.equal(marker(true).seatUf, null, 'an unknown proposed UF never falls back to the previous headquarters');
  assert.equal(commercialSeatLabel('Gerente 1', marker(true).seatUf), 'Gerente 1');
});

const flexibleOptions: SimulationOptions = { managerKeys: [1, 2, 3], metrics: ['stores', 'credit'], priority: 60, preserve: 25, radiusKm: null, relocate: true,
  reduceManagers: true, maximumManagers: 1, flexibleConsolidation: true, allowCrossGestao: true, productiveProximity: true };

test('distance memoization matches direct weighted geometry, retains zero distances and bounds per-run memory', () => {
  const input = fixture(); input.agencies[0].stores[0].position = null;
  const excluded = [input.agencies[0].stores[1].id];
  const rowBytes = input.agencies.length * 2 * Float64Array.BYTES_PER_ELEMENT;
  const cache = new SimulationDistances(input, flexibleOptions, excluded, rowBytes * 2);
  const agency = input.agencies[0], seat: [number, number] = [-48, -23];
  const points = agency.stores.filter(store => store.position && !excluded.includes(store.id));
  const weights = productiveStoreWeights(input.agencies.flatMap(agency => agency.stores), flexibleOptions);
  const expectedSum = points.reduce((sum, store) => sum + straightLineKm(seat, store.position!) * weights.get(store.id)!, 0);
  assert.equal(cache.at(agency, seat).sum, expectedSum);
  const evaluations = cache.distanceEvaluations;
  assert.deepEqual(cache.at(agency, [...seat]), cache.at(agency, seat));
  assert.equal(cache.distanceEvaluations, evaluations, 'equivalent coordinates reuse the distance computation');
  cache.at(agency, [-47, -23]); cache.at(agency, [-46, -23]);
  assert.ok(cache.allocatedBytes <= rowBytes * 2);
  assert.equal(cache.at(agency, seat).sum, expectedSum, 'eviction changes runtime cost, never distance values');
  assert.equal(cache.at(input.agencies[1], input.agencies[1].position!).max, 0);
  const all = new SimulationDistances(input, flexibleOptions, []);
  assert.ok(all.at(agency, seat).sum > cache.at(agency, seat).sum, 'another run cannot inherit exclusions');
});

test('progress reports completed manager reductions without altering the proposal or resolving an infeasible radius', () => {
  const input = fixture(), events: import('./territorySimulation').SimulationProgress[] = [];
  const result = simulateTerritories(input, flexibleOptions, event => events.push(event));
  assert.deepEqual(result, simulateTerritories(input, flexibleOptions));
  assert.equal(events[0].phase, 'optimizing');
  assert.deepEqual(events.filter(event => event.phase === 'reducing').map(event => event.currentManagers), [3, 2, 1]);
  assert.ok(events.every(event => event.targetManagers === 1 && event.initialManagers === 3));
  assert.throws(() => simulateTerritories(productiveFixture(), { ...flexibleOptions, managerKeys: [1, 2], radiusKm: 1 }, event => events.push(event)), /raio/);
});

test('46 participants can reach both the 10-percent target and a much smaller team across Gestões without losing portfolios', () => {
  const input = fixture(), template = input.agencies[0];
  input.managers = Array.from({ length: 46 }, (_, i) => ({ ...input.managers[0], key: i + 1, name: `Gerência ${i + 1}`, areaManagerKey: i % 6,
    seat: [-54 + i % 12, -25 + i % 4] as [number, number] }));
  input.agencies = input.managers.flatMap(manager => [0, 1].map(i => {
    const id = `${manager.key}-${i}`, position: [number, number] = [manager.seat![0] + i * .1, manager.seat![1]];
    return { ...template, id, owner: manager.key, position, stores: template.stores.slice(0, 3).map((store, j) => ({ ...store, id: `${id}-${j}`, agencyId: id, position, credit: (manager.key % 7 + 1) * 1000 })) };
  }));
  const settings = { ...flexibleOptions, managerKeys: input.managers.map(manager => manager.key), maximumManagers: undefined, reductionPercent: 10 };
  const percent = simulateTerritories(input, settings);
  assert.equal(percent.activeManagerKeys.length, 41);
  const few = simulateTerritories(input, { ...settings, reductionPercent: undefined, maximumManagers: 3 });
  assert.equal(few.activeManagerKeys.length, 3); assert.equal(Object.keys(few.assignments).length, 92);
  assert.equal(few.after.reduce((sum, row) => sum + row.stores, 0), 276);
  assert.equal(few.after.reduce((sum, row) => sum + row.credit, 0), few.before.reduce((sum, row) => sum + row.credit, 0));
});

test('team reduction targets round remaining managers down and can replay resolved percent options', () => {
  assert.equal(reductionTarget(46, 10), 41); assert.equal(reductionTarget(46, 0), 46); assert.equal(reductionTarget(46, 99.9), 1);
  for (const percent of [-1, 100, NaN, Infinity]) assert.throws(() => reductionTarget(46, percent));
  const input = fixture(), settings = { ...flexibleOptions, maximumManagers: undefined, reductionPercent: 50 }, original = structuredClone(settings);
  const result = simulateTerritories(input, settings);
  assert.equal(result.activeManagerKeys.length, 1); assert.equal(result.options.maximumManagers, 1);
  assert.deepEqual(settings, original); assert.deepEqual(simulateTerritories(input, result.options), result);
  assert.throws(() => simulateTerritories(input, { ...settings, maximumManagers: 2 }), /diverge/);
});

test('productive proximity normalizes products equally and preserves a floor without changing signed production', () => {
  const stores = fixture().agencies[0].stores.slice(0, 3);
  stores[0].credit = 1_000_000; stores[0].business = 0;
  stores[1].credit = 0; stores[1].business = 1; stores[2].credit = -200; stores[2].business = 0;
  const settings = { ...flexibleOptions, metrics: ['stores', 'credit', 'business'] as SimulationOptions['metrics'] };
  const weights = productiveStoreWeights(stores, settings);
  assert.equal(weights.get(stores[0].id), weights.get(stores[1].id), 'currency scale cannot dominate a second product');
  assert.equal(weights.get(stores[2].id), .05); assert.equal(stores[2].credit, -200);
  assert.deepEqual(weights, productiveStoreWeights(stores, { ...settings, metrics: ['credit', 'business'] }));
  assert.ok([...productiveStoreWeights(stores, { ...settings, metrics: ['stores'] }).values()].every(value => value === 1));
  assert.ok([...productiveStoreWeights(stores, { ...settings, metrics: ['accounting'] }).values()].every(value => value > 0));
  stores.forEach(store => store.accounting = 0);
  assert.ok([...productiveStoreWeights(stores, { ...settings, metrics: ['accounting'] }).values()].every(value => value === 1));
});

test('flexible consolidation crosses Gestões, removes capacity/automatic radius blockers and conserves missing-coordinate stores', () => {
  const input = fixture();
  input.managers.forEach((manager, i) => manager.seat = [-48 + i * 4, -23]);
  input.agencies[0].stores[0].position = null;
  const original = structuredClone(input), result = simulateTerritories(input, flexibleOptions);
  assert.equal(result.activeManagerKeys.length, 1); assert.equal(result.removedManagerKeys.length, 2);
  assert.equal(result.radiusAdvisory, true); assert.deepEqual(result.capacity, []);
  assert.equal(Object.keys(result.assignments).length, input.agencies.length);
  assert.ok(input.agencies.some(agency => result.assignments[agency.id] !== agency.owner));
  for (const metric of ['agencies', 'stores', 'credit', 'business', 'accounting'] as const)
    assert.equal(result.before.reduce((sum, row) => sum + row[metric], 0), result.after.reduce((sum, row) => sum + row[metric], 0));
  assert.equal(result.after.reduce((sum, row) => sum + row.mappedStores, 0), 23);
  assert.ok(result.warnings.some(warning => /sem coordenadas: totais e produção preservados/.test(warning)));
  assert.deepEqual(input, original); assert.deepEqual(simulateTerritories(input, flexibleOptions), result);
});

function productiveFixture(): SimulationData {
  const input = fixture(); input.managers = input.managers.slice(0, 2);
  input.managers[0].seat = [-48, -23]; input.managers[1].seat = [-40, -23];
  input.agencies = input.agencies.slice(0, 3);
  input.agencies.forEach((agency, i) => {
    agency.owner = i ? 2 : 1; agency.position = [i === 0 ? -48 : i === 1 ? -40 : -47, -23];
    agency.stores = agency.stores.slice(0, i === 0 ? 9 : 1);
    agency.stores.forEach(store => { store.position = agency.position; store.credit = i === 1 ? 100000 : 1; });
  });
  return input;
}

test('selected productive stores attract the proposed seat while physical maximums remain truthful and explicit radius hard', () => {
  const input = productiveFixture(), settings = { ...flexibleOptions, managerKeys: [1, 2], priority: 0, preserve: 0 };
  const result = simulateTerritories(input, settings), uniform = simulateTerritories(input, { ...settings, productiveProximity: false });
  const key = result.activeManagerKeys[0];
  assert.deepEqual(result.seats[key], [-40, -23]); assert.equal(result.seatAgencies[key], '2');
  assert.deepEqual(uniform.seats[uniform.activeManagerKeys[0]], [-48, -23]);
  assert.ok(result.maximumAfter > result.maximumBefore, 'low production stores may be farther away without a hard radius');
  assert.ok(result.averageAfter > uniform.averageAfter, 'raw physical mean remains separate from productive proximity');
  const weights = productiveStoreWeights(input.agencies.flatMap(agency => agency.stores), settings);
  const weighted = (r: typeof result) => input.agencies.reduce((sum, agency) => sum + agency.stores.reduce((total, store) => total + weights.get(store.id)! * straightLineKm(r.seats[r.assignments[agency.id]], store.position!), 0), 0)
    / [...weights.values()].reduce((a, b) => a + b, 0);
  assert.ok(weighted(result) < weighted(uniform)); assert.ok(Math.abs(result.productiveAverageAfter! - weighted(result)) < 1e-7);
  assert.throws(() => simulateTerritories(input, { ...settings, radiusKm: 100 }), /raio|máximo/);
  const constrained = simulateTerritories(input, { ...settings, radiusKm: 750 });
  assert.deepEqual(constrained.seats[constrained.activeManagerKeys[0]], [-47, -23], 'hard radius prevents choosing the highest-production seat when a low-production shop would exceed it');
  assert.ok(constrained.maximumAfter <= 750);
  const feasible = simulateTerritories(input, { ...settings, radiusKm: 1000 });
  assert.equal(feasible.radiusAdvisory, false); assert.ok(feasible.maximumAfter <= 1000);
  assert.throws(() => simulateTerritories(input, { ...settings, protectedManagerKeys: [1, 2] }), /protegidas/);
  input.agencies.push({ ...structuredClone(input.agencies[0]), id: 'shared', locked: true, owners: [1, 2], stores: [] });
  assert.throws(() => simulateTerritories(input, settings), /vínculos compartilhados/);
});

test('both Excel reports record the new target, advisory radius and productive distance without obsolete capacity limits', async () => {
  const input = productiveFixture(), result = simulateTerritories(input, { ...flexibleOptions, managerKeys: [1, 2], maximumManagers: undefined, reductionPercent: 50 });
  const { buildRegionalImpactWorkbook } = await import('./territoryRegionalImpactExport.ts');
  const workbooks = await Promise.all([buildTerritorySimulationWorkbook(input, result), buildRegionalImpactWorkbook(input, result, { type: 'FeatureCollection', features: [] })]);
  for (const workbook of workbooks) {
    const page = workbook.getWorksheet('Resumo')!;
    const rows = new Map(page.getRows(2, page.rowCount - 1)!.map(row => [String(row.getCell(1).value), [row.getCell(2).value, row.getCell(3).value]]));
    assert.match(String(rows.get('Raio máximo (km)')![0]), /Orientativo/);
    assert.equal(rows.get('Redução da equipe solicitada (%)')![1], 50); assert.equal(rows.get('Transferências entre Gestões')![1], 'Permitidas');
    assert.deepEqual(rows.get('Distância média ponderada pela produção (km)'), [result.productiveAverageBefore, result.productiveAverageAfter]);
  }
  assert.ok(simulationSummaryRows(input, result).some(row => row.label === 'Distância média ponderada pela produção (km)' && row.after === result.productiveAverageAfter));
  const headers = workbooks[0].getWorksheet('Gerentes')!.getRow(1).values as string[];
  assert.ok(headers.includes('Situação na proposta')); assert.equal(headers.includes('Limite de lojas com tolerância'), false);
});

test('seat-state investigation reconciles participants, cross-state moves, same-state relocations and absorbed managers', () => {
  const input = fixture();
  input.managers[0].seatUf = ' ba '; input.managers[1].seatUf = 'PE'; input.managers[2].seatUf = 'MA';
  input.agencies[0].uf = 'BA'; input.agencies[1].uf = 'CE'; input.agencies[2].uf = 'BA'; input.agencies[3].uf = 'PE'; input.agencies[4].uf = 'MA';
  const result = simulateTerritories(input, { ...options, managerKeys: [1, 2, 3] });
  result.seatAgencies = { 1: '2', 2: '4' }; result.activeManagerKeys = [1, 2]; result.removedManagerKeys = [3];
  const original = structuredClone({ input, result }), data = simulationStateDistribution(input, result);
  assert.equal(data.beforeCount, 3); assert.equal(data.afterCount, 2); assert.equal(data.moved, 1); assert.equal(data.sameState, 1);
  assert.deepEqual(data.members.map(row => row.status), ['moved-state', 'same-state', 'absorbed']);
  assert.deepEqual(data.states.map(row => [row.uf, row.before, row.after, row.received, row.ceded, row.absorbed]), [
    ['BA', 1, 0, 0, 1, 0], ['CE', 0, 1, 1, 0, 0], ['MA', 1, 0, 0, 0, 1], ['PE', 1, 1, 0, 0, 0],
  ]);
  assert.equal(data.states.reduce((sum, row) => sum + row.before, 0), result.before.length);
  assert.equal(data.states.reduce((sum, row) => sum + row.after, 0), result.activeManagerKeys.length);
  assert.deepEqual({ input, result }, original);
});

test('state counts use seat agencies, never store municipalities; missing/conflicting UF cannot claim a confirmed move', () => {
  const input = fixture(); input.managers[0].seatAgencyId = '1'; input.agencies[0].uf = 'BA'; input.managers[1].seatUf = 'PE';
  const result = simulateTerritories(input, options);
  result.seatAgencies = { 1: '2' }; // Proposed agency has no registered UF.
  let data = simulationStateDistribution(input, result);
  assert.equal(data.beforeCount, 2); assert.equal(data.afterCount, 1); assert.equal(data.moved, 0); assert.equal(data.unknownAfter, 1);
  assert.equal(data.members[0].currentUf, 'BA'); assert.equal(data.members[0].proposedUf, null); assert.equal(data.members[0].status, 'unknown');
  assert.equal(data.members.some(row => row.key === 3), false, 'unselected managers stay outside the analytical scope');
  input.managers[0].seatUf = 'CE';
  data = simulationStateDistribution(input, result);
  assert.equal(data.members[0].currentUf, null, 'conflicting seat metadata remains unresolved');
  assert.equal(validSeatUf('zz'), null); assert.equal(validSeatUf('toString'), null); assert.equal(validSeatUf(' df '), 'DF');
});

test('on-screen summary matches Excel numeric indicators and the original frozen production totals', async () => {
  const input = fixture(), result = simulateTerritories(input, options), original = structuredClone({ input, result });
  const rows = simulationSummaryRows(input, result), workbook = await buildTerritorySimulationWorkbook(input, result);
  const page = workbook.getWorksheet('Resumo')!;
  const exported = new Map(page.getRows(2, page.rowCount - 1)!.map(row => [String(row.getCell(1).value), [row.getCell(2).value, row.getCell(3).value]]));
  for (const row of rows) if (exported.has(row.label)) assert.deepEqual([row.before, row.after], exported.get(row.label), row.label);
  assert.equal(rows.find(row => row.label === 'Crédito médio mensal')!.before, result.before.reduce((sum, row) => sum + row.credit, 0));
  assert.equal(rows.find(row => row.label === 'Distância média (km)')!.before, result.averageBefore, 'reuse the weighted core distance, not an average of manager averages');
  assert.deepEqual({ input, result }, original);
});

test('summary omits unavailable production and preserves missing break-even values', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  assert.equal(simulationSummaryRows(input, result).some(row => row.label.startsWith('Ativos no ponto')), false);
  const withoutProduction = simulationSummaryRows({ ...input, productionAvailable: false }, result);
  assert.equal(withoutProduction.some(row => row.unit === 'currency' || row.label.includes('médias mensais')), false);
  result.options.reduceManagers = true; result.activeManagerKeys = [1]; result.removedManagerKeys = [2];
  assert.deepEqual(simulationSummaryRows(input, result).find(row => row.label === 'Gerências absorvidas'), { label: 'Gerências absorvidas', before: 0, after: 1, unit: 'count' });
});

const options: SimulationOptions = { managerKeys: [1, 2], metrics: ['stores', 'credit', 'business', 'accounting'], priority: 100, preserve: 0, radiusKm: null, relocate: false };
test('compact manager list filters by seat status and region, sorts indicators, and keeps snapshot values intact', () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, managerKeys: [1, 2, 3] });
  input.managers[0].name = 'Água Centro';
  result.seatAgencies[2] = '4'; result.removedManagerKeys = [3];
  result.after.forEach(row => { row.stores = row.key === 1 ? 20 : row.key === 2 ? 40 : 0; });
  const original = structuredClone({ input, result }), rows = simulationManagerListRows(input, result);
  assert.deepEqual(rows.map(row => row.status), ['maintained', 'changed', 'absorbed']);
  assert.equal(rows[0].before, result.before[0]); assert.equal(rows[0].after, result.after[0]);
  assert.deepEqual(filterSimulationManagers(rows, 'agua', 'all', 'name').map(row => row.manager.key), [1]);
  assert.deepEqual(filterSimulationManagers(rows, 'Região 2', 'changed', 'name').map(row => row.manager.key), [2]);
  assert.deepEqual(filterSimulationManagers(rows, '', 'absorbed', 'name').map(row => row.manager.key), [3]);
  assert.deepEqual(filterSimulationManagers(rows, '', 'all', 'stores').map(row => row.manager.key), [2, 1, 3]);
  assert.deepEqual({ input, result }, original);
});

test('Sedes exports maintained/changed/absorbed status and driving km or labeled straight-line fallback', async () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, relocate: true });
  const changed = Number(Object.keys(result.seatAgencies)[0]);
  assert.ok(changed > 0);
  const routes: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { chave_supervisao: changed, distanceKm: 185.99275 },
    geometry: { type: 'LineString', coordinates: [[-48, -23], [-47, -22]] } }] };
  const workbook = await buildTerritorySimulationWorkbook(input, result, routes), page = workbook.getWorksheet('Sedes')!;
  const headers = new Map<string, number>(); page.getRow(1).eachCell((cell, index) => headers.set(String(cell.value), index));
  const row = page.getRow(result.after.findIndex(manager => manager.key === changed) + 2);
  assert.equal(row.getCell(headers.get('Situação da sede')!).value, 'Trocada');
  assert.equal(row.getCell(headers.get('Distância da troca de sede (km)')!).value, 185.99275);
  assert.equal(row.getCell(headers.get('Distância da troca de sede (km)')!).numFmt, '#,##0.0');
  const withoutRoutes = await buildTerritorySimulationWorkbook(input, result), missing = withoutRoutes.getWorksheet('Sedes')!.getRow(row.number);
  assert.equal(missing.getCell(headers.get('Distância da troca de sede (km)')!).value, straightLineKm(input.managers.find(manager => manager.key === changed)!.seat!, result.seats[changed]!));
  assert.equal(missing.getCell(headers.get('Situação da rota')!).value, 'Calculada · linha reta');
  const kept = await buildTerritorySimulationWorkbook(input, simulateTerritories(input, options));
  assert.equal(kept.getWorksheet('Sedes')!.getCell(2, headers.get('Situação da sede')!).value, 'Mantida');
  const absorbed = await buildTerritorySimulationWorkbook(input, { ...result, removedManagerKeys: [changed] }, routes);
  assert.equal(absorbed.getWorksheet('Sedes')!.getCell(row.number, headers.get('Situação da sede')!).value, 'Absorvida');
  assert.equal(absorbed.getWorksheet('Sedes')!.getCell(row.number, headers.get('Distância da troca de sede (km)')!).value, null);
});

test('map focus summary reuses the manager before/after values, moves and seat identities', () => {
  const input = fixture();
  input.managers[0].seatAgencyId = '1'; input.managers[0].seatAgencyName = 'Agência atual';
  const result = simulateTerritories(input, options);
  result.seatAgencies[1] = '2';
  const summary = simulationMapManagerSummary(input, result, 1)!;
  assert.equal(summary.before, result.before.find(row => row.key === 1));
  assert.equal(summary.after, result.after.find(row => row.key === 1));
  const portfolio = managerAgencies(input.agencies.filter(agency => result.assignments[agency.id] != null).map(agency => agencyComparison(agency, input, result)), 1);
  assert.equal(summary.received, portfolio.filter(row => row.movement === 'received').length);
  assert.equal(summary.ceded, portfolio.filter(row => row.movement === 'ceded').length);
  assert.equal(summary.currentSeat, '1 - Agência atual');
  assert.equal(summary.proposedSeat, '2 - Agência 2');
  assert.equal(simulationMapManagerSummary(input, result, 999), null);
  assert.equal(simulationMapManagerSummary(input, { ...result, removedManagerKeys: [1] }, 1)?.proposedSeat, 'Gerência absorvida');
});

test('comparison keeps all selected proposed regions available for map selection while focusing one', () => {
  const fc = (keys: number[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: keys.map(key => ({ type: 'Feature',
    properties: { chave_supervisao: key }, geometry: { type: 'Polygon', coordinates: [] } })) });
  const proposed = { areas: fc([1, 2, 3]) } as TerritoryData;
  const comparison = { mode: 'compare', proposed, currentLinks: fc([]), proposedLinks: fc([]), changes: fc([]) } as unknown as TerritorySimulationComparison;
  assert.deepEqual(simulationPresentationFeatures(comparison, [1, 2], 1).areas.features.map(feature => feature.properties?.chave_supervisao), [1, 2]);
});

function fixture(): SimulationData {
  return { period: 202610, productionPeriods: [202609, 202610], available: true, productionAvailable: true, municipalities: { type: 'FeatureCollection', features: [] },
    managers: [1, 2, 3].map(key => ({ key, name: `Gerente ${key}`, person: `Pessoa ${key}`, coordinator: `Coordenador ${key}`, areaManager: `Gestor ${key}`, coordinatorRegion: `Comercial III ${key}`, areaRegion: `Região ${key}`, seat: [-48, -23] })),
    agencies: [10, 5, 3, 2, 4].map((count, index) => ({ id: String(index + 1), name: `Agência ${index + 1}`, owner: index < 3 ? 1 : index === 3 ? 2 : 3,
      locked: false, position: [-48 + (index + 1) / 1000, -23], stores: Array.from({ length: count }, (_, n) => ({ id: `${index + 1}-${n}`, name: `Loja ${index}-${n}`, agencyId: String(index + 1), municipalityCode: '3550308',
        position: [-48 + (index + 1) / 1000, -23], credit: 100 + n, business: 10 + n, accounting: 200 + n, months: 2 })) })),
  };
}
test('simulation conserves whole agencies and production, improves balance and never exceeds the default maximum', () => {
  const input = fixture(), original = structuredClone(input);
  const result = simulateTerritories(input, options);
  assert.deepEqual(input, original, 'source data remains untouched');
  assert.ok(result.balanceAfter > result.balanceBefore);
  assert.ok(result.maximumAfter <= result.maximumBefore + 1e-7);
  assert.ok(result.movedAgencies > 0);
  assert.equal(result.assignments['5'], undefined, 'nonparticipant agency is excluded');
  for (const metric of ['stores', 'agencies', 'credit', 'business', 'accounting'] as const) {
    assert.equal(result.before.reduce((sum, row) => sum + row[metric], 0), result.after.reduce((sum, row) => sum + row[metric], 0));
  }
  assert.ok(result.after.every(row => row.agencies > 0));
  assert.deepEqual(simulateTerritories(input, options), result, 'result is deterministic');
});
test('agencies with missing store coordinates and ambiguous ownership cannot be moved', () => {
  const input = fixture(); input.agencies[0].stores[0].position = null; input.agencies[1].locked = true;
  const result = simulateTerritories(input, { ...options, relocate: true });
  assert.equal(result.assignments['1'], 1);
  assert.equal(result.assignments['2'], undefined);
  assert.deepEqual(result.seats[1], input.managers[0].seat);
  assert.ok(result.warnings.some(warning => warning.includes('vínculo compartilhado')));
  assert.ok(result.warnings.some(warning => warning.includes('sem coordenadas')));
});
test('seat suggestions are agencies in the resulting portfolio and respect the hard distance cap', () => {
  const input = fixture();
  const result = simulateTerritories(input, { ...options, relocate: true });
  assert.ok(result.movedSeats > 0);
  for (const [key, agencyId] of Object.entries(result.seatAgencies)) {
    assert.equal(result.assignments[agencyId], Number(key));
    assert.deepEqual(result.seats[Number(key)], input.agencies.find(a => a.id === agencyId)!.position);
  }
  assert.ok(result.maximumAfter <= result.radiusKm + 1e-7);
});
test('one-agency portfolios can swap without leaving a manager empty', () => {
  const input = fixture(); input.agencies = [input.agencies[0], input.agencies[3]];
  input.managers[0].seat = [-49, -23]; input.managers[1].seat = [-48, -23];
  input.agencies[0].stores.forEach(s => s.position = [-48, -23]); input.agencies[1].stores.forEach(s => s.position = [-49, -23]);
  const result = simulateTerritories(input, { ...options, priority: 0 });
  assert.equal(result.movedAgencies, 2); assert.equal(result.averageAfter, 0);
});
test('invalid criteria, participants and impossible radii produce actionable errors', () => {
  assert.throws(() => simulateTerritories(fixture(), { ...options, metrics: [] }), /critério/);
  assert.throws(() => simulateTerritories(fixture(), { ...options, managerKeys: [1] }), /dois gerentes/);
  assert.throws(() => simulateTerritories(fixture(), { ...options, managerKeys: [1, 99] }), /dois gerentes/);
  assert.throws(() => simulateTerritories(fixture(), { ...options, radiusKm: .001 }), /Não foi encontrada/);
  assert.throws(() => simulateTerritories(fixture(), { ...options, radiusKm: NaN }), /pesos/);
  assert.throws(() => simulateTerritories({ ...fixture(), productionAvailable: false }, options), /dois meses/);
  assert.doesNotThrow(() => simulateTerritories({ ...fixture(), productionAvailable: false }, { ...options, metrics: ['stores'] }));
  assert.equal(straightLineKm([-48, -23], [-48, -23]), 0);
});
test('good-store threshold is P75 of positive scoped production, including ties', () => {
  const input = fixture(); const shops = input.agencies.filter(a => a.owner !== 3).flatMap(a => a.stores);
  shops.forEach((s, i) => s.credit = i < 4 ? [0, 10, 20, 30][i] : 0);
  const result = simulateTerritories(input, { ...options, metrics: ['credit'] });
  assert.equal(result.thresholds.credit, 25);
  assert.equal(result.before.reduce((sum, row) => sum + row.good.credit, 0), 1);
});

test('negative production adjustments are conserved and do not create a false perfect-balance score', () => {
  const input = fixture(); input.agencies.forEach(a => a.stores.forEach(s => s.credit = -100));
  const result = simulateTerritories(input, { ...options, metrics: ['credit'] });
  assert.ok(result.balanceBefore < 100);
  assert.ok(result.balanceAfter > result.balanceBefore);
  assert.equal(result.before.reduce((sum, row) => sum + row.credit, 0), -2000);
  assert.equal(result.after.reduce((sum, row) => sum + row.credit, 0), -2000);
});
test('Excel compares current and simulated quantities side by side, matched by manager key', async () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const workbook = await buildTerritorySimulationWorkbook(input, { ...result, before: [...result.before].reverse() });
  assert.deepEqual(workbook.worksheets.map(s => s.name), ['Resumo', 'Gerentes', 'Movimentações', 'Sedes', 'Lojas']);
  assert.equal(workbook.getWorksheet('Lojas')!.rowCount, 21);
  const managers = workbook.getWorksheet('Gerentes')!;
  assert.equal(managers.rowCount, result.after.length + 1);
  assert.equal(managers.columnCount, 27);
  assert.equal(managers.getCell(1, 27).value, 'Faixa orientativa de lojas na proposta');
  assert.deepEqual(Array.from({ length: 4 }, (_, index) => managers.getCell(1, index + 1).value), ['Ger. Gestão', 'Ger. Comercial III', 'Ger. Comercial', 'Gerente comercial']);
  const headers = new Map<string, number>(); managers.getRow(1).eachCell((cell, column) => headers.set(String(cell.value), column));
  const comparisons = [
    ['Agências atuais', 'Agências simuladas', (row: typeof result.before[number]) => row.agencies],
    ['Lojas ativas atuais', 'Lojas ativas simuladas', (row: typeof result.before[number]) => row.stores],
    ['Crédito atual', 'Crédito simulado', (row: typeof result.before[number]) => row.credit],
    ['Trx. negócios atuais', 'Trx. negócios simuladas', (row: typeof result.before[number]) => row.business],
    ['Trx. contábeis atuais', 'Trx. contábeis simuladas', (row: typeof result.before[number]) => row.accounting],
    ['Lojas boas (crédito) atuais', 'Lojas boas (crédito) simuladas', (row: typeof result.before[number]) => row.good.credit],
    ['Km médio atual', 'Km médio simulado', (row: typeof result.before[number]) => row.averageKm],
    ['Lojas com coordenadas atuais', 'Lojas com coordenadas simuladas', (row: typeof result.before[number]) => row.mappedStores],
  ] as const;
  result.after.forEach((after, index) => {
    const before = result.before.find(row => row.key === after.key)!, row = managers.getRow(index + 2);
    const manager = input.managers.find(manager => manager.key === after.key)!;
    assert.equal(row.getCell(headers.get('Ger. Comercial')!).value, manager.name);
    assert.equal(row.getCell(headers.get('Gerente comercial')!).value, manager.person);
    assert.equal(row.getCell(headers.get('Ger. Comercial III')!).value, manager.coordinatorRegion);
    assert.equal(row.getCell(headers.get('Ger. Gestão')!).value, manager.areaRegion);
    for (const [currentHeader, simulatedHeader, read] of comparisons) {
      assert.equal(row.getCell(headers.get(currentHeader)!).value, read(before));
      assert.equal(row.getCell(headers.get(simulatedHeader)!).value, read(after));
    }
    assert.equal(row.getCell(headers.get('Lojas ativas atuais')!).numFmt, '#,##0');
  });
  for (const [label, field] of [['Agências participantes', 'agencies'], ['Lojas ativas participantes', 'stores']] as const) {
    const row = workbook.getWorksheet('Resumo')!.getRows(2, 10)!.find(row => row.getCell(1).value === label)!;
    assert.equal(row.getCell(2).value, result.before.reduce((sum, row) => sum + row[field], 0));
    assert.equal(row.getCell(3).value, result.after.reduce((sum, row) => sum + row[field], 0));
  }
  assert.equal(workbook.getWorksheet('Movimentações')!.rowCount, result.movedAgencies + 1);
  for (const title of ['Movimentações', 'Lojas']) {
    const page = workbook.getWorksheet(title)!;
    const identityStart = title === 'Movimentações' ? 3 : 1;
    assert.deepEqual(Array.from({ length: 8 }, (_, index) => page.getCell(1, identityStart + index).value), [
      'Ger. Gestão atual', 'Ger. Comercial III atual', 'Ger. Comercial atual', 'Gerente comercial atual',
      'Ger. Gestão simulado', 'Ger. Comercial III simulado', 'Ger. Comercial simulado', 'Gerente comercial simulado',
    ]);
    const columns = new Map<string, number>(); page.getRow(1).eachCell((cell, column) => columns.set(String(cell.value), column));
    page.eachRow((row, index) => {
      if (index === 1) return;
      for (const [supervision, coordinator, areaManager] of [
        ['Ger. Comercial atual', 'Ger. Comercial III atual', 'Ger. Gestão atual'],
        ['Ger. Comercial simulado', 'Ger. Comercial III simulado', 'Ger. Gestão simulado'],
      ]) {
        const manager = input.managers.find(manager => manager.name === row.getCell(columns.get(supervision)!).value)!;
        assert.equal(row.getCell(columns.get(coordinator)!).value, manager.coordinatorRegion);
        assert.equal(row.getCell(columns.get(areaManager)!).value, manager.areaRegion);
      }
    });
  }
  const bytes = await workbook.xlsx.writeBuffer(); assert.ok(bytes.byteLength > 5000);
  const excel = await import('exceljs'), restored = new (excel.default ?? excel).Workbook();
  await restored.xlsx.load(bytes);
  assert.deepEqual(restored.getWorksheet('Gerentes')!.getRow(1).values, managers.getRow(1).values);
  assert.deepEqual(restored.getWorksheet('Gerentes')!.getRow(2).values, managers.getRow(2).values);
  restored.worksheets.forEach(page => page.eachRow((row, rowNumber) => row.eachCell(cell => {
    if (rowNumber === 1 || typeof cell.value === 'number') {
      assert.equal(cell.alignment.horizontal, 'center', `${page.name}!${cell.address} horizontal alignment`);
      assert.equal(cell.alignment.vertical, 'middle', `${page.name}!${cell.address} vertical alignment`);
    }
  })));
});

test('Excel leaves unselected production classifications and missing distances blank', async () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, metrics: ['stores'] });
  result.before[0].averageKm = null;
  const workbook = await buildTerritorySimulationWorkbook(input, result), page = workbook.getWorksheet('Gerentes')!;
  const headers = new Map<string, number>(); page.getRow(1).eachCell((cell, column) => headers.set(String(cell.value), column));
  assert.equal(page.getCell(2, headers.get('Km médio atual')!).value, null);
  assert.equal(page.getCell(2, headers.get('Lojas boas (crédito) atuais')!).value, null);
  assert.equal(page.getCell(2, headers.get('Lojas boas (crédito) simuladas')!).value, null);
  assert.equal(typeof page.getCell(2, headers.get('Lojas ativas simuladas')!).value, 'number');
});

test('map preview reassigns store and agency ownership, updates card totals and preserves the real snapshot', () => {
  const input = fixture();
  input.municipalities.features = [{ type: 'Feature', properties: { municipalityCode: '3550308' }, geometry: { type: 'Polygon', coordinates: [[[-49,-24],[-48,-24],[-48,-23],[-49,-23],[-49,-24]]] } }];
  const fc = (features: GeoJSON.Feature[] = []): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
  const point = (owner: number, id: string, codAg: string, coordinates: [number, number]): GeoJSON.Feature => ({ type: 'Feature', properties: { chave_supervisao: owner, id, codAg }, geometry: { type: 'Point', coordinates } });
  const base: TerritoryData = { period: input.period, available: true, generatedAt: 'fixture', options: { gerencias: [], coordenacoes: [] }, missingGeometryCodes: [],
    summary: { managerCount: 3, storeCount: 24, agencyCount: 5, municipalityCount: 1, unmappedStoreCount: 0 },
    items: input.managers.map(manager => ({ chaveSupervisao: manager.key, nome: manager.name, gerenteComercial: manager.person, color: '#2563eb', municipalityCodes: ['3550308'], municipalityCount: 1,
      agencyCount: input.agencies.filter(a => a.owner === manager.key).length, storeCount: input.agencies.filter(a => a.owner === manager.key).flatMap(a => a.stores).length, unmappedStoreCount: 0 })),
    storePoints: fc(input.agencies.flatMap(a => a.stores.map(s => point(a.owner, s.id, a.id, s.position!)))),
    agencyPoints: fc(input.agencies.map(a => point(a.owner, a.id, a.id, a.position!))), areas: fc(), sharedMunicipalities: fc(),
  };
  const original = structuredClone(base), result = simulateTerritories(input, options);
  const preview = territorySimulationPreview(base, input, result);
  assert.deepEqual(base, original);
  for (const row of result.after) assert.equal(preview.items.find(item => item.chaveSupervisao === row.key)!.storeCount, row.stores);
  assert.ok(preview.storePoints.features.every(feature => Number(feature.properties?.chave_supervisao) === (result.assignments[String(feature.properties?.codAg)] ?? 3)));
  assert.equal(preview.items.find(item => item.chaveSupervisao === 3)!.storeCount, 4);
  assert.equal(preview.areas.features.length, 1);
  const winner = [...preview.items].sort((a, b) => b.storeCount - a.storeCount || a.chaveSupervisao - b.chaveSupervisao)[0];
  assert.equal(preview.areas.features[0].properties?.chave_supervisao, winner.chaveSupervisao);
  assert.deepEqual(preview.sharedMunicipalities.features[0].properties?.managerKeys.sort(), [1, 2, 3]);
  const moved = input.agencies.find(a => result.assignments[a.id] != null && a.owner !== result.assignments[a.id])!;
  assert.ok(moved);
  const source = '3550316';
  const votes = [{ key: moved.owner, agency: moved.id, count: 5 }];
  for (const [i, code] of [source, '3550324'].entries()) {
    const x = -48 + i;
    input.municipalities.features.push({ type: 'Feature',
      properties: { municipalityCode: code, coverage: i ? { source, method: 'boundary' } : { source, method: 'history', votes } },
      geometry: { type: 'Polygon', coordinates: [[[x,-24],[x+1,-24],[x+1,-23],[x,-23],[x,-24]]] } });
  }
  const extended = territorySimulationPreview(base, input, result);
  const inherited = extended.areas.features.find(f => f.id === result.assignments[moved.id])!;
  assert.ok([source, '3550324'].every(code => inherited.properties?.municipios.includes(code)));
  assert.deepEqual(extended.items, preview.items, 'history and inferred coverage never change active portfolios');
  const links = territorySimulationLinks(input, result, base);
  assert.equal(links.features.filter(feature => feature.geometry.type === 'Point').length, 2);
});

test('management hierarchy reconciles received, ceded and retained agencies with manager totals and good stores', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const source = structuredClone(input);
  const rows = input.agencies.filter(agency => result.assignments[agency.id] != null).map(agency => agencyComparison(agency, input, result));
  for (const key of result.options.managerKeys) {
    const details = managerAgencies(rows, key);
    const before = result.before.find(row => row.key === key)!, after = result.after.find(row => row.key === key)!;
    assert.equal(details.filter(row => row.movement !== 'received').length, before.agencies);
    assert.equal(details.filter(row => row.movement !== 'ceded').length, after.agencies);
    const current = details.filter(row => row.movement !== 'received').flatMap(row => row.agency.stores);
    const proposed = details.filter(row => row.movement !== 'ceded').flatMap(row => row.agency.stores);
    assert.equal(current.length, before.stores); assert.equal(proposed.length, after.stores);
    for (const metric of ['credit', 'business', 'accounting'] as const) {
      assert.equal(proposed.reduce((sum, store) => sum + store[metric], 0), after[metric]);
      assert.equal(proposed.filter(store => goodStoreMetrics(store, result).includes(metric)).length, after.good[metric]);
    }
    assert.ok(details.every(row => row.agency.owner === key || row.nextOwner === key));
  }
  assert.deepEqual(input, source);
});
test('agency and store focus preserve missing distances instead of showing zero and do not invent P75 classifications', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const agency = structuredClone(input.agencies[0]); agency.stores.forEach(store => store.position = null);
  const detail = agencyComparison(agency, input, result);
  assert.deepEqual(detail.before, { averageKm: null, maximumKm: null, mapped: 0 });
  assert.deepEqual(detail.after, { averageKm: null, maximumKm: null, mapped: 0 });
  assert.equal(storeDistance(input.agencies[0].stores[0], null), null);
  assert.deepEqual(goodStoreMetrics(input.agencies[0].stores[0], { ...result, thresholds: {} }), []);
});

test('comparison highlights transfers even when seats coincide and draws only the selected agency links', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const rows = simulationComparisonRows(input, result), moved = rows.find(row => row.transferred)!;
  assert.ok(moved.changed, 'same coordinates do not hide ownership changes');
  assert.equal(rows.some(row => row.agency.owner === 3), false, 'nonparticipants are excluded');
  const geometry = simulationComparisonGeometry(rows, moved, 'changes', false, new Map());
  assert.equal(geometry.data.features.filter(feature => feature.geometry.type === 'LineString').length, 1, 'coincident seats share one connection');
  assert.equal(geometry.data.features.filter(feature => feature.properties?.kind === 'seat').length, 1);
  const overview = simulationComparisonGeometry(rows, undefined, 'changes', false, new Map());
  assert.ok(overview.data.features.every(feature => feature.geometry.type === 'Point'));
  assert.equal(overview.labels.length, 0, 'overview does not overlay every manager label');
  const originalCount = moved.agency.stores.length;
  const agency = { ...moved.agency, stores: moved.agency.stores.map(store => ({ ...store, dataEncerramentoBacen: '2000-01-01' })) };
  const closed = simulationComparisonGeometry(rows, { ...moved, agency }, 'changes', true, new Map());
  assert.ok(originalCount > 0);
  assert.equal(agency.stores.length, originalCount);
  assert.ok(!closed.data.features.some(feature => feature.properties?.kind === 'store'));
});

test('comparison preserves current and proposed seats, changes caused by relocation and missing agency positions', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const agency = input.agencies.find(agency => result.assignments[agency.id] === agency.owner)!;
  result.seats[agency.owner] = [-48.1, -23.1];
  agency.position = null;
  const rows = simulationComparisonRows(input, result), selected = rows.find(row => row.agency.id === agency.id)!;
  assert.equal(selected.transferred, false); assert.equal(selected.changed, true);
  const geometry = simulationComparisonGeometry(rows, selected, 'changes', true, new Map());
  assert.equal(geometry.data.features.filter(feature => feature.geometry.type === 'LineString').length, 0, 'no invented agency coordinate');
  assert.equal(geometry.data.features.filter(feature => feature.properties?.kind === 'store').length, agency.stores.length);
  assert.equal(geometry.data.features.filter(feature => feature.properties?.kind === 'seat').length, 2);
  for (const [mode, expected] of [['current', selected.beforeSeat], ['proposed', selected.afterSeat]] as const) {
    const single = simulationComparisonGeometry(rows, selected, mode, false, new Map());
    assert.deepEqual(single.data.features.find(feature => feature.properties?.kind === 'seat')?.geometry, { type: 'Point', coordinates: expected });
  }
});

test('main map comparison unions one managers current and proposed portfolio without duplicating or moving business points', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const fc = (features: GeoJSON.Feature[] = []): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
  const point = (key: number, id: string, codAg: string, coordinates: [number, number]): GeoJSON.Feature => ({ type: 'Feature', properties: { chave_supervisao: key, id, codAg }, geometry: { type: 'Point', coordinates } });
  const current: TerritoryData = { period: input.period, available: true, generatedAt: 'current', options: { gerencias: [], coordenacoes: [] }, missingGeometryCodes: [],
    summary: { managerCount: 3, storeCount: 24, agencyCount: 5, municipalityCount: 1, unmappedStoreCount: 0 },
    items: input.managers.map(manager => ({ chaveSupervisao: manager.key, nome: manager.name, gerenteComercial: manager.person, color: '#2563eb', municipalityCodes: [], municipalityCount: 0,
      agencyCount: input.agencies.filter(a => a.owner === manager.key).length, storeCount: input.agencies.filter(a => a.owner === manager.key).flatMap(a => a.stores).length, unmappedStoreCount: 0 })),
    areas: fc(), sharedMunicipalities: fc(),
    storePoints: fc(input.agencies.flatMap(agency => agency.stores.map(store => point(agency.owner, store.id, agency.id, store.position!)))),
    agencyPoints: fc(input.agencies.map(agency => point(agency.owner, agency.id, agency.id, agency.position!))),
  };
  const original = structuredClone(current);
  const comparison: TerritorySimulationComparison = { mode: 'compare', current, proposed: territorySimulationPreview(current, input, result),
    currentLinks: territorySimulationLinks(input, result, current, false), proposedLinks: territorySimulationLinks(input, result, current), changes: territorySimulationChanges(input, result), showLinks: false };
  for (const key of result.options.managerKeys) {
    const agencies = input.agencies.filter(agency => agency.owner === key || result.assignments[agency.id] === key);
    const collection = simulationComparisonPoints(comparison, [key], 'store');
    const points = territoryOverlayPoints(collection, [key], 'loja');
    assert.equal(points.length, agencies.flatMap(agency => agency.stores).length);
    assert.equal(new Set(points.map(point => point.chaveLoja)).size, points.length);
    for (const point of points) assert.deepEqual(point.lngLat, input.agencies.flatMap(agency => agency.stores).find(store => store.id === point.chaveLoja)!.position);
    const presentation = simulationPresentationFeatures(comparison, result.options.managerKeys, key);
    assert.ok(presentation.links.features.every(feature => feature.properties?.chave_supervisao === key));
    assert.equal(presentation.links.features.filter(feature => feature.geometry.type === 'Point').length, 1, 'unchanged seat appears once');
    assert.ok(presentation.changes.features.every(feature => feature.properties?.currentKey === key || feature.properties?.proposedKey === key));
  }
  assert.deepEqual(current, original);
  assert.ok(comparison.changes.features.every(feature => feature.properties?.currentKey !== feature.properties?.proposedKey));
  assert.deepEqual(simulationComparisonPoints(comparison, [], 'agency').features, []);
  assert.deepEqual(simulationPresentationFeatures(comparison, []).links.features, []);
});

test('main map keeps both real seat positions when relocating and separates current and proposed modes', () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, relocate: true });
  const base = { items: input.managers.map(manager => ({ chaveSupervisao: manager.key, color: '#2563eb' })) } as TerritoryData;
  const comparison = { current: { areas: { features: [] } }, proposed: { areas: { features: [] } },
    currentLinks: territorySimulationLinks(input, result, base, false), proposedLinks: territorySimulationLinks(input, result, base), changes: territorySimulationChanges(input, result), mode: 'compare' } as TerritorySimulationComparison;
  for (const key of result.options.managerKeys) {
    const before = comparison.currentLinks.features.find(feature => feature.geometry.type === 'Point' && feature.properties?.chave_supervisao === key)!;
    const after = comparison.proposedLinks.features.find(feature => feature.geometry.type === 'Point' && feature.properties?.chave_supervisao === key)!;
    assert.deepEqual(before.geometry, { type: 'Point', coordinates: input.managers.find(manager => manager.key === key)!.seat });
    assert.deepEqual(after.geometry, { type: 'Point', coordinates: result.seats[key] });
    const both = simulationPresentationFeatures(comparison, [key]);
    assert.equal(both.links.features.filter(feature => feature.geometry.type === 'Point').length, before.properties?.relocated ? 2 : 1);
    for (const mode of ['current', 'proposed'] as const) {
      const single = simulationPresentationFeatures({ ...comparison, mode }, [key]);
      assert.ok(single.links.features.every(feature => feature.properties?.view === mode));
      assert.equal(single.links.features.filter(feature => feature.geometry.type === 'Point').length, 1);
    }
  }
});
