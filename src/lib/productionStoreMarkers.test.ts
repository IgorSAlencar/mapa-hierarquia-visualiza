import assert from 'node:assert/strict';
import test from 'node:test';
import { productionMarkerCounts, productionStoreClassifications, productionStoresToMapPoints } from './productionStoreMarkers.ts';
import type { ProductionHeatmapStoreRow } from './mapDataApi';

const store = (chaveLoja: string, extra: Partial<ProductionHeatmapStoreRow> = {}): ProductionHeatmapStoreRow => ({
  chaveLoja, nome: `Loja ${chaveLoja}`, codAg: '1', nomeAg: 'Agência', municipalityCode: '2800308',
  municipalityName: 'Aracaju', uf: 'SE', value: 0, qtdContas: 0, hasContas: false,
  hasProduction: false, hasProductionLast4Months: false, lng: -37, lat: -11, ...extra,
});

test('indicador usa M0 verde, histórico amarelo e quatro meses sem produção vermelho', () => {
  const stores = [store('green', { hasProduction: true }), store('yellow', { hasProductionLast4Months: true }), store('red')];
  const classifications = productionStoreClassifications(stores);
  assert.deepEqual(classifications, { 'sql-loja-green': 'baixa', 'sql-loja-yellow': 'media', 'sql-loja-red': 'alta' });
  assert.deepEqual(productionMarkerCounts(productionStoresToMapPoints(stores), classifications), { total: 3, alta: 1, media: 1, baixa: 1 });
});

test('a loja sem histórico entra apenas no total, sem simular produção zero', () => {
  const points = productionStoresToMapPoints([store('unknown'), store('red')]);
  assert.deepEqual(productionMarkerCounts(points, { 'sql-loja-red': 'alta' }), { total: 2, baixa: 0, media: 0, alta: 1 });
});

test('lojas sem coordenadas válidas e duplicatas não aumentam a contagem do mapa', () => {
  const stores = [store('valid'), store('valid'), store('missing', { lat: null }), store('zero', { lng: 0, lat: 0 }),
    store('invalid', { lat: 91 }), store('nan', { lng: NaN }), store('')];
  const points = productionStoresToMapPoints(stores);
  assert.equal(points.length, 1);
  assert.deepEqual(productionMarkerCounts(points, productionStoreClassifications(stores)), { total: 1, alta: 1, media: 0, baixa: 0 });
});

test('contagem respeita o conjunto filtrado e preserva dados de encerramento e tipo', () => {
  const stores = [store('closed', { tipoPosto: 'Varejo', dataEncerramentoBacen: '2026-08-01' }),
    store('blocked', { hasProduction: true, dataBloqueio: '2026-07-01' })];
  const points = productionStoresToMapPoints(stores);
  assert.equal(points[0].dataEncerramentoBacen, '2026-08-01');
  assert.equal(points[0].tipoPosto, 'Varejo');
  assert.equal(points[1].dataBloqueio, '2026-07-01');
  assert.deepEqual(productionMarkerCounts(points.slice(1), productionStoreClassifications(stores)), { total: 1, alta: 0, media: 0, baixa: 1 });
});
