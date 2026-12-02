import type { SimulationOptions, SimulationStore } from './territorySimulation';

export function reductionTarget(total: number, percent: number): number {
  if (!Number.isInteger(total) || total < 1 || !Number.isFinite(percent) || percent < 0 || percent >= 100) throw new Error('Informe uma redução percentual de 0 até menos de 100%.');
  return Math.max(1, Math.floor(total * (1 - percent / 100) + 1e-9));
}

/** Equal contribution per selected product after normalization, plus a 5% uniform floor. */
export function productiveStoreWeights(stores: readonly SimulationStore[], options: SimulationOptions) {
  const metrics = options.productiveProximity ? [...new Set(options.metrics)].filter(metric => metric !== 'stores') : [];
  const totals = new Map(metrics.map(metric => [metric, stores.reduce((sum, store) => sum + Math.max(0, store[metric] ?? 0), 0)]));
  const available = metrics.filter(metric => totals.get(metric)! > 0);
  return new Map(stores.map(store => [store.id, available.length
    ? .05 + .95 * available.reduce((sum, metric) => sum + Math.max(0, store[metric] ?? 0) * stores.length / totals.get(metric)!, 0) / available.length : 1]));
}
