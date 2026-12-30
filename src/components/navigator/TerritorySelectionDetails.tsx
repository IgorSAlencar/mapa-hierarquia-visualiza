import { ArrowLeft, Building2, ChevronDown, ChevronRight, MapPin, MoveHorizontal, Store } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TerritoryAreaGroup, TerritoryItem } from '@/lib/territoryApi';
import { territoryRegionName } from '@/lib/territoryHierarchyColors';

const formatKm = (value: number | null | undefined) => value == null ? '—' : `${value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;

export function TerritoryRadius({ item }: { item: TerritoryItem }) {
  return (<section aria-label={`Raio de atuação de ${item.nome}`} className="px-4 pb-3.5 pt-3">
    <h4 className="text-[11px] font-semibold text-slate-700">Sede às lojas · em linha reta</h4>
    <dl className="mt-2.5 grid grid-cols-3 gap-2">
      <div><dt className="text-[11px] text-slate-500">Média</dt><dd className="mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-900">{formatKm(item.storeRadius?.averageKm)}</dd></div>
      <div><dt className="text-[11px] text-slate-500">Máxima</dt><dd className="mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-900">{formatKm(item.storeRadius?.maximumKm)}</dd></div>
      <div><dt className="text-[11px] text-slate-500">Mínima</dt><dd className="mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-900">{formatKm(item.storeRadius?.minimumKm)}</dd></div>
    </dl>
    <p className="mt-2 text-[11px] text-slate-500">{(item.storeRadius?.calculatedStoreCount ?? 0).toLocaleString('pt-BR')} de {item.storeCount.toLocaleString('pt-BR')} lojas ativas no cálculo</p>
    {item.storeRadius?.maximumStoreId && <p className="text-[11px] text-slate-500">
      Loja mais distante · {item.storeRadius.maximumStoreId}
    </p>}
    {item.storeRadius?.checkMunicipality && <p className="mt-1 text-[11px] text-amber-800">
      Confira a localização da loja mais distante. O ponto fica fora dos limites do município cadastrado e foi mantido no cálculo.
    </p>}
    {item.storeRadius && item.storeCount > item.storeRadius.calculatedStoreCount &&
      <p className="mt-1 text-[11px] text-amber-800">
        {item.storeRadius.invalidSeat ? 'Cálculo indisponível por falta de uma sede única com coordenadas válidas.'
          : `Fora do cálculo · ${(item.storeCount - item.storeRadius.calculatedStoreCount).toLocaleString('pt-BR')} por coordenadas ausentes, inválidas ou conflitantes.`}
      </p>}
  </section>);
}

type Props = {
  items: TerritoryItem[];
  groups: TerritoryAreaGroup[];
  focused?: TerritoryItem;
  available: boolean;
  hasArea: boolean;
  onBack: () => void;
  onSelect: (key: number) => void;
  outline: ReactNode;
  coverage: ReactNode;
  children: ReactNode;
};

export default function TerritorySelectionDetails({ items, groups, focused, available, hasArea,
  onBack, onSelect, outline, coverage, children }: Props) {
  const single = items.length === 1 ? items[0] : undefined;
  const name = focused?.nome ?? (groups.length === 1 ? territoryRegionName(groups[0].name)
    : groups.length ? groups.length + ' regiões selecionadas' : single?.nome);
  const served = single?.municipalityCount ?? new Set(items.flatMap(item => item.municipalityCodes)).size;
  const total = (field: 'storeCount' | 'agencyCount' | 'unmappedStoreCount') => items.reduce((sum, item) => sum + item[field], 0);
  const unmapped = total('unmappedStoreCount');
  const metrics = [
    [Store, 'Lojas ativas', available ? total('storeCount') : null],
    [MapPin, 'Municípios atendidos', available ? served : null],
    [Building2, 'Agências', total('agencyCount')],
  ] as const;
  return <section aria-label="Detalhes da seleção" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 [scrollbar-width:thin]">
    <div className="border-b border-slate-200 bg-white px-5 pb-5 pt-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" onClick={onBack} aria-label={focused ? 'Desselecionar ' + focused.nome + ' no mapa' : undefined}
          className="-ml-1.5 flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[13px] font-semibold text-[#a10e2b] hover:bg-red-50">
          <ArrowLeft size={15} />{focused && groups.length ? 'Voltar à seleção' : 'Voltar à lista'}
        </button>
        {outline}
      </div>
      <h3 className="break-words text-xl font-semibold leading-7 tracking-tight text-slate-950">{name}</h3>
      {single && (focused || !groups.length || groups[0].name === single.nome) && single.gerenteComercial &&
        <p className="mt-1 text-sm leading-5 text-slate-600">{single.gerenteComercial}</p>}
      {!focused && groups.length > 1 && <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto">
        {groups.map(group => <li key={group.managerKeys.join(',')} className="flex items-center gap-2 text-[13px] text-slate-600">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />{territoryRegionName(group.name)}
        </li>)}
      </ul>}
      <dl className="mt-5 grid grid-cols-[1fr_1.55fr_0.9fr] divide-x divide-slate-200 border-t border-slate-100 pt-4">
        {metrics.map(([Icon, label, number]) => <div key={label} className="flex min-w-0 flex-col justify-between px-2 first:pl-0 last:pr-0">
          <dt className="flex items-start gap-1.5 text-[11px] font-medium leading-4 text-slate-600">
            <Icon aria-hidden size={13} className="mt-0.5 shrink-0 text-slate-500" />{label}
          </dt>
          <dd className="mt-0.5 text-[17px] font-semibold leading-6 tabular-nums tracking-tight text-slate-950">{number?.toLocaleString('pt-BR') ?? '—'}</dd>
        </div>)}
      </dl>
    </div>
    <div className="space-y-3 p-3 sm:p-4">
      {coverage && <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">{coverage}</div>}
      {!hasArea && available && <p className="text-[13px] leading-5 text-slate-600">A seleção não lidera nenhum município da mancha.</p>}
      {unmapped > 0 && <p className="text-xs leading-5 text-amber-800">{unmapped} lojas sem representação no contorno.</p>}
      <details className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
          {single ? <><MoveHorizontal size={17} />Distância da sede às lojas</>
            : <><MapPin size={17} />Gerências da seleção ({items.length})</>}
          <ChevronDown size={16} className="ml-auto text-slate-500 group-open:rotate-180" />
        </summary>
        {single ? <TerritoryRadius item={single} /> : items.map(item => <button key={item.chaveSupervisao} type="button"
          onClick={() => onSelect(item.chaveSupervisao)} className="flex w-full items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-left text-[13px] text-slate-700 hover:bg-red-50">
          {item.nome}<ChevronRight size={15} className="shrink-0" />
        </button>)}
      </details>
      {children}
    </div>
  </section>;
}
