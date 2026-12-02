import type { ManagerSimulationStats, Position, SimulationData, SimulationResult } from './territorySimulation';
import { straightLineKm, simulationMetricLabels } from './territorySimulation.ts';
import { simulationStateDistribution } from './territorySimulationStates.ts';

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
  algorithm: 'geographic-neighbours-v1'; options: ExecutiveOptions; groups: ExecutivePortfolio[]; assignments: Record<number, string>;
  originalGroupCount: number; balanceBefore: number | null; balanceAfter: number | null;
  naturalClusters: number; separationThresholdKm: number; warnings: string[]; criteria: string[];
}
const colors = ['#2563eb', '#0f766e', '#9333ea', '#ea580c', '#be185d', '#0284c7', '#65a30d', '#a16207'];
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
  const total = dimensions.map((_, d) => vectors.reduce((sum, values) => sum + values[d], 0));
  const scales = dimensions.map((_, d) => vectors.reduce((sum, values) => sum + Math.abs(values[d]), 0) / options.count);
  const usableDimensions = dimensions.map((_, index) => scales[index] > 1e-9 ? index : -1).filter(index => index >= 0);
  const distances = units.map(a => units.map(b => a.seat && b.seat ? straightLineKm(a.seat, b.seat) : 0));
  const located = units.flatMap((unit, index) => unit.seat ? [index] : []), unknown = units.flatMap((unit, index) => !unit.seat ? [index] : []);
  const diameter = Math.max(1, ...distances.map(row => Math.max(...row)));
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
  const cuts = new Set(major.slice(0, Math.max(0, Math.min(options.count, located.length) - 1)).map(edge => edge.index));
  const protectedCuts = new Set(cuts);
  const components = (blocked: Set<number>) => {
    const adjacency = new Map(located.map(index => [index, [] as number[]]));
    edges.forEach((edge, index) => { if (!blocked.has(index)) { adjacency.get(edge.a)!.push(edge.b); adjacency.get(edge.b)!.push(edge.a); } });
    const remaining = new Set(located), groups: number[][] = [];
    while (remaining.size) {
      const first = remaining.values().next().value!, group: number[] = [], queue = [first]; remaining.delete(first);
      for (let at = 0; at < queue.length; at++) { const key = queue[at]; group.push(key); for (const next of adjacency.get(key)!) if (remaining.delete(next)) queue.push(next); }
      groups.push(group.sort((a, b) => a - b));
    }
    return groups;
  };
  const objective = (groups: number[][]) => {
    let load = 0, geography = 0;
    for (const group of groups) {
      load += .25 * ((group.length - units.length / options.count) / Math.max(1, units.length / options.count)) ** 2;
      for (const d of usableDimensions) load += ((group.reduce((sum, index) => sum + vectors[index][d], 0) - total[d] / options.count) / scales[d]) ** 2 / Math.max(1, usableDimensions.length);
      let pairs = 0, span = 0;
      for (let a = 0; a < group.length; a++) for (let b = a + 1; b < group.length; b++) { const km = distances[group[a]][group[b]]; pairs += km ** 2; span = Math.max(span, km); }
      geography += pairs / Math.max(1, group.length) / diameter ** 2 + .25 * (span / diameter) ** 2;
      if (options.maximumSpanKm != null && span > options.maximumSpanKm) load += 1_000_000 * ((span - options.maximumSpanKm) / options.maximumSpanKm) ** 2;
    }
    return .65 * load / options.count + .35 * geography / Math.max(1, located.length);
  };
  const locatedTarget = Math.min(options.count, located.length);
  while (cuts.size < locatedTarget - 1) {
    let best: number | null = null, cost = Infinity;
    edges.forEach((_, index) => {
      if (cuts.has(index)) return;
      const next = new Set(cuts); next.add(index); const score = objective(components(next));
      if (score < cost - 1e-10) { cost = score; best = index; }
    });
    if (best == null) break; cuts.add(best);
  }
  let groups = components(cuts);
  for (const index of unknown) {
    if (groups.length < options.count) { groups.push([index]); continue; }
    let best = 0, cost = Infinity;
    groups.forEach((_, group) => { const next = groups.map((items, at) => at === group ? [...items, index] : items); const score = objective(next); if (score < cost) { best = group; cost = score; } });
    groups[best].push(index);
  }
  // Only adjacent boundary managers may move. A group cannot jump across a geographic gap to chase equal totals.
  const adjacency = new Map(units.map((_, index) => [index, [] as number[]]));
  edges.forEach((edge, index) => { if (!protectedCuts.has(index)) { adjacency.get(edge.a)!.push(edge.b); adjacency.get(edge.b)!.push(edge.a); } });
  const connected = (items: number[]) => {
    const mapped = items.filter(index => units[index].seat);
    if (mapped.length < 2) return true;
    const allowed = new Set(mapped), seen = new Set([mapped[0]]), queue = [mapped[0]];
    for (let at = 0; at < queue.length; at++) for (const next of adjacency.get(queue[at])!) if (allowed.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
    return seen.size === mapped.length;
  };
  for (let pass = 0; pass < 12; pass++) {
    let changed = false, cost = objective(groups);
    for (let index = 0; index < units.length; index++) {
      const from = groups.findIndex(group => group.includes(index));
      if (groups[from].length <= 1) continue;
      const receivers = units[index].seat ? [...new Set(adjacency.get(index)!.map(neighbor => groups.findIndex(group => group.includes(neighbor))))] : groups.map((_, i) => i);
      for (const to of receivers) {
        if (to === from) continue;
        const next = groups.map((group, at) => at === from ? group.filter(value => value !== index) : at === to ? [...group, index] : group);
        if (!connected(next[from]) || !connected(next[to])) continue;
        const score = objective(next);
        if (score < cost - 1e-9) { groups = next; cost = score; changed = true; break; }
      }
    }
    if (!changed) break;
  }
  const stateRows = new Map(simulationStateDistribution(input, result).members.map(row => [row.key, row]));
  groups.sort((a, b) => Math.min(...a.map(index => units[index].seat?.[0] ?? Infinity)) - Math.min(...b.map(index => units[index].seat?.[0] ?? Infinity)) || units[Math.min(...a)].key - units[Math.min(...b)].key);
  const output = groups.map((indices, number): ExecutivePortfolio => {
    const members = indices.map(index => units[index]), mapped = indices.filter(index => units[index].seat);
    let reference: number | null = null, sum = Infinity, span = 0;
    for (const index of mapped) { const distance = mapped.reduce((total, other) => total + distances[index][other], 0); if (distance < sum) { reference = index; sum = distance; }
      for (const other of mapped) span = Math.max(span, distances[index][other]); }
    const groupWarnings: string[] = [];
    const hasGap = edges.some(edge => major.some(gap => gap.a === edge.a && gap.b === edge.b) && indices.includes(edge.a) && indices.includes(edge.b));
    if (hasGap) groupWarnings.push('Reúne núcleos geográficos separados; considere aumentar o número de carteiras.');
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
      color: colors[number % colors.length], managerKeys: members.map(member => member.key).sort((a, b) => a - b), totals: executiveTotals(members.map(member => member.row)),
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
  if (unknown.length) warnings.push(`${unknown.length} gerente(s) sem sede proposta válida foram distribuídos pela carga; a coerência geográfica desses casos precisa de revisão.`);
  if (output.some(group => group.totals.stores > units.reduce((sum, unit) => sum + unit.row.stores, 0) / options.count * 1.5)) warnings.push('Há carteira com mais de 50% acima da média de lojas. A coerência geográfica e a indivisibilidade dos gerentes podem limitar o equilíbrio.');
  return { algorithm: 'geographic-neighbours-v1', options: { ...options }, groups: output,
    assignments: Object.fromEntries(output.flatMap(group => group.managerKeys.map(key => [key, group.id]))), originalGroupCount: originalGroups.size,
    balanceBefore, balanceAfter, naturalClusters, separationThresholdKm, warnings,
    criteria: result.options.metrics.map(metric => simulationMetricLabels[metric]) };
}
