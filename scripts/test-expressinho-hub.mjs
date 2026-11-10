import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.expressinho-hub.local');
await mkdir(directory, { recursive: true });
const html = path.join(directory, 'index.html'), entry = path.join(directory, 'app.tsx');
let server, browser, page;
const metric = (delivered, target) => ({ target, delivered, percentage: delivered / target * 100, gap: delivered - target, status: 'ok' });
const product = { indicator: 272, label: 'Crédito concedido', unit: 'currency_millions', positionIndicator: false, monthly: metric(200, 1000), accumulated: metric(900, 2000) };
try {
  await writeFile(html, '<html lang="pt-BR"><body style="margin:0"><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(entry, `
    import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
    import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
    import {ProgramsHud} from '../src/components/ProgramsHud';
    import MiniPet from '../src/components/mini-pet/MiniPet';
    import {buildExpressinhoReport} from '../src/lib/expressinhoInsights';
    import {collectExpressinhoObstacles} from '../src/lib/expressinhoObstacles';
    import '../src/index.css';
    const user={role:'supervisor',funcional:'hub-test',nome:'Teste',isAdmin:false,scope:{gerenciasArea:[1],coordenacoes:[1],supervisoes:[1]}};
    const product=${JSON.stringify(product)};
    function App(){
      const [insights,setInsights]=useState(false);
      const report=buildExpressinhoReport({period:'2026-11',product,paceApplicable:true,paceCalendar:{asOfDate:'2026-11-09',totalBusinessDays:20,elapsedBusinessDays:10,remainingBusinessDays:10}},'monthly','hub-test');
      return <QueryClientProvider client={client}><header style={{height:80,padding:16}}><button onClick={()=>setInsights(v=>!v)}>Alternar contexto dos indicadores</button></header>
        <main data-map-workspace style={{position:'relative',height:'calc(100vh - 80px)',overflow:'hidden',background:'#dcecf0'}}>
          <ProgramsHud user={user}/><div data-map-bottom-controls style={{position:'absolute',right:16,bottom:16,width:58,height:150,background:'white'}}><button>2D</button></div>
          <div style={{position:'absolute',right:220,bottom:120,width:150,height:60,opacity:0}}><div data-hidden-ghost style={{width:150,height:60,background:'white'}}><button>Invisível</button></div></div>
          <div className="mapboxgl-canvas-container" style={{position:'absolute',inset:0,pointerEvents:'none'}}><div data-map-marker style={{position:'absolute',right:350,bottom:150,width:120,height:50,background:'red'}}><button>Marcador</button></div></div>
          <div style={{position:'absolute',right:300,bottom:0,width:80,height:0,overflow:'hidden'}}><div style={{width:80,height:130,background:'white'}}><button>Recortado</button></div></div>
          <MiniPet performance={insights?report:null}/>
        </main></QueryClientProvider>;
    }
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    window.hubObstacles=()=>collectExpressinhoObstacles(document.querySelector('main'),document.querySelector('.mini-pet'));
    createRoot(document.getElementById('root')).render(<App/>);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } });
  await server.listen();
  browser = await chromium.launch({ headless: true });
  const errors = [];
  for (const width of [1440, 1024]) {
    page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => { localStorage.setItem('mapa-programas-hud-oculto', '0'); Math.random = () => 0; });
    await page.route('**/api/pade/desempenho*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ period: '2026-11', availablePeriods: ['2026-11'], scope: { type: 3, label: 'Supervisão', entities: [{ entityKey: 1, label: 'Minha supervisão' }] }, programs: [{ ...product, id: 'credit', title: product.label, color: '#276b54', items: [] }] }) }));
    const time = new Date(); await page.clock.install({ time }); await page.clock.pauseAt(new Date(+time + 1000));
    const dataLoaded = page.waitForResponse(response => response.url().includes('/api/pade/desempenho'));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.expressinho-hub.local/index.html`);
    await page.locator('.mini-pet[data-ready="true"]').waitFor();
    await dataLoaded; await page.clock.runFor(250);
    await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
    await page.mouse.move(10, 10);
    await page.locator('.programs-hud__detail').waitFor();
    await page.clock.runFor(1500);
    const geometry = await page.evaluate(() => {
      const workspace = document.querySelector('main').getBoundingClientRect();
      const bounds = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left - workspace.left, right: r.right - workspace.left, top: r.top - workspace.top }; };
      return { bar: bounds('.programs-hud'), detail: bounds('.programs-hud__detail'), obstacles: window.hubObstacles() };
    });
    assert.ok(!geometry.obstacles.some(rect => rect.left === width - 370 && rect.right === width - 220), 'opacity-zero ancestors never create an invisible platform');
    assert.ok(!geometry.obstacles.some(rect => rect.left === width - 470 && rect.right === width - 350), 'map marker artwork is not a platform');
    assert.ok(!geometry.obstacles.some(rect => rect.left === width - 380 && rect.right === width - 300), 'clipped content is not a platform');
    const samples = []; let jumped = false, reachedUpper = false, reachedLeft = false, returnedRight = false;
    // Ordinary activity occurs in the application header, never on the character.
    for (let step = 0; step < 960; step++) {
      if (step % 80 === 0) await page.mouse.move(10 + step % 3, 10);
      await page.clock.runFor(500);
      const sample = await page.evaluate(() => {
        const root = document.querySelector('.mini-pet'), mover = root.querySelector('.mini-pet__mover');
        const r = mover.getBoundingClientRect(), w = root.parentElement.getBoundingClientRect();
        return { x: r.left - w.left, y: r.top - w.top, pose: mover.dataset.pose, phase: mover.dataset.crossing, traversing: root.dataset.traversing === 'true', supported: mover.dataset.supported === 'true', supportTop: Number(mover.dataset.supportTop), inactive: root.dataset.inactive, speech: root.querySelector('[data-autonomous-speech]')?.textContent };
      });
      samples.push(sample);
      assert.equal(sample.inactive, 'false');
      assert.notEqual(sample.pose, 'resting', 'active users never trigger automatic sleep');
      assert.equal(sample.speech, undefined, 'no repeated generic greetings without indicator context');
      assert.ok(sample.x >= 12 && sample.x + 72 <= width - 12 && sample.y >= 12);
      if (!sample.traversing && sample.y < 712) assert.ok(sample.supported, 'elevated positions always have a real platform');
      jumped ||= sample.traversing;
      reachedUpper ||= sample.supported && Math.abs(sample.supportTop - geometry.detail.top) < 1;
      reachedLeft ||= sample.x + 72 < geometry.bar.left;
      returnedRight ||= reachedLeft && !sample.traversing && sample.x >= geometry.bar.right + 10;
      if (reachedUpper && reachedLeft && returnedRight && step > 240) break;
    }
    await writeFile(path.join(directory, `samples-${width}.json`), JSON.stringify(samples));
    assert.ok(jumped && reachedUpper && reachedLeft && returnedRight, `expanded real HUD is traversed in both directions, not trapped on one side (${width}px): ${JSON.stringify({ geometry, final: samples.at(-1) })}`);
    assert.ok(Math.max(...samples.map(s => s.x)) - Math.min(...samples.map(s => s.x)) > 450);
    await page.screenshot({ path: path.join(directory, `expanded-${width}.png`) });
    await writeFile(path.join(directory, `samples-${width}.json`), JSON.stringify(samples));
    if (process.argv.includes('--movement-only')) { await page.close(); page = null; continue; }

    // Stop interacting with the application: finish any jump, then sleep in place.
    await page.clock.runFor(140000);
    assert.equal(await page.locator('.mini-pet').getAttribute('data-inactive'), 'true');
    assert.equal(await page.locator('.mini-pet').getAttribute('data-state'), 'resting');
    const resting = await page.locator('.mini-pet__mover').boundingBox();
    await page.clock.runFor(30000);
    assert.deepEqual(await page.locator('.mini-pet__mover').boundingBox(), resting);
    const sleepingBody = await page.getByRole('button', { name: 'Conversar com Expressinho', exact: true }).boundingBox();
    await page.mouse.move(sleepingBody.x + 36, sleepingBody.y + 40);
    await page.clock.runFor(100);
    assert.equal(await page.locator('.mini-pet').getAttribute('data-inactive'), 'false');
    assert.notEqual(await page.locator('.mini-pet').getAttribute('data-state'), 'resting');

    const pet = page.getByRole('button', { name: 'Conversar com Expressinho', exact: true });
    const dragTo = async (x, y) => {
      const before = await pet.boundingBox(), workspace = await page.locator('main').boundingBox();
      await page.mouse.move(before.x + 36, before.y + 40);
      await page.mouse.down();
      await page.mouse.move(workspace.x + x + 36, workspace.y + y + 40, { steps: 12 });
      assert.equal(await page.locator('.mini-pet').getAttribute('data-dragging'), 'true');
      const held = await pet.boundingBox();
      assert.ok(Math.abs(held.x - workspace.x - x) < 2 && Math.abs(held.y - workspace.y - y) < 2, 'drag follows the cursor without snapping back');
      await page.mouse.up();
      await page.clock.runFor(1500);
      assert.equal(await page.locator('.mini-pet').getAttribute('data-dragging'), 'false');
      assert.equal(await page.locator('.mini-pet').getAttribute('data-falling'), 'false');
      assert.equal(await page.getByRole('dialog', { name: 'Expressinho', exact: true }).count(), 0, 'drag release never opens the conversation');
      return pet.boundingBox();
    };
    const workspace = await page.locator('main').boundingBox();
    const floorDrop = await dragTo(20, 120);
    assert.ok(Math.abs(floorDrop.y - workspace.y - 712) < 1, 'releasing over empty space lands on the usual floor');
    const roofDrop = await dragTo((geometry.detail.left + geometry.detail.right) / 2 - 36, 120);
    assert.ok(Math.abs(roofDrop.y - workspace.y - (geometry.detail.top - 106)) < 1, 'releasing above a HUD lands on its visible surface');
    await pet.click(); await page.getByRole('dialog', { name: 'Expressinho', exact: true }).waitFor();
    await page.keyboard.press('Escape'); await page.mouse.move(10, 10);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedDrop = await dragTo(20, 120);
    assert.ok(Math.abs(reducedDrop.y - workspace.y - 712) < 1, 'manual relocation remains usable with reduced motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    if (width === 1440) {
      await page.getByRole('button', { name: 'Alternar contexto dos indicadores' }).click();
      await page.mouse.move(10, 10);
      let previousSpeech = null; const starts = [];
      for (let step = 0; step < 1000; step++) {
        if (step % 80 === 0) await page.mouse.move(10 + step % 3, 10);
        await page.clock.runFor(500);
        const speech = await page.evaluate(() => document.querySelector('[data-autonomous-speech]')?.textContent ?? null);
        if (speech && !previousSpeech) starts.push({ time: step * 500, text: speech });
        previousSpeech = speech;
        assert.ok(!speech || /20%|R\$ 80 por dia/.test(speech));
      }
      assert.equal(starts.length, 2, 'two distinct indicator insights are spoken, then remain quiet');
      assert.ok(starts[1].time - starts[0].time >= 120000);
      assert.notEqual(starts[0].text, starts[1].text);
      await page.getByRole('button', { name: 'Alternar contexto dos indicadores' }).click();
      await page.getByRole('button', { name: 'Alternar contexto dos indicadores' }).click();
      await page.mouse.move(10, 10);
      for (let step = 0; step < 400; step++) {
        if (step % 80 === 0) await page.mouse.move(10 + step % 3, 10);
        await page.clock.runFor(500);
        assert.equal(await page.locator('[data-autonomous-speech]').count(), 0, 'reopening unchanged context never repeats the same insight');
      }
    }
    await page.getByRole('button', { name: 'Ocultar desempenho', exact: true }).click();
    await page.mouse.move(10, 10); await page.clock.runFor(1500);
    const collapsed = await page.evaluate(() => {
      const w = document.querySelector('main').getBoundingClientRect(), r = document.querySelector('.programs-hud__restore').getBoundingClientRect();
      return { left: r.left - w.left, right: r.right - w.left, top: r.top - w.top, obstacles: window.hubObstacles() };
    });
    assert.ok(collapsed.right - collapsed.left < 300, 'collapsed HUD exposes only its restore button');
    assert.ok(collapsed.obstacles.some(rect => rect.left === collapsed.left && rect.right === collapsed.right && rect.top === collapsed.top));
    assert.ok(!collapsed.obstacles.some(rect => rect.left === geometry.bar.left && rect.right === geometry.bar.right), 'the full transparent collapsed wrapper is not a platform');
    await page.close(); page = null;
  }
  assert.deepEqual(errors, []);
  console.log('Expressinho: HUD real atravessado em 1440/1024px, sem plataformas invisíveis; arrastar e soltar no chão ou nas barras, movimento reduzido; sono por inatividade e retorno por interação; indicadores sem repetição. APIs simuladas.');
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(html), unlink(entry)]);
}
