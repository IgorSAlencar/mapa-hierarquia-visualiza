import type { SimulationData, SimulationResult } from './territorySimulation';

export type SimulationSeatStatus = 'maintained' | 'changed' | 'absorbed';
export type SimulationManagerSort = 'name' | 'stores' | 'agencies' | 'distance' | 'credit' | 'moves';
export function simulationManagerListRows(input: SimulationData, result: SimulationResult) {
  const managers = new Map(input.managers.map(manager => [manager.key, manager]));
  const before = new Map(result.before.map(row => [row.key, row]));
  const moves = new Map<number, { received: number; ceded: number }>();
  for (const agency of input.agencies) {
    const next = result.assignments[agency.id];
    if (next == null || next === agency.owner) continue;
    const from = moves.get(agency.owner) ?? { received: 0, ceded: 0 }, to = moves.get(next) ?? { received: 0, ceded: 0 };
    from.ceded++; to.received++; moves.set(agency.owner, from); moves.set(next, to);
  }
  const removed = new Set(result.removedManagerKeys);
  return result.after.flatMap(after => {
    const manager = managers.get(after.key), current = before.get(after.key);
    if (!manager || !current) return [];
    const status: SimulationSeatStatus = removed.has(after.key) ? 'absorbed' : result.seatAgencies[after.key] != null ? 'changed' : 'maintained';
    return [{ manager, before: current, after, status, ...(moves.get(after.key) ?? { received: 0, ceded: 0 }),
      distanceReduction: current.averageKm == null || after.averageKm == null ? null : current.averageKm - after.averageKm }];
  });
}
export type SimulationManagerListRow = ReturnType<typeof simulationManagerListRows>[number];
const normalized = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function filterSimulationManagers(rows: SimulationManagerListRow[], search: string, status: SimulationSeatStatus | 'all', sort: SimulationManagerSort) {
  const term = normalized(search.trim());
  return rows.filter(row => (status === 'all' || row.status === status) && normalized(`${row.manager.name} ${row.manager.person} ${row.manager.areaRegion ?? ''} ${row.manager.coordinatorRegion ?? ''}`).includes(term))
    .sort((a, b) => {
      const byName = () => a.manager.name.localeCompare(b.manager.name, 'pt-BR');
      const value = (row: SimulationManagerListRow) => sort === 'stores' ? row.after.stores : sort === 'agencies' ? row.after.agencies
        : sort === 'credit' ? row.after.credit : sort === 'moves' ? row.received + row.ceded : row.distanceReduction;
      if (sort === 'name') return byName();
      const left = value(a), right = value(b);
      return left == null ? right == null ? byName() : 1 : right == null ? -1 : right - left || byName();
    });
}
