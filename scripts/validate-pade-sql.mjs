// --apply-seed atualiza apenas a base ficticia, com todos os batches na mesma transacao.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import express from 'express';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { getPadePerformance } from '../server/repositories/padeRepository.js';
import padeRoutes from '../server/routes/padeRoutes.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../server/auth/sessionStore.js';

let httpServer;
const tokens = [];

try {
  await poolConnect;
  if (process.argv.includes('--apply-seed')) {
    const source = await readFile(new URL('../create_table/09_pade_tb_supera_2026.sql', import.meta.url), 'utf8');
    const transaction = new sql.Transaction(pool);
    let rolledBack = false;
    transaction.on('rollback', () => { rolledBack = true; });
    await transaction.begin();
    try {
      for (const batch of source.split(/^\s*GO\s*$/im).filter((part) => part.trim())) {
        await new sql.Request(transaction).batch(batch);
      }
      await transaction.commit();
      console.log('Seed PADE aplicado em transacao unica.');
    } catch (error) {
      if (!rolledBack) await transaction.rollback();
      throw error;
    }
  }

  const result = await pool.request().query(`
    SELECT COUNT(*) AS rows, COUNT(DISTINCT IND) AS indicators,
      COUNT(DISTINCT DT_DATA) AS periods,
      SUM(CASE WHEN META_GRUPO IS NULL OR RLZ_GRUPO IS NULL THEN 1 ELSE 0 END) AS missingGroups
    FROM PADE..TB_SUPERA_2026;
    SELECT TIPO_ENTIDADE AS type, COUNT(DISTINCT CHAVE) AS entities
    FROM PADE..TB_SUPERA_2026 GROUP BY TIPO_ENTIDADE ORDER BY TIPO_ENTIDADE;
    SELECT COUNT(*) AS mismatches FROM PADE..TB_SUPERA_2026
    WHERE ABS(ATG - REALIZADO / NULLIF(META, 0)) > 0.000001;
    SELECT COUNT(*) AS mismatches
    FROM PADE..TB_SUPERA_2026 ga
    CROSS APPLY (
      SELECT SUM(s.META) AS meta, SUM(s.REALIZADO) AS realizado
      FROM PADE..TB_SUPERA_2026 s
      WHERE s.TIPO_ENTIDADE = 3 AND s.DT_DATA = ga.DT_DATA AND s.IND = ga.IND
        AND EXISTS (SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
          WHERE h.CHAVE_SUPERVISAO = s.CHAVE AND h.CHAVE_GERENCIA_AREA = ga.CHAVE)
    ) totals
    WHERE ga.TIPO_ENTIDADE = 5
      AND (ABS(ga.META - totals.meta) > 0.0001 OR ABS(ga.REALIZADO - totals.realizado) > 0.0001);
    SELECT COUNT(*) AS rows FROM PADE..VW_SUPERA_2026_HIERARQUIA;
  `);
  assert.deepEqual(result.recordsets[0][0], { rows: 33975, indicators: 25, periods: 9, missingGroups: 0 });
  assert.deepEqual(result.recordsets[1], [
    { type: 3, entities: 132 }, { type: 4, entities: 11 }, { type: 5, entities: 6 }, { type: 6, entities: 2 },
  ]);
  assert.equal(result.recordsets[2][0].mismatches, 0, 'Atingimentos devem corresponder a realizado/meta.');
  assert.equal(result.recordsets[3][0].mismatches, 0, 'GA deve refletir as supervisoes sem duplicar niveis.');
  assert.equal(result.recordsets[4][0].rows, 33975, 'A view deve preservar todas as linhas.');
  console.log('SQL PADE OK: 33.975 linhas, 25 indicadores, 9 periodos, niveis, atingimentos e totais hierarquicos.');

  const fixtureDate = new Date('2026-09-26T12:00:00Z');
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00011, `${actual} difere de ${expected}`);
  let supervisor;
  for (const [role, table, key, type] of [
    ['gerente_area', 'TB_COORD_GA', 'CHAVE_GERENCIA_AREA', 5],
    ['coordenador', 'TB_COORD_COORDENADOR', 'CHAVE_COORDENACAO', 4],
    ['supervisor', 'TB_COORD_SUP', 'CHAVE_SUPERVISAO', 3],
  ]) {
    const fixture = (await pool.request().query(`SELECT TOP (1) COD_FUNC FROM TESTE..${table} WHERE COD_FUNC IS NOT NULL ORDER BY COD_FUNC`)).recordset[0];
    const user = { role, funcional: String(fixture.COD_FUNC), isAdmin: false,
      scope: { gerenciasArea: [999999], coordenacoes: [999999], supervisoes: [999999] } };
    if (role === 'supervisor') supervisor = user;
    const response = await getPadePerformance(user, '2026-09', fixtureDate);
    assert.equal(response.scope.type, type);
    assert.equal(response.period, '2026-09');
    assert.equal(response.availablePeriods.length, 9);
    assert.equal(response.programs.length, 9);
    const expected = await pool.request().input('funcional', sql.Int, fixture.COD_FUNC).query(`
      SELECT DISTINCT ${key} AS entityKey FROM TESTE..${table} WHERE COD_FUNC = @funcional;
      SELECT s.DT_DATA, s.IND, SUM(s.META) AS target, SUM(s.REALIZADO) AS delivered
      FROM PADE..TB_SUPERA_2026 s
      WHERE s.TIPO_ENTIDADE = ${type} AND s.DT_DATA IN (20260801, 20260901)
        AND s.IND IN (272, 75)
        AND s.CHAVE IN (SELECT ${key} FROM TESTE..${table} WHERE COD_FUNC = @funcional)
      GROUP BY s.DT_DATA, s.IND;
    `);
    assert.deepEqual(response.scope.entities.map((entity) => entity.entityKey).sort(), expected.recordsets[0].map((entity) => entity.entityKey).sort());
    const current = expected.recordsets[1].find((item) => item.DT_DATA === 20260901 && item.IND === 272);
    const previous = expected.recordsets[1].find((item) => item.DT_DATA === 20260801 && item.IND === 272);
    const credit = response.programs.find((item) => item.indicator === 272);
    close(credit.monthly.target, current.target - previous.target);
    close(credit.monthly.delivered, current.delivered - previous.delivered);
    close(credit.monthly.percentage, (current.delivered - previous.delivered) / (current.target - previous.target) * 100);
    close(credit.accumulated.target, current.target);
    close(credit.accumulated.percentage, current.delivered / current.target * 100);
    const pade = response.programs.find((item) => item.indicator === 75);
    const position = expected.recordsets[1].find((item) => item.DT_DATA === 20260901 && item.IND === 75);
    close(pade.monthly.target, position.target);
    assert.deepEqual(pade.monthly, pade.accumulated);
    assert.ok(response.programs.every((item) => item.monthly.status === 'ok' && item.accumulated.status === 'ok'));
    for (const product of response.programs.filter((item) => item.items.length)) {
      for (const mode of ['monthly', 'accumulated']) {
        close(product[mode].target, product.items.reduce((sum, child) => sum + child[mode].target, 0));
        close(product[mode].delivered, product.items.reduce((sum, child) => sum + child[mode].delivered, 0));
      }
    }
  }
  await assert.rejects(getPadePerformance({ ...supervisor, isAdmin: true }, '2026-09', fixtureDate), { code: 'PADE_FORBIDDEN' });
  await assert.rejects(getPadePerformance({ ...supervisor, role: 'admin' }, '2026-09', fixtureDate), { code: 'PADE_FORBIDDEN' });
  await assert.rejects(getPadePerformance({ ...supervisor, funcional: '2147483647' }, '2026-09', fixtureDate), { code: 'PADE_NO_SCOPE' });
  await assert.rejects(getPadePerformance(supervisor, '2026-10', fixtureDate), { code: 'PADE_INVALID_PERIOD' });

  const app = express();
  app.use('/api/pade', requireAuth, padeRoutes);
  httpServer = app.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const url = `http://127.0.0.1:${httpServer.address().port}/api/pade/desempenho`;
  assert.equal((await fetch(url)).status, 401);
  const requestAs = (user, suffix = '') => {
    const token = createSession(user); tokens.push(token);
    return fetch(url + suffix, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } });
  };
  assert.equal((await requestAs({ ...supervisor, role: 'admin', isAdmin: true })).status, 403);
  const allowed = await requestAs(supervisor, '?period=2026-09&entityKey=999999&role=admin');
  assert.equal(allowed.status, 200);
  assert.match(allowed.headers.get('cache-control'), /no-store/);
  const body = await allowed.json();
  assert.equal(body.scope.type, 3);
  assert.ok(body.scope.entities.every((entity) => entity.entityKey !== 999999));
  console.log('API PADE OK: GA/Coord/Sup conferidos com o SQL, mensal/acumulado, sessao obrigatoria, admin bloqueado e chaves do cliente ignoradas.');
} finally {
  tokens.forEach(destroySession);
  if (httpServer) await new Promise((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  await pool.close();
}
