// App e WebGL reais; API e mapa base simulados. Argumentos opcionais: runtime Playwright e Chromium.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.store-status-ui.local');
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.tsx');
const closedLayer = 'region-overlay-lojas-closed-badge';
const blockedLayer = 'region-overlay-lojas-blocked-badge';
const storeLayer = 'region-overlay-lojas-cir';
const seat = { id: 'seat-1', kind: 'supervisor', nome: 'Supervisão 1', commercialLevel: 'supervisor',
  chaveEntidade: 1, chaveCoordenacao: 1, chaveGerenciaArea: 1, lngLat: [-46.9, -22.63] };
const agency = { id: 'agency-1', kind: 'agencia', nome: 'Agência 1', codAg: '1', lngLat: [-46.1, -23.35] };
const stores = [
  { id: 'closed', nome: 'Encerrada', lngLat: [-47, -23], dataEncerramentoBacen: '2026-08-01', dataBloqueio: '2026-07-15' },
  { id: 'blocked', nome: 'Bloqueada', lngLat: [-46.5, -23], dataEncerramentoBacen: null, dataBloqueio: '2026-07-15' },
  { id: 'active', nome: 'Ativa', lngLat: [-46, -23], dataEncerramentoBacen: null, dataBloqueio: null },
  { id: 'inactive', nome: 'Sem atividade', lngLat: [-46.25, -23], hasPortfolioActivity: false },
  { id: 'future', nome: 'Encerramento futuro', lngLat: [-46.75, -23], tipoPosto: 'Exclusivo', dataEncerramentoBacen: '2099-01-01' },
].map(store => ({ kind: 'loja', tipoPosto: 'Tradicional', hasPortfolioActivity: true,
  codAg: store.id === 'blocked' ? '2' : '1', ...store }));
