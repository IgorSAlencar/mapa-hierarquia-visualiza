// Testa o HUD com a API e o SQL configurados; nenhuma linha de negocio e alterada.
// Argumento opcional: caminho absoluto para playwright/index.mjs no runtime local.
import assert from 'node:assert/strict';
import { chooseSelectValue } from './ui-select.mjs';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { createServer } from 'vite';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { getPadePerformance } from '../server/repositories/padeRepository.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../server/auth/sessionStore.js';
import padeRoutes from '../server/routes/padeRoutes.js';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.pade-ui.local');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
let vite;
let backend;
let browser;
let page;
const tokens = [];
try {
  await poolConnect;
  const users = { admin: { role: 'admin', funcional: '9999999', nome: 'Administrador', isAdmin: true, scope: null } };
  for (const [role, table] of [['supervisor', 'TB_COORD_SUP'], ['coordenador', 'TB_COORD_COORDENADOR'], ['gerente_area', 'TB_COORD_GA']]) {
    const row = (await pool.request().query(`SELECT TOP (1) COD_FUNC FROM TESTE..${table} WHERE COD_FUNC IS NOT NULL ORDER BY COD_FUNC`)).recordset[0];
    users[role] = { role, funcional: String(row.COD_FUNC), nome: 'Perfil de teste', isAdmin: false, scope: null };
  }
  const app = express();
  app.use('/api/pade', requireAuth, padeRoutes);
  backend = app.listen(0, '127.0.0.1');
  await once(backend, 'listening');
  await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import { ProgramsHud } from '../src/components/ProgramsHud';
    import '../src/index.css';
    const users = ${JSON.stringify(users)};
    const role = new URLSearchParams(location.search).get('role') ?? 'supervisor';
    createRoot(document.getElementById('root')).render(
      <QueryClientProvider client={new QueryClient()}>
        <main style={{ position: 'relative', height: '100vh', background: 'linear-gradient(145deg, #e6eef0, #d3e4da)' }}>
          <h1 style={{ padding: 24, color: '#29415c' }}>Desempenho comercial</h1>
          <ProgramsHud user={users[role]} />
        </main>
      </QueryClientProvider>
    );
  `);
  vite = await createServer({
    server: { host: '127.0.0.1', port: 0, open: false, proxy: { '/api': { target: `http://127.0.0.1:${backend.address().port}`, changeOrigin: true } } },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') },
  });
  await vite.listen();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let requests = 0;
  page.on('request', (request) => { if (request.url().includes('/api/pade/desempenho')) requests += 1; });
  const root = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const visitAs = async (role) => {
    const token = createSession(users[role]); tokens.push(token);
    await context.addCookies([{ name: SESSION_COOKIE, value: token, url: root }]);
    await page.goto(root + '/.pade-ui.local/index.html?role=' + role);
  };
  const percent = (value) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value) + '%';
  const checkDetail = async (expected, mode) => {
    const detail = page.getByRole('region', { name: 'Desempenho de Crédito concedido', exact: true });
    await detail.waitFor();
    await page.waitForFunction(({ expectedPercent }) => document.querySelector('.programs-hud__summary strong')?.textContent === expectedPercent,
      { expectedPercent: percent(expected[mode].percentage) });
    assert.equal(await detail.locator('.programs-hud__summary strong').innerText(), percent(expected[mode].percentage));
  };

  await visitAs('supervisor');
  await page.getByRole('button', { name: 'Mostrar desempenho', exact: true }).click();
  const expected = await getPadePerformance(users.supervisor, '2026-09');
  const credit = expected.programs.find((program) => program.id === 'credito');
  assert.equal(await page.getByRole('button', { name: 'Acumulado', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
  await checkDetail(credit, 'accumulated');
  await page.getByRole('button', { name: 'Mensal', exact: true }).click();
  await checkDetail(credit, 'monthly');
  assert.equal(await page.locator('.programs-hud__program').count(), 9);
  await page.screenshot({ path: path.join(directory, 'desktop-mensal.png') });
  const beforeToggle = requests;
  await page.getByRole('button', { name: 'Acumulado', exact: true }).click();
  await checkDetail(credit, 'accumulated');
  assert.equal(requests, beforeToggle, 'A alternancia usa os dois resultados retornados pela mesma consulta.');
  await chooseSelectValue(page, page.getByLabel('Mês de referência do desempenho'), '2026-08');
  const august = await getPadePerformance(users.supervisor, '2026-08');
  await checkDetail(august.programs.find((program) => program.id === 'credito'), 'accumulated');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: path.join(directory, 'mobile-acumulado.png') });
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    await page.waitForFunction(() => {
      const panel = document.querySelector('.programs-hud__detail');
      const rect = panel?.getBoundingClientRect();
      return rect && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0;
    });
    assert.ok(await page.locator('.programs-hud__toolbar').evaluate((node) => node.scrollWidth <= node.clientWidth));
  }
  await page.getByRole('button', { name: 'Ocultar desempenho', exact: true }).click();
  await page.getByRole('button', { name: 'Mostrar desempenho', exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Mostrar desempenho', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Mostrar desempenho', exact: true }).click();

  for (const role of ['coordenador', 'gerente_area']) {
    await visitAs(role);
    const response = await getPadePerformance(users[role], '2026-09');
    assert.equal(await page.getByRole('button', { name: 'Acumulado', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).click();
    await checkDetail(response.programs.find((program) => program.id === 'credito'), 'accumulated');
  }
  const beforeAdmin = requests;
  await visitAs('admin');
  assert.equal(await page.getByRole('complementary', { name: 'Painel de desempenho dos programas' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Mostrar desempenho' }).count(), 0);
  assert.equal(requests, beforeAdmin, 'Administrador nao deve consultar a API do hub.');

  await page.route('**/api/pade/desempenho*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'Falha de teste ao carregar o desempenho.' }) }));
  await visitAs('supervisor');
  await page.getByRole('alert').waitFor();
  assert.equal(await page.locator('.programs-hud__program').count(), 0);
  await page.unroute('**/api/pade/desempenho*');
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByRole('button', { name: /^Crédito concedido:.*Acumulado$/ }).waitFor();

  await page.route('**/api/pade/desempenho*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...expected, period: null, availablePeriods: [], programs: [] }) }));
  await page.reload();
  await page.getByText('Ainda não há dados de desempenho para suas entidades.').waitFor();
  assert.equal(await page.locator('.programs-hud__program').count(), 0);
  assert.deepEqual(errors, []);
  console.log('UI PADE OK: SQL real, mensal/acumulado, troca de mes, GA/Coord/Sup, admin sem hub nem consulta, desktop/mobile, ocultar/restaurar, erro/retry e vazio.');
  console.log('Capturas: ' + directory);
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  tokens.forEach(destroySession);
  await browser?.close();
  await vite?.close();
  if (backend) await new Promise((resolve, reject) => backend.close((error) => error ? reject(error) : resolve()));
  await pool.close();
  await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
