import type { ManagerSimulationStats, SimulationData, SimulationManager, SimulationResult } from './territorySimulation';

export type ImpactLevel = 'area' | 'coordination' | 'manager';
export type ImpactStatus = 'improved' | 'mixed' | 'attention' | 'unchanged' | 'redistributed' | 'insufficient';
export const impactStatusLabels: Record<ImpactStatus, string> = {
  improved: 'Melhora nos indicadores', mixed: 'Resultado misto', attention: 'Pontos de atenção',
  unchanged: 'Indicadores estáveis', redistributed: 'Carteira redistribuída', insufficient: 'Sem comparação suficiente',
};
export const impactLevelLabels: Record<ImpactLevel, string> = { area: 'Ger. Gestão', coordination: 'Ger. Comercial III', manager: 'Ger. Comercial' };
export interface ImpactStats {
  managers: number; agencies: number; stores: number; credit: number | null; business: number | null; accounting: number | null; breakEven: number | null;
  good: Record<string, number>; averageKm: number | null; maximumKm: number | null; mappedStores: number;
  balance: number | null; largestPortfolio: number; largestAgencyPortfolio: number;
}
export interface ImpactRegion {
  id: string; parentId: string | null; level: ImpactLevel | 'all'; name: string; area: string; coordination: string; person: string;
  keys: number[]; universeCount: number; universeAfter: number; partial: boolean; hierarchyIncomplete: boolean;
  before: ImpactStats; after: ImpactStats; received: number; ceded: number; movedAgencies: number; seatKeys: number[];
  absorbed: number; improvedManagers: number; worsenedManagers: number; overCapacity: number | null;
  flaggedCoordinates: number; excludedCoordinates: number; status: ImpactStatus; reasons: string[];
}
export interface RegionalImpactReport {
  overall: ImpactRegion; regions: ImpactRegion[]; period: number; productionPeriods: number[]; productionAvailable: boolean;
  excludedSharedAgencies: number; missingManagerRows: number; criteria: SimulationResult['options']['metrics'];
}
interface Identity { areaId: string; coordinationId: string; area: string; coordination: string; incomplete: boolean }
const identity = (manager: SimulationManager): Identity => {
  const area = manager.areaRegion?.trim() || 'Gestão não informada', coordination = manager.coordinatorRegion?.trim() || 'Comercial III não informado';
  const areaId = JSON.stringify(['area', manager.areaManagerKey ?? area]);
  return { areaId, coordinationId: JSON.stringify([areaId, 'coordination', manager.coordinatorKey ?? coordination]), area, coordination,
    incomplete: !manager.areaRegion?.trim() || !manager.coordinatorRegion?.trim() };
};

/** Local Jain index over the same selected dimensions. It is not an average of regional indices. */
export function regionalBalance(rows: ManagerSimulationStats[], metrics: SimulationResult['options']['metrics']): number | null {
  if (!rows.length) return null;
  const dimensions = metrics.flatMap(metric => metric === 'stores' || metric === 'breakEven' ? [metric] : [metric, `${metric}:good`]);
  const scores = dimensions.flatMap(dimension => {
    const [metric, good] = dimension.split(':');
    const values = rows.map(row => good ? row.good[metric] : row[metric as 'stores']);
    if (values.some(value => typeof value !== 'number' || !Number.isFinite(value))) return [];
    const numbers = values as number[], sum = numbers.reduce((a, b) => a + b, 0), squares = numbers.reduce((a, b) => a + b ** 2, 0);
    return squares > 0 ? [100 * sum ** 2 / (numbers.length * squares)] : [];
  });
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}

