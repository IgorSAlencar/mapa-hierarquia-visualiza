import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateTerritories, type SimulationData, type SimulationOptions } from './territorySimulation.ts';
import { simulationCoordinateOutliers, simulationDistanceAudit } from './territorySimulationCoordinates.ts';
import { buildTerritorySimulationWorkbook } from './territorySimulationExport.ts';
import { agencyComparison } from './territorySimulationManagement.ts';
import { territorySimulationCurrent, territorySimulationLinks, territorySimulationPreview } from './territorySimulationMap.ts';
import { simulationPresentationFeatures } from './territorySimulationPresentation.ts';
import type { TerritoryData, TerritorySimulationComparison } from './territoryApi';
import { coordinateReviewGeometry, coordinateReviewRows, filterCoordinateReview } from './territoryCoordinateReview.ts';

const options: SimulationOptions = { managerKeys: [1, 2, 3], metrics: ['stores', 'credit', 'business'], priority: 80, preserve: 25, radiusKm: null, relocate: false };
function fixture(): SimulationData {
  return { period: 202610, productionPeriods: [202609, 202610], available: true, productionAvailable: true,
    municipalities: { type: 'FeatureCollection', features: [] },
    managers: [1, 2, 3].map(key => ({ key, name: `Supervisão ${key}`, person: `Pessoa ${key}`, areaManagerKey: 10, areaManager: 'Gestão 10', seat: [-46, -23] })),
    agencies: Array.from({ length: 12 }, (_, index) => ({ id: String(index + 1), name: `Agência ${index + 1}`, owner: Math.floor(index / 4) + 1,
      locked: false, position: [-46, -23], stores: Array.from({ length: 2 }, (_, n) => ({ id: `${index}-${n}`, name: `Loja ${index}-${n}`, agencyId: String(index + 1),
        municipalityCode: '3550308', position: [-46 + index / 10000, -23], credit: 100 + n, business: 3 + n, accounting: 50, months: 2 })) })),
  };
}
function geography(input: SimulationData): TerritoryData {
  return { period: input.period, available: true, generatedAt: 'test', options: { gerencias: [], coordenacoes: [] }, missingGeometryCodes: [],
    summary: { managerCount: 3, agencyCount: 12, storeCount: 24, municipalityCount: 1, unmappedStoreCount: 0 }, items: input.managers.map(manager => ({
      chaveSupervisao: manager.key, nome: manager.name, gerenteComercial: manager.person, color: '#cc092f', agencyCount: 4, storeCount: input.agencies.filter(a => a.owner === manager.key).reduce((sum, a) => sum + a.stores.length, 0),
      municipalityCount: 1, municipalityCodes: [], unmappedStoreCount: 0 })), areas: { type: 'FeatureCollection', features: [] },
    sharedMunicipalities: { type: 'FeatureCollection', features: [] }, agencyPoints: { type: 'FeatureCollection', features: [] },
    storePoints: { type: 'FeatureCollection', features: input.agencies.flatMap(agency => agency.stores.map(store => ({ type: 'Feature', properties: { id: store.id, codAg: agency.id, chave_supervisao: agency.owner }, geometry: { type: 'Point', coordinates: store.position! } }))) } };
}

test('opt-in consolidation preserves every whole agency, production and input while reducing 3 managers to 2', () => {
  const input = fixture(), original = structuredClone(input);
  assert.deepEqual(simulateTerritories(input, options).removedManagerKeys, []);
  const result = simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 2, storeTolerancePercent: 20 });
  assert.equal(result.activeManagerKeys.length, 2); assert.equal(result.removedManagerKeys.length, 1);
  assert.equal(Object.keys(result.assignments).length, 12);
  assert.equal(result.seats[result.removedManagerKeys[0]], undefined);
  assert.equal(result.after.find(row => row.key === result.removedManagerKeys[0])!.agencies, 0);
  assert.ok(result.maximumAfter <= result.radiusKm + 1e-7);
  for (const row of result.after.filter(row => result.activeManagerKeys.includes(row.key))) {
    const capacity = result.capacity.find(capacity => capacity.key === row.key)!;
    assert.equal(capacity.targetStores, 12); assert.equal(capacity.maximumStores, 15); assert.ok(row.stores <= capacity.maximumStores);
  }
  for (const field of ['agencies', 'stores', 'credit', 'business', 'accounting'] as const) {
    assert.equal(result.before.reduce((sum, row) => sum + row[field], 0), result.after.reduce((sum, row) => sum + row[field], 0));
  }
  assert.deepEqual(input, original);
  assert.deepEqual(simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 2, storeTolerancePercent: 20 }), result);
});

