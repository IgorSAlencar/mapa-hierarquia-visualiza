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
const point = (manager, id, lng, lat, codAg = id) => ({ type: 'Feature', properties: { chave_supervisao: manager, id, nome: `Ponto ${id}`, codAg }, geometry: { type: 'Point', coordinates: [lng, lat] } });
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
    seat: i === 0 ? [-47.5, -23.5] : i === 1 ? [-48.7, -23.7] : null })),
  agencies: [1, 2].map((key, i) => ({ id: String(100 + key), name: `Agência ${key}`, owner: key, locked: false,
    position: [-48.8 + i, -23.8], stores: (key === 1 ? ['11', '12'] : ['13']).map(id => {
      const point = geography.storePoints.features.find(point => point.properties.id === id);
      return { id, name: `Loja ${id}`, agencyId: String(100 + key), municipalityCode: String(key), position: point.geometry.coordinates,
        credit: 1000, business: 20, accounting: 500, months: 2 };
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
        super({ ...options, localFontFamily: 'Arial',
          transformRequest: (url, type) => {
            const request = options.transformRequest?.(url, type) ?? { url };
            if (request.url.includes('brazil-states.geojson')) return { ...request, url: location.origin + '/__territory-fixtures/states.geojson' };
            if (request.url.startsWith('https://api.mapbox.com/v4/') && new URL(request.url).pathname.endsWith('.json')) return { ...request, url: location.origin + '/__territory-fixtures/streets.json' };
            return request;
          },
          style: { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8eef1' } }] } });
        window.testMap = this;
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
  page.setDefaultTimeout(20000);
  const errors = []; const detailRequests = []; let failSimulation = false; let largeAgency = false;
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**', (route) => route.abort());
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { user: { role: 'gerente_area', funcional: '123', nome: 'Teste', email: null, isAdmin: false, scope: null } } });
    if (url.pathname.endsWith('/territorios-atuacao/simulacao')) return route.fulfill({ status: failSimulation ? 503 : 200,
      json: failSimulation ? { message: 'Base da simulação indisponível' } : largeAgency ? { ...simulation,
        agencies: simulation.agencies.map(agency => agency.id === '102' ? { ...agency,
          stores: Array.from({ length: 26 }, (_, i) => ({ ...agency.stores[0], id: `13-${i + 1}`, name: `Loja ampliada ${i + 1}` })) } : agency),
      } : simulation });
    if (url.pathname.includes('territorios-atuacao')) return route.fulfill({ json: filterGeography(url) });
    if (url.pathname === '/api/map/lojas' || url.pathname === '/api/map/agencias') detailRequests.push(url);
    return route.fulfill({ json: { points: [], items: [], data: [] } });
  });
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/.territory-ui.local/index.html`);
  const panel = page.getByRole('complementary', { name: 'Território de Atuação', exact: true });
  const toggle = panel.getByRole('switch', { name: 'Exibir todos os pontos', exact: true });
  await toggle.waitFor();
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
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
  await dialog.getByText('2 selecionados', { exact: true }).waitFor();
  assert.equal(await dialog.getByRole('checkbox').count(), 3);
  await page.screenshot({ path: 'tmp/territory-simulation-config-desktop.png', animations: 'disabled' });
  await dialog.getByRole('slider', { name: 'Prioridade de equilíbrio', exact: true }).focus(); await page.keyboard.press('Home');
  await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('Home');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 agências/);
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 2);
  await page.screenshot({ path: 'tmp/territory-management-overview-desktop.png', animations: 'disabled' });
  await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).fill('barreiras');
  assert.equal(await dialog.locator('tbody tr').count(), 1);
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
  const focusDialog = page.getByRole('dialog', { name: 'Gerência BARREIRAS-CENTRO', exact: true });
  await focusDialog.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  assert.equal(await focusDialog.getByRole('complementary', { name: 'Configuração da simulação' }).count(), 0);
  assert.equal(await focusDialog.getByRole('navigation', { name: 'Visualização da simulação' }).count(), 0);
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
  assert.equal(await dialog.getByRole('img', { name: /Mapa esquemático/ }).count(), 2);
  await page.screenshot({ path: 'tmp/territory-simulation-result-desktop.png', animations: 'disabled' });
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
  await panel.getByRole('button', { name: 'Voltar à carteira atual', exact: true }).waitFor();
  await page.waitForFunction(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features
    .some(feature => feature.properties.cod_ag === '101' && feature.properties.gerente_comercial === 'Jamerson de Sousa Figueira'));
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.length), 4);
  await page.screenshot({ path: 'tmp/territory-simulation-main-map.png', animations: 'disabled' });
  await panel.getByRole('button', { name: 'Voltar à carteira atual', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-links', 'visibility') === 'none');
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).focus(); await page.keyboard.press('Enter');
  await focusDialog.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
  await panel.getByRole('button', { name: 'Voltar à carteira atual', exact: true }).waitFor();
  await waitKeys([1]); await waitCounts(1, 1);
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.length), 2);
  await page.screenshot({ path: 'tmp/territory-management-focus-map.png', animations: 'disabled' });
  await panel.getByRole('button', { name: 'Voltar à carteira atual', exact: true }).click();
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
    await page.keyboard.press('Escape');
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
  assert.deepEqual(errors, []);
  console.log('PASS: management dashboard, full-panel focus, manager/agency/store navigation, search, filters, keyboard, scoped map preview/restore, simulation and 1440/800/390/320px layouts.');
} finally {
  await browser?.close(); await vite?.close();
  await Promise.all([unlink(html).catch(() => {}), unlink(app).catch(() => {})]);
}