function aggregate(rows: ManagerSimulationStats[], result: SimulationResult, productionAvailable: boolean): ImpactStats {
  const sum = (read: (row: ManagerSimulationStats) => number) => rows.reduce((total, row) => total + read(row), 0);
  const mappedStores = sum(row => row.mappedStores);
  const maxima = rows.flatMap(row => row.maximumKm == null ? [] : [row.maximumKm]);
  return { managers: rows.length, agencies: sum(row => row.agencies), stores: sum(row => row.stores),
    credit: productionAvailable ? sum(row => row.credit) : null, business: productionAvailable ? sum(row => row.business) : null,
    accounting: productionAvailable ? sum(row => row.accounting) : null,
    breakEven: productionAvailable && rows.every(row => row.breakEven != null) ? sum(row => row.breakEven!) : null,
    good: Object.fromEntries(Object.keys(result.thresholds).map(metric => [metric, sum(row => row.good[metric] ?? 0)])),
    mappedStores, averageKm: mappedStores ? sum(row => (row.averageKm ?? 0) * row.mappedStores) / mappedStores : null,
    maximumKm: maxima.length ? Math.max(...maxima) : null, balance: regionalBalance(rows, result.options.metrics),
    largestPortfolio: Math.max(0, ...rows.map(row => row.stores)), largestAgencyPortfolio: Math.max(0, ...rows.map(row => row.agencies)) };
}

