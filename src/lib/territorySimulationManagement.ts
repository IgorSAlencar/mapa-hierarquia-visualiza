import { straightLineKm, type SimulationAgency, type SimulationData, type SimulationManager, type SimulationResult, type SimulationStore, type Position } from './territorySimulation.ts';

export type AgencyMovement = 'received' | 'ceded' | 'maintained';
export function managerSeatMovement(manager: SimulationManager, result: Pick<SimulationResult, 'removedManagerKeys' | 'seatAgencies' | 'seats'>, drivingDistanceKm?: number | null): {
  status: 'changed' | 'maintained' | 'absorbed' | 'unknown'; distanceKm: number | null;
} {
  if (result.removedManagerKeys.includes(manager.key)) return { status: 'absorbed', distanceKm: null };
  const changedAgency = result.seatAgencies[manager.key] != null;
  const from = manager.seat, to = result.seats[manager.key] ?? (changedAgency ? null : from);
  const valid = (position: Position | null | undefined): position is Position => !!position && position.length === 2
    && position.every(Number.isFinite) && Math.abs(position[0]) <= 180 && Math.abs(position[1]) <= 90;
  if (!valid(from) || !valid(to)) return { status: changedAgency ? 'changed' : 'unknown', distanceKm: null };
  const directKm = straightLineKm(from, to);
  const distanceKm = directKm === 0 ? 0 : typeof drivingDistanceKm === 'number' && Number.isFinite(drivingDistanceKm) && drivingDistanceKm >= 0 ? drivingDistanceKm : directKm;
  return { status: changedAgency || directKm > 0 ? 'changed' : 'maintained', distanceKm };
}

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

/** A lightweight view of the same frozen values used by the manager drill-down. */
export function simulationMapManagerSummary(input: SimulationData, result: SimulationResult, key: number | null | undefined) {
  const manager = input.managers.find(row => row.key === key);
  const before = result.before.find(row => row.key === key), after = result.after.find(row => row.key === key);
  if (!manager || !before || !after) return null;
  let received = 0, ceded = 0;
  for (const agency of input.agencies) {
    const next = result.assignments[agency.id];
    if (next == null || next === agency.owner) continue;
    if (next === key) received++;
    if (agency.owner === key) ceded++;
  }
  const seat = (id: string | null | undefined, name?: string) => id ? [id, name].filter(Boolean).join(' - ') : 'Agência não informada';
  const suggested = input.agencies.find(row => row.id === result.seatAgencies[manager.key]);
  const absorbed = result.removedManagerKeys.includes(manager.key);
  return { manager, before, after, received, ceded, absorbed, productionAvailable: input.productionAvailable,
    periods: input.productionPeriods, currentSeat: seat(manager.seatAgencyId, manager.seatAgencyName),
    proposedSeat: absorbed ? 'Gerência absorvida' : suggested ? seat(suggested.id, suggested.name) : seat(manager.seatAgencyId, manager.seatAgencyName),
    seatChanged: Boolean(suggested), thresholds: result.thresholds,
    ignoredCoordinates: input.agencies.filter(agency => agency.owner === key).flatMap(agency => agency.stores)
      .filter(store => result.excludedDistanceStoreIds.includes(store.id)).length };
}
export type SimulationMapManagerSummary = NonNullable<ReturnType<typeof simulationMapManagerSummary>>;
