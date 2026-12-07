// Focused real-worker UI regression: 48 simulated area 02/03 managers → four teams.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { simulateTerritories } from '../src/lib/territorySimulation.ts';
import { executiveFlowFixture } from './test-territory-executive-flow.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const { input } = executiveFlowFixture();
const points = [[-39, -12], [-42, -5], [-48, -16], [-50, -25]], ufs = ['BA', 'PI', 'GO', 'PR'];
const cluster = index => index < 1 ? 0 : index < 12 ? 1 : index < 24 ? 2 : 3;
const template = input.managers[0], agency = input.agencies[0];
input.managers = Array.from({ length: 48 }, (_, index) => ({ ...template, key: index + 1, name: `GERENTE ${index + 1}`,
  areaManagerKey: index % 2 + 2, areaRegion: `GERENCIA DE AREA 0${index % 2 + 2}`, seatAgencyId: `${index + 1}-0`,
  seatUf: ufs[cluster(index)], seat: [points[cluster(index)][0] + index * .01, points[cluster(index)][1]] }));
input.agencies = input.managers.flatMap((manager, index) => [0, 1].map(number => {
  const id = `${manager.key}-${number}`, position = [manager.seat[0] + number * .002, manager.seat[1]];
  return { ...agency, id, owner: manager.key, uf: manager.seatUf, position,
    stores: agency.stores.map((store, at) => ({ ...store, id: `${id}-${at}`, agencyId: id, credit: 1000, business: 10,
      municipalityCode: ['2927408', '2211001', '5208707', '4106902'][cluster(index)], position: [position[0] + at * .001, position[1]] })) };
}));
delete input.territory;
const result = simulateTerritories(input, { managerKeys: input.managers.map(manager => manager.key), metrics: ['stores', 'credit'],
  priority: 60, preserve: 100, relocate: false, radiusKm: null });
assert.equal(result.activeManagerKeys.length, 48);
const directory = path.resolve('.executive-balance-ui.local');
const files = ['index.html', 'app.tsx', 'fixture.json'].map(name => path.join(directory, name));
let server, browser;
try {
  await mkdir(directory, { recursive: true });
  await mkdir('tmp', { recursive: true });
  await writeFile(files[0], '<html lang="pt-BR"><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(files[2], JSON.stringify({ input, result }));
  await writeFile(files[1], `
    import React, { useState } from 'react';
    import { createRoot } from 'react-dom/client';
    import Executive from '../src/components/navigator/TerritoryExecutivePortfolios';
    import fixture from './fixture.json';
    import '../src/index.css';
    function App() {
      const [result, setResult] = useState(fixture.result);
      const [view, setView] = useState({ level: 'area', count: '4', maximumSpan: '', focused: null, search: '', stateUf: 'all', page: 1 });
      return <main style={{ padding: 24 }}><Executive input={fixture.input} result={result} view={view} onView={setView}
        onApply={proposal => setResult({ ...result, executiveProposal: proposal })} onManager={() => {}} onMap={() => {}} /></main>;
    }
    createRoot(document.getElementById('root')).render(<App />);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' });
  await server.listen();
  const port = server.httpServer.address().port;
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1400 }, acceptDownloads: true });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/.executive-balance-ui.local/`);
  const panel = page.getByRole('region', { name: 'Organização executiva das carteiras' });
  await panel.getByRole('button', { name: 'Gerar carteiras', exact: true }).click();
  await panel.locator('.executive-groups>article').nth(3).waitFor();
  assert.deepEqual(await panel.locator('.executive-group-content dl>div:first-child dd').allTextContents(), ['12', '12', '12', '12']);
  await panel.getByText(/Referência de equipe: 12 gerentes por carteira · mínimo de 6 e máximo de 18/).waitFor();
  const articles = await panel.locator('.executive-groups>article').allTextContents();
  assert.equal(articles.filter(text => /PR/.test(text)).length, 2);
  assert.ok(articles.some(text => /BA · PI/.test(text)));
  const downloadEvent = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Exportar Excel das carteiras', exact: true }).click();
  await (await downloadEvent).saveAs('tmp/territory-executive-balanced-48.xlsx');
  const module = await import('exceljs'), workbook = new (module.default ?? module).Workbook();
  await workbook.xlsx.readFile('tmp/territory-executive-balanced-48.xlsx');
  assert.equal(workbook.getWorksheet('Gerentes por carteira').rowCount, 49);
  assert.equal(workbook.getWorksheet('Carteiras executivas').rowCount, 5);
  assert.deepEqual(workbook.getWorksheet('Carteiras executivas').getColumn(3).values.slice(2), [12, 12, 12, 12]);
  await panel.screenshot({ path: 'tmp/territory-executive-balanced-48.png', animations: 'disabled' });
  await panel.getByRole('textbox', { name: 'Distância máxima entre sedes executivas' }).fill('100');
  await panel.getByRole('button', { name: 'Gerar carteiras', exact: true }).click();
  await panel.getByRole('alert').filter({ hasText: /equipe coerente.*distância máxima/ }).waitFor();
  assert.equal(await panel.locator('.executive-groups>article').count(), 4, 'an incompatible limit preserves the generated study');
  await panel.getByRole('button', { name: 'Remover organização executiva', exact: true }).click();
  assert.equal(await panel.locator('.executive-groups>article').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: 48 simulated area 02/03 managers → 12/12/12/12, whole GO, split PR, BA joins PI, real worker, UI team limits, Excel membership and rejected-span preservation.');
} finally {
  await browser?.close(); await server?.close();
  await Promise.all(files.map(file => unlink(file).catch(() => {})));
}
