import test from 'node:test';
import assert from 'node:assert/strict';
import { averageSimulationProduction, prepareTerritorySimulation, previousSimulationPeriod, SIMULATION_PRODUCTION_METRICS } from './territorySimulation.js';
import { getProductionHeatmapMetric } from './productionMetrics.js';

test('simulation metrics are the same credit amount, business and accounting indicators as the heatmap', () => {
  assert.equal(getProductionHeatmapMetric(SIMULATION_PRODUCTION_METRICS.credit).unit, 'currency');
  assert.equal(SIMULATION_PRODUCTION_METRICS.business, 'qtdTrxNegocio');
  assert.equal(SIMULATION_PRODUCTION_METRICS.accounting, 'qtdTrxContabil');
  assert.ok(Object.values(SIMULATION_PRODUCTION_METRICS).every(metric => getProductionHeatmapMetric(metric)));
});
test('production averages the two heatmap months, deduplicates repeated locations and preserves signed adjustments', () => {
  const production = averageSimulationProduction([
    { metric: 'credit', period: 202609, rows: [{ chaveLoja: '1', value: 100 }, { chaveLoja: '1', value: 100 }, { chaveLoja: '2', value: -40 }] },
    { metric: 'credit', period: 202610, rows: [{ chaveLoja: '1', value: 300 }, { chaveLoja: '2', value: 20 }] },
    { metric: 'business', period: 202609, rows: [{ chaveLoja: '1', value: 10, hasProductionLast4Months: true }] },
    { metric: 'business', period: 202610, rows: [{ chaveLoja: '1', value: 0, hasProductionLast4Months: true }] },
    { metric: 'accounting', period: 202610, rows: [{ chaveLoja: '1', value: 50 }, { chaveLoja: '', value: 999 }] },
    { metric: 'credit', period: 202611, rows: [{ chaveLoja: '1', value: 10000 }] },
  ], 202610, 202609);
  assert.deepEqual(production[0], { id: '1', months: 2, hasLatest: true, hasPrevious: true, credit: 200, business: 5, accounting: 25 });
  assert.equal(production[1].credit, -10);
  const prepared = prepareTerritorySimulation({ available: true, structure: [{ chaveSupervisao: 1, codAg: 10 }], agencyPoints: [], storePoints: [], stores: [{ chaveLoja: '2', codAg: 10 }] },
    production, [{ id: 10, owners: 1 }], 202610, new Map());
  assert.equal(prepared.agencies[0].stores[0].credit, -10);
});
test('missing heatmap month counts as zero without shifting the selected two-month window', () => {
  const production = averageSimulationProduction([{ metric: 'credit', period: 202610, rows: [{ chaveLoja: '1', value: 80 }] }], 202610, 202609);
  assert.equal(production[0].credit, 40);
  assert.equal(production[0].months, 1);
  assert.equal(production[0].hasPrevious, false);
  assert.deepEqual(averageSimulationProduction([], 202610, 202609), []);
});
test('preparation uses only scoped agencies and active stores and never invents coordinates or monthly production', () => {
  const snapshot = { available: true, structure: [{ chaveSupervisao: 1, nomeSupervisao: 'Centro', codAg: 10, seatLng: -48, seatLat: -23 }],
    agencyPoints: [], storePoints: [], stores: [{ chaveLoja: 20, codAg: 10, cdMunic: '3550308', nome: 'Loja' }, { chaveLoja: 21, codAg: 99 }] };
  const input = prepareTerritorySimulation(snapshot, [{ id: 20, credit: 100, months: 1, hasLatest: 1, hasPrevious: 0 }], [{ id: 10, owners: 2 }], 202601, new Map());
  assert.equal(input.agencies.length, 1); assert.equal(input.agencies[0].stores.length, 1);
  assert.equal(input.agencies[0].stores[0].position, null); assert.equal(input.agencies[0].stores[0].credit, 100);
  assert.equal(input.agencies[0].locked, true); assert.equal(input.productionAvailable, false);
  assert.deepEqual(input.productionPeriods, [202512, 202601]); assert.equal(previousSimulationPeriod(202601), 202512);
});
