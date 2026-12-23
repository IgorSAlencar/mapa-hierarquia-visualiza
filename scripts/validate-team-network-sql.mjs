// SQL integration checks. Fixtures live only in transaction-scoped temporary
// tables; application tables are read, never modified by this script.
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { pool, poolConnect, sql } from "../server/db/sqlServer.js";
import { getTeamNetwork, getTeamNetworkDetails, getTeamPreview2027 } from "../server/repositories/teamNetworkRepository.js";
import teamRoutes from "../server/routes/teamManagementRoutes.js";
import { requireAuth } from "../server/auth/authMiddleware.js";
import { createSession, destroySession, SESSION_COOKIE } from "../server/auth/sessionStore.js";

const reference = new Date("2026-12-06T12:00:00Z");
const admin = { isAdmin: true, role: "admin", funcional: "1" };
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`.toUpperCase();
let tx, server, token;
try {
  await poolConnect;
  tx = new sql.Transaction(pool);
  await tx.begin();
  await new sql.Request(tx).batch(`
    CREATE TABLE #FixtureOwners(ID uniqueidentifier,NIVEL int,CHAVE int,CHAVE_GERENCIA_AREA int,CHAVE_COORDENACAO int,CHAVE_SUPERVISAO int,COD_FUNC int,FIM_EM_UTC datetime2);
    INSERT #FixtureOwners VALUES
      ('${id(1)}',5,10,10,0,0,100,NULL),('${id(2)}',4,20,10,20,0,200,NULL),
      ('${id(3)}',3,30,10,20,30,300,NULL),('${id(4)}',3,31,10,20,31,301,NULL),
      ('${id(5)}',5,11,11,0,0,101,NULL),('${id(6)}',3,30,10,20,30,999,'20261101');
    CREATE TABLE #FixtureGa(COD_FUNC int,CHAVE_GERENCIA_AREA int);
    INSERT #FixtureGa VALUES(100,10),(101,11);
    CREATE TABLE #FixtureCoord(COD_FUNC int,CHAVE_COORDENACAO int);
    INSERT #FixtureCoord VALUES(200,20);
    CREATE TABLE #FixtureSup(COD_FUNC int,CHAVE_SUPERVISAO int);
    INSERT #FixtureSup VALUES(300,30),(301,31);
    CREATE TABLE #FixtureUnits(COD bigint,TIPO varchar(2),CHAVE_GERENCIA_AREA int,CHAVE_COORDENACAO int,CHAVE_SUPERVISAO int,DT_DATA datetime2,DT_ENCERRAMENTO datetime2);
    INSERT #FixtureUnits VALUES
      (1,'AG',10,20,30,'20261206',NULL),(2,'AG',10,20,30,'20261206','20261110'),
      (3,'AG',10,20,31,'20261206',NULL),(4,'AG',11,21,32,'20261206',NULL),
      (101,'PA',10,20,30,'20261206',NULL),(102,'PA',10,20,30,'20261206','20261206'),
      (103,'PA',10,20,31,'20261206','20270101');
    INSERT #FixtureUnits SELECT COD,TIPO,CHAVE_GERENCIA_AREA,CHAVE_COORDENACAO,CHAVE_SUPERVISAO,'20261205',DT_ENCERRAMENTO FROM #FixtureUnits;
    CREATE TABLE #FixtureHierarchy(COD_AG bigint,CHAVE_GERENCIA_AREA int,CHAVE_COORDENACAO int,CHAVE_SUPERVISAO int);
    INSERT #FixtureHierarchy VALUES(1,10,20,30),(1,10,20,30),(2,10,20,30),(3,10,20,31),(4,11,21,32);
    CREATE TABLE #FixtureStores(CHAVE_LOJA bigint,COD_AG_LOJA bigint,TIPO_POSTO varchar(50));
    INSERT #FixtureStores VALUES(1,1,'Tradicional'),(1,1,'Tradicional'),(2,1,' Ilha '),(3,1,'Outro'),
      (4,1,'Tradicional'),(5,1,'Tradicional'),(6,3,'Ilha'),(7,4,'Tradicional'),
      (8,1,'Gerenciada'),(9,1,'Exclusivo'),(10,1,'Mesa de Negócios');
    CREATE TABLE #FixtureIndicators(CHAVE_LOJA bigint,PERIODO bigint,QTD_ATIVOS bigint);
    INSERT #FixtureIndicators VALUES(1,202611,1),(1,202611,1),(2,202611,1),(3,202611,1),
      (4,202611,0),(5,202610,1),(6,202611,1),(7,202611,1),
      (8,202611,1),(9,202611,1),(10,202611,1);
    ALTER TABLE #FixtureUnits ADD NOME nvarchar(200),COD_AG bigint,NOME_AG nvarchar(200);
    ALTER TABLE #FixtureStores ADD NOME_LOJA nvarchar(200);
    ALTER TABLE #FixtureHierarchy ADD DESC_GERENCIA_AREA nvarchar(100),DESC_COORDENACAO nvarchar(100),DESC_SUPERVISAO nvarchar(100);
    ALTER TABLE #FixtureGa ADD NOME_FUNC nvarchar(200);
    ALTER TABLE #FixtureCoord ADD NOME_FUNC nvarchar(200);
    ALTER TABLE #FixtureSup ADD NOME_FUNC nvarchar(200);
    CREATE TABLE #FixtureAgencies(COD_AG bigint,NOME_AG nvarchar(200));
    INSERT #FixtureAgencies VALUES(1,N'Agência Centro'),(2,N'Agência Encerrada'),(3,N'Agência Bairro'),(4,N'Agência Externa');
  `);
  await new sql.Request(tx).batch(`
    SELECT COD_AG, NOME_AG, 501 AS CHAVE_GERENCIA_SENIOR, N'Sênior' AS DESC_GERENCIA_SENIOR,
      N'Ana' AS NOME_GERENTE_SENIOR, 401 AS CHAVE_GERENCIA_LIDER, N'Líder' AS DESC_GERENCIA_LIDER,
      N'Luiz' AS NOME_GERENTE_LIDER, CASE WHEN COD_AG=4 THEN 999 ELSE 301 END AS CHAVE_GERENCIA_COMERCIAL, N'Centro' AS DESC_GERENCIA_COMERCIAL
    INTO #FixturePreview FROM #FixtureAgencies WHERE COD_AG <> 3;
    UPDATE #FixtureUnits SET NOME=CONCAT(TIPO,N' ',COD),COD_AG=CASE WHEN COD>100 THEN COD-100 ELSE COD END,NOME_AG=CONCAT(N'Agência ',CASE WHEN COD>100 THEN COD-100 ELSE COD END);
    UPDATE #FixtureStores SET NOME_LOJA=CONCAT(N'Loja ',CHAVE_LOJA);
    UPDATE #FixtureHierarchy SET DESC_GERENCIA_AREA=CONCAT(N'Gestão ',CHAVE_GERENCIA_AREA),DESC_COORDENACAO=CONCAT(N'Coordenação ',CHAVE_COORDENACAO),DESC_SUPERVISAO=CONCAT(N'Comercial ',CHAVE_SUPERVISAO);
    UPDATE #FixtureGa SET NOME_FUNC=CONCAT(N'Gestor ',COD_FUNC);
    UPDATE #FixtureCoord SET NOME_FUNC=CONCAT(N'Coordenador ',COD_FUNC);
    UPDATE #FixtureSup SET NOME_FUNC=CONCAT(N'Comercial ',COD_FUNC);
    INSERT #FixtureSup (COD_FUNC, CHAVE_SUPERVISAO, NOME_FUNC)
      VALUES (501,301,N'  Sofia Lima  '),(502,301,N'Outro vínculo');
  `);
  const tables = {
    "TESTE.dbo.TB_Hierarquia_2027": "#FixturePreview",
    "TESTE..TB_COORD_SUP": "#FixtureSup",
    "TESTE.dbo.TB_EQUIPE_VINCULO": "#FixtureOwners",
    "TESTE.dbo.TB_COORD_GA": "#FixtureGa",
    "TESTE.dbo.TB_COORD_COORDENADOR": "#FixtureCoord",
    "TESTE.dbo.TB_COORD_SUP": "#FixtureSup",
    "PADE.dbo.ESTRUTURA_REDES": "#FixtureUnits",
    "MESU..CONS_DISTRIBUICAO_ENTIDADES": "#FixtureHierarchy",
    "DATALAKE..DL_BRADESCO_EXPRESSO": "#FixtureStores",
    "DATAWAREHOUSE..TB_INDICADORES_BE": "#FixtureIndicators",
    "TESTE..TB_COORD_AG_IGOR": "#FixtureAgencies",
  };
  const fixtureRequest = () => {
    const request = new sql.Request(tx), query = request.query.bind(request);
    request.query = source => {
      for (const [table, replacement] of Object.entries(tables)) source = source.replaceAll(table, replacement);
      assert.doesNotMatch(source, /\b(?:TESTE|PADE|MESU|DATALAKE|DATAWAREHOUSE)\s*\./i);
      return query(source);
    };
    return request;
  };
  const fixture = user => getTeamNetwork(user, reference, fixtureRequest());
  const preview = (user, selection) => getTeamPreview2027(user, selection, reference, fixtureRequest());
  const supervisor = { role: "supervisor", funcional: "300" };
  const previewRows = (await preview(supervisor)).items;
  assert.ok(previewRows.every(row => row.hierarchy.commercial.name === "Sofia Lima"));
  assert.deepEqual(previewRows.map(r => [r.code, r.agencies, r.pas, r.stores]).sort(), [["1",1,1,2], ["2",0,0,0]]);
  for (const path of ["501", "501-401", "501-401-301"]) {
    for (const [kind, total] of [["AG",1], ["PA",1], ["BE",2]]) {
      const list = await preview(supervisor, { path, kind });
      assert.equal(list.total, total);
      assert.ok(list.items.every(r => r.agencyCode === "1" && r.hierarchy.area.name === "Ana"
        && r.hierarchy.coordination.name === "Luiz" && r.hierarchy.commercial.key === 301
        && r.hierarchy.commercial.name === "Sofia Lima"));
    }
  }
  assert.equal((await preview(admin, { path: "501", kind: "BE" })).total, 3);
  const unmatched = await preview(admin, { path: "501-401-999", kind: "AG" });
  assert.equal(unmatched.total, 1);
  assert.equal(unmatched.items[0].hierarchy.commercial.name, null);
  assert.equal((await preview(supervisor, { path: "501-402", kind: "BE" })).total, 0);
  await assert.rejects(preview(admin, { path: "501-X", kind: "AG" }), /inválida/);
  await new sql.Request(tx).batch(`
    ALTER TABLE #FixturePreview ALTER COLUMN CHAVE_GERENCIA_SENIOR int NULL;
    ALTER TABLE #FixturePreview ALTER COLUMN CHAVE_GERENCIA_LIDER int NULL;
    ALTER TABLE #FixturePreview ALTER COLUMN CHAVE_GERENCIA_COMERCIAL int NULL;
    UPDATE #FixturePreview SET CHAVE_GERENCIA_SENIOR=NULL,
    CHAVE_GERENCIA_LIDER=NULL, CHAVE_GERENCIA_COMERCIAL=NULL WHERE COD_AG IN (1,4)`);
  for (const path of ["0", "0-0", "0-0-0"]) {
    const list = await preview(admin, { path, kind: "AG" });
    assert.deepEqual(list.items.map(row => row.code).sort(), ["1", "4"]);
    assert.deepEqual((await preview(supervisor, { path, kind: "AG" })).items.map(row => row.code), ["1"]);
  }
  const details = (user, n, kind) => getTeamNetworkDetails(user, id(n), kind, reference, fixtureRequest());
  const data = await fixture(admin);
  const counts = (data, n) => { const { agencies, pas, stores } = data.items.find(row => row.id === id(n)); return [agencies, pas, stores]; };
  assert.deepEqual(counts(data, 1), [2, 2, 3]);
  assert.deepEqual(counts(data, 2), [2, 2, 3]);
  assert.deepEqual(counts(data, 3), [1, 1, 2]);
  assert.deepEqual(counts(data, 4), [1, 1, 1]);
  assert.deepEqual(counts(data, 5), [1, 0, 1]);
  assert.equal(data.items.length, 5, "former assignments are excluded");
  for (let n = 1; n <= 5; n++) {
    for (const [kind, column] of [["AG", "agencies"], ["PA", "pas"], ["BE", "stores"]]) {
      const list = await details(admin, n, kind);
      assert.equal(list.total, data.items.find(row => row.id === id(n))[column], `${kind} list equals card count`);
      assert.equal(new Set(list.items.map(row => row.code)).size, list.total);
      assert.ok(list.items.every(row => row.name && row.agencyCode && row.agencyName));
      assert.ok(list.items.every(row => row.hierarchy.area.key && row.hierarchy.coordination.key && row.hierarchy.commercial.key));
    }
  }
  assert.deepEqual((await details(admin, 1, "AG")).items.map(row => row.code).sort(), ["1", "3"]);
  assert.deepEqual((await details(admin, 1, "BE")).items.map(row => row.code).sort(), ["1", "2", "6"]);
  const agencyRows = (await details(admin, 1, "AG")).items;
  assert.deepEqual(agencyRows.find(row => row.code === "1").storeCounts, { total: 2, traditional: 1, island: 1 });
  assert.deepEqual(agencyRows.find(row => row.code === "3").storeCounts, { total: 1, traditional: 0, island: 1 });
  assert.deepEqual((await details(admin, 1, "BE")).items.map(row => row.storeType).sort(), ["Ilha", "Ilha", "Tradicional"]);
  const agencyChain = (await details(admin, 1, "AG")).items.find(row => row.code === "1").hierarchy;
  assert.deepEqual(agencyChain, {
    area: { key: 10, region: "Gestão 10", name: "Gestor 100", employeeId: 100 },
    coordination: { key: 20, region: "Coordenação 20", name: "Coordenador 200", employeeId: 200 },
    commercial: { key: 30, region: "Comercial 30", name: "Comercial 300", employeeId: 300 },
  });
  for (const kind of ["PA", "BE"]) assert.deepEqual((await details(admin, 1, kind)).items[0].hierarchy, agencyChain, "PA/BE inherit the linked agency chain");
  // Duplicate manager rows cannot multiply units or mix a name and employee ID.
  await new sql.Request(tx).query("INSERT #FixtureGa VALUES (900,10,N'Outra pessoa');");
  assert.deepEqual((await details(admin, 1, "AG")).items.find(row => row.code === "1").hierarchy, agencyChain);
  const sup = { role: "supervisor", funcional: "300", scope: { gerenciasArea: [11] } };
  assert.equal((await details(sup, 3, "BE")).total, 2);
  for (const n of [1, 4, 5, 6]) await assert.rejects(details(sup, n, "AG"), { status: 404 });
  await assert.rejects(details(admin, 1, "INVALID"), { status: 400 });
  for (const [role, functional, expected] of [
    ["gerente_area", "100", [1, 2, 3, 4]], ["coordenador", "200", [2, 3, 4]], ["supervisor", "300", [3]],
  ]) {
    const scoped = await fixture({ role, funcional: functional, scope: { gerenciasArea: [11] } });
    assert.deepEqual(scoped.items.map(row => row.id).sort(), expected.map(id).sort(), role);
  }
  assert.deepEqual((await fixture({ role: "supervisor", funcional: "999" })).items, []);
  assert.deepEqual((await fixture({ role: "unknown", funcional: "100" })).items, []);
  await new sql.Request(tx).query("DELETE FROM #FixtureIndicators WHERE PERIODO=202611;");
  const missing = await fixture(admin);
  assert.equal(missing.storesAvailable, false);
  assert.ok(missing.items.every(row => row.stores === null));
  const missingDetails = await details(admin, 1, "BE");
  assert.equal(missingDetails.available, false);
  assert.deepEqual(missingDetails.items, []);
  assert.ok((await details(admin, 1, "AG")).items.every(row => Object.values(row.storeCounts).every(value => value === null)), "missing production is not zero active stores");
  const january = await getTeamNetwork(admin, new Date("2027-01-01T02:00:00Z"), fixtureRequest());
  assert.equal(january.period, 202611, "month uses Sao Paulo timezone at year boundary");
  const newYear = await getTeamNetwork(admin, new Date("2027-01-01T12:00:00Z"), fixtureRequest());
  assert.equal(newYear.period, 202612);
  await new sql.Request(tx).query("DELETE FROM #FixtureUnits;");
  const noSnapshot = await fixture(admin);
  assert.equal(noSnapshot.snapshot, null);
  assert.ok(noSnapshot.items.every(row => row.agencies === null && row.pas === null));
  assert.equal((await details(admin, 1, "AG")).available, false);
  await tx.rollback();
  tx = null;
  console.log("SQL fixtures OK: scope, distinct counts, latest snapshot, closures, missing data, month/timezone.");

  const live = await getTeamNetwork(admin);
  assert.ok(live.items.length > 0);
  const expected = (await pool.request().query(`
    SELECT TIPO,COUNT(DISTINCT COD) AS total FROM PADE.dbo.ESTRUTURA_REDES
    WHERE DT_DATA=(SELECT MAX(DT_DATA) FROM PADE.dbo.ESTRUTURA_REDES)
      AND (DT_ENCERRAMENTO IS NULL OR DT_ENCERRAMENTO>DT_DATA) GROUP BY TIPO;
    SELECT ID FROM TESTE.dbo.TB_EQUIPE_VINCULO WHERE FIM_EM_UTC IS NULL AND NIVEL=5;
  `)).recordsets;
  const areaIds = new Set(expected[1].map(row => row.ID));
  for (const row of expected[0]) {
    const key = row.TIPO === "AG" ? "agencies" : "pas";
    assert.equal(live.items.filter(item => areaIds.has(item.id)).reduce((sum, item) => sum + item[key], 0), row.total);
  }
  const app = express();
  app.use("/api/gestao-equipe", requireAuth, teamRoutes);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const endpoint = `http://127.0.0.1:${server.address().port}/api/gestao-equipe/organograma/rede`;
  assert.equal((await fetch(endpoint)).status, 401);
  token = createSession(admin);
  const response = await fetch(endpoint, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), live);
  const ownId = live.items[0].id;
  for (const [kind, column] of [["AG", "agencies"], ["PA", "pas"], ["BE", "stores"]]) {
    const listResponse = await fetch(`${endpoint}/${ownId}/${kind}`, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } });
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json();
    assert.equal(list.total, live.items[0][column]);
  }
  assert.equal((await fetch(`${endpoint}/${ownId}/INVALID`, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } })).status, 400);
  assert.equal((await fetch(`${endpoint}/invalid/AG`, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } })).status, 400);
  console.log(JSON.stringify({ status: "live-sql-and-http-ok", period: live.period, snapshot: live.snapshot, members: live.items.length, storesAvailable: live.storesAvailable }));
} finally {
  if (token) destroySession(token);
  if (server) await new Promise(resolve => server.close(resolve));
  if (tx) await tx.rollback().catch(() => {});
  await pool.close();
}
