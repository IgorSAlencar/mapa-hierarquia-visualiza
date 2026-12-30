// App e WebGL reais; API SQL e malha geográfica simuladas.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { buildPadePrograms, PADE_INDICATORS } from '../server/domain/padePerformance.js';
import { attachPortfolioProduction, portfolioProductionWindow } from '../server/domain/padePortfolioProduction.js';
import { chooseSelectValue } from './ui-select.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.production-store-markers.local');
const html = path.join(directory, `index-${process.pid}.html`), app = path.join(directory, `app-${process.pid}.tsx`);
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
  value: store.hasProduction ? 10 : 0, qtdContas: 0, hasContas: false, tipoPosto: 'Varejo', hasPortfolioActivity: true }));
let server; let browser; let page; let failNext = false;
let pendingStores;
const requests = [], errors = [];
try {
  await mkdir(directory, { recursive: true });
  await writeFile(html, `<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./${path.basename(app)}"></script></body></html>`);
  await writeFile(app, `import React from 'react'; import {createRoot} from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../src/App'; import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap { constructor(options) {
      super({...options,localFontFamily:'Arial',style:{version:8,glyphs:'https://example.test/fonts/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#cbdfe3'}}]}});
      window.productionTestMap = this;
    }};
    history.replaceState(null,'','/');
    localStorage.setItem('mapa-comercial:tutorial-progress',JSON.stringify({schemaVersion:1,welcomed:['test:supervisor','test:coordenador','test:gerente_area','test:admin'],tutorials:{'first-steps':{tutorialId:'first-steps',version:3,currentStep:0,status:'skipped',updatedAt:new Date().toISOString()}}}));
    createRoot(document.getElementById('root')).render(<App/>);`);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null }, logLevel: 'error', define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''), 'import.meta.env.VITE_FEATURE_NOTIFICATIONS': JSON.stringify('false'),
  } });
  await server.listen();
  const territory = process.argv.includes('--territory');
  const personal = process.argv.includes('--performance');
  const role = personal ? 'supervisor' : ['supervisor', 'coordenador', 'gerente_area'].find(role => process.argv.includes('--' + role)) ?? 'admin';
  const scope = {
    gerenciasArea: role === 'admin' ? [] : [1],
    coordenacoes: ['supervisor', 'coordenador'].includes(role) ? [1] : [],
    supervisoes: role === 'supervisor' ? [1] : [],
  };
  let secondUfStores = 0;
  if (role !== 'admin') {
    states.features.push(polygon('BA', 'Bahia', [-39, -12, -38, -9], { sigla: 'BA', code_hasc: 'BR.BA' }));
    mesh.features.push(polygon('2806701', 'São Cristóvão', [-37.6, -11, -37.4, -10.8]));
  }
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}),
    ...(territory ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}),
    args: process.argv.includes('--native-gpu') ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: territory ? 'no-preference' : 'reduce' });
  page.setDefaultTimeout(45000);
  page.on('pageerror', error => errors.push(error.stack ?? error.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().startsWith('http://127.0.0.1:') && !response.url().includes('/api/')) {
      console.warn('Falha ao carregar arquivo do teste', response.status(), new URL(response.url()).pathname);
    }
  });
  const testSpread = process.argv.includes('--spread');
  const testMarkers = testSpread || process.argv.includes('--markers');
  const agencies = [
    { id: 'a', codAg: '1234', nome: 'Centro', kind: 'agencia', lngLat: [-37.08, -10.94],
      enderecoFormatado: 'Rua das Palmeiras, 120 - Centro, Aracaju/SE - CEP 49000-000' },
    { id: 'b', codAg: '5678', nome: 'Norte', kind: 'agencia', lngLat: [-37.02, -10.94] },
  ];
  const shops = fixtures.slice(0, 2).map((store, i) => ({ ...store, id: store.chaveLoja,
    kind: 'loja', codAg: agencies[i].codAg, lngLat: [i ? -37.04 : -37.03, -10.92] }));
  const directions = [];
  if (testSpread) {
    for (const item of [...agencies, ...shops]) item.lngLat = agencies[0].lngLat;
  }
  const address = [-37.07, -10.95];
  let delayedRoute;
  await page.route('**/*', route => {
    const url = route.request().url();
    if (testMarkers && url.includes('/search/geocode/v6/forward')) {
      return route.fulfill({ json: { features: [{ id: 'example', geometry: { coordinates: address },
        properties: { full_address: 'Rua Teste, 123' } }] } });
    }
    if (testMarkers && url.includes('/directions/v5/')) {
      const coordinates = new URL(url).pathname.split('/').at(-1).split(';').map(pair => pair.split(',').map(Number));
      directions.push(coordinates);
      const send = () => route.fulfill({ json: { code: 'Ok', routes: [{ geometry: { coordinates }, distance: 7200, duration: 900 }] } });
      if (directions.length === 3) {
        delayedRoute = send;
        return;
      }
      return send();
    }
    if (!url.startsWith('https:')) return route.fallback();
    if (url.startsWith('https://api.mapbox.com/v4/')) {
      if (!new URL(url).pathname.endsWith('.json')) return route.fulfill({ body: Buffer.alloc(0) });
      return route.fulfill({ json: { tilejson: '2.2.0', minzoom: 0, maxzoom: 22,
        tiles: ['https://example.test/tiles/{z}/{x}/{y}.pbf'], vector_layers: [{ id: 'place_label', fields: {} }] } });
    }
    if (url.startsWith('https://example.test/tiles/')) return route.fulfill({ body: Buffer.alloc(0) });
    if (url.startsWith('https://example.test/fonts/')) return route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf' });
    if (url.endsWith('brazil-states.geojson')) return route.fulfill({ json: states });
    if (url.includes('geojs-28-mun.json')) return route.fulfill({ json: mesh });
    if (role !== 'admin' && url.includes('geojs-29-mun.json')) return route.fulfill({ json: {
      type: 'FeatureCollection', features: [polygon('2927408', 'Salvador', [-38.6, -11, -38.4, -10.8])],
    } });
    if (url.includes('-mun.json')) return route.fulfill({ json: { type: 'FeatureCollection', features: [] } });
    return route.abort();
  });
  let failSeptemberOnce = true;
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let data = { items: [], points: [], data: [] };
    if (url.pathname.endsWith('/territorios-atuacao')) {
      const empty = { type: 'FeatureCollection', features: [] };
      data = { period: 202610, available: true, generatedAt: '2026-11-01T12:00:00Z',
        options: { gerencias: [], coordenacoes: [] }, missingGeometryCodes: [],
        summary: { managerCount: 1, municipalityCount: 1, storeCount: 2, agencyCount: 1, unmappedStoreCount: 0 },
        items: [{ chaveSupervisao: 1, nome: 'Centro', gerenteComercial: 'Teste', color: '#047857',
          municipalityCount: 1, storeCount: 2, agencyCount: 1, unmappedStoreCount: 0, municipalityCodes: ['2800308'] }],
        areas: { type: 'FeatureCollection', features: [polygon(1, 'Centro', [-37.15, -11, -36.97, -10.82], { chave_supervisao: 1, color: '#047857' })] },
        sharedMunicipalities: empty, agencyPoints: empty, storePoints: empty };
      data.items = Array.from({ length: 132 }, (_, i) => ({ ...data.items[0],
        chaveSupervisao: i + 1, nome: 'Supervisão ' + String(i + 1).padStart(3, '0') }));
      data.summary.managerCount = data.items.length;
    }
    if (testMarkers && url.pathname.endsWith('/agencias')) data = { points: agencies };
    if (testSpread && url.pathname.endsWith('/parceiros')) data = {
      points: ['multiplicador', 'funcionario', 'consultor'].map((kind, id) =>
        ({ kind, id, nome: kind, lngLat: agencies[0].lngLat })),
      areas: {}, networks: {}, links: [],
    };
    if (testMarkers && url.pathname.endsWith('/1234/detalhes')) data = { detail: {
      codAg: '1234', agencyName: 'Centro', storeCount: 13, activeStoreCount: 4, activeStorePeriod: 202611,
      hierarchy: [
        { level: 'Gerente Comercial', description: 'SUPERVISÃO 083', warName: 'Ana Souza' },
        { level: 'Gerente Comercial III', description: 'COORDENAÇÃO 07', warName: 'Bruno Oliveira' },
        { level: 'Gerente de Gestão', description: 'GERÊNCIA DE ÁREA 04', personName: 'Maria Silva' },
      ],
    } };
    if (testMarkers && url.pathname.endsWith('/lojas')) data = { points: shops.filter(p => !url.searchParams.has('codAg') || p.codAg === url.searchParams.get('codAg')) };
    if (url.pathname === '/api/auth/me') data = { user: { role, funcional: 'test', nome: 'Teste', isAdmin: role === 'admin', scope } };
    if (url.pathname === '/api/pade/desempenho') data = { period: '2026-10', availablePeriods: ['2026-10'], scope: { type: 1, label: 'Equipe', entities: [] }, programs: [] };
    if (personal && url.pathname.startsWith('/api/pade/')) {
      const indicator = Number(url.searchParams.get('indicator'));
      const period = url.searchParams.get('period') || '2026-10';
      const programs = buildPadePrograms([], period, [1]);
      const entity = { entityType: 3, entityKey: 1, name: 'Teste', roleLabel: 'Gerente Comercial', label: 'Supervisão 1' };
      const stores = fixtures.map((store, index) => ({ id: String(index+1), name: store.nome, municipality: store.municipalityName,
        uf: store.uf, agencyId: '1', coordinates: store.lng ? [store.lng, store.lat] : null }));
      const portfolio = { generatedAt: period, basis: 'current', agencies: [{ id: '1', name: 'Centro', municipality: 'Aracaju',
        uf: 'SE', coordinates: [-37.1,-10.91], managers: [entity], stores }],
        summary: { agencyCount: 1, storeCount: 4, unmappedAgencyCount: 0, unmappedStoreCount: 1 } };
      if (url.pathname.endsWith('/desempenho')) data.programs = programs;
      if (url.pathname.endsWith('/equipe')) data = { period, availablePeriods: ['2026-10','2026-09'], indicators: PADE_INDICATORS,
        entity, product: programs.find(p => p.indicator === indicator), items: [], coordinations: [], coverage: {} };
      if (url.pathname.endsWith('/carteira')) {
        const months = portfolioProductionWindow(period);
        const failed = indicator === 337 && period === '2026-09' && failSeptemberOnce;
        if (failed) failSeptemberOnce = false;
        data = !indicator ? portfolio : attachPortfolioProduction(portfolio, period, [
          { storeId: indicator === 337 ? '3' : '1', period: months.monthly, value: 5 },
          { storeId: '2', period: months.history[1], value: 2 },
          { storeId: '4', period: months.monthly, value: 1 },
        ], period === '2026-09' ? [months.monthly] : months.accumulated, failed, indicator);
      }
    }
    if (personal && url.pathname.endsWith('/lojas')) data = { points: fixtures.slice(0,3).map((s,i) => ({
      ...s, id: 'sql-loja-'+(i+1), chaveLoja: String(i+1), kind: 'loja', lngLat: [s.lng,s.lat],
    })) };
    if (url.pathname.endsWith('production-heatmap/options')) data = { metrics, periods: [202610, 202609], currentPeriod: 202610 };
    if (url.pathname.endsWith('production-heatmap')) data = { metric: metrics.find(m => m.id === url.searchParams.get('metricId')), period: Number(url.searchParams.get('period')), rows: role === 'admin' ? rows : rows.slice(0, 1),
      municipalityCodes: ['2800308', '2804805', ...(secondUfStores ? ['2927408'] : [])],
      universeByUf: [{ uf: 'SE', storeCount: 4, municipalityCount: 2 }, { uf: 'BA', storeCount: secondUfStores, municipalityCount: 417 }],
      summary: { value: 10, producingStores: 1, storeCount: 4, municipalitiesWithData: 1, municipalityCount: 2, excludedStoresWithoutMunicipality: 0 } };
    if (url.pathname.endsWith('production-heatmap/stores')) {
      requests.push(Object.fromEntries(url.searchParams));
      if (pendingStores) await pendingStores;
      if (failNext) { failNext = false; return route.fulfill({ status: 500, json: { message: 'Falha simulada' } }); }
      const stores = fixtures.filter(store => !url.searchParams.has('municipalityCode') || store.municipalityCode === url.searchParams.get('municipalityCode'))
        .map(store => url.searchParams.get('metricId') === 'qtdTrxContabil' ? { ...store, value: 0, hasProduction: false, hasProductionLast4Months: false }
          : url.searchParams.get('period') === '202609' ? { ...store, value: 10, hasProduction: true, hasProductionLast4Months: true } : store);
      data = { stores, metric: metrics[0], period: Number(url.searchParams.get('period')), municipalityCode: url.searchParams.get('municipalityCode'), uf: 'SE', summary: { value: 10, storeCount: stores.length, producingStores: 1 } };
    }
    return route.fulfill({ json: data });
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.production-store-markers.local/${path.basename(html)}`);
  await page.waitForFunction(() => window.productionTestMap?.getLayer('region-overlay-lojas-cir'));
  if (territory) {
    const pet = page.locator('.mini-pet[data-ready="true"]');
    const controls = page.locator('[data-map-view-controls]');
    const meshButton = controls.getByRole('button', { name: /malha de municípios/ });
    await pet.waitFor();
    await meshButton.waitFor();
    await page.getByRole('button', { name: 'Reabrir painel Navegar', exact: true }).click();
    await page.getByRole('button', { name: 'Território de Atuação', exact: true }).click();
    const legend = controls.getByRole('button', { name: /^Legenda/ });
    await legend.waitFor();
    assert.equal(await controls.getByRole('button').count(), 1);
    assert.equal(await page.locator('.mini-pet').count(), 0);
    await page.getByText('Carregando visual do mapa...').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !window.productionTestMap.isMoving());
    console.log(await page.evaluate(() => {
      const gl = window.productionTestMap.getCanvas().getContext('webgl2');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'WebGL2';
    }));
    const { PNG } = createRequire(process.argv[2] ? path.resolve(process.argv[2]) : import.meta.url)('pngjs');
    // Only inspect the map itself, excluding button fills, panels and native scrollbars.
    const checkMap = async name => {
      const png = PNG.sync.read(await page.screenshot({ path: path.join(directory, name + '.png') }));
      const grey = [];
      for (let y = 100; y < png.height - 8; y += 4) {
        for (let x = 420; x < png.width - 8; x += 4) {
          const i = (y * png.width + x) * 4;
          if (png.data[i] === 241 && png.data[i+1] === 245 && png.data[i+2] === 249) grey.push([x, y]);
        }
      }
      const leaks = await page.evaluate(points => points.filter(([x,y]) =>
        document.elementFromPoint(x,y)?.closest('[data-map-canvas]')).slice(0, 5), grey);
      assert.deepEqual(leaks, [], name + ': fundo cinza exposto sobre o mapa');
    };
    for (const [index, name] of ['Mostrar agências no mapa', 'Mostrar Equipe Comercial', 'Mostrar lojas no mapa'].entries()) {
      await page.getByRole('button', { name, exact: true }).hover();
      await page.locator('[data-map-layer-menu][data-state="open"]').waitFor();
      await checkMap('menu-' + index);
      await page.mouse.move(920, 420);
      await page.locator('[data-map-layer-menu][data-state="open"]').waitFor({ state: 'hidden' });
      await checkMap('menu-closed-' + index);
    }
    await legend.click();
    await page.getByRole('button', { name: 'Mostrar todas', exact: true }).waitFor();
    const groups = page.getByRole('list', { name: 'Grupos no mapa' });
    await checkMap('legend-open');
    await groups.hover();
    await page.mouse.wheel(0, 500);
    await page.waitForFunction(() => document.querySelector('ul[aria-label="Grupos no mapa"]')?.scrollTop > 0);
    const legendPanel = page.locator('[data-territory-region-legend]');
    const header = legendPanel.getByRole('button', { name: 'Mostrar todas' });
    assert.ok((await header.boundingBox()).y >= (await legendPanel.boundingBox()).y);
    await checkMap('legend-scroll');
    await page.keyboard.press('Escape');
    await legendPanel.waitFor({ state: 'detached' });
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-map-view-controls] button');
      const rect = button?.getBoundingClientRect();
      return rect && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
    await controls.screenshot({ path: path.join(directory, 'territory-legend.png') });
    await checkMap('legend-closed');
    await page.getByRole('button', { name: 'Fechar território' }).click();
    await pet.waitFor();
    await meshButton.waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: menus e legenda sem faixas cinza, rolagem, malha e Expressinho restaurados ao fechar.');
  } else if (personal) {
    await page.getByRole('button', { name: 'Mostrar desempenho' }).click();
    await page.locator('.programs-hud__program').first().click();
    await page.getByRole('button', { name: 'Meu desempenho', exact: true }).click();
    await page.locator('.pade-team__agency-head').first().waitFor();
    const indicator = page.getByLabel('Meu indicador', { exact: true });
    const portfolio = page.getByRole('region', { name: 'Minha carteira' });
    const total = portfolio.locator('.pade-team__production .pade-team__production-totals > strong');
    const agencyTotal = portfolio.locator('.pade-team__agency-head .pade-team__production-totals > strong');
    const firstAgency = portfolio.getByRole('button', {name:'Lojas da agência 1', exact:true});
    const storeFilter = portfolio.getByLabel('Filtrar produção das lojas', { exact: true });
    assert.match(await total.innerText(), /^R\$\s8$/);
    assert.match(await agencyTotal.innerText(), /^R\$\s8$/);
    await firstAgency.click();
    assert.match(await portfolio.locator('.pade-team__store-production b').first().innerText(), /^R\$\s5$/);
    await firstAgency.click();
    assert.equal(await portfolio.getByRole('button', {name:/Modelo de insights/}).count(), 0);
    const toggle = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
    const rail = page.locator('[data-production-store-status]');
    const check = async (bands) => page.waitForFunction(expected => {
      const map = window.productionTestMap;
      const markers = map.getSource('region-overlay-lojas')?.serialize().data.features.map(f => f.properties.chave_loja).sort();
      const badges = map.getSource('planner-priority-badges')?.serialize().data.features.map(f => [f.properties.id, f.properties.priority_band]).sort();
      return JSON.stringify(markers) === JSON.stringify(Object.keys(expected)) &&
        JSON.stringify(badges) === JSON.stringify(Object.entries(expected).filter(([,v])=>v).map(([id,v])=>['sql-loja-'+id,v]));
    }, bands);
    await toggle.click();
    await rail.getByRole('button', { name: 'Todas as lojas: 3' }).waitFor();
    await check({ 1:'baixa', 2:'media', 3:'alta' });
    // A camada permanece ligada enquanto a câmera sai da área das lojas.
    const camera = await page.evaluate(() => {
      const map = window.productionTestMap;
      const original = { center: map.getCenter().toArray(), zoom: map.getZoom() };
      map.jumpTo({ center: [-46.63, -23.55], zoom: 12 });
      return original;
    });
    await rail.waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    await page.evaluate(view => { window.productionTestMap.jumpTo(view); }, camera);
    await rail.waitFor({ timeout: 5000 });
    for (const [label, band, id] of [['Sem produção nos 4 meses', 'alta', 3], ['Produção nos meses anteriores', 'media', 2], ['Produziu no mês', 'baixa', 1]]) {
      await rail.getByRole('button', { name: label + ': 1' }).click();
      await check({ [id]:band });
    }
    await chooseSelectValue(page, indicator, '337');
    await check({ 1:'alta', 2:'media', 3:'baixa' });
    assert.equal(await total.innerText(), '8 cartões');
    assert.equal(await agencyTotal.innerText(), '8 cartões');
    await page.getByRole('button', {name:'Mensal', exact:true}).click();
    assert.equal(await total.innerText(), '6 cartões');
    await chooseSelectValue(page, storeFilter, 'recent');
    await check({2:'media'});
    assert.equal(await portfolio.locator('.pade-team__store-production b').innerText(), '0 cartões');
    await chooseSelectValue(page, storeFilter, 'all');
    await check({ 1:'alta', 2:'media', 3:'baixa' });
    await page.getByRole('button', {name:'Acumulado', exact:true}).click();
    await page.waitForFunction(() => !window.productionTestMap.isMoving());
    await page.screenshot({ path: path.join(directory,'meu-desempenho.png') });
    const month = page.getByLabel('Mês do meu desempenho', { exact: true });
    await chooseSelectValue(page, month, '2026-09');
    await rail.waitFor({ state:'hidden' });
    await check({ 1:null, 2:null, 3:null });
    await portfolio.getByRole('button', { name: 'Tentar carregar produção novamente', exact: true }).click();
    await check({ 1:null, 2:null, 3:'baixa' });
    await rail.getByRole('button', { name: 'Todas as lojas: 3' }).waitFor();
    assert.equal(await rail.getByRole('button', { name: 'Sem produção nos 4 meses: 0' }).isDisabled(), true);
    await chooseSelectValue(page, month, '2026-10');
    await check({ 1:'alta', 2:'media', 3:'baixa' });
    await toggle.click();
    await rail.waitFor({ state:'hidden' });
    await toggle.click();
    await rail.waitFor();
    await chooseSelectValue(page, indicator, '75');
    await rail.waitFor({ state:'hidden' });
    await check({ 1:null, 2:null, 3:null });
    assert.equal(await total.count(), 0);
    assert.equal(await storeFilter.count(), 0);
    await firstAgency.waitFor();
    await portfolio.getByText('Produção por loja indisponível para este indicador.').waitFor();
    await chooseSelectValue(page, indicator, '270');
    await page.setViewportSize({width:390,height:840});
    await page.getByRole('button', {name:'Localizar carteira no mapa',exact:true}).click();
    await check({ 1:'baixa', 2:'media', 3:'alta' });
    await rail.waitFor();
    await page.getByRole('button',{name:'Reabrir meu desempenho'}).waitFor();
    await page.waitForFunction(() => !window.productionTestMap.isMoving() &&
      window.productionTestMap.getLayoutProperty('planner-priority-badges-bg','visibility') === 'visible');
    await rail.getByRole('button',{name:'Todas as lojas: 3'}).click();
    await rail.getByRole('button',{name:'Produziu no mês: 1'}).click();
    await check({ 1:'baixa' });
    await rail.getByRole('button',{name:'Todas as lojas: 3'}).click();
    await check({ 1:'baixa', 2:'media', 3:'alta' });
    await page.mouse.move(200,200);
    await page.screenshot({path:path.join(directory,'meu-desempenho-mobile.png')});
    assert.deepEqual(errors, []);
    console.log('PASS: Meu desempenho, indicador, cores, filtros, troca de produto e lojas sem coordenadas.');
  } else if (role !== 'admin') {
    const open = async () => {
      await page.getByRole('button', { name: 'Reabrir painel Navegar', exact: true }).click();
      const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/production-heatmap'));
      await page.getByRole('button', { name: 'Mapa de produção', exact: true }).click();
      await response;
      await page.locator('[aria-label="Filtros do mapa de produção"][aria-busy="false"]').waitFor();
    };
    await page.evaluate(() => {
      const map = window.productionTestMap;
      map.on('render', () => {
        if (map.getPaintProperty('br-states-choropleth', 'fill-opacity') === 0.72) window.paintedStates = true;
      });
    });
    await open();
    await page.getByRole('heading', { name: 'Mapa de produção Sergipe' }).waitFor();
    await page.waitForFunction(() => {
      const map = window.productionTestMap;
      const features = map.getSource('municipalities-context')?._data?.features;
      return !map.isMoving() && map.getZoom() > 4 && map.getFilter('br-states-selected')?.[2] === 'SE'
        && map.getPaintProperty('br-states-choropleth', 'fill-opacity') === 0
        && features?.some(f => f.properties.heatValue === 10 && f.properties.heatClass >= 0);
    });
    assert.equal(await page.evaluate(() => Boolean(window.paintedStates)), false);
    const clickRegion = async (lng, lat, layer, expected) => {
      const point = await page.evaluate(({ lng, lat, layer }) => {
        const map = window.productionTestMap;
        const { x, y } = map.project([lng, lat]);
        const props = map.queryRenderedFeatures([x, y], { layers: [layer] })[0]?.properties;
        const rect = map.getCanvas().getBoundingClientRect();
        return { x: x + rect.x, y: y + rect.y, id: props?.heatMunicipalityCode ?? props?.sigla };
      }, { lng, lat, layer });
      assert.equal(point.id, expected);
      await page.mouse.click(point.x, point.y);
    };
    await page.waitForFunction(() => window.productionTestMap.loaded());
    await clickRegion(-38.5, -10.9, 'br-states-hit', 'BA');
    assert.equal(await page.evaluate(() => window.productionTestMap.getFilter('br-states-selected')[2]), 'SE');
    await clickRegion(-37.5, -10.9, 'municipalities-context-fill', '2806701');
    const popup = page.locator('.production-heatmap-muni-popup');
    assert.equal(await popup.count(), 0);
    await clickRegion(-37.21, -10.77, 'municipalities-context-fill', '2804805');
    await popup.getByText('Nossa Senhora do Socorro').waitFor();
    await popup.locator('.mapboxgl-popup-close-button').click();
    const search = page.getByPlaceholder('Estado, município, agência ou loja...');
    await search.fill('Aracaju');
    await page.getByRole('option', { name: /Aracaju/ }).waitFor();
    for (const name of ['Bahia', 'Salvador', 'São Cristóvão']) {
      await search.fill(name);
      assert.equal(await page.getByRole('option', { name: new RegExp(name) }).count(), 0);
    }
    await search.fill('');
    await search.press('Escape');
    const metric = page.locator('#production-heatmap-metric');
    assert.match(await metric.innerText(), /Contas/);
    await page.getByRole('button', { name: 'Voltar à visão nacional' }).click();
    await metric.click();
    await page.getByRole('option', { name: 'Transações contábeis', exact: true }).click();
    await page.locator('[aria-label="Filtros do mapa de produção"][aria-busy="false"]').waitFor();
    await page.getByRole('heading', { name: 'Mapa de produção Brasil' }).waitFor();
    await page.getByRole('button', { name: 'Fechar mapa de produção' }).click();
    secondUfStores = 2;
    await open();
    await page.getByRole('heading', { name: 'Mapa de produção Brasil' }).waitFor();
    assert.match(await metric.innerText(), /Selecione uma produção/);
    await search.fill('Bahia');
    await page.getByRole('option', { name: /Bahia.*Estado/ }).click();
    await page.getByRole('heading', { name: 'Mapa de produção Bahia' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS:', role, 'com uma UF, retorno ao Brasil e segunda UF sem produção.');
  } else if (testSpread) {
    await page.getByText('Carregando visual do mapa...').waitFor({ state: 'hidden' });
    const center = agencies[0].lngLat;
    await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click();
    await page.waitForFunction(() => window.productionTestMap.getSource('region-overlay-lojas').serialize().data.features.length === 2);
    const storesOnly = await page.evaluate(center => {
      const map = window.productionTestMap;
      map.stop().jumpTo({ center, zoom: 6, pitch: 0 });
      return map.getSource('region-overlay-lojas').serialize().data.features.map(f => f.geometry.coordinates);
    }, center);
    assert.deepEqual(storesOnly, [center, center]);
    for (const name of ['Mostrar agências no mapa', 'Mostrar equipe de terceiros no mapa']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await page.mouse.move(5, 5);
    const sources = ['partner-network', 'region-overlay-agencias', 'region-overlay-lojas'];
    let displayedStore;
    await page.waitForFunction(ids => ids.every(id => window.productionTestMap.getSource(id)?.serialize().data.features.length), sources);
    for (const zoom of [6, 10, 6]) {
      await page.evaluate(({ center, zoom }) => { window.productionTestMap.stop().jumpTo({ center, zoom, pitch: 0 }); }, { center, zoom });
      await page.waitForFunction(ids => {
        const map = window.productionTestMap;
        return !map.isMoving() && ids.every(id => map.isSourceLoaded(id));
      }, sources);
      const { dots, radii } = await page.evaluate(ids => {
        const map = window.productionTestMap;
        const rect = map.getCanvas().getBoundingClientRect();
        return {
          dots: ids.flatMap(id => map.getSource(id).serialize().data.features.map(f => {
            const p = map.project(f.geometry.coordinates);
            return { kind: f.properties.kind, ll: f.geometry.coordinates, x: rect.x + p.x, y: rect.y + p.y };
          })),
          radii: ['partner-points', 'region-overlay-agencias-cir', 'region-overlay-lojas-cir']
            .map(id => map.getPaintProperty(id, 'circle-radius')),
        };
      }, sources);
      assert.deepEqual(radii[0], radii[1]);
      const corridor = ['==', ['get', 'route_role'], 'corridor'];
      assert.deepEqual(radii[2], ['interpolate', ['linear'], ['zoom'],
        3, ['case', corridor, 2.25, 3], 6, ['case', corridor, 3, 4],
        10, ['case', corridor, 4, 5.5], 14, ['case', corridor, 5.5, 8]]);
      assert.equal(dots.length, 7);
      if (zoom === 10) {
        for (const dot of dots) assert.deepEqual(dot.ll, center);
      } else {
        for (const [i, dot] of dots.entries()) {
          for (const next of dots.slice(i + 1)) {
            if (dot.kind === next.kind) assert.deepEqual(dot.ll, next.ll);
            else {
              const gap = dot.kind === 'loja' || next.kind === 'loja' ? 12 : 14;
              assert.ok(Math.hypot(dot.x - next.x, dot.y - next.y) >= gap - 0.01);
            }
          }
        }
        const store = dots.find(dot => dot.kind === 'loja');
        displayedStore = store;
        await page.waitForFunction(ll => {
          const map = window.productionTestMap;
          return map.queryRenderedFeatures(map.project(ll), { layers: ['region-overlay-lojas-cir'] }).length;
        }, store.ll);
        await page.screenshot({ path: path.join(directory, 'spread.png'), clip: { x: store.x - 80, y: store.y - 80, width: 160, height: 160 } });
      }
    }
    await page.mouse.click(displayedStore.x, displayedStore.y);
    await page.getByRole('button', { name: 'Fechar informações da loja', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: sete registros em cinco posições, tamanho padrão da loja, coordenadas restauradas e clique na loja deslocada.');
  } else if (testMarkers) {
    const button = name => page.getByRole('button', { name, exact: true });
    const agencyToggle = button('Mostrar agências no mapa');
    await button('Mostrar lojas no mapa').click();
    const clickPoint = async (point, shift = false) => {
      const layer = point.kind === 'loja' ? 'region-overlay-lojas-cir' : 'region-overlay-agencias-cir';
      await page.evaluate(() => window.productionTestMap.jumpTo({ center: [-37.05, -10.93], zoom: 12 }));
      await page.waitForFunction(({ layer, lngLat }) => {
        const map = window.productionTestMap;
        return map.queryRenderedFeatures(map.project(lngLat), { layers: [layer] }).length > 0;
      }, { layer, lngLat: point.lngLat });
      const pos = await page.evaluate(ll => {
        const map = window.productionTestMap, p = map.project(ll), rect = map.getCanvas().getBoundingClientRect();
        return [rect.x + p.x, rect.y + p.y];
      }, point.lngLat);
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.click(...pos);
      if (shift) await page.keyboard.up('Shift');
    };
    await clickPoint(shops[0]);
    const agencyRoute = button('Trajeto até a agência de relacionamento');
    await agencyRoute.waitFor();
    const card = page.getByRole('region', { name: /Produção da loja/ });
    const icon = await agencyRoute.boundingBox();
    const close = await button('Fechar informações da loja').boundingBox();
    assert.ok(icon.width === icon.height && icon.width <= 32 && icon.y === close.y && icon.x < close.x);
    assert.equal(await card.getByText(/Shift/).count(), 0);
    assert.equal(await card.evaluate(el => getComputedStyle(el).overflowY), 'visible');
    await card.screenshot({ path: path.join(directory, 'store-selected.png') });
    await agencyRoute.click();
    const result = page.getByText(/De carro ·/);
    await result.waitFor();
    await card.screenshot({ path: path.join(directory, 'store-route.png') });
    assert.deepEqual(directions, [[shops[0].lngLat, agencies[0].lngLat]]);
    const assertLineOnly = async () => {
      await page.waitForFunction(() => window.productionTestMap.getSource('visit-route')?.serialize().data.features.some(f => f.geometry.type === 'LineString'));
      assert.deepEqual(await page.evaluate(() => window.productionTestMap.getSource('visit-route').serialize().data.features.map(f => f.geometry.type)), ['LineString']);
    };
    await assertLineOnly();
    const checkAgencies = async expected => {
      await page.waitForFunction(codes => {
        const map = window.productionTestMap;
        const features = map.getSource('region-overlay-agencias')?.serialize().data.features;
        return features?.length === codes.length && codes.every(code =>
          features.some(f => f.properties.cod_ag === code));
      }, expected.map(agency => agency.codAg));
    };
    await checkAgencies([agencies[0]]);
    await page.waitForFunction(({ lngLat, codAg }) => {
      const map = window.productionTestMap;
      return map.queryRenderedFeatures(map.project(lngLat), { layers: ['region-overlay-agencias-cir'] })
        .some(f => f.properties.cod_ag === codAg);
    }, agencies[0]);
    assert.equal(await agencyToggle.getAttribute('aria-pressed'), 'false');
    await agencyToggle.click();
    await checkAgencies(agencies);
    await agencyToggle.click();
    await checkAgencies([agencies[0]]);
    await button('Limpar trajeto').click();
    await checkAgencies([]);
    await agencyToggle.click();
    await checkAgencies(agencies);
    await clickPoint(shops[1], true);
    await result.waitFor();
    assert.deepEqual(directions[1], shops.map(s => s.lngLat));
    await assertLineOnly();
    const pending = page.waitForRequest(request => request.url().includes('/directions/v5/'));
    await clickPoint(agencies[1], true);
    await pending;
    await page.getByText('Calculando trajeto…').waitFor();
    await clickPoint(agencies[0]);
    await button('Lojas no raio').waitFor();
    await delayedRoute();
    await result.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !window.productionTestMap.getLayer('visit-route-line'));
    const agencyCard = page.getByRole('region', { name: /Detalhes da agência 1234/ });
    const commercial = agencyCard.getByText('Atendimento comercial', { exact: true });
    const counter = label => agencyCard.getByText(label, { exact: true }).locator('..').locator('strong');
    await agencyCard.getByText('13', { exact: true }).waitFor();
    assert.equal(await counter('Lojas').innerText(), '13');
    assert.equal(await counter('Lojas ativas').innerText(), '4');
    await counter('No mapa').filter({ hasText: /^1$/ }).waitFor();
    assert.ok(!(await agencyCard.getByText('Ana Souza').isVisible()));
    await agencyCard.screenshot({ path: path.join(directory, 'agency-compact.png') });
    await commercial.click();
    for (const name of ['Ana Souza', 'Bruno Oliveira', 'Maria Silva']) assert.ok(await agencyCard.getByText(name).isVisible());
    await agencyCard.screenshot({ path: path.join(directory, 'agency-expanded.png') });
    await commercial.press('Enter');
    assert.ok(!(await agencyCard.getByText('Ana Souza').isVisible()));
    const toggleStores = button('Mostrar lojas no mapa');
    await toggleStores.click();
    assert.equal(await counter('No mapa').count(), 0);
    assert.equal(await counter('Lojas ativas').innerText(), '4');
    await toggleStores.click();
    const retail = page.getByRole('checkbox', { name: 'Varejo', exact: true });
    await retail.click();
    await counter('No mapa').filter({ hasText: /^0$/ }).waitFor();
    assert.equal(await counter('Lojas').innerText(), '13');
    assert.equal(await counter('Lojas ativas').innerText(), '4');
    await retail.click();
    await page.keyboard.press('Escape');
    await counter('No mapa').filter({ hasText: /^1$/ }).waitFor();
    const radius = button('Lojas no raio');
    await radius.click();
    const range = page.getByRole('slider', { name: 'Raio em quilômetros' });
    await page.waitForFunction(() => window.productionTestMap.getSource('agency-radius')?.serialize().data.features[0]?.properties.radius_km === 10);
    await page.getByText(/2 lojas no raio/).waitFor();
    await page.screenshot({ path: path.join(directory, 'agency-radius.png') });
    await range.press('Home');
    await page.waitForFunction(() => window.productionTestMap.getSource('agency-radius')?.serialize().data.features[0]?.properties.radius_km === 1);
    await page.getByText(/0 lojas no raio/).waitFor();
    await radius.click();
    await page.waitForFunction(() => !window.productionTestMap.getSource('agency-radius').serialize().data.features.length);
    assert.equal(directions.length, 3);
    assert.equal(await result.count(), 0);
    await clickPoint(shops[0], true);
    await result.waitFor();
    assert.deepEqual(directions[3], [agencies[0].lngLat, shops[0].lngLat]);
    await assertLineOnly();
    for (const origin of [agencies[0], shops[0]]) {
      await button('Limpar trajeto').click();
      if (origin.kind === 'loja') await clickPoint(origin);
      await page.waitForFunction(() => !window.productionTestMap.isMoving());
      const hit = await page.evaluate(() => {
        const map = window.productionTestMap, rect = map.getCanvas().getBoundingClientRect();
        const p = [Math.round(rect.width / 2), Math.round(rect.height / 3)];
        return { x: rect.x + p[0], y: rect.y + p[1], destination: map.unproject(p).toArray() };
      });
      const count = directions.length;
      await page.keyboard.down('Shift');
      await page.mouse.click(hit.x, hit.y);
      await page.keyboard.up('Shift');
      await result.waitFor();
      await page.waitForFunction(() => window.productionTestMap.getSource('visit-route')?.serialize().data.features.length === 2);
      const features = await page.evaluate(() => window.productionTestMap.getSource('visit-route').serialize().data.features);
      assert.deepEqual(features[1].geometry, { type: 'Point', coordinates: hit.destination });
      assert.equal(features[1].properties.markerColor, '#2563eb');
      assert.deepEqual(directions.slice(count), [[origin.lngLat, hit.destination]]);
      await button('Ponto no mapa').click();
      const dialog = page.getByRole('dialog', { name: 'Editar destino' });
      await dialog.getByRole('textbox').fill('Rua Teste');
      await page.getByRole('option', { name: /Rua Teste/ }).click();
      await dialog.getByRole('button', { name: 'Recalcular trajeto' }).click();
      await button('Rua Teste, 123').waitFor();
      assert.deepEqual(directions.slice(count + 1), [[origin.lngLat, address]]);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: trajetos e raio');
  } else {
  const pet = page.locator('.mini-pet');
  const navigator = page.locator('[data-tutorial="main-navigation"]');
  const reopenNavigator = page.getByRole('button', { name: 'Reabrir painel Navegar', exact: true });
  const viewControls = page.locator('[data-map-view-controls]');
  await pet.waitFor();
  await viewControls.waitFor();
  await reopenNavigator.click();
  await page.getByRole('button', { name: 'Mapa de produção', exact: true }).click();
  const brazilHeading = page.getByRole('heading', { name: 'Mapa de produção Brasil', exact: true });
  const stateHeading = page.getByRole('heading', { name: 'Mapa de produção Sergipe', exact: true });
  const municipalityHeading = page.getByRole('heading', { name: 'Mapa de produção Aracaju', exact: true });
  await brazilHeading.waitFor();
  await pet.waitFor({ state: 'detached' });
  await navigator.waitFor({ state: 'detached' });
  await viewControls.waitFor({ state: 'detached' });
  const filters = page.getByRole('region', { name: 'Filtros do mapa de produção' });
  const checkProductionCenter = async (panelOpen) => {
    const expected = (page.viewportSize().width - (panelOpen ? 480 : 0)) / 2;
    await page.waitForFunction((center) => {
      const bar = document.querySelector('[data-tutorial="production-filters"]').getBoundingClientRect();
      return Math.abs(bar.x + bar.width / 2 - center) < 1;
    }, expected);
    const title = await stateHeading.boundingBox();
    assert.ok(Math.abs(title.x + title.width / 2 - expected) < 1, 'título centralizado com a barra de filtros');
  };
  await filters.getByRole('button', { name: 'Voltar ao menu Navegar' }).waitFor();
  const closeProduction = filters.getByRole('button', { name: 'Fechar mapa de produção' });
  await closeProduction.waitFor();
  const period = page.getByRole('combobox', { name: 'Período da produção' });
  assert.equal(await page.getByRole('slider', { name: 'Período da produção' }).count(), 0);
  await page.locator('#production-heatmap-metric').click();
  await page.getByRole('option', { name: 'Contas', exact: true }).click();
  const toggle = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
  const rail = page.getByRole('complementary', { name: 'Situação das lojas do indicador', exact: true });
  const assertCounts = async (total, green, yellow, red) => {
    await rail.getByRole('button', { name: `Todas as lojas: ${total}`, exact: true }).waitFor();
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
  let releaseStores;
  pendingStores = new Promise(resolve => { releaseStores = resolve; });
  const fetching = page.waitForRequest(req => new URL(req.url()).pathname.endsWith('/production-heatmap/stores'));
  await toggle.click();
  await fetching;
  assert.equal(await rail.count(), 0, 'o farol aguarda os marcadores durante a consulta');
  releaseStores();
  pendingStores = undefined;
  await assertCounts(3, 1, 1, 1);
  assert.ok(await page.evaluate(() => window.productionTestMap.queryRenderedFeatures({ layers: ['region-overlay-lojas-cir'] }).length > 0));
  await assertMap([['sql-loja-green', 'baixa'], ['sql-loja-yellow', 'media'], ['sql-loja-red', 'alta']]);
  assert.equal(await page.evaluate(() => window.productionTestMap.getLayer('planner-priority-badges-bg').minzoom), 0, 'badges já visíveis no zoom de abertura');
  assert.equal(requests.at(-1).scope, 'brazil');
  await rail.getByRole('button', { name: 'Sem produção nos 4 meses: 1', exact: true }).click();
  await assertMap([['sql-loja-red', 'alta']]);
  await rail.getByRole('button', { name: 'Todas as lojas: 3', exact: true }).click();
  await assertMap([['sql-loja-green', 'baixa'], ['sql-loja-yellow', 'media'], ['sql-loja-red', 'alta']]);
  const search = page.getByPlaceholder('Estado, município, agência ou loja...');
  await search.fill('Sergipe');
  await page.getByRole('option', { name: /Sergipe.*Estado/ }).click();
  await stateHeading.waitFor();
  const backBrazil = filters.getByRole('button', { name: 'Voltar à visão nacional', exact: true });
  const beforePeriod = await period.getAttribute('data-select-value');
  await backBrazil.click();
  await brazilHeading.waitFor();
  await page.waitForFunction(() => {
    const map = window.productionTestMap;
    return !map.isMoving() && Math.abs(map.getZoom() - 3.85) < 0.01
      && map.getFilter('br-states-dim')?.[2] === '__none__'
      && map.getPaintProperty('br-states-choropleth', 'fill-opacity') === 0.72;
  });
  assert.equal(await period.getAttribute('data-select-value'), beforePeriod);
  assert.match(await page.locator('#production-heatmap-metric').innerText(), /Contas/);
  await search.fill('Sergipe');
  await page.getByRole('option', { name: /Sergipe.*Estado/ }).click();
  await stateHeading.waitFor();
  await assertCounts(3, 1, 1, 1);
  assert.equal(requests.at(-1).uf, 'SE');
  const checkMetricSummary = async (container, expected) => {
    const summary = container.locator('dl').filter({ has: page.getByText('Contas', { exact: true }) });
    await summary.locator('dd').filter({ hasText: new RegExp('^' + expected + '$') }).waitFor();
  };
  await checkMetricSummary(page.locator('[data-tutorial="production-summary"]'), 10);
  // O caminho antigo do ranking também continua exibindo os badges e o card.
  await page.getByRole('button', { name: /lojas com produção, .*Ver detalhamento/ }).click();
  await checkMetricSummary(page.getByRole('dialog', { name: 'Lojas por município' }), 10);
  await page.getByRole('button', { name: /Ver ranking das lojas produtoras/ }).click();
  await checkMetricSummary(page.getByRole('dialog', { name: 'Lojas de SE' }), 20);
  await assertCounts(3, 1, 1, 1);
  await checkProductionCenter(true);
  await page.getByRole('button', { name: 'Minimizar painel de lojas', exact: true }).click();
  await checkProductionCenter(false);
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
  await period.click();
  await page.getByRole('option').and(page.locator('[data-select-value="202609"]')).click();
  await assertCounts(3, 3, 0, 0);
  assert.equal(requests.at(-1).period, '202609');
  await period.click();
  await page.getByRole('option').and(page.locator('[data-select-value="202610"]')).click();
  await assertCounts(3, 1, 1, 1);
  const municipalities = filters.getByRole('button', { name: 'Municípios', exact: true });
  const municipalityList = page.getByRole('dialog', { name: 'Lojas por município', exact: true });
  await municipalities.click();
  await municipalityList.getByRole('button', { name: /Aracaju/ }).click();
  await checkMetricSummary(page.getByRole('dialog', { name: 'Aracaju' }), 20);
  await assertCounts(2, 1, 1, 0);
  await municipalityHeading.waitFor();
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
  await municipalities.click();
  await municipalityList.waitFor();
  await stateHeading.waitFor();
  await page.getByRole('button', { name: 'Fechar painel de lojas', exact: true }).click();
  await checkProductionCenter(false);
  await page.waitForFunction(() => !window.productionTestMap.isMoving());
  const municipalityPoint = await page.evaluate(() => {
    const map = window.productionTestMap;
    const point = map.project([-37.09, -10.96]);
    const bounds = map.getCanvas().getBoundingClientRect();
    return { x: point.x + bounds.x, y: point.y + bounds.y };
  });
  await page.mouse.click(municipalityPoint.x, municipalityPoint.y);
  await page.getByRole('button', { name: 'Selecionar Aracaju', exact: true }).click();
  await page.getByRole('dialog', { name: 'Aracaju', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Fechar painel de lojas', exact: true }).click();
  await search.fill('Aracaju');
  await page.getByRole('option', { name: /Aracaju.*Município/ }).click();
  await municipalityHeading.waitFor();
  failNext = true;
  await toggle.click();
  const retryStores = page.getByRole('button', { name: 'Tentar carregar situação das lojas novamente', exact: true });
  await retryStores.waitFor();
  assert.equal(await rail.count(), 0, 'a falha exibe apenas a ação de tentar novamente');
  await retryStores.click();
  await assertCounts(2, 1, 1, 0);
  assert.equal(requests.at(-1).municipalityCode, '2800308', 'o botão também respeita o município selecionado pela busca');
  await closeProduction.click();
  await pet.waitFor();
  await reopenNavigator.waitFor();
  await page.getByRole('button', { name: 'Mostrar malha de municípios' }).click();
  await search.fill('Sergipe');
  await page.getByRole('option', { name: /Sergipe.*Estado/ }).click();
  for (const origin of ['Sergipe', 'Aracaju']) {
    if (origin === 'Aracaju') {
      await search.fill(origin);
      await page.getByRole('option', { name: /Aracaju.*Município/ }).click();
    }
    const heading = page.locator('#expresso-panel-title').filter({ hasText: origin });
    await heading.waitFor();
    await page.getByRole('button', { name: /Mapa de produção.*Concentração/ }).click();
    await closeProduction.click();
    await heading.waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('PASS: indicador no botão de lojas, Brasil/UF/município, ranking existente, cores/contagens/filtros, troca de produto, ocultação/reabertura, erro/retry e card à esquerda em 1440/390/320px. App/WebGL reais, API simulada.');
  }
} catch (error) {
  console.log(error, errors);
  console.log('Últimos escopos solicitados:', requests.slice(-4));
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(html), unlink(app)]);
}
