import assert from 'node:assert/strict';

export async function runUnitPortfolioFlow({ page, summaryTable, simulationRequests }) {
  for (const unit of ['agencies', 'stores']) {
    const stores = unit === 'stores', label = stores ? 'Lojas ativas participantes' : 'Agências participantes';
    await summaryTable.getByRole('rowheader', { name: label, exact: true }).locator('..').getByRole('cell').last().click();
    const modal = page.getByRole('dialog', { name: label, exact: true }); await modal.waitFor();
    const mode = modal.getByRole('group', { name: 'Carteira da gerência', exact: true });
    const search = modal.getByRole('textbox', { name: 'Buscar unidades do indicador', exact: true });
    const ids = () => modal.locator('.territory-summary-units tbody th').allTextContents().then(rows => rows.map(text => text.split(' · ')[0]));
    const select = async term => {
      await modal.getByRole('combobox', { name: 'Filtrar gerência comercial', exact: true }).click();
      await page.getByRole('combobox', { name: 'Buscar gerência comercial', exact: true }).fill(term);
      await page.getByRole('option').filter({ hasText: term === 'Leomiro' ? 'BARREIRAS-CENTRO' : 'BALSAS - MA' }).click();
      await page.getByRole('combobox', { name: 'Buscar gerência comercial', exact: true }).waitFor({ state: 'hidden' });
      await modal.waitFor();
    };
    await select('Leomiro');
    assert.deepEqual(await ids(), stores ? ['13'] : ['102'], 'proposed portfolio uses the destination manager');
    await mode.getByRole('button', { name: 'Atual', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['11', '12'] : ['101'], 'current portfolio keeps units ceded to another manager');
    await mode.getByRole('button', { name: 'Comparar', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['11', '12', '13'] : ['101', '102'], 'comparison is a distinct union');
    const insights = modal.getByRole('region', { name: 'Comparação da carteira selecionada', exact: true });
    await insights.waitFor();
    const cards = modal.locator('.territory-unit-insights__cards');
    assert.match(await cards.getByRole('button', { name: 'Filtrar unidades recebidas', exact: true }).innerText(), /1/);
    assert.match(await cards.getByRole('button', { name: 'Filtrar unidades cedidas', exact: true }).innerText(), stores ? /2/ : /1/);
    assert.match(await modal.locator('.territory-unit-insights__production strong').first().getAttribute('title'), /47\.600\.000,00.*23\.800\.000,00/);
    await cards.getByRole('button', { name: 'Filtrar unidades recebidas', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['13'] : ['102']);
    await cards.getByRole('button', { name: 'Filtrar unidades cedidas', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['11', '12'] : ['101']);
    await cards.getByRole('button', { name: 'Filtrar unidades mantidas', exact: true }).click();
    assert.deepEqual(await ids(), []);
    await cards.getByRole('button', { name: 'Exibir carteira completa', exact: true }).click();
    const fullInsights = await modal.locator('.territory-unit-insights').innerText();
    await search.fill('sem resultado'); assert.deepEqual(await ids(), []);
    assert.equal(await modal.locator('.territory-unit-insights').innerText(), fullInsights, 'search cannot alter portfolio totals');
    await search.fill('');
    for (const width of [1440, 1024, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.querySelector('.territory-summary-units').scrollWidth <= el.querySelector('.territory-summary-units').clientWidth + 1), true, 'portfolio filter and insights fit ' + width);
      await page.screenshot({ path: `tmp/territory-unit-portfolio-${unit}-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await mode.getByRole('button', { name: 'Atual', exact: true }).click();
    await search.fill(stores ? '11' : '101');
    await modal.locator('.territory-summary-units tbody tr td').first().click();
    await modal.getByRole('navigation', { name: 'Navegação da gerência', exact: true }).getByRole('button', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
    await modal.getByRole('button', { name: 'Voltar ao indicador', exact: true }).click();
    assert.equal(await search.inputValue(), stores ? '11' : '101');
    assert.equal(await mode.getByRole('button', { name: 'Atual', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.match(await modal.getByRole('combobox', { name: 'Filtrar gerência comercial', exact: true }).innerText(), /BARREIRAS-CENTRO/);
    await search.fill('');
    await select('Jamerson');
    await mode.getByRole('button', { name: 'Proposta', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['11', '12'] : ['101'], 'changing manager reverses transfer direction');
    await mode.getByRole('button', { name: 'Atual', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['13'] : ['102']);
    await mode.getByRole('button', { name: 'Comparar', exact: true }).click();
    await modal.getByRole('button', { name: 'Filtrar unidades recebidas', exact: true }).click();
    assert.deepEqual(await ids(), stores ? ['11', '12'] : ['101']);
    await modal.getByRole('button', { name: 'Limpar filtros', exact: true }).click();
    assert.equal(await modal.locator('.territory-summary-units tbody tr').count(), stores ? 3 : 2);
    assert.equal(await mode.getByRole('button', { name: 'Proposta', exact: true }).getAttribute('aria-pressed'), 'true');
    await modal.getByRole('button', { name: 'Close', exact: true }).click(); await modal.waitFor({ state: 'hidden' });
  }
  assert.equal(simulationRequests(), 1, 'portfolio inspection does not refetch or recalculate');
  console.log('PASS: searchable manager filter, current/proposed/compare agency and store portfolios, received/ceded/retained filters, complete signed production totals, owner-aware drilldown, persistent filters, reset and 1440/1024/800/390/320px layouts.');
}
