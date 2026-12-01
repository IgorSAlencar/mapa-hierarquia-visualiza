import type { SimulationData, SimulationManager, SimulationOptions, SimulationResult, Position } from './territorySimulation';
import { straightLineKm } from './territorySimulationCoordinates.ts';

export const managerGroup = (manager: SimulationManager) => String(manager.areaManagerKey ?? manager.areaManager ?? 'Escopo selecionado');

export function simulationCapacity(data: SimulationData, options: SimulationOptions, activeKeys: readonly number[]) {
  const selected = new Set(options.managerKeys), active = new Set(activeKeys);
  const groups = new Map<string, { stores: Set<string>; count: number }>();
  for (const manager of data.managers) {
    const key = managerGroup(manager), group = groups.get(key) ?? { stores: new Set<string>(), count: 0 };
    // Unselected managers retain their real portfolios and still count in their Gestão.
    if (!selected.has(manager.key) || active.has(manager.key)) group.count++;
    data.agencies.filter(agency => agency.owner === manager.key).forEach(agency => agency.stores.forEach(store => group.stores.add(store.id)));
    groups.set(key, group);
  }
  return new Map(data.managers.filter(manager => active.has(manager.key)).map(manager => {
    const group = groups.get(managerGroup(manager))!;
    const target = group.stores.size / Math.max(1, group.count);
    return [manager.key, { targetStores: target, maximumStores: Math.ceil(target * (1 + (options.storeTolerancePercent ?? 20) / 100)) }];
  }));
}

/** Evacuate whole portfolios into the same Gestão, before optimizing the retained team. */
export function consolidationPlans(data: SimulationData, options: SimulationOptions, current: SimulationResult) {
  const managers = new Map(data.managers.map(manager => [manager.key, manager]));
  const excluded = new Set(current.excludedDistanceStoreIds), protectedKeys = new Set(options.protectedManagerKeys ?? []);
  const active = current.activeManagerKeys;
  const plans: { removedKey: number; assignments: Record<string, number>; seats: Record<number, Position>; seatAgencies: Record<number, string>; cost: number }[] = [];
  for (const key of active) {
    if (protectedKeys.has(key) || data.agencies.some(agency => agency.locked && (agency.owners ?? [agency.owner]).includes(key))) continue;
    const retained = active.filter(other => other !== key);
    const receivers = retained.filter(other => managerGroup(managers.get(other)!) === managerGroup(managers.get(key)!));
    if (!receivers.length) continue;
    const capacity = simulationCapacity(data, options, retained);
    const assignments = { ...current.assignments }, seats = structuredClone(current.seats), seatAgencies = { ...current.seatAgencies };
    const moving = data.agencies.filter(agency => assignments[agency.id] === key).sort((a, b) => b.stores.length - a.stores.length || a.id.localeCompare(b.id));
    let possible = true, cost = 0;
    for (const agency of moving) {
      if (agency.stores.some(store => !store.position && !excluded.has(store.id))) { possible = false; break; }
      let best: { key: number; seat: Position; agencyId?: string; score: number } | null = null;
      for (const to of receivers) {
        const portfolio = data.agencies.filter(other => (assignments[other.id] ?? other.owner) === to).concat(agency);
        const count = new Set(portfolio.flatMap(other => other.stores.map(store => store.id))).size;
        if (count > capacity.get(to)!.maximumStores) continue;
        const stores = portfolio.flatMap(other => other.stores).filter(store => !excluded.has(store.id));
        const missing = stores.some(store => !store.position);
        const candidates = [{ position: seats[to], id: seatAgencies[to] }, ...(options.relocate && !missing
          ? portfolio.flatMap(other => other.position ? [{ position: other.position, id: other.id }] : []) : [])];
        for (const candidate of candidates) {
          if (!candidate.position) continue;
          const distances = stores.filter(store => store.position).map(store => straightLineKm(candidate.position, store.position!));
          if (Math.max(0, ...distances) > current.radiusKm + 1e-7) continue;
          const score = count / Math.max(1, capacity.get(to)!.targetStores) + distances.reduce((sum, distance) => sum + distance, 0) / Math.max(1, distances.length * Math.max(1, current.radiusKm));
          if (!best || score < best.score) best = { key: to, seat: candidate.position, agencyId: candidate.id, score };
        }
      }
      if (!best) { possible = false; break; }
      assignments[agency.id] = best.key; seats[best.key] = best.seat;
      if (best.agencyId) seatAgencies[best.key] = best.agencyId;
      cost += best.score;
    }
    if (possible) {
      delete seats[key]; delete seatAgencies[key];
      plans.push({ removedKey: key, assignments, seats, seatAgencies, cost });
    }
  }
  return plans.sort((a, b) => a.cost - b.cost || a.removedKey - b.removedKey);
}