let server; let browser; let page;
try {
  await mkdir(directory, { recursive: true });
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../src/App'; import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        super({...options, center:[-46.5,-23], zoom:8, localFontFamily:'Arial',
          style:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#cbd5e1'}}]}});
        window.storeStatusMap = this;
      }
    };
    history.replaceState(null,'','/');
    createRoot(document.getElementById('root')).render(<App/>);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null }, define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''),
    'import.meta.env.VITE_FEATURE_NOTIFICATIONS': JSON.stringify('false'),
  } });
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    // Reproduz a preferência antiga que deixava lojas sem identificação.
    localStorage.setItem('mapa-comercial:closed-store-badges-visible', '0');
    localStorage.setItem('mapa-comercial:tutorial-progress', JSON.stringify({ schemaVersion: 1, tutorials: {
      'first-steps': { tutorialId: 'first-steps', version: 3, currentStep: 0, status: 'skipped', updatedAt: new Date().toISOString() },
    } }));
  });
  await page.route('https://**', route => route.abort());
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let data = { items: [], points: [], data: [] };
    if (url.pathname === '/api/auth/me') data = { user: { role: 'admin', funcional: 'store-status-test', nome: 'Teste', isAdmin: true,
      scope: { gerenciasArea: [], coordenacoes: [], supervisoes: [] } } };
    if (url.pathname === '/api/map/sedes') data = { points: [seat] };
    if (url.pathname === '/api/map/agencias') data = { points: [agency] };
    if (url.pathname === '/api/map/lojas') data = { points: stores.filter(store =>
      !url.searchParams.has('codAg') || store.codAg === url.searchParams.get('codAg')) };
    if (url.pathname.endsWith('/areas-supervisao')) data = { type: 'FeatureCollection', features: [] };
    if (url.pathname === '/api/pade/desempenho') data = { period: '2026-10', availablePeriods: ['2026-10'], scope: { type: 1, label: 'Equipe', entities: [] }, programs: [] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  const visibility = async expected => page.waitForFunction(({ layers, expected }) => {
    const map = window.storeStatusMap;
    return map?.getStyle()?.layers && layers.every(id => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') === expected);
  }, { layers: [storeLayer, closedLayer, blockedLayer], expected });
  const assertBadges = async () => {
    await visibility('visible');
    // A visibilidade muda antes do término da colocação assíncrona dos símbolos.
    await page.waitForFunction(layers => layers.every(id =>
      window.storeStatusMap.queryRenderedFeatures({ layers: [id] }).length > 0
    ), [closedLayer, blockedLayer]);
    const ids = await page.evaluate(({ closedLayer, blockedLayer }) => {
      const map = window.storeStatusMap;
      return [closedLayer, blockedLayer].map(id => [...new Set(map.queryRenderedFeatures({ layers: [id] }).map(f => f.properties.id))].sort());
    }, { closedLayer, blockedLayer });
    assert.deepEqual(ids, [['closed'], ['blocked']], 'encerramento tem prioridade; lojas ativas não recebem avisos');
  };
  const expectStores = ids => page.waitForFunction(expected => {
    const features = window.storeStatusMap.getSource('region-overlay-lojas')?.serialize()?.data?.features;
    return features?.map(f => f.properties.id).sort().join(',') === expected;
  }, ids.sort().join(','));
  const clickMarker = async (layer, marker) => {
    const position = await page.waitForFunction(({ layer, marker }) => {
      const map = window.storeStatusMap;
      if (!map.loaded() || map.isMoving()) return;
      const p = map.project(marker.lngLat);
      if (!map.queryRenderedFeatures(p, { layers: [layer] }).some(f => f.properties.id === marker.id)) return;
      const rect = map.getCanvas().getBoundingClientRect();
      return [rect.x + p.x, rect.y + p.y];
    }, { layer, marker });
    await page.mouse.click(...await position.jsonValue());
  };
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.store-status-ui.local/index.html`);
    await visibility('none');
    const eye = page.getByRole('button', { name: /identificação de lojas encerradas e bloqueadas/ });
    assert.equal(await eye.getAttribute('aria-pressed'), 'true');
    const toggle = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
    await toggle.click();
    await expectStores(['active', 'blocked', 'future']);
    const menu = page.getByRole('group', { name: 'Tipos de lojas' });
    await menu.getByRole('button', { name: 'Configurar exibição de lojas' }).click();
    const activeOnly = menu.getByRole('radio', { name: 'Somente lojas ativas' });
    const all = menu.getByRole('radio', { name: 'Todas as lojas (geral)' });
    assert.equal(await activeOnly.isChecked(), true);
    const exclusive = menu.getByRole('checkbox', { name: 'Exclusivo' });
    await exclusive.click();
    await expectStores(['active', 'blocked']);
    await all.check();
    await expectStores(['active', 'blocked', 'closed', 'inactive']);
    await activeOnly.check();
    await expectStores(['active', 'blocked']);
    await exclusive.click();
    await expectStores(['active', 'blocked', 'future']);
    await all.check();
    await expectStores(stores.map(store => store.id));
    await assertBadges();
    await eye.click();
    await page.waitForFunction(({ storeLayer, closedLayer, blockedLayer }) => {
      const map = window.storeStatusMap;
      return map.loaded() && map.getLayoutProperty(storeLayer, 'visibility') === 'visible'
        && [closedLayer, blockedLayer].every(id => map.getLayoutProperty(id, 'visibility') === 'none')
        && map.queryRenderedFeatures({ layers: [storeLayer] }).length > 0;
    }, { storeLayer, closedLayer, blockedLayer });
    assert.equal(await eye.getAttribute('aria-pressed'), 'false');
    await eye.click();
    await assertBadges();
    await eye.click();
    await toggle.click();
    await visibility('none');
    await toggle.click();
    await assertBadges();
    assert.equal(await eye.getAttribute('aria-pressed'), 'true', 'reabrir lojas restaura a identificação');
    if (width === 1440) {
      await menu.getByRole('button', { name: 'Configurar exibição de lojas' }).click();
      await activeOnly.check();
      await toggle.click();
      await page.getByRole('button', { name: 'Mostrar Equipe Comercial', exact: true }).click();
      await page.keyboard.press('Escape');
      await Promise.all([
        page.waitForRequest(request => new URL(request.url()).searchParams.get('chaveSupervisao') === '1'
          && new URL(request.url()).pathname === '/api/map/lojas'),
        clickMarker('region-overlay-supervisores-cir', seat),
      ]);
      await expectStores(['active', 'blocked', 'future']);
      await Promise.all([
        page.waitForRequest(request => new URL(request.url()).searchParams.get('codAg') === '1'
          && new URL(request.url()).pathname === '/api/map/lojas'),
        clickMarker('region-overlay-agencias-cir', agency),
      ]);
      await expectStores(['active', 'future']);
      await toggle.hover();
      await menu.getByRole('button', { name: 'Configurar exibição de lojas' }).click();
      await all.check();
      await expectStores(['active', 'future', 'closed', 'inactive']);
      await activeOnly.check();
      await expectStores(['active', 'future']);
    }
    console.log('OK', width);
  }
  assert.deepEqual(errors, []);
  console.log('Passaram os filtros de atividade e tipo, os cliques em supervisão e agência e os avisos de situação. App e WebGL reais com API simulada.');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.allSettled([unlink(html), unlink(app)]);
}
