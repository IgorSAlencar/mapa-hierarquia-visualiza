import { formatPadePercentage, formatPadePeriod, formatPadeValue, PADE_STATUS_DETAIL, type PadeView } from './padePerformance.ts';
import { calculatePadePace, remainingPadeTarget, type PadeTeamData } from './padeTeam.ts';

export interface ExpressinhoInsight { id: string; text: string; tone: 'positive' | 'attention' | 'neutral' }
export interface ExpressinhoReport {
  key: string; owner: string; indicator: number; period: string; view: PadeView;
  context: string; insights: ExpressinhoInsight[]; note: string;
}

/** Speak about real changes once per session; missing data stays in the manual conversation. */
export function pickExpressinhoAnnouncement(report: ExpressinhoReport | null, spoken: ReadonlySet<string>): { key: string; text: string } | null {
  if (!report) return null;
  for (const insight of report.insights) {
    if (insight.id === 'unavailable') continue;
    const key = JSON.stringify([report.owner, report.indicator, report.period, report.view, insight.id, insight.text]);
    if (!spoken.has(key)) return { key, text: insight.text };
  }
  return null;
}

/** Uses the same metric and business-day calculation as Meu desempenho. */
export function buildExpressinhoReport(data: PadeTeamData | undefined, view: PadeView, owner: string): ExpressinhoReport | null {
  const product = data?.product;
  if (!data?.period || !/^\d{4}-(0[1-9]|1[0-2])$/.test(data.period) || !product) return null;
  const metric = product[view];
  const insights: ExpressinhoInsight[] = [];
  const valid = metric.status === 'ok' && metric.target !== null && Number.isFinite(metric.target) && metric.target > 0
    && metric.delivered !== null && Number.isFinite(metric.delivered) && metric.percentage !== null && Number.isFinite(metric.percentage);
  if (!valid) {
    insights.push({ id: 'unavailable', tone: 'neutral', text: PADE_STATUS_DETAIL[metric.status] || 'Ainda não tenho dados completos para analisar este indicador.' });
  } else {
    const remaining = remainingPadeTarget(metric)!;
    const percentage = formatPadePercentage(metric.percentage);
    if (remaining === 0) insights.push({ id: 'achieved', tone: 'positive', text: `Meta atingida! Você chegou a ${percentage} em ${product.label}.` });
    else insights.push({ id: 'gap', tone: metric.percentage! >= 90 ? 'positive' : 'attention',
      text: `${product.label}: ${percentage} da meta. Faltam ${formatPadeValue(remaining, product.unit)}${metric.percentage! >= 90 ? ' — você está perto!' : ' para completar.'}` });
  }
  const calendar = data.paceCalendar;
  const calendarValid = calendar && /^\d{4}-\d{2}-\d{2}$/.test(calendar.asOfDate) && Number.isFinite(Date.parse(`${calendar.asOfDate}T12:00:00Z`)) && calendar.asOfDate.startsWith(`${data.period}-`)
    && [calendar.totalBusinessDays, calendar.elapsedBusinessDays, calendar.remainingBusinessDays].every((days) => Number.isInteger(days) && days >= 0)
    && calendar.totalBusinessDays > 0 && calendar.elapsedBusinessDays + calendar.remainingBusinessDays === calendar.totalBusinessDays;
  const monthlyValid = product.monthly.status === 'ok' && product.monthly.target !== null && product.monthly.target > 0
    && Number.isFinite(product.monthly.target) && product.monthly.delivered !== null && Number.isFinite(product.monthly.delivered);
  const pace = valid && !product.positionIndicator && data.paceApplicable && calendarValid && monthlyValid
    ? calculatePadePace(product.monthly, calendar!) : null;
  if (pace && pace.status !== 'achieved') {
    const prefix = view === 'accumulated' ? 'No mensal, ' : '';
    const daily = pace.requiredDaily === null ? '' : formatPadeValue(Math.ceil(pace.requiredDaily), product.unit);
    const text = pace.status === 'on_track' ? `${prefix}seu ritmo atual está suficiente para a meta. Mantenha o foco!`
      : pace.status === 'accelerate' ? `${prefix}para chegar à meta, precisa de ${daily} por dia útil nos ${calendar!.remainingBusinessDays} dias restantes.`
        : pace.status === 'no_days_left' ? `${prefix}o período não tem mais dias úteis e a meta ainda tem saldo pendente.`
          : `${prefix}ainda não há dias úteis decorridos para comparar seu ritmo.`;
    insights.push({ id: 'pace', tone: pace.status === 'on_track' ? 'positive' : pace.status === 'not_started' ? 'neutral' : 'attention', text: text[0].toUpperCase() + text.slice(1) });
  }
  return {
    key: `${owner}:${product.indicator}:${data.period}:${view}:${JSON.stringify([metric, product.monthly, calendar])}`,
    owner, indicator: product.indicator, period: data.period, view,
    context: `${product.label} · ${view === 'monthly' ? 'Mensal' : 'Acumulado'} · ${formatPadePeriod(data.period)}`,
    insights,
    note: product.positionIndicator ? 'Indicador de posição: sem projeção de ritmo.'
      : pace ? `Ritmo mensal estimado até ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(new Date(`${calendar!.asOfDate}T12:00:00Z`))}. A data real de atualização não está disponível.`
        : 'Dados de Meu desempenho. Sem estimativa de ritmo para este indicador.',
  };
}
