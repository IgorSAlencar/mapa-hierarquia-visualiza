import { union } from 'polyclip-ts';
import { assignTerritoryColors } from '../../shared/territoryColors.js';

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
function coordinate(lng, lat) {
  if (lng == null || lat == null || String(lng).trim() === '' || String(lat).trim() === '') return null;
  const point = [Number(lng), Number(lat)];
  return point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? point : null;
}

function storeRadius(manager, points) {
  const seat = manager.seats.size === 1 ? [...manager.seats.values()][0] : null;
  const result = { averageKm: null, maximumKm: null, minimumKm: null, calculatedStoreCount: 0 };
  if (!seat) return result;
  let total = 0;
  const radians = (degrees) => degrees * Math.PI / 180;
  const seen = new Set();
  for (const point of points) {
    const id = String(point.properties.id);
    if (!manager.stores.has(id) || seen.has(id)) continue;
    seen.add(id);
    const [lng, lat] = point.geometry.coordinates;
    const haversine = Math.sin(radians(lat - seat[1]) / 2) ** 2
      + Math.cos(radians(seat[1])) * Math.cos(radians(lat)) * Math.sin(radians(lng - seat[0]) / 2) ** 2;
    const km = 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, haversine))));
    total += km;
    result.maximumKm = Math.max(result.maximumKm ?? km, km);
    result.minimumKm = Math.min(result.minimumKm ?? km, km);
    result.calculatedStoreCount++;
  }
  if (result.calculatedStoreCount) result.averageKm = total / result.calculatedStoreCount;
  return result;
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
      gerenteComercial: managers.get(key).gerenteComercial, descSupervisao: managers.get(key).nome },
      geometry: { type: 'Point', coordinates: position } }];
  }));
}
function geometryCoordinates(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  throw new Error('Geometria municipal inválida.');
}

export function buildTerritoryData({ period, available, structure, stores, storePoints = [], agencyPoints = [], optionsStructure = structure, mesh, preview2027 = false }) {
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
      agencies: new Set(), stores: new Set(), municipalities: new Set(), unmappedStores: new Set(), seats: new Map(),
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
    const agency = String(row.codAg);
    managers.get(key).agencies.add(agency);
    agencies.add(agency);
  }
  const allStores = new Set();
  const allMunicipalities = new Set();
  const unmappedStores = new Set();
  const missingGeometryCodes = new Set();
  const municipalityManagers = new Map();
  for (const row of stores) {
    const manager = managers.get(Number(row.chaveSupervisao));
    if (!manager || !available) continue;
    const store = String(row.chaveLoja);
    manager.stores.add(store);
    allStores.add(store);
    const code = normalizeMunicipalityCode(row.cdMunic);
    if (code) {
      manager.municipalities.add(code);
      allMunicipalities.add(code);
      if (!municipalityManagers.has(code)) municipalityManagers.set(code, new Set());
      municipalityManagers.get(code).add(manager.chaveSupervisao);
    }
    if (!code || !mesh.has(code)) {
      manager.unmappedStores.add(store);
      unmappedStores.add(store);
      if (code) missingGeometryCodes.add(code);
    }
  }

  const mappedStores = available ? pointFeatures(storePoints, managers, 'store') : featureCollection([]);
  const storesByManager = new Map();
  for (const point of mappedStores.features) {
    const key = point.properties.chave_supervisao;
    if (!storesByManager.has(key)) storesByManager.set(key, []);
    storesByManager.get(key).push(point);
  }
  const features = [];
  const items = [...managers.values()].sort((a, b) => a.chaveSupervisao - b.chaveSupervisao).map((manager) => {
    const municipalityCodes = [...manager.municipalities].sort();
    const geometries = municipalityCodes.filter((code) => mesh.has(code))
      .map((code) => geometryCoordinates(mesh.get(code).geometry));
    if (geometries.length) {
      const coordinates = union(...geometries);
      if (!coordinates.length) throw new Error(`Não foi possível montar a área de ${manager.nome}.`);
      features.push({
        type: 'Feature', id: manager.chaveSupervisao,
        properties: { chave_supervisao: manager.chaveSupervisao, nome_supervisao: manager.nome,
          compare_color: manager.color, qtd_municipios: municipalityCodes.length,
          municipios: municipalityCodes },
        geometry: { type: 'MultiPolygon', coordinates },
      });
    }
    return {
      chaveSupervisao: manager.chaveSupervisao, nome: manager.nome,
      chaveCoordenacao: manager.chaveCoordenacao, chaveGerenciaArea: manager.chaveGerenciaArea,
      gerenteComercial: manager.gerenteComercial, color: manager.color,
      municipalityCount: municipalityCodes.length, storeCount: manager.stores.size,
      agencyCount: manager.agencies.size, unmappedStoreCount: manager.unmappedStores.size,
      municipalityCodes,
      storeRadius: storeRadius(manager, storesByManager.get(manager.chaveSupervisao) ?? []),
    };
  });
  // Keep one feature per shared municipality, so a click can identify every owner.
  const sharedFeatures = [...municipalityManagers.entries()].flatMap(([code, keys]) => {
    if (keys.size < 2 || !mesh.has(code)) return [];
    return [{ ...mesh.get(code), id: code, properties: {
      municipalityCode: code, managerKeys: [...keys].sort((a, b) => a - b),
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
    period, available, generatedAt: new Date().toISOString(),
    ...(preview2027 ? { preview2027: true, previewSeats: [...previewSeats.values()] } : {}),
    summary: { managerCount: items.length, municipalityCount: allMunicipalities.size,
      storeCount: allStores.size, agencyCount: agencies.size, unmappedStoreCount: unmappedStores.size },
    missingGeometryCodes: [...missingGeometryCodes].sort(),
    options: { gerencias: [...gerencias.values()].sort(byName), coordenacoes: [...coordenacoes.values()].sort(byName) },
    items, areas: featureCollection(features), sharedMunicipalities: featureCollection(sharedFeatures),
    storePoints: mappedStores,
    agencyPoints: pointFeatures(agencyPoints, managers, 'agency'),
  };
}
