import { Check, ChevronDown, CircleHelp, Layers3, Loader2 } from 'lucide-react';
import { coverageColors, type CoverageLayers, type CoverageMethod } from '@/lib/territoryApi';
import { cn } from '@/lib/utils';

const rows = [
  ['active', 'Lojas ativas', 'A supervisão com mais lojas ativas no mês fica com o município.'],
  ['history', 'Histórico da carteira', 'Sem lojas ativas vinculadas, vale o histórico da carteira, inclusive lojas encerradas ou bloqueadas.'],
  ['neighbor', 'Vizinhança', 'Sem ativas nem histórico válido, o município recebe a região do vizinho já definido com quem divide a maior fronteira. É uma estimativa.'],
] as const;

const format = (value: number) => value.toLocaleString('pt-BR');
const all = rows.map(([method]) => method);

export function TerritoryCoverageBar({ counts, methods = all }: {
  counts: Record<CoverageMethod, number>;
  methods?: CoverageMethod[];
}) {
  return <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
    {rows.map(([key]) => counts[key] > 0 && <span key={key} style={{ flex: counts[key], backgroundColor: methods.includes(key) ? coverageColors[key] : '#e2e8f0' }} />)}
  </div>;
}

export function TerritoryCoverageControl({ name, layers, methods, onChange, error, retry }: {
  name?: string;
  layers?: CoverageLayers;
  methods: CoverageMethod[] | null;
  onChange: (next: CoverageMethod[] | null) => void;
  error: boolean;
  retry: () => void;
}) {
  const counts = { active: 0, history: 0, neighbor: 0 };
  let total = 0, islands = 0;
  for (const { properties } of layers?.features ?? []) {
    counts[properties.method] = properties.count;
    total += properties.count;
    islands += properties.islands;
  }
  const visible = methods?.reduce((sum, method) => sum + counts[method], 0) ?? 0;
  const activeOnly = methods?.length === 1 && methods[0] === 'active';
  return <section aria-label="Camadas da mancha" className={cn('bg-white text-slate-900',
    name && 'max-h-[min(54dvh,460px)] overflow-y-auto overscroll-contain')}>
    <button type="button" aria-expanded={!!methods} aria-label={methods ? 'Fechar camadas da mancha' : 'Camadas da mancha'}
      onClick={() => onChange(methods ? null : all)}
      className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left text-sm font-semibold hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-700">
      <Layers3 size={18} className="shrink-0 text-[#ad1032]" />
      <span className="flex-1">Camadas da mancha</span>
      <ChevronDown size={17} className={cn('text-slate-500 transition-transform', methods && 'rotate-180')} />
    </button>
    {methods && <div className="px-4 pb-4">
      {name && <p className="mb-3 break-words text-sm font-semibold">{name}</p>}
      {error ? <p role="alert" className="text-sm text-red-800">Não foi possível carregar as camadas. <button type="button" onClick={retry} className="underline">Tentar novamente</button></p>
        : !layers ? <p role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" />Carregando camadas…</p>
        : <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <div role="status" className="text-xs font-medium text-slate-500">
              <span className="block text-[23px] font-semibold leading-7 tracking-tight text-slate-950 tabular-nums">
                {format(visible)} <span className="text-sm font-medium tracking-normal text-slate-500">de {format(total)}</span>
              </span>
              {visible === 1 ? 'município visível' : 'municípios visíveis'}
            </div>
            <div role="group" aria-label="Atalhos das camadas" className="flex rounded-lg bg-slate-100 p-1">
              {(['Todas', 'Só ativas'] as const).map(label => <button key={label} type="button"
                aria-pressed={label === 'Todas' ? visible === total : activeOnly && visible !== total}
                onClick={() => onChange(label === 'Todas' ? all : ['active'])}
                className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-[#990f30] aria-pressed:shadow-sm">{label}</button>)}
            </div>
          </div>
          <div className="mb-2 mt-4"><TerritoryCoverageBar counts={counts} methods={methods} /></div>
          <div className="divide-y divide-slate-100">
            {rows.map(([key, label]) => {
              const checked = counts[key] > 0 && methods.includes(key);
              return <label key={key} className={cn('relative flex items-center gap-3 py-3', counts[key] ? 'cursor-pointer' : 'opacity-50')}>
                <input type="checkbox" aria-label={label} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" checked={checked} disabled={!counts[key]}
                  onChange={event => onChange(event.target.checked ? [...methods, key] : methods.filter(value => value !== key))} />
                <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-2 text-white peer-focus-visible:ring-2 peer-focus-visible:ring-slate-600 peer-focus-visible:ring-offset-2"
                  style={{ borderColor: coverageColors[key], backgroundColor: checked ? coverageColors[key] : undefined }}>
                  {checked && <Check size={14} strokeWidth={3} />}
                </span>
                <span className={cn('min-w-0 flex-1 text-[13px] font-medium', !checked && 'text-slate-500')}>{label}</span>
                <strong className="text-sm font-semibold tabular-nums">{format(counts[key])}</strong>
                <span className="w-12 text-right text-xs tabular-nums text-slate-500">
                  {(counts[key] / total).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })}
                </span>
              </label>;
            })}
          </div>
          {visible < total && <p className="mb-3 flex items-center gap-2 text-xs leading-5 text-slate-600">
            <span className="w-5 shrink-0 border-t-2 border-dashed border-slate-600" />O tracejado indica o limite da mancha completa.
          </p>}
          <details className="group border-t border-slate-100 pt-3">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900">
              <CircleHelp size={15} />Como funciona?<ChevronDown size={14} className="ml-auto group-open:rotate-180" />
            </summary>
            <div className="mt-3 space-y-2 text-xs leading-5 text-slate-600">
              <p>Os percentuais consideram o número de municípios da mancha. Cada município conta uma vez, mesmo quando há lojas de várias supervisões.</p>
              {rows.map(([key, label, description]) => <p key={key}><strong style={{ color: coverageColors[key] }}>{label}</strong> · {description}</p>)}
              {islands > 0 && <p>Sem divisa terrestre, vale o município mais próximo da mesma UF ({format(islands)}).</p>}
            </div>
          </details>
        </>}
    </div>}
  </section>;
}
