import React, { useEffect, useState } from 'react';
import { Building2, ChevronLeft, Crown, Eye, EyeOff, Flame, Map, MapPin, Minus, ShoppingCart, Store, Users, X } from 'lucide-react';
import type { ExpressoRegionMetrics } from '@/lib/expressoRegionMock';
import type { ProductionQuantileScale } from '@/lib/municipalityChoropleth';

interface ExpressoStatePanelProps {
  regionName: string;
  cityFocus: string | null;
  metrics: ExpressoRegionMetrics;
  metricsAvailable?: boolean;
  onClose: () => void;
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
  const lojasBreakdown = buildLojasBreakdown(metrics.lojas, metrics.lojasAtivas, metrics.lojasAtivasPorGrupo);
  /** Com município selecionado: destaque no município; estado no chip. Só estado: título é o estado. */
  const headerTitle = cityFocus?.trim() ? cityFocus.trim() : regionName;
  const stateContextLabel = cityFocus?.trim() && regionName?.trim() ? regionName.trim() : null;

  useEffect(() => {
    setAnimateIn(false);
    const timer = window.setTimeout(() => setAnimateIn(true), 12);
    return () => window.clearTimeout(timer);
  }, [regionName, cityFocus]);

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
      className={`absolute inset-y-0 right-0 z-20 w-[min(96vw,480px)] transform transition-all duration-500 ease-out pointer-events-auto ${
        animateIn ? 'translate-x-0 opacity-100' : 'translate-x-8 opacity-0'
      }`}
      role="dialog"
      aria-labelledby="expresso-panel-title"
    >
      <div className="flex h-full max-h-full flex-col overflow-hidden rounded-l-2xl border border-slate-200 bg-slate-50 shadow-2xl">
        <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
         
         
                Visão da região
              </p>
              <h2 id="expresso-panel-title" className="mt-1 truncate text-lg font-semibold leading-tight text-slate-900">
                {headerTitle}
              </h2>
              <p className="mt-1 text-xs leading-snug text-slate-500">
                {stateContextLabel
                  ? `Região · ${stateContextLabel}`
                  : 'Visão geral da região'}
              </p>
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
              {stateContextLabel && (
                <p
                  className="inline-flex max-w-[180px] items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                  title={`Estado: ${stateContextLabel}`}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden />
                  <span className="truncate">{stateContextLabel}</span>
                </p>
              )}
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <section aria-label="Indicadores principais">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Indicadores principais
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <KpiCard
                icon={<Building2 className="h-4 w-4 text-slate-600" />}
                label="Agências"
                value={metricsAvailable ? fmtInt(metrics.agencias) : '—'}
              />
              <KpiCard
                icon={<Store className="h-4 w-4 text-slate-600" />}
                label="PAs"
                value={metricsAvailable ? fmtInt(metrics.pas) : '—'}
              />
              <KpiCard
                icon={<MapPin className="h-4 w-4 text-slate-600" />}
                label="Praças Presenças"
                value={metricsAvailable ? fmtInt(metrics.pracasPresencas) : '—'}
              />
              {metricsAvailable
                ? <LojasBreakdownCard total={metrics.lojas} ativas={metrics.lojasAtivas} groups={lojasBreakdown} />
                : <KpiCard icon={<Store className="h-4 w-4 text-slate-600" />} label="Lojas" value="—"
                    hint="Resumo comercial indisponível para esta região" className="col-span-2 sm:col-span-3" />}
            </div>
          </section>

          <section aria-label="Cobertura da região">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Cobertura da região
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <KpiCard icon={<Map className="h-4 w-4 text-teal-600" />} label="Municípios"
                value={municipalityCount == null ? '—' : fmtInt(municipalityCount)}
                hint={cityFocus ? 'Município selecionado' : 'Na base IBGE do estado'} />
              <KpiCard icon={<Users className="h-4 w-4 text-teal-600" />} label="Gerentes"
                value={managersLoading ? '…' : managerCount == null ? '—' : fmtInt(managerCount)}
                hint={managersError ? 'Não foi possível carregar' : 'Com sede na região · equipe acessível'} />
            </div>
          </section>

