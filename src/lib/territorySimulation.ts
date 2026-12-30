import { simulationCoordinateOutliers, straightLineKm, seatMoveWithinLimit, type CoordinateOutlier } from './territorySimulationCoordinates.ts';
import { consolidationPlans, managerGroup, simulationCapacity } from './territorySimulationConsolidation.ts';
import { reductionTarget } from './territorySimulationPriority.ts';
import { SimulationDistances } from './territorySimulationDistances.ts';
import { simulationStoreBalance, storeBalancePenalty, type SimulationStoreBalance } from './territorySimulationStoreBalance.ts';
export { straightLineKm } from './territorySimulationCoordinates.ts';

export type Position = [number, number];
export type SimulationMetric = 'stores' | 'credit' | 'business' | 'accounting' | 'breakEven';
export const simulationMetricLabels: Record<SimulationMetric, string> = {
  stores: 'Lojas ativas', credit: 'Crédito', business: 'Trx. negócios', accounting: 'Trx. contábeis',
  breakEven: 'Ativos no ponto de equilíbrio',
};
export interface SimulationStore {
  dataEncerramentoBacen?: string | null;
  id: string; name: string; agencyId: string; municipalityCode: string; position: Position | null;
  credit: number; business: number; accounting: number; months: number;
  breakEven?: number | null;
}
export interface SimulationAgency { id: string; name: string; owner: number; owners?: number[]; locked: boolean; position: Position | null; uf?: string | null; stores: SimulationStore[] }
export interface SimulationManager {
  key: number; name: string; person: string; seat: Position | null;
  coordinator?: string; areaManager?: string; seatAgencyId?: string | null; seatAgencyName?: string;
  coordinatorRegion?: string; areaRegion?: string;
  seatUf?: string | null;
  coordinatorKey?: number;
  areaManagerKey?: number;
}
export interface SimulationData {
  period: number; productionPeriods: number[]; available: boolean; productionAvailable: boolean;
  managers: SimulationManager[]; agencies: SimulationAgency[]; municipalities: GeoJSON.FeatureCollection;
  territory?: import('./territoryApi').TerritoryData;
}
export interface SimulationOptions {
  managerKeys: number[]; metrics: SimulationMetric[]; priority: number; preserve: number; radiusKm: number | null; relocate: boolean;
  reduceManagers?: boolean; minimumManagers?: number; maximumManagers?: number; protectedManagerKeys?: number[]; storeTolerancePercent?: number;
  ignoreCoordinateOutliers?: boolean;
  maximumSeatMoveKm?: number | null;
  reductionPercent?: number; flexibleConsolidation?: boolean; allowCrossGestao?: boolean; productiveProximity?: boolean;
}
export interface ManagerSimulationStats {
  key: number; agencies: number; stores: number; credit: number; business: number; accounting: number;
  good: Record<string, number>; averageKm: number | null; maximumKm: number | null; mappedStores: number;
  breakEven: number | null;
}
export interface SimulationResult {
  storeBalance?: SimulationStoreBalance;
  executiveProposal?: import('./territoryExecutivePortfolios').ExecutiveProposal;
  options: SimulationOptions; assignments: Record<string, number>; seats: Record<number, Position>;
  seatAgencies: Record<number, string>; before: ManagerSimulationStats[]; after: ManagerSimulationStats[];
  balanceBefore: number; balanceAfter: number; averageBefore: number; averageAfter: number;
  maximumBefore: number; maximumAfter: number; movedAgencies: number; movedSeats: number; radiusKm: number;
  warnings: string[]; thresholds: Record<string, number>;
  activeManagerKeys: number[]; removedManagerKeys: number[];
  coordinateOutliers: CoordinateOutlier[]; excludedDistanceStoreIds: string[];
  capacity: { key: number; targetStores: number; maximumStores: number }[];
  radiusAdvisory?: boolean; productiveAverageBefore?: number; productiveAverageAfter?: number;
}
export interface SimulationProgress {
  phase: 'optimizing' | 'reducing' | 'preview'; currentManagers: number; targetManagers: number; initialManagers: number;
}
interface SimulationRuntime { distances?: SimulationDistances }
const p75 = (values: number[]) => {
  const sorted = values.filter(value => value > 0).sort((a, b) => a - b);
  if (!sorted.length) return Infinity;
  const at = (sorted.length - 1) * .75, low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
};

