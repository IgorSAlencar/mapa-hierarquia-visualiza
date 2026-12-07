import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, type SimulationData, type SimulationOptions } from './territorySimulation.ts';
import { buildRegionalImpact, regionalBalance, regionalImpactRows, regionalSeatDistance, sortRegionalSeatKeys } from './territoryRegionalImpact.ts';
import { buildRegionalImpactWorkbook } from './territoryRegionalImpactExport.ts';

const options: SimulationOptions = { managerKeys: [1, 2, 3], metrics: ['stores', 'credit'], priority: 100, preserve: 0, radiusKm: 1000, relocate: false };
function fixture(): SimulationData {
  return { period: 202611, productionPeriods: [202610, 202611], available: true, productionAvailable: true,
    municipalities: { type: 'FeatureCollection', features: [] },
    managers: [1, 2, 3, 4].map(key => ({ key, name: `Supervisão ${key}`, person: `Responsável ${key}`, seat: [-48, -23],
      areaManagerKey: key < 3 || key === 4 ? 10 : 20, areaRegion: key < 3 || key === 4 ? 'NORDESTE' : 'SUL',
      areaManager: 'Pessoa Gestão', coordinator: 'Pessoa Coordenação', coordinatorKey: 100, coordinatorRegion: 'COMERCIAL',
      seatAgencyId: String(key), seatAgencyName: `Agência ${key}` })),
    agencies: [9, 1, 2, 3].map((count, index) => ({ id: String(index + 1), name: `Agência ${index + 1}`, owner: index + 1,
      position: [-48 + index / 100, -23], locked: false, stores: Array.from({ length: count }, (_, n) => ({ id: `${index}-${n}`,
        name: `Loja ${index}-${n}`, agencyId: String(index + 1), municipalityCode: '3550308', position: [-48 + index / 100, -23],
        credit: 100 + n, business: 10, accounting: 200, breakEven: .5, months: 2 })) })),
  };
}
const noRoutes: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const road = (key: number, km: number): GeoJSON.Feature => ({ type: 'Feature', properties: { chave_supervisao: key, distanceKm: km },
  geometry: { type: 'LineString', coordinates: [[-48, -23], [-47, -23]] } });

test('seat-change rows sort by numeric driving kilometres with unavailable routes last and no snapshot mutation', () => {
  const input = fixture(), keys = [4, 3, 2, 1], routes = { ...noRoutes, features: [road(1, 900), road(2, 1000), road(3, 0), road(4, NaN)] };
  const original = structuredClone({ input, keys, routes });
  assert.deepEqual(sortRegionalSeatKeys(keys, input, routes, 'distance-desc'), [2, 1, 3, 4]);
  assert.deepEqual(sortRegionalSeatKeys(keys, input, routes, 'distance-asc'), [3, 1, 2, 4]);
  assert.deepEqual(sortRegionalSeatKeys(keys, input, routes, 'name'), [1, 2, 3, 4]);
  assert.deepEqual(sortRegionalSeatKeys([2, 1, 4, 3], input, { ...noRoutes, features: [road(1, 12), road(2, 12), road(3, -1)] }, 'distance-asc'), [1, 2, 3, 4]);
  assert.deepEqual({ input, keys, routes }, original);
});