/** Read-only aggregation of participant results. Unselected/shared portfolios are never silently added. */
export function buildRegionalImpact(input: SimulationData, result: SimulationResult): RegionalImpactReport {
  const managerByKey = new Map(input.managers.map(manager => [manager.key, manager]));
  const afterByKey = new Map(result.after.map(row => [row.key, row]));
  const identities = new Map(input.managers.map(manager => [manager.key, identity(manager)]));
  const active = new Set(result.activeManagerKeys), excluded = new Set(result.excludedDistanceStoreIds);
  const capacities = new Map(result.capacity.map(row => [row.key, row]));
  const fixedStores = new Map<number, number>();
  for (const agency of input.agencies) if (agency.locked) fixedStores.set(agency.owner, (fixedStores.get(agency.owner) ?? 0) + agency.stores.length);
  const rows = result.before.filter(row => managerByKey.has(row.key) && afterByKey.has(row.key));
  const participants = new Set(rows.map(row => row.key));
  const agencies = input.agencies.filter(agency => result.assignments[agency.id] != null);
  const excludedByManager = new Map<number, Set<string>>();
  for (const agency of agencies) for (const store of agency.stores) if (excluded.has(store.id)) {
    const ids = excludedByManager.get(agency.owner) ?? new Set<string>(); ids.add(store.id); excludedByManager.set(agency.owner, ids);
  }
  const groups = new Map<string, { id: string; parentId: string | null; level: ImpactLevel; name: string; area: string; coordination: string; person: string; universe: Set<number>; keys: Set<number>; incomplete: boolean }>();
  for (const manager of input.managers) {
    const info = identities.get(manager.key)!;
    const entries = [
      { id: info.areaId, parentId: null, level: 'area' as const, name: info.area, coordination: '', person: '' },
      { id: info.coordinationId, parentId: info.areaId, level: 'coordination' as const, name: info.coordination, coordination: info.coordination, person: '' },
      { id: `manager:${manager.key}`, parentId: info.coordinationId, level: 'manager' as const, name: manager.name, coordination: info.coordination, person: manager.person },
    ];
    for (const entry of entries) {
      const group = groups.get(entry.id) ?? { ...entry, area: info.area, universe: new Set<number>(), keys: new Set<number>(), incomplete: false };
      group.universe.add(manager.key); if (participants.has(manager.key)) group.keys.add(manager.key);
      group.incomplete ||= entry.level === 'area' ? !manager.areaRegion?.trim() : info.incomplete;
      groups.set(entry.id, group);
    }
  }
  const makeRegion = (group: { id: string; parentId: string | null; level: ImpactRegion['level']; name: string; area: string; coordination: string; person: string; universe: Set<number>; keys: Set<number>; incomplete: boolean }): ImpactRegion => {
    const keys = group.keys, beforeRows = rows.filter(row => keys.has(row.key)), afterRows = beforeRows.filter(row => active.has(row.key)).map(row => afterByKey.get(row.key)!);
    const before = aggregate(beforeRows, result, input.productionAvailable), after = aggregate(afterRows, result, input.productionAvailable);
    if (group.level === 'all') { before.balance = result.balanceBefore; after.balance = result.balanceAfter; }
    if (group.level === 'manager') { before.balance = null; after.balance = null; }
    const transferred = agencies.filter(agency => agency.owner !== result.assignments[agency.id]);
    const received = transferred.filter(agency => !keys.has(agency.owner) && keys.has(result.assignments[agency.id])).length;
    const ceded = transferred.filter(agency => keys.has(agency.owner) && !keys.has(result.assignments[agency.id])).length;
    const movedAgencies = transferred.filter(agency => keys.has(agency.owner) || keys.has(result.assignments[agency.id])).length;
    const seatKeys = Object.keys(result.seatAgencies).map(Number).filter(key => keys.has(key) && active.has(key));
    let improvedManagers = 0, worsenedManagers = 0;
    for (const before of beforeRows) {
      const after = afterByKey.get(before.key)!;
      if (!active.has(before.key) || before.averageKm == null || after.averageKm == null) continue;
      if (after.averageKm < before.averageKm - .05) improvedManagers++;
      if (after.averageKm > before.averageKm + .05) worsenedManagers++;
    }
    const measuredCapacity = afterRows.filter(row => capacities.has(row.key));
    const overCapacity = result.options.reduceManagers && measuredCapacity.length
      ? measuredCapacity.filter(row => row.stores + (fixedStores.get(row.key) ?? 0) > capacities.get(row.key)!.maximumStores).length : null;
    const gains: string[] = [], losses: string[] = [];
    for (const [key, label] of [['averageKm', 'Distância média'], ['maximumKm', 'Distância máxima']] as const) {
      if (before[key] == null || after[key] == null) continue;
      if (after[key]! < before[key]! - .05) gains.push(`${label} menor`);
      if (after[key]! > before[key]! + .05) losses.push(`${label} maior`);
    }
    // A reduction to one manager cannot by itself justify calling a region better balanced.
    if (before.managers > 1 && after.managers > 1 && before.balance != null && after.balance != null) {
      if (after.balance > before.balance + .05) gains.push('Equilíbrio maior');
      if (after.balance < before.balance - .05) losses.push('Equilíbrio menor');
    }
    if (worsenedManagers) losses.push(`${worsenedManagers} gerência(s) com distância média maior`);
    if (overCapacity) losses.push(`${overCapacity} carteira(s) acima do limite configurado`);
    const status: ImpactStatus = !after.managers ? 'redistributed' : gains.length && losses.length ? 'mixed' : losses.length ? 'attention' : gains.length ? 'improved'
      : before.averageKm == null && after.averageKm == null && before.balance == null && after.balance == null ? 'insufficient' : 'unchanged';
    return { id: group.id, parentId: group.parentId, level: group.level, name: group.name, area: group.area, coordination: group.coordination, person: group.person,
      keys: [...keys], universeCount: group.universe.size, universeAfter: group.universe.size - (before.managers - after.managers),
      partial: keys.size < group.universe.size, hierarchyIncomplete: group.incomplete, before, after, received, ceded, movedAgencies, seatKeys,
      absorbed: before.managers - after.managers, improvedManagers, worsenedManagers, overCapacity,
      flaggedCoordinates: result.coordinateOutliers.filter(row => keys.has(row.managerKey)).length,
      excludedCoordinates: new Set([...keys].flatMap(key => [...(excludedByManager.get(key) ?? [])])).size,
      status, reasons: [...losses, ...gains] };
  };
  const regions = [...groups.values()].filter(group => group.keys.size).map(makeRegion)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const overall = makeRegion({ id: 'all', parentId: null, level: 'all', name: 'Visão geral', area: '', coordination: '', person: '',
    universe: new Set(input.managers.map(manager => manager.key)), keys: participants, incomplete: rows.some(row => identities.get(row.key)!.incomplete) });
  return { overall, regions, period: input.period, productionPeriods: input.productionPeriods, productionAvailable: input.productionAvailable,
    criteria: result.options.metrics, missingManagerRows: result.before.length - rows.length,
    excludedSharedAgencies: input.agencies.filter(agency => agency.locked && (agency.owners ?? [agency.owner]).some(key => participants.has(key))).length };
}