          <section aria-label="Mapas de calor" className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Mapas de calor</p>
              <p className="mt-1 text-xs text-slate-500">Explore os indicadores de {headerTitle}.</p>
            </div>
            <button type="button" onClick={onPopulationToggle} aria-pressed={populationEnabled}
              className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition-colors ${populationEnabled ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              {populationEnabled ? <EyeOff className="h-4 w-4 shrink-0" /> : <Eye className="h-4 w-4 shrink-0" />}
              {populationEnabled ? 'Ocultar mapa populacional' : 'Visualizar mapa populacional'}
            </button>
            {!populationEnabled && <p className="text-[11px] leading-relaxed text-slate-500">Clique em Visualizar para aplicar a população total de {headerTitle} no mapa.</p>}
            {populationEnabled && (
              <div className="space-y-3 border-l-2 border-teal-100 pl-3">
                <p className="text-xs font-medium text-slate-600">Indicador: população total</p>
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
            <button type="button" onClick={onOpenProductivitySheet}
              className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-left text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50">
              <Flame className="h-4 w-4 shrink-0 text-sky-600" /> Mapa de calor de produção
            </button>
            <p className="text-[11px] leading-relaxed text-slate-500">A seleção da região será mantida. No mapa de produção, escolha o indicador e o período.</p>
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
    { id: 'varejo', label: 'Varejo', ratio: 0.49, activeRatio: 0.48, color: 'text-sky-600', iconTone: 'bg-sky-50' },
    {
      id: 'grandes-redes',
      label: 'Grandes Redes',
      ratio: 0.28,
      activeRatio: 0.28,
      color: 'text-emerald-700',
      iconTone: 'bg-emerald-50',
    },
    {
      id: 'exclusivo',
      label: 'Exclusivo',
      ratio: 0.13,
      activeRatio: 0.13,
      color: 'text-violet-600',
      iconTone: 'bg-violet-50',
    },
    {
      id: 'casas-bahia',
      label: 'Casas Bahia',
      ratio: 0.1,
      activeRatio: 0.11,
      color: 'text-rose-500',
      iconTone: 'bg-rose-50',
    },
  ] as const;

  const split = (total: number, key: 'ratio' | 'activeRatio') => {
    const normalizedTotal = Math.max(0, Math.round(total));
    let remaining = normalizedTotal;
    return groups.map((group, index) => {
      const isLast = index === groups.length - 1;
      const value = isLast ? remaining : Math.max(0, Math.round(normalizedTotal * group[key]));
      if (!isLast) remaining -= value;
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

function LojasBreakdownCard({
  total,
  ativas,
  groups,
}: {
  total: number;
  ativas: number;
  groups: Array<{
    id: string;
    label: string;
    total: number;
    ativas: number;
    color: string;
    iconTone: string;
  }>;
}) {
  return (
    <div className="col-span-2 rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm sm:col-span-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium leading-tight text-slate-600">Lojas</span>
        <Store className="h-4 w-4 text-slate-600" />
      </div>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{fmtInt(total)}</p>
      <p className="mt-0.5 text-[11px] text-slate-500">{fmtInt(ativas)} ativas</p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:hidden">
        {groups.map((group) => (
          <div key={group.id} className="flex min-h-[72px] flex-col justify-between py-1">
            <div className="grid grid-cols-[28px_minmax(0,1fr)] items-start gap-1.5">
              <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${group.iconTone}`}>
                {group.id === 'varejo' ? (
                  <ShoppingCart className="h-4 w-4 text-sky-600" />
                ) : group.id === 'grandes-redes' ? (
                  <Building2 className="h-4 w-4 text-emerald-700" />
                ) : group.id === 'exclusivo' ? (
                  <Crown className="h-4 w-4 text-violet-600" />
                ) : (
                  <span className="text-sm font-bold leading-none text-rose-500">B</span>
                )}
              </span>
              <p className="min-w-0 break-words text-[11px] font-medium leading-snug text-slate-700">
                {group.label}
              </p>
            </div>
            <div className="mt-2 grid h-[34px] grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-base font-semibold tabular-nums">
              <span className="text-right text-slate-900">{fmtInt(group.total)}</span>
              <span className="shrink-0 text-slate-300">|</span>
              <span className={`text-left ${group.color}`}>{fmtInt(group.ativas)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Colunas com largura mínima uniforme; borda à esquerda + padding para não sobrepor texto */}
      <div className="mt-3 hidden min-w-0 sm:grid sm:grid-cols-4 sm:gap-0">
        {groups.map((group, index) => (
          <div
            key={group.id}
            className={`grid min-h-[76px] min-w-0 grid-rows-[1fr_auto] py-1 ${
              index > 0 ? 'border-l border-slate-200 pl-3 pr-2' : 'pr-3'
            }`}
          >
            <div className="grid grid-cols-[28px_minmax(0,1fr)] items-start gap-1.5 pt-0.5">
              <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${group.iconTone}`}>
                {group.id === 'varejo' ? (
                  <ShoppingCart className="h-4 w-4 text-sky-600" />
                ) : group.id === 'grandes-redes' ? (
                  <Building2 className="h-4 w-4 text-emerald-700" />
                ) : group.id === 'exclusivo' ? (
                  <Crown className="h-4 w-4 text-violet-600" />
                ) : (
                  <span className="text-sm font-bold leading-none text-rose-500">B</span>
                )}
              </span>
              <p className="min-w-0 break-words pr-1 text-[11px] font-medium leading-snug text-slate-700">
                {group.label}
              </p>
            </div>
            <div className="mt-auto grid h-[34px] grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-base font-semibold tabular-nums">
              <span className="text-right text-slate-900">{fmtInt(group.total)}</span>
              <span className="shrink-0 text-slate-300">|</span>
              <span className={`min-w-0 text-left ${group.color}`}>{fmtInt(group.ativas)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  hint,
  className = '',
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium leading-tight text-slate-600">{label}</span>
        <span className="shrink-0">{icon}</span>
      </div>
      <p className="mt-1.5 text-base font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-[10px] text-slate-500">{hint}</p>}
    </div>
  );
}

export default ExpressoStatePanel;
