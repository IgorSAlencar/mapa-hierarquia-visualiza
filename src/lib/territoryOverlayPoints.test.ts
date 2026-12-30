import assert from 'node:assert/strict';
import test from 'node:test';
import { territoryOverlayPoints, territoryOverlaySeats } from './territoryOverlayPoints.ts';
import { isActivePortfolioStore } from './storeMapVisibility.ts';
import type { TerritoryItem } from './territoryApi';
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

test('commercial seats follow territory selection and colors while retaining the standard supervisor marker', () => {
  const items = [{ chaveSupervisao: 100, color: '#ea580c' }, { chaveSupervisao: 200, color: '#2563eb' }] as TerritoryItem[];
  const seat = (key: number, level: SqlMapPoint['commercialLevel'] = 'supervisor'): SqlMapPoint => ({
    id: `seat-${level}-${key}`, nome: `Sede ${key}`, kind: 'supervisor', commercialLevel: level,
    chaveEntidade: key, lngLat: [-48, -25], seatColor: '#7c3aed', personName: 'Maria',
  });
  const seats = [seat(100), seat(200), seat(300), seat(100, 'coordenador'), seat(100, 'gerente_area'),
    { ...seat(100), lngLat: [NaN, -25] as [number, number] }];
  const visible = territoryOverlaySeats(items, [100, 200], seats);
  assert.deepEqual(visible.map(point => [point.chaveEntidade, point.seatColor]), [[100, '#ea580c'], [200, '#2563eb']]);
  const props = regionPointsToFeatureCollection(visible).features[0].properties;
  assert.equal(props?.kind, 'supervisor');
  assert.equal(props?.commercial_level, 'supervisor');
  assert.equal(props?.chave_entidade, 100);
  assert.equal(props?.seat_color, '#ea580c');
  assert.equal(visible[0].personName, 'Maria');
  assert.equal(seats[0].seatColor, '#7c3aed');
  assert.deepEqual(territoryOverlaySeats(items, [200], seats).map(point => point.chaveEntidade), [200]);
  assert.deepEqual(territoryOverlaySeats(items, [], seats), []);
  assert.equal(territoryOverlaySeats([{ ...items[0], color: '#ca8a04' }], [100], seats)[0].seatColor, '#ca8a04');
});

test('commercial team levels include only parents of the selected territories', () => {
  const items = [{ chaveSupervisao: 100, color: '#ea580c' }, { chaveSupervisao: 200, color: '#2563eb' }] as TerritoryItem[];
  const seat = (key: number, level: SqlMapPoint['commercialLevel'], coord: number, ga: number): SqlMapPoint => ({
    id: `${level}-${key}`, nome: `Sede ${key}`, kind: 'supervisor', commercialLevel: level,
    chaveEntidade: key, chaveCoordenacao: coord, chaveGerenciaArea: ga, lngLat: [-48, -25],
  });
  const seats = [seat(100, 'supervisor', 10, 1), seat(200, 'supervisor', 20, 2),
    seat(10, 'coordenador', 10, 1), seat(20, 'coordenador', 20, 2),
    seat(1, 'gerente_area', 0, 1), seat(2, 'gerente_area', 0, 2)];
  assert.deepEqual(territoryOverlaySeats(items, [100], seats, ['coordenador', 'gerente_area']).map(point => point.id),
    ['coordenador-10', 'gerente_area-1']);
  assert.deepEqual(territoryOverlaySeats(items, [], seats, ['supervisor', 'coordenador', 'gerente_area']), []);
  assert.deepEqual(territoryOverlaySeats(items, [100, 200], seats, []), []);
});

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

test('territory markers respect activity, type and closure even without extra details', () => {
  const features = [
    { hasPortfolioActivity: true, tipoPosto: 'Grandes Redes' },
    { hasPortfolioActivity: false },
    { hasPortfolioActivity: true, dataEncerramentoBacen: '2026-11-30' },
    {},
  ].map((props, index) => {
    const feature = point(100, String(index + 1));
    return { ...feature, properties: { ...feature.properties, ...props } };
  });
  const stores = territoryOverlayPoints({ type: 'FeatureCollection', features }, 100, 'loja');
  assert.equal(stores.length, 4);
  assert.equal(stores[0].tipoPosto, 'Grandes Redes');
  assert.deepEqual(stores.filter(store => isActivePortfolioStore(store, '2026-12-01')).map(store => store.chaveLoja), ['1']);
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