export function regionalSeatDistance(region: ImpactRegion, routes: GeoJSON.FeatureCollection) {
  const distances = new Map(routes.features.filter(feature => typeof feature.properties?.distanceKm === 'number' && Number.isFinite(feature.properties.distanceKm) && feature.properties.distanceKm >= 0)
    .map(feature => [Number(feature.properties!.chave_supervisao), Number(feature.properties!.distanceKm)]));
  const measured = region.seatKeys.flatMap(key => distances.has(key) ? [distances.get(key)!] : []);
  return { total: region.seatKeys.length, calculated: measured.length, km: measured.length ? measured.reduce((a, b) => a + b, 0) : null };
}

export function regionalSeatDistanceMethod(region: Pick<ImpactRegion, 'seatKeys'>, routes: GeoJSON.FeatureCollection) {
  const keys = new Set(region.seatKeys);
  const sources = new Set(routes.features.filter(feature => keys.has(Number(feature.properties?.chave_supervisao)))
    .map(feature => feature.properties?.distanceSource === 'straight-line' ? 'linha reta' : 'de carro'));
  return sources.size > 1 ? 'carro e linha reta' : sources.has('linha reta') ? 'linha reta' : 'de carro';
}

export type RegionalSeatFilter = 'all' | 'changed' | 'maintained' | 'absorbed';
export type RegionalImpactSort = 'attention' | 'name' | 'distance' | 'stores' | 'seat-changes' | 'road-desc' | 'road-asc';
const impactRank: Record<ImpactStatus, number> = { attention: 0, mixed: 1, insufficient: 2, redistributed: 3, improved: 4, unchanged: 5 };
const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function regionalImpactRows(regions: readonly ImpactRegion[], routes: GeoJSON.FeatureCollection,
  options: { level: ImpactLevel; area: string; status: string; search: string; seats: RegionalSeatFilter; sort: RegionalImpactSort }) {
  const byId = new Map(regions.map(region => [region.id, region]));
  const term = normalizeSearch(options.search.trim());
  const scoped = regions.filter(region => {
    const area = region.level === 'area' ? region.id : region.level === 'coordination' ? region.parentId : byId.get(region.parentId!)?.parentId;
    return region.level === options.level && (options.area === 'all' || area === options.area)
      && (options.status === 'all' || region.status === options.status)
      && normalizeSearch(`${region.name} ${region.area} ${region.coordination} ${region.person}`).includes(term);
  });
  const matches = (region: ImpactRegion, filter: RegionalSeatFilter) => filter === 'all' || (filter === 'changed' ? region.seatKeys.length > 0
    : filter === 'absorbed' ? region.absorbed > 0 : region.after.managers > 0 && region.seatKeys.length === 0);
  const counts = Object.fromEntries((['all', 'changed', 'maintained', 'absorbed'] as const).map(filter => [filter, scoped.filter(region => matches(region, filter)).length])) as Record<RegionalSeatFilter, number>;
  const roads = new Map(scoped.map(region => [region.id, regionalSeatDistance(region, routes)]));
  const completeKm = (region: ImpactRegion) => {
    const road = roads.get(region.id)!;
    return road.total > 0 && road.calculated === road.total ? road.km : null;
  };
  const rows = scoped.filter(region => matches(region, options.seats)).sort((a, b) => {
    let difference = 0;
    if (options.sort === 'road-desc' || options.sort === 'road-asc') {
      const left = completeKm(a), right = completeKm(b);
      if (left == null) { if (right != null) return 1; }
      else if (right == null) return -1;
      else difference = options.sort === 'road-asc' ? left - right : right - left;
    } else if (options.sort === 'seat-changes') difference = b.seatKeys.length - a.seatKeys.length;
    else if (options.sort === 'attention') difference = impactRank[a.status] - impactRank[b.status];
    else if (options.sort === 'stores') difference = b.after.stores - a.after.stores;
    else if (options.sort === 'distance') difference = (b.after.averageKm ?? -1) - (a.after.averageKm ?? -1);
    return difference || a.name.localeCompare(b.name, 'pt-BR');
  });
  return { rows, counts, roads };
}

