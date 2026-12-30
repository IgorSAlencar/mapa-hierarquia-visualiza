import { Building2, ChartColumn, ChevronDown, CircleHelp, MapPin, Store, Users } from 'lucide-react';
import { TerritoryCoverageBar } from '@/components/TerritoryCoverageControl';
import { coverageColors, type TerritoryData } from '@/lib/territoryApi';

const format = (count: number) => count.toLocaleString('pt-BR');

export default function TerritoryOverview({ data }: { data: TerritoryData }) {
  const { available, summary, coverageSummary } = data;
  const metrics = [
    [Store, 'Lojas ativas', available ? summary.storeCount : null],
    [MapPin, 'Municípios atendidos', available ? summary.municipalityCount : null],
    [Building2, 'Agências vinculadas', summary.agencyCount],
    [Users, 'Gerentes comerciais', summary.managerCount],
  ] as const;
  const counts = available && coverageSummary && {
    active: coverageSummary.active,
    history: coverageSummary.history,
    neighbor: coverageSummary.boundary + coverageSummary.island,
  };

  return <section aria-label="Visão geral" className="mx-3 mt-4 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm sm:mx-4">
    <h3 className="flex items-center gap-2 border-b border-slate-100 py-3 text-[13px] font-semibold text-slate-950">
      <ChartColumn size={16} className="text-[#ad1032]" />Visão geral
    </h3>
    <dl className="grid grid-cols-2 gap-y-3 py-3.5">
      {metrics.map(([Icon, label, value]) => <div key={label} className="min-w-0 pr-2 even:border-l even:border-slate-100 even:pl-3 even:pr-0 sm:even:pl-4">
        <dt className="flex items-center gap-1.5 text-[11px] font-medium leading-4 text-slate-600">
          <Icon aria-hidden size={13} className="shrink-0 text-slate-500" />{label}
        </dt>
        <dd className="mt-0.5 text-[17px] font-semibold leading-6 tracking-tight text-slate-950 tabular-nums">
          {value == null ? '—' : format(value)}
        </dd>
      </div>)}
    </dl>
    {counts && <div className="border-t border-slate-100 py-3.5">
      <h4 className="mb-2 flex items-baseline justify-between gap-2 text-xs font-semibold text-slate-800">
        Municípios na mancha
        <span className="text-sm tabular-nums text-slate-950">{format(counts.active + counts.history + counts.neighbor)}</span>
      </h4>
      <TerritoryCoverageBar counts={counts} />
      <dl className="mt-2.5 grid grid-cols-3 gap-2">
        {([['active', 'Lojas ativas'], ['history', 'Histórico'], ['neighbor', 'Vizinhança']] as const).map(([key, label]) =>
          <div key={key}>
            <dt className="flex items-center gap-1.5 text-[11px] text-slate-600">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: coverageColors[key] }} />{label}
            </dt>
            <dd className="mt-0.5 pl-3.5 text-[13px] font-semibold tabular-nums text-slate-900">{format(counts[key])}</dd>
          </div>)}
      </dl>
    </div>}
    <details className="group border-t border-slate-100">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-3 text-[11px] font-medium text-slate-600 hover:text-slate-900">
        <CircleHelp size={14} />Como são calculados os totais?<ChevronDown size={14} className="ml-auto group-open:rotate-180" />
      </summary>
      <div className="space-y-2 pb-4 text-xs leading-5 text-slate-600">
        <p>Os totais seguem os filtros de hierarquia. Cada loja ativa Tradicional ou Ilha conta uma vez{data.preview2027 ? ', conforme a agência vinculada na prévia de 2027' : ''}. Entram também as agências sem lojas ativas.</p>
        <p>Municípios atendidos têm lojas ativas. A mancha inclui também municípios atribuídos pelo histórico da carteira ou estimados pela maior divisa com um vizinho já classificado.</p>
      </div>
    </details>
  </section>;
}
