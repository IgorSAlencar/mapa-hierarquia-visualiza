import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { executiveStateDistribution, type ExecutiveStateBasis } from '@/lib/territoryExecutiveStates';
import type { ExecutiveMapNavigation } from '@/lib/territoryExecutiveView';

export default function TerritoryExecutiveMapSummary({ input, result, groupId, uf, basis, onScope, onDetails }: {
  input: SimulationData; result: SimulationResult; groupId: string; uf: string; basis: ExecutiveStateBasis;
  onScope: (groupId: string, uf: string, basis: ExecutiveStateBasis) => void; onDetails: (request: ExecutiveMapNavigation) => void;
}) {
  const group = result.executiveProposal?.groups.find(row => row.id === groupId);
  const keys = useMemo(() => group?.managerKeys ?? result.options.managerKeys, [group, result.options.managerKeys]);
  const states = useMemo(() => executiveStateDistribution(input, result, basis, keys), [input, result, basis, keys]);
  const state = states.rows.find(row => row.uf === uf), index = states.rows.findIndex(row => row.uf === uf);
  const scoped = new Set(keys), active = new Set(result.activeManagerKeys);
  const totals = (after: boolean, key: 'stores' | 'agencies' | 'managers') => {
    if (state) return (after ? state.after : state.before)[key];
    const rows = (after ? result.after : result.before).filter(row => scoped.has(row.key) && (!after || active.has(row.key)));
    return key === 'managers' ? rows.length : rows.reduce((sum, row) => sum + row[key], 0);
  };
  const shift = (delta: number) => { if (!states.rows.length) return; const next = (index + delta + states.rows.length) % states.rows.length; onScope(groupId, states.rows[next].uf, basis); };
  return <section aria-label="Resumo executivo por estado no mapa" className="territory-executive-map">
    {result.executiveProposal && <SelectField aria-label="Carteira executiva no mapa" value={groupId} onValueChange={value => onScope(value, 'all', basis)} options={[{ value: 'all', label: `Todas as ${result.executiveProposal.groups.length} carteiras` }, ...result.executiveProposal.groups.map(row => ({ value: row.id, label: row.name }))]} />}
    <div className="territory-executive-map__state"><button type="button" aria-label="Estado anterior no mapa" disabled={!states.rows.length} onClick={() => shift(-1)}><ChevronLeft size={14} /></button><SelectField aria-label="Estado no mapa da simulação" value={uf} onValueChange={value => onScope(groupId, value, basis)} options={[{ value: 'all', label: 'Todos os estados' }, ...states.rows.map(row => ({ value: row.uf, label: `${row.uf === 'unknown' ? 'Sem UF' : row.uf} · ${row.name}` }))]} /><button type="button" aria-label="Próximo estado no mapa" disabled={!states.rows.length} onClick={() => shift(1)}><ChevronRight size={14} /></button></div>
    <SelectField aria-label="Base do estado no mapa" value={basis} onValueChange={value => onScope(groupId, 'all', value as ExecutiveStateBasis)} options={[{ value: 'seat', label: 'UF da sede do gerente' }, { value: 'operation', label: 'UF cadastrada da operação' }]} />
    <div className="territory-executive-map__metrics">{[['Gerentes', 'managers'], ['Agências', 'agencies'], ['Lojas', 'stores']].map(([label, key]) => <div key={key}><small>{label}</small><span>{totals(false, key as 'stores').toLocaleString('pt-BR')} → <strong>{totals(true, key as 'stores').toLocaleString('pt-BR')}</strong></span></div>)}</div>
    <p>Atual → Proposta. {basis === 'seat' ? 'Lojas e agências das carteiras, por UF da sede.' : 'Pontos na UF cadastrada; contornos completos das carteiras. Gerentes podem atuar em vários estados.'}</p>
    <div className="territory-executive-map__details"><button type="button" onClick={() => onDetails({ type: 'states', uf: uf === 'all' ? undefined : uf, basis })}>Explorar estados<ChevronRight size={12} /></button>{group && <button type="button" onClick={() => onDetails({ type: 'executive', groupId })}>Detalhar carteira<ChevronRight size={12} /></button>}</div>
  </section>;
}
