import { useState } from 'react';
import { Check, History, MapPin, ShoppingCart, TriangleAlert } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { RouteOpportunityPriorityBand } from './RouteOpportunitiesSidePanel';

interface Props {
  opportunities: number;
  alert: number;
  attention: number;
  optimal: number;
  withoutVisit: number;
  regions: { key: string; name: string; count: number }[];
  selectedPriorityBands: RouteOpportunityPriorityBand[];
  onlyWithoutVisit: boolean;
  selectedRegionKeys: string[];
  onClearSummaryFilters: () => void;
  onTogglePriorityBand: (band: RouteOpportunityPriorityBand) => void;
  onToggleWithoutVisit: () => void;
  onClearRegions: () => void;
  onToggleRegion: (key: string, append: boolean) => void;
  className?: string;
}

export default function RouteOpportunityFilterRail({
  opportunities, alert, attention, optimal, withoutVisit, regions,
  selectedPriorityBands, onlyWithoutVisit, selectedRegionKeys,
  onClearSummaryFilters, onTogglePriorityBand, onToggleWithoutVisit, onClearRegions, onToggleRegion,
  className,
}: Props) {
  const [regionsOpen, setRegionsOpen] = useState(false);
  const filters = [
    { key: 'all', label: 'Oportunidades', count: opportunities, Icon: ShoppingCart, active: !selectedPriorityBands.length && !onlyWithoutVisit,
      description: 'Mostrar todas as classificações e remover o filtro de lojas sem visita.', tone: 'border-violet-200 bg-violet-50 text-violet-700', iconTone: undefined, onClick: onClearSummaryFilters },
    { key: 'alta', label: 'Alerta', count: alert, Icon: TriangleAlert, active: selectedPriorityBands.includes('alta'),
      description: 'Lojas presentes em 2 ou menos pilares.', tone: 'border-rose-200 bg-rose-50 text-rose-600', iconTone: 'text-rose-600', onClick: () => onTogglePriorityBand('alta') },
    { key: 'media', label: 'Atenção', count: attention, Icon: TriangleAlert, active: selectedPriorityBands.includes('media'),
      description: 'Lojas presentes em 3 ou 4 pilares.', tone: 'border-amber-200 bg-amber-50 text-amber-600', iconTone: 'text-amber-500', onClick: () => onTogglePriorityBand('media') },
    { key: 'baixa', label: 'Ótimo', count: optimal, Icon: Check, active: selectedPriorityBands.includes('baixa'),
      description: 'Lojas presentes nos 5 pilares, com todos os indicadores como Sim.', tone: 'border-emerald-200 bg-emerald-50 text-emerald-600', iconTone: 'text-emerald-600', onClick: () => onTogglePriorityBand('baixa') },
    { key: 'withoutVisit', label: 'Sem visita', count: withoutVisit, Icon: History, active: onlyWithoutVisit,
      description: 'Filtrar lojas sem visita há mais de 30 dias.', tone: 'border-violet-200 bg-violet-50 text-violet-700', iconTone: undefined, onClick: onToggleWithoutVisit },
    { key: 'regions', label: 'Regiões', count: regions.length, Icon: MapPin, active: selectedRegionKeys.length > 0,
      description: 'Escolher as regiões com lojas no recorte atual.', tone: 'border-sky-200 bg-sky-50 text-sky-600', iconTone: undefined, onClick: undefined },
  ];

  return (
    <TooltipProvider delayDuration={150}>
      <aside
        data-route-planner-opportunity-summary
        aria-label="Filtros das oportunidades"
        className={cn('pointer-events-auto flex w-[58px] flex-col items-center gap-1 rounded-3xl border border-slate-200 bg-white p-2 font-sans shadow-lg shadow-slate-900/10', className)}
      >
        {filters.map(({ key, label, count, Icon, active, description, tone, iconTone, onClick }, index) => {
          const button = (
            <button
              type="button"
              aria-label={`${label}: ${count}`}
              aria-pressed={active}
              onClick={onClick}
              className={cn(
                'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2',
                active ? tone : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <Icon className={cn('h-4 w-4', iconTone)} aria-hidden="true" />
              <span aria-hidden="true" className={cn('absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-white px-0.5 text-[8px] font-semibold tabular-nums', active ? tone : 'bg-slate-100 text-slate-500')}>
                {count > 99 ? '99+' : count}
              </span>
            </button>
          );
          const control = (
            <Tooltip>
              <TooltipTrigger asChild>{key === 'regions' ? <PopoverTrigger asChild>{button}</PopoverTrigger> : button}</TooltipTrigger>
              <TooltipContent side="left" sideOffset={12} collisionPadding={12} className="max-w-[240px] rounded-xl border-slate-200 bg-white px-3 py-2.5 text-slate-600 shadow-lg shadow-slate-900/10">
                <p className="text-xs font-semibold text-slate-900">{label} <span className="ml-1 text-slate-400">{count}</span></p>
                <p className="mt-1 text-[11px] leading-relaxed">{description}</p>
              </TooltipContent>
            </Tooltip>
          );
          return (
            <div key={key} className="flex flex-col items-center gap-1">
              {(index === 1 || index === 4) && <div className="my-0.5 h-px w-8 bg-slate-200/90" aria-hidden="true" />}
              {key !== 'regions' ? control : (
                <Popover open={regionsOpen} onOpenChange={setRegionsOpen}>
                  {control}
                  <PopoverContent side="left" align="center" sideOffset={12} collisionPadding={12} className="w-[min(260px,calc(100vw-24px))] rounded-xl border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/15">
                    <div className="border-b border-slate-100 px-2 pb-2 pt-1">
                      <p className="text-xs font-semibold text-slate-900">Filtrar por região</p>
                      <p className="mt-1 text-[10px] text-slate-500">Shift + clique combina regiões.</p>
                    </div>
                    <div className="mt-1 max-h-[min(280px,var(--radix-popover-content-available-height))] space-y-1 overflow-y-auto" role="group" aria-label="Regiões do roteiro">
                      {[{ key: '', name: 'Todas as regiões', count: regions.reduce((total, region) => total + region.count, 0) }, ...regions].map((region) => {
                        const selected = region.key ? selectedRegionKeys.includes(region.key) : selectedRegionKeys.length === 0;
                        return (
                          <button key={region.key} type="button" aria-pressed={selected} onClick={(event) => {
                            if (region.key) onToggleRegion(region.key, event.shiftKey);
                            else onClearRegions();
                            if (!event.shiftKey) setRegionsOpen(false);
                          }} className={cn('flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400', selected ? 'bg-violet-50 font-semibold text-violet-700' : 'text-slate-600 hover:bg-slate-50')}>
                            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1 break-words">{region.name}</span>
                            <span className="text-[10px] tabular-nums text-slate-400">{region.count}</span>
                            {selected && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
          );
        })}
      </aside>
    </TooltipProvider>
  );
}
