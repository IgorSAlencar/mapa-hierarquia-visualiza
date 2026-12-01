import { ArrowDownLeft, ArrowUpRight, Car, Loader2, X } from 'lucide-react';
import type { SimulationMapManagerSummary } from '@/lib/territorySimulationManagement';

type Kind = 'number' | 'currency' | 'km';
const format = (value: number | null, kind: Kind) => value == null ? '—' : kind === 'currency'
  ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 })
  : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${kind === 'km' ? ' km' : ''}`;

export default function TerritorySimulationMapFocusCard({ summary, onClear, seatDistanceKm, seatDistanceLoading, seatDistanceFailed, onRetrySeatDistance }: {
  summary: SimulationMapManagerSummary; onClear: () => void; seatDistanceKm: number | null; seatDistanceLoading: boolean;
  seatDistanceFailed: boolean; onRetrySeatDistance: () => void;
}) {
  const { manager, before, after } = summary;
  const indicators: { key: keyof typeof before; label: string; kind: Kind }[] = [
    { key: 'agencies', label: 'Agências', kind: 'number' }, { key: 'stores', label: 'Lojas ativas', kind: 'number' },
    { key: 'averageKm', label: 'Distância média', kind: 'km' }, { key: 'maximumKm', label: 'Distância máxima', kind: 'km' },
    ...(summary.productionAvailable ? [
      { key: 'credit' as const, label: 'Crédito', kind: 'currency' as const }, { key: 'business' as const, label: 'Trx. negócios', kind: 'number' as const },
      { key: 'accounting' as const, label: 'Trx. contábeis', kind: 'number' as const },
      ...(before.breakEven != null ? [{ key: 'breakEven' as const, label: 'Ativos no equilíbrio', kind: 'number' as const }] : []),
    ] : []),
  ];
  return <section aria-label="Gerência em foco no mapa" tabIndex={0} onWheel={event => event.stopPropagation()}
    className="min-h-0 max-h-[50dvh] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white text-[10px] text-slate-600 shadow-lg shadow-slate-900/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F] [scrollbar-width:thin]">
    <header className="flex items-start gap-2 px-3 pb-2 pt-3">
      <div className="min-w-0 flex-1"><p className="text-[9px] font-semibold uppercase tracking-wider text-[#900F15]">Gerência em foco</p>
        <h4 className="mt-1 break-words text-xs font-bold leading-4 text-slate-900">{manager.name}</h4><p className="mt-0.5 break-words text-[10px] leading-4">{manager.person || 'Responsável não informado'}</p></div>
      <button type="button" onClick={onClear} aria-label="Limpar foco da gerência" className="-mr-1 shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]"><X size={13} /></button>
    </header>
    {summary.absorbed && <p className="mx-3 mb-2 rounded bg-amber-50 px-2 py-1 text-[9px] text-amber-800">Gerência absorvida na proposta.</p>}
    <div className="mx-3 mb-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px]"><span className="flex items-center gap-1"><ArrowDownLeft size={11} />{summary.received} {summary.received === 1 ? 'recebida' : 'recebidas'}</span><span className="flex items-center gap-1"><ArrowUpRight size={11} />{summary.ceded} {summary.ceded === 1 ? 'cedida' : 'cedidas'}</span></div>
    {summary.seatChanged && !summary.absorbed && <div role="group" aria-label="Distância da troca de sede" className="mx-3 mb-2 rounded-lg border border-violet-100 bg-violet-50 px-2.5 py-2 text-violet-900">
      <p className="flex items-center gap-1.5 text-[10px] font-medium"><Car size={13} aria-hidden="true" />Troca de sede</p>
      <div role="status" className="mt-1">
        {seatDistanceLoading ? <span className="flex items-center gap-1 text-[9px]"><span className="inline-flex animate-spin"><Loader2 size={11} /></span>Calculando trajeto de carro…</span>
          : seatDistanceKm != null ? <strong className="text-sm tabular-nums">{seatDistanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</strong>
            : <span className="text-[10px]">Distância indisponível</span>}
      </div>
      <p className="mt-0.5 text-[9px] text-violet-700">Sede atual → proposta · de carro</p>
      {!seatDistanceLoading && seatDistanceFailed && <button type="button" onClick={onRetrySeatDistance} className="mt-1 rounded text-[9px] font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">Tentar calcular distância</button>}
    </div>}
    <table aria-label={`Antes e depois de ${manager.name}`} className="w-full table-fixed border-collapse tabular-nums">
      <thead className="sticky top-0 z-10 border-y border-slate-100 bg-slate-50 text-[9px]"><tr><th scope="col" className="w-[42%] py-1.5 pl-3 text-left font-medium">Indicador</th><th scope="col" className="py-1.5 text-right font-medium">Atual</th><th scope="col" className="py-1.5 pr-3 text-right font-semibold text-[#900F15]">Proposta</th></tr></thead>
      <tbody>{indicators.map(({ key, label, kind }) => {
        const current = before[key] as number | null, proposed = after[key] as number | null;
        const delta = current == null || proposed == null ? null : proposed - current;
        const good = summary.thresholds[key] != null;
        return <tr key={key} className="border-b border-slate-100 last:border-0">
          <th scope="row" className="py-2 pl-3 pr-1 text-left text-[10px] font-medium leading-4 text-slate-600">{label}{good && <small className="mt-1 block text-[8px] font-normal text-slate-400">Lojas boas</small>}</th>
          <td className="py-2 text-right align-top text-[10px] text-slate-500"><span title={current == null ? 'Sem dados' : current.toLocaleString('pt-BR')}>{format(current, kind)}</span>{good && <small className="mt-1 block text-[8px] text-slate-400">{before.good[key]}</small>}</td>
          <td className="py-2 pl-1 pr-3 text-right align-top text-[10px] font-semibold text-slate-900" title={delta == null ? 'Sem distância calculada' : `Variação: ${delta > 0 ? '+' : ''}${format(delta, kind)}`}><span title={proposed == null ? 'Sem dados' : proposed.toLocaleString('pt-BR')}>{format(proposed, kind)}</span>{good && <small className="mt-1 block text-[8px] font-normal text-slate-500">{after.good[key]}</small>}</td>
        </tr>;
      })}</tbody>
    </table>
    <div className="space-y-1 border-t border-slate-100 px-3 py-2 text-[9px] leading-4"><p><span className="text-slate-400">Sede atual</span><br /><span className="break-words">{summary.currentSeat}</span></p><p><span className="text-slate-400">{summary.seatChanged ? 'Sede proposta' : 'Na proposta'}</span><br /><span className="break-words font-medium text-slate-700">{summary.proposedSeat}</span></p>
      {summary.ignoredCoordinates > 0 && <p>{summary.ignoredCoordinates} lojas fora dos cálculos de distância.</p>}
      <p className="text-slate-400">{summary.productionAvailable ? `Produção: média de ${summary.periods.map(value => `${String(value % 100).padStart(2, '0')}/${Math.floor(value / 100)}`).join(' e ')}.` : 'Produção indisponível para este período.'} Distâncias sede → lojas em linha reta.</p>
    </div>
  </section>;
}
