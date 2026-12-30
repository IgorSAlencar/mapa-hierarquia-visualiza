import assert from 'node:assert/strict';

export function executiveFlowFixture({ individualAreas = false } = {}) {
  const clusters = [{ uf: 'BA', code: '2927408', point: [-39, -12] }, { uf: 'PI', code: '2211001', point: [-42, -5] },
    { uf: 'GO', code: '5208707', point: [-48, -16] }, { uf: 'PR', code: '4106902', point: [-50, -25] }];
  const fc = features => ({ type: 'FeatureCollection', features });
  const polygon = ([x, y]) => ({ type: 'Polygon', coordinates: [[[x - .15, y - .15], [x + .15, y - .15], [x + .15, y + .15], [x - .15, y + .15], [x - .15, y - .15]]] });
  const input = { period: 202611, productionPeriods: [202610, 202611], available: true, productionAvailable: true,
    managers: Array.from({ length: 12 }, (_, index) => {
      const cluster = clusters[Math.floor(index / 3)], area = index % 2 + 2;
      return { key: index + 1, name: `SUPERVISÃO ${String(index + 1).padStart(3, '0')}`, person: `Responsável ${index + 1}`, areaManagerKey: area,
        areaRegion: `GERENCIA DE AREA 0${area}`, coordinatorKey: area * 100 + Math.floor(index / 2) % 3, coordinatorRegion: `COMERCIAL III ${area}-${Math.floor(index / 2) % 3}`,
        seatUf: cluster.uf, seatAgencyId: String(1000 + (index + 1) * 10), seatAgencyName: `Sede ${index + 1}`, seat: [cluster.point[0] + index % 3 * .03, cluster.point[1]] };
    }), agencies: [], municipalities: fc(clusters.map(cluster => ({ type: 'Feature', properties: { municipalityCode: cluster.code }, geometry: polygon(cluster.point) }))) };
  input.agencies = input.managers.flatMap(manager => [0, 1].map(index => {
    const cluster = clusters[manager.key === 1 && index === 1 ? 1 : Math.floor((manager.key - 1) / 3)], id = String(1000 + manager.key * 10 + index);
    const position = manager.key === 1 && index === 1 ? cluster.point : [manager.seat[0] + index * .002, manager.seat[1]];
    return { id, owner: manager.key, name: `Agência ${id}`, locked: false, uf: cluster.uf, position,
      stores: Array.from({ length: 3 }, (_, store) => ({ id: String(10000 + manager.key * 100 + index * 10 + store), name: `Loja ${manager.key}-${index}-${store}`,
        agencyId: id, municipalityCode: cluster.code, position: [position[0] + store * .001, position[1]], credit: manager.key * 1000,
        business: manager.key * 10, accounting: manager.key * 100, breakEven: store % 2, months: 2 })) };
  }));
  const point = (manager, id, position, agencyId) => ({ type: 'Feature', properties: { chave_supervisao: manager.key, id, nome: `Ponto ${id}`, codAg: agencyId,
    hasPortfolioActivity: true, tipoPosto: 'Varejo',
    gerenteComercial: manager.person, descSupervisao: manager.name }, geometry: { type: 'Point', coordinates: position } });
  const data = { period: input.period, available: true, generatedAt: 'executive-fixture', missingGeometryCodes: [],
    options: { gerencias: [2, 3].map(key => ({ chave: key, descricao: `GERENCIA DE AREA 0${key}` })),
      coordenacoes: [...new Map(input.managers.map(manager => [manager.coordinatorKey, { chave: manager.coordinatorKey, chaveGerenciaArea: manager.areaManagerKey, descricao: manager.coordinatorRegion }])).values()] },
    summary: { managerCount: 12, municipalityCount: 4, storeCount: 72, agencyCount: 24, unmappedStoreCount: 0 },
    items: input.managers.map(manager => ({ chaveSupervisao: manager.key, nome: manager.name, gerenteComercial: manager.person, color: '#2563eb',
      municipalityCodes: [...new Set(input.agencies.filter(agency => agency.owner === manager.key).flatMap(agency => agency.stores.map(store => store.municipalityCode)))],
      municipalityCount: manager.key === 1 ? 2 : 1, storeCount: 6, agencyCount: 2, unmappedStoreCount: 0,
      storeRadius: { averageKm: 1, maximumKm: 2, minimumKm: 0, calculatedStoreCount: 6 } })),
    areas: fc(input.managers.map(manager => ({ type: 'Feature', id: manager.key, properties: { chave_supervisao: manager.key, compare_color: '#2563eb' }, geometry: polygon(manager.seat) }))),
    sharedMunicipalities: fc([]), storePoints: fc(input.agencies.flatMap(agency => agency.stores.map(store => point(input.managers[agency.owner - 1], store.id, store.position, agency.id)))),
    agencyPoints: fc(input.agencies.map(agency => point(input.managers[agency.owner - 1], agency.id, agency.position, agency.id))) };
  if (individualAreas) {
    // Each manager needs a winning municipality to compare all seat and polygon colors.
    input.municipalities = fc(input.managers.map(manager => {
      const cluster = clusters[Math.floor((manager.key - 1) / 3)];
      const municipalityCode = String(Number(cluster.code) + (manager.key - 1) % 3);
      for (const agency of input.agencies.filter(a => a.owner === manager.key && a.uf === cluster.uf)) {
        for (const store of agency.stores) store.municipalityCode = municipalityCode;
      }
      data.items[manager.key - 1].municipalityCodes[0] = municipalityCode;
      const [x, y] = manager.seat;
      const left = +(x - .015).toFixed(3), right = +(x + .015).toFixed(3);
      const geometry = { type: 'Polygon', coordinates: [[[left,y-.02],[right,y-.02],[right,y+.02],[left,y+.02],[left,y-.02]]] };
      data.areas.features[manager.key - 1].geometry = geometry;
      return { type: 'Feature', properties: { municipalityCode }, geometry };
    }));
    data.summary.municipalityCount = input.municipalities.features.length;
  }
  input.territory = data;
  return { input, data };
}

