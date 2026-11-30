import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

let calls = [], cacheFails = false;
mock.module('../db/sqlServer.js', { namedExports: { pool: { request() {
  const params = {};
  return { parameters: {}, input(name, value) { params[name] = value; this.parameters[name] = { value }; return this; },
    async query(text) {
      calls.push({ text, params });
      if (text.includes('TESTE.sys.tables')) return { recordset: [{ ready: true }] };
      if (params.cachePeriod) return { recordset: [{ ready: params.cachePeriod === 202608 }] };
      if (text.includes('SELECT DISTINCT TOP (12) PERIODO')) return { recordset: [{ periodo: 202608 }] };
      if (text.includes('SELECT DISTINCT TOP (12)') && text.includes('TRY_CONVERT(int, PERIODO)')) return { recordset: [{ periodo: 202610 }, { periodo: 202609 }] };
      if (text.includes('FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache')) {
        if (cacheFails) throw new Error('Cache indisponível');
        return { recordset: [{ chaveLoja: '7', value: 200 }] };
      }
      return { recordset: [{ chaveLoja: '7', value: 100 }], recordsets: [[], [{}], []] };
    },
  };
} } } });
const { fetchProductionHeatmapPeriods, fetchProductionHeatmapStores, fetchProductionHeatmapRows, fetchProductionHeatmapStoresExport } = await import('./mapDataRepository.js');
const user = { role: 'coordenador', funcional: '123', isAdmin: false };
test.beforeEach(() => { calls = []; cacheFails = false; });

test('heatmap periods include new source months even when a historical cache is populated', async () => {
  assert.deepEqual((await fetchProductionHeatmapPeriods()).map(row => row.periodo).sort(), [202608, 202609, 202610]);
});
test('simulation store values use the same materialized metric and authorization as the heatmap', async () => {
  const rows = await fetchProductionHeatmapStores({ metricId: 'vlrCred', period: 202608, storeKeys: ['7'], user });
  assert.equal(rows[0].value, 200);
  const query = calls.find(call => call.text.includes('FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache'));
  assert.match(query.text, /cache\.\[VLR_CRED\]/);
  assert.match(query.text, /OPENJSON\(@heatmapStoreKeys\)/);
  assert.match(query.text, /TB_COORD_COORDENADOR/);
  assert.equal(query.params.heatmapStoresCacheAuthCodFunc, 123);
  assert.deepEqual(JSON.parse(query.params.heatmapStoreKeys), ['7']);
});
test('a missing cache month falls back to source values, including the standard geography query', async () => {
  for (const scope of [{ storeKeys: ['7'] }, { municipalityCode: '3550308' }]) {
    calls = [];
    const rows = await fetchProductionHeatmapStores({ metricId: 'qtdTrxNegocio', period: 202610, user, ...scope });
    assert.equal(rows[0].value, 100);
    assert.ok(!calls.some(call => call.text.includes('FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache')));
    const query = calls.find(call => call.text.includes('FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store'));
    assert.match(query.text, /CONSORCIO/);
    assert.match(query.text, /TB_COORD_COORDENADOR/);
    assert.equal(query.params.period, 202610);
  }
});
test('monthly-only simulation reads skip history work without changing the selected metric', async () => {
  const defaults = await fetchProductionHeatmapStores({ metricId: 'qtdTrxContabil', period: 202610, storeKeys: ['7'], user });
  const defaultQuery = calls.find(call => call.text.includes('FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store'));
  assert.match(defaultQuery.text, /OUTER APPLY/);
  calls = [];
  const monthly = await fetchProductionHeatmapStores({ metricId: 'qtdTrxContabil', period: 202610, storeKeys: ['7'], includeHistory: false, user });
  const query = calls.find(call => call.text.includes('FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store'));
  assert.doesNotMatch(query.text, /OUTER APPLY/);
  assert.match(query.text, /QTD_TRX_CONTABIL_DTLHES/);
  assert.deepEqual(monthly, defaults);
});
test('empty store selection never broadens access or executes a query', async () => {
  assert.deepEqual(await fetchProductionHeatmapStores({ metricId: 'vlrCred', period: 202608, storeKeys: [], user }), []);
  assert.equal(calls.length, 0);
});
test('aggregate map and Excel export also check cache coverage for the requested month', async () => {
  await fetchProductionHeatmapRows({ metricId: 'vlrCred', period: 202610, user });
  await fetchProductionHeatmapStoresExport({ metricId: 'vlrCred', period: 202610, municipalityCode: '3550308', user });
  assert.equal(calls.filter(call => call.params.cachePeriod === 202610).length, 2);
  assert.ok(!calls.some(call => call.text.includes('FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache')));
});
test('cache read failure falls back to the same authorized source query', async () => {
  cacheFails = true;
  const warning = mock.method(console, 'warn', () => {});
  try {
    const rows = await fetchProductionHeatmapStores({ metricId: 'vlrCred', period: 202608, storeKeys: ['7'], user });
    assert.equal(rows[0].value, 100);
    assert.ok(calls.some(call => call.text.includes('FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store')));
  } finally { warning.mock.restore(); }
});