export type RegionalSeatSort = 'distance-desc' | 'distance-asc' | 'name';
/** Sort measured driving distances numerically; unavailable routes stay last in either direction. */
export function sortRegionalSeatKeys(keys: readonly number[], input: SimulationData, routes: GeoJSON.FeatureCollection, sort: RegionalSeatSort): number[] {
  const names = new Map(input.managers.map(manager => [manager.key, manager.name]));
  const distances = new Map(routes.features.flatMap(feature => {
    const km = feature.properties?.distanceKm;
    return typeof km === 'number' && Number.isFinite(km) && km >= 0 ? [[Number(feature.properties?.chave_supervisao), km] as const] : [];
  }));
  return [...keys].sort((a, b) => {
    if (sort !== 'name') {
      const left = distances.get(a), right = distances.get(b);
      if (left == null) { if (right != null) return 1; }
      else if (right == null) return -1;
      else if (left !== right) return sort === 'distance-asc' ? left - right : right - left;
    }
    return (names.get(a) ?? '').localeCompare(names.get(b) ?? '', 'pt-BR') || a - b;
  });
}

export type ImpactIndicatorKind = 'count' | 'quantity' | 'currency' | 'km' | 'index';
export interface ImpactIndicator { key: string; label: string; kind: ImpactIndicatorKind; value: (stats: ImpactStats) => number | null }
export function impactIndicators(report: RegionalImpactReport): ImpactIndicator[] {
  const fields: [keyof Omit<ImpactStats, 'good'>, string, ImpactIndicatorKind][] = [
    ['managers', 'Gerências participantes', 'count'], ['agencies', 'Agências participantes', 'count'], ['stores', 'Lojas ativas', 'count'],
    ['averageKm', 'Distância média sede → lojas', 'km'], ['maximumKm', 'Distância máxima sede → lojas', 'km'],
    ['balance', 'Índice de equilíbrio', 'index'], ['largestPortfolio', 'Maior carteira em lojas', 'count'],
    ['largestAgencyPortfolio', 'Maior carteira em agências', 'count'], ['mappedStores', 'Lojas consideradas nas distâncias', 'count'],
  ];
  if (report.productionAvailable) fields.push(['credit', 'Crédito médio mensal', 'currency'], ['business', 'Trx. negócios médias mensais', 'quantity'],
    ['accounting', 'Trx. contábeis médias mensais', 'quantity']);
  if (report.overall.before.breakEven != null) fields.push(['breakEven', 'Ativos no ponto de equilíbrio · média mensal', 'quantity']);
  return [...fields.map(([key, label, kind]) => ({ key, label, kind, value: (stats: ImpactStats) => stats[key] })),
    ...Object.keys(report.overall.before.good).map(metric => ({ key: `good:${metric}`, label: `Lojas boas · ${metric === 'credit' ? 'crédito' : metric === 'business' ? 'negócios' : 'contábeis'}`,
      kind: 'count' as const, value: (stats: ImpactStats) => stats.good[metric] ?? null }))];
}
