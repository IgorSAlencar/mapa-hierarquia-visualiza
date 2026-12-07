import type { SimulationData, SimulationManager, SimulationOptions, SimulationResult, Position } from './territorySimulation';
import { SimulationDistances } from './territorySimulationDistances.ts';
import { seatMoveWithinLimit } from './territorySimulationCoordinates.ts';
import { storeBalancePenalty } from './territorySimulationStoreBalance.ts';

export const managerGroup = (manager: SimulationManager) => String(manager.areaManagerKey ?? manager.areaManager ?? 'Escopo selecionado');

export function simulationCapacity(data: SimulationData, options: SimulationOptions, activeKeys: readonly number[]) {
  const groupKey = (manager: SimulationManager) => options.allowCrossGestao ? 'Escopo selecionado' : managerGroup(manager);
  const selected = new Set(options.managerKeys), active = new Set(activeKeys);
  const groups = new Map<string, { stores: Set<string>; count: number }>();
  for (const manager of data.managers) {
    const key = groupKey(manager), group = groups.get(key) ?? { stores: new Set<string>(), count: 0 };
    // Unselected managers retain their real portfolios and still count in their Gestão.
    if (!selected.has(manager.key) || active.has(manager.key)) group.count++;
    data.agencies.filter(agency => agency.owner === manager.key).forEach(agency => agency.stores.forEach(store => group.stores.add(store.id)));
    groups.set(key, group);
  }
  return new Map(data.managers.filter(manager => active.has(manager.key)).map(manager => {
    const group = groups.get(groupKey(manager))!;
    const target = group.stores.size / Math.max(1, group.count);
    return [manager.key, { targetStores: target, maximumStores: Math.ceil(target * (1 + (options.storeTolerancePercent ?? 20) / 100)) }];
  }));
}

