// Fluxo real Index/HUD/painel/MapComponent com SQL. O basemap usa fundo local
// para testar WebGL, marcadores e cliques sem depender de tiles externos.
import assert from 'node:assert/strict';
import { chooseSelectValue } from './ui-select.mjs';
import { checkPortfolioAccounts } from './pade-portfolio-ui-checks.mjs';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { createServer } from 'vite';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { findEligibleUser } from '../server/repositories/authRepository.js';
import { getPadeTeam, getPadeHierarchy } from '../server/repositories/padeTeamRepository.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../server/auth/sessionStore.js';
import padeRoutes from '../server/routes/padeRoutes.js';
import mapRoutes from '../server/routes/mapRoutes.js';
import commercialStructureRoutes from '../server/routes/commercialStructureRoutes.js';
import expressoRoutes from '../server/routes/expressoRoutes.js';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const hierarchyOnly = process.argv.includes('--hierarchy-only');
const consignadoOnly = process.argv.includes('--consignado-only');
const directory = path.resolve('.pade-team-ui.local');
const desktopOnly = process.argv.includes('--desktop-only');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
let vite; let backend; let browser; let page;
const tokens = [];
try {
  await poolConnect;
  const users = { admin: { role: 'admin', funcional: '9999999', nome: 'Administrador', isAdmin: true, scope: null } };
  for (const [role, table] of [['supervisor', 'TB_COORD_SUP'], ['coordenador', 'TB_COORD_COORDENADOR'], ['gerente_area', 'TB_COORD_GA']]) {
    const row = (await pool.request().query(`SELECT TOP (1) COD_FUNC FROM TESTE..${table} WHERE COD_FUNC IS NOT NULL ORDER BY COD_FUNC`)).recordset[0];
    users[role] = await findEligibleUser(String(row.COD_FUNC));
    assert.equal(users[role].role, role);
  }
  const app = express();
  app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));
  app.use('/api', requireAuth);
  app.use('/api/pade', padeRoutes); app.use('/api/map', mapRoutes);
  app.use('/api/estrutura', commercialStructureRoutes); app.use('/api/expresso', expressoRoutes);
  app.get('/api/notificacoes/resumo', (_req, res) => res.json({ unreadCount: 0 }));
  backend = app.listen(0, '127.0.0.1'); await once(backend, 'listening');
  await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../src/App'; import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        super({ ...options, localFontFamily: 'Arial', style: { version: 8, glyphs: location.origin + '/__pade-test-glyphs/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#edf1f3' } }] } });
        this.on('error', (event) => window.recordPadeMapError(event.error?.message ?? String(event.error)));
        window.__padeMap = this;
      }
    };
    history.replaceState(null, '', '/'); localStorage.setItem('mapa-programas-hud-oculto', '0');
    localStorage.setItem('mapa-comercial:tutorial-progress', JSON.stringify({ schemaVersion: 1, welcomed: [sessionStorage.getItem('test-viewer')], tutorials: { 'first-steps': { tutorialId: 'first-steps', version: 3, currentStep: 0, status: 'skipped', updatedAt: new Date().toISOString() } } }));
    createRoot(document.getElementById('root')).render(<App />);
  `);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, proxy: { '/api': { target: `http://127.0.0.1:${backend.address().port}`, changeOrigin: true } } },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''), 'import.meta.env.VITE_FEATURE_NOTIFICATIONS': JSON.stringify('false') } });
  await vite.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.argv[3]?.endsWith('.exe') ? process.argv[3] : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  page = await context.newPage(); page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  const mapErrors = []; await page.exposeFunction('recordPadeMapError', (message) => mapErrors.push(message));
  let teamRequests = 0; page.on('request', (request) => { if (/\/api\/pade\/(equipe|carteira)/.test(request.url())) teamRequests += 1; });
  await page.route('https://events.mapbox.com/**', (route) => route.fulfill({ status: 204 }));
  const root = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const visitAs = async (role) => {
    const token = createSession(users[role]); tokens.push(token);
    await page.addInitScript(viewer => sessionStorage.setItem('test-viewer', viewer), users[role].funcional + ':' + role);
    await context.addCookies([{ name: SESSION_COOKIE, value: token, url: root }]);
    await page.goto(root + '/.pade-team-ui.local/index.html');
  };
  const openTeam = async () => {
    assert.equal(await page.getByRole('button', { name: 'Acumulado', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
    await page.getByRole('button', { name: 'Ver equipe', exact: true }).click();
    await page.getByRole('complementary', { name: 'Desempenho da equipe', exact: true }).waitFor();
    await page.locator('.pade-team__row').first().waitFor();
  };
  const waitTeam = () => page.waitForFunction(() => document.querySelector('.pade-team__body')?.getAttribute('aria-busy') === 'false');
  const assertHudSelectionCleared = async () => {
    await page.getByRole('complementary', { name: 'Painel de desempenho dos programas', exact: true }).waitFor();
    assert.equal(await page.locator('.programs-hud__detail').count(), 0);
    assert.equal(await page.locator('.programs-hud__pointer').count(), 0);
    assert.equal(await page.locator('.programs-hud__program--active').count(), 0);
  };
  const percent = (value) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value) + '%';
  const clickPortfolioStore = async () => {
    await page.waitForFunction(() => window.__padeMap?.getSource('region-overlay-lojas')?.serialize().data.features.length > 0);
    const place = await page.evaluate(() => {
      const map = window.__padeMap;
      const feature = map.getSource('region-overlay-lojas').serialize().data.features.find((item) => item.properties.kind === 'loja');
      map.jumpTo({ center: feature.geometry.coordinates, zoom: 15 });
      return { id: feature.properties.chave_loja, coordinates: feature.geometry.coordinates };
    });
    // Clique real no marcador renderizado, incluindo hit-testing do WebGL.
    await page.waitForFunction(({ coordinates, id }) => {
      const map = window.__padeMap;
      return !map.isMoving() && map.queryRenderedFeatures(map.project(coordinates), { layers: ['region-overlay-lojas-cir'] })
        .some((feature) => String(feature.properties.chave_loja) === id);
    }, place);
    const point = await page.evaluate((coordinates) => {
      const map = window.__padeMap; const p = map.project(coordinates); const box = map.getCanvas().getBoundingClientRect();
      return { x: box.left + p.x, y: box.top + p.y };
    }, place.coordinates);
    await page.mouse.click(point.x, point.y);
    return place;
  };
  const assertStoreCard = async (id) => {
    const card = page.getByRole('region', { name: /^Produção da loja / });
    await card.waitFor();
    assert.ok((await card.innerText()).includes(id));
    await page.locator('[data-tutorial="map-store-selected"]').waitFor();
    const search = page.getByPlaceholder('Estado, município, agência ou loja...');
    assert.equal(await search.isVisible(), true);
    const cardBounds = await card.boundingBox();
    const searchBounds = await search.boundingBox();
    assert.ok(cardBounds.y >= searchBounds.y + searchBounds.height);
    for (const name of ['Mostrar agências no mapa', 'Mostrar lojas no mapa']) {
      const button = page.getByRole('button', { name, exact: true });
      assert.equal(await button.isVisible(), true);
      const bounds = await button.boundingBox();
      assert.ok(cardBounds.y >= bounds.y + bounds.height);
    }
    assert.equal(await card.getByRole('button', { name: 'Tentar novamente', exact: true }).count(), 0);
    return card;
  };

  if (consignadoOnly) {
    const button = name => page.getByRole('button', { name, exact: true });
    await visitAs('supervisor');
    await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
    await button('Meu desempenho').click();
    await page.locator('.pade-team__agency-head').first().waitFor();
    await page.getByLabel('Meu indicador', { exact: true }).click();
    await button('Expandir Crédito concedido').click();
    const response = page.waitForResponse(r => r.url().includes('/api/pade/carteira?') && r.url().includes('indicator=280') && r.ok());
    await page.getByRole('option', { name: 'Consignado', exact: true }).click();
    const { production } = await (await response).json();
    assert.equal(production?.indicator, 280);
    assert.ok(production.monthlyReady && production.historyReady);
    await button('Mostrar lojas no mapa').click();
    const rail = page.locator('[data-production-store-status]');
    for (const view of ['Acumulado', 'Mensal']) {
      if (view === 'Mensal') await button(view).click();
      assert.equal(await button(view).getAttribute('aria-pressed'), 'true');
      await rail.waitFor();
      await page.waitForFunction(() => {
        const map = window.__padeMap;
        const stores = map.getSource('region-overlay-lojas')?.serialize().data.features;
        const badges = map.getSource('planner-priority-badges')?.serialize().data.features;
        return stores?.length && stores.length === badges?.length &&
          map.getLayoutProperty('planner-priority-badges-bg', 'visibility') === 'visible';
      });
      const counts = await rail.getByRole('button').evaluateAll(items => items.map(item => Number(item.getAttribute('aria-label').split(': ').at(-1))));
      assert.equal(counts.length, 4);
      assert.equal(counts[0], counts[1] + counts[2] + counts[3]);
      assert.ok(counts[0] > 0);
      console.log('Consignado', production.period, view, counts);
    }
    assert.deepEqual(errors, []);
  } else if (hierarchyOnly) {
    for (const role of ['gerente_area', 'coordenador']) {
      const hierarchy = await getPadeHierarchy(users[role], {});
      const commercial = hierarchy.rows.find((row) => row.entityType === 3);
      const coordination = hierarchy.rows.find((row) => row.entityType === 4 && row.entityKey === commercial?.parentKey);
      assert.ok(coordination && commercial, 'Perfil de teste precisa de coordenação e comercial vinculados.');
      await visitAs(role);
      await page.locator('.programs-hud__program').first().waitFor();
      const modal = page.getByRole('dialog', { name: 'Desempenho da equipe', exact: true });
      const panel = page.getByRole('complementary', { name: 'Desempenho da equipe', exact: true });
      for (const target of [coordination, commercial]) {
        await page.getByRole('button', { name: 'Desempenho da equipe', exact: true }).click();
        await modal.locator('table').waitFor();
        await modal.getByRole('button', { name: 'Mensal', exact: true }).click();
        if (target.entityType === 3) {
          await modal.locator(`tr[data-entity-type="4"][data-entity-key="${coordination.entityKey}"] .pade-hierarchy__expand`).click();
        }
        const row = modal.locator(`tr[data-entity-type="${target.entityType}"][data-entity-key="${target.entityKey}"]`);
        await row.locator('.pade-hierarchy__person-name').click();
        assert.equal(await row.getAttribute('data-focused'), 'true');
        const response = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.pathname.endsWith('/api/pade/equipe') && url.searchParams.get('entityType') === String(target.entityType)
            && url.searchParams.get('entityKey') === String(target.entityKey) && response.ok();
        });
        await row.locator('.pade-hierarchy__metric').first().click();
        const body = await (await response).json();
        await panel.locator('.pade-team__context h3').waitFor(); await waitTeam();
        assert.equal(body.entity.entityType, target.entityType);
        assert.equal(body.entity.entityKey, target.entityKey);
        assert.equal(await panel.locator('.pade-team__context h3').innerText(), target.name || 'Gerente não informado');
        assert.equal(await panel.getByLabel('Mês da equipe').getAttribute('data-select-value'), hierarchy.period);
        assert.equal(await panel.getByRole('button', { name: 'Mensal', exact: true }).getAttribute('aria-pressed'), 'true');
        assert.equal(await panel.locator('.pade-team__result strong').innerText(), percent(body.product.monthly.percentage));
        assert.equal(await page.locator('.pade-hierarchy').count(), 0);
        await page.screenshot({ path: path.join(directory, `hierarquia-${role}-${target.entityType}.png`), animations: 'disabled' });
        await panel.getByRole('button', { name: 'Fechar desempenho da equipe', exact: true }).click();
        await assertHudSelectionCleared();
      }
      console.log(`${role}: clique no círculo abre Index/painel lateral no gerente selecionado, com mês/visão e destaque da linha validados no SQL real.`);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(mapErrors, []);
  } else {
  await visitAs('gerente_area');
  await page.waitForFunction(() => window.__padeMap?.getLayer('region-overlay-agencias-cir'));
  await page.getByRole('button', { name: 'Mostrar agências no mapa', exact: true }).click();
  await page.waitForFunction(() => window.__padeMap.getLayoutProperty('region-overlay-agencias-cir', 'visibility') === 'visible'
    && window.__padeMap.getSource('region-overlay-agencias').serialize().data.features.length > 0);
  await openTeam(); await waitTeam();
  assert.equal(await page.locator('.programs-hud').count(), 0);
  const expected = await getPadeTeam(users.gerente_area, { indicator: '272', period: '2026-09' });
  assert.equal(await page.locator('.pade-team__result strong').innerText(), percent(expected.product.accumulated.percentage));
  assert.equal(await page.locator('.pade-team__row').count(), expected.items.length);
  await page.getByLabel('Indicador da equipe').click();
  await page.getByRole('listbox').waitFor();
  assert.equal(await page.getByRole('option', { name: 'Consignado', exact: true }).count(), 0);
  assert.equal(await page.getByRole('option', { name: 'Vida Viva', exact: true }).count(), 0);
  assert.equal(await page.getByRole('option', { name: 'TPV Cielo', exact: true }).count(), 0);
  await page.screenshot({ path: path.join(directory, 'desktop-indicadores-aberto.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Expandir Crédito concedido', exact: true }).click();
  await page.getByRole('option', { name: 'Consignado', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Indicador da equipe').getAttribute('data-select-value'), '272');
  await page.getByRole('button', { name: /^Expandir Seguros/ }).click();
  await page.getByRole('option', { name: 'Vida Viva', exact: true }).waitFor();
  await page.getByRole('button', { name: /^Expandir Adquirência/ }).click();
  await page.getByRole('option', { name: 'TPV Cielo', exact: true }).waitFor();
  await page.getByRole('option', { name: 'Subadquirência TDS', exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, 'desktop-indicadores-expandidos.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await chooseSelectValue(page, page.getByLabel('Nível de comparação da equipe'), 'commercial'); await waitTeam();
  assert.ok(await page.locator('.pade-team__row').count() > expected.items.length);
  await chooseSelectValue(page, page.getByLabel('Filtrar equipe por Gerente Comercial III'), String(expected.items[0].entityKey)); await waitTeam();
  await chooseSelectValue(page, page.getByLabel('Ordenar equipe'), 'near');
  const chosenName = await page.locator('.pade-team__row-head strong').first().innerText();
  await page.getByLabel('Buscar integrante da equipe').fill(chosenName);
  assert.equal(await page.locator('.pade-team__row').count(), 1);
  await page.locator('.pade-team__row').first().click(); await waitTeam();
  await page.getByRole('region', { name: 'Carteira atual' }).waitFor();
  await page.locator('.pade-team__agency-head').first().waitFor();
  await chooseSelectValue(page, page.getByLabel('Indicador da equipe'), '280'); await waitTeam();
  await page.getByRole('button', { name: 'Acumulado', exact: true }).click();
  await chooseSelectValue(page, page.getByLabel('Mês da equipe'), '2026-08'); await waitTeam();
  await page.screenshot({ path: path.join(directory, 'desktop-equipe.png') });

  await page.waitForFunction(() => window.__padeMap?.getLayer('region-overlay-lojas-cir'), { timeout: 45000 });
  const originalVisibility = await page.evaluate(() => {
    const map = window.__padeMap;
    const names = ['region-overlay-lojas-cir', 'region-overlay-agencias-cir', 'structure-people-circles'];
    return Object.fromEntries(names.filter((id) => map.getLayer(id)).map((id) => [id, map.getLayoutProperty(id, 'visibility') ?? 'visible']));
  });
  const originalAgencies = await page.evaluate(() => window.__padeMap.getSource('region-overlay-agencias').serialize().data);
  const originalMarkerColors = await page.evaluate(() => ['region-overlay-lojas-cir', 'region-overlay-agencias-cir']
    .map((id) => window.__padeMap.getPaintProperty(id, 'circle-color')));
  const portfolioResponse = page.waitForResponse((response) => response.url().includes('/api/pade/carteira') && response.ok());
  await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
  const locatedPortfolio = await (await portfolioResponse).json();
  assert.equal(await page.getByPlaceholder('Estado, município, agência ou loja...').isVisible(), true);
  for (const name of ['Mostrar agências no mapa', 'Mostrar Equipe Comercial', 'Mostrar lojas no mapa']) {
    assert.equal(await page.getByRole('button', { name, exact: true }).isVisible(), true);
  }
  const expectedStores = locatedPortfolio.agencies.flatMap((agency) => agency.stores).filter((store) => store.coordinates).map((store) => store.id).sort();
  const expectedAgencies = locatedPortfolio.agencies.filter((agency) => agency.coordinates).map((agency) => agency.id).sort();
  await page.waitForFunction(() => window.__padeMap.isSourceLoaded('region-overlay-lojas')
    && window.__padeMap.getSource('region-overlay-lojas').serialize().data.features.length > 0);
  assert.equal(await page.evaluate(() => window.__padeMap.getLayoutProperty('region-overlay-lojas-cir', 'visibility')), 'visible');
  assert.deepEqual(await page.evaluate(() => window.__padeMap.getStyle().layers.filter((layer) => layer.id.startsWith('pade-')).map((layer) => layer.id)), []);
  assert.deepEqual(await page.evaluate(() => Object.keys(window.__padeMap.getStyle().sources).filter((id) => id.startsWith('pade-'))), []);
  assert.deepEqual(await page.evaluate(() => window.__padeMap.getSource('region-overlay-lojas').serialize().data.features.map((feature) => feature.properties.chave_loja).sort()), expectedStores);
  assert.deepEqual(await page.evaluate(() => window.__padeMap.getSource('region-overlay-agencias').serialize().data.features.map((feature) => feature.properties.cod_ag).sort()), expectedAgencies);
  assert.deepEqual(await page.evaluate(() => ['region-overlay-lojas-cir', 'region-overlay-agencias-cir']
    .map((id) => window.__padeMap.getPaintProperty(id, 'circle-color'))), originalMarkerColors);
  assert.equal(await page.locator('.pade-team__error').count(), 0);
  const place = await clickPortfolioStore();
  await assertStoreCard(place.id);
  await page.locator('.pade-team__store.pade-team__place--selected').waitFor();
  await page.waitForFunction((id) => window.__padeMap.getSource('selected-overlay-loja').serialize().data.features
    .some((feature) => feature.properties.chave_loja === id), place.id);
  await page.getByRole('button', { name: `Localizar loja ${place.id}`, exact: true }).click();
  await page.screenshot({ path: path.join(directory, 'desktop-carteira-mapa.png') });
  await checkPortfolioAccounts(page, directory, false, 'ga-desktop');

  await page.getByRole('button', { name: 'Minimizar desempenho da equipe' }).click();
  await page.getByRole('button', { name: 'Reabrir desempenho da equipe' }).click();
  await page.getByRole('button', { name: 'Fechar desempenho da equipe' }).click();
  await assertHudSelectionCleared();
  assert.equal(await page.getByLabel('Mês de referência do desempenho').getAttribute('data-select-value'), '2026-08');
  assert.equal(await page.getByRole('button', { name: 'Acumulado', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => Boolean(window.__padeMap.getSource('pade-portfolio'))), false);
  for (const [id, visibility] of Object.entries(originalVisibility)) assert.equal(await page.evaluate((id) => window.__padeMap.getLayoutProperty(id, 'visibility') ?? 'visible', id), visibility);
  assert.deepEqual(await page.evaluate(() => window.__padeMap.getSource('region-overlay-agencias').serialize().data), originalAgencies);
  assert.equal(await page.evaluate(() => window.__padeMap.getSource('selected-overlay-loja').serialize().data.features.length), 0);

  if (!desktopOnly) {
  await page.setViewportSize({ width: 375, height: 812 });
  await visitAs('coordenador'); await openTeam(); await waitTeam();
  assert.equal(await page.getByLabel('Nível de comparação da equipe').count(), 0);
  await page.screenshot({ path: path.join(directory, 'mobile-equipe.png') });
  await page.getByLabel('Ordenar equipe').click();
  await page.getByRole('listbox').waitFor();
  await page.screenshot({ path: path.join(directory, 'mobile-ordenacao-aberta.png'), animations: 'disabled' });
  const menuBounds = await page.getByRole('listbox').boundingBox();
  assert.ok(menuBounds.x >= 0 && menuBounds.x + menuBounds.width <= 375);
  await page.keyboard.press('Escape');
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    assert.ok(await page.locator('.pade-team').evaluate((node) => node.scrollWidth <= node.clientWidth));
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('.pade-team__row').first().click(); await waitTeam();
  await page.locator('.pade-team__agency-head').first().waitFor();
  await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
  await page.getByRole('button', { name: 'Reabrir desempenho da equipe' }).waitFor();
  await page.getByRole('button', { name: 'Reabrir desempenho da equipe' }).click();
  await checkPortfolioAccounts(page, directory, false, 'coordenador-mobile');
  await page.getByRole('button', { name: 'Voltar ao nível anterior' }).click(); await waitTeam();
  assert.equal(await page.evaluate(() => window.__padeMap?.getLayoutProperty('region-overlay-lojas-cir', 'visibility')), 'none');

  await page.route('**/api/pade/equipe*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'Falha temporária da equipe.' }) }));
  await chooseSelectValue(page, page.getByLabel('Mês da equipe'), '2026-07');
  await page.getByRole('alert').filter({ hasText: 'Falha temporária' }).waitFor();
  assert.equal(await page.locator('.pade-team__row').count(), 0);
  await page.unroute('**/api/pade/equipe*');
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click(); await waitTeam();
  await page.locator('.pade-team__row').first().waitFor();

  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await visitAs('supervisor');
  assert.equal(await page.getByRole('button', { name: 'Acumulado', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
  assert.equal(await page.getByRole('button', { name: 'Ver equipe', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Meu desempenho', exact: true }).click();
  await page.getByRole('complementary', { name: 'Meu desempenho', exact: true }).waitFor();
  await page.getByLabel('Meu indicador').waitFor();
  await page.getByRole('region', { name: 'Minha carteira', exact: true }).waitFor();
  await waitTeam();
  await page.locator('.pade-team__agency-head').first().waitFor();
  await page.locator('.pade-team__summary').waitFor();
  assert.equal(await page.locator('.pade-team__list').count(), 0);
  await page.screenshot({ path: path.join(directory, 'desktop-meu-desempenho.png') });
  await checkPortfolioAccounts(page, directory, true, 'supervisor-desktop');
  await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.pade-team__locate button')?.disabled && !window.__padeMap.isMoving());
  const personalStore = await clickPortfolioStore();
  const storeCard = await assertStoreCard(personalStore.id);
  await storeCard.getByRole('button', { name: 'Abrir histórico mensal da produção da loja' }).click();
  await page.getByRole('region', { name: 'Histórico mensal da loja', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Voltar para o resumo', exact: true }).click();
  await page.screenshot({ path: path.join(directory, 'desktop-meu-desempenho-loja.png') });
  await page.getByRole('button', { name: 'Fechar informações da loja', exact: true }).click();
  await storeCard.waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.__padeMap.getSource('selected-overlay-loja').serialize().data.features.length === 0);
  assert.equal(await page.getByRole('region', { name: 'Minha carteira', exact: true }).isVisible(), true);
  // Localizar pela lista deve reabrir o mesmo card, inclusive em telas menores.
  await page.getByRole('button', { name: `Localizar loja ${personalStore.id}`, exact: true }).click();
  await assertStoreCard(personalStore.id);
  await page.getByRole('button', { name: 'Fechar informações da loja', exact: true }).click();
  if (!desktopOnly) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: `Localizar loja ${personalStore.id}`, exact: true }).click();
  await page.getByRole('button', { name: 'Reabrir meu desempenho', exact: true }).waitFor();
  await assertStoreCard(personalStore.id);
  await page.screenshot({ path: path.join(directory, 'mobile-meu-desempenho-loja.png') });
  await page.getByRole('button', { name: 'Fechar informações da loja', exact: true }).click();
  await page.getByRole('button', { name: 'Reabrir meu desempenho', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Fechar meu desempenho', exact: true }).click();
  await assertHudSelectionCleared();
  assert.equal(await page.getByRole('region', { name: /^Produção da loja / }).count(), 0);
  const before = teamRequests;
  await visitAs('admin');
  await page.getByText('Administrador', { exact: true }).first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('.programs-hud').count(), 0);
  assert.equal(teamRequests, before);
  assert.deepEqual(errors, []);
  assert.deepEqual(mapErrors, []);
  console.log(desktopOnly ? 'UI desktop OK: carteira, gráfico de Contas com linha comparativa, seleção de mês/ano, erro/retry, mapa, indicadores e visão padrão. Nenhum teste de celular executado.' : 'UI equipe OK: desktop e mobile.');
  console.log('Capturas: ' + directory);
  }
} catch (error) {
  if (page) { await page.screenshot({ path: path.join(directory, 'failure.png') }); console.error((await page.locator('body').innerText()).slice(-3500)); }
  throw error;
} finally {
  tokens.forEach(destroySession); await browser?.close(); await vite?.close();
  if (backend) await new Promise((resolve, reject) => backend.close((error) => error ? reject(error) : resolve()));
  await pool.close(); await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
