import assert from 'node:assert/strict';
import test from 'node:test';
import { isRoutePendingNotification, routePendingActions, routePendingSummary } from './routePendingNotification.js';

test('route summary shows pending and total stores with the route date', () => {
  const summary = routePendingSummary({ ROTEIRO_NOME: 'Centro', ROTEIRO_DATA: '2026-11-10',
    PENDING_STORE_COUNT: 7, ROUTE_STORE_COUNT: 10 });
  assert.equal(summary.message, 'O roteiro “Centro” de 10/11/2026 tem 7 de 10 lojas sem tratativa registrada.');
  assert.equal(summary.pendingStoreCount, 7);
  assert.equal(summary.totalStoreCount, 10);
});

test('singular and snapshot messages do not invent a route total', () => {
  assert.equal(routePendingSummary({ PENDING_STORE_COUNT: 1, ROUTE_STORE_COUNT: 1 }).message,
    'O roteiro de visitas tem 1 de 1 loja sem tratativa registrada.');
  assert.equal(routePendingSummary({ PENDING_STORE_COUNT: 10 }).message,
    'O roteiro de visitas tem 10 lojas sem tratativa registrada.');
});

test('only overdue treatment alerts with a route are grouped', () => {
  assert.equal(isRoutePendingNotification({ TIPO: 'TRATATIVA_PENDENTE', ROTEIRO_ID: 'r' }), true);
  assert.equal(isRoutePendingNotification({ TIPO: 'ATRASO_TRATATIVA_EQUIPE', ROTEIRO_ID: 'r' }), true);
  assert.equal(isRoutePendingNotification({ TIPO: 'TRATATIVA_PENDENTE', ROTEIRO_ID: null }), false);
  assert.equal(isRoutePendingNotification({ TIPO: 'PRODUTO_SEM_EVOLUCAO', ROTEIRO_ID: 'r' }), false);
  assert.deepEqual(routePendingActions({ TIPO: 'TRATATIVA_PENDENTE' }), ['VER_ROTEIRO', 'ADIAR_LEMBRETE']);
  assert.deepEqual(routePendingActions({ TIPO: 'ATRASO_TRATATIVA_EQUIPE' }), ['VER_ROTEIRO']);
});
