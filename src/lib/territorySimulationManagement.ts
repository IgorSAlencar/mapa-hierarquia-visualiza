import { straightLineKm, type SimulationAgency, type SimulationData, type SimulationResult, type SimulationStore, type Position } from './territorySimulation.ts';

export type AgencyMovement = 'received' | 'ceded' | 'maintained';
export function goodStoreMetrics(store: SimulationStore, result: SimulationResult): string[] {
  return Object.entries(result.thresholds).filter(([metric, threshold]) => {
    const value = store[metric as 'credit' | 'business' | 'accounting'];
    return value > 0 && value >= threshold;
  }).map(([metric]) => metric);
}
export function storeDistance(store: SimulationStore, seat: Position | null | undefined) {
  return store.position && seat ? straightLineKm(seat, store.position) : null;
}
export function agencyComparison(agency: SimulationAgency, input: SimulationData, result: SimulationResult) {
  const nextOwner = result.assignments[agency.id] ?? agency.owner;
  const beforeSeat = input.managers.find(manager => manager.key === agency.owner)?.seat;
  const afterSeat = result.seats[nextOwner] ?? input.managers.find(manager => manager.key === nextOwner)?.seat;
  const distance = (seat: Position | null | undefined) => {
    const excluded = new Set(result.excludedDistanceStoreIds);
    const km = agency.stores.filter(store => !excluded.has(store.id)).map(store => storeDistance(store, seat)).filter(value => value != null) as number[];
    return { averageKm: km.length ? km.reduce((a, b) => a + b, 0) / km.length : null, maximumKm: km.length ? Math.max(...km) : null, mapped: km.length };
  };
  return { agency, nextOwner, beforeSeat, afterSeat, before: distance(beforeSeat), after: distance(afterSeat),
    credit: agency.stores.reduce((sum, store) => sum + store.credit, 0),
    business: agency.stores.reduce((sum, store) => sum + store.business, 0),
    accounting: agency.stores.reduce((sum, store) => sum + store.accounting, 0),
    breakEven: agency.stores.every(store => typeof store.breakEven === 'number') ? agency.stores.reduce((sum, store) => sum + store.breakEven!, 0) : null,
    good: Object.fromEntries(Object.keys(result.thresholds).map(metric => [metric, agency.stores.filter(store => goodStoreMetrics(store, result).includes(metric)).length])),
  };
}
export type AgencyComparison = ReturnType<typeof agencyComparison>;
export function managerAgencies(rows: AgencyComparison[], key: number): (AgencyComparison & { movement: AgencyMovement })[] {
  return rows.filter(row => row.agency.owner === key || row.nextOwner === key).map(row => ({ ...row,
    movement: row.agency.owner !== key ? 'received' : row.nextOwner !== key ? 'ceded' : 'maintained',
  }));
}
