import { useState } from 'react';
import { Check, ChevronUp } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { TerritoryMapState } from '@/lib/territoryApi';

export default function TerritoryRegionLegend({ legend, clearFocus }: {
  legend: NonNullable<TerritoryMapState['legend']>;
  clearFocus: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { groups, activeKeys, onChange } = legend;
  const selected = new Set(activeKeys);
  const single = activeKeys.length === 1 ? groups.find(group => group.key === activeKeys[0]) : undefined;
  function choose(key: number | null, additive = false) {
    clearFocus();
    if (key === null) return onChange([]);
    if (!additive) return onChange(single?.key === key ? [] : [key]);
    onChange(selected.has(key) ? activeKeys.filter(active => active !== key) : [...activeKeys, key]);
  }
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" className="group flex min-h-10 max-w-[min(240px,48vw)] items-center gap-2 rounded-2xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200 data-[state=open]:bg-red-50">
        {single && <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: single.color }} />}
        <span className="min-w-0 whitespace-normal break-words">Legenda {single ? `· ${single.name}` : activeKeys.length ? `· ${activeKeys.length} regiões` : `(${groups.length})`}</span>
        <ChevronUp size={14} className="shrink-0 group-data-[state=open]:rotate-180" />
      </button>
    </PopoverTrigger>
    <PopoverContent data-territory-region-legend side="top" align="end" collisionPadding={12} sideOffset={14} aria-label="Legenda de cores"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } }}
      className="w-[min(300px,calc(100vw-40px))] !animate-none overflow-clip rounded-xl bg-white p-0 text-slate-700 shadow-lg">
      <div className="flex items-center justify-between border-b bg-slate-50 px-3 py-2 text-xs font-semibold">
        <span>Regiões</span>
        <button type="button" disabled={!activeKeys.length} onClick={() => choose(null)} className="text-[#900F15] hover:underline disabled:text-slate-400">Mostrar todas</button>
      </div>
      <p className="border-b px-3 py-2 text-[11px] text-slate-600"><strong>Shift + clique</strong> para adicionar ou remover regiões.</p>
      <ul tabIndex={0} aria-label="Grupos no mapa" className="max-h-[min(32vh,calc(var(--radix-popover-content-available-height)-76px))] select-none divide-y overflow-y-auto overscroll-contain text-xs outline-none">
        {groups.map(group => <li key={group.key}>
          <button type="button" aria-pressed={selected.has(group.key)} onClick={event => choose(group.key, event.shiftKey)}
            className="flex min-h-9 w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 aria-pressed:bg-red-50 aria-pressed:font-semibold aria-pressed:text-[#900F15]">
            <span className="w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: group.color }} />
            <span className="min-w-0 flex-1 break-words">{group.name}</span>
            {selected.has(group.key) && <Check aria-hidden="true" className="h-4 w-4 shrink-0" />}
            <span className="font-semibold tabular-nums">{group.managerKeys.length}<span className="sr-only">{group.managerKeys.length === 1 ? ' gerente' : ' gerentes'}</span></span>
          </button>
        </li>)}
      </ul>
    </PopoverContent>
  </Popover>;
}
