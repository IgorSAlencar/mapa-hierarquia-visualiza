import type { Position, SimulationAgency, SimulationData, SimulationOptions, SimulationStore } from './territorySimulation';
import { straightLineKm } from './territorySimulationCoordinates.ts';
import { productiveStoreWeights } from './territorySimulationPriority.ts';

interface Measurements {
  index: number; points: { position: Position; weight: number }[];
  weight: number; load: number; missing: boolean;
}

/** Per-run memoization. Geometry, product weights and exclusions stay fixed throughout a run. */
export class SimulationDistances {
  private readonly measurements = new Map<SimulationAgency, Measurements>();
  private readonly rows = new Map<string, Float64Array>();
  private readonly weights: Map<string, number>;
  private readonly rowLength: number;
  private readonly maximumRows: number;
  computedPairs = 0;
  distanceEvaluations = 0;

  constructor(data: SimulationData, options: SimulationOptions, excludedIds: readonly string[], maximumBytes = 64 * 1024 * 1024) {
    const selected = new Set(options.managerKeys), excluded = new Set(excludedIds);
    this.weights = productiveStoreWeights(data.agencies.filter(agency => selected.has(agency.owner) && !agency.locked).flatMap(agency => agency.stores), options);
    this.rowLength = data.agencies.length * 2;
    this.maximumRows = Math.max(1, Math.floor(maximumBytes / Math.max(1, this.rowLength * Float64Array.BYTES_PER_ELEMENT)));
    data.agencies.forEach((agency, index) => {
      const stores = agency.stores.filter(store => !excluded.has(store.id));
      const points = stores.flatMap(store => store.position ? [{ position: store.position, weight: this.weight(store) }] : []);
      this.measurements.set(agency, { index, points, weight: points.reduce((sum, point) => sum + point.weight, 0),
        load: stores.reduce((sum, store) => sum + this.weight(store), 0), missing: stores.some(store => !store.position) });
    });
  }

  weight(store: SimulationStore) { return this.weights.get(store.id) ?? 1; }
  metadata(agency: SimulationAgency) { return this.measurements.get(agency)!; }
  get allocatedBytes() { return this.rows.size * this.rowLength * Float64Array.BYTES_PER_ELEMENT; }

  at(agency: SimulationAgency, seat: Position) {
    const key = `${seat[0]},${seat[1]}`, measured = this.metadata(agency), offset = measured.index * 2;
    let row = this.rows.get(key);
    if (!row) {
      if (this.rows.size >= this.maximumRows) this.rows.delete(this.rows.keys().next().value!);
      row = new Float64Array(this.rowLength).fill(NaN);
      this.rows.set(key, row);
    }
    if (Number.isNaN(row[offset])) {
      let sum = 0, max = 0;
      for (const point of measured.points) {
        const km = straightLineKm(seat, point.position);
        sum += km * point.weight; max = Math.max(max, km);
      }
      row[offset] = sum; row[offset + 1] = max;
      this.computedPairs++; this.distanceEvaluations += measured.points.length;
    }
    return { sum: row[offset], max: row[offset + 1] };
  }
}
