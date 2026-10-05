import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, ListChecks, Loader2, Map as MapIcon, MapPin, RotateCcw, Search, SlidersHorizontal, Sparkles, Store, UsersRound, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SelectField } from '@/components/ui/select-field';
import { useAuth } from '@/context/AuthContext';
import { useTeamRoutePlanner, type TeamPlannerRow } from '@/hooks/useTeamRoutePlanner';
import { teamOwnerKey, validTeamRouteSettings, type TeamRoutePriority } from '@/lib/teamRoutePlanning';
import { cn } from '@/lib/utils';
import TeamRouteEndpointField from './TeamRouteEndpointField';
import RouteDateTimePicker from './RouteDateTimePicker';
import TeamRouteMapReview from './TeamRouteMapReview';
import type { TeamRouteMapSelection, TeamRouteMapState } from '@/lib/teamRouteMap';
import './teamRoutePlanner.css';

const PRIORITIES = [
  { value: 'inteligente', label: 'Sugestão inteligente' }, { value: 'converter_cielo', label: 'Converter Cielo' },
  { value: 'deslocamento', label: 'Menor deslocamento' }, { value: 'sem_visita', label: 'Lojas sem visita' },
];
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const initials = (name: string) => name.split(' ').filter(Boolean).filter((_, index, parts) => index === 0 || index === parts.length - 1).map(p => p[0]).join('');