test('optional manager bounds support automatic reduction, a floor alone, a ceiling alone and an interval', () => {
  const input = fixture(), original = structuredClone(input);
  assert.equal(simulateTerritories(input, { ...options, reduceManagers: true }).activeManagerKeys.length, 1);
  assert.equal(simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 2 }).activeManagerKeys.length, 2);
  const capped = simulateTerritories(input, { ...options, reduceManagers: true, maximumManagers: 2 });
  assert.equal(capped.activeManagerKeys.length, 2, 'a ceiling preserves the largest team inside the limit');
  assert.equal(simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 1, maximumManagers: 2 }).activeManagerKeys.length, 2);
  assert.equal(simulateTerritories(input, { ...options, reduceManagers: true, maximumManagers: 3 }).activeManagerKeys.length, 3);
  assert.equal(capped.before.reduce((sum, row) => sum + row.stores, 0), capped.after.reduce((sum, row) => sum + row.stores, 0));
  assert.equal(Object.keys(capped.assignments).length, input.agencies.length);
  assert.deepEqual(input, original);
});

test('a requested ceiling never silently returns too many managers or overrides protection, Gestão or capacity', () => {
  const input = fixture();
  assert.throws(() => simulateTerritories(input, { ...options, reduceManagers: true, maximumManagers: 1, protectedManagerKeys: [1, 2] }), /máximo de 1.*protegidas/);
  input.managers[2].areaManagerKey = 20;
  assert.throws(() => simulateTerritories(input, { ...options, reduceManagers: true, maximumManagers: 1 }), /no máximo 1 gerência.*mantém 2/);
  const fixed = fixture(); fixed.agencies.filter((_, index) => index % 4 === 0).forEach(agency => { agency.locked = true; });
  assert.throws(() => simulateTerritories(fixed, { ...options, reduceManagers: true, maximumManagers: 2 }), /no máximo 2 gerências.*mantém 3/);
  assert.throws(() => simulateTerritories(fixture(), { ...options, managerKeys: [1, 2], reduceManagers: true, maximumManagers: 1 }), /no máximo 1 gerência/);
  const result = simulateTerritories(fixture(), { ...options, managerKeys: [1, 2], reduceManagers: true, maximumManagers: 1, storeTolerancePercent: 40 });
  assert.equal(result.activeManagerKeys.length, 1);
});

test('Excel records optional participant bounds and requested integer limits', async () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 1, maximumManagers: 2 });
  const workbook = await buildTerritorySimulationWorkbook(input, result), summary = workbook.getWorksheet('Resumo')!;
  const minimum = summary.getRows(2, summary.rowCount - 1)!.find(row => row.getCell(1).value === 'Mínimo de gerências solicitado (participantes)')!;
  const maximum = summary.getRows(2, summary.rowCount - 1)!.find(row => row.getCell(1).value === 'Máximo de gerências solicitado (participantes)')!;
  assert.equal(minimum.getCell(3).value, 1); assert.equal(maximum.getCell(3).value, 2);
  assert.equal(maximum.getCell(3).numFmt, '#,##0');
  const automatic = await buildTerritorySimulationWorkbook(input, simulateTerritories(input, { ...options, reduceManagers: true }));
  const rows = automatic.getWorksheet('Resumo')!.getRows(2, summary.rowCount - 1)!;
  assert.equal(rows.find(row => row.getCell(1).value === 'Mínimo de gerências solicitado (participantes)')!.getCell(3).value, 'Automático');
  assert.equal(rows.find(row => row.getCell(1).value === 'Máximo de gerências solicitado (participantes)')!.getCell(3).value, 'Não informado');
});

test('consolidation honors protected managers, a minimum team and at least one manager in each Gestão', () => {
  const input = fixture();
  const result = simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 1, protectedManagerKeys: [1, 2] });
  assert.deepEqual(result.activeManagerKeys, [1, 2]);
  input.managers[2].areaManagerKey = 20; input.managers[2].areaManager = 'Gestão 20';
  const grouped = simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 1 });
  assert.equal(grouped.activeManagerKeys.length, 2); assert.ok(grouped.activeManagerKeys.includes(3));
  assert.ok(input.agencies.filter(agency => agency.owner === 3).every(agency => grouped.assignments[agency.id] === 3));
});

