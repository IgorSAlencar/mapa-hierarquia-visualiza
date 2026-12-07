import { distanceKm, planStoreAgencies, validCoordinates } from './storeAgencyProximity.mjs';

export const hierarchyFields = ['CHAVE_SUPERVISAO', 'DESC_SUPERVISAO', 'CHAVE_COORDENACAO',
  'DESC_COORDENACAO', 'CHAVE_GERENCIA_AREA', 'DESC_GERENCIA_AREA'];
const key = value => {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text) || BigInt(text) <= 0n) throw new Error(`Código inválido: ${text}`);
  return String(BigInt(text));
};

export function planAgencyManagers({ structure, managers, agencies }) {
  const parentByManager = new Map();
  const areaByCoordinator = new Map();
  for (const row of structure) {
    const managerKey = key(row.CHAVE_SUPERVISAO);
    const parent = Object.fromEntries(hierarchyFields.map(field => [field, row[field]]));
    const existing = parentByManager.get(managerKey);
    if (existing && JSON.stringify(existing) !== JSON.stringify(parent)) throw new Error(`Hierarquia ambígua do gerente ${managerKey}`);
    parentByManager.set(managerKey, parent);
    const coordinator = key(row.CHAVE_COORDENACAO);
    const area = key(row.CHAVE_GERENCIA_AREA);
    if (areaByCoordinator.has(coordinator) && areaByCoordinator.get(coordinator) !== area) throw new Error(`Coordenação em mais de uma área: ${coordinator}`);
    areaByCoordinator.set(coordinator, area);
  }
  const agencyByKey = new Map();
  for (const agency of agencies) {
    const agencyKey = key(agency.COD_AG);
    if (agencyByKey.has(agencyKey)) throw new Error(`Agência duplicada: ${agencyKey}`);
    agencyByKey.set(agencyKey, agency);
  }
  const candidates = managers.map(manager => {
    const managerKey = key(manager.CHAVE_SUPERVISAO);
    const parent = parentByManager.get(managerKey);
    if (!parent) throw new Error(`Gerente sem hierarquia: ${managerKey}`);
    const seat = { lat: manager.LAT, lng: manager.LON };
    const agency = agencyByKey.get(key(manager.COD_AG));
    if (!validCoordinates(seat) || !agency || !validCoordinates({ lat: agency.LATITUDE, lng: agency.LONGITUDE })
      || distanceKm(seat, { lat: agency.LATITUDE, lng: agency.LONGITUDE }) > .01) {
      throw new Error(`Sede ausente ou incoerente do gerente ${managerKey}`);
    }
    return { agencyKey: managerKey, agencyName: parent.DESC_SUPERVISAO, ...seat };
  });
  if (new Set(candidates.map(c => c.agencyKey)).size !== parentByManager.size) throw new Error('Gerente ausente ou duplicado.');
  const units = structure.map(row => {
    const agencyKey = key(row.COD_AG);
    const agency = agencyByKey.get(agencyKey);
    const point = { lat: agency?.LATITUDE, lng: agency?.LONGITUDE };
    if (!validCoordinates(point)) throw new Error(`Agência sem coordenadas válidas: ${agencyKey}`);
    return { storeKey: agencyKey, agencyKey: key(row.CHAVE_SUPERVISAO), agencyName: row.DESC_SUPERVISAO, ...point };
  });
  const nearest = planStoreAgencies(units, candidates);
  const assignments = nearest.assignments.map(row => ({ agencyKey: row.storeKey,
    previousManagerKey: Number(row.previousAgencyKey), distanceKm: row.distanceKm,
    previousDistanceKm: row.previousDistanceKm, ...parentByManager.get(row.agencyKey) }));
  const portfolios = managers.map(manager => {
    const owned = assignments.filter(row => row.CHAVE_SUPERVISAO === manager.CHAVE_SUPERVISAO);
    return { managerKey: manager.CHAVE_SUPERVISAO, seatAgencyKey: manager.COD_AG,
      agencyCount: owned.length, meanDistanceKm: owned.length ? owned.reduce((sum, row) => sum + row.distanceKm, 0) / owned.length : null,
      maxDistanceKm: owned.length ? Math.max(...owned.map(row => row.distanceKm)) : null };
  });
  const stats = nearest.summary;
  return { assignments, portfolios, summary: { agencies: assignments.length, managers: managers.length,
    changedManagers: stats.changedAgencies, managersWithoutAgencies: stats.agenciesWithoutStores,
    previousMeanDistanceKm: stats.previousMeanDistanceKm, meanDistanceKm: stats.meanDistanceKm,
    medianDistanceKm: stats.medianDistanceKm, p95DistanceKm: stats.p95DistanceKm, maxDistanceKm: stats.maxDistanceKm,
    minAgenciesPerManager: Math.min(...portfolios.map(p => p.agencyCount)), maxAgenciesPerManager: Math.max(...portfolios.map(p => p.agencyCount)) } };
}
