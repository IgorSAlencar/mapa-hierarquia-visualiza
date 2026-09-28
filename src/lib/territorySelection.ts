import type { TerritoryFocus } from './territoryApi';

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
