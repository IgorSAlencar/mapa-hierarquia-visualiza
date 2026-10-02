// UI smoke test with simulated API responses; never connects to SQL or writes real visits.
// Optional argument: absolute path to playwright/index.mjs when using a bundled runtime.
import assert from 'node:assert/strict';
import { chooseSelectValue } from './ui-select.mjs';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.historical-ui.local');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
await writeFile(appFile, `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import Panel from '../src/components/navigator/VisitasRoteirosPanel';
import '../src/index.css';
function App() {
  const { loading } = useAuth();
  const [activeRoute, setActiveRoute] = useState(null);
  const [mapView, setMapView] = useState(null);
  if (loading) return <p>Carregando sessão</p>;
  return <div style={{ position: 'relative', height: '100vh', background: '#f1f5f9' }}><Panel onBack={() => {}} onClose={() => {}} activeRoute={activeRoute} onRouteChange={setActiveRoute} routeMapView={mapView} onRouteMapViewChange={setMapView} /></div>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><AuthProvider><App /></AuthProvider></QueryClientProvider>);
`);
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } });
let browser;
let page;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let role = 'supervisor';
  let forceDuplicate = false;
  let forceConflict = false;
  const records = [];
  const writes = [];
  const owner = { funcional: '1234567', nome: 'Gerente de Teste', chaveSupervisao: 1 };
  const stores = [
    { id: '1', chaveLoja: '1', nome: 'Loja Centro', kind: 'loja', lngLat: [-46, -23], codAg: '100', nomeAg: 'Agência Centro' },
    { id: '2', chaveLoja: '2', nome: 'Loja Bairro', kind: 'loja', lngLat: [-46, -23], codAg: '100', nomeAg: 'Agência Centro' },
  ];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const respond = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/auth/me') return respond({ user: { funcional: owner.funcional, nome: owner.nome, role, isAdmin: false, scope: { supervisoes: [1], coordenacoes: [1], gerenciasArea: [1] } } });
    if (url.pathname === '/api/roteiros/responsaveis') return respond({ items: [owner] });
    if (url.pathname === '/api/map/lojas') return respond({ points: stores });
    if (!url.pathname.startsWith('/api/registros-historicos')) return respond({ items: [], points: [] });
    const id = url.pathname.split('/')[3];
    if (request.method() === 'POST' || request.method() === 'PUT') {
      const body = request.postDataJSON();
      writes.push({ body, headers: request.headers(), method: request.method() });
      if (forceConflict) {
        forceConflict = false;
        return respond({ detail: 'Este registro foi alterado. Reabra a versão atual antes de corrigir.', code: 'HISTORICAL_VERSION_CONFLICT' }, 409);
      }
      if (forceDuplicate && !body.confirmedDuplicates) return respond({ detail: 'Confira visitas da mesma loja, gerente e data.', code: 'HISTORICAL_DUPLICATES', errors: [{ kind: 'historical', id: records[0].id, name: records[0].name, storeKey: '1' }] }, 409);
      forceDuplicate = false;
      const old = records.find((record) => record.id === id);
      const record = { ...body, name: body.type === 'VISITA' ? 'Visita avulsa' : body.name, id: id ?? `00000000-0000-0000-0000-${String(records.length + 1).padStart(12, '0')}`, owner: { code: owner.funcional, name: owner.nome }, version: (old?.version ?? 0) + 1, createdAt: old?.createdAt ?? new Date().toISOString(), updatedAt: new Date().toISOString() };
      const audit = { version: record.version, at: record.updatedAt, authorCode: owner.funcional, previous: old ? { ...old, audit: undefined } : null, record: { ...record } };
      record.audit = [audit, ...(old?.audit ?? [])];
      if (old) records.splice(records.indexOf(old), 1, record); else records.push(record);
      return respond({ record }, id ? 200 : 201);
    }
    if (id) return respond({ record: records.find((record) => record.id === id) });
    const matching = records.filter((record) => record.date >= url.searchParams.get('from') && record.date <= url.searchParams.get('to'));
    const statuses = matching.flatMap((record) => record.stops).map((stop) => stop.status);
    return respond({ items: matching.map((record) => ({ ...record, stopCount: record.stops.length })), metrics: { records: matching.length, completed: statuses.filter((status) => status === 'REALIZADA').length, notCompleted: statuses.filter((status) => status === 'NAO_REALIZADA').length }, nextOffset: null });
  });
  const url = `http://127.0.0.1:${address.port}/.historical-ui.local/index.html`;
  const click = async (name) => page.getByRole('button', { name, exact: true }).click();
  const shellLayout = () => page.locator('[data-visits-sidebar]').evaluate((panel) => {
    const header = panel.querySelector('header');
    const nav = panel.querySelector('nav');
    const headerStyle = getComputedStyle(header);
    const panelStyle = getComputedStyle(panel);
    return {
      width: panel.getBoundingClientRect().width,
      height: panel.getBoundingClientRect().height,
      shadow: panelStyle.boxShadow,
      headerHeight: header.getBoundingClientRect().height,
      background: headerStyle.backgroundImage,
      padding: headerStyle.padding,
      navHeight: nav.getBoundingClientRect().height,
      buttons: [...header.querySelectorAll('button')].map((button) => button.getAttribute('title')),
    };
  });
  const addStore = async (name) => {
    await page.getByPlaceholder('Nome ou código (mínimo 2 caracteres)').fill(name);
    await page.getByRole('button', { name: new RegExp(name) }).click();
  };
  const visitDateButton = () => page.getByRole('button', { name: /^Data da visita ou roteiro:/ });
  const visitCalendar = () => page.getByRole('dialog', { name: 'Calendário: Data da visita ou roteiro', exact: true });
  const selectVisitDate = async (date) => {
    const [year, month, day] = date.split('-').map(Number);
    const current = (await visitDateButton().getAttribute('aria-label')).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const difference = (year - Number(current[3])) * 12 + month - Number(current[2]);
    await visitDateButton().click();
    for (let step = 0; step < Math.abs(difference); step++) {
      await visitCalendar().locator(`button[name="${difference < 0 ? 'previous' : 'next'}-month"]`).click();
    }
    await visitCalendar().locator('button[name="day"]:not(.opacity-55)').filter({ hasText: new RegExp(`^${day}$`) }).click();
    await visitCalendar().waitFor({ state: 'hidden' });
    assert.ok((await visitDateButton().getAttribute('aria-label')).endsWith(date.split('-').reverse().join('/')));
  };
  await page.goto(url);
  await page.getByRole('heading', { name: 'Visitas e roteiros', exact: true }).waitFor();
  const operationalLayout = await shellLayout();
  await page.locator('[data-visits-sidebar]').screenshot({ path: path.join(directory, 'desktop-operational.png') });
  await click('Registros retroativos');
  await page.getByRole('heading', { name: 'Registros lançados', exact: true }).waitFor();
  assert.deepEqual(await shellLayout(), operationalLayout);
  assert.equal(await page.getByRole('button', { name: 'Registros retroativos', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.locator('[data-visits-sidebar]').screenshot({ path: path.join(directory, 'desktop-retroactive.png') });
  await click('Roteiros operacionais');
  await click('Registrar histórico');
  await visitDateButton().click();
  assert.ok(await visitCalendar().locator('button[name="day"][disabled]').count() > 0);
  assert.ok(await visitCalendar().locator('button[name="next-month"]').isDisabled());
  assert.equal(await visitCalendar().getByRole('button', { name: 'Ir para hoje', exact: true }).count(), 0);
  await page.screenshot({ path: path.join(directory, 'desktop-visit-calendar.png'), animations: 'disabled' });
  await click('Ir para ontem');
  await selectVisitDate('2020-02-29');
  await addStore('Loja Centro');
  await chooseSelectValue(page, page.getByLabel('A visita foi realizada?'), 'REALIZADA');
  await page.getByLabel('Relato da visita').fill('Apresentei produtos e esclareci dúvidas.');
  await click('Minimizar gestão de visitas');
  await page.locator('[data-visits-sidebar]').waitFor({ state: 'hidden' });
  await click('Reabrir gestão de visitas e roteiros');
  assert.equal(await page.getByLabel('Relato da visita').inputValue(), 'Apresentei produtos e esclareci dúvidas.');
  await click('Roteiros operacionais');
  await page.getByText('Descartar alterações não salvas?').waitFor();
  await click('Continuar preenchendo');
  await click('Revisar registro');
  await page.getByText('Revise antes de salvar').waitFor();
  await page.locator('[data-visits-sidebar]').screenshot({ path: path.join(directory, 'desktop-review.png') });
  await click('Salvar registro');
  await page.getByText('Data do lançamento (Brasília)').waitFor();
  assert.equal(records.length, 1);
  assert.equal(records[0].stops[0].startedAt, null);
  assert.ok(writes[0].headers['idempotency-key']);
  await click('Corrigir registro');
  await page.getByLabel('Relato da visita').fill('Relato corrigido e preservado na auditoria.');
  await click('Revisar registro');
  await click('Salvar registro');
  await page.getByText('Última alteração · versão 2').waitFor();
  assert.equal(writes.at(-1).headers['if-match'], '"1"');
  assert.equal(records[0].audit.length, 2);
  await click('Voltar para os registros');
  await page.getByText('1 registro(s) no período · contagens conforme os filtros').waitFor();
  await click('Registrar histórico');
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Tipo de registro', exact: true }), 'ROTEIRO');
  await page.getByLabel('Nome do roteiro').fill('Roteiro da região central');
  await selectVisitDate('2020-02-29');
  await addStore('Loja Centro'); await addStore('Loja Bairro');
  await click('Descer parada 1');
  await chooseSelectValue(page, page.getByRole('region', { name: 'Parada 1', exact: true }).getByLabel('A visita foi realizada?'), 'NAO_REALIZADA');
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Motivo', exact: true }), 'OUTRO');
  await page.getByLabel('Explique o motivo').fill('Via interditada por alagamento.');
  await chooseSelectValue(page, page.getByRole('region', { name: 'Parada 2', exact: true }).getByLabel('A visita foi realizada?'), 'REALIZADA');
  await page.getByLabel('Relato da visita').fill('Retorno para conversar sobre a proposta.');
  await page.setViewportSize({ width: 375, height: 812 });
  await visitDateButton().click();
  await page.screenshot({ path: path.join(directory, 'mobile-visit-calendar.png'), animations: 'disabled' });
  const calendarBounds = await visitCalendar().boundingBox();
  assert.ok(calendarBounds.x >= 0 && calendarBounds.x + calendarBounds.width <= 375);
  await page.keyboard.press('Escape');
  await visitCalendar().waitFor({ state: 'hidden' });
  await page.locator('[data-visits-sidebar]').screenshot({ path: path.join(directory, 'mobile-form.png') });
  assert.ok(await page.locator('[data-visits-sidebar]').evaluate((element) => element.scrollWidth <= element.clientWidth));
  await click('Revisar registro');
  forceDuplicate = true;
  await click('Salvar registro');
  await click('Ver registro encontrado');
  await page.getByText('Registro já existente. Seu lançamento em edição permanece aberto.').waitFor();
  await page.getByRole('button', { name: 'Close', exact: true }).focus();
  await page.keyboard.press('Escape');
  await page.getByText('Registro já existente. Seu lançamento em edição permanece aberto.').waitFor({ state: 'hidden' });
  await page.getByText('Confira possíveis duplicidades').waitFor();
  await page.locator('[data-visits-sidebar]').screenshot({ path: path.join(directory, 'mobile-duplicate.png') });
  await click('São visitas diferentes: salvar');
  await page.getByText('Data do lançamento (Brasília)').waitFor();
  assert.equal(records.length, 2);
  assert.equal(records[1].stops[0].storeKey, '2');
  assert.equal(records[1].stops[0].status, 'NAO_REALIZADA');
  assert.equal(records[1].date, '2020-02-29');
  assert.equal(writes.at(-1).body.confirmedDuplicates, true);
  await click('Corrigir registro');
  await click('Revisar registro');
  forceConflict = true;
  await click('Salvar registro');
  await click('Reabrir versão atual');
  await page.getByText('Descartar alterações não salvas?').waitFor();
  await click('Continuar preenchendo');
  await page.getByText('Reabrir versão atual').waitFor();
  role = 'coordenador';
  page.once('dialog', (dialog) => dialog.accept());
  await page.reload();
  await page.getByRole('heading', { name: 'Visitas e roteiros', exact: true }).waitFor();
  const mobileOperationalLayout = await shellLayout();
  await click('Registros retroativos');
  await page.getByRole('combobox', { name: 'Gerente comercial', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Registrar histórico', exact: true }).count(), 0);
  assert.deepEqual(await shellLayout(), mobileOperationalLayout);
  assert.ok(await page.locator('[data-visits-sidebar]').evaluate((element) => element.scrollWidth <= element.clientWidth));
  await page.locator('[data-visits-sidebar]').screenshot({ path: path.join(directory, 'mobile-superior.png') });
  assert.deepEqual(errors, []);
  console.log('UI OK: layout compartilhado desktop/mobile, minimizar sem perder formulário, confirmação ao trocar aba, visita avulsa, roteiro misto, ordenação, correção, auditoria, duplicidade, conflito e consulta de superior.');
  console.log(`Capturas: ${directory}`);
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(directory, 'failure.png') });
    console.log(JSON.stringify(await page.locator('body').evaluate((body) => ({
      pointerEvents: getComputedStyle(body).pointerEvents,
      panels: Array.from(document.querySelectorAll('[data-visits-sidebar]')).map((panel) => ({ rect: panel.getBoundingClientRect().toJSON(), zIndex: getComputedStyle(panel).zIndex })),
    }))));
  }
  throw error;
} finally {
  await browser?.close();
  await server.close();
  await unlink(htmlFile);
  await unlink(appFile);
}
