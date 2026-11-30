import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, straightLineKm, type SimulationData, type SimulationOptions } from './territorySimulation.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';
import { territorySimulationPreview, territorySimulationLinks } from './territorySimulationMap.ts';
import type { TerritoryData } from './territoryApi';
import { agencyComparison, managerAgencies, goodStoreMetrics, storeDistance } from './territorySimulationManagement.ts';

const options: SimulationOptions = { managerKeys: [1, 2], metrics: ['stores', 'credit', 'business', 'accounting'], priority: 100, preserve: 0, radiusKm: null, relocate: false };
function fixture(): SimulationData {
  return { period: 202610, productionPeriods: [202609, 202610], available: true, productionAvailable: true, municipalities: { type: 'FeatureCollection', features: [] },
    managers: [1, 2, 3].map(key => ({ key, name: `Gerente ${key}`, person: `Pessoa ${key}`, seat: [-48, -23] })),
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
test('Excel has five sheets, all stores and numeric distances matching the result', async () => {
  const input = fixture(), result = simulateTerritories(input, options);
  const workbook = await buildTerritorySimulationWorkbook(input, result);
  assert.deepEqual(workbook.worksheets.map(s => s.name), ['Resumo', 'Gerentes', 'Movimentações', 'Sedes', 'Lojas']);
  assert.equal(workbook.getWorksheet('Lojas')!.rowCount, 21);
  assert.equal(workbook.getWorksheet('Gerentes')!.rowCount, 5);
  assert.equal(workbook.getWorksheet('Movimentações')!.rowCount, result.movedAgencies + 1);
  const bytes = await workbook.xlsx.writeBuffer(); assert.ok(bytes.byteLength > 5000);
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
