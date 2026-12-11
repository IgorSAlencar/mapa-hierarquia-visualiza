// App e WebGL reais; API SQL e malha geográfica simuladas.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.production-store-markers.local');
const html = path.join(directory, 'index.html'), app = path.join(directory, 'app.tsx');
const polygon = (id, name, bounds, properties = {}) => ({ type: 'Feature', properties: { id, name, ...properties },
  geometry: { type: 'Polygon', coordinates: [[[bounds[0], bounds[1]], [bounds[2], bounds[1]], [bounds[2], bounds[3]], [bounds[0], bounds[3]], [bounds[0], bounds[1]]]] } });
const mesh = { type: 'FeatureCollection', features: [
  polygon('2800308', 'Aracaju', [-37.15, -11, -36.97, -10.82]),
  polygon('2804805', 'Nossa Senhora do Socorro', [-37.3, -10.86, -37.12, -10.68]),
] };
const states = { type: 'FeatureCollection', features: [polygon('SE', 'Sergipe', [-38, -12, -36, -9], { sigla: 'SE', code_hasc: 'BR.SE' })] };
const metrics = [
  { id: 'qtdContas', label: 'Contas', shortLabel: 'Contas', group: 'Negócios', unit: 'quantity' },
  { id: 'qtdTrxContabil', label: 'Transações contábeis', shortLabel: 'Transações contábeis', group: 'Transações', unit: 'quantity' },
];
const rows = mesh.features.map((f, i) => ({ municipalityCode: f.properties.id, municipalityName: f.properties.name, uf: 'SE', value: i ? 0 : 10, producingStores: i ? 0 : 1, storeCount: i ? 1 : 2 }));
const fixtures = [
  { chaveLoja: 'green', lng: -37.08, lat: -10.94, hasProduction: true, hasProductionLast4Months: true, municipalityCode: '2800308' },
  { chaveLoja: 'yellow', lng: -37.04, lat: -10.9, hasProduction: false, hasProductionLast4Months: true, municipalityCode: '2800308' },
  { chaveLoja: 'red', lng: -37.22, lat: -10.8, hasProduction: false, hasProductionLast4Months: false, municipalityCode: '2804805' },
  { chaveLoja: 'no-coordinates', lng: null, lat: null, hasProduction: true, hasProductionLast4Months: true, municipalityCode: '2800308' },
].map(store => ({ ...store, nome: `Loja ${store.chaveLoja}`, uf: 'SE', codAg: '1', nomeAg: 'Agência', municipalityName: store.municipalityCode === '2800308' ? 'Aracaju' : 'Nossa Senhora do Socorro',
  value: store.hasProduction ? 10 : 0, qtdContas: 0, hasContas: false, tipoPosto: 'Varejo' }));
