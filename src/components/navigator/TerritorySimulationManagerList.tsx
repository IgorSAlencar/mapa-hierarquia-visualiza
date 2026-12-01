import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Building2, Check, ChevronLeft, ChevronRight, Compass, Layers3, MapPin, Minus, Search, Store, UserMinus } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { filterSimulationManagers, simulationManagerListRows, type SimulationManagerSort, type SimulationSeatStatus } from '@/lib/territorySimulationManagerList';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { cn } from '@/lib/utils';

interface Props {
  input: SimulationData; result: SimulationResult; selected: number[]; focusedKey?: number;
  onSelect: (key: number) => void; onSelectedChange: (keys: number[]) => void; onMinimize: () => void;
  error?: string | null; onRetry: () => void;
  hidden?: boolean;
}
const statusLabels = { maintained: 'Sede mantida', changed: 'Sede trocada', absorbed: 'Absorvida' };
const statusColors = { maintained: 'bg-emerald-50 text-emerald-800 ring-emerald-100', changed: 'bg-amber-50 text-amber-800 ring-amber-100', absorbed: 'bg-slate-100 text-slate-600 ring-slate-200' };
const number = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function ListMetric({ icon, label, current, proposed }: { icon: ReactNode; label: string; current: number | null; proposed: number | null }) {
  return <span className="min-w-0">
    <span className="flex items-center gap-1 text-[10px] font-medium leading-4 text-slate-500">{icon}{label}</span>
    <span className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 tabular-nums">
      <span className="text-[11px] leading-4 text-slate-500 max-[360px]:text-[10px]">{current == null ? '—' : number(current)}</span><ArrowRight size={10} className="shrink-0 text-slate-300" aria-hidden="true" />
      <strong className="text-[12px] font-semibold leading-4 text-slate-900 max-[360px]:text-[11px]">{proposed == null ? '—' : number(proposed)}</strong>
    </span>
  </span>;
}

