import assert from 'node:assert/strict';
import test from 'node:test';
import { territoryOverlayPoints } from './territoryOverlayPoints.ts';
import { regionPointsToFeatureCollection } from '../data/regionMapPointsMock.ts';
import { readStorePopupInfoFromProperties } from '../components/StoreInfoPopup.ts';
import type { SqlMapPoint } from './mapDataApi';

const point = (manager: number, id: string): GeoJSON.Feature => ({
  type: 'Feature',
  properties: { chave_supervisao: manager, id, nome: `Ponto ${id}` },
  geometry: { type: 'Point', coordinates: [-48, -25] },
});
const collection: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection', features: [point(100, '7'), point(100, '7'), point(200, '8')],
};

test('territory markers keep only the focused snapshot points, without duplicates or extra current stores', () => {
  const details: SqlMapPoint[] = [
    { id: 'sql-loja-7', kind: 'loja', nome: 'Loja completa', chaveLoja: '007', lngLat: [-49, -26], codAg: '12',
      nomeAg: 'Agência Centro', gerenteComercial: 'Maria', segmento: 'VAREJO', dataBloqueio: '2026-09-01' },
    { id: 'sql-loja-9', kind: 'loja', nome: 'Fora da competência', chaveLoja: '9', lngLat: [-49, -26] },
  ];
  const stores = territoryOverlayPoints(collection, 100, 'loja', details);
  assert.equal(stores.length, 1);
  assert.equal(stores[0].id, 'sql-loja-7');
  assert.deepEqual(stores[0].lngLat, [-48, -25]);
  const feature = regionPointsToFeatureCollection(stores).features[0];
  assert.equal(feature.properties?.store_blocked, '1');
  const popup = readStorePopupInfoFromProperties(feature.properties);
  assert.equal(popup.kind, 'loja');
  assert.equal(popup.chaveLoja, '7');
  assert.equal(popup.codAg, '12');
  assert.equal(popup.nomeAg, 'Agência Centro');
  assert.equal(popup.gerenteComercial, 'Maria');
  assert.equal(popup.segmento, 'VAREJO');
});

test('agency markers use the standard kind, agency code and address for selection and details', () => {
  const agencies = territoryOverlayPoints(collection, 200, 'agencia', [
    { id: 'sql-agencia-8', kind: 'agencia', nome: 'Agência Centro', codAg: '0008',
      lngLat: [-48, -25], enderecoFormatado: 'Rua Central, 10' },
  ]);
  const props = regionPointsToFeatureCollection(agencies).features[0].properties;
  assert.equal(props?.kind, 'agencia');
  assert.equal(props?.id, 'sql-agencia-8');
  assert.equal(props?.cod_ag, '8');
  assert.equal(props?.cod_ag_key, '8');
  assert.equal(props?.endereco_formatado, 'Rua Central, 10');
});

test('fallback markers retain business identifiers for detail loading and disappear without a focused manager', () => {
  const stores = territoryOverlayPoints(collection, 100, 'loja');
  const props = regionPointsToFeatureCollection(stores).features[0].properties;
  assert.equal(readStorePopupInfoFromProperties(props).chaveLoja, '7');
  assert.equal(props?.kind, 'loja');
  assert.deepEqual(territoryOverlayPoints(collection, null, 'loja'), []);
  assert.deepEqual(territoryOverlayPoints(collection, 300, 'agencia'), []);
  assert.deepEqual(territoryOverlayPoints(undefined, 100, 'loja'), []);
});

test('all-points mode includes only checked territories and deduplicates shared business points', () => {
  const shared: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection', features: [...collection.features, point(200, '7'), point(300, '9')].map(feature => ({
      ...feature, properties: { ...feature.properties, codAg: '101', gerenteComercial: 'Maria', descSupervisao: 'Centro' },
    })),
  };
  const stores = territoryOverlayPoints(shared, [100, 200], 'loja');
  assert.deepEqual(stores.map((store) => store.chaveLoja), ['7', '8']);
  assert.equal(stores[0].codAg, '101');
  assert.equal(stores[0].gerenteComercial, 'Maria');
  assert.equal(stores[0].descSupervisao, 'Centro');
  assert.equal(stores[0].tipoPosto, 'Varejo');
  assert.deepEqual(territoryOverlayPoints(shared, [200], 'agencia').map((agency) => agency.codAg), ['8', '7']);
  assert.deepEqual(territoryOverlayPoints(shared, [], 'loja'), []);
});
