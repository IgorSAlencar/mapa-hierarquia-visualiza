import assert from 'node:assert/strict';

export async function runCurrentHierarchyColors({ page, panel, fixture, errors, simulationRequests }) {
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
  await dialog.getByText('12 selecionados', { exact: true }).waitFor();
  await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('End');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  // This flow deliberately never generates executive portfolios.
  await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
  const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
  const choose = async name => {
    await controls.getByRole('button', { name: 'Coloração por Ger. Gestão/Ger. Comercial III', exact: true }).click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
    await page.getByRole('menu', { name: 'Coloração das carteiras atuais', exact: true }).waitFor({ state: 'hidden' });
  };
  const colors = () => page.evaluate(() => Object.fromEntries(window.testMap.getSource('territory-areas').serialize().data.features.map(feature => [feature.properties.chave_supervisao, feature.properties.compare_color])));
  const businessPaint = () => page.evaluate(() => ({ stores: window.testMap.getPaintProperty('region-overlay-lojas-cir', 'circle-color'), agencies: window.testMap.getPaintProperty('region-overlay-agencias-cir', 'circle-color') }));
  await page.waitForFunction(() => window.testMap?.getSource('territory-areas')?.serialize().data.features.length === 12);
  const originalPaint = await businessPaint();
  await controls.getByRole('button', { name: 'Atual', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getSource('territory-simulation')?.serialize().data.features.filter(feature => feature.geometry.type === 'Point').length === 12);
  const originalColors = await colors();
  const checkPalette = async (count, level) => {
    await page.waitForFunction(count => {
      const m = window.testMap, areas = m.getSource('territory-areas')?.serialize().data.features;
      const seats = m.getSource('territory-simulation')?.serialize().data.features.filter(feature => feature.geometry.type === 'Point');
      const groups = m.getSource('territory-groups')?.serialize().data.features;
      return groups?.length === count && areas?.length === 12 && seats?.length === 12 && new Set(areas.map(feature => feature.properties.compare_color)).size === count
        && seats.every(seat => areas.some(area => area.properties.chave_supervisao === seat.properties.chave_supervisao && area.properties.compare_color === seat.properties.color) && m.hasImage(seat.properties.seatIcon));
    }, count);
    assert.equal(await controls.getByRole('button', { name: 'Atual', exact: true }).getAttribute('aria-pressed'), 'true');
    const palette = await colors(), registered = new Map();
    for (const manager of fixture.input.managers) {
      const id = level === 'area' ? manager.areaManagerKey : manager.coordinatorKey;
      if (registered.has(id)) assert.equal(palette[manager.key], registered.get(id)); else registered.set(id, palette[manager.key]);
    }
    assert.equal(new Set(registered.values()).size, registered.size);
    assert.deepEqual(await businessPaint(), originalPaint, 'business markers retain their original presentation');
    const legend = controls.locator('details[aria-label="Legenda das carteiras atuais"]');
    if (!await legend.evaluate(el => el.open)) await legend.locator('summary').click();
    assert.equal(await legend.locator('li').count(), count);
    return palette;
  };
  // The action must also work when launched from the proposed view.
  await controls.getByRole('button', { name: 'Proposta', exact: true }).click();
  await choose('Ger. Gestão');
  const areaPalette = await checkPalette(2, 'area');
  await controls.getByRole('combobox', { name: 'Estado no mapa da simulação', exact: true }).click();
  await page.getByRole('option', { name: 'BA · Bahia', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.length < 12);
  await choose('Ger. Gestão');
  assert.deepEqual(await checkPalette(2, 'area'), areaPalette, 'reapplying a level restores all portfolios with stable colors');
  await choose('Ger. Comercial III');
  const coordinationPalette = await checkPalette(6, 'coordination');
  assert.notDeepEqual(coordinationPalette, areaPalette);
  await controls.getByRole('button', { name: 'Gerências', exact: true }).click();
  const sidebar = page.getByRole('complementary', { name: 'Território de Atuação', exact: true });
  await sidebar.getByRole('button', { name: 'Selecionar SUPERVISÃO 001 no mapa', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getFilter('territory-focus-line').includes(1));
  await page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true }).waitFor();
  await choose('Ger. Gestão');
  await checkPalette(2, 'area');
  await sidebar.getByRole('button', { name: 'Minimizar território', exact: true }).click();
  await page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true }).waitFor({ state: 'hidden' });
  for (const width of [1440, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await controls.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, 'color controls fit ' + width);
    await controls.getByRole('button', { name: 'Coloração por Ger. Gestão/Ger. Comercial III', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Coloração das carteiras atuais', exact: true }); await menu.waitFor();
    const bounds = await menu.boundingBox(); assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width, 'palette menu stays inside viewport');
    await page.screenshot({ path: `tmp/territory-current-colors-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape'); await menu.waitFor({ state: 'hidden' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await controls.getByRole('button', { name: 'Ocultar áreas de atuação', exact: true }).click();
  await choose('Ger. Comercial III');
  await checkPalette(6, 'coordination');
  assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-group-fill', 'visibility')), 'none');
  assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-fill', 'visibility')), 'none', 'coloring respects hidden areas');
  await controls.getByRole('button', { name: 'Mostrar áreas de atuação', exact: true }).click();
  await choose('Padrão da simulação');
  await page.waitForFunction(expected => JSON.stringify(Object.fromEntries(window.testMap.getSource('territory-areas').serialize().data.features.map(feature => [feature.properties.chave_supervisao, feature.properties.compare_color]))) === JSON.stringify(expected), originalColors);
  assert.equal(await controls.locator('details[aria-label="Legenda das carteiras atuais"]').count(), 0);
  await controls.getByRole('button', { name: 'Comparar', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-proposed-outline', 'visibility') === 'visible');
  assert.equal(await page.evaluate(() => window.testMap.getPaintProperty('territory-line', 'line-color')), '#c66912');
  assert.equal(simulationRequests(), 1, 'coloring never refetches or recalculates the simulation');
  assert.deepEqual(errors, []);
  console.log('PASS: registered Gestão/Comercial III colors without generated portfolios, all regions and matching seat pins, legend, stable palette, scope/focus reset, original colors restore, hidden areas, compare mode and responsive menu.');
}
