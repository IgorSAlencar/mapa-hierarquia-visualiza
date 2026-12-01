import { useMemo, useState } from 'react';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { simulationDistanceAudit } from '@/lib/territorySimulationCoordinates';

const km = (value: number | null) => value == null ? '—' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;

export default function TerritorySimulationQualityReview({ input, result, onManager }: {
  input: SimulationData; result: SimulationResult; onManager: (key: number) => void;
}) {
  const [page, setPage] = useState(0);
  const audit = useMemo(() => result.coordinateOutliers.length ? simulationDistanceAudit(input, result) : [], [input, result]);
  const pages = Math.max(1, Math.ceil(result.coordinateOutliers.length / 20)), index = Math.min(page, pages - 1);
  if (!result.coordinateOutliers.length) return null;
  return <details className="territory-simulation__quality">
    <summary>Revisar {result.coordinateOutliers.length} {result.coordinateOutliers.length === 1 ? 'coordenada suspeita' : 'coordenadas suspeitas'} · {result.excludedDistanceStoreIds.length} fora das distâncias</summary>
    <p>São sinais para revisão, não erros confirmados. A análise usa a concentração da carteira e a proximidade das agências, sem assumir que o município cadastrado está correto. Nenhuma coordenada foi alterada.</p>
    <p>As mesmas lojas são desconsideradas antes e depois, quando a opção estiver ligada. Quantidade de lojas, produção e pontos no mapa permanecem completos.</p>
    <div className="territory-simulation__review-list">{result.coordinateOutliers.slice(index * 20, index * 20 + 20).map(row => <article key={`${row.agencyId}:${row.storeId}`}>
      <strong>{row.storeId} - {row.storeName}</strong><span>Agência {row.agencyId} · {km(row.distanceFromClusterKm)} do conjunto da carteira{row.nearestAgencyKm == null ? '' : ` · ${km(row.nearestAgencyKm)} da agência mais próxima`}</span>
      <button type="button" onClick={() => onManager(row.managerKey)}>Abrir gerência</button>
    </article>)}</div>
    {pages > 1 && <div className="territory-simulation__tools"><button type="button" disabled={index === 0} onClick={() => setPage(index - 1)}>Anterior</button><span>{index + 1} de {pages}</span><button type="button" disabled={index + 1 === pages} onClick={() => setPage(index + 1)}>Próxima</button></div>}
    <details><summary>Distâncias com todos os pontos e com o tratamento</summary><div className="territory-simulation__audit"><table><thead><tr><th>Gerência</th><th>Cenário</th><th>Média</th><th>Máxima</th><th>Mínima</th></tr></thead><tbody>{audit.filter(row => result.coordinateOutliers.some(point => point.managerKey === row.key)).flatMap(row => [
      ['Atual · todos os pontos', row.currentRaw], ['Atual · usados no cálculo', row.currentUsed],
      ['Proposta · todos os pontos', row.proposedRaw], ['Proposta · usados no cálculo', row.proposedUsed],
    ].map(([label, value]) => { const distances = value as typeof row.currentRaw; return <tr key={`${row.key}:${label}`}><th>{input.managers.find(manager => manager.key === row.key)?.name}</th><td>{String(label)}</td><td>{km(distances.averageKm)}</td><td>{km(distances.maximumKm)}</td><td>{km(distances.minimumKm)}</td></tr>; }))}</tbody></table></div></details>
  </details>;
}
