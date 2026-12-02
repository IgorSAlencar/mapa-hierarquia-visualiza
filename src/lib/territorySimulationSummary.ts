import type { ManagerSimulationStats, SimulationData, SimulationResult } from './territorySimulation';
import { simulationStateDistribution } from './territorySimulationStates.ts';

export type SummaryUnit = 'count' | 'quantity' | 'currency' | 'km' | 'index';
export interface SimulationSummaryRow { label: string; before: number | null; after: number | null; unit: SummaryUnit }
export function simulationSummaryRows(input: SimulationData, result: SimulationResult): SimulationSummaryRow[] {
  const total = (rows: ManagerSimulationStats[], key: 'agencies' | 'stores' | 'credit' | 'business' | 'accounting' | 'breakEven') =>
    rows.every(row => typeof row[key] === 'number' && Number.isFinite(row[key])) ? rows.reduce((sum, row) => sum + row[key]!, 0) : null;
  const rows: SimulationSummaryRow[] = [
    { label: 'Índice de equilíbrio', before: result.balanceBefore, after: result.balanceAfter, unit: 'index' },
    { label: 'Gerentes participantes', before: result.before.length, after: result.activeManagerKeys.length, unit: 'count' },
    { label: 'Agências participantes', before: total(result.before, 'agencies'), after: total(result.after, 'agencies'), unit: 'count' },
    { label: 'Lojas ativas participantes', before: total(result.before, 'stores'), after: total(result.after, 'stores'), unit: 'count' },
    { label: 'Distância média (km)', before: result.averageBefore, after: result.averageAfter, unit: 'km' },
    { label: 'Distância máxima (km)', before: result.maximumBefore, after: result.maximumAfter, unit: 'km' },
    { label: 'Agências movidas', before: 0, after: result.movedAgencies, unit: 'count' },
    { label: 'Sedes alteradas', before: 0, after: result.movedSeats, unit: 'count' },
  ];
  if (result.options.productiveProximity) rows.splice(5, 0, { label: 'Distância média ponderada pela produção (km)', before: result.productiveAverageBefore ?? null, after: result.productiveAverageAfter ?? null, unit: 'km' });
  const states = simulationStateDistribution(input, result);
  rows.splice(2, 0, { label: 'Estados com sede', before: states.beforeCount, after: states.afterCount, unit: 'count' },
    { label: 'Gerentes com mudança de estado da sede', before: 0, after: states.moved, unit: 'count' });
  if (states.unknownBefore || states.unknownAfter) rows.push({ label: 'Sedes sem UF identificada', before: states.unknownBefore, after: states.unknownAfter, unit: 'count' });
  if (result.options.reduceManagers) rows.push({ label: 'Gerências absorvidas', before: 0, after: result.removedManagerKeys.length, unit: 'count' });
  if (result.executiveProposal) rows.push({ label: 'Carteiras executivas', before: result.executiveProposal.originalGroupCount, after: result.executiveProposal.groups.length, unit: 'count' },
    { label: 'Equilíbrio entre carteiras executivas', before: result.executiveProposal.balanceBefore, after: result.executiveProposal.balanceAfter, unit: 'index' });
  if (input.productionAvailable) {
    for (const [key, label, unit] of [['credit', 'Crédito médio mensal', 'currency'], ['business', 'Trx. negócios médias mensais', 'quantity'], ['accounting', 'Trx. contábeis médias mensais', 'quantity']] as const)
      rows.push({ label, before: total(result.before, key), after: total(result.after, key), unit });
    if (total(result.before, 'breakEven') != null) rows.push({ label: 'Ativos no ponto de equilíbrio (média mensal)', before: total(result.before, 'breakEven'), after: total(result.after, 'breakEven'), unit: 'quantity' });
  }
  return rows;
}
