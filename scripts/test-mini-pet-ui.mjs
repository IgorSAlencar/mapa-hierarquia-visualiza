// Exercita o companheiro real em um mapa isolado, sem login, API ou gravação de dados.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.mini-pet-ui.local');
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
const errors = [];
let browser; let server; let page;
await mkdir(directory, { recursive: true });

const character = (target) => target.getByRole('button', { name: 'Conversar com Expressinho', exact: true });
const dialog = (target) => target.getByRole('dialog', { name: 'Expressinho', exact: true });
const ready = (target) => target.locator('.mini-pet[data-ready="true"]').waitFor({ state: 'visible' });
const state = async (target, value) => {
  if (value === 'walking') await target.clock.fastForward(60000);
  return target.waitForFunction((next) => document.querySelector('.mini-pet')?.dataset.state === next, value);
};
const intersects = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
async function assertStationary(target, label, duration = 450) {
  const before = await character(target).boundingBox();
  await target.waitForTimeout(duration);
  const after = await character(target).boundingBox();
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1, label);
}
async function checkAutonomousLife(target, url, withInsights = false) {
  target.on('pageerror', (error) => errors.push(error.message));
  await target.addInitScript(() => {
    let seed = 4817;
    Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  });
  const instant = new Date('2026-10-04T15:00:00Z');
  await target.clock.install({ time: instant });
  await target.clock.pauseAt(new Date(instant.valueOf() + 1000));
  await target.goto(url);
  await ready(target);
  const samples = []; const states = new Set(); let speechSeen = false; let jumpSeen = false;
  const speechStarts = [];
  // Ordinary header activity keeps the application awake; no character commands occur.
  for (let step = 0; step < (withInsights ? 1200 : 900); step += 1) {
    if(step%80===0)await target.mouse.move(10+step%3,20);
    await target.clock.runFor(500);
    const sample = await target.evaluate(() => {
      const pet = document.querySelector('.mini-pet__character');
      const root = document.querySelector('.mini-pet');
      const speech = document.querySelector('[data-autonomous-speech]');
      const rect = pet.getBoundingClientRect();
      const workspace = root.parentElement.getBoundingClientRect();
      const speechRect = speech?.getBoundingClientRect();
      const overlap = [...document.querySelectorAll('[data-test-obstacle]')].some((element) => {
        const box = element.getBoundingClientRect();
        return rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
      });
      return {
        x: rect.x, y: rect.y, state: root.dataset.state, jumping: root.dataset.jumping === 'true',
        speech: speech?.textContent?.trim(), speechPointerEvents: speech ? getComputedStyle(speech).pointerEvents : null,
        speechInside: !speechRect || (speechRect.left >= workspace.left && speechRect.right <= workspace.right + 1 && speechRect.top >= workspace.top && speechRect.bottom <= workspace.bottom + 1),
        inside: rect.left >= workspace.left && rect.right <= workspace.right + 1 && rect.top >= workspace.top && rect.bottom <= workspace.bottom + 1,
        overlap, crossing: root.dataset.traversing === 'true', floorY: Number(root.dataset.floorY) + workspace.y,
        controlPointerEvents: getComputedStyle(pet).pointerEvents,
      };
    });
    samples.push(sample); states.add(sample.state);
    assert.notEqual(sample.state, 'resting', 'active users do not trigger scheduled sleep');
    if(!withInsights)assert.equal(sample.speech, undefined, 'no generic automatic greeting');
    assert.ok(sample.inside, 'autonomous pet stays inside the workspace');
    if (sample.overlap) assert.ok(sample.crossing && sample.controlPointerEvents === 'none', 'only automatic hand contact can overlap controls, with click-through enabled');
    if (!sample.crossing) assert.ok(Math.abs(sample.y - sample.floorY) < 1, 'ordinary movement stays on the floor lane');
    if (sample.speech) {
      if (!samples.at(-2)?.speech) speechStarts.push((step + 1) * 500);
      if (withInsights) {
        assert.match(sample.speech, /Crédito concedido · Mensal · outubro de 2026/);
        assert.match(sample.speech, /Faltam R\$ 800|R\$ 80 por dia/);
      }
      assert.equal(sample.speechPointerEvents, 'none', 'spontaneous speech never captures map clicks');
      assert.equal(sample.speechInside, true, 'spontaneous speech stays readable inside the map');
      if (!speechSeen) await target.screenshot({ path: path.join(directory, 'desktop-autonomous-speech.png') });
      speechSeen = true;
    }
    if (sample.jumping && !jumpSeen) {
      await target.screenshot({ path: path.join(directory, 'desktop-autonomous-jump.png') });
      jumpSeen = true;
    }
    if (!withInsights && step >= 100 && ['walking', 'waving', 'climbing'].every((pose) => states.has(pose)) && jumpSeen) break;
  }
  const range = (axis) => Math.max(...samples.map((sample) => sample[axis])) - Math.min(...samples.map((sample) => sample[axis]));
  assert.ok(range('x') > 100, `autonomous horizontal travel exceeds 100px (observed ${range('x').toFixed(1)})`);
  assert.ok(range('y') > 50, `vertical displacement clears this 44px HUD (observed ${range('y').toFixed(1)})`);
  for (const pose of ['walking', 'waving', 'climbing']) assert.ok(states.has(pose), `${pose} happens without commands`);
  assert.ok(jumpSeen && (!withInsights || speechSeen), 'jumping and contextual insights happen without character commands');
  if (withInsights) {
    assert.ok(speechStarts.length >= 2, 'performance insights appear autonomously');
    for (let index = 1; index < speechStarts.length; index++) assert.ok(speechStarts[index] - speechStarts[index - 1] >= 120000, 'performance insights preserve the two-minute speech interval');
  }
  await writeFile(path.join(directory, 'autonomy-samples.json'), JSON.stringify({ states: [...states], rangeX: range('x'), rangeY: range('y'), samples }, null, 2));
  await target.emulateMedia({ reducedMotion: 'reduce' });
  await target.clock.runFor(100);
  const stopped = await character(target).boundingBox();
  await target.clock.runFor(30000);
  const after = await character(target).boundingBox();
  assert.ok(Math.hypot(after.x - stopped.x, after.y - stopped.y) < 1, 'reduced motion stops autonomous travel for 30 virtual seconds');
  assert.equal(await target.locator('.mini-pet').getAttribute('data-jumping'), 'false', 'reduced motion prevents spontaneous jumping');
  assert.equal(await target.locator('.mini-pet__sprite').evaluate((element) => getComputedStyle(element).animationName), 'none');
}
async function assertPlacement(target, includeMenu = false) {
  const bounds = await character(target).boundingBox();
  const workspace = await target.locator('[data-map-workspace]').boundingBox();
  assert.ok(bounds.x >= workspace.x && bounds.x + bounds.width <= workspace.x + workspace.width + 1, 'pet stays inside horizontal workspace bounds');
  assert.ok(bounds.y >= workspace.y && bounds.y + bounds.height <= workspace.y + workspace.height + 1, 'pet stays inside vertical workspace bounds');
  for (const obstacle of await target.locator('[data-test-obstacle]:visible').all()) {
    assert.ok(!intersects(bounds, await obstacle.boundingBox()), 'pet leaves map controls and panels accessible');
  }
  assert.equal(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal viewport overflow');
  if (includeMenu) {
    const menu = await dialog(target).boundingBox();
    assert.ok(menu.x >= workspace.x && menu.x + menu.width <= workspace.x + workspace.width + 1, 'conversation stays inside horizontal workspace bounds');
    assert.ok(menu.y >= workspace.y && menu.y + menu.height <= workspace.y + workspace.height + 1, 'conversation is not clipped by workspace');
  }
}
async function watch(target) {
  target.on('pageerror', (error) => errors.push(error.message));
  await target.addInitScript(() => {
    const frames = new Set(); const intervals = new Set();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const interval = window.setInterval.bind(window);
    const clear = window.clearInterval.bind(window);
    window.requestAnimationFrame = (callback) => {
      const id = request((time) => { frames.delete(id); callback(time); });
      frames.add(id); return id;
    };
    window.cancelAnimationFrame = (id) => { frames.delete(id); cancel(id); };
    window.setInterval = (...args) => { const id = interval(...args); intervals.add(id); return id; };
    window.clearInterval = (id) => { intervals.delete(id); clear(id); };
    window.petResourceCounts = () => ({ frames: frames.size, intervals: intervals.size });
  });
}

try {
  await writeFile(htmlFile, '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Expressinho · prévia de integração</title></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React, { StrictMode, useEffect, useState } from 'react';
    import { createRoot } from 'react-dom/client';
    import MiniPet from '../src/components/mini-pet/MiniPet';
    import { buildExpressinhoReport } from '../src/lib/expressinhoInsights';
    import '../src/index.css';
    function App() {
      const [mounted, setMounted] = useState(new URLSearchParams(location.search).get('mounted') !== '0');
      const [panel, setPanel] = useState(false);
      const [report] = useState(() => new URLSearchParams(location.search).has('insights') ? buildExpressinhoReport({
        period: '2026-10', product: { indicator: 272, label: 'Crédito concedido', unit: 'currency_millions', positionIndicator: false,
          monthly: { target: 1000, delivered: 200, percentage: 20, status: 'ok' }, accumulated: { target: 2000, delivered: 900, percentage: 45, status: 'ok' } },
        paceApplicable: true, paceCalendar: { asOfDate: '2026-10-15', totalBusinessDays: 20, elapsedBusinessDays: 10, remainingBusinessDays: 10 }
      }, 'monthly', 'preview') : null);
      useEffect(() => { window.petHarness = { setMounted, setPanel }; }, []);
      return <><style>{\`
        * { box-sizing: border-box; } body { margin: 0; color: #334155; font-family: Inter, system-ui, sans-serif; }
        .preview-header { height: 81px; padding: 16px 24px; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid #e2e8f0; background: #fff; }
        .preview-header strong { display: block; font-size: 15px; color: #0f172a; } .preview-header small { font-size: 11px; color: #64748b; }
        .preview-logo { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: #0369a1; color: #fff; }
        .preview-map { position: relative; height: calc(100vh - 81px); overflow: hidden; background-color: #eaf0ef; background-image: linear-gradient(22deg, transparent 46%, #fff9 46.2%, #fff9 47%, transparent 47.2%), linear-gradient(111deg, transparent 36%, #fff9 36.2%, #fff9 36.8%, transparent 37%), linear-gradient(155deg, transparent 62%, #d1e3e7 62.2%, #d1e3e7 65%, transparent 65.2%); }
        .preview-region { position: absolute; inset: 12% 22% 15% 17%; border: 1px solid #bad1c6; border-radius: 38% 52% 23% 39%; background: #d8e6d6aa; transform: rotate(-12deg); pointer-events: none; }
        .preview-location { position: absolute; top: 40%; left: 47%; font-size: 11px; color: #738879; }
        .preview-marker { position: absolute; top: 45%; left: 52%; width: 28px; height: 28px; border: 3px solid #fff; border-radius: 50%; background: #0284c7; color: #fff; box-shadow: 0 2px 8px #33415533; }
        .preview-topline { position: absolute; left: 16px; top: 16px; padding: 9px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fffc; font-size: 11px; }
        .programs-hud { position: absolute; bottom: 22px; left: 45%; display: flex; gap: 8px; align-items: center; width: 220px; height: 44px; padding: 8px 12px; border: 1px solid #e2e8f0; border-radius: 12px; background: white; box-shadow: 0 2px 8px #3341550d; font-size: 11px; }
        .preview-controls { position: absolute; right: 12px; bottom: 22px; display: flex; gap: 6px; height: 44px; width: 88px; padding: 5px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; }
        .preview-controls button { width: 34px; border-radius: 7px; border: 0; background: #f1f5f9; color: #475569; }
        .preview-panel { position: absolute; right: 0; bottom: 0; width: min(380px, 90%); height: 280px; padding: 24px; background: #fff; border: 1px solid #cbd5e1; border-radius: 16px 0 0 0; }
      \`}</style>
        <header className="preview-header"><span className="preview-logo">M</span><div><strong>Mapa de atuação</strong><small>Prévia local · Expressinho</small></div></header>
        <main data-map-workspace className="preview-map">
          <div className="preview-region" data-expressinho-ignore /><span className="preview-location">São Paulo</span>
          <div className="preview-topline">Visão geral dos territórios</div>
          <button type="button" className="preview-marker" aria-label="Ponto do mapa" onClick={() => { window.mapClicks = (window.mapClicks || 0) + 1; }}>•</button>
          <div className="programs-hud" data-test-obstacle><span style={{ color: '#16a34a' }}>●</span> Programas no mapa</div>
          <div className="preview-controls" data-map-bottom-controls data-test-obstacle><button aria-label="Ampliar mapa">+</button><button aria-label="Reduzir mapa">−</button></div>
          {panel && <section className="preview-panel" role="dialog" aria-label="Detalhes da loja" data-test-obstacle><strong>Detalhes da loja</strong></section>}
          {mounted && <MiniPet performance={report} />}
        </main>
      </>;
    }
    createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  browser = await chromium.launch({ headless: true });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/.mini-pet-ui.local/index.html`;
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await checkAutonomousLife(page, url);
  await page.close();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await checkAutonomousLife(page, url + '?insights=1', true);
  await page.close();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await watch(page);
  await page.clock.install();
  await page.goto(url);
  await ready(page);
  const spriteAlpha = await page.locator('.mini-pet__sprite').evaluate(async (element) => {
    const image = new Image();
    image.src = getComputedStyle(element).backgroundImage.slice(5, -2);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let transparent = 0; let opaque = 0;
    for (let offset = 3; offset < pixels.length; offset += 4) {
      if (pixels[offset] === 0) transparent += 1;
      if (pixels[offset] >= 200) opaque += 1;
    }
    return { transparent, opaque, total: canvas.width * canvas.height };
  });
  assert.ok(spriteAlpha.transparent / spriteAlpha.total > 0.2, 'sprite sheet has a transparent cutout background');
  assert.ok(spriteAlpha.opaque / spriteAlpha.total > 0.05, 'sprite sheet contains visible character pixels');
  await state(page, 'walking');
  const start = await character(page).boundingBox();
  await page.waitForTimeout(600);
  const end = await character(page).boundingBox();
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y) > 8, 'active pet walks across the map');
  await character(page).hover();
  await state(page, 'idle');
  await assertStationary(page, 'hover stops the pet for easy interaction');
  await assertPlacement(page);
  await page.screenshot({ path: path.join(directory, 'desktop-pet.png'), animations: 'disabled' });
  await character(page).screenshot({ path: path.join(directory, 'pet-1x.png'), animations: 'disabled', scale: 'css' });

  await character(page).click();
  await dialog(page).waitFor();
  assert.equal(await character(page).getAttribute('aria-expanded'), 'true');
  assert.equal(await page.getByRole('button', { name: 'Pular', exact: true }).count(), 0, 'no manual jump command');
  assert.equal(await page.getByRole('button', { name: 'Conversar', exact: true }).count(), 0, 'no command for cycling spontaneous reactions');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-jumping'), 'false', 'clicking pet opens preferences without triggering a jump');
  await assertStationary(page, 'conversation stops locomotion');
  await assertPlacement(page, true);
  await page.screenshot({ path: path.join(directory, 'desktop-conversation.png'), animations: 'disabled' });
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(1400);
    await assertPlacement(page, true);
    if (viewport.height === 768) await page.screenshot({ path: path.join(directory, 'laptop-conversation.png'), animations: 'disabled' });
  }
  await page.keyboard.press('Escape');
  await dialog(page).waitFor({ state: 'detached' });
  assert.equal(await character(page).evaluate((element) => element === document.activeElement), true, 'Escape returns focus to pet');
  await page.keyboard.press('Enter');
  await dialog(page).waitFor();
  await page.getByRole('button', { name: 'Pausar passeio', exact: true }).click();
  await state(page, 'resting');
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: 'Ponto do mapa', exact: true }).click();
  assert.equal(await page.evaluate(() => window.mapClicks), 1, 'transparent pet layer does not block map clicks');
  await assertStationary(page, 'paused pet stays in place');
  await page.reload();
  await ready(page);
  await state(page, 'resting');
  await assertStationary(page, 'pause preference survives reload', 1800);
  await character(page).click();
  await page.getByRole('button', { name: 'Retomar passeio', exact: true }).click();
  await page.getByRole('button', { name: 'Ponto do mapa', exact: true }).click();
  await state(page, 'walking');
  await character(page).click();
  await page.getByRole('button', { name: 'Minimizar Expressinho', exact: true }).click();
  const restore = page.getByRole('button', { name: 'Mostrar Expressinho', exact: true });
  await restore.waitFor();
  assert.equal(await character(page).count(), 0);
  assert.equal(await restore.evaluate((element) => element === document.activeElement), true, 'hide preserves keyboard access through restore control');
  await page.reload();
  await ready(page);
  await restore.waitFor();
  await restore.click();
  await character(page).waitFor();

  await page.evaluate(() => window.petHarness.setPanel(true));
  await page.waitForTimeout(1400);
  await assertPlacement(page);
  await page.evaluate(() => window.petHarness.setPanel(false));
  await page.waitForTimeout(1400);

  // Changing the system preference while the component is mounted also stops movement.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Ponto do mapa', exact: true }).click();
  await page.locator('.mini-pet[data-motion-paused="true"]').waitFor();
  await assertStationary(page, 'reduced motion disables walking and freezes any ongoing climb', 1800);
  await character(page).click();
  assert.equal(await page.locator('.mini-pet__sprite').evaluate((element) => getComputedStyle(element).animationName), 'none');
  assert.equal(await page.locator('.mini-pet__shadow').evaluate((element) => getComputedStyle(element).animationName), 'none');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-jumping'), 'false');
  await page.getByText('Movimento reduzido do sistema ativo. Meu passeio está desativado.').waitFor();
  await page.getByRole('button', { name: 'Ativar movimento do Expressinho', exact: true }).click();
  await page.getByRole('button', { name: 'Ponto do mapa', exact: true }).click();
  await state(page, 'walking');
  const enabledStart = await character(page).boundingBox();
  await page.waitForTimeout(650);
  const enabledEnd = await character(page).boundingBox();
  assert.ok(Math.hypot(enabledEnd.x - enabledStart.x, enabledEnd.y - enabledStart.y) > 8, 'explicit pet motion choice overrides reduced motion without changing the system');
  // The actor may reach a panel during this check and switch from walking to climbing.
  const enabledFrame = await page.locator('.mini-pet__mover').evaluate(node => `${node.dataset.pose}:${node.dataset.pose === 'climbing' ? node.dataset.climbFrame : node.dataset.walkFrame}`);
  await page.waitForFunction(before => {
    const node = document.querySelector('.mini-pet__mover');
    const pose = node?.dataset.pose;
    return ['walking', 'climbing'].includes(pose) && `${pose}:${pose === 'climbing' ? node.dataset.climbFrame : node.dataset.walkFrame}` !== before;
  }, enabledFrame, { timeout: 10000 });
  await page.reload();
  await ready(page);
  await state(page, 'walking');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-motion-override'), 'true', 'pet motion choice survives reload');
  await character(page).click();
  await page.getByRole('button', { name: 'Usar movimento do sistema', exact: true }).click();
  await page.getByRole('button', { name: 'Ponto do mapa', exact: true }).click();
  await page.locator('.mini-pet[data-motion-paused="true"]').waitFor();
  await assertStationary(page, 'following system motion disables the explicit override', 1200);
  assert.equal(await page.locator('.mini-pet').getAttribute('data-motion-override'), 'false');

  // StrictMode replays effects; repeated mounts must leave no animation or measurement timers behind.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${url}?mounted=0`);
  await page.waitForFunction(() => !!window.petHarness);
  const baseline = await page.evaluate(() => window.petResourceCounts());
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.evaluate(() => window.petHarness.setMounted(true));
    await ready(page);
    await page.evaluate(() => window.petHarness.setMounted(false));
    await page.locator('.mini-pet').waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.petResourceCounts()), baseline, 'unmount clears pet animation and measurement work');
  }

  const noStorage = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await watch(noStorage);
  await noStorage.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
    Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
  });
  await noStorage.goto(url);
  await ready(noStorage);
  await character(noStorage).click();
  await noStorage.getByRole('button', { name: 'Pausar passeio', exact: true }).click();
  await state(noStorage, 'resting');
  await character(noStorage).click();
  await noStorage.getByRole('button', { name: 'Minimizar Expressinho', exact: true }).click();
  await noStorage.getByRole('button', { name: 'Mostrar Expressinho', exact: true }).click();
  await character(noStorage).waitFor();
  await noStorage.close();
  assert.deepEqual(errors, [], 'no browser runtime errors');
  console.log('Expressinho OK: caminhada horizontal, escalada automática do HUD, acenos/falas/descanso espontâneos, hover, teclado/Escape, pausa e ocultação persistentes, controles clicáveis, transparência, movimento reduzido, armazenamento bloqueado e limpeza em StrictMode.');
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png'), animations: 'disabled' });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
