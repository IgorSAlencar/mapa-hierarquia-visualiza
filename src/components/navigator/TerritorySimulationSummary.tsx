import { useMemo } from 'react';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { simulationSummaryRows, type SummaryUnit } from '@/lib/territorySimulationSummary';
import './TerritorySimulationSummary.css';
import { ChevronRight } from 'lucide-react';
import type { SimulationStateView } from '@/lib/territorySimulationStates';
import TerritorySimulationStates from './TerritorySimulationStates';

const format = (value: number | null, unit: SummaryUnit) => value == null ? '—' : value.toLocaleString('pt-BR', {
  ...(unit === 'currency' ? { style: 'currency', currency: 'BRL' } : {}),
  minimumFractionDigits: unit === 'currency' ? 2 : 0, maximumFractionDigits: unit === 'count' ? 0 : unit === 'currency' ? 2 : 1,
});
export default function TerritorySimulationSummary({ input, result, view, onNavigate, onManager, onExecutive }: { input: SimulationData; result: SimulationResult; view: SimulationStateView; onNavigate: (view: SimulationStateView) => void; onManager: (key: number) => void; onExecutive?: () => void }) {
  const rows = useMemo(() => simulationSummaryRows(input, result), [input, result]);
  if (view) return <TerritorySimulationStates input={input} result={result} view={view} onNavigate={onNavigate} onManager={onManager} />;
  return <section className="territory-simulation-summary" aria-label="Resumo comparativo da simulação">
    <header><h3>Atual e proposta lado a lado</h3><p>Indicadores das gerências participantes · Tradicional e Ilha ativas.</p></header>
    {result.executiveProposal && <p className="executive-note">Organização executiva: {result.executiveProposal.groups.length} carteiras de {result.executiveProposal.options.level === 'area' ? 'Ger. Gestão' : 'Ger. Comercial III'}. Esse comparativo organizacional usa os mesmos gerentes e a mesma produção da proposta; o outro nível não foi redesenhado.</p>}
    <div className="territory-simulation-summary__table" tabIndex={0} role="region" aria-label="Comparação das principais métricas"><table>
      <thead><tr><th scope="col">Indicador</th><th scope="col">Atual</th><th scope="col">Proposta</th><th scope="col">Variação</th></tr></thead>
      <tbody>{rows.map(row => {
        const delta = row.before == null || row.after == null ? null : row.after - row.before;
        const changed = delta != null && Math.abs(delta) > .000001;
        const trend = !changed ? 'neutral' : row.unit === 'km' ? delta! < 0 ? 'better' : 'attention' : row.unit === 'index' ? delta! > 0 ? 'better' : 'attention' : 'change';
        const target: SimulationStateView | undefined = row.label === 'Estados com sede' || row.label === 'Sedes sem UF identificada' ? row.label.startsWith('Sedes sem') ? { uf: 'unknown' } : {} : row.label === 'Gerentes com mudança de estado da sede' ? { changesOnly: true } : ['Gerentes participantes', 'Agências participantes', 'Lojas ativas participantes'].includes(row.label) ? { all: true } : undefined;
        return <tr key={row.label}><th scope="row">{target ? <button type="button" className="territory-summary-link" onClick={() => onNavigate(target)}>{row.label}<ChevronRight size={12} /></button> : ['Carteiras executivas', 'Equilíbrio entre carteiras executivas'].includes(row.label) && onExecutive ? <button type="button" className="territory-summary-link" onClick={onExecutive}>{row.label}<ChevronRight size={12} /></button> : row.label}</th><td>{format(row.before, row.unit)}</td><td><strong>{format(row.after, row.unit)}</strong></td><td data-trend={trend}>{delta == null ? '—' : !changed ? 'Sem variação' : `${delta > 0 ? '+' : '−'}${format(Math.abs(delta), row.unit)}${row.unit === 'index' ? ' pontos' : row.unit === 'km' ? ' km' : ''}`}</td></tr>;
      })}</tbody>
    </table></div>
    <p className="territory-simulation-summary__note">Distâncias em linha reta. Produção: média de {input.productionPeriods.map(value => `${String(value % 100).padStart(2, '0')}/${Math.floor(value / 100)}`).join(' e ')}; redistribuir a carteira não cria produção nova.</p>
    <p className="territory-simulation-summary__note">{result.radiusAdvisory ? 'Raio orientativo, sem limite obrigatório.' : `Raio máximo configurado: ${format(result.radiusKm, 'km')} km.`} A proposta mantém as agências e suas lojas juntas.</p>
    {result.options.productiveProximity && <p className="territory-simulation-summary__note">A média ponderada dá mais peso às lojas com maior produção nos produtos selecionados. A média simples e a máxima continuam mostrando o alcance físico da carteira, inclusive das lojas de baixa produção.</p>}
    {result.warnings.map(warning => <p className="territory-simulation__warning" key={warning}>{warning}</p>)}
  </section>;
}
