// Teste de navegador com APIs simuladas: não grava dados no banco.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chooseSelectValue } from './ui-select.mjs';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.team-route-ui.local');
await mkdir(directory, { recursive: true });
const html = path.join(directory, 'index.html'), entry = path.join(directory, 'app.tsx');
let vite, browser, page;
const diagnostics = [];
const owners = [
  { funcional: '0000101', nome: 'Ana Paula Martins', chaveSupervisao: 101, descricaoSupervisao: 'São Paulo · Centro', chaveCoordenacao: 1, nomeCoordenador: 'Marcos Oliveira' },
  { funcional: '0000102', nome: 'Bruno Almeida Costa', chaveSupervisao: 102, descricaoSupervisao: 'São Paulo · Zona Sul', chaveCoordenacao: 1, nomeCoordenador: 'Marcos Oliveira' },
  { funcional: '0000103', nome: 'Carla Ribeiro Santos', chaveSupervisao: 103, descricaoSupervisao: 'São Paulo · Zona Oeste', chaveCoordenacao: 2, nomeCoordenador: 'Fernanda Lima' },
  { funcional: '0000104', nome: 'Diego Souza Ferreira', chaveSupervisao: 104, descricaoSupervisao: 'São Paulo · Zona Leste', chaveCoordenacao: 2, nomeCoordenador: 'Fernanda Lima' },
];
const agencies = [{ id: 'a', codAg: '1234', nome: 'Paulista', kind: 'agencia', lngLat: [-46.65, -23.55] }, { id: 'b', codAg: '5678', nome: 'Pinheiros', kind: 'agencia', lngLat: [-46.69, -23.56] }];
const stores = ['Mercado Boa Vista', 'Drogaria Santa Clara', 'Empório Vila Nova'].map((nome, index) => ({ id: String(index + 1), chaveLoja: String(index + 1), codAg: ['1234', '5678', '9999'][index], nome, kind: 'loja', municipio: 'São Paulo', uf: 'SP', lngLat: [-46.655 - index * .01, -23.555], tipoPosto: 'Varejo', hasPortfolioActivity: true, cieloM0: false, cieloHistorico: true, creditoM0: false, negocioM0: false, ativoPadeM0: false, propostaValor: false }));
const writes = [];
const scopedQueries = [];
for (const owner of owners) owner.descricaoCoordenacao = owner.chaveCoordenacao === 1 ? 'Coordenação São Paulo Centro' : 'Coordenação São Paulo Oeste';
let failedOnce = false;
let failLoading = false;
try {
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(entry, `
    import React, { useMemo, useState } from 'react'; import { createRoot } from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import 'mapbox-gl/dist/mapbox-gl.css';
    import MapComponent from '../src/components/MapComponent';
    import { BrowserRouter } from 'react-router-dom';
    import { TutorialProvider } from '../src/tutorials/TutorialContext';
    import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    import { AuthProvider, useAuth } from '../src/context/AuthContext';
    import { TooltipProvider } from '../src/components/ui/tooltip';
    import NavigatorPanel from '../src/components/navigator/NavigatorPanel';
    import TeamRoutePlannerPanel from '../src/components/navigator/TeamRoutePlannerPanel';
    import RoutePlanningJourney from '../src/components/navigator/RoutePlanningJourney';
    import RoutePlannerPanel from '../src/components/navigator/RoutePlannerPanel';
    import { collectExpressinhoObstacles } from '../src/lib/expressinhoObstacles';
    import { canPlanTeamRoutes } from '../src/lib/teamRoutePlanning';
    import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap { constructor(options) {
      super({...options,preserveDrawingBuffer:true,localFontFamily:'Arial',style:{version:8,glyphs:location.origin+'/__test-glyphs/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#edf0eb'}},{id:'top',type:'slot'}]}});
      window.__teamRouteMap=this;
      window.__teamMapErrors=[]; this.on('error',e=>window.__teamMapErrors.push(e.error?.message));
      this.on('load',()=>{ this.addSource('fixture-overlay',{type:'geojson',data:{type:'FeatureCollection',features:[]}}); this.addLayer({id:'structure-fixture',type:'circle',source:'fixture-overlay'}); });
    } };
    const markers = [];
    window.collectRouteSurfaces = () => collectExpressinhoObstacles(document.querySelector('[data-map-workspace]'), null);
    const noop = () => {};
    function IndividualPlannerHarness() {
      const [complete,setComplete] = useState(false);
      const [generation,setGeneration] = useState(0), [origin,setOrigin] = useState(null), [destination,setDestination] = useState(null);
      const [points,setPoints] = useState([]), [loading,setLoading] = useState(false), [review,setReview] = useState(false);
      const endpoints = useMemo(() => origin && destination ? {origin,destination} : null, [origin,destination]);
      const focus = useMemo(() => origin ? {...origin,tick:1} : null, [origin]);
      return <div data-map-workspace style={{height:'100vh',position:'relative'}}><MapComponent mapMarkers={markers}
        plannerMode plannerGenerationTick={generation} plannerAgencyFocus={focus} plannerRouteAgencies={endpoints}
        onPlannerStoresChange={setPoints} onPlannerStoresLoadingChange={setLoading}
        navigatorOverlays={<RoutePlannerPanel journeyComplete={complete} onJourneyCompleteChange={done=>{setComplete(done); if(done) setGeneration(tick=>tick+1);}}
          onBack={noop} onClose={noop} onRouteChange={noop} onAgencyFocus={setOrigin} onDestinationAgencyFocus={setDestination}
          routeReviewOpen={review} onRouteReviewOpenChange={setReview} plannerStores={points} plannerStoresLoading={loading}
          territory={null} shellStyle={{position:'absolute',top:160,left:16,zIndex:30,pointerEvents:'auto'}} />}
      /></div>;
    }
    function PreviewMap({state,onSelect,onError,children}) { return <MapComponent mapMarkers={markers} teamRouteMapState={state} onTeamRouteMapSelect={onSelect} onTeamRouteMapError={onError} leftManagementPanelExpanded={state && !state.collapsed} navigatorOverlays={children} />; }
    function Harness() { const { user, loading } = useAuth(); const [section, setSection] = useState(null);
      const [mapState,setMapState] = useState(null), [selection,setSelection] = useState(null), [mapError,setMapError] = useState(null);
      if (loading) return null;
      if (new URLSearchParams(location.search).get('mode') === 'individual') return <IndividualPlannerHarness />;
      return <div data-map-workspace style={{height:'100vh',background:'#edf0f2',position:'relative'}}><PreviewMap state={mapState} onSelect={setSelection} onError={setMapError}>{!mapState && <div style={{position:'relative',zIndex:20,pointerEvents:'auto',width:340}}><NavigatorPanel minimized={false} onMinimize={()=>{}} onRestore={()=>{}} activeSection={section} onSelectSection={setSection} /></div>}
      {section === 'planejar-equipe' && canPlanTeamRoutes(user) && <TeamRoutePlannerPanel onMapChange={setMapState} mapSelection={selection} mapError={mapError} onClose={()=>setSection(null)} onViewRoutes={()=>setSection('visitas')} />}
      {section === 'planejar' && <div style={{position:'absolute',top:16,left:16,zIndex:30,pointerEvents:'auto'}}><RoutePlanningJourney agencies={[]} originId="" destination="" onBack={()=>setSection(null)} onClose={()=>setSection(null)} onComplete={()=>{}} onPlanTeam={canPlanTeamRoutes(user) ? ()=>setSection('planejar-equipe') : undefined} /></div>}
      {section === 'visitas' && <p>Fluxo de visitas aberto</p>}</PreviewMap></div>;
    }
    createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={new QueryClient()}><AuthProvider><TooltipProvider><BrowserRouter><TutorialProvider><Harness /></TutorialProvider></BrowserRouter></TooltipProvider></AuthProvider></QueryClientProvider></React.StrictMode>);
  `);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } });
  await vite.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.argv[3]?.endsWith('.exe') ? process.argv[3] : undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['error','warning'].includes(message.type())) diagnostics.push(message.text().replace(/access_token=[^&\s]+/g,'access_token=REDACTED')); });
  await page.route('**/__test-{glyphs,vector}/**', route => route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: Buffer.alloc(0) }));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const json = body => route.fulfill({ json: body });
    if (url.pathname === '/api/auth/me') return json({ user: { funcional: '0099999', nome: 'Gestor', role: new URL(page.url()).searchParams.get('role') ?? 'gerente_area', isAdmin: false, scope: null } });
    if (url.pathname.endsWith('/responsaveis')) return failLoading ? route.fulfill({ status: 503, json: { message: 'Serviço temporariamente indisponível' } }) : json({ items: owners });
    if (url.pathname.endsWith('/agencias') || url.pathname.endsWith('/lojas')) {
      if (new URL(page.url()).searchParams.get('mode') === 'individual') {
        return json({ points: url.pathname.endsWith('/agencias') ? agencies : stores.map(store => ({ ...store, hasPortfolioActivity: store.id !== '3' })) });
      }
      const supervision = url.searchParams.get('chaveSupervisao');
      const codAg = url.searchParams.get('codAg');
      scopedQueries.push({ path: url.pathname, supervision, codAg, search: url.searchParams.get('search') });
      const points = owners.some(owner => String(owner.chaveSupervisao) === supervision)
        ? url.pathname.endsWith('/agencias') ? agencies.map(agency => ({ ...agency, id: `${supervision}-${agency.id}` }))
          : stores.filter(store => !codAg || store.codAg === codAg).map(store => ({ ...store, id: `${supervision}-${store.id}`, chaveLoja: `${supervision}-${store.chaveLoja}` })) : [];
      return json({ points });
    }
    if (url.pathname === '/api/roteiros' && route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      writes.push({ ...body, key: route.request().headers()['idempotency-key'] });
      if (body.ownerFuncional === '0000102' && !failedOnce) { failedOnce = true; return route.fulfill({ status: 503, json: { message: 'Falha temporária ao salvar Bruno.' } }); }
      return json({ route: { ...body, id: `saved-${body.ownerFuncional}`, saved: { version: 1 }, distanciaKm: body.distanceMeters / 1000, duracaoEstimada: '2h30' } });
    }
    return json({});
  });
  await page.route('https://api.mapbox.com/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/v4/')) return route.fulfill({ json: { tilejson: '3.0.0', tiles: [new URL('/__test-vector/{z}/{x}/{y}.pbf', page.url()).href], minzoom: 0, maxzoom: 16 } });
    if (!url.pathname.startsWith('/directions/')) return route.fulfill({ json: { version: 8, sources: {}, layers: [] } });
    const coords = decodeURIComponent(url.pathname.split('/').at(-1)).split(';').map(pair => pair.split(',').map(Number));
    return route.fulfill({ json: { routes: [{ geometry: { coordinates: coords }, distance: (coords.length - 1) * 1400, duration: (coords.length - 1) * 420, legs: coords.slice(1).map(() => ({ duration: 420 })) }] } });
  });
  const root = `http://127.0.0.1:${vite.httpServer.address().port}/.team-route-ui.local/index.html`;
  const enterTeamPlanner = async () => {
    await page.getByRole('button', { name: 'Montar meu roteiro', exact: true }).click();
    await page.getByRole('button', { name: 'Planejar roteiros da equipe', exact: true }).click();
  };
  const open = async role => {
    await page.goto(`${root}?role=${role}`);
    assert.equal(await page.getByRole('button', { name: 'Roteiros da equipe', exact: true }).count(), 0);
    await enterTeamPlanner();
    await page.getByRole('button', { name: 'Origem de Ana Paula Martins', exact: true }).waitFor();
  };
  const checkWelcomeFits = async () => {
    await page.waitForFunction(() => { const image = document.querySelector('.route-planning-welcome-image'); return image?.complete && image.naturalWidth > 0; });
    const layout = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const shell = document.querySelector('.route-planning-journey');
      const content = shell.querySelector('.route-planning-welcome-content');
      const footer = shell.querySelector('.route-planning-welcome-footer');
      return { scroll: content.scrollHeight > content.clientHeight + 1,
        visibleFeatures: [...shell.querySelectorAll('.route-planning-welcome-features > div')].every(item => item.getBoundingClientRect().bottom <= footer.getBoundingClientRect().top + 1),
        visibleButtons: [...footer.querySelectorAll('button')].every(button => button.getBoundingClientRect().bottom <= Math.min(innerHeight, shell.getBoundingClientRect().bottom) + 1),
      };
    });
    assert.deepEqual(layout, { scroll: false, visibleFeatures: true, visibleButtons: true });
  };
  if (!process.argv.includes('--individual-only')) {
  await page.goto(`${root}?role=supervisor`);
  await page.getByRole('button', { name: 'Montar meu roteiro', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Roteiros da equipe', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Montar meu roteiro', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Planejar roteiros da equipe', exact: true }).count(), 0);
  for (const [name, width, height] of [['desktop',1440,950], ['compact',1366,768], ['mobile',390,844], ['landscape',844,390]]) {
    await page.setViewportSize({ width, height });
    await checkWelcomeFits();
    await page.locator('.route-planning-journey').screenshot({ path: path.join(directory, `welcome-manager-${name}.png`) });
  }
  await page.setViewportSize({ width:1440, height:950 });
  await open('coordenador');
  await page.getByRole('button', { name: 'Fechar planejamento da equipe' }).click();
  await page.getByRole('button', { name: 'Montar meu roteiro', exact: true }).click();
  for (const [name, width, height] of [['desktop',1440,950], ['compact',1366,768], ['mobile',390,844], ['landscape',844,390]]) {
    await page.setViewportSize({ width, height });
    await checkWelcomeFits();
    await page.locator('.route-planning-journey').screenshot({ path: path.join(directory, `welcome-${name}.png`) });
  }
  await page.setViewportSize({ width:1440, height:950 });
  await page.getByRole('button', { name: 'Planejar roteiros da equipe', exact: true }).click();
  await page.getByRole('button', { name: 'Origem de Ana Paula Martins', exact: true }).waitFor();
  await open('gerente_area');
  const row = index => page.locator(`[data-owner-key="${owners[index].funcional}:${owners[index].chaveSupervisao}"]`);
  assert.equal(await row(0).locator('.team-routes__person small').innerText(), 'Coordenação São Paulo Centro');
  assert.equal(await page.getByRole('columnheader', { name: 'Gerente responsável' }).evaluate(element => getComputedStyle(element).textAlign), 'center');
  assert.equal(await page.getByLabel('Horário limite', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Desvio máximo em minutos', { exact: true }).count(), 0);
  assert.equal(await page.locator('.team-routes__header').evaluate(element => getComputedStyle(element).borderTopWidth), '0px');
  // O mesmo calendário e os seletores de hora/minuto das demais abas funcionam dentro do modal.
  assert.equal(await page.locator('.team-routes input[type="date"], .team-routes input[type="time"]').count(), 0);
  await page.getByRole('button', { name: /^Data do roteiro:/ }).click();
  await page.getByRole('gridcell', { name: '15', exact: true }).click();
  await page.getByRole('combobox', { name: 'Hora de início', exact: true }).click();
  await page.getByRole('option', { name: '09', exact: true }).click();
  await page.getByRole('combobox', { name: 'Minuto de início', exact: true }).click();
  await page.getByRole('option', { name: '30', exact: true }).click();
  await page.screenshot({ path: path.join(directory, 'date-time-picker.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Confirmar data e horário', exact: true }).click();
  await page.getByRole('button', { name: /^Data do roteiro:.*15.*09:30/ }).waitFor();
  const fill = async index => {
    await page.getByRole('button', { name: `Origem de ${owners[index].nome}`, exact: true }).click();
    await page.locator('[data-radix-popper-content-wrapper] [data-state="open"]').getByRole('option', { name: '1234 · Paulista', exact: true }).click();
    await page.getByRole('button', { name: `Destino de ${owners[index].nome}`, exact: true }).click();
    await page.locator('[data-radix-popper-content-wrapper] [data-state="open"]').getByRole('option', { name: '5678 · Pinheiros', exact: true }).click();
    await row(index).getByText('Pronto', { exact: true }).waitFor();
  };
  await fill(0); await fill(1); await fill(2);
  // A busca de lojas de origem também usa exclusivamente a base do gerente da linha.
  await page.getByRole('button', { name: `Origem de ${owners[3].nome}`, exact: true }).click();
  await page.getByRole('button', { name: 'Loja', exact: true }).click();
  await page.getByRole('combobox', { name: `Buscar origem de ${owners[3].nome}`.toLowerCase().replace('buscar', 'Buscar') }).fill('Mercado');
  await page.getByRole('option', { name: '104-1 · Mercado Boa Vista', exact: true }).click();
  await page.getByRole('button', { name: `Origem de ${owners[3].nome}`, exact: true }).click();
  await page.getByRole('button', { name: 'Limpar seleção', exact: true }).click();
  await row(0).getByRole('button', { name: 'Ver e editar' }).click();
  const review = page.getByRole('dialog', { name: 'Revisar visitas', exact: true });
  await page.waitForFunction(() => document.querySelector('.team-route-review')?.getBoundingClientRect().width >= 900);
  await page.screenshot({ path: path.join(directory, 'review.png'), animations: 'disabled' });
  await review.getByRole('button', { name: 'Remover Mercado Boa Vista' }).click();
  await review.getByRole('button', { name: 'Aplicar alterações' }).click();
  await row(0).getByText('Ajustado', { exact: true }).waitFor();
  await row(0).getByText('2 lojas no roteiro', { exact: true }).waitFor();
  // Revisão no mapa preserva o rascunho e só usa as lojas autorizadas desta linha.
  await row(0).getByRole('button', { name: 'Ver no mapa', exact: true }).click();
  const mapPanel = page.getByRole('complementary', { name: `Revisão no mapa de ${owners[0].nome}` });
  await mapPanel.waitFor();
  await page.waitForFunction(() => window.__teamRouteMap.getSource('team-route-preview') && window.__teamRouteMap.loaded());
  assert.equal(await page.getByRole('dialog', { name: 'Roteiros da equipe', exact: true }).count(), 0);
  const mapData = () => page.evaluate(() => window.__teamRouteMap.getSource('team-route-preview').serialize().data);
  let geo = await mapData();
  assert.equal(geo.features.filter(f => f.properties.kind === 'route').length, 1);
  const mapStores = () => page.evaluate(() => window.__teamRouteMap.getSource('planner-route-lojas').serialize().data.features);
  assert.equal((await mapStores()).length, 3);
  assert.ok((await mapStores()).every(f => f.properties.id.includes('101-')));
  assert.equal(await page.evaluate(() => Boolean(window.__teamRouteMap.getLayer('team-route-preview-stores'))), false);
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getLayer('team-route-preview-line').slot), 'top');
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getPaintProperty('planner-selected-lojas-cir', 'circle-color')), '#f97316');
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getPaintProperty('team-route-preview-endpoints', 'circle-color')), '#2563eb');
  assert.deepEqual((await mapStores()).map(f => f.properties.route_role).sort(), ['corridor', 'destination', 'origin']);
  assert.equal(await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getLayoutProperty('region-overlay-lojas-cir', 'visibility')), 'none');
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getSource('planner-selected-lojas').serialize().data.features.length), 2);
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getSource('planner-priority-badges').serialize().data.features.length), 3);
  assert.deepEqual(geo.features.filter(f => f.properties.kind === 'stop-number').map(f => f.properties.label), ['1', '2']);
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getLayoutProperty('structure-fixture', 'visibility')), 'none');
  assert.equal(await mapPanel.getByRole('checkbox', { name: 'Lojas próximas', exact: true }).count(), 0);
  assert.equal(await mapPanel.getByRole('button', { name: 'Lojas próximas', exact: true }).count(), 0);
  await mapPanel.getByRole('tab', { name: /Próximas/ }).click();
  await page.waitForFunction(() => window.__teamRouteMap.getSource('planner-route-lojas').serialize().data.features.length === 3);
  // O controle geral continua operável e não remove as lojas temporárias do roteiro.
  const storesToggle = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
  await storesToggle.click();
  await page.waitForFunction(() => document.querySelector('[data-tutorial="map-stores-toggle"]')?.getAttribute('aria-pressed') === 'true');
  await storesToggle.click();
  assert.equal(await storesToggle.getAttribute('aria-pressed'), 'false');
  assert.equal((await mapStores()).length, 3);
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getLayoutProperty('planner-route-lojas-cir', 'visibility')), 'visible');
  // Clique real no canvas seleciona a oportunidade que não estava no roteiro.
  await page.waitForFunction(() => !window.__teamRouteMap.isMoving() && window.__teamRouteMap.loaded());
  const point = await page.evaluate(coords => { const p = window.__teamRouteMap.project(coords); return { x:p.x,y:p.y }; }, stores[0].lngLat);
  await page.mouse.move(point.x, point.y);
  await page.locator('.mapboxgl-popup-content').getByText('Mercado Boa Vista', { exact:true }).waitFor();
  await page.mouse.click(point.x, point.y);
  await mapPanel.getByRole('region', { name: 'Loja selecionada no mapa' }).waitFor();
  await page.getByRole('region', { name: 'Produção da loja Mercado Boa Vista', exact: true }).waitFor();
  await mapPanel.getByRole('button', { name: 'Incluir no roteiro', exact: true }).click();
  await mapPanel.getByText('3 visitas', { exact:true }).waitFor();
  await mapPanel.getByRole('button', { name: 'Aplicar e voltar à tabela' }).waitFor();
  await mapPanel.getByRole('button', { name: 'Retirar do roteiro', exact: true }).click();
  await mapPanel.getByRole('tab', { name: /Visitas/ }).click();
  await mapPanel.getByRole('button', { name: 'Subir Empório Vila Nova', exact: true }).click();
  await mapPanel.getByRole('button', { name: 'Enquadrar rota', exact: true }).click();
  await page.waitForFunction(() => window.__teamRouteMap.loaded() && !window.__teamRouteMap.isMoving() && document.querySelector('.team-route-map__footer button')?.disabled === false);
  assert.ok(await page.evaluate(() => window.__teamRouteMap.queryRenderedFeatures({layers:['planner-route-lojas-cir']}).length >= 2));
  assert.ok(await page.evaluate(() => window.__teamRouteMap.queryRenderedFeatures({layers:['team-route-preview-line']}).length > 0));
  assert.ok(await page.evaluate(() => window.__teamRouteMap.queryRenderedFeatures({layers:['team-route-preview-labels']}).length >= 4));
  geo = await mapData();
  assert.ok(geo.features.find(f => f.properties.kind === 'stop-number' && f.properties.label === '1').properties.id.endsWith('101-3'));
  await page.screenshot({ path: path.join(directory, 'map-review.png'), animations: 'disabled' });
  assert.equal(writes.length, 0);
  await mapPanel.getByRole('button', { name: 'Aplicar e voltar à tabela' }).click();
  await row(0).getByText('2 lojas no roteiro', { exact: true }).waitFor();
  await page.waitForFunction(() => !window.__teamRouteMap.getSource('team-route-preview'));
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getLayoutProperty('planner-route-lojas-cir', 'visibility')), 'none');
  assert.equal(await page.locator('[data-tutorial="map-stores-toggle"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => window.__teamRouteMap.getLayoutProperty('structure-fixture', 'visibility')), 'visible');
  // Outro gerente recebe sua própria base; voltar descarta somente alterações do mapa.
  await row(1).getByRole('button', { name: 'Ver no mapa', exact: true }).click();
  await page.waitForFunction(() => window.__teamRouteMap.getSource('planner-route-lojas')?.serialize().data.features.some(f => f.properties.id.includes('102-')));
  geo = await mapData();
  assert.ok((await mapStores()).every(f => f.properties.id.includes('102-')));
  await page.getByRole('button', { name: 'Remover Mercado Boa Vista', exact: true }).click();
  await page.getByRole('button', { name: 'Voltar à tabela', exact: true }).click();
  await page.getByRole('button', { name: 'Descartar e voltar', exact: true }).click();
  await row(1).getByText('3 lojas no roteiro', { exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'Buscar gerente', exact: true }).fill('Bruno');
  assert.equal(await page.locator('tbody tr').count(), 1);
  await page.getByText('2 selecionado(s) fora do filtro atual.', { exact: false }).waitFor();
  await page.getByRole('textbox', { name: 'Buscar gerente', exact: true }).fill('');
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Filtrar por Gerente Comercial III' }), '2');
  assert.equal(await page.locator('tbody tr').count(), 2);
  await chooseSelectValue(page, page.getByRole('combobox', { name: 'Filtrar por Gerente Comercial III' }), 'all');
  // Alterar uma linha invalida o resultado anterior e gera outra sugestão.
  await chooseSelectValue(page, page.getByRole('combobox', { name: `Prioridade de ${owners[2].nome}` }), 'deslocamento');
  await row(2).getByText('Pronto', { exact: true }).waitFor();
  assert.ok((await page.locator('.team-routes').boundingBox()).width >= 1300);
  assert.equal(await page.locator('.team-routes__table-scroll').evaluate(element => element.scrollWidth > element.clientWidth), false);
  await page.locator('.team-routes__table-scroll').evaluate(element => element.scrollTo(0, 0));
  await page.screenshot({ path: path.join(directory, 'desktop.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => { const rect = document.querySelector('.team-routes').getBoundingClientRect(); return rect.width <= innerWidth && rect.left >= 0; });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByRole('button', { name: 'Confirmar e salvar (3)' }).waitFor();
  await page.locator('.team-routes__table-scroll').evaluate(element => element.scrollTo(0, 0));
  await page.screenshot({ path: path.join(directory, 'mobile.png'), animations: 'disabled' });
  await row(0).getByRole('button', { name: 'Ver no mapa', exact: true }).click();
  await mapPanel.waitFor();
  await page.waitForFunction(() => window.__teamRouteMap.getLayer('team-route-preview-line') && !window.__teamRouteMap.isMoving());
  assert.ok((await mapPanel.boundingBox()).height <= 844 * .5);
  await page.screenshot({ path: path.join(directory, 'map-mobile.png'), animations: 'disabled' });
  await mapPanel.getByRole('button', { name: 'Recolher revisão', exact: true }).click();
  assert.ok((await mapPanel.boundingBox()).height < 110);
  await mapPanel.getByRole('button', { name: 'Voltar à tabela', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole('button', { name: 'Confirmar e salvar (3)' }).click();
  await row(2).getByText('Salvo', { exact: true }).waitFor();
  await row(1).getByRole('alert').waitFor();
  assert.equal(writes.length, 3);
  await page.getByRole('button', { name: 'Confirmar e salvar (1)' }).click();
  await row(1).getByText('Salvo', { exact: true }).waitFor();
  assert.equal(writes.length, 4);
  assert.equal(writes[1].requestId, writes[3].requestId);
  assert.equal(writes[1].key, writes[3].key);
  assert.equal(writes.filter(item => item.ownerFuncional === owners[0].funcional).length, 1);
  assert.equal(writes[0].stops.length, 2);
  assert.equal(writes[0].stops[0].nome, 'Empório Vila Nova');
  assert.equal(writes[0].plannedDate.slice(-2), '15');
  assert.equal(writes[0].stops[0].horario, '09:37');
  assert.equal(await page.getByRole('button', { name: /^Data do roteiro:/ }).isDisabled(), true);
  assert.ok(writes.every(item => item.stops.every(stop => stop.chaveLoja.startsWith(`${item.chaveSupervisao}-`))));
  assert.ok(scopedQueries.filter(query => query.supervision).every(query => owners.some(owner => String(owner.chaveSupervisao) === query.supervision)));
  assert.ok(scopedQueries.some(query => query.search === 'Mercado' && query.supervision === '104'));
  for (const owner of owners.slice(0, 3)) for (const codAg of ['1234', '5678']) {
    assert.ok(scopedQueries.some(query => query.codAg === codAg && query.supervision === String(owner.chaveSupervisao)));
  }
  assert.equal(writes[0].durationBreakdown.source, 'calculated');
  assert.ok(writes.every(item => item.requestId === item.key && item.chaveSupervisao > 0 && item.routeGeometry.length > 1));
  await page.getByRole('button', { name: 'Ver roteiros salvos' }).click();
  await page.getByText('Fluxo de visitas aberto', { exact: true }).waitFor();
  // Erro de carregamento é recuperável e não exibe lista parcial.
  failLoading = true;
  await page.goto(`${root}?role=gerente_area`);
  await enterTeamPlanner();
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).waitFor();
  failLoading = false;
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await page.getByRole('button', { name: 'Origem de Ana Paula Martins', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  }
  // Gerar oportunidades limpa as camadas gerais, preservando o percurso e suas lojas.
  await page.goto(`${root}?role=supervisor&mode=individual`);
  await page.getByRole('button', { name: 'Começar', exact: true }).waitFor();
  const meshToggle = page.getByRole('button', { name: /malha de municípios/i });
  assert.equal(await meshToggle.count(), 0);
  assert.equal(await page.locator('.route-planning-journey .expressinho-portrait').count(), 0);
  await page.getByRole('button', { name: 'Começar', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByPlaceholder('Buscar agência por código ou nome...').fill('1234');
  await page.getByRole('option', { name: '1234 - Paulista', exact: true }).click();
  await page.getByPlaceholder('Buscar agência de destino...').fill('5678');
  await page.getByRole('option', { name: '5678 - Pinheiros', exact: true }).click();
  assert.equal(await page.locator('.route-planning-journey [data-expressinho-dialogue]').count(), 0, 'the character is reserved for the recommendation card, not the setup steps');
  const agencyToggle = page.getByRole('button', { name: 'Mostrar agências no mapa', exact: true });
  const storeToggle = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
  await agencyToggle.click();
  await page.waitForFunction(() => document.querySelector('[data-tutorial="map-agencies-toggle"]')?.getAttribute('aria-pressed') === 'true');
  await storeToggle.click();
  await page.waitForFunction(() => document.querySelector('[data-tutorial="map-stores-toggle"]')?.getAttribute('aria-pressed') === 'true');
  await page.getByRole('button', { name: 'Gerar oportunidades', exact: true }).click();
  await page.locator('[data-route-planner-summary-dock]').waitFor();
  assert.equal(await meshToggle.count(), 0);
  assert.equal(await page.evaluate(() => {
    const r=document.querySelector('[data-route-planner-summary-dock]').getBoundingClientRect(),w=document.querySelector('[data-map-workspace]').getBoundingClientRect();
    return window.collectRouteSurfaces().some(rect=>Math.abs(rect.left-(r.left-w.left))<.5&&Math.abs(rect.right-(r.right-w.left))<.5&&Math.abs(rect.top-(r.top-w.top))<.5);
  }),true,'the actual summary dock is one complete platform, including its plain metrics');
  const suggestion = page.getByRole('region', { name: 'Roteiro sugerido', exact: true });
  await suggestion.getByRole('status').filter({ hasText: /Encontrei \d+ loja/ }).waitFor();
  await suggestion.getByRole('button', { name: 'Como você escolheu?' }).click();
  assert.match(await suggestion.getByRole('status').textContent(), /40 min por visita e 20 min de margem/);
  await suggestion.getByRole('button', { name: 'Voltar à sugestão' }).click();
  await page.screenshot({ path: path.join(directory, 'individual-expressinho-rpg.png') });
  await suggestion.getByRole('button', { name: 'Ver lojas', exact: true }).click();
  await page.locator('[data-route-planner-results]').waitFor();
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    await page.waitForTimeout(700);
    const card = await suggestion.boundingBox();
    assert.ok(card.x >= 0 && card.x + card.width <= width && card.y + card.height <= 768, `RPG recommendation fits ${width}px with results open`);
    const search = await page.getByPlaceholder('Estado, município, agência ou loja...').boundingBox();
    assert.ok(!search || card.x + card.width <= search.x || card.x >= search.x + search.width || card.y >= search.y + search.height || card.y + card.height <= search.y, 'character dialogue does not cover map search');
    assert.equal(await suggestion.locator('.expressinho-portrait').evaluate(image => image.src.endsWith('expressinho-portrait-v2.png') && image.complete && image.naturalWidth > 0), true);
    await page.screenshot({ path: path.join(directory, `individual-expressinho-rpg-${width}.png`) });
  }
  await page.waitForFunction(() => ['map-agencies-toggle','map-stores-toggle'].every(id => document.querySelector('[data-tutorial="'+id+'"]')?.getAttribute('aria-pressed') === 'false'));
  await page.waitForFunction(() => {
    const m = window.__teamRouteMap;
    return m.getLayoutProperty('region-overlay-agencias-cir','visibility') === 'none'
      && m.getLayoutProperty('region-overlay-lojas-cir','visibility') === 'none'
      && m.getLayoutProperty('planner-route-lojas-cir','visibility') === 'visible'
      && m.getSource('planner-route-lojas').serialize().data.features.length > 0;
  });
  const visibleStoreIds = await page.evaluate(() =>
    window.__teamRouteMap.getSource('planner-route-lojas').serialize().data.features.map(f => f.properties.id).sort());
  assert.deepEqual(visibleStoreIds, ['1', '2'], 'o roteiro individual exibe apenas os marcadores das lojas ativas');
  assert.equal(await page.getByText('Mostrar no mapa', { exact: true }).filter({ visible: true }).count(), 0);
  // O usuário ainda pode reativar as camadas depois de gerar o resultado.
  await agencyToggle.click();
  await storeToggle.click();
  await page.waitForFunction(() => ['map-agencies-toggle','map-stores-toggle'].every(id => document.querySelector('[data-tutorial="'+id+'"]')?.getAttribute('aria-pressed') === 'true'));
  assert.deepEqual(errors, []);
  console.log(process.argv.includes('--individual-only')
    ? 'UI aprovada: Gerar oportunidades desmarca AG e Lojas, preserva as lojas do roteiro e permite reativar as camadas.'
    : 'UI aprovada: perfis, base por gerente, agenda, tabela, mapa WebGL, clique em loja, edição/reordenação, preservação de rascunhos, restauração das camadas, responsividade, salvamento parcial, idempotência e limpeza das camadas ao gerar oportunidades.');
} catch (error) {
  if (page) console.log(await page.evaluate(() => {
    const m = window.__teamRouteMap;
    if (!m?.getStyle()?.layers) return {};
    const p = m.project([-46.655, -23.555]);
    return { loaded: m.loaded(), center: m.getCenter(), zoom: m.getZoom(), point: p, errors: window.__teamMapErrors,
      element: document.elementFromPoint(p.x, p.y)?.outerHTML.slice(0, 300),
      layers: m.getStyle().layers.filter(l => /planner-|team-route|brazil-outside/.test(l.id)).map(l => ({id:l.id,visibility:l.layout?.visibility,rendered:m.queryRenderedFeatures({layers:[l.id]}).length})),
    };
  }));
  console.log(diagnostics.slice(-20));
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally {
  await browser?.close(); await vite?.close();
  await Promise.all([unlink(html).catch(() => {}), unlink(entry).catch(() => {})]);
}
