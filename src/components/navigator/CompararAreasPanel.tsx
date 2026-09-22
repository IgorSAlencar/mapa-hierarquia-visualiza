import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Layers3,
  Loader2,
  MapPin,
  Minus,
  Search,
  SlidersHorizontal,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { fetchTerritories, territoryCalendarKey, type SharedTerritory, type TerritoryFocus, type TerritoryMapState } from '@/lib/territoryApi';
import type { TerritoryData } from '@/lib/territoryApi';
import { cn } from '@/lib/utils';

interface Props {
  onBack: () => void;
  onClose: () => void;
  onMapChange: (state: TerritoryMapState | null) => void;
  onFocus: (focus: TerritoryFocus) => void;
  onExpandedChange: (expanded: boolean) => void;
  shared: SharedTerritory | null;
  mapError: string | null;
}

const format = (value: number) => value.toLocaleString('pt-BR');
const selectClass = 'h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 pr-9 text-xs font-medium text-slate-700 outline-none transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-100';

export default function CompararAreasPanel({ onBack, onClose, onMapChange, onFocus, onExpandedChange, shared, mapError }: Props) {
  const { user } = useAuth();
  const [minimized, setMinimized] = useState(false);
  const [ga, setGa] = useState('');
  const [coord, setCoord] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'storeCount' | 'municipalityCount' | 'agencyCount' | 'nome'>('storeCount');
  const [selected, setSelected] = useState<number[]>([]);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [calendar, setCalendar] = useState(territoryCalendarKey);
  const forceRefresh = useRef(false);
  const selectionScope = useRef('');
  const optionsRef = useRef<TerritoryData['options']>({ gerencias: [], coordenacoes: [] });
  const query = useQuery({
    queryKey: ['territories', user?.funcional, user?.role, user?.isAdmin, calendar, ga, coord],
    queryFn: ({ signal }) => {
      const refresh = forceRefresh.current;
      forceRefresh.current = false;
      return fetchTerritories({ ga, coord, signal, refresh });
    },
    staleTime: 5 * 60_000, gcTime: 5 * 60_000, refetchInterval: 5 * 60_000,
    refetchOnMount: 'always', retry: false,
  });
  const data = query.isError ? undefined : query.data;
  if (data) optionsRef.current = data.options;
  const options = data?.options ?? optionsRef.current;
  const scopeKey = `${calendar}:${ga}:${coord}`;

  useEffect(() => {
    const timer = window.setInterval(() => setCalendar(territoryCalendarKey()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { onExpandedChange(!minimized); }, [minimized, onExpandedChange]);
  useEffect(() => {
    if (shared) setMinimized(false);
  }, [shared]);
  useEffect(() => {
    if (!data) { onMapChange(null); return; }
    if (selectionScope.current !== scopeKey) {
      selectionScope.current = scopeKey;
      setSelected(data.items.map((item) => item.chaveSupervisao));
      setHighlighted(null);
      return;
    }
    onMapChange({ data, selectedKeys: selected });
  }, [data, scopeKey, selected, onMapChange]);
  useEffect(() => () => onMapChange(null), [onMapChange]);

  const rows = useMemo(() => {
    const term = search.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return (data?.items ?? []).filter((item) => `${item.nome} ${item.chaveSupervisao}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(term))
      .sort((a, b) => sort === 'nome' ? a.nome.localeCompare(b.nome, 'pt-BR') : b[sort] - a[sort] || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [data, search, sort]);
  const maxStoreCount = useMemo(
    () => Math.max(1, ...(data?.items ?? []).map((item) => item.storeCount)),
    [data]
  );
  const selectedInScope = useMemo(
    () => selected.filter((key) => data?.items.some((item) => item.chaveSupervisao === key)).length,
    [data, selected]
  );

  const focus = (key: number) => {
    setHighlighted(key);
    setSelected((current) => current.includes(key) ? current : [...current, key]);
    onFocus({ key, tick: Date.now() });
  };
  const refresh = () => { forceRefresh.current = true; void query.refetch(); };
  const periodLabel = data ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(Math.floor(data.period / 100), data.period % 100 - 1, 1))) : 'mês anterior';

  if (minimized) return <button type="button" onClick={() => setMinimized(false)} aria-label="Reabrir Território de Atuação"
    className="pointer-events-auto absolute left-0 top-1/2 z-30 flex w-14 -translate-y-1/2 flex-col items-center gap-2 rounded-r-2xl border border-l-0 border-slate-200 bg-white px-2 py-3 text-slate-700 shadow-xl shadow-slate-900/10 transition-colors hover:bg-blue-50">
    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm shadow-blue-200"><Layers3 className="h-4 w-4" /></span>
    <span className="rotate-180 text-[10px] font-bold uppercase tracking-[0.12em] [writing-mode:vertical-rl]">Território</span>
    <ChevronRight className="h-4 w-4 text-blue-600" />
  </button>;

  return <aside aria-labelledby="territory-title" data-territory-sidebar
    className="pointer-events-auto absolute inset-y-0 left-0 z-30 flex w-[min(94vw,410px)] flex-col overflow-hidden border-r border-slate-200 bg-white shadow-2xl shadow-slate-950/20">
    <header className="shrink-0 border-b border-blue-100 bg-gradient-to-br from-white via-blue-50 to-sky-50 px-4 pb-4 pt-3.5 text-slate-950">
      <div className="flex items-start gap-3">
        <button type="button" onClick={onBack} aria-label="Voltar ao menu Navegar" className="mt-0.5 rounded-lg p-2 text-slate-500 transition-colors hover:bg-blue-100 hover:text-blue-700"><ArrowLeft className="h-4 w-4" /></button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-200"><Layers3 className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="territory-title" className="truncate text-base font-bold">Território de Atuação</h2>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">Cobertura comercial atualizada</p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => setMinimized(true)} aria-label="Minimizar território" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-blue-100 hover:text-blue-700"><Minus className="h-4 w-4" /></button>
          <button type="button" onClick={onClose} aria-label="Fechar território" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"><X className="h-4 w-4" /></button>
        </div>
      </div>
    </header>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><Store className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Competência analisada</p>
            <p className="truncate text-xs font-semibold capitalize text-slate-700">{periodLabel}</p>
          </div>
        </div>
      </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]">
      <section className="border-b border-slate-200 bg-white px-4 py-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><SlidersHorizontal className="h-3.5 w-3.5" /></span>
          <div><h3 className="text-xs font-bold text-slate-800">Escopo da análise</h3><p className="text-[10px] text-slate-500">Refine a estrutura exibida no mapa</p></div>
        </div>
        <div className="space-y-2.5">
        <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Gerente de Gestão
          <span className="relative mt-1.5 block"><select aria-label="Gerente de Gestão" className={selectClass} value={ga} onChange={(event) => { setGa(event.target.value); setCoord(''); }}>
            <option value="">Todos no meu acesso</option>{options.gerencias.map((item) => <option key={item.chave} value={item.chave}>{item.descricao}</option>)}
          </select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></span>
        </label>
        <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Gerente Comercial III
          <span className="relative mt-1.5 block"><select aria-label="Gerente Comercial III" className={selectClass} value={coord} onChange={(event) => setCoord(event.target.value)}>
            <option value="">Todos no meu acesso</option>{options.coordenacoes.filter((item) => !ga || item.chaveGerenciaArea === Number(ga)).map((item) => <option key={item.chave} value={item.chave}>{item.descricao}</option>)}
          </select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></span>
        </label>
      </div>
      </section>
      {query.isFetching && <p role="status" className="flex items-center gap-2 px-4 py-3 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Atualizando territórios…</p>}
      {(query.isError || mapError) && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"><p>{query.error?.message ?? mapError}</p><button type="button" onClick={refresh} className="mt-2 font-semibold underline">Tentar novamente</button></div>}
      {data && <>
        {!data.available && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">A base de {periodLabel} ainda não está disponível. Nenhum outro mês foi utilizado.</p>}
        <section aria-label="Totais do escopo" className="border-b border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-600">Visão geral</p><h3 className="mt-0.5 text-xs font-semibold text-slate-700">Totais do escopo selecionado</h3></div>
            <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-slate-500"><Users className="h-3 w-3" />{format(data.summary.managerCount)} gerentes</span>
          </div>
          <div className="mt-3 grid grid-cols-3 divide-x divide-slate-100">
            {([
              ['Municípios', data.summary.municipalityCount, MapPin, 'text-violet-600', 'bg-violet-50'],
              ['Lojas ativas', data.summary.storeCount, Store, 'text-emerald-600', 'bg-emerald-50'],
              ['Agências', data.summary.agencyCount, Building2, 'text-sky-600', 'bg-sky-50'],
            ] as const).map(([label, value, Icon, iconColor, iconBg]) => <div key={label} className="px-3 py-3.5">
              <span className={cn('mb-2 flex h-7 w-7 items-center justify-center rounded-lg', iconBg, iconColor)}><Icon className="h-3.5 w-3.5" /></span>
              <p className="text-xl font-extrabold tracking-tight tabular-nums text-slate-900">{!data.available && label !== 'Agências' ? '—' : format(value)}</p><p className="mt-0.5 text-[9px] font-medium text-slate-500">{label}</p>
            </div>)}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Totais sem duplicidade. Agências incluem todos os vínculos atuais, mesmo sem lojas ativas.</p>
        </section>
        {data.summary.unmappedStoreCount > 0 && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{format(data.summary.unmappedStoreCount)} lojas estão no total, mas não puderam compor o contorno por município inválido ou geometria ausente.</p>}
        {shared && <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs"><h3 className="font-semibold text-emerald-950">Município compartilhado · {shared.municipalityCode}</h3><p className="mt-1 text-emerald-800">Atendido por:</p><div className="mt-2 space-y-1">{data.items.filter((item) => shared.managerKeys.includes(item.chaveSupervisao)).map((item) => <button type="button" key={item.chaveSupervisao} onClick={() => focus(item.chaveSupervisao)} className="block text-left font-medium text-emerald-900 underline">{item.nome}</button>)}</div></section>}
        <section aria-label="Comparação de gerentes" className="space-y-3 px-4 py-4">
          <div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-600">Comparação</p><h3 className="mt-0.5 text-sm font-bold text-slate-950">Gerentes Comerciais</h3></div><span className="text-[11px] font-medium text-slate-500">{rows.length} resultados</span></div>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input aria-label="Buscar gerente" placeholder="Buscar gerente…" value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100" /></div>
            <div className="relative w-[142px] shrink-0"><select aria-label="Ordenar gerentes" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} className={selectClass}><option value="storeCount">Mais lojas</option><option value="municipalityCount">Mais municípios</option><option value="agencyCount">Mais agências</option><option value="nome">Nome A–Z</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /></div>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[10px] shadow-sm">
            <span className="flex items-center gap-2 font-medium text-slate-600"><span className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-100 text-emerald-700"><Check className="h-3 w-3" /></span><strong className="text-slate-900">{selectedInScope}</strong> de {data.items.length} no mapa</span>
            <div className="flex items-center gap-1"><button type="button" onClick={() => setSelected(data.items.map((item) => item.chaveSupervisao))} className="rounded-lg px-2 py-1.5 font-semibold text-emerald-700 transition hover:bg-emerald-50">Selecionar todos</button><span className="h-3 w-px bg-slate-200" /><button type="button" onClick={() => setSelected([])} className="rounded-lg px-2 py-1.5 font-semibold text-slate-500 transition hover:bg-slate-100">Limpar</button></div>
          </div>
          {rows.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">Nenhum gerente encontrado neste filtro.</p>}
          <div className="space-y-2.5">
          {rows.map((item) => {
            const isSelected = selected.includes(item.chaveSupervisao);
            const isHighlighted = highlighted === item.chaveSupervisao;
            return <article key={item.chaveSupervisao} className={cn('group overflow-hidden rounded-xl border bg-white transition-colors', isHighlighted ? 'border-blue-300 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-200')}>
            <div className="flex items-start gap-3 p-3.5 pb-3">
              <label className="relative mt-0.5 cursor-pointer"><input type="checkbox" aria-label={`Exibir ${item.nome} no mapa`} checked={isSelected} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.chaveSupervisao] : current.filter((key) => key !== item.chaveSupervisao))} className="peer sr-only" /><span className="flex h-5 w-5 items-center justify-center rounded-md border border-slate-300 bg-white text-transparent transition peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-emerald-100"><Check className="h-3 w-3" /></span></label>
              <span className="mt-1 h-3 w-3 shrink-0 rounded-full ring-4 ring-slate-100" style={{ backgroundColor: item.color }} />
              <button type="button" onClick={() => focus(item.chaveSupervisao)} className="min-w-0 flex-1 text-left"><span className="block truncate text-xs font-bold text-slate-800 transition group-hover:text-emerald-700">{item.nome}</span><span className="mt-1 block text-[9px] font-medium uppercase tracking-wide text-slate-400">Código {item.chaveSupervisao}</span></button>
              <button type="button" onClick={() => focus(item.chaveSupervisao)} aria-label={`Localizar ${item.nome} no mapa`} title="Localizar no mapa" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"><ArrowUpRight className="h-3.5 w-3.5" /></button>
            </div>
            <div className="grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100 bg-slate-50/70">
              <p className="px-3 py-2.5"><span className="flex items-center gap-1 text-[9px] text-slate-500"><MapPin className="h-3 w-3 text-violet-500" />Municípios</span><strong className="mt-1 block text-sm tabular-nums text-slate-800">{data.available ? format(item.municipalityCount) : '—'}</strong></p>
              <p className="px-3 py-2.5"><span className="flex items-center gap-1 text-[9px] text-slate-500"><Store className="h-3 w-3 text-emerald-500" />Lojas ativas</span><strong className="mt-1 block text-sm tabular-nums text-slate-800">{data.available ? format(item.storeCount) : '—'}</strong></p>
              <p className="px-3 py-2.5"><span className="flex items-center gap-1 text-[9px] text-slate-500"><Building2 className="h-3 w-3 text-sky-500" />Agências</span><strong className="mt-1 block text-sm tabular-nums text-slate-800">{format(item.agencyCount)}</strong></p>
            </div>
            {data.available && item.storeCount > 0 && <div className="h-1 bg-slate-100"><div className="h-full rounded-r-full transition-[width] duration-500" style={{ width: `${Math.max(4, item.storeCount / maxStoreCount * 100)}%`, backgroundColor: item.color }} /></div>}
            {data.available && item.storeCount === 0 && <p className="border-t border-slate-100 px-3.5 py-2 text-[9px] text-slate-500">Sem lojas ativas nesta competência.</p>}
            {item.unmappedStoreCount > 0 && <p className="border-t border-amber-100 bg-amber-50 px-3.5 py-2 text-[9px] font-medium text-amber-700">{format(item.unmappedStoreCount)} lojas sem representação no contorno.</p>}
          </article>})}
          </div>
        </section>
      </>}
    </div>
    <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-3"><div className="flex items-start gap-2.5"><span className="mt-0.5 h-4 w-6 shrink-0 rounded border border-slate-300" style={{ backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 3px, #64748b 3px, #64748b 4px)' }} /><p className="text-[9px] leading-relaxed text-slate-500"><strong className="font-semibold text-slate-700">Áreas hachuradas</strong> indicam municípios compartilhados. Clique no mapa para ver os responsáveis.</p></div></footer>
  </aside>;
}
