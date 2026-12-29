import React, { useMemo } from 'react';
import { SelectField, type SelectFieldOption } from '@/components/ui/select-field';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Loader2,
  MapPinned,
  RefreshCw,
  Store,
  X,
} from 'lucide-react';
import type {
  ProductionHeatmapMetric,
  ProductionHeatmapUnit,
} from '@/lib/mapDataApi';
import type { ProductionQuantileScale } from '@/lib/municipalityChoropleth';

export interface ProductionHeatmapPanelSummary {
  value: number;
  producingStores: number;
  municipalitiesWithData: number;
  /** Total de lojas na região (com ou sem produção). */
  storeCount: number;
  /** Total oficial de municípios na região (ibge..IBGE_POP). */
  municipalityCount: number;
  excludedStoresWithoutMunicipality: number;
}

interface ProductionHeatmapPanelProps {
  metrics: ProductionHeatmapMetric[];
  periods: number[];
  selectedMetricId: string;
  selectedPeriod: number | null;
  contextUf: string | null;
  contextLabel: string;
  backLabel: string;
  optionsLoading: boolean;
  dataLoading: boolean;
  error: string | null;
  viewByMunicipality: boolean;
  onToggleViewByMunicipality: () => void;
  onOpenMunicipalities: () => void;
  onMetricChange: (metricId: string) => void;
  onPeriodChange: (period: number) => void;
  onRetry: () => void;
  onBack: () => void;
  onClose: () => void;
  /** Quando o painel lateral está aberto, recentra a barra na área útil restante. */
  sidePanelExpanded?: boolean;
}

export function formatHeatmapPeriod(period: number | null): string {
  if (!period) return 'Sem período';
  const year = Math.trunc(period / 100);
  const month = period % 100;
  if (month < 1 || month > 12) return String(period);
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
    .format(new Date(year, month - 1, 1))
    .replace('.', '')
    .trim();
  return `${monthLabel}'${String(year).slice(-2)}`;
}

export function formatHeatmapValue(value: number, unit: ProductionHeatmapUnit): string {
  if (unit === 'currency') {
    return value.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 0,
    });
  }
  return Math.round(value).toLocaleString('pt-BR');
}

