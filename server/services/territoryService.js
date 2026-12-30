import { readFile } from 'node:fs/promises';
import { buildTerritoryData, previousTerritoryPeriod, territoryCoverageLayers, territoryFilterKeys } from '../domain/territory.js';
import { fetchTerritorySnapshot, fetchTerritorySimulationProduction } from '../repositories/territoryRepository.js';
import { prepareTerritorySimulation, previousSimulationPeriod } from '../domain/territorySimulation.js';

const TTL = 5 * 60_000;
const cache = new Map();
let meshPromise;
export function loadMesh() {
  if (!meshPromise) meshPromise = readFile(new URL('../data/municipios-ibge.geojson', import.meta.url), 'utf8')
    .then(JSON.parse).then((fc) => {
      if (fc.type !== 'FeatureCollection' || !fc.features?.length) throw new Error('Malha municipal indisponível.');
      return new Map(fc.features.map((feature) => [String(feature.properties.codarea), feature]));
    }).catch((error) => { meshPromise = null; throw error; });
  return meshPromise;
}

export async function getTerritorySimulationData({ user, chaveGerenciaArea, chaveCoordenacao, now = new Date() }) {
  const period = previousTerritoryPeriod(now);
  const [snapshot, mesh] = await Promise.all([
    fetchTerritorySnapshot({ period, user, chaveGerenciaArea, chaveCoordenacao }), loadMesh(),
  ]);
  const { production, ownership } = await fetchTerritorySimulationProduction({ period, user,
    previousPeriod: previousSimulationPeriod(period), storeKeys: [...new Set(snapshot.stores.map(row => String(row.chaveLoja)))],
    agencyKeys: [...new Set(snapshot.structure.map(row => String(row.codAg)))] });
  const coverage = new Map();
  const territory = buildTerritoryData({ ...snapshot, period, mesh }, coverage);
  return { ...prepareTerritorySimulation(snapshot, production, ownership, period, mesh, coverage), territory };
}

export async function getTerritoryData({ layerKeys, ...options }) {
  const { data, methods } = await cachedTerritory(options);
  return layerKeys ? territoryCoverageLayers(methods, layerKeys, await loadMesh()) : data;
}

async function cachedTerritory({ user, chaveGerenciaArea = null, chaveCoordenacao = null, preview2027 = false, refresh = false, now = new Date() }) {
  const period = previousTerritoryPeriod(now);
  chaveGerenciaArea = territoryFilterKeys(chaveGerenciaArea);
  chaveCoordenacao = territoryFilterKeys(chaveCoordenacao);
  const key = JSON.stringify([period, user?.isAdmin, user?.role, user?.funcional, user?.scope, preview2027, chaveGerenciaArea, chaveCoordenacao]);
  const existing = cache.get(key);
  if (!refresh && existing && existing.expires > Date.now()) return existing.promise;
  const entry = { expires: Date.now() + TTL, promise: null };
  entry.promise = Promise.all([
    fetchTerritorySnapshot({ period, user, chaveGerenciaArea, chaveCoordenacao, preview2027, mapMarkersAt: now }), loadMesh(),
  ]).then(([snapshot, mesh]) => {
    const methods = new Map();
    const data = buildTerritoryData({ ...snapshot, period, mesh, coverageMethods: methods });
    return { data, methods };
  })
    .catch((error) => { if (cache.get(key) === entry) cache.delete(key); throw error; });
  cache.set(key, entry);
  for (const [oldKey, value] of cache) if (value.expires <= Date.now()) cache.delete(oldKey);
  while (cache.size > 30) cache.delete(cache.keys().next().value);
  return entry.promise;
}
