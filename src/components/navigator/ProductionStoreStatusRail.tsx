import { useEffect, useState, type RefObject } from 'react';
import type mapboxgl from 'mapbox-gl';
import { Store } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PlannerPriorityBand } from '@/lib/plannerPriorityBadges';
import { cn } from '@/lib/utils';

// O Mapbox processa o GeoJSON em segundo plano. Verifique o quadro desenhado
// após a atualização da fonte ou da câmera, sem consultar a camada a cada frame.
function useRenderedStoreMarker(mapRef: RefObject<mapboxgl.Map | null>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = 'region-overlay-lojas';
    const layer = 'region-overlay-lojas-cir';
    let pending = true;
    const check = () => {
      if (!pending || map.isMoving() || !map.getLayer(layer) || !map.isSourceLoaded(source)) return;
      pending = false;
      setVisible(map.getLayoutProperty(layer, 'visibility') !== 'none' &&
        map.queryRenderedFeatures({ layers: [layer] }).length > 0);
    };
    const update = () => { pending = true; };
    const onSource = (event: mapboxgl.MapSourceDataEvent) => {
      if (event.sourceId === source) update();
    };
    map.on('sourcedata', onSource);
    map.on('moveend', update);
    map.on('render', check);
    map.triggerRepaint();
    return () => {
      map.off('sourcedata', onSource);
      map.off('moveend', update);
      map.off('render', check);
    };
  }, [mapRef]);
  return visible;
}

export default function ProductionStoreStatusRail({ mapRef, counts, selectedBand, onSelectBand, error, onRetry, className }: {
  mapRef: RefObject<mapboxgl.Map | null>;
  counts: { total: number; alta: number; media: number; baixa: number };
  selectedBand: PlannerPriorityBand | null;
  onSelectBand: (band: PlannerPriorityBand | null) => void;
  error: string | null;
  onRetry: () => void;
  className?: string;
}) {
  const visible = useRenderedStoreMarker(mapRef);
  if (error) return (
    <Tooltip><TooltipTrigger asChild>
      <button type="button" onClick={onRetry} aria-label="Tentar carregar situação das lojas novamente"
        className={cn('pointer-events-auto h-10 w-10 items-center justify-center rounded-full border border-red-200 bg-red-50 text-sm font-semibold text-red-600', className)}>!</button>
    </TooltipTrigger><TooltipContent side="right" className="max-w-60">{error} Clique para tentar novamente.</TooltipContent></Tooltip>
  );
  if (!visible) return null;
  const unknown = counts.total - counts.alta - counts.media - counts.baixa;
  const items = [
    { band: null, label: 'Todas as lojas', count: counts.total, color: '', description: unknown > 0
      ? `Lojas com localização no recorte atual. Sem histórico suficiente para classificar: ${unknown.toLocaleString('pt-BR')}.`
      : 'Lojas com localização no recorte atual.' },
    { band: 'alta' as const, label: 'Sem produção nos 4 meses', count: counts.alta, color: '#dc2626', description: 'Sem produção do indicador no mês consultado e nos três anteriores.' },
    { band: 'media' as const, label: 'Produção nos meses anteriores', count: counts.media, color: '#f59e0b', description: 'Sem produção no mês consultado, mas com produção em pelo menos um dos três anteriores.' },
    { band: 'baixa' as const, label: 'Produziu no mês', count: counts.baixa, color: '#16a34a', description: 'Produziu o indicador no mês consultado.' },
  ];
  return (
    <aside data-production-store-status aria-label="Situação das lojas do indicador"
      className={cn('pointer-events-auto flex w-[58px] flex-col items-center gap-1 rounded-3xl border border-slate-200 bg-white p-2 font-sans shadow-lg shadow-slate-900/10', className)}>
      {items.map(({ band, label, count, color, description }, index) => (
        <div key={band ?? 'all'} className="flex flex-col items-center gap-1">
          {index === 1 && <div className="my-0.5 h-px w-8 bg-slate-200/90" aria-hidden />}
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label={`${label}: ${count.toLocaleString('pt-BR')}`} aria-pressed={selectedBand === band}
                disabled={count === 0} onClick={() => onSelectBand(selectedBand === band ? null : band)}
                className={cn('relative flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:opacity-60',
                  selectedBand === band ? 'border-teal-300 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50')}>
                {band === null ? <Store className="h-4 w-4" aria-hidden /> : <span aria-hidden className="h-3.5 w-3.5 rounded-full ring-2 ring-white" style={{ backgroundColor: color }} />}
                <span aria-hidden className="absolute -right-1 -top-1 min-w-4 rounded-full border-2 border-white bg-slate-100 px-0.5 text-center text-[8px] font-semibold tabular-nums text-slate-600">
                  {count.toLocaleString('pt-BR')}
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={12} collisionPadding={12} className="max-w-[240px] rounded-xl border-slate-200 bg-white px-3 py-2.5 text-slate-600 shadow-lg">
              <p className="text-xs font-semibold text-slate-900">{label} · {count.toLocaleString('pt-BR')}</p>
              <p className="mt-1 text-[11px] leading-relaxed">{description}</p>
              {count > 0 && <p className="mt-1 text-[10px] text-slate-400">Clique para filtrar.</p>}
            </TooltipContent>
          </Tooltip>
        </div>
      ))}
    </aside>
  );
}
