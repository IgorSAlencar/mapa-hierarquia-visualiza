import { municipalityArea, territoryFeature } from '../../shared/territoryGeometry.js';
import { enclosedMunicipalities, territoryCoverage } from './territoryCoverage.js';
export { municipalityArea };
import { assignTerritoryColors } from '../../shared/territoryColors.js';
import { territoryRadius } from '../../shared/territoryRadius.js';

export function previousTerritoryPeriod(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === 'year').value);
  const month = Number(parts.find((part) => part.type === 'month').value);
  return month === 1 ? (year - 1) * 100 + 12 : year * 100 + month - 1;
}

export function canCompareTerritories(user) {
  return Boolean(user?.isAdmin || ['gerente_area', 'coordenador'].includes(user?.role));
}

/** Accept legacy scalar filters and multiple keys from comma-separated or repeated query parameters. */
export function territoryFilterKeys(value) {
  if (value == null) return [];
  const entries = Array.isArray(value) ? value : [value];
  if (entries.some(entry => typeof entry !== 'string' && typeof entry !== 'number')) throw new Error('Filtro de estrutura inválido.');
  const parts = entries.flatMap(entry => String(entry).split(',').map(part => part.trim()));
  if (parts.length === 0) return [];
  if (parts.length > 200 || parts.some(part => !/^\d+$/.test(part) || Number(part) <= 0 || Number(part) > 2147483647)) {
    throw new Error('Filtro de estrutura inválido.');
  }
  return [...new Set(parts.map(Number))].sort((a, b) => a - b);
}

const UF_CODES = new Set(['11','12','13','14','15','16','17','21','22','23','24','25','26','27','28','29','31','32','33','35','41','42','43','50','51','52','53']);
export function normalizeMunicipalityCode(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(raw)) return null;
  const number = Number(raw);
  if (!Number.isSafeInteger(number) || number <= 0) return null;
  const code = String(number);
  return /^\d{7}$/.test(code) && UF_CODES.has(code.slice(0, 2)) ? code : null;
}

function featureCollection(features) { return { type: 'FeatureCollection', features }; }
// The structure uses numeric codes, while a store can retain leading zeroes.
const agencyKey = value => String(value ?? '').trim().replace(/^0+(?=\d+$)/, '');
function coordinate(lng, lat) {
  if (lng == null || lat == null || String(lng).trim() === '' || String(lat).trim() === '') return null;
  const point = [Number(lng), Number(lat)];
  return point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? point : null;
}

function pointFeatures(rows, managers, kind) {
  const seen = new Set();
  return featureCollection((rows ?? []).flatMap((row) => {
    const key = Number(row.chaveSupervisao);
    const id = String(kind === 'store' ? row.chaveLoja : row.codAg);
    const position = coordinate(row.lng, row.lat);
    const identity = `${key}:${id}`;
    if (!managers.has(key) || !id || seen.has(identity) || !position) return [];
    seen.add(identity);
    return [{ type: 'Feature', properties: { chave_supervisao: key, id, nome: String(row.nome || id), kind,
      codAg: kind === 'store' ? String(row.codAg ?? '') : id,
      ...(kind === 'store' ? {
        hasPortfolioActivity: Boolean(row.hasPortfolioActivity),
        tipoPosto: row.tipoPosto,
        dataEncerramentoBacen: row.dataEncerramentoBacen ?? null,
        dataBloqueio: row.dataBloqueio ?? null,
      } : {}),
      gerenteComercial: managers.get(key).gerenteComercial, descSupervisao: managers.get(key).nome },
      geometry: { type: 'Point', coordinates: position } }];
  }));
}
export function partnerAreas(rows, mesh) {
  const linked = new Map();
  const groups = new Map();
  for (const { codMult, cdMunic } of rows) {
    const code = normalizeMunicipalityCode(cdMunic);
    if (!code || codMult == null) continue;
    if (!groups.has(codMult)) groups.set(codMult, []);
    groups.get(codMult).push(code);
    if (!linked.has(code)) linked.set(code, new Set());
    linked.get(code).add(codMult);
  }
  for (const [code, key] of enclosedMunicipalities(linked, mesh)) groups.get(key).push(code);
  const areas = {};
  for (const [codMult, codes] of groups) {
    const geometry = municipalityArea(codes, mesh);
    if (geometry) areas[codMult] = { type: 'Feature', properties: { codMult }, geometry };
  }
  return areas;
}

