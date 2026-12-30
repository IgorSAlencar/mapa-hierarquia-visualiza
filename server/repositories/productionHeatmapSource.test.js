import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

let calls = [], cacheFails = false, optionalColumns = [], metadataFails = false;
let now = Date.now();
mock.module('../db/sqlServer.js', { namedExports: { pool: { request() {
  const params = {};
  return { parameters: {}, input(name, value) { params[name] = value; this.parameters[name] = { value }; return this; },
    async query(text) {
      calls.push({ text, params });
      if (text.includes('FROM DATAWAREHOUSE.sys.columns')) {
        if (metadataFails) throw new Error('Metadata indisponível');
        return { recordset: optionalColumns.map(name => ({ name })) };
      }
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
const { fetchProductionHeatmapPeriods, fetchProductionHeatmapStores, fetchProductionHeatmapRows, fetchProductionHeatmapStoresExport, fetchStoreProductionHistory, fetchStoreCoordinates } = await import('./mapDataRepository.js');
const user = { role: 'coordenador', funcional: '123', isAdmin: false };
test.beforeEach(t => {
  calls = []; cacheFails = false; optionalColumns = []; metadataFails = false;
  now += 120_000;
  t.mock.method(Date, 'now', () => now);
});

test('atividade de carteira usa M0 a M-3 em todos os pontos, inclusive ao consultar produção histórica', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-02-01T02:59:00Z') });
  for (const options of [{ mapOnly: true }, { popupReady: true }, {}]) {
    await fetchStoreCoordinates({ user, ...options });
  }
  for (const period of [202608, 202610]) {
    await fetchProductionHeatmapStores({ user, period, metricId: 'vlrCred', scope: 'brazil' });
  }
  const queries = calls.filter(call => call.text.includes('AS hasPortfolioActivity'));
  assert.equal(queries.length, 5);
  for (const { text } of queries) {
    assert.match(text, /EXISTS \(\s*SELECT 1 FROM DATAWAREHOUSE\.\.TB_INDICADORES_BE AS activity/);
    assert.match(text, /activity\.CHAVE_LOJA = \w+\.CHAVE_LOJA/);
    assert.match(text, /activity\.PERIODO IN \(202701, 202612, 202611, 202610\)\s+AND activity\.QTD_ATIVOS > 0/);
  }
});

test('store history works on older schemas and shares one metadata query across concurrent clicks', async () => {
  await Promise.all([fetchStoreProductionHistory('7'), fetchStoreProductionHistory('8')]);
  assert.equal(calls.filter(call => call.text.includes('DATAWAREHOUSE.sys.columns')).length, 1);
  const histories = calls.filter(call => call.text.includes('SELECT TOP (13)'));
  assert.equal(histories.length, 2);
  for (const query of histories) {
    assert.doesNotMatch(query.text, /A\.QTD_CONTA_SALARIO_(SUPERPROTEGIDO|SEG_CART_DEB)_CONTRATADO/);
    assert.match(query.text, /A\.QTD_SUPER_PROTEGIDO/);
    assert.match(query.text, /A\.QTD_SEG_CARTAO_DEB_CTA/);
    assert.match(query.text, /A\.QTD_TRX_CONTABIL_DTLHES/);
    assert.match(query.text, /WHERE A\.CHAVE_LOJA = @chaveLoja/);
  }
});

test('store history includes salary insurance when the source schema supports it', async () => {
  optionalColumns = ['QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO', 'QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO'];
  await fetchStoreProductionHistory('7');
  const history = calls.find(call => call.text.includes('SELECT TOP (13)'));
  for (const column of optionalColumns) assert.ok(history.text.includes(`A.${column}`));
});

test('source insurance compatibility covers heatmap totals, store histories and Excel export', async () => {
  await fetchProductionHeatmapRows({ metricId: 'segTotal', period: 202610, user });
  await fetchProductionHeatmapStores({ metricId: 'qtdSuper', period: 202610, storeKeys: ['7'], user });
  await fetchProductionHeatmapStoresExport({ metricId: 'qtdSegDebito', period: 202610, municipalityCode: '3550308', user });
  assert.equal(calls.filter(call => call.text.includes('DATAWAREHOUSE.sys.columns')).length, 1);
  const sourceQueries = calls.filter(call => /(?:FROM|JOIN) DATAWAREHOUSE\.\.TB_INDICADORES_BE AS/.test(call.text));
  assert.equal(sourceQueries.length, 3);
  for (const query of sourceQueries) assert.doesNotMatch(query.text, /\bA\w*\.QTD_CONTA_SALARIO_(SUPERPROTEGIDO|SEG_CART_DEB)_CONTRATADO/);
});

test('failed schema reads are retried instead of caching incorrect empty insurance metadata', async () => {
  metadataFails = true;
  await assert.rejects(fetchStoreProductionHistory('7'), /Metadata indisponível/);
  metadataFails = false;
  await fetchStoreProductionHistory('7');
  assert.equal(calls.filter(call => call.text.includes('DATAWAREHOUSE.sys.columns')).length, 2);
});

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

test('Brazil markers require explicit scope and preserve user authorization in cache and source', async () => {
  for (const period of [202608, 202610]) {
    calls = [];
    await fetchProductionHeatmapStores({ metricId: 'qtdTrxContabil', period, scope: 'brazil', user });
    const query = calls.find(call => /FROM (TESTE\.\.TB_MAPA_PRODUCAO_LOJA AS cache|DATALAKE\.\.DL_BRADESCO_EXPRESSO AS store)/.test(call.text));
    assert.ok(query);
    assert.match(query.text, /TB_COORD_COORDENADOR/);
    assert.match(query.text, /AND EXISTS/);
    assert.match(query.text, /AS tipoPosto/);
    assert.match(query.text, /AS segmento/);
    assert.doesNotMatch(query.text, / = @uf/);
    assert.ok(Object.values(query.params).includes(123));
  }
  await assert.rejects(fetchProductionHeatmapStores({ metricId: 'qtdTrxContabil', period: 202610, user }), /Informe municipalityCode ou uf/);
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
