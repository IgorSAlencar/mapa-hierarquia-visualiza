import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, ComposedChart, Line, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SelectField } from '@/components/ui/select-field';
import { fetchStoreAccountsDaily } from '@/lib/mapDataApi';
import type { PadeStoreProduction } from '@/lib/padeTeam';
import type { PadeView } from '@/lib/padePerformance';
import { formatPortfolioPeriod } from '@/lib/padePortfolioProduction';
import { compareAccountsDays, previousAccountsPeriod } from '@/lib/storeAccountsComparison';

export interface PortfolioProductionDetail {
  value: string;
  status: string;
  period: string;
  selectedPeriod: string;
  view: PadeView;
  production?: PadeStoreProduction;
}

const number = new Intl.NumberFormat('pt-BR');
const monthLabel = (period: number) => new Date(Math.floor(period / 100), period % 100 - 1, 1)
  .toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');

export default function StoreAccountsDetail({ storeId, detail }: { storeId: string; detail: PortfolioProductionDetail }) {
  const monthly = detail.view === 'monthly';
  const context = `${storeId}:${detail.selectedPeriod}`;
  const previousPeriod = previousAccountsPeriod(detail.selectedPeriod);
  const [comparisonSelection, setComparisonSelection] = useState<{ context: string; period: string; enabled: boolean } | null>(null);
  const selection = comparisonSelection?.context === context ? comparisonSelection : { context, period: previousPeriod, enabled: true };
  const changeComparison = (updates: Partial<typeof selection>) => setComparisonSelection({ ...selection, ...updates });
  const currentMonth = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date());
  const comparisonOptions = [
    { value: '', label: 'Sem comparação' },
    { value: previousPeriod, label: `${formatPortfolioPeriod(previousPeriod, 'monthly')} · anterior` },
    ...Array.from({ length: Number(currentMonth.slice(0, 4)) - 1999 }, (_, index) => {
      const year = String(Number(currentMonth.slice(0, 4)) - index);
      return Array.from({ length: 12 }, (_, month) => {
        const period = `${year}-${String(12 - month).padStart(2, '0')}`;
        return { value: period, label: formatPortfolioPeriod(period, 'monthly'), group: year };
      }).filter((option) => option.value <= currentMonth && option.value !== detail.selectedPeriod && option.value !== previousPeriod);
    }).flat(),
  ];
  const validComparison = /^20\d{2}-(0[1-9]|1[0-2])$/.test(selection.period) && selection.period <= currentMonth && selection.period !== detail.selectedPeriod;
  const comparisonEnabled = monthly && selection.enabled && validComparison;
  const daily = useQuery({
    queryKey: ['store-accounts-daily', storeId, detail.selectedPeriod],
    queryFn: ({ signal }) => fetchStoreAccountsDaily(storeId, detail.selectedPeriod, signal),
    enabled: monthly && Boolean(storeId),
    staleTime: 60_000,
    retry: false,
  });
  const comparisonQuery = useQuery({
    queryKey: ['store-accounts-daily', storeId, selection.period],
    queryFn: ({ signal }) => fetchStoreAccountsDaily(storeId, selection.period, signal),
    enabled: comparisonEnabled && Boolean(storeId),
    staleTime: 60_000,
    retry: false,
  });
  const days = daily.data?.available ? daily.data.points : [];
  const comparisonDays = comparisonEnabled && comparisonQuery.data?.available && !comparisonQuery.isError ? comparisonQuery.data.points : [];
  const comparison = compareAccountsDays(days, comparisonDays);
  const showComparison = comparisonDays.length > 0;
  const currentLabel = formatPortfolioPeriod(detail.selectedPeriod, 'monthly');
  const comparisonLabel = validComparison ? formatPortfolioPeriod(selection.period, 'monthly') : '';
  const data = monthly
    ? comparison.data
    : (detail.production?.months ?? []).map((point) => ({ label: monthLabel(point.period), value: point.value, comparison: null }));
  const hasData = data.some((point) => point.value !== null);
  const incomplete = data.some((point) => point.value === null);
  const dailyTotal = days.reduce((sum, point) => sum + point.value, 0);
  const title = monthly ? 'Contas por dia útil' : 'Contas por mês';

  return <section className="border-t border-slate-100 px-3 py-3" aria-label="Contas da loja na carteira">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Contas</h3>
      <span className="text-[10px] text-slate-500">{detail.period}</span>
    </div>
    <p className="mt-2 text-base font-bold leading-none tabular-nums text-slate-900">{detail.value}</p>
    <p className="mt-0.5 text-[11px] text-slate-600">{detail.status}</p>
    <div className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50/40 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[11px] font-semibold text-slate-800">{title}</h4>
        {monthly && <div className="flex items-center gap-1.5">
          <span className="text-[9px] text-slate-500">Comparar</span>
          <SelectField aria-label="Mês para comparar Contas" value={selection.enabled ? selection.period : ''} options={comparisonOptions}
            onValueChange={(period) => changeComparison({ period: period || selection.period, enabled: Boolean(period) })}
            className="h-6 w-[120px] rounded-md border-slate-200 bg-white/80 px-2 text-[10px] font-normal text-slate-600 shadow-none" />
        </div>}
      </div>
      {monthly && selection.enabled && !validComparison && <p role="status" className="mt-2 text-[10px] text-slate-600">Escolha um mês diferente do selecionado, até o mês atual.</p>}
      {comparisonEnabled && comparisonQuery.isPending && <p role="status" className="mt-2 text-[10px] text-slate-500">Carregando comparação…</p>}
      {comparisonEnabled && !comparisonQuery.isPending && (comparisonQuery.isError || !comparisonQuery.data?.available) && <div className="mt-2 text-[10px] text-slate-600" role="status">
        <p>{comparisonQuery.isError ? 'Não foi possível carregar a comparação.' : `Dados indisponíveis para ${comparisonLabel}.`}</p>
        <button type="button" onClick={() => void comparisonQuery.refetch()} disabled={comparisonQuery.isFetching}
          className="mt-1 font-semibold text-emerald-700 underline underline-offset-2 disabled:opacity-50">Tentar comparação novamente</button>
      </div>}
      {monthly && daily.isPending ? <p role="status" className="py-8 text-center text-xs text-slate-500">Carregando produção diária…</p>
        : monthly && daily.isError ? <p role="status" className="py-4 text-xs text-slate-600">Não foi possível carregar a produção diária.</p>
          : !hasData ? <p className="py-6 text-center text-xs text-slate-500">Dados indisponíveis para este período.</p>
            : <>
              {monthly && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600" aria-label="Legenda da comparação de Contas">
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-emerald-500" aria-hidden />{currentLabel}</span>
                {showComparison && <span className="inline-flex items-center gap-1"><i className="w-3 border-t-2 border-emerald-800" aria-hidden />{comparisonLabel}</span>}
              </div>}
              <div className="mt-2 h-40 w-full" role="img" aria-label={`${title}. ${data.map((point) => `${monthly ? 'Dia útil ' : ''}${point.label}: ${point.value == null ? 'indisponível' : `${number.format(point.value)} contas`}${monthly && showComparison ? `; ${comparisonLabel}: ${point.comparison == null ? 'indisponível' : `${number.format(point.comparison)} contas`}` : ''}`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -24 }}>
                    <CartesianGrid stroke="#d1fae5" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={7} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#d1fae5' }} formatter={(value: number, name: string) => [`${number.format(value)} contas`, name]}
                      labelFormatter={(label) => monthly ? `${label}º dia útil` : label}
                      contentStyle={{ borderRadius: 8, borderColor: '#a7f3d0', fontSize: 11 }} />
                    <Bar dataKey="value" name={monthly ? currentLabel : 'Contas'} fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={26} isAnimationActive={false} />
                    {monthly && showComparison && <Line dataKey="comparison" name={comparisonLabel} type="linear" stroke="#065f46" strokeWidth={2}
                      dot={{ r: 2, fill: '#065f46', strokeWidth: 0 }} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-center text-[9px] text-slate-500">{monthly ? 'Dia útil do mês' : 'Meses do ano selecionado'}</p>
              {monthly && showComparison && <div className="mt-2 rounded-md border border-emerald-100 bg-white p-2 text-[10px] text-slate-600" aria-label="Resumo da comparação de Contas">
                {comparison.commonDays > 0 ? <>
                  <p className="text-sm font-semibold text-slate-800">{comparison.difference! > 0 ? '+' : ''}{number.format(comparison.difference!)} contas
                    {comparison.percentage !== null && <span className="ml-1.5 text-[11px] font-medium text-slate-500">({comparison.percentage > 0 ? '+' : ''}{comparison.percentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</span>}</p>
                  <p className="mt-1">{currentLabel}: <strong>{number.format(comparison.currentTotal)}</strong> · {comparisonLabel}: <strong>{number.format(comparison.previousTotal)}</strong></p>
                  <p className="mt-1 text-[9px] text-slate-500">Base diária · {comparison.commonDays} dias úteis em comum</p>
                </> : <p>Sem dias úteis em comum para comparar.</p>}
              </div>}
              {monthly && !showComparison && <div className="mt-2 flex justify-between gap-2 border-t border-emerald-100 pt-2 text-[10px] text-slate-600">
                <span>Base diária: <strong className="text-emerald-800">{number.format(dailyTotal)} contas</strong></span>
                <span><strong className="text-emerald-800">{days.filter((point) => point.value !== 0).length}</strong> dias com produção</span>
              </div>}
              {incomplete && !showComparison && <p className="mt-2 text-[10px] text-slate-500">{monthly ? 'Dias' : 'Meses'} sem dados não são representados como zero.</p>}
            </>}
      {monthly && !daily.isPending && (daily.isError || !hasData) && <button type="button" onClick={() => void daily.refetch()} disabled={daily.isFetching}
        className="mt-1 rounded-md border border-emerald-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-emerald-800 disabled:opacity-50">Tentar carregar gráfico novamente</button>}
    </div>
    <p className="mt-2 text-[9px] text-slate-500">Contas · Produção das lojas da carteira atual.</p>
  </section>;
}