let server; let browser; let page; let failNext = false;
const requests = [], errors = [];
try {
  await mkdir(directory, { recursive: true });
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `import React from 'react'; import {createRoot} from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../src/App'; import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap { constructor(options) {
      super({...options,localFontFamily:'Arial',style:{version:8,glyphs:'https://example.test/fonts/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#cbdfe3'}}]}});
      window.productionTestMap = this;
    }};
    history.replaceState(null,'','/');
    localStorage.setItem('mapa-comercial:tutorial-progress',JSON.stringify({schemaVersion:1,tutorials:{'first-steps':{tutorialId:'first-steps',version:3,currentStep:0,status:'skipped',updatedAt:new Date().toISOString()}}}));
    createRoot(document.getElementById('root')).render(<App/>);`);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error', define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''), 'import.meta.env.VITE_FEATURE_NOTIFICATIONS': JSON.stringify('false'),
  } });
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(25000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith('https:')) return route.fallback();
    if (url.startsWith('https://example.test/fonts/')) return route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf' });
    if (url.endsWith('brazil-states.geojson')) return route.fulfill({ json: states });
    if (url.includes('geojs-28-mun.json')) return route.fulfill({ json: mesh });
    if (url.includes('-mun.json')) return route.fulfill({ json: { type: 'FeatureCollection', features: [] } });
    return route.abort();
  });
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let data = { items: [], points: [], data: [] };
    if (url.pathname === '/api/auth/me') data = { user: { role: 'admin', funcional: 'test', nome: 'Teste', isAdmin: true, scope: { gerenciasArea: [], coordenacoes: [], supervisoes: [] } } };
    if (url.pathname === '/api/pade/desempenho') data = { period: '2026-10', availablePeriods: ['2026-10'], scope: { type: 1, label: 'Equipe', entities: [] }, programs: [] };
    if (url.pathname.endsWith('production-heatmap/options')) data = { metrics, periods: [202610, 202609], currentPeriod: 202610 };
    if (url.pathname.endsWith('production-heatmap')) data = { metric: metrics.find(m => m.id === url.searchParams.get('metricId')), period: Number(url.searchParams.get('period')), rows,
      summary: { value: 10, producingStores: 1, storeCount: 4, municipalitiesWithData: 1, municipalityCount: 2, excludedStoresWithoutMunicipality: 0 } };
    if (url.pathname.endsWith('production-heatmap/stores')) {
      requests.push(Object.fromEntries(url.searchParams));
      if (failNext) { failNext = false; return route.fulfill({ status: 500, json: { message: 'Falha simulada' } }); }
      const stores = fixtures.filter(store => !url.searchParams.has('municipalityCode') || store.municipalityCode === url.searchParams.get('municipalityCode'))
        .map(store => url.searchParams.get('metricId') === 'qtdTrxContabil' ? { ...store, value: 0, hasProduction: false, hasProductionLast4Months: false }
          : url.searchParams.get('period') === '202609' ? { ...store, value: 10, hasProduction: true, hasProductionLast4Months: true } : store);
      data = { stores, metric: metrics[0], period: Number(url.searchParams.get('period')), municipalityCode: url.searchParams.get('municipalityCode'), uf: 'SE', summary: { value: 10, storeCount: stores.length, producingStores: 1 } };
    }
    return route.fulfill({ json: data });
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.production-store-markers.local/index.html`);
  await page.waitForFunction(() => window.productionTestMap?.getLayer('region-overlay-lojas-cir'));
  await page.getByRole('button', { name: 'Reabrir painel Navegar', exact: true }).click();
  await page.getByRole('button', { name: 'Mapa de produção', exact: true }).click();
  await page.locator('#production-heatmap-metric').click();
  await page.getByRole('option', { name: 'Contas', exact: true }).click();
  const toggle = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
  const rail = page.getByRole('complementary', { name: 'Situação das lojas do indicador', exact: true });
  const assertCounts = async (total, green, yellow, red) => {
    await rail.getByRole('button', { name: `Todas as lojas: ${total}`, exact: true }).waitFor();
    assert.equal(await rail.getAttribute('aria-busy'), 'false');
    for (const name of [`Produziu no mês: ${green}`, `Produção nos meses anteriores: ${yellow}`, `Sem produção nos 4 meses: ${red}`])
      await rail.getByRole('button', { name, exact: true }).waitFor();
  };
  const assertMap = async expected => {
    await page.waitForFunction(expected => {
      const map = window.productionTestMap;
      const features = map.getSource('planner-priority-badges')?._data?.features;
      return features && JSON.stringify(features.map(f => [f.properties.id, f.properties.priority_band]).sort()) === JSON.stringify(expected.sort());
    }, expected);
  };
  await toggle.click();
  await assertCounts(3, 1, 1, 1);
  await assertMap([['sql-loja-green', 'baixa'], ['sql-loja-yellow', 'media'], ['sql-loja-red', 'alta']]);
  assert.equal(await page.evaluate(() => window.productionTestMap.getLayer('planner-priority-badges-bg').minzoom), 0, 'badges já visíveis no zoom de abertura');
  assert.equal(requests.at(-1).scope, 'brazil');
  await rail.getByRole('button', { name: 'Sem produção nos 4 meses: 1', exact: true }).click();
  await assertMap([['sql-loja-red', 'alta']]);
  await rail.getByRole('button', { name: 'Todas as lojas: 3', exact: true }).click();
  await assertMap([['sql-loja-green', 'baixa'], ['sql-loja-yellow', 'media'], ['sql-loja-red', 'alta']]);
  const search = page.getByPlaceholder('Estado, município, agência, INSS ou loja...');
  await search.fill('Sergipe');
  await page.getByRole('option', { name: /Sergipe.*Estado/ }).click();
  await page.getByRole('button', { name: 'Brasil', exact: true }).waitFor();
  await assertCounts(3, 1, 1, 1);
  assert.equal(requests.at(-1).uf, 'SE');
  // O caminho antigo do ranking também continua exibindo os badges e o card.
  await page.getByRole('button', { name: /lojas com produção, .*Ver detalhamento/ }).click();
  await page.getByRole('button', { name: /Ver ranking das lojas produtoras/ }).click();
  await assertCounts(3, 1, 1, 1);
  await page.getByRole('button', { name: 'Minimizar painel de lojas', exact: true }).click();
  await toggle.click();
  await rail.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => window.productionTestMap.getSource('planner-priority-badges')._data.features.length === 0);
  await toggle.click();
  await assertCounts(3, 1, 1, 1);
  // Trocar de indicador não conserva as cores do produto anterior.
  await page.locator('#production-heatmap-metric').click();
  await page.getByRole('option', { name: 'Transações contábeis', exact: true }).click();
  await assertCounts(3, 0, 0, 3);
  await assertMap([['sql-loja-green', 'alta'], ['sql-loja-yellow', 'alta'], ['sql-loja-red', 'alta']]);
  assert.equal(requests.at(-1).metricId, 'qtdTrxContabil');
  await page.locator('#production-heatmap-metric').click();
  await page.getByRole('option', { name: 'Contas', exact: true }).click();
  await assertCounts(3, 1, 1, 1);
  const period = page.getByRole('slider', { name: 'Período da produção' });
  await period.focus(); await period.press('End');
  await assertCounts(3, 3, 0, 0);
  assert.equal(requests.at(-1).period, '202609');
  await period.press('Home');
  await assertCounts(3, 1, 1, 1);
  await page.getByRole('button', { name: 'Reabrir painel de lojas', exact: true }).click();
  await page.getByRole('dialog', { name: 'Lojas por município', exact: true }).getByRole('button', { name: /Aracaju/ }).click();
  await assertCounts(2, 1, 1, 0);
  assert.equal(requests.at(-1).municipalityCode, '2800308');
  await assertMap([['sql-loja-green', 'baixa'], ['sql-loja-yellow', 'media']]);
  await page.getByRole('button', { name: 'Minimizar painel de lojas', exact: true }).click();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await rail.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width < width / 2, 'card permanece no lado esquerdo');
    await page.screenshot({ path: path.join(directory, `production-stores-${width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Sem detalhe do ranking, falhas não exibem uma classificação antiga.
  await page.getByRole('button', { name: 'Reabrir painel de lojas', exact: true }).click();
  await page.getByRole('button', { name: 'Fechar painel de lojas', exact: true }).click();
  await search.fill('Aracaju');
  await page.getByRole('option', { name: /Aracaju.*Município/ }).click();
  failNext = true;
  await toggle.click();
  await rail.getByRole('button', { name: 'Tentar carregar situação das lojas novamente', exact: true }).click();
  await assertCounts(2, 1, 1, 0);
  assert.equal(requests.at(-1).municipalityCode, '2800308', 'o botão também respeita o município selecionado pela busca');
  assert.deepEqual(errors, []);
  console.log('PASS: indicador no botão de lojas, Brasil/UF/município, ranking existente, cores/contagens/filtros, troca de produto, ocultação/reabertura, erro/retry e card à esquerda em 1440/390/320px. App/WebGL reais, API simulada.');
} catch (error) {
  console.log('Últimos escopos solicitados:', requests.slice(-4));
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(html), unlink(app)]);
}
