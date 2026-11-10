import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.expressinho-held.local');
await mkdir(directory, { recursive: true });
const html = path.join(directory, 'index.html'), entry = path.join(directory, 'app.tsx');
let server, browser, page;
try {
  await writeFile(html, '<html><body style="margin:0"><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(entry, `
    import React,{StrictMode,useState} from 'react';import {createRoot} from 'react-dom/client';
    import MiniPet from '../src/components/mini-pet/MiniPet';
    function App(){const [mounted,setMounted]=useState(true);window.heldHarness={setMounted};
      return <><header style={{height:80,padding:20,boxSizing:'border-box'}}>Expressinho · pegar pela camisa</header>
      <main data-map-workspace style={{height:'calc(100vh - 80px)',position:'relative',overflow:'hidden',background:'#a4d8ee'}}>
        <div style={{position:'absolute',left:380,bottom:16,width:440,height:80,borderRadius:16,background:'white',padding:12,boxSizing:'border-box'}}>Superfície de caminhada</div>
        {mounted&&<MiniPet/>}</main></>;
    }createRoot(document.getElementById('root')).render(<StrictMode><App/></StrictMode>);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null } });
  await server.listen(); browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const frames = new Set(), request = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { const id = request(time => { frames.delete(id); callback(time); }); frames.add(id); return id; };
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id); };
    window.heldFrameCount = () => frames.size;
    window.addEventListener('pointerdown', event => { window.lastPointer = event.pointerId; });
  });
  const time = new Date(); await page.clock.install({ time }); await page.clock.pauseAt(new Date(+time + 1000));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.expressinho-held.local/index.html`);
  await page.locator('.mini-pet[data-ready="true"]').waitFor();
  const pet = page.getByRole('button', { name: 'Conversar com Expressinho', exact: true });
  const beginHold = async () => {
    const box = await pet.boundingBox(); await page.mouse.move(box.x + 36, box.y + 40); await page.mouse.down();
    await page.locator('.mini-pet[data-held="true"]').waitFor();
    assert.equal(await page.locator('.mini-pet').getAttribute('data-state'), 'held');
    return box;
  };
  const original = await beginHold();
  const seen = new Set(), hashes = new Set();
  for (let step = 0; step < 28; step++) {
    const sample = await page.locator('.mini-pet__held').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let opaque = 0, border = 0, hash = 2166136261;
      for (let index = 0; index < pixels.length; index += 4) {
        const pixel = index / 4, x = pixel % canvas.width, y = Math.floor(pixel / canvas.width);
        if (pixels[index + 3] > 100) opaque++;
        if ((x === 0 || y === 0 || x === canvas.width - 1 || y === canvas.height - 1) && pixels[index + 3] > 10) border++;
        hash = Math.imul(hash ^ pixels[index], 16777619);
      }
      return { frame: Number(canvas.dataset.frame), opaque, border, hash, display: getComputedStyle(canvas).display };
    });
    assert.equal(sample.display, 'block'); assert.ok(sample.opaque > 3000, 'the generated full-body art is rendered');
    assert.equal(sample.border, 0, 'hair, hands and shoes are not cut off by the frame');
    seen.add(sample.frame); hashes.add(sample.hash);
    if (sample.frame === 3) await page.screenshot({ path: path.join(directory, 'held-shirt.png') });
    await page.clock.runFor(60);
  }
  assert.equal(seen.size, 8, 'pickup and all dangling poses are shown');
  assert.equal(hashes.size, 8, 'frames have genuinely different body artwork');
  assert.deepEqual(await pet.boundingBox(), original, 'holding does not move the root or start an autonomous walk');
  await page.mouse.move(236, 240, { steps: 10 });
  await page.clock.runFor(250);
  assert.equal(await page.locator('.mini-pet').getAttribute('data-dragging'), 'true');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-state'), 'held');
  const dragged = await pet.boundingBox(); assert.ok(Math.abs(dragged.x - 200) < 1 && Math.abs(dragged.y - 200) < 1);
  await page.mouse.up(); await page.clock.runFor(1500);
  assert.equal(await page.locator('.mini-pet').getAttribute('data-held'), 'false');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-falling'), 'false');
  assert.equal(await page.locator('.mini-pet__held').evaluate(node => getComputedStyle(node).display), 'none');
  assert.equal(await page.getByRole('dialog', { name: 'Expressinho', exact: true }).count(), 0);
  const landed = await pet.boundingBox(); assert.equal(landed.y, 80 + 720 - 108);
  await page.screenshot({ path: path.join(directory, 'released.png') });

  await pet.click(); await page.getByRole('dialog', { name: 'Expressinho', exact: true }).waitFor();
  assert.equal(await page.locator('.mini-pet').getAttribute('data-held'), 'false');
  await page.keyboard.press('Escape'); await page.mouse.move(10, 10);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await beginHold(); await page.clock.runFor(1000);
  assert.equal(await page.locator('.mini-pet__held').getAttribute('data-frame'), '1');
  const frozen = await page.locator('.mini-pet__held').evaluate(canvas => canvas.toDataURL());
  await page.clock.runFor(1500);
  assert.equal(await page.locator('.mini-pet__held').evaluate(canvas => canvas.toDataURL()), frozen, 'reduced motion uses one static shirt-held pose');
  await page.mouse.move(336, 240, { steps: 8 }); await page.mouse.up(); await page.clock.runFor(100);
  assert.equal(await page.locator('.mini-pet').getAttribute('data-held'), 'false');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-falling'), 'false');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await beginHold(); await page.mouse.move(436, 240, { steps: 8 });
  await pet.dispatchEvent('pointercancel', { pointerId: await page.evaluate(() => window.lastPointer), bubbles: true });
  await page.mouse.up(); await page.clock.runFor(1500);
  assert.equal(await page.locator('.mini-pet').getAttribute('data-held'), 'false');
  assert.equal(await page.locator('.mini-pet').getAttribute('data-dragging'), 'false');

  await beginHold(); await page.clock.runFor(300);
  await page.evaluate(() => window.heldHarness.setMounted(false));
  await page.locator('.mini-pet').waitFor({ state: 'detached' }); await page.mouse.up(); await page.clock.runFor(1000);
  assert.equal(await page.evaluate(() => window.heldFrameCount()), 0, 'unmount removes the held animation loop');
  assert.deepEqual(errors, []);
  console.log('Expressinho: oito sprites de camisa presa renderizados sem cortes; clique, segurar, arrastar, soltar/queda, cancelamento, movimento reduzido e limpeza em StrictMode.');
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(html), unlink(entry)]);
}
