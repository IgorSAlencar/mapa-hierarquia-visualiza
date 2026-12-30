import { chooseSelectValue } from "./ui-select.mjs";
// Real HTTP -> authorization -> SQL Server -> UI in a disposable database.
// Production-qualified SQL is redirected to this database through a test-only
// DB-module adapter. No runtime flags or authentication bypass are shipped.
// Optional: --ui <playwright/index.mjs> <chromium executable>
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { mock } from "node:test";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import path from "node:path";
import express from "express";
import {
  pool as controlPool,
  poolConnect,
  sql as driver,
} from "../server/db/sqlServer.js";
import { teamDate } from "../server/domain/teamManagement.js";
import { requireAuth } from "../server/auth/authMiddleware.js";
import {
  createSession,
  destroySession,
  SESSION_COOKIE,
} from "../server/auth/sessionStore.js";

const fixtureIds = [2147001001, 2147001002, 2147001003, 2147001004];
const fixtureNames = [
  "Ana Homologação Equipe",
  "Bruno Homologação Equipe",
  "Carla Homologação Equipe",
];
const databaseName = `TESTE_EQUIPE_${process.pid}_${Date.now()}`;
let databaseCreated = false;
let isolatedPool, pool, sql;
let api, vite, browser;
const tokens = [];
const day = (offset) =>
  new Date(Date.parse(`${teamDate()}T12:00:00Z`) + offset * 86400000)
    .toISOString()
    .slice(0, 10);