test('regional seat filters distinguish relocations, maintained seats and absorbed managers while combining hierarchy and search', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  result.seatAgencies = { 1: '2' }; result.activeManagerKeys = [1, 2]; result.removedManagerKeys = [3];
  const report = buildRegionalImpact(input, result), original = structuredClone(report), roads = { ...noRoutes, features: [road(1, 123.45)] };
  const filters = { level: 'manager' as const, area: 'all', status: 'all', search: '', seats: 'all' as const, sort: 'name' as const };
  const all = regionalImpactRows(report.regions, roads, filters);
  assert.deepEqual(all.counts, { all: 3, changed: 1, maintained: 1, absorbed: 1 });
  assert.deepEqual(regionalImpactRows(report.regions, roads, { ...filters, seats: 'changed' }).rows.map(row => row.keys[0]), [1]);
  assert.deepEqual(regionalImpactRows(report.regions, roads, { ...filters, seats: 'maintained' }).rows.map(row => row.keys[0]), [2]);
  assert.deepEqual(regionalImpactRows(report.regions, roads, { ...filters, seats: 'absorbed' }).rows.map(row => row.keys[0]), [3]);
  const searched = regionalImpactRows(report.regions, roads, { ...filters, search: 'responsavel 2', seats: 'changed' });
  assert.equal(searched.rows.length, 0); assert.deepEqual(searched.counts, { all: 1, changed: 0, maintained: 1, absorbed: 0 });
  const northeast = report.regions.find(row => row.level === 'area' && row.name === 'NORDESTE')!;
  assert.deepEqual(regionalImpactRows(report.regions, roads, { ...filters, area: northeast.id }).rows.map(row => row.keys[0]), [1, 2]);
  const coordination = regionalImpactRows(report.regions, roads, { ...filters, level: 'coordination', seats: 'changed' });
  assert.equal(coordination.rows.length, 1); assert.equal(coordination.rows[0].area, 'NORDESTE');
  assert.equal(coordination.roads.get(coordination.rows[0].id)!.km, 123.45);
  assert.deepEqual(report, original);
});

test('regional ordering prioritizes changed-seat counts or complete driving totals and never treats missing/partial routes as zero', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  result.seatAgencies = { 1: '2', 2: '1', 3: '3' };
  const report = buildRegionalImpact(input, result), filters = { level: 'area' as const, area: 'all', status: 'all', search: '', seats: 'all' as const, sort: 'road-desc' as const };
  const complete = { ...noRoutes, features: [road(1, 900), road(2, 1000), road(3, 0)] };
  assert.deepEqual(regionalImpactRows(report.regions, complete, filters).rows.map(row => row.name), ['NORDESTE', 'SUL']);
  assert.deepEqual(regionalImpactRows(report.regions, complete, { ...filters, sort: 'road-asc' }).rows.map(row => row.name), ['SUL', 'NORDESTE']);
  const partial = { ...noRoutes, features: [road(1, 9000), road(3, 10)] };
  for (const sort of ['road-desc', 'road-asc'] as const) {
    const { rows, roads } = regionalImpactRows(report.regions, partial, { ...filters, sort });
    assert.deepEqual(rows.map(row => row.name), ['SUL', 'NORDESTE']);
    assert.deepEqual(roads.get(rows[1].id), { total: 2, calculated: 1, km: 9000 });
  }
  assert.deepEqual(regionalImpactRows(report.regions, noRoutes, { ...filters, sort: 'seat-changes' }).rows.map(row => row.name), ['NORDESTE', 'SUL']);
});

test('regional distance is weighted by measured stores and regressions remain visible despite a global improvement', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  result.before.forEach(row => { row.mappedStores = row.key === 1 ? 9 : 1; row.averageKm = row.key === 1 ? 100 : 10; row.maximumKm = row.averageKm; });
  result.after.forEach(row => { row.mappedStores = row.key === 1 ? 9 : 1; row.averageKm = row.key === 1 ? 50 : row.key === 2 ? 20 : 10; row.maximumKm = row.averageKm; });
  const report = buildRegionalImpact(input, result), northeast = report.regions.find(node => node.level === 'area' && node.name === 'NORDESTE')!;
  assert.equal(report.overall.before.averageKm, 920 / 11);
  assert.equal(northeast.before.averageKm, 91);
  assert.equal(northeast.after.averageKm, 47);
  assert.equal(northeast.improvedManagers, 1); assert.equal(northeast.worsenedManagers, 1);
  assert.equal(northeast.status, 'mixed'); assert.match(northeast.reasons.join(' '), /distância média maior/);
  assert.equal(report.overall.before.balance, result.balanceBefore); assert.equal(report.overall.after.balance, result.balanceAfter);
});

