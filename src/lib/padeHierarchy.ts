import type { PadeEntity, PadeHierarchyRow } from './padeTeam';
import type { PadeView } from './padePerformance';

export interface PadeHierarchySort { column: 'name' | number; direction: 'asc' | 'desc' }
export type PadeHierarchyMode = 'hierarchy' | 'commercial';

export function padeHierarchyDisplayRows(rows: PadeHierarchyRow[], view: PadeView, sort: PadeHierarchySort | null,
  mode: PadeHierarchyMode, expanded: ReadonlySet<number>, rootOrder: readonly number[] | null) {
  if (mode === 'commercial') return sortPadeHierarchyRows(rows.filter((row) => row.entityType === 3), view, sort);
  const roots = sortPadeHierarchyRows(rows.filter((row) => row.entityType === 4), view, sort);
  if (rootOrder) {
    const positions = new Map(rootOrder.map((key, index) => [key, index]));
    roots.sort((a, b) => (positions.get(a.entityKey) ?? positions.size) - (positions.get(b.entityKey) ?? positions.size));
  }
  return roots.flatMap((root) => [root, ...(expanded.has(root.entityKey)
    ? sortPadeHierarchyRows(rows.filter((row) => row.entityType === 3 && row.parentKey === root.entityKey), view, sort) : [])]);
}

export function sortPadeHierarchyRows(rows: PadeHierarchyRow[], view: PadeView, sort: PadeHierarchySort | null) {
  const result = [...rows];
  if (!sort) return result;
  const byName = (a: PadeHierarchyRow, b: PadeHierarchyRow) =>
    (a.name || a.label).localeCompare(b.name || b.label, 'pt-BR', { numeric: true, sensitivity: 'base' })
      || a.label.localeCompare(b.label, 'pt-BR', { numeric: true }) || a.entityKey - b.entityKey;
  return result.sort((a, b) => {
    if (sort.column === 'name') return (sort.direction === 'asc' ? 1 : -1) * byName(a, b);
    const am = a.products.find((product) => product.indicator === sort.column)?.[view];
    const bm = b.products.find((product) => product.indicator === sort.column)?.[view];
    const av = am?.status === 'ok' ? am.percentage : null;
    const bv = bm?.status === 'ok' ? bm.percentage : null;
    if (av == null || bv == null) return Number(av == null) - Number(bv == null) || byName(a, b);
    return (sort.direction === 'asc' ? 1 : -1) * (av - bv) || byName(a, b);
  });
}

export function padeHierarchyPath(rows: PadeHierarchyRow[], row: PadeHierarchyRow): PadeEntity[] {
  const parent = row.entityType === 3 ? rows.find((item) => item.entityType === 4 && item.entityKey === row.parentKey) : undefined;
  return (parent ? [parent, row] : [row]).map(({ entityType, entityKey, label, name, roleLabel }) =>
    ({ entityType, entityKey, label, name, roleLabel }));
}