/** Evacuate whole portfolios into eligible receivers before optimizing the retained team. */
export function consolidationPlans(data: SimulationData, options: SimulationOptions, current: SimulationResult, cache?: SimulationDistances) {
  const managers = new Map(data.managers.map(manager => [manager.key, manager]));
  const protectedKeys = new Set(options.protectedManagerKeys ?? []);
  const active = current.activeManagerKeys;
  const participatingStores = data.agencies.filter(agency => options.managerKeys.includes(agency.owner) && !agency.locked).flatMap(agency => agency.stores);
  const distances = cache ?? new SimulationDistances(data, options, current.excludedDistanceStoreIds);
  const eligible = data.agencies.filter(agency => !options.flexibleConsolidation || !agency.locked && options.managerKeys.includes(agency.owner));
  const portfolios = new Map(active.map(key => [key, eligible.filter(agency => (current.assignments[agency.id] ?? agency.owner) === key)]));
  const currentStoreCounts = new Map(current.after.map(row => [row.key, row.stores]));
  // The retained portfolio is shared across removal alternatives; only the incoming agencies differ.
  const portfolioDistances = new Map<number, Map<string, { sum: number; max: number }>>();
  const baseDistance = (key: number, seat: Position) => {
    const coordinate = `${seat[0]},${seat[1]}`, rows = portfolioDistances.get(key) ?? new Map();
    let value = rows.get(coordinate);
    if (!value) {
      let sum = 0, max = 0;
      for (const agency of portfolios.get(key)!) { const row = distances.at(agency, seat); sum += row.sum; max = Math.max(max, row.max); }
      value = { sum, max }; rows.set(coordinate, value); portfolioDistances.set(key, rows);
    }
    return value;
  };
  const radiusLimit = options.radiusKm ?? (options.flexibleConsolidation ? Infinity : current.radiusKm);
  const plans: { removedKey: number; assignments: Record<string, number>; seats: Record<number, Position>; seatAgencies: Record<number, string>; cost: number }[] = [];
  for (const key of active) {
    if (protectedKeys.has(key) || data.agencies.some(agency => agency.locked && (agency.owners ?? [agency.owner]).includes(key))) continue;
    const retained = active.filter(other => other !== key);
    const receivers = retained.filter(other => options.allowCrossGestao || managerGroup(managers.get(other)!) === managerGroup(managers.get(key)!));
    if (!receivers.length) continue;
    const capacity = options.flexibleConsolidation
      ? new Map(retained.map(other => [other, { targetStores: participatingStores.length / retained.length, maximumStores: Infinity }]))
      : simulationCapacity(data, options, retained);
    const assignments = { ...current.assignments }, seats = structuredClone(current.seats), seatAgencies = { ...current.seatAgencies };
    const additions = new Map<number, SimulationData['agencies']>();
    const moving = data.agencies.filter(agency => assignments[agency.id] === key).sort((a, b) => b.stores.length - a.stores.length || a.id.localeCompare(b.id));
    const averageStores = participatingStores.length / retained.length;
    const storeCounts = new Map(currentStoreCounts);
    let possible = true, cost = 0;
    for (const agency of moving) {
      if (!options.flexibleConsolidation && distances.metadata(agency).missing) { possible = false; break; }
      let best: { key: number; seat: Position; agencyId?: string; score: number; baseScore: number } | null = null;
      for (const to of receivers) {
        const incoming = [...(additions.get(to) ?? []), agency];
        const portfolio = [...portfolios.get(to)!, ...incoming];
        // Productive, flexible runs use load rather than a hard store cap; avoid rebuilding thousands of IDs per receiver.
        const count = options.flexibleConsolidation && options.productiveProximity ? 0 : new Set(portfolio.flatMap(other => other.stores.map(store => store.id))).size;
        if (!options.flexibleConsolidation && count > capacity.get(to)!.maximumStores) continue;
        const metadata = portfolio.map(other => distances.metadata(other));
        const missing = metadata.some(row => row.missing);
        const weights = metadata.reduce((sum, row) => sum + row.weight, 0);
        const load = metadata.reduce((sum, row) => sum + row.load, 0);
        const storeDelta = storeBalancePenalty(storeCounts.get(to)! + agency.stores.length, averageStores, retained.length)
          - storeBalancePenalty(storeCounts.get(to)!, averageStores, retained.length);
        const candidates = [{ position: seats[to], id: seatAgencies[to] }, ...(options.relocate && (!missing || options.flexibleConsolidation)
          ? portfolio.flatMap(other => other.position ? [{ position: other.position, id: other.id }] : []) : [])];
        for (const candidate of candidates) {
          if (!candidate.position || options.relocate && !seatMoveWithinLimit(managers.get(to)?.seat, candidate.position, options.maximumSeatMoveKm)) continue;
          const existing = baseDistance(to, candidate.position);
          let weightedKm = existing.sum, maximum = existing.max;
          for (const other of incoming) {
            const distance = distances.at(other, candidate.position);
            weightedKm += distance.sum; maximum = Math.max(maximum, distance.max);
          }
          if (maximum > radiusLimit + 1e-7) continue;
          const baseScore = options.productiveProximity
            ? options.priority / 100 * load / Math.max(1, capacity.get(to)!.targetStores)
              + (1 - options.priority / 100) * weightedKm / Math.max(1, weights * Math.max(1, current.radiusKm))
            : count / Math.max(1, capacity.get(to)!.targetStores) + weightedKm / Math.max(1, weights * Math.max(1, current.radiusKm));
          const score = baseScore + storeDelta;
          if (!best || score < best.score) best = { key: to, seat: candidate.position, agencyId: candidate.id, score, baseScore };
        }
      }
      if (!best) { possible = false; break; }
      assignments[agency.id] = best.key; seats[best.key] = best.seat;
      storeCounts.set(best.key, storeCounts.get(best.key)! + agency.stores.length);
      additions.set(best.key, [...(additions.get(best.key) ?? []), agency]);
      if (best.agencyId) seatAgencies[best.key] = best.agencyId;
      cost += best.baseScore;
    }
    if (possible) {
      // Rank complete plans with the final whole-team penalty exactly once,
      // independent of the removed load or the number of incoming agencies.
      cost += retained.reduce((sum, other) => sum + storeBalancePenalty(storeCounts.get(other)!, averageStores, retained.length), 0);
      delete seats[key]; delete seatAgencies[key];
      plans.push({ removedKey: key, assignments, seats, seatAgencies, cost });
    }
  }
  return plans.sort((a, b) => a.cost - b.cost || a.removedKey - b.removedKey);
}