export default function TerritorySimulationManagerList({ input, result, selected, focusedKey, onSelect, onSelectedChange, onMinimize, error, onRetry, hidden = false }: Props) {
  const [search, setSearch] = useState(''), [status, setStatus] = useState<SimulationSeatStatus | 'all'>('all');
  const [sort, setSort] = useState<SimulationManagerSort>('name'), [page, setPage] = useState(1);
  const rows = useMemo(() => simulationManagerListRows(input, result), [input, result]);
  const filtered = useMemo(() => filterSimulationManagers(rows, search, status, sort), [rows, search, status, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / 25)), currentPage = Math.min(page, pages);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  return <aside aria-label="Território de Atuação" hidden={hidden} data-territory-sidebar className={cn('pointer-events-auto absolute inset-y-0 left-0 z-30 w-[min(94vw,410px)] flex-col overflow-hidden border-r border-slate-200 bg-white font-sans antialiased shadow-2xl shadow-slate-950/20', hidden ? 'hidden' : 'flex')}>
    <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-4"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#CC092F] text-white"><Layers3 size={18} /></span><div className="min-w-0 flex-1"><h2 className="text-[15px] font-semibold leading-5 tracking-tight text-slate-900">Gerências da simulação</h2><p className="mt-0.5 text-[11px] leading-4 text-slate-500">Selecione uma linha para focar no mapa</p></div><button type="button" aria-label="Minimizar território" onClick={onMinimize} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><Minus size={16} /></button></header>
    {error && <div role="alert" className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-[10px] text-amber-800"><p>{error}</p><button type="button" onClick={onRetry} className="mt-1 font-medium underline">Tentar novamente</button></div>}
    <div className="shrink-0 space-y-2.5 border-b border-slate-200 bg-slate-50/70 px-4 pb-2.5 pt-3">
      <label className="relative block"><Search className="absolute left-3 top-3 text-slate-400" size={16} /><input aria-label="Buscar gerência na prévia" placeholder="Buscar gerência ou responsável…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-2 text-xs outline-none focus:border-[#CC092F] focus:ring-2 focus:ring-red-50" /></label>
      <div className="grid grid-cols-2 gap-2"><div className="min-w-0"><span className="mb-1 block text-[10px] font-medium text-slate-500">Situação da sede</span><SelectField aria-label="Filtrar situação da sede" value={status} onValueChange={value => { setStatus(value as typeof status); setPage(1); }} className="h-9 bg-white text-[11px]" options={[{ value: 'all', label: 'Todas as sedes' }, { value: 'maintained', label: 'Sede mantida' }, { value: 'changed', label: 'Sede trocada' }, { value: 'absorbed', label: 'Absorvida' }]} /></div>
        <div className="min-w-0"><span className="mb-1 block text-[10px] font-medium text-slate-500">Ordenar por</span><SelectField aria-label="Ordenar gerências na prévia" value={sort} onValueChange={value => { setSort(value as SimulationManagerSort); setPage(1); }} className="h-9 bg-white text-[11px]" options={[{ value: 'name', label: 'Nome A–Z' }, { value: 'stores', label: 'Mais lojas na proposta' }, { value: 'agencies', label: 'Mais agências na proposta' }, { value: 'distance', label: 'Maior redução de km' }, { value: 'credit', label: 'Maior crédito na proposta' }, { value: 'moves', label: 'Mais movimentações' }]} /></div></div>
      <div className="space-y-1 text-[10px]"><span className="text-slate-500"><b className="font-semibold text-slate-700">{filtered.length}</b> de {rows.length} gerências · {selected.length} no mapa</span>
        <div role="group" aria-label="Seleção das gerências no mapa" className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0"><button type="button" disabled={!filtered.length} onClick={() => onSelectedChange(filtered.map(row => row.manager.key))} className="rounded px-1 py-1.5 font-semibold text-[#900F15] hover:bg-red-50 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">Exibir filtradas no mapa</button>
          <button type="button" disabled={!selected.length} onClick={() => onSelectedChange([])} className="rounded px-1 py-1.5 font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">Desmarcar todas</button></div>
      </div>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]"><ul aria-label="Lista de gerências da simulação" className="divide-y divide-slate-100">{filtered.slice((currentPage - 1) * 25, currentPage * 25).map(row => {
      const focused = focusedKey === row.manager.key && selectedSet.has(row.manager.key);
      const StatusIcon = row.status === 'changed' ? MapPin : row.status === 'absorbed' ? UserMinus : Check;
      return <li key={row.manager.key} className={cn('relative flex gap-2.5 px-4 py-3 transition-colors', focused ? 'bg-red-50/50 before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:rounded-r before:bg-[#CC092F]' : 'hover:bg-slate-50')}>
        <button type="button" aria-label={`${focused ? 'Desselecionar' : 'Selecionar'} ${row.manager.name} no mapa`} aria-pressed={focused} onClick={() => onSelect(row.manager.key)} className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">
          <span className="flex items-start justify-between gap-2"><strong title={row.manager.name} className="line-clamp-2 min-w-0 break-words text-[12px] font-semibold leading-4 tracking-tight text-slate-900">{row.manager.name}</strong><span data-seat-status={row.status} className={cn('inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-medium leading-4 ring-1 ring-inset', statusColors[row.status])}><StatusIcon size={10} aria-hidden="true" />{statusLabels[row.status]}</span></span>
          <span className="mt-0.5 flex items-center justify-between gap-2"><span className="truncate text-[11px] leading-4 text-slate-500" title={row.manager.person}>{row.manager.person || 'Responsável não informado'}</span>
            {row.received + row.ceded > 0 && <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-500" title={`${row.received} agências recebidas · ${row.ceded} cedidas`}><span className="flex items-center gap-0.5"><ArrowDownLeft size={11} aria-hidden="true" />{row.received}</span><span className="flex items-center gap-0.5"><ArrowUpRight size={11} aria-hidden="true" />{row.ceded}</span></span>}
          </span>
          <span className="mt-2 grid grid-cols-[1fr_.9fr_1.25fr] gap-2">
            <ListMetric icon={<Store size={11} aria-hidden="true" />} label="Lojas" current={row.before.stores} proposed={row.after.stores} />
            <ListMetric icon={<Building2 size={11} aria-hidden="true" />} label="Agências" current={row.before.agencies} proposed={row.after.agencies} />
            <ListMetric icon={<Compass size={11} aria-hidden="true" />} label="Km médio" current={row.before.averageKm} proposed={row.after.averageKm} />
          </span>
        </button>
        <input type="checkbox" aria-label={`Exibir ${row.manager.name} no mapa`} checked={selectedSet.has(row.manager.key)} onChange={event => onSelectedChange(event.target.checked ? [...selected, row.manager.key] : selected.filter(key => key !== row.manager.key))} className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#CC092F]" />
      </li>;
    })}</ul>{!filtered.length && <p className="px-4 py-8 text-center text-xs text-slate-500">Nenhuma gerência neste filtro.</p>}</div>
    <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-4 py-2 text-[10px] text-slate-500"><span className="flex items-center gap-1.5">Atual <ArrowRight size={11} aria-hidden="true" /><b className="font-semibold text-slate-700">Proposta</b></span><div className="flex items-center gap-2"><button type="button" aria-label="Página anterior de gerências" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"><ChevronLeft size={15} /></button><span>{currentPage} de {pages}</span><button type="button" aria-label="Próxima página de gerências" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={15} /></button></div></footer>
  </aside>;
}
