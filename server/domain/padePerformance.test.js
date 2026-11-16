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

const journey = (rows, period) => program(rows, 'credito', period).items.find((item) => item.indicator === 290);
const journeyRow = (month, target, delivered, extra = {}) => row(month, target, delivered, { IND: 290, ...extra });

test('credito na jornada com primeiro registro em julho usa o proprio valor sem exigir junho', () => {
  const result = journey([journeyRow(7, 100, 80)], '2026-07');
  assert.deepEqual(result.monthly, { target: 100, delivered: 80, percentage: 80, gap: -20, status: 'ok' });
  assert.deepEqual(result.accumulated, result.monthly);
});

test('credito na jornada acumulado usa diferencas depois do primeiro registro e preserva lacunas internas', () => {
  const result = journey([journeyRow(7, 100, 80), journeyRow(8, 250, 200)], '2026-08');
  assert.equal(result.monthly.target, 150);
  assert.equal(result.monthly.delivered, 120);
  assert.equal(result.accumulated.target, 250);
  const missingAugust = journey([journeyRow(7, 100, 80), journeyRow(9, 250, 200)], '2026-09');
  assert.equal(missingAugust.monthly.status, 'missing_previous');
  assert.equal(missingAugust.accumulated.target, 250);
});

test('credito na jornada de origem mensal acumula somente de julho em diante', () => {
  const july = journey([journeyRow(7, 100, 80, { APURACAO: 'M' })], '2026-07');
  assert.deepEqual(july.accumulated, july.monthly);
  const august = journey([
    journeyRow(7, 100, 80, { APURACAO: 'M' }),
    journeyRow(8, 150, 170, { APURACAO: 'M' }),
  ], '2026-08');
  assert.equal(august.monthly.target, 150);
  assert.equal(august.accumulated.target, 250);
  assert.equal(august.accumulated.delivered, 250);
  assert.equal(august.accumulated.percentage, 100);
});

test('credito na jornada mensal nao ignora lacunas nem dados invalidos depois do primeiro registro', () => {
  for (const history of [
    [journeyRow(7, 100, 80, { APURACAO: 'M' })],
    [journeyRow(8, null, 80, { APURACAO: 'M' })],
  ]) {
    const result = journey([...history, journeyRow(9, 150, 170, { APURACAO: 'M' })], '2026-09');
    assert.equal(result.monthly.status, 'ok');
    assert.equal(result.accumulated.status, 'incomplete_history');
    assert.equal(result.accumulated.target, null);
  }
  const invalidJuly = journey([journeyRow(7, null, 80)], '2026-07');
  assert.equal(invalidJuly.monthly.status, 'missing_data');
  assert.equal(invalidJuly.accumulated.status, 'missing_data');
});

test('antes do primeiro registro e para chaves sem registro os valores continuam indisponiveis', () => {
  const beforeLaunch = journey([journeyRow(7, 100, 80)], '2026-06');
  assert.equal(beforeLaunch.monthly.status, 'missing_data');
  assert.equal(beforeLaunch.accumulated.status, 'missing_data');
  assert.equal(program([row(9, 900, 850)], 'credito', '2026-09', [1, 2]).monthly.status, 'missing_data');
});

test('consorcio inicia no primeiro mes de cada chave e consolida valores calculados individualmente', () => {
  const result = program([
    row(3, 100, 80, { IND: 285 }), row(4, 200, 160, { IND: 285 }),
    row(5, 300, 260, { IND: 285 }),
    row(5, 100, 120, { IND: 285, CHAVE: 2 }),
  ], 'credito', '2026-05', [1, 2, 2]).items.find((item) => item.indicator === 285);
  assert.deepEqual(result.monthly, { target: 200, delivered: 220, percentage: 110, gap: 20, status: 'ok' });
  assert.equal(result.accumulated.target, 400);
  assert.equal(result.accumulated.delivered, 380);
});

test('origem mensal acumula desde o inicio de cada chave e indicador independentemente da ordem das linhas', () => {
  const rows = [
    row(5, 150, 170, { IND: 285, APURACAO: 'M' }),
    row(3, 50, 30, { IND: 285, APURACAO: 'M' }),
    row(5, 100, 120, { IND: 285, CHAVE: 2, APURACAO: 'M' }),
    row(1, 900, 800, { IND: 280, APURACAO: 'M' }),
    row(4, 100, 80, { IND: 285, APURACAO: 'M' }),
  ];
  const result = program(rows, 'credito', '2026-05', [1, 2]).items.find((item) => item.indicator === 285);
  assert.equal(result.monthly.target, 250);
  assert.equal(result.monthly.delivered, 290);
  assert.equal(result.accumulated.target, 400);
  assert.equal(result.accumulated.delivered, 400);
  assert.equal(result.accumulated.percentage, 100);
});

test('inicio da chave nao descarta primeiro registro nulo nem com apuracao invalida', () => {
  for (const first of [
    row(3, null, 80), row(3, 100, null), row(3, 100, 80, { APURACAO: 'X' }),
  ]) {
    const result = program([first, row(4, 200, 160)], 'credito', '2026-04');
    assert.equal(result.monthly.status, 'missing_previous');
    assert.equal(result.accumulated.target, 200);
  }
});

test('primeiro mes com meta e realizado zero conta como inicio da chave', () => {
  for (const APURACAO of ['A', 'M']) {
    const result = program([row(3, 0, 0, { APURACAO }), row(5, 100, 80, { APURACAO })], 'credito', '2026-05');
    assert.equal(result[APURACAO === 'A' ? 'monthly' : 'accumulated'].status,
      APURACAO === 'A' ? 'missing_previous' : 'incomplete_history');
  }
});

test('lacunas de dados nunca aparecem como producao zero nem como acumulado parcial', () => {
  assert.equal(program([row(7, 100, 80), row(9, 900, 850)]).monthly.status, 'missing_previous');
  assert.equal(program([row(9, 900, 850)]).accumulated.target, 900);
  assert.equal(program([row(9, 900, 850)], 'credito', '2026-09', [1, 2]).accumulated.status, 'missing_data');
  const monthly = program([row(1, 100, 80, { IND: 171, APURACAO: 'M' }), row(3, 150, 170, { IND: 171, APURACAO: 'M' })], 'adquirencia', '2026-03').items[0];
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