export function buildTerritoryData({ period, available, structure, stores, storePoints = [], agencyPoints = [], optionsStructure = structure, mesh, preview2027 = false, coverageVotes, coverageMethods }, simulationMesh = null) {
  const colorNodes = new Map();
  for (const row of [...optionsStructure, ...structure]) {
    const key = Number(row.chaveSupervisao);
    const position = coordinate(row.seatLng, row.seatLat);
    const existing = colorNodes.get(key);
    // Deterministic even if repeated structure rows arrive in another order.
    if (!existing || position && (!existing.position || position[0] < existing.position[0]
      || position[0] === existing.position[0] && position[1] < existing.position[1])) colorNodes.set(key, {
      key, position, group: `${row.chaveGerenciaArea ?? ''}:${row.chaveCoordenacao ?? ''}`,
    });
  }
  const colors = assignTerritoryColors([...colorNodes.values()]);
  const managers = new Map();
  const previewSeats = new Map();
  const agencies = new Set();
  for (const row of structure) {
    const key = Number(row.chaveSupervisao);
    if (!Number.isSafeInteger(key) || key <= 0) continue;
    if (!managers.has(key)) managers.set(key, {
      chaveSupervisao: key, nome: String(row.nomeSupervisao || `Gerente Comercial ${key}`),
      chaveCoordenacao: Number(row.chaveCoordenacao) || null,
      chaveGerenciaArea: Number(row.chaveGerenciaArea) || null,
      gerenteComercial: String(row.nomeGerenteComercial || '').trim(), color: colors.get(key),
      agencies: new Set(), stores: new Map(), municipalities: new Set(), unmappedStores: new Set(), seats: new Map(),
    });
    const seat = coordinate(row.seatLng, row.seatLat);
    if (seat) managers.get(key).seats.set(seat.join(':'), seat);
    if (preview2027 && seat && !previewSeats.has(key)) {
      previewSeats.set(key, {
        id: `preview-2027-seat-${key}`, kind: 'supervisor', commercialLevel: 'supervisor',
        nome: managers.get(key).nome, personName: managers.get(key).gerenteComercial,
        chaveEntidade: key, chaveGerenciaArea: row.chaveGerenciaArea, chaveCoordenacao: row.chaveCoordenacao,
        codAg: row.codAgSede == null ? null : String(row.codAgSede), lngLat: seat,
      });
    }
    const agency = agencyKey(row.codAg);
    managers.get(key).agencies.add(agency);
    agencies.add(agency);
  }
  const allStores = new Set();
  const allMunicipalities = new Set();
  const unmappedStores = new Set();
  const missingGeometryCodes = new Set();
  const municipalityManagers = new Map();
  // A redistribution can make a previously exclusive municipality shared.
  const municipalityLabels = {};
  for (const row of stores) {
    const manager = managers.get(Number(row.chaveSupervisao));
    if (!manager || !available) continue;
    const store = String(row.chaveLoja ?? '').trim();
    if (!store || (row.codAg != null && !manager.agencies.has(agencyKey(row.codAg)))) continue;
    const code = normalizeMunicipalityCode(row.cdMunic);
    manager.stores.set(store, code);
    allStores.add(store);
    if (code) {
      manager.municipalities.add(code);
      allMunicipalities.add(code);
      if (!municipalityLabels[code]) {
        const name = String(row.municipio ?? '').trim();
        const uf = String(row.uf ?? '').trim().toUpperCase();
        if (name && uf) municipalityLabels[code] = `${name}/${uf}`;
      }
      if (!municipalityManagers.has(code)) municipalityManagers.set(code, new Map());
      const owners = municipalityManagers.get(code);
      if (!owners.has(manager.chaveSupervisao)) owners.set(manager.chaveSupervisao, new Set());
      owners.get(manager.chaveSupervisao).add(store);
    }
    if (!code || !mesh.has(code)) {
      manager.unmappedStores.add(store);
      unmappedStores.add(store);
      if (code) missingGeometryCodes.add(code);
    }
  }

  // A ausência de indicadores na competência dos cartões não invalida os marcadores.
  const mappedStores = pointFeatures(storePoints, managers, 'store');
  const storesByManager = new Map();
  // Inspect raw eligible positions before marker deduplication hides conflicts.
  for (const point of storePoints ?? []) {
    const key = Number(point.chaveSupervisao);
    const manager = managers.get(key);
    const id = String(point.chaveLoja ?? '').trim();
    if (!manager?.stores.has(id) || (point.codAg != null && !manager.agencies.has(agencyKey(point.codAg)))) continue;
    if (!storesByManager.has(key)) storesByManager.set(key, []);
    storesByManager.get(key).push({ id, position: coordinate(point.lng, point.lat), municipalityCode: manager.stores.get(id) });
  }
  const votes = coverageVotes ?? [...managers.values()].flatMap(manager =>
    [...manager.stores.values()].map(cdMunic => ({ cdMunic, chaveSupervisao: manager.chaveSupervisao,
      codAg: manager.agencies.values().next().value, activeCount: 1 })));
  const coverage = territoryCoverage(available ? votes : [], mesh, managers, normalizeMunicipalityCode);
  const coverageSummary = { active: 0, history: 0, boundary: 0, island: 0 };
  const byManager = new Map();
  for (const [code, decision] of coverage) {
    coverageSummary[decision.method]++;
    coverageMethods?.set(code, { key: decision.key, method: decision.method });
    if (!byManager.has(decision.key)) byManager.set(decision.key, []);
    byManager.get(decision.key).push(code);
    if (simulationMesh) simulationMesh.set(code, {
      source: decision.source, method: decision.method,
      ...(code === decision.source ? { votes: decision.votes } : {}),
    });
  }
  const features = [];
  const items = [...managers.values()].sort((a, b) => a.chaveSupervisao - b.chaveSupervisao).map((manager) => {
    const municipalityCodes = [...manager.municipalities].sort();
    const codes = (byManager.get(manager.chaveSupervisao) ?? []).sort();
    const feature = territoryFeature(manager, codes, mesh);
    if (feature) features.push(feature);
    return {
      chaveSupervisao: manager.chaveSupervisao, nome: manager.nome,
      chaveCoordenacao: manager.chaveCoordenacao, chaveGerenciaArea: manager.chaveGerenciaArea,
      gerenteComercial: manager.gerenteComercial, color: manager.color,
      municipalityCount: municipalityCodes.length, storeCount: manager.stores.size,
      agencyCount: manager.agencies.size, unmappedStoreCount: manager.unmappedStores.size,
      municipalityCodes,
      storeRadius: territoryRadius(manager.seats.size === 1 ? manager.seats.values().next().value : null,
        storesByManager.get(manager.chaveSupervisao) ?? [], mesh),
    };
  });
  // Keep one feature per shared municipality, so a click can identify every owner.
  const sharedFeatures = [...municipalityManagers.entries()].flatMap(([code, owners]) => {
    if (owners.size < 2 || !coverage.has(code)) return [];
    return [{ ...mesh.get(code), id: code, properties: {
      municipalityCode: code, leaderKey: coverage.get(code).key, managerKeys: [...owners.keys()].sort((a, b) => a - b),
      activeStores: Object.fromEntries([...owners].map(([key, ids]) => [key, ids.size])),
    } }];
  });
  const gerencias = new Map();
  const coordenacoes = new Map();
  for (const row of optionsStructure) {
    if (Number(row.chaveGerenciaArea) > 0) gerencias.set(Number(row.chaveGerenciaArea), {
      chave: Number(row.chaveGerenciaArea), descricao: String(row.nomeGerenciaArea || `Gestão ${row.chaveGerenciaArea}`),
    });
    if (Number(row.chaveCoordenacao) > 0) coordenacoes.set(Number(row.chaveCoordenacao), {
      chave: Number(row.chaveCoordenacao), descricao: String(row.nomeCoordenacao || `GC III ${row.chaveCoordenacao}`),
      chaveGerenciaArea: Number(row.chaveGerenciaArea),
    });
  }
  const byName = (a, b) => String(a.descricao).localeCompare(String(b.descricao), 'pt-BR');
  return {
    period, available, coverageSummary, generatedAt: new Date().toISOString(),
    ...(preview2027 ? { preview2027: true, previewSeats: [...previewSeats.values()] } : {}),
    summary: { managerCount: items.length, municipalityCount: allMunicipalities.size,
      storeCount: allStores.size, agencyCount: agencies.size, unmappedStoreCount: unmappedStores.size },
    missingGeometryCodes: [...missingGeometryCodes].sort(),
    options: { gerencias: [...gerencias.values()].sort(byName), coordenacoes: [...coordenacoes.values()].sort(byName) },
    items, municipalityLabels, areas: featureCollection(features), sharedMunicipalities: featureCollection(sharedFeatures),
    storePoints: mappedStores,
    agencyPoints: pointFeatures(agencyPoints, managers, 'agency'),
  };
}

// Split the authorized winners after the election. Filtering the votes would
// incorrectly transfer shared municipalities to a runner-up.
export function territoryCoverageLayers(coverageMethods, keys, mesh) {
  const selected = new Set(keys);
  const groups = { active: [], history: [], neighbor: [] };
  let islands = 0;
  for (const [code, { key, method }] of coverageMethods) {
    if (!selected.has(key)) continue;
    if (method === 'island') islands++;
    groups[method === 'island' || method === 'boundary' ? 'neighbor' : method].push(code);
  }
  return featureCollection(Object.entries(groups).flatMap(([method, codes]) => {
    if (!codes.length) return [];
    return [{ type: 'Feature', geometry: municipalityArea(codes, mesh),
      properties: { method, count: codes.length, islands: method === 'neighbor' ? islands : 0 } }];
  }));
}
