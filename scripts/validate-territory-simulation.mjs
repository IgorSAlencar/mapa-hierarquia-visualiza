import assert from 'node:assert/strict';
import express from 'express';
import mapRoutes from '../server/routes/mapRoutes.js';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession } from '../server/auth/sessionStore.js';
import { getTerritorySimulationData } from '../server/services/territoryService.js';
import { simulateTerritories } from '../src/lib/territorySimulation.ts';
let server;
try {
  await poolConnect;
  const admin = { isAdmin: true, role: 'admin', funcional: 'simulation-validation' };
  const input = await getTerritorySimulationData({ user: admin });
  assert.ok(input.managers.length > 1 && input.agencies.length > 0);
  assert.equal(input.available, true);
  assert.equal(input.productionAvailable, true);
  const storeKeys = [...new Set(input.agencies.flatMap(agency => agency.stores.map(store => store.id)))];
  const types = await pool.request().input('storeKeys', JSON.stringify(storeKeys)).query(`
    SELECT COUNT(DISTINCT CHAVE_LOJA) AS stores,
      SUM(CASE WHEN ISNULL(LTRIM(RTRIM(TIPO_POSTO)), '') NOT IN (N'Tradicional', N'Ilha') THEN 1 ELSE 0 END) AS excludedTypes
    FROM DATALAKE..DL_BRADESCO_EXPRESSO WHERE CHAVE_LOJA IN (SELECT value FROM OPENJSON(@storeKeys));
  `);
  assert.equal(types.recordset[0].stores, storeKeys.length);
  assert.equal(types.recordset[0].excludedTypes, 0, 'redistribution and its production must use only active Tradicional and Ilha stores');
  const keys = input.managers.filter(manager => manager.seat && input.agencies.some(a => a.owner === manager.key && !a.locked)).slice(0, Number(process.argv[2] ?? 8)).map(m => m.key);
  const started = performance.now();
  const result = simulateTerritories(input, { managerKeys: keys, metrics: ['stores', 'credit', 'business', 'accounting'], priority: 60, preserve: 25, radiusKm: null, relocate: true });
  assert.ok(result.maximumAfter <= result.radiusKm + 1e-7);
  assert.ok(result.after.every(row => row.agencies > 0));
  for (const metric of ['agencies', 'stores', 'credit', 'business', 'accounting']) {
    const total = side => result[side].reduce((sum, row) => sum + row[metric], 0);
    assert.ok(Math.abs(total('before') - total('after')) <= Math.max(1, total('before')) * 1e-10);
  }
  console.log(JSON.stringify({ period: input.period, productionPeriods: input.productionPeriods, participants: keys.length,
    agencies: result.before.reduce((n, r) => n + r.agencies, 0), stores: result.before.reduce((n, r) => n + r.stores, 0),
    balanceBefore: result.balanceBefore, balanceAfter: result.balanceAfter, maximumBefore: result.maximumBefore, maximumAfter: result.maximumAfter,
    movedAgencies: result.movedAgencies, ms: Math.round(performance.now() - started) }));
  const app = express(); app.use('/api/map', requireAuth, mapRoutes);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/map/territorios-atuacao/simulacao`;
  assert.equal((await fetch(base)).status, 401);
  const supervisor = { role: 'supervisor', funcional: '123', isAdmin: false };
  assert.equal((await fetch(base, { headers: { cookie: `map_session=${createSession(supervisor)}` } })).status, 403);
  const headers = { cookie: `map_session=${createSession(admin)}` };
  assert.equal((await fetch(base + '?chaveGerenciaArea=1,abc', { headers })).status, 400);
  const response = await fetch(base, { headers }); assert.equal(response.status, 200);
  assert.equal((await response.json()).agencies.length, input.agencies.length);
  const userRow = await pool.request().query(`SELECT TOP (1) COD_FUNC AS funcional FROM TESTE..TB_COORD_COORDENADOR WHERE COD_FUNC > 0`);
  const user = { ...userRow.recordset[0], role: 'coordenador', isAdmin: false };
  const scoped = await getTerritorySimulationData({ user });
  const allowed = await pool.request().input('funcional', Number(user.funcional)).query(`SELECT DISTINCT e.CHAVE_SUPERVISAO AS id
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e WHERE EXISTS(SELECT 1 FROM TESTE..TB_COORD_COORDENADOR c
      WHERE c.COD_FUNC = @funcional AND c.CHAVE_COORDENACAO = e.CHAVE_COORDENACAO)`);
  const allowedKeys = new Set(allowed.recordset.map(row => Number(row.id)));
  assert.ok(scoped.managers.length > 0 && scoped.managers.every(m => allowedKeys.has(m.key)));
  assert.ok(scoped.agencies.every(a => allowedKeys.has(a.owner)));
  console.log('PASS: real SQL preparation, two production months, simulation constraints, HTTP authorization and coordinator scope. No business data written.');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await pool.close();
}
