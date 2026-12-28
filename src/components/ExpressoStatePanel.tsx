import React, { useEffect, useState } from 'react';
import { Building2, ChevronDown, ChevronLeft, ChevronRight, Flame, Info, Landmark, Map, MapPin, Minus, Store, Users, X } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { ExpressoRegionMetrics } from '@/lib/expressoRegionMock';
import type { ProductionQuantileScale } from '@/lib/municipalityChoropleth';

interface ExpressoStatePanelProps {
  regionName: string;
  cityFocus: string | null;
  metrics: ExpressoRegionMetrics;
  metricsAvailable?: boolean;
  onClose: () => void;
  onBackToState?: () => void;
  onOpenProductivitySheet: () => void;
  municipalityCount: number | null;
  managerCount: number | null;
  managersLoading: boolean;
  managersError: boolean;
  populationEnabled: boolean;
  onPopulationToggle: () => void;
  population: {
    loading: boolean;
    error: string | null;
    population: number | null;
    scale: ProductionQuantileScale;
    onRetry: () => void;
  };
  /** Painel recolhido: mantém a seleção (e a malha de municípios) sem ocupar a tela. */
  minimized?: boolean;
  onMinimize?: () => void;
  onRestore?: () => void;
}

const ExpressoStatePanel: React.FC<ExpressoStatePanelProps> = ({
  regionName,
  cityFocus,
  metrics,
  metricsAvailable = true,
  onClose,
  onBackToState,
  onOpenProductivitySheet,
  municipalityCount,
  managerCount,
  managersLoading,
  managersError,
  populationEnabled,
  onPopulationToggle,
  population,
  minimized = false,
  onMinimize,
  onRestore,
}) => {
  const [animateIn, setAnimateIn] = useState(false);
  const municipalityName = cityFocus?.trim();
  const headerTitle = municipalityName || regionName;
  const commercialValue = (value: number) => metricsAvailable ? fmtInt(value) : '—';

  useEffect(() => {
    setAnimateIn(false);
    const timer = window.setTimeout(() => setAnimateIn(true), 12);
    return () => window.clearTimeout(timer);
  }, [minimized]);

  if (minimized) {
    return (
      <button
        type="button"
        onClick={onRestore}
        className="pointer-events-auto absolute right-0 top-[68%] z-20 flex -translate-y-1/2 items-center gap-2 rounded-l-xl border border-r-0 border-slate-200 bg-white py-3 pl-3 pr-2.5 text-slate-700 shadow-lg shadow-slate-900/10 transition-colors hover:bg-slate-50"
        aria-label={`Reabrir painel de ${headerTitle}`}
        title="Reabrir painel"
      >
        <ChevronLeft className="h-4 w-4 shrink-0 text-teal-600" aria-hidden />
        <span className="max-w-[140px] truncate text-sm font-semibold leading-tight text-slate-900">{headerTitle}</span>
      </button>
    );
  }

  return (
    <div
      className={`absolute inset-y-0 right-0 z-20 w-[min(96vw,420px)] transform transition-all duration-500 ease-out pointer-events-auto ${
        animateIn ? 'translate-x-0 opacity-100' : 'translate-x-8 opacity-0'
      }`}
      role="dialog"
      aria-labelledby="expresso-panel-title"
    >
      <div className="flex h-full max-h-full flex-col overflow-hidden rounded-l-xl border border-slate-200 bg-slate-50 shadow-sm">
        <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {municipalityName && onBackToState ? (
                <button type="button" onClick={onBackToState}
                  className="inline-flex items-center gap-1 rounded text-left text-xs font-medium text-teal-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600">
                  <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  Voltar para {regionName}
                </button>
              ) : (
                <p className="flex items-center gap-1.5 text-xs font-medium text-teal-700">
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {municipalityName ? `Município · ${regionName}` : 'Estado'}
                </p>
              )}
              <h2 id="expresso-panel-title" className="mt-1 break-words text-xl font-semibold leading-tight text-slate-900">
                {headerTitle}
              </h2>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <div className="flex items-center gap-1">
                {onMinimize && (
                  <button
                    type="button"
                    onClick={onMinimize}
                    className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Minimizar painel (mantém a malha de municípios)"
                    title="Minimizar painel"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Fechar painel e limpar seleção"
                  title="Fechar e limpar seleção"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4">
          <section aria-labelledby="expresso-network-heading">
            <SectionHeading id="expresso-network-heading">Rede de atendimento</SectionHeading>
            <div className="grid grid-cols-2 gap-2">
              <KpiCard icon={Building2} label="Agências" value={commercialValue(metrics.agencias)} />
              <KpiCard icon={Landmark} label="PAs" value={commercialValue(metrics.pas)} hint="Postos de atendimento." />
              <KpiCard icon={MapPin} label="Praças presença" value={commercialValue(metrics.pracasPresencas)} />
              <KpiCard icon={Store} label="Lojas" value={commercialValue(metrics.lojas)} />
            </div>
            {metricsAvailable ? (
              <LojasBreakdown key={headerTitle} metrics={metrics} />
            ) : (
              <p className="mt-2.5 flex items-start gap-1.5 text-xs text-slate-600">
                <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
                Dados comerciais indisponíveis para esta seleção.
              </p>
            )}
          </section>

          <section aria-labelledby="expresso-coverage-heading">
            <SectionHeading id="expresso-coverage-heading">Cobertura territorial</SectionHeading>
            <div className="grid grid-cols-2 gap-2 text-teal-700">
              {!municipalityName && (
                <KpiCard icon={Map} label="Municípios"
                  value={municipalityCount == null ? '—' : fmtInt(municipalityCount)}
                  hint="Municípios do estado na base do IBGE." />
              )}
              <KpiCard icon={Users} label="Gerentes"
                value={managersLoading ? '…' : managerCount == null ? '—' : fmtInt(managerCount)}
                hint={managersError ? 'Não foi possível carregar os gerentes.' : 'Gerentes da equipe acessível com sede no território selecionado.'} />
            </div>
          </section>

          <section aria-labelledby="expresso-intelligence-heading">
            <SectionHeading id="expresso-intelligence-heading">Inteligência territorial</SectionHeading>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-2">
              <MapOption icon={Users} title="Mapa populacional" description="Distribuição da população"
                onClick={onPopulationToggle} pressed={populationEnabled} />
              <MapOption icon={Flame} title="Mapa de produção" description="Concentração da atividade comercial"
                onClick={onOpenProductivitySheet} />
            </div>
            {populationEnabled && (
              <div className="mt-2 space-y-3 rounded-xl border border-teal-100 bg-white p-3">
                {population.loading ? <p role="status" className="text-xs text-slate-500">Carregando mapa populacional…</p>
                  : population.error ? <div role="alert" className="text-xs text-rose-700">{population.error}
                    <button type="button" onClick={population.onRetry} className="ml-2 font-semibold underline">Tentar novamente</button></div>
                  : <>
                    <p className="text-lg font-semibold tabular-nums text-slate-900">
                      {population.population?.toLocaleString('pt-BR') ?? 'Sem dado'}
                      <span className="ml-1 text-xs font-normal text-slate-500">habitantes</span>
                    </p>
                    <p className="text-[11px] text-slate-500">Faixas por município no estado · habitantes</p>
                    <div aria-label="Legenda do mapa populacional" className="space-y-1">
                      {population.scale.ranges.map((range, index) => <div key={index} className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: range.color }} />
                        {range.min.toLocaleString('pt-BR')} a {range.max.toLocaleString('pt-BR')}
                      </div>)}
                      <p className="text-[10px] text-slate-500">Sem dado: cinza</p>
                    </div>
                  </>}
                <p className="text-[10px] text-teal-700">Fonte: IBGE_POP · população total da base SQL</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

function buildLojasBreakdown(
  lojas: number,
  lojasAtivas: number,
  lojasAtivasPorGrupo?: {
    varejo: number;
    grandesRedes: number;
    exclusivo: number;
    casasBahia: number;
  }
) {
  const groups = [
    { id: 'varejo', label: 'Varejo', ratio: 0.49, activeRatio: 0.48 },
    {
      id: 'grandes-redes',
      label: 'Grandes Redes',
      ratio: 0.28,
      activeRatio: 0.28,
    },
    {
      id: 'exclusivo',
      label: 'Exclusivo',
      ratio: 0.13,
      activeRatio: 0.13,
    },
    {
      id: 'casas-bahia',
      label: 'Casas Bahia',
      ratio: 0.1,
      activeRatio: 0.11,
    },
  ] as const;

  const split = (total: number, key: 'ratio' | 'activeRatio') => {
    const normalizedTotal = Math.max(0, Math.round(total));
    let cumulativeRatio = 0;
    let allocated = 0;
    return groups.map((group, index) => {
      cumulativeRatio += group[key];
      const target = index === groups.length - 1 ? normalizedTotal : Math.round(normalizedTotal * cumulativeRatio);
      const value = target - allocated;
      allocated = target;
      return value;
    });
  };

  const totalSplit = split(lojas, 'ratio');
  const activeSplit = lojasAtivasPorGrupo
    ? [
        Math.max(0, Math.round(lojasAtivasPorGrupo.varejo)),
        Math.max(0, Math.round(lojasAtivasPorGrupo.grandesRedes)),
        Math.max(0, Math.round(lojasAtivasPorGrupo.exclusivo)),
        Math.max(0, Math.round(lojasAtivasPorGrupo.casasBahia)),
      ]
    : split(lojasAtivas, 'activeRatio');

  return groups.map((group, index) => ({
    ...group,
    total: totalSplit[index],
    ativas: activeSplit[index],
  }));
}

function fmtInt(n: number) {
  return Math.max(0, Math.round(n)).toLocaleString('pt-BR');
}

function LojasBreakdown({ metrics }: { metrics: ExpressoRegionMetrics }) {
  const { lojas, lojasAtivas, lojasAtivasPorGrupo } = metrics;
  const groups = buildLojasBreakdown(lojas, lojasAtivas, lojasAtivasPorGrupo);
  return (
    <details className="group mt-2 rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 [&::-webkit-details-marker]:hidden">
        Detalhamento das lojas
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-3 pb-3">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="text-slate-600">
            <tr>
              <th scope="col" className="py-1 font-medium">Grupo</th>
              <th scope="col" className="py-1 text-right font-medium">Lojas</th>
              <th scope="col" className="py-1 text-right font-medium">Ativas</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.id} className="border-t border-slate-100">
                <th scope="row" className="py-1.5 font-normal">{group.label}</th>
                <td className="text-right tabular-nums">{fmtInt(group.total)}</td>
                <td className="text-right tabular-nums">{fmtInt(group.ativas)}</td>
              </tr>
            ))}
            <tr className="border-t border-slate-200 font-semibold">
              <th scope="row" className="py-1.5">Total</th>
              <td className="text-right tabular-nums">{fmtInt(lojas)}</td>
              <td className="text-right tabular-nums">{fmtInt(lojasAtivas)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-slate-500">
          {lojasAtivasPorGrupo ? 'Totais por grupo estimados.' : 'Totais e lojas ativas por grupo estimados.'}
        </p>
      </div>
    </details>
  );
}

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3 id={id} className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
      {children}
    </h3>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Store;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex h-[76px] min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="flex items-start justify-between gap-1.5">
        <span className="text-xs font-medium leading-tight text-slate-700">{label}</span>
        {hint ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label={`Sobre ${label.toLowerCase()}`}
                className="shrink-0 rounded text-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600">
                <Icon className="h-4 w-4" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-[14rem] text-xs">{hint}</TooltipContent>
          </Tooltip>
        ) : <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
      </div>
      <p className="text-2xl font-semibold leading-none tabular-nums tracking-tight text-slate-900">{value}</p>
    </div>
  );
}

function MapOption({
  icon: Icon,
  title,
  description,
  onClick,
  pressed,
}: {
  icon: typeof Store;
  title: string;
  description: string;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed}
      className="group my-1 flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 aria-pressed:bg-teal-50">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-700 group-aria-pressed:bg-teal-100 group-aria-pressed:text-teal-800">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-tight text-slate-900">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-slate-600">{description}</span>
      </span>
      {pressed === undefined
        ? <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        : <span aria-hidden className="h-2 w-2 shrink-0 rounded-full border border-slate-400 group-aria-pressed:border-teal-700 group-aria-pressed:bg-teal-700" />}
    </button>
  );
}

export default ExpressoStatePanel;
