// Integration smoke test: real App/Index/MapComponent, with local auth/data and an offline basemap.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chooseSelectValue } from './ui-select.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.mini-pet-app.local');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
let server; let browser; let page;
const metric = (target, delivered) => ({ target, delivered, percentage: delivered / target * 100, gap: delivered - target, status: 'ok' });
const credit = { indicator: 272, label: 'Crédito concedido', unit: 'currency_millions', positionIndicator: false, monthly: metric(1000, 200), accumulated: metric(2000, 900) };
const accounts = { ...credit, indicator: 270, label: 'Contas', unit: 'quantity_thousands', monthly: metric(100, 110), accumulated: metric(200, 190) };
let failTeam = false;
let userRole = 'supervisor';
try {
  await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../src/App'; import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        super({ ...options, localFontFamily: 'Arial', style: { version: 8, glyphs: 'https://example.test/fonts/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#dcecf0' } }] } });
      }
    };
    history.replaceState(null, '', '/');
    localStorage.setItem('mapa-comercial:tutorial-progress', JSON.stringify({ schemaVersion: 1, welcomed: ['pet-test:supervisor', 'pet-test:coordenador'], tutorials: { 'first-steps': { tutorialId: 'first-steps', version: 3, currentStep: 0, status: 'skipped', updatedAt: new Date().toISOString() } } }));
    createRoot(document.getElementById('root')).render(<App />);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''), 'import.meta.env.VITE_FEATURE_NOTIFICATIONS': JSON.stringify('false') } });
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**', (route) => route.abort());
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let data = { items: [], points: [], data: [] };
    if (url.pathname === '/api/auth/me') data = { user: { role: userRole, funcional: 'pet-test', nome: 'Prévia Expressinho', isAdmin: false, scope: { gerenciasArea: [1], coordenacoes: [1], supervisoes: [1] } } };
    else if (url.pathname === '/api/pade/desempenho') data = { period: '2026-10', availablePeriods: ['2026-10', '2026-09'], scope: { type: 3, label: 'Supervisão', entities: [{ entityKey: 1, label: 'Minha supervisão' }] }, programs: [{ ...credit, id: 'credit', title: credit.label, color: '#276b54', items: [] }] };
    else if (url.pathname === '/api/pade/equipe') {
      if (failTeam) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Dados temporariamente indisponíveis.' }) });
      const product = Number(url.searchParams.get('indicator')) === 270 ? accounts : credit;
      data = { period: url.searchParams.get('period') ?? '2026-10', availablePeriods: ['2026-10', '2026-09'], entity: { entityType: 3, entityKey: 1, label: 'Minha supervisão', name: 'Prévia Expressinho', roleLabel: 'Gerente Comercial' },
        product: url.searchParams.get('period') === '2026-09' ? { ...product, monthly: { ...product.monthly, status: 'missing_previous' }, accumulated: { ...product.accumulated, status: 'incomplete_history' } } : product,
        items: [], coordinations: [], indicators: [{ indicator: 272, label: credit.label }, { indicator: 270, label: accounts.label }],
        coverage: { monthly: { total: 0, evaluable: 0, achieved: 0, unavailable: 0 }, accumulated: { total: 0, evaluable: 0, achieved: 0, unavailable: 0 } },
        paceApplicable: true, paceCalendar: { asOfDate: '2026-10-15', totalBusinessDays: 20, elapsedBusinessDays: 10, remainingBusinessDays: 10 } };
    } else if (url.pathname === '/api/pade/carteira') data = { generatedAt: new Date().toISOString(), basis: 'current', agencies: [], summary: { agencyCount: 0, storeCount: 0, unmappedAgencyCount: 0, unmappedStoreCount: 0 } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.clock.install();
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.mini-pet-app.local/index.html`);
  await page.locator('[data-map-workspace] .mini-pet[data-ready="true"]').waitFor();
  const pet = page.getByRole('button', { name: 'Conversar com Expressinho' });
  await page.clock.fastForward(60000);
  await page.waitForFunction(() => document.querySelector('.mini-pet')?.getAttribute('data-state') === 'walking');
  const start = await pet.boundingBox();
  await page.waitForTimeout(750);
  const end = await pet.boundingBox();
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y) > 8, 'pet must autonomously walk inside the authenticated App');
  assert.equal(end.y, start.y, 'ordinary walking in the real App stays horizontal');
  await page.getByRole('button', { name: 'Mostrar desempenho', exact: true }).click();
  await page.waitForTimeout(1500);
  const petBounds = await pet.boundingBox();
  const hudBounds = await page.locator('.programs-hud').boundingBox();
  const overlap = !(petBounds.x + petBounds.width <= hudBounds.x || petBounds.x >= hudBounds.x + hudBounds.width || petBounds.y + petBounds.height <= hudBounds.y || petBounds.y >= hudBounds.y + hudBounds.height);
  if (overlap) assert.equal(await pet.evaluate(node=>getComputedStyle(node).pointerEvents), 'none', 'automatic hand contact does not block the real HUD');
  // Exercise the actual 650px HUD rather than inferring integration from a
  // smaller fixture. No movement/jump interaction occurs during the crossing.
  await page.evaluate(()=>{Math.random=()=>0;});
  const now = new Date(); await page.clock.install({time:now}); await page.clock.pauseAt(new Date(+now+1000));
  await page.evaluate(() => {
    window.realClimbPhases = new Set(); window.realClimbLandedLeft = false;
    const mover = document.querySelector('.mini-pet__mover');
    new MutationObserver(() => {
      if (mover.dataset.crossing) window.realClimbPhases.add(mover.dataset.crossing);
      if (mover.dataset.crossing === 'land' && mover.getBoundingClientRect().right <= document.querySelector('.programs-hud').getBoundingClientRect().left) window.realClimbLandedLeft = true;
    }).observe(mover, { attributes: true, attributeFilter: ['data-crossing'] });
  });
  let landed = false; let capturedPull = false;
  for(let step=0;step<1500;step++) {
    if(step%80===0)await page.mouse.move(10+step%3,20);
    await page.clock.runFor(500);
    const sample = await page.evaluate(()=> {
      const root=document.querySelector('.mini-pet');const mover=root.querySelector('.mini-pet__mover');const hud=document.querySelector('.programs-hud');
      const box=mover.getBoundingClientRect();const h=hud.getBoundingClientRect();const workspace=root.parentElement.getBoundingClientRect();
      return {x:box.x,y:box.y,crossing:mover.dataset.crossing,traversing:root.dataset.traversing==='true',floor:Number(root.dataset.floorY)+workspace.y,left:h.x,right:h.right,top:h.top,state:root.dataset.state,landedLeft:window.realClimbLandedLeft};
    });
    if(sample.traversing) {
      if(!capturedPull&&sample.crossing==='pull'&&sample.x<sample.right+20&&sample.x>sample.left-80){capturedPull=true;await page.screenshot({path:path.join(directory,'actual-hud-climb.png')});}
    } else assert.equal(sample.y,sample.floor,'real App returns to its floor outside climbing');
    if(sample.landedLeft&&!sample.traversing&&sample.x+72<=sample.left){landed=true;break;}
  }
  assert.ok(landed,'the Expressinho crosses the actual HUD and lands on its other side');
  assert.deepEqual(new Set(await page.evaluate(()=>[...window.realClimbPhases])),new Set(['prepare','reach','pull','cross','descend','land']));
  await page.clock.resume();
  await pet.click();
  await page.getByRole('dialog', { name: 'Expressinho', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Pular', exact: true }).count(), 0, 'autonomous companion has no jump command');
  assert.equal(await page.getByRole('button', { name: 'Conversar', exact: true }).count(), 0, 'autonomous companion has no reaction command');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-jumping'), 'false', 'opening preferences does not trigger a jump');
  await page.screenshot({ path: path.join(directory, 'desktop.png') });
  await page.keyboard.press('Escape');
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    await page.waitForTimeout(1600);
    assert.equal(await pet.isVisible(), true, `pet visible on ${width}px`);
    const rect = await pet.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width);
    await pet.click();
    const menu = await page.getByRole('dialog', { name: 'Expressinho', exact: true }).boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= width && menu.y >= 81);
    await page.screenshot({ path: path.join(directory, `desktop-${width}.png`) });
    await page.keyboard.press('Escape');
    await page.evaluate(()=>document.activeElement instanceof HTMLElement&&document.activeElement.blur());
    await page.mouse.move(0,0);
    const samples=[];const instant=new Date();await page.clock.install({time:instant});await page.clock.pauseAt(new Date(+instant+1000));
    for(let step=0;step<180;step++){
      await page.clock.runFor(500);
      samples.push(await pet.boundingBox());
    }
    assert.ok(Math.max(...samples.map(s=>s.x))-Math.min(...samples.map(s=>s.x))>100, `Expressinho continues walking on ${width}px desktop with the HUD open`);
    await page.clock.resume();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
  await page.getByRole('button', { name: 'Meu desempenho', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Meu desempenho', exact: true });
  const insights = panel.getByRole('region', { name: 'Insights do Expressinho' });
  await panel.locator('.pade-team__summary').waitFor();
  assert.equal(await insights.count(), 0, 'personal result has no Expressinho advice card');
  assert.match(await panel.locator('.pade-team__summary').textContent(), /45%.*FaltamR\$ 1\.100/s);
  await pet.click();
  const conversation = page.getByRole('dialog', { name: 'Expressinho', exact: true });
  assert.match(await conversation.textContent(), /Crédito concedido · Acumulado/);
  assert.match(await conversation.textContent(), /Faltam R\$ 1\.100/);
  await conversation.getByRole('button', { name: 'Próximo insight' }).click();
  assert.match(await conversation.textContent(), /R\$ 80 por dia/);
  await page.screenshot({ path: path.join(directory, 'expressinho-insights.png') });
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    await page.waitForTimeout(1200);
    const bounds = await conversation.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y >= 81 && bounds.y + bounds.height <= 768, `insight conversation fits ${width}px desktop`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Mensal', exact: true }).click();
  assert.match(await panel.locator('.pade-team__summary').textContent(), /20%.*FaltamR\$ 800/s);
  await chooseSelectValue(page, panel.getByRole('combobox', { name: 'Meu indicador' }), 270);
  await panel.locator('.pade-team__remaining--card').getByText('Meta atingida', { exact: true }).waitFor();
  assert.equal(await insights.count(), 0);
  await pet.click(); assert.match(await conversation.textContent(), /Contas · Mensal.*Meta atingida/s);
  await page.keyboard.press('Escape');
  await chooseSelectValue(page, panel.getByRole('combobox', { name: 'Mês do meu desempenho' }), '2026-09');
  await panel.getByText('Falta o mês anterior para calcular a visão mensal.', { exact: true }).waitFor();
  assert.doesNotMatch(await panel.locator('.pade-team__summary').textContent(), /Meta atingida|Faltam/);
  failTeam = true;
  await chooseSelectValue(page, panel.getByRole('combobox', { name: 'Meu indicador' }), 272);
  await panel.getByRole('alert').waitFor();
  assert.equal(await insights.count(), 0, 'request failure removes stale insight');
  await pet.click(); assert.equal(await conversation.getByRole('region', { name: 'Insights do Expressinho' }).count(), 0);
  await page.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Fechar meu desempenho' }).click();
  assert.equal(await page.locator('.mini-pet').getAttribute('data-insights'), 'false');
  userRole = 'coordenador'; failTeam = false;
  await page.reload();
  await page.locator('.mini-pet[data-ready="true"]').waitFor();
  await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
  await page.getByRole('button', { name: 'Ver equipe', exact: true }).click();
  await page.getByRole('complementary', { name: 'Desempenho da equipe', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.pade-team__body')?.getAttribute('aria-busy') === 'false');
  assert.equal(await page.getByRole('region', { name: 'Insights do Expressinho' }).count(), 0, 'team totals are not described as the user’s personal result');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-insights'), 'false');
  assert.deepEqual(errors, []);
  console.log('Expressinho integrado: caminhada horizontal e escalada do HUD real; desktop 1440/1366/1024px; insights do painel mensal/acumulado, troca de indicador/mês, meta atingida, histórico incompleto, falha e fechamento sem dados antigos; sem erros. APIs e basemap simulados.');
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close();
  await server?.close();
  await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
