import type { Position, SimulationData, SimulationResult } from './territorySimulation';

export function straightLineKm(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const h = Math.sin((a[1] - b[1]) * rad / 2) ** 2
    + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((a[0] - b[0]) * rad / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

/** Always compare with the registered original seat, including across consolidation rounds. */
export function seatMoveWithinLimit(original: Position | null | undefined, proposed: Position, maximumKm?: number | null): boolean {
  return maximumKm == null || Boolean(original && straightLineKm(original, proposed) <= maximumKm + 1e-7);
}

export interface CoordinateOutlier {
  storeId: string; storeName: string; agencyId: string; managerKey: number;
  distanceFromClusterKm: number; nearestAgencyKm: number | null; thresholdKm: number;
}
const quantile = (values: number[], fraction: number) => {
  const sorted = [...values].sort((a, b) => a - b), at = (sorted.length - 1) * fraction;
  return sorted[Math.floor(at)] + (sorted[Math.ceil(at)] - sorted[Math.floor(at)]) * (at % 1);
};

/** A conservative anomaly signal, never a correction of a store's actual position. */
export function simulationCoordinateOutliers(data: SimulationData, keys: readonly number[]): CoordinateOutlier[] {
  const selected = new Set(keys), output: CoordinateOutlier[] = [];
  for (const manager of data.managers.filter(manager => selected.has(manager.key))) {
    const agencies = data.agencies.filter(agency => agency.owner === manager.key && !agency.locked);
    const stores = [...new Map(agencies.flatMap(agency => agency.stores).filter(store => store.position).map(store => [store.id, store])).values()];
    // Small or broadly dispersed portfolios are insufficient evidence for discarding a point.
    if (stores.length < 20) continue;
    const center: Position = [quantile(stores.map(store => store.position![0]), .5), quantile(stores.map(store => store.position![1]), .5)];
    const distances = stores.map(store => straightLineKm(center, store.position!));
    const median = quantile(distances, .5), q1 = quantile(distances, .25), q3 = quantile(distances, .75);
    const mad = quantile(distances.map(distance => Math.abs(distance - median)), .5);
    const threshold = Math.max(100, q3 + 3 * (q3 - q1), median + 6 * 1.4826 * mad, median * 3);
    const anchors = agencies.flatMap(agency => agency.position ? [agency.position] : []);
    const candidates = stores.flatMap((store, index) => {
      const nearestAgencyKm = anchors.length ? Math.min(...anchors.map(anchor => straightLineKm(anchor, store.position!))) : null;
      return distances[index] > threshold && (nearestAgencyKm == null || nearestAgencyKm > 100)
        ? [{ storeId: store.id, storeName: store.name, agencyId: store.agencyId, managerKey: manager.key,
          distanceFromClusterKm: distances[index], nearestAgencyKm, thresholdKm: threshold }] : [];
    });
    // Never trim a sizeable remote territory or select an arbitrary subset of its stores.
    if (candidates.length <= Math.floor(stores.length * .1)) output.push(...candidates);
  }
  return output.sort((a, b) => b.distanceFromClusterKm - a.distanceFromClusterKm || a.storeId.localeCompare(b.storeId));
}

export function simulationDistanceAudit(data: SimulationData, result: SimulationResult) {
  const excluded = new Set(result.excludedDistanceStoreIds);
  return result.before.map(row => {
    const manager = data.managers.find(manager => manager.key === row.key)!;
    const portfolio = (proposed: boolean) => data.agencies.filter(agency => result.assignments[agency.id] != null
      && (proposed ? result.assignments[agency.id] : agency.owner) === manager.key).flatMap(agency => agency.stores);
    const measure = (proposed: boolean, adjusted: boolean) => {
      const seat = proposed ? result.seats[manager.key] : manager.seat;
      const values = portfolio(proposed).filter(store => store.position && (!adjusted || !excluded.has(store.id)))
        .flatMap(store => seat ? [straightLineKm(seat, store.position!)] : []);
      return { averageKm: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
        maximumKm: values.length ? Math.max(...values) : null, minimumKm: values.length ? Math.min(...values) : null, count: values.length };
    };
    return { key: manager.key, currentRaw: measure(false, false), currentUsed: measure(false, true), proposedRaw: measure(true, false), proposedUsed: measure(true, true) };
  });
}
