import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Building2, ChevronRight, Loader2, MapPin, RefreshCw, Route, Search, Users } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { useTeamNow } from '@/hooks/useTeamNow';
import { formatTeamNowUpdatedAt, TEAM_NOW_COLORS, TEAM_NOW_LABELS, type TeamNowMapView, type TeamNowItem, type TeamNowStatus } from '@/lib/teamNow';
import { fetchSavedRoute } from '@/lib/visitRoutesApi';
import type { VisitRoute } from '@/data/visitRoutes';

interface Props {
  onMapChange: (view: TeamNowMapView | null) => void;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onRouteChange: (route: VisitRoute | null) => void;
}
const statuses = ['seat', 'visit', 'travel', 'unavailable'] as const;
const shortLabels = { seat: 'Na sede', visit: 'Em visita', travel: 'Deslocamento', unavailable: 'Indisponível' };
function visitTime(value: string) { return value.slice(11, 16); }
function normalized(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR'); }

export default function TeamNowPanel({ onMapChange, selectedIds, onSelect, onRouteChange }: Props) {
  const { data, error, loading, refresh } = useTeamNow();
  const [gerencia, setGerencia] = useState('');
  const [coordenacao, setCoordenacao] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<TeamNowStatus | ''>('');
  const [opening, setOpening] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null);
  const routeRequest = useRef(0);
  const detailsRef = useRef<HTMLElement | null>(null);
  useEffect(() => () => { routeRequest.current += 1; }, []);
  useEffect(() => { detailsRef.current?.scrollIntoView({ block: 'nearest' }); }, [selectedIds]);
  const gerencias = useMemo(() => [...new Map((data?.items ?? []).map(({ owner }) => [owner.chaveGerenciaArea,
    { value: String(owner.chaveGerenciaArea), label: owner.descricaoGerenciaArea }])).values()], [data]);
  const coordenacoes = useMemo(() => [...new Map((data?.items ?? []).filter(({ owner }) => !gerencia || String(owner.chaveGerenciaArea) === gerencia)
    .map(({ owner }) => [owner.chaveCoordenacao, { value: String(owner.chaveCoordenacao), label: owner.descricaoCoordenacao }])).values()], [data, gerencia]);
  const scoped = useMemo(() => (data?.items ?? []).filter(({ owner }) =>
    (!gerencia || String(owner.chaveGerenciaArea) === gerencia) && (!coordenacao || String(owner.chaveCoordenacao) === coordenacao)
    && normalized(`${owner.nome} ${owner.descricaoSupervisao}`).includes(normalized(query))), [data, gerencia, coordenacao, query]);
  const counts = useMemo(() => Object.fromEntries(statuses.map((key) => [key, scoped.filter((item) => item.status === key).length])) as Record<TeamNowStatus, number>, [scoped]);
  const activeGerencias = useMemo(() => {
    const groups = new Map<number, { name: string; count: number }>();
    for (const item of data?.items ?? []) {
      if (item.status !== 'visit') continue;
      const key = item.owner.chaveGerenciaArea;
      const group = groups.get(key) ?? { name: item.owner.descricaoGerenciaArea, count: 0 };
      group.count += 1;
      groups.set(key, group);
    }
    return [...groups].sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name, 'pt-BR'));
  }, [data?.items]);
  const items = useMemo(() => scoped.filter((item) => !status || item.status === status), [scoped, status]);
  const selected = items.filter(({ id }) => selectedIds.includes(id));
  useEffect(() => {
    onMapChange({ items, generatedAt: data?.generatedAt ?? null, stale: Boolean(error) });
  }, [items, data?.generatedAt, error, onMapChange]);
  useEffect(() => () => onMapChange(null), [onMapChange]);
  const select = (ids: string[]) => { onSelect(ids); setRouteError(null); };
  const clearSelection = () => {
    routeRequest.current += 1;
    onSelect([]); setRouteError(null); setOpening(null);
    if (selectedRoute) { onRouteChange(null); setSelectedRoute(null); }
  };
  const openRoute = async (item: TeamNowItem) => {
    if (!item.routeId) return;
    const request = ++routeRequest.current;
    setOpening(item.id); setRouteError(null);
    try {
      const route = await fetchSavedRoute(item.routeId);
      if (request !== routeRequest.current) return;
      onRouteChange(route); setSelectedRoute(item.routeId);
    } catch { if (request === routeRequest.current) setRouteError('Não foi possível abrir o roteiro. Tente novamente.'); }
    finally { if (request === routeRequest.current) setOpening(null); }
  };
  return <section className="space-y-4 p-4" aria-label="Equipe agora" data-team-now>
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0 text-[10px] leading-4 text-slate-500">
        <p>Localização prevista pela agenda</p>
        <p>{data ? `Atualizado às ${formatTeamNowUpdatedAt(data.generatedAt, data.timeZone)} · horário de Brasília` : 'Consultando a agenda da equipe…'}</p>
      </div>
      <button type="button" onClick={refresh} disabled={loading} aria-label="Atualizar equipe" title="Atualizar equipe" className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /></button>
    </div>
    {error && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><AlertCircle className="mr-1 inline h-4 w-4" />{data ? 'Dados desatualizados. ' : ''}{error}<button type="button" className="mt-2 block font-bold underline" onClick={refresh}>Tentar novamente</button></div>}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Panorama da equipe">
      <div className="flex items-start justify-between gap-4 px-4 pb-3 pt-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-slate-500">Panorama da equipe</p>
          <div className="mt-1 flex items-end gap-2">
            <strong className="text-[32px] font-extrabold leading-none tracking-tight text-slate-950">{data ? scoped.length : '—'}</strong>
            <span className="pb-0.5 text-[11px] font-medium text-slate-500">gerente{scoped.length === 1 ? '' : 's'} no escopo</span>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-emerald-800">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100"><Users className="h-4 w-4" /></span>
          <span className="text-right"><strong className="block text-sm leading-none">{data ? counts.visit + counts.travel : '—'}</strong><small className="mt-1 block whitespace-nowrap text-[10px] font-medium">em campo</small></span>
        </div>
      </div>
      <div className="px-4">
        <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Distribuição da equipe por situação">
          {statuses.map((key) => counts[key] > 0 && <span key={key} style={{ width: `${counts[key] / scoped.length * 100}%`, backgroundColor: TEAM_NOW_COLORS[key] }} />)}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-1 gap-y-0.5 border-t border-slate-100 px-2 py-2">
        {statuses.map((key) => <button type="button" key={key} aria-label={`${counts[key]} ${shortLabels[key]}`} aria-pressed={status === key} onClick={() => { clearSelection(); setStatus(status === key ? '' : key); }} className={`flex min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors ${status === key ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-slate-50'}`}>
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: TEAM_NOW_COLORS[key] }} />
          <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-600">{shortLabels[key]}</span>
          <strong className="text-xs tabular-nums text-slate-900">{data ? counts[key] : '—'}</strong>
          <ChevronRight className="h-3 w-3 shrink-0 text-slate-300" aria-hidden />
        </button>)}
      </div>
      <div className="border-t border-emerald-100 bg-emerald-50/50 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 ring-4 ring-emerald-100" aria-hidden />
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-emerald-900">Gerências em visita</p>
          <span className="ml-auto text-[10px] text-emerald-800">{activeGerencias.length} {activeGerencias.length === 1 ? 'região' : 'regiões'}</span>
        </div>
        {activeGerencias.length ? <div className="mt-2 flex flex-wrap gap-1.5">
          {activeGerencias.map(([key, group]) => <button type="button" key={key}
            aria-label={`${group.name}: ${group.count} em visita`}
            onClick={() => { clearSelection(); setGerencia(String(key)); setCoordenacao(''); setQuery(''); setStatus('visit'); }}
            className="inline-flex max-w-full items-center gap-2 rounded-full border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 hover:border-emerald-400 hover:bg-emerald-50">
            <span className="truncate">{group.name}</span><strong className="rounded-full bg-emerald-100 px-1.5 text-[10px] tabular-nums">{group.count}</strong>
          </button>)}
        </div> : <p className="mt-2 text-[11px] text-emerald-800">Nenhuma visita prevista neste momento.</p>}
        <p className="mt-2 text-[10px] text-emerald-800">Aro verde no mapa: GC em visita prevista.</p>
      </div>
    </div>
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <SelectField aria-label="Gerência da equipe" className="px-2 text-[11px]" value={gerencia} onValueChange={(value) => { clearSelection(); setGerencia(value); setCoordenacao(''); }} options={[{ value: '', label: 'Todas as gerências' }, ...gerencias]} />
        <SelectField aria-label="Ger. Comercial III da equipe" className="px-2 text-[11px]" value={coordenacao} onValueChange={(value) => { clearSelection(); setCoordenacao(value); }} options={[{ value: '', label: 'Todos os Ger. Comercial III' }, ...coordenacoes]} />
      </div>
      <label className="relative block"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input aria-label="Buscar Ger. Comercial" value={query} onChange={(event) => { clearSelection(); setQuery(event.target.value); }} placeholder="Buscar Ger. Comercial" className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs" /></label>
      {status && <button type="button" onClick={() => { clearSelection(); setStatus(''); }} className="text-xs font-semibold text-blue-700">Mostrar todas as situações</button>}
    </div>
    {selected.length > 1 && <p className="text-xs font-medium text-slate-600">{selected.length} gerentes neste ponto. Selecione um abaixo.</p>}
    {routeError && <p role="alert" className="text-xs text-red-700">{routeError}</p>}
    {selectedRoute && <button type="button" onClick={() => { onRouteChange(null); setSelectedRoute(null); }} className="text-xs font-bold text-blue-700">Ocultar roteiro e voltar à equipe</button>}
    {selected.map((item, index) => <article ref={index === 0 ? detailsRef : undefined} key={item.id} className="space-y-2 rounded-xl border border-blue-200 bg-white p-3" data-team-now-detail>
      <button type="button" onClick={() => select([item.id])} className="text-left text-sm font-bold text-slate-900">{item.owner.nome}</button>
      <p className="text-xs font-semibold" style={{ color: TEAM_NOW_COLORS[item.status] }}>{TEAM_NOW_LABELS[item.status]}</p>
      <p className="text-xs text-slate-600">{item.owner.descricaoGerenciaArea} · {item.owner.descricaoCoordenacao}</p>
      <p className="text-xs text-slate-600"><Building2 className="mr-1 inline h-3 w-3" />{item.seat.name}</p>
      {item.reason && <p className="text-xs text-slate-600">{item.reason}</p>}
      <p className="text-xs text-slate-600">Visita atual: {item.currentVisit ? `${item.currentVisit.name} · ${visitTime(item.currentVisit.startsAtLocal)}–${visitTime(item.currentVisit.endsAtLocal)}` : 'Nenhuma neste horário'}</p>
      <p className="text-xs text-slate-600">Próxima visita: {item.nextVisit ? `${item.nextVisit.name} · ${visitTime(item.nextVisit.startsAtLocal)}` : 'Nenhuma prevista hoje'}</p>
      {item.routeId && <button type="button" disabled={opening === item.id} onClick={() => void openRoute(item)} className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{opening === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Route className="h-3 w-3" />}Abrir roteiro</button>}
    </article>)}
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <p className="border-b px-3 py-2 text-[11px] font-semibold text-slate-500">{items.length} gerente{items.length === 1 ? '' : 's'} no filtro</p>
      {!data && loading && <p className="p-4 text-xs text-slate-500">Carregando equipe…</p>}
      {data && items.length === 0 && <p className="p-4 text-xs text-slate-500">Nenhum gerente neste filtro.</p>}
      {items.map((item) => <button type="button" key={item.id} aria-pressed={selectedIds.includes(item.id)} onClick={() => select([item.id])} className={`flex w-full items-start gap-2 border-b px-3 py-3 text-left last:border-0 hover:bg-blue-50 ${selectedIds.includes(item.id) ? 'bg-blue-50' : ''}`}>
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: TEAM_NOW_COLORS[item.status] }} />
        <span className="min-w-0"><strong className="block text-xs text-slate-900">{item.owner.descricaoSupervisao || `Região ${item.owner.chaveSupervisao}`}</strong><span className="mt-0.5 block text-[11px] text-slate-500">{item.owner.nome}</span><span className="mt-1 block text-[11px] text-slate-600">{TEAM_NOW_LABELS[item.status]}</span>{item.reason && <span className="mt-1 block text-[11px] text-slate-500">{item.reason}</span>}</span>
      </button>)}
    </div>
  </section>;
}
