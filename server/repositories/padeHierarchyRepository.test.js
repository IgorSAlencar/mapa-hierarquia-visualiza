import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { PADE_PROGRAMS } from '../domain/padePerformance.js';
import { requireAuth } from '../auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../auth/sessionStore.js';

const hierarchy = [
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 2, CHAVE_SUPERVISAO: 2, DESC_COORDENACAO: 'Norte', coordName: 'Ana', supName: 'Bruno' },
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 2, CHAVE_SUPERVISAO: 3, DESC_COORDENACAO: 'Norte', coordName: 'Ana', supName: 'Carla' },
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 4, CHAVE_SUPERVISAO: 5, DESC_COORDENACAO: 'Sul', coordName: 'Diego' },
  { CHAVE_GERENCIA_AREA: 9, CHAVE_COORDENACAO: 8, CHAVE_SUPERVISAO: 6, DESC_COORDENACAO: 'Outra gestão', coordName: 'Externo' },
];
const assignments = { 10: [1], 11: [9], 20: [2], 21: [2, 4], 22: [7], 99: [] };
let calls;
let periods;
let valuesFail;
mock.module('../db/sqlServer.js', { namedExports: {
  sql: { Int: 'int', MAX: -1, NVarChar: () => 'nvarchar' },
  pool: { request() {
    const params = {};
    return {
      input(name, _type, value) { params[name] = value; return this; },
      async query(text) {
        calls.push({ text, params });
        if ('maxSnapshot' in params) {
          assert.match(text, /WHERE COD_FUNC = @funcional/);
          assert.match(text, /EXISTS \(SELECT 1 FROM #PadeOwnEntities own WHERE own.entityKey = h\./);
          assert.doesNotMatch(text, /h\.COD_AG/);
          const key = text.includes('SELECT DISTINCT CHAVE_GERENCIA_AREA AS entityKey') ? 'CHAVE_GERENCIA_AREA' : 'CHAVE_COORDENACAO';
          const ownKeys = assignments[params.funcional] ?? [];
          const structure = hierarchy.filter((row) => ownKeys.includes(row[key]));
          return { recordsets: [ownKeys.map((entityKey) => ({ entityKey })), [...structure, ...structure], periods] };
        }
        assert.match(text, /PRIMARY KEY \(entityType, entityKey\)/);
        assert.match(text, /SELECT DISTINCT entityType, entityKey FROM OPENJSON\(@entities\)/);
        assert.match(text, /entity\.entityType = s\.TIPO_ENTIDADE AND entity\.entityKey = s\.CHAVE/);
        assert.match(text, /s\.IND IN .*OPENJSON\(@indicators\)/);
        assert.match(text, /s\.DT_DATA BETWEEN 20260101 AND @snapshot/);
        assert.deepEqual(JSON.parse(params.indicators), PADE_PROGRAMS.map((program) => program.indicator));
        if (valuesFail) throw new Error('SQL indisponível');
        const rows = JSON.parse(params.entities).flatMap(({ entityType, entityKey }) => JSON.parse(params.indicators)
          .filter((indicator) => indicator !== 337)
          .flatMap((indicator) => Array.from({ length: 9 }, (_, i) => {
            const month = i + 1;
            if (indicator === 270 && month === 3) return null;
            return { TIPO_ENTIDADE: entityType, CHAVE: entityKey, IND: indicator, DT_DATA: 20260001 + month * 100,
              APURACAO: indicator === 272 ? 'A' : 'M', META: indicator === 124 ? 0 : month === 9 ? 100 : 80,
              REALIZADO: entityType === 4 ? month === 9 ? 110 : 80 : month === 9 ? 40 : 30 };
          }).filter(Boolean)));
        return { recordset: rows };
      },
    };
  } },
} });
const { getPadeHierarchy } = await import('./padeTeamRepository.js');
const { default: padeRoutes } = await import('../routes/padeRoutes.js');
const now = new Date('2026-10-07T12:00:00Z');
const ga = { role: 'gerente_area', funcional: '10', isAdmin: false, scope: { gerenciasArea: [9] } };
const coord = { role: 'coordenador', funcional: '20', isAdmin: false, scope: { coordenacoes: [8] } };
test.beforeEach(() => { calls = []; periods = [{ DT_DATA: 20260901 }, { DT_DATA: 20260801 }]; valuesFail = false; });

test('hierarquia deduplica vinculos, separa tipos e consulta nove indicadores em lote', async () => {
  const result = await getPadeHierarchy(ga, { period: '2026-09' }, now);
  assert.equal(calls.length, 2);
  assert.equal(result.programs.length, 9);
  assert.deepEqual(result.rows.map((row) => [row.entityType, row.entityKey, row.parentKey]),
    [[4, 2, null], [3, 2, 2], [3, 3, 2], [4, 4, null], [3, 5, 4]]);
  for (const row of result.rows) assert.deepEqual(row.products.map((product) => product.indicator), result.programs.map((program) => program.indicator));
  const [parent, child] = result.rows;
  assert.equal(parent.products[0].monthly.percentage, 150);
  assert.equal(child.products[0].monthly.percentage, 50);
  assert.equal(parent.products[0].accumulated.percentage, 110);
  for (const indicator of [75, 141, 380]) {
    const product = parent.products.find((product) => product.indicator === indicator);
    assert.deepEqual(product.monthly, product.accumulated);
  }
  assert.equal(parent.products.find((product) => product.indicator === 124).monthly.status, 'no_target');
  assert.equal(parent.products.find((product) => product.indicator === 337).monthly.status, 'missing_data');
  assert.equal(parent.products.find((product) => product.indicator === 270).accumulated.status, 'incomplete_history');
});

test('gestoes e coordenador sao isolados pelo vinculo funcional, sem confiar em selecoes do cliente', async () => {
  const own = await getPadeHierarchy(coord, { period: '2026-09', entityType: '4', entityKey: '8' }, now);
  assert.deepEqual(own.rows.map((row) => row.entityKey), [2, 2, 3]);
  assert.match(calls[0].text, /own\.entityKey = h\.CHAVE_COORDENACAO/);
  assert.equal(calls[0].params.entityKey, undefined);
  calls = [];
  const other = await getPadeHierarchy({ ...ga, funcional: '11' }, {}, now);
  assert.deepEqual(other.rows.map((row) => row.entityKey), [8, 6]);
  assert.ok(other.rows.every((row) => !own.rows.some((item) => item.entityType === row.entityType && item.entityKey === row.entityKey)));
  const multiple = await getPadeHierarchy({ ...coord, funcional: '21' }, {}, now);
  assert.deepEqual(multiple.rows.filter((row) => row.entityType === 4).map((row) => row.entityKey), [2, 4]);
});

test('coordenacao sem comerciais continua visivel e ausencia de vinculo e recusada', async () => {
  const result = await getPadeHierarchy({ ...coord, funcional: '22' }, {}, now);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].entityKey, 7);
  assert.equal(result.rows[0].name, '');
  await assert.rejects(getPadeHierarchy({ ...ga, funcional: '99' }, {}, now), { code: 'PADE_NO_SCOPE' });
});

