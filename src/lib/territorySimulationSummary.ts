import type { ManagerSimulationStats, SimulationData, SimulationResult } from './territorySimulation';
import { simulationStateDistribution } from './territorySimulationStates.ts';
import type { SimulationStateView } from './territorySimulationStates';

export type SummaryUnit = 'count' | 'quantity' | 'currency' | 'km' | 'index';
export interface SimulationSummaryRow { label: string; before: number | null; after: number | null; unit: SummaryUnit }
export function simulationStoreBalanceRows(result: SimulationResult): SimulationSummaryRow[] {
  if (!result.storeBalance) return [];
  const { before, after } = result.storeBalance;
  return [
    { label: 'Média de lojas por gerente', before: before.averageStores, after: after.averageStores, unit: 'quantity' },
    { label: 'Faixa orientativa · mínimo de lojas', before: before.lowerBound, after: after.lowerBound, unit: 'quantity' },
    { label: 'Faixa orientativa · máximo de lojas', before: before.upperBound, after: after.upperBound, unit: 'quantity' },
    { label: 'Menor carteira (lojas)', before: before.minimumStores, after: after.minimumStores, unit: 'count' },
    { label: 'Maior carteira (lojas)', before: before.maximumStores, after: after.maximumStores, unit: 'count' },
    { label: 'Gerentes abaixo da faixa', before: before.belowManagerKeys.length, after: after.belowManagerKeys.length, unit: 'count' },
    { label: 'Gerentes acima da faixa', before: before.aboveManagerKeys.length, after: after.aboveManagerKeys.length, unit: 'count' },
  ];
}
export function simulationSummaryDetail(label: string): { type: 'states'; view: NonNullable<SimulationStateView> } | { type: 'units'; unit: 'agencies' | 'stores'; movedOnly?: boolean } | { type: 'executive' } | { type: 'managers'; filter: string; sort: string } {
  if (label === 'Estados com sede') return { type: 'states', view: {} };
  if (label === 'Sedes sem UF identificada') return { type: 'states', view: { uf: 'unknown' } };
  if (label === 'Gerentes com mudança de estado da sede') return { type: 'states', view: { changesOnly: true } };
  if (label === 'Agências participantes' || label === 'Agências movidas') return { type: 'units', unit: 'agencies', movedOnly: label === 'Agências movidas' };
  if (label === 'Lojas ativas participantes') return { type: 'units', unit: 'stores' };
  if (label === 'Carteiras executivas' || label === 'Equilíbrio entre carteiras executivas') return { type: 'executive' };
  return { type: 'managers', filter: label === 'Sedes alteradas' ? 'seat' : label === 'Gerências absorvidas' ? 'absorbed' : 'all',
    sort: label === 'Crédito médio mensal' ? 'credit' : label === 'Gerentes participantes' ? 'name' : 'distance' };
}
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
