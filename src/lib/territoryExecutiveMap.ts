import type { TerritoryData, TerritoryPointFilter } from './territoryApi';
import type { SimulationData, SimulationResult } from './territorySimulation';
import { registeredStoreUf } from './territoryExecutiveStates.ts';
import { validSeatUf } from './territorySimulationStates.ts';

export function executiveOperationPointFilter(input: SimulationData, uf: string, result?: SimulationResult): TerritoryPointFilter {
  const matches = (value: string | null) => uf === 'unknown' ? value == null : value === uf;
  const agencies = input.agencies.filter(agency => !result || result.assignments[agency.id] != null);
  return { agencies: agencies.filter(agency => matches(validSeatUf(agency.uf))).map(agency => agency.id),
    stores: agencies.flatMap(agency => agency.stores.filter(store => matches(registeredStoreUf(store.municipalityCode))).map(store => store.id)) };
}
export function filterExecutivePoints(collection: GeoJSON.FeatureCollection | undefined, allowed?: readonly string[]) {
  if (!collection || !allowed) return collection;
  const ids = new Set(allowed); return { ...collection, features: collection.features.filter(feature => ids.has(String(feature.properties?.id))) };
}
/** Recolor cached proposal geometry without rebuilding municipal unions or changing any business points. */
export function executiveMapColors(data: TerritoryData, result: SimulationResult): TerritoryData {
  if (!result.executiveProposal) return data;
  const colors = new Map(result.executiveProposal.groups.flatMap(group => group.managerKeys.map(key => [key, group.color] as const)));
  const features = (collection: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection => ({ ...collection, features: collection.features.map(feature => {
    const color = colors.get(Number(feature.properties?.chave_supervisao));
    return color ? { ...feature, properties: { ...feature.properties, compare_color: color } } : feature;
  }) });
  return { ...data, items: data.items.map(item => ({ ...item, color: colors.get(item.chaveSupervisao) ?? item.color })),
    areas: features(data.areas), storePoints: features(data.storePoints), agencyPoints: features(data.agencyPoints) };
}
