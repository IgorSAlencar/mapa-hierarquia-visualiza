import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft, Layers3, Loader2, Map, EyeOff, Users } from 'lucide-react';
import type { TerritorySimulationView } from '@/lib/territoryApi';
import type { SimulationMapManagerSummary } from '@/lib/territorySimulationManagement';
import TerritorySimulationMapFocusCard from './TerritorySimulationMapFocusCard';

interface Props {
  executiveContent?: ReactNode;
  mode: TerritorySimulationView; showLinks: boolean; inline?: boolean;
  showAreas: boolean; onAreas: (value: boolean) => void; onReturn: () => void;
  showSeatRoutes: boolean; seatRoutesLoading: boolean; seatRouteCount: number; seatRouteFailures: number;
  onSeatRoutes: (value: boolean) => void; onRetrySeatRoutes: () => void;
  focusedSummary: SimulationMapManagerSummary | null; onClearFocus: () => void;
  focusedSeatDistanceKm: number | null;
  onMode: (mode: TerritorySimulationView) => void; onLinks: (value: boolean) => void; onEnd: () => void; onExpand?: () => void;
}
export default function TerritorySimulationPreviewControls({ mode, showLinks, showAreas, onAreas, onReturn, inline = false, onMode, onLinks, onEnd, onExpand,
  showSeatRoutes, seatRoutesLoading, seatRouteCount, seatRouteFailures, onSeatRoutes, onRetrySeatRoutes, focusedSummary, onClearFocus, focusedSeatDistanceKm, executiveContent }: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (inline || !card) return;
    const surface = card.closest<HTMLElement>('[data-map-surface]');
    const navigation = surface?.querySelector<HTMLElement>('[data-map-top-controls]');
    const search = surface?.querySelector<HTMLElement>('[data-map-search-controls]');
    if (!surface || !navigation) return;
    const originalSearchTop = search?.style.top ?? '';
    let frame = 0;
    const align = () => {
      const bounds = surface.getBoundingClientRect(), buttons = navigation.getBoundingClientRect();
      card.style.top = `${buttons.top - bounds.top}px`;
      card.style.right = `${bounds.right - buttons.left + 24}px`;
      card.style.width = `${Math.max(0, Math.min(280, buttons.left - bounds.left - 24 - 16))}px`;
      if (search) {
        const searchBounds = search.getBoundingClientRect(), cardBounds = card.getBoundingClientRect();
        const sameColumn = searchBounds.left < cardBounds.right + 8 && searchBounds.right > cardBounds.left - 8;
        card.style.maxHeight = `${Math.max(140, bounds.bottom - buttons.top - 16 - (sameColumn ? searchBounds.height + 16 : 0))}px`;
        search.style.top = sameColumn ? `${Math.max(card.getBoundingClientRect().bottom, buttons.bottom) - bounds.top + 16}px` : originalSearchTop;
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(align); };
    const observer = new ResizeObserver(schedule);
    observer.observe(surface); observer.observe(navigation); observer.observe(card);
    navigation.addEventListener('transitionend', schedule);
    window.addEventListener('resize', schedule);
    align();
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      navigation.removeEventListener('transitionend', schedule); window.removeEventListener('resize', schedule);
      if (search) search.style.top = originalSearchTop;
    };
  }, [inline]);
  return <div ref={cardRef} data-territory-preview-stack className={`flex min-h-0 flex-col gap-2 ${inline ? '' : 'pointer-events-auto absolute right-[98px] top-4 z-30 w-[min(280px,calc(100vw-114px))]'}`}>
    <section aria-label="Visualização da redistribuição" className={`shrink-0 ${inline ? 'border-b border-slate-200' : 'rounded-xl border border-slate-200 shadow-lg shadow-slate-900/10'} bg-white p-3`}>
    <div className="flex items-center gap-2"><Layers3 aria-hidden="true" className="h-3.5 w-3.5 text-[#CC092F]" /><h3 className="flex-1 text-xs font-semibold text-slate-900">Visualização</h3><button type="button" aria-label={showAreas ? 'Ocultar áreas de atuação' : 'Mostrar áreas de atuação'} title={showAreas ? 'Ocultar áreas de atuação' : 'Mostrar áreas de atuação'} aria-pressed={!showAreas} onClick={() => onAreas(!showAreas)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 aria-pressed:border-red-200 aria-pressed:bg-red-50 aria-pressed:text-[#900F15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">{showAreas ? <Map size={14} /> : <EyeOff size={14} />}</button><span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-medium text-amber-800">Prévia</span></div>
    <div role="group" aria-label="Alternar visualização da carteira" className="mt-2 grid grid-cols-3 gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
      {([['current', 'Atual'], ['proposed', 'Proposta'], ['compare', 'Comparar']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => onMode(value)} className="rounded-md px-1 py-1.5 text-[10px] font-medium text-slate-600 transition-colors hover:bg-white aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-[#900F15] aria-pressed:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">{label}</button>)}
    </div>
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-slate-600">
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#c66912]" />Atual</span>}
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#1769cc]" />Proposta</span>}
      {mode !== 'compare' && <span>Gerentes na cor da região</span>}
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#7553a6]" />Sede mantida</span>}
    </div>
    <p className="mt-1.5 text-[9px] leading-4 text-slate-500">{mode === 'current' ? 'Carteira e sedes atuais.' : mode === 'proposed' ? 'Responsáveis e sedes da proposta.' : 'Dois contornos indicam pontos que mudam de responsável. Sedes movidas aparecem nas duas posições.'}</p>
    <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-600"><input type="checkbox" checked={showLinks} onChange={event => onLinks(event.target.checked)} className="accent-[#CC092F]" />Ligações às agências</label>
    <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-600"><input type="checkbox" checked={showSeatRoutes} onChange={event => onSeatRoutes(event.target.checked)} className="accent-[#CC092F]" />Rotas de troca de sede</label>
    {showSeatRoutes && <div className="mt-1 pl-[19px] text-[9px] leading-4 text-slate-500" role="status">
      {seatRoutesLoading ? <span className="flex items-center gap-1"><span className="inline-flex animate-spin"><Loader2 size={11} /></span>Buscando rotas de carro…</span>
        : seatRouteCount === 0 ? 'Nenhuma sede alterada neste recorte.' : <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 bg-violet-600" />Sede atual → proposta · carro</span>}
      {seatRouteFailures > 0 && <p className="text-amber-800">{seatRouteFailures} {seatRouteFailures === 1 ? 'rota indisponível' : 'rotas indisponíveis'}. <button type="button" onClick={onRetrySeatRoutes} className="rounded font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">Tentar rotas novamente</button></p>}
    </div>}
    {executiveContent}
    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-1.5">
      <button type="button" onClick={onReturn} className="flex w-full items-center gap-1 rounded px-1 py-1 text-[10px] font-semibold text-[#900F15] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><ArrowLeft size={12} />Voltar à simulação</button>
      {onExpand && <button type="button" onClick={onExpand} className="flex items-center gap-1 rounded px-1 py-1 text-[10px] text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><Users size={12} />Gerências</button>}
      <button type="button" onClick={onEnd} className="flex items-center gap-1 rounded px-1 py-1 text-[10px] font-medium text-[#900F15] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><ArrowLeft size={12} />Encerrar prévia</button>
    </div>
    </section>
    {focusedSummary && <TerritorySimulationMapFocusCard summary={focusedSummary} onClear={onClearFocus}
      seatDistanceKm={focusedSeatDistanceKm} seatDistanceLoading={seatRoutesLoading} seatDistanceFailed={seatRouteFailures > 0} onRetrySeatDistance={onRetrySeatRoutes} />}
  </div>;
}
