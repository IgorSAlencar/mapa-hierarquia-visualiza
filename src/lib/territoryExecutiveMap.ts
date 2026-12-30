import type { TerritoryData, TerritoryPointFilter } from './territoryApi';
import type { SimulationData, SimulationResult } from './territorySimulation';
import { registeredStoreUf } from './territoryExecutiveStates.ts';
import { validSeatUf } from './territorySimulationStates.ts';
import { originalExecutiveIdentity, type ExecutiveLevel } from './territoryExecutivePortfolios.ts';
import { assignTerritoryColors } from '../../shared/territoryColors.js';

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

export interface CurrentExecutiveMapGroup { id: string; name: string; color: string; managerKeys: number[] }

/** One stable palette for the registered hierarchy, shared by map geometry, seat pins and legend. */
export function executiveCurrentMapGroups(input: SimulationData, level: ExecutiveLevel): CurrentExecutiveMapGroup[] {
  const groups = new Map<string, { name: string; managers: typeof input.managers }>();
  for (const manager of input.managers) {
    const { id, name } = originalExecutiveIdentity(input, manager.key, level);
    if (!groups.has(id)) groups.set(id, { name, managers: [] });
    groups.get(id)!.managers.push(manager);
  }
  const entries = [...groups].sort(([a], [b]) => a.localeCompare(b));
  const palette = assignTerritoryColors(entries.map(([, { managers }], index) => {
    const seats = managers.flatMap(manager => manager.seat?.every(Number.isFinite) ? [manager.seat] : []);
    return { key: index + 1, position: seats.length ? [0, 1].map(axis => seats.reduce((sum, seat) => sum + seat[axis], 0) / seats.length) : null };
  }));
  return entries.map(([id, { name, managers }], index) => ({ id, name, color: palette.get(index + 1)!, managerKeys: managers.map(manager => manager.key) }));
}

/** An explicit level works before organizing new portfolios; the default preserves existing proposal presentation. */
export function executiveCurrentMapColors(data: TerritoryData, input: SimulationData, result: SimulationResult, level?: ExecutiveLevel): TerritoryData {
  const selectedLevel = level ?? result.executiveProposal?.options.level;
  if (!selectedLevel) return data;
  const areaGroups = executiveCurrentMapGroups(input, selectedLevel);
  const colors = new Map(areaGroups.flatMap(group => group.managerKeys.map(key => [key, group.color] as const)));
  return { ...data, areaGroups, items: data.items.map(item => ({ ...item, color: colors.get(item.chaveSupervisao) ?? item.color })),
    areas: { ...data.areas, features: data.areas.features.map(feature => ({ ...feature,
      properties: { ...feature.properties, compare_color: colors.get(Number(feature.properties?.chave_supervisao)) ?? feature.properties?.compare_color } })) } };
}
/** Recolor cached proposal geometry without rebuilding municipal unions or changing any business points. */
export function executiveMapColors(data: TerritoryData, result: SimulationResult): TerritoryData {
  if (!result.executiveProposal) return data;
  const colors = new Map(result.executiveProposal.groups.flatMap(group => group.managerKeys.map(key => [key, group.color] as const)));
  const features = (collection: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection => ({ ...collection, features: collection.features.map(feature => {
    const color = colors.get(Number(feature.properties?.chave_supervisao));
    return color ? { ...feature, properties: { ...feature.properties, compare_color: color } } : feature;
  }) });
  return { ...data, areaGroups: result.executiveProposal.groups, items: data.items.map(item => ({ ...item, color: colors.get(item.chaveSupervisao) ?? item.color })),
    areas: features(data.areas), storePoints: features(data.storePoints), agencyPoints: features(data.agencyPoints) };
}