function formatCompactValue(value: number, unit: ProductionHeatmapUnit): string {
  if (unit === 'currency') {
    if (Math.abs(value) >= 1_000_000) {
      return `R$ ${(value / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
    }
    if (Math.abs(value) >= 1_000) {
      return `R$ ${(value / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
    }
    return formatHeatmapValue(value, unit);
  }
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  }
  if (Math.abs(value) >= 10_000) {
    return `${(value / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  }
  return Math.round(value).toLocaleString('pt-BR');
}

/** Card de totais — renderizado ao lado do dock de zoom no mapa. */
export function ProductionHeatmapTotalsCard({
  summary,
  metric,
  onOpenStoresPanel,
}: {
  summary: ProductionHeatmapPanelSummary;
  metric: ProductionHeatmapMetric;
  /** Abre o painel lateral de lojas/municípios do escopo atual. */
  onOpenStoresPanel?: () => void;
}) {
  const clickable = Boolean(onOpenStoresPanel);
  const producingStoresPercentage =
    summary.storeCount > 0
      ? Math.min(100, Math.round((summary.producingStores / summary.storeCount) * 100))
      : 0;
  const producingMunicipalitiesPercentage =
    summary.municipalityCount > 0
      ? Math.min(
          100,
          Math.round(
            (summary.municipalitiesWithData / summary.municipalityCount) * 100
          )
        )
      : 0;

  return (
    <aside
      data-tutorial="production-summary"
      className="pointer-events-auto w-[min(260px,calc(100vw-7rem))] rounded-2xl border border-slate-200 bg-white p-2 font-sans text-slate-700 shadow-lg shadow-slate-900/15"
      aria-label="Totais de produção"
    >
      <div className="rounded-xl border border-teal-200/80 bg-teal-50 px-3 py-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700 shadow-sm">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[8px] font-semibold uppercase tracking-wide text-teal-700">
                Produto
              </p>
              <p className="truncate text-[11px] font-semibold text-slate-800">
                {metric.shortLabel || metric.label || 'Produção'}
              </p>
            </div>
          </div>
          <div className="min-w-0 text-right">
            <p className="text-[8px] font-semibold uppercase tracking-wide text-teal-700">
              Produção
            </p>
            <p className="truncate text-sm font-bold tabular-nums text-slate-900">
              {formatHeatmapValue(summary.value, metric.unit)}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onOpenStoresPanel}
          disabled={!clickable}
          aria-label={`${summary.producingStores} lojas com produção, ${summary.storeCount} no total. Ver detalhamento.`}
          title={clickable ? 'Ver lojas do escopo' : undefined}
          className={`min-w-0 rounded-xl border border-slate-200 bg-white p-2 text-left shadow-sm transition-colors ${
            clickable
              ? 'cursor-pointer hover:border-teal-300 hover:bg-teal-50/50'
              : 'cursor-default'
          }`}
        >
          <span className="flex items-center justify-between gap-1">
            <span className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-600">
              <Store className="h-3 w-3 shrink-0" aria-hidden />
              Lojas
            </span>
            <span className="rounded bg-slate-100 px-1 py-0.5 text-[8px] font-semibold tabular-nums text-slate-600">
              {producingStoresPercentage}%
            </span>
          </span>
          <span className="mt-1.5 flex items-baseline gap-1">
            <strong className="text-sm font-bold tabular-nums text-slate-900">
              {summary.producingStores.toLocaleString('pt-BR')}
            </strong>
            <span className="text-[8px] uppercase text-teal-700">com produção</span>
          </span>
          <span className="mt-0.5 block truncate text-[9px] font-medium text-slate-400">
            {summary.storeCount.toLocaleString('pt-BR')} no total
          </span>
          <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-slate-100">
            <span
              className="block h-full rounded-full bg-teal-600"
              style={{ width: `${producingStoresPercentage}%` }}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenStoresPanel}
          disabled={!clickable}
          aria-label={`${summary.municipalitiesWithData} municípios com produção, ${summary.municipalityCount} no total. Ver detalhamento.`}
          title={clickable ? 'Ver municípios do escopo' : undefined}
          className={`min-w-0 rounded-xl border border-slate-200 bg-white p-2 text-left shadow-sm transition-colors ${
            clickable
              ? 'cursor-pointer hover:border-teal-300 hover:bg-teal-50/50'
              : 'cursor-default'
          }`}
        >
          <span className="flex items-center justify-between gap-1">
            <span className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-600">
              <MapPinned className="h-3 w-3 shrink-0" aria-hidden />
              Municípios
            </span>
            <span className="rounded bg-slate-100 px-1 py-0.5 text-[8px] font-semibold tabular-nums text-slate-600">
              {producingMunicipalitiesPercentage}%
            </span>
          </span>
          <span className="mt-1.5 flex items-baseline gap-1">
            <strong className="text-sm font-bold tabular-nums text-slate-900">
              {summary.municipalitiesWithData.toLocaleString('pt-BR')}
            </strong>
            <span className="text-[8px] uppercase text-teal-700">com produção</span>
          </span>
          <span className="mt-0.5 block truncate text-[9px] font-medium text-slate-400">
            {summary.municipalityCount.toLocaleString('pt-BR')} no total
          </span>
          <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-slate-100">
            <span
              className="block h-full rounded-full bg-teal-600"
              style={{ width: `${producingMunicipalitiesPercentage}%` }}
            />
          </span>
        </button>
      </div>
      {summary.excludedStoresWithoutMunicipality > 0 ? (
        <p className="mt-1.5 px-0.5 text-[8px] leading-snug text-slate-400">
          {summary.excludedStoresWithoutMunicipality} lojas sem código municipal desconsideradas.
        </p>
      ) : null}
    </aside>
  );
}

/** Termômetro — renderizado logo abaixo do dock de zoom no mapa. */
export function ProductionHeatmapThermometer({
  scale,
  metric,
  selectedClasses = null,
  onSelectedClassesChange,
}: {
  scale: ProductionQuantileScale;
  metric: ProductionHeatmapMetric;
  /** Índices de faixa (0–4). `null`/vazio = todas visíveis. */
  selectedClasses?: number[] | null;
  onSelectedClassesChange?: (classes: number[] | null) => void;
}) {
  const filterActive = Boolean(selectedClasses && selectedClasses.length > 0);
  const topRange = scale.ranges[scale.ranges.length - 1];
  const bottomRange = scale.ranges[0];

  const toggleClass = (classIndex: number) => {
    if (!onSelectedClassesChange) return;
    const current = selectedClasses ?? [];
    if (!filterActive) {
      onSelectedClassesChange([classIndex]);
      return;
    }
    if (current.includes(classIndex)) {
      const next = current.filter((item) => item !== classIndex);
      onSelectedClassesChange(next.length === 0 ? null : next);
      return;
    }
    const next = [...current, classIndex].sort((a, b) => a - b);
    onSelectedClassesChange(
      next.length >= scale.ranges.length ? null : next
    );
  };

  if (scale.ranges.length === 0) return null;

  return (
    <aside
      data-tutorial="production-legend"
      className="pointer-events-auto flex w-[56px] flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-1.5 py-2.5 font-sans text-slate-700 shadow-lg shadow-slate-900/15"
      aria-label="Legenda de intensidade — clique numa faixa para filtrar o mapa"
    >
      <p className="text-[7px] font-semibold uppercase tracking-wide text-slate-500">Int.</p>
      <span
        className="max-w-full truncate px-0.5 text-center text-[8px] font-bold tabular-nums text-slate-700"
        title={formatHeatmapValue(topRange.max, metric.unit)}
      >
        {formatCompactValue(topRange.max, metric.unit)}
      </span>
      <div
        className="flex h-[min(168px,28vh)] w-3.5 flex-col-reverse overflow-hidden rounded-full border border-white shadow-inner ring-1 ring-slate-200"
        role="group"
        aria-label="Faixas de intensidade"
      >
        {scale.ranges.map((range, classIndex) => {
          const selected = !filterActive || selectedClasses!.includes(classIndex);
          return (
            <button
              key={`${range.color}-${classIndex}`}
              type="button"
              onClick={() => toggleClass(classIndex)}
              aria-pressed={filterActive ? selected : false}
              title={`${formatHeatmapValue(range.min, metric.unit)} – ${formatHeatmapValue(range.max, metric.unit)}${
                filterActive && selected ? ' (filtro ativo)' : ''
              }`}
              className={`relative min-h-0 flex-1 transition-[opacity,box-shadow] ${
                selected
                  ? 'opacity-100'
                  : 'opacity-25'
              } ${filterActive && selected ? 'z-10 ring-1 ring-inset ring-sky-400/80' : ''}`}
              style={{ backgroundColor: range.color }}
            />
          );
        })}
      </div>
      <span
        className="max-w-full truncate px-0.5 text-center text-[8px] font-bold tabular-nums text-slate-700"
        title={formatHeatmapValue(bottomRange.min, metric.unit)}
      >
        {formatCompactValue(bottomRange.min, metric.unit)}
      </span>
      {filterActive ? (
        <button
          type="button"
          onClick={() => onSelectedClassesChange?.(null)}
          className="rounded px-1 py-0.5 text-[7px] font-semibold uppercase tracking-wide text-sky-700 hover:bg-sky-50"
          title="Mostrar todas as faixas"
        >
          Todas
        </button>
      ) : null}
    </aside>
  );
}

const ProductionHeatmapPanel: React.FC<ProductionHeatmapPanelProps> = ({
  metrics,
  periods,
  selectedMetricId,
  selectedPeriod,
  contextUf,
  contextLabel,
  backLabel,
  optionsLoading,
  dataLoading,
  error,
  viewByMunicipality,
  onToggleViewByMunicipality,
  onOpenMunicipalities,
  onMetricChange,
  onPeriodChange,
  onRetry,
  onBack,
  onClose,
  sidePanelExpanded = false,
}) => {
  const metricOptions = useMemo<SelectFieldOption[]>(() => {
    const groups = Array.from(new Set(metrics.map((item) => item.group)));
    const toOption = (item: ProductionHeatmapMetric): SelectFieldOption => ({
      value: item.id,
      label: item.productKey && metrics.some((variant) =>
        variant.productKey === item.productKey && variant.unit !== item.unit
      ) ? `${item.label} (${item.unit === 'currency' ? 'R$' : 'QTD'})` : item.label,
    });

    return [
      { value: '', label: 'Selecione uma produção' },
      ...groups.flatMap<SelectFieldOption>((group) => {
        const entries = metrics.filter((item) => item.group === group);
        const total = entries.find((item) =>
          (item.productKey === 'credito' && item.defaultForProduct) || item.id === 'segTotal'
        );
        if (total) return [{
          ...toOption(total),
          group,
          children: entries.filter((item) => item !== total)
            .map((item) => ({ ...toOption(item), indented: true })),
        }];
        return entries.map((item) => ({ ...toOption(item), group }));
      }),
    ];
  }, [metrics]);

  const periodOptions = useMemo<SelectFieldOption[]>(() =>
    [...periods].sort((a, b) => b - a).map((period) => ({
      value: String(period),
      label: formatHeatmapPeriod(period),
    })),
  [periods]);

  const isBusy = optionsLoading || dataLoading;
  const mapCenter = `absolute left-1/2 z-30 w-max -translate-x-1/2 transition-[left,max-width] duration-500 ease-out ${
    sidePanelExpanded ? 'lg:left-[calc((100%-480px)/2)] lg:max-w-[calc(100%-504px)]' : ''
  }`;

  return (
    <>
      <h2 className={`${mapCenter} top-28 flex max-w-[calc(100%-2rem)] items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 shadow-md lg:top-4`}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm shadow-sky-300">
          <MapPinned className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold leading-tight">Mapa de produção</span>
          <span className="mt-0.5 block text-xs font-medium leading-tight text-slate-600">{contextLabel}</span>
        </span>
      </h2>

      <div
        data-tutorial="production-panel"
        className={`${mapCenter} pointer-events-none bottom-[calc(16px+env(safe-area-inset-bottom,0px))] max-w-[calc(100%-1.5rem)]`}
      >
        <section
          data-tutorial="production-filters"
          className="pointer-events-auto grid grid-cols-[auto_minmax(0,1fr)_5.25rem_auto] items-end gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 font-sans text-slate-700 shadow-2xl shadow-slate-900/20 sm:flex"
          aria-label="Filtros do mapa de produção"
          aria-busy={isBusy}
        >
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 px-1.5 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 sm:px-2"
            aria-label={backLabel}
            title={backLabel}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
          <div className="min-w-0 sm:w-[180px]">
            <label htmlFor="production-heatmap-metric" className="block text-[8px] font-semibold uppercase tracking-wide text-slate-500">
              Indicador
            </label>
            <SelectField
              id="production-heatmap-metric"
              value={selectedMetricId}
              disabled={optionsLoading}
              onValueChange={onMetricChange}
              aria-label="Indicador de produção"
              className="mt-0.5 h-8 text-[11px]"
              options={metricOptions}
            />
          </div>

          <div className="min-w-0 shrink-0 sm:w-36">
            <label htmlFor="production-heatmap-period" className="flex items-center gap-1 text-[8px] font-semibold uppercase tracking-wide text-slate-500">
              Período
              {isBusy ? <Loader2 className="h-2.5 w-2.5 animate-spin text-sky-600" aria-hidden /> : null}
            </label>
            <SelectField
              id="production-heatmap-period"
              value={selectedPeriod ?? ''}
              disabled={optionsLoading || periodOptions.length === 0}
              onValueChange={(value) => onPeriodChange(Number(value))}
              aria-label="Período da produção"
              className="mt-0.5 h-8 text-[11px]"
              placeholder="Sem período"
              options={periodOptions}
            />
          </div>

          {contextUf ? (
            <button
              type="button"
              onClick={onOpenMunicipalities}
              disabled={!selectedMetricId || isBusy || Boolean(error)}
              className="col-span-2 col-start-2 row-start-2 flex h-8 shrink-0 items-center gap-1.5 justify-self-center rounded-xl border border-slate-200/90 bg-slate-50/85 px-2 text-[10px] font-semibold text-slate-600 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
              title={selectedMetricId ? 'Selecionar município do estado' : 'Escolha um indicador para listar os municípios'}
            >
              <MapPinned className="h-3.5 w-3.5" aria-hidden />
              Municípios
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleViewByMunicipality}
              disabled={!selectedMetricId}
              aria-pressed={viewByMunicipality}
              className={`col-span-2 col-start-2 row-start-2 flex h-8 shrink-0 items-center gap-1.5 justify-self-center rounded-xl border px-2 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                viewByMunicipality
                  ? 'border-sky-300 bg-sky-100 text-sky-800'
                  : 'border-slate-200/90 bg-slate-50/85 text-slate-600 hover:bg-white'
              }`}
              title="Alternar entre calor por estado e por município"
            >
              <span
                className={`h-3 w-5 shrink-0 rounded-full p-0.5 transition-colors ${
                  viewByMunicipality ? 'bg-sky-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block h-2 w-2 rounded-full bg-white shadow-sm transition-transform ${
                    viewByMunicipality ? 'translate-x-2' : ''
                  }`}
                />
              </span>
              <span className="leading-tight">Municípios</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="col-start-4 row-start-1 flex h-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 px-1.5 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 sm:px-2"
            aria-label="Fechar mapa de produção"
            title="Fechar mapa de produção"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </section>
        {error ? (
          <div
            className="pointer-events-auto absolute bottom-full left-1/2 mb-1.5 flex min-h-11 w-max max-w-full -translate-x-1/2 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2 text-red-800"
            role="alert"
            title={error}
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <p className="min-w-0 flex-1 truncate text-[10px]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white p-1 text-[10px] font-semibold hover:bg-red-50"
              aria-label="Tentar novamente"
              title="Tentar novamente"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        ) : null}
        {isBusy ? (
          <span className="sr-only" role="status">
            {optionsLoading ? 'Carregando…' : 'Atualizando…'}
          </span>
        ) : null}
      </div>
    </>
  );
};

export default ProductionHeatmapPanel;
