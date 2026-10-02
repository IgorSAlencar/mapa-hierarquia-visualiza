// Isolated UI and real Mapbox layer tests, with simulated API and an offline map style.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chooseSelectValue } from './ui-select.mjs';
const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.team-now-ui.local');
await mkdir(directory, { recursive: true });
const html = path.join(directory, 'index.html'); const app = path.join(directory, 'app.tsx');
let server; let browser; let page;
try {
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React, {useState, useEffect, useRef} from 'react'; import {createRoot} from 'react-dom/client';
    import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
    import {AuthProvider, useAuth} from '../src/context/AuthContext';
    import Panel from '../src/components/navigator/VisitasRoteirosPanel';
    import {useTeamNowMap} from '../src/hooks/useTeamNowMap';
    import {apiFetch} from '../src/lib/apiClient';
    import mapboxgl from 'mapbox-gl'; import 'mapbox-gl/dist/mapbox-gl.css'; import '../src/index.css';
    function Scene() {
      const [view,setView]=useState(null); const [selected,setSelected]=useState([]);
      const [route,setRoute]=useState(null); const [routes,setRoutes]=useState(null); const [map,setMap]=useState(null);
      const container=useRef(null);
      useEffect(()=>{const m=new mapboxgl.Map({container:container.current, style:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#e5edf5'}}]},center:[-46,-23],zoom:6,localFontFamily:'Arial',attributionControl:false,preserveDrawingBuffer:true});
        m.on('load',()=>{window.teamMap=m;setMap(m)});return()=>m.remove()},[]);
      useTeamNowMap(map,1,view,selected,setSelected);
      useEffect(()=>{window.teamView=view;window.selectedRoute=route;window.mutateAgenda=()=>apiFetch('/api/visitas/1/reagendamentos',{method:'POST'})},[view,route]);
      return <div style={{position:'relative',height:'100vh'}}><div ref={container} style={{position:'absolute',inset:0}}/><Panel activeRoute={route} onRouteChange={setRoute} routeMapView={routes} onRouteMapViewChange={setRoutes} onBack={()=>{}} onClose={()=>{}} onTeamNowChange={setView} selectedTeamNowIds={selected} onTeamNowSelect={setSelected}/></div>;
    }
    function App(){const {loading}=useAuth();return loading?<p>Carregando</p>:<Scene/>}
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><AuthProvider><App/></AuthProvider></QueryClientProvider>);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } });
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  let role = 'coordenador'; let requests = 0; let fail = false; let delayed = null;
  const items = ['Ana Silva', 'Bruno Costa', 'Carla Souza', 'Daniel Lima'].map((nome, i) => ({
    id: String(i + 1), owner: { nome, funcional: String(i + 1), chaveSupervisao: i + 1, descricaoSupervisao: 'Polo ' + (i + 1), chaveGerenciaArea: i < 2 ? 10 : 20, descricaoGerenciaArea: i < 2 ? 'Gestão Sul' : 'Gestão Norte', chaveCoordenacao: i < 2 ? 1 : 2, descricaoCoordenacao: i < 2 ? 'Equipe Sul' : 'Equipe Norte' },
    seat: { name: 'Sede Centro', position: [-46, -23] }, position: i === 3 ? null : (i < 2 ? [-46, -23] : [-48, -23]),
    status: ['seat', 'visit', 'travel', 'unavailable'][i], reason: i === 3 ? 'Sede sem coordenadas válidas.' : null,
    currentVisit: i === 1 ? { id: '50', name: 'Loja Centro', startsAtLocal: '2026-09-30T09:00:00', endsAtLocal: '2026-09-30T09:40:00' } : null,
    nextVisit: i === 2 ? { id: '51', name: 'Loja Norte', startsAtLocal: '2026-09-30T11:00:00', endsAtLocal: '2026-09-30T11:40:00' } : null,
    routeId: i === 1 || i === 2 ? 'route-1' : null,
  }));
  const payload = () => ({ generatedAt: new Date().toISOString(), date: '2026-09-30', timeZone: 'America/Sao_Paulo', counts: {seat:1,visit:1,travel:1,unavailable:1}, items });
  await page.route('https://**', (route) => route.abort());
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const respond = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname === '/api/auth/me') return respond({ user: { role, funcional: '1', nome: 'Gestor', isAdmin: role === 'admin', scope: { gerenciasArea: [10,20], coordenacoes: [1,2], supervisoes: [1,2,3,4] } } });
    if (url.pathname === '/api/roteiros/responsaveis') return respond({ items: items.map(({ owner }) => owner) });
    if (url.pathname === '/api/roteiros/equipe-agora') {
      requests += 1;
      if (delayed) await delayed;
      return respond(fail ? { message: 'Falha simulada' } : payload(), fail ? 500 : 200);
    }
    if (url.pathname === '/api/roteiros/route-1') return respond({ route: { id: 'route-1', stops: [], owner: items[1].owner } });
    return respond({ items: [], points: [] });
  });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/.team-now-ui.local/index.html`;
  await page.clock.install();
  await page.goto(url);
  assert.equal(await page.getByRole('button', { name: 'Do dia', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Equipe', exact: true }).click();
  await page.getByText('4 gerentes no filtro').waitFor();
  await page.getByText(/^Atualizado às \d{2}:\d{2} · horário de Brasília$/).waitFor();
  await page.getByText('Todos os Ger. Comercial III').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Equipe', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(() => window.teamMap?.getSource('team-now')?._data?.features?.length === 3 && window.teamMap?.getLayer('team-now-visit-halo') && window.teamMap?.loaded() && !window.teamMap?.isMoving());
  assert.equal(await page.evaluate(() => window.teamView.items.length), 4);
  assert.equal(await page.evaluate(() => window.teamMap.getLayer('team-now-clusters')), undefined);
  assert.equal(await page.evaluate(() => window.teamMap.getLayer('team-now-labels')), undefined);
  assert.equal(await page.evaluate(() => window.teamMap.getSource('team-now').serialize().cluster), undefined);
  assert.deepEqual(await page.evaluate(() => window.teamMap.getFilter('team-now-visit-halo')), ['==', ['get', 'status'], 'visit']);
  assert.equal(await page.evaluate(() => window.teamMap.getSource('team-now')._data.features.filter((feature) => feature.properties.status === 'visit').length), 1);
  await page.getByRole('button', { name: 'Gestão Sul: 1 em visita' }).click();
  await page.getByText('1 gerente no filtro').waitFor();
  await page.waitForFunction(() => window.teamView?.items?.length === 1 && window.teamView.items[0].owner.nome === 'Bruno Costa');
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Gerência da equipe' }), '');
  await page.getByRole('button', { name: 'Mostrar todas as situações' }).click();
  await page.getByText('4 gerentes no filtro').waitFor();
  await page.evaluate(() => window.teamMap.setStyle({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e5edf5' } }] }));
  await page.waitForFunction(() => window.teamMap?.getSource('team-now')?._data?.features?.length === 3 && window.teamMap.loaded());
  await page.getByRole('button', { name: /Bruno Costa/ }).click();
  await page.getByText('Visita atual: Loja Centro · 09:00–09:40').waitFor();
  await page.getByRole('button', { name: 'Abrir roteiro', exact: true }).click();
  await page.waitForFunction(() => window.selectedRoute?.id === 'route-1');
  await page.getByRole('button', { name: 'Ocultar roteiro e voltar à equipe' }).click();
  await page.waitForFunction(() => !window.selectedRoute);
  await page.getByRole('button', { name: 'Minimizar gestão de visitas', exact: true }).click();
  await page.waitForFunction(() => window.teamMap.loaded() && !window.teamMap.isMoving());
  const point = await page.evaluate(() => { const p = window.teamMap.project([-46,-23]); const bounds = window.teamMap.getContainer().getBoundingClientRect(); return {x:p.x + bounds.left,y:p.y + bounds.top}; });
  await page.mouse.click(point.x, point.y);
  await page.getByText('2 gerentes neste ponto. Selecione um abaixo.').waitFor();
  assert.equal(await page.locator('[data-team-now-detail]').count(), 2);
  await page.screenshot({ path: path.join(directory, 'desktop.png'), animations: 'disabled' });
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Gerência da equipe' }), '20');
  await page.getByText('2 gerentes no filtro').waitFor();
  await page.getByLabel('Buscar Ger. Comercial').fill('Carla');
  await page.getByText('1 gerente no filtro').waitFor();
  assert.equal(await page.evaluate(() => window.teamView.items[0].owner.nome), 'Carla Souza');
  await page.getByLabel('Buscar Ger. Comercial').fill('');
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Gerência da equipe' }), '');
  await page.getByRole('button', { name: '1 Indisponível', exact: true }).click();
  await page.getByText('1 gerente no filtro').waitFor();
  await page.waitForFunction(() => window.teamView?.items?.length === 1 && window.teamView.items[0].status === 'unavailable');
  assert.equal(await page.evaluate(() => window.teamView.items[0].position), null);
  await page.getByRole('button', { name: 'Mostrar todas as situações' }).click();
  await page.waitForFunction(() => window.teamView?.items?.length === 4);
  fail = true;
  await page.getByRole('button', { name: 'Atualizar equipe', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Dados desatualizados' }).waitFor();
  assert.equal(await page.evaluate(() => window.teamView.items.length), 4);
  fail = false;
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await page.waitForFunction(() => window.teamView?.stale === false);
  const nextRefresh = () => page.waitForResponse((response) => response.url().endsWith('/api/roteiros/equipe-agora'));
  let before = requests; await Promise.all([nextRefresh(), page.clock.fastForward(60_001)]);
  await page.waitForFunction(() => !document.querySelector('[aria-label="Atualizar equipe"]').disabled);
  assert.ok(requests > before, 'Polling de 60 segundos deve atualizar');
  before = requests; await Promise.all([nextRefresh(), page.evaluate(() => window.mutateAgenda())]);
  await page.waitForFunction(() => !document.querySelector('[aria-label="Atualizar equipe"]').disabled);
  assert.ok(requests > before, 'Mutação local deve atualizar');
  before = requests; await Promise.all([nextRefresh(), page.evaluate(() => window.dispatchEvent(new Event('focus')))]);
  await page.waitForFunction(() => !document.querySelector('[aria-label="Atualizar equipe"]').disabled);
  assert.ok(requests > before, 'Retorno à janela deve atualizar');
  await page.getByRole('button', { name: 'Do dia', exact: true }).click();
  await page.waitForFunction(() => window.teamView === null && !window.teamMap.getLayer('team-now-points') && !window.teamMap.getLayer('team-now-visit-halo'));
  before = requests; await page.clock.fastForward(120_000); assert.equal(requests, before, 'Polling deve parar fora da aba');
  await page.getByRole('button', { name: 'Histórico', exact: true }).click();
  await page.getByText('Escolha um gerente para analisar').waitFor();
  // An in-flight response must not restore the map after leaving the tab.
  let release; delayed = new Promise((resolve) => { release = resolve; });
  await page.getByRole('button', { name: 'Equipe', exact: true }).click();
  await page.getByRole('button', { name: 'Do dia', exact: true }).click();
  release(); delayed = null;
  await page.clock.fastForward(1000);
  assert.equal(await page.evaluate(() => window.teamView), null);
  await page.clock.resume();
  for (const currentRole of ['gerente_area', 'admin', 'supervisor']) {
    role = currentRole; before = requests; await page.reload();
    if (role === 'supervisor') {
      await page.getByText('Meus roteiros', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Equipe', exact: true }).count(), 0);
      assert.equal(requests, before);
    } else {
      assert.equal(await page.getByRole('button', { name: 'Do dia', exact: true }).getAttribute('aria-pressed'), 'true');
      await page.getByRole('button', { name: 'Equipe', exact: true }).click();
      await page.getByText('4 gerentes no filtro').waitFor();
    }
  }
  role = 'admin'; await page.setViewportSize({ width: 390, height: 844 }); await page.reload();
  assert.equal(await page.getByRole('button', { name: 'Do dia', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Equipe', exact: true }).click();
  await page.getByText('4 gerentes no filtro').waitFor();
  await page.screenshot({ path: path.join(directory, 'mobile.png'), animations: 'disabled' });
  assert.deepEqual(errors, []);
  console.log('Equipe agora UI OK: perfis, gerências em visita, aro no mapa, filtros, marcadores GC sem cluster, pontos coincidentes, detalhes, roteiro, polling e regressão das abas.');
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(directory, 'failure.png'), animations: 'disabled' });
    console.log(await page.evaluate(() => ({ errors: [...document.querySelectorAll('[role=alert]')].map((node) => node.textContent), view: window.teamView?.items?.length, details: document.querySelectorAll('[data-team-now-detail]').length, features: window.teamMap?.queryRenderedFeatures({layers:['team-now-points']}).map((feature) => feature.properties), source: window.teamMap?.getSource('team-now')?._data, center: window.teamMap?.getCenter(), zoom: window.teamMap?.getZoom(), bounds: window.teamMap?.getContainer().getBoundingClientRect().toJSON(), projected: window.teamMap?.project([-46,-23]), canvases: [...document.querySelectorAll('canvas')].map((node) => node.getBoundingClientRect().toJSON()) })));
  }
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(html), unlink(app)]);
}