export function simulationBreakEvenAvailable(data: SimulationData) {
  const stores = data.agencies.flatMap(agency => agency.stores);
  return data.productionAvailable && stores.length > 0 && stores.every(store => typeof store.breakEven === 'number' && Number.isFinite(store.breakEven) && store.breakEven >= 0 && store.breakEven <= 1);
}

/** Deterministic local search. Whole agencies move; hard constraints are verified before returning. */
function simulateTerritoriesBase(data: SimulationData, options: SimulationOptions, activeKeys?: number[], seed?: SimulationResult, report?: CoordinateOutlier[], runtime: SimulationRuntime = {}): SimulationResult {
  if (!data.available) throw new Error('A competência de lojas ativas não está disponível.');
  const metrics = [...new Set(options.metrics)];
  if (!metrics.length || metrics.some(metric => !(metric in simulationMetricLabels))) throw new Error('Selecione ao menos um critério de equilíbrio.');
  if (metrics.some(metric => metric !== 'stores') && !data.productionAvailable) throw new Error('A produção dos dois meses ainda não está disponível. Use Lojas ativas ou atualize a base.');
  if (metrics.includes('breakEven') && !simulationBreakEvenAvailable(data)) throw new Error('Os dados mensais do ponto de equilíbrio ainda não estão disponíveis. Atualize os dados da simulação.');
  if (![options.priority, options.preserve].every(value => Number.isFinite(value) && value >= 0 && value <= 100)
    || (options.radiusKm != null && (!Number.isFinite(options.radiusKm) || options.radiusKm <= 0))) throw new Error('Revise os pesos e o raio máximo informado.');
  if (options.relocate && options.maximumSeatMoveKm != null && (!Number.isFinite(options.maximumSeatMoveKm) || options.maximumSeatMoveKm < 0))
    throw new Error('Informe uma distância máxima de troca de sede igual ou maior que zero, ou deixe em branco.');
  const keys = [...new Set(options.managerKeys)].sort((a, b) => a - b);
  const managers = keys.map(key => data.managers.find(manager => manager.key === key));
  if (managers.length < 2 || managers.some(manager => !manager?.seat)) throw new Error('Selecione ao menos dois gerentes com sede válida.');
  const team = managers as (SimulationManager & { seat: Position })[];
  const active = activeKeys ?? keys, retained = new Set(active);
  const coordinateOutliers = report ?? simulationCoordinateOutliers(data, keys);
  const excludedDistanceStoreIds = options.ignoreCoordinateOutliers ? coordinateOutliers.map(row => row.storeId) : [];
  const excluded = new Set(excludedDistanceStoreIds);
  const measured = (store: SimulationStore) => store.position != null && !excluded.has(store.id);
  const capacity = options.reduceManagers && !options.flexibleConsolidation ? simulationCapacity(data, options, active) : new Map<number, { targetStores: number; maximumStores: number }>();
  const agencies = data.agencies.filter(agency => keys.includes(agency.owner) && !agency.locked).sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', { numeric: true }));
  const initial = agencies.map(agency => keys.indexOf(agency.owner));
  const owner = agencies.map(agency => keys.indexOf(seed?.assignments[agency.id] ?? agency.owner));
  const initialSeats = team.map(manager => [...manager.seat] as Position);
  const seats = team.map(manager => [...(seed?.seats[manager.key] ?? manager.seat)] as Position);
  const seatAgencies: Record<number, string> = { ...seed?.seatAgencies };
  const counts = keys.map((_, index) => owner.filter(value => value === index).length);
  if (keys.some((key, index) => retained.has(key) && !counts[index])) throw new Error('Cada gerente precisa ter ao menos uma agência com vínculo único para participar.');
  const fixedStores = keys.map(key => data.agencies.filter(agency => agency.locked && agency.owner === key).reduce((sum, agency) => sum + agency.stores.length, 0));
  const storeCounts = keys.map((_, index) => agencies.reduce((sum, agency, i) => sum + (owner[i] === index ? agency.stores.length : 0), fixedStores[index]));
  const stores = agencies.flatMap(agency => agency.stores);
  if (!stores.length) throw new Error('Não há lojas ativas nas agências participantes.');
  if (!stores.some(measured)) throw new Error('Não há lojas com coordenadas válidas para avaliar o raio de atuação.');
  const thresholds = Object.fromEntries(metrics.filter(metric => metric !== 'stores' && metric !== 'breakEven').map(metric => [metric, p75(stores.map(store => store[metric as 'credit' | 'business' | 'accounting']))]));
  const dimensions = metrics.flatMap(metric => metric === 'stores' || metric === 'breakEven' ? [metric] : [metric, `${metric}:good`]);
  const vectors = agencies.map(agency => dimensions.map(dimension => {
    if (dimension === 'stores') return agency.stores.length;
    if (dimension === 'breakEven') return agency.stores.reduce((sum, store) => sum + (store.breakEven ?? 0), 0);
    const [metric, good] = dimension.split(':') as ['credit' | 'business' | 'accounting', string | undefined];
    return agency.stores.reduce((sum, store) => sum + (good ? Number(store[metric] > 0 && store[metric] >= thresholds[metric]) : store[metric]), 0);
  }));
  const distanceCache = runtime.distances ??= new SimulationDistances(data, options, excludedDistanceStoreIds);
  const storeWeight = (store: SimulationStore) => distanceCache.weight(store);
  const targets = team.map(manager => dimensions.map((_, d) => options.reduceManagers && !options.allowCrossGestao
    ? vectors.reduce((sum, vector, i) => sum + (managerGroup(team[initial[i]]) === managerGroup(manager) ? vector[d] : 0), 0)
      / Math.max(1, team.filter(other => retained.has(other.key) && managerGroup(other) === managerGroup(manager)).length)
    : vectors.reduce((sum, vector) => sum + vector[d], 0) / active.length));
  const scales = dimensions.map((_, d) => vectors.reduce((sum, vector) => sum + Math.abs(vector[d]), 0) / team.length);
  const activeDimensions = scales.map((scale, d) => scale > 1e-9 ? d : -1).filter(d => d >= 0);
  const loads = keys.map((_, index) => dimensions.map((_, d) => vectors.reduce((sum, vector, agency) => sum + (owner[agency] === index ? vector[d] : 0), 0)));
  const distances = agencies.map(agency => seats.map((seat, index) => retained.has(keys[index]) ? distanceCache.at(agency, seat) : { sum: 0, max: Infinity }));
  const baselineDistances = agencies.map((agency, i) => distanceCache.at(agency, initialSeats[initial[i]]));
  const baselineSum = baselineDistances.reduce((sum, distance) => sum + distance.sum, 0);
  const baselineMax = Math.max(0, ...baselineDistances.map(distance => distance.max));
  const radiusAdvisory = Boolean(options.flexibleConsolidation && options.radiusKm == null);
  const radius = options.radiusKm ?? (radiusAdvisory ? Infinity : baselineMax);
  const weight = options.priority / 100;
  const averageStores = stores.length / active.length;
  const storeBalanceDelta = (a: number, b: number, movedStores: number) => {
    // Shared agencies only count toward legacy hard capacity, never the eligible-store preference.
    const from = storeCounts[a] - fixedStores[a], to = storeCounts[b] - fixedStores[b];
    return storeBalancePenalty(from - movedStores, averageStores, active.length)
      + storeBalancePenalty(to + movedStores, averageStores, active.length)
      - storeBalancePenalty(from, averageStores, active.length)
      - storeBalancePenalty(to, averageStores, active.length);
  };
  const balanceDelta = (a: number, b: number, vector: number[]) => activeDimensions.reduce((sum, d) => {
    const unit = Math.max(scales[d] ** 2 * team.length * activeDimensions.length, 1e-12);
    return sum + ((loads[a][d] - vector[d] - targets[a][d]) ** 2 + (loads[b][d] + vector[d] - targets[b][d]) ** 2
      - (loads[a][d] - targets[a][d]) ** 2 - (loads[b][d] - targets[b][d]) ** 2) / unit;
  }, 0);
  const apply = (index: number, to: number) => {
    const from = owner[index];
    vectors[index].forEach((value, d) => { loads[from][d] -= value; loads[to][d] += value; });
    counts[from]--; counts[to]++; owner[index] = to;
    storeCounts[from] -= agencies[index].stores.length; storeCounts[to] += agencies[index].stores.length;
  };
  const feasible = (index: number, to: number) => distances[index][to].max <= radius + 1e-7
    && retained.has(keys[to]) && (options.flexibleConsolidation || agencies[index].stores.every(store => store.position != null || excluded.has(store.id)))
    && (!options.reduceManagers || options.allowCrossGestao || managerGroup(team[initial[index]]) === managerGroup(team[to]));
  const withinCapacity = (to: number, extra: number) => !options.reduceManagers || options.flexibleConsolidation || storeCounts[to] + extra <= capacity.get(keys[to])!.maximumStores;
  const intermediateReduction = options.flexibleConsolidation && seed && active.length > (options.maximumManagers ?? 1);
  for (let pass = 0; pass < (intermediateReduction ? 4 : 18); pass++) {
    let changed = false;
    for (let index = 0; index < agencies.length; index++) {
      const from = owner[index];
      if (counts[from] <= 1 || !agencies[index].stores.length) continue;
      const violated = distances[index][from].max > radius + 1e-7;
      let best = from, bestDelta = violated ? Infinity : -1e-9;
      for (let to = 0; to < team.length; to++) {
        if (to === from || !feasible(index, to) || !withinCapacity(to, agencies[index].stores.length)) continue;
        const moveCost = (Number(to !== initial[index]) - Number(from !== initial[index])) / agencies.length;
        const delta = weight * balanceDelta(from, to, vectors[index])
          + (1 - weight) * (distances[index][to].sum - distances[index][from].sum) / Math.max(1, baselineSum)
          + options.preserve / 100 * .5 * moveCost
          + storeBalanceDelta(from, to, agencies[index].stores.length);
        if (delta < bestDelta) { best = to; bestDelta = delta; }
      }
      if (best !== from) { apply(index, best); changed = true; }
    }
    // Swaps also let one-agency portfolios improve without leaving a manager empty.
    if (pass === 0 || !changed) {
      const candidates = agencies.map((_, i) => i).filter(i => agencies[i].stores.length && agencies[i].stores.every(store => store.position || excluded.has(store.id))).slice(0, intermediateReduction ? 160 : 400);
      for (let a = 0; a < candidates.length; a++) for (let b = a + 1; b < candidates.length; b++) {
        const i = candidates[a], j = candidates[b], from = owner[i], to = owner[j];
        if (from === to || !feasible(i, to) || !feasible(j, from)) continue;
        const extra = agencies[i].stores.length - agencies[j].stores.length;
        if (!withinCapacity(to, extra) || !withinCapacity(from, -extra)) continue;
        const vector = vectors[i].map((value, d) => value - vectors[j][d]);
        const moves = Number(to !== initial[i]) + Number(from !== initial[j]) - Number(from !== initial[i]) - Number(to !== initial[j]);
        const delta = weight * balanceDelta(from, to, vector)
          + (1 - weight) * (distances[i][to].sum + distances[j][from].sum - distances[i][from].sum - distances[j][to].sum) / Math.max(1, baselineSum)
          + options.preserve / 100 * .5 * moves / agencies.length
          + storeBalanceDelta(from, to, extra);
        if (delta < -1e-9) { apply(i, to); apply(j, from); changed = true; }
      }
    }
    if (options.relocate) for (let m = 0; m < team.length; m++) {
      if (!retained.has(keys[m])) continue;
      const portfolio = agencies.map((agency, i) => ({ agency, i })).filter(({ i }) => owner[i] === m);
      let bestSum = portfolio.reduce((sum, { i }) => sum + distances[i][m].sum, 0);
      let best: SimulationAgency | null = null;
      const currentlyInvalid = portfolio.some(({ i }) => distances[i][m].max > radius + 1e-7);
      const seatAgencyLost = seatAgencies[keys[m]] != null && !portfolio.some(({ agency }) => agency.id === seatAgencies[keys[m]]);
      if (currentlyInvalid || seatAgencyLost) bestSum = Infinity;
      if (!options.flexibleConsolidation && portfolio.some(({ agency }) => agency.stores.some(store => !store.position))) continue;
      for (const { agency } of portfolio) {
        if (!agency.position || !seatMoveWithinLimit(initialSeats[m], agency.position, options.maximumSeatMoveKm)) continue;
        let sum = 0, maximum = 0;
        for (const other of portfolio) {
          const distance = distanceCache.at(other.agency, agency.position);
          sum += distance.sum; maximum = Math.max(maximum, distance.max);
        }
        if (maximum <= radius + 1e-7 && sum < bestSum - 1e-7) { bestSum = sum; best = agency; }
      }
      if (best?.position) {
        seats[m] = best.position; seatAgencies[keys[m]] = best.id; changed = true;
        agencies.forEach((agency, i) => {
          distances[i][m] = distanceCache.at(agency, seats[m]);
        });
      }
    }
    if (!changed) break;
  }
  if (options.relocate && keys.some((key, index) => retained.has(key) && !seatMoveWithinLimit(initialSeats[index], seats[index], options.maximumSeatMoveKm)))
    throw new Error('Não foi encontrada uma sede dentro da distância máxima de troca informada. Aumente o limite ou ajuste os participantes.');
  if (Object.entries(seatAgencies).some(([key, id]) => keys[owner[agencies.findIndex(agency => agency.id === id)]] !== Number(key))) {
    throw new Error('Não foi encontrada uma sede da nova carteira dentro do raio. Ajuste o limite ou desative a mudança de sede.');
  }
  if (agencies.some((_, i) => distances[i][owner[i]].max > radius + 1e-7)) throw new Error('Não foi encontrada uma distribuição que respeite esse raio. Aumente o limite, permita mudar a sede ou ajuste os participantes.');
  if (options.reduceManagers && seed && keys.some((key, i) => retained.has(key) && !withinCapacity(i, 0))) throw new Error('A busca não encontrou uma carteira dentro da média de lojas e tolerância por Ger. Gestão. Aumente a tolerância ou ajuste os participantes.');
  const stats = (assignment: number[], locations: Position[]) => keys.map((key, index): ManagerSimulationStats => {
    const portfolio = agencies.filter((_, i) => assignment[i] === index);
    const shops = portfolio.flatMap(agency => agency.stores);
    const km = shops.filter(measured).map(store => straightLineKm(locations[index], store.position!));
    return { key, agencies: portfolio.length, stores: shops.length, credit: shops.reduce((sum, s) => sum + s.credit, 0),
      business: shops.reduce((sum, s) => sum + s.business, 0), accounting: shops.reduce((sum, s) => sum + s.accounting, 0),
      breakEven: shops.every(store => typeof store.breakEven === 'number' && Number.isFinite(store.breakEven)) ? shops.reduce((sum, store) => sum + store.breakEven!, 0) : null,
      good: Object.fromEntries(Object.keys(thresholds).map(metric => [metric, shops.filter(s => s[metric as 'credit'] > 0 && s[metric as 'credit'] >= thresholds[metric]).length])),
      averageKm: km.length ? km.reduce((a, b) => a + b, 0) / km.length : null, maximumKm: km.length ? Math.max(...km) : null, mappedStores: km.length };
  });
  const before = stats(initial, initialSeats), after = stats(owner, seats);
  const balance = (values: ManagerSimulationStats[]) => {
    const score = (rows: ManagerSimulationStats[]) => dimensions.map(dimension => {
      const [metric, good] = dimension.split(':');
      const numbers = rows.map(row => good ? row.good[metric] : Number(row[metric as 'stores']) || 0);
      const sum = numbers.reduce((a, b) => a + b, 0);
      const squares = numbers.reduce((n, value) => n + value ** 2, 0);
      return squares > 0 ? sum ** 2 / (numbers.length * squares) : null;
    }).filter(value => value != null) as number[];
    const mean = (scores: number[]) => scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 1;
    if (!options.reduceManagers || options.allowCrossGestao) return 100 * mean(score(values));
    // Compare peers within each Gestão; stable store weights keep before/after comparable.
    const groups = [...new Set(team.map(managerGroup))];
    const scores = groups.map(group => {
      const peers = values.filter(row => managerGroup(team[keys.indexOf(row.key)]) === group);
      const weight = Math.max(1, agencies.reduce((sum, agency, i) => sum + (managerGroup(team[initial[i]]) === group ? agency.stores.length : 0), 0));
      return { value: mean(score(peers)), weight };
    });
    return 100 * scores.reduce((sum, row) => sum + row.value * row.weight, 0) / scores.reduce((sum, row) => sum + row.weight, 0);
  };
  const avg = (rows: ManagerSimulationStats[]) => rows.reduce((sum, row) => sum + (row.averageKm ?? 0) * row.mappedStores, 0) / Math.max(1, rows.reduce((sum, row) => sum + row.mappedStores, 0));
  const productiveAverage = (assignment: number[], locations: Position[]) => {
    let total = 0, weights = 0;
    agencies.forEach((agency, i) => agency.stores.filter(measured).forEach(store => { const w = storeWeight(store); total += straightLineKm(locations[assignment[i]], store.position!) * w; weights += w; }));
    return weights ? total / weights : 0;
  };
  const warnings: string[] = [];
  const locked = data.agencies.filter(a => (a.owners ?? [a.owner]).some(key => keys.includes(key)) && a.locked).length;
  const missing = stores.filter(s => !s.position).length;
  if (locked) warnings.push(`${locked} agências com vínculo compartilhado ficaram fora da simulação.`);
  if (missing) warnings.push(options.flexibleConsolidation ? `${missing} lojas sem coordenadas: totais e produção preservados, sem participar das distâncias ou da verificação do raio.` : `${missing} lojas sem coordenadas: suas agências foram mantidas com o gerente e a sede atuais.`);
  const incomplete = stores.filter(s => s.months < 2).length;
  if (incomplete) warnings.push(`${incomplete} lojas sem registro em um dos meses: mês ausente considerado zero na média de dois meses.`);
  return { options: { ...options, managerKeys: keys, metrics }, assignments: Object.fromEntries(agencies.map((agency, i) => [agency.id, keys[owner[i]]])),
    seats: Object.fromEntries(keys.filter(key => retained.has(key)).map(key => [key, seats[keys.indexOf(key)]])), seatAgencies, before, after, balanceBefore: balance(before), balanceAfter: balance(after.filter(row => retained.has(row.key))),
    averageBefore: avg(before), averageAfter: avg(after), maximumBefore: Math.max(...before.map(r => r.maximumKm ?? 0)),
    maximumAfter: Math.max(...after.map(r => r.maximumKm ?? 0)), movedAgencies: owner.filter((m, i) => m !== initial[i]).length,
    movedSeats: seats.filter((seat, i) => retained.has(keys[i]) && straightLineKm(seat, initialSeats[i]) > .001).length, radiusKm: Number.isFinite(radius) ? radius : baselineMax, radiusAdvisory, warnings, thresholds,
    productiveAverageBefore: productiveAverage(initial, initialSeats), productiveAverageAfter: productiveAverage(owner, seats),
    activeManagerKeys: active, removedManagerKeys: keys.filter(key => !retained.has(key)), coordinateOutliers, excludedDistanceStoreIds,
    capacity: [...capacity].map(([key, limits]) => ({ key, ...limits })) };
}

