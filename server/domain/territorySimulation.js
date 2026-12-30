import { storeBreakEvenReached } from '../../shared/storeBreakEven.js';
import { normalizeMunicipalityCode } from './territory.js';

export function previousSimulationPeriod(period) {
  return period % 100 === 1 ? (Math.floor(period / 100) - 1) * 100 + 12 : period - 1;
}
export const SIMULATION_PRODUCTION_METRICS = {
  credit: 'vlrCred', business: 'qtdTrxNegocio', accounting: 'qtdTrxContabil',
};

/** Average the same per-store monthly values returned to the production heatmap. */
export function averageSimulationProduction(batches, period, previousPeriod) {
  const stores = new Map();
  for (const batch of batches) {
    if (![period, previousPeriod].includes(batch.period) || !(batch.metric in SIMULATION_PRODUCTION_METRICS)) continue;
    for (const row of batch.rows) {
      const id = String(row.chaveLoja ?? '').trim();
      if (!id) continue;
      if (!stores.has(id)) stores.set(id, new Map());
      const key = `${batch.period}:${batch.metric}`;
      if (!stores.get(id).has(key)) stores.get(id).set(key, new Set());
      const value = Number(row.value);
      stores.get(id).get(key).add(Number.isFinite(value) ? value : 0);
    }
  }
  return [...stores].map(([id, values]) => {
    const hasLatest = Object.keys(SIMULATION_PRODUCTION_METRICS).some(metric => values.has(`${period}:${metric}`));
    const hasPrevious = Object.keys(SIMULATION_PRODUCTION_METRICS).some(metric => values.has(`${previousPeriod}:${metric}`));
    const monthlyValue = (month, metric) => [...(values.get(`${month}:${metric}`) ?? [])].reduce((sum, value) => sum + value, 0);
    return { id, months: Number(hasLatest) + Number(hasPrevious), hasLatest, hasPrevious,
      breakEven: [previousPeriod, period].reduce((sum, month) => sum + Number(storeBreakEvenReached(monthlyValue(month, 'accounting'), monthlyValue(month, 'business'))), 0) / 2,
      ...Object.fromEntries(Object.keys(SIMULATION_PRODUCTION_METRICS).map(metric => [metric,
        [previousPeriod, period].reduce((total, month) => total + [...(values.get(`${month}:${metric}`) ?? [])].reduce((sum, value) => sum + value, 0), 0) / 2,
      ])),
    };
  });
}
const position = (lng, lat) => lng != null && lat != null && Number.isFinite(Number(lng)) && Number.isFinite(Number(lat))
  && Math.abs(Number(lng)) <= 180 && Math.abs(Number(lat)) <= 90 ? [Number(lng), Number(lat)] : null;

export function prepareTerritorySimulation(snapshot, production, ownership, period, mesh, coverage) {
  const owners = new Map(ownership.map(row => [String(row.id), Number(row.owners)]));
  const managers = new Map(); const agencies = new Map();
  const agencyPoints = new Map(snapshot.agencyPoints.map(row => [String(row.codAg), row]));
  const storePoints = new Map(snapshot.storePoints.map(row => [String(row.chaveLoja), row]));
  const metrics = new Map(production.map(row => [String(row.id), row]));
  for (const row of snapshot.structure) {
    const key = Number(row.chaveSupervisao);
    if (!managers.has(key)) managers.set(key, { key, name: row.nomeSupervisao, person: row.nomeGerenteComercial || '',
      coordinator: String(row.nomeCoordenador || '').trim(), areaManager: String(row.nomeGerenteArea || '').trim(),
      coordinatorRegion: String(row.nomeCoordenacao || '').trim(), areaRegion: String(row.nomeGerenciaArea || '').trim(),
      coordinatorKey: Number(row.chaveCoordenacao) || undefined,
      areaManagerKey: Number(row.chaveGerenciaArea) || undefined,
      seatAgencyId: row.codAgSede == null ? null : String(row.codAgSede), seatAgencyName: String(row.nomeAgSede || '').trim(),
      seatUf: String(row.seatUf || '').trim().toUpperCase() || null,
      seats: new Map() });
    const seat = position(row.seatLng, row.seatLat);
    if (seat) managers.get(key).seats.set(seat.join(':'), seat);
    const id = String(row.codAg);
    if (!agencies.has(id)) {
      const point = agencyPoints.get(id);
      agencies.set(id, { id, name: point?.nome || `Agência ${id}`, owner: key, owners: [], locked: owners.get(id) !== 1,
        position: position(point?.lng, point?.lat), uf: String(point?.uf || '').trim().toUpperCase() || null, stores: [] });
    }
    if (!agencies.get(id).owners.includes(key)) agencies.get(id).owners.push(key);
  }
  const seen = new Set(); const codes = new Set(coverage?.keys());
  for (const row of snapshot.stores) {
    const id = String(row.chaveLoja); const agencyId = String(row.codAg);
    if (seen.has(`${agencyId}:${id}`) || !agencies.has(agencyId) || !snapshot.available) continue;
    seen.add(`${agencyId}:${id}`);
    const point = storePoints.get(id); const metric = metrics.get(id);
    const municipalityCode = normalizeMunicipalityCode(row.cdMunic) ?? String(row.cdMunic ?? ''); codes.add(municipalityCode);
    agencies.get(agencyId).stores.push({ id, name: row.nome || id, agencyId, municipalityCode,
      dataEncerramentoBacen: point?.dataEncerramentoBacen ?? null,
      position: position(point?.lng, point?.lat), credit: Number(metric?.credit) || 0,
      business: Number(metric?.business) || 0, accounting: Number(metric?.accounting) || 0,
      breakEven: Number.isFinite(metric?.breakEven) ? Number(metric.breakEven) : null,
      months: Number(metric?.months) || 0 });
  }
  return { period, productionPeriods: [previousSimulationPeriod(period), period], available: snapshot.available,
    productionAvailable: production.some(row => row.hasLatest) && production.some(row => row.hasPrevious),
    managers: [...managers.values()].map(({ seats, ...manager }) => ({ ...manager, seat: seats.size === 1 ? [...seats.values()][0] : null })),
    agencies: [...agencies.values()], municipalities: { type: 'FeatureCollection', features: [...codes].filter(code => mesh.has(code))
      .map(code => ({ ...mesh.get(code), properties: { municipalityCode: code,
        ...(coverage ? { coverage: coverage.get(code) ?? null } : {}) } })) } };
}
