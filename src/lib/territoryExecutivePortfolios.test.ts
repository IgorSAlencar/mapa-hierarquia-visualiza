import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, type SimulationData, type SimulationResult } from './territorySimulation.ts';
import { organizeExecutivePortfolios, executiveGroupingSnapshot, executiveTotals } from './territoryExecutivePortfolios.ts';
import { executiveMapKeys, executiveStateDistribution, registeredStoreUf } from './territoryExecutiveStates.ts';
import { executiveCurrentMapColors, executiveCurrentMapGroups, executiveMapColors, executiveOperationPointFilter, filterExecutivePoints } from './territoryExecutiveMap.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';
import { buildRegionalImpactWorkbook } from './territoryRegionalImpactExport.ts';
import { buildExecutiveDistributionWorkbook } from './territoryExecutiveExport.ts';
import type { TerritoryData } from './territoryApi';

function fixture() {
  const positions: [number, number][] = [[-39, -12], [-42, -5], [-48, -16], [-50, -25]];
  const ufs = ['BA', 'PI', 'GO', 'PR'], codes = ['2927408', '2211001', '5208707', '4106902'];
  const input: SimulationData = { period: 202611, productionPeriods: [202610, 202611], available: true, productionAvailable: true,
    municipalities: { type: 'FeatureCollection', features: [] },
    managers: Array.from({ length: 12 }, (_, i) => ({ key: i + 1, name: `SUPERVISÃO ${String(i + 1).padStart(3, '0')}`, person: `Pessoa ${i + 1}`,
      areaManagerKey: i % 2 + 2, areaRegion: `GERENCIA DE AREA 0${i % 2 + 2}`, coordinatorKey: i % 3 + 10, coordinatorRegion: `COMERCIAL III ${i % 3 + 1}`,
      seat: [positions[Math.floor(i / 3)][0] + i % 3 * .03, positions[Math.floor(i / 3)][1]], seatUf: ufs[Math.floor(i / 3)], seatAgencyId: `${i + 1}-0`, seatAgencyName: `Sede ${i + 1}` })), agencies: [] };
  input.agencies = input.managers.flatMap(manager => [0, 1].map(index => {
    const id = `${manager.key}-${index}`, cluster = Math.floor((manager.key - 1) / 3);
    return { id, name: `Agência ${id}`, owner: manager.key, locked: false, uf: ufs[cluster], position: [manager.seat![0] + index * .002, manager.seat![1]] as [number, number],
      stores: Array.from({ length: 3 }, (_, store) => ({ id: `${id}-${store}`, name: `Loja ${id}-${store}`, agencyId: id, municipalityCode: codes[cluster],
        position: [manager.seat![0] + store * .001, manager.seat![1]] as [number, number], credit: manager.key * 1000, business: manager.key * 10,
        accounting: manager.key * 100, breakEven: store % 2, months: 2 })) };
  }));
  const result = simulateTerritories(input, { managerKeys: input.managers.map(manager => manager.key), metrics: ['stores', 'credit', 'business', 'breakEven'],
    priority: 60, preserve: 100, relocate: false, radiusKm: null, flexibleConsolidation: true, productiveProximity: true, allowCrossGestao: true });
  return { input, result };
}

test('four executive portfolios ignore area 02/03 boundaries, preserve whole proposed manager portfolios and all primary outputs', () => {
  const { input, result } = fixture(), original = structuredClone({ input, result });
  const proposal = organizeExecutivePortfolios(input, result, { level: 'area', count: 4 });
  assert.equal(proposal.groups.length, 4); assert.equal(proposal.originalGroupCount, 2);
  assert.deepEqual(proposal.groups.flatMap(group => group.managerKeys).sort((a, b) => a - b), result.activeManagerKeys);
  assert.ok(proposal.groups.every(group => group.managerKeys.length === 3 && group.originNames.length === 2));
  assert.equal(Object.keys(proposal.assignments).length, 12);
  const total = executiveTotals(result.after);
  for (const metric of ['managers', 'agencies', 'stores', 'credit', 'business', 'accounting', 'breakEven'] as const)
    assert.equal(proposal.groups.reduce((sum, group) => sum + group.totals[metric]!, 0), total[metric]);
  assert.deepEqual({ input, result }, original);
  assert.deepEqual(organizeExecutivePortfolios(input, result, { level: 'area', count: 4 }), proposal);
  input.managers.forEach(manager => { manager.areaManagerKey = 99; manager.areaRegion = 'Rótulo alterado'; });
  assert.deepEqual(organizeExecutivePortfolios(input, result, { level: 'area', count: 4 }).assignments, proposal.assignments, 'existing hierarchy never constrains the new geography');
});

