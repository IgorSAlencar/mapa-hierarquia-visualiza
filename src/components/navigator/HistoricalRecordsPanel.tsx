import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronRight, History, Loader2, Pencil, Search, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button as BaseButton, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select-field';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { fetchRouteStorePoints, type SqlMapPoint } from '@/lib/mapDataApi';
import { defaultRouteHistoryRange, fetchSavedRoute } from '@/lib/visitRoutesApi';
import type { VisitRoute, VisitRouteOwner } from '@/data/visitRoutes';
import { randomUuid } from '@/lib/randomUuid';
import { fetchHistoricalRecord, fetchHistoricalRecords, HistoricalApiError, saveHistoricalRecord, type HistoricalList } from '@/lib/historicalRecordsApi';
import { historicalDraftIssues, historicalProducts, historicalReasons, historicalResults, previousHistoricalDay, recordToDraft, type HistoricalDraft, type HistoricalDuplicate, type HistoricalRecord, type HistoricalStop } from '@/lib/historicalRecords';
import HistoricalPeriodDatePicker from './HistoricalPeriodDatePicker';
import VisitsPanelShell from './VisitsPanelShell';

const labelClass = 'grid min-w-0 gap-1.5 text-xs font-medium text-slate-700';
function Button({ className, variant = 'default', ...props }: ButtonProps) {
  return <BaseButton {...props} variant={variant} className={cn(
    'rounded-xl text-xs font-bold',
    variant === 'default' && 'bg-blue-600 text-white shadow-sm shadow-blue-200 hover:bg-blue-700',
    variant === 'outline' && 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700',
    variant === 'secondary' && 'bg-blue-50 text-blue-700 hover:bg-blue-100',
    className,
  )} />;
}
const dateLabel = (value: string) => value.split('-').reverse().join('/');
const timestamp = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const message = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
const optionLabel = (options: ReadonlyArray<readonly [string, string]>, value: string | null) => options.find(([key]) => key === value)?.[1] ?? value;

function blankDraft(): HistoricalDraft {
  return { type: 'VISITA', date: previousHistoricalDay(), name: '', stops: [] };
}

