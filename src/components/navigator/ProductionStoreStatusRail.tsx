import { Loader2, Store } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PlannerPriorityBand } from '@/lib/plannerPriorityBadges';
import { cn } from '@/lib/utils';

export default function ProductionStoreStatusRail({ counts, selectedBand, onSelectBand, loading, error, onRetry, className }: {
  counts: { total: number; alta: number; media: number; baixa: number };
  selectedBand: PlannerPriorityBand | null;
  onSelectBand: (band: PlannerPriorityBand | null) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  className?: string;
}) {
  const items = [
    { band: null, label: 'Todas as lojas', count: counts.total, color: '', description: 'Lojas com localização no recorte atual.' },
    { band: 'alta' as const, label: 'Sem produção nos 4 meses', count: counts.alta, color: '#dc2626', description: 'Sem produção do indicador no mês consultado e nos três anteriores.' },
    { band: 'media' as const, label: 'Produção nos meses anteriores', count: counts.media, color: '#f59e0b', description: 'Sem produção no mês consultado, mas com produção em pelo menos um dos três anteriores.' },
    { band: 'baixa' as const, label: 'Produziu no mês', count: counts.baixa, color: '#16a34a', description: 'Produziu o indicador no mês consultado.' },
  ];
  return (
    <aside data-production-store-status aria-label="Situação das lojas do indicador" aria-busy={loading}
      className={cn('pointer-events-auto flex w-[58px] flex-col items-center gap-1 rounded-3xl border border-slate-200 bg-white p-2 font-sans shadow-lg shadow-slate-900/10', className)}>
      {error ? <Tooltip><TooltipTrigger asChild>
        <button type="button" onClick={onRetry} aria-label="Tentar carregar situação das lojas novamente"
          className="h-10 w-10 rounded-full border border-red-200 bg-red-50 text-sm font-semibold text-red-600">!</button>
      </TooltipTrigger><TooltipContent side="right" className="max-w-60">{error} Clique para tentar novamente.</TooltipContent></Tooltip> : items.map(({ band, label, count, color, description }, index) => (
        <div key={band ?? 'all'} className="flex flex-col items-center gap-1">
          {index === 1 && <div className="my-0.5 h-px w-8 bg-slate-200/90" aria-hidden />}
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label={`${label}: ${count.toLocaleString('pt-BR')}`} aria-pressed={selectedBand === band}
                disabled={loading} onClick={() => onSelectBand(selectedBand === band ? null : band)}
                className={cn('relative flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:opacity-60',
                  selectedBand === band ? 'border-teal-300 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50')}>
                {loading && band === null ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : band === null ? <Store className="h-4 w-4" aria-hidden /> : <span aria-hidden className="h-3.5 w-3.5 rounded-full ring-2 ring-white" style={{ backgroundColor: color }} />}
                <span aria-hidden className="absolute -right-1 -top-1 min-w-4 rounded-full border-2 border-white bg-slate-100 px-0.5 text-center text-[8px] font-semibold tabular-nums text-slate-600">
                  {loading ? '…' : count.toLocaleString('pt-BR')}
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={12} collisionPadding={12} className="max-w-[240px] rounded-xl border-slate-200 bg-white px-3 py-2.5 text-slate-600 shadow-lg">
              <p className="text-xs font-semibold text-slate-900">{label} · {count.toLocaleString('pt-BR')}</p>
              <p className="mt-1 text-[11px] leading-relaxed">{description}</p>
              <p className="mt-1 text-[10px] text-slate-400">Clique para filtrar.</p>
            </TooltipContent>
          </Tooltip>
        </div>
      ))}
    </aside>
  );
}
