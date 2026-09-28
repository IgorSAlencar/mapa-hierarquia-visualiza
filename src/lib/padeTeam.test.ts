import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePadePace, canManagePadeTeam, canOpenPadePanel, formatPadeBalance, remainingPadeTarget, selectPadeTeamRows, type PadeTeamItem } from './padeTeam.ts';
import type { AuthUser } from './authApi';

const item = (key: number, target: number | null, delivered: number | null, name = `Gerente ${key}`): PadeTeamItem => {
  const metric = { target, delivered, percentage: target && delivered !== null ? delivered / target * 100 : null, gap: target !== null && delivered !== null ? delivered - target : null, status: target === null || delivered === null ? 'missing_data' as const : target === 0 ? 'no_target' as const : 'ok' as const };
  return { entityType: 3, entityKey: key, name, label: `Supervisão ${key}`, roleLabel: 'Gerente Comercial', product: { indicator: 272, label: 'Crédito', unit: 'currency_millions', positionIndicator: false, monthly: metric, accumulated: { ...metric, target: 100, delivered: key, percentage: key, status: 'ok' } } };
};
test('saldo ordena por impacto sem substituir total do gestor, com desempate deterministico', () => {
  const rows = [item(4, 1000, 800), item(3, 100, 0), item(2, 200, 100), item(1, 100, 0), item(5, null, null), item(6, 100, 130)];
  assert.deepEqual(selectPadeTeamRows(rows, 'monthly', 'gap', '').map((row) => row.entityKey), [4, 1, 3, 2, 6, 5]);
  assert.equal(remainingPadeTarget(rows[5].product.monthly), 0);
  assert.equal(remainingPadeTarget(rows[4].product.monthly), null);
  assert.equal(rows[0].entityKey, 4, 'Nao altera o array da consulta.');
});
test('proximos da meta inclui somente pendentes validos e deixa sem base ao final', () => {
  const rows = [item(1, 100, 110), item(2, 100, 90), item(3, 100, 20), item(4, 0, 5), item(5, null, null)];
  assert.deepEqual(selectPadeTeamRows(rows, 'monthly', 'near', '').map((row) => row.entityKey), [2, 3, 4, 5]);
  assert.deepEqual(selectPadeTeamRows(rows, 'accumulated', 'percentage', '').map((row) => row.entityKey), [1, 2, 3, 4, 5]);
});
test('busca normaliza acentos e permissoes excluem supervisor e admin', () => {
  assert.equal(selectPadeTeamRows([item(1, 100, 10, 'João')], 'monthly', 'name', 'joao').length, 1);
  for (const role of ['admin', 'supervisor']) assert.equal(canManagePadeTeam({ role, isAdmin: false } as AuthUser), false);
  assert.equal(canManagePadeTeam({ role: 'gerente_area', isAdmin: true } as AuthUser), false);
  assert.equal(canManagePadeTeam({ role: 'coordenador', isAdmin: false } as AuthUser), true);
  assert.equal(canOpenPadePanel({ role: 'supervisor', isAdmin: false } as AuthUser), true);
  assert.equal(canOpenPadePanel({ role: 'admin', isAdmin: true } as AuthUser), false);
});
test('saldo pequeno permanece legivel em reais e unidades', () => {
  assert.equal(formatPadeBalance(351.42, 'currency_millions'), 'R$ 351');
  assert.equal(formatPadeBalance(2, 'quantity_thousands'), '2');
});
test('ritmo usa realizado mensal ate ontem e saldo pelos dias uteis restantes', () => {
  const calendar = { asOfDate: '2026-09-25', totalBusinessDays: 22, elapsedBusinessDays: 18, remainingBusinessDays: 4 };
  const metric = item(1, 20_592_792, 19_893_956).product.monthly;
  const pace = calculatePadePace(metric, calendar);
  assert.equal(pace?.currentDaily, 19_893_956 / 18);
  assert.equal(pace?.requiredDaily, 698_836 / 4);
  assert.equal(pace?.status, 'on_track');
  assert.equal(calculatePadePace(item(2, 100, 10).product.monthly, calendar)?.status, 'accelerate');
  assert.equal(calculatePadePace(item(3, 100, 120).product.monthly, calendar)?.status, 'achieved');
  assert.equal(calculatePadePace(item(4, 100, 10).product.monthly, { ...calendar, elapsedBusinessDays: 22, remainingBusinessDays: 0 })?.status, 'no_days_left');
  assert.equal(calculatePadePace(item(5, 100, 10).product.monthly, { ...calendar, elapsedBusinessDays: 0, remainingBusinessDays: 22 })?.status, 'not_started');
  assert.equal(calculatePadePace(item(6, null, null).product.monthly, calendar), null);
});
