import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPadePrograms, currentPadePeriod, padeScopeForUser, parsePadePeriod } from './padePerformance.js';

const row = (month, target, delivered, extra = {}) => ({
  CHAVE: 1, IND: 272, DT_DATA: 20260001 + month * 100, APURACAO: 'A', META: target, REALIZADO: delivered, ...extra,
});
const program = (rows, id = 'credito', period = '2026-09', keys = [1]) => buildPadePrograms(rows, period, keys).find((item) => item.id === id);

test('mensal consolida duplicatas antes da diferenca e preserva atingimento acima de 100%', () => {
  const result = program([row(8, 700, 630), row(8, 100, 90), row(9, 900, 850)]);
  assert.deepEqual(result.monthly, { target: 100, delivered: 130, percentage: 130, gap: 30, status: 'ok' });
  assert.equal(result.accumulated.target, 900);
  assert.equal(result.accumulated.delivered, 850);
});

test('varias chaves do mesmo nivel usam razao dos totais, nunca media de percentuais', () => {
  const result = program([
    row(8, 800, 720), row(9, 900, 850),
    row(8, 100, 50, { CHAVE: 2 }), row(9, 1000, 600, { CHAVE: 2 }),
  ], 'credito', '2026-09', [1, 2, 2]);
  assert.equal(result.monthly.percentage, 68);
  assert.equal(result.monthly.target, 1000);
});

test('janeiro usa seu proprio valor, sem subtrair dezembro', () => {
  assert.equal(program([row(1, 100, 80)], 'credito', '2026-01').monthly.percentage, 80);
});

test('as excecoes de posicao preservam o valor do periodo nas duas visoes', () => {
  for (const [indicator, id] of [[75, 'pade'], [141, 'realizando'], [380, 'iap']]) {
    const result = program([row(8, 900, 850, { IND: indicator, APURACAO: 'M' }), row(9, 100, 120, { IND: indicator, APURACAO: 'M' })], id);
    assert.deepEqual(result.monthly, result.accumulated);
    assert.equal(result.monthly.percentage, 120);
    assert.equal(result.positionIndicator, true);
  }
});

test('origem mensal usa o mes direto e soma o historico no acumulado', () => {
  const result = program([row(1, 100, 80, { IND: 171, APURACAO: 'M' }), row(2, 150, 170, { IND: 171, APURACAO: 'M' })], 'adquirencia', '2026-02').items[0];
  assert.equal(result.monthly.target, 150);
  assert.equal(result.monthly.delivered, 170);
  assert.equal(result.accumulated.target, 250);
  assert.equal(result.accumulated.percentage, 100);
});

test('lacunas de dados nunca aparecem como producao zero nem como acumulado parcial', () => {
  assert.equal(program([row(9, 900, 850)]).monthly.status, 'missing_previous');
  assert.equal(program([row(9, 900, 850)]).accumulated.target, 900);
  assert.equal(program([row(9, 900, 850)], 'credito', '2026-09', [1, 2]).accumulated.status, 'missing_data');
  const monthly = program([row(2, 150, 170, { IND: 171, APURACAO: 'M' })], 'adquirencia', '2026-02').items[0];
  assert.equal(monthly.monthly.status, 'ok');
  assert.equal(monthly.accumulated.status, 'incomplete_history');
  assert.equal(monthly.accumulated.target, null);
});

test('meta zero/nula e realizado nulo nao produzem percentuais artificiais', () => {
  const noTarget = program([row(1, 0, 50)], 'credito', '2026-01').monthly;
  assert.equal(noTarget.percentage, null);
  assert.equal(noTarget.delivered, 50);
  assert.equal(noTarget.status, 'no_target');
  assert.equal(program([row(1, null, 50)], 'credito', '2026-01').monthly.status, 'missing_data');
  assert.equal(program([row(1, 50, null)], 'credito', '2026-01').monthly.percentage, null);
});

test('total do produto vem do indicador pai, sem somar filhos ou metrica PADE limitada', () => {
  const result = program([row(1, 100, 180, { ATG_PADE: 1.5 }), row(1, 1000, 500, { IND: 280 })], 'credito', '2026-01');
  assert.equal(result.monthly.percentage, 180);
  assert.equal(result.items[0].monthly.percentage, 50);
  assert.equal(result.color, '#f04464');
  assert.equal(result.items[0].color, result.color);
  for (const item of buildPadePrograms([], '2026-01', [1])) {
    for (const child of item.items) assert.equal(child.color, item.color);
  }
  assert.equal(program([row(1, 1000, 500, { IND: 280 })], 'credito', '2026-01').monthly.status, 'missing_data');
});

test('somente os tres perfis comerciais validos podem acessar', () => {
  for (const user of [null, { role: 'admin', funcional: '123' }, { role: 'supervisor', isAdmin: true, funcional: '123' }, { role: 'GR', funcional: '123' }, { role: 'toString', funcional: '123' }, { role: 'supervisor' }]) {
    assert.throws(() => padeScopeForUser(user), { code: 'PADE_FORBIDDEN' });
  }
  assert.equal(padeScopeForUser({ role: 'gerente_area', funcional: '123' }).type, 5);
  assert.equal(padeScopeForUser({ role: 'coordenador', funcional: '123' }).type, 4);
  assert.equal(padeScopeForUser({ role: 'supervisor', funcional: '123' }).type, 3);
});

test('periodos invalidos e futuros sao recusados; o calendario usa Brasilia', () => {
  for (const value of ['2025-09', '2026-13', '2026-10', '', ['2026-09'], '2026-09; SELECT 1']) {
    assert.throws(() => parsePadePeriod(value, '2026-09'), { code: 'PADE_INVALID_PERIOD' });
  }
  assert.equal(parsePadePeriod('2026-09', '2026-09'), '2026-09');
  assert.equal(parsePadePeriod(undefined, '2026-09'), null);
  assert.equal(currentPadePeriod(new Date('2026-10-01T01:00:00Z')), '2026-09');
});
