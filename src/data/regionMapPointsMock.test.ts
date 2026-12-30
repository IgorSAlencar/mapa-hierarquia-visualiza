import assert from 'node:assert/strict';
import test from 'node:test';
import { regionPointsToFeatureCollection } from './regionMapPointsMock.ts';
import { STORE_BLOCKED_BADGE_FILTER } from '../lib/storeClosureBadge.ts';
import { isActivePortfolioStore, storeMapDate } from '../lib/storeMapVisibility.ts';

test('a carteira exige atividade e exclui lojas a partir da data de encerramento em São Paulo', () => {
  const today = storeMapDate(new Date('2027-01-01T02:59:59Z'));
  assert.equal(today, '2026-12-31');
  assert.equal(isActivePortfolioStore({}, today), false);
  assert.equal(isActivePortfolioStore({ hasPortfolioActivity: false }, today), false);
  const active = { hasPortfolioActivity: true };
  assert.equal(isActivePortfolioStore(active, today), true);
  assert.equal(isActivePortfolioStore({ ...active, dataEncerramentoBacen: '2026-12-30' }, today), false);
  assert.equal(isActivePortfolioStore({ ...active, dataEncerramentoBacen: '2026-12-31' }, today), false);
  assert.equal(isActivePortfolioStore({ ...active, dataEncerramentoBacen: '2027-01-01T00:00:00.000Z' }, today), true);
});

test('marca a loja como encerrada quando a data do BACEN já passou', () => {
  const collection = regionPointsToFeatureCollection([
    {
      id: 'loja-encerrada',
      nome: 'Loja encerrada',
      kind: 'loja',
      lngLat: [-46.63, -23.55],
      dataEncerramentoBacen: '2026-08-01',
      dataBloqueio: '2026-07-15',
    },
  ]);

  assert.equal(collection.features[0]?.properties?.store_closed, '1');
  assert.equal(collection.features[0]?.properties?.store_blocked, '1');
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
  assert.equal(collection.features[0]?.properties?.store_blocked, '0');
  assert.equal(collection.features[0]?.properties?.dt_encerramento_bacen, '');
});

test('marca loja bloqueada pela mesma data usada no popup', () => {
  const collection = regionPointsToFeatureCollection([
    {
      id: 'loja-bloqueada',
      nome: 'Loja bloqueada',
      kind: 'loja',
      lngLat: [-43.2, -22.91],
      dataBloqueio: '2026-07-15',
    },
  ]);

  assert.equal(collection.features[0]?.properties?.store_closed, '0');
  assert.equal(collection.features[0]?.properties?.store_blocked, '1');
});

test('filtro do cadeado exclui lojas encerradas', () => {
  assert.deepEqual(STORE_BLOCKED_BADGE_FILTER, [
    'all',
    ['==', ['get', 'store_blocked'], '1'],
    ['!=', ['get', 'store_closed'], '1'],
  ]);
});