test('fixed agencies, missing coordinates, indivisible capacity and a tight radius can prevent consolidation', () => {
  const input = fixture();
  input.agencies.filter((_, index) => index % 4 === 0).forEach(agency => { agency.locked = true; });
  const fixed = simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 1 });
  assert.equal(fixed.removedManagerKeys.length, 0); assert.ok(fixed.warnings.some(warning => warning.includes('não encontrou outra redução')));
  const missing = fixture(); missing.agencies.filter((_, index) => index % 4 === 0).forEach(agency => { agency.stores[0].position = null; });
  assert.equal(simulateTerritories(missing, { ...options, reduceManagers: true }).removedManagerKeys.length, 0);
  const capacity = fixture(); capacity.agencies = capacity.agencies.filter((_, index) => index % 4 === 0);
  assert.equal(simulateTerritories(capacity, { ...options, reduceManagers: true, storeTolerancePercent: 0 }).removedManagerKeys.length, 0);
  const far = fixture(); far.managers.forEach((manager, i) => { manager.seat = [-46 + i * 5, -23]; });
  far.agencies.forEach(agency => agency.stores.forEach(store => { store.position = [-46 + (agency.owner - 1) * 5, -23]; }));
  assert.equal(simulateTerritories(far, { ...options, reduceManagers: true, radiusKm: 1 }).removedManagerKeys.length, 0);
});

test('Gestão balance compares its own peers and remains fair when different Gestões have different sizes', () => {
  const input = fixture(); input.managers[2].areaManagerKey = 20;
  input.agencies.filter(agency => agency.owner === 3).forEach(agency => {
    agency.stores = Array.from({ length: 10 }, (_, index) => ({ ...agency.stores[0], id: `${agency.id}-extra-${index}` }));
  });
  const result = simulateTerritories(input, { ...options, metrics: ['stores'], reduceManagers: true, minimumManagers: 3 });
  assert.equal(result.balanceBefore, 100); assert.equal(result.balanceAfter, 100);
});

test('Gestão capacity counts unselected managers and their fixed portfolios without moving them', () => {
  const input = fixture(), result = simulateTerritories(input, { ...options, managerKeys: [1, 2], reduceManagers: true, minimumManagers: 1 });
  assert.equal(result.removedManagerKeys.length, 0, '16 stores cannot fit within the Gestão target of 12 plus 20%');
  assert.ok(input.agencies.filter(agency => agency.owner === 3).every(agency => result.assignments[agency.id] == null));
  const flexible = simulateTerritories(input, { ...options, managerKeys: [1, 2], reduceManagers: true, minimumManagers: 1, storeTolerancePercent: 40 });
  assert.equal(flexible.removedManagerKeys.length, 1);
  assert.equal(flexible.capacity[0].targetStores, 12);
  assert.equal(flexible.capacity[0].maximumStores, 17);
});

function outlierFixture(): SimulationData {
  const input = fixture();
  input.agencies[0].stores = Array.from({ length: 41 }, (_, index) => ({ ...input.agencies[0].stores[0], id: `review-${index}`, name: `Revisar ${index}`,
    // A wrong municipality code is neither needed nor trusted by the spatial detector.
    municipalityCode: '9999999', position: index === 40 ? [-62, -4] : [-46 + index / 10000, -23] }));
  return input;
}

