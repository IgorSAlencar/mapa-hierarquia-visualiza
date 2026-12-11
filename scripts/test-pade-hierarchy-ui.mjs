// Testes determinísticos do HUD/modal; API interceptada, sem banco de dados.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { PADE_PROGRAMS, buildPadePrograms } from '../server/domain/padePerformance.js';
import { chooseSelectValue } from './ui-select.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.pade-hierarchy-ui.local');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
const catalog = PADE_PROGRAMS.map(({ id, indicator, label, title, color }) => ({ id, indicator, label, title, color }));
const programs = (key, period = '2026-09') => buildPadePrograms(Array.from({ length: Number(period.slice(-2)) }, (_, i) => {
  const month = i + 1;
  return PADE_PROGRAMS.filter((program) => program.indicator !== 337).map(({ indicator }) => ({
    CHAVE: key, IND: indicator, DT_DATA: 20260001 + month * 100, APURACAO: 'A',
    META: indicator === 124 ? 0 : month * 100, REALIZADO: month * 120 - (month === 9 ? 15 : 0) + (key === 4 ? 80 : key >= 10 ? (key - 10) * 5 : 0),
  }));
}).flat(), period, [key]);
const node = (key, parentKey, name, label, period) => ({
  entityType: parentKey === null ? 4 : 3, entityKey: key, parentKey, name, label,
  roleLabel: parentKey === null ? 'Gerente Comercial III' : 'Gerente Comercial', products: programs(key, period),
});
const hierarchyRows = (role, period) => {
  const rows = [node(2, null, 'Ana Moura', 'Coordenação Norte', period),
    ...Array.from({ length: 16 }, (_, i) => node(i + 10, 2, i === 0 ? 'Bruno Silva' : `Gerente ${i + 1}`, `Região ${i + 1}`, period))];
  if (role === 'gerente_area') rows.push(node(4, null, 'Diego Costa', 'Coordenação Sul', period), node(30, 4, '', 'Região Sul', period));
  return rows;
};
let failJuly = true;
let releaseAugust;
let delayAugust = false;
let empty = false;
let requests = [];
let teamRequests = [];
let vite;
let browser;
try {
  await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import { ProgramsHud } from '../src/components/ProgramsHud';
    import PadeTeamPanel from '../src/components/navigator/PadeTeamPanel';
    import '../src/index.css';
    const role = new URLSearchParams(location.search).get('role') ?? 'gerente_area';
    const user = { role, funcional: '100', nome: 'Teste', isAdmin: role === 'admin', scope: null };
    localStorage.setItem('mapa-programas-hud-oculto', '0');
    function App() {
      const [selection, setSelection] = React.useState({ indicator: null, view: 'accumulated' });
      const [panelOpen, setPanelOpen] = React.useState(false);
      const [initialPath, setInitialPath] = React.useState([]);
      const [mapState, setMapState] = React.useState(null);
      return <main style={{ height: '100vh', position: 'relative', background: 'linear-gradient(135deg, #dcebdc, #eef5fa)' }}>
        {panelOpen ? <PadeTeamPanel user={user} selection={selection} onSelectionChange={setSelection} initialPath={initialPath}
          onClose={() => { setPanelOpen(false); setInitialPath([]); }} onExpandedChange={() => {}}
          mapState={mapState} onMapChange={setMapState} />
          : <ProgramsHud user={user} selection={selection} onSelectionChange={setSelection}
            onOpenPanel={(next, path = []) => { setSelection(next); setInitialPath(path); setPanelOpen(true); }} />}
      </main>;
    }
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);
  `);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } });
  await vite.listen();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/pade/**', async (route) => {
    const url = new URL(route.request().url());
    const period = url.searchParams.get('period') ?? '2026-09';
    const role = new URL(page.url()).searchParams.get('role') ?? 'gerente_area';
    if (url.pathname.endsWith('/hierarquia')) {
      requests.push(period);
      if (delayAugust && period === '2026-08') {
        await new Promise((resolve) => { releaseAugust = resolve; });
      }
      if (period === '2026-07' && failJuly) {
        return route.fulfill({ status: 500, json: { message: 'Falha de teste na consulta' } });
      }
      const rows = hierarchyRows(role, period);
      return route.fulfill({ json: { period: empty ? null : period, availablePeriods: ['2026-09', '2026-08', '2026-07'], programs: catalog, rows: empty ? [] : rows } });
    }
    if (url.pathname.endsWith('/equipe')) {
      teamRequests.push(Object.fromEntries(url.searchParams));
      const type = Number(url.searchParams.get('entityType'));
      const key = Number(url.searchParams.get('entityKey'));
      const indicator = Number(url.searchParams.get('indicator'));
      const rows = hierarchyRows(role, period);
      const entity = rows.find((row) => row.entityType === type && row.entityKey === key)
        ?? { entityType: role === 'coordenador' ? 4 : 5, entityKey: null, name: '', label: 'Minha equipe', roleLabel: 'Gestão' };
      const product = programs(key || 1, period).find((item) => item.indicator === indicator);
      const children = type === 4 ? rows.filter((row) => row.parentKey === key) : type === 3 ? [] : rows.filter((row) => row.entityType === 4);
      return route.fulfill({ json: { period, availablePeriods: ['2026-09', '2026-08', '2026-07'], entity, product,
        items: children.map((row) => ({ ...row, product: row.products.find((item) => item.indicator === indicator) })),
        coordinations: type === 4 || type === 3 ? [] : rows.filter((row) => row.entityType === 4),
        indicators: catalog.map((program) => ({ indicator: program.indicator, label: program.title })),
        coverage: { monthly: { total: children.length, evaluable: children.length, achieved: 0, unavailable: 0 },
          accumulated: { total: children.length, evaluable: children.length, achieved: 0, unavailable: 0 } },
        paceApplicable: false, paceCalendar: null } });
    }
    if (url.pathname.endsWith('/carteira')) {
      return route.fulfill({ json: { generatedAt: new Date().toISOString(), basis: 'current', agencies: [],
        summary: { agencyCount: 0, storeCount: 0, unmappedAgencyCount: 0, unmappedStoreCount: 0 } } });
    }
    return route.fulfill({ json: { period, availablePeriods: ['2026-09', '2026-08', '2026-07'],
      scope: { type: 5, label: 'Gestão', entities: [{ entityKey: 1, label: 'Gestão São Paulo' }] }, programs: programs(1, period) } });
  });
  const root = `http://127.0.0.1:${vite.httpServer.address().port}/.pade-hierarchy-ui.local/index.html`;
  const visit = async (role) => { requests = []; teamRequests = []; await page.goto(`${root}?role=${role}`); };
  const trigger = page.getByRole('button', { name: 'Desempenho da equipe', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Desempenho da equipe', exact: true });
  const countRows = async (expected) => assert.equal(await dialog.locator('tbody tr').count(), expected);
  await visit('gerente_area');
  await page.locator('.programs-hud__program').first().waitFor();
  assert.deepEqual(requests, [], 'Não consulta hierarquia antes da abertura.');
  await trigger.hover();
  await page.getByRole('tooltip', { name: 'Desempenho da equipe', exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, 'hud-team-tooltip.png'), animations: 'disabled' });
  await trigger.click();
  await dialog.locator('table').waitFor();
  assert.ok((await dialog.boundingBox()).width >= 1200, 'Modal desktop comporta todos os indicadores.');
  await countRows(2);
  assert.equal(requests.length, 1);
  assert.equal(await dialog.locator('thead th').count(), 10);
  assert.deepEqual((await dialog.locator('thead th').allTextContents()).map((text) => text.trim()), ['Região / gerente', ...catalog.map((item) => item.label)]);
  assert.equal(await dialog.locator('tbody tr').first().locator('.pade-ring').count(), 9);
  const ring = dialog.locator('tbody tr').first().locator('.pade-hierarchy__metric').first();
  assert.match(await ring.innerText(), /118,3%/);
  assert.equal(await ring.locator('.pade-ring').evaluate((el) => el.style.getPropertyValue('--ring-progress')), '100%');
  await ring.focus();
  const tooltip = page.getByRole('tooltip').filter({ hasText: 'Realizado' });
  await tooltip.waitFor();
  assert.equal(await tooltip.locator('dl > div').first().innerText(), 'Meta\nR$ 900');
  assert.equal(await tooltip.evaluate((el) => getComputedStyle(el).fontSize), '11px');
  assert.equal(await tooltip.locator('.pade-hierarchy__tooltip-heading strong').evaluate((el) => getComputedStyle(el).fontSize), '12px');
  assert.equal(await tooltip.getByText('Ver equipe', { exact: true }).count(), 1);
  await page.waitForFunction(() => {
    const el = document.querySelector('.pade-hierarchy__tooltip');
    return el && getComputedStyle(el).opacity === '1';
  });
  await page.screenshot({ path: path.join(directory, 'tooltip.png'), animations: 'disabled' });
  await page.locator('.pade-hierarchy__tooltip').screenshot({ path: path.join(directory, 'tooltip-detail.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Expandir Coordenação Norte' }).click();
  await countRows(18);
  assert.equal(requests.length, 1, 'Expansão não consulta indicadores.');
  await dialog.getByRole('button', { name: 'Ordenar por Crédito Concedido', exact: true }).click();
  assert.equal(await dialog.locator('thead th').nth(1).getAttribute('aria-sort'), 'descending');
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Ana Moura/, 'Ordenar com drill-down aberto mantém a coordenação no lugar.');
  assert.match(await dialog.locator('.pade-hierarchy__commercial').first().innerText(), /Gerente 16/);
  await dialog.getByRole('button', { name: 'Ordenar por Crédito Concedido', exact: true }).click();
  assert.equal(await dialog.locator('thead th').nth(1).getAttribute('aria-sort'), 'ascending');
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Ana Moura/);
  assert.match(await dialog.locator('.pade-hierarchy__commercial').first().innerText(), /Bruno Silva/);
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  assert.equal(await dialog.locator('thead th').first().getAttribute('aria-sort'), 'ascending');
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Ana Moura/);
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  assert.equal(requests.length, 1, 'Ordenação não consulta o servidor e preserva expansões.');
  await dialog.getByRole('button', { name: 'Expandir Coordenação Sul' }).click();
  await countRows(19);
  await dialog.getByRole('button', { name: 'Ordenar por Crédito Concedido', exact: true }).click();
  const hierarchy = await dialog.locator('tbody tr').evaluateAll((rows) => rows.map((row) => ({
    type: row.dataset.entityType, key: row.dataset.entityKey, parent: row.dataset.parentKey,
  })));
  assert.deepEqual(hierarchy.filter((row) => row.type === '4').map((row) => row.key), ['2', '4']);
  let currentParent;
  for (const row of hierarchy) {
    if (row.type === '4') currentParent = row.key;
    else assert.equal(row.parent, currentParent, 'Cada gerente permanece abaixo da própria coordenação.');
  }
  await dialog.getByRole('button', { name: 'Recolher Coordenação Sul' }).click();
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  await dialog.getByRole('button', { name: 'Todos os gerentes comerciais', exact: true }).click();
  await countRows(17);
  assert.equal(await dialog.locator('.pade-hierarchy__coordination').count(), 0);
  await dialog.getByRole('button', { name: 'Ordenar por Crédito Concedido', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').first().getAttribute('data-entity-key'), '30', 'Ordenação global inclui gerentes de coordenações recolhidas.');
  await page.screenshot({ path: path.join(directory, 'all-commercial-desktop.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Ordenar por Crédito Concedido', exact: true }).click();
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Bruno Silva/);
  await dialog.getByRole('button', { name: 'Destacar linha de Bruno Silva', exact: true }).click();
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  await dialog.getByRole('button', { name: 'Por coordenação', exact: true }).click();
  await countRows(18);
  assert.equal(await dialog.locator('table').getAttribute('data-has-focus'), 'false');
  assert.equal(requests.length, 1, 'Trocar a organização usa a mesma consulta e preserva a expansão.');
  const table = dialog.locator('table');
  const highlighted = dialog.locator('tbody tr[data-focused="true"]');
  await dialog.getByRole('button', { name: 'Destacar linha de Bruno Silva', exact: true }).click();
  assert.equal(await table.getAttribute('data-has-focus'), 'true');
  assert.equal(await highlighted.count(), 1);
  assert.match(await highlighted.innerText(), /Bruno Silva/);
  await page.waitForFunction(() => [...document.querySelectorAll('.pade-hierarchy__table tr[data-focused="false"] .pade-hierarchy__metric')]
    .every((el) => Number(getComputedStyle(el).opacity) <= .36));
  assert.equal(await highlighted.locator('.pade-hierarchy__metric').first().evaluate((el) => getComputedStyle(el).opacity), '1');
  await dialog.getByRole('button', { name: 'Destacar linha de Bruno Silva', exact: true }).click();
  assert.equal(await table.getAttribute('data-has-focus'), 'false');
  await dialog.locator('.pade-hierarchy__commercial').first().locator('td').nth(2).click({ position: { x: 5, y: 5 } });
  assert.match(await highlighted.innerText(), /Bruno Silva/);
  await dialog.getByRole('button', { name: 'Recolher Coordenação Norte' }).click();
  assert.equal(await table.getAttribute('data-has-focus'), 'false', 'Recolher o grupo limpa o foco de um filho oculto.');
  await dialog.getByRole('button', { name: 'Expandir Coordenação Norte' }).click();
  const highlightAna = dialog.getByRole('button', { name: 'Destacar linha de Ana Moura', exact: true });
  await highlightAna.focus(); await page.keyboard.press('Enter');
  assert.match(await highlighted.innerText(), /Ana Moura/);
  await dialog.getByRole('button', { name: 'Limpar destaque', exact: true }).click();
  assert.equal(await table.getAttribute('data-has-focus'), 'false');
  assert.equal(requests.length, 1, 'Destaque da linha não faz consultas.');
  const align = await dialog.locator('tbody tr').evaluateAll((rows) => rows.slice(0, 2).map((row) => [...row.cells].map((cell) => Math.round(cell.getBoundingClientRect().left))));
  assert.deepEqual(align[0], align[1]);
  await dialog.getByRole('button', { name: 'Mensal', exact: true }).click();
  assert.match(await ring.innerText(), /105%/);
  assert.equal(requests.length, 1, 'Mensal/acumulado não consulta o servidor.');
  await page.mouse.move(0, 0);
  await page.locator('.pade-hierarchy__tooltip').waitFor({ state: 'hidden' });
  await highlightAna.click();
  await page.screenshot({ path: path.join(directory, 'desktop.png'), animations: 'disabled' });
  delayAugust = true;
  await chooseSelectValue(page, dialog.getByLabel('Mês de referência da equipe'), '2026-08');
  await dialog.getByRole('status').waitFor();
  assert.equal(await dialog.locator('.pade-ring').count(), 0, 'Não apresenta círculos antigos enquanto o mês carrega.');
  await page.waitForFunction(() => document.querySelector('.pade-hierarchy__scroll')?.getAttribute('aria-busy') === 'true');
  assert.ok(releaseAugust);
  delayAugust = false; releaseAugust();
  await dialog.locator('table').waitFor();
  await countRows(18);
  assert.match(await highlighted.innerText(), /Ana Moura/, 'Mantém o destaque ao mudar o mês.');
  assert.match(await ring.innerText(), /120%/);
  assert.deepEqual(requests, ['2026-09', '2026-08']);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Desempenho da equipe');
  assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);
  assert.equal(await page.locator('.programs-hud__view button').first().getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('Mês de referência do desempenho').getAttribute('data-select-value'), '2026-08');
  await trigger.click(); await dialog.locator('table').waitFor(); await countRows(2);
  assert.equal(await table.getAttribute('data-has-focus'), 'false', 'Nova abertura limpa o destaque.');
  assert.equal(requests.length, 2, 'Reabre usando cache e cascata recolhida.');
  assert.equal(await dialog.getByRole('button', { name: 'Por coordenação', exact: true }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Diego Costa/);
  await dialog.getByRole('button', { name: 'Expandir Coordenação Norte' }).click();
  await dialog.getByRole('button', { name: 'Ordenar por região / gerente', exact: true }).click();
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Diego Costa/, 'Drill-down iniciado após ordenar mantém a posição de baixo.');
  await dialog.getByRole('button', { name: 'Recolher Coordenação Norte' }).click();
  assert.match(await dialog.locator('tbody tr').first().innerText(), /Ana Moura/, 'Recolher todos os grupos libera a ordenação das coordenações.');
  await chooseSelectValue(page, dialog.getByLabel('Mês de referência da equipe'), '2026-07');
  await dialog.getByRole('alert').waitFor();
  assert.equal(await dialog.locator('.pade-ring').count(), 0);
  failJuly = false;
  await dialog.getByRole('button', { name: 'Tentar novamente' }).click();
  await dialog.locator('table').waitFor();
  await dialog.getByRole('button', { name: 'Fechar desempenho da equipe', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });

  await page.setViewportSize({ width: 390, height: 844 });
  await visit('coordenador'); await trigger.click(); await dialog.locator('table').waitFor(); await countRows(1);
  assert.equal(await dialog.getByText('Diego Costa', { exact: true }).count(), 0);
  await dialog.getByRole('button', { name: 'Todos os gerentes comerciais', exact: true }).click();
  await countRows(16);
  assert.equal(await dialog.locator('.pade-hierarchy__coordination').count(), 0);
  const modeBox = await dialog.getByRole('group', { name: 'Organização da equipe' }).boundingBox();
  assert.ok(modeBox.x >= 0 && modeBox.x + modeBox.width <= 390, 'Botões de organização cabem no celular.');
  await page.screenshot({ path: path.join(directory, 'all-commercial-mobile.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Por coordenação', exact: true }).click();
  await dialog.getByRole('button', { name: 'Expandir Coordenação Norte' }).click(); await countRows(17);
  const box = await dialog.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390);
  const scroll = dialog.locator('.pade-hierarchy__scroll');
  assert.ok(await scroll.evaluate((el) => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight));
  const left = await dialog.locator('tbody th').first().evaluate((el) => el.getBoundingClientRect().left);
  await page.screenshot({ path: path.join(directory, 'mobile.png') });
  await scroll.evaluate((el) => { el.scrollLeft = 900; });
  assert.equal(await dialog.locator('tbody th').first().evaluate((el) => el.getBoundingClientRect().left), left);
  assert.equal(await dialog.locator('tbody th').first().evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.right - 12, rect.top + rect.height / 2));
  }), true, 'Percentuais não sobrepõem a coluna fixa ao rolar.');
  await page.screenshot({ path: path.join(directory, 'mobile-scroll.png') });
  await page.mouse.click(2, 2); await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Desempenho da equipe');
  assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);

  // Abre no coordenador pelo clique e no comercial pelo teclado, preservando o período/visão.
  const side = page.getByRole('complementary', { name: 'Desempenho da equipe', exact: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const role of ['gerente_area', 'coordenador']) {
    await visit(role); await trigger.click(); await dialog.locator('table').waitFor();
    await dialog.getByRole('button', { name: 'Mensal', exact: true }).click();
    await chooseSelectValue(page, dialog.getByLabel('Mês de referência da equipe'), '2026-08');
    await dialog.locator('table').waitFor();
    await dialog.getByRole('button', { name: /^Ver equipe de Ana Moura · Crédito concedido:/ }).click();
    await dialog.waitFor({ state: 'hidden' }); await side.locator('.pade-team__context h3').waitFor();
    assert.equal(await side.locator('.pade-team__context h3').innerText(), 'Ana Moura');
    assert.deepEqual(teamRequests.at(-1), { entityType: '4', entityKey: '2', indicator: '272', level: 'direct', period: '2026-08' });
    assert.equal(await side.getByRole('button', { name: 'Mensal', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await side.getByLabel('Mês da equipe').getAttribute('data-select-value'), '2026-08');
    await side.getByRole('button', { name: 'Fechar desempenho da equipe' }).click();
    for (const mode of ['hierarchy', 'commercial']) {
      await trigger.click(); await dialog.locator('table').waitFor();
      await dialog.getByRole('button', { name: mode === 'hierarchy' ? 'Expandir Coordenação Norte' : 'Todos os gerentes comerciais', exact: true }).click();
      const commercialRing = dialog.getByRole('button', { name: /^Ver equipe de Bruno Silva · Ativos P.E.:/ });
      await commercialRing.focus(); await page.keyboard.press('Enter');
      await side.locator('.pade-team__context h3').waitFor();
      assert.equal(await side.locator('.pade-team__context h3').innerText(), 'Região 1');
      assert.equal(await side.locator('.pade-team__context p').innerText(), 'Bruno Silva');
      assert.deepEqual(teamRequests.findLast((request) => request.entityType === '3'),
        { entityType: '3', entityKey: '10', indicator: '75', level: 'direct', period: '2026-08' });
      assert.deepEqual(await side.locator('.pade-team__breadcrumbs [aria-current="page"]').allTextContents(), ['Bruno Silva']);
      assert.equal(await side.getByRole('button', { name: 'Voltar ao nível anterior' }).evaluate((el) => el === document.activeElement), true);
      await side.getByRole('button', { name: 'Voltar ao nível anterior' }).click();
      await page.waitForFunction(() => document.querySelector('.pade-team__context h3')?.textContent === 'Ana Moura');
      assert.equal(teamRequests.at(-1).entityType, '4');
      await side.getByRole('button', { name: 'Fechar desempenho da equipe' }).click();
    }
  }
  for (const role of ['supervisor', 'admin']) {
    await visit(role);
    if (role === 'supervisor') await page.locator('.programs-hud__program').first().waitFor();
    assert.equal(await trigger.count(), 0);
    assert.equal(requests.length, 0);
  }
  empty = true;
  await visit('coordenador'); await trigger.click();
  await dialog.getByText('Ainda não há dados de desempenho para sua equipe.').waitFor();
  assert.deepEqual(errors, []);
  console.log('HUD/modal OK: lista completa de comerciais, ordenação global e por equipe sem mover grupos abertos, destaque, tooltip, abertura lateral nos dois modos, permissões, filtros, foco, desktop/celular e rolagem.');
  console.log(`Capturas: ${directory}`);
} finally {
  releaseAugust?.();
  await browser?.close();
  await vite?.close();
  await Promise.all([htmlFile, appFile].map((file) => unlink(file).catch(() => {})));
}
