// Isolated HTTP fixtures with the real panel, MapComponent and WebGL hit testing.
// Arguments: optional Playwright module path and Chromium executable.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.pade-territories-ui.local');
await mkdir(directory, { recursive: true });
await mkdir('tmp', { recursive: true });
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.tsx');
const metric = (target, delivered) => ({ target, delivered, percentage: target > 0 ? delivered / target * 100 : null, gap: delivered - target, status: target > 0 ? 'ok' : 'no_target' });
const entity = (key, type = 3) => ({ entityType: type, entityKey: key, name: `Gerente ${key}`, label: `SUPERVISÃO ${key}`, roleLabel: 'Gerente Comercial' });
const product = (key, indicator = 272) => ({ indicator, label: indicator === 272 ? 'Crédito concedido' : 'Abertura de Contas', unit: 'currency_millions', positionIndicator: false,
  monthly: key === 1 ? metric(100, 40) : key === 2 ? metric(200, 240) : metric(0, 0), accumulated: metric(1000, 900) });
const items = [1, 2, 3, 4].map((key) => ({ ...entity(key), product: product(key) }));
const geography = {
  period: 202610, available: true, generatedAt: '2026-11-22T12:00:00Z', missingGeometryCodes: [], options: { gerencias: [], coordenacoes: [] },
  summary: { managerCount: 3, municipalityCount: 3, storeCount: 3, agencyCount: 3, unmappedStoreCount: 0 },
  items: [1, 2, 3, 99].map((key) => ({ chaveSupervisao: key, nome: `SUPERVISÃO ${key}`, gerenteComercial: `Gerente ${key}`, color: '#2563eb', municipalityCount: 1, storeCount: 1, agencyCount: 1, unmappedStoreCount: 0, municipalityCodes: [] })),
  areas: { type: 'FeatureCollection', features: [1, 2, 3, 99].map((key, i) => ({ type: 'Feature', id: key, properties: { chave_supervisao: key, compare_color: '#2563eb' },
    geometry: { type: 'Polygon', coordinates: [[[-49 + i, -24], [-48 + i, -24], [-48 + i, -23], [-49 + i, -23], [-49 + i, -24]]] } })) },
  sharedMunicipalities: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { municipalityCode: '3550308', managerKeys: [1, 2] },
    geometry: { type: 'Polygon', coordinates: [[[-48.3, -23.9], [-48, -23.9], [-48, -23.1], [-48.3, -23.1], [-48.3, -23.9]]] } }] },
  storePoints: { type: 'FeatureCollection', features: [] }, agencyPoints: { type: 'FeatureCollection', features: [] },
};
let vite; let browser;
try {
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import mapboxgl from 'mapbox-gl'; import 'mapbox-gl/dist/mapbox-gl.css'; import '../src/index.css';
    import PadeTeamPanel from '../src/components/navigator/PadeTeamPanel';
    import MapComponent from '../src/components/MapComponent';
    import { AuthProvider } from '../src/context/AuthContext';
    import { TooltipProvider } from '../src/components/ui/tooltip';
    const role = new URLSearchParams(location.search).get('role') || 'gerente_area';
    const user = { role, funcional: '123', nome: 'Teste', email: null, isAdmin: false, scope: null };
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        super({ ...options, localFontFamily: 'Arial',
          transformRequest: (url, type) => {
            const request = options.transformRequest?.(url, type) ?? { url };
            if (request.url.includes('brazil-states.geojson')) return { ...request, url: location.origin + '/__pade-fixtures/states.geojson' };
            if (request.url.startsWith('https://api.mapbox.com/v4/') && new URL(request.url).pathname.endsWith('.json')) return { ...request, url: location.origin + '/__pade-fixtures/streets.json' };
            return request;
          },
          style: { version: 8, glyphs: location.origin + '/glyphs/{fontstack}/{range}.pbf', sources: {}, layers: [{id:'background',type:'background',paint:{'background-color':'#eef2f6'}}] } });
        window.testMap = this; this.on('error', e => window.mapErrors.push(e.error.message));
      }
    };
    function App() {
      const [selection, setSelection] = React.useState({ indicator: 272, view: 'monthly' });
      const [state, setState] = React.useState(null); const [portfolio, setPortfolio] = React.useState(null);
      const [focus, setFocus] = React.useState(null); const [shared, setShared] = React.useState(null); const [error, setError] = React.useState(null);
      const [expanded, setExpanded] = React.useState(true);
      const onSelect = React.useCallback(key => setFocus(old => old?.key === key ? null : { key, tick: Date.now() }), []);
      const onMapChange = React.useCallback(next => {
        setState(next); setFocus(old => old && next?.selectedKeys.includes(old.key) ? old : null);
        setShared(old => old && old.managerKeys.filter(key => next?.selectedKeys.includes(key)).length > 1 ? old : null);
      }, []);
      return <main style={{position:'relative',height:'100dvh'}}>
        <MapComponent mapMarkers={[]} territoryState={state} territoryFocus={focus} territoryPanelActive={state !== null}
          onTerritorySelect={onSelect} onTerritorySharedSelect={setShared} onTerritoryMapError={setError} leftManagementPanelExpanded={expanded}
          padePortfolioState={portfolio} navigatorOverlays={<PadeTeamPanel user={user} selection={selection} onSelectionChange={setSelection} onClose={() => {}} onExpandedChange={setExpanded}
          mapState={portfolio} onMapChange={setPortfolio} onTerritoryMapChange={onMapChange} territoryState={state} territoryFocus={focus} territoryShared={shared} onTerritorySelect={onSelect} territoryMapError={error} />
          } />
      </main>;
    }
    window.mapErrors = [];
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><TooltipProvider><AuthProvider><App /></AuthProvider></TooltipProvider></QueryClientProvider>);
  `);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') },
    plugins: [{ name: 'pade-map-fixtures', configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/__pade-fixtures/')) return next();
        if (req.url.endsWith('.pbf')) { res.setHeader('Content-Type', 'application/x-protobuf'); return res.end(Buffer.alloc(0)); }
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify(req.url.endsWith('streets.json') ? {
          tilejson: '2.2.0', minzoom: 0, maxzoom: 22, tiles: ['http://' + req.headers.host + '/__pade-fixtures/{z}/{x}/{y}.pbf'], vector_layers: [{ id: 'place_label', fields: {} }],
        } : { type: 'FeatureCollection', features: [] }));
      });
    } }],
  });
  await vite.listen();
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(15000);
  const errors = []; const requests = []; let failTerritories = false;
  page.on('pageerror', (error) => errors.push(error.message));
  await page.context().route('https://**', (route) => {
    const url = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': '*' };
    if (url.pathname.endsWith('/brazil-states.geojson')) return route.fulfill({ headers, json: { type: 'FeatureCollection', features: [] } });
    if (url.hostname === 'api.mapbox.com' && url.pathname.endsWith('.json')) return route.fulfill({ headers, json: {
      tilejson: '2.2.0', minzoom: 0, maxzoom: 22, tiles: ['https://tiles.fixture.test/{z}/{x}/{y}.pbf'], vector_layers: [{ id: 'place_label', fields: {} }],
    } });
    if (url.hostname === 'tiles.fixture.test') return route.fulfill({ headers, contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
    if (url.hostname === 'events.mapbox.com') return route.fulfill({ status: 204 });
    return route.abort();
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url()); requests.push(url);
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { user: { role: new URL(page.url()).searchParams.get('role') || 'gerente_area', funcional: '123', nome: 'Teste', email: null, isAdmin: false, scope: null } } });
    if (url.pathname.includes('territorios-atuacao')) return route.fulfill({ status: failTerritories ? 500 : 200, json: failTerritories ? { message: 'Falha de teste nos territórios' } : geography });
    if (url.pathname.includes('/equipe')) {
      const type = Number(url.searchParams.get('entityType') || 5); const key = Number(url.searchParams.get('entityKey') || 10);
      const indicator = Number(url.searchParams.get('indicator')); const period = url.searchParams.get('period') || '2026-11';
      return route.fulfill({ json: { period, availablePeriods: ['2026-11', '2026-10'], entity: entity(key, type), product: product(key, indicator),
        items: type === 3 ? [] : items.map(item => ({ ...item, product: product(item.entityKey, indicator) })), coordinations: [], indicators: [{ indicator: 272, label: 'Crédito concedido' }, { indicator: 270, label: 'Abertura de Contas' }],
        coverage: { monthly: { total: 4, evaluable: 2, achieved: 1, unavailable: 2 }, accumulated: { total: 4, evaluable: 4, achieved: 0, unavailable: 0 } }, paceApplicable: false } });
    }
    return route.fulfill({ json: { generatedAt: 'fixture', basis: 'current', agencies: [], points: [], items: [], summary: { agencyCount: 0, storeCount: 0, unmappedAgencyCount: 0, unmappedStoreCount: 0 } } });
  });
  const root = `http://127.0.0.1:${vite.httpServer.address().port}/.pade-territories-ui.local/index.html`;
  const open = () => page.getByRole('button', { name: 'Desempenho por território', exact: true }).click();
  const card = page.getByRole('region', { name: 'Desempenho por território', exact: true });
  const waitColor = (color) => page.waitForFunction(color => {
    const m = window.testMap;
    return m?.getSource('territory-areas')?.serialize().data.features[0]?.properties.compare_color === color
      && !m.isMoving() && m.isSourceLoaded('territory-areas')
      && m.queryRenderedFeatures({ layers: ['territory-fill'] }).some(feature => feature.properties.chave_supervisao === 1 && feature.properties.compare_color === color);
  }, color);
  const waitKeys = (keys) => page.waitForFunction(keys => {
    const m = window.testMap;
    const actual = m?.getSource('territory-areas')?.serialize().data.features.map(feature => feature.properties.chave_supervisao).sort((a, b) => a - b);
    return actual && JSON.stringify(actual) === JSON.stringify(keys) && !m.isMoving() && m.isSourceLoaded('territory-areas');
  }, keys);
  await page.goto(root);
  const resetView = page.getByRole('button', { name: 'Reiniciar o mapa para vista 2D de cima, sem rotação' });
  await resetView.waitFor();
  await open(); await waitColor('#dc2626');
  const teamPanel = page.getByRole('complementary', { name: 'Desempenho da equipe', exact: true });
  const waitRegion = (key) => page.waitForFunction(key => document.querySelector('.pade-team__context h3')?.textContent === `SUPERVISÃO ${key}`
    && document.querySelector('.pade-team__body')?.getAttribute('aria-busy') === 'false', key);
  const waitRoot = () => page.waitForFunction(() => document.querySelector('.pade-team__context h3')?.textContent === 'Gerente 10'
    && document.querySelector('.pade-team__body')?.getAttribute('aria-busy') === 'false');
  assert.equal(await resetView.count(), 0);
  assert.equal(await page.getByRole('button', { name: /malha de municípios no mapa/ }).count(), 0);
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-areas').serialize().data.features.length), 3, 'excludes unrelated key 99');
  assert.match(await card.innerText(), /1 região\(ões\) sem geometria/);
  await card.getByRole('button', { name: /Abaixo de 50%/ }).click(); await waitKeys([1]);
  assert.equal(await card.locator('.pade-territories__rows button').count(), 1);
  assert.equal(await card.locator('.pade-territories__rows strong').innerText(), 'SUPERVISÃO 1');
  assert.match(await card.innerText(), /Exibindo 1 de 4 regiões/);
  await card.getByRole('button', { name: /120% ou mais/ }).click(); await waitKeys([1, 2]);
  assert.equal(await card.locator('.pade-territories__rows button').count(), 2);
  await card.getByRole('button', { name: 'Limpar filtro' }).click(); await waitKeys([1, 2, 3]);
  await card.getByRole('button', { name: /50 a <80%/ }).click(); await waitKeys([]);
  await card.getByText('Nenhuma região nas faixas selecionadas.', { exact: true }).waitFor();
  await card.getByRole('button', { name: 'Limpar filtro' }).click(); await waitKeys([1, 2, 3]);
  await card.getByRole('button', { name: /Sem dados válidos ou sem meta/ }).click(); await waitKeys([3]);
  assert.equal(await card.locator('.pade-territories__rows button').count(), 2, 'unmapped regions stay in the filtered list');
  await card.getByRole('button', { name: 'Limpar filtro' }).click(); await waitKeys([1, 2, 3]);
  await card.getByRole('button', { name: 'Meta', exact: true }).click(); await waitColor('#60a5fa');
  await card.getByRole('button', { name: 'Filtrar faixa 3 de meta', exact: true }).click(); await waitKeys([1]);
  await card.getByRole('button', { name: 'Realizado', exact: true }).click(); await waitColor('#dbeafe');
  assert.equal(await card.getByRole('button', { name: 'Limpar filtro' }).count(), 0, 'metric changes clear the active filter');
  await card.getByRole('button', { name: 'Filtrar faixa 1 de realizado', exact: true }).click(); await waitKeys([1, 3]);
  assert.equal(await card.locator('.pade-territories__rows button').count(), 3);
  await card.getByRole('button', { name: 'Filtrar faixa 5 de realizado', exact: true }).click(); await waitKeys([1, 2, 3]);
  await card.getByRole('button', { name: 'Limpar filtro' }).click();
  await card.getByRole('button', { name: 'Atingimento', exact: true }).click(); await waitColor('#dc2626');
  // Click a rendered polygon and check shared ownership and the selected manager's values.
  await page.waitForFunction(() => !window.testMap.isMoving());
  const point = await page.evaluate(() => { const m = window.testMap; const p = m.project([-48.15, -23.5]); const rect = m.getCanvas().getBoundingClientRect(); return { x: rect.x + p.x, y: rect.y + p.y }; });
  await page.mouse.click(point.x, point.y);
  await waitRegion(1);
  assert.match(await teamPanel.locator('.pade-team__summary').innerText(), /40%/);
  assert.equal(await card.getByRole('region', { name: 'Resultado do território selecionado' }).count(), 0);
  assert.equal(await card.getByRole('button', { name: 'Atingimento', exact: true }).getAttribute('aria-pressed'), 'true');
  await waitKeys([1, 2, 3]);
  assert.match(await card.innerText(), /Município compartilhado/);
  await card.locator('.pade-territories__shared').getByRole('button', { name: /SUPERVISÃO 2.*Gerente 2/ }).click();
  await waitRegion(2);
  assert.match(await teamPanel.locator('.pade-team__summary').innerText(), /120%/);
  await waitKeys([1, 2, 3]);
  await card.getByRole('button', { name: /Abaixo de 50%/ }).click(); await waitKeys([1]);
  await waitRoot();
  await card.getByRole('button', { name: 'Limpar filtro' }).click(); await waitKeys([1, 2, 3]);
  await page.getByRole('button', { name: 'Acumulado', exact: true }).click(); await waitColor('#eab308');
  await card.locator('.pade-territories__regions summary').click();
  await card.locator('.pade-territories__rows').getByRole('button', { name: /SUPERVISÃO 2.*Gerente 2/ }).click();
  await waitRegion(2);
  assert.match(await teamPanel.locator('.pade-team__summary').innerText(), /90%/);
  await waitKeys([1, 2, 3]);
  // Scrolling the legend cannot hide its title/close button or create a second surface above it.
  await card.locator('.pade-territories__body').evaluate(node => { node.scrollTop = node.scrollHeight; });
  const legendBox = await card.boundingBox();
  const headingBox = await card.locator('.pade-territories__heading').boundingBox();
  const controlsBox = await page.locator('[data-map-top-controls]').boundingBox();
  assert.ok(headingBox.y >= legendBox.y && headingBox.y + headingBox.height < legendBox.y + legendBox.height);
  assert.ok(controlsBox.y + controlsBox.height + 12 <= legendBox.y, 'map controls stay above the card');
  assert.ok(1440 - (controlsBox.x + controlsBox.width) <= 20, 'map controls stay in the right corner');
  assert.equal(await card.evaluate(node => getComputedStyle(node).overflowY), 'hidden');
  await card.locator('.pade-territories__body').evaluate(node => { node.scrollTop = 0; });
  await page.screenshot({ path: 'tmp/pade-territories-desktop.png' });
  await card.getByRole('button', { name: 'Fechar desempenho por território' }).click();
  await resetView.waitFor();
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-fill', 'visibility') === 'none');
  await page.getByRole('button', { name: 'Minha equipe', exact: true }).click(); await waitRoot();
  // A manager selected in the team sees only that manager's geography.
  await page.locator('.pade-team__row').first().click(); await open();
  await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.length === 1);
  await card.getByRole('button', { name: 'Fechar desempenho por território' }).click();
  await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
  assert.equal(await card.count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(root + '?role=coordenador'); await open(); await waitColor('#dc2626');
  await page.getByRole('button', { name: 'Reabrir desempenho da equipe' }).waitFor();
  const box = await card.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= 390);
  await card.getByRole('button', { name: 'Realizado', exact: true }).click(); await waitColor('#dbeafe');
  await card.getByRole('button', { name: 'Filtrar faixa 5 de realizado', exact: true }).click(); await waitKeys([2]);
  assert.equal(await card.locator('.pade-territories__rows strong').innerText(), 'SUPERVISÃO 2');
  const visibleCenter = await page.evaluate(() => window.testMap.project([-47.5, -23.5]).y);
  assert.ok(visibleCenter < (await card.boundingBox()).y, 'filtered territory stays above the mobile card');
  await page.screenshot({ path: 'tmp/pade-territories-mobile.png' });
  await card.locator('.pade-territories__rows').getByRole('button', { name: /SUPERVISÃO 2.*Gerente 2/ }).click();
  await waitRegion(2);
  await teamPanel.waitFor();
  assert.match(await teamPanel.locator('.pade-team__summary').innerText(), /120%/);
  const summaryBox = await teamPanel.locator('.pade-team__summary').boundingBox();
  assert.ok(summaryBox.y + summaryBox.height < (await card.boundingBox()).y, 'mobile legend does not cover the selected result');
  await waitKeys([2]);
  await page.screenshot({ path: 'tmp/pade-territories-mobile-selection.png' });
  await card.getByRole('button', { name: 'Ver mapa e filtros', exact: true }).click();
  assert.equal(await card.getByRole('button', { name: 'Limpar filtro' }).count(), 1, 'region selection preserves the map filters');
  await page.getByRole('button', { name: 'Reabrir desempenho da equipe' }).click();
  await waitRegion(2);
  await card.getByRole('button', { name: 'Ver mapa e filtros', exact: true }).click();
  assert.equal(await card.getByRole('button', { name: 'Realizado', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.ok(requests.some(url => url.pathname.includes('/equipe') && url.searchParams.get('level') === 'commercial'));
  // Reflow the same active map, including tablet/short-screen widths. No reload may be needed to refit.
  for (const [width, height] of [[1440, 1000], [1024, 768], [800, 600], [569, 900], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => window.testMap.getContainer().clientWidth === window.innerWidth && !window.testMap.isMoving());
    await page.waitForFunction(() => {
      const map = window.testMap; const card = document.querySelector('.pade-territories').getBoundingClientRect();
      const controls = document.querySelector('[data-map-top-controls]').getBoundingClientRect();
      const point = map.project([-47.5, -23.5]);
      const corners = [[-48, -24], [-47, -24], [-47, -23], [-48, -23]].map(coordinate => map.project(coordinate));
      return controls.right >= window.innerWidth - 20 && controls.bottom + 10 <= card.top
        && point.x >= 0 && point.x <= window.innerWidth && point.y >= 65
        && (point.x < card.left || point.y < card.top)
        && corners.every(corner => corner.x >= 4 && corner.x <= window.innerWidth - 4
          && corner.y >= 60 && corner.y <= window.innerHeight - 4
          && (corner.x < card.left - 4 || corner.y < card.top - 4));
    });
    const actualCard = await card.boundingBox();
    assert.ok(actualCard.x >= 0 && actualCard.x + actualCard.width <= width);
    assert.deepEqual(await page.evaluate(() => window.testMap.getPadding()), { top: 0, bottom: 0, left: 0, right: 0 }, 'camera padding is temporary');
    await page.screenshot({ path: `tmp/pade-territories-layout-${width}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Error clears geometry; retry restores it. Supervisors never get the entry point.
  failTerritories = true; await page.goto(root); await open();
  await card.getByRole('alert').waitFor();
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-areas')?.serialize().data.features.length ?? 0), 0);
  failTerritories = false; await card.getByRole('button', { name: 'Tentar novamente', exact: true }).click(); await waitColor('#dc2626');
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.goto(root + '?role=supervisor');
  await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Desempenho por território', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: responsive layout at 1440/1024/800/569/390/320px, corner controls, visible territories after resize, temporary camera padding, filters and region selection.');
} finally {
  await browser?.close(); await vite?.close();
  await Promise.all([unlink(html).catch(() => {}), unlink(app).catch(() => {})]);
}
