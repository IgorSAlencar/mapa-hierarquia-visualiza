import type { ManagerSimulationStats } from './territorySimulation';

export const STORE_BALANCE_TOLERANCE_PERCENT = 20;
export const STORE_BALANCE_PENALTY_WEIGHT = .15;
const tolerance = STORE_BALANCE_TOLERANCE_PERCENT / 100;

export interface StoreBalanceSnapshot {
  averageStores: number; lowerBound: number; upperBound: number;
  minimumStores: number; maximumStores: number;
  belowManagerKeys: number[]; aboveManagerKeys: number[];
}
export interface SimulationStoreBalance {
  tolerancePercent: number; penaltyWeight: number;
  before: StoreBalanceSnapshot; after: StoreBalanceSnapshot;
}

/** One manager's contribution to 0.15 × mean(squared relative excess outside the band).
 * Counts always include eligible stores without coordinates or excluded from distances.
 */
export function storeBalancePenalty(stores: number, averageStores: number, managerCount: number): number {
  if (averageStores <= 0 || managerCount <= 0) return 0;
  const relative = stores / averageStores;
  const excess = Math.max(0, 1 - tolerance - relative, relative - (1 + tolerance));
  return STORE_BALANCE_PENALTY_WEIGHT * excess ** 2 / managerCount;
}

function snapshot(rows: readonly Pick<ManagerSimulationStats, 'key' | 'stores'>[]): StoreBalanceSnapshot {
  const averageStores = rows.reduce((sum, row) => sum + row.stores, 0) / Math.max(1, rows.length);
  const lowerBound = averageStores * (1 - tolerance), upperBound = averageStores * (1 + tolerance);
  return { averageStores, lowerBound, upperBound,
    minimumStores: rows.length ? Math.min(...rows.map(row => row.stores)) : 0,
    maximumStores: rows.length ? Math.max(...rows.map(row => row.stores)) : 0,
    belowManagerKeys: rows.filter(row => row.stores < lowerBound - 1e-9).map(row => row.key),
    aboveManagerKeys: rows.filter(row => row.stores > upperBound + 1e-9).map(row => row.key) };
}

export function simulationStoreBalance(before: readonly Pick<ManagerSimulationStats, 'key' | 'stores'>[], after: readonly Pick<ManagerSimulationStats, 'key' | 'stores'>[]): SimulationStoreBalance {
  return { tolerancePercent: STORE_BALANCE_TOLERANCE_PERCENT, penaltyWeight: STORE_BALANCE_PENALTY_WEIGHT,
    before: snapshot(before), after: snapshot(after) };
}