test('periodos invalidos, ausentes e sem dados; perfis indevidos nao consultam valores', async () => {
  for (const user of [{ ...ga, isAdmin: true }, { ...ga, role: 'admin' }, { ...ga, role: 'supervisor' }]) {
    await assert.rejects(getPadeHierarchy(user, {}, now), { status: 403 });
  }
  for (const period of ['2026-13', '2026-11', '2025-09', ['2026-09']]) {
    await assert.rejects(getPadeHierarchy(ga, { period }, now), { code: 'PADE_INVALID_PERIOD' });
  }
  assert.equal(calls.length, 0);
  await assert.rejects(getPadeHierarchy(ga, { period: '2026-07' }, now), { code: 'PADE_PERIOD_NOT_FOUND' });
  assert.equal(calls.length, 1);
  calls = []; periods = [];
  const empty = await getPadeHierarchy(ga, {}, now);
  assert.equal(empty.period, null);
  assert.deepEqual(empty.rows, []);
  assert.equal(calls.length, 1);
});

test('falha nos valores e propagada sem fabricar resultados', async () => {
  valuesFail = true;
  await assert.rejects(getPadeHierarchy(ga, {}, now), /SQL indisponível/);
});

test('rota HTTP exige sessao, bloqueia perfis e devolve cache privado', async () => {
  const app = express(); app.use('/api/pade', requireAuth, padeRoutes);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/pade/hierarquia?period=2026-09`;
  const tokens = [];
  const request = (user, target = url) => {
    const token = createSession(user); tokens.push(token);
    return fetch(target, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } });
  };
  try {
    assert.equal((await fetch(url).catch((error) => { throw error.cause ?? error; })).status, 401);
    for (const user of [{ ...ga, role: 'supervisor' }, { ...ga, isAdmin: true }]) {
      assert.equal((await request(user)).status, 403);
    }
    for (const user of [ga, coord]) {
      const response = await request(user);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const body = await response.json();
      assert.equal(body.period, '2026-09');
      assert.equal(body.programs.length, 9);
      if (user.role === 'coordenador') assert.ok(body.rows.every((row) => row.entityKey === 2 || row.entityKey === 3));
    }
    assert.equal((await request(ga, url.replace('2026-09', '2026-13'))).status, 400);
  } finally {
    tokens.forEach(destroySession);
    await new Promise((resolve) => server.close(resolve));
  }
});
