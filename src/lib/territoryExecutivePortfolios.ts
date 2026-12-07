import type { ManagerSimulationStats, Position, SimulationData, SimulationResult } from './territorySimulation';
import { straightLineKm, simulationMetricLabels } from './territorySimulation.ts';
import { simulationStateDistribution } from './territorySimulationStates.ts';
import { balancedExecutiveGroups } from './territoryExecutiveGrouping.ts';
import { assignTerritoryColors } from '../../shared/territoryColors.js';

export type ExecutiveLevel = 'area' | 'coordination';
export const executiveLevelLabels = { area: 'Ger. Gestão', coordination: 'Ger. Comercial III' } as const;
export interface ExecutiveOptions { level: ExecutiveLevel; count: number; maximumSpanKm?: number | null }
export interface ExecutiveTotals {
  managers: number; agencies: number; stores: number; credit: number; business: number; accounting: number; breakEven: number | null;
  good: Record<string, number>;
}
export interface ExecutivePortfolio {
  id: string; name: string; color: string; managerKeys: number[]; totals: ExecutiveTotals;
  states: string[]; unknownSeats: number; unknownStates: number; referenceKey: number | null; spanKm: number | null;
  meanSeatDistanceKm: number | null; originNames: string[]; warnings: string[];
}
export interface ExecutiveProposal {
  algorithm: 'balanced-geographic-states-v2'; options: ExecutiveOptions; groups: ExecutivePortfolio[]; assignments: Record<number, string>;
  originalGroupCount: number; balanceBefore: number | null; balanceAfter: number | null;
  minimumManagers: number; maximumManagers: number;
  naturalClusters: number; separationThresholdKm: number; warnings: string[]; criteria: string[];
}
const usable = (point: Position | null | undefined): point is Position => !!point && point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
export function executiveTotals(rows: readonly ManagerSimulationStats[]): ExecutiveTotals {
  const sum = (key: 'agencies' | 'stores' | 'credit' | 'business' | 'accounting') => rows.reduce((total, row) => total + row[key], 0);
  return { managers: rows.length, agencies: sum('agencies'), stores: sum('stores'), credit: sum('credit'), business: sum('business'), accounting: sum('accounting'),
    breakEven: rows.every(row => row.breakEven != null) ? rows.reduce((total, row) => total + row.breakEven!, 0) : null,
    good: Object.fromEntries([...new Set(rows.flatMap(row => Object.keys(row.good)))].map(key => [key, rows.reduce((sum, row) => sum + (row.good[key] ?? 0), 0)])) };
}
export function executiveGroupFor(result: SimulationResult, key: number) {
  const proposal = result.executiveProposal;
  return proposal?.groups.find(group => group.id === proposal.assignments[key]);
}
export function originalExecutiveIdentity(input: SimulationData, key: number, level: ExecutiveLevel) {
  const manager = input.managers.find(row => row.key === key);
  const name = (level === 'area' ? manager?.areaRegion : manager?.coordinatorRegion)?.trim();
  const identity = level === 'area' ? manager?.areaManagerKey : manager?.coordinatorKey;
  return { id: JSON.stringify([level, identity ?? name ?? 'unknown']), name: name || `${executiveLevelLabels[level]} não informada` };
}

/** The executive worker needs manager totals and seat metadata, never store lists or municipal geometry. */
export function executiveGroupingSnapshot(input: SimulationData): SimulationData {
  return { period: input.period, productionPeriods: input.productionPeriods, available: input.available, productionAvailable: input.productionAvailable,
    managers: input.managers, agencies: input.agencies.map(agency => ({ ...agency, stores: [] })), municipalities: { type: 'FeatureCollection', features: [] } };
}

