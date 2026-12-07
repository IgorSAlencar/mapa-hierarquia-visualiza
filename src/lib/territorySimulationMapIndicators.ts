import { straightLineKm } from './territorySimulationCoordinates.ts';
import type { Position, SimulationData, SimulationResult } from './territorySimulation';
import type { TerritoryPointFilter } from './territoryApi';

export type MapIndicator = 'agencies' | 'stores' | 'averageKm' | 'maximumKm' | 'credit' | 'business' | 'accounting' | 'breakEven';
export interface MapIndicatorSelection { metric: MapIndicator; view: 'current' | 'proposed'; goodOnly?: boolean }
export const mapIndicatorLabels: Record<MapIndicator, string> = {
  agencies: 'Agências', stores: 'Lojas ativas', averageKm: 'Distância média', maximumKm: 'Distância máxima',
  credit: 'Crédito', business: 'Trx. negócios', accounting: 'Trx. contábeis', breakEven: 'Ativos no equilíbrio',
};

/** Resolve against the frozen simulation, including only its participating agencies. */
export function simulationIndicatorMapFilter(input: Pick<SimulationData, 'agencies' | 'managers'>,
  result: Pick<SimulationResult, 'assignments' | 'seats' | 'thresholds' | 'excludedDistanceStoreIds'>, managerKey: number, selection: MapIndicatorSelection) {
  const { metric, view, goodOnly } = selection;
  const portfolio = input.agencies.filter(agency => result.assignments[agency.id] != null
    && (view === 'current' ? agency.owner : result.assignments[agency.id]) === managerKey);
  const seat = view === 'current' ? input.managers.find(manager => manager.key === managerKey)?.seat
    : result.seats[managerKey] ?? input.managers.find(manager => manager.key === managerKey)?.seat;
  const valid = (position: Position | null | undefined): position is Position => !!position && position.every(Number.isFinite)
    && Math.abs(position[0]) <= 180 && Math.abs(position[1]) <= 90;
  const distances = metric === 'averageKm' || metric === 'maximumKm';
  const excluded = new Set(result.excludedDistanceStoreIds);
  let stores = portfolio.flatMap(agency => agency.stores);
  if (distances) {
    stores = stores.filter(store => valid(seat) && valid(store.position) && !excluded.has(store.id));
    if (metric === 'maximumKm' && stores.length) {
      const km = stores.map(store => straightLineKm(seat!, store.position!));
      const maximum = Math.max(...km);
      stores = stores.filter((_, index) => Math.abs(km[index] - maximum) < 1e-7);
    }
  } else if (metric === 'credit' || metric === 'business' || metric === 'accounting') {
    stores = stores.filter(store => goodOnly ? store[metric] > 0 && result.thresholds[metric] != null && store[metric] >= result.thresholds[metric]
      : Number.isFinite(store[metric]) && store[metric] !== 0);
  } else if (metric === 'breakEven') stores = stores.filter(store => (store.breakEven ?? 0) > 0);
  const pointFilter: TerritoryPointFilter = metric === 'agencies'
    ? { agencies: portfolio.map(agency => agency.id), stores: [] }
    : { agencies: [], stores: [...new Set(stores.map(store => store.id))] };
  const links: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: distances && valid(seat) ? stores.map(store => ({
    type: 'Feature', properties: { chave_supervisao: managerKey, view, color: view === 'current' ? '#c66912' : '#1769cc', moved: false },
    geometry: { type: 'LineString', coordinates: [seat, store.position!] },
  })) : [] };
  return { pointFilter, links, markerVisibility: { agencies: metric === 'agencies', stores: metric !== 'agencies' } };
}
