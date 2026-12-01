import type { TerritoryFocus, TerritoryMapState } from './territoryApi';

/** A focused portfolio takes precedence over the bulk marker toggle. */
export function territoryMarkerScope(state: TerritoryMapState | null, focus: TerritoryFocus | null) {
  const selected = new Set(state?.selectedKeys ?? []);
  const items = state?.data?.items ?? [];
  const managerKey = focus && selected.has(focus.key) && items.some(item => item.chaveSupervisao === focus.key) ? focus.key : null;
  const visibleManagerKeys = managerKey != null ? [managerKey]
    : state?.showAllPoints ? items.filter(item => selected.has(item.chaveSupervisao)).map(item => item.chaveSupervisao) : [];
  return { managerKey, visibleManagerKeys };
}

/** Map and card clicks share the same toggle, independently of region visibility. */
export function toggleTerritoryFocus(current: TerritoryFocus | null, key: number, tick: number): TerritoryFocus | null {
  return current?.key === key ? null : { key, tick };
}

/** In overlaps, keep the focused region as the target so a second click can clear it. */
export function territoryKeyAtClick(keys: number[], current: TerritoryFocus | null): number | null {
  const validKeys = keys.filter((key) => Number.isSafeInteger(key) && key > 0);
  if (current && validKeys.includes(current.key)) return current.key;
  return validKeys[0] ?? null;
}

/** Current/proposed view changes keep the focus on the same simulation baseline. */
export function territoryFocusAfterMapChange(current: TerritoryFocus | null, previous: TerritoryMapState | null, next: TerritoryMapState | null): TerritoryFocus | null {
  if (!current || !next?.selectedKeys.includes(current.key) || previous?.filterKey !== next.filterKey) return null;
  const sameSimulation = previous?.presentation === 'simulation' && next.presentation === 'simulation'
    && previous.filterKey === next.filterKey && previous.simulationComparison != null
    && previous.simulationComparison.current === next.simulationComparison?.current;
  return previous?.data === next.data || sameSimulation ? current : null;
}
