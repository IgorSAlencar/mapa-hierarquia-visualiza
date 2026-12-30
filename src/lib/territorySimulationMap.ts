import { territoryFeature, territoryLeader } from '../../shared/territoryGeometry.js';
import { simulationStateDistribution } from './territorySimulationStates.ts';
import type { TerritoryData } from './territoryApi';
import type { SimulationData, SimulationResult } from './territorySimulation.ts';
import { territoryRadius } from '../../shared/territoryRadius.js';

export function territorySimulationCurrent(base: TerritoryData, input: SimulationData, result: SimulationResult): TerritoryData {
  const current = territorySimulationPreview(base, input, { ...result, removedManagerKeys: [], after: result.before,
    assignments: Object.fromEntries(input.agencies.filter(agency => result.assignments[agency.id] != null).map(agency => [agency.id, agency.owner])),
    seats: Object.fromEntries(input.managers.filter(manager => manager.seat).map(manager => [manager.key, manager.seat!])) });
  return { ...current, generatedAt: `${base.generatedAt}:current` };
}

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
  const municipalities = new Map<string, Map<number, Set<string>>>();
  const portfolios = new Map<number, SimulationData['agencies'][number]['stores']>();
  for (const agency of input.agencies) {
    const keys = agency.locked && agency.owners?.length ? agency.owners : [owner(agency.id)];
    for (const key of keys) {
      if (!portfolios.has(key)) portfolios.set(key, []);
      for (const store of agency.stores) {
        portfolios.get(key)!.push(store);
        if (!municipalities.has(store.municipalityCode)) municipalities.set(store.municipalityCode, new Map());
        const counts = municipalities.get(store.municipalityCode)!;
        if (!counts.has(key)) counts.set(key, new Set());
        counts.get(key)!.add(store.id);
      }
    }
  }
  const geometryByCode = new Map(input.municipalities.features.map(feature => [String(feature.properties?.municipalityCode), feature]));
  const storePoints = points(base.storePoints, 'store');
  const excluded = new Set(result.excludedDistanceStoreIds);
  const removed = new Set(result.removedManagerKeys);
  const items = base.items.filter(item => !removed.has(item.chaveSupervisao)).map(item => {
    const key = item.chaveSupervisao;
    const before = result.before.find(row => row.key === key), after = result.after.find(row => row.key === key);
    const codes = [...municipalities].filter(([, keys]) => keys.has(key)).map(([code]) => code).filter(Boolean);
    const seat = result.seats[key] ?? input.managers.find(manager => manager.key === key)?.seat;
    return { ...item, storeCount: item.storeCount + (after && before ? after.stores - before.stores : 0),
      agencyCount: item.agencyCount + (after && before ? after.agencies - before.agencies : 0), municipalityCodes: codes, municipalityCount: codes.length,
      storeRadius: territoryRadius(seat, portfolios.get(key) ?? [], geometryByCode, excluded) };
  });
  // The server fixes the authorized perimeter. Neighbours follow the municipality
  // that supplied their colour, including when its historical agency moves.
  const byManager = new Map<number, string[]>();
  const leaders = new Map<string, number>();
  for (const [code, feature] of geometryByCode) {
    const coverage = feature.properties?.coverage;
    if (coverage === null) continue;
    const source = coverage?.source ?? code;
    const votes = geometryByCode.get(source)?.properties?.coverage?.votes as
      { key: number; agency: string; count: number }[] | undefined;
    const leader = territoryLeader(votes
      ? votes.map(vote => ({ key: result.assignments[vote.agency] ?? vote.key, count: vote.count }))
      : [...municipalities.get(source) ?? []].map(([key, stores]) => ({ key, count: stores.size })));
    if (leader == null || removed.has(leader)) continue;
    leaders.set(code, leader);
    if (!byManager.has(leader)) byManager.set(leader, []);
    byManager.get(leader)!.push(code);
  }
  const original = new Map(base.areas.features.map(feature => [Number(feature.properties?.chave_supervisao), feature]));
  const areas: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: items.flatMap(item => {
    const codes = byManager.get(item.chaveSupervisao);
    if (!codes) return [];
    codes.sort();
    const previous = original.get(item.chaveSupervisao);
    const oldCodes = previous?.properties?.municipios;
    if (oldCodes?.length === codes.length && codes.every((code, i) => code === oldCodes[i])) return [previous];
    const feature = territoryFeature(item, codes, geometryByCode);
    return feature ? [feature as GeoJSON.Feature] : [];
  }) };
  const sharedMunicipalities: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [...municipalities].flatMap(([code, counts]) => {
    const feature = geometryByCode.get(code);
    return counts.size > 1 && feature && leaders.has(code) ? [{ ...feature, properties: {
      municipalityCode: code, leaderKey: leaders.get(code), managerKeys: [...counts.keys()].sort((a, b) => a - b),
      activeStores: Object.fromEntries([...counts].map(([key, ids]) => [key, ids.size])),
    } }] : [];
  }) };
  return { ...base, summary: { ...base.summary, managerCount: items.length }, generatedAt: `${base.generatedAt}:simulation`, items, areas, storePoints, agencyPoints: points(base.agencyPoints, 'agency'), sharedMunicipalities };
}