test('opposite geographic concentrations cannot be mixed to improve business balance when four portfolios can keep them apart', () => {
  const { input, result } = fixture();
  result.after.forEach(row => row.credit = row.key <= 3 ? 100_000_000 : 1);
  const proposal = organizeExecutivePortfolios(input, result, { level: 'coordination', count: 4, maximumSpanKm: 50 });
  assert.equal(proposal.naturalClusters, 4);
  for (const group of proposal.groups) {
    assert.equal(new Set(group.managerKeys.map(key => Math.floor((key - 1) / 3))).size, 1);
    assert.ok(group.spanKm! < 50);
  }
  assert.ok(proposal.groups.every(group => !group.warnings.some(warning => warning.includes('núcleos geográficos separados'))));
  const fewer = organizeExecutivePortfolios(input, result, { level: 'area', count: 2 });
  assert.equal(fewer.groups.length, 2); assert.ok(fewer.warnings.some(warning => warning.includes('4 núcleos')));
  assert.ok(fewer.groups.some(group => group.warnings.some(warning => warning.includes('núcleos geográficos separados'))));
  assert.throws(() => organizeExecutivePortfolios(input, result, { level: 'area', count: 2, maximumSpanKm: 50 }), /distância máxima/);
});

test('all valid target counts, absorbed managers, no coordinates and zero production remain explicit and auditable', () => {
  const { input, result } = fixture();
  result.activeManagerKeys = result.activeManagerKeys.filter(key => key !== 12); result.removedManagerKeys = [12];
  for (const count of [1, 4, 11]) {
    const proposal = organizeExecutivePortfolios(input, result, { level: 'coordination', count });
    assert.equal(proposal.groups.length, count); assert.ok(proposal.groups.every(group => group.managerKeys.length)); assert.equal(proposal.assignments[12], undefined);
  }
  delete result.seats[1];
  const missing = organizeExecutivePortfolios(input, result, { level: 'area', count: 4 });
  assert.equal(missing.groups.reduce((sum, group) => sum + group.unknownSeats, 0), 1);
  assert.ok(missing.warnings.some(warning => warning.includes('sem sede proposta válida')));
  result.options.metrics = ['credit']; result.after.forEach(row => { row.credit = 0; row.good.credit = 0; });
  assert.equal(organizeExecutivePortfolios(input, result, { level: 'area', count: 4 }).balanceAfter, null);
  for (const count of [0, 12, 2.5, NaN]) assert.throws(() => organizeExecutivePortfolios(input, result, { level: 'area', count }), /quantidade inteira/);
  assert.throws(() => organizeExecutivePortfolios(input, result, { level: 'area', count: 4, maximumSpanKm: -2 }), /distância máxima/);
});

test('neighboring managers are balanced by the selected products when geography leaves room for a fairer split', () => {
  const { input, result } = fixture(); result.options.metrics = ['credit'];
  input.managers.forEach((manager, index) => { result.seats[manager.key] = [-45 + index * .01, -20]; manager.areaManagerKey = index % 2 + 2; manager.areaRegion = `GERENCIA DE AREA 0${index % 2 + 2}`; });
  result.after.forEach(row => { row.credit = [1, 7].includes(row.key) ? 100_000 : 1_000; row.good.credit = [1, 7].includes(row.key) ? 6 : 0; });
  const proposal = organizeExecutivePortfolios(input, result, { level: 'area', count: 2 });
  assert.ok(proposal.balanceAfter! > proposal.balanceBefore! + 20, 'business load improves when adjacent boundaries can move');
  assert.ok(proposal.balanceAfter! > 95);
  for (const group of proposal.groups) {
    assert.ok(group.spanKm! < 20);
    const sorted = [...group.managerKeys].sort((a, b) => a - b);
    assert.ok(sorted.every((key, index) => !index || key === sorted[index - 1] + 1), 'the geographically ordered neighboring group remains connected');
  }
});

