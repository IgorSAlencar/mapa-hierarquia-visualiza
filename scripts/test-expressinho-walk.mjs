// Validates the actual distance-driven walk and exports a desktop preview.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.mini-pet-walk.local');
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
let server; let browser; let page;
await mkdir(directory, { recursive: true });
try {
  await writeFile(htmlFile, '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import MiniPet from '../src/components/mini-pet/MiniPet'; import '../src/index.css';
    const rows = [0, 1.05, 2.74];
    function App() { return <><style>{\`
      body { margin: 0; background: #eaf0ef; font-family: system-ui; color: #34485f; }
      header { height: 80px; padding: 18px 28px; background: #fff; border-bottom: 1px solid #d8e4df; }
      header strong { display: block; font-size: 16px; } header p { margin: 4px 0 0; font-size: 12px; color: #64748b; }
      main { position: relative; height: calc(100vh - 80px); overflow: hidden; background-image: linear-gradient(22deg, transparent 49%, #fff8 49.2%, #fff8 49.7%, transparent 50%); }
      .filmstrip { position: absolute; left: 24px; top: 24px; width: 850px; padding: 16px; background: #fff9; border: 1px solid #d8e4df; border-radius: 12px; }
      .filmstrip h2 { margin: 0 0 8px; font-size: 12px; } .filmstrip > div { display: flex; gap: 2px; }
      .frame { width: 66px; height: 94px; border-bottom: 1px solid #94a3b8; }
      .frame > span { display: block; width: 66px; height: 88px; background-size: 400% 300%; background-repeat: no-repeat; }
      .mini-pet { --mini-pet-walk-sprites: url('/mini-pet/expressinho-walk-v2.png'); }
    \`}</style><header><strong>Expressinho · caminhada</strong><p>Passada completa, com apoio, elevação do pé e troca de pernas.</p></header>
    <main data-map-workspace><section className="filmstrip" role="complementary" aria-label="Sequência da passada"><h2>Um ciclo de caminhada</h2><div>{Array.from({length:12}, (_, i) => <div className="frame" key={i}><span style={{ backgroundImage: "url('/mini-pet/expressinho-walk-v2.png')", backgroundPosition: (i % 4 * 100 / 3) + '% ' + (Math.floor(i / 4) * 50) + '%', transform: 'translateY(' + rows[Math.floor(i / 4)] + 'px)' }} /></div>)}</div></section><MiniPet /></main></>; }
    createRoot(document.getElementById('root')).render(<App />);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: directory, size: { width: 1440, height: 900 } } });
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.mini-pet-walk.local/index.html`);
  await page.locator('.mini-pet[data-ready="true"]').waitFor();
  await page.waitForFunction(() => document.querySelector('.mini-pet')?.dataset.state === 'walking');
  const frames = await page.evaluate(async () => {
    const mover = document.querySelector('.mini-pet__mover');
    const sprite = mover.querySelector('.mini-pet__sprite');
    const snapshots = [];
    const started = performance.now();
    while (performance.now() - started < 3000) {
      if (mover.dataset.pose !== 'walking') break;
      const css = getComputedStyle(sprite);
      const bounds = mover.getBoundingClientRect();
      snapshots.push({ frame: Number(mover.dataset.walkFrame), x: bounds.x, y: bounds.y, background: css.backgroundImage, position: css.backgroundPosition, direction: mover.dataset.direction, transform: css.transform });
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return snapshots;
  });
  assert.equal(new Set(frames.map((sample) => sample.frame)).size, 12, 'all twelve walking frames render during actual travel');
  assert.ok(frames.every((sample) => sample.background.includes('expressinho-walk-v2.png')), 'actual walking uses the new atlas');
  let traveled = 0;
  const first = frames[0];
  for (let index = 1; index < frames.length; index++) {
    traveled += Math.hypot(frames[index].x - frames[index - 1].x, frames[index].y - frames[index - 1].y);
    const expected = (first.frame + Math.floor(traveled / 4)) % 12;
    const error = (frames[index].frame - expected + 12) % 12;
    assert.ok(error === 0 || error === 1, 'frame phase follows traveled distance instead of an independent timer');
  }
  const atlas = await page.evaluate(async () => {
    const image = new Image(); image.src = '/mini-pet/expressinho-walk-v2.png'; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = 264; canvas.height = 264;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0, 264, 264);
    const legs = Array.from({ length: 12 }, (_, index) => context.getImageData(index % 4 * 66, Math.floor(index / 4) * 88 + 60, 66, 28).data);
    const diffs = legs.map((pixels, index) => {
      let changed = 0; const next = legs[(index + 1) % 12];
      for (let pixel = 0; pixel < pixels.length; pixel += 4) if (Math.abs(pixels[pixel + 3] - next[pixel + 3]) > 40 || (pixels[pixel + 3] > 128 && Math.abs(pixels[pixel] - next[pixel]) + Math.abs(pixels[pixel + 1] - next[pixel + 1]) + Math.abs(pixels[pixel + 2] - next[pixel + 2]) > 60)) changed++;
      return changed;
    });
    const pixels = context.getImageData(0, 0, 264, 264).data;
    let transparent = 0; for (let pixel = 3; pixel < pixels.length; pixel += 4) if (pixels[pixel] < 10) transparent++;
    return { width: image.width, height: image.height, diffs, transparentRatio: transparent / (264 * 264) };
  });
  assert.ok(atlas.transparentRatio > .2, 'new walk has an alpha cutout');
  assert.ok(atlas.diffs.every((difference) => difference > 50), 'each frame changes the visible leg/shoe shape, including the loop seam');
  await page.screenshot({ path: path.join(directory, 'walk-desktop.png') });
  await page.getByRole('complementary', { name: 'Sequência da passada' }).screenshot({ path: path.join(directory, 'walk-cycle.png') });
  await page.getByRole('button', { name: 'Conversar com Expressinho' }).hover();
  const paused = await page.locator('.mini-pet__mover').getAttribute('data-walk-frame');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.mini-pet__mover').getAttribute('data-walk-frame'), paused, 'walk cycle stops with movement');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.mini-pet').getAttribute('data-state'), 'idle');
  assert.ok((await page.locator('.mini-pet__sprite').evaluate((element) => getComputedStyle(element).backgroundImage)).includes('mini-igor-sprites.png'), 'reduced motion restores the stationary pose');
  assert.deepEqual(errors, []);
  await writeFile(path.join(directory, 'walk-samples.json'), JSON.stringify({ atlas, traveled, frames }, null, 2));
  const video = page.video(); await context.close();
  await video.saveAs(path.join(directory, 'expressinho-walk.webm'));
  console.log(`Expressinho: 12 quadros visíveis, pernas distintas, ciclo sincronizado com ${traveled.toFixed(1)}px de deslocamento, pausa e movimento reduzido; sem erros.`);
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
