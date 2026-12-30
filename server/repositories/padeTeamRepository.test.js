import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { buildPadePrograms } from '../domain/padePerformance.js';

const structure = [
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 2, CHAVE_SUPERVISAO: 2 },
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 2, CHAVE_SUPERVISAO: 3 },
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 4, CHAVE_SUPERVISAO: 5 },
];
let calls;
let ownKeys;
let periods;
let calendarFails;
let productionFails;
let performanceHistory;
mock.module('../db/sqlServer.js', { namedExports: {
  sql: { Int: 'int', MAX: -1, NVarChar: () => 'nvarchar', VarChar: () => 'varchar' },
  pool: { request() {
    const params = {};
    return {
      input(name, _type, value) { params[name] = value; return this; },
      async query(text) {
        calls.push({ text, params });
        if ('maxSnapshot' in params) return { recordsets: [ownKeys.map((entityKey) => ({ entityKey })), structure, periods] };
        if ('periodStart' in params) {
          if (calendarFails) throw new Error('Calendario indisponivel');
          return { recordset: [{ totalBusinessDays: 22, elapsedBusinessDays: 20 }] };
        }
        if (text.includes('INTO #PadeOwnEntities')) return { recordsets: [ownKeys.map((entityKey) => ({ entityKey })), structure.map((row) => ({ ...row, COD_AG: 10 }))] };
        if (text.includes('INTO #PadeAgencies')) return { recordsets: [[], [{ id: '100', agencyId: 10 }, { id: '100', agencyId: 10 }, { id: '200', agencyId: 10 }]] };
        if ('stores' in params) {
          assert.deepEqual(JSON.parse(params.stores), ['100', '200']);
          assert.match(text, /EXISTS \(SELECT 1 FROM OPENJSON\(@stores\)/);
          if (productionFails) throw new Error('Produção indisponível');
          return { recordsets: [[{ period: 202601 }], [{ storeId: '100', period: 202601, value: 7 }]] };
        }
        if (text.includes('DATAWAREHOUSE.sys.columns')) return { recordset: [] };
        assert.ok(params.entities, 'Nenhuma leitura de valores sem lista de entidades autorizadas');
        assert.match(text, /entity\.entityType = s\.TIPO_ENTIDADE AND entity\.entityKey = s\.CHAVE/);
        assert.match(text, /s\.IND = @indicator/);
        return { recordset: JSON.parse(params.entities).flatMap(({ entityType, entityKey }) =>
          ((typeof performanceHistory === 'function' ? performanceHistory(entityType, entityKey) : performanceHistory) ?? [
            { DT_DATA: 20260801, APURACAO: 'A', META: 80, REALIZADO: 60 },
            { DT_DATA: 20260901, APURACAO: 'A', META: 100, REALIZADO: 90 },
          ]).map((row) => ({ ...row, TIPO_ENTIDADE: entityType, CHAVE: entityKey, IND: params.indicator }))) };
      },
    };
  } },
} });
const { getPadeTeam, getPadePortfolio } = await import('./padeTeamRepository.js');
const now = new Date('2026-10-15T12:00:00Z');
const ga = { role: 'gerente_area', funcional: '10', scope: { gerenciasArea: [999] } };
const query = { indicator: '272', period: '2026-09' };
test.beforeEach(() => { calls = []; ownKeys = [1]; periods = [{ DT_DATA: 20260901 }, { DT_DATA: 20260801 }]; calendarFails = false; productionFails = false; performanceHistory = undefined; });
const loaded = () => JSON.parse(calls.find((call) => call.params.entities).params.entities);

test('abertura da gestao le somente resumo e coordenacoes, sem recalcular o HUD', async () => {
  const result = await getPadeTeam(ga, query, now);
  assert.equal(calls.length, 2, 'Um lote de contexto e uma leitura do indicador');
  assert.doesNotMatch(calls[0].text, /h\.COD_AG/);
  assert.deepEqual(loaded(), [{ entityType: 5, entityKey: 1 }, { entityType: 4, entityKey: 2 }, { entityType: 4, entityKey: 4 }]);
  assert.equal(result.product.monthly.delivered, 30);
  assert.equal(result.coverage.monthly.total, 2);
  const catalog = buildPadePrograms([], '2026-09', []).flatMap((program) => [
    { indicator: program.indicator, label: program.title },
    ...program.items.map((item) => ({ indicator: item.indicator, label: `${program.title} · ${item.label}` })),
  ]);
  assert.deepEqual(result.indicators, catalog);
});

test('visao comercial e navegacao restringem as chaves e mantem niveis separados', async () => {
  await getPadeTeam(ga, { ...query, level: 'commercial' }, now);
  assert.deepEqual(loaded(), [{ entityType: 5, entityKey: 1 }, ...[2, 3, 5].map((entityKey) => ({ entityType: 3, entityKey }))]);
  calls = [];
  const result = await getPadeTeam(ga, { ...query, entityType: '4', entityKey: '2' }, now);
  assert.deepEqual(loaded(), [{ entityType: 4, entityKey: 2 }, { entityType: 3, entityKey: 2 }, { entityType: 3, entityKey: 3 }]);
  assert.equal(calls[0].params.entityKey, 2);
  assert.match(calls[0].text, /h\.CHAVE_COORDENACAO = @entityKey/);
  assert.equal(result.product.monthly.target, 20);
  calls = [];
  await getPadeTeam(ga, { ...query, indicator: '280', entityType: '3', entityKey: '3' }, now);
  assert.deepEqual(loaded(), [{ entityType: 3, entityKey: 3 }]);
  assert.equal(calls[1].params.indicator, 280);
});

test('comercial III consulta somente a propria coordenacao e seus comerciais', async () => {
  ownKeys = [2];
  await getPadeTeam({ role: 'coordenador', funcional: '20' }, { ...query, entityType: '4', entityKey: '2' }, now);
  assert.equal(calls.length, 2);
  assert.deepEqual(loaded(), [{ entityType: 4, entityKey: 2 }, { entityType: 3, entityKey: 2 }, { entityType: 3, entityKey: 3 }]);
  assert.match(calls[0].text, /own\.entityKey = h\.CHAVE_COORDENACAO/);
});

test('Meu desempenho devolve meta e realizado do 290 em julho sem exigir historico do primeiro semestre', async () => {
  ownKeys = [2];
  periods = [{ DT_DATA: 20260701 }];
  for (const APURACAO of ['A', 'M']) {
    performanceHistory = [{ DT_DATA: 20260701, APURACAO, META: 100, REALIZADO: 80 }];
    const result = await getPadeTeam({ role: 'supervisor', funcional: '20' },
      { indicator: '290', period: '2026-07' }, now);
    assert.equal(result.product.label, 'Crédito na Jornada');
    assert.deepEqual(result.product.monthly, { target: 100, delivered: 80, percentage: 80, gap: -20, status: 'ok' });
    assert.deepEqual(result.product.accumulated, result.product.monthly);
    assert.deepEqual(result.items, []);
  }
});

test('Meu desempenho calcula consorcio por chave com inicios diferentes antes de somar os vinculos', async () => {
  ownKeys = [2, 3];
  periods = [{ DT_DATA: 20260501 }, { DT_DATA: 20260401 }, { DT_DATA: 20260301 }];
  performanceHistory = (_type, key) => key === 2 ? [
    { DT_DATA: 20260301, APURACAO: 'A', META: 100, REALIZADO: 80 },
    { DT_DATA: 20260401, APURACAO: 'A', META: 200, REALIZADO: 160 },
    { DT_DATA: 20260501, APURACAO: 'A', META: 300, REALIZADO: 260 },
  ] : [{ DT_DATA: 20260501, APURACAO: 'A', META: 100, REALIZADO: 120 }];
  const result = await getPadeTeam({ role: 'supervisor', funcional: '20' },
    { indicator: '285', period: '2026-05' }, now);
  assert.equal(result.product.label, 'Consórcio');
  assert.deepEqual(result.product.monthly, { target: 200, delivered: 220, percentage: 110, gap: 20, status: 'ok' });
  assert.equal(result.product.accumulated.target, 400);
  assert.equal(result.product.accumulated.delivered, 380);
  assert.deepEqual(loaded(), [{ entityType: 3, entityKey: 2 }, { entityType: 3, entityKey: 3 }]);
});

test('chaves externas, perfil indevido e periodos invalidos nao consultam valores', async () => {
  await assert.rejects(getPadeTeam(ga, { ...query, entityType: '3', entityKey: '999' }, now), { code: 'PADE_ENTITY_NOT_FOUND' });
  assert.equal(calls.length, 1);
  calls = [];
  await assert.rejects(getPadeTeam({ ...ga, isAdmin: true }, query, now), { code: 'PADE_FORBIDDEN' });
  await assert.rejects(getPadeTeam(ga, { ...query, period: '2026-11' }, now), { code: 'PADE_INVALID_PERIOD' });
  assert.equal(calls.length, 0);
  ownKeys = [];
  await assert.rejects(getPadeTeam(ga, query, now), { code: 'PADE_NO_SCOPE' });
  assert.equal(calls.length, 1);
});

test('mes ausente nao consulta valores; sem periodo usa o ultimo disponivel', async () => {
  await assert.rejects(getPadeTeam(ga, { ...query, period: '2026-07' }, now), { code: 'PADE_PERIOD_NOT_FOUND' });
  assert.equal(calls.length, 1);
  calls = [];
  assert.equal((await getPadeTeam(ga, { indicator: '272' }, now)).period, '2026-09');
  assert.equal(calls[1].params.snapshot, 20260901);
  calls = []; periods = [];
  const empty = await getPadeTeam(ga, { indicator: '272' }, now);
  assert.equal(empty.period, null);
  assert.deepEqual(empty.indicators, []);
  assert.equal(calls.length, 1);
});

test('falha no calendario nao impede os resultados da equipe', async () => {
  calendarFails = true;
  const log = mock.method(console, 'error', () => {});
  try {
    const result = await getPadeTeam(ga, query, new Date('2026-09-28T12:00:00Z'));
    assert.equal(calls.length, 3);
    assert.equal(result.paceApplicable, true);
    assert.equal(result.paceCalendar, null);
    assert.equal(result.product.monthly.delivered, 30);
    assert.equal(log.mock.callCount(), 1);
  } finally { log.mock.restore(); }
});
test('carteira de Contas lê produção somente para chaves autorizadas e chamadas antigas continuam válidas', async () => {
  const legacy = await getPadePortfolio(ga, {});
  assert.equal(calls.length, 2);
  assert.equal(legacy.production, undefined);
  calls = [];
  const portfolio = await getPadePortfolio(ga, { indicator: '270', period: '2026-01' });
  assert.equal(calls.length, 3);
  assert.equal(portfolio.production.monthly.value, 7);
  assert.equal(portfolio.production.accumulated.value, 7);
  assert.equal(calls[2].params.start, 202510);
  assert.equal(calls[2].params.end, 202601);
  assert.match(calls[2].text, /QTD_CONTAS_TABLET_POS/);
  assert.match(calls[2].text, /QTD_CONTA_SALARIO/);
});

test('carteira usa a expressão do indicador selecionado para lojas autorizadas', async () => {
  for (const [indicator, column] of [[272, 'VLR_CONSIG_CONTRATO_AVERBADO'], [337, 'QTD_CARTAO_CONTRATADO'],
    [400, 'QTD_MICROSSEGUROS'], [355, 'QTD_SEG_CARTAO_DEB_CTA'], [356, 'VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO']]) {
    const portfolio = await getPadePortfolio(ga, { indicator: String(indicator), period: '2026-01' });
    assert.equal(portfolio.production.indicator, indicator);
    assert.equal(portfolio.production.monthly.value, 7);
    assert.ok(calls.at(-1).text.includes(column));
    assert.doesNotMatch(calls.at(-1).text, /QTD_CONTAS_TABLET_POS/);
  }
  calls = [];
  const unsupported = await getPadePortfolio(ga, { indicator: '75', period: '2026-01' });
  assert.equal(unsupported.production, undefined);
  assert.equal(calls.some(({ params }) => params.stores), false);
});

test('produção exige mês válido, não permite outra equipe e preserva carteira em falha', async () => {
  await assert.rejects(getPadePortfolio(ga, { indicator: '270' }), { code: 'PADE_INVALID_PERIOD' });
  await assert.rejects(getPadePortfolio(ga, { indicator: '999', period: '2026-01' }), { code: 'PADE_INVALID_INDICATOR' });
  assert.equal(calls.length, 0);
  await assert.rejects(getPadePortfolio(ga, { indicator: '270', period: '2026-01', entityType: '3', entityKey: '999' }), { code: 'PADE_ENTITY_NOT_FOUND' });
  assert.equal(calls.length, 1);
  productionFails = true;
  const log = mock.method(console, 'error', () => {});
  try {
    const portfolio = await getPadePortfolio(ga, { indicator: '270', period: '2026-01' });
    assert.equal(portfolio.summary.storeCount, 2);
    assert.equal(portfolio.production.failed, true);
    assert.equal(portfolio.production.monthly.value, null);
  } finally { log.mock.restore(); }
});
