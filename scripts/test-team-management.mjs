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
  const rewrite = (source) =>
    source
      .replaceAll(
        "MESU..CONS_DISTRIBUICAO_ENTIDADES",
        `${databaseName}.dbo.CONS_DISTRIBUICAO_ENTIDADES`,
      )
      .replaceAll("MESU..TB_DIA_UTIL", `${databaseName}.dbo.TB_DIA_UTIL`)
      .replaceAll("TESTE.dbo.", `${databaseName}.dbo.`)
      .replaceAll("TESTE..", `${databaseName}.dbo.`);
  const adapt = (request) => {
    const query = request.query.bind(request);
    const execute = request.execute.bind(request);
    request.query = (source) => query(rewrite(source));
    request.execute = (source) => execute(rewrite(source));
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
    CREATE TABLE dbo.CONS_DISTRIBUICAO_ENTIDADES(CHAVE_GERENCIA_AREA int,DESC_GERENCIA_AREA nvarchar(100),CHAVE_COORDENACAO int,DESC_COORDENACAO nvarchar(100),CHAVE_SUPERVISAO int,DESC_SUPERVISAO nvarchar(100));
    CREATE TABLE dbo.TB_COORD_GA(CHAVE_GERENCIA_AREA int PRIMARY KEY,COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150));
    CREATE TABLE dbo.TB_COORD_COORDENADOR(CHAVE_COORDENACAO int PRIMARY KEY,COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150));
    CREATE TABLE dbo.TB_COORD_SUP(CHAVE_SUPERVISAO int PRIMARY KEY,COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150));
    CREATE TABLE dbo.users_map(COD_FUNC int,NOME_FUNC nvarchar(150),EMAIL_FUNC nvarchar(150),ROLE varchar(20));
    CREATE TABLE dbo.TB_DIA_UTIL(DT_REFERENCIA date PRIMARY KEY,QT_DIAS_UTEIS_MES tinyint NOT NULL);
    WITH days AS (SELECT CONVERT(date,'20200101',112) AS d UNION ALL SELECT DATEADD(day,1,d) FROM days WHERE d<CONVERT(date,'20351231',112))
    INSERT dbo.TB_DIA_UTIL SELECT d,CASE WHEN DATEDIFF(day,CONVERT(date,'19000101',112),d)%7 IN (5,6) OR d=CONVERT(date,'20261225',112) THEN 0 ELSE 1 END FROM days OPTION(MAXRECURSION 0);
    INSERT dbo.CONS_DISTRIBUICAO_ENTIDADES VALUES
      (11,N'Gestão São Paulo',21,N'Coordenação Capital',30,N'Região Centro'),
      (11,N'Gestão São Paulo',21,N'Coordenação Capital',31,N'Região Jardins'),
      (11,N'Gestão São Paulo',21,N'Coordenação Capital',32,N'Região Pinheiros'),
      (11,N'Gestão São Paulo',22,N'Coordenação Interior',33,N'Região Campinas'),
      (12,N'Gestão Rio de Janeiro',23,N'Coordenação Rio',34,N'Região Zona Sul');
    INSERT dbo.TB_COORD_GA VALUES(11,10001,N'Gabriela Santos',NULL),(12,10002,N'Rafael Oliveira',NULL);
    INSERT dbo.TB_COORD_COORDENADOR VALUES(21,20001,N'Ricardo Almeida',NULL),(22,${fixtureIds[1]},N'${fixtureNames[1]}',NULL),(23,20002,N'Mariana Costa',NULL);
    INSERT dbo.TB_COORD_SUP VALUES(30,30001,N'Pedro Souza',NULL),(31,${fixtureIds[0]},N'${fixtureNames[0]}',NULL),(32,${fixtureIds[2]},N'${fixtureNames[2]}',NULL),(33,30002,N'Luiza Carvalho',NULL),(34,30003,N'André Ribeiro',NULL);
    INSERT dbo.CONS_DISTRIBUICAO_ENTIDADES
      SELECT 11,N'Gestão São Paulo',21,N'Coordenação Capital',100+n,N'Região Exportação '+CAST(n AS nvarchar(3))
      FROM (VALUES(0),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11)) ids(n);
    INSERT dbo.TB_COORD_SUP
      SELECT 100+n,100000+n,N'Teste Exportação '+CAST(n AS nvarchar(3)),NULL
      FROM (VALUES(0),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11)) ids(n);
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
  const call = async (role, suffix = "", body, version, expected = 200) => {
    const response = await fetch(`${origin}/api/gestao-equipe${suffix}`, {
      method: body ? "POST" : "GET",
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
  const all = await call("admin");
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
  await call("coord", `/${members[0].id}/situacoes`, vacation, 0, 409);
  saved = await call(
    "coord",
    `/${members[0].id}/situacoes/${saved.events[0].id}/cancelar`,
    { reason: "Homologação: correção sem apagar o registro." },
    saved.member.version,
  );
  assert.equal(saved.member.situation.status, "ativo");
  assert.ok(saved.events[0].cancelledAt);
  saved = await call(
    "coord",
    `/${members[0].id}/situacoes`,
    vacation,
    saved.member.version,
    201,
  );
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
  assert.equal(preserved.events.length, 2);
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
    "SQL/HTTP OK: sessions, hierarchy scopes, dates, save, conflict, cancellation, portfolio replacement, preserved history and return of same employee.",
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
      .getByRole("columnheader", { name: "Região", exact: true })
      .waitFor();
    await mkdir("tmp", { recursive: true });
    await page.screenshot({
      path: "tmp/team-management-desktop.png",
      fullPage: true,
    });
    // Hierarchical drill-down and breadcrumbs use the real assigned entities.
    await page.locator(".tm-region").first().click();
    assert.equal(await page.locator(".tm-breadcrumb button").count(), 2);
    await page.locator(".tm-region").first().click();
    assert.equal(await page.locator(".tm-breadcrumb button").count(), 3);
    await page
      .getByRole("button", { name: "Toda a minha hierarquia", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Minha equipe", exact: true })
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
      8,
      "exports exactly three filtered employees",
    );
    assert.equal(
      filteredBook.getWorksheet("Equipe").getCell("E5").value,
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
    const pickDate = async (label, date, initialDate) => {
      const [year, month, day] = date.split("-").map(Number);
      const current = (
        await dateButton(label).getAttribute("aria-label")
      ).match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const reference = current
        ? `${current[3]}-${current[2]}-${current[1]}`
        : initialDate;
      const difference =
        (year - Number(reference.slice(0, 4))) * 12 +
        month -
        Number(reference.slice(5, 7));
      await dateButton(label).click();
      for (let step = 0; step < Math.abs(difference); step++)
        await calendar(label)
          .locator(
            `button[name="${difference < 0 ? "previous" : "next"}-month"]`,
          )
          .click();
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
    await page.keyboard.press("Escape");
    await pickDate("Início", day(30), day(0));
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
    await page.setViewportSize({ width: 1440, height: 1080 });
    await dialog
      .getByLabel("Situação", { exact: false })
      .selectOption("licenca");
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
    await dialog
      .getByRole("button", { name: "Cancelar registro", exact: true })
      .first()
      .click();
    await dialog
      .getByLabel("Motivo do cancelamento", { exact: false })
      .fill("Cancelamento confirmado pelo navegador.");
    await dialog
      .getByRole("button", { name: "Confirmar cancelamento", exact: true })
      .click();
    await dialog
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    await dialog.getByText(/Cancelamento confirmado pelo navegador/).waitFor();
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
    await page
      .getByRole("button", { name: "Férias e ausências", exact: true })
      .click();
    assert.ok((await page.locator(".tm-table tbody tr").count()) >= 3);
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
      /Gabriela Santos/,
    );
    assert.match(
      await ana.locator(".tm-cell-superiors").innerText(),
      /Ricardo Almeida/,
    );
    assert.match(
      await ana.locator(".tm-cell-territory").innerText(),
      /Jardins MESU atualizada/,
    );
    const exportedAdmin = await downloadExcel("tmp/team-management-admin.xlsx");
    const allCurrent = (await call("admin")).items.length;
    assert.ok(allCurrent > 12);
    assert.equal(
      exportedAdmin.getWorksheet("Equipe").rowCount,
      allCurrent + 5,
      "exports all filtered pages",
    );
    assert.equal(
      exportedAdmin.getWorksheet("Equipe").getCell("E5").value,
      "Ger. Gestão superior",
    );
    await page.screenshot({
      path: "tmp/team-management-admin.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 390, height: 900 });
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    // Verify a supervisor can consult their own journey, with no edit controls.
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
      .getByRole("heading", { name: "Gerentes da equipe", exact: false })
      .waitFor();
    assert.equal(await page.locator(".tm-table tbody tr").count(), 1);
    await page.getByRole("button", { name: /^Acompanhar / }).click();
    await page
      .getByRole("heading", { name: "Jornada do funcionário", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Atualizar situação", exact: true })
        .count(),
      0,
    );
    console.log(
      "UI OK: real SQL data, drill-down, filters, scheduling, cancellation, refresh persistence, supervisor read-only, 1440/1024/800/390/320 layouts, no browser errors.",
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
