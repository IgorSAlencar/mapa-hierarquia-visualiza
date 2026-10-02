// Verifica grupos, teclado, retorno ao filtro vazio e validação obrigatória sem gravar dados.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chooseSelectValue } from './ui-select.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.select-ui.local');
await mkdir(directory, { recursive: true });
const htmlFile = path.join(directory, 'index.html');
const appFile = path.join(directory, 'app.tsx');
let server; let browser; let page;
try {
  await writeFile(htmlFile, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(appFile, `
    import React, { useState } from 'react'; import { createRoot } from 'react-dom/client';
    import { SelectField } from '../src/components/ui/select-field'; import '../src/index.css';
    function App() {
      const [value, setValue] = useState(''); const [reason, setReason] = useState('');
      const [indicator, setIndicator] = useState('credito');
      return <main className="min-h-screen bg-slate-50 p-4"><form className="w-full max-w-sm space-y-4 rounded-xl border bg-white p-4" onSubmit={(event) => { event.preventDefault(); window.submissions = (window.submissions || 0) + 1; }}>
        <label className="grid gap-2 text-xs text-slate-600">Produto<SelectField aria-label="Produto" value={value} onValueChange={setValue} options={[
          { value: '', label: 'Todos os produtos' }, { value: 'credito', label: 'Crédito concedido', group: 'Crédito' },
          { value: 'consignado', label: 'Crédito consignado correspondente', group: 'Crédito' },
          { value: 'vida', label: 'Seguro de vida', group: 'Seguros' }, { value: 'blocked', label: 'Indisponível', disabled: true, group: 'Seguros' }]} /></label>
        <label className="grid gap-2 text-xs text-slate-600">Motivo<SelectField required aria-label="Motivo" value={reason} onValueChange={setReason} options={[
          { value: '', label: 'Selecione' }, { value: 'ok', label: 'Confirmado' }]} /></label>
        <SelectField disabled aria-label="Aguardando dados" value="" onValueChange={() => {}} options={[]} placeholder="Carregando…" />
        <SelectField aria-label="Indicador" value={indicator} onValueChange={setIndicator} options={[
          { value: 'credito', label: 'Crédito concedido', children: [{ value: 'consignado', label: 'Consignado', indented: true }] },
          { value: 'seguros', label: 'Seguros', children: [{ value: 'vida', label: 'Vida Viva', indented: true }] }]} />
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-white" type="submit">Continuar</button>
      </form></main>;
    } createRoot(document.getElementById('root')).render(<App />);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen(); browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.select-ui.local/index.html`);
  const product = page.getByRole('combobox', { name: 'Produto', exact: true });
  await product.click(); await page.getByRole('group', { name: 'Crédito', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Indisponível', exact: true }).getAttribute('aria-disabled'), 'true');
  await page.screenshot({ path: path.join(directory, 'mobile-grupos.png'), animations: 'disabled' });
  const bounds = await page.getByRole('listbox').boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 375);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Produto');
  await product.focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'option' && document.activeElement?.getAttribute('data-select-value') === '');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-select-value') === 'credito');
  await page.keyboard.press('Enter');
  assert.equal(await product.getAttribute('data-select-value'), 'credito');
  await chooseSelectValue(page, product, '');
  assert.equal(await product.getAttribute('data-select-value'), '');
  assert.match(await product.innerText(), /Todos os produtos/);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  assert.equal(await page.evaluate(() => window.submissions ?? 0), 0);
  assert.equal(await page.locator('form').evaluate((form) => form.checkValidity()), false);
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Motivo', exact: true }), 'ok');
  assert.equal(await page.locator('form').evaluate((form) => form.checkValidity()), true);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  assert.equal(await page.evaluate(() => window.submissions), 1);
  assert.equal(await page.getByRole('combobox', { name: 'Aguardando dados', exact: true }).isDisabled(), true);
  const indicator = page.getByRole('combobox', { name: 'Indicador', exact: true, includeHidden: true });
  await indicator.click();
  assert.equal(await page.getByRole('option', { name: 'Consignado', exact: true }).count(), 0);
  assert.equal(await page.getByRole('option', { name: 'Vida Viva', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Expandir Crédito concedido', exact: true }).click();
  await page.getByRole('option', { name: 'Consignado', exact: true }).waitFor();
  assert.equal(await indicator.getAttribute('data-select-value'), 'credito');
  await page.getByRole('button', { name: 'Recolher Crédito concedido', exact: true }).click();
  assert.equal(await page.getByRole('option', { name: 'Consignado', exact: true }).count(), 0);
  await page.getByRole('option', { name: 'Crédito concedido', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('option', { name: 'Consignado', exact: true }).waitFor();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getByRole('option', { name: 'Consignado', exact: true }).count(), 0);
  await page.keyboard.press('Enter');
  await page.getByRole('listbox').waitFor({ state: 'detached' });
  assert.equal(await indicator.getAttribute('data-select-value'), 'credito');
  await indicator.click();
  await page.getByRole('button', { name: 'Expandir Crédito concedido', exact: true }).click();
  await page.getByRole('option', { name: 'Consignado', exact: true }).click();
  assert.equal(await indicator.getAttribute('data-select-value'), 'consignado');
  await indicator.click();
  await page.getByRole('button', { name: 'Recolher Crédito concedido', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.match(await indicator.innerText(), /Consignado/);
  await indicator.click();
  await page.getByRole('button', { name: 'Expandir Seguros', exact: true }).click();
  await page.getByRole('option', { name: 'Vida Viva', exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, 'mobile-indicadores-expansiveis.png'), animations: 'disabled' });
  await page.getByRole('option', { name: 'Seguros', exact: true }).click();
  assert.equal(await indicator.getAttribute('data-select-value'), 'seguros');
  await page.setViewportSize({ width: 1280, height: 900 });
  await indicator.click();
  await page.getByRole('option', { name: 'Vida Viva', exact: true }).click();
  assert.equal(await indicator.getAttribute('data-select-value'), 'vida');
  assert.deepEqual(errors, []);
  console.log('Seletores OK: grupos, teclado, Escape/foco, filtro vazio, obrigatoriedade, opções desabilitadas e largura mobile.');
} catch (error) {
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png'), animations: 'disabled' });
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(htmlFile), unlink(appFile)]);
}
