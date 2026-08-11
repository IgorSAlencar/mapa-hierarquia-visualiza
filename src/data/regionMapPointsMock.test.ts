import assert from 'node:assert/strict';
import test from 'node:test';
import { regionPointsToFeatureCollection } from './regionMapPointsMock.ts';

test('marca a loja como encerrada quando existe data do BACEN', () => {
  const collection = regionPointsToFeatureCollection([
    {
      id: 'loja-encerrada',
      nome: 'Loja encerrada',
      kind: 'loja',
      lngLat: [-46.63, -23.55],
      dataEncerramentoBacen: '2026-08-01',
    },
  ]);

  assert.equal(collection.features[0]?.properties?.store_closed, '1');
  assert.equal(
    collection.features[0]?.properties?.dt_encerramento_bacen,
    '2026-08-01'
  );
});

test('mantem loja ativa fora do filtro do badge', () => {
  const collection = regionPointsToFeatureCollection([
    {
      id: 'loja-ativa',
      nome: 'Loja ativa',
      kind: 'loja',
      lngLat: [-43.17, -22.9],
      dataEncerramentoBacen: null,
    },
  ]);

  assert.equal(collection.features[0]?.properties?.store_closed, '0');
  assert.equal(collection.features[0]?.properties?.dt_encerramento_bacen, '');
});
