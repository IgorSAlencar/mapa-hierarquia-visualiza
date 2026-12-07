import test from 'node:test';
import assert from 'node:assert/strict';
import type { Worksheet } from 'exceljs';
import { simulateTerritories, simulationMetricLabels, straightLineKm, type SimulationData, type SimulationOptions } from './territorySimulation.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';

const options: SimulationOptions = { managerKeys: [1, 2], metrics: ['credit', 'business'], priority: 0, preserve: 0, radiusKm: null, relocate: false, flexibleConsolidation: true };
function fixture(): SimulationData {
  const managers = [1, 2, 3].map(key => ({ key, name: `SUPERVISÃO ${key}`, person: `Pessoa ${key}`, areaRegion: `Gestão ${key}`,
    coordinatorRegion: `Comercial III ${key}`, seatAgencyId: `00${key}0`, seatAgencyName: `Sede ${key}`, seat: [key - 1, 0] as [number, number] }));
  return { period: 202612, productionPeriods: [202610, 202611], available: true, productionAvailable: true, managers,
    municipalities: { type: 'FeatureCollection', features: [] },
    agencies: managers.map(manager => {
      const id = `00${manager.key}0`, position: [number, number] = manager.key === 1 ? [1, 0] : manager.key === 2 ? [0, 0] : [2, 0];
      const credit = manager.key === 1 ? [-10, 0, 10] : manager.key === 2 ? [20, 30, 30] : [999999];
      return { id, name: `Agência ${manager.key}`, owner: manager.key, locked: false, position,
        stores: credit.map((value, index) => ({ id: `000${manager.key}${index}`, name: `Loja ${manager.key}-${index}`, agencyId: id, municipalityCode: '0012345',
          position, credit: value, business: manager.key === 2 && index === 2 ? 100 : 0,
          accounting: value * 2, months: 2, breakEven: .5 })) };
    }) };
}
function columns(sheet: Worksheet) {
  return new Map(Array.from({ length: sheet.columnCount }, (_, index) => [String(sheet.getCell(1, index + 1).value), index + 1]));
}

test('seat exports prefer driving km and fill missing routes with labeled straight-line km', async () => {
  const input = fixture(), result = simulateTerritories(input, options);
  result.seatAgencies = { 1: '0020', 2: '0010' };
  result.seats[1] = [2, 0]; result.seats[2] = [3, 0];
  const routes: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature',
    properties: { chave_supervisao: 1, distanceKm: 333, distanceSource: 'driving' }, geometry: { type: 'LineString', coordinates: [[0, 0], [2, 0]] } }] };
  const snapshot = structuredClone({ input, result, routes });
  const workbook = await buildTerritorySimulationWorkbook(input, result, routes), sheet = workbook.getWorksheet('Sedes')!, headers = columns(sheet);
  assert.equal(sheet.getCell(2, headers.get('Distância da troca de sede (km)')!).value, 333);
  assert.equal(sheet.getCell(2, headers.get('Situação da rota')!).value, 'Calculada · carro (Mapbox)');
  assert.equal(sheet.getCell(3, headers.get('Distância da troca de sede (km)')!).value, straightLineKm(input.managers[1].seat!, result.seats[2]!));
  assert.equal(sheet.getCell(3, headers.get('Situação da rota')!).value, 'Calculada · linha reta');
  assert.deepEqual({ input, result, routes }, snapshot);
});

