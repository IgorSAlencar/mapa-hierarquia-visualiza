import { useId, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Info, Landmark, Store, Users } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { executiveStateDistribution } from '@/lib/territoryExecutiveStates';
import type { ExecutiveMapNavigation } from '@/lib/territoryExecutiveView';

export default function TerritoryExecutiveMapSummary({ input, result, groupId, uf, onScope, onDetails }: {
  input: SimulationData; result: SimulationResult; groupId: string; uf: string;
  onScope: (groupId: string, uf: string, basis: 'seat') => void; onDetails: (request: ExecutiveMapNavigation) => void;
}) {
  const basis = 'seat' as const;
  const scopeId = useId();
  const group = result.executiveProposal?.groups.find(row => row.id === groupId);
  const keys = useMemo(() => group?.managerKeys ?? result.options.managerKeys, [group, result.options.managerKeys]);
  const states = useMemo(() => executiveStateDistribution(input, result, basis, keys), [input, result, basis, keys]);
  const operationStates = useMemo(() => executiveStateDistribution(input, result, 'operation', keys), [input, result, keys]);
  const stateRows = useMemo(() => [...new Map([...operationStates.rows, ...states.rows].map(row => [row.uf, row])).values()]
    .sort((a, b) => a.uf === 'unknown' ? 1 : b.uf === 'unknown' ? -1 : a.name.localeCompare(b.name, 'pt-BR')), [operationStates, states]);
  const state = states.rows.find(row => row.uf === uf), index = stateRows.findIndex(row => row.uf === uf);
  const operation = operationStates.rows.find(row => row.uf === uf);
  const stateSelected = uf !== 'all';
  const scoped = new Set(keys), active = new Set(result.activeManagerKeys);
  const totals = (after: boolean, key: 'stores' | 'agencies' | 'managers') => {
    if (stateSelected) {
      const counts = key === 'managers' ? state : operation;
      return (after ? counts?.after : counts?.before)?.[key] ?? 0;
    }
    const rows = (after ? result.after : result.before).filter(row => scoped.has(row.key) && (!after || active.has(row.key)));
    return key === 'managers' ? rows.length : rows.reduce((sum, row) => sum + row[key], 0);
  };
  const shift = (delta: number) => { if (!stateRows.length) return; const next = (index + delta + stateRows.length) % stateRows.length; onScope(groupId, stateRows[next].uf, basis); };
  return <section aria-label="Resumo executivo por estado no mapa" className="territory-executive-map">
    <h4 className="territory-executive-map__heading"><label htmlFor={scopeId}>Abrangência</label></h4>
    {result.executiveProposal && <SelectField accent="brand" aria-label="Carteira executiva no mapa" value={groupId} onValueChange={value => onScope(value, 'all', basis)} options={[{ value: 'all', label: `Todas as ${result.executiveProposal.groups.length} carteiras` }, ...result.executiveProposal.groups.map(row => ({ value: row.id, label: row.name }))]} />}
    <div className="territory-executive-map__state"><button type="button" aria-label="Estado anterior no mapa" disabled={!stateRows.length} onClick={() => shift(-1)}><ChevronLeft size={14} /></button><SelectField accent="brand" id={scopeId} aria-label="Estado no mapa da simulação" value={uf} onValueChange={value => onScope(groupId, value, basis)} options={[{ value: 'all', label: 'Todos os estados' }, ...stateRows.map(row => ({ value: row.uf, label: `${row.uf === 'unknown' ? 'Sem UF' : row.uf} · ${row.name}` }))]} /><button type="button" aria-label="Próximo estado no mapa" disabled={!stateRows.length} onClick={() => shift(1)}><ChevronRight size={14} /></button></div>
    <div className="territory-executive-map__summary-heading"><h4 className="territory-executive-map__heading">{stateSelected ? uf === 'unknown' ? 'Resumo · Sem UF identificada' : 'Resumo do estado' : 'Resumo da carteira'}</h4>
      <Popover><PopoverTrigger asChild><button type="button" aria-label="Sobre o resumo da carteira" className="territory-executive-map__info"><Info size={13} aria-hidden="true" /></button></PopoverTrigger>
        <PopoverContent align="end" sideOffset={6} collisionPadding={12} aria-label="Sobre o resumo da carteira" className="max-w-[calc(100vw-24px)] p-3 text-[10px] leading-5 text-slate-600">
          <p className="font-semibold text-slate-900">Atual e Proposta</p>
          <p><strong>Gerentes:</strong> quantidade com sede no estado selecionado, antes e depois da simulação.</p>
          <p><strong>Agências e lojas:</strong> unidades participantes localizadas no estado, independentemente da sede do gerente responsável. Agências usam a UF cadastrada; lojas usam a UF do município cadastrado. A redistribuição muda o responsável, sem mudar a localização dessas unidades.</p>
          <p>O recorte de carteira executiva é respeitado. “Sem UF” reúne os cadastros cuja UF não foi identificada. Em “Todos os estados”, aparecem os totais do recorte. A carteira individual é apresentada ao focar uma gerência.</p>
        </PopoverContent>
      </Popover>
    </div>
    <div className="territory-executive-map__table-wrap"><table aria-label="Resumo da carteira atual e proposta" className="territory-executive-map__table">
      <thead><tr><th scope="col">Indicador</th><th scope="col">Atual</th><th scope="col">Proposta</th></tr></thead>
      <tbody>{([{ label: 'Gerentes', key: 'managers', icon: Users }, { label: 'Agências', key: 'agencies', icon: Landmark }, { label: 'Lojas', key: 'stores', icon: Store }] as const).map(({ label, key, icon: Icon }) => <tr key={key}>
        <th scope="row"><span><Icon size={13} aria-hidden="true" />{label}</span></th><td>{totals(false, key).toLocaleString('pt-BR')}</td><td>{totals(true, key).toLocaleString('pt-BR')}</td>
      </tr>)}</tbody>
    </table></div>
    <div className="territory-executive-map__details"><button type="button" onClick={() => onDetails({ type: 'states', uf: uf === 'all' ? undefined : uf, basis })}>Explorar estados<ChevronRight size={12} /></button>{group && <button type="button" onClick={() => onDetails({ type: 'executive', groupId })}>Detalhar carteira<ChevronRight size={12} /></button>}</div>
  </section>;
}
