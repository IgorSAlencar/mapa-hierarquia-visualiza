// Run with node scripts/test-welcome-ui.mjs [path/to/playwright/index.mjs].
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : 'playwright');
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, open: false },
  define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') },
});
let browser;
try {
  await mkdir('.welcome-ui.local', { recursive: true });
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  const agencies = [{ code: '28', name: 'Bilac' }, { code: '300', name: 'São Paulo' }];
  const own = { id: 'a', regionKey: 11, ...agencies[0] };
  let seats = [own];
  let user;
  const writes = [];
  let queries = 0;
  let fail = false;
  await page.route('https://**', route => route.abort());
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { user } });
    if (path === '/api/gestao-equipe/minhas-sedes') {
      queries++;
      return route.fulfill({ json: { seats, agencies } });
    }
    if (path.endsWith('/sede') && request.method() === 'PUT') {
      writes.push([path, request.postDataJSON()]);
      if (fail) return route.fulfill({ status: 409, json: { message: 'A sede mudou.' } });
      return route.fulfill({ json: agencies[1] });
    }
    return route.fulfill({ json: { items: [], points: [], data: [], programs: [] } });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: 'Bem-vindo ao Mapa Comercial' });
  const animateClick = async name => {
    await dialog.evaluate(card => {
      card.addEventListener('click', () => {
        window.welcomeFrames = new Promise(resolve => {
          const frames = [];
          const sample = () => {
            if (card.isConnected) {
              frames.push({ height: card.getBoundingClientRect().height, opacity: Number(getComputedStyle(card).opacity) });
              if (card.getAnimations({ subtree: true }).some(a => a.playState === 'running')) {
                requestAnimationFrame(sample);
                return;
              }
            }
            resolve(frames);
          };
          requestAnimationFrame(sample);
        });
      }, { once: true, capture: true });
    });
    await button(name).click();
    return page.evaluate(() => window.welcomeFrames);
  };
  const access = async (role, funcional) => {
    user = { role, funcional, nome: 'Maria', isAdmin: role === 'admin', scope: null };
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
    await page.locator('[data-tutorial="app-header"]').waitFor({ state: 'attached' });
  };
  const screenshot = name => page.screenshot({ path: '.welcome-ui.local/' + name + '.png', animations: 'disabled' });
  await access('admin', '10001');
  await dialog.waitFor();
  await screenshot('welcome');
  assert.equal(queries, 0);
  assert.equal(await page.locator('.driver-popover').count(), 0);
  await button('Ir para o mapa').click();
  await access('admin', '10001');
  assert.equal(await dialog.count(), 0);
  await access('supervisor', '20001');
  await button('Confirmar sede').waitFor();
  await page.keyboard.press('Escape');
  await page.mouse.click(4, 4);
  await dialog.waitFor();
  assert.equal(await button('Ir para o mapa').count(), 0);
  await screenshot('seat');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const closed = await dialog.boundingBox();
  const expanding = await animateClick('Alterar sede');
  const expanded = await dialog.boundingBox();
  assert.equal(expanded.width, closed.width);
  assert.ok(expanding.some(f => f.height > closed.height && f.height < expanded.height));
  const collapsing = await animateClick('Cancelar');
  assert.ok(collapsing.some(f => f.height > closed.height && f.height < expanded.height));
  assert.deepEqual(await dialog.boundingBox(), closed);
  assert.equal(await button('Nova sede de Maria').count(), 0);
  const confirming = await animateClick('Confirmar sede');
  assert.ok(confirming.length > 1);
  assert.equal(writes.length, 0);
  const exiting = await animateClick('Iniciar tutorial');
  assert.ok(exiting.some(f => f.opacity > 0 && f.opacity < 1));
  await page.locator('.driver-popover').waitFor();
  await dialog.waitFor({state: 'hidden'});
  await button('Pular este tutorial').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await access('supervisor', '20001');
  assert.equal(await dialog.count(), 0);
  await page.setViewportSize({ width: 360, height: 640 });
  await access('supervisor', '20002');
  await button('Alterar sede').click();
  assert.equal(await dialog.evaluate(el => el.getAnimations({subtree:true}).length), 0);
  const choose = async () => {
    await button('Nova sede de Maria').click();
    await page.getByPlaceholder('Código ou nome da agência').fill('sao paulo');
    await page.getByRole('option', { name: /São Paulo/ }).click();
  };
  await choose();
  await screenshot('edit');
  fail = true;
  await button('Salvar e confirmar sede').click();
  await page.getByText(/A sede mudou/).waitFor();
  assert.equal(await button('Iniciar tutorial').count(), 0);
  fail = false;
  await button('Salvar e confirmar sede').click();
  await button('Ir para o mapa').click();
  assert.deepEqual(writes[1], ['/api/gestao-equipe/a/sede', { code: '300', previous: '28' }]);
  seats = [{ ...own, code: null, name: null }];
  await access('coordenador', '30001');
  assert.ok(await button('Confirmar sede').isDisabled());
  await choose();
  await button('Salvar e confirmar sede').click();
  await button('Ir para o mapa').click();
  assert.equal(writes[2][1].previous, null);
  seats = [];
  await access('gerente_area', '40001');
  await button('Tentar novamente').waitFor();
  seats = [own, { ...own, id: 'b', regionKey: 15 }];
  await button('Tentar novamente').click();
  await button('Confirmar sede').click();
  await page.getByText('Sede 2 de 2 · Região 15').waitFor();
  await button('Confirmar sede').click();
  await button('Ir para o mapa').click();
  assert.deepEqual(errors, []);
  console.log('Boas-vindas, tutorial opcional, sedes e troca de conta validados.');
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
