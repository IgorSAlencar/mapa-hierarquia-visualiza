import test from 'node:test';
import assert from 'node:assert/strict';
import { averageSimulationProduction, prepareTerritorySimulation, previousSimulationPeriod, SIMULATION_PRODUCTION_METRICS } from './territorySimulation.js';
import { getProductionHeatmapMetric } from './productionMetrics.js';
import { storeBreakEvenReached } from '../../shared/storeBreakEven.js';

test('break-even shares the store rule and is averaged after monthly classification, not before', () => {
  assert.equal(storeBreakEvenReached(199, 4), false);
  assert.equal(storeBreakEvenReached(200, 0), true);
  assert.equal(storeBreakEvenReached(0, 5), true);
  assert.equal(storeBreakEvenReached(NaN, NaN), false);
  const rows = averageSimulationProduction([
    { metric: 'accounting', period: 202609, rows: [{ chaveLoja: '1', value: 400 }, { chaveLoja: '1', value: 400 }, { chaveLoja: '2', value: 199 }] },
    { metric: 'accounting', period: 202610, rows: [{ chaveLoja: '1', value: 0 }, { chaveLoja: '2', value: 200 }] },
    { metric: 'business', period: 202609, rows: [{ chaveLoja: '2', value: 5 }] },
    { metric: 'business', period: 202610, rows: [{ chaveLoja: '2', value: 4 }] },
  ], 202610, 202609);
  assert.equal(rows[0].accounting, 200);
  assert.equal(rows[0].breakEven, .5, '400 in one month and zero in the other is one qualifying month, despite an average of 200');
  assert.equal(rows[1].breakEven, 1, 'business can qualify one month and accounting the other');
});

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
  assert.deepEqual(production[0], { id: '1', months: 2, hasLatest: true, hasPrevious: true, credit: 200, business: 5, accounting: 25, breakEven: .5 });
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
  const snapshot = { available: true, structure: [{ chaveSupervisao: 1, nomeSupervisao: 'Centro', codAg: 10, seatLng: -48, seatLat: -23,
    nomeGerenteComercial: 'Gerente Centro', nomeCoordenador: 'Coordenador Centro', nomeGerenteArea: 'Gestor Centro', nomeGerenciaArea: 'NORDESTE 1', nomeCoordenacao: 'COMERCIAL BAHIA', chaveGerenciaArea: 20, chaveCoordenacao: 30, codAgSede: 42, nomeAgSede: 'CENTRO - SP', seatUf: ' sp ' }],
    agencyPoints: [], storePoints: [], stores: [{ chaveLoja: 20, codAg: 10, cdMunic: '3550308', nome: 'Loja' }, { chaveLoja: 21, codAg: 99 }] };
  const input = prepareTerritorySimulation(snapshot, [{ id: 20, credit: 100, months: 1, hasLatest: 1, hasPrevious: 0, breakEven: .5 }], [{ id: 10, owners: 2 }], 202601, new Map());
  assert.equal(input.agencies.length, 1); assert.equal(input.agencies[0].stores.length, 1);
  assert.equal(input.agencies[0].stores[0].position, null); assert.equal(input.agencies[0].stores[0].credit, 100);
  assert.equal(input.agencies[0].locked, true); assert.equal(input.productionAvailable, false);
  assert.equal(input.agencies[0].stores[0].breakEven, .5);
  assert.equal(input.managers[0].coordinator, 'Coordenador Centro');
  assert.equal(input.managers[0].areaManager, 'Gestor Centro');
  assert.equal(input.managers[0].areaRegion, 'NORDESTE 1');
  assert.equal(input.managers[0].coordinatorRegion, 'COMERCIAL BAHIA');
  assert.equal(input.managers[0].areaManagerKey, 20);
  assert.equal(input.managers[0].coordinatorKey, 30);
  assert.equal(input.managers[0].seatAgencyId, '42');
  assert.equal(input.managers[0].seatAgencyName, 'CENTRO - SP');
  assert.equal(input.managers[0].seatUf, 'SP');
  assert.deepEqual(input.productionPeriods, [202512, 202601]); assert.equal(previousSimulationPeriod(202601), 202512);
});
