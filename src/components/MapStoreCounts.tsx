import { Store } from 'lucide-react';

interface Props {
  storeCount: number;
  activeStoreCount?: number | null;
  activeStorePeriod?: number;
  showActive?: boolean;
  loading?: boolean;
}

export function MapStoreCounts({ storeCount, activeStoreCount, activeStorePeriod: period, showActive = true, loading = false }: Props) {
  const periodLabel = period
    ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
      .format(new Date(Math.floor(period / 100), period % 100 - 1, 1))
    : 'mês anterior';
  const activeStoreHint = `Tradicional + Ilhas · ${periodLabel}${!loading && activeStoreCount == null ? ' · Dados indisponíveis' : ''}`;
  return (
    <div className="flex items-center gap-2 px-3 py-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
        <Store className="h-4 w-4" aria-hidden />
      </span>
      <span>
        <strong className="block text-sm font-semibold tabular-nums text-slate-900">
          {loading ? '—' : storeCount.toLocaleString('pt-BR')}
        </strong>
        <span className="block text-[8px] uppercase tracking-wide text-slate-400">Lojas</span>
      </span>
      {showActive && (
        <>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span title={activeStoreHint}>
            <strong className="block text-sm font-semibold tabular-nums text-emerald-700">
              {loading ? '—' : activeStoreCount?.toLocaleString('pt-BR') ?? '—'}
            </strong>
            <span className="block text-[8px] uppercase tracking-wide text-emerald-700">Lojas ativas</span>
            <span className="sr-only">{activeStoreHint}</span>
          </span>
        </>
      )}
    </div>
  );
}