test('regional scope distinguishes unselected managers and shared agencies and never groups regions by a person name', () => {
  const input = fixture(); input.agencies.push({ ...input.agencies[0], id: 'shared', locked: true, owners: [1, 2] });
  const result = simulateTerritories(input, options), report = buildRegionalImpact(input, result);
  assert.equal(report.overall.universeCount, 4); assert.equal(report.overall.before.managers, 3); assert.equal(report.overall.partial, true);
  assert.equal(report.excludedSharedAgencies, 1); assert.equal(report.overall.before.stores, 12);
  const northeast = report.regions.find(node => node.level === 'area' && node.name === 'NORDESTE')!;
  assert.equal(northeast.universeCount, 3); assert.equal(northeast.keys.length, 2); assert.equal(northeast.partial, true);
  const coordinations = report.regions.filter(node => node.level === 'coordination');
  assert.equal(coordinations.length, 2); assert.notEqual(coordinations[0].id, coordinations[1].id, 'equal coordinator keys in distinct Gestões stay separate');
  assert.equal(report.regions.some(node => node.name === 'Pessoa Gestão' || node.name === 'Pessoa Coordenação'), false);
  input.managers[0].areaRegion = ''; input.managers[0].coordinatorRegion = '';
  const missing = buildRegionalImpact(input, result);
  assert.equal(missing.overall.hierarchyIncomplete, true); assert.ok(missing.regions.some(node => node.name === 'Comercial III não informado'));
});

test('regional transfers count both ends locally, once globally, and after totals follow the new responsible manager', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  result.assignments = { '1': 3, '2': 2, '3': 1 };
  const first = structuredClone(result.before.find(row => row.key === 1)!); const third = structuredClone(result.before.find(row => row.key === 3)!);
  result.after = result.before.map(row => row.key === 1 ? { ...third, key: 1 } : row.key === 3 ? { ...first, key: 3 } : structuredClone(row));
  const report = buildRegionalImpact(input, result), areas = report.regions.filter(node => node.level === 'area');
  assert.equal(report.overall.movedAgencies, 2); assert.equal(report.overall.received, 0); assert.equal(report.overall.ceded, 0);
  assert.equal(areas.reduce((sum, node) => sum + node.movedAgencies, 0), 4);
  assert.ok(areas.every(node => node.received === 1 && node.ceded === 1));
  assert.equal(areas.reduce((sum, node) => sum + node.after.stores, 0), report.overall.after.stores);
  assert.equal(areas.reduce((sum, node) => sum + node.after.credit!, 0), report.overall.after.credit);
});

test('an absorbed manager reduces only participant and scope headcounts, leaving unselected portfolios outside the volumes', () => {
  const input = fixture(); input.managers.forEach(manager => { manager.areaManagerKey = 10; manager.areaRegion = 'NORDESTE'; });
  const result = simulateTerritories(input, { ...options, reduceManagers: true, maximumManagers: 1, storeTolerancePercent: 100 });
  const report = buildRegionalImpact(input, result);
  assert.equal(report.overall.before.managers, 3); assert.equal(report.overall.after.managers, 1);
  assert.equal(report.overall.universeAfter, 2); assert.equal(report.overall.after.stores, 12); assert.equal(report.overall.absorbed, 2);
  assert.equal(report.overall.overCapacity, 0);
  assert.equal(report.regions.filter(node => node.level === 'manager' && node.status === 'redistributed').length, 2);
  assert.equal(report.overall.reasons.includes('Equilíbrio maior'), false, 'a one-person index is not evidence of better allocation');
});

test('regional Jain uses the selected dimensions, omits zero dimensions and is never assigned to an individual manager', () => {
  const input = fixture(), result = simulateTerritories(input, options), rows = result.before.slice(0, 2).map((row, index) => ({ ...row, stores: index ? 3 : 1 }));
  assert.equal(regionalBalance(rows, ['stores']), 80);
  assert.equal(regionalBalance(rows.map(row => ({ ...row, credit: 0, good: { credit: 0 } })), ['stores', 'credit']), 80);
  assert.equal(regionalBalance(rows.map(row => ({ ...row, credit: 0, good: { credit: 0 } })), ['credit']), null);
  assert.ok(buildRegionalImpact(input, result).regions.filter(node => node.level === 'manager').every(node => node.before.balance === null && node.after.balance === null));
});

test('capacity review includes the fixed shared portfolio, matching the simulator constraint', () => {
  const input = fixture(), result = simulateTerritories(input, options);
  input.agencies.push({ ...input.agencies[0], id: 'shared', locked: true });
  result.options.reduceManagers = true;
  result.capacity = result.after.map(row => ({ key: row.key, targetStores: row.stores, maximumStores: row.stores + 1 }));
  const report = buildRegionalImpact(input, result);
  assert.equal(report.overall.overCapacity, 1);
  assert.equal(report.overall.after.stores, 12, 'fixed shared stores are not added to the redistributed volumes');
  assert.equal(report.overall.status === 'attention' || report.overall.status === 'mixed', true);
});

