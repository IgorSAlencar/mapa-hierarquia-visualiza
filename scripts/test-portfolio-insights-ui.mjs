// UI regression with isolated fixtures. No database or external service writes.
// Optional arguments: bundled playwright/index.mjs, Chromium executable.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chooseSelectValue } from './ui-select.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.portfolio-insights-ui.local');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
const summary = { value: 18, producing: 1, zero: 0, unavailable: 0 };
const production = { monthly: summary, accumulated: { ...summary, value: 160 } };
const portfolio = { basis: 'current', generatedAt: '2026-11-22T12:00:00Z',
  production: { ...production, indicator: 270, period: '2026-11', monthlyReady: true, accumulatedReady: true, historyReady: true, failed: false },
  summary: { agencyCount: 1, storeCount: 1, unmappedAgencyCount: 0, unmappedStoreCount: 0 },
  agencies: [{ id: '101', name: 'AGÊNCIA DA CARTEIRA', municipality: 'Osasco', uf: 'SP', coordinates: [-46.7, -23.5], managers: [], production,
    stores: [{ id: '999', name: 'LOJA 999', agencyId: '101', municipality: 'Osasco', uf: 'SP', coordinates: [-46.7, -23.5], production: { monthly: 18, accumulated: 160, recentProduction: true } }] }],
};
const entity = { entityType: 3, entityKey: 123, label: 'SUPERVISÃO 123', name: 'Carteira de teste', roleLabel: 'Gerente Comercial' };
const metric = { delivered: 18, target: 50, percentage: 36, gap: -32, status: 'ok' };
let server; let browser; let page;
try {
  await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import PadeTeamPanel from '../src/components/navigator/PadeTeamPanel'; import '../src/index.css';
    const user = { role: 'supervisor', funcional: '123', nome: 'Teste', email: null, isAdmin: false, scope: null };
    function App() {
      const [selection, setSelection] = React.useState({ indicator: 270, period: '2026-11', view: 'monthly' });
      const [mapState, setMapState] = React.useState(null);
      window.readPortfolioMap = () => mapState;
      return <main style={{ position: 'relative', height: '100dvh', background: '#edf1f4' }}><PadeTeamPanel user={user} selection={selection} onSelectionChange={setSelection} onClose={() => {}}
        onExpandedChange={() => {}} mapState={mapState} onMapChange={setMapState} /></main>;
    }
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') },
    plugins: [{ name: 'portfolio-insights-fixtures', configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/api/pade/')) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(req.url.startsWith('/api/pade/carteira') ? portfolio : {
          entity, product: { indicator: 270, label: 'Abertura de Contas', unit: 'integer', color: '#cc092f', positionIndicator: false, monthly: metric, accumulated: metric },
          period: '2026-11', availablePeriods: ['2026-11'], indicators: [{ indicator: 270, label: 'Abertura de Contas' }],
          items: [], coordinations: [], coverage: { monthly: {}, accumulated: {} }, paceApplicable: false, paceCalendar: null,
        }));
      });
    } }],
  });
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}) });
  page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.portfolio-insights-ui.local/index.html`);
  const actual = page.getByRole('button', { name: 'Carteira atual', exact: true });
  const preview = page.getByRole('button', { name: /Modelo de insights/ });
  await page.locator('.pade-team__agency-head').waitFor();
  assert.equal(await actual.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.portfolio-insights').count(), 0);
  await page.getByRole('button', { name: 'Lojas da agência 101', exact: true }).click();
  assert.match(await page.locator('.pade-team__store').innerText(), /18 contas/);
  assert.equal(await page.locator('.pade-team__store > span > small').innerText(), 'Osasco/SP');
  await preview.click();
  const model = page.getByLabel('Modelo de análise da carteira', { exact: true });
  const backToPortfolio = page.getByRole('button', { name: 'Voltar à carteira atual', exact: true });
  const backToAgencies = model.getByRole('button', { name: 'Voltar às agências', exact: true });
  await model.getByRole('heading', { name: 'Agências', exact: true }).waitFor();
  assert.equal(await page.locator('.portfolio-insight-agency').count(), 3);
  assert.equal(await page.locator('.portfolio-insight-store').count(), 0);
  assert.equal(await page.locator('.pade-team__controls, .pade-team__summary, .pade-team__context, .pade-team__locate, .pade-team__breadcrumbs').count(), 0);
  assert.equal(await page.locator('.portfolio-insights__overview, .portfolio-insights__filters, .portfolio-insights__group').count(), 0);
  assert.match(await page.locator('.pade-team__header').innerText(), /Dados fictícios/);
  assert.equal(await backToPortfolio.isVisible(), true);
  const legend = model.getByLabel('Legenda das cores das lojas', { exact: true });
  assert.match(await legend.innerText(), /Queda\/parada/);
  assert.match(await legend.innerText(), /Zeradas há meses/);
  assert.match(await legend.innerText(), /Bom ritmo/);
  assert.match(await legend.innerText(), /Nova produção/);
  assert.match(await legend.innerText(), /Sem comparação/);
  assert.deepEqual(await page.locator('.portfolio-insight-agency').first().locator('.portfolio-insight-agency__mix b').allTextContents(), ['2', '1', '1']);
  assert.equal(await page.locator('.portfolio-insight-agency').last().locator('[data-group="new"] b').innerText(), '1');
  await legend.getByText('Cores e quantidades', { exact: true }).click();
  assert.match(await legend.innerText(), /não a quantidade de contas/);
  assert.match(await legend.innerText(), /mais de 15%/);
  await legend.getByText('Cores e quantidades', { exact: true }).click();
  await page.locator('.pade-team').screenshot({ path: path.join(directory, 'modelo-agencias-desktop.png') });

  const generalView = model.getByRole('button', { name: 'Todas as lojas', exact: true });
  const agenciesView = model.getByRole('button', { name: 'Agências', exact: true });
  const filter = model.getByLabel('Filtrar lojas do modelo', { exact: true });
  const sort = model.getByLabel('Ordenar lojas do modelo', { exact: true });
  await generalView.click();
  assert.equal(await page.locator('.portfolio-insight-store').count(), 8);
  assert.equal(await page.locator('.portfolio-insight-agency').count(), 0);
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /São Bernardo/);
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /Ag. 705 · Colômbia/);
  await chooseSelectValue(page, filter, 'opportunity');
  assert.equal(await page.locator('.portfolio-insight-store').count(), 2);
  await chooseSelectValue(page, filter, 'attention');
  assert.equal(await page.locator('.portfolio-insight-store').count(), 4);
  await chooseSelectValue(page, sort, 'production');
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /Osasco Centro/);
  await agenciesView.click();
  assert.equal(await page.locator('.portfolio-insight-agency').count(), 3);
  await generalView.click();
  assert.equal(await filter.getAttribute('data-select-value'), 'attention');
  assert.equal(await sort.getAttribute('data-select-value'), 'production');
  await chooseSelectValue(page, filter, 'all');
  await chooseSelectValue(page, sort, 'production');
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /Barão Geraldo/);
  await chooseSelectValue(page, sort, 'transactions');
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /Barão Geraldo/);
  await chooseSelectValue(page, sort, 'least_production');
  assert.equal(await page.locator('.portfolio-insight-store').first().locator('[data-period="current"] strong').innerText(), '0');
  await chooseSelectValue(page, sort, 'decline');
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /São Bernardo/);
  await chooseSelectValue(page, sort, 'name');
  assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /Barão Geraldo/);
  await model.getByLabel('Buscar na carteira simulada').fill('sao bernardo');
  assert.equal(await page.locator('.portfolio-insight-store').count(), 1);
  await model.getByLabel('Buscar na carteira simulada').fill('sem resultado');
  await model.getByRole('button', { name: 'Limpar filtros', exact: true }).click();
  assert.equal(await page.locator('.portfolio-insight-store').count(), 8);
  await chooseSelectValue(page, sort, 'priority');
  await page.locator('.pade-team').screenshot({ path: path.join(directory, 'modelo-todas-lojas-desktop.png') });
  await agenciesView.click();

  // Search locates an agency, but opening it always shows its complete portfolio.
  await model.getByLabel('Buscar na carteira simulada').fill('sao bernardo');
  assert.equal(await page.locator('.portfolio-insight-agency').count(), 1);
  assert.match(await page.locator('.portfolio-insight-agency__result').innerText(), /62/);
  const agencyScrollTop = await page.locator('.pade-team__body').evaluate((node) => node.scrollTop);
  await model.getByRole('button', { name: 'Ver lojas da agência Colômbia', exact: true }).click();
  assert.equal(await page.locator('.portfolio-insight-store').count(), 4);
  assert.equal(await page.locator('.portfolio-insight-agency').count(), 0);
  assert.equal(await page.locator('.portfolio-insights__search, .portfolio-insights__filters').count(), 0);
  assert.equal(await backToAgencies.isVisible(), true);
  assert.match(await page.locator('.portfolio-insights__agency-context').innerText(), /Colômbia/);
  const osasco = page.locator('.portfolio-insight-store').filter({ hasText: 'Osasco Centro' });
  assert.equal(await osasco.locator('[data-period="current"] strong').innerText(), '18');
  assert.equal(await osasco.locator('[data-period="previous"] strong').innerText(), '45');
  assert.match(await osasco.locator('.portfolio-insight-delta').innerText(), /27 contas a menos/);
  await page.locator('.portfolio-insight-store__trigger').first().click();
  assert.match(await page.locator('.portfolio-insight-store__details').innerText(), /680/);
  assert.match(await page.locator('.portfolio-insight-store__details').innerText(), /Próximo passo sugerido/);
  await page.locator('.portfolio-insight-store').first().screenshot({ path: path.join(directory, 'modelo-detalhe-loja.png') });
  await page.locator('.pade-team__body').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await backToAgencies.click();
  assert.equal(await model.getByLabel('Buscar na carteira simulada').inputValue(), 'sao bernardo');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-agency-id') === '705');
  await page.waitForFunction((top) => Math.abs(document.querySelector('.pade-team__body').scrollTop - top) <= 1, agencyScrollTop);
  await model.getByRole('button', { name: 'Limpar busca da simulação', exact: true }).click();
  await model.getByRole('button', { name: 'Ver lojas da agência Barão de Itapura', exact: true }).click();
  assert.equal(await page.locator('.portfolio-insight-store').count(), 2);
  assert.ok((await page.locator('.portfolio-insight-store').allTextContents()).every((text) => text.includes('Campinas/SP')));
  await backToAgencies.click();
  await model.getByLabel('Buscar na carteira simulada').fill('sem resultado');
  assert.match(await model.innerText(), /Nenhuma agência encontrada/);
  await model.getByRole('button', { name: 'Limpar busca', exact: true }).click();

  for (const [width, height] of [[390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await page.locator('.portfolio-insight-store').count(), 0);
    assert.equal(await page.locator('.portfolio-insight-agency').count(), 3);
    await page.locator('.pade-team').screenshot({ path: path.join(directory, 'modelo-agencias-' + width + '.png') });
    await model.getByRole('button', { name: 'Ver lojas da agência Colômbia', exact: true }).click();
    assert.equal(await page.locator('.portfolio-insight-store').count(), 4);
    const firstStore = await page.locator('.portfolio-insight-store').first().boundingBox();
    assert.ok(firstStore.y < height * 0.45, 'Stores should appear in the upper half of the viewport, without stacked summaries or controls');
    assert.ok(await page.locator('.pade-team').evaluate((node) => node.scrollWidth <= node.clientWidth));
    assert.ok(await model.evaluate((node) => node.scrollWidth <= node.clientWidth));
    await page.locator('.pade-team').screenshot({ path: path.join(directory, 'modelo-' + width + '.png') });
    await page.locator('.pade-team__body').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const backBox = await backToAgencies.boundingBox();
    const headerBox = await page.locator('.pade-team__header').boundingBox();
    assert.ok(backBox.y >= headerBox.y + headerBox.height - 1 && backBox.y + backBox.height < height, 'Back must remain visible after scrolling');
    await backToAgencies.click();
    assert.equal(await page.locator('.portfolio-insight-agency').count(), 3);
    await generalView.click();
    assert.equal(await page.locator('.portfolio-insight-store').count(), 8);
    assert.ok(await model.evaluate((node) => node.scrollWidth <= node.clientWidth));
    await sort.click();
    const menuBox = await page.getByRole('listbox').boundingBox();
    assert.ok(menuBox.x >= 0 && menuBox.x + menuBox.width <= width, 'Sort menu must stay inside a narrow viewport');
    await page.getByRole('option', { name: 'Maior queda', exact: true }).click();
    assert.match(await page.locator('.portfolio-insight-store').first().innerText(), /São Bernardo/);
    await page.locator('.pade-team').screenshot({ path: path.join(directory, 'modelo-todas-lojas-' + width + '.png') });
    await chooseSelectValue(page, sort, 'priority');
    await agenciesView.click();
  }
  // Exiting from a store view and reopening must start at agencies, every time.
  await model.getByRole('button', { name: 'Ver lojas da agência Colômbia', exact: true }).click();
  await backToPortfolio.click();
  await actual.waitFor();
  assert.equal(await page.locator('.pade-team__controls').count(), 1);
  await page.getByRole('button', { name: 'Acumulado', exact: true }).click();
  await preview.click();
  assert.equal(await page.locator('.portfolio-insight-agency').count(), 3);
  assert.equal(await page.locator('.portfolio-insight-store').count(), 0);
  assert.match(await model.innerText(), /Novembro de 2026/);
  await backToPortfolio.click();
  assert.match(await page.locator('.pade-team__production-totals').first().innerText(), /160 contas/);
  assert.equal(await page.evaluate(() => window.readPortfolioMap()), null);
  await page.getByRole('button', { name: 'Localizar loja 999', exact: true }).click();
  await page.waitForFunction(() => window.readPortfolioMap()?.focus?.id === '999');
  assert.equal(await page.evaluate(() => window.readPortfolioMap()?.focus?.id), '999');
  await page.getByRole('button', { name: 'Reabrir meu desempenho', exact: true }).click();
  // A large agency still renders category counts, rather than one mark per store.
  const largePage = await browser.newPage({ viewport: { width: 320, height: 844 } });
  largePage.on('pageerror', (error) => errors.push(error.message));
  await largePage.route('**/src/data/portfolioInsightsMock.ts*', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body + '\nPORTFOLIO_INSIGHTS_DEMO.stores = Array.from({ length: 600 }, (_, index) => ({ ...PORTFOLIO_INSIGHTS_DEMO.stores[index % 8], id: String(index) }));\n' });
  });
  await largePage.goto(`http://127.0.0.1:${server.httpServer.address().port}/.portfolio-insights-ui.local/index.html`);
  await largePage.getByRole('button', { name: /Modelo de insights/ }).click();
  await largePage.locator('.portfolio-insight-agency').first().waitFor();
  assert.match(await largePage.locator('.portfolio-insights__entry').innerText(), /600 lojas/);
  const largeMix = largePage.locator('.portfolio-insight-agency').first().locator('.portfolio-insight-agency__mix');
  assert.equal(await largeMix.locator('> span').count(), 3);
  assert.deepEqual(await largeMix.locator('b').allTextContents(), ['150', '75', '75']);
  assert.ok(await largePage.locator('.portfolio-insight-agency__mix').evaluateAll((nodes) => nodes.every((node) => node.children.length <= 5)));
  assert.ok(await largePage.locator('.pade-team').evaluate((node) => node.scrollWidth <= node.clientWidth));
  await largePage.locator('.pade-team').screenshot({ path: path.join(directory, 'modelo-agencias-600-lojas.png') });
  await largePage.close();
  assert.deepEqual(errors, []);
  console.log('Portfolio insights UI passed: agency-first entry, all stores, situation filters, all six sort options, preserved controls between views, agency drill-down/back, complete agency totals, reopening, desktop and 320x568/390x844, real portfolio/map isolation.');
  console.log('Screenshots: ' + directory);
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
