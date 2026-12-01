import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, straightLineKm, type SimulationData, type SimulationOptions } from './territorySimulation.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';
import { territorySimulationPreview, territorySimulationLinks, territorySimulationChanges } from './territorySimulationMap.ts';
import { simulationComparisonPoints, simulationPresentationFeatures } from './territorySimulationPresentation.ts';
import { territoryOverlayPoints } from './territoryOverlayPoints.ts';
import type { TerritorySimulationComparison } from './territoryApi';
import type { TerritoryData } from './territoryApi';
import { agencyComparison, managerAgencies, goodStoreMetrics, storeDistance, simulationMapManagerSummary } from './territorySimulationManagement.ts';
import { simulationComparisonRows, simulationComparisonGeometry } from './territorySimulationComparison.ts';
import { filterSimulationManagers, simulationManagerListRows } from './territorySimulationManagerList.ts';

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

test('Sedes exports maintained/changed/absorbed status and measured driving km without inventing missing routes', async () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, relocate: true });
  const changed = Number(Object.keys(result.seatAgencies)[0]);
  assert.ok(changed > 0);
  const routes: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { chave_supervisao: changed, distanceKm: 185.99275 },
    geometry: { type: 'LineString', coordinates: [[-48, -23], [-47, -22]] } }] };
  const workbook = await buildTerritorySimulationWorkbook(input, result, routes), page = workbook.getWorksheet('Sedes')!;
  const headers = new Map<string, number>(); page.getRow(1).eachCell((cell, index) => headers.set(String(cell.value), index));
  const row = page.getRow(result.after.findIndex(manager => manager.key === changed) + 2);
  assert.equal(row.getCell(headers.get('Situação da sede')!).value, 'Trocada');
  assert.equal(row.getCell(headers.get('Distância da troca de sede (km · carro)')!).value, 185.99275);
  assert.equal(row.getCell(headers.get('Distância da troca de sede (km · carro)')!).numFmt, '#,##0.0');
  const withoutRoutes = await buildTerritorySimulationWorkbook(input, result), missing = withoutRoutes.getWorksheet('Sedes')!.getRow(row.number);
  assert.equal(missing.getCell(headers.get('Distância da troca de sede (km · carro)')!).value, null);
  assert.equal(missing.getCell(headers.get('Situação da rota')!).value, 'Indisponível');
  const kept = await buildTerritorySimulationWorkbook(input, simulateTerritories(input, options));
  assert.equal(kept.getWorksheet('Sedes')!.getCell(2, headers.get('Situação da sede')!).value, 'Mantida');
  const absorbed = await buildTerritorySimulationWorkbook(input, { ...result, removedManagerKeys: [changed] }, routes);
  assert.equal(absorbed.getWorksheet('Sedes')!.getCell(row.number, headers.get('Situação da sede')!).value, 'Absorvida');
  assert.equal(absorbed.getWorksheet('Sedes')!.getCell(row.number, headers.get('Distância da troca de sede (km · carro)')!).value, null);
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
  assert.equal(result.warnings.length, 2);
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
  assert.equal(managers.columnCount, 26);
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
    const identityStart = title === 'Movimentações' ? 3 : 5;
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
  assert.equal(preview.areas.features.length, 3);
  assert.deepEqual(preview.sharedMunicipalities.features[0].properties?.managerKeys.sort(), [1, 2, 3]);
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