test('missing production or measured distance remains unknown rather than a zero production or zero-distance gain', () => {
  const input = fixture(); input.productionAvailable = false;
  const result = simulateTerritories(input, { ...options, metrics: ['stores'] });
  result.before.find(row => row.key === 3)!.averageKm = null; result.before.find(row => row.key === 3)!.maximumKm = null; result.before.find(row => row.key === 3)!.mappedStores = 0;
  result.after.find(row => row.key === 3)!.averageKm = null; result.after.find(row => row.key === 3)!.maximumKm = null; result.after.find(row => row.key === 3)!.mappedStores = 0;
  const report = buildRegionalImpact(input, result), south = report.regions.find(node => node.level === 'area' && node.name === 'SUL')!;
  assert.equal(report.overall.after.credit, null); assert.equal(south.before.averageKm, null); assert.equal(south.after.maximumKm, null);
  assert.equal(south.improvedManagers, 0); assert.equal(south.worsenedManagers, 0);
});

test('driving kilometres disclose partial route coverage and never replace an unavailable route with zero', () => {
  const input = fixture(), result = simulateTerritories(input, options); result.seatAgencies = { 1: '2', 2: '1' };
  const report = buildRegionalImpact(input, result), routes = { ...noRoutes, features: [road(1, 123.45), road(2, NaN), road(3, 900)] };
  assert.deepEqual(regionalSeatDistance(report.overall, routes), { total: 2, calculated: 1, km: 123.45 });
  assert.deepEqual(regionalSeatDistance(report.overall, noRoutes), { total: 2, calculated: 0, km: null });
});

test('separate Excel preserves regional names, numeric current/proposal/delta, centered headings and real route coverage without mutating the simulation', async () => {
  const input = fixture(), result = simulateTerritories(input, options); result.seatAgencies = { 1: '2', 2: '1' };
  const original = structuredClone({ input, result });
  const workbook = await buildRegionalImpactWorkbook(input, result, { ...noRoutes, features: [road(1, 123.45)] });
  assert.deepEqual(workbook.worksheets.map(page => page.name), ['Resumo', 'Ger. Gestão', 'Comercial III', 'Ger. Comercial', 'Sedes']);
  const page = workbook.getWorksheet('Ger. Comercial')!, columns = new Map<string, number>();
  page.getRow(1).eachCell((cell, index) => { columns.set(String(cell.value), index); assert.equal(cell.alignment.horizontal, 'center'); });
  const row = page.getRows(2, page.rowCount - 1)!.find(row => row.getCell(3).value === 'Supervisão 1')!;
  assert.equal(row.getCell(1).value, 'NORDESTE'); assert.equal(row.getCell(2).value, 'COMERCIAL'); assert.equal(row.getCell(4).value, 'Responsável 1');
  const before = result.before.find(row => row.key === 1)!, after = result.after.find(row => row.key === 1)!;
  for (const [label, value] of [['Lojas ativas · atual', before.stores], ['Lojas ativas · proposta', after.stores], ['Lojas ativas · variação', after.stores - before.stores]] as const) {
    const cell = row.getCell(columns.get(label)!); assert.equal(cell.value, value); assert.equal(cell.alignment.horizontal, 'center'); assert.equal(cell.numFmt, '#,##0');
  }
  assert.equal(row.getCell(columns.get('Índice de equilíbrio · atual')!).value, null);
  const seats = workbook.getWorksheet('Sedes')!;
  assert.equal(seats.getCell(2, 7).value, 123.45); assert.equal(seats.getCell(3, 7).value, 0); assert.equal(seats.getCell(3, 8).value, 'Calculada · linha reta');
  const Excel = await import('exceljs'), reloaded = new (Excel.default ?? Excel).Workbook();
  await reloaded.xlsx.load(await workbook.xlsx.writeBuffer());
  assert.equal(reloaded.getWorksheet('Ger. Comercial')!.getCell(row.number, columns.get('Lojas ativas · atual')!).value, before.stores);
  assert.deepEqual({ input, result }, original);
});