test('isolated coordinate review is conservative, independent of municipality and can be switched off', () => {
  const input = outlierFixture(), original = structuredClone(input);
  const report = simulationCoordinateOutliers(input, options.managerKeys);
  assert.deepEqual(report.map(row => row.storeId), ['review-40']);
  const raw = simulateTerritories(input, { ...options, preserve: 100, ignoreCoordinateOutliers: false });
  const clean = simulateTerritories(input, { ...options, preserve: 100, ignoreCoordinateOutliers: true });
  assert.ok(raw.maximumBefore > 1000); assert.ok(clean.maximumBefore < 2);
  assert.deepEqual(clean.excludedDistanceStoreIds, ['review-40']);
  assert.equal(raw.before.reduce((sum, row) => sum + row.stores, 0), clean.before.reduce((sum, row) => sum + row.stores, 0));
  assert.equal(raw.before.reduce((sum, row) => sum + row.credit, 0), clean.before.reduce((sum, row) => sum + row.credit, 0));
  const audit = simulationDistanceAudit(input, clean).find(row => row.key === 1)!;
  assert.ok(audit.currentRaw.maximumKm! > 1000); assert.ok(audit.currentUsed.maximumKm! < 2);
  assert.equal(audit.currentRaw.count - audit.currentUsed.count, 1);
  assert.ok(agencyComparison(input.agencies[0], input, clean).before.maximumKm! < 2);
  assert.deepEqual(input, original);
  input.agencies[0].position = [-62, -4];
  assert.equal(simulationCoordinateOutliers(input, options.managerKeys).length, 0, 'a remote store close to its agency is retained');
  const remoteGroup = outlierFixture(); remoteGroup.agencies[0].stores.slice(0, 12).forEach(store => { store.position = [-62, -4]; });
  assert.equal(simulationCoordinateOutliers(remoteGroup, options.managerKeys).length, 0, 'a sizeable distant territory is not trimmed');
  assert.equal(simulationCoordinateOutliers(fixture(), options.managerKeys).length, 0, 'small portfolios are never trimmed');
});

test('proposed map removes absorbed seats, preserves every business point and compares the reviewed current radius fairly', () => {
  const input = fixture(), base = geography(input), result = simulateTerritories(input, { ...options, reduceManagers: true });
  const proposed = territorySimulationPreview(base, input, result), current = territorySimulationCurrent(base, input, result);
  assert.equal(proposed.items.length, result.activeManagerKeys.length); assert.equal(proposed.summary.managerCount, result.activeManagerKeys.length); assert.equal(current.items.length, 3);
  assert.equal(proposed.storePoints.features.length, base.storePoints.features.length);
  assert.ok(!territorySimulationLinks(input, result, base).features.some(feature => result.removedManagerKeys.includes(Number(feature.properties?.chave_supervisao))));
  const comparison: TerritorySimulationComparison = { mode: 'compare', current, proposed, currentLinks: territorySimulationLinks(input, result, base, false), proposedLinks: territorySimulationLinks(input, result, base), changes: { type: 'FeatureCollection', features: [] }, showLinks: false };
  assert.ok(simulationPresentationFeatures(comparison, options.managerKeys).links.features.some(feature => feature.properties?.removed));
  const noisy = outlierFixture(), clean = simulateTerritories(noisy, { ...options, ignoreCoordinateOutliers: true });
  const filteredCurrent = territorySimulationCurrent(geography(noisy), noisy, clean);
  assert.ok(filteredCurrent.items.find(item => item.chaveSupervisao === 1)!.storeRadius!.maximumKm! < 2);
});

test('Excel records absorbed managers, both hierarchy assignments and an auditable coordinate review', async () => {
  const input = outlierFixture(), result = simulateTerritories(input, { ...options, reduceManagers: true, minimumManagers: 2, ignoreCoordinateOutliers: true, radiusKm: 100 });
  const workbook = await buildTerritorySimulationWorkbook(input, result);
  assert.ok(workbook.getWorksheet('Coordenadas')); assert.equal(workbook.getWorksheet('Coordenadas')!.rowCount, 2);
  const managers = workbook.getWorksheet('Gerentes')!, headers = new Map<string, number>();
  managers.getRow(1).eachCell((cell, column) => headers.set(String(cell.value), column));
  assert.ok(headers.has('Situação na proposta')); assert.ok(headers.has('Km máximo atual com todos os pontos'));
  const summary = workbook.getWorksheet('Resumo')!;
  const participants = summary.getRows(2, summary.rowCount - 1)!.find(row => row.getCell(1).value === 'Gerentes participantes')!;
  assert.equal(participants.getCell(3).value, result.activeManagerKeys.length);
  const bytes = await workbook.xlsx.writeBuffer(), excel = await import('exceljs'), restored = new (excel.default ?? excel).Workbook();
  await restored.xlsx.load(bytes);
  assert.equal(restored.getWorksheet('Coordenadas')!.getCell(2, 1).value, 'review-40');
  restored.worksheets.forEach(sheet => sheet.eachRow((row, index) => row.eachCell(cell => {
    if (index === 1 || typeof cell.value === 'number') assert.equal(cell.alignment.horizontal, 'center');
  })));
});