export function simulateTerritories(data: SimulationData, options: SimulationOptions, onProgress?: (progress: SimulationProgress) => void): SimulationResult {
  const keys = [...new Set(options.managerKeys)];
  if (options.reduceManagers && options.reductionPercent != null) {
    const target = reductionTarget(keys.length, options.reductionPercent);
    if (options.maximumManagers != null && options.maximumManagers !== target) throw new Error('O máximo de gerentes diverge do percentual de redução informado.');
    options = { ...options, maximumManagers: target };
  }
  const minimum = options.minimumManagers ?? 1;
  const maximum = options.maximumManagers ?? keys.length;
  const maximumLabel = `${maximum} ${maximum === 1 ? 'gerência' : 'gerências'}`;
  if (options.reduceManagers && (!Number.isInteger(minimum) || minimum < 1 || minimum > keys.length
    || !Number.isInteger(maximum) || maximum < 1 || maximum > keys.length || minimum > maximum
    || !Number.isFinite(options.storeTolerancePercent ?? 20) || (options.storeTolerancePercent ?? 20) < 0 || (options.storeTolerancePercent ?? 20) > 100
    || (options.protectedManagerKeys ?? []).some(key => !keys.includes(key)))) throw new Error(options.flexibleConsolidation ? 'Informe um máximo inteiro entre 1 e o total de gerentes selecionados. Revise também eventuais proteções de gerências.' : 'Revise os limites de gerências: o mínimo deve ser menor ou igual ao máximo, ambos entre 1 e o total selecionado. Verifique também a tolerância e as gerências protegidas.');
  if (options.reduceManagers && options.maximumManagers != null && new Set(options.protectedManagerKeys ?? []).size > maximum) {
    throw new Error(`O máximo de ${maximumLabel} é menor que a quantidade de gerências protegidas. Aumente o máximo ou ajuste as proteções.`);
  }
  // Keep a full-team alternative when consolidation is infeasible; never discard a portfolio.
  const runtime: SimulationRuntime = {};
  const target = options.reduceManagers ? options.maximumManagers == null ? minimum : maximum : keys.length;
  onProgress?.({ phase: 'optimizing', initialManagers: keys.length, currentManagers: keys.length, targetManagers: target });
  let current = simulateTerritoriesBase(data, options, undefined, undefined, undefined, runtime);
  if (options.reduceManagers) {
    // Stop at an explicit ceiling; without one, reduce as far as feasible above the optional floor.
    if (current.activeManagerKeys.length > target) onProgress?.({ phase: 'reducing', initialManagers: keys.length, currentManagers: current.activeManagerKeys.length, targetManagers: target });
    while (current.activeManagerKeys.length > target) {
      const plans = consolidationPlans(data, options, current, runtime.distances);
      let next: SimulationResult | null = null;
      for (const plan of options.flexibleConsolidation ? plans : plans.slice(0, 8)) {
        try {
          next = simulateTerritoriesBase(data, options, current.activeManagerKeys.filter(key => key !== plan.removedKey),
            { ...current, assignments: plan.assignments, seats: plan.seats, seatAgencies: plan.seatAgencies }, current.coordinateOutliers, runtime);
          break;
        } catch (error) {
          // Only an infeasible plan is skipped; unexpected calculation failures must surface.
          if (!(error instanceof Error) || !/^(Não foi encontrada|A busca não encontrou)/.test(error.message)) throw error;
        }
      }
      if (!next) break;
      current = next;
      onProgress?.({ phase: 'reducing', initialManagers: keys.length, currentManagers: current.activeManagerKeys.length, targetManagers: target });
    }
    current.options = { ...options, managerKeys: current.options.managerKeys };
    current.capacity = options.flexibleConsolidation ? [] : [...simulationCapacity(data, options, current.activeManagerKeys)].map(([key, limits]) => ({ key, ...limits }));
    if (options.maximumManagers != null && current.activeManagerKeys.length > maximum) {
      throw new Error(`A busca não encontrou uma proposta com no máximo ${maximumLabel}. A alternativa encontrada mantém ${current.activeManagerKeys.length}. ${options.flexibleConsolidation ? 'Revise o raio explícito, o limite de troca de sede, as gerências protegidas e os vínculos compartilhados.' : 'Revise o máximo, o raio, o limite de troca de sede, a tolerância ou as gerências protegidas; as agências permanecem inteiras e dentro da mesma Ger. Gestão.'}`);
    }
    if (current.activeManagerKeys.length > target) current.warnings.push(options.flexibleConsolidation ? 'A busca não encontrou outra redução respeitando o raio explícito, as gerências protegidas e os vínculos compartilhados.' : 'A busca não encontrou outra redução respeitando raio, média de lojas por Ger. Gestão, tolerância, agências inteiras e gerências protegidas.');
    if (current.removedManagerKeys.length) current.warnings.push('Gerências absorvidas somente na proposta. O índice de equilíbrio não mede capacidade de atendimento nem comprova necessidade de atenção.');
  }
  if (options.flexibleConsolidation) {
    if (options.reduceManagers) current.warnings.push('Quantidade de lojas é referência de equilíbrio, sem teto de capacidade obrigatório. Reduzir a equipe não comprova ganho de produtividade ou capacidade de atendimento.');
    if (current.radiusAdvisory) current.warnings.push('Raio em branco: distâncias orientativas, sem limite obrigatório. A máxima pode aumentar; compare o impacto por gerente e região.');
  }
  if (current.coordinateOutliers.length) current.warnings.push(`${current.coordinateOutliers.length} ${current.coordinateOutliers.length === 1 ? 'loja com coordenada suspeita' : 'lojas com coordenadas suspeitas'}: ${options.ignoreCoordinateOutliers ? 'fora dos cálculos de distância' : 'somente sinalização, sem exclusão das distâncias'}. Totais, produção, vínculos e posições no mapa foram preservados. Revise o cadastro antes de decisões operacionais.`);
  if (options.metrics.includes('breakEven') && current.before.every(row => row.breakEven === 0)) current.warnings.push('Nenhuma loja atingiu o ponto de equilíbrio nos dois meses analisados. Esse critério não diferencia as carteiras neste cenário.');
  current.storeBalance = simulationStoreBalance(current.before, current.after.filter(row => current.activeManagerKeys.includes(row.key)));
  const outside = current.storeBalance.after.belowManagerKeys.length + current.storeBalance.after.aboveManagerKeys.length;
  if (outside) current.warnings.push(`${outside} ${outside === 1 ? 'gerência ficou' : 'gerências ficaram'} fora da faixa orientativa de 80% a 120% da média de lojas. A busca combina quantidade, produção e proximidade, respeitando as restrições; esse desvio não impede apresentar a proposta e não comprova que um equilíbrio maior seja impossível.`);
  return current;
}