test('saved Lojas sheet groups both hierarchies before agency/store data and leaves numeric indicators last', async () => {
  const input = fixture(), result = simulateTerritories(input, options), original = structuredClone({ input, result });
  assert.equal(result.thresholds.credit, 30, 'unselected agency production cannot change the P75');
  assert.ok(Object.entries(result.assignments).some(([id, owner]) => input.agencies.find(agency => agency.id === id)!.owner !== owner), 'fixture exercises a real ownership change');
  const workbook = await buildTerritorySimulationWorkbook(input, result);
  const module = await import('exceljs'), Excel = module.default ?? module, saved = new Excel.Workbook();
  await saved.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = saved.getWorksheet('Lojas')!, headers = columns(sheet);
  assert.deepEqual([...headers.keys()], [
    'Ger. Gestão atual', 'Ger. Comercial III atual', 'Ger. Comercial atual', 'Gerente comercial atual',
    'Ger. Gestão simulado', 'Ger. Comercial III simulado', 'Ger. Comercial simulado', 'Gerente comercial simulado',
    'Agência', 'Nome da agência', 'Loja', 'Nome da loja', 'Município', 'Loja boa (P75)', 'Critérios de loja boa',
    'Qualidade da coordenada', 'Uso nos cálculos de distância', 'Crédito médio', 'Negócios médios', 'Contábeis médias',
    'Ativo no ponto de equilíbrio (média mensal)', 'Meses com registro', 'Distância atual (km)', 'Distância simulada (km)',
  ]);
  assert.equal(sheet.rowCount, 7, 'only participating stores are exported');
  for (const agency of input.agencies.filter(agency => result.assignments[agency.id] != null)) for (const store of agency.stores) {
    const row = sheet.getRows(2, sheet.rowCount - 1)!.find(row => row.getCell(headers.get('Loja')!).value === store.id)!;
    const cell = (label: string) => row.getCell(headers.get(label)!);
    const before = input.managers.find(manager => manager.key === agency.owner)!, after = input.managers.find(manager => manager.key === result.assignments[agency.id])!;
    assert.deepEqual(Array.from({ length: 8 }, (_, index) => row.getCell(index + 1).value),
      [before.areaRegion, before.coordinatorRegion, before.name, before.person, after.areaRegion, after.coordinatorRegion, after.name, after.person]);
    assert.equal(cell('Agência').value, agency.id); assert.equal(cell('Nome da agência').value, agency.name);
    assert.equal(cell('Nome da loja').value, store.name); assert.equal(cell('Município').value, '0012345');
    assert.equal(cell('Crédito médio').value, store.credit); assert.equal(cell('Negócios médios').value, store.business);
    assert.equal(cell('Contábeis médias').value, store.accounting); assert.equal(cell('Ativo no ponto de equilíbrio (média mensal)').value, .5);
    assert.equal(cell('Meses com registro').numFmt, '#,##0');
    const expectedGood = store.credit === 30;
    assert.equal(cell('Loja boa (P75)').value, expectedGood ? 'Sim' : 'Não');
    assert.equal(cell('Critérios de loja boa').value, expectedGood ? store.business === 100 ? 'Crédito | Trx. negócios' : 'Crédito' : null);
    const fill = cell('Loja boa (P75)').fill;
    assert.equal(fill.type, 'pattern');
    if (fill.type === 'pattern') assert.equal(fill.fgColor?.argb, expectedGood ? 'FFD1FAE5' : 'FFF1F5F9');
    if (!store.position) { assert.equal(cell('Qualidade da coordenada').value, 'Sem coordenadas'); assert.equal(cell('Distância atual (km)').value, null); }
  }
  for (const metric of ['credit', 'business'] as const) {
    const classified = sheet.getRows(2, sheet.rowCount - 1)!.filter(row => String(row.getCell(headers.get('Critérios de loja boa')!).value ?? '').split(' | ').includes(simulationMetricLabels[metric])).length;
    assert.equal(classified, result.before.reduce((sum, manager) => sum + manager.good[metric], 0), 'exported classifications reconcile with the application totals');
  }
  assert.deepEqual({ input, result }, original, 'export preserves the simulation snapshot');
});

test('Lojas does not label stores as bad when no P75 classification is available', async () => {
  for (const scenario of ['stores-only', 'unavailable', 'no-positive-production'] as const) {
    const input = fixture();
    if (scenario === 'unavailable') input.productionAvailable = false;
    if (scenario === 'no-positive-production') input.agencies.forEach(agency => agency.stores.forEach(store => { store.credit = -10; }));
    const result = simulateTerritories(input, { ...options, metrics: scenario === 'no-positive-production' ? ['credit'] : ['stores'] });
    const workbook = await buildTerritorySimulationWorkbook(input, result), sheet = workbook.getWorksheet('Lojas')!, headers = columns(sheet);
    sheet.eachRow((row, index) => {
      if (index === 1) return;
      assert.equal(row.getCell(headers.get('Loja boa (P75)')!).value, 'Sem classificação', scenario);
      assert.equal(row.getCell(headers.get('Critérios de loja boa')!).value, null);
    });
  }
});

test('missing coordinates do not remove the production classification from a good store', async () => {
  const input = fixture(), store = input.agencies[1].stores[1]; store.position = null;
  const result = simulateTerritories(input, options), workbook = await buildTerritorySimulationWorkbook(input, result);
  const sheet = workbook.getWorksheet('Lojas')!, headers = columns(sheet);
  const row = sheet.getRows(2, sheet.rowCount - 1)!.find(row => row.getCell(headers.get('Loja')!).value === store.id)!;
  assert.equal(row.getCell(headers.get('Loja boa (P75)')!).value, 'Sim');
  assert.equal(row.getCell(headers.get('Qualidade da coordenada')!).value, 'Sem coordenadas');
  assert.equal(row.getCell(headers.get('Distância atual (km)')!).value, null);
  assert.equal(row.getCell(headers.get('Distância simulada (km)')!).value, null);
});
