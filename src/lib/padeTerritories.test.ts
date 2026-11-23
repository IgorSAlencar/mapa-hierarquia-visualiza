import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPadeTerritoryPerformance, padeTerritoryFilters, TERRITORY_NO_DATA_COLOR } from './padeTerritories.ts';
import type { PadeTeamData, PadeTeamItem } from './padeTeam';
import type { TerritoryData } from './territoryApi';

const member = (key: number, percentage: number | null, target = 100, delivered = percentage): PadeTeamItem => ({
  entityType: 3, entityKey: key, name: `Gerente ${key}`, label: `SUP ${key}`, roleLabel: 'Gerente Comercial',
  product: { indicator: 272, label: 'Crédito', unit: 'currency_millions', positionIndicator: false,
    monthly: { target, delivered, percentage, gap: null, status: percentage === null ? 'no_target' : 'ok' },
    accumulated: { target: 500, delivered: 250, percentage: 50, gap: -250, status: 'ok' } },
});
const territory = (keys: number[]): TerritoryData => ({
  period: 202610, available: true, generatedAt: 'fixture', summary: {} as TerritoryData['summary'], missingGeometryCodes: [],
  options: { gerencias: [], coordenacoes: [] }, items: keys.map((key) => ({ chaveSupervisao: key, nome: `SUP ${key}`, gerenteComercial: '', color: '#000',
    municipalityCount: 1, storeCount: 1, agencyCount: 1, unmappedStoreCount: 0, municipalityCodes: ['3550308'] })),
  areas: { type: 'FeatureCollection', features: keys.map((key) => ({ type: 'Feature', properties: { chave_supervisao: key, compare_color: '#000' },
    geometry: { type: 'Polygon', coordinates: [[[-47, -23], [-46, -23], [-46, -22], [-47, -23]]] } })) },
  sharedMunicipalities: { type: 'FeatureCollection', features: [] }, storePoints: { type: 'FeatureCollection', features: [] }, agencyPoints: { type: 'FeatureCollection', features: [] },
});
const team = (items: PadeTeamItem[]): PadeTeamData => ({ entity: { entityType: 5, entityKey: 1, label: 'Gestão', name: '', roleLabel: 'Gestão' }, items } as PadeTeamData);

test('joins authorized commercial keys only, without mutating the source geography', () => {
  const geo = territory([1, 2, 99]);
  const data = team([member(2, 100), member(1, 20), { ...member(99, 100), entityType: 4 }]);
  const result = buildPadeTerritoryPerformance(geo, data, 'monthly', 'percentage');
  assert.deepEqual(result.state.selectedKeys, [2, 1]);
  assert.equal(result.state.data!.areas.features.length, 2);
  assert.equal(result.state.data!.areas.features[0].properties!.compare_color, '#dc2626');
  const label = result.state.data!.areas.features[1].properties!;
  assert.equal(label.performance_region, 'SUP 2');
  assert.equal(label.performance_manager, 'Gerente 2');
  assert.equal(label.performance_value, '100%');
  assert.equal(geo.areas.features[0].properties!.compare_color, '#000');
});

test('fixed attainment thresholds include overachievement, negative results and invalid bases', () => {
  const values = [-5, 49.9, 50, 79.9, 80, 99.9, 100, 119.9, 120, null];
  const result = buildPadeTerritoryPerformance(territory(values.map((_, i) => i + 1)), team(values.map((value, i) => member(i + 1, value))), 'monthly', 'percentage');
  assert.deepEqual(result.rows.map((row) => row.color), ['#dc2626', '#dc2626', '#f97316', '#f97316', '#eab308', '#eab308', '#22c55e', '#22c55e', '#15803d', TERRITORY_NO_DATA_COLOR]);
});

test('volume uses actual values, preserves zero without target, excludes missing geometry from scale', () => {
  const data = team([member(1, null, 0, 0), member(2, 100, 100, 200), member(3, 100, 1e9, 1e9)]);
  const result = buildPadeTerritoryPerformance(territory([1, 2]), data, 'monthly', 'delivered');
  assert.equal(result.max, 200);
  assert.equal(result.rows[0].value, 0);
  assert.notEqual(result.rows[0].color, TERRITORY_NO_DATA_COLOR);
  assert.equal(result.rows[1].color, '#1e40af');
  assert.equal(result.unmapped, 1);
  assert.equal(result.rows[2].mapped, false);
  assert.equal(buildPadeTerritoryPerformance(territory([1, 2]), data, 'monthly', 'target').rows[1].value, 100);
  assert.equal(buildPadeTerritoryPerformance(territory([1, 2]), data, 'accumulated', 'delivered').rows[1].value, 250);
});

test('commercial detail uses its own product and geography filter follows selected hierarchy level', () => {
  const item = member(52, 97.1);
  const data = { ...team([]), entity: item, product: item.product };
  assert.deepEqual(buildPadeTerritoryPerformance(territory([52, 53]), data, 'monthly', 'percentage').state.selectedKeys, [52]);
  assert.deepEqual(padeTerritoryFilters(item), { ga: '', coord: '' });
  assert.deepEqual(padeTerritoryFilters({ ...item, entityType: 4 }), { ga: '', coord: '52' });
  assert.deepEqual(padeTerritoryFilters({ ...item, entityType: 5 }), { ga: '52', coord: '' });
});

test('empty or entirely unavailable data never generates a NaN scale or a success color', () => {
  const item = member(1, null);
  item.product.monthly.delivered = null;
  item.product.monthly.target = null;
  const result = buildPadeTerritoryPerformance(territory([1]), team([item]), 'monthly', 'delivered');
  assert.equal(result.rows[0].color, TERRITORY_NO_DATA_COLOR);
  assert.equal(result.unavailable, 1);
  assert.equal(result.min, 0); assert.equal(result.max, 0);
  assert.equal(buildPadeTerritoryPerformance(territory([]), team([]), 'monthly', 'target').rows.length, 0);
});

test('legend filters use the same thresholds as colors, combine bands and preserve the full scale', () => {
  const geo = territory([1, 2, 3, 4]);
  const data = team([member(1, 49.9, 100, 40), member(2, 50, 200, 240), member(3, 120, 0, 0), member(4, null, 0, 0)]);
  const red = buildPadeTerritoryPerformance(geo, data, 'monthly', 'percentage', [0]);
  assert.deepEqual(red.state.selectedKeys, [1]);
  assert.deepEqual(red.rows.map((row) => row.regionName), ['SUP 1']);
  assert.equal(red.bands[1].count, 1, 'other band counts stay available while filtering');
  assert.deepEqual(buildPadeTerritoryPerformance(geo, data, 'monthly', 'percentage', [0, 4]).state.selectedKeys, [1, 3]);
  assert.deepEqual(buildPadeTerritoryPerformance(geo, data, 'monthly', 'percentage', [-1]).state.selectedKeys, [4]);
  assert.deepEqual(buildPadeTerritoryPerformance(geo, data, 'monthly', 'percentage', [2]).state.selectedKeys, []);
  const volume = buildPadeTerritoryPerformance(geo, data, 'monthly', 'delivered', [4]);
  assert.deepEqual(volume.state.selectedKeys, [2]);
  assert.equal(volume.max, 240);
  assert.equal(volume.bands[0].count, 3);
  assert.equal(volume.rows[0].color, '#1e40af');
  assert.equal(buildPadeTerritoryPerformance(geo, data, 'monthly', 'delivered').rows.length, 4);
});