function managementFixture() {
  const { input, result } = fixture();
  // Synthetic approved first stage: 48 managers from areas 02/03, with an isolated
  // small UF, two whole-state teams and a large state that must be split.
  const points: [number, number][] = [[-39, -12], [-42, -5], [-48, -16], [-50, -25]];
  const ufs = ['BA', 'PI', 'GO', 'PR'];
  const cluster = (index: number) => index < 1 ? 0 : index < 12 ? 1 : index < 24 ? 2 : 3;
  const template = input.managers[0], row = result.after[0];
  input.managers = Array.from({ length: 48 }, (_, index) => ({ ...template, key: index + 1,
    name: `GERENTE ${index + 1}`, areaManagerKey: index % 2 + 2, areaRegion: `GERENCIA DE AREA 0${index % 2 + 2}`,
    seatUf: ufs[cluster(index)], seatAgencyId: undefined, seat: [points[cluster(index)][0] + index * .01, points[cluster(index)][1]] as [number, number] }));
  result.activeManagerKeys = input.managers.map(manager => manager.key);
  result.options.managerKeys = [...result.activeManagerKeys];
  result.options.metrics = ['credit'];
  result.seats = Object.fromEntries(input.managers.map(manager => [manager.key, manager.seat!]));
  result.seatAgencies = {};
  result.after = input.managers.map((manager, index) => ({ ...row, key: manager.key,
    agencies: 20 + Number(index < 41), stores: 135 + Number(index < 12), credit: 1000, good: { credit: 100 } }));
  result.before = structuredClone(result.after);
  return { input, result };
}

test('48 simulated area 02/03 managers form four viable teams, keep whole states and split the large state geographically', () => {
  const { input, result } = managementFixture(), original = structuredClone({ input, result });
  const proposal = organizeExecutivePortfolios(input, result, { level: 'area', count: 4 });
  assert.deepEqual(proposal.groups.map(group => group.totals.managers).sort((a, b) => a - b), [12, 12, 12, 12]);
  assert.equal(proposal.balanceAfter, 100);
  const bahia = proposal.groups.find(group => group.states.includes('BA'))!;
  assert.deepEqual(bahia.states, ['BA', 'PI'], 'the isolated manager joins the nearest state team instead of becoming a portfolio');
  assert.ok(proposal.groups.some(group => group.states.join() === 'GO' && group.totals.managers === 12));
  const parana = proposal.groups.filter(group => group.states.join() === 'PR');
  assert.equal(parana.length, 2);
  for (const group of parana) assert.equal(Math.max(...group.managerKeys) - Math.min(...group.managerKeys), 11, 'partial-state teams are adjacent geographic pieces');
  assert.equal(proposal.groups.reduce((sum, group) => sum + group.totals.agencies, 0), 1001);
  assert.equal(proposal.groups.reduce((sum, group) => sum + group.totals.stores, 0), 6492);
  assert.deepEqual({ input, result }, original);
  assert.deepEqual(organizeExecutivePortfolios(executiveGroupingSnapshot(input), result, { level: 'area', count: 4 }), proposal);
  assert.deepEqual(organizeExecutivePortfolios(input, result, { level: 'area', count: 4 }), proposal);
});

test('management team and shop loads remain meaningful even when only production is selected', () => {
  const { input, result } = managementFixture();
  input.managers.forEach((manager, index) => { manager.seatUf = 'SP'; result.seats[manager.key] = [-47 + index * .005, -23]; });
  result.after.forEach((row, index) => { row.stores = index < 24 ? 20 : 100; row.credit = index < 2 ? 100_000 : 1; row.good.credit = 0; });
  const proposal = organizeExecutivePortfolios(input, result, { level: 'coordination', count: 4 });
  assert.ok(proposal.groups.every(group => group.totals.managers >= 6), 'production cannot create singleton management teams');
  assert.ok(proposal.groups.every(group => group.totals.managers <= 18), 'the dense low-production team is also divided');
  const mean = result.after.reduce((sum, row) => sum + row.stores, 0) / 4;
  assert.ok(proposal.groups.every(group => group.totals.stores <= mean * 1.5), 'automatic shop load applies without stores selected');
});

test('a strict span cannot silently override the minimum team; unavoidable singletons from K are explained', () => {
  const { input, result } = managementFixture();
  assert.throws(() => organizeExecutivePortfolios(input, result, { level: 'area', count: 4, maximumSpanKm: 100 }), /equipe coerente.*distância máxima/);
  const many = organizeExecutivePortfolios(input, result, { level: 'area', count: 25 });
  assert.equal(many.groups.length, 25);
  assert.ok(many.warnings.some(warning => warning.includes('apenas um gerente')));
  input.managers.forEach(manager => { delete result.seats[manager.key]; });
  const missing = organizeExecutivePortfolios(input, result, { level: 'area', count: 4 });
  assert.ok(missing.groups.every(group => group.totals.managers >= 6));
  assert.equal(missing.groups.reduce((sum, group) => sum + group.unknownSeats, 0), 48);
});

