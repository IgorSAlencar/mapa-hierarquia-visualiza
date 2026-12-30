import assert from 'node:assert/strict';
import path from 'node:path';
import { chooseSelectValue } from './ui-select.mjs';
import { attachPortfolioProduction, portfolioProductionWindow } from '../server/domain/padePortfolioProduction.js';

export async function checkPortfolioAccounts(page, directory, personal, suffix) {
  const choose = async (trigger, value) => {
    await page.getByRole('listbox').waitFor({ state: 'hidden' });
    await chooseSelectValue(page, trigger, value);
    await page.getByRole('listbox').waitFor({ state: 'hidden' });
  };
  const indicator = page.getByLabel(personal ? 'Meu indicador' : 'Indicador da equipe', { exact: true });
  const previousIndicator = await indicator.getAttribute('data-select-value');
  const previousView = await page.getByRole('button', { name: 'Mensal', exact: true }).getAttribute('aria-pressed') === 'true' ? 'Mensal' : 'Acumulado';
  const response = page.waitForResponse((response) => response.url().includes('/api/pade/carteira?') && response.url().includes('indicator=270') && response.ok());
  await choose(indicator, '270');
  const portfolio = await (await response).json();
  assert.equal(portfolio.production.failed, false);
  await page.getByLabel('Produção das lojas da carteira atual', { exact: true }).waitFor();
  const restore = page.getByRole('button', { name: personal ? 'Reabrir meu desempenho' : 'Reabrir desempenho da equipe', exact: true });
  await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
  const locatedIds = portfolio.agencies.flatMap((agency) => agency.stores).filter((store) => store.coordinates).map((store) => store.id).sort();
  await page.waitForFunction((ids) => JSON.stringify(window.__padeMap.getSource('region-overlay-lojas')?.serialize().data.features
    .map((feature) => feature.properties.chave_loja).sort()) === JSON.stringify(ids), locatedIds);
  if (await restore.count()) await restore.click();
  await page.waitForFunction(() => !window.__padeMap.isMoving());
  const camera = await page.evaluate(() => ({ center: window.__padeMap.getCenter().toArray(), zoom: window.__padeMap.getZoom() }));
  const stores = portfolio.agencies.flatMap((agency) => agency.stores);
  const waitMap = async (expected, selectedView) => {
    const view = personal ? 'monthly' : selectedView;
    const ids = expected.filter((store) => store.coordinates).map((store) => store.id).sort();
    const badges = expected.filter((store) => store.coordinates && store.production[view] !== null
      && (view !== 'monthly' || store.production.monthly !== 0 || store.production.recentProduction !== null))
      .map((store) => ({ id: `sql-loja-${store.id}`, band: store.production[view] !== 0 ? 'baixa' : view === 'monthly' && store.production.recentProduction ? 'media' : 'alta' }))
      .sort((a, b) => a.id.localeCompare(b.id));
    await page.waitForFunction(({ ids, badges }) => {
      const map = window.__padeMap;
      const points = map.getSource('region-overlay-lojas')?.serialize().data.features.map((feature) => feature.properties.chave_loja).sort();
      const actualBadges = map.getSource('planner-priority-badges')?.serialize().data.features
        .map((feature) => ({ id: feature.properties.id, band: feature.properties.priority_band })).sort((a, b) => a.id.localeCompare(b.id));
      return JSON.stringify(points) === JSON.stringify(ids) && JSON.stringify(actualBadges) === JSON.stringify(badges);
    }, { ids, badges });
  };
  await page.getByRole('button', { name: 'Mensal', exact: true }).click();
  await waitMap(stores, 'monthly');
  const legend = personal ? page.locator('[data-production-store-status]')
    : page.getByRole('region', { name: 'Legenda da produção de Contas', exact: true });
  const checkLegend = async (bands) => {
    if (personal) await legend.getByRole('button', { name: /^Produziu no mês:/ }).waitFor();
    else await page.waitForFunction(count => document.querySelector('[aria-label="Legenda da produção de Contas"]')?.querySelectorAll('li').length === count, bands);
  };
  if (page.viewportSize().width >= 768) {
    await legend.waitFor();
    await checkLegend(3);
    const panelBox = await page.locator('.pade-team').boundingBox();
    const legendBox = await legend.boundingBox();
    assert.ok(legendBox.x >= panelBox.x + panelBox.width && legendBox.y + legendBox.height <= page.viewportSize().height);
  } else assert.equal(await legend.isVisible(), false);
  const filter = page.getByLabel('Filtrar produção das lojas', { exact: true });
  for (const [value, expected] of [
    ['produced', stores.filter((store) => store.production.monthly !== null && store.production.monthly !== 0)],
    ['without', stores.filter((store) => store.production.monthly === 0)],
    ['recent', stores.filter((store) => store.production.monthly === 0 && store.production.recentProduction === true)],
    ['zero', stores.filter((store) => store.production.monthly === 0 && store.production.recentProduction === false)],
  ]) {
    await choose(filter, value);
    await waitMap(expected, 'monthly');
    assert.equal(await page.locator('.pade-team__store').count(), expected.length);
  }
  await page.getByRole('button', { name: 'Acumulado', exact: true }).click();
  assert.equal(await filter.getAttribute('data-select-value'), 'all');
  await waitMap(stores, 'accumulated');
  if (page.viewportSize().width >= 768) await checkLegend(2);
  const currentCamera = await page.evaluate(() => ({ center: window.__padeMap.getCenter().toArray(), zoom: window.__padeMap.getZoom() }));
  assert.deepEqual(currentCamera, camera, 'Filtros e visão não reenquadram o mapa');
  const located = stores.find((store) => store.coordinates);
  assert.ok(located);
  await page.getByLabel('Buscar na carteira', { exact: true }).fill(`Loja impossível ${Date.now()}`);
  await waitMap([], 'accumulated');
  await page.getByLabel('Buscar na carteira', { exact: true }).fill('');
  await waitMap(stores, 'accumulated');
  await page.getByLabel('Buscar na carteira', { exact: true }).fill(located.name);
  await page.getByRole('button', { name: `Localizar loja ${located.id}`, exact: true }).click();
  await page.getByLabel('Contas da loja na carteira', { exact: true }).waitFor();
  assert.match(await page.getByLabel('Contas da loja na carteira', { exact: true }).innerText(), /jan até [a-z]{3}'\d{2}/);
  const card = page.locator('[data-tutorial="map-store-selected"]');
  await card.waitFor();
  await card.getByText('Indicadores principais', { exact: true }).waitFor();
  const historyResponse = await page.request.get(new URL(`/api/map/lojas/${located.id}/producao`, page.url()).href);
  assert.ok(historyResponse.ok());
  const storeHistory = (await historyResponse.json()).history;
  const assertMainIndicators = async (period) => {
    const row = storeHistory.find((point) => point.periodo === period);
    const expected = row ? [row.qtdTrxContabil, row.qtdTrxNegocio].map((value) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value)) : ['—', '—'];
    assert.deepEqual(await card.getByLabel('Indicadores principais da loja').locator('strong').allTextContents(), expected);
  };
  await assertMainIndicators(Number(portfolio.production.period.replace('-', '')));
  const fonts = await card.evaluate((node) => [
    getComputedStyle(node.querySelector('[aria-label="Indicadores principais da loja"] strong')).fontSize,
    getComputedStyle(node.querySelector('[aria-label="Contas da loja na carteira"] > p')).fontSize,
  ]);
  assert.equal(fonts[0], fonts[1]);
  await card.getByRole('heading', { name: 'Contas por mês', exact: true }).waitFor();
  assert.equal(await card.getByText('Certificação', { exact: true }).count(), 0);
  assert.equal(await card.locator('details').count(), 0);
  assert.equal(await card.getByText('Informações rápidas', { exact: true }).count(), 0);
  await card.getByRole('button', { name: 'Ver visão padrão da loja', exact: true }).click();
  await card.getByText('Informações rápidas', { exact: true }).waitFor();
  await card.getByText('Certificação', { exact: true }).waitFor();
  await assertMainIndicators(storeHistory.at(-1).periodo);
  assert.equal(await card.getByLabel('Contas da loja na carteira', { exact: true }).count(), 0);
  await card.getByRole('button', { name: 'Voltar à visão de Contas', exact: true }).click();
  await card.getByRole('heading', { name: 'Contas por mês', exact: true }).waitFor();
  await assertMainIndicators(Number(portfolio.production.period.replace('-', '')));
  assert.ok(await card.evaluate((node) => node.scrollWidth <= node.clientWidth));
  await card.screenshot({ path: path.join(directory, `loja-contas-acumulado-${suffix}.png`), animations: 'disabled' });
  if (await restore.count()) {
    await page.getByRole('button', { name: 'Fechar informações da loja', exact: true }).click();
    await restore.click();
  }
  await page.getByLabel('Buscar na carteira', { exact: true }).fill('');
  await waitMap(stores, 'accumulated');
  await page.getByLabel('Produção das lojas da carteira atual', { exact: true }).scrollIntoViewIfNeeded();
  assert.ok(await page.locator('.pade-team').evaluate((node) => node.scrollWidth <= node.clientWidth));
  await page.screenshot({ path: path.join(directory, `contas-${suffix}.png`) });
  const mobile = page.viewportSize().width < 1024;
  if (mobile) await page.getByRole('button', { name: personal ? 'Minimizar meu desempenho' : 'Minimizar desempenho da equipe', exact: true }).click();
  await legend.waitFor();
  await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click();
  await page.waitForFunction(() => window.__padeMap.getLayoutProperty('planner-priority-badges-bg', 'visibility') === 'none');
  await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click();
  await waitMap(stores, 'accumulated');
  if (mobile) await restore.click();
  if (personal) {
    // Deterministic edge cases over the authorized portfolio; no SQL data changes.
    const window = portfolioProductionWindow(portfolio.production.period);
    const fixtureRows = [
      { storeId: stores[0].id, period: window.monthly, value: 4 },
      { storeId: stores[1].id, period: window.history[1], value: 6 },
    ];
    let failed = false;
    let incomplete = false;
    const fixture = () => attachPortfolioProduction(portfolio, portfolio.production.period, fixtureRows,
      incomplete ? [window.monthly] : [...new Set([...window.accumulated, ...window.history])], failed);
    const routePattern = '**/api/pade/carteira?*';
    const handler = (route) => new URL(route.request().url()).searchParams.get('indicator') === '270'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture()) }) : route.continue();
    await page.route(routePattern, handler);
    try {
      await page.getByRole('button', { name: 'Mensal', exact: true }).click();
      await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
      const fixtureStores = fixture().agencies.flatMap((agency) => agency.stores);
      await waitMap(fixtureStores, 'monthly');
      for (const [value, ids] of [['produced', [stores[0].id]], ['recent', [stores[1].id]], ['zero', stores.slice(2).map((store) => store.id)]]) {
        await choose(filter, value);
        await waitMap(fixtureStores.filter((store) => ids.includes(store.id)), 'monthly');
      }
      await choose(filter, 'all');
      await page.getByRole('button', { name: 'Acumulado', exact: true }).click();
      await waitMap(fixtureStores, 'accumulated');
      incomplete = true;
      await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
      await waitMap(fixture().agencies.flatMap((agency) => agency.stores), 'accumulated');
      await page.getByText('Há meses indisponíveis na base.', { exact: false }).waitFor();
      failed = true;
      await page.getByRole('button', { name: 'Tentar carregar produção novamente', exact: true }).click();
      await page.getByText('Não foi possível carregar a produção.', { exact: false }).waitFor();
      assert.ok(await page.locator('.pade-team__agency-head').count() > 0);
      failed = false; incomplete = false;
      await page.getByRole('button', { name: 'Tentar carregar produção novamente', exact: true }).click();
      await waitMap(fixtureStores, 'accumulated');
      await page.getByRole('button', { name: 'Mensal', exact: true }).click();
      await choose(filter, 'without');
      await page.getByLabel('Produção das lojas da carteira atual', { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, 'contas-situacoes-e-filtros.png') });
    } finally { await page.unroute(routePattern, handler); }
    await page.getByRole('button', { name: 'Acumulado', exact: true }).click();
    await page.getByRole('button', { name: 'Localizar carteira no mapa', exact: true }).click();
    await waitMap(stores, 'accumulated');
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 1440, height: 1440 });
    const agencyToggle = page.locator('.pade-team__agency-head > button:first-child').first();
    if (await agencyToggle.getAttribute('aria-expanded') !== 'true') await agencyToggle.click();
    await page.locator('.pade-team__body').evaluate((node) => { node.scrollTop = 0; });
    await page.locator('.pade-team').screenshot({ path: path.join(directory, 'meu-desempenho-contas-painel.png'), animations: 'disabled' });
    await page.setViewportSize(viewport);
    await page.getByRole('button', { name: 'Mensal', exact: true }).click();
    await waitMap(stores, 'monthly');
    await legend.waitFor();
    await checkLegend(3);
    await page.locator('.pade-team__body').evaluate((node) => { node.scrollTop = 0; });
    await page.screenshot({ path: path.join(directory, 'meu-desempenho-contas-legenda.png'), animations: 'disabled' });
    const dailyPattern = '**/api/map/lojas/*/contas-diarias?*';
    let failDaily = true;
    const dailyHandler = (route) => {
      const period = new URL(route.request().url()).searchParams.get('period');
      if (failDaily) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
      if (period.startsWith('2000-')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ period, available: false, points: [] }) });
      return route.continue();
    };
    await page.route(dailyPattern, dailyHandler);
    try {
      const sample = stores.find((store) => store.coordinates && store.production.monthly > 0) ?? located;
      await page.getByLabel('Buscar na carteira', { exact: true }).fill(sample.name);
      await page.getByRole('button', { name: `Localizar loja ${sample.id}`, exact: true }).click();
      await card.getByText('Não foi possível carregar a produção diária.', { exact: true }).waitFor();
      failDaily = false;
      const dailyResponse = page.waitForResponse((response) => response.url().includes('/contas-diarias?') && response.ok());
      await card.getByRole('button', { name: 'Tentar carregar gráfico novamente', exact: true }).click();
      const dailyData = await (await dailyResponse).json();
      assert.equal(dailyData.available, true);
      await card.getByRole('img', { name: /Contas por dia útil/ }).waitFor();
      assert.ok(await card.locator('.recharts-bar-rectangle').count() > 0);
      await card.getByText('Indicadores principais', { exact: true }).waitFor();
      await card.getByRole('button', { name: 'Tentar comparação novamente', exact: true }).click();
      const comparisonSummary = card.getByLabel('Resumo da comparação de Contas', { exact: true });
      await comparisonSummary.waitFor();
      assert.equal(await card.locator('.recharts-line-curve').count(), 1);
      const compareMonth = card.getByLabel('Mês para comparar Contas', { exact: true });
      const originalMonth = await compareMonth.getAttribute('data-select-value');
      const [year, month] = originalMonth.split('-').map(Number);
      const anotherMonth = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
      await choose(compareMonth, anotherMonth);
      await comparisonSummary.waitFor();
      assert.equal(await compareMonth.getAttribute('data-select-value'), anotherMonth);
      await choose(compareMonth, '');
      assert.equal(await card.locator('.recharts-line-curve').count(), 0);
      await choose(compareMonth, anotherMonth);
      await comparisonSummary.waitFor();
      await choose(compareMonth, '2000-01');
      await card.getByText(/Dados indisponíveis para .*'00\./).waitFor();
      assert.equal(await comparisonSummary.count(), 0);
      assert.ok(await card.locator('.recharts-bar-rectangle').count() > 0);
      await choose(compareMonth, originalMonth);
      await comparisonSummary.waitFor();
      assert.equal(await compareMonth.getAttribute('data-select-value'), originalMonth);
      await page.mouse.move(0, 0);
      await card.screenshot({ path: path.join(directory, 'loja-contas-mensal.png'), animations: 'disabled' });
      await page.screenshot({ path: path.join(directory, 'meu-desempenho-loja-contas.png'), animations: 'disabled' });
      await page.getByRole('button', { name: 'Minimizar meu desempenho', exact: true }).click();
      await page.waitForFunction(() => {
        const selected = document.querySelector('[data-tutorial="map-store-selected"]');
        const restore = document.querySelector('.pade-team__restore');
        if (!selected || !restore) return false;
        const a = selected.getBoundingClientRect(); const b = restore.getBoundingClientRect();
        const x = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
        const y = (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2;
        return x >= a.left && x <= a.right && selected.contains(document.elementFromPoint(x, y));
      });
      await page.screenshot({ path: path.join(directory, 'loja-contas-frente-meu-desempenho.png'), animations: 'disabled' });
    } finally { await page.unroute(dailyPattern, dailyHandler); }
    await page.getByRole('button', { name: 'Fechar informações da loja', exact: true }).click();
    if (await restore.count()) await restore.click();
    await page.getByLabel('Buscar na carteira', { exact: true }).fill('');
    console.log('Contas UI: três cores, histórico incompleto, falha e recuperação de produção OK.');
  }
  await choose(indicator, personal ? '75' : previousIndicator);
  await page.waitForFunction(() => window.__padeMap.getSource('planner-priority-badges').serialize().data.features.length === 0);
  assert.equal(await page.getByLabel('Contas da loja na carteira', { exact: true }).count(), 0);
  if (personal && previousIndicator !== '75') await choose(indicator, previousIndicator);
  await page.getByRole('button', { name: previousView, exact: true }).click();
  console.log(`Contas UI ${suffix}: valores, filtros, badges, busca, detalhe, visibilidade e câmera OK.`);
}
