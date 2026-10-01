// Read-only validation of the real schema, role scoping and authenticated endpoint.
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { getTeamNow } from '../server/services/teamNowService.js';
import { teamNowAgendaSql } from '../server/repositories/teamNowRepository.js';
import routes from '../server/routes/visitRoutesRoutes.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../server/auth/sessionStore.js';

let server;
const tokens = [];
try {
  await poolConnect;
  const users = [{ role: 'admin', isAdmin: true, funcional: '1' }];
  for (const [role, table] of [['gerente_area', 'TB_COORD_GA'], ['coordenador', 'TB_COORD_COORDENADOR'], ['supervisor', 'TB_COORD_SUP']]) {
    const { recordset } = await pool.request().query(`SELECT TOP (1) COD_FUNC FROM TESTE..${table} WHERE COD_FUNC IS NOT NULL ORDER BY COD_FUNC`);
    assert.ok(recordset.length, `Nenhum perfil ${role} para validar`);
    users.push({ role, isAdmin: false, funcional: String(recordset[0].COD_FUNC) });
  }
  const app = express(); app.use('/api', requireAuth); app.use('/api/roteiros', routes);
  server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/roteiros/equipe-agora`;
  assert.equal((await fetch(url)).status, 401);
  for (const user of users) {
    const token = createSession(user); tokens.push(token);
    const headers = { cookie: `${SESSION_COOKIE}=${token}` };
    const response = await fetch(url, { headers });
    if (user.role === 'supervisor') { assert.equal(response.status, 403); continue; }
    assert.equal(response.status, 200, await response.clone().text());
    const body = await response.json();
    assert.equal(Object.values(body.counts).reduce((sum, value) => sum + value, 0), body.items.length);
    assert.equal(new Set(body.items.map(({ id }) => id)).size, body.items.length);
    if (user.role !== 'admin') {
      const isGa = user.role === 'gerente_area';
      const field = isGa ? 'CHAVE_GERENCIA_AREA' : 'CHAVE_COORDENACAO';
      const table = isGa ? 'TB_COORD_GA' : 'TB_COORD_COORDENADOR';
      const own = await pool.request().input('actor', sql.Int, Number(user.funcional)).query(`SELECT ${field} AS id FROM TESTE..${table} WHERE COD_FUNC = @actor`);
      const allowed = new Set(own.recordset.map(({ id }) => Number(id)));
      assert.ok(body.items.every(({ owner }) => allowed.has(owner[isGa ? 'chaveGerenciaArea' : 'chaveCoordenacao'])));
    }
    assert.equal((await fetch(`${url}?chaveSupervisao=2147483647`, { headers })).status, 403);
    if (body.items.length) {
      for (const withVisits of [false, true]) {
        await pool.request().input('owners', sql.NVarChar(sql.MAX), JSON.stringify(body.items.map(({ owner }) => owner)))
          .input('today', sql.Date, body.date).query(teamNowAgendaSql(withVisits));
      }
    }
    console.log(`${user.role}: HTTP autenticado, escopo, filtros e agenda SQL (legado/tratativas) OK; ${body.items.length} gerentes.`);
  }
  const latest = await pool.request().query('SELECT MAX(DATA_ROTEIRO) AS date FROM TESTE..ROTEIROS_MAPA');
  if (latest.recordset[0]?.date) {
    const date = latest.recordset[0].date.toISOString().slice(0, 10);
    const historicalReference = await getTeamNow(users[0], {}, new Date(`${date}T12:00:00-03:00`));
    console.log(`Consulta na data de roteiro mais recente OK; ${historicalReference.items.filter((item) => item.routeId).length} gerentes com agenda.`);
  }
} finally {
  for (const token of tokens) destroySession(token);
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.close();
}
