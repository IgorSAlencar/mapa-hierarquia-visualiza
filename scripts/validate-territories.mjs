import assert from 'node:assert/strict';
import express from 'express';
import mapRoutes from '../server/routes/mapRoutes.js';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession } from '../server/auth/sessionStore.js';
import { getTerritoryData } from '../server/services/territoryService.js';
import { previousTerritoryPeriod } from '../server/domain/territory.js';
import { fetchTerritorySnapshot } from '../server/repositories/territoryRepository.js';

// Read-only integration validation against the configured SQL environment.
let server;
try {
  await poolConnect;
  const admin = { isAdmin: true, role: 'admin', funcional: 'territory-validation' };
  // Exercise the actual repository query with connection-local table variables.
  // No business table is modified, including for zero/null/negative activity cases.
  function fixtureRequest() {
    const request = pool.request();
    return {
      input: (...args) => request.input(...args),
      query: (query) => request.query(`
        DECLARE @FixtureStructure TABLE(CHAVE_SUPERVISAO int, DESC_SUPERVISAO varchar(30), CHAVE_COORDENACAO int, DESC_COORDENACAO varchar(30), CHAVE_GERENCIA_AREA int, DESC_GERENCIA_AREA varchar(30), COD_AG bigint);
        INSERT @FixtureStructure VALUES(100,'GC A',10,'Coord',1,'Gestão',1),(100,'GC A',10,'Coord',1,'Gestão',1),(200,'GC B',10,'Coord',1,'Gestão',2),(300,'GC C',20,'Coord 2',1,'Gestão',3);
        DECLARE @FixtureIndicators TABLE(PERIODO bigint, CHAVE_LOJA bigint, QTD_ATIVOS bigint);
        INSERT @FixtureIndicators VALUES(202608,1,1),(202608,1,1),(202608,2,0),(202608,3,NULL),(202608,4,-1),(202609,5,1),(202607,6,1),(202608,7,2),(202608,8,0),(202608,8,1);
        DECLARE @FixtureStores TABLE(CHAVE_LOJA bigint, COD_AG_LOJA bigint, CD_MUNIC varchar(20));
        INSERT @FixtureStores VALUES(1,1,'4101002'),(1,1,'4101002'),(2,1,'4101002'),(3,1,'4101002'),(4,1,'4101002'),(5,1,'4101002'),(6,1,'4101002'),(7,1,NULL),(8,2,'4101002');
        ${query.replaceAll('MESU..CONS_DISTRIBUICAO_ENTIDADES', '@FixtureStructure')
          .replaceAll('DATAWAREHOUSE..TB_INDICADORES_BE', '@FixtureIndicators')
          .replaceAll('DATALAKE..DL_BRADESCO_EXPRESSO', '@FixtureStores')}
      `),
    };
  }
  const fixture = await fetchTerritorySnapshot({ user: admin, period: 202608 }, fixtureRequest());
  assert.equal(fixture.available, true);
  assert.deepEqual(fixture.stores.map((row) => Number(row.chaveLoja)).sort((a, b) => a - b), [1, 7, 8]);
  assert.equal(fixture.structure.length, 3, 'duplicate structure rows do not multiply counts');
  const absent = await fetchTerritorySnapshot({ user: admin, period: 202606 }, fixtureRequest());
  assert.equal(absent.available, false);
  assert.deepEqual(absent.stores, []);
  console.log('Repository SQL: positive/zero/null/negative activity, duplicates, future/absent periods OK');
  const period = previousTerritoryPeriod();
  const started = Date.now();
  const data = await getTerritoryData({ user: admin });
  const independent = await pool.request().input('period', period).query(`
    SELECT COUNT(DISTINCT s.CHAVE_LOJA) AS stores,
      COUNT(DISTINCT CASE WHEN LEN(LTRIM(RTRIM(s.CD_MUNIC))) = 7 THEN s.CD_MUNIC END) AS municipalities
    FROM DATALAKE..DL_BRADESCO_EXPRESSO s
    WHERE s.CHAVE_LOJA IN (SELECT CHAVE_LOJA FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @period AND QTD_ATIVOS > 0)
      AND s.COD_AG_LOJA IN (SELECT COD_AG FROM MESU..CONS_DISTRIBUICAO_ENTIDADES WHERE CHAVE_SUPERVISAO > 0);
    SELECT COUNT(DISTINCT COD_AG) AS agencies FROM MESU..CONS_DISTRIBUICAO_ENTIDADES WHERE CHAVE_SUPERVISAO > 0;
  `);
  assert.equal(data.summary.storeCount, independent.recordsets[0][0].stores);
  assert.equal(data.summary.municipalityCount, independent.recordsets[0][0].municipalities);
  assert.equal(data.summary.agencyCount, independent.recordsets[1][0].agencies);
  console.log(JSON.stringify({ role: 'admin', period, ms: Date.now() - started, ...data.summary }));
  const users = [];
  for (const [role, table, column] of [
    ['gerente_area', 'TB_COORD_GA', 'CHAVE_GERENCIA_AREA'],
    ['coordenador', 'TB_COORD_COORDENADOR', 'CHAVE_COORDENACAO'],
    ['supervisor', 'TB_COORD_SUP', 'CHAVE_SUPERVISAO'],
  ]) {
    const result = await pool.request().query(`SELECT TOP (1) a.COD_FUNC AS funcional FROM TESTE..${table} a
      WHERE a.COD_FUNC > 0 AND EXISTS (SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e WHERE e.${column} = a.${column})`);
    assert.ok(result.recordset[0], `No user available for ${role}`);
    const user = { ...result.recordset[0], role, isAdmin: false };
    const scoped = await getTerritoryData({ user });
    const allowed = await pool.request().input('funcional', Number(user.funcional)).query(`SELECT DISTINCT e.CHAVE_SUPERVISAO AS chave
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e WHERE EXISTS (SELECT 1 FROM TESTE..${table} a WHERE a.COD_FUNC = @funcional AND a.${column} = e.${column})`);
    const allowedKeys = new Set(allowed.recordset.map((row) => Number(row.chave)));
    assert.ok(scoped.items.length > 0);
    assert.ok(scoped.items.every((item) => allowedKeys.has(item.chaveSupervisao)));
    assert.ok(scoped.areas.features.every((f) => allowedKeys.has(f.properties.chave_supervisao)));
    const outsideGa = data.options.gerencias.find((item) => !scoped.options.gerencias.some((allowed) => allowed.chave === item.chave));
    if (outsideGa) {
      const outside = await getTerritoryData({ user, chaveGerenciaArea: outsideGa.chave });
      assert.equal(outside.items.length, 0);
      assert.equal(outside.areas.features.length, 0);
    }
    users.push(user);
    console.log(JSON.stringify({ role, ...scoped.summary }));
  }
  const app = express();
  app.use('/api/map', requireAuth, mapRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/map`;
  assert.equal((await fetch(`${base}/territorios-atuacao`)).status, 401);
  for (const user of [admin, ...users]) {
    const headers = { cookie: `map_session=${createSession(user)}` };
    const response = await fetch(`${base}/territorios-atuacao`, { headers });
    assert.equal(response.status, user.role === 'supervisor' ? 403 : 200);
    assert.equal((await fetch(`${base}/areas-supervisao`, { headers })).status, 200);
    if (user.role !== 'supervisor') assert.equal((await fetch(`${base}/territorios-atuacao?chaveCoordenacao=abc`, { headers })).status, 400);
  }
  console.log('SQL totals, scoped filters, own-area compatibility, HTTP authorization: OK');
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.close();
}
