// Real territory panel and map layers with isolated HTTP fixtures.
// Optional arguments: Playwright module path, Chromium executable.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.territory-ui.local');
await mkdir(directory, { recursive: true });
await mkdir('tmp', { recursive: true });
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.tsx');
const fc = (features = []) => ({ type: 'FeatureCollection', features });
const point = (manager, id, lng, lat, codAg = id) => ({ type: 'Feature', properties: { chave_supervisao: manager, id, nome: `Ponto ${id}`, codAg,
  gerenteComercial: ['Leomiro Prachedes de Macedo', 'Jamerson de Sousa Figueira', 'Gerente sem coordenadas'][manager - 1],
  descSupervisao: ['BARREIRAS-CENTRO', 'BALSAS - MA', 'SEM COORDENADAS'][manager - 1] }, geometry: { type: 'Point', coordinates: [lng, lat] } });
const geography = {
  period: 202610, available: true, generatedAt: '2026-11-30T12:00:00Z', missingGeometryCodes: [],
  options: {
    gerencias: [1, 2, 3].map(key => ({ chave: key * 10, descricao: ['NORDESTE 1', 'NORDESTE 2', 'SUL'][key - 1] })),
    coordenacoes: [1, 2, 3].map(key => ({ chave: key * 100 + 1, chaveGerenciaArea: key * 10, descricao: ['COMERCIAL NORDESTE 1', 'COMERCIAL NORDESTE 2', 'COMERCIAL SUL'][key - 1] })),
  },
  summary: { managerCount: 3, municipalityCount: 3, storeCount: 5, agencyCount: 3, unmappedStoreCount: 0 },
  items: [1, 2, 3].map((key) => ({ chaveSupervisao: key, nome: ['BARREIRAS-CENTRO', 'BALSAS - MA', 'SEM COORDENADAS'][key - 1],
    gerenteComercial: ['Leomiro Prachedes de Macedo', 'Jamerson de Sousa Figueira', 'Gerente sem coordenadas'][key - 1],
    color: ['#ea580c', '#ca8a04', '#2563eb'][key - 1], municipalityCount: 1, storeCount: key === 1 ? 3 : key === 2 ? 2 : 1, agencyCount: 1, unmappedStoreCount: 0, municipalityCodes: [],
    storeRadius: key === 3 ? { averageKm: null, maximumKm: null, minimumKm: null, calculatedStoreCount: 0 }
      : { averageKm: key === 1 ? 276.6 : 100, maximumKm: key === 1 ? 1279.1 : 150, minimumKm: key === 1 ? 0.2 : 50, calculatedStoreCount: key === 1 ? 2 : 1 },
  })),
  areas: fc([1, 2, 3].map((key, i) => ({ type: 'Feature', id: key, properties: { chave_supervisao: key, compare_color: '#2563eb' },
    geometry: { type: 'Polygon', coordinates: [[[-49 + i, -24], [-48 + i, -24], [-48 + i, -23], [-49 + i, -23], [-49 + i, -24]]] } }))),
  sharedMunicipalities: fc(),
  storePoints: fc([point(1, '11', -48.7, -23.7, '101'), point(1, '12', -48.6, -23.6, '101'), point(2, '12', -48.6, -23.6, '101'), point(2, '13', -47.5, -23.5, '102')]),
  agencyPoints: fc([point(1, '101', -48.8, -23.8), point(2, '102', -47.8, -23.8)]),
};
const simulation = {
  period: 202610, productionPeriods: [202609, 202610], available: true, productionAvailable: true,
  managers: geography.items.map((item, i) => ({ key: item.chaveSupervisao, name: item.nome, person: item.gerenteComercial,
    seatAgencyId: String(100 + item.chaveSupervisao), seatAgencyName: `Agência ${item.chaveSupervisao}`,
    seat: i === 0 ? [-47.5, -23.5] : i === 1 ? [-48.7, -23.7] : null })),
  agencies: [1, 2].map((key, i) => ({ id: String(100 + key), name: `Agência ${key}`, owner: key, locked: false,
    position: [-48.8 + i, -23.8], stores: (key === 1 ? ['11', '12'] : ['13']).map(id => {
      const point = geography.storePoints.features.find(point => point.properties.id === id);
      return { id, name: `Loja ${id}`, agencyId: String(100 + key), municipalityCode: String(key), position: point.geometry.coordinates,
        credit: 23800000, business: 12314.75, accounting: 134873, months: 2, breakEven: 1 };
    }) })),
  municipalities: fc(geography.areas.features.map((feature, i) => ({ ...feature, properties: { municipalityCode: String(i + 1) } }))),
};
function filterGeography(url) {
  const ga = (url.searchParams.get('chaveGerenciaArea') || '').split(',').filter(Boolean).map(Number);
  const coord = (url.searchParams.get('chaveCoordenacao') || '').split(',').filter(Boolean).map(Number);
  const items = geography.items.filter(item => (!ga.length || ga.includes(item.chaveSupervisao * 10))
    && (!coord.length || coord.includes(item.chaveSupervisao * 100 + 1)));
  const keys = items.map(item => item.chaveSupervisao);
  const stores = new Set(keys.flatMap(key => key === 1 ? ['11', '12', '14'] : key === 2 ? ['12', '13'] : ['15']));
  const filter = collection => fc(collection.features.filter(feature => keys.includes(feature.properties.chave_supervisao)));
  return { ...geography, items,
    summary: { ...geography.summary, managerCount: items.length, municipalityCount: items.length, storeCount: stores.size, agencyCount: items.length },
    areas: filter(geography.areas), storePoints: filter(geography.storePoints), agencyPoints: filter(geography.agencyPoints),
  };
}
let vite; let browser;
try {
  await (async () => {
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import mapboxgl from 'mapbox-gl'; import 'mapbox-gl/dist/mapbox-gl.css'; import '../src/index.css';
    import CompararAreasPanel from '../src/components/navigator/CompararAreasPanel';
    import MapComponent from '../src/components/MapComponent';
    import { AuthProvider } from '../src/context/AuthContext'; import { TooltipProvider } from '../src/components/ui/tooltip';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        const comparison = options.container?.hasAttribute?.('data-simulation-comparison-map');
        const coordinateReview = options.container?.hasAttribute?.('data-coordinate-review-map');
        super({ ...options, localFontFamily: 'Arial',
          transformRequest: (url, type) => {
            const request = options.transformRequest?.(url, type) ?? { url };
            if (request.url.includes('brazil-states.geojson')) return { ...request, url: location.origin + '/__territory-fixtures/states.geojson' };
            if (!comparison && ${process.argv[4] !== 'live-main'} && request.url.startsWith('https://api.mapbox.com/v4/') && new URL(request.url).pathname.endsWith('.json')) return { ...request, url: location.origin + '/__territory-fixtures/streets.json' };
            return request;
          },
          style: ${process.argv[4] === 'live-main'} ? 'mapbox://styles/mapbox/light-v11' : comparison && ${process.argv[4] === 'live-basemap'} ? options.style : { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8eef1' } }] } });
        if (coordinateReview) window.testCoordinateReviewMap = this; else if (comparison) window.testComparisonMap = this; else window.testMap = this;
      }
    };
    function App() {
      const [state, setState] = React.useState(null); const [focus, setFocus] = React.useState(null);
      const [expanded, setExpanded] = React.useState(true); const [error, setError] = React.useState(null);
      const onSelect = React.useCallback(key => setFocus(old => old?.key === key ? null : { key, tick: Date.now() }), []);
      const onMapChange = React.useCallback(next => { setState(next); setFocus(old => old && next?.selectedKeys.includes(old.key) ? old : null); }, []);
      return <main style={{ position: 'relative', height: '100dvh' }}>
        <MapComponent mapMarkers={[]} territoryState={state} territoryFocus={focus} territoryPanelActive
          onTerritorySelect={onSelect} onTerritoryMapError={setError} leftManagementPanelExpanded={expanded}
          navigatorOverlays={<CompararAreasPanel onBack={() => {}} onClose={() => {}} onMapChange={onMapChange}
            focus={focus} onSelect={onSelect} onExpandedChange={setExpanded} shared={null} mapError={error} />} />
      </main>;
    }
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><TooltipProvider><AuthProvider><App /></AuthProvider></TooltipProvider></QueryClientProvider>);
  `);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') },
    plugins: [{ name: 'territory-map-fixtures', configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/__territory-fixtures/')) return next();
        if (req.url.endsWith('.pbf')) { res.setHeader('Content-Type', 'application/x-protobuf'); return res.end(Buffer.alloc(0)); }
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify(req.url.endsWith('streets.json') ? {
          tilejson: '2.2.0', minzoom: 0, maxzoom: 22, tiles: ['http://' + req.headers.host + '/__territory-fixtures/{z}/{x}/{y}.pbf'], vector_layers: [{ id: 'place_label', fields: {} }],
        } : fc()));
      });
    } }],
  });
  await vite.listen();
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(process.argv[4]?.startsWith('live-') ? 60000 : 20000);
  const errors = []; const detailRequests = []; let failSimulation = false; let largeAgency = false; let noisyCoordinates = false;
  let simulationGate = Promise.resolve();
  page.on('pageerror', (error) => { errors.push(error.message); console.error(error.stack); });
  await page.route('https://**', route => {
    const url = new URL(route.request().url());
    // Normal SDK service responses avoid an artificial teardown race from aborting telemetry callbacks.
    if (url.hostname === 'events.mapbox.com' || url.hostname === 'api.mapbox.com' && url.pathname.startsWith('/map-sessions/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}', headers: {
        'access-control-allow-origin': route.request().headers().origin ?? '*', 'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '*',
      } });
    }
    return process.argv[4]?.startsWith('live-') && url.hostname.endsWith('mapbox.com') ? route.continue() : route.abort();
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { user: { role: 'gerente_area', funcional: '123', nome: 'Teste', email: null, isAdmin: false, scope: null } } });
    if (url.pathname.endsWith('/territorios-atuacao/simulacao')) { await simulationGate; return route.fulfill({ status: failSimulation ? 503 : 200,
      json: failSimulation ? { message: 'Base da simulação indisponível' } : largeAgency ? { ...simulation,
        agencies: simulation.agencies.map(agency => agency.id === '102' ? { ...agency,
          stores: Array.from({ length: 26 }, (_, i) => ({ ...agency.stores[0], id: `13-${i + 1}`, name: `Loja ampliada ${i + 1}` })) } : agency),
      } : noisyCoordinates ? { ...simulation, agencies: simulation.agencies.map(agency => agency.id === '101' ? { ...agency,
        stores: Array.from({ length: 41 }, (_, i) => ({ ...agency.stores[0], id: `review-${i}`, name: `Loja para revisão ${i}`, position: i === 40 ? [-62, -4] : [-48.7 + i / 10000, -23.7] })) } : agency) } : simulation }); }
    if (url.pathname.includes('territorios-atuacao')) return route.fulfill({ json: filterGeography(url) });
    if (url.pathname === '/api/map/lojas' || url.pathname === '/api/map/agencias') detailRequests.push(url);
    return route.fulfill({ json: { points: [], items: [], data: [] } });
  });
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/.territory-ui.local/index.html`);
  const panel = page.getByRole('complementary', { name: 'Território de Atuação', exact: true });
  const toggle = panel.getByRole('switch', { name: 'Exibir todos os pontos', exact: true });
  // A cold Vite dependency optimization can outlast the interaction timeout.
  await toggle.waitFor({ timeout: 60_000 });
  const waitCounts = (stores, agencies) => page.waitForFunction(({ stores, agencies }) => {
    const m = window.testMap;
    const count = (id) => m?.getSource(id)?.serialize().data.features.length ?? -1;
    return count('region-overlay-lojas') === stores && count('region-overlay-agencias') === agencies;
  }, { stores, agencies });
  await waitCounts(0, 0);
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  const radius = panel.getByRole('region', { name: 'Raio de atuação de BARREIRAS-CENTRO', exact: true });
  assert.match(await radius.innerText(), /Média\s+276,6 km\s+Máxima\s+1\.279,1 km\s+Mínima\s+0,2 km/);
  assert.match(await radius.innerText(), /2 de 3 lojas ativas no cálculo/);
  const missing = panel.getByRole('region', { name: 'Raio de atuação de SEM COORDENADAS', exact: true });
  assert.equal(await missing.locator('dd').allTextContents().then(values => values.join('')), '———');
  await toggle.click(); await waitCounts(3, 2);
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  assert.equal(detailRequests.filter(url => url.searchParams.has('chaveSupervisao')).length, 0, 'bulk mode needs no per-manager detail requests');
  await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
  await waitCounts(3, 2);
  await toggle.click(); await waitCounts(2, 1);
  await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
  await waitCounts(0, 0);
  await toggle.focus(); await page.keyboard.press('Space'); await waitCounts(3, 2);
  await panel.getByRole('checkbox', { name: 'Exibir BALSAS - MA no mapa', exact: true }).locator('..').click(); await waitCounts(2, 1);
  await panel.getByRole('button', { name: 'Limpar', exact: true }).click(); await waitCounts(0, 0);
  await panel.getByRole('button', { name: 'Selecionar todos', exact: true }).click(); await waitCounts(3, 2);
  await panel.getByRole('textbox', { name: 'Buscar gerente', exact: true }).fill('BALSAS');
  assert.equal(await panel.locator('article').count(), 1);
  await waitCounts(3, 2);
  await panel.getByRole('textbox', { name: 'Buscar gerente', exact: true }).fill('');
  await panel.getByRole('combobox', { name: 'Ordenar gerentes', exact: true }).click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Mais lojas', 'Mais municípios', 'Mais agências', 'Nome A–Z', 'Maior média (km)', 'Maior máxima (km)', 'Menor mínima (km)']);
  await page.getByRole('option', { name: 'Maior média (km)', exact: true }).click();
  assert.match(await panel.locator('article').first().innerText(), /BARREIRAS-CENTRO/);
  for (const label of ['Maior máxima (km)', 'Menor mínima (km)']) {
    await panel.getByRole('combobox', { name: 'Ordenar gerentes', exact: true }).click();
    await page.getByRole('option', { name: label, exact: true }).click();
    assert.deepEqual(await panel.locator('article > div:first-child button').allTextContents(), [
      'BARREIRAS-CENTROLeomiro Prachedes de Macedo', 'BALSAS - MAJamerson de Sousa Figueira', 'SEM COORDENADASGerente sem coordenadas',
    ], `${label} sorts valid distances correctly and keeps missing distances last`);
    await waitCounts(3, 2);
  }
  await panel.getByRole('combobox', { name: 'Ordenar gerentes', exact: true }).click();
  await page.screenshot({ path: 'tmp/territory-comparison-sorting.png' });
  await page.getByRole('option', { name: 'Maior média (km)', exact: true }).click();
  const management = panel.getByRole('button', { name: 'Gerente de Gestão', exact: true });
  const commercial = panel.getByRole('button', { name: 'Gerente Comercial III', exact: true });
  const waitKeys = keys => page.waitForFunction(keys => {
    const actual = window.testMap?.getSource('territory-areas')?.serialize().data.features.map(feature => feature.properties.chave_supervisao).sort();
    return actual && JSON.stringify(actual) === JSON.stringify(keys);
  }, keys);
  await management.click();
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
  await waitKeys([1, 2]); await waitCounts(3, 2);
  assert.equal(await management.innerText(), '2 regiões');
  assert.equal(await panel.locator('article').count(), 2);
  assert.deepEqual(await panel.getByRole('region', { name: 'Visão geral', exact: true }).locator('dd').allTextContents(), ['4', '2', '2', '2']);
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).getAttribute('aria-checked'), 'true');
  await page.screenshot({ path: 'tmp/territory-multiple-regions-1440.png' });
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click();
  await waitKeys([2]); await waitCounts(2, 1);
  assert.equal(await panel.locator('article').count(), 1);
  assert.equal(await management.innerText(), 'NORDESTE 2');
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  assert.equal(await management.innerText(), 'Todos');
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
  await page.keyboard.press('Escape');
  await commercial.click();
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL SUL', exact: true }).count(), 0);
  await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL NORDESTE 1', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL NORDESTE 2', exact: true }).click();
  await waitKeys([1, 2]); await waitCounts(3, 2);
  assert.equal(await commercial.innerText(), '2 coordenações');
  await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL NORDESTE 1', exact: true }).click();
  await waitKeys([2]); await waitCounts(2, 1);
  assert.match(await panel.locator('article').innerText(), /BALSAS - MA/);
  await page.keyboard.press('Escape');
  await management.click();
  await page.getByRole('menuitemcheckbox', { name: 'SUL', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  assert.equal(await commercial.innerText(), 'Todos', 'changing regions resets the dependent coordination selection');
  await page.getByRole('menuitemcheckbox', { name: 'Todos', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.equal(await management.innerText(), 'Todos');
  for (const width of [1440, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await toggle.scrollIntoViewIfNeeded();
    assert.equal(await panel.evaluate(el => [...el.querySelectorAll('article, section, dl')].every(node => node.scrollWidth <= node.clientWidth + 1)), true, `no content overflow at ${width}px`);
    await page.screenshot({ path: `tmp/territory-points-${width}.png` });
    await panel.getByRole('group', { name: 'Opções de comparação', exact: true }).screenshot({ path: `tmp/territory-comparison-options-${width}.png` });
    await panel.locator('article').first().screenshot({ path: `tmp/territory-radius-card-${width}.png` });
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).screenshot({ path: `tmp/territory-redistribution-button-${width}.png` });
    if (width <= 390) {
      await management.scrollIntoViewIfNeeded();
      await management.focus(); await page.keyboard.press('Enter');
      await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).focus();
      await page.keyboard.press('Space');
      await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
      await waitKeys([1, 2]); await waitCounts(3, 2);
      assert.equal(await management.innerText(), '2 regiões');
      const menu = await page.getByRole('menu', { name: 'Gerente de Gestão', exact: true }).boundingBox();
      assert.ok(menu.x >= 0 && menu.x + menu.width <= width, `multi-select stays inside ${width}px viewport`);
      await page.screenshot({ path: `tmp/territory-multiple-regions-${width}.png` });
      await page.getByRole('menuitemcheckbox', { name: 'Todos', exact: true }).click();
      await page.keyboard.press('Escape'); await waitKeys([1, 2, 3]);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  let finishLoading;
  simulationGate = new Promise(resolve => { finishLoading = resolve; });
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
  await dialog.getByRole('heading', { name: 'Carregando lojas e produção…', exact: true }).waitFor();
  assert.equal(await dialog.getByText('Configure os critérios e clique em Simular', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Simular', exact: true }).count(), 0);
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion });
    const spin = await dialog.locator('.territory-simulation__loading-icon .territory-simulation__spinner').evaluate(element => new Promise(resolve => {
      const first = getComputedStyle(element).transform;
      let frames = 0;
      const sample = () => {
        if (++frames < 8) { requestAnimationFrame(sample); return; }
        const style = getComputedStyle(element);
        resolve({ first, last: style.transform, name: style.animationName, state: style.animationPlayState });
      };
      requestAnimationFrame(sample);
    }));
    assert.equal(spin.name, 'territory-simulation-spin');
    assert.equal(spin.state, 'running');
    assert.notEqual(spin.first, spin.last, `loading spinner advances with ${reducedMotion}`);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const width of [1440, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, `loading fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-simulation-loading-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  finishLoading();
  await dialog.getByText('2 selecionados', { exact: true }).waitFor();
  if (process.argv[4] === 'loading-only') {
    assert.deepEqual(errors, []);
    console.log('PASS: loading spinner advances across frames in normal and reduced-motion settings, fits 1440/800/390/320px and settles when data arrives.');
    return;
  }
  assert.equal(await dialog.getByRole('checkbox').count(), 3);
  const helpButton = dialog.getByRole('button', { name: 'Como a redistribuição é calculada', exact: true });
  await helpButton.focus(); await page.keyboard.press('Enter');
  const help = page.getByRole('dialog', { name: 'Como funciona a redistribuição', exact: true });
  await help.waitFor();
  assert.match(await help.getByRole('region', { name: 'Ajustes atuais da simulação', exact: true }).innerText(), /60%[\s\S]*25%/);
  await help.getByText('Como ajustar prioridade e preservação da carteira?', { exact: true }).click();
  await help.getByText('Como funciona a redução de gerências?', { exact: true }).click();
  assert.match(await help.innerText(), /240 lojas/);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await help.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `simulation help fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-simulation-help-${width}.png`, animations: 'disabled' });
  }
  await page.keyboard.press('Escape');
  await help.waitFor({ state: 'hidden' });
  assert.equal(await dialog.isVisible(), true, 'Escape closes only the help');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await helpButton.click();
  await help.getByRole('button', { name: 'Voltar ao simulador', exact: true }).click();
  await help.waitFor({ state: 'hidden' });
  assert.equal(await helpButton.evaluate(element => document.activeElement === element), true, 'closing help returns keyboard focus');
  if (process.argv[4] === 'help-only') {
    assert.deepEqual(errors, []);
    console.log('PASS: calculation help opens by keyboard, shows current settings, explains controls, fits 1440/390/320px, closes without dismissing the simulator and restores focus.');
    return;
  }
  await page.screenshot({ path: 'tmp/territory-simulation-config-desktop.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Ativos no ponto de equilíbrio', exact: true }).click();
  assert.equal(await dialog.getByRole('button', { name: 'Ativos no ponto de equilíbrio', exact: true }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('slider', { name: 'Prioridade de equilíbrio', exact: true }).focus(); await page.keyboard.press('Home');
  await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('Home');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 agências/);
  const balanceCard = dialog.locator('.territory-simulation__summary>div').filter({ hasText: 'Índice de equilíbrio' });
  const balanceValues = (await balanceCard.locator('strong').innerText()).split(' → ');
  const balanceButton = balanceCard.getByRole('button', { name: 'Entender o índice de equilíbrio', exact: true });
  const balanceHelp = page.getByRole('dialog', { name: 'Sobre o índice de equilíbrio', exact: true });
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await balanceButton.scrollIntoViewIfNeeded(); await balanceButton.click();
    await balanceHelp.waitFor();
    assert.deepEqual(await balanceHelp.locator('dd').allTextContents(), balanceValues);
    await balanceHelp.getByText('Como é calculado?', { exact: true }).click();
    assert.match(await balanceHelp.innerText(), /índice de Jain/);
    assert.equal(await balanceHelp.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `balance explanation fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-balance-help-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape'); await balanceHelp.waitFor({ state: 'hidden' });
    assert.equal(await dialog.isVisible(), true, 'closing balance help preserves the simulation');
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await balanceButton.click(); await balanceHelp.getByRole('button', { name: 'Entendi', exact: true }).click();
  await balanceHelp.waitFor({ state: 'hidden' });
  if (process.argv[4] === 'balance-help-only') {
    assert.deepEqual(errors, []);
    console.log('PASS: balance-card question icon displays actual/simulated values, formula and interpretation, fits 1440/390/320px and closes without losing the simulation.');
    return;
  }
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('columnheader', { name: 'Ativos no equilíbrio', exact: true }).waitFor();
  assert.equal(await dialog.locator('tbody tr').count(), 2);
  await page.screenshot({ path: 'tmp/territory-management-overview-desktop.png', animations: 'disabled' });
  await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).fill('barreiras');
  assert.equal(await dialog.locator('tbody tr').count(), 1);
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
  const focusDialog = page.getByRole('dialog', { name: 'Gerência BARREIRAS-CENTRO', exact: true });
  await focusDialog.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  assert.equal(await focusDialog.getByRole('complementary', { name: 'Configuração da simulação' }).count(), 0);
  assert.equal(await focusDialog.getByRole('navigation', { name: 'Visualização da simulação' }).count(), 0);
  assert.match(await focusDialog.locator('.tm-seat-card').innerText(), /101 - Agência 1/);
  assert.doesNotMatch(await focusDialog.locator('.tm-seat-card').innerText(), /-23,5|-47,5|Coordenadas/);
  await page.screenshot({ path: 'tmp/territory-management-manager-desktop.png', animations: 'disabled' });
  await focusDialog.getByRole('group', { name: 'Filtrar agências da gerência' }).getByRole('button', { name: 'Recebidas', exact: true }).click();
  assert.equal(await focusDialog.getByRole('button', { name: 'Detalhar agência 101', exact: true }).count(), 0);
  await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Lojas desta agência', exact: true }).waitFor();
  await page.screenshot({ path: 'tmp/territory-management-agency-desktop.png', animations: 'disabled' });
  await focusDialog.getByRole('textbox', { name: 'Buscar loja da agência', exact: true }).fill('nao existe');
  assert.equal(await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).count(), 0);
  await focusDialog.getByRole('textbox', { name: 'Buscar loja da agência', exact: true }).fill('13');
  await focusDialog.getByRole('button', { name: 'Lojas boas nos critérios', exact: true }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
  assert.match(await focusDialog.locator('.tm-store-distance').innerText(), /0 km/);
  await page.screenshot({ path: 'tmp/territory-management-store-desktop.png', animations: 'disabled' });
  await focusDialog.getByRole('complementary', { name: 'Navegação das gerências' }).getByRole('button', { name: /^BALSAS - MA/ }).click();
  const otherFocus = page.getByRole('dialog', { name: 'Gerência BALSAS - MA', exact: true });
  await otherFocus.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  assert.equal(await otherFocus.getByRole('heading', { name: 'Classificação de produção', exact: true }).count(), 0);
  await otherFocus.getByRole('complementary', { name: 'Navegação das gerências' }).getByRole('button', { name: /^BARREIRAS-CENTRO/ }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
  await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'Agência 102', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Lojas desta agência', exact: true }).waitFor();
  await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'BARREIRAS-CENTRO', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'Gerências', exact: true }).click();
  assert.equal(await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).inputValue(), 'barreiras', 'overview search survives focus navigation');
  await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).fill('');
  await dialog.getByRole('group', { name: 'Filtrar impacto por gerência' }).getByRole('button', { name: 'Nova sede', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 0);
  await dialog.getByRole('group', { name: 'Filtrar impacto por gerência' }).getByRole('button', { name: 'Todas', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 2);
  await dialog.getByRole('button', { name: 'Movimentações', exact: true }).click();
  assert.equal(await dialog.locator('.territory-simulation__move').count(), 2);
  await dialog.getByRole('button', { name: 'Mapa', exact: true }).click();
  const comparison = dialog.locator('.territory-comparison-map');
  const comparisonMap = comparison.getByRole('region', { name: 'Mapa geográfico da comparação', exact: true });
  await comparisonMap.waitFor();
  const waitComparison = predicate => page.waitForFunction(predicate);
  await waitComparison(() => window.testComparisonMap?.getSource('simulation-comparison')?.serialize().data.features.filter(f => f.geometry.type === 'LineString').length === 2);
  assert.equal(await dialog.getByRole('complementary', { name: 'Configuração da simulação' }).count(), 0);
  await comparison.getByRole('button', { name: 'Comparar agência 101', exact: true }).click();
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.some(f => f.properties.id === '101' && f.properties.selected));
  await comparison.getByRole('button', { name: 'Carteira atual', exact: true }).click();
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.filter(f => f.geometry.type === 'LineString').length === 1);
  await comparison.getByRole('combobox', { name: 'Filtrar gerência no mapa comparativo', exact: true }).click();
  await page.getByRole('option', { name: 'BARREIRAS-CENTRO', exact: true }).click();
  assert.equal(await comparison.locator('.ts-map-list>button').count(), 1);
  assert.equal(await comparison.getByRole('button', { name: 'Comparar agência 101', exact: true }).count(), 1);
  await comparison.getByRole('button', { name: 'Proposta simulada', exact: true }).click();
  assert.equal(await comparison.getByRole('button', { name: 'Comparar agência 102', exact: true }).count(), 1);
  await comparison.getByRole('combobox', { name: 'Filtrar gerência no mapa comparativo', exact: true }).click();
  await page.getByRole('option', { name: 'Todas as gerências', exact: true }).click();
  await comparison.getByRole('button', { name: 'Comparar mudanças', exact: true }).click();
  await comparison.getByRole('textbox', { name: 'Buscar agência no mapa comparativo', exact: true }).fill('102');
  assert.equal(await comparison.locator('.ts-map-list>button').count(), 1);
  await comparison.getByRole('checkbox', { name: 'Lojas da agência no mapa', exact: true }).check();
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.filter(f => f.properties.kind === 'store').length === 1);
  await comparison.getByRole('textbox', { name: 'Buscar agência no mapa comparativo', exact: true }).fill('');
  await comparison.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await waitComparison(() => !window.testComparisonMap.isMoving() && !window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.some(f => f.geometry.type === 'LineString'));
  const agencyPoint = await page.evaluate(() => { const point = window.testComparisonMap.project([-48.8, -23.8]); return { x: point.x, y: point.y }; });
  await comparisonMap.locator('canvas').click({ position: agencyPoint });
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.some(f => f.properties.id === '101' && f.properties.selected));
  await comparison.getByRole('button', { name: 'Comparar agência 102', exact: true }).click();
  await waitComparison(() => !window.testComparisonMap.isMoving() && window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.filter(f => f.geometry.type === 'LineString').length === 2);
  assert.equal(await comparison.getByRole('alert').count(), 0);
  await page.screenshot({ path: 'tmp/territory-comparison-map-desktop.png', animations: 'disabled' });
  await page.screenshot({ path: 'tmp/territory-simulation-result-desktop.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Resumo', exact: true }).click();
  const downloadPending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
  const download = await downloadPending; await download.saveAs('tmp/territory-simulation.xlsx');
  assert.ok((await stat('tmp/territory-simulation.xlsx')).size > 5000);
  await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('0,001');
  assert.equal(await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).count(), 0, 'config changes invalidate the old result');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Não foi encontrada' }).waitFor();
  await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
  const previewControls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
  const waitPreviewLayout = () => page.waitForFunction(() => {
    const card = document.querySelector('[aria-label="Visualização da redistribuição"]')?.getBoundingClientRect();
    const navigation = document.querySelector('[data-map-top-controls]')?.getBoundingClientRect();
    const search = document.querySelector('[data-map-search-controls]')?.getBoundingClientRect();
    if (!card || !navigation || !search) return false;
    const overlapsSearch = card.left < search.right && card.right > search.left && card.top < search.bottom && card.bottom > search.top;
    return navigation.left - card.right >= 16 && Math.abs(navigation.top - card.top) <= 1 && !overlapsSearch;
  });
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).waitFor();
  assert.equal(await panel.count(), 0, 'preview opens the map with the sidebar minimized');
  await page.waitForFunction(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features
    .some(feature => feature.properties.cod_ag === '101' && feature.properties.gerente_comercial === 'Jamerson de Sousa Figueira'));
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.length), 4);
  await page.screenshot({ path: 'tmp/territory-simulation-main-map.png', animations: 'disabled' });
  await page.waitForFunction(() => !window.testMap.isMoving());
  const camera = await page.evaluate(() => [...window.testMap.getCenter().toArray(), window.testMap.getZoom()]);
  await previewControls.getByRole('button', { name: 'Atual', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features.some(feature => feature.properties.cod_ag === '101' && feature.properties.gerente_comercial === 'Leomiro Prachedes de Macedo'));
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-proposed-halo', 'visibility') === 'none');
  await previewControls.getByRole('button', { name: 'Comparar', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getSource('territory-simulation').serialize().data.features.length === 6);
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation-changes').serialize().data.features.length), 5);
  assert.deepEqual(await page.evaluate(() => [...window.testMap.getCenter().toArray(), window.testMap.getZoom()]), camera, 'view switches preserve the camera');
  await page.waitForFunction(() => { const map = window.testMap, point = map.project([-47.5, -23.5]); return map.queryRenderedFeatures([point.x, point.y - 20], { layers: ['territory-simulation-seat-badge'] }).some(feature => feature.properties.view === 'both'); });
  const seatClick = await page.evaluate(() => { const map = window.testMap, point = map.project([-47.5, -23.5]), box = map.getCanvas().getBoundingClientRect(); return { x: box.left + point.x, y: box.top + point.y - 20 }; });
  await page.mouse.click(seatClick.x, seatClick.y);
  await page.getByText('Sede atual e proposta', { exact: true }).waitFor();
  await page.locator('.mapboxgl-popup-close-button').click();
  assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-simulation-links', 'visibility')), 'none');
  await previewControls.getByRole('checkbox', { name: 'Ligações às agências', exact: true }).check();
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-links-current', 'visibility') === 'visible');
  await waitPreviewLayout();
  await page.screenshot({ path: 'tmp/territory-main-map-compare-1440.png', animations: 'disabled' });
  await previewControls.getByRole('button', { name: 'Gerências', exact: true }).click();
  await panel.waitFor();
  assert.equal(await previewControls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-links', 'visibility') === 'none');
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).focus(); await page.keyboard.press('Enter');
  await focusDialog.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).waitFor();
  await waitKeys([1]); await waitCounts(1, 1);
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.length), 2);
  await page.screenshot({ path: 'tmp/territory-management-focus-map.png', animations: 'disabled' });
  await previewControls.getByRole('button', { name: 'Atual', exact: true }).click(); await waitCounts(2, 1);
  await previewControls.getByRole('button', { name: 'Comparar', exact: true }).click(); await waitCounts(3, 2);
  await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click();
  await waitCounts(0, 2);
  await page.waitForFunction(() => window.testMap.getSource('territory-simulation-changes').serialize().data.features.every(feature => feature.properties.kind !== 'store'));
  await previewControls.getByRole('button', { name: 'Proposta', exact: true }).click(); await waitCounts(0, 1);
  await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click(); await waitCounts(1, 1);
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  for (const width of [800, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    await dialog.getByText('2 selecionados', { exact: true }).waitFor();
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.querySelector('.territory-simulation__config').scrollWidth <= el.querySelector('.territory-simulation__config').clientWidth + 1), true);
    await page.screenshot({ path: `tmp/territory-simulation-config-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    await dialog.locator('.territory-simulation__summary').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `tmp/territory-simulation-result-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Mapa', exact: true }).click();
    await waitComparison(() => Boolean(window.testComparisonMap?.getSource('simulation-comparison')) && !window.testComparisonMap.isMoving());
    await comparisonMap.scrollIntoViewIfNeeded();
    assert.equal(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, `geographic map fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-comparison-map-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.locator('.tm-heading').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `tmp/territory-management-overview-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
    assert.equal(await focusDialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.querySelector('.tm-focus-main').scrollWidth <= el.querySelector('.tm-focus-main').clientWidth + 1), true, `focus layout fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-management-manager-${width}.png`, animations: 'disabled' });
    await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
    await page.screenshot({ path: `tmp/territory-management-agency-${width}.png`, animations: 'disabled' });
    await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
    await focusDialog.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
    await page.screenshot({ path: `tmp/territory-management-store-${width}.png`, animations: 'disabled' });
    await focusDialog.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
    await previewControls.getByRole('button', { name: 'Comparar', exact: true }).click();
    await waitCounts(3, 2);
    const previewBox = await previewControls.boundingBox();
    assert.ok(previewBox.x >= 0 && previewBox.x + previewBox.width <= width, `preview controls fit ${width}px`);
    await waitPreviewLayout();
    await page.screenshot({ path: `tmp/territory-main-map-compare-${width}.png`, animations: 'disabled' });
    await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  }
  largeAgency = true; await page.setViewportSize({ width: 1440, height: 1000 }); await page.reload();
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
  assert.equal(await focusDialog.locator('.tm-store-card').count(), 25);
  await focusDialog.getByRole('button', { name: 'Próxima', exact: true }).click();
  assert.equal(await focusDialog.locator('.tm-store-card').count(), 1);
  await focusDialog.getByRole('textbox', { name: 'Buscar loja da agência', exact: true }).fill('ampliada 26');
  assert.equal(await focusDialog.locator('.tm-store-card').count(), 1);
  assert.equal(await focusDialog.getByRole('button', { name: 'Próxima', exact: true }).count(), 0, 'search resets pagination to the matching result');
  await focusDialog.getByRole('button', { name: 'Detalhar loja 13-26', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Loja ampliada 26', exact: true }).waitFor();
  largeAgency = false; failSimulation = true; await page.reload();
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Base da simulação indisponível' }).waitFor();
  failSimulation = false;
  await dialog.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await dialog.getByText('2 selecionados', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('switch', { name: 'Permitir redução de gerências', exact: false }).click();
  await dialog.getByRole('spinbutton', { name: 'Mínimo de gerências na proposta', exact: true }).fill('1');
  // The unselected third manager remains counted in the Gestão; this fixture needs extra tolerance.
  assert.equal(await dialog.getByRole('spinbutton', { name: 'Tolerância acima da média (%)', exact: true }).inputValue(), '20');
  await dialog.getByRole('spinbutton', { name: 'Tolerância acima da média (%)', exact: true }).fill('100');
  await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('400');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 → 1/);
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Absorvidas', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 1);
  await dialog.getByRole('button', { name: /^Focar gerência/ }).click();
  await page.getByText('Gerência absorvida na proposta.', { exact: true }).waitFor();
  assert.equal(await page.locator('.tm-seat-card').count(), 0, 'absorbed manager has no proposed seat');
  await page.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
  assert.equal(await previewControls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  noisyCoordinates = true; await page.reload();
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  assert.equal(await dialog.getByRole('switch', { name: 'Desconsiderar coordenadas suspeitas', exact: false }).getAttribute('aria-checked'), 'true');
  await dialog.getByRole('button', { name: 'Revisar lojas com coordenadas suspeitas', exact: true }).click();
  const coordinatePane = dialog.getByLabel('Revisão das lojas sinalizadas', { exact: true });
  await coordinatePane.getByRole('heading', { name: 'Lojas com coordenadas suspeitas', exact: true }).waitFor();
  const waitReviewStores = count => page.waitForFunction(count => window.testCoordinateReviewMap?.getSource('coordinate-review')?.serialize().data.features.filter(point => point.properties.kind === 'store').length === count, count);
  await waitReviewStores(1);
  assert.equal(await dialog.getByText('Configure os critérios e clique em Simular', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).count(), 0, 'coordinate review is available before simulation');
  await coordinatePane.getByRole('textbox', { name: 'Buscar loja sinalizada', exact: true }).fill('inexistente');
  await waitReviewStores(0);
  await coordinatePane.getByRole('textbox', { name: 'Buscar loja sinalizada', exact: true }).fill('revisao 40');
  await waitReviewStores(1);
  await coordinatePane.getByRole('combobox', { name: 'Filtrar gerência das lojas sinalizadas', exact: true }).click();
  await page.getByRole('option', { name: 'BARREIRAS-CENTRO', exact: true }).click();
  await coordinatePane.getByRole('combobox', { name: 'Filtrar agência das lojas sinalizadas', exact: true }).click();
  await page.getByRole('option', { name: '101 - Agência 1', exact: true }).click();
  await waitReviewStores(1);
  await coordinatePane.getByRole('checkbox', { name: 'Selecionar loja review-40 para o mapa', exact: true }).check();
  await coordinatePane.getByRole('button', { name: 'Filtrar selecionadas no mapa', exact: true }).click();
  await waitReviewStores(1);
  await coordinatePane.getByRole('button', { name: 'Limpar seleção', exact: true }).click();
  await waitReviewStores(0);
  await coordinatePane.getByRole('button', { name: 'Mostrar todas filtradas', exact: true }).click();
  await waitReviewStores(1);
  await coordinatePane.getByRole('button', { name: 'Localizar loja review-40 no mapa', exact: true }).click();
  await page.waitForFunction(() => window.testCoordinateReviewMap.getZoom() >= 10.9 && !window.testCoordinateReviewMap.isMoving());
  assert.deepEqual(await page.evaluate(() => window.testCoordinateReviewMap.getSource('coordinate-review').serialize().data.features.find(point => point.properties.kind === 'store').geometry.coordinates), [-62, -4]);
  for (const width of [1440, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await coordinatePane.scrollIntoViewIfNeeded();
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `coordinate review fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-coordinate-list-map-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await coordinatePane.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
  await dialog.getByText('Configure os critérios e clique em Simular', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  const review = dialog.locator('.territory-simulation__quality');
  await review.locator('summary').first().click();
  assert.match(await review.innerText(), /1 coordenada suspeita · 1 fora/);
  await review.getByText('review-40 - Loja para revisão 40', { exact: true }).waitFor();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await review.scrollIntoViewIfNeeded();
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await page.screenshot({ path: `tmp/territory-simulation-coordinate-review-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await dialog.getByRole('switch', { name: 'Desconsiderar coordenadas suspeitas', exact: false }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__quality').innerText(), /1 coordenada suspeita · 0 fora/);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log('PASS: management dashboard, full-panel focus, manager/agency/store navigation, search, filters, keyboard, scoped map preview/restore, simulation and 1440/800/390/320px layouts.');
  })();
} finally {
  await browser?.close(); await vite?.close();
  await Promise.all([unlink(html).catch(() => {}), unlink(app).catch(() => {})]);
}