try {
  await poolConnect;
  assert.match(databaseName, /^TESTE_EQUIPE_\d+_\d+$/);
  await controlPool.request().query(`CREATE DATABASE [${databaseName}]`);
  databaseCreated = true;
  isolatedPool = await new driver.ConnectionPool({
    ...controlPool.config,
    database: databaseName,
  }).connect();
  assert.equal(isolatedPool.config.database, databaseName);
  const actualDatabase = await isolatedPool.request().query("SELECT DB_NAME() AS databaseName");
  assert.equal(actualDatabase.recordset[0].databaseName, databaseName,
    "tests must connect exclusively to the disposable database");
  console.log(`Isolated test database verified: ${databaseName}`);
  const rewrite = (source) =>
    source
      .replaceAll(
        "MESU..CONS_DISTRIBUICAO_ENTIDADES",
        `${databaseName}.dbo.CONS_DISTRIBUICAO_ENTIDADES`,
      )
      .replaceAll("MESU..TB_DIA_UTIL", `${databaseName}.dbo.TB_DIA_UTIL`)
      .replaceAll("MESU..FUNCIONARIOS", `${databaseName}.dbo.FUNCIONARIOS`)
      .replaceAll("TESTE.dbo.", `${databaseName}.dbo.`)
      .replaceAll("TESTE..", `${databaseName}.dbo.`);
  const adapt = (request) => {
    const query = request.query.bind(request);
    const execute = request.execute.bind(request);
    const isolatedSource = (source) => {
      assert.equal(isolatedPool.config.database, databaseName);
      const rewritten = rewrite(source);
      assert.doesNotMatch(rewritten, /\b(?:TESTE|MESU)\s*\./i,
        "production-qualified SQL must never reach the test connection");
      return rewritten;
    };
    request.query = (source) => query(isolatedSource(source));
    request.execute = (source) => execute(isolatedSource(source));
    return request;
  };
  pool = { request: () => adapt(isolatedPool.request()) };
  sql = {
    ...driver,
    Request: class {
      constructor(parent) {
        return adapt(new driver.Request(parent));
      }
    },
    Transaction: class {
      constructor() {
        return new driver.Transaction(isolatedPool);
      }
    },
  };
  mock.module(new URL("../server/db/sqlServer.js", import.meta.url).href, {
    namedExports: { pool, sql, poolConnect: Promise.resolve() },
  });
  await isolatedPool.request().batch(`
    CREATE TABLE dbo.FUNCIONARIOS(COD_FUNC int PRIMARY KEY, DDD_CEL varchar(4), CELULAR varchar(10),
      ENDERECO nvarchar(255), BAIRRO nvarchar(100), CIDADE nvarchar(100), UF varchar(2), CEP varchar(9),
      Dt_Admissao date, Dt_Inicio_Func_Depto date);
    INSERT dbo.FUNCIONARIOS
      SELECT id, '(11)', '00000001', NULL, NULL, N'São Paulo', 'SP', NULL, '20150423', '20220801'
      FROM (VALUES (10001),(20001),(30001)) ids(id);
    CREATE TABLE dbo.CONS_DISTRIBUICAO_ENTIDADES(CHAVE_GERENCIA_AREA int,DESC_GERENCIA_AREA nvarchar(100),CHAVE_COORDENACAO int,DESC_COORDENACAO nvarchar(100),CHAVE_SUPERVISAO int,DESC_SUPERVISAO nvarchar(100));
    CREATE TABLE dbo.TB_COORD_GA(CHAVE_GERENCIA_AREA int PRIMARY KEY,COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150));
    CREATE TABLE dbo.TB_COORD_COORDENADOR(CHAVE_COORDENACAO int PRIMARY KEY,COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150));
    CREATE TABLE dbo.TB_COORD_SUP(CHAVE_SUPERVISAO int PRIMARY KEY,COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150));
    CREATE TABLE dbo.users_map(COD_FUNC nvarchar(20) NOT NULL, NOME_FUNC nvarchar(100) NOT NULL,
      EMAIL_FUNC nvarchar(100), ROLE varchar(5) NOT NULL);
    CREATE TABLE dbo.AUTH_LOGS_MAPA(COD_FUNC nvarchar(20), ACAO varchar(30), STATUS varchar(20), DETALHES nvarchar(max));
    INSERT dbo.users_map VALUES ('1',N'Administrador de homologação',NULL,'admin');
    ALTER TABLE dbo.FUNCIONARIOS ADD NOME_FUNC nvarchar(200), E_MAIL nvarchar(150);
    CREATE TABLE dbo.TB_DIA_UTIL(DT_REFERENCIA date PRIMARY KEY,QT_DIAS_UTEIS_MES tinyint NOT NULL);
    WITH days AS (SELECT CONVERT(date,'20200101',112) AS d UNION ALL SELECT DATEADD(day,1,d) FROM days WHERE d<CONVERT(date,'20351231',112))
    INSERT dbo.TB_DIA_UTIL SELECT d,CASE WHEN DATEDIFF(day,CONVERT(date,'19000101',112),d)%7 IN (5,6) OR d=CONVERT(date,'20261225',112) THEN 0 ELSE 1 END FROM days OPTION(MAXRECURSION 0);
    INSERT dbo.CONS_DISTRIBUICAO_ENTIDADES VALUES
      (11,N'Gestão São Paulo',21,N'Coordenação Capital',30,N'Região Centro'),
      (11,N'Gestão São Paulo',21,N'Coordenação Capital',31,N'Região Jardins'),
      (11,N'Gestão São Paulo',21,N'Coordenação Capital',32,N'Região Pinheiros'),
      (11,N'Gestão São Paulo',22,N'Coordenação Interior',33,N'Região Campinas'),
      (12,N'Gestão Rio de Janeiro',23,N'Coordenação Rio',34,N'Região Zona Sul');
    INSERT dbo.TB_COORD_GA VALUES(11,10001,N'Gabriela Santos','ga@example.test'),(12,10002,N'Rafael Oliveira',NULL);
    INSERT dbo.TB_COORD_COORDENADOR VALUES(21,20001,N'Ricardo Almeida',NULL),(22,${fixtureIds[1]},N'${fixtureNames[1]}',NULL),(23,20002,N'Mariana Costa',NULL);
    INSERT dbo.TB_COORD_SUP VALUES(30,30001,N'Pedro Souza',NULL),(31,${fixtureIds[0]},N'${fixtureNames[0]}',NULL),(32,${fixtureIds[2]},N'${fixtureNames[2]}',NULL),(33,30002,N'Luiza Carvalho',NULL),(34,30003,N'André Ribeiro',NULL);
    INSERT dbo.CONS_DISTRIBUICAO_ENTIDADES
      SELECT 11,N'Gestão São Paulo',21,N'Coordenação Capital',100+n,N'Região Exportação '+CAST(n AS nvarchar(3))
      FROM (VALUES(0),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11)) ids(n);
    INSERT dbo.TB_COORD_SUP
      SELECT 100+n,100000+n,N'Teste Exportação '+CAST(n AS nvarchar(3)),NULL
      FROM (VALUES(0),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11)) ids(n);
  `);
  await isolatedPool.request().batch(`
    CREATE TABLE dbo.TB_COORD_AG_IGOR(COD_AG int, NOME_AG varchar(100), LATITUDE float, LONGITUDE float);
    CREATE TABLE dbo.TB_COORD_GA_AG_MANUAL(CHAVE_GERENCIA_AREA int PRIMARY KEY, COD_AG int NOT NULL);
    CREATE TABLE dbo.TB_COORD_COORDENADOR_AG_MANUAL(CHAVE_COORDENACAO int PRIMARY KEY, COD_AG int NOT NULL);
    CREATE TABLE dbo.TB_COORD_SUP_AG_MANUAL(CHAVE_SUPERVISAO int PRIMARY KEY, COD_AG int NOT NULL);
    INSERT dbo.TB_COORD_AG_IGOR VALUES ('28','Bilac',-21,-50),('300','Iacri',-22,-51);
    ${["GA","COORDENADOR","SUP"].map(name => `ALTER TABLE dbo.TB_COORD_${name} ADD COD_AG ${name === "SUP" ? "varchar(20)" : "int"}, NOME_AG varchar(100), LAT float, LON float;`).join("\n")}
  `);
  const migrations = await Promise.all(
    ["10_gestao_equipe.sql", "11_gestao_equipe_periodo_indeterminado.sql"].map(
      async (file) =>
        rewrite(
          await readFile(
            new URL(`../create_table/${file}`, import.meta.url),
            "utf8",
          ),
        ).replace("USE [TESTE]", `USE [${databaseName}]`),
    ),
  );
  for (let pass = 0; pass < 2; pass++)
    for (const migration of migrations)
      for (const batch of migration
        .split(/^\s*GO\s*$/im)
        .filter((s) => s.trim()))
        await isolatedPool.request().batch(batch);
  const { findEligibleUser } = await import(
    "../server/repositories/authRepository.js"
  );
  const { default: teamRoutes } = await import(
    "../server/routes/teamManagementRoutes.js"
  );
  const { default: authRoutes } = await import(
    "../server/routes/authRoutes.js"
  );
  await isolatedPool.request().query(`
    INSERT dbo.FUNCIONARIOS (COD_FUNC, NOME_FUNC, E_MAIL) VALUES
      (7000201, N'Bianca Carvalho', 'bianca@example.test'),
      (7000202, N'Felipe Alves', NULL),
      (7000203, N'Camila Santos', 'camila@example.test'),
      (7000204, REPLICATE(N'X',101), NULL);
  `);
  const hierarchy = { gaFunc: 10001, coordFunc: 20001, supFunc: 30001 };
  const users = {
    admin: {
      funcional: "1",
      nome: "Administrador de homologação",
      role: "admin",
      isAdmin: true,
      scope: null,
    },
    ga: await findEligibleUser(String(hierarchy.gaFunc)),
    coord: await findEligibleUser(String(hierarchy.coordFunc)),
    sup: await findEligibleUser(String(hierarchy.supFunc)),
  };
  const sessions = Object.fromEntries(
    Object.entries(users).map(([key, user]) => {
      const token = createSession(user);
      tokens.push(token);
      return [key, token];
    }),
  );
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use("/api", requireAuth);
  app.use("/api/gestao-equipe", teamRoutes);
  api = app.listen(0, "127.0.0.1");
  await once(api, "listening");
  const origin = `http://127.0.0.1:${api.address().port}`;
  const call = async (role, suffix = "", body, version, expected = 200, method = body ? "POST" : "GET") => {
    const response = await fetch(`${origin}/api/gestao-equipe${suffix}`, {
      method,
      headers: {
        ...(role ? { cookie: `${SESSION_COOKIE}=${sessions[role]}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(version != null ? { "If-Match": `"${version}"` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  };
  await call(null, "", null, null, 401);
  const admins = "/administradores";
  const lookup = code => admins + "/funcionario?funcional=" + code;
  await call(null, admins, null, null, 401);
  const revoke = (role, code, status) => call(role, admins + "/" + code, null, null, status, "DELETE");
  await revoke(null, "1", 401);
  for (const role of ["ga", "coord", "sup"]) {
    await call(role, admins, null, null, 403);
    await call(role, lookup("7000201"), null, null, 403);
    await call(role, admins, { funcional: "7000201", isAdmin: true }, null, 403);
    await revoke(role, "1", 403);
  }
  assert.equal((await call("admin", admins)).items.length, 1);
  await call("admin", lookup("0000001"), null, null, 409);
  await call("admin", lookup("7000299"), null, null, 404);
  await call("admin", admins, {funcional:"7000299"}, null, 404);
  await call("admin", admins, {funcional:"7000204"}, null, 422);
  for (const funcional of ["", "0000000", "12345678", "7x1", ["7000201"]]) {
    await call("admin", admins, { funcional }, null, 400);
  }
  const bianca = { funcional: "7000201", nome: "Bianca Carvalho", email: "bianca@example.test" };
  assert.deepEqual(await call("admin", lookup(bianca.funcional)), bianca);
  assert.equal((await call("admin", admins)).items.length, 1);
  assert.deepEqual(await call("admin", admins, {funcional:bianca.funcional, nome:"Outro", email:"outro@example.test", role:"supervisor"}, null, 201), bianca);
  const granted = await findEligibleUser(bianca.funcional);
  assert.equal(granted.isAdmin, true);
  assert.equal(granted.nome, bianca.nome);
  assert.equal(granted.email, bianca.email);
  await call("admin", admins, {funcional:bianca.funcional}, null, 409);
  const concurrent = await Promise.all([1,2].map(() => fetch(origin + "/api/gestao-equipe" + admins, {
    method: "POST", headers: { cookie: `${SESSION_COOKIE}=${sessions.admin}`, "Content-Type":"application/json" },
    body: JSON.stringify({funcional:"7000202"}),
  })));
  assert.deepEqual(concurrent.map(r => r.status).sort(), [201,409]);
  const after = (await call("admin", admins)).items;
  assert.equal(after.length, 3);
  assert.equal(after.find(p => p.funcional === "7000202").email, null);
  const log = await isolatedPool.request().query("SELECT * FROM dbo.AUTH_LOGS_MAPA WHERE ACAO='ADMIN_GRANTED' AND COD_FUNC='1'");
  assert.equal(log.recordset.length, 2);
  assert.equal(JSON.parse(log.recordset[0].DETALHES).funcional, bianca.funcional);
  await revoke("admin", "0000001", 409);
  await revoke("admin", "invalid", 400);
  await revoke("admin", "7000299", 404);
  await isolatedPool.request().query(`
    UPDATE dbo.FUNCIONARIOS SET NOME_FUNC=N'Pedro Souza' WHERE COD_FUNC=30001;
    INSERT dbo.users_map VALUES ('7000298', N'Outro perfil', NULL, 'other');
  `);
  await revoke("admin", "7000298", 404);
  assert.equal((await isolatedPool.request().query("SELECT ROLE FROM dbo.users_map WHERE COD_FUNC='7000298'")).recordset[0].ROLE, "other");
  await call("admin", admins, { funcional:"0030001" }, null, 201);
  const promoted = await findEligibleUser("0030001");
  assert.equal(promoted.isAdmin, true);
  for (const key of ["promoted", "secondSession"]) {
    sessions[key] = createSession(promoted);
    tokens.push(sessions[key]);
    await call(key, admins);
  }
  await revoke("admin", "0030001", 200);
  await revoke("admin", "30001", 404);
  await call("promoted", "", null, null, 401);
  await call("secondSession", "", null, null, 401);
  assert.equal((await findEligibleUser("0030001")).role, "supervisor");
  assert.equal((await call("admin", lookup("0030001"))).nome, "Pedro Souza");
  const revoked = await isolatedPool.request().query("SELECT DETALHES FROM dbo.AUTH_LOGS_MAPA WHERE ACAO='ADMIN_REVOKED' AND COD_FUNC='1'");
  assert.deepEqual(revoked.recordset.map(r => JSON.parse(r.DETALHES)), [{ funcional: "30001" }]);
  const manual = {nome:" Diego Paiva ", email:"diego@example.test", role:"supervisor"};
  await call("sup", admins, {funcional:"7000211", manual}, null, 403);
  await call("admin", admins, {funcional:"7000203", manual}, null, 409);
  for (const invalid of [{}, {nome:" "}, {nome:"x".repeat(101)}, {nome:"Diego",email:"errado"}]) {
    await call("admin", admins, {funcional:"7000211", manual: invalid}, null, 422);
  }
  const created = await call("admin", admins, {funcional:"7000211", manual, role:"other"}, null, 201);
  assert.deepEqual(created, {funcional:"7000211", nome:"Diego Paiva", email:"diego@example.test"});
  assert.equal((await findEligibleUser(created.funcional)).role, "admin");
  await call("admin", admins, {funcional:"7000211", manual}, null, 409);
  await revoke("admin", created.funcional, 200);
  await call("admin", lookup(created.funcional), null, null, 404);
  assert.equal((await call("admin", lookup("7000203"))).nome, "Camila Santos");
  await isolatedPool.request().query("UPDATE dbo.users_map SET ROLE='other' WHERE COD_FUNC='1'");
  await call("admin", admins, null, null, 403);
  await call("admin", admins, {funcional:"7000203"}, null, 403);
  await revoke("admin", bianca.funcional, 403);
  await isolatedPool.request().query("UPDATE dbo.users_map SET ROLE='admin' WHERE COD_FUNC='1'");
  await call(null, "/retorno-previsto?fim=2026-11-27", null, null, 401);
  assert.equal(
    (await call("coord", "/retorno-previsto?fim=2026-11-27")).returnDate,
    "2026-11-30",
  );
  assert.equal(
    (await call("coord", "/retorno-previsto?fim=2026-12-24")).returnDate,
    "2026-12-28",
  );
  assert.equal(
    (await call("coord", "/retorno-previsto?fim=2026-11-26")).returnDate,
    "2026-11-27",
  );
  await call("coord", "/retorno-previsto?fim=2026-02-30", null, null, 400);
  await call("coord", "/retorno-previsto?fim=2036-01-01", null, null, 422);
  await call(null, "/periodo-ferias?inicio=2026-12-24&diasCorridos=5", null, null, 401);
  assert.deepEqual(await call("coord", "/periodo-ferias?inicio=2026-12-24&diasCorridos=1"), {
    start: "2026-12-24", calendarDays: 1, end: "2026-12-24", returnDate: "2026-12-28",
  });
  assert.deepEqual(await call("coord", "/periodo-ferias?inicio=2026-11-28&diasCorridos=1"), {
    start: "2026-11-28", calendarDays: 1, end: "2026-11-28", returnDate: "2026-11-30",
  });
  assert.equal((await call("coord", "/periodo-ferias?inicio=2026-11-27&diasCorridos=5")).end, "2026-12-01");
  assert.equal((await call("coord", "/periodo-ferias?inicio=2026-11-27&diasCorridos=15")).end, "2026-12-11");
  assert.deepEqual(await call("coord", "/periodo-ferias?inicio=2026-12-24&diasCorridos=5"), {
    start: "2026-12-24", calendarDays: 5, end: "2026-12-28", returnDate: "2026-12-29",
  });
  await call("coord", "/periodo-ferias?inicio=2026-12-24&diasUteis=5", null, null, 400);
  for (const duration of ["0", "-1", "1.5", "366", "abc"]) {
    await call("coord", `/periodo-ferias?inicio=2026-12-24&diasCorridos=${duration}`, null, null, 400);
  }
  await call("coord", "/periodo-ferias?inicio=2036-01-01&diasCorridos=5", null, null, 422);
  await pool.request().query("DELETE FROM MESU..TB_DIA_UTIL WHERE DT_REFERENCIA='2026-12-26'");
  assert.equal((await call("coord", "/periodo-ferias?inicio=2026-12-24&diasCorridos=5")).end, "2026-12-28");
  await pool.request().query("INSERT INTO MESU..TB_DIA_UTIL VALUES ('2026-12-26',0)");
  await pool.request().query("DELETE FROM MESU..TB_DIA_UTIL WHERE DT_REFERENCIA='2026-12-28'");
  await call("coord", "/periodo-ferias?inicio=2026-12-24&diasCorridos=5", null, null, 422);
  await pool.request().query("INSERT INTO MESU..TB_DIA_UTIL VALUES ('2026-12-28',1)");
  const all = await call("admin");
  const directory = await call("sup", "/organograma/pares");
  assert.deepEqual(directory.items.map(m => m.key).sort((a,b) => a-b),
    [21,31,32,...Array.from({length:12},(_,i) => 100+i)]);
  for (const item of directory.items) {
    assert.deepEqual(Object.keys(item).sort(), ["areaKey","coordinationKey","key","label","level","name"]);
    assert.equal(item.coordinationKey,21);
  }
  await call("coord", "/organograma/pares", null, null, 403);
  const peerId = all.items.find(m => m.key === 31 && m.level === 3).id;
  await call("sup", "/" + peerId, null, null, 404);
  await call("sup", "/" + peerId + "/sede", {code:"28",previous:null}, null, 403, "PUT");
  await call("admin", "/minhas-sedes", null, null, 403);
  for (const [role, code, table] of [["sup",30001,"SUP"],["coord",20001,"COORDENADOR"],["ga",10001,"GA"]]) {
    const own = all.items.find(m => m.employeeId === code);
    assert.equal(own.profile, undefined);
    const journey = await call(role, "/" + own.id);
    assert.deepEqual(journey.profile, {
      mobilePhone: "(11) 0000-0001", employeeAddress: "São Paulo/SP",
      admissionDate: "2015-04-23", departmentStartDate: "2022-08-01",
      email: role === "ga" ? "ga@example.test" : null,
    });
    const path = "/" + own.id + "/sede";
    const info = await call(role, path + "?agencias=1");
    const initial = await call(role, "/minhas-sedes");
    assert.deepEqual(initial.seats, [{id:own.id, regionKey:own.key, ...info.seat}]);
    assert.deepEqual(initial.agencies, info.agencies);
    assert.equal(info.agencies.length, 2);
    if (role === "sup") {
      await call("coord", path);
      await call("ga", path);
    }
    await call(role, path, {code:"999",previous:null}, null, 409, "PUT");
    assert.deepEqual(await call(role, path, {code:"28",previous:null}, null, 200, "PUT"), {code:"28",name:"Bilac"});
    assert.equal((await call(role, "/minhas-sedes")).seats[0].code, "28");
    await call("admin", path, {code:"300",previous:null}, null, 409, "PUT");
    await call("admin", path, {code:"300",previous:"28"}, null, 200, "PUT");
    const saved = await isolatedPool.request().query(`SELECT COD_AG,NOME_AG,LAT,LON FROM dbo.TB_COORD_${table} WHERE COD_FUNC=${code}`);
    assert.deepEqual(saved.recordset, [{COD_AG:table === "SUP" ? "300" : 300,NOME_AG:"Iacri",LAT:-22,LON:-51}]);
  }
  const changeFor = employeeId => ({ id: all.items.find(m => m.employeeId === employeeId).id, code:"28",previous:"300" });
  const checkManualSeats = async (expected) => {
    const { recordset } = await isolatedPool.request().query(`
      SELECT CHAVE_SUPERVISAO AS region, COD_AG AS agency FROM dbo.TB_COORD_SUP_AG_MANUAL
      UNION ALL SELECT CHAVE_COORDENACAO, COD_AG FROM dbo.TB_COORD_COORDENADOR_AG_MANUAL
      UNION ALL SELECT CHAVE_GERENCIA_AREA, COD_AG FROM dbo.TB_COORD_GA_AG_MANUAL
      ORDER BY region`);
    assert.deepEqual(recordset, [
      {region: 11, agency: 300},
      {region: 21, agency: expected},
      {region: 30, agency: expected},
    ]);
  };
  await checkManualSeats(300);
  const changes = [changeFor(30001),changeFor(20001)];
  await call("sup","/sedes",null,null,403);
  await call("sup","/sedes",{changes:[changes[0]]},null,403,"PUT");
  await call("coord","/sedes",{changes:[changes[0], changeFor(30002)]},null,403,"PUT");
  await call("ga","/sedes",{changes:[changes[0],{...changes[1],previous:null}]},null,409,"PUT");
  await checkManualSeats(300);
  const beforeBatch = await call("coord","/sedes");
  assert.equal(beforeBatch.seats.find(s => s.id === changes[0].id).code,"300");
  assert.equal(beforeBatch.seats.some(s => s.id === changeFor(30002).id),false);
  assert.equal((await call("coord","/sedes",{changes},null,200,"PUT")).updated,2);
  await checkManualSeats(28);
  const afterBatch = await call("admin","/sedes");
  assert.ok(changes.every(c => afterBatch.seats.find(s => s.id === c.id).code === "28"));
  const durationMember = all.items.find((m) => m.employeeId === 30002);
  const durationSaved = await call("admin", `/${durationMember.id}/situacoes`, {
    status: "ferias", start: "2026-11-27", end: "2030-01-01", calendarDays: 5,
  }, durationMember.version, 201);
  const durationEvent = durationSaved.events.find((event) => event.calendarDays === 5 || event.start === "2026-11-27");
  assert.equal(durationEvent.end, "2026-12-01", "save calculates dates on the server rather than trusting submitted end");
  assert.equal(durationEvent.returnDate, "2026-12-02");
  await call("admin", `/${durationMember.id}/situacoes/${durationEvent.id}/cancelar`, {
    reason: "Fim da verificação de duração",
  }, durationSaved.member.version);
  const members = fixtureIds
    .slice(0, 3)
    .map((id) => all.items.find((m) => m.employeeId === id));
  assert.ok(members.every(Boolean));
  assert.equal(members[0].superiors.length, 2);
  assert.deepEqual(
    members[0].superiors.map((s) => s.name),
    ["Gabriela Santos", "Ricardo Almeida"],
  );
  assert.equal(members[1].superiors.length, 1);
  await pool
    .request()
    .query(
      "UPDATE MESU..CONS_DISTRIBUICAO_ENTIDADES SET DESC_SUPERVISAO=N'Jardins MESU atualizada' WHERE CHAVE_SUPERVISAO=31",
    );
  assert.equal(
    (await call("admin")).items.find((m) => m.id === members[0].id).label,
    "Jardins MESU atualizada",
  );
  assert.equal(
    (await call("coord", "/exportacao")).items.find(
      (m) => m.id === members[0].id,
    ).label,
    "Jardins MESU atualizada",
  );
  for (const [role, level] of [
    ["ga", 5],
    ["coord", 4],
    ["sup", 3],
  ]) {
    const page = await call(role);
    assert.ok(page.items.every((m) => m.superiors === undefined));
    const exported = await call(role, "/exportacao");
    assert.equal(exported.items.length, page.items.length);
    assert.ok(page.items.every((m) => m.level <= level));
    const own = page.items.find((m) => m.employeeId === Number(users[role].funcional) && m.level === level);
    assert.ok(own?.canManage, `${role} can update their own situation`);
    const selfSaved = await call(role, `/${own.id}/situacoes`, {
      status: "ferias", start: day(0), calendarDays: 5, notes: "Férias do próprio usuário",
    }, own.version, 201);
    assert.equal(selfSaved.member.situation.status, "ferias");
    const selfEvent = selfSaved.events.find((event) => event.notes === "Férias do próprio usuário");
    assert.equal(selfEvent.authorId, Number(users[role].funcional));
    const selfReloaded = await call(role, `/${own.id}`);
    assert.equal(selfReloaded.member.situation.status, "ferias", "self-service changes persist");
    const selfDeleted = await call(role, `/${own.id}/situacoes/${selfEvent.id}`, null, selfReloaded.member.version, 200, "DELETE");
    assert.equal(selfDeleted.member.situation.status, "ativo");
    const allowed = users[role].scope;
    assert.ok(
      page.items.every((m) =>
        role === "ga"
          ? allowed.gerenciasArea.includes(m.areaKey)
          : role === "coord"
            ? allowed.coordenacoes.includes(m.coordinationKey)
            : m.employeeId === Number(users.sup.funcional),
      ),
    );
  }
  const vacation = {
    status: "ferias",
    start: day(0),
    end: day(14),
    returnDate: day(15),
    notes: "Homologação: férias aprovadas para teste de persistência.",
  };
  await call("coord", `/${members[0].id}/situacoes`, vacation, null, 428);
  await call("sup", `/${members[0].id}/situacoes`, vacation, 0, 403);
  await call(
    "coord",
    `/${members[1].id}/situacoes`,
    { status: "ativo", start: day(0) },
    0,
    403,
  );
  await call(
    "coord",
    `/${members[0].id}/situacoes`,
    { ...vacation, end: "2026-02-30" },
    0,
    400,
  );
  const outside = all.items.find(
    (m) =>
      m.level === 3 &&
      !users.coord.scope.coordenacoes.includes(m.coordinationKey),
  );
  assert.ok(outside, "An outside-scope assignment is required");
  await call("coord", `/${outside.id}`, null, null, 404);
  await call(
    "coord",
    `/${outside.id}/situacoes`,
    vacation,
    outside.version,
    403,
  );
  let saved = await call(
    "coord",
    `/${members[0].id}/situacoes`,
    vacation,
    0,
    201,
  );
  assert.equal(saved.member.situation.status, "ferias");
  assert.equal(saved.events[0].authorId, Number(users.coord.funcional));
  const firstVacationId = saved.events[0].id;
  const peerCalendar = "/calendario/pares?ano=" + day(0).slice(0,4);
  await call("coord", peerCalendar, null, null, 403);
  const peerRows = (await call("sup", peerCalendar)).items;
  assert.equal(peerRows.length, 14);
  assert.ok(peerRows.every(row => Object.keys(row).sort().join() === "label,name,periods"));
  const peerVacation = rows => rows.find(row => row.name === members[0].name).periods;
  assert.deepEqual(peerVacation(peerRows), [{ start: day(0), end: day(14) }]);
  const overriding = await call("coord", `/${members[0].id}/situacoes`, {
    status: "afastado", start: day(0), end: day(1),
  }, saved.member.version, 201);
  assert.equal(overriding.member.situation.status, "afastado");
  assert.deepEqual(peerVacation((await call("sup", peerCalendar)).items), []);
  const overridingId = overriding.events.find((entry) => entry.status === "afastado").id;
  saved = await call("coord", `/${members[0].id}/situacoes/${overridingId}`, null, overriding.member.version, 200, "DELETE");
  assert.equal(saved.member.situation.status, "ferias", "deleting the current event recalculates the prior situation");
  assert.ok(saved.events.some((entry) => entry.id === firstVacationId), "other events remain intact");
  assert.ok(!saved.events.some((entry) => entry.id === overridingId));
  await call("coord", `/${members[0].id}/situacoes`, vacation, 0, 409);
  saved = await call(
    "coord",
    `/${members[0].id}/situacoes/${saved.events[0].id}/cancelar`,
    { reason: "Homologação: correção sem apagar o registro." },
    saved.member.version,
  );
  assert.equal(saved.member.situation.status, "ativo");
  assert.ok(saved.events[0].cancelledAt);
  const cancelledEventId = saved.events[0].id;
  assert.deepEqual(peerVacation((await call("sup", peerCalendar)).items), []);
  const deletionPath = `/${members[0].id}/situacoes/${cancelledEventId}`;
  await call(null, deletionPath, null, saved.member.version, 401, "DELETE");
  await call("sup", deletionPath, null, saved.member.version, 403, "DELETE");
  await call("coord", `/${outside.id}/situacoes/${cancelledEventId}`, null, outside.version, 403, "DELETE");
  await call("coord", `/${members[2].id}/situacoes/${cancelledEventId}`, null, members[2].version, 409, "DELETE");
  await call("coord", deletionPath, null, saved.member.version - 1, 409, "DELETE");
  await call("coord", deletionPath, null, null, 428, "DELETE");
  await call("coord", `/${members[0].id}/situacoes/invalid`, null, saved.member.version, 400, "DELETE");
  saved = await call("coord", deletionPath, null, saved.member.version, 200, "DELETE");
  assert.equal(saved.events.length, 0, "a cancelled event can be physically deleted from the history");
  const removed = await pool.request().input("eventId", sql.UniqueIdentifier, cancelledEventId).query(`
    SELECT (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_SITUACAO WHERE ID=@eventId) AS situations,
      (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_CANCELAMENTO WHERE SITUACAO_ID=@eventId) AS cancellations;
  `);
  assert.deepEqual(removed.recordset[0], { situations: 0, cancellations: 0 });
  assert.equal((await call("coord", `/${members[0].id}`)).events.length, 0, "deleted events do not return after refresh");
  await call("coord", deletionPath, null, saved.member.version, 409, "DELETE");
  saved = await call(
    "coord",
    `/${members[0].id}/situacoes`,
    vacation,
    saved.member.version,
    201,
  );
  saved = await call("coord", `/${members[0].id}/situacoes/${saved.events[0].id}`, null, saved.member.version, 200, "DELETE");
  assert.equal(saved.member.situation.status, "ativo", "deleting the last current absence restores active status");
  assert.equal(saved.events.length, 0);
  saved = await call("coord", `/${members[0].id}/situacoes`, vacation, saved.member.version, 201);
  await call(
    "ga",
    `/${members[1].id}/situacoes`,
    {
      status: "licenca",
      start: day(-3),
      notes: "Homologação: licença com retorno a definir.",
    },
    0,
    201,
  );
  await call(
    "coord",
    `/${members[2].id}/situacoes`,
    {
      status: "afastado",
      start: day(-2),
      notes: "Homologação: afastamento registrado.",
    },
    0,
    201,
  );
  for (const status of ["ferias", "licenca", "afastado"]) {
    const current = await call("coord", `/${members[2].id}`);
    const result = await call(
      "coord",
      `/${members[2].id}/situacoes`,
      { status, start: day(0), indefinite: true },
      current.member.version,
      201,
    );
    assert.equal(result.member.situation.status, status);
    assert.equal(result.member.situation.end, null);
    assert.equal(result.member.situation.returnDate, null);
    const persisted = await call("coord", `/${members[2].id}`);
    assert.equal(persisted.events[0].end, null);
    await call(
      "coord",
      `/${members[2].id}/situacoes`,
      { status, start: day(0), indefinite: true, end: day(10) },
      result.member.version,
      400,
    );
  }
  await call(
    "coord",
    `/${members[2].id}/situacoes`,
    { status: "ferias", start: day(0) },
    0,
    400,
  );
  const cBefore = await call('coord', `/${members[2].id}`);
  const calculatedReturn = (await call('coord', `/retorno-previsto?fim=${day(44)}`)).returnDate;
  const cWithEnd = await call('coord', `/${members[2].id}/situacoes`, { status: 'afastado', start: day(0), end: day(44), returnDate: day(45) }, cBefore.member.version, 201);
  assert.equal(cWithEnd.member.situation.returnDate, calculatedReturn, 'server recalculates return rather than trusting the submitted date');
  // Simulate source replacement of a fixture only. Synchronization must preserve
  // the former person and attach no vacation or event to the successor.
  await pool
    .request()
    .query(
      `UPDATE TESTE.dbo.TB_COORD_SUP SET COD_FUNC=${fixtureIds[3]},NOME_FUNC=N'Daniel Homologação Equipe' WHERE COD_FUNC=${fixtureIds[0]};`,
    );
  const replacementPage = await call("coord");
  const replacement = replacementPage.items.find(
    (m) => m.employeeId === fixtureIds[3],
  );
  assert.ok(replacement);
  assert.equal(replacement.situation.registered, false);
  assert.equal((await call("coord", `/${replacement.id}`)).events.length, 0);
  const former = await call("coord", "?former=true");
  assert.ok(
    former.items.some((m) => m.employeeId === fixtureIds[0] && m.endedAt),
  );
  const preserved = await call("coord", `/${members[0].id}`);
  assert.equal(preserved.events.length, 1, "only the remaining event follows the employee into former assignments");
  assert.equal(preserved.member.canManage, false);
  await call(
    "coord",
    `/${members[0].id}/situacoes`,
    vacation,
    preserved.member.version,
    403,
  );
  await pool
    .request()
    .query(
      `UPDATE TESTE.dbo.TB_COORD_SUP SET COD_FUNC=${fixtureIds[0]},NOME_FUNC=N'${fixtureNames[0]}' WHERE COD_FUNC=${fixtureIds[3]};`,
    );
  const restored = (await call("coord")).items.find(
    (m) => m.employeeId === fixtureIds[0],
  );
  assert.equal(restored.situation.status, "ferias");
  assert.notEqual(restored.id, members[0].id);
  console.log(
    "SQL/HTTP OK: sessions, hierarchy scopes, dates, save, conflicts, physical deletion, status recalculation, cancellation, portfolio replacement and preserved remaining history.",
  );

  const ui = process.argv.indexOf("--ui");
  if (ui >= 0) {
    const { createServer } = await import("vite");
    const { chromium } = await import(
      pathToFileURL(path.resolve(process.argv[ui + 1])).href
    );
    vite = await createServer({
      server: {
        host: "127.0.0.1",
        port: 0,
        open: false,
        proxy: { "/api": { target: origin } },
      },
      define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("") },
    });
    await vite.listen();
    const frontend = `http://127.0.0.1:${vite.httpServer.address().port}`;
    browser = await chromium.launch({
      headless: true,
      ...(process.argv[ui + 2] ? { executablePath: process.argv[ui + 2] } : {}),
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1080 },
    });
    await context.addCookies([
      {
        name: SESSION_COOKIE,
        value: sessions.ga,
        url: frontend,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${frontend}/equipe`);
    await page
      .getByRole("heading", { name: "Gerentes da equipe", exact: false })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Atualizar", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("columnheader", { name: "Funcionário", exact: true })
      .waitFor();
    await mkdir("tmp", { recursive: true });
    await page.screenshot({
      path: "tmp/team-management-desktop.png",
      fullPage: true,
    });
    // Hierarchical drill-down and breadcrumbs use the real assigned entities.
    await page.getByRole("group", { name: "Regiões de gestão", exact: true }).getByRole("button").first().click();
    assert.equal(await page.locator(".tm-breadcrumb button").count(), 2);
    await page.getByRole("group", { name: "Regiões comerciais", exact: true }).getByRole("button").first().click();
    assert.equal(await page.locator(".tm-breadcrumb button").count(), 3);
    await page
      .getByRole("button", { name: "Toda a minha hierarquia", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Visão geral", exact: true })
      .click();
    const search = page.getByRole("searchbox", {
      name: "Buscar funcionário, funcional ou região",
    });
    await search.fill("homologacao");
    assert.equal(await page.locator(".tm-table tbody tr").count(), 3);
    const downloadExcel = async (file) => {
      await page
        .getByRole("button", { name: "Exportar Excel", exact: true })
        .click();
      await page
        .getByLabel("Ano do calendário de férias", { exact: true })
        .fill(String(new Date().getFullYear()));
      const downloadPromise = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Baixar Excel", exact: true })
        .click();
      const download = await downloadPromise;
      await download.saveAs(file);
      const ExcelJS = (await import("exceljs")).default;
      const book = new ExcelJS.Workbook();
      await book.xlsx.readFile(file);
      return book;
    };
    const filteredBook = await downloadExcel(
      "tmp/team-management-filtered.xlsx",
    );
    assert.equal(
      filteredBook.getWorksheet("Equipe").rowCount,
      4,
      "exports exactly three filtered employees",
    );
    assert.equal(
      filteredBook.getWorksheet("Equipe").getCell("E1").value,
      "Situação",
      "regular profiles do not export admin hierarchy columns",
    );
    await page
      .getByRole("button", {
        name: `Acompanhar ${fixtureNames[0]}`,
        exact: true,
      })
      .click();
    await page
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Atualizar situação", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.locator('input[type="date"]').count(), 0);
    const dateButton = (label) =>
      dialog.getByRole("button", {
        name: new RegExp(
          `^${label.replaceAll("(", "\\(").replaceAll(")", "\\)")}:`,
        ),
      });
    const calendar = (label) =>
      page.getByRole("dialog", { name: `Calendário: ${label}`, exact: true });
    const pickDate = async (label, date) => {
      const [year, month, day] = date.split("-").map(Number);
      if (await calendar(label).count() && await calendar(label).getAttribute("data-state") === "closed") {
        await calendar(label).waitFor({ state: "hidden" });
      }
      if (!await calendar(label).isVisible()) await dateButton(label).click();
      const caption = calendar(label).getByRole("button", { name: /^Escolher mês e ano:/ });
      const currentYear = Number((await caption.getAttribute("aria-label")).match(/\d{4}/)[0]);
      await caption.click();
      const menu = page.getByRole("menu", { name: "Meses do ano", exact: true });
      for (let step = 0; step < Math.abs(year - currentYear); step++) {
        await menu.getByRole("button", { name: year < currentYear ? "Ano anterior" : "Próximo ano", exact: true }).click();
      }
      await menu.getByRole("menuitem", {
        name: new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(year, month - 1, 1)),
        exact: true,
      }).click();
      await menu.waitFor({ state: "hidden" });
      await calendar(label)
        .locator('button[name="day"]:not(.opacity-55)')
        .filter({ hasText: new RegExp(`^${day}$`) })
        .click();
      await calendar(label).waitFor({ state: "hidden" });
      assert.ok(
        (await dateButton(label).getAttribute("aria-label")).endsWith(
          date.split("-").reverse().join("/"),
        ),
      );
    };
    assert.equal(
      await dialog.getByRole("button", { name: /^Retorno previsto:/ }).count(),
      0,
    );
    assert.ok(await dateButton("Fim").isEnabled());
    await dateButton("Início").click();
    assert.equal(
      await calendar("Início")
        .locator('[aria-selected="true"]')
        .evaluate((e) => getComputedStyle(e).backgroundColor),
      "rgb(204, 9, 47)",
    );
    await page.screenshot({
      path: "tmp/team-management-calendar.png",
      fullPage: true,
      animations: "disabled",
    });
    const captionButton = calendar("Início").getByRole("button", { name: /^Escolher mês e ano:/ });
    const initialYear = Number((await captionButton.getAttribute("aria-label")).match(/\d{4}/)[0]);
    await captionButton.click();
    const monthMenu = page.getByRole("menu", { name: "Meses do ano", exact: true });
    assert.equal(await monthMenu.getByRole("menuitem").count(), 12);
    await page.screenshot({ path: "tmp/team-management-month-menu.png", animations: "disabled" });
    await monthMenu.getByRole("menuitem", { name: "maio", exact: true }).click();
    assert.equal(await captionButton.getAttribute("aria-label"), `Escolher mês e ano: maio de ${initialYear}`);
    await captionButton.click();
    await monthMenu.getByRole("button", { name: "Próximo ano", exact: true }).click();
    await monthMenu.getByRole("menuitem", { name: "janeiro", exact: true }).click();
    assert.equal(await captionButton.getAttribute("aria-label"), `Escolher mês e ano: janeiro de ${initialYear + 1}`);
    await monthMenu.waitFor({ state: "hidden" });
    await page.keyboard.press("Escape");
    await calendar("Início").waitFor({ state: "hidden" });
    await pickDate("Início", day(30), day(0));
    assert.equal(await dialog.getByRole("radio", { name: "Informar dias úteis", exact: true }).count(), 0);
    await dialog.getByRole("radio", { name: "Informar dias corridos", exact: true }).check();
    await dialog.getByText("O início conta como primeiro dia. Fins de semana e feriados entram na contagem.", { exact: true }).waitFor();
    const durationInput = dialog.getByRole("spinbutton", { name: /Dias corridos/ });
    const submitSituation = dialog.getByRole("button", { name: "Salvar situação", exact: true });
    for (const duration of [5, 15]) {
      const expected = await call("ga", `/periodo-ferias?inicio=${day(30)}&diasCorridos=${duration}`);
      await durationInput.fill(String(duration));
      await dialog.getByText(`${duration} dias corridos · Fim calculado: ${expected.end.split("-").reverse().join("/")}`, { exact: false }).waitFor();
      await dialog.getByText(`Retorno calculado: ${expected.returnDate.split("-").reverse().join("/")}`, { exact: false }).waitFor();
      assert.equal(await submitSituation.isEnabled(), true);
    }
    await page.screenshot({ path: "tmp/team-management-calendar-days.png", animations: "disabled" });
    await durationInput.fill("0");
    assert.equal(await submitSituation.isDisabled(), true);
    await dialog.getByRole("radio", { name: "Escolher data de fim", exact: true }).check();
    assert.equal(await durationInput.count(), 0);
    const expectedScheduledReturn = (await call('ga', `/retorno-previsto?fim=${day(44)}`)).returnDate;
    const returnMessage = `Retorno calculado: ${expectedScheduledReturn.split('-').reverse().join('/')} · próximo dia útil`;
    await pickDate("Fim", day(44), day(30));
    await dialog
      .getByText(returnMessage, {
        exact: false,
      })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 900 });
    await dateButton("Fim").click();
    const calendarBounds = await calendar("Fim").boundingBox();
    assert.ok(
      calendarBounds.x >= 0 && calendarBounds.x + calendarBounds.width <= 390,
    );
    await page.screenshot({
      path: "tmp/team-management-calendar-mobile.png",
      fullPage: false,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await calendar("Fim").waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 1440, height: 1080 });
    await chooseSelectValue(page, dialog.getByLabel("Situação", { exact: true }), "licenca");
    await pickDate("Fim", day(44), day(30));
    await dateButton("Fim").click();
    await calendar("Fim")
      .getByRole("button", { name: "Limpar", exact: true })
      .click();
    await calendar("Fim").waitFor({ state: "hidden" });
    await pickDate("Fim", day(44), day(30));
    await dialog
      .getByText(returnMessage, {
        exact: false,
      })
      .waitFor();
    await dialog
      .getByLabel("Observação", { exact: false })
      .fill("Programação criada e persistida pelo navegador.");
    await page.screenshot({
      path: "tmp/team-management-form.png",
      fullPage: true,
      animations: "disabled",
    });
    await dialog.screenshot({
      path: "tmp/team-management-form-current.png",
      animations: "disabled",
    });
    let delayRefresh = true;
    await page.route(
      (url) =>
        url.pathname === "/api/gestao-equipe" &&
        url.searchParams.get("former") === "false",
      async (route) => {
        if (delayRefresh) {
          delayRefresh = false;
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        await route.continue();
      },
    );
    await dialog
      .getByRole("button", { name: "Salvar situação", exact: true })
      .click();
    await dialog
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    assert.equal(
      await page
        .locator(".tm-table tbody tr")
        .filter({ hasText: fixtureNames[0] })
        .locator(".tm-scheduled")
        .count(),
      1,
      "committed response updates the table before the delayed background reload",
    );
    assert.equal(
      (await call("ga", `/${restored.id}`)).member.scheduled.length,
      1,
    );
    assert.equal((await call('ga', `/${restored.id}`)).member.scheduled[0].returnDate, expectedScheduledReturn);
    const deletedScheduledId = (await call("ga", `/${restored.id}`)).member.scheduled[0].id;
    await dialog.locator(".tm-timeline li")
      .filter({ hasText: "Programação criada e persistida pelo navegador." })
      .getByRole("button", { name: "Excluir registro", exact: true }).click();
    await dialog.getByRole("heading", { name: "Excluir registro de situação", exact: true }).waitFor();
    await page.screenshot({ path: "tmp/team-management-delete-confirmation.png", animations: "disabled" });
    await dialog.getByRole("button", { name: "Voltar", exact: true }).click();
    assert.ok((await call("ga", `/${restored.id}`)).events.some((entry) => entry.id === deletedScheduledId), "back leaves the record intact");
    await dialog.locator(".tm-timeline li")
      .filter({ hasText: "Programação criada e persistida pelo navegador." })
      .getByRole("button", { name: "Excluir registro", exact: true }).click();
    await dialog
      .getByRole("button", { name: "Confirmar exclusão", exact: true })
      .click();
    await dialog
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    assert.equal(await dialog.getByText("Programação criada e persistida pelo navegador.", { exact: true }).count(), 0);
    assert.ok(!(await call("ga", `/${restored.id}`)).events.some((entry) => entry.id === deletedScheduledId));
    const deletedScheduledRow = await pool.request().input("eventId", sql.UniqueIdentifier, deletedScheduledId)
      .query("SELECT COUNT(*) AS total FROM TESTE.dbo.TB_EQUIPE_SITUACAO WHERE ID=@eventId");
    assert.equal(deletedScheduledRow.recordset[0].total, 0, "UI deletion removes the SQL row");
    await page.screenshot({
      path: "tmp/team-management-journey.png",
      fullPage: true,
    });
    assert.equal(
      (await call("ga", `/${restored.id}`)).member.scheduled.length,
      0,
    );
    await dialog
      .getByRole("button", { name: "Atualizar situação", exact: true })
      .click();
    await dialog
      .getByRole("checkbox", { name: "Período indeterminado", exact: true })
      .check();
    assert.equal(
      await dialog.getByRole("button", { name: /^Fim:/ }).count(),
      0,
    );
    assert.equal(
      await dialog.getByRole("button", { name: /^Retorno previsto:/ }).count(),
      0,
    );
    await page.screenshot({
      path: "tmp/team-management-indefinite.png",
      fullPage: true,
      animations: "disabled",
    });
    await dialog.screenshot({
      path: "tmp/team-management-indefinite-current.png",
      animations: "disabled",
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await page.screenshot({
      path: "tmp/team-management-indefinite-mobile.png",
      fullPage: false,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1440, height: 1080 });
    await dialog
      .getByRole("button", { name: "Salvar situação", exact: true })
      .click();
    await dialog
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    const indefiniteDetail = await call("ga", `/${restored.id}`);
    assert.equal(indefiniteDetail.member.situation.status, "ferias");
    assert.equal(indefiniteDetail.member.situation.end, null);
    assert.equal(indefiniteDetail.member.situation.returnDate, null);
    assert.match(
      await dialog.locator(".tm-detail-summary").innerText(),
      /período indeterminado/,
    );
    assert.match(
      await dialog.locator(".tm-detail-summary").innerText(),
      /A definir/,
    );
    await dialog
      .getByRole("button", { name: "Atualizar situação", exact: true })
      .click();
    assert.ok(
      await dialog
        .getByRole("checkbox", { name: "Período indeterminado", exact: true })
        .isChecked(),
    );
    await dialog
      .getByRole("checkbox", { name: "Período indeterminado", exact: true })
      .uncheck();
    await pickDate("Fim", day(14), day(0));
    await dialog
      .getByRole("button", { name: "Salvar situação", exact: true })
      .click();
    await dialog
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    assert.equal(
      (await call("ga", `/${restored.id}`)).member.situation.end,
      day(14),
    );
    await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
    await page.reload();
    await page
      .getByRole("heading", { name: "Gerentes da equipe", exact: false })
      .waitFor();
    for (const width of [1024, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      await page.screenshot({
        path: `tmp/team-management-${width}.png`,
        fullPage: false,
      });
      const overflow = await page.evaluate(() => ({
        width: innerWidth,
        document: document.documentElement.scrollWidth,
        ancestors: [
          "html",
          "body",
          "#root",
          ".tm-app",
          ".tm-workspace",
          ".tm-main",
          ".tm-team-section",
          ".tm-table-scroll",
        ].map((s) => {
          const e = document.querySelector(s);
          return {
            selector: s,
            width: e.getBoundingClientRect().width,
            scroll: e.scrollWidth,
            overflow: getComputedStyle(e).overflow,
            contain: getComputedStyle(e).contain,
          };
        }),
        elements: [...document.querySelectorAll("body *")]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.right > innerWidth + 2 &&
              getComputedStyle(e).position !== "fixed" &&
              !e.closest(".tm-table-scroll")
            );
          })
          .slice(0, 12)
          .map((e) => ({
            class: e.className,
            right: e.getBoundingClientRect().right,
          })),
      }));
      // Chromium may retain the table's scrollable overflow in html.scrollWidth
      // after full-page screenshots. Verify actual viewport scrolling and the
      // application/body bounds, while the table keeps its own scroll container.
      const horizontalScroll = await page.evaluate(() => {
        window.scrollTo(100, 0);
        const x = window.scrollX;
        window.scrollTo(0, 0);
        return x;
      });
      assert.equal(
        horizontalScroll,
        0,
        `Viewport scrolls horizontally at ${width}: ${JSON.stringify(overflow)}`,
      );
      assert.ok(
        overflow.ancestors.find((e) => e.selector === "body").scroll <=
          overflow.width,
        `Application overflow at ${width}: ${JSON.stringify(overflow)}`,
      );
    }
    assert.equal(await page.getByRole("button", { name: "Férias e ausências", exact: true }).count(), 0);
    await page
      .getByRole("button", { name: "Vínculos anteriores", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Histórico de vínculos", exact: false })
      .waitFor();
    await page
      .getByRole("button", {
        name: "Acompanhar Daniel Homologação Equipe",
        exact: true,
      })
      .waitFor();
    assert.deepEqual(errors, []);
    await context.addCookies([
      {
        name: SESSION_COOKIE,
        value: sessions.admin,
        url: frontend,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.goto(`${frontend}/equipe`);
    await page
      .getByRole("columnheader", { name: "Hierarquia superior", exact: true })
      .waitFor();
    const ana = page
      .locator(".tm-table tbody tr")
      .filter({ hasText: fixtureNames[0] });
    assert.match(
      await ana.locator(".tm-cell-superiors").innerText(),
      /São Paulo/,
    );
    assert.match(
      await ana.locator(".tm-cell-superiors").innerText(),
      /Capital/,
    );
    assert.match(
      await ana.locator(".tm-person-button small").innerText(),
      /Jardins MESU atualizada/,
    );
    const exportedAdmin = await downloadExcel("tmp/team-management-admin.xlsx");
    const allCurrent = (await call("admin")).items.length;
    assert.ok(allCurrent > 12);
    assert.equal(
      exportedAdmin.getWorksheet("Equipe").rowCount,
      allCurrent + 1,
      "exports all filtered pages",
    );
    assert.equal(
      exportedAdmin.getWorksheet("Equipe").getCell("E1").value,
      "Ger. Gestão superior",
    );
    await page.screenshot({
      path: "tmp/team-management-admin.png",
      fullPage: true,
      animations: "disabled",
    });
    await isolatedPool.request().query(`
      INSERT dbo.users_map (COD_FUNC, NOME_FUNC, EMAIL_FUNC, ROLE)
      SELECT code, name, CONCAT('equipe.',code,'@example.test'), 'admin'
      FROM (VALUES ('7000301',N'André Lima'),('7000302',N'Camila Alves'),('7000303',N'Beatriz Mendes'),
        ('7000304',N'Marcos Gomes'),('7000305',N'Luciana Santos'),('7000306',N'Fernanda Ribeiro'),
        ('7000307',N'João Pereira'),('7000308',N'Maria Costa'),('7000309',N'Ricardo Almeida')) p(code,name);
    `);
    const account = page.getByRole("button", {name:"Configurações de administradores"});
    await account.locator(".tm-avatar").click();
    const settings = page.locator(".tm-admin-panel");
    await settings.getByText("12 administradores", {exact:true}).waitFor();
    assert.equal(await settings.getByRole("button", {name:"Minha jornada e agência sede"}).count(), 0);
    assert.equal(await page.getByText(/Sua conta não possui vínculo gerencial ativo/).count(), 0);
    await settings.screenshot({path:"tmp/team-management-admin-list.png", animations:"disabled"});
    const bounds = await settings.boundingBox();
    assert.ok(bounds.width > 1.5 * bounds.height);
    assert.ok(await settings.locator(".tm-admin-scroll").evaluate(el => el.clientHeight < el.scrollHeight));
    for (const column of ["email", "code"]) {
      const header = await settings.locator(`.tm-admin-${column}-label`).boundingBox();
      const cell = settings.locator(`.tm-admin-row .tm-admin-${column}`).first();
      const rect = await cell.boundingBox();
      assert.ok(Math.abs(header.x + header.width / 2 - rect.x - rect.width / 2) < 1);
      assert.equal(await cell.evaluate(el => getComputedStyle(el).textAlign), "center");
    }
    assert.equal(await settings.locator("li").filter({hasText:"Você"}).getByRole("button").count(), 0);
    await settings.getByLabel("Buscar administrador").fill("bianca");
    assert.equal(await settings.locator("li").count(), 1);
    await settings.getByRole("button", {name:"Remover acesso de Bianca Carvalho"}).click();
    await settings.getByRole("heading", {name:"Remover acesso de administrador?"}).waitFor();
    await settings.screenshot({path:"tmp/team-management-admin-remove.png", animations:"disabled"});
    await settings.getByRole("button", {name:"Cancelar"}).click();
    assert.equal((await findEligibleUser("7000201")).role, "admin");
    await settings.getByRole("button", {name:"Adicionar administrador"}).click();
    const field = settings.getByLabel("Código funcional");
    const searchAdmin = async code => {
      await field.fill(code);
      await settings.getByRole("button", {name:"Consultar"}).click();
    };
    await searchAdmin("7000201");
    await settings.getByText(/já é administradora/).waitFor();
    assert.equal(await settings.getByLabel("Nome completo").count(), 0);
    const collapsed = await settings.boundingBox();
    await searchAdmin("7000299");
    await settings.getByText(/Funcional não encontrada no MESU/).waitFor();
    const manualName = settings.getByLabel("Nome completo");
    const manualEmail = settings.getByLabel("E-mail", {exact:false});
    await manualName.fill("Diana Lima");
    await manualEmail.fill("diana@example.test");
    await settings.screenshot({path:"tmp/team-management-admin-manual.png", animations:"disabled"});
    assert.ok((await settings.boundingBox()).height > collapsed.height);
    await searchAdmin("7000203");
    assert.equal(await manualName.count(), 0);
    await settings.getByText("camila@example.test", {exact:true}).waitFor();
    await settings.screenshot({path:"tmp/team-management-admin-confirm.png", animations:"disabled"});
    await field.fill("700020");
    assert.equal(await settings.getByRole("button", {name:"Confirmar cadastro"}).count(), 0);
    await settings.getByRole("button", {name:"Cancelar"}).click();
    assert.equal((await call("admin", admins)).items.length, 12);
    await settings.getByRole("button", {name:"Fechar", exact:true}).click();
    await page.setViewportSize({ width: 390, height: 900 });
    await account.click();
    await settings.getByRole("button", {name:"Adicionar administrador"}).click();
    await searchAdmin("7000203");
    await settings.getByText("Camila Santos", {exact:true}).waitFor();
    await settings.getByRole("button", {name:"Confirmar cadastro"}).click();
    await settings.getByText("13 administradores", {exact:true}).waitFor();
    await settings.getByText("camila@example.test", {exact:true}).waitFor();
    assert.equal((await findEligibleUser("7000203")).role, "admin");
    await settings.screenshot({path:"tmp/team-management-admin-mobile.png", animations:"disabled"});
    assert.ok(await settings.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await settings.getByRole("button", {name:"Remover acesso de Camila Santos"}).click();
    await settings.getByRole("button", {name:"Remover acesso", exact:true}).click();
    await settings.getByText("12 administradores", {exact:true}).waitFor();
    assert.equal(await settings.getByText("camila@example.test", {exact:true}).count(), 0);
    assert.equal(await findEligibleUser("7000203"), null);
    assert.equal((await call("admin", lookup("7000203"))).nome, "Camila Santos");
    await settings.getByRole("button", {name:"Adicionar administrador"}).click();
    await searchAdmin("7000299");
    await manualName.fill("Diana Lima");
    await manualEmail.fill("inválido");
    await settings.getByRole("button", {name:"Confirmar cadastro"}).click();
    assert.equal(await findEligibleUser("7000299"), null);
    await manualEmail.fill("diana@example.test");
    await settings.getByRole("button", {name:"Confirmar cadastro"}).click();
    await settings.getByText("diana@example.test", {exact:true}).waitFor();
    assert.equal((await findEligibleUser("7000299")).isAdmin, true);
    assert.equal((await isolatedPool.request().query("SELECT COD_FUNC FROM dbo.FUNCIONARIOS WHERE COD_FUNC=7000299")).recordset.length, 0);
    await settings.getByRole("button", {name:"Fechar", exact:true}).click();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    // The commercial manager has an individual view and can update their own situation.
    await context.addCookies([
      {
        name: SESSION_COOKIE,
        value: sessions.sup,
        url: frontend,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await page.goto(`${frontend}/equipe`);
    await page
      .getByRole("heading", { name: "Minha situação", exact: true })
      .waitFor();
    assert.equal(await account.count(), 0);
    assert.equal(await page.locator(".tm-table tbody tr").count(), 1);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.locator(".tm-metrics").count(), 0);
      assert.equal(await page.getByRole("region", { name: "Explorar hierarquia" }).count(), 0);
      assert.equal(await page.getByRole("navigation", { name: "Filtro de hierarquia" }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Toda a minha hierarquia", exact: true }).count(), 0);
      assert.equal(await page.getByRole("combobox", { name: "Filtrar por cargo" }).count(), 0);
      assert.equal(await page.getByRole("combobox", { name: "Filtrar por situação" }).count(), 1);
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
      await page.screenshot({ path: `tmp/team-management-self-${width}.png`, animations: "disabled" });
    }
    await page.getByRole("button", { name: /^Acompanhar / }).click();
    await page
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Atualizar situação", exact: true }).click();
    await chooseSelectValue(page, dialog.getByRole("combobox"), "ferias");
    await dialog.getByRole("radio", { name: "Informar dias corridos", exact: true }).check();
    await dialog.getByRole("spinbutton", { name: /Dias corridos/ }).fill("5");
    await dialog.getByRole("textbox", { name: /Observação/ }).fill("Férias próprias pela interface");
    await dialog.getByRole("button", { name: "Salvar situação", exact: true }).click();
    await page.getByRole("heading", { name: "Jornada do funcionário", exact: true }).waitFor();
    await dialog.getByText("(11) 0000-0001", { exact: true }).waitFor();
    const ownSaved = (await call("sup")).items.find((m) => m.employeeId === Number(users.sup.funcional));
    assert.equal(ownSaved.situation.status, "ferias");
    assert.equal((await call("sup", `/${ownSaved.id}`)).events.some((e) => e.notes === "Férias próprias pela interface"), true);
    await page.reload();
    await page.getByRole("button", { name: /^Acompanhar / }).click();
    await dialog.getByText("Férias próprias pela interface", { exact: true }).waitFor();
    await page.screenshot({ path: "tmp/team-management-self-vacation.png", animations: "disabled" });
    console.log(
      "UI OK: real SQL data, drill-down, filters, scheduling, confirmed physical deletion, refresh persistence, self-service vacation, individual manager view, 1440/1024/800/390/320 layouts, no browser errors.",
    );
  }
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  if (api) await new Promise((resolve) => api.close(resolve));
  for (const token of tokens) destroySession(token);
  mock.restoreAll();
  if (isolatedPool) await isolatedPool.close();
  if (databaseCreated) {
    assert.match(databaseName, /^TESTE_EQUIPE_\d+_\d+$/);
    await controlPool
      .request()
      .query(
        `ALTER DATABASE [${databaseName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${databaseName}];`,
      );
    console.log(
      "Banco temporário removido. Estrutura e situações reais preservadas.",
    );
  }
  await controlPool.close();
}
