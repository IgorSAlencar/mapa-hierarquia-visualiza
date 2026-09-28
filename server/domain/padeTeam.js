import { ApiError } from './apiError.js';
import { PADE_PROGRAMS, padeScopeForUser } from './padePerformance.js';

export const TEAM_LEVELS = {
  5: { key: 'CHAVE_GERENCIA_AREA', label: 'Gerente de Gestão', description: 'DESC_GERENCIA_AREA', name: 'gaName' },
  4: { key: 'CHAVE_COORDENACAO', label: 'Gerente Comercial III', description: 'DESC_COORDENACAO', name: 'coordName' },
  3: { key: 'CHAVE_SUPERVISAO', label: 'Gerente Comercial', description: 'DESC_SUPERVISAO', name: 'supName' },
};
export const TEAM_INDICATORS = new Set(PADE_PROGRAMS.flatMap((program) => [program.indicator, ...program.children]));

export function padePaceReference(period, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  const year = Number(part('year'));
  const month = Number(part('month'));
  const day = Number(part('day'));
  if (period !== `${year}-${String(month).padStart(2, '0')}`) return null;
  return {
    periodStart: `${period}-01`,
    asOfDate: new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10),
  };
}

export function padeTeamScope(user) {
  return padeScopeForUser(user);
}

export function parseTeamQuery(query, { portfolio = false } = {}) {
  const integer = (value) => typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const entityType = query.entityType === undefined ? null : integer(query.entityType);
  const entityKey = query.entityKey === undefined ? null : integer(query.entityKey);
  if ((query.entityType !== undefined || query.entityKey !== undefined) && (!TEAM_LEVELS[entityType] || !entityKey)) {
    throw new ApiError('Entidade inválida.', { code: 'PADE_INVALID_ENTITY' });
  }
  const indicator = portfolio ? null : integer(query.indicator);
  if (!portfolio && !TEAM_INDICATORS.has(indicator)) throw new ApiError('Indicador inválido.', { code: 'PADE_INVALID_INDICATOR' });
  const level = query.level ?? 'direct';
  if (!['direct', 'commercial'].includes(level)) throw new ApiError('Nível de equipe inválido.', { code: 'PADE_INVALID_LEVEL' });
  return { entityType, entityKey, indicator, level };
}

const text = (value) => String(value ?? '').trim();
export function teamEntities(structure, type) {
  const config = TEAM_LEVELS[type];
  const entities = new Map();
  for (const row of structure) {
    const entityKey = Number(row[config.key]);
    if (!Number.isSafeInteger(entityKey) || entityKey <= 0) continue;
    if (!entities.has(entityKey)) entities.set(entityKey, {
      entityType: type, entityKey, label: text(row[config.description]) || `${config.label} ${entityKey}`,
      name: text(row[config.name]), roleLabel: config.label,
    });
  }
  return [...entities.values()].sort((a, b) => a.entityKey - b.entityKey);
}

// A estrutura de entrada ja esta restrita pelo vinculo funcional no servidor.
export function selectTeamStructure(structure, ownKeys, scope, selection) {
  if (selection.entityType === null) return structure;
  const config = TEAM_LEVELS[selection.entityType];
  const selected = structure.filter((row) => Number(row[config.key]) === selection.entityKey);
  const own = selection.entityType === scope.type && ownKeys.includes(selection.entityKey);
  if (selection.entityType > scope.type || (!own && !selected.length)) {
    throw new ApiError('Entidade não encontrada na sua equipe.', { status: 404, code: 'PADE_ENTITY_NOT_FOUND' });
  }
  return selected;
}

export function teamCoverage(items, view) {
  const evaluable = items.filter((item) => item.product[view].status === 'ok' && item.product[view].percentage !== null);
  return { total: items.length, evaluable: evaluable.length,
    achieved: evaluable.filter((item) => item.product[view].percentage >= 100).length,
    unavailable: items.length - evaluable.length };
}

function coordinates(row) {
  if (row.lng == null || row.lat == null) return null;
  const lng = Number(row.lng); const lat = Number(row.lat);
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 && (lng !== 0 || lat !== 0)
    ? [lng, lat] : null;
}

export function buildPadePortfolio(structure, agencyRows, storeRows) {
  const agencies = new Map();
  for (const row of structure) {
    const code = Number(row.COD_AG);
    if (!Number.isSafeInteger(code) || code <= 0) continue;
    const id = String(code);
    if (!agencies.has(id)) agencies.set(id, { id, name: `Agência ${id}`, municipality: '', uf: '', coordinates: null, managers: [], stores: [] });
    const manager = teamEntities([row], 3)[0];
    if (manager && !agencies.get(id).managers.some((item) => item.entityKey === manager.entityKey)) agencies.get(id).managers.push(manager);
  }
  for (const row of agencyRows) {
    const agency = agencies.get(String(Number(row.id)));
    if (!agency) continue;
    agency.name = text(row.name) || agency.name;
    agency.municipality = text(row.municipality); agency.uf = text(row.uf);
    agency.coordinates ??= coordinates(row);
  }
  const stores = new Map();
  for (const row of storeRows) {
    const agency = agencies.get(String(Number(row.agencyId)));
    const id = text(row.id);
    if (!agency || !id) continue;
    if (!stores.has(id)) {
      const store = { id, agencyId: agency.id, name: text(row.name) || `Loja ${id}`,
        municipality: text(row.municipality), uf: text(row.uf), coordinates: coordinates(row) };
      stores.set(id, store); agency.stores.push(store);
    } else stores.get(id).coordinates ??= coordinates(row);
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id, 'pt-BR', { numeric: true });
  const items = [...agencies.values()].sort(byName);
  items.forEach((agency) => agency.stores.sort(byName));
  return { generatedAt: new Date().toISOString(), basis: 'current', agencies: items,
    summary: { agencyCount: agencies.size, storeCount: stores.size,
      unmappedAgencyCount: items.filter((item) => !item.coordinates).length,
      unmappedStoreCount: [...stores.values()].filter((item) => !item.coordinates).length } };
}
