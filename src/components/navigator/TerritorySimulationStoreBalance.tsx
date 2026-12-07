import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { simulationStoreBalanceRows } from '@/lib/territorySimulationSummary';
import './TerritorySimulationStoreBalance.css';

export default function TerritorySimulationStoreBalance({ input, result }: { input: SimulationData; result: SimulationResult }) {
  const balance = result.storeBalance;
  if (!balance) return null;
  const below = new Set(balance.after.belowManagerKeys), above = new Set(balance.after.aboveManagerKeys);
  const outside = result.after.filter(row => below.has(row.key) || above.has(row.key));
  const managers = new Map(input.managers.map(manager => [manager.key, manager.name]));
  return <section className="territory-store-balance" aria-label="Equilíbrio de lojas por gerente">
    <h3>Equilíbrio de lojas por gerente</h3>
    <p>Referência global: lojas participantes ÷ gerentes mantidos em cada cenário. A faixa de 80% a 120% da média é orientativa; produção e proximidade das lojas importantes continuam influenciando a proposta.</p>
    <div className="territory-store-balance__table" role="region" aria-label="Comparação do equilíbrio de lojas" tabIndex={0}>
      <table><thead><tr><th scope="col">Indicador</th><th scope="col">Atual</th><th scope="col">Proposta</th></tr></thead>
        <tbody>{simulationStoreBalanceRows(result).map(row => <tr key={row.label}>
          <th scope="row">{row.label}</th>
          <td>{row.before?.toLocaleString('pt-BR', { maximumFractionDigits: row.unit === 'count' ? 0 : 1 })}</td>
          <td>{row.after?.toLocaleString('pt-BR', { maximumFractionDigits: row.unit === 'count' ? 0 : 1 })}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {outside.length > 0 ? <details><summary>Ver gerências propostas fora da faixa ({outside.length})</summary>
      <ul>{outside.map(row => <li key={row.key}><strong>{managers.get(row.key) ?? row.key}</strong>: {row.stores.toLocaleString('pt-BR')} {row.stores === 1 ? 'loja' : 'lojas'} · {below.has(row.key) ? 'abaixo' : 'acima'} da faixa.</li>)}</ul>
    </details> : <p>Todas as gerências mantidas estão na faixa orientativa.</p>}
  </section>;
}