export function executiveFixtureScope(fixture, url) {
  const ga = (url.searchParams.get('chaveGerenciaArea') ?? '').split(',').filter(Boolean).map(Number);
  const coords = (url.searchParams.get('chaveCoordenacao') ?? '').split(',').filter(Boolean).map(Number);
  const keys = fixture.input.managers.filter(manager => (!ga.length || ga.includes(manager.areaManagerKey)) && (!coords.length || coords.includes(manager.coordinatorKey))).map(manager => manager.key);
  const filter = collection => ({ ...collection, features: collection.features.filter(feature => keys.includes(feature.properties.chave_supervisao)) });
  return { ...fixture.data, items: fixture.data.items.filter(item => keys.includes(item.chaveSupervisao)), areas: filter(fixture.data.areas), storePoints: filter(fixture.data.storePoints), agencyPoints: filter(fixture.data.agencyPoints),
    summary: { ...fixture.data.summary, managerCount: keys.length, storeCount: keys.length * 6, agencyCount: keys.length * 2 } };
}

export async function runExecutiveFlow({ page, panel, errors, fixture, simulationRequests }) {
  const management = panel.getByRole('button', { name: 'Gerente de Gestão', exact: true });
  await management.click();
  await page.getByRole('menuitemcheckbox', { name: 'GERENCIA DE AREA 02', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'GERENCIA DE AREA 03', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.equal(await management.innerText(), '2 regiões');
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
  await dialog.getByText('12 selecionados', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  const primarySummary = await dialog.locator('.territory-simulation__summary').innerText();
  await dialog.getByRole('button', { name: 'Organizar gerentes', exact: true }).click();
  const executive = dialog.getByRole('region', { name: 'Organização executiva das carteiras', exact: true });
  const exportOrganization = async level => {
    const downloadEvent = page.waitForEvent('download');
    await executive.getByRole('button', { name: 'Exportar Excel das carteiras', exact: true }).click();
    const download = await downloadEvent;
    assert.equal(download.suggestedFilename(), `distribuicao-carteiras-${level}-${fixture.input.period}.xlsx`);
    const file = `tmp/territory-executive-distribution-${level}.xlsx`; await download.saveAs(file);
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook(); await workbook.xlsx.readFile(file);
    assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Resumo', 'Carteiras executivas', 'Gerentes por carteira', 'Estados - sedes', 'Estados - operação']);
    assert.equal(workbook.getWorksheet('Carteiras executivas').rowCount, 5);
    assert.equal(workbook.getWorksheet('Gerentes por carteira').rowCount, 13, 'exports the entire generated organization even when one portfolio is focused');
    const rows = workbook.getWorksheet('Resumo').getRows(2, workbook.getWorksheet('Resumo').rowCount - 1);
    assert.ok(rows.some(row => row.getCell(1).value === 'Carteiras executivas' && row.getCell(3).value === 4));
    assert.ok(rows.some(row => row.getCell(1).value === 'Lojas ativas da proposta' && row.getCell(3).value === 72));
    assert.ok(rows.some(row => row.getCell(1).value === 'Gerentes por carteira · mínimo da busca' && row.getCell(3).value === 2));
  };
  assert.equal(await executive.getByRole('button', { name: 'Exportar Excel das carteiras', exact: true }).count(), 0);
  assert.equal(await executive.getByRole('spinbutton', { name: 'Quantidade de carteiras executivas' }).inputValue(), '4');
  await executive.getByRole('button', { name: 'Gerar carteiras', exact: true }).click();
  await executive.locator('.executive-groups>article').nth(3).waitFor();
  assert.equal(await executive.locator('.executive-groups>article').count(), 4);
  await executive.getByText(/Referência de equipe: 3 gerentes por carteira · mínimo de 2/).waitFor();
  assert.deepEqual(await executive.locator('.executive-group-content dl>div:first-child dd').allTextContents(), ['3', '3', '3', '3']);
  assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), primarySummary, 'second stage leaves the primary agency/seat simulation untouched');
  await executive.getByRole('button', { name: 'Entender a organização executiva' }).click();
  assert.match(await executive.locator('.executive-method').innerText(), /gerentes vizinhos/);
  await executive.getByRole('button', { name: 'Entender a organização executiva' }).click();
  await executive.screenshot({ path: 'tmp/territory-executive-portfolios-desktop.png', animations: 'disabled' });
  const bahia = executive.locator('.executive-groups>article').filter({ hasText: 'BA' });
  const groupName = await bahia.locator('h4').innerText();
  await bahia.getByRole('button', { name: `Abrir ${groupName}`, exact: true }).click();
  await exportOrganization('gestao');
  const first = executive.locator('.executive-members>button').first();
  const managerName = await first.locator('strong').innerText();
  await first.click();
  const focus = page.getByRole('dialog', { name: `Gerência ${managerName}`, exact: true });
  await focus.getByRole('button', { name: /^Detalhar agência / }).first().click();
  await focus.getByRole('button', { name: /^Detalhar loja / }).first().click();
  await focus.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
  await focus.getByRole('button', { name: 'Voltar à carteira executiva', exact: true }).click();
  await executive.getByRole('heading', { name: groupName, exact: true }).waitFor();
  await executive.getByRole('button', { name: 'Ver carteira no mapa', exact: true }).click();
  const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
  const card = controls.getByRole('region', { name: 'Resumo executivo por estado no mapa', exact: true });
  const agency = page.getByRole('button', { name: 'Mostrar agências no mapa', exact: true });
  await card.waitFor(); assert.equal(await agency.getAttribute('aria-pressed'), 'false');
  const verifySeatRegionColors = () => page.waitForFunction(() => {
    const map = window.testMap, areas = map.getSource('territory-areas').serialize().data.features;
    const points = map.getSource('territory-simulation').serialize().data.features.filter(feature => feature.geometry.type === 'Point');
    return points.length && points.every(point => {
      const area = areas.find(area => Number(area.properties.chave_supervisao) === Number(point.properties.chave_supervisao));
      return area && point.properties.color.toLowerCase() === area.properties.compare_color.toLowerCase() && map.hasImage(point.properties.seatIcon);
    });
  });
  await verifySeatRegionColors();
  await page.waitForFunction(() => !window.testMap.isMoving() && window.testMap.queryRenderedFeatures({ layers: ['territory-simulation-seat-badge'] }).length > 0);
  const popupCheck = await page.evaluate(async () => {
    const { regionPointsToFeatureCollection } = await import('/src/data/regionMapPointsMock.ts');
    const { readAgencyPopupInfoFromProperties, buildAgencyPopupHtml } = await import('/src/components/AgencyInfoPopup.tsx');
    const feature = regionPointsToFeatureCollection([{ id: 'seat-92', nome: 'SUPERVISAO 092', kind: 'supervisor',
      commercialLevel: 'supervisor', uf: 'SP', lngLat: [-46, -23] }]).features[0];
    const html = buildAgencyPopupHtml(readAgencyPopupInfoFromProperties(feature.properties));
    const map = window.testMap;
    const seat = map.queryRenderedFeatures({ layers: ['territory-simulation-seat-badge'] }).find(feature => feature.properties.seatUf);
    map.fire('click', { features: [seat], point: map.project(seat.geometry.coordinates), lngLat: { lng: seat.geometry.coordinates[0], lat: seat.geometry.coordinates[1] }, originalEvent: new MouseEvent('click') });
    return { html, expected: `${seat.properties.name}/${seat.properties.seatUf}` };
  });
  assert.match(popupCheck.html, /SUPERVISAO 092\/SP/);
  await page.getByRole('heading', { name: popupCheck.expected, exact: true }).waitFor();
  await page.locator('.mapboxgl-popup-close-button').last().click();
  await controls.screenshot({ path: 'tmp/territory-executive-marker-colors-card.png', animations: 'disabled' });
  assert.equal(await card.getByRole('combobox', { name: 'Carteira executiva no mapa' }).innerText(), groupName);
  const waitStores = count => page.waitForFunction(count => window.testMap.getSource('region-overlay-lojas').serialize().data.features.length === count, count);
  await card.getByRole('combobox', { name: 'Carteira executiva no mapa' }).click();
  await page.getByRole('option', { name: 'Todas as 4 carteiras', exact: true }).click();
  await waitStores(72);
  await verifySeatRegionColors();
  await page.screenshot({ path: 'tmp/territory-executive-marker-colors-desktop.png', animations: 'disabled' });
  await card.getByRole('combobox', { name: 'Estado no mapa da simulação' }).click();
  await page.getByRole('option', { name: 'BA · Bahia', exact: true }).click();
  for (const mode of ['Atual', 'Proposta', 'Comparar']) {
    await controls.getByRole('button', { name: mode, exact: true }).click();
    if (mode !== 'Comparar') await verifySeatRegionColors();
    assert.equal(await card.getByRole('combobox', { name: 'Estado no mapa da simulação' }).getAttribute('data-select-value'), 'BA');
    assert.equal(await agency.getAttribute('aria-pressed'), 'false');
  }
  await card.getByRole('button', { name: 'Próximo estado no mapa' }).click();
  assert.notEqual(await card.getByRole('combobox', { name: 'Estado no mapa da simulação' }).getAttribute('data-select-value'), 'BA');
  await card.getByRole('button', { name: 'Estado anterior no mapa' }).click();
  assert.equal(await card.getByRole('combobox', { name: 'Estado no mapa da simulação' }).getAttribute('data-select-value'), 'BA');
  assert.equal(await card.getByRole('combobox', { name: 'Base do estado no mapa' }).count(), 0, 'map scope is always based on the manager headquarters');
  await card.getByRole('combobox', { name: 'Estado no mapa da simulação' }).click();
  await page.getByRole('option', { name: 'PI · Piauí', exact: true }).click();
  const headquarters = new Set(fixture.input.managers.filter(manager => manager.seatUf === 'PI').map(manager => manager.key));
  const expectedBefore = fixture.input.agencies.filter(agency => headquarters.has(agency.owner)).flatMap(agency => agency.stores).length;
  const storeSummary = card.getByRole('table', { name: 'Resumo da carteira atual e proposta' }).getByRole('row', { name: /^Lojas\b/ });
  const totals = await storeSummary.locator('td').allTextContents();
  const localStores = fixture.input.agencies.flatMap(agency => agency.stores).filter(store => store.municipalityCode.startsWith('22')).length;
  assert.deepEqual(totals, [String(localStores), String(localStores)], 'state summary counts physical stores regardless of headquarters UF');
  assert.equal(await card.getByRole('table', { name: 'Resumo da carteira atual e proposta' }).getByRole('row').count(), 4, 'the summary keeps its three indicator rows');
  const storeIds = () => page.evaluate(() => window.testMap.getSource('region-overlay-lojas').serialize().data.features.map(feature => feature.properties.chave_loja));
  await controls.getByRole('button', { name: 'Atual', exact: true }).click(); await waitStores(expectedBefore);
  const currentIds = await storeIds();
  await controls.getByRole('button', { name: 'Proposta', exact: true }).click();
  await page.waitForFunction(() => window.testMap.loaded() && !window.testMap.isMoving());
  const proposedIds = await storeIds();
  const expectedAfter = proposedIds.length;
  const expected = new Set([...currentIds, ...proposedIds]).size;
  await controls.getByRole('button', { name: 'Comparar', exact: true }).click(); await waitStores(expected);
  await page.screenshot({ path: 'tmp/territory-executive-map-states-desktop.png', animations: 'disabled' });
  await card.getByRole('button', { name: 'Explorar estados', exact: true }).click();
  const states = page.getByRole('region', { name: 'Distribuição por estado da sede', exact: true });
  await states.waitFor(); assert.match(await states.innerText(), /Piauí/);
  assert.deepEqual(await states.locator('.executive-state-kpis>div').filter({ hasText: 'Lojas ativas' }).locator('strong').allTextContents(), [String(expectedBefore), String(expectedAfter)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await card.waitFor(); await waitStores(expected);
  await page.waitForFunction(() => !!window.testMap.getLayer('territory-simulation-seat-badge'));
  assert.equal(await card.getByRole('combobox', { name: 'Estado no mapa da simulação' }).getAttribute('data-select-value'), 'PI');
  assert.equal(await controls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
  await card.getByRole('button', { name: 'Explorar estados', exact: true }).click();
  await states.waitFor();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' }); await card.waitFor(); await waitStores(expected);
  await card.getByRole('button', { name: 'Explorar estados', exact: true }).click();
  await states.waitFor();
  await states.getByRole('button', { name: /^Detalhar gerência / }).first().click();
  await page.getByRole('button', { name: 'Voltar à distribuição por estado', exact: true }).click(); await states.waitFor();
  await dialog.getByRole('button', { name: 'Carteiras executivas', exact: true }).click();
  await executive.getByRole('button', { name: 'Todas as carteiras', exact: true }).click();
  await executive.getByRole('combobox', { name: 'Nível das carteiras executivas' }).click();
  await page.getByRole('option', { name: 'Ger. Comercial III', exact: true }).click();
  await executive.getByRole('button', { name: 'Gerar carteiras', exact: true }).click();
  await executive.locator('.executive-groups h4').filter({ hasText: 'Ger. Comercial III' }).nth(3).waitFor();
  assert.equal(await executive.locator('.executive-groups>article').count(), 4);
  await exportOrganization('comercial-iii');
  await executive.locator('.executive-groups>article').first().getByRole('button', { name: /^Ver .* no mapa$/ }).click();
  await verifySeatRegionColors();
  await controls.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
  await executive.waitFor();
  await dialog.getByRole('button', { name: 'Análise regional', exact: true }).click();
  const regional = page.getByRole('dialog', { name: 'Análise de impacto regional', exact: true });
  await regional.getByText(/Esta análise usa as regiões da estrutura atual/).waitFor();
  await regional.getByRole('button', { name: 'Ver carteiras propostas', exact: true }).click();
  await executive.waitFor();
  const downloaded = page.waitForEvent('download'); await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
  await (await downloaded).saveAs('tmp/territory-executive-scenario.xlsx');
  const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook(); await workbook.xlsx.readFile('tmp/territory-executive-scenario.xlsx');
  assert.equal(workbook.getWorksheet('Carteiras executivas').rowCount, 5); assert.equal(workbook.getWorksheet('Gerentes por carteira').rowCount, 13);
  assert.equal(workbook.getWorksheet('Lojas').rowCount, 73);
  assert.equal(workbook.getWorksheet('Estados - operação').getColumn(8).values.slice(2).reduce((sum, value) => sum + Number(value), 0), 72);
  await executive.getByRole('textbox', { name: 'Distância máxima entre sedes executivas' }).fill('1');
  await executive.getByRole('spinbutton', { name: 'Quantidade de carteiras executivas' }).fill('1');
  await executive.getByRole('button', { name: 'Gerar carteiras', exact: true }).click();
  await executive.getByRole('alert').filter({ hasText: 'distância máxima' }).waitFor();
  assert.equal(await executive.locator('.executive-groups>article').count(), 4, 'a rejected redraw leaves the last approved organization reviewable');
  await executive.getByRole('button', { name: 'Remover organização executiva', exact: true }).click();
  assert.equal(await executive.locator('.executive-groups>article').count(), 0);
  assert.equal(await executive.getByRole('button', { name: 'Exportar Excel das carteiras', exact: true }).count(), 0);
  assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), primarySummary);
  assert.equal(simulationRequests(), 1, 'executive and state investigation never refetch or rerun the primary simulation');
  assert.deepEqual(errors, []);
  console.log('PASS: area 02/03 desktop scope, primary scenario→4 Gestão/Comercial III portfolios, manager→agency→store and return, state/map filters in all modes, physical-UF marker filtering, executive Excel, strict span failure, reversible second stage and frozen primary proposal.');
}
