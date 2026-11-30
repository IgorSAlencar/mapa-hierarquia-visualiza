export type Position = [number, number];
export type SimulationMetric = 'stores' | 'credit' | 'business' | 'accounting';
export const simulationMetricLabels: Record<SimulationMetric, string> = {
  stores: 'Lojas ativas', credit: 'Crédito', business: 'Trx. negócios', accounting: 'Trx. contábeis',
};
export interface SimulationStore {
  id: string; name: string; agencyId: string; municipalityCode: string; position: Position | null;
  credit: number; business: number; accounting: number; months: number;
}
export interface SimulationAgency { id: string; name: string; owner: number; owners?: number[]; locked: boolean; position: Position | null; stores: SimulationStore[] }
export interface SimulationManager { key: number; name: string; person: string; seat: Position | null }
export interface SimulationData {
  period: number; productionPeriods: number[]; available: boolean; productionAvailable: boolean;
  managers: SimulationManager[]; agencies: SimulationAgency[]; municipalities: GeoJSON.FeatureCollection;
  territory?: import('./territoryApi').TerritoryData;
}
export interface SimulationOptions { managerKeys: number[]; metrics: SimulationMetric[]; priority: number; preserve: number; radiusKm: number | null; relocate: boolean }
export interface ManagerSimulationStats {
  key: number; agencies: number; stores: number; credit: number; business: number; accounting: number;
  good: Record<string, number>; averageKm: number | null; maximumKm: number | null; mappedStores: number;
}
export interface SimulationResult {
  options: SimulationOptions; assignments: Record<string, number>; seats: Record<number, Position>;
  seatAgencies: Record<number, string>; before: ManagerSimulationStats[]; after: ManagerSimulationStats[];
  balanceBefore: number; balanceAfter: number; averageBefore: number; averageAfter: number;
  maximumBefore: number; maximumAfter: number; movedAgencies: number; movedSeats: number; radiusKm: number;
  warnings: string[]; thresholds: Record<string, number>;
}
export function straightLineKm(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const h = Math.sin((a[1] - b[1]) * rad / 2) ** 2
    + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((a[0] - b[0]) * rad / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
const p75 = (values: number[]) => {
  const sorted = values.filter(value => value > 0).sort((a, b) => a - b);
  if (!sorted.length) return Infinity;
  const at = (sorted.length - 1) * .75, low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
};

/** Deterministic local search. Whole agencies move; hard constraints are verified before returning. */
export function simulateTerritories(data: SimulationData, options: SimulationOptions): SimulationResult {
  if (!data.available) throw new Error('A competência de lojas ativas não está disponível.');
  const metrics = [...new Set(options.metrics)];
  if (!metrics.length || metrics.some(metric => !(metric in simulationMetricLabels))) throw new Error('Selecione ao menos um critério de equilíbrio.');
  if (metrics.some(metric => metric !== 'stores') && !data.productionAvailable) throw new Error('A produção dos dois meses ainda não está disponível. Use Lojas ativas ou atualize a base.');
  if (![options.priority, options.preserve].every(value => Number.isFinite(value) && value >= 0 && value <= 100)
    || (options.radiusKm != null && (!Number.isFinite(options.radiusKm) || options.radiusKm <= 0))) throw new Error('Revise os pesos e o raio máximo informado.');
  const keys = [...new Set(options.managerKeys)].sort((a, b) => a - b);
  const managers = keys.map(key => data.managers.find(manager => manager.key === key));
  if (managers.length < 2 || managers.some(manager => !manager?.seat)) throw new Error('Selecione ao menos dois gerentes com sede válida.');
  const team = managers as (SimulationManager & { seat: Position })[];
  const agencies = data.agencies.filter(agency => keys.includes(agency.owner) && !agency.locked).sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', { numeric: true }));
  const owner = agencies.map(agency => keys.indexOf(agency.owner));
  const initial = [...owner];
  const seats = team.map(manager => [...manager.seat] as Position);
  const initialSeats = seats.map(seat => [...seat] as Position);
  const seatAgencies: Record<number, string> = {};
  const counts = keys.map((_, index) => owner.filter(value => value === index).length);
  if (counts.some(count => !count)) throw new Error('Cada gerente precisa ter ao menos uma agência com vínculo único para participar.');
  const stores = agencies.flatMap(agency => agency.stores);
  if (!stores.length) throw new Error('Não há lojas ativas nas agências participantes.');
  if (!stores.some(store => store.position)) throw new Error('Não há lojas com coordenadas válidas para avaliar o raio de atuação.');
  const thresholds = Object.fromEntries(metrics.filter(metric => metric !== 'stores').map(metric => [metric, p75(stores.map(store => store[metric as 'credit' | 'business' | 'accounting']))]));
  const dimensions = metrics.flatMap(metric => metric === 'stores' ? ['stores'] : [metric, `${metric}:good`]);
  const vectors = agencies.map(agency => dimensions.map(dimension => {
    if (dimension === 'stores') return agency.stores.length;
    const [metric, good] = dimension.split(':') as ['credit' | 'business' | 'accounting', string | undefined];
    return agency.stores.reduce((sum, store) => sum + (good ? Number(store[metric] > 0 && store[metric] >= thresholds[metric]) : store[metric]), 0);
  }));
  const targets = dimensions.map((_, d) => vectors.reduce((sum, vector) => sum + vector[d], 0) / team.length);
  const scales = dimensions.map((_, d) => vectors.reduce((sum, vector) => sum + Math.abs(vector[d]), 0) / team.length);
  const activeDimensions = scales.map((scale, d) => scale > 1e-9 ? d : -1).filter(d => d >= 0);
  const loads = keys.map((_, index) => dimensions.map((_, d) => vectors.reduce((sum, vector, agency) => sum + (owner[agency] === index ? vector[d] : 0), 0)));
  const distances = agencies.map(agency => seats.map(seat => {
    const values = agency.stores.filter(store => store.position).map(store => straightLineKm(seat, store.position!));
    return { sum: values.reduce((a, b) => a + b, 0), max: Math.max(0, ...values) };
  }));
  const baselineSum = distances.reduce((sum, row, index) => sum + row[owner[index]].sum, 0);
  const baselineMax = Math.max(0, ...distances.map((row, index) => row[owner[index]].max));
  const radius = options.radiusKm ?? baselineMax;
  const weight = options.priority / 100;
  const balanceDelta = (a: number, b: number, vector: number[]) => activeDimensions.reduce((sum, d) => {
    const unit = Math.max(scales[d] ** 2 * team.length * activeDimensions.length, 1e-12);
    return sum + ((loads[a][d] - vector[d] - targets[d]) ** 2 + (loads[b][d] + vector[d] - targets[d]) ** 2
      - (loads[a][d] - targets[d]) ** 2 - (loads[b][d] - targets[d]) ** 2) / unit;
  }, 0);
  const apply = (index: number, to: number) => {
    const from = owner[index];
    vectors[index].forEach((value, d) => { loads[from][d] -= value; loads[to][d] += value; });
    counts[from]--; counts[to]++; owner[index] = to;
  };
  const feasible = (index: number, to: number) => distances[index][to].max <= radius + 1e-7
    && agencies[index].stores.every(store => store.position != null);
  for (let pass = 0; pass < 18; pass++) {
    let changed = false;
    for (let index = 0; index < agencies.length; index++) {
      const from = owner[index];
      if (counts[from] <= 1 || !agencies[index].stores.length) continue;
      const violated = distances[index][from].max > radius + 1e-7;
      let best = from, bestDelta = violated ? Infinity : -1e-9;
      for (let to = 0; to < team.length; to++) {
        if (to === from || !feasible(index, to)) continue;
        const moveCost = (Number(to !== initial[index]) - Number(from !== initial[index])) / agencies.length;
        const delta = weight * balanceDelta(from, to, vectors[index])
          + (1 - weight) * (distances[index][to].sum - distances[index][from].sum) / Math.max(1, baselineSum)
          + options.preserve / 100 * .5 * moveCost;
        if (delta < bestDelta) { best = to; bestDelta = delta; }
      }
      if (best !== from) { apply(index, best); changed = true; }
    }
    // Swaps also let one-agency portfolios improve without leaving a manager empty.
    if (pass === 0 || !changed) {
      const candidates = agencies.map((_, i) => i).filter(i => agencies[i].stores.length && agencies[i].stores.every(store => store.position)).slice(0, 400);
      for (let a = 0; a < candidates.length; a++) for (let b = a + 1; b < candidates.length; b++) {
        const i = candidates[a], j = candidates[b], from = owner[i], to = owner[j];
        if (from === to || !feasible(i, to) || !feasible(j, from)) continue;
        const vector = vectors[i].map((value, d) => value - vectors[j][d]);
        const moves = Number(to !== initial[i]) + Number(from !== initial[j]) - Number(from !== initial[i]) - Number(to !== initial[j]);
        const delta = weight * balanceDelta(from, to, vector)
          + (1 - weight) * (distances[i][to].sum + distances[j][from].sum - distances[i][from].sum - distances[j][to].sum) / Math.max(1, baselineSum)
          + options.preserve / 100 * .5 * moves / agencies.length;
        if (delta < -1e-9) { apply(i, to); apply(j, from); changed = true; }
      }
    }
    if (options.relocate) for (let m = 0; m < team.length; m++) {
      const portfolio = agencies.map((agency, i) => ({ agency, i })).filter(({ i }) => owner[i] === m);
      const mapped = portfolio.flatMap(({ agency }) => agency.stores).filter(store => store.position);
      let bestSum = portfolio.reduce((sum, { i }) => sum + distances[i][m].sum, 0);
      let best: SimulationAgency | null = null;
      const currentlyInvalid = portfolio.some(({ i }) => distances[i][m].max > radius + 1e-7);
      const seatAgencyLost = seatAgencies[keys[m]] != null && !portfolio.some(({ agency }) => agency.id === seatAgencies[keys[m]]);
      if (currentlyInvalid || seatAgencyLost) bestSum = Infinity;
      if (portfolio.some(({ agency }) => agency.stores.some(store => !store.position))) continue;
      for (const { agency } of portfolio) {
        if (!agency.position) continue;
        const values = mapped.map(store => straightLineKm(agency.position!, store.position!));
        const sum = values.reduce((a, b) => a + b, 0);
        if (Math.max(0, ...values) <= radius + 1e-7 && sum < bestSum - 1e-7) { bestSum = sum; best = agency; }
      }
      if (best?.position) {
        seats[m] = best.position; seatAgencies[keys[m]] = best.id; changed = true;
        agencies.forEach((agency, i) => {
          const values = agency.stores.filter(store => store.position).map(store => straightLineKm(seats[m], store.position!));
          distances[i][m] = { sum: values.reduce((a, b) => a + b, 0), max: Math.max(0, ...values) };
        });
      }
    }
    if (!changed) break;
  }
  if (Object.entries(seatAgencies).some(([key, id]) => keys[owner[agencies.findIndex(agency => agency.id === id)]] !== Number(key))) {
    throw new Error('Não foi encontrada uma sede da nova carteira dentro do raio. Ajuste o limite ou desative a mudança de sede.');
  }
  if (agencies.some((_, i) => distances[i][owner[i]].max > radius + 1e-7)) throw new Error('Não foi encontrada uma distribuição que respeite esse raio. Aumente o limite, permita mudar a sede ou ajuste os participantes.');
  const stats = (assignment: number[], locations: Position[]) => keys.map((key, index): ManagerSimulationStats => {
    const portfolio = agencies.filter((_, i) => assignment[i] === index);
    const shops = portfolio.flatMap(agency => agency.stores);
    const km = shops.filter(store => store.position).map(store => straightLineKm(locations[index], store.position!));
    return { key, agencies: portfolio.length, stores: shops.length, credit: shops.reduce((sum, s) => sum + s.credit, 0),
      business: shops.reduce((sum, s) => sum + s.business, 0), accounting: shops.reduce((sum, s) => sum + s.accounting, 0),
      good: Object.fromEntries(Object.keys(thresholds).map(metric => [metric, shops.filter(s => s[metric as 'credit'] > 0 && s[metric as 'credit'] >= thresholds[metric]).length])),
      averageKm: km.length ? km.reduce((a, b) => a + b, 0) / km.length : null, maximumKm: km.length ? Math.max(...km) : null, mappedStores: km.length };
  });
  const before = stats(initial, initialSeats), after = stats(owner, seats);
  const balance = (values: ManagerSimulationStats[]) => {
    const scores = dimensions.map(dimension => {
      const [metric, good] = dimension.split(':');
      const numbers = values.map(row => good ? row.good[metric] : row[metric as 'stores']);
      const sum = numbers.reduce((a, b) => a + b, 0);
      const squares = numbers.reduce((n, value) => n + value ** 2, 0);
      return squares > 0 ? sum ** 2 / (numbers.length * squares) : null;
    }).filter(value => value != null) as number[];
    return scores.length ? 100 * scores.reduce((a, b) => a + b, 0) / scores.length : 100;
  };
  const avg = (rows: ManagerSimulationStats[]) => rows.reduce((sum, row) => sum + (row.averageKm ?? 0) * row.mappedStores, 0) / Math.max(1, rows.reduce((sum, row) => sum + row.mappedStores, 0));
  const warnings: string[] = [];
  const locked = data.agencies.filter(a => (a.owners ?? [a.owner]).some(key => keys.includes(key)) && a.locked).length;
  const missing = stores.filter(s => !s.position).length;
  if (locked) warnings.push(`${locked} agências com vínculo compartilhado ficaram fora da simulação.`);
  if (missing) warnings.push(`${missing} lojas sem coordenadas: suas agências foram mantidas com o gerente e a sede atuais.`);
  const incomplete = stores.filter(s => s.months < 2).length;
  if (incomplete) warnings.push(`${incomplete} lojas sem registro em um dos meses: mês ausente considerado zero na média de dois meses.`);
  return { options: { ...options, managerKeys: keys, metrics }, assignments: Object.fromEntries(agencies.map((agency, i) => [agency.id, keys[owner[i]]])),
    seats: Object.fromEntries(keys.map((key, i) => [key, seats[i]])), seatAgencies, before, after, balanceBefore: balance(before), balanceAfter: balance(after),
    averageBefore: avg(before), averageAfter: avg(after), maximumBefore: Math.max(...before.map(r => r.maximumKm ?? 0)),
    maximumAfter: Math.max(...after.map(r => r.maximumKm ?? 0)), movedAgencies: owner.filter((m, i) => m !== initial[i]).length,
    movedSeats: seats.filter((seat, i) => straightLineKm(seat, initialSeats[i]) > .001).length, radiusKm: radius, warnings, thresholds };
}
