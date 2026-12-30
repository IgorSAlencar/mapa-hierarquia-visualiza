import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProductionQuantileScale,
  mergeProductionHeatmapIntoFeatureCollection,
  municipalityCodeFromProperties,
  normalizeMunicipalityCode,
  productionQuantileClass,
  productionNavigationScope,
} from './municipalityChoropleth.ts';

test('identifica a UF única pelas lojas da carteira, mesmo com outras UFs no catálogo do IBGE', () => {
  const sp = { uf: 'SP', storeCount: 8, municipalityCount: 645 };
  const rj = { uf: 'RJ', storeCount: 0, municipalityCount: 92 };
  const scope = productionNavigationScope({ universeByUf: [sp, rj], rows: [], municipalityCodes: ['3550308'] });
  assert.equal(scope.singleUf, 'SP');
  assert.ok(scope.allowsState('SP'));
  assert.ok(!scope.allowsState('RJ'));
  assert.ok(scope.allowsMunicipality('3550308'));
  assert.ok(!scope.allowsMunicipality('3509502'));
  assert.ok(!scope.allowsMunicipality('3304557'));
  assert.equal(productionNavigationScope({ universeByUf: [sp, { ...rj, storeCount: 1 }], rows: [] }).singleUf, null);
  assert.equal(productionNavigationScope({ universeByUf: [rj], rows: [] }).singleUf, null);
  assert.equal(productionNavigationScope(null).singleUf, null);
  assert.ok(!productionNavigationScope(null).allowsState('SP'));
});

test('normaliza e resolve códigos municipais sem usar o nome', () => {
  assert.equal(normalizeMunicipalityCode('3550308'), '3550308');
  assert.equal(normalizeMunicipalityCode(3509502), '3509502');
  assert.equal(normalizeMunicipalityCode(4102321.0), '4102321');
  assert.equal(normalizeMunicipalityCode('4.102321e+006'), '4102321');
  assert.equal(normalizeMunicipalityCode('4102321.0'), '4102321');
  assert.equal(normalizeMunicipalityCode('123'), null);
  assert.equal(municipalityCodeFromProperties({ COD_IBGE: '3550308' }), '3550308');
});

test('quantis preservam empates e separam zeros', () => {
  const scale = buildProductionQuantileScale([0, 1, 1, 2, 3, 100]);
  assert.equal(scale.thresholds.length, 4);
  assert.equal(productionQuantileClass(0, scale.thresholds), -1);
  assert.equal(productionQuantileClass(1, scale.thresholds), 0);
  assert.equal(productionQuantileClass(100, scale.thresholds), 4);
});

test('mescla municípios homônimos exclusivamente pelo código', () => {
  const fc: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { id: '1111111', name: 'Bom Jesus' }, geometry: null },
      { type: 'Feature', properties: { id: '2222222', name: 'Bom Jesus' }, geometry: null },
    ],
  };
  const rows = [
    { municipalityCode: '1111111', municipalityName: 'Bom Jesus', uf: 'PI', value: 10, producingStores: 2, storeCount: 2 },
    { municipalityCode: '2222222', municipalityName: 'Bom Jesus', uf: 'RS', value: 50, producingStores: 4, storeCount: 4 },
  ];
  const merged = mergeProductionHeatmapIntoFeatureCollection(
    fc,
    rows,
    buildProductionQuantileScale(rows.map((row) => row.value))
  );
  assert.equal(merged.features[0].properties?.heatValue, 10);
  assert.equal(merged.features[1].properties?.heatValue, 50);
  assert.equal(merged.features[1].properties?.heatUf, 'RS');
});