function StopSummary({ stop, index }: { stop: HistoricalStop; index: number }) {
  return <article className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
    <h4 className="break-words text-sm font-semibold text-slate-900">{index + 1}. {stop.storeName}</h4>
    <p className="text-slate-500">Loja {stop.storeKey}</p>
    <p className={stop.status === 'REALIZADA' ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-800'}>{stop.status === 'REALIZADA' ? 'Realizada' : 'Não realizada'}</p>
    {stop.notes && <p className="whitespace-pre-wrap break-words">{stop.notes}</p>}
    {stop.reason && <p>Motivo: {optionLabel(historicalReasons, stop.reason)}{stop.justification ? ` — ${stop.justification}` : ''}</p>}
    {stop.status === 'REALIZADA' && <>
      <p className="text-slate-500">Início: {stop.startedAt || 'não informado'} · Término: {stop.endedAt || 'não informado'}</p>
      {stop.commercialResult && <p>Resultado declarado: {optionLabel(historicalResults, stop.commercialResult)}</p>}
      {stop.products.length > 0 && <p>Produtos: {stop.products.map((product) => optionLabel(historicalProducts, product)).join(', ')}</p>}
    </>}
  </article>;
}

interface Props {
  owners: VisitRouteOwner[];
  initialCreate?: boolean;
  minimized: boolean;
  onMinimizedChange: (minimized: boolean) => void;
  onBack: () => void;
  onClose: () => void;
}

export default function HistoricalRecordsPanel({ owners, initialCreate = false, minimized, onMinimizedChange, onBack, onClose }: Props) {
  const { user } = useAuth();
  const canCreate = user?.role === 'supervisor';
  const [view, setView] = useState<'list' | 'form' | 'review' | 'detail'>(initialCreate && canCreate ? 'form' : 'list');
  const [draft, setDraft] = useState<HistoricalDraft>(blankDraft);
  const [selected, setSelected] = useState<HistoricalRecord | null>(null);
  const [editing, setEditing] = useState<{ id: string; version: number } | null>(null);
  const [range, setRange] = useState(defaultRouteHistoryRange);
  const [status, setStatus] = useState('');
  const [ownerCode, setOwnerCode] = useState('');
  const [list, setList] = useState<HistoricalList | null>(null);
  const [reload, setReload] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [stores, setStores] = useState<SqlMapPoint[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<HistoricalDuplicate[]>([]);
  const [preview, setPreview] = useState<{ title: string; record?: HistoricalRecord; route?: VisitRoute; error?: string } | null>(null);
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null);
  const [conflict, setConflict] = useState(false);
  const requestRef = useRef<{ signature: string; key: string } | null>(null);
  const pagingRef = useRef(false);
  const listEpoch = useRef(0);
  const previewEpoch = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    listEpoch.current += 1;
    setList(null);
    setListError(null);
    if (!range.from || !range.to || range.from > range.to) {
      setListError('Escolha um período válido, com início anterior ou igual ao fim.');
      setLoadingList(false);
      return () => controller.abort();
    }
    setLoadingList(true);
    void fetchHistoricalRecords({ ...range, status, ownerCode }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setList(result); })
      .catch((reason) => { if (!controller.signal.aborted) setListError(message(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoadingList(false); });
    return () => controller.abort();
  }, [range, status, ownerCode, reload]);

  useEffect(() => {
    let active = true;
    setStores([]);
    setSearchError(null);
    setSearching(false);
    if (view !== 'form' || query.trim().length < 2) return;
    setSearching(true);
    const timer = setTimeout(() => {
      void fetchRouteStorePoints({ search: query.trim(), limit: 20, popupReady: true })
        .then((points) => { if (active) setStores(points.filter((point) => point.chaveLoja)); })
        .catch((reason) => { if (active) setSearchError(message(reason)); })
        .finally(() => { if (active) setSearching(false); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, view]);

  useEffect(() => {
    if (view !== 'form' && view !== 'review') return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [view]);

  const leave = (action: () => void) => {
    if (busy) return;
    if (view === 'form' || view === 'review') setLeaveAction(() => action);
    else action();
  };
  const start = () => {
    setDraft(blankDraft()); setEditing(null); setError(null); setIssues([]);
    setDuplicates([]); setConflict(false); setQuery(''); requestRef.current = null; setView('form');
  };
  const openRecord = async (id: string) => {
    setBusy(true); setError(null);
    try { setSelected(await fetchHistoricalRecord(id)); setView('detail'); }
    catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  };
  const updateStop = (index: number, patch: Partial<HistoricalStop>) => {
    setDraft((current) => ({ ...current, stops: current.stops.map((stop, position) => position === index ? { ...stop, ...patch } : stop) }));
  };
  const moveStop = (index: number, direction: number) => {
    setDraft((current) => {
      const stops = [...current.stops];
      [stops[index], stops[index + direction]] = [stops[index + direction], stops[index]];
      return { ...current, stops };
    });
  };
  const review = (event: React.FormEvent) => {
    event.preventDefault();
    const errors = historicalDraftIssues(draft);
    setIssues(errors); setError(null); setDuplicates([]); setConflict(false);
    if (!errors.length) setView('review');
  };
  const save = async (confirmedDuplicates = false) => {
    if (busy) return;
    setBusy(true); setError(null);
    const signature = JSON.stringify({ draft, confirmedDuplicates });
    if (requestRef.current?.signature !== signature) requestRef.current = { signature, key: randomUuid() };
    try {
      const record = await saveHistoricalRecord(draft, { ...editing, key: requestRef.current.key, confirmedDuplicates });
      setSelected(record); setView('detail'); setEditing(null); setDuplicates([]); setConflict(false);
      setRange({ from: record.date, to: record.date }); setStatus(''); setOwnerCode(''); setReload((value) => value + 1);
    } catch (reason) {
      setError(message(reason));
      if (reason instanceof HistoricalApiError) {
        if (reason.code === 'HISTORICAL_DUPLICATES') setDuplicates(reason.duplicates);
        if (reason.code === 'HISTORICAL_VERSION_CONFLICT') setConflict(true);
      }
    } finally { setBusy(false); }
  };
  const showDuplicate = async (duplicate: HistoricalDuplicate) => {
    if (!duplicate.id) return;
    const epoch = ++previewEpoch.current;
    setPreview({ title: duplicate.name });
    try {
      const result = duplicate.kind === 'historical'
        ? { title: duplicate.name, record: await fetchHistoricalRecord(duplicate.id) }
        : { title: duplicate.name, route: await fetchSavedRoute(duplicate.id) };
      if (epoch === previewEpoch.current) setPreview(result);
    } catch (reason) { if (epoch === previewEpoch.current) setPreview({ title: duplicate.name, error: message(reason) }); }
  };
  const more = async () => {
    if (list?.nextOffset == null || pagingRef.current) return;
    pagingRef.current = true; setBusy(true); setListError(null);
    const epoch = listEpoch.current;
    try {
      const result = await fetchHistoricalRecords({ ...range, status, ownerCode, offset: list.nextOffset });
      if (epoch === listEpoch.current) setList((current) => ({ ...result, items: [...(current?.items ?? []), ...result.items] }));
    } catch (reason) { if (epoch === listEpoch.current) setListError(message(reason)); }
    finally { pagingRef.current = false; setBusy(false); }
  };

  return <VisitsPanelShell titleId="historical-title" subtitle="Registros retroativos"
    activeTab="retroactive" minimized={minimized} onMinimizedChange={onMinimizedChange} disabled={busy}
    backLabel={view === 'list' ? 'Voltar para roteiros operacionais' : 'Voltar à lista de registros'}
    onBack={() => leave(view === 'list' ? onBack : () => { setView('list'); setError(null); })}
    onClose={() => leave(onClose)} onOperational={() => leave(onBack)}
    onRetroactive={() => leave(() => { setView('list'); setError(null); })}>
    {canCreate && view === 'list' && <div className="shrink-0 border-b px-4 py-2">
      <button type="button" onClick={start} disabled={busy} className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50">Registrar histórico</button>
    </div>}
    <div data-tutorial="visits-list" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50">
    <div className={cn(view !== 'list' && 'space-y-4 p-4')}>
      {error && <div role="alert" className={cn('rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-700', view === 'list' && 'm-4')}>{error}</div>}
      {view === 'list' && <>
        <section className="border-b border-slate-200 bg-white px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700"><History className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Histórico declarado</p>
              <h3 className="mt-0.5 text-sm font-bold text-slate-950">Registros retroativos</h3>
              <p className="mt-0.5 text-xs text-slate-500">Visitas e roteiros lançados após a data em que aconteceram.</p>
            </div>
          </div>
        </section>
        <section data-tutorial="visits-filters" className="space-y-3 border-b border-slate-200 bg-slate-50 px-4 py-4">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Período do histórico</p><p className="mt-0.5 text-xs text-slate-600">Consulte registros lançados por data.</p></div>
          <div className="grid grid-cols-2 gap-3">
          <HistoricalPeriodDatePicker label="De" value={range.from} onChange={(from) => setRange((current) => ({ ...current, from }))} />
          <HistoricalPeriodDatePicker label="Até" value={range.to} onChange={(to) => setRange((current) => ({ ...current, to }))} align="end" />
        </div>
        <label className={labelClass}>Situação<SelectField aria-label="Situação" value={status} onValueChange={setStatus} options={[{ value: '', label: 'Todas' }, { value: 'REALIZADA', label: 'Realizada' }, { value: 'NAO_REALIZADA', label: 'Não realizada' }]} /></label>
        {!canCreate && <label className={labelClass}>Gerente comercial<SelectField aria-label="Gerente comercial" value={ownerCode} onValueChange={setOwnerCode} options={[{ value: '', label: 'Todos da minha estrutura' }, ...Array.from(new Map(owners.map((owner) => [owner.funcional, owner])).values()).map((owner) => ({ value: owner.funcional, label: owner.nome }))]} /></label>}
        </section>
        <section className="space-y-3 px-4 py-4">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-600">Histórico</p><h3 className="mt-0.5 text-sm font-bold text-slate-950">Registros lançados</h3></div>
        {listError && <div role="alert" className="space-y-2 rounded-lg bg-red-50 p-3 text-xs text-red-800"><p>{listError}</p><Button variant="outline" size="sm" onClick={() => setReload((value) => value + 1)}>Tentar novamente</Button></div>}
        {loadingList && <p role="status" className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Carregando histórico...</p>}
        {list && <>
          <div className="grid grid-cols-2 gap-2" aria-label="Indicadores retroativos do período filtrado">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-xl font-bold text-emerald-800">{list.metrics.completed}</p><p className="text-xs text-emerald-800">Realizadas</p></div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-xl font-bold text-amber-800">{list.metrics.notCompleted}</p><p className="text-xs text-amber-800">Não realizadas</p></div>
          </div>
          <p className="text-[11px] text-slate-500">{list.metrics.records} registro(s) no período · contagens conforme os filtros</p>
          <p className="text-[10px] text-slate-500">Os totais são exclusivos dos registros retroativos.</p>
          {list.items.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center"><History className="mx-auto h-7 w-7 text-slate-300" /><p className="mt-2 text-sm font-semibold text-slate-700">Nenhum registro neste período.</p><p className="mt-1 text-xs text-slate-500">Amplie o período para consultar datas mais antigas.</p></div>}
          {list.items.map((record) => <button key={record.id} type="button" disabled={busy} onClick={() => void openRecord(record.id)} className="group block w-full overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-colors hover:border-blue-300 focus-visible:outline-blue-500 disabled:opacity-50">
            <span className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3.5 py-2.5"><CalendarDays className="h-4 w-4 text-blue-600" aria-hidden /><span className="flex-1 text-xs font-bold text-slate-800">{dateLabel(record.date)}</span><span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">Registro retroativo</span></span>
            <span className="flex items-center gap-2 px-3.5 py-3.5"><span className="min-w-0 flex-1 space-y-1.5">
              <span className="block break-words text-[13px] font-bold text-slate-900">{record.name}</span>
              <span className="block break-words text-[11px] text-slate-500">{record.owner.name} · lançado em {timestamp(record.createdAt)}</span>
              <span className="block text-[11px] font-medium text-slate-600">{record.stopCount} parada(s)</span>
            </span><ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-blue-600" aria-hidden /></span>
          </button>)}
          {list.nextOffset !== null && <Button variant="outline" className="w-full" disabled={busy} onClick={() => void more()}>Carregar mais</Button>}
        </>}
        </section>
      </>}

      {view === 'form' && <form onSubmit={review} className="space-y-4">
        <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-600">Histórico declarado</p><h3 className="mt-0.5 text-sm font-bold text-slate-950">{editing ? 'Corrigir registro' : 'Registrar histórico'}</h3><p className="mt-1 text-xs text-slate-500">Informe o que aconteceu. Horários e produtos são opcionais.</p></div>
        <label className={labelClass}>Tipo de registro<SelectField aria-label="Tipo de registro" value={draft.type} onValueChange={(value) => setDraft((current) => ({ ...current, type: value as HistoricalDraft['type'] }))} options={[{ value: 'VISITA', label: 'Visita avulsa', disabled: draft.stops.length > 1 }, { value: 'ROTEIRO', label: 'Roteiro passado' }]} /></label>
        <div className="space-y-1.5">
          <HistoricalPeriodDatePicker label="Data da visita ou roteiro" value={draft.date}
            onChange={(date) => setDraft((current) => ({ ...current, date }))}
            maxDate={previousHistoricalDay()} shortcutLabel="Ir para ontem" />
          <p className="text-xs text-slate-500">Qualquer data anterior a hoje, no horário de Brasília.</p>
        </div>
        {draft.type === 'ROTEIRO' && <label className={labelClass}>Nome do roteiro<Input required maxLength={250} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Visitas da região central" /></label>}
        <section className="space-y-2 rounded-xl border bg-white p-3" aria-label="Selecionar lojas">
          <label className={labelClass}><span className="flex items-center gap-1"><Search className="h-3.5 w-3.5" />Buscar loja da minha carteira</span><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome ou código (mínimo 2 caracteres)" /></label>
          {searching && <p role="status" className="text-xs text-slate-500">Buscando lojas...</p>}
          {searchError && <p role="alert" className="text-xs text-red-700">{searchError}</p>}
          {!searching && !searchError && query.trim().length >= 2 && !stores.length && <p className="text-xs text-slate-500">Nenhuma loja encontrada na carteira atual.</p>}
          <div className="max-h-52 space-y-1 overflow-y-auto">{stores.map((store) => <button type="button" key={store.id} disabled={(draft.type === 'VISITA' && draft.stops.length > 0) || draft.stops.length >= 50} className="block w-full rounded-lg border border-slate-200 p-2 text-left text-xs hover:bg-blue-50 disabled:opacity-40" onClick={() => {
            setDraft((current) => ({ ...current, stops: [...current.stops, { storeKey: String(store.chaveLoja), storeName: store.nome, status: '', notes: '', reason: '', justification: '', startedAt: null, endedAt: null, commercialResult: null, products: [] }] }));
            setQuery('');
          }}><span className="block font-semibold">{store.nome}</span><span className="text-slate-500">{store.chaveLoja} · {store.nomeAg || store.codAg}</span></button>)}</div>
          <p className="text-[11px] text-slate-500">{draft.stops.length}/{draft.type === 'VISITA' ? 1 : 50} parada(s) selecionada(s)</p>
        </section>
        {draft.stops.map((stop, index) => <section key={`${index}-${stop.storeKey}`} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3" aria-label={`Parada ${index + 1}`}>
          <div className="flex items-start gap-2"><h4 className="min-w-0 flex-1 break-words text-sm font-semibold">{index + 1}. {stop.storeName}</h4><div className="flex shrink-0">
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={index === 0} aria-label={`Subir parada ${index + 1}`} onClick={() => moveStop(index, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={index === draft.stops.length - 1} aria-label={`Descer parada ${index + 1}`} onClick={() => moveStop(index, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-red-600" aria-label={`Remover parada ${index + 1}`} onClick={() => setDraft((current) => ({ ...current, stops: current.stops.filter((_, position) => position !== index) }))}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div></div>
          <label className={labelClass}>A visita foi realizada?<SelectField required aria-label="A visita foi realizada?" value={stop.status} onValueChange={(value) => updateStop(index, { status: value as HistoricalStop['status'], reason: null, justification: null, notes: '', startedAt: null, endedAt: null, products: [], commercialResult: null })} options={[{ value: '', label: 'Selecione' }, { value: 'REALIZADA', label: 'Sim, realizada' }, { value: 'NAO_REALIZADA', label: 'Não realizada' }]} /></label>
          {stop.status === 'REALIZADA' && <>
            <label className={labelClass}>Relato da visita<Textarea required maxLength={2000} value={stop.notes ?? ''} onChange={(event) => updateStop(index, { notes: event.target.value })} placeholder="Descreva brevemente o que aconteceu." /></label>
            <details className="rounded-lg bg-slate-50 p-3"><summary className="cursor-pointer text-xs font-semibold text-blue-700">Horários, produtos e resultado (opcional)</summary><div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2"><label className={labelClass}>Início<Input type="time" value={stop.startedAt ?? ''} onChange={(event) => updateStop(index, { startedAt: event.target.value || null })} /></label><label className={labelClass}>Término<Input type="time" value={stop.endedAt ?? ''} onChange={(event) => updateStop(index, { endedAt: event.target.value || null })} /></label></div>
              <fieldset className="space-y-2"><legend className="mb-2 text-xs font-medium">Produtos abordados</legend>{historicalProducts.map(([code, label]) => <label key={code} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={stop.products.includes(code)} onChange={(event) => updateStop(index, { products: event.target.checked ? [...stop.products, code] : stop.products.filter((value) => value !== code) })} />{label}</label>)}</fieldset>
              <label className={labelClass}>Resultado declarado<SelectField aria-label="Resultado declarado" value={stop.commercialResult ?? ''} onValueChange={(value) => updateStop(index, { commercialResult: value || null })} options={[{ value: '', label: 'Não informado' }, ...historicalResults.map(([value, label]) => ({ value, label }))]} /></label>
            </div></details>
          </>}
          {stop.status === 'NAO_REALIZADA' && <>
            <label className={labelClass}>Motivo<SelectField required aria-label="Motivo" value={stop.reason ?? ''} onValueChange={(value) => updateStop(index, { reason: value })} options={[{ value: '', label: 'Selecione' }, ...historicalReasons.map(([value, label]) => ({ value, label }))]} /></label>
            {stop.reason === 'OUTRO' && <label className={labelClass}>Explique o motivo<Textarea required maxLength={1000} value={stop.justification ?? ''} onChange={(event) => updateStop(index, { justification: event.target.value })} /></label>}
          </>}
        </section>)}
        {issues.length > 0 && <ul role="alert" className="list-inside list-disc space-y-1 rounded-lg bg-red-50 p-3 text-xs text-red-800">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
        <div className="sticky -bottom-4 z-10 -mx-4 border-t border-blue-100 bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]"><Button type="submit" className="h-11 w-full">Revisar registro</Button></div>
      </form>}

      {view === 'review' && <>
        <h3 className="text-sm font-bold text-slate-950">Revise antes de salvar</h3>
        <p className="break-words text-sm font-medium">{draft.type === 'VISITA' ? 'Visita avulsa' : draft.name}</p>
        <p className="text-xs text-slate-600">Data: {dateLabel(draft.date)} · Responsável: {user?.nome}</p>
        {draft.stops.map((stop, index) => <StopSummary key={index} stop={stop} index={index} />)}
        <p className="text-xs leading-relaxed text-slate-500">O lançamento será identificado como retroativo, com a data de registro de agora. Os dados descrevem seu relato e não geram check-in.</p>
        {duplicates.length > 0 && <section className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3" aria-label="Possíveis duplicidades"><h4 className="text-sm font-semibold text-amber-900">Confira possíveis duplicidades</h4>{duplicates.map((duplicate, index) => <div key={index} className="text-xs"><p>{duplicate.name} · Loja {duplicate.storeKey}</p>{duplicate.id ? <button type="button" onClick={() => void showDuplicate(duplicate)} className="py-2 font-semibold text-blue-700 underline">Ver registro encontrado</button> : <p className="text-amber-800">Loja repetida neste lançamento.</p>}</div>)}<p className="text-xs text-amber-900">Confirme abaixo somente se estas forem visitas diferentes.</p></section>}
        {conflict && editing && <Button variant="outline" className="w-full" onClick={() => leave(() => void openRecord(editing.id))}>Reabrir versão atual</Button>}
        <div className="sticky -bottom-4 z-10 -mx-4 flex flex-wrap gap-2 border-t border-blue-100 bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]"><Button variant="outline" disabled={busy} onClick={() => { setView('form'); setError(null); setDuplicates([]); }}>Voltar e ajustar</Button><Button disabled={busy || conflict} className="h-auto min-h-10 min-w-0 flex-1 whitespace-normal" onClick={() => void save(duplicates.length > 0)}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4 shrink-0" />}{duplicates.length ? 'São visitas diferentes: salvar' : 'Salvar registro'}</Button></div>
      </>}

      {view === 'detail' && selected && <>
        <span className="inline-flex rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-800">Registro retroativo</span>
        <h3 className="break-words text-sm font-bold text-slate-950">{selected.name}</h3>
        <dl className="space-y-2 rounded-xl border bg-white p-3 text-xs">
          <div><dt className="text-slate-500">Data da visita / roteiro</dt><dd className="font-semibold">{dateLabel(selected.date)}</dd></div>
          <div><dt className="text-slate-500">Responsável e autor</dt><dd>{selected.owner.name} · {selected.owner.code}</dd></div>
          <div><dt className="text-slate-500">Data do lançamento (Brasília)</dt><dd>{timestamp(selected.createdAt)}</dd></div>
          <div><dt className="text-slate-500">Última alteração · versão {selected.version}</dt><dd>{timestamp(selected.updatedAt)}</dd></div>
        </dl>
        {selected.stops.map((stop, index) => <StopSummary key={index} stop={stop} index={index} />)}
        {canCreate && Number(user?.funcional) === Number(selected.owner.code) && <Button variant="outline" className="w-full" onClick={() => {
          setDraft(recordToDraft(selected)); setEditing({ id: selected.id, version: selected.version });
          setIssues([]); setDuplicates([]); setConflict(false); setError(null); setQuery(''); setView('form');
        }}><Pencil className="mr-2 h-4 w-4" />Corrigir registro</Button>}
        <details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer text-sm font-semibold">Histórico de alterações</summary>
          {!selected.audit && <Button variant="ghost" className="mt-2" disabled={busy} onClick={() => void openRecord(selected.id)}>Carregar versões</Button>}
          {selected.audit?.map((entry) => <details key={entry.version} className="mt-3 border-t pt-3"><summary className="cursor-pointer text-xs">Versão {entry.version} · {timestamp(entry.at)} · {entry.authorCode}</summary><p className="my-2 break-words text-xs">{entry.record.name} · {dateLabel(entry.record.date)}</p><div className="space-y-2">{entry.record.stops.map((stop, index) => <StopSummary key={index} stop={stop} index={index} />)}</div></details>)}
        </details>
        <div className="sticky -bottom-4 z-10 -mx-4 border-t border-blue-100 bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]"><Button variant="secondary" className="w-full" onClick={() => { setView('list'); setError(null); }}>Voltar para os registros</Button></div>
      </>}
    </div>
    </div>
    <Dialog open={preview !== null} onOpenChange={(open) => { if (!open) { previewEpoch.current += 1; setPreview(null); } }}><DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle>{preview?.title}</DialogTitle><DialogDescription>Registro já existente. Seu lançamento em edição permanece aberto.</DialogDescription></DialogHeader>
      {preview?.error && <p role="alert" className="text-sm text-red-700">{preview.error}</p>}
      {preview && !preview.record && !preview.route && !preview.error && <p role="status">Carregando...</p>}
      {preview?.record && <><p className="text-sm">Registro retroativo · {dateLabel(preview.record.date)} · {preview.record.owner.name}</p>{preview.record.stops.map((stop, index) => <StopSummary key={index} stop={stop} index={index} />)}</>}
      {preview?.route && <><p className="text-sm">Roteiro operacional · {preview.route.data}</p>{preview.route.stops.map((stop) => <div key={stop.id} className="rounded-lg border p-3 text-sm"><p className="font-semibold">{stop.ordem}. {stop.nome}</p><p>{stop.status.replace(/_/g, ' ')}</p></div>)}</>}
    </DialogContent></Dialog>
    <AlertDialog open={leaveAction !== null} onOpenChange={(open) => { if (!open) setLeaveAction(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Descartar alterações não salvas?</AlertDialogTitle><AlertDialogDescription>Os dados deste formulário ainda não foram gravados. Você pode continuar preenchendo ou sair sem salvar.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Continuar preenchendo</AlertDialogCancel><AlertDialogAction onClick={() => { leaveAction?.(); setLeaveAction(null); }}>Descartar e sair</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </VisitsPanelShell>;
}
