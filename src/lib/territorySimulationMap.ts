import { union } from 'polyclip-ts';
import type { TerritoryData } from './territoryApi';
import { straightLineKm, type SimulationData, type SimulationResult } from './territorySimulation.ts';

export function territorySimulationPreview(base: TerritoryData, input: SimulationData, result: SimulationResult): TerritoryData {
  const agencies = new Map(input.agencies.map(agency => [agency.id, agency]));
  const managers = new Map(base.items.map(manager => [manager.chaveSupervisao, manager]));
  const owner = (id: string) => result.assignments[id] ?? agencies.get(id)?.owner;
  const points = (collection: GeoJSON.FeatureCollection, kind: 'store' | 'agency'): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection', features: collection.features.map(feature => {
      const id = String(kind === 'store' ? feature.properties?.codAg : feature.properties?.id);
      const key = result.assignments[id];
      if (key == null) return feature;
      const manager = managers.get(key);
      return { ...feature, properties: { ...feature.properties, chave_supervisao: key, gerenteComercial: manager?.gerenteComercial,
        descSupervisao: manager?.nome, compare_color: manager?.color, simulation: true } };
    }),
  });
  const municipalities = new Map<string, Set<number>>();
  for (const agency of input.agencies) for (const store of agency.stores) {
    if (!municipalities.has(store.municipalityCode)) municipalities.set(store.municipalityCode, new Set());
    municipalities.get(store.municipalityCode)!.add(owner(agency.id)!);
    if (agency.locked) (agency.owners ?? [agency.owner]).forEach(key => municipalities.get(store.municipalityCode)!.add(key));
  }
  const geometryByCode = new Map(input.municipalities.features.map(feature => [String(feature.properties?.municipalityCode), feature]));
  const storePoints = points(base.storePoints, 'store');
  const items = base.items.map(item => {
    const key = item.chaveSupervisao;
    const before = result.before.find(row => row.key === key), after = result.after.find(row => row.key === key);
    const codes = [...municipalities].filter(([, keys]) => keys.has(key)).map(([code]) => code).filter(Boolean);
    const seat = result.seats[key] ?? input.managers.find(manager => manager.key === key)?.seat;
    const km = storePoints.features.filter(feature => Number(feature.properties?.chave_supervisao) === key && feature.geometry.type === 'Point')
      .map(feature => seat ? straightLineKm(seat, (feature.geometry as GeoJSON.Point).coordinates as [number, number]) : null).filter(value => value != null) as number[];
    return { ...item, storeCount: item.storeCount + (after && before ? after.stores - before.stores : 0),
      agencyCount: item.agencyCount + (after && before ? after.agencies - before.agencies : 0), municipalityCodes: codes, municipalityCount: codes.length,
      storeRadius: { calculatedStoreCount: km.length, averageKm: km.length ? km.reduce((a, b) => a + b, 0) / km.length : null,
        maximumKm: km.length ? Math.max(...km) : null, minimumKm: km.length ? Math.min(...km) : null } };
  });
  const areas: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: items.flatMap(item => {
    const geometries = item.municipalityCodes.flatMap(code => {
      const geometry = geometryByCode.get(code)?.geometry;
      return geometry?.type === 'Polygon' ? [[geometry.coordinates]] : geometry?.type === 'MultiPolygon' ? [geometry.coordinates] : [];
    });
    if (!geometries.length) return [];
    return [{ type: 'Feature' as const, id: item.chaveSupervisao, properties: { chave_supervisao: item.chaveSupervisao, compare_color: item.color },
      geometry: { type: 'MultiPolygon' as const, coordinates: union(...geometries as Parameters<typeof union>) } }];
  }) };
  const sharedMunicipalities: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [...municipalities].flatMap(([code, keys]) => {
    const feature = geometryByCode.get(code);
    return keys.size > 1 && feature ? [{ ...feature, properties: { municipalityCode: code, managerKeys: [...keys] } }] : [];
  }) };
  return { ...base, generatedAt: `${base.generatedAt}:simulation`, items, areas, storePoints, agencyPoints: points(base.agencyPoints, 'agency'), sharedMunicipalities };
}

export function territorySimulationLinks(input: SimulationData, result: SimulationResult, base: TerritoryData): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const manager of input.managers) {
    const seat = result.seats[manager.key];
    if (!seat) continue;
    const color = base.items.find(item => item.chaveSupervisao === manager.key)?.color ?? '#CC092F';
    features.push({ type: 'Feature', properties: { color, chave_supervisao: manager.key, name: manager.name }, geometry: { type: 'Point', coordinates: seat } });
    for (const agency of input.agencies.filter(agency => result.assignments[agency.id] === manager.key && agency.position)) {
      features.push({ type: 'Feature', properties: { color, chave_supervisao: manager.key, moved: agency.owner !== manager.key },
        geometry: { type: 'LineString', coordinates: [seat, agency.position!] } });
    }
  }
  return { type: 'FeatureCollection', features };
}
