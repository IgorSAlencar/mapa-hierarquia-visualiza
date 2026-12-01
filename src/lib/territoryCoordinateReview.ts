import type { SimulationData } from './territorySimulation';
import type { CoordinateOutlier } from './territorySimulationCoordinates';

export const normalizeCoordinateSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function coordinateReviewRows(input: SimulationData, suspects: CoordinateOutlier[]) {
  const managers = new Map(input.managers.map(manager => [manager.key, manager]));
  const agencies = new Map(input.agencies.map(agency => [agency.id, agency]));
  return suspects.map(row => {
    const agency = agencies.get(row.agencyId), store = agency?.stores.find(store => store.id === row.storeId), manager = managers.get(row.managerKey);
    return { ...row, reviewId: `${row.agencyId}:${row.storeId}`, position: store?.position ?? null, agencyPosition: agency?.position ?? null,
      agencyName: agency?.name ?? row.agencyId, managerName: manager?.name ?? String(row.managerKey), managerPerson: manager?.person ?? '', municipalityCode: store?.municipalityCode ?? '' };
  });
}
export type CoordinateReviewRow = ReturnType<typeof coordinateReviewRows>[number];

export function filterCoordinateReview(rows: CoordinateReviewRow[], search: string, manager: string, agency: string) {
  const term = normalizeCoordinateSearch(search.trim());
  return rows.filter(row => (manager === 'all' || String(row.managerKey) === manager) && (agency === 'all' || row.agencyId === agency)
    && normalizeCoordinateSearch(`${row.storeId} ${row.storeName} ${row.agencyId} ${row.agencyName} ${row.managerName} ${row.managerPerson}`).includes(term));
}

export function coordinateReviewGeometry(rows: CoordinateReviewRow[], selected: ReadonlySet<string>, onlySelected: boolean, focusedId: string | null) {
  const visible = (onlySelected ? rows.filter(row => selected.has(row.reviewId)) : rows).filter(row => row.position != null);
  const features: GeoJSON.Feature[] = [];
  const agencies = new Set<string>();
  for (const row of visible) {
    if (row.position) features.push({ type: 'Feature', properties: { kind: 'store', id: row.storeId, reviewId: row.reviewId, name: row.storeName, agencyId: row.agencyId,
      focused: focusedId === row.reviewId }, geometry: { type: 'Point', coordinates: row.position } });
    if (row.agencyPosition && !agencies.has(row.agencyId)) {
      agencies.add(row.agencyId);
      features.push({ type: 'Feature', properties: { kind: 'agency', id: row.agencyId, name: row.agencyName }, geometry: { type: 'Point', coordinates: row.agencyPosition } });
    }
  }
  return { data: { type: 'FeatureCollection' as const, features }, visible };
}
