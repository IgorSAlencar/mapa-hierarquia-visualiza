import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, ChevronUp, Expand, Loader2, MapPin, Plus, Search, Store, X } from 'lucide-react';
import type { VisitRoute } from '@/data/visitRoutes';
import type { TeamPlannerRow } from '@/hooks/useTeamRoutePlanner';
import { teamOwnerKey } from '@/lib/teamRoutePlanning';
import type { TeamRouteMapSelection, TeamRouteMapState } from '@/lib/teamRouteMap';
import { PLANNER_MARKER_COLORS } from '@/lib/plannerMarkerStyle';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface Props {
  row: TeamPlannerRow;
  selection: TeamRouteMapSelection | null;
  mapError: string | null;
  onMapChange: (state: TeamRouteMapState | null) => void;
  onPreview: (ids: string[]) => Promise<VisitRoute>;
  onApply: (ids: string[]) => Promise<void>;
  onBack: () => void;
}
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Revisão local: explorar o mapa nunca confirma nem salva um roteiro. */
export default function TeamRouteMapReview({ row, selection, mapError, onMapChange, onPreview, onApply, onBack }: Props) {
  const [ids, setIds] = useState(row.result!.selectedIds);
  const [route, setRoute] = useState(row.result!.route);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [cameraTick, setCameraTick] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<'route' | 'nearby'>('route');
  const [search, setSearch] = useState('');
  const [calculating, setCalculating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [confirmBack, setConfirmBack] = useState(false);
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const mapChangeRef = useRef(onMapChange);
  const handledSelection = useRef(selection);
  mapChangeRef.current = onMapChange;
  const candidates = row.result!.candidates;
  const key = teamOwnerKey(row.owner);
  const locked = row.attempted;
  const dirty = ids.join('|') !== row.result!.selectedIds.join('|');
  const focused = candidates.find(store => store.id === focusedId);
  const nearby = candidates.filter(store => !ids.includes(store.id));
  const shown = (tab === 'route' ? ids.map(id => candidates.find(store => store.id === id)!) : nearby)
    .filter(store => normalize(`${store.nome} ${store.chaveLoja} ${store.municipio}`).includes(normalize(search)));

  useEffect(() => {
    if (selection === handledSelection.current) return;
    handledSelection.current = selection;
    if (selection?.ownerKey !== key || (selection.id && !candidates.some(store => store.id === selection.id))) return;
    setFocusedId(selection.id); if (selection.id) setCollapsed(false);
  }, [selection, key, candidates]);
  useEffect(() => {
    if (!dirty) { setRoute(row.result!.route); setCalculating(false); setError(''); return; }
    setRoute(null); setError('');
    if (!ids.length) { setCalculating(false); return; }
    let current = true;
    setCalculating(true);
    const timer = window.setTimeout(() => {
      void previewRef.current(ids).then(next => { if (current) setRoute(next); })
        .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Não foi possível calcular o percurso.'); })
        .finally(() => { if (current) setCalculating(false); });
    }, 300);
    return () => { current = false; window.clearTimeout(timer); };
  }, [ids, dirty, row.result]);
  useEffect(() => {
    onMapChange({ ownerKey: key, candidates, selectedIds: ids, route, origin: row.origin!, destination: row.destination,
      focusedId, cameraTick, collapsed });
  }, [onMapChange, key, candidates, ids, route, row.origin, row.destination, focusedId, cameraTick, collapsed]);
  useEffect(() => () => mapChangeRef.current(null), []);
  const focus = (id: string) => { setFocusedId(id); setCameraTick(value => value + 1); };
  const toggle = (id: string) => { if (!locked && !applying) setIds(current => current.includes(id) ? current.filter(item => item !== id) : current.length < 12 ? [...current, id] : current); };
  const move = (index: number, offset: number) => setIds(current => { const next = [...current]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; return next; });
  const back = () => { if (applying) return; if (dirty) setConfirmBack(true); else onBack(); };
  const apply = async () => { setApplying(true); setError(''); try { if (dirty) await onApply(ids); onBack(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível aplicar as alterações.'); setApplying(false); } };

  return <aside className={`team-route-map${collapsed ? ' team-route-map--collapsed' : ''}`} aria-label={`Revisão no mapa de ${row.owner.nome}`}>
    <header className="team-route-map__header">
      <button type="button" className="team-routes__icon-button" aria-label="Voltar à tabela" disabled={applying} onClick={back}><ArrowLeft size={18} /></button>
      <div><span>ROTEIROS DA EQUIPE</span><h2>{row.owner.nome}</h2><p>{row.owner.descricaoSupervisao}</p></div>
      <button type="button" className="team-routes__icon-button" aria-label={collapsed ? 'Expandir revisão' : 'Recolher revisão'} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</button>
    </header>
    {!collapsed && <>
      <div className="team-route-map__summary"><div className="team-route-map__path"><span>I</span><p title={row.origin?.label}>{row.origin?.label}</p></div><div className="team-route-map__path"><span>F</span><p title={row.destination?.label}>{row.destination?.label ?? `Raio de ${row.radiusKm} km`}</p></div>
        <div className="team-route-map__metrics" aria-live="polite"><strong>{ids.length} visitas</strong><span>{calculating ? 'Recalculando…' : route ? `${route.distanciaKm} km · ${route.duracaoEstimada}` : 'Selecione as lojas'}</span></div>
        <div className="team-route-map__controls"><button type="button" onClick={() => { setFocusedId(null); setCameraTick(value => value + 1); }}><Expand size={14} /> Enquadrar rota</button></div>
        <div className="team-route-map__legend"><span><i style={{ background: PLANNER_MARKER_COLORS.endpoint }} /> Início e fim</span><span><i style={{ background: PLANNER_MARKER_COLORS.selected }} /> Selecionadas</span><span><i style={{ background: PLANNER_MARKER_COLORS.nearby }} /> Próximas</span></div>
      </div>
      <div className="team-route-map__body">
        {focused && <section className="team-route-map__detail" aria-label="Loja selecionada no mapa"><div className="flex items-start gap-2"><MapPin size={17} /><div className="min-w-0 flex-1"><strong>{focused.nome}</strong><p>{focused.municipio}/{focused.uf} · {focused.chaveLoja}</p></div><button className="team-routes__icon-button" aria-label="Fechar detalhes da loja" onClick={() => setFocusedId(null)}><X size={14} /></button></div><p>{row.result!.reasons[focused.id] ?? focused.suggestionReasons.join(' · ')}</p>
          {!locked && <button type="button" className="team-routes__secondary" disabled={applying || (!ids.includes(focused.id) && ids.length >= 12)} onClick={() => toggle(focused.id)}>{ids.includes(focused.id) ? <X size={14} /> : <Plus size={14} />}{ids.includes(focused.id) ? 'Retirar do roteiro' : 'Incluir no roteiro'}</button>}
        </section>}
        <div className="team-route-map__tabs" role="tablist" aria-label="Lojas no mapa"><button role="tab" aria-selected={tab === 'route'} onClick={() => setTab('route')}>Visitas <span>{ids.length}</span></button><button role="tab" aria-selected={tab === 'nearby'} onClick={() => setTab('nearby')}>Próximas <span>{nearby.length}</span></button></div>
        <div className="team-routes__search"><Search size={15} /><input aria-label="Buscar loja no mapa" placeholder="Buscar loja ou município" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <p className="team-route-map__hint">{tab === 'route' ? 'Clique em uma visita para localizá-la no mapa.' : 'Lojas da base deste gerente no recorte do percurso.'}</p>
        <ol className="team-route-map__stores">{shown.map(store => { const index = ids.indexOf(store.id); return <li key={store.id} data-focused={focusedId === store.id}>
          <button type="button" className="team-route-map__store" onClick={() => focus(store.id)} aria-label={`Localizar ${store.nome} no mapa`}><span>{index >= 0 ? index + 1 : <Store size={15} />}</span><div><strong>{store.nome}</strong><small>{store.municipio}/{store.uf}</small>{index >= 0 && route?.stops[index] && <small>Chegada às {route.stops[index].horario}</small>}</div></button>
          {!locked && <div className="team-route-map__store-actions">{index >= 0 && <><button className="team-routes__icon-button" aria-label={`Subir ${store.nome}`} disabled={applying || index === 0} onClick={() => move(index, -1)}><ArrowUp size={13} /></button><button className="team-routes__icon-button" aria-label={`Descer ${store.nome}`} disabled={applying || index === ids.length - 1} onClick={() => move(index, 1)}><ArrowDown size={13} /></button></>}<button className="team-routes__icon-button" aria-label={`${index >= 0 ? 'Remover' : 'Adicionar'} ${store.nome}`} disabled={applying || (index < 0 && ids.length >= 12)} onClick={() => toggle(store.id)}>{index >= 0 ? <X size={15} /> : <Plus size={15} />}</button></div>}
        </li>; })}</ol>
        {!shown.length && <p className="team-route-map__hint">{search ? 'Nenhuma loja encontrada.' : tab === 'route' ? 'Inclua lojas próximas para montar o roteiro.' : 'Todas as oportunidades deste recorte já estão no roteiro.'}</p>}
      </div>
      <footer className="team-route-map__footer">{(error || mapError) && <p role="alert">{error || mapError}</p>}<p>{locked ? 'Roteiro disponível para consulta.' : 'Revise aqui. A confirmação e o salvamento acontecem na tabela.'}</p><button type="button" className="team-routes__primary" disabled={applying || calculating || (!locked && (!ids.length || !route))} onClick={locked ? onBack : () => void apply()}>{applying || calculating ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{locked ? 'Voltar à tabela' : applying ? 'Aplicando…' : 'Aplicar e voltar à tabela'}</button></footer>
    </>}
    <Dialog open={confirmBack} onOpenChange={setConfirmBack}><DialogContent className="team-route-dialog max-w-md rounded-2xl"><DialogTitle>Voltar sem aplicar?</DialogTitle><DialogDescription>As alterações feitas no mapa serão descartadas. O planejamento da tabela será mantido.</DialogDescription><div className="mt-3 flex justify-end gap-2"><button className="team-routes__secondary" onClick={() => setConfirmBack(false)}>Continuar revisão</button><button className="team-routes__primary" onClick={onBack}>Descartar e voltar</button></div></DialogContent></Dialog>
  </aside>;
}