/** Organize whole proposed manager portfolios. Agency assignments, seats and primary results are read-only. */
export function organizeExecutivePortfolios(input: SimulationData, result: SimulationResult, options: ExecutiveOptions): ExecutiveProposal {
  const keys = [...new Set(result.activeManagerKeys)].sort((a, b) => a - b);
  if (!['area', 'coordination'].includes(options.level) || !Number.isInteger(options.count) || options.count < 1 || options.count > keys.length)
    throw new Error('Informe uma quantidade inteira de carteiras entre 1 e o total de gerentes comerciais da proposta.');
  if (options.maximumSpanKm != null && (!Number.isFinite(options.maximumSpanKm) || options.maximumSpanKm <= 0)) throw new Error('Informe uma distância máxima positiva entre sedes.');
  const managers = new Map(input.managers.map(manager => [manager.key, manager])), stats = new Map(result.after.map(row => [row.key, row]));
  if (keys.some(key => !managers.has(key) || !stats.has(key))) throw new Error('Há gerentes da proposta sem cadastro ou sem os totais da carteira. Atualize a simulação.');
  const units = keys.map(key => ({ key, row: stats.get(key)!, seat: usable(result.seats[key]) ? result.seats[key] : null }));
  const dimensions = result.options.metrics.flatMap(metric => metric === 'stores' || metric === 'breakEven' ? [metric] : [metric, `${metric}:good`]);
  const vector = (row: ManagerSimulationStats) => dimensions.map(dimension => {
    const [metric, good] = dimension.split(':'); return good ? row.good[metric] ?? 0 : Number(row[metric as 'stores']) || 0;
  });
  const vectors = units.map(unit => vector(unit.row));
  const scales = dimensions.map((_, d) => vectors.reduce((sum, values) => sum + Math.abs(values[d]), 0) / options.count);
  const usableDimensions = dimensions.map((_, index) => scales[index] > 1e-9 ? index : -1).filter(index => index >= 0);
  const distances = units.map(a => units.map(b => a.seat && b.seat ? straightLineKm(a.seat, b.seat) : 0));
  const located = units.flatMap((unit, index) => unit.seat ? [index] : []), unknown = units.flatMap((unit, index) => !unit.seat ? [index] : []);
  type Edge = { a: number; b: number; km: number };
  const edges: Edge[] = [], visited = new Set<number>();
  if (located.length) {
    visited.add(located[0]);
    // Prim's tree uses only proposed seats, never the existing organizational labels.
    while (visited.size < located.length) {
      let best: Edge | null = null;
      for (const a of visited) for (const b of located) if (!visited.has(b) && (!best || distances[a][b] < best.km - 1e-9)) best = { a, b, km: distances[a][b] };
      if (!best) break; edges.push(best); visited.add(best.b);
    }
  }
  const lengths = edges.map(edge => edge.km).sort((a, b) => a - b), median = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 0;
  const separationThresholdKm = Math.max(150, Math.min(600, median * 4));
  const major = edges.map((edge, index) => ({ ...edge, index })).filter(edge => edge.km > separationThresholdKm)
    .sort((a, b) => b.km - a.km || a.a - b.a || a.b - b.b);
  const naturalClusters = located.length ? major.length + 1 : 0;
  const stateRows = new Map(simulationStateDistribution(input, result).members.map(row => [row.key, row]));
  const { groups, minimum, maximum, cluster } = balancedExecutiveGroups({ distances, seats: units.map(unit => unit.seat),
    states: units.map(unit => stateRows.get(unit.key)?.proposedUf ?? null), vectors, stores: units.map(unit => unit.row.stores),
    count: options.count, separationThresholdKm, edges, maximumSpanKm: options.maximumSpanKm });
  groups.sort((a, b) => Math.min(...a.map(index => units[index].seat?.[0] ?? Infinity)) - Math.min(...b.map(index => units[index].seat?.[0] ?? Infinity)) || units[Math.min(...a)].key - units[Math.min(...b)].key);
  const colors = assignTerritoryColors(groups.map((indices, index) => {
    const seats = indices.flatMap(at => units[at].seat ? [units[at].seat!] : []);
    return { key: index + 1, position: seats.length ? [0, 1].map(axis => seats.reduce((sum, seat) => sum + seat[axis], 0) / seats.length) : null };
  }));
  const output = groups.map((indices, number): ExecutivePortfolio => {
    const members = indices.map(index => units[index]), mapped = indices.filter(index => units[index].seat);
    let reference: number | null = null, sum = Infinity, span = 0;
    for (const index of mapped) { const distance = mapped.reduce((total, other) => total + distances[index][other], 0); if (distance < sum) { reference = index; sum = distance; }
      for (const other of mapped) span = Math.max(span, distances[index][other]); }
    const groupWarnings: string[] = [];
    const hasGap = new Set(mapped.map(index => cluster[index])).size > 1;
    if (hasGap) groupWarnings.push('Reúne núcleos geográficos separados para compor a equipe; revise a carga e os deslocamentos.');
    if (span > Math.max(500, separationThresholdKm * 2)) groupWarnings.push('Grande dispersão entre as sedes dos gerentes desta carteira.');
    const unknownSeats = members.filter(member => !member.seat).length;
    if (unknownSeats) groupWarnings.push(`${unknownSeats} gerente(s) sem sede válida: proximidade não verificável.`);
    const states = [...new Set(members.flatMap(member => stateRows.get(member.key)?.proposedUf ? [stateRows.get(member.key)!.proposedUf!] : []))].sort();
    const overload = result.options.metrics.filter(metric => metric !== 'stores').flatMap(metric => {
      const mean = units.reduce((sum, unit) => sum + (Number(unit.row[metric]) || 0), 0) / options.count;
      const value = members.reduce((sum, member) => sum + (Number(member.row[metric]) || 0), 0);
      return mean > 0 && value > mean * 1.5 ? [`${simulationMetricLabels[metric]}: +${Math.round((value / mean - 1) * 100)}%`] : [];
    });
    if (overload.length) groupWarnings.push(`Produtos acima da média das carteiras (${overload.join('; ')}). A coerência geográfica pode limitar o equilíbrio.`);
    return { id: `executive:${options.level}:${number + 1}`, name: `${executiveLevelLabels[options.level]} · Carteira ${String(number + 1).padStart(2, '0')}`,
      color: colors.get(number + 1)!, managerKeys: members.map(member => member.key).sort((a, b) => a - b), totals: executiveTotals(members.map(member => member.row)),
      states, unknownSeats, unknownStates: members.filter(member => !stateRows.get(member.key)?.proposedUf).length,
      referenceKey: reference == null ? null : units[reference].key, spanKm: mapped.length ? span : null,
      meanSeatDistanceKm: reference == null ? null : sum / mapped.length,
      originNames: [...new Set(members.map(member => originalExecutiveIdentity(input, member.key, options.level).name))].sort(), warnings: groupWarnings };
  });
  if (options.maximumSpanKm != null && output.some(group => group.spanKm != null && group.spanKm > options.maximumSpanKm! + 1e-7))
    throw new Error('A busca não encontrou carteiras dentro da distância máxima entre sedes. Aumente o número de carteiras ou revise o limite; os gerentes não serão divididos.');
  const balance = (groupRows: number[][]) => {
    const scores = usableDimensions.map(d => {
      const values = groupRows.map(group => group.reduce((sum, index) => sum + vectors[index][d], 0)), sum = values.reduce((a, b) => a + b, 0), squares = values.reduce((n, value) => n + value ** 2, 0);
      return squares > 0 ? 100 * sum ** 2 / (values.length * squares) : null;
    }).filter(value => value != null) as number[];
    return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  };
  const originalGroups = new Map<string, number[]>();
  units.forEach((unit, index) => { const identity = originalExecutiveIdentity(input, unit.key, options.level); originalGroups.set(identity.id, [...(originalGroups.get(identity.id) ?? []), index]); });
  const warnings = [];
  const balanceBefore = balance([...originalGroups.values()]), balanceAfter = balance(groups);
  if (balanceBefore != null && balanceAfter != null && balanceAfter < balanceBefore - .1) warnings.push('O equilíbrio dos critérios selecionados ficou menor que o agrupamento atual dos mesmos gerentes. Revise as cargas: a coerência geográfica não comprova equilíbrio de produção.');
  if (naturalClusters > options.count) warnings.push(`Foram identificados ${naturalClusters} núcleos separados por grandes distâncias. Com ${options.count} carteiras, ao menos uma reúne núcleos distantes; revise as carteiras sinalizadas.`);
  if (minimum === 1 && options.count > 1) warnings.push('A quantidade solicitada pode exigir carteiras com apenas um gerente comercial. Reduza o número de carteiras para formar equipes maiores.');
  if (unknown.length) warnings.push(`${unknown.length} gerente(s) sem sede proposta válida foram distribuídos pela carga; a coerência geográfica desses casos precisa de revisão.`);
  if (output.some(group => group.totals.stores > units.reduce((sum, unit) => sum + unit.row.stores, 0) / options.count * 1.5)) warnings.push('Há carteira com mais de 50% acima da média de lojas. A coerência geográfica e a indivisibilidade dos gerentes podem limitar o equilíbrio.');
  return { algorithm: 'balanced-geographic-states-v2', options: { ...options }, groups: output, minimumManagers: minimum, maximumManagers: maximum,
    assignments: Object.fromEntries(output.flatMap(group => group.managerKeys.map(key => [key, group.id]))), originalGroupCount: originalGroups.size,
    balanceBefore, balanceAfter, naturalClusters, separationThresholdKm, warnings,
    criteria: result.options.metrics.map(metric => simulationMetricLabels[metric]) };
}
