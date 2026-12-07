// Real application and Mapbox/WebGL. Add --sql after Playwright path to use the real INSS API/SQL.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
const { chromium } = await import(
  process.argv[2]
    ? pathToFileURL(path.resolve(process.argv[2])).href
    : "playwright"
);
const dir = path.resolve(".inss-ui.local");
await mkdir(dir, { recursive: true });
const html = path.join(dir, "index.html"),
  app = path.join(dir, "app.tsx");
const bank = {
  id: "sql-ag-1",
  kind: "agencia",
  nome: "AGÊNCIA BANCÁRIA DE TESTE",
  codAg: "1",
  lngLat: [-54, -21],
};
const points = [
  ["06001010", "AQUIDAUANA", "MS", -55.791141, -20.476816],
  ["21023080", "DOIS CÓRREGOS", "SP", -48.37893, -22.36704],
  ["03001010", "ITACOATIARA", "AM", -58.442635, -3.141981],
  ["15001010", "GOIANA", "PE", -34.99703, -7.558693],
  ["19028020", "SANTANA DO LIVRAMENTO", "RS", -55.535937, -30.891326],
].map(([code, name, uf, lng, lat]) => ({
  id: `inss:${code}`,
  code,
  kind: "inss",
  name: `AGÊNCIA DA PREVIDÊNCIA SOCIAL ${name}`,
  uf,
  municipality: name,
  municipalityPrevidCode: "6011",
  municipalityIbgeCode: null,
  lngLat: [lng, lat],
  address: "Endereço institucional de teste",
  openingHours: "Segunda a sexta, 8h às 12h",
  lastCheckedAt: "2026-12-07T09:00:00Z",
  currentCheckOk: true,
  operatingStatus: "unconfirmed",
  sourceUrl: "https://meu.inss.gov.br/aberto/localizador-aps",
}));
let fixture = {
  metadata: {
    runId: "test",
    period: "2026-11",
    publishedAt: "2026-12-07T09:00:00Z",
    catalogUnits: 6,
    points: 5,
    pendingCoordinates: 1,
    outdatedPoints: 0,
    unmatchedIbge: 5,
  },
  points,
};
let server, browser, page;
let sqlPool, destroySqlSession, sqlSession;
const useSql = process.argv.includes("--sql");
let apiApp, sessionCookie;
try {
  if (useSql) {
    const [
      { default: express },
      { pool, poolConnect },
      { fetchInssMap },
      { default: routes },
      { requireAuth },
      sessions,
    ] = await Promise.all([
      import("express"),
      import("../server/db/sqlServer.js"),
      import("../server/repositories/inssRepository.js"),
      import("../server/routes/inssRoutes.js"),
      import("../server/auth/authMiddleware.js"),
      import("../server/auth/sessionStore.js"),
    ]);
    sqlPool = pool;
    await poolConnect;
    fixture = await fetchInssMap();
    assert.ok(fixture, "Uma carga INSS publicada é necessária para --sql.");
    sqlSession = sessions.createSession({
      role: "admin",
      isAdmin: true,
      funcional: "inss-ui-sql",
      nome: "Validação INSS",
      scope: null,
    });
    sessionCookie = sessions.SESSION_COOKIE;
    destroySqlSession = sessions.destroySession;
    apiApp = express();
    apiApp.use("/api", requireAuth);
    apiApp.use("/api/map", routes);
  }
  const expectedCount = fixture.points.length;
  const popupPoint =
    fixture.points.find((p) => p.code === "06001010") ?? fixture.points[0];
  await writeFile(
    html,
    '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>',
  );
  await writeFile(
    app,
    `import React from 'react';import {createRoot} from 'react-dom/client';import mapboxgl from 'mapbox-gl';import App from '../src/App';import '../src/index.css';
    const OriginalMap=mapboxgl.Map;window.inssTestStyle={version:8,glyphs:'https://example.test/fonts/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#e6eef1'}}]};
    mapboxgl.Map=class extends OriginalMap{constructor(options){super({...options,localFontFamily:'Arial',style:window.inssTestStyle});window.inssTestMap=this;}};
    history.replaceState(null,'','/');localStorage.setItem('mapa-comercial:tutorial-progress',JSON.stringify({schemaVersion:1,tutorials:{'first-steps':{tutorialId:'first-steps',version:3,currentStep:0,status:'skipped',updatedAt:new Date().toISOString()}}}));
    createRoot(document.getElementById('root')).render(<App/>);`,
  );
  server = await createServer({
    server: { host: "127.0.0.1", port: 0, open: false },
    define: {
      "import.meta.env.VITE_API_BASE_URL": JSON.stringify(""),
      "import.meta.env.VITE_FEATURE_NOTIFICATIONS": JSON.stringify("false"),
    },
    plugins: useSql
      ? [
          {
            name: "real-inss-api",
            configureServer(vite) {
              vite.middlewares.use((req, res, next) =>
                req.url?.split("?")[0] === "/api/map/inss"
                  ? apiApp(req, res, next)
                  : next(),
              );
            },
          },
        ]
      : [],
  });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  page.setDefaultTimeout(20000);
  if (useSql)
    await page.context().addCookies([
      {
        name: sessionCookie,
        value: sqlSession,
        url: `http://127.0.0.1:${server.httpServer.address().port}`,
      },
    ]);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let inssCalls = 0,
    inssFailure = false;
  await page.route("https://**", (route) => route.abort());
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    let data = { items: [], points: [], data: [] },
      status = 200;
    if (url.pathname === "/api/auth/me")
      data = {
        user: {
          role: "admin",
          funcional: "inss-test",
          nome: "Teste",
          isAdmin: true,
          scope: { gerenciasArea: [], coordenacoes: [], supervisoes: [] },
        },
      };
    if (url.pathname === "/api/pade/desempenho")
      data = {
        period: "2026-11",
        availablePeriods: ["2026-11"],
        scope: { type: 1, label: "Equipe", entities: [] },
        programs: [],
      };
    if (url.pathname === "/api/map/agencias") data = { points: [bank] };
    if (url.pathname === "/api/map/inss") {
      inssCalls++;
      if (useSql && !inssFailure) return route.continue();
      data = inssFailure ? { message: "Fonte indisponível no teste" } : fixture;
      status = inssFailure ? 503 : 200;
    }
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/.inss-ui.local/index.html`;
  await page.goto(url);
  const ag = page.getByRole("button", {
    name: "Mostrar agências no mapa",
    exact: true,
  });
  await ag.waitFor();
  await page.waitForFunction(() => window.inssTestMap?.loaded());
  assert.equal(inssCalls, 0);
  assert.equal(await ag.getAttribute("aria-pressed"), "false");
  const teamToggle = page.getByRole("button", {
    name: "Mostrar Equipe Comercial",
    exact: true,
  });
  const storesToggle = page.getByRole("button", {
    name: "Mostrar lojas no mapa",
    exact: true,
  });
  const teamMenu = page.getByRole("group", {
    name: "Níveis da equipe comercial",
  });
  const storesMenu = page.getByRole("group", { name: "Tipos de lojas" });
  let optionStyle;
  for (const [toggle, group, count, screenshot] of [
    [
      ag,
      page.getByRole("group", { name: "Camadas de agências" }),
      2,
      "agencias",
    ],
    [teamToggle, teamMenu, 3, "gerentes"],
    [storesToggle, storesMenu, 4, "lojas"],
  ]) {
    await toggle.hover();
    await group.waitFor();
    assert.equal(
      await toggle.getAttribute("aria-pressed"),
      "false",
      "Hover não deve ativar a camada.",
    );
    assert.equal(await group.getByRole("checkbox").count(), count);
    const row = group.getByRole("checkbox").first();
    await row.hover();
    const style = await row.evaluate((el) => {
      const s = getComputedStyle(el);
      return [
        s.fontSize,
        s.padding,
        s.borderRadius,
        el.parentElement.parentElement.clientWidth,
      ];
    });
    if (optionStyle)
      assert.deepEqual(
        style,
        optionStyle,
        "Menus devem compartilhar o mesmo layout.",
      );
    optionStyle = style;
    await page.screenshot({
      path: path.join(dir, "menu-" + screenshot + "-desktop.png"),
    });
    await page.keyboard.press("Escape");
    assert.equal(await group.isVisible(), false);
    await page.mouse.move(900, 650);
  }
  assert.equal(inssCalls, 0);
  await teamToggle.focus();
  await teamMenu.waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await teamMenu.isVisible(), false);
  await teamToggle.hover();
  await teamMenu.getByRole("checkbox").nth(2).check();
  assert.equal(await teamToggle.getAttribute("aria-pressed"), "true");
  await teamToggle.click();
  await page.mouse.move(900, 650);
  await teamToggle.hover();
  assert.equal(await teamMenu.getByRole("checkbox").nth(2).isChecked(), true);
  await page.mouse.move(900, 650);
  await teamMenu.waitFor({ state: "hidden" });
  await storesToggle.hover();
  await storesMenu.getByRole("checkbox").nth(1).uncheck();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Mostrar lojas no mapa"]')
        .getAttribute("aria-pressed") === "true",
  );
  await storesToggle.click();
  await page.mouse.move(900, 650);
  await storesToggle.hover();
  assert.equal(
    await storesMenu.getByRole("checkbox").nth(1).isChecked(),
    false,
  );
  await page.mouse.click(900, 650);
  assert.equal(await storesMenu.isVisible(), false);
  const search = page.getByPlaceholder(
    "Estado, município, agência, INSS ou loja...",
  );
  await search.fill("INSS AQUIDAUANA");
  const searchList = page.getByRole("listbox", { name: "Resultados da busca" });
  const inssResult = searchList
    .getByRole("option")
    .filter({ hasText: "06001010" });
  await inssResult.waitFor();
  assert.equal(
    await inssResult
      .getByText("INSS", { exact: true })
      .evaluate((node) => getComputedStyle(node).color),
    "rgb(29, 78, 216)",
  );
  assert.equal(
    await page.evaluate(() =>
      Boolean(window.inssTestMap.getSource("inss-agencies")),
    ),
    false,
    "Buscar não deve ligar a camada antes da seleção.",
  );
  await page.screenshot({ path: path.join(dir, "inss-search-results.png") });
  await inssResult.click();
  const searchPopup = page
    .locator(".inss-map-popup")
    .filter({ hasText: "06001010" });
  await searchPopup.waitFor();
  await page.waitForFunction(
    () => !window.inssTestMap.isMoving() && window.inssTestMap.getZoom() >= 12,
  );
  assert.equal(
    await page.evaluate(() =>
      Boolean(window.inssTestMap.getLayer("inss-points")),
    ),
    true,
  );
  await page.screenshot({ path: path.join(dir, "inss-search-selected.png") });
  await searchPopup.getByRole("button", { name: "Close popup" }).click();
  await search.fill("06001010");
  await inssResult.waitFor();
  await inssResult.click();
  await searchPopup.waitFor();
  assert.equal(
    inssCalls,
    1,
    "Buscar novamente deve reaproveitar a base INSS em cache.",
  );
  await search.fill("INSS");
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[role="listbox"] [role="option"]').length ===
      6,
  );
  await page.goto(url);
  inssCalls = 0;
  await ag.waitFor();
  await page.waitForFunction(() => window.inssTestMap?.loaded());
  await ag.hover();
  const menu = page.getByRole("group", { name: "Camadas de agências" });
  const banks = menu.getByRole("checkbox", {
      name: "Agências Bradesco",
      exact: true,
    }),
    inss = menu.getByRole("checkbox", { name: "Agências INSS", exact: true });
  await menu.waitFor();
  assert.equal(await banks.isChecked(), true);
  assert.equal(await inss.isChecked(), false);
  await ag.click();
  await page.waitForFunction(
    () =>
      window.inssTestMap.getSource("region-overlay-agencias")?._data?.features
        ?.length === 1,
  );
  assert.equal(inssCalls, 0);
  await inss.check();
  await page.waitForFunction(
    (expected) =>
      window.inssTestMap.getSource("inss-agencies")?._data?.features?.length ===
      expected,
    expectedCount,
  );
  assert.equal(
    await page.evaluate(() =>
      window.inssTestMap.getPaintProperty("inss-points", "circle-color"),
    ),
    "#2563eb",
  );
  assert.equal(await banks.isChecked(), true);
  assert.equal(inssCalls, 1);
  const readMarkerPaint = (layerId) =>
    page.evaluate((id) => {
      const map = window.inssTestMap;
      const keys = [
        "circle-radius",
        "circle-stroke-width",
        "circle-stroke-color",
        "circle-stroke-opacity",
        "circle-opacity",
        "circle-emissive-strength",
      ];
      return Object.fromEntries(
        keys.map((key) => [key, map.getPaintProperty(id, key)]),
      );
    }, layerId);
  // setStyle below deliberately replaces all layers; retain the bank reference.
  const bankPaint = await readMarkerPaint("region-overlay-agencias-cir");
  const assertMatchingAgencyPaint = async () => {
    const inssPaint = await readMarkerPaint("inss-points");
    assert.deepEqual(
      inssPaint,
      bankPaint,
      "INSS deve seguir borda, opacidade, raio por zoom e iluminação das agências.",
    );
    assert.equal(inssPaint["circle-opacity"], 0.95);
    assert.equal(inssPaint["circle-stroke-width"], 2);
    assert.equal(inssPaint["circle-stroke-opacity"], 1);
  };
  await assertMatchingAgencyPaint();
  assert.ok(
    (await menu.innerText()).includes(
      `${expectedCount.toLocaleString("pt-BR")} pontos INSS`,
    ),
  );
  await page.keyboard.press("Escape");
  assert.equal(await menu.isVisible(), false);
  await page.evaluate(() =>
    window.inssTestMap.jumpTo({ center: [-52, -14], zoom: 3 }),
  );
  await page.waitForFunction((expected) => {
    const map = window.inssTestMap;
    return (
      map.loaded() &&
      new Set(
        map
          .queryRenderedFeatures({ layers: ["inss-points"] })
          .map((f) => f.properties.id),
      ).size === expected
    );
  }, expectedCount);
  assert.equal(
    await page.evaluate(
      () => window.inssTestMap.getStyle().sources["inss-agencies"].cluster,
    ),
    false,
  );
  assert.equal(
    await page.evaluate(() =>
      window.inssTestMap
        .getStyle()
        .layers.some((l) => l.id.startsWith("inss-cluster")),
    ),
    false,
  );
  assert.equal(
    await page.evaluate(() =>
      window.inssTestMap
        .queryRenderedFeatures({ layers: ["inss-points"] })
        .some((f) => "point_count" in f.properties),
    ),
    false,
  );
  await page.screenshot({ path: path.join(dir, "inss-sem-agrupamentos.png") });
  await page.evaluate(
    (coordinates) =>
      window.inssTestMap.jumpTo({ center: coordinates, zoom: 13 }),
    popupPoint.lngLat,
  );
  await page.waitForFunction(
    () =>
      window.inssTestMap.loaded() &&
      window.inssTestMap.queryRenderedFeatures({ layers: ["inss-points"] })
        .length > 0,
  );
  const position = await page.evaluate((coordinates) => {
    const m = window.inssTestMap,
      p = m.project(coordinates),
      r = m.getCanvas().getBoundingClientRect();
    return { x: p.x + r.left, y: p.y + r.top };
  }, popupPoint.lngLat);
  await page.mouse.click(position.x, position.y);
  const popup = page
    .locator(".mapboxgl-popup")
    .filter({ hasText: "AGÊNCIA INSS" });
  await popup.waitFor();
  assert.ok((await popup.innerText()).includes(popupPoint.code));
  assert.doesNotMatch(
    await popup.innerText(),
    /Última consulta|Situação operacional|aguardando nova confirmação/i,
  );
  assert.equal(await popup.locator(".agency-popup-card--compact").count(), 1);
  const popupBounds = await popup.boundingBox();
  assert.ok(
    popupBounds.width <= 288 && popupBounds.height <= 220,
    "Card INSS deve seguir o modelo compacto das agências.",
  );
  await page.screenshot({ path: path.join(dir, "inss-marker-clicado.png") });
  await popup.getByRole("button", { name: "Close popup" }).click();
  await ag.hover();
  await page.screenshot({ path: path.join(dir, "inss-menu-desktop.png") });
  await banks.uncheck();
  assert.equal(await inss.isChecked(), true);
  assert.equal(await banks.isChecked(), false);
  await ag.click();
  await page.waitForFunction(
    () => !window.inssTestMap.getSource("inss-agencies"),
  );
  await ag.click();
  await page.waitForFunction(() =>
    Boolean(window.inssTestMap.getSource("inss-agencies")),
  );
  assert.equal(inssCalls, 1);
  await page.evaluate(() => window.inssTestMap.setStyle(window.inssTestStyle));
  await page.waitForFunction(
    () =>
      window.inssTestMap.loaded() &&
      Boolean(window.inssTestMap.getLayer("inss-points")),
  );
  await assertMatchingAgencyPaint();
  await ag.hover();
  assert.equal(await inss.isChecked(), true);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.screenshot({ path: path.join(dir, "inss-menu-mobile.png") });
  const bounds = await menu.boundingBox();
  assert.ok(
    bounds.x >= 0 && bounds.x + bounds.width <= 321,
    "Menu deve caber em 320px",
  );
  for (const [toggle, group] of [
    [teamToggle, teamMenu],
    [storesToggle, storesMenu],
  ]) {
    await toggle.tap();
    await group.waitFor();
    const box = await group.boundingBox();
    assert.ok(
      box.x >= 0 && box.x + box.width <= 321,
      "Todos os menus devem caber em 320px.",
    );
    for (const row of await group.getByRole("checkbox").all()) {
      assert.equal(
        await row.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(r.right - 8, r.top + r.height / 2),
          );
        }),
        true,
        "Os controles de zoom não devem cobrir as opções.",
      );
    }
    await page.screenshot({
      path: path.join(
        dir,
        group === teamMenu
          ? "menu-gerentes-mobile.png"
          : "menu-lojas-mobile.png",
      ),
    });
    await page.keyboard.press("Escape");
    await page.mouse.move(300, 650);
    await toggle.tap();
  }
  await search.fill("INSS AQUIDAUANA");
  await inssResult.waitFor();
  const searchBounds = await searchList.boundingBox();
  assert.ok(
    searchBounds.x >= 0 && searchBounds.x + searchBounds.width <= 321,
    "A busca INSS deve caber em 320px.",
  );
  await page.screenshot({ path: path.join(dir, "inss-search-mobile.png") });
  await inssResult.click();
  await searchPopup.waitFor();
  // A separate navigation clears the query cache, allowing a deterministic API failure scenario.
  inssFailure = true;
  await page.goto(url);
  await ag.waitFor();
  await ag.click();
  await ag.hover();
  await page.waitForFunction(() =>
    Boolean(window.inssTestMap?.getLayer("region-overlay-agencias-cir")),
  );
  await inss.check();
  await menu.getByText("Fonte indisponível no teste").waitFor();
  assert.equal(await banks.isChecked(), true);
  await search.fill("BANCÁRIA");
  await searchList
    .getByRole("option")
    .filter({ hasText: "AGÊNCIA BANCÁRIA DE TESTE" })
    .waitFor();
  await searchList
    .getByRole("status")
    .filter({ hasText: "INSS indisponível" })
    .waitFor();
  await search.fill("");
  await ag.hover();
  inssFailure = false;
  await menu.getByRole("button", { name: "Tentar novamente" }).click();
  await page.waitForFunction(
    (expected) =>
      window.inssTestMap.getSource("inss-agencies")?._data?.features?.length ===
      expected,
    expectedCount,
  );
  assert.deepEqual(errors, []);
  console.log(
    `PASS: busca INSS azul por nome/código, camada desligada, foco/card e cache; 1.544 pontos sem agrupamentos em zoom nacional; menus AG/equipe/lojas padronizados com hover, teclado e toque; AG conjunto/isolado; Escape; estilo; busca e card em 320px; falha isolada e recuperação. Mapbox/WebGL real; INSS ${useSql ? "API autenticada e SQL reais" : "API simulada"}; ${expectedCount} pontos.`,
  );
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(dir, "failure.png") });
    console.log(
      await page.evaluate(() => ({
        loaded: window.inssTestMap?.loaded(),
        styleLoaded: window.inssTestMap?.isStyleLoaded(),
        layers: window.inssTestMap?.getStyle()?.layers?.map((l) => l.id),
      })),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await server?.close();
  await Promise.allSettled([unlink(html), unlink(app)]);
  if (sqlSession) destroySqlSession(sqlSession);
  await sqlPool?.close();
}