test('the lightweight executive worker payload preserves the full proposal without cloning store data and map geometry', () => {
  const { input, result } = fixture(), original = structuredClone(input);
  const snapshot = executiveGroupingSnapshot(input);
  assert.equal(snapshot.territory, undefined); assert.equal(snapshot.municipalities.features.length, 0);
  assert.ok(snapshot.agencies.every(agency => !agency.stores.length));
  for (const level of ['area', 'coordination'] as const)
    assert.deepEqual(organizeExecutivePortfolios(snapshot, result, { level, count: 4 }), organizeExecutivePortfolios(input, result, { level, count: 4 }));
  assert.deepEqual(input, original);
});

test('state investigation separates portfolios by seat UF from physical operation and preserves state totals and unknown coverage', () => {
  const { input, result } = fixture();
  input.agencies[1].uf = 'PR'; result.seatAgencies[1] = input.agencies[1].id; result.seats[1] = input.agencies[1].position!;
  input.agencies[2].stores[0].municipalityCode = 'invalid';
  result.executiveProposal = organizeExecutivePortfolios(input, result, { level: 'area', count: 4 });
  const seat = executiveStateDistribution(input, result), physical = executiveStateDistribution(input, result, 'operation');
  assert.ok(seat.rows.find(row => row.uf === 'BA')!.after.stores < seat.rows.find(row => row.uf === 'BA')!.before.stores);
  for (const row of physical.rows) { assert.equal(row.before.stores, row.after.stores); assert.equal(row.before.agencies, row.after.agencies); }
  for (const side of ['before', 'after'] as const) {
    assert.equal(seat.rows.reduce((sum, row) => sum + row[side].managers, 0), 12);
    assert.equal(seat.rows.reduce((sum, row) => sum + row[side].agencies, 0), 24);
    assert.equal(seat.rows.reduce((sum, row) => sum + row[side].stores, 0), 72);
    assert.equal(physical.rows.reduce((sum, row) => sum + row[side].stores, 0), 72);
  }
  assert.equal(physical.rows.find(row => row.uf === 'unknown')!.after.stores, 1);
  assert.equal(registeredStoreUf('2927408'), 'BA'); assert.equal(registeredStoreUf('3550308'), 'SP'); assert.equal(registeredStoreUf('UF_SP'), null);
  assert.ok(executiveMapKeys(input, result, 'current', 'all', 'BA').includes(1));
  assert.equal(executiveMapKeys(input, result, 'proposed', 'all', 'BA').includes(1), false);
  assert.ok(executiveMapKeys(input, result, 'compare', 'all', 'BA').includes(1));
  assert.ok(executiveMapKeys(input, result, 'proposed', 'all', 'BA', 'operation').includes(1));
  const group = result.executiveProposal.groups.find(group => group.managerKeys.includes(1))!;
  assert.ok(executiveMapKeys(input, result, 'compare', group.id, 'BA', 'operation').every(key => group.managerKeys.includes(key)));
  const filter = executiveOperationPointFilter(input, 'BA');
  const points: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: input.agencies.flatMap(agency => agency.stores.map(store => ({ type: 'Feature', properties: { id: store.id }, geometry: { type: 'Point', coordinates: store.position! } }))) };
  const original = structuredClone(points), filtered = filterExecutivePoints(points, filter.stores)!;
  assert.equal(filtered.features.length, physical.rows.find(row => row.uf === 'BA')!.after.stores); assert.deepEqual(points, original);
});

test('executive map colors change only proposal presentation, retaining original coordinates, geometry and store identity', () => {
  const { input, result } = fixture(); result.executiveProposal = organizeExecutivePortfolios(input, result, { level: 'area', count: 4 });
  const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: input.managers.map(manager => ({ type: 'Feature', properties: { chave_supervisao: manager.key }, geometry: { type: 'Point', coordinates: manager.seat! } })) };
  const data = { items: input.managers.map(manager => ({ chaveSupervisao: manager.key, color: '#123456' })), areas: fc, storePoints: fc, agencyPoints: fc } as TerritoryData;
  const original = structuredClone(data), colored = executiveMapColors(data, result);
  assert.deepEqual(data, original); assert.deepEqual(colored.storePoints.features.map(feature => feature.geometry), data.storePoints.features.map(feature => feature.geometry));
  for (const group of result.executiveProposal.groups) assert.ok(colored.items.filter(item => group.managerKeys.includes(item.chaveSupervisao)).every(item => item.color === group.color));
  const { executiveProposal: _proposal, ...without } = result;
  assert.equal(executiveMapColors(data, without as SimulationResult), data);
});