export default function TeamRoutePlannerPanel({ onClose, onViewRoutes, onMapChange, mapSelection = null, mapError = null }: {
  onClose: () => void; onViewRoutes: () => void;
  onMapChange: (state: TeamRouteMapState | null) => void;
  mapSelection?: TeamRouteMapSelection | null; mapError?: string | null;
}) {
  const { user } = useAuth();
  const planner = useTeamRoutePlanner();
  const { rows, settings } = planner;
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');
  const [filter, setFilter] = useState('all');
  const [reviewKey, setReviewKey] = useState<string | null>(null);
  const [mapKey, setMapKey] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const groups = useMemo(() => [...new Map(rows.map(row => [String(row.owner.chaveCoordenacao ?? 0), row.owner.nomeCoordenador || row.owner.descricaoCoordenacao || 'Sem coordenação'])).entries()]
    .map(([value, label]) => ({ value, label })), [rows]);
  const visible = rows.filter(row => (group === 'all' || String(row.owner.chaveCoordenacao ?? 0) === group)
    && normalize(`${row.owner.nome} ${row.owner.funcional} ${row.owner.descricaoSupervisao ?? ''} ${row.owner.nomeCoordenador ?? ''}`).includes(normalize(search))
    && (filter === 'all' || (filter === 'selected' ? row.selected : filter === 'pending' ? !['ready', 'saved'].includes(row.status) || Boolean(row.error) : row.status === filter)));
  const ready = rows.filter(row => row.status === 'ready' && !row.error).length;
  const saved = rows.filter(row => row.status === 'saved').length;
  const selected = rows.filter(row => row.selected && row.status !== 'saved');
  const hiddenSelected = selected.filter(row => !visible.includes(row)).length;
  const totalVisits = selected.reduce((count, row) => count + (row.result?.route?.stops.length ?? 0), 0);
  const reviewRow = rows.find(row => teamOwnerKey(row.owner) === reviewKey);
  const mapRow = rows.find(row => teamOwnerKey(row.owner) === mapKey);
  const selectable = visible.filter(row => row.status !== 'saved');
  const allSelected = selectable.length > 0 && selectable.every(row => row.selected);
  const canSave = selected.length > 0 && selected.every(row => row.status === 'ready' && row.result?.route) && validTeamRouteSettings(settings);
  const dirty = rows.some(row => row.status !== 'saved' && (row.origin || row.destination || row.radiusKm));
  const close = () => { if (planner.saving) return; if (dirty) setConfirmClose(true); else onClose(); };

  return <><Dialog open={!mapRow} onOpenChange={open => { if (!open && !mapRow) close(); }}>
    <DialogContent className="team-routes" onInteractOutside={event => event.preventDefault()}>
      <header className="team-routes__header">
        <span className="team-routes__hero-icon"><UsersRound size={23} aria-hidden /></span>
        <div className="min-w-0 flex-1"><p className="team-routes__eyebrow">PLANEJAMENTO COMERCIAL</p><DialogTitle>Roteiros da equipe</DialogTitle>
          <DialogDescription>Direcione as visitas de cada gerente em um só lugar.</DialogDescription></div>
        <button type="button" className="team-routes__icon-button" aria-label="Fechar planejamento da equipe" disabled={planner.saving} onClick={close}><X size={20} /></button>
      </header>

      <div className="team-routes__overview">
        <section className="team-routes__guide" aria-label="Como planejar os roteiros">
          <div className="team-routes__steps"><span><b>1</b> Defina o percurso</span><ChevronRight size={14} aria-hidden /><span><b>2</b> Revise as sugestões</span><ChevronRight size={14} aria-hidden /><span><b>3</b> Confirme os roteiros</span></div>
        </section>
        <section className="team-routes__summary" aria-label="Resumo da equipe">
          <p className="team-routes__overview-label">Visão geral da equipe</p>
          <dl className="team-routes__counts" aria-live="polite">
            <div className="team-routes__metric"><dt><UsersRound size={14} aria-hidden /> Gerentes</dt><dd>{rows.length}</dd></div>
            <div className="team-routes__metric team-routes__metric--ready"><dt><ListChecks size={14} aria-hidden /> Prontos</dt><dd>{ready}</dd></div>
            <div className={cn('team-routes__metric', saved > 0 && 'team-routes__metric--saved')}><dt><CheckCircle2 size={14} aria-hidden /> Salvos</dt><dd>{saved}</dd></div>
          </dl>
        </section>
      </div>

      <fieldset className="team-routes__schedule" disabled={planner.saving || rows.some(row => row.attempted)}>
        <legend className="sr-only">Agenda comum aos roteiros</legend>
        <div className="team-routes__schedule-label"><CalendarDays size={17} /><div><strong>Agenda da equipe</strong><span>Aplicada a todos os roteiros</span></div></div>
        <RouteDateTimePicker
          accent="blue"
          date={settings.date}
          startTime={settings.startTime}
          onDateChange={date => planner.updateSettings({ date })}
          onStartTimeChange={startTime => planner.updateSettings({ startTime })}
          disabled={planner.saving || rows.some(row => row.attempted)}
          className="team-routes__date-time"
        />
        <p className="team-routes__schedule-note"><Clock3 size={14} /> Estimativa de 40 min por visita<br />Sugestões por oportunidade e percurso</p>
      </fieldset>
      {!validTeamRouteSettings(settings) && <p role="alert" className="mx-6 text-xs text-destructive">Informe uma data e um horário de saída válidos.</p>}

      <div className="team-routes__toolbar">
        <div className="team-routes__search"><Search size={16} /><input aria-label="Buscar gerente" placeholder="Buscar gerente, funcional ou supervisão…" value={search} onChange={e => setSearch(e.target.value)} /></div>
        {groups.length > 1 && <SelectField aria-label="Filtrar por Gerente Comercial III" value={group} onValueChange={setGroup} options={[{ value: 'all', label: 'Todos os GC III' }, ...groups]} />}
        <SelectField aria-label="Filtrar situação dos roteiros" value={filter} onValueChange={setFilter} options={[
          { value: 'all', label: 'Todas as situações' }, { value: 'selected', label: 'Selecionados' }, { value: 'pending', label: 'Pendentes' }, { value: 'ready', label: 'Prontos para salvar' }, { value: 'saved', label: 'Salvos' },
        ]} />
        <span className="team-routes__visible-count">{visible.length} de {rows.length}</span>
      </div>

      <div className="team-routes__table-scroll" aria-busy={planner.loading}>
        <table className="team-routes__table"><caption className="sr-only">Planejamento de visitas por gerente subordinado</caption>
          <colgroup><col style={{ width: 42 }} /><col style={{ width: '21%' }} /><col style={{ width: '16.5%' }} /><col style={{ width: '16.5%' }} /><col style={{ width: '17%' }} /><col /></colgroup>
          <thead><tr><th><input type="checkbox" aria-label="Selecionar gerentes visíveis" checked={allSelected} disabled={planner.saving || !selectable.length}
            ref={element => { if (element) element.indeterminate = !allSelected && selectable.some(row => row.selected); }}
            onChange={e => planner.select(selectable.map(row => teamOwnerKey(row.owner)), e.target.checked)} /></th>
            <th scope="col">Gerente responsável</th><th scope="col">Origem</th><th scope="col">Destino</th><th scope="col">Prioridade</th><th scope="col"><span className="flex items-center justify-center gap-1.5"><Sparkles size={14} /> Sugestão de visitas</span></th></tr></thead>
          <tbody>{visible.map(row => {
            const key = teamOwnerKey(row.owner), locked = planner.saving || row.attempted;
            const route = row.result?.route;
            return <tr key={key} data-owner-key={key} className={cn(row.selected && 'team-routes__row--selected', row.status === 'saved' && 'team-routes__row--saved')}>
              <td><input type="checkbox" aria-label={`Selecionar ${row.owner.nome}`} checked={row.selected} disabled={planner.saving || row.status === 'saved'} onChange={e => planner.select([key], e.target.checked)} /></td>
              <th scope="row"><div className="team-routes__person"><span className="team-routes__avatar">{initials(row.owner.nome)}</span><div><strong>{row.owner.nome}</strong><span>{row.owner.descricaoSupervisao || `Supervisão ${row.owner.chaveSupervisao}`}</span>{user?.role !== 'coordenador' && <small>{row.owner.descricaoCoordenacao || row.owner.nomeCoordenador || 'Coordenação não informada'}</small>}</div></div></th>
              <td><TeamRouteEndpointField label={`Origem de ${row.owner.nome}`} value={row.origin} chaveSupervisao={row.owner.chaveSupervisao} disabled={locked} onChange={origin => planner.update(key, { origin })} /></td>
              <td><TeamRouteEndpointField label={`Destino de ${row.owner.nome}`} value={row.destination} radiusKm={row.radiusKm} chaveSupervisao={row.owner.chaveSupervisao} disabled={locked} destination onChange={(destination, radiusKm) => planner.update(key, { destination, radiusKm })} /></td>
              <td><SelectField aria-label={`Prioridade de ${row.owner.nome}`} value={row.priority} disabled={locked} onValueChange={value => planner.update(key, { priority: value as TeamRoutePriority })} options={PRIORITIES} className="team-routes__priority" /></td>
              <td><div className="team-routes__result" aria-live="polite">
                {['queued', 'generating', 'saving'].includes(row.status) ? <div className="team-routes__working"><Loader2 size={16} className="animate-spin" /><span>{row.status === 'saving' ? 'Salvando roteiro…' : row.status === 'queued' ? 'Aguardando cálculo…' : 'Encontrando oportunidades…'}</span></div>
                  : route ? <>
                    <div className="flex items-center justify-between gap-2"><span className={cn('team-routes__badge', row.status === 'saved' && 'team-routes__badge--saved')}>
                      {row.status === 'saved' ? <CheckCircle2 size={12} /> : <Check size={12} />}{row.status === 'saved' ? 'Salvo' : row.adjusted ? 'Ajustado' : 'Pronto'}</span><span className="text-[11px] text-slate-500">{route.distanciaKm} km · {route.duracaoEstimada}</span></div>
                    <p className="mt-2 text-xs font-semibold text-slate-800">{route.stops.length} {route.stops.length === 1 ? 'loja no roteiro' : 'lojas no roteiro'}</p>
                    <p className="team-routes__store-preview" title={route.stops.map(stop => stop.nome).join(' → ')}>{route.stops.slice(0, 2).map(stop => stop.nome).join(' · ')}{route.stops.length > 2 ? ` +${route.stops.length - 2}` : ''}</p>
                  </> : row.status === 'draft' ? <div className="team-routes__placeholder"><span className="team-routes__placeholder-icon"><Sparkles size={18} /></span><div><strong>Aguardando percurso</strong><p>Defina origem e destino para receber sugestões.</p></div></div>
                    : <p className="text-xs leading-relaxed text-slate-600">{row.error || row.result?.message || 'Nenhuma sugestão disponível.'}</p>}
                {row.error && route && <p role="alert" className="mt-2 text-xs text-destructive">{row.error} Tente salvar novamente.</p>}
                {!['draft', 'queued', 'generating', 'saving'].includes(row.status) && <div className="team-routes__result-actions">
                  {row.result && row.origin && <button type="button" className="team-routes__map-button" disabled={planner.saving} onClick={() => setMapKey(key)}><MapIcon size={14} />Ver no mapa</button>}
                  {row.result && <button type="button" className="team-routes__text-button" disabled={planner.saving} onClick={() => setReviewKey(key)}><SlidersHorizontal size={12} />{locked ? 'Ver roteiro' : 'Ver e editar'}</button>}
                  {!locked && <button type="button" className="team-routes__text-button team-routes__text-button--muted" onClick={() => planner.regenerate(key)}><RotateCcw size={12} />Refazer</button>}
                </div>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
        {planner.loading ? <div className="team-routes__empty"><Loader2 className="animate-spin" /><strong>Carregando sua equipe…</strong></div>
          : planner.loadError ? <div className="team-routes__empty" role="alert"><UsersRound /><strong>Não foi possível carregar o planejamento</strong><p>{planner.loadError}</p><button className="team-routes__secondary" onClick={planner.retryLoad}>Tentar novamente</button></div>
            : !visible.length && <div className="team-routes__empty"><Search /><strong>{rows.length ? 'Nenhum gerente encontrado' : 'Nenhum gerente disponível no seu escopo'}</strong><p>{rows.length ? 'Ajuste a busca ou os filtros para ver sua equipe.' : 'Os responsáveis seguem sua estrutura de acesso.'}</p>{rows.length > 0 && <button type="button" className="team-routes__secondary" onClick={() => { setSearch(''); setGroup('all'); setFilter('all'); }}>Limpar filtros</button>}</div>}
      </div>

      <footer className="team-routes__footer">
        <div className="team-routes__selection"><ListChecks size={20} /><div><strong>{selected.length} {selected.length === 1 ? 'roteiro selecionado' : 'roteiros selecionados'} <span>· {totalVisits} visitas</span></strong>
          <p>{planner.saving ? 'Salvando e encaminhando para os responsáveis…' : hiddenSelected ? `${hiddenSelected} selecionado(s) fora do filtro atual. A confirmação inclui todos os selecionados.` : selected.length && !canSave ? 'Conclua as linhas selecionadas ou desmarque as pendentes.' : 'Ao confirmar, os roteiros seguem para o fluxo de visitas da equipe.'}</p></div></div>
        <div className="team-routes__footer-actions">{saved > 0 && <button type="button" className="team-routes__secondary" disabled={planner.saving} onClick={() => { if (dirty) setConfirmClose(true); else onViewRoutes(); }}>Ver roteiros salvos</button>}
          <button type="button" className="team-routes__primary" disabled={!canSave || planner.saving} onClick={() => void planner.saveSelected()}>
            {planner.saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} {planner.saving ? 'Salvando…' : `Confirmar e salvar${selected.length ? ` (${selected.length})` : ''}`}</button></div>
      </footer>
      {reviewRow && <TeamRouteReview key={`${reviewKey}:${reviewRow.revision}`} row={reviewRow} onClose={() => setReviewKey(null)} onApply={ids => planner.applySelection(reviewKey!, ids)} />}
      <Dialog open={confirmClose} onOpenChange={setConfirmClose}><DialogContent className="team-route-dialog max-w-md rounded-2xl">
        <DialogTitle>Sair do planejamento?</DialogTitle><DialogDescription>As linhas ainda não salvas serão descartadas. Os {saved} roteiros já salvos continuam disponíveis em Visitas e Roteiros.</DialogDescription>
        <div className="mt-3 flex justify-end gap-2"><button type="button" className="team-routes__secondary" onClick={() => setConfirmClose(false)}>Continuar planejando</button><button type="button" className="team-routes__primary" onClick={saved > 0 ? onViewRoutes : onClose}>Sair</button></div>
      </DialogContent></Dialog>
    </DialogContent>
  </Dialog>{mapRow && <TeamRouteMapReview key={`${mapKey}:${mapRow.revision}`} row={mapRow} selection={mapSelection} mapError={mapError} onMapChange={onMapChange}
    onPreview={ids => planner.previewSelection(mapKey!, ids)} onApply={ids => planner.applySelection(mapKey!, ids)} onBack={() => setMapKey(null)} />}</>;
}

function TeamRouteReview({ row, onClose, onApply }: { row: TeamPlannerRow; onClose: () => void; onApply: (ids: string[]) => Promise<void> }) {
  const [ids, setIds] = useState(row.result?.selectedIds ?? []);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = row.attempted;
  const candidates = row.result?.candidates ?? [];
  const stores = candidates.filter(store => normalize(`${store.nome} ${store.chaveLoja} ${store.municipio}`).includes(normalize(search)));
  const move = (index: number, offset: number) => setIds(current => { const next = [...current]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; return next; });
  const apply = async () => { setBusy(true); setError(''); try { await onApply(ids); onClose(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível validar as alterações.'); } finally { setBusy(false); } };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="team-route-review" onInteractOutside={event => event.preventDefault()} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}>
    <header className="team-route-review__header"><div><DialogTitle>{locked ? 'Roteiro de visitas' : 'Revisar visitas'}</DialogTitle><DialogDescription>{row.owner.nome} · {row.owner.descricaoSupervisao}</DialogDescription></div><button type="button" className="team-routes__icon-button" disabled={busy} aria-label="Fechar revisão" onClick={onClose}><X size={20} /></button></header>
    <p className="team-route-review__path"><MapPin size={14} />{row.origin?.label}<ArrowRight size={14} />{row.destination?.label ?? `Raio de ${row.radiusKm} km`}</p>
    <div className="team-route-review__columns">
      <section><h3>Ordem das visitas <span>{ids.length}/12</span></h3><p className="mb-3 text-xs text-slate-500">{locked ? `${row.result?.route?.distanciaKm ?? 0} km · ${row.result?.route?.duracaoEstimada ?? ''}` : 'A ordem e os horários serão recalculados ao aplicar.'}</p>
        {!ids.length && <p className="rounded-xl border border-dashed p-6 text-center text-xs text-slate-500">Selecione lojas nas oportunidades disponíveis.</p>}
        <ol className="space-y-2">{ids.map((id, index) => { const store = candidates.find(item => item.id === id); return <li key={id} className="team-route-review__stop">
          <span className="team-route-review__number">{index + 1}</span><div className="min-w-0 flex-1"><strong>{store?.nome}</strong><p>{row.result?.reasons[id] ?? store?.suggestionReasons.join(' · ') ?? 'Visita selecionada'}</p><small>{store?.municipio} {store?.uf ? `/ ${store.uf}` : ''}</small></div>
          {!locked && <div className="flex shrink-0 flex-col"><button type="button" className="team-routes__icon-button" aria-label={`Subir ${store?.nome}`} disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUp size={13} /></button><button type="button" className="team-routes__icon-button" aria-label={`Descer ${store?.nome}`} disabled={busy || index === ids.length - 1} onClick={() => move(index, 1)}><ArrowDown size={13} /></button></div>}
          {!locked && <button type="button" className="team-routes__icon-button" aria-label={`Remover ${store?.nome}`} disabled={busy} onClick={() => setIds(current => current.filter(item => item !== id))}><X size={14} /></button>}
        </li>; })}</ol>
      </section>
      {!locked && <section><h3>Oportunidades disponíveis <span>{candidates.length}</span></h3><div className="team-routes__search my-3"><Search size={15} /><input aria-label="Buscar loja para o roteiro" placeholder="Nome, chave ou município" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <div className="space-y-1">{stores.map(store => <label key={store.id} className="team-route-review__candidate"><input type="checkbox" checked={ids.includes(store.id)} disabled={busy || (!ids.includes(store.id) && ids.length >= 12)} onChange={event => setIds(current => event.target.checked ? [...current, store.id] : current.filter(id => id !== store.id))} /><Store size={16} className="shrink-0 text-slate-400" /><div><strong>{store.nome}</strong><p>{store.chaveLoja} · {store.municipio}/{store.uf}</p><small>{store.suggestionReasons.join(' · ')}</small></div></label>)}{!stores.length && <p className="py-4 text-xs text-slate-500">Nenhuma loja disponível neste recorte.</p>}</div>
      </section>}
    </div>
    <footer className="team-route-review__footer">{error && <p role="alert" className="text-xs text-destructive">{error}</p>}<p className="text-xs text-slate-500">{row.status === 'saved' ? 'Roteiro encaminhado ao fluxo de visitas.' : locked ? 'Salvamento pendente. Repita a confirmação na tabela.' : 'As alterações são aplicadas após recalcular o percurso e a duração.'}</p><button type="button" className="team-routes__primary" disabled={busy || (!locked && !ids.length)} onClick={locked ? onClose : () => void apply()}>{busy && <Loader2 size={14} className="animate-spin" />}{locked ? 'Concluir' : busy ? 'Validando percurso…' : 'Aplicar alterações'}</button></footer>
  </DialogContent></Dialog>;
}
