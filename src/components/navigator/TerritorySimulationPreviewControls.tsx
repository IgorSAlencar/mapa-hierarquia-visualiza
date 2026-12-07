import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Layers3, Loader2, Map, EyeOff, Maximize2, Minus, Palette, Users } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ExecutiveLevel } from '@/lib/territoryExecutivePortfolios';
import type { CurrentExecutiveMapGroup } from '@/lib/territoryExecutiveMap';
import type { TerritorySimulationView } from '@/lib/territoryApi';
import type { SimulationMapManagerSummary } from '@/lib/territorySimulationManagement';
import TerritorySimulationMapFocusCard from './TerritorySimulationMapFocusCard';
import type { MapIndicatorSelection } from '@/lib/territorySimulationMapIndicators';
import type { SeatDistanceSource } from '@/lib/territorySeatRoutes';

interface Props {
  executiveContent?: ReactNode;
  colorLevel: ExecutiveLevel | 'default'; onColorLevel: (level: ExecutiveLevel | 'default') => void; colorGroups: CurrentExecutiveMapGroup[];
  mode: TerritorySimulationView; showLinks: boolean; inline?: boolean;
  showAreas: boolean; onAreas: (value: boolean) => void; onReturn: () => void;
  showSeatRoutes: boolean; seatRoutesLoading: boolean; seatRouteCount: number; seatRouteFailures: number;
  onSeatRoutes: (value: boolean) => void; onRetrySeatRoutes: () => void;
  focusedSummary: SimulationMapManagerSummary | null; onClearFocus: () => void;
  focusedSeatDistanceKm: number | null;
  focusedSeatDistanceSource?: SeatDistanceSource;
  activeIndicator: MapIndicatorSelection | null; onIndicator: (selection: MapIndicatorSelection | null) => void;
  onMode: (mode: TerritorySimulationView) => void; onLinks: (value: boolean) => void; onEnd: () => void; onExpand?: () => void;
}
export default function TerritorySimulationPreviewControls({ mode, showLinks, showAreas, onAreas, onReturn, inline = false, onMode, onLinks, onEnd, onExpand,
  showSeatRoutes, seatRoutesLoading, seatRouteCount, seatRouteFailures, onSeatRoutes, onRetrySeatRoutes, focusedSummary, onClearFocus, focusedSeatDistanceKm, focusedSeatDistanceSource, executiveContent, colorLevel, onColorLevel, colorGroups, activeIndicator, onIndicator }: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const focusDockRef = useRef<HTMLDivElement>(null);
  const focusContentRef = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const [controlsMinimized, setControlsMinimized] = useState(false);
  const [mapSurface, setMapSurface] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (inline || !card) return;
    const surface = card.closest<HTMLElement>('[data-map-surface]');
    const navigation = surface?.querySelector<HTMLElement>('[data-map-top-controls]');
    const search = surface?.querySelector<HTMLElement>('[data-map-search-controls]');
    const bottomControls = surface?.querySelector<HTMLElement>('[data-map-bottom-controls]');
    const viewControls = bottomControls?.querySelector<HTMLElement>('[data-map-view-controls]');
    if (!surface || !navigation) return;
    setMapSurface(surface);
    const originalSearchTop = search?.style.top ?? '';
    const originalViewOffset = viewControls?.style.getPropertyValue('--territory-view-controls-offset') ?? '';
    const resetViewControls = () => {
      if (originalViewOffset) viewControls?.style.setProperty('--territory-view-controls-offset', originalViewOffset);
      else viewControls?.style.removeProperty('--territory-view-controls-offset');
    };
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
      const dock = focusDockRef.current;
      const content = focusContentRef.current;
      if (dock && content) {
        const bottom = bottomControls?.getBoundingClientRect();
        dock.style.right = `${bottom?.width ? Math.max(16, bounds.right - bottom.left + 12) : 16}px`;
        const occupiedBottom = Math.max(card.getBoundingClientRect().bottom, search?.getBoundingClientRect().bottom ?? bounds.top);
        // Preserve the horizontal layout and fit every value into the available map area.
        const minimized = !!content.querySelector('[data-minimized=true]');
        const width = minimized ? Math.min(360, dock.clientWidth) : Math.max(1340, dock.clientWidth);
        content.style.width = `${width}px`;
        const height = content.offsetHeight;
        const availableHeight = Math.max(1, Math.min(bounds.height * .45, bounds.bottom - occupiedBottom - 40));
        const scale = Math.min(1, dock.clientWidth / width, height > 0 ? availableHeight / height : 1);
        content.style.transform = `scale(${scale})`;
        content.style.left = `${Math.max(0, (dock.clientWidth - width * scale) / 2)}px`;
        dock.style.height = `${height * scale}px`;
        if (viewControls && content.childElementCount && !minimized) {
          const view = viewControls.getBoundingClientRect();
          const previousOffset = parseFloat(viewControls.style.getPropertyValue('--territory-view-controls-offset')) || 0;
          const originalTop = view.top - previousOffset;
          const alignedTop = Math.min(dock.getBoundingClientRect().top, bounds.bottom - view.height - 16);
          viewControls.style.setProperty('--territory-view-controls-offset', `${Math.min(0, alignedTop - originalTop)}px`);
        } else resetViewControls();
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(align); };
    const observer = new ResizeObserver(schedule);
    observer.observe(surface); observer.observe(navigation); observer.observe(card);
    if (bottomControls) observer.observe(bottomControls);
    if (search) observer.observe(search);
    if (focusContentRef.current) observer.observe(focusContentRef.current);
    navigation.addEventListener('transitionend', schedule);
    window.addEventListener('resize', schedule);
    align();
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      navigation.removeEventListener('transitionend', schedule); window.removeEventListener('resize', schedule);
      if (search) search.style.top = originalSearchTop;
      resetViewControls();
    };
  }, [inline, mapSurface]);
  const focusCard = focusedSummary && <TerritorySimulationMapFocusCard key={focusedSummary.manager.key} summary={focusedSummary} onClear={onClearFocus} activeIndicator={activeIndicator} onIndicator={onIndicator}
    seatDistanceKm={focusedSeatDistanceKm} seatDistanceSource={focusedSeatDistanceSource} seatDistanceLoading={seatRoutesLoading} seatDistanceFailed={seatRouteFailures > 0} onRetrySeatDistance={onRetrySeatRoutes} />;
  return <><div ref={cardRef} data-territory-preview-stack className={`flex min-h-0 flex-col gap-2 ${inline ? '' : 'pointer-events-auto absolute right-[98px] top-4 z-30 w-[min(280px,calc(100vw-114px))]'}`}>
    <section aria-label="Visualização da redistribuição" className={`shrink-0 ${inline ? 'border-b border-slate-200' : 'rounded-xl border border-slate-200 shadow-lg shadow-slate-900/10'} bg-white p-3`}>
    <div className="flex items-center gap-1.5"><Layers3 aria-hidden="true" className="h-3.5 w-3.5 text-[#CC092F]" /><h3 className="min-w-0 flex-1 text-xs font-semibold text-slate-900">Visualização</h3>
      {onExpand && <button type="button" onClick={onExpand} aria-label="Gerências" title="Gerências" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><Users size={14} aria-hidden="true" /></button>}
      <button type="button" aria-label={showAreas ? 'Ocultar áreas de atuação' : 'Mostrar áreas de atuação'} title={showAreas ? 'Ocultar áreas de atuação' : 'Mostrar áreas de atuação'} aria-pressed={!showAreas} onClick={() => onAreas(!showAreas)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 aria-pressed:border-red-200 aria-pressed:bg-red-50 aria-pressed:text-[#900F15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">{showAreas ? <Map size={14} /> : <EyeOff size={14} />}</button>
      <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label="Coloração por Ger. Gestão/Ger. Comercial III" title="Coloração por Ger. Gestão/Ger. Comercial III" data-active={mode === 'current' && colorLevel !== 'default'} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 data-[active=true]:border-red-200 data-[active=true]:bg-red-50 data-[active=true]:text-[#900F15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><Palette size={14} aria-hidden="true" /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12} className="w-64 max-w-[calc(100vw-24px)]" aria-labelledby={undefined} aria-label="Coloração das carteiras atuais">
          <DropdownMenuLabel className="text-xs">Coloração por</DropdownMenuLabel><p className="px-2 pb-2 text-[10px] leading-4 text-slate-500">Veja todas as carteiras da hierarquia atual.</p><DropdownMenuSeparator />
          <DropdownMenuRadioGroup value={mode === 'current' ? colorLevel : 'default'}>
            <DropdownMenuRadioItem value="default" onSelect={() => onColorLevel('default')} className="text-xs">Padrão da simulação</DropdownMenuRadioItem><DropdownMenuRadioItem value="area" onSelect={() => onColorLevel('area')} className="text-xs">Ger. Gestão</DropdownMenuRadioItem><DropdownMenuRadioItem value="coordination" onSelect={() => onColorLevel('coordination')} className="text-xs">Ger. Comercial III</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu><button type="button" onClick={() => setControlsMinimized(value => !value)}
        aria-label={controlsMinimized ? 'Expandir painel de visualização' : 'Minimizar painel de visualização'}
        title={controlsMinimized ? 'Expandir painel de visualização' : 'Minimizar painel de visualização'} aria-expanded={!controlsMinimized} aria-controls={bodyId}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">
        {controlsMinimized ? <Maximize2 size={13} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
      </button></div>
    <div id={bodyId} hidden={controlsMinimized}>
    <div role="group" aria-label="Alternar visualização da carteira" className="mt-2 grid grid-cols-3 gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
      {([['current', 'Atual'], ['proposed', 'Proposta'], ['compare', 'Comparar']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => onMode(value)} className="rounded-md px-1 py-1.5 text-[10px] font-medium text-slate-600 transition-colors hover:bg-white aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-[#900F15] aria-pressed:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">{label}</button>)}
    </div>
    {executiveContent}
    <div className="mt-2 border-t border-slate-100 pt-2">
    <h4 className="text-[10px] font-semibold text-slate-900">Camadas do mapa</h4>
    <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-600"><input type="checkbox" checked={showLinks} onChange={event => onLinks(event.target.checked)} className="accent-[#CC092F]" />Ligações às agências</label>
    <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-600"><input type="checkbox" checked={showSeatRoutes} onChange={event => onSeatRoutes(event.target.checked)} className="accent-[#CC092F]" />Rotas de troca de sede</label>
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-slate-600">
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#c66912]" />Atual</span>}
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#1769cc]" />Proposta</span>}
      {mode !== 'compare' && <span>{mode === 'current' && colorLevel !== 'default' ? `Áreas e sedes por ${colorLevel === 'area' ? 'Ger. Gestão' : 'Ger. Comercial III'}` : 'Áreas e sedes na cor da carteira'}</span>}
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#7553a6]" />Sede mantida</span>}
    </div>
    {mode === 'current' && colorLevel !== 'default' && <details className="mt-1.5 rounded-md border border-slate-100 bg-slate-50 px-2 py-1.5 text-[10px] text-slate-600" aria-label="Legenda das carteiras atuais"><summary className="cursor-pointer font-medium">{colorGroups.length} {colorGroups.length === 1 ? 'carteira' : 'carteiras'} · {colorLevel === 'area' ? 'Ger. Gestão' : 'Ger. Comercial III'}</summary><ul className="mt-2 max-h-36 space-y-1.5 overflow-auto">{colorGroups.map(group => <li key={group.id} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: group.color }} aria-hidden="true" /><span className="min-w-0 flex-1 break-words">{group.name}</span><span className="shrink-0 text-[9px] text-slate-400">{group.managerKeys.length} ger.</span></li>)}</ul></details>}
    {mode !== 'compare' && <p className="mt-1.5 text-[9px] leading-4 text-slate-500">{mode === 'current' ? 'Carteira e sedes atuais.' : 'Responsáveis e sedes da proposta.'}</p>}
    {showSeatRoutes && <div className="mt-1 pl-[19px] text-[9px] leading-4 text-slate-500" role="status">
      {seatRoutesLoading ? <span className="flex items-center gap-1"><span className="inline-flex animate-spin"><Loader2 size={11} /></span>Buscando rotas de carro…</span>
        : seatRouteCount === 0 ? 'Nenhuma sede alterada neste recorte.' : <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 bg-violet-600" />Sede atual → proposta · {seatRouteFailures ? 'carro ou linha reta' : 'carro'}</span>}
      {seatRouteFailures > 0 && <p className="text-amber-800">{seatRouteFailures} {seatRouteFailures === 1 ? 'distância em linha reta' : 'distâncias em linha reta'}. <button type="button" onClick={onRetrySeatRoutes} className="rounded font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">Tentar rotas de carro novamente</button></p>}
    </div>}
    </div>
    <div className="mt-2 grid grid-cols-2 gap-1 border-t border-slate-100 pt-1.5">
      <button type="button" onClick={onReturn} className="flex items-center gap-1 rounded px-1 py-1 text-[10px] font-semibold text-[#900F15] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><ArrowLeft size={12} />Voltar à simulação</button>
      <button type="button" onClick={onEnd} className="flex items-center gap-1 rounded px-1 py-1 text-[10px] font-medium text-[#900F15] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><ArrowLeft size={12} />Encerrar prévia</button>
    </div>
    </div>
    </section>
    {inline && <div className="tm-map-focus-inline">{focusCard}</div>}
  </div>{!inline && mapSurface && createPortal(<div ref={focusDockRef} className="tm-map-focus-dock"><div ref={focusContentRef} className="tm-map-focus-fit">{focusCard}</div></div>, mapSurface)}</>;
}
