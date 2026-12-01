import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft, Layers3, Users } from 'lucide-react';
import type { TerritorySimulationView } from '@/lib/territoryApi';

interface Props {
  mode: TerritorySimulationView; showLinks: boolean; inline?: boolean;
  onMode: (mode: TerritorySimulationView) => void; onLinks: (value: boolean) => void; onEnd: () => void; onExpand?: () => void;
}
export default function TerritorySimulationPreviewControls({ mode, showLinks, inline = false, onMode, onLinks, onEnd, onExpand }: Props) {
  const cardRef = useRef<HTMLElement>(null);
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
        search.style.top = sameColumn ? `${Math.max(cardBounds.bottom, buttons.bottom) - bounds.top + 16}px` : originalSearchTop;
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
  return <section ref={cardRef} aria-label="Visualização da redistribuição" className={`${inline ? 'border-b border-slate-200' : 'pointer-events-auto absolute right-[98px] top-4 z-30 w-[min(280px,calc(100vw-114px))] rounded-xl border border-slate-200 shadow-lg shadow-slate-900/10'} bg-white p-3`}>
    <div className="flex items-center gap-2"><Layers3 aria-hidden="true" className="h-3.5 w-3.5 text-[#CC092F]" /><h3 className="flex-1 text-xs font-semibold text-slate-900">Visualização</h3><span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-medium text-amber-800">Prévia</span></div>
    <div role="group" aria-label="Alternar visualização da carteira" className="mt-2 grid grid-cols-3 gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
      {([['current', 'Atual'], ['proposed', 'Proposta'], ['compare', 'Comparar']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => onMode(value)} className="rounded-md px-1 py-1.5 text-[10px] font-medium text-slate-600 transition-colors hover:bg-white aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-[#900F15] aria-pressed:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">{label}</button>)}
    </div>
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-slate-600">
      {mode !== 'proposed' && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#c66912]" />Atual</span>}
      {mode !== 'current' && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#1769cc]" />Proposta</span>}
      {mode === 'compare' && <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#7553a6]" />Sede mantida</span>}
    </div>
    <p className="mt-1.5 text-[9px] leading-4 text-slate-500">{mode === 'current' ? 'Carteira e sedes atuais.' : mode === 'proposed' ? 'Responsáveis e sedes da proposta.' : 'Dois contornos indicam pontos que mudam de responsável. Sedes movidas aparecem nas duas posições.'}</p>
    <label className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-600"><input type="checkbox" checked={showLinks} onChange={event => onLinks(event.target.checked)} className="accent-[#CC092F]" />Ligações às agências</label>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-1.5">
      {onExpand && <button type="button" onClick={onExpand} className="flex items-center gap-1 rounded px-1 py-1 text-[10px] text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><Users size={12} />Gerências</button>}
      <button type="button" onClick={onEnd} className="flex items-center gap-1 rounded px-1 py-1 text-[10px] font-medium text-[#900F15] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><ArrowLeft size={12} />Encerrar prévia</button>
    </div>
  </section>;
}