test('current executive palette follows registered portfolios and preserves agency/store presentation', () => {
  const { input, result } = fixture();
  const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: input.managers.map(manager => ({
    type: 'Feature', properties: { chave_supervisao: manager.key, compare_color: '#123456' }, geometry: { type: 'Point', coordinates: manager.seat! },
  })) };
  const data = { items: input.managers.map(manager => ({ chaveSupervisao: manager.key, color: '#123456' })), areas: fc, storePoints: fc, agencyPoints: fc } as TerritoryData;
  const original = structuredClone(data);
  assert.equal(executiveCurrentMapColors(data, input, result), data);
  for (const level of ['area', 'coordination'] as const) {
    result.executiveProposal = organizeExecutivePortfolios(input, result, { level, count: 4 });
    const current = executiveCurrentMapColors(data, input, result);
    const byGroup = new Map<number, string>();
    for (const item of current.items) {
      const manager = input.managers.find(manager => manager.key === item.chaveSupervisao)!;
      const group = (level === 'area' ? manager.areaManagerKey : manager.coordinatorKey)!;
      if (byGroup.has(group)) assert.equal(item.color, byGroup.get(group)); else byGroup.set(group, item.color);
      assert.equal(current.areas.features.find(feature => feature.properties?.chave_supervisao === manager.key)?.properties?.compare_color, item.color);
    }
    assert.equal(new Set(byGroup.values()).size, byGroup.size, 'each original portfolio receives its own color');
    assert.equal(current.storePoints, data.storePoints);
    assert.equal(current.agencyPoints, data.agencyPoints);
    const filtered = executiveCurrentMapColors({ ...data, items: data.items.slice(0, 4) }, input, result);
    assert.deepEqual(filtered.items, current.items.slice(0, 4), 'filtering does not change palette assignment');
  }
  assert.deepEqual(data, original);
});

test('explicit registered-hierarchy colors work without an executive proposal and stay stable across selections', () => {
  const { input, result } = fixture(), original = structuredClone({ input, result });
  const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: input.managers.map(manager => ({ type: 'Feature', properties: { chave_supervisao: manager.key }, geometry: { type: 'Point', coordinates: manager.seat! } })) };
  const data = { items: input.managers.map(manager => ({ chaveSupervisao: manager.key, color: '#123456' })), areas: fc, storePoints: fc, agencyPoints: fc } as TerritoryData;
  for (const [level, count] of [['area', 2], ['coordination', 3]] as const) {
    const groups = executiveCurrentMapGroups(input, level), current = executiveCurrentMapColors(data, input, result, level);
    assert.equal(groups.length, count); assert.equal(new Set(groups.map(group => group.color)).size, count);
    assert.deepEqual(groups.flatMap(group => group.managerKeys).sort((a, b) => a - b), result.options.managerKeys);
    for (const group of groups) for (const key of group.managerKeys) {
      assert.equal(current.items.find(item => item.chaveSupervisao === key)!.color, group.color);
      assert.equal(current.areas.features.find(feature => feature.properties?.chave_supervisao === key)!.properties!.compare_color, group.color);
    }
    const subset = executiveCurrentMapColors({ ...data, items: data.items.slice(0, 4) }, input, result, level);
    assert.deepEqual(subset.items, current.items.slice(0, 4));
    assert.deepEqual(current.areas.features.map(feature => feature.geometry), data.areas.features.map(feature => feature.geometry));
    assert.equal(current.storePoints, data.storePoints); assert.equal(current.agencyPoints, data.agencyPoints);
    const reversed = executiveCurrentMapGroups({ ...input, managers: [...input.managers].reverse() }, level);
    assert.deepEqual(reversed.map(group => [group.id, group.color]), groups.map(group => [group.id, group.color]));
  }
  assert.equal(result.executiveProposal, undefined); assert.deepEqual({ input, result }, original);
  assert.equal(executiveCurrentMapColors(data, input, result), data, 'default restores the original presentation');
});

