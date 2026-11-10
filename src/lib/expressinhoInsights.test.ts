import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExpressinhoReport, pickExpressinhoAnnouncement } from './expressinhoInsights.ts';
import type { PadeTeamData } from './padeTeam';
import type { PadeMetric } from './padePerformance';

const metric = (delivered: number, target = 100): PadeMetric => ({ target, delivered, percentage: delivered / target * 100, gap: delivered - target, status: 'ok' });
const data = (): PadeTeamData => ({ period: '2026-10', availablePeriods: ['2026-10'],
  entity: { entityType: 3, entityKey: 1, label: 'Supervisão', name: 'Usuário', roleLabel: 'Gerente Comercial' },
  product: { indicator: 270, label: 'Contas', unit: 'quantity_thousands', positionIndicator: false, monthly: metric(20), accumulated: metric(90, 200) },
  items: [], coordinations: [], indicators: [], coverage: { monthly: { total: 0, evaluable: 0, achieved: 0, unavailable: 0 }, accumulated: { total: 0, evaluable: 0, achieved: 0, unavailable: 0 } },
  paceApplicable: true, paceCalendar: { asOfDate: '2026-10-15', totalBusinessDays: 20, elapsedBusinessDays: 10, remainingBusinessDays: 10 },
});

test('insights usam saldo e ritmo mensal reais sem somar unidades ou indicadores', () => {
  const report = buildExpressinhoReport(data(), 'monthly', '123')!;
  assert.match(report.insights[0].text, /20%.*Faltam 80/);
  assert.match(report.insights[1].text, /8 por dia útil nos 10 dias/);
  assert.equal(report.owner, '123');
  assert.match(report.context, /Contas · Mensal · outubro de 2026/);
  assert.match(report.note, /15\/10\/2026/);
});
test('acumulado preserva seu saldo e identifica explicitamente ritmo mensal', () => {
  const report = buildExpressinhoReport(data(), 'accumulated', '123')!;
  assert.match(report.insights[0].text, /45%.*Faltam 110/);
  assert.match(report.insights[1].text, /^No mensal,.*8 por dia/);
});
test('metas atingidas, proximidade e ritmo suficiente não pedem aceleração', () => {
  const source = data();
  source.product!.monthly = metric(110);
  assert.deepEqual(buildExpressinhoReport(source, 'monthly', '123')!.insights.map((item) => item.id), ['achieved']);
  source.product!.monthly = metric(95);
  const report = buildExpressinhoReport(source, 'monthly', '123')!;
  assert.match(report.insights[0].text, /Faltam 5.*perto/);
  assert.match(report.insights[1].text, /ritmo atual está suficiente/);
});
test('ausência de meta, histórico ou números válidos não inventa resultados', () => {
  for (const status of ['no_target', 'missing_data', 'missing_previous', 'incomplete_history'] as const) {
    const source = data(); source.product!.monthly = { ...metric(20), status };
    const report = buildExpressinhoReport(source, 'monthly', '123')!;
    assert.equal(report.insights.length, 1); assert.equal(report.insights[0].id, 'unavailable');
    assert.doesNotMatch(report.insights[0].text, /Faltam \d|atingida|acelerar/);
  }
  const source = data(); source.product!.monthly.delivered = NaN;
  assert.equal(buildExpressinhoReport(source, 'monthly', '123')!.insights[0].id, 'unavailable');
});
test('indicador de posição, calendário ausente ou inválido não gera projeção', () => {
  const source = data(); source.product!.positionIndicator = true;
  assert.equal(buildExpressinhoReport(source, 'monthly', '123')!.insights.length, 1);
  source.product!.positionIndicator = false;
  source.paceCalendar!.asOfDate = '2026-09-15';
  assert.equal(buildExpressinhoReport(source, 'monthly', '123')!.insights.length, 1);
  source.paceCalendar = null;
  assert.equal(buildExpressinhoReport(source, 'monthly', '123')!.insights.length, 1);
});
test('fim do mês e início do mês não criam divisão por zero ou promessa de entrega', () => {
  const source = data(); source.paceCalendar = { asOfDate: '2026-10-30', totalBusinessDays: 20, elapsedBusinessDays: 20, remainingBusinessDays: 0 };
  assert.match(buildExpressinhoReport(source, 'monthly', '123')!.insights[1].text, /não tem mais dias úteis/);
  source.paceCalendar = { asOfDate: '2026-10-01', totalBusinessDays: 20, elapsedBusinessDays: 0, remainingBusinessDays: 20 };
  assert.match(buildExpressinhoReport(source, 'monthly', '123')!.insights[1].text, /ainda não há dias úteis/i);
});
test('dados ausentes não geram insights; contexto e chave mudam por usuário, mês e visão', () => {
  assert.equal(buildExpressinhoReport(undefined, 'monthly', '123'), null);
  const source = data(); const first = buildExpressinhoReport(source, 'monthly', '123')!;
  assert.notEqual(first.key, buildExpressinhoReport(source, 'accumulated', '123')!.key);
  assert.notEqual(first.key, buildExpressinhoReport(source, 'monthly', '456')!.key);
  source.period = null; assert.equal(buildExpressinhoReport(source, 'monthly', '123'), null);
  source.period = '2026-13'; assert.equal(buildExpressinhoReport(source, 'monthly', '123'), null);
});

test('falas automáticas usam indicadores e não repetem o mesmo resultado ao reabrir o painel', () => {
  const source = data();
  const report = buildExpressinhoReport(source, 'monthly', '123')!;
  const spoken = new Set<string>();
  const first = pickExpressinhoAnnouncement(report, spoken)!;
  assert.match(first.text, /20%.*Faltam 80/);
  spoken.add(first.key);
  const second = pickExpressinhoAnnouncement(report, spoken)!;
  assert.match(second.text, /por dia útil/);
  spoken.add(second.key);
  assert.equal(pickExpressinhoAnnouncement({ ...report, key: 'reopened' }, spoken), null);
  source.product!.monthly = metric(25);
  assert.match(pickExpressinhoAnnouncement(buildExpressinhoReport(source, 'monthly', '123'), spoken)!.text, /25%.*Faltam 75/);
  source.product!.monthly.status = 'missing_data';
  assert.equal(pickExpressinhoAnnouncement(buildExpressinhoReport(source, 'monthly', '123'), spoken), null);
  assert.equal(pickExpressinhoAnnouncement(null, spoken), null);
});