export function territorySimulationLinks(input: SimulationData, result: SimulationResult, base: TerritoryData, simulated = true): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const seatStates = new Map(simulationStateDistribution(input, result).members.map(row => [row.key, row]));
  for (const manager of input.managers) {
    const seat = simulated ? result.seats[manager.key] : manager.seat;
    if (!result.options.managerKeys.includes(manager.key)) continue;
    if (!seat) continue;
    const color = base.items.find(item => item.chaveSupervisao === manager.key)?.color ?? '#CC092F';
    const view = simulated ? 'proposed' : 'current';
    const relocated = Boolean(manager.seat && result.seats[manager.key] && (manager.seat[0] !== result.seats[manager.key][0] || manager.seat[1] !== result.seats[manager.key][1]));
    const seatState = seatStates.get(manager.key);
    const seatUf = simulated ? seatState?.proposedUf : seatState?.currentUf;
    features.push({ type: 'Feature', properties: { color, chave_supervisao: manager.key, name: manager.name, seatUf, person: manager.person, view, relocated, removed: result.removedManagerKeys.includes(manager.key) }, geometry: { type: 'Point', coordinates: seat } });
    for (const agency of input.agencies.filter(agency => result.assignments[agency.id] != null && (simulated ? result.assignments[agency.id] : agency.owner) === manager.key && agency.position)) {
      features.push({ type: 'Feature', properties: { color, chave_supervisao: manager.key, moved: agency.owner !== result.assignments[agency.id], view },
        geometry: { type: 'LineString', coordinates: [seat, agency.position!] } });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Ownership changes keep business coordinates intact. Both visual outlines share the real location. */
export function territorySimulationChanges(input: SimulationData, result: SimulationResult): GeoJSON.FeatureCollection {
  const managers = new Map(input.managers.map(manager => [manager.key, manager]));
  const features: GeoJSON.Feature[] = [];
  for (const agency of input.agencies) {
    const next = result.assignments[agency.id];
    if (next == null || next === agency.owner) continue;
    const properties = { currentKey: agency.owner, proposedKey: next,
      currentRegion: managers.get(agency.owner)?.name ?? '', proposedRegion: managers.get(next)?.name ?? '',
      currentPerson: managers.get(agency.owner)?.person ?? '', proposedPerson: managers.get(next)?.person ?? '' };
    if (agency.position) features.push({ type: 'Feature', properties: { ...properties, kind: 'agency', id: agency.id }, geometry: { type: 'Point', coordinates: agency.position } });
    for (const store of agency.stores) if (store.position) features.push({ type: 'Feature', properties: { ...properties, kind: 'store', id: store.id }, geometry: { type: 'Point', coordinates: store.position } });
  }
  return { type: 'FeatureCollection', features };
}