test('executive export contains a numeric summary and every proposed portfolio and manager at either organizational level', async () => {
  const { input, result } = fixture();
  await assert.rejects(buildExecutiveDistributionWorkbook(input, result), /Gere as carteiras/);
  for (const level of ['area', 'coordination'] as const) {
    result.executiveProposal = organizeExecutivePortfolios(input, result, { level, count: 4 });
    const original = structuredClone({ input, result });
    const workbook = await buildExecutiveDistributionWorkbook(input, result);
    const module = await import('exceljs'), Excel = module.default ?? module, saved = new Excel.Workbook();
    await saved.xlsx.load(await workbook.xlsx.writeBuffer());
    assert.deepEqual(saved.worksheets.map(sheet => sheet.name), ['Resumo', 'Carteiras executivas', 'Gerentes por carteira', 'Estados - sedes', 'Estados - operação']);
    const groups = saved.getWorksheet('Carteiras executivas')!, managers = saved.getWorksheet('Gerentes por carteira')!, summary = saved.getWorksheet('Resumo')!;
    assert.equal(groups.rowCount, 5); assert.equal(managers.rowCount, 13);
    assert.equal(groups.getColumn(5).values.slice(2).reduce<number>((sum, value) => sum + Number(value), 0), 72);
    const indicators = new Map(summary.getRows(2, summary.rowCount - 1)!.map(row => [String(row.getCell(1).value), [row.getCell(2).value, row.getCell(3).value]]));
    assert.deepEqual(indicators.get('Carteiras executivas'), [level === 'area' ? 2 : 3, 4]);
    assert.deepEqual(indicators.get('Gerentes comerciais distribuídos'), [12, 12]);
    assert.deepEqual(indicators.get('Lojas ativas da proposta'), [72, 72]);
    assert.deepEqual(indicators.get('Gerentes por carteira · média'), [level === 'area' ? 6 : 4, 3]);
    assert.equal(managers.getCell(2, 9).alignment.horizontal, 'center'); assert.equal(summary.getCell(1, 3).alignment.horizontal, 'center');
    assert.ok(managers.getColumn(6).values.slice(2).every(value => result.executiveProposal!.groups.some(group => group.name === value)));
    assert.deepEqual({ input, result }, original);
  }
  input.productionAvailable = false;
  const withoutProduction = await buildExecutiveDistributionWorkbook(input, result), groups = withoutProduction.getWorksheet('Carteiras executivas')!;
  assert.equal(groups.getCell(2, 6).value, null, 'unavailable credit is not reported as a measured zero');
  assert.equal(withoutProduction.getWorksheet('Resumo')!.getCell(8, 3).value, null);
});

test('both workbooks export original versus proposed organization and auditable state counts without mutating the approved proposal', async () => {
  const { input, result } = fixture(); result.executiveProposal = organizeExecutivePortfolios(input, result, { level: 'coordination', count: 4 });
  const original = structuredClone({ input, result });
  for (const workbook of await Promise.all([buildTerritorySimulationWorkbook(input, result), buildRegionalImpactWorkbook(input, result, { type: 'FeatureCollection', features: [] })])) {
    assert.equal(workbook.getWorksheet('Carteiras executivas')!.rowCount, 5); assert.equal(workbook.getWorksheet('Gerentes por carteira')!.rowCount, 13);
    const state = workbook.getWorksheet('Estados - sedes')!;
    assert.equal(state.getColumn(8).values.slice(2).reduce<number>((sum, value) => sum + Number(value), 0), 72);
    assert.equal(state.getCell(2, 8).alignment.horizontal, 'center'); assert.equal(state.getCell(1, 8).alignment.horizontal, 'center');
    const originalNames = workbook.getWorksheet('Gerentes por carteira')!.getColumn(1).values.slice(2);
    assert.ok(originalNames.every(value => ['GERENCIA DE AREA 02', 'GERENCIA DE AREA 03'].includes(String(value))));
    const summary = workbook.getWorksheet('Resumo')!;
    assert.ok(summary.getRows(2, summary.rowCount - 1)!.some(row => row.getCell(1).value === 'Carteiras executivas' && row.getCell(3).value === 4));
  }
  const book = await buildTerritorySimulationWorkbook(input, result), shops = book.getWorksheet('Lojas')!, headers = new Map<string, number>();
  shops.getRow(1).eachCell((cell, index) => headers.set(String(cell.value), index));
  assert.equal(shops.getCell(2, headers.get('Ger. Gestão simulado')!).value, 'Não redesenhado neste estudo');
  assert.match(String(shops.getCell(2, headers.get('Ger. Comercial III simulado')!).value), /Carteira/);
  assert.deepEqual({ input, result }, original);
});