test('invalid consolidation controls fail explicitly', () => {
  for (const extra of [{ minimumManagers: 0 }, { minimumManagers: 4 }, { minimumManagers: 1.5 }, { maximumManagers: 0 }, { maximumManagers: 4 },
    { maximumManagers: 1.5 }, { maximumManagers: NaN }, { minimumManagers: 3, maximumManagers: 2 }, { storeTolerancePercent: NaN }, { protectedManagerKeys: [99] }]) {
    assert.throws(() => simulateTerritories(fixture(), { ...options, reduceManagers: true, ...extra }), /Revise/);
  }
});

test('pre-simulation coordinate review searches names, scopes hierarchy and filters only selected real markers', () => {
  const input = outlierFixture(); input.agencies[0].stores[39].position = [-63, -4]; input.agencies[0].stores[40].name = 'Loja Água';
  const original = structuredClone(input), reports = simulationCoordinateOutliers(input, options.managerKeys), rows = coordinateReviewRows(input, reports);
  assert.equal(rows.length, 2);
  assert.equal(filterCoordinateReview(rows, 'agua', 'all', 'all')[0].storeId, 'review-40');
  assert.equal(filterCoordinateReview(rows, '', '2', 'all').length, 0);
  assert.equal(filterCoordinateReview(rows, '', '1', '1').length, 2);
  assert.equal(filterCoordinateReview(rows, '', '1', '2').length, 0);
  const all = coordinateReviewGeometry(rows, new Set(), false, null);
  assert.equal(all.data.features.filter(point => point.properties?.kind === 'store').length, 2);
  assert.equal(all.data.features.filter(point => point.properties?.kind === 'agency').length, 1);
  const selected = coordinateReviewGeometry(rows, new Set([rows[0].reviewId]), true, rows[0].reviewId);
  assert.equal(selected.visible.length, 1);
  const point = selected.data.features.find(point => point.properties?.kind === 'store')!;
  assert.equal(point.properties!.id, rows[0].storeId); assert.deepEqual((point.geometry as GeoJSON.Point).coordinates, rows[0].position);
  assert.equal(coordinateReviewGeometry(rows, new Set(), true, null).data.features.length, 0);
  assert.equal(coordinateReviewGeometry([{ ...rows[0], position: null }], new Set(), false, null).data.features.length, 0);
  assert.deepEqual(input, original);
});

test('break-even is a selectable independent count, improves distribution and exports current/simulated monthly averages', async () => {
  const input = fixture(); input.agencies.forEach(agency => agency.stores.forEach(store => { store.breakEven = agency.owner === 1 ? 1 : 0; }));
  const result = simulateTerritories(input, { ...options, metrics: ['breakEven'], priority: 100, preserve: 0, radiusKm: 100 });
  assert.ok(result.balanceAfter > result.balanceBefore);
  assert.equal(result.before.reduce((sum, row) => sum + row.breakEven!, 0), 8);
  assert.equal(result.after.reduce((sum, row) => sum + row.breakEven!, 0), 8);
  assert.deepEqual(result.thresholds, {}, 'monthly break-even counts are not another P75 classification');
  const workbook = await buildTerritorySimulationWorkbook(input, result), page = workbook.getWorksheet('Gerentes')!;
  const headers = new Map<string, number>(); page.getRow(1).eachCell((cell, column) => headers.set(String(cell.value), column));
  assert.equal(page.getCell(2, headers.get('Ativos no ponto de equilíbrio atuais')!).value, result.before[0].breakEven);
  assert.equal(page.getCell(2, headers.get('Ativos no ponto de equilíbrio simulados')!).value, result.after[0].breakEven);
  const stores = workbook.getWorksheet('Lojas')!, storeHeaders = new Map<string, number>();
  stores.getRow(1).eachCell((cell, column) => storeHeaders.set(String(cell.value), column));
  assert.equal(stores.getCell(2, storeHeaders.get('Ativo no ponto de equilíbrio (média mensal)')!).value, input.agencies[0].stores[0].breakEven);
  assert.throws(() => simulateTerritories(fixture(), { ...options, metrics: ['breakEven'] }), /dados mensais do ponto de equilíbrio/);
});
