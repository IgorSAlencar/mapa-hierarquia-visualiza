// Real territory panel and map layers with isolated HTTP fixtures.
// Optional arguments: Playwright module path, Chromium executable.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { executiveFlowFixture, executiveFixtureScope, runExecutiveFlow } from './test-territory-executive-flow.mjs';
import { runUnitPortfolioFlow } from './test-territory-unit-portfolios-flow.mjs';
import { runCurrentHierarchyColors } from './test-territory-current-colors-flow.mjs';
import { buildTerritoryData } from '../server/domain/territory.js';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.territory-ui.local');
const layoutWidths = ['summary-only', 'unit-portfolios-only', 'states-only', 'productive-reduction-only', 'manager-limits-only', 'calculation-progress-only', 'executive-portfolios-only', 'seat-move-limit-only', 'map-focus-only', 'seat-summary-only'].includes(process.argv[4]) ? [1440] : [1440, 800, 390, 320];
const executiveFixture = ['executive-portfolios-only', 'simulation-region-colors-only', 'current-hierarchy-colors-only'].includes(process.argv[4])
  ? executiveFlowFixture({ individualAreas: process.argv[4].endsWith('colors-only') }) : null;
async function showSimulationConfiguration(dialog) {
  const show = dialog.getByRole('button', { name: 'Mostrar configurações da simulação', exact: true });
  if (await show.isVisible()) await show.click();
}
await mkdir(directory, { recursive: true });
await mkdir('tmp', { recursive: true });
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.tsx');
const fc = (features = []) => ({ type: 'FeatureCollection', features });
const point = (manager, id, lng, lat, codAg = id) => ({ type: 'Feature', properties: { chave_supervisao: manager, id, nome: `Ponto ${id}`, codAg,
  hasPortfolioActivity: true, tipoPosto: 'Varejo',
  gerenteComercial: ['Leomiro Prachedes de Macedo', 'Jamerson de Sousa Figueira', 'Gerente sem coordenadas'][manager - 1],
  descSupervisao: ['BARREIRAS-CENTRO', 'BALSAS - MA', 'SEM COORDENADAS'][manager - 1] }, geometry: { type: 'Point', coordinates: [lng, lat] } });
const geography = {
  period: 202610, available: true, generatedAt: '2026-11-30T12:00:00Z', missingGeometryCodes: [],
  options: {
    gerencias: [1, 2, 3].map(key => ({ chave: key * 10, descricao: ['NORDESTE 1', 'NORDESTE 2', 'SUL'][key - 1] })),
    coordenacoes: [1, 2, 3].map(key => ({ chave: key * 100 + 1, chaveGerenciaArea: key * 10, descricao: ['COMERCIAL NORDESTE 1', 'COMERCIAL NORDESTE 2', 'COMERCIAL SUL'][key - 1] })),
  },
  summary: { managerCount: 3, municipalityCount: 3, storeCount: 5, agencyCount: 3, unmappedStoreCount: 0 },
  items: [1, 2, 3].map((key) => ({ chaveSupervisao: key, nome: ['BARREIRAS-CENTRO', 'BALSAS - MA', 'SEM COORDENADAS'][key - 1],
    gerenteComercial: ['Leomiro Prachedes de Macedo', 'Jamerson de Sousa Figueira', 'Gerente sem coordenadas'][key - 1],
    color: ['#ea580c', '#ca8a04', '#2563eb'][key - 1], municipalityCount: 1, storeCount: key === 1 ? 3 : key === 2 ? 2 : 1, agencyCount: 1, unmappedStoreCount: 0, municipalityCodes: [],
    storeRadius: key === 3 ? { averageKm: null, maximumKm: null, minimumKm: null, calculatedStoreCount: 0 }
      : { averageKm: key === 1 ? 276.6 : 100, maximumKm: key === 1 ? 1279.1 : 150, minimumKm: key === 1 ? 0.2 : 50, calculatedStoreCount: key === 1 ? 2 : 1 },
  })),
  areas: fc([1, 2, 3].map((key, i) => ({ type: 'Feature', id: key, properties: { chave_supervisao: key, compare_color: ['#ea580c', '#ca8a04', '#2563eb'][i] },
    geometry: { type: 'Polygon', coordinates: [[[-49 + i, -24], [-48 + i, -24], [-48 + i, -23], [-49 + i, -23], [-49 + i, -24]]] } }))),
  sharedMunicipalities: fc(),
  storePoints: fc([point(1, '11', -48.7, -23.7, '101'), point(1, '12', -48.6, -23.6, '101'), point(2, '12', -48.6, -23.6, '101'), point(2, '13', -47.5, -23.5, '102')]),
  agencyPoints: fc([point(1, '101', -48.8, -23.8), point(2, '102', -47.8, -23.8)]),
};
const paletteSeats = [];
if (process.argv[4] === 'points-sync-only') {
  for (const [id, status] of [['14', { hasPortfolioActivity: false }], ['15', { dataEncerramentoBacen: '2020-01-01' }]]) {
    const marker = point(1, id, -48.65, -23.61, '101');
    Object.assign(marker.properties, status);
    geography.storePoints.features.push(marker);
  }
}
if (process.argv[4] === 'legend-multiselect-only') {
  geography.items.forEach((item, i) => Object.assign(item, {
    chaveGerenciaArea: geography.options.gerencias[i].chave,
    chaveCoordenacao: geography.options.coordenacoes[i].chave,
  }));
}
if (process.argv[4] === 'hierarchy-colors-only') {
  geography.items.forEach((item, i) => Object.assign(item, {
    chaveGerenciaArea: 10, chaveCoordenacao: i < 2 ? 101 : 201,
  }));
}
if (process.argv[4] === 'territory-palette-only') {
  const structure = [], stores = [], points = [], mesh = new Map();
  for (let index = 0; index < 24; index++) {
    const key = 100 + index * 13, code = String(3500000 + index), lng = -49 + index % 6 * .7, lat = -24 + Math.floor(index / 6) * .6;
    structure.push({ chaveSupervisao: key, nomeSupervisao: index === 14 ? 'São José do Rio Preto' : `GERÊNCIA ${index + 1}`, nomeGerenteComercial: `Gerente ${index + 1}`,
      codAg: index + 1, chaveGerenciaArea: 1, chaveCoordenacao: 1, seatLng: lng + .32, seatLat: lat + .27 });
    stores.push({ chaveSupervisao: key, chaveLoja: index + 1, cdMunic: code });
    points.push({ chaveSupervisao: key, chaveLoja: index + 1, codAg: index + 1, lng: lng + .2, lat: lat + .15, hasPortfolioActivity: true });
    mesh.set(code, { type: 'Feature', properties: { codarea: code }, geometry: { type: 'Polygon',
      coordinates: [[[lng, lat], [lng + .65, lat], [lng + .65, lat + .55], [lng, lat + .55], [lng, lat]]] } });
    paletteSeats.push({ id: `sql-sede-${key}`, kind: 'supervisor', commercialLevel: 'supervisor', chaveEntidade: key,
      nome: `Sede ${index + 1}`, lngLat: [lng + .32, lat + .27] });
  }
  Object.assign(geography, buildTerritoryData({ period: 202610, available: true, structure, stores, storePoints: points, mesh }));
}
const simulation = {
  period: 202610, productionPeriods: [202609, 202610], available: true, productionAvailable: true,
  managers: geography.items.map((item, i) => ({ key: item.chaveSupervisao, name: item.nome, person: item.gerenteComercial,
    areaManager: 'Pessoa Gestão Teste', coordinator: 'Pessoa Coordenação Teste', areaRegion: 'GESTÃO TESTE', coordinatorRegion: 'COMERCIAL TESTE',
    seatAgencyId: String(100 + item.chaveSupervisao), seatAgencyName: `Agência ${item.chaveSupervisao}`,
    seat: i === 0 ? [-47.5, -23.5] : i === 1 ? [-48.7, -23.7] : null })),
  agencies: [1, 2].map((key, i) => ({ id: String(100 + key), name: `Agência ${key}`, owner: key, locked: false,
    position: [-48.8 + i, -23.8], stores: (key === 1 ? ['11', '12'] : ['13']).map(id => {
      const point = geography.storePoints.features.find(point => point.properties.id === id);
      return { id, name: `Loja ${id}`, agencyId: String(100 + key), municipalityCode: String(key), position: point.geometry.coordinates,
        credit: 23800000, business: 12314.75, accounting: 134873, months: 2, breakEven: 1 };
    }) })),
  municipalities: fc(geography.areas.features.map((feature, i) => ({ ...feature, properties: { municipalityCode: String(i + 1) } }))),
};
function filterGeography(url) {
  // Reproduce the national overview's number widths without requiring SQL Server.
  if (process.argv[4] === 'overview-only') return {
    ...geography,
    summary: { ...geography.summary, managerCount: 132, municipalityCount: 1776, storeCount: 9976, agencyCount: 2000 },
    coverageSummary: { active: 1776, history: 948, boundary: 2845, island: 1 },
  };
  const ga = (url.searchParams.get('chaveGerenciaArea') || '').split(',').filter(Boolean).map(Number);
  const coord = (url.searchParams.get('chaveCoordenacao') || '').split(',').filter(Boolean).map(Number);
  const items = geography.items.filter(item => (!ga.length || ga.includes(item.chaveSupervisao * 10))
    && (!coord.length || coord.includes(item.chaveSupervisao * 100 + 1)));
  const keys = items.map(item => item.chaveSupervisao);
  const stores = new Set(keys.flatMap(key => key === 1 ? ['11', '12', '14'] : key === 2 ? ['12', '13'] : ['15']));
  const filter = collection => fc(collection.features.filter(feature => keys.includes(feature.properties.chave_supervisao)));
  return { ...geography, items,
    summary: { ...geography.summary, managerCount: items.length, municipalityCount: items.length, storeCount: stores.size, agencyCount: items.length },
    areas: filter(geography.areas), storePoints: filter(geography.storePoints), agencyPoints: filter(geography.agencyPoints),
  };
}
function calculationFixture() {
  const managers = Array.from({ length: 46 }, (_, index) => ({ ...simulation.managers[0], key: index + 1, name: `Gerência ${index + 1}`,
    areaManagerKey: index % 6, seat: [-54 + index % 12, -25 + index % 4] }));
  const agencies = managers.flatMap(manager => [0, 1, 2].map(index => {
    const id = `${manager.key}-${index}`, position = [manager.seat[0] + index * .1, manager.seat[1] + index * .03];
    return { ...simulation.agencies[0], id, owner: manager.key, position, stores: Array.from({ length: 20 }, (_, store) => ({ ...simulation.agencies[0].stores[0],
      id: `${id}-${store}`, agencyId: id, position: [position[0] + store * .001, position[1]], credit: (manager.key % 7 + 1) * 1000, business: manager.key % 11 * 10 })) };
  }));
  return { ...simulation, managers, agencies };
}
let vite; let browser;
try {
  await (async () => {
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
    import mapboxgl from 'mapbox-gl'; import 'mapbox-gl/dist/mapbox-gl.css'; import '../src/index.css';
    import CompararAreasPanel from '../src/components/navigator/CompararAreasPanel';
    import { territoryFocusAfterMapChange } from '../src/lib/territorySelection';
    import MapComponent from '../src/components/MapComponent';
    import { AuthProvider } from '../src/context/AuthContext'; import { TooltipProvider } from '../src/components/ui/tooltip';
    const OriginalMap = mapboxgl.Map;
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        const comparison = options.container?.hasAttribute?.('data-simulation-comparison-map');
        const coordinateReview = options.container?.hasAttribute?.('data-coordinate-review-map');
        super({ ...options, localFontFamily: 'Arial',
          transformRequest: (url, type) => {
            const request = options.transformRequest?.(url, type) ?? { url };
            if (request.url.includes('brazil-states.geojson')) return { ...request, url: location.origin + '/__territory-fixtures/states.geojson' };
            if (!comparison && ${process.argv[4] !== 'live-main'} && request.url.startsWith('https://api.mapbox.com/v4/') && new URL(request.url).pathname.endsWith('.json')) return { ...request, url: location.origin + '/__territory-fixtures/streets.json' };
            return request;
          },
          style: ${process.argv[4] === 'live-main'} ? 'mapbox://styles/mapbox/light-v11' : comparison && ${process.argv[4] === 'live-basemap'} ? options.style : { version: 8, glyphs: location.origin + '/__territory-fixtures/fonts/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8eef1' } }] } });
        if (coordinateReview) window.testCoordinateReviewMap = this; else if (comparison) window.testComparisonMap = this; else window.testMap = this;
      }
    };
    function App() {
      const [state, setState] = React.useState(null); const [focus, setFocus] = React.useState(null);
      const previousState = React.useRef(null);
      const [expanded, setExpanded] = React.useState(true); const [error, setError] = React.useState(null);
      const onSelect = React.useCallback(key => setFocus(old => old?.key === key ? null : { key, tick: Date.now() }), []);
      const onMapChange = React.useCallback(next => { const previous = previousState.current; previousState.current = next;
        setState(next); setFocus(old => territoryFocusAfterMapChange(old, previous, next)); }, []);
      return <main style={{ position: 'relative', height: '100dvh' }}>
        <MapComponent mapMarkers={[]} territoryState={state} territoryFocus={focus} territoryPanelActive
          onTerritorySelect={onSelect} onTerritoryMapError={setError} leftManagementPanelExpanded={expanded}
          navigatorOverlays={<CompararAreasPanel onBack={() => {}} onClose={() => {}} onMapChange={onMapChange}
            focus={focus} onSelect={onSelect} onExpandedChange={setExpanded} shared={null} mapError={error} />} />
      </main>;
    }
    const queryClient = new QueryClient();
    window.testQueryClient = queryClient; window.testFocusManager = focusManager; window.testOnlineManager = onlineManager;
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><TooltipProvider><AuthProvider><App /></AuthProvider></TooltipProvider></QueryClientProvider>);
  `);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, watch: { ignored: ['**/*.test.ts', '**/tmp/**', '**/scripts/**'] } }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') },
    plugins: [{ name: 'territory-map-fixtures', configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/__territory-fixtures/')) return next();
        if (req.url.endsWith('.pbf')) { res.setHeader('Content-Type', 'application/x-protobuf'); return res.end(Buffer.alloc(0)); }
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify(req.url.endsWith('streets.json') ? {
          tilejson: '2.2.0', minzoom: 0, maxzoom: 22, tiles: ['http://' + req.headers.host + '/__territory-fixtures/{z}/{x}/{y}.pbf'], vector_layers: [{ id: 'place_label', fields: {} }],
        } : fc()));
      });
    } }],
  });
  await vite.listen();
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  if (['calculation-progress-only', 'configuration-collapse-only'].includes(process.argv[4])) await page.addInitScript(hold => {
    const OriginalWorker = window.Worker;
    window.testSimulationWorkers = [];
    window.testHoldSimulation = hold;
    window.Worker = class extends OriginalWorker {
      constructor(url, options) {
        super(url, options);
        if (!String(url).includes('territorySimulation.worker')) return;
        this.testSession = { progress: [], completed: false, terminated: false };
        window.testSimulationWorkers.push(this.testSession);
        this.addEventListener('message', event => {
          if (event.data.progress) this.testSession.progress.push(event.data.progress);
          if (event.data.result) this.testSession.completed = true;
        });
      }
      postMessage(...args) {
        if (this.testSession && window.testHoldSimulation) this.testSession.resume = () => super.postMessage(...args);
        else super.postMessage(...args);
      }
      terminate() { if (this.testSession) this.testSession.terminated = true; super.terminate(); }
    };
  }, process.argv[4] === 'configuration-collapse-only');
  page.setDefaultTimeout(process.argv[4]?.startsWith('live-') ? 60000 : 20000);
  const errors = []; const detailRequests = []; let failSimulation = false; let largeAgency = false; let noisyCoordinates = false;
  let national, nationalPreview, loadLayers;
  if (process.argv[4] === 'coverage-local') {
    const { pool, poolConnect } = await import('../server/db/sqlServer.js');
    const { getTerritoryData } = await import('../server/services/territoryService.js');
    loadLayers = (preview2027, layerKeys) => getTerritoryData({ user: { isAdmin: true }, preview2027, layerKeys });
    await poolConnect;
    try {
      national = await getTerritoryData({ user: { isAdmin: true } });
      nationalPreview = await getTerritoryData({ user: { isAdmin: true }, preview2027: true });
    } finally { await pool.close(); }
  }
  let simulationGate = Promise.resolve();
  let territoryRevision = 0, failTerritories = false, simulationRequests = 0;
  const territoryRequests = [];
  let testUser = '123';
  const seatDirectionsCalls = []; let seatDirectionsGate = Promise.resolve(), failSeatDirections = true;
  page.on('pageerror', (error) => { errors.push(error.message); console.error(error.stack); });
  await page.route(/^https:\/\//, async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'api.mapbox.com' && url.pathname.startsWith('/directions/v5/mapbox/driving/')) {
      const coordinates = url.pathname.split('/').at(-1).split(';').map(value => value.split(',').map(Number));
      seatDirectionsCalls.push(coordinates);
      await seatDirectionsGate;
      const [from, to] = coordinates;
      if (failSeatDirections && from[0] < -48) return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, json: { code: 'NoRoute', routes: [] } });
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { code: 'Ok', routes: [{ distance: from[0] < -48 ? 234560 : 123450, duration: 3600, legs: [{ duration: 3600 }],
        geometry: { type: 'LineString', coordinates: [from, [(from[0] + to[0]) / 2 + .15, (from[1] + to[1]) / 2 + .15], to] } }] } });
    }
    // Normal SDK service responses avoid an artificial teardown race from aborting telemetry callbacks.
    if (url.hostname === 'events.mapbox.com' || url.hostname === 'api.mapbox.com' && url.pathname.startsWith('/map-sessions/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}', headers: {
        'access-control-allow-origin': route.request().headers().origin ?? '*', 'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '*',
      } });
    }
    return process.argv[4]?.startsWith('live-') && url.hostname.endsWith('mapbox.com') ? route.continue() : route.abort();
  });
  let supervisorContact = { mobilePhone: '(92) 0000-0001', employeeAddress: 'Rua Exemplo, 101 - Jardim Modelo, Manaus/AM - CEP 69000-001' };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { user: { role: 'gerente_area', funcional: testUser, nome: 'Teste', email: null, isAdmin: false, scope: null } } });
    if (url.pathname.endsWith('/territorios-atuacao')) territoryRequests.push(url.search);
    if (url.pathname === '/api/map/estrutura/supervisor/1/detalhes') return route.fulfill({ json: {
      detail: { personName: 'Gerente 1', warName: 'G1', entidadeNome: 'BARREIRAS-CENTRO', email: 'gerente1@example.test', agencyCount: 1, storeCount: 3,
        activeStoreCount: 2, activeStorePeriod: 202611,
        admissionDate: '2015-04-23', departmentStartDate: '2022-08-01',
        ...supervisorContact,
        superiorDescription: 'Coordenação Teste', superiorPersonName: 'Coordenador Teste' },
    } });
    if (url.pathname === '/api/map/sedes') return route.fulfill({ json: { points: paletteSeats.length ? paletteSeats : [1, 2, 4].map(key => ({
      id: `sql-sede-${key}`, kind: 'supervisor', commercialLevel: 'supervisor', chaveEntidade: key,
      nome: `Sede ${key}`, personName: `Gerente ${key}`, chaveCoordenacao: 1, chaveGerenciaArea: 10, lngLat: [-49.4 + key, -23.4],
    })).concat([{ id: 'sql-sede-coord', kind: 'supervisor', commercialLevel: 'coordenador', chaveEntidade: 1, nome: 'Coordenação', lngLat: [-48, -23] }]) } });
    if (national && url.searchParams.has('camadas')) return route.fulfill({
      json: await loadLayers(url.searchParams.get('previa') === '2027', url.searchParams.get('camadas').split(',').map(Number)),
    });
    if (national && url.pathname.endsWith('/territorios-atuacao')) return route.fulfill({
      json: url.searchParams.get('previa') === '2027' ? nationalPreview : national,
    });
    if (executiveFixture && url.pathname.endsWith('/territorios-atuacao/simulacao')) { simulationRequests++; return route.fulfill({ json: executiveFixture.input }); }
    if (executiveFixture && url.pathname.includes('territorios-atuacao')) return route.fulfill({ json: executiveFixtureScope(executiveFixture, url) });
    if (url.pathname.endsWith('/territorios-atuacao/simulacao')) { simulationRequests++; await simulationGate; return route.fulfill({ status: failSimulation ? 503 : 200,
      json: failSimulation ? { message: 'Base da simulação indisponível' } : process.argv[4] === 'calculation-progress-only' ? calculationFixture() : largeAgency ? { ...simulation,
        agencies: simulation.agencies.map(agency => agency.id === '102' ? { ...agency,
          stores: Array.from({ length: 26 }, (_, i) => ({ ...agency.stores[0], id: `13-${i + 1}`, name: `Loja ampliada ${i + 1}` })) } : agency),
      } : noisyCoordinates ? { ...simulation, agencies: simulation.agencies.map(agency => agency.id === '101' ? { ...agency,
        stores: Array.from({ length: 41 }, (_, i) => ({ ...agency.stores[0], id: `review-${i}`, name: `Loja para revisão ${i}`, position: i === 40 ? [-62, -4] : [-48.7 + i / 10000, -23.7] })) } : agency) }
        : process.argv[4] === 'states-only' ? { ...simulation, managers: simulation.managers.map(manager => ({ ...manager, seatAgencyId: String(900 + manager.key), seatAgencyName: `Sede atual ${manager.key}`, seatUf: manager.key === 1 ? 'BA' : 'PE' })), agencies: simulation.agencies.map(agency => ({ ...agency, uf: agency.id === '101' ? 'CE' : 'PE' })) }
        : ['manager-list-only', 'regional-seat-overview-only'].includes(process.argv[4]) ? { ...simulation, managers: simulation.managers.map(manager => manager.key === 2 ? { ...manager, seat: [-47.8, -23.8] } : manager) } : simulation }); }
    if (url.pathname.endsWith('/territorios-atuacao') && url.searchParams.get('previa') === '2027') {
      const data = filterGeography(url);
      return route.fulfill({ json: { ...data, preview2027: true,
        options: {
          gerencias: data.options.gerencias.map((g, i) => ({ ...g, descricao: `Sênior ${i + 1} · Ana Silva` })),
          coordenacoes: data.options.coordenacoes.map((c, i) => ({ ...c, descricao: `Líder ${i + 1} · João Santos` })),
        },
        previewSeats: data.items.map(item => ({ id: 'preview-' + item.chaveSupervisao, kind: 'supervisor',
          commercialLevel: 'supervisor', chaveEntidade: item.chaveSupervisao, personName: item.gerenteComercial,
          nome: item.nome, lngLat: [-49.5 + item.chaveSupervisao, -23.5] })),
      } });
    }
    if (url.pathname.includes('territorios-atuacao')) return route.fulfill({ status: failTerritories ? 503 : 200,
      json: failTerritories ? { message: 'Atualização temporariamente indisponível' } : { ...(paletteSeats.length ? geography : filterGeography(url)), generatedAt: `2026-11-30T12:00:${String(territoryRevision).padStart(2, '0')}Z` } });
    if (url.pathname === '/api/map/lojas' || url.pathname === '/api/map/agencias') detailRequests.push(url);
    return route.fulfill({ json: { points: [], items: [], data: [] } });
  });
  if (process.argv[4] === 'loading-only') {
    await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  }
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/.territory-ui.local/index.html`, { timeout: 60_000 });
  const panel = page.getByRole('complementary', { name: 'Território de Atuação', exact: true });
  const toggle = panel.getByRole('switch', { name: 'Exibir todos os pontos', exact: true });
  // A cold Vite dependency optimization can outlast the interaction timeout.
  await toggle.waitFor({ timeout: 60_000 });
  const selectCurrentHierarchy = async () => {
    const views = panel.getByRole('group', { name: 'Visão da hierarquia' });
    await views.getByRole('button', { name: 'Prévia 2027', pressed: true }).waitFor();
    await views.getByRole('button', { name: 'Visão atual' }).click();
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).waitFor();
  };
  assert.equal(territoryRequests[0], '?previa=2027');
  if (process.argv[4] !== 'cache-only') await selectCurrentHierarchy();
  if (process.argv[4] === 'overview-only') {
    const overview = panel.getByRole('region', { name: 'Visão geral' });
    await overview.evaluate(node => Promise.all(node.parentElement.getAnimations().map(animation => animation.finished)));
    const labelSize = await panel.getByText('Colorir por', { exact: true }).evaluate(el => getComputedStyle(el).fontSize);
    assert.ok(await overview.locator('dt').evaluateAll((nodes, size) =>
      nodes.every(node => getComputedStyle(node).fontSize === size && node.scrollWidth <= node.clientWidth), labelSize));
    await panel.screenshot({ path: 'tmp/territory-overview-panel.png' });
    await overview.screenshot({ path: 'tmp/territory-overview.png' });
    assert.deepEqual(errors, []);
    console.log('PASS: overview labels fit and match the color control at', labelSize);
    return;
  }
  if (process.argv[4] === 'loading-only') {
    await page.evaluate(() => {
      // Exercise a cold load when switching back to the default preview.
      window.testQueryClient.removeQueries({ queryKey: ['territories-2027'] });
      window.ringFrames = [];
      const observe = () => {
        const ring = document.querySelector('aside [role="status"] circle[stroke-dashoffset]');
        if (ring) window.ringFrames.push({
          time: performance.now(),
          offset: Number(ring.getAttribute('stroke-dashoffset')),
          visible: !!document.querySelector('aside [aria-label="Visão geral"]'),
        });
        requestAnimationFrame(observe);
      };
      observe();
    });
    for (const preview of [false, true]) {
      await page.evaluate(() => { window.ringFrames = []; });
      let resume;
      const gate = new Promise(resolve => { resume = resolve; });
      await page.route('**/api/map/territorios-atuacao?**', async route => {
        await gate;
        await route.fallback();
      }, { times: 1 });
      if (preview) await panel.getByRole('button', { name: 'Prévia 2027' }).click();
      else {
        await panel.getByRole('button', { name: 'Gerente de Gestão' }).click();
        await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2' }).click();
        await page.keyboard.press('Escape');
      }
      const status = panel.getByRole('status').filter({ hasText: 'Carregando territórios' });
      try {
        await status.waitFor();
        await status.getByText(preview ? /Prévia 2027.*Todas as regiões/ : /Visão atual.*1 região selecionada/).waitFor();
        const centers = await status.evaluate(node => {
          const content = node.firstElementChild.getBoundingClientRect();
          const panel = node.closest('aside');
          const top = node.previousElementSibling.getBoundingClientRect().bottom;
          const bottom = panel.querySelector('footer').getBoundingClientRect().top;
          const bounds = panel.getBoundingClientRect();
          return [content.left + content.width / 2 - (bounds.left + bounds.width / 2), content.top + content.height / 2 - (top + bottom) / 2];
        });
        assert.ok(centers.every(delta => Math.abs(delta) < 2));
        await status.evaluate(node => Promise.all(node.firstElementChild.getAnimations().map(animation => animation.finished)));
        await page.waitForFunction(() => window.ringFrames.some(f => f.offset < 85));
        assert.ok(await page.evaluate(() => window.ringFrames.every(f => f.offset > 0 && !f.visible)));
        await panel.screenshot({ path: 'tmp/territory-loading' + (preview ? '-2027' : '') + '.png' });
      } finally { resume(); }
      await status.waitFor({ state: 'hidden' });
      await toggle.waitFor();
      const frames = await page.evaluate(() => window.ringFrames);
      assert.equal(frames.at(-1).offset, 0, 'the circle completes before showing the territory');
      assert.ok(frames.every((f, i) => !f.visible && (!i || frames[i - 1].offset >= f.offset)));
    }
    await page.evaluate(() => { window.ringFrames = []; });
    await panel.getByRole('button', { name: 'Gerente Sênior' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Sênior 2' }).click();
    await page.keyboard.press('Escape');
    await panel.getByText('1 resultados', { exact: true }).waitFor();
    const quick = await page.evaluate(() => window.ringFrames);
    assert.ok(quick.some(f => f.offset > 0 && f.offset < 100) && quick.at(-1).offset === 0, 'fast responses also complete the arc');
    const full = quick.find(frame => frame.offset === 0);
    assert.ok(full.time - quick[0].time >= 950, 'the arc fills gradually on fast responses');
    assert.ok(quick.at(-1).time - full.time >= 350, 'the full circle stays visible before the transition');
    console.log('Fast response: fill', Math.round(full.time - quick[0].time), 'ms, hold and fade', Math.round(quick.at(-1).time - full.time), 'ms');
    assert.deepEqual(errors, []);
    console.log('PASS: centered territory loader with scoped captions in both views.');
    return;
  }
  if (process.argv[4] === 'cache-only') {
    const button = name => panel.getByRole('button', { name, exact: true });
    const waitView = async (preview, count = 3) => {
      await button(preview ? 'Gerente Sênior' : 'Gerente de Gestão').waitFor();
      await panel.getByText(count + ' resultados', { exact: true }).waitFor();
      await page.waitForFunction(() => window.testQueryClient.isFetching({ predicate: q =>
        ['territories', 'territories-2027'].includes(q.queryKey[0]) }) === 0);
    };
    const switchTo = async preview => {
      await button(preview ? 'Prévia 2027' : 'Visão atual').click();
      await waitView(preview);
    };
    await waitView(true);
    await switchTo(false);
    await page.evaluate(() => {
      window.testFocusManager.setFocused(false); window.testFocusManager.setFocused(true);
      window.testOnlineManager.setOnline(false); window.testOnlineManager.setOnline(true);
    });
    await switchTo(true);
    assert.deepEqual(territoryRequests, ['?previa=2027', '']);
    await page.reload();
    await waitView(true);
    await switchTo(false);
    assert.equal(territoryRequests.length, 2, 'both views survive a page reload');
    await button('Gerente de Gestão').click();
    await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
    await waitView(false, 1);
    await page.getByRole('menuitemcheckbox', { name: 'Todos', exact: true }).click();
    await page.keyboard.press('Escape');
    await waitView(false);
    assert.deepEqual(territoryRequests, ['?previa=2027', '', '?chaveGerenciaArea=20']);
    await page.evaluate(() => window.testQueryClient.refetchQueries({ queryKey: ['territories'], type: 'active' }));
    assert.equal(territoryRequests.length, 4, 'explicit refresh bypasses stored snapshots');
    testUser = '456';
    await page.reload();
    await waitView(true);
    assert.equal(territoryRequests.length, 5, 'another user has an independent cache');
    await page.evaluate(() => window.dispatchEvent(new Event('mapa-auth-expired')));
    await toggle.waitFor({ state: 'hidden' });
    testUser = '123';
    await page.reload();
    await waitView(true);
    assert.equal(territoryRequests.length, 6, 'session expiry clears browser storage');
    await page.addInitScript(() => {
      const now = Date.now;
      Date.now = () => now() + 61 * 60_000;
    });
    await page.reload();
    await waitView(true);
    assert.equal(territoryRequests.length, 7, 'the browser snapshot expires after one hour');
    await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
    await page.reload();
    await waitView(true);
    await switchTo(false);
    await switchTo(true);
    assert.equal(territoryRequests.length, 9, 'in-memory caching also works when IndexedDB is unavailable');
    assert.deepEqual(errors, []);
    console.log('PASS: one request per territory view, reload, focus, filters, refresh, session isolation, expiry and memory fallback.');
    return;
  }
  if (national) {
    if (await toggle.getAttribute('aria-checked') === 'true') await toggle.click();
    await page.waitForFunction(() => window.testMap?.getSource('territory-areas')?.serialize().data.features.length > 0);
    await page.evaluate(() => new Promise(resolve => window.testMap.once('idle', () => resolve())));
    const rendered = await page.evaluate(() => {
      const map = window.testMap;
      const codes = map.getSource('territory-areas').serialize().data.features.flatMap(f => f.properties.municipios);
      return { total: codes.length, distinct: new Set(codes).size,
        labels: new Set(map.queryRenderedFeatures({ layers: ['territory-label'] }).map(f => f.properties.nome_supervisao)).size };
    });
    assert.equal(rendered.total, 5570);
    assert.equal(rendered.distinct, 5570);
    const overview = panel.getByRole('region', { name: 'Visão geral' });
    await overview.getByText('5.570', { exact: true }).waitFor();
    await overview.evaluate(node => Promise.all(node.parentElement.getAnimations().map(animation => animation.finished)));
    await panel.screenshot({ path: 'tmp/territory-overview-panel.png' });
    await overview.screenshot({ path: 'tmp/territory-overview.png' });
    await overview.getByText('Como são calculados os totais?').click();
    await overview.getByText(/Os totais seguem os filtros/).waitFor();
    await overview.getByText('Como são calculados os totais?').click();
    await page.screenshot({ path: 'tmp/territory-brasil.png' });
    await page.evaluate(() => new Promise(resolve => {
      const m = window.testMap;
      m.jumpTo({ center: [-50.4, -22.2], zoom: 6.3 });
      m.once('idle', () => resolve());
    }));
    await page.screenshot({ path: 'tmp/territory-interior.png' });
    assert.ok(await page.evaluate(() => window.testMap.queryRenderedFeatures({ layers: ['territory-label'] }).length > 0));
    const control = panel.getByRole('group', { name: 'Colorir por' });
    for (const preview of [false, true]) {
      if (preview) {
        await panel.getByRole('button', { name: 'Prévia 2027', exact: true }).click();
        const seats = page.getByRole('button', { name: 'Mostrar sedes comerciais de 2027', exact: true });
        await page.waitForFunction(() => window.testMap.getSource('region-overlay-supervisores')?.serialize().data.features.length > 0);
        if (await seats.getAttribute('aria-pressed') === 'true') await seats.click();
        await page.waitForFunction(() => window.testMap.getSource('region-overlay-supervisores')?.serialize().data.features.length === 0);
      }
      const snapshot = preview ? nationalPreview : national;
      for (const [label, field, file] of [
        [preview ? 'Líder' : 'Comercial III', 'chaveCoordenacao', preview ? 'lider' : 'comercial-iii'],
        [preview ? 'Sênior' : 'Gestão', 'chaveGerenciaArea', preview ? 'senior' : 'gestao'],
      ]) {
        const owners = new Map(snapshot.items.map(item => [item.chaveSupervisao, item[field]]));
        const count = new Set(snapshot.areas.features.map(f => owners.get(f.id))).size;
        await control.getByRole('button', { name: label, exact: true }).click();
        await page.waitForFunction(expected => {
          const map = window.testMap;
          const groups = map.getSource('territory-groups')?.serialize().data.features;
          return groups?.length === expected && map.isSourceLoaded('territory-groups') && !map.isMoving()
            && map.getLayoutProperty('territory-line', 'visibility') === 'none'
            && map.getLayoutProperty('territory-group-line', 'visibility') === 'visible'
            && map.getSource('territory-labels').serialize().data.features.length === expected;
        }, count);
        const polygons = await page.evaluate(() => window.testMap.getSource('territory-groups').serialize().data.features.map(f => f.properties));
        const codes = polygons.flatMap(p => p.municipios);
        assert.equal(codes.length, 5570);
        assert.equal(new Set(codes).size, 5570);
        for (const p of polygons) assert.equal(new Set(p.managerKeys.map(key => owners.get(key))).size, 1);
        await page.evaluate(() => new Promise(resolve => {
          const m = window.testMap;
          m.fitBounds([[-74,-34],[-34,6]], { duration: 0, padding: { left: 445, top: 66, bottom: 45, right: 42 } });
          m.once('idle', () => resolve());
        }));
        await page.screenshot({ path: 'tmp/territory-' + file + '.png' });
        const trigger = page.locator('[data-map-view-controls]').getByRole('button', { name: /^Legenda/ });
        const legend = page.getByRole('dialog', { name: 'Legenda de cores' });
        const entries = legend.getByRole('listitem').getByRole('button');
        await trigger.click();
        await entries.first().click();
        await entries.nth(1).click({ modifiers: ['Shift'] });
        await page.keyboard.press('Escape');
        await panel.getByRole('button', { name: 'Camadas da mancha', exact: true }).click();
        await page.waitForFunction(() => {
          const m = window.testMap;
          const selected = m.getSource('territory-groups').serialize().data.features;
          const layers = m.getSource('territory-coverage')?.serialize().data.features;
          return selected.length === 2 && layers?.length > 0 && m.getLayoutProperty('territory-group-fill', 'visibility') === 'none'
            && selected.reduce((n,f) => n + f.properties.municipios.length, 0) === layers.reduce((n,f) => n + f.properties.count, 0);
        });
        await trigger.click();
        await legend.getByRole('button', { name: 'Mostrar todas' }).click();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-group-fill', 'visibility') === 'visible');
        console.log(label, count, 'grupos', codes.length, 'municípios');
      }
      await control.getByRole('button', { name: preview ? 'Comercial' : 'Comercial I', exact: true }).click();
      await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-group-fill', 'visibility') === 'none');
      const candidates = [...snapshot.areas.features].sort((a, b) => b.properties.labelArea - a.properties.labelArea);
      let area, layers;
      for (const candidate of candidates) {
        const result = await loadLayers(preview, [candidate.id]);
        if (result.features.length === 3) { area = candidate; layers = result; break; }
      }
      assert.ok(area);
      assert.equal(layers.features.reduce((n, f) => n + f.properties.count, 0), area.properties.municipios.length);
      await panel.getByRole('button', { name: 'Selecionar ' + area.properties.nome_supervisao + ' no mapa', exact: true }).click();
      await panel.getByRole('region', { name: 'Detalhes da seleção' }).waitFor();
      assert.equal(await panel.locator('article').count(), 0);
      assert.equal(await panel.getByRole('region', { name: 'Visão geral' }).count(), 0);
      await panel.getByRole('button', { name: 'Camadas da mancha', exact: true }).click();
      const card = page.getByRole('region', { name: 'Camadas da mancha' });
      const checkLayers = methods => page.waitForFunction(expected => {
        const map = window.testMap;
        return map.getSource('territory-coverage')?.serialize().data.features.map(f => f.properties.method).join(',') === expected
          && map.isSourceLoaded('territory-coverage') && !map.isMoving()
          && map.getLayoutProperty('territory-shared-fill', 'visibility') === 'none'
          && map.getPaintProperty('territory-fill', 'fill-opacity') === 0;
      }, methods);
      await checkLayers('active,history,neighbor');
      assert.equal(await card.getByText('Como funciona?').count(), 1);
      await page.screenshot({ path: 'tmp/territory-camadas' + (preview ? '-2027' : '') + '.png' });
      await card.getByText('Como funciona?').click();
      await card.getByText(/É uma estimativa/).waitFor();
      await card.getByText('Como funciona?').click();
      await card.getByRole('button', { name: 'Só ativas' }).click();
      await checkLayers('active');
      await page.screenshot({ path: 'tmp/territory-ativas' + (preview ? '-2027' : '') + '.png' });
      await card.getByRole('checkbox', { name: 'Histórico da carteira' }).check();
      await checkLayers('active,history');
      await card.getByRole('button', { name: 'Todas' }).click();
      await checkLayers('active,history,neighbor');
      await card.getByRole('button', { name: 'Fechar camadas da mancha' }).click();
      await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-coverage-fill', 'visibility') === 'none'
        && window.testMap.getLayoutProperty('territory-label', 'visibility') === 'visible');
      if (preview && process.argv.includes('--mobile')) {
        await page.setViewportSize({ width: 390, height: 850 });
        await panel.getByRole('button', { name: 'Camadas da mancha', exact: true }).click();
        await checkLayers('active,history,neighbor');
        assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
        assert.equal(await page.getByRole('button', { name: 'Reabrir Território de Atuação' }).isVisible(), false);
        await page.screenshot({ path: 'tmp/territory-camadas-mobile.png' });
        await card.getByRole('button', { name: 'Fechar camadas da mancha' }).click();
        await page.getByRole('button', { name: 'Reabrir Território de Atuação' }).click();
      }
      await panel.getByRole('button', { name: 'Desselecionar ' + area.properties.nome_supervisao + ' no mapa', exact: true }).click();
      await panel.getByRole('region', { name: 'Visão geral' }).waitFor();
      assert.equal(await panel.locator('article').count(), snapshot.items.length);
      console.log(area.properties.nome_supervisao, layers.features.map(f => f.properties));
    }
    assert.deepEqual(errors, []);
    console.log('Cobertura nacional', rendered);
    return;
  }
  if (process.argv[4] === 'legend-multiselect-only') {
    const control = panel.getByRole('group', { name: 'Colorir por' });
    const legend = page.getByRole('dialog', { name: 'Legenda de cores' });
    const trigger = page.locator('[data-map-view-controls]').getByRole('button', { name: /^Legenda/ });
    const rows = legend.getByRole('listitem').getByRole('button');
    const shift = { modifiers: ['Shift'] };
    const stores = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
    const waitStores = count => page.waitForFunction(n => {
      const map = window.testMap;
      return map.getSource('region-overlay-lojas')?.serialize().data.features.length === n
        && map.getSource('region-overlay-agencias')?.serialize().data.features.length === 0;
    }, count);
    const waitAreas = (keys, grouped) => page.waitForFunction(([keys, grouped]) => {
      const m = window.testMap;
      const areas = m?.getSource('territory-areas')?.serialize().data.features;
      const groups = m?.getSource('territory-groups')?.serialize().data.features;
      return areas?.map(f => f.properties.chave_supervisao).sort().join() === keys.join()
        && groups?.length === (grouped ? keys.length : 0);
    }, [keys, grouped]);
    for (const preview of [false, true]) {
      if (preview) await panel.getByRole('button', { name: 'Prévia 2027', exact: true }).click();
      const levels = preview ? ['Comercial', 'Líder', 'Sênior'] : ['Comercial I', 'Comercial III', 'Gestão'];
      for (const [index, label] of levels.entries()) {
        const grouped = index > 0;
        await control.getByRole('button', { name: label, exact: true }).click();
        await waitAreas([1,2,3], grouped);
        await trigger.click();
        await rows.first().click();
        await waitAreas([1], grouped);
        await rows.nth(2).click(shift);
        await waitAreas([1,3], grouped);
        assert.equal(await trigger.innerText(), 'Legenda · 2 regiões');
        assert.deepEqual(await rows.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-pressed'))), ['true','false','true']);
        const detail = panel.getByRole('region', { name: 'Detalhes da seleção' });
        await detail.getByText('2 regiões selecionadas').waitFor();
        assert.equal(await panel.locator('article').count(), 0);
        assert.equal(await panel.getByRole('region', { name: 'Visão geral' }).count(), 0);
        await rows.first().click(shift);
        await waitAreas([3], grouped);
        await rows.nth(1).click(shift);
        await waitAreas([2,3], grouped);
        await rows.first().click();
        await waitAreas([1], grouped);
        await rows.nth(1).click(shift);
        await waitAreas([1,2], grouped);
        await page.keyboard.press('Escape');
        await legend.waitFor({ state: 'hidden' });
        assert.equal(await toggle.getAttribute('aria-checked'), 'false');
        await stores.click();
        await waitStores(3);
        assert.equal(await toggle.getAttribute('aria-checked'), 'true');
        if (await stores.getAttribute('aria-expanded') === 'true') await page.keyboard.press('Escape');
        await trigger.click();
        await rows.first().click(shift);
        await waitAreas([2], grouped);
        await waitStores(2);
        await legend.getByRole('button', { name: 'Mostrar todas' }).click();
        await waitAreas([1,2,3], grouped);
        assert.equal(await panel.getByRole('checkbox', { checked: true }).count(), 3);
        await waitStores(3);
        await page.keyboard.press('Escape');
        await legend.waitFor({ state: 'hidden' });
        await stores.click();
        await waitStores(0);
        assert.equal(await toggle.getAttribute('aria-checked'), 'false');
        console.log('PASS: Shift + clique', label);
      }
    }
    assert.deepEqual(errors, []);
    return;
  }
  if (process.argv[4] === 'hierarchy-colors-only') {
    const colorControl = panel.getByRole('group', { name: 'Colorir por' });
    const chooseColor = name => colorControl.getByRole('button', { name, exact: true }).click();
    const waitColors = (count, seatCount) => page.waitForFunction(([count, seatCount]) => {
      const map = window.testMap;
      const areas = map?.getSource('territory-areas')?.serialize().data.features;
      const seats = map?.getSource('region-overlay-supervisores')?.serialize().data.features;
      if (areas?.length !== 3 || seats?.length !== seatCount || map.isMoving()) return false;
      const grouped = map.getSource('territory-groups')?.serialize().data.features;
      if (grouped?.length !== (count === 3 ? 0 : count)) return false;
      if (count < 3 && (map.getLayoutProperty('territory-group-fill', 'visibility') !== 'visible'
        || map.getLayoutProperty('territory-line', 'visibility') !== 'none'
        || grouped.some(f => f.geometry.coordinates.length !== 1))) return false;
      const colors = new Map(areas.map(f => [f.properties.chave_supervisao, f.properties.compare_color]));
      return new Set(colors.values()).size === count && (count === 3 || colors.get(1) === colors.get(2))
        && seats.every(f => f.properties.seat_color === colors.get(f.properties.chave_entidade));
    }, [count, seatCount]);
    const getColors = () => page.evaluate(() => window.testMap.getSource('territory-areas').serialize().data.features.map(f => f.properties.compare_color));
    const legend = page.getByRole('dialog', { name: 'Legenda de cores' });
    const legendButton = page.locator('[data-map-view-controls]').getByRole('button', { name: /^Legenda/ });
    await page.getByRole('button', { name: 'Mostrar Equipe Comercial', exact: true }).click();
    await page.keyboard.press('Escape');
    for (const preview of [false, true]) {
      if (preview) await panel.getByRole('button', { name: 'Prévia 2027', exact: true }).click();
      const seats = preview ? 3 : 2;
      await waitColors(3, seats);
      assert.deepEqual(await colorControl.getByRole('button').allTextContents(),
        preview ? ['Sênior', 'Líder', 'Comercial'] : ['Gestão', 'Comercial III', 'Comercial I']);
      const original = await getColors();
      await chooseColor(preview ? 'Líder' : 'Comercial III');
      await waitColors(2, seats);
      assert.equal(await legendButton.getAttribute('aria-expanded'), 'false');
      const height = (await panel.getByRole('region', { name: 'Cores dos territórios' }).boundingBox()).height;
      await legendButton.click();
      await legend.waitFor();
      assert.equal(await legend.getByRole('listitem').count(), 2);
      if (preview) {
        assert.deepEqual(await legend.getByText(/^Líder /).allTextContents(), ['Líder 1', 'Líder 2']);
      }
      assert.equal((await panel.getByRole('region', { name: 'Cores dos territórios' }).boundingBox()).height, height);
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Grupos no mapa');
      const region = legend.getByRole('listitem').first().getByRole('button');
      await region.click();
      await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.length === 2);
      assert.equal(await page.evaluate(() => window.testMap.getSource('territory-groups').serialize().data.features.length), 1);
      assert.equal(await region.getAttribute('aria-pressed'), 'true');
      if (preview) assert.equal(await legendButton.innerText(), 'Legenda · Líder 1');
      const other = legend.getByRole('listitem').nth(1).getByRole('button');
      await other.click({ modifiers: ['Shift'] });
      await waitColors(2, seats);
      await other.click({ modifiers: ['Shift'] });
      await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.length === 2);
      await region.click();
      await waitColors(2, seats);
      await region.click();
      await legend.getByRole('button', { name: 'Mostrar todas' }).click();
      await waitColors(2, seats);
      await page.keyboard.press('Escape');
      await legend.waitFor({ state: 'hidden' });
      await chooseColor(preview ? 'Sênior' : 'Gestão');
      await waitColors(1, seats);
      await legendButton.click();
      await legend.waitFor();
      assert.equal(await legend.getByRole('listitem').count(), 1);
      if (preview) assert.equal(await legend.getByText('Sênior 1', { exact: true }).count(), 1);
      await legendButton.click();
      await legend.waitFor({ state: 'hidden' });
      await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa' }).click();
      await waitColors(1, 1);
      await panel.getByRole('button', { name: 'Ocultar área de atuação' }).click();
      await page.waitForFunction(() => window.testMap.getFilter('territory-fill')?.[2] === 1 && window.testMap.getFilter('territory-line')?.[2] === 1 && window.testMap.getFilter('territory-focus-line')?.[2] === -1);
      assert.deepEqual(await page.evaluate(() => window.testMap.getSource('territory-groups').serialize().data.features[0].properties.managerKeys), [2, 3]);
      await waitColors(1, 1);
      await panel.getByRole('button', { name: 'Mostrar área de atuação' }).click();
      await page.waitForFunction(() => !window.testMap.getFilter('territory-fill') && !window.testMap.getFilter('territory-line') && window.testMap.getFilter('territory-focus-line')?.[2] === 1);
      await chooseColor(preview ? 'Comercial' : 'Comercial I');
      await waitColors(3, 1);
      assert.deepEqual(await getColors(), original);
      await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa' }).click();
    }
    assert.deepEqual(errors, []);
    console.log('PASS: both territory hierarchies, seat and polygon colors, legend, focus and reset.');
    return;
  }
  if (process.argv[4] === 'preview-2027-only') {
    const button = name => panel.getByRole('button', { name, exact: true });
    const checkView = async preview => {
      const views = panel.getByRole('group', { name: 'Visão da hierarquia' });
      assert.equal(await views.getByRole('button', { pressed: true }).innerText(), preview ? 'Prévia 2027' : 'Visão atual');
      assert.equal(await views.getByRole('button', { pressed: false }).innerText(), preview ? 'Visão atual' : 'Prévia 2027');
      assert.ok(await views.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
    };
    const select = async (control, name) => {
      await button(control).click();
      await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
      await page.keyboard.press('Escape');
    };
    const waitForAreas = keys => page.waitForFunction(expected => {
      const features = window.testMap?.getSource('territory-areas')?.serialize().data.features;
      return features?.map(f => f.properties.chave_supervisao).sort().join() === expected;
    }, keys.join());
    await checkView(false);
    const searchInput = panel.getByRole('textbox', { name: 'Buscar gerente' });
    await searchInput.fill('BARREIRAS');
    await button('Selecionar BARREIRAS-CENTRO no mapa').click();
    await panel.getByText('Voltar à lista', { exact: true }).click();
    assert.equal(await searchInput.inputValue(), 'BARREIRAS');
    assert.equal(await panel.locator('article').count(), 1);
    await searchInput.fill('');
    await select('Gerente de Gestão', 'NORDESTE 2');
    await waitForAreas([2]);
    await button('Visão atual').click();
    await checkView(false);
    await button('Prévia 2027').press('Enter');
    await waitForAreas([1,2,3]);
    await checkView(true);
    assert.equal(await button('Simular redistribuição').count(), 0);
    await select('Gerente Sênior', 'Sênior 1');
    await waitForAreas([1]);
    assert.equal(await button('Gerente Sênior').getAttribute('title'), 'Sênior 1');
    await button('Gerente Líder').click();
    assert.equal(await page.getByRole('menuitemcheckbox', { name: 'Líder 2' }).count(), 0);
    await page.getByRole('menuitemcheckbox', { name: 'Líder 1', exact: true }).click();
    await page.keyboard.press('Escape');
    assert.equal(await button('Gerente Líder').getAttribute('title'), 'Líder 1');
    await button('Selecionar BARREIRAS-CENTRO no mapa').click();
    await page.waitForFunction(() => {
      const seats = window.testMap.getSource('region-overlay-supervisores')?.serialize().data.features;
      return seats?.length === 1 && Number(seats[0].properties.chave_entidade) === 1 && !window.testMap.isMoving();
    });
    await page.screenshot({ path: 'tmp/territory-2027-desktop.png' });
    await page.setViewportSize({ width: 390, height: 850 });
    await checkView(true);
    await page.screenshot({ path: 'tmp/territory-2027-mobile.png' });
    await button('Prévia 2027').click();
    await checkView(true);
    await button('Visão atual').click();
    await waitForAreas([2]);
    await checkView(false);
    assert.equal(await button('Gerente de Gestão').innerText(), 'NORDESTE 2');
    await page.setViewportSize({ width: 320, height: 720 });
    await checkView(false);
    await button('Prévia 2027').click();
    await waitForAreas([1]);
    await checkView(true);
    assert.equal(await button('Gerente Líder').innerText(), 'Líder 1');
    assert.deepEqual(errors, []);
    console.log('PASS: territory 2027 filters, boundaries, commercial seats and restoration.');
    return;
  }
  if (process.argv[4] === 'manager-seat-displacement-only') {
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
    await dialog.getByText('2 selecionados', { exact: true }).waitFor();
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('End');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    let releaseRoutes; seatDirectionsGate = new Promise(resolve => { releaseRoutes = resolve; });
    const routeRequest = page.waitForRequest(request => request.url().includes('/directions/v5/mapbox/driving/'));
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await routeRequest;
    const changed = dialog.locator('.tm-seat-movement[data-seat-movement=changed]');
    await changed.first().waitFor();
    assert.match(await changed.first().innerText(), /Nova sede · Calculando…/);
    releaseRoutes(); seatDirectionsGate = Promise.resolve();
    const driving = dialog.locator('.tm-seat-movement[data-seat-movement=changed][data-distance-source=driving]');
    const fallback = dialog.locator('.tm-seat-movement[data-seat-movement=changed][data-distance-source=fallback]');
    await driving.first().waitFor(); await fallback.first().waitFor();
    assert.equal(await driving.first().innerText(), 'Nova sede · 123,5 km · de carro', 'distance comes from the mocked Mapbox driving response');
    const fallbackKm = await page.evaluate(async positions => {
      const { straightLineKm } = await import('/src/lib/territorySimulationCoordinates.ts');
      return straightLineKm(positions[0], positions[1]).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    }, [simulation.managers[1].seat, simulation.agencies[1].position]);
    assert.equal(await fallback.first().innerText(), `Nova sede · ${fallbackKm} km · linha reta`, 'only the failed route uses direct distance');
    assert.match(await fallback.first().innerText(), /linha reta/i);
    assert.equal(await changed.count(), await dialog.locator('.tm-movement-line + .tm-seat-movement[data-seat-movement=changed]').count(), 'the seat metric appears directly below received/ceded agencies');
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    const movementBox = await changed.first().boundingBox();
    const countsBox = await changed.first().locator('..').locator('.tm-movement-line').boundingBox();
    assert.ok(movementBox.y >= countsBox.y + countsBox.height, 'the distance is below the agency movement counts');
    await page.screenshot({ path: 'tmp/territory-management-seat-distance-desktop.png', animations: 'disabled' });
    await changed.first().locator('..').locator('..').screenshot({ path: 'tmp/territory-management-seat-distance-identity.png', animations: 'disabled' });
    await dialog.getByRole('button', { name: /^Focar gerência/ }).first().click();
    await page.getByRole('button', { name: 'Todas as gerências', exact: true }).click();
    await driving.first().waitFor(); await fallback.first().waitFor();
    const routeCalls = seatDirectionsCalls.length;
    assert.equal(routeCalls, 2, 'returning reuses successful and failed route caches');
    await showSimulationConfiguration(dialog);
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.locator('.tm-seat-movement[data-seat-movement=maintained]').first().waitFor();
    assert.equal(await changed.count(), 0);
    assert.equal(await dialog.locator('.tm-seat-movement[data-seat-movement=maintained]').count(), 2);
    assert.equal(seatDirectionsCalls.length, routeCalls, 'maintained seats request no routes');
    assert.deepEqual(errors, []);
    console.log('PASS: desktop seat displacement uses Mapbox driving km, falls back only on route failure, omits the descriptive caption, preserves cached navigation and skips maintained seats.');
    return;
  }
  if (process.argv[4] === 'current-hierarchy-colors-only') {
    await runCurrentHierarchyColors({ page, panel, fixture: executiveFixture, errors, simulationRequests: () => simulationRequests });
    return;
  }
  if (process.argv[4] === 'simulation-region-colors-only') {
    await page.waitForFunction(() => window.testMap?.getLayer('region-overlay-lojas-cir')
      && Array.isArray(window.testMap.getPaintProperty('region-overlay-lojas-cir', 'circle-color')));
    const businessPaint = () => page.evaluate(() => ({
      stores: window.testMap.getPaintProperty('region-overlay-lojas-cir', 'circle-color'),
      agencies: window.testMap.getPaintProperty('region-overlay-agencias-cir', 'circle-color'),
      storeRadius: window.testMap.getPaintProperty('region-overlay-lojas-cir', 'circle-radius'),
      agencyIcon: window.testMap.getLayoutProperty('region-overlay-agencias-badge', 'icon-image'),
    }));
    const originalPaint = await businessPaint();
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
    await dialog.getByText('12 selecionados', { exact: true }).waitFor();
    await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('End');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Organizar gerentes', exact: true }).click();
    const executive = dialog.getByRole('region', { name: 'Organização executiva das carteiras', exact: true });
    await executive.getByRole('button', { name: 'Gerar carteiras', exact: true }).click();
    await executive.locator('.executive-groups>article').nth(3).waitFor();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    for (const [label, count] of [['Atual', 2], ['Proposta', 4]]) {
      await controls.getByRole('button', { name: label, exact: true }).click();
      await page.waitForFunction(count => {
        const m = window.testMap, areas = m.getSource('territory-areas')?.serialize().data.features;
        const seats = m.getSource('territory-simulation')?.serialize().data.features.filter(feature => feature.geometry.type === 'Point');
        const groups = m.getSource('territory-groups')?.serialize().data.features;
        return groups?.length === count && areas?.length && seats?.length && new Set(areas.map(feature => feature.properties.compare_color)).size === count
          && seats.every(seat => areas.some(area => area.properties.chave_supervisao === seat.properties.chave_supervisao && area.properties.compare_color === seat.properties.color)
            && m.hasImage(seat.properties.seatIcon));
      }, count);
      const agencies = page.getByRole('button', { name: 'Mostrar agências no mapa', exact: true });
      if (await agencies.getAttribute('aria-pressed') === 'false') await agencies.click();
      await page.waitForFunction(() => window.testMap.getSource('region-overlay-lojas').serialize().data.features.length === 72
        && window.testMap.getSource('region-overlay-agencias').serialize().data.features.length === 24);
      assert.deepEqual(await businessPaint(), originalPaint, 'agency/store colors, shapes and sizes remain unchanged');
      for (const view of ['current', 'proposed']) {
        assert.equal(await page.evaluate(view => !!window.testMap.getLayer(`territory-simulation-${view}-halo`), view), false, 'agency comparison rings are removed');
      }
      await page.getByText('Carregando visual do mapa...', { exact: true }).waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !window.testMap.isMoving());
      await page.screenshot({ path: `tmp/territory-simulation-palette-${label === 'Atual' ? 'current' : 'proposed'}.png`, animations: 'disabled' });
      const selected = await page.evaluate(() => {
        const m = window.testMap, store = m.getSource('region-overlay-lojas').serialize().data.features.find(feature => String(feature.properties.chave_loja).endsWith('1'));
        const camera = { center: m.getCenter().toArray(), zoom: m.getZoom() };
        m.jumpTo({ center: store.geometry.coordinates, zoom: 16 });
        return { position: store.geometry.coordinates, camera };
      });
      await page.waitForFunction(position => {
        const m = window.testMap;
        return !m.isMoving() && m.getZoom() >= 15.9 && m.queryRenderedFeatures(m.project(position), { layers: ['region-overlay-lojas-cir'] }).length > 0;
      }, selected.position);
      const click = await page.evaluate(position => {
        const m = window.testMap, point = m.project(position);
        const box = m.getCanvas().getBoundingClientRect();
        return { x: box.left + point.x, y: box.top + point.y };
      }, selected.position);
      await page.mouse.click(click.x, click.y);
      await page.waitForFunction(() => window.testMap.getSource('selected-overlay-loja').serialize().data.features.length === 1);
      assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('selected-overlay-loja-halo', 'visibility')), 'visible', 'selected stores retain their original selection halo');
      await page.evaluate(camera => window.testMap.jumpTo(camera), selected.camera);
    }
    await controls.getByRole('button', { name: 'Comparar', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getSource('territory-groups').serialize().data.features.length === 2
      && window.testMap.getSource('territory-proposed-groups').serialize().data.features.length === 4);
    for (const view of ['current', 'proposed']) assert.equal(await page.evaluate(view => !!window.testMap.getLayer(`territory-simulation-${view}-halo`), view), false);
    assert.doesNotMatch(await controls.innerText(), /Contornos nas agências indicam mudança de responsável/);
    assert.deepEqual(await businessPaint(), originalPaint);
    assert.deepEqual(errors, []);
    console.log('PASS: desktop current/proposed portfolio palettes match areas and seat pins; agency/store colors and marker shapes retained; comparison rings and explanatory text removed, selection halo preserved.');
    return;
  }
  if (process.argv[4] === 'configuration-collapse-only') {
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
    const config = dialog.getByRole('complementary', { name: 'Configuração da simulação', exact: true });
    const show = dialog.getByRole('button', { name: 'Mostrar configurações da simulação', exact: true });
    const hide = dialog.getByRole('button', { name: 'Recolher configurações da simulação', exact: true });
    const run = dialog.getByRole('button', { name: 'Simular', exact: true });
    const radius = dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true });
    const results = dialog.getByRole('region', { name: 'Resultado da simulação', exact: true });
    await dialog.getByText('2 selecionados', { exact: true }).waitFor();
    await radius.fill('1500');
    await dialog.getByRole('button', { name: 'Trx. contábeis', exact: true }).click();
    const initialWidth = (await results.boundingBox()).width;
    await run.click();
    await config.waitFor({ state: 'hidden' });
    assert.equal(await show.getAttribute('aria-expanded'), 'false');
    assert.equal(await show.evaluate(element => element === document.activeElement), true, 'keyboard focus stays on a visible control');
    assert.ok((await results.boundingBox()).width >= initialWidth + 299, 'results take the former sidebar space');
    await dialog.getByRole('button', { name: 'Cancelar cálculo', exact: true }).click();
    await config.waitFor(); assert.equal(await radius.inputValue(), '1500');
    assert.equal(await page.evaluate(() => window.testSimulationWorkers[0].terminated), true);
    await radius.fill('-1');
    await page.evaluate(() => { window.testHoldSimulation = false; });
    await run.click();
    await dialog.getByRole('alert').waitFor(); await config.waitFor();
    assert.equal(await radius.inputValue(), '-1', 'failed calculations reopen the retained settings');
    await radius.fill('1500');
    await page.evaluate(() => { window.testHoldSimulation = true; });
    await run.click(); await config.waitFor({ state: 'hidden' });
    await show.click(); await config.waitFor();
    assert.equal(await radius.inputValue(), '1500');
    assert.equal(await dialog.getByRole('button', { name: 'Trx. contábeis', exact: true }).getAttribute('aria-pressed'), 'true');
    await hide.click();
    await page.evaluate(() => window.testSimulationWorkers.at(-1).resume());
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    await config.waitFor({ state: 'hidden' });
    const summary = await dialog.locator('.territory-simulation__summary').innerText();
    for (const width of process.argv[5] === 'desktop-only' ? [1440] : [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await config.waitFor({ state: 'hidden' });
      await page.waitForFunction(width => Math.abs(document.querySelector('.territory-simulation').getBoundingClientRect().width - (width - (width <= 700 ? 16 : 32))) < 1, width);
      assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `collapsed result fits ${width}px`);
      const bodyBox = await dialog.locator('.territory-simulation__body').boundingBox();
      const resultBox = await results.boundingBox();
      assert.ok(resultBox.width >= bodyBox.width - 2, `no sidebar gutter at ${width}px: result ${resultBox.width}, body ${bodyBox.width}`);
      await page.screenshot({ path: `tmp/territory-simulation-collapsed-${width}.png`, animations: 'disabled' });
      await show.focus(); await page.keyboard.press('Enter'); await config.waitFor();
      assert.equal(await hide.getAttribute('aria-expanded'), 'true');
      assert.equal(await radius.inputValue(), '1500');
      assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), summary);
      assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `expanded settings fit ${width}px`);
      await page.screenshot({ path: `tmp/territory-simulation-settings-${width}.png`, animations: 'disabled' });
      await hide.click();
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await dialog.getByRole('button', { name: 'Mapa', exact: true }).click();
    await dialog.locator('.territory-comparison-map').waitFor();
    await config.waitFor({ state: 'hidden' });
    await show.click(); await config.waitFor();
    assert.equal(await radius.inputValue(), '1500', 'settings can also be reopened from the map tab');
    await hide.click();
    await dialog.getByRole('button', { name: 'Resumo', exact: true }).click();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('region', { name: 'Visualização da redistribuição', exact: true }).getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
    await dialog.waitFor(); await config.waitFor({ state: 'hidden' });
    assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), summary, 'map round-trip preserves the result and collapsed settings');
    assert.equal(await page.evaluate(() => window.testSimulationWorkers.length), 3, 'toggling the sidebar never recalculates');
    assert.equal(simulationRequests, 1, 'toggling the sidebar never reloads the inputs');
    assert.deepEqual(errors, []);
    console.log(`PASS: immediate config collapse, full-width results, keyboard restore, preserved criteria/results, cancellation, error recovery and ${process.argv[5] === 'desktop-only' ? 'desktop 1440px' : '1440/800/390/320px'} layouts.`);
    return;
  }
  if (process.argv[4] === 'territory-palette-only') {
    await toggle.click();
    await page.waitForFunction(() => window.testMap?.getSource('territory-areas')?.serialize().data.features.length === 24
      && window.testMap?.getSource('region-overlay-supervisores')?.serialize().data.features.length === 24);
    const readColors = () => page.evaluate(() => {
      const m = window.testMap, areas = m.getSource('territory-areas').serialize().data.features;
      const seats = m.getSource('region-overlay-supervisores').serialize().data.features;
      return { colors: Object.fromEntries(areas.map(area => [area.properties.chave_supervisao, area.properties.compare_color])),
        matching: seats.every(seat => areas.find(area => area.properties.chave_supervisao === seat.properties.chave_entidade)?.properties.compare_color === seat.properties.seat_color),
        opacity: m.getPaintProperty('territory-fill', 'fill-opacity') };
    });
    const original = await readColors();
    assert.equal(original.matching, true); assert.equal(original.opacity, .38);
    assert.equal(await page.evaluate(() => window.testMap.getSource('territory-labels').serialize().data.features.length), 24);
    assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-label', 'text-allow-overlap')), false);
    assert.equal(new Set(Object.values(original.colors)).size, 20, 'use the entire expanded palette before repeating a color');
    await panel.getByRole('checkbox', { name: 'Exibir GERÊNCIA 1 no mapa', exact: true }).locator('..').click();
    await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.length === 23);
    const filtered = await readColors();
    for (const [key, color] of Object.entries(filtered.colors)) assert.equal(color, original.colors[key]);
    await panel.getByRole('button', { name: 'Selecionar todos', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.length === 24 && !window.testMap.isMoving());
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      if (width === 390) await panel.getByRole('button', { name: 'Minimizar território', exact: true }).click();
      await page.getByText('Carregando visual do mapa...', { exact: true }).waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !window.testMap.isMoving()
        && window.testMap.queryRenderedFeatures({ layers: ['region-overlay-supervisores-cir'] }).length === 24);
      await page.screenshot({ path: `tmp/territory-palette-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: 'Reabrir Território de Atuação' }).click();
    await toggle.click();
    await page.waitForFunction(() => !window.testMap.isMoving()
      && !window.testMap.getSource('region-overlay-supervisores').serialize().data.features.length);
    const region = 'São José do Rio Preto';
    const center = await page.evaluate(name => {
      const map = window.testMap;
      return map.getSource('territory-labels').serialize().data.features.find(f => f.properties.nome_supervisao === name).geometry.coordinates;
    }, region);
    const zoomTo = zoom => page.evaluate(({ center, zoom }) => new Promise(resolve => {
      const m = window.testMap;
      m.jumpTo({ center, zoom });
      m.once('idle', () => resolve());
    }), { center, zoom });
    await zoomTo(4);
    const crowded = await page.evaluate(() => {
      const m = window.testMap;
      const shown = new Set(m.queryRenderedFeatures({ layers: ['territory-label'] }).map(f => f.properties.nome_supervisao));
      const hidden = m.getSource('territory-labels').serialize().data.features.find(f => !shown.has(f.properties.nome_supervisao));
      const p = m.project(hidden.geometry.coordinates), bounds = m.getCanvas().getBoundingClientRect();
      return { count: shown.size, name: hidden.properties.nome_supervisao, point: [bounds.left + p.x, bounds.top + p.y] };
    });
    assert.ok(crowded.count > 0, 'small regions can display names without zooming in');
    await page.mouse.move(...crowded.point);
    const hint = page.locator('.territory-name-hint');
    assert.equal(await hint.innerText(), crowded.name);
    await zoomTo(8);
    await hint.waitFor({ state: 'hidden' });
    await page.waitForFunction(name => window.testMap.queryRenderedFeatures({ layers: ['territory-label'] })
      .some(f => f.properties.nome_supervisao === name), region);
    assert.deepEqual(errors, []);
    console.log('PASS: 24 territory colors, matching seats, stable selection, full region names on hover and zoom.');
    return;
  }
  if (process.argv[4] === 'seat-move-limit-only') {
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
    await dialog.getByText('2 selecionados', { exact: true }).waitFor();
    const relocate = dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true });
    const limit = dialog.getByRole('textbox', { name: 'Distância máxima da troca (km)', exact: true });
    assert.equal(await limit.count(), 0);
    await relocate.click(); assert.equal(await limit.inputValue(), '');
    await limit.fill('-1'); await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'distância máxima de troca de sede' }).waitFor();
    await limit.fill('0'); await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    const downloadEvent = page.waitForEvent('download'); await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    await (await downloadEvent).saveAs('tmp/territory-seat-limit.xlsx');
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook(); await workbook.xlsx.readFile('tmp/territory-seat-limit.xlsx');
    const summary = workbook.getWorksheet('Resumo'), indicators = new Map(summary.getRows(2, summary.rowCount - 1).map(row => [row.getCell(1).value, row.getCell(3).value]));
    assert.equal(indicators.get('Distância máxima da troca de sede (km · linha reta)'), 0);
    assert.equal(indicators.get('Sedes alteradas'), 0); assert.equal(seatDirectionsCalls.length, 0);
    await showSimulationConfiguration(dialog);
    await limit.fill('12,5'); await dialog.getByRole('button', { name: 'Como a redistribuição é calculada', exact: true }).click();
    const help = page.getByRole('dialog', { name: 'Como funciona a redistribuição', exact: true });
    await help.getByText('Troca de sede: até 12,5 km em linha reta da sede atual.', { exact: true }).waitFor();
    await help.getByRole('button', { name: 'Voltar ao simulador', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    await page.screenshot({ path: 'tmp/territory-seat-limit-desktop.png', animations: 'disabled' });
    await showSimulationConfiguration(dialog);
    await relocate.click(); assert.equal(await limit.count(), 0);
    await relocate.click(); assert.equal(await limit.inputValue(), '12,5'); await limit.fill('');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    assert.equal(seatDirectionsCalls.length, 0, 'blank and bounded calculations use no Directions requests');
    assert.deepEqual(errors, []);
    console.log('PASS: desktop optional seat move limit, negative validation, zero keeps locations, decimal input/help, Excel parameter, retained input on toggle, blank compatibility and no Directions requests.');
    return;
  }
  if (executiveFixture) { await runExecutiveFlow({ page, panel, errors, fixture: executiveFixture, simulationRequests: () => simulationRequests }); return; }
  const agencyToggle = page.getByRole('button', { name: 'Mostrar agências no mapa', exact: true });
  const waitCounts = async (stores, agencies) => {
    await page.waitForFunction(stores => (window.testMap?.getSource('region-overlay-lojas')?.serialize().data.features.length ?? -1) === stores, stores);
    // Flows that inspect agencies explicitly opt in after changing the focused/bulk scope.
    if (agencies > 0 && await agencyToggle.getAttribute('aria-pressed') === 'false') {
      // Changing a filter keeps agencies off; do not dismiss its open menu to opt in.
      if (await page.getByRole('menuitemcheckbox').count()) agencies = 0;
      else await agencyToggle.click();
    }
    return page.waitForFunction(({ stores, agencies }) => {
    const m = window.testMap;
    const count = (id) => m?.getSource(id)?.serialize().data.features.length ?? -1;
    return count('region-overlay-lojas') === stores && count('region-overlay-agencias') === agencies;
    }, { stores, agencies });
  };
  await waitCounts(0, 0);
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  if (process.argv[4] === 'points-sync-only') {
    const stores = page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true });
    const check = async (storeCount, agencyCount) => {
      await page.waitForFunction(([s, a]) => {
        const count = id => window.testMap.getSource('region-overlay-' + id)?.serialize().data.features.length;
        return count('lojas') === s && count('agencias') === a;
      }, [storeCount, agencyCount]);
      assert.equal(await toggle.isChecked(), !!(storeCount || agencyCount));
      assert.equal(await stores.getAttribute('aria-pressed'), String(!!storeCount));
      assert.equal(await agencyToggle.getAttribute('aria-pressed'), String(!!agencyCount));
    };
    for (const preview of [false, true]) {
      if (preview) {
        await panel.getByRole('button', { name: 'Prévia 2027', exact: true }).click();
        await panel.getByRole('button', { name: 'Gerente Sênior', exact: true }).waitFor();
        await toggle.waitFor();
      }
      await toggle.click(); await check(3, 2);
      await agencyToggle.click(); await check(3, 0);
      await toggle.click(); await check(0, 0);
      await agencyToggle.click(); await check(0, 2);
      await toggle.click(); await check(0, 0);
      await stores.click(); await check(3, 0);
      await page.keyboard.press('Escape');
      await agencyToggle.click(); await check(3, 2);
      await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa' }).click();
      await check(2, 1);
      await stores.hover();
      const menu = page.getByRole('group', { name: 'Tipos de lojas' });
      await menu.getByRole('button', { name: 'Configurar exibição de lojas' }).click();
      await menu.getByRole('radio', { name: 'Todas as lojas (geral)' }).check();
      await check(4, 1);
      await menu.getByRole('radio', { name: 'Somente lojas ativas' }).check();
      await check(2, 1);
      await page.keyboard.press('Escape');
      await toggle.click(); await check(0, 0);
      await toggle.click(); await check(2, 1);
      await panel.getByText('Voltar à lista', { exact: true }).click();
      await check(3, 2);
      await toggle.click(); await check(0, 0);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: switch and individual store/agency markers in both views, in and out of focus.');
    return;
  }
  if (process.argv[4] === 'agency-routes-only') {
    failSeatDirections = false;
    await agencyToggle.click();
    await page.mouse.move(900, 400);
    await waitCounts(0, 2);
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    const clickMarker = async (coordinates, layer, shift = false) => {
      await page.evaluate(center => window.testMap.jumpTo({ center, zoom: 11 }), coordinates);
      await page.waitForFunction(({ coordinates, layer }) => {
        const map = window.testMap;
        return !map.isMoving() && map.queryRenderedFeatures(map.project(coordinates), { layers: [layer] }).length > 0;
      }, { coordinates, layer });
      const pos = await page.evaluate(coordinates => {
        const map = window.testMap, p = map.project(coordinates), rect = map.getCanvas().getBoundingClientRect();
        return [rect.x + p.x, rect.y + p.y];
      }, coordinates);
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.click(...pos);
      if (shift) await page.keyboard.up('Shift');
    };
    const [first, second] = geography.agencyPoints.features.map(f => f.geometry.coordinates);
    const shop = geography.storePoints.features[0].geometry.coordinates;
    await clickMarker(first, 'region-overlay-agencias-cir');
    await waitCounts(2, 2);
    await clickMarker(second, 'region-overlay-agencias-cir', true);
    await page.getByText(/De carro ·/).waitFor();
    assert.deepEqual(seatDirectionsCalls, [[first, second]]);
    await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
    await waitCounts(2, 1);
    await clickMarker(shop, 'region-overlay-lojas-cir');
    await page.getByRole('button', { name: 'Trajeto até a agência de relacionamento' }).waitFor();
    await clickMarker(first, 'region-overlay-agencias-cir', true);
    await page.getByText(/De carro ·/).waitFor();
    assert.deepEqual(seatDirectionsCalls[1], [shop, first]);
    await page.waitForFunction(() => {
      const map = window.testMap;
      return !map.isMoving() && map.getSource('visit-route')?.serialize().data.features.length === 1
        && ['visit-route-line', 'region-overlay-lojas-cir', 'region-overlay-agencias-cir'].every(id =>
          map.queryRenderedFeatures({ layers: [id] }).length > 0);
    });
    await page.getByText('Carregando visual do mapa...').waitFor({ state: 'hidden', timeout: 60000 });
    await page.screenshot({ path: 'tmp/territory-agency-routes.png', animations: 'disabled' });
    await agencyToggle.click();
    await waitCounts(2, 0);
    assert.deepEqual(errors, []);
    console.log('PASS: AG independente, seleção, foco e trajetos entre marcadores do território.');
    return;
  }
  const radius = panel.getByRole('region', { name: 'Raio de atuação de BARREIRAS-CENTRO', exact: true });
  assert.match(await radius.innerText(), /Média\s+276,6 km\s+Máxima\s+1\.279,1 km\s+Mínima\s+0,2 km/);
  assert.match(await radius.innerText(), /2 de 3 lojas ativas no cálculo/);
  const missing = panel.getByRole('region', { name: 'Raio de atuação de SEM COORDENADAS', exact: true });
  assert.equal(await missing.locator('dd').allTextContents().then(values => values.join('')), '———');
  if (process.argv[4] === 'commercial-team-toggle-only') {
    const teamToggle = page.getByRole('button', { name: 'Mostrar Equipe Comercial', exact: true });
    const waitSeats = count => page.waitForFunction(count =>
      window.testMap?.getSource('region-overlay-supervisores')?.serialize().data.features.length === count, count);
    await waitSeats(0);
    await teamToggle.click(); await waitSeats(2);
    assert.equal(await teamToggle.getAttribute('aria-pressed'), 'true');
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    await waitCounts(0, 0);
    const levels = page.getByRole('group', { name: 'Níveis da equipe comercial', exact: true }).getByRole('checkbox');
    await levels.nth(1).click(); await waitSeats(3);
    await levels.nth(0).click(); await waitSeats(1);
    await teamToggle.click(); await waitSeats(0);
    assert.equal(await teamToggle.getAttribute('aria-pressed'), 'false');
    await teamToggle.click(); await waitSeats(1);
    await levels.nth(0).click(); await waitSeats(3);
    await page.keyboard.press('Escape');
    await panel.getByRole('checkbox', { name: 'Exibir BALSAS - MA no mapa', exact: true }).locator('..').click();
    await waitSeats(2);
    await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
    await waitSeats(2);
    await teamToggle.click(); await waitSeats(0);
    await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
    await toggle.click(); await waitSeats(0);
    await teamToggle.click(); await waitSeats(2);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.testMap.isMoving()
      && window.testMap.queryRenderedFeatures({ layers: ['region-overlay-supervisores-cir'] }).length > 0);
    await page.screenshot({ path: 'tmp/territory-team-toggle-fixed.png', animations: 'disabled' });
    assert.deepEqual(errors, []);
    console.log('PASS: territory team toggle shows/hides seats independently of stores/agencies, respects levels, checked territories and focus, and renders the markers.');
    return;
  }
  await toggle.click(); await waitCounts(3, 2);
  if (process.argv[4] === 'commercial-seats-only') {
    failSeatDirections = false;
    const waitSeats = keys => page.waitForFunction(keys => {
      const features = window.testMap?.getSource('region-overlay-supervisores')?.serialize().data.features;
      return features && JSON.stringify(features.map(feature => feature.properties.chave_entidade).sort()) === JSON.stringify(keys);
    }, keys);
    await waitSeats([]);
    await page.getByRole('button', { name: 'Mostrar Equipe Comercial', exact: true }).click();
    await page.keyboard.press('Escape');
    await waitSeats([1, 2]);
    await page.waitForFunction(() => window.testMap?.getSource('territory-areas')?.serialize().data.features.length === 3);
    const checkColors = () => page.evaluate(() => {
      const m = window.testMap, seats = m.getSource('region-overlay-supervisores').serialize().data.features;
      const areas = m.getSource('territory-areas').serialize().data.features;
      return seats.every(seat => seat.properties.kind === 'supervisor' && seat.properties.commercial_level === 'supervisor'
        && seat.properties.seat_color === areas.find(area => area.properties.chave_supervisao === seat.properties.chave_entidade)?.properties.compare_color);
    });
    assert.equal(await checkColors(), true);
    assert.equal(await page.evaluate(() => window.testMap.getLayer('region-overlay-supervisores-cir').type), 'circle');
    await panel.getByRole('checkbox', { name: 'Exibir BALSAS - MA no mapa', exact: true }).locator('..').click();
    await waitSeats([1]);
    await panel.getByRole('button', { name: 'Selecionar todos', exact: true }).click(); await waitSeats([1, 2]);
    await page.waitForFunction(() => !window.testMap.isMoving()
      && window.testMap.queryRenderedFeatures({ layers: ['region-overlay-supervisores-cir'] }).some(feature => feature.properties.chave_entidade === 1));
    const clickMap = async (seat) => {
      const position = await page.evaluate(seat => {
        const m = window.testMap, rect = m.getCanvas().getBoundingClientRect();
        const feature = m.getSource('region-overlay-supervisores').serialize().data.features.find(f => f.properties.chave_entidade === 1);
        const point = m.project(seat ? feature.geometry.coordinates : [-48.25, -23.65]);
        return [rect.x + point.x, rect.y + point.y];
      }, seat);
      await page.mouse.click(...position);
    };
    const card = page.getByRole('region', { name: /^Detalhes de BARREIRAS-CENTRO/ });
    const disclosure = card.getByText('Hierarquia e contato', { exact: true });
    await toggle.click(); await waitSeats([1, 2]);
    assert.equal(await checkColors(), true);
    await page.getByRole('button', { name: 'Mostrar Equipe Comercial', exact: true }).click();
    await waitSeats([]);
    await page.getByRole('button', { name: 'Mostrar Equipe Comercial', exact: true }).click();
    await waitSeats([1, 2]);
    await page.waitForFunction(() => !window.testMap.isMoving() &&
      window.testMap.queryRenderedFeatures({ layers: ['region-overlay-supervisores-cir'] }).length > 0);
    await clickMap(true);
    await disclosure.waitFor();
    await card.getByText('3', { exact: true }).waitFor();
    const activeStores = card.getByTitle('Tradicional + Ilhas · novembro de 2026');
    await activeStores.getByText('2', { exact: true }).waitFor();
    await activeStores.getByText('Lojas ativas', { exact: true }).waitFor();
    await card.getByText('Gerente 1', { exact: true }).waitFor();
    await card.getByText('G1', { exact: true }).waitFor();
    const contacts = ['gerente1@example.test', '(92) 0000-0001', 'Rua Exemplo, 101 - Jardim Modelo, Manaus/AM - CEP 69000-001',
      'Admissão', '23/04/2015', 'Início no departamento', '01/08/2022',
      'Coordenação Teste', 'Coordenador Teste'];
    for (const label of contacts) assert.equal(await card.getByText(label, { exact: true }).isVisible(), false);
    await card.screenshot({ path: 'tmp/manager-compact.png' });
    await card.getByRole('button', { name: 'Ocultar área de atuação' }).click();
    await page.waitForFunction(() => ['territory-fill', 'territory-line'].every(id => window.testMap.getFilter(id)?.[2] === 1));
    await waitSeats([1, 2]);
    await card.getByRole('button', { name: 'Mostrar área de atuação' }).click();
    await page.waitForFunction(() => ['territory-fill', 'territory-line'].every(id => !window.testMap.getFilter(id)));
    await disclosure.click();
    for (const label of contacts) await card.getByText(label, { exact: true }).waitFor();
    await card.screenshot({ path: 'tmp/manager-expanded.png' });
    await disclosure.press('Enter');
    await card.getByText('gerente1@example.test').waitFor({ state: 'hidden' });
    await waitCounts(0, 0);
    await waitSeats([1, 2]);
    const shiftClick = async coordinates => {
      await page.waitForFunction(() => !window.testMap.isMoving());
      const hit = await page.evaluate(coords => {
        const map = window.testMap, rect = map.getCanvas().getBoundingClientRect();
        const p = map.project(coords).round();
        return { x: rect.x + p.x, y: rect.y + p.y, destination: map.unproject(p).toArray() };
      }, coordinates);
      await page.keyboard.down('Shift');
      await page.mouse.click(hit.x, hit.y);
      await page.keyboard.up('Shift');
      return hit.destination;
    };
    const seatCoordinates = await page.evaluate(() => window.testMap.getSource('region-overlay-supervisores').serialize().data.features.map(f => f.geometry.coordinates));
    await shiftClick(seatCoordinates[1]);
    await card.getByText('Gerente 2', { exact: true }).waitFor();
    assert.deepEqual(seatDirectionsCalls, [seatCoordinates]);
    const destination = await shiftClick([-48.25, -23.65]);
    await card.getByText('Ponto no mapa', { exact: true }).waitFor();
    assert.equal(seatDirectionsCalls.length, 2);
    assert.deepEqual(seatDirectionsCalls[1], [seatCoordinates[0], destination]);
    await waitSeats([1, 2]);
    await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).waitFor();
    await card.getByRole('button', { name: 'Fechar detalhes do responsável comercial' }).click();
    await toggle.click();
    await waitSeats([1, 2]);
    await page.waitForFunction(() => !window.testMap.isMoving());
    await clickMap(false);
    await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa', exact: true }).waitFor();
    await waitSeats([1]);
    await page.waitForFunction(() => !window.testMap.isMoving());
    supervisorContact = { mobilePhone: null, employeeAddress: null };
    await clickMap(true);
    await disclosure.waitFor();
    assert.equal(await card.getByText('gerente1@example.test').isVisible(), false);
    await disclosure.click();
    await card.getByText('gerente1@example.test', { exact: true }).waitFor();
    for (const field of ['Celular', 'Endereço']) {
      await card.getByTitle(field, { exact: true }).getByText('-', { exact: true }).waitFor();
    }
    await disclosure.click();
    await shiftClick(geography.storePoints.features[0].geometry.coordinates);
    await card.getByText(/De carro ·/).waitFor();
    assert.deepEqual(seatDirectionsCalls[2], [seatCoordinates[0], geography.storePoints.features[0].geometry.coordinates]);
    await page.evaluate(() => window.testMap.jumpTo({ center: [-48.5, -24.3], zoom: 9 }));
    const outside = await shiftClick([-48.5, -24.3]);
    await card.getByText('Ponto no mapa', { exact: true }).waitFor();
    assert.ok(outside[1] < -24);
    assert.deepEqual(seatDirectionsCalls[3], [seatCoordinates[0], outside]);
    assert.equal(seatDirectionsCalls.length, 4);
    await card.getByRole('button', { name: 'Ponto no mapa' }).click();
    await page.getByRole('dialog', { name: 'Editar destino' }).getByText('Gerente 1', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Editar destino' }).waitFor({ state: 'hidden' });
    assert.equal(seatDirectionsCalls.length, 4);
    await disclosure.waitFor();
    await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa', exact: true }).waitFor();
    await waitSeats([1]);
    await page.screenshot({ path: 'tmp/territory-seat-selected.png', animations: 'disabled' });
    await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa', exact: true }).click(); await waitSeats([1, 2]);
    await page.screenshot({ path: 'tmp/territory-commercial-seats.png', animations: 'disabled' });
    await panel.getByRole('button', { name: 'Limpar', exact: true }).click(); await waitSeats([]);
    assert.deepEqual(errors, []);
    console.log('PASS: commercial seats follow selection/focus independently of store and agency markers.');
    return;
  }
  assert.equal(await agencyToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  assert.equal(detailRequests.filter(url => url.searchParams.has('chaveSupervisao')).length, 0, 'bulk mode needs no per-manager detail requests');
  await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
  await waitCounts(2, 1);
  await toggle.click(); await waitCounts(0, 0);
  await panel.getByRole('button', { name: 'Desselecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
  await waitCounts(0, 0);
  await toggle.focus(); await page.keyboard.press('Space'); await waitCounts(3, 2);
  await panel.getByRole('checkbox', { name: 'Exibir BALSAS - MA no mapa', exact: true }).locator('..').click(); await waitCounts(2, 1);
  await panel.getByRole('button', { name: 'Limpar', exact: true }).click(); await waitCounts(0, 0);
  await panel.getByRole('button', { name: 'Selecionar todos', exact: true }).click(); await waitCounts(3, 2);
  await panel.getByRole('textbox', { name: 'Buscar gerente', exact: true }).fill('BALSAS');
  assert.equal(await panel.locator('article').count(), 1);
  await waitCounts(3, 2);
  await panel.getByRole('textbox', { name: 'Buscar gerente', exact: true }).fill('');
  await panel.getByRole('combobox', { name: 'Ordenar gerentes', exact: true }).click();
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Mais lojas', 'Mais municípios', 'Mais agências', 'Nome A–Z', 'Maior média (km)', 'Maior máxima (km)', 'Menor mínima (km)']);
  await page.getByRole('option', { name: 'Maior média (km)', exact: true }).click();
  assert.match(await panel.locator('article').first().innerText(), /BARREIRAS-CENTRO/);
  for (const label of ['Maior máxima (km)', 'Menor mínima (km)']) {
    await panel.getByRole('combobox', { name: 'Ordenar gerentes', exact: true }).click();
    await page.getByRole('option', { name: label, exact: true }).click();
    assert.deepEqual(await panel.locator('article > div:first-child button').allTextContents(), [
      'BARREIRAS-CENTROLeomiro Prachedes de Macedo', 'BALSAS - MAJamerson de Sousa Figueira', 'SEM COORDENADASGerente sem coordenadas',
    ], `${label} sorts valid distances correctly and keeps missing distances last`);
    await waitCounts(3, 2);
  }
  await panel.getByRole('combobox', { name: 'Ordenar gerentes', exact: true }).click();
  await page.screenshot({ path: 'tmp/territory-comparison-sorting.png' });
  await page.getByRole('option', { name: 'Maior média (km)', exact: true }).click();
  const management = panel.getByRole('button', { name: 'Gerente de Gestão', exact: true });
  const commercial = panel.getByRole('button', { name: 'Gerente Comercial III', exact: true });
  const waitKeys = keys => page.waitForFunction(keys => {
    const actual = window.testMap?.getSource('territory-areas')?.serialize().data.features.map(feature => feature.properties.chave_supervisao).sort();
    return actual && JSON.stringify(actual) === JSON.stringify(keys);
  }, keys);
  await management.click();
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
  await waitKeys([1, 2]); await waitCounts(3, 2);
  assert.equal(await management.innerText(), '2 regiões');
  assert.equal(await panel.locator('article').count(), 2);
  assert.deepEqual(await panel.getByRole('region', { name: 'Visão geral', exact: true }).locator('dd').allTextContents(), ['4', '2', '2', '2']);
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).getAttribute('aria-checked'), 'true');
  await page.screenshot({ path: 'tmp/territory-multiple-regions-1440.png' });
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click();
  await waitKeys([2]); await waitCounts(2, 1);
  assert.equal(await panel.locator('article').count(), 1);
  assert.equal(await management.innerText(), 'NORDESTE 2');
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  assert.equal(await management.innerText(), 'Todos');
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
  await page.keyboard.press('Escape');
  await commercial.click();
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL SUL', exact: true }).count(), 0);
  await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL NORDESTE 1', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL NORDESTE 2', exact: true }).click();
  await waitKeys([1, 2]); await waitCounts(3, 2);
  assert.equal(await commercial.innerText(), '2 coordenações');
  await page.getByRole('menuitemcheckbox', { name: 'COMERCIAL NORDESTE 1', exact: true }).click();
  await waitKeys([2]); await waitCounts(2, 1);
  assert.match(await panel.locator('article').innerText(), /BALSAS - MA/);
  await page.keyboard.press('Escape');
  await management.click();
  await page.getByRole('menuitemcheckbox', { name: 'SUL', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  assert.equal(await commercial.innerText(), 'Todos', 'changing regions resets the dependent coordination selection');
  await page.getByRole('menu', { name: 'Gerente de Gestão', exact: true }).getByRole('menuitemcheckbox', { name: 'Todos', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.equal(await management.innerText(), 'Todos');
  for (const width of layoutWidths) {
    await page.setViewportSize({ width, height: 1000 });
    await toggle.scrollIntoViewIfNeeded();
    assert.equal(await panel.evaluate(el => [...el.querySelectorAll('article, section, dl')].every(node => node.scrollWidth <= node.clientWidth + 1)), true, `no content overflow at ${width}px`);
    await page.screenshot({ path: `tmp/territory-points-${width}.png` });
    await panel.getByRole('group', { name: 'Opções de comparação', exact: true }).screenshot({ path: `tmp/territory-comparison-options-${width}.png` });
    await panel.locator('article').first().screenshot({ path: `tmp/territory-radius-card-${width}.png` });
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).screenshot({ path: `tmp/territory-redistribution-button-${width}.png` });
    if (width <= 390) {
      await management.scrollIntoViewIfNeeded();
      await management.focus(); await page.keyboard.press('Enter');
      await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).focus();
      await page.keyboard.press('Space');
      await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 2', exact: true }).click();
      await waitKeys([1, 2]); await waitCounts(3, 2);
      assert.equal(await management.innerText(), '2 regiões');
      const menu = await page.getByRole('menu', { name: 'Gerente de Gestão', exact: true }).boundingBox();
      assert.ok(menu.x >= 0 && menu.x + menu.width <= width, `multi-select stays inside ${width}px viewport`);
      await page.screenshot({ path: `tmp/territory-multiple-regions-${width}.png` });
      await page.getByRole('menuitemcheckbox', { name: 'Todos', exact: true }).click();
      await page.keyboard.press('Escape'); await waitKeys([1, 2, 3]);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  let finishLoading;
  simulationGate = new Promise(resolve => { finishLoading = resolve; });
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Simular redistribuição de carteira', exact: true });
  await dialog.getByRole('heading', { name: 'Carregando lojas e produção…', exact: true }).waitFor();
  assert.equal(await dialog.getByText('Configure os critérios e clique em Simular', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Simular', exact: true }).count(), 0);
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion });
    const spin = await dialog.locator('.territory-simulation__loading-icon .territory-simulation__spinner').evaluate(element => new Promise(resolve => {
      const first = getComputedStyle(element).transform;
      let frames = 0;
      const sample = () => {
        if (++frames < 8) { requestAnimationFrame(sample); return; }
        const style = getComputedStyle(element);
        resolve({ first, last: style.transform, name: style.animationName, state: style.animationPlayState });
      };
      requestAnimationFrame(sample);
    }));
    assert.equal(spin.name, 'territory-simulation-spin');
    assert.equal(spin.state, 'running');
    assert.notEqual(spin.first, spin.last, `loading spinner advances with ${reducedMotion}`);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const width of layoutWidths) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, `loading fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-simulation-loading-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  finishLoading();
  await dialog.getByText(process.argv[4] === 'calculation-progress-only' ? '3 selecionados' : '2 selecionados', { exact: true }).waitFor();
  if (process.argv[4] === 'calculation-progress-only') {
    await dialog.getByRole('button', { name: 'Todos', exact: true }).click();
    await dialog.getByRole('switch', { name: 'Permitir redução de gerências', exact: true }).click();
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('spinbutton', { name: 'Máximo de gerentes na proposta', exact: true }).fill('6');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    const status = dialog.getByRole('status', { name: 'Progresso do cálculo da simulação', exact: true });
    await status.waitFor();
    await status.getByText('46 gerentes atuais · alvo de 6', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Cancelar cálculo', exact: true }).click();
    assert.equal(await status.count(), 0);
    assert.equal(await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).count(), 0);
    assert.deepEqual(await page.evaluate(() => window.testSimulationWorkers.map(session => [session.completed, session.terminated])), [[false, true]]);
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await page.waitForFunction(() => window.testSimulationWorkers[1]?.progress.some(event => event.phase === 'reducing' && event.currentManagers < 46));
    await page.waitForFunction(() => /Tempo decorrido: [1-9]\d*s/.test(document.querySelector('[aria-label="Progresso do cálculo da simulação"]')?.textContent ?? ''));
    await page.screenshot({ path: 'tmp/territory-calculation-progress-desktop.png', animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor({ timeout: 60_000 });
    assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /46 → 6/);
    assert.equal(await status.count(), 0);
    const session = await page.evaluate(() => window.testSimulationWorkers[1]);
    assert.equal(session.completed, true); assert.equal(session.terminated, true);
    const counts = session.progress.filter(event => event.phase === 'reducing').map(event => event.currentManagers);
    assert.equal(counts[0], 46); assert.equal(counts.at(-1), 6);
    assert.equal(session.progress.at(-1).phase, 'preview');
    assert.ok(counts.every((value, index) => !index || value <= counts[index - 1]));
    assert.deepEqual(errors, []);
    console.log('PASS: desktop real-worker reduction 46→6, intermediate progress, responsive timer, cancellation, restart and final preview/result protocol.');
    return;
  }
  if (process.argv[4] === 'states-only') {
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('End');
    }
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    const summary = dialog.getByRole('region', { name: 'Comparação das principais métricas', exact: true });
    await summary.waitFor();
    assert.deepEqual(await summary.getByRole('rowheader', { name: 'Estados com sede', exact: true }).locator('..').getByRole('cell').allTextContents(), ['2', '2', 'Sem variação']);
    assert.deepEqual(await summary.getByRole('rowheader', { name: 'Gerentes com mudança de estado da sede', exact: true }).locator('..').getByRole('cell').allTextContents(), ['0', '1', '+1']);
    await summary.getByRole('rowheader', { name: 'Estados com sede', exact: true }).locator('..').getByRole('cell').nth(1).click();
    const details = page.getByRole('dialog', { name: 'Estados com sede', exact: true });
    const explorer = details.getByRole('region', { name: 'Distribuição por estado da sede', exact: true });
    const states = explorer.getByRole('region', { name: 'Gerentes por estado antes e depois', exact: true });
    assert.match(await explorer.innerText(), /1 gerente mudaria de estado/);
    await explorer.getByRole('button', { name: 'Bahia · BA', exact: true }).waitFor();
    assert.deepEqual(await states.getByRole('rowheader', { name: 'Bahia · BA', exact: true }).locator('..').getByRole('cell').allTextContents(), ['1 → 0', '1 → 0', '2 → 0']);
    assert.deepEqual(await states.getByRole('rowheader', { name: 'Ceará · CE', exact: true }).locator('..').getByRole('cell').allTextContents(), ['0 → 1', '0 → 1', '0 → 2']);
    await explorer.screenshot({ path: 'tmp/territory-states-distribution-desktop.png', animations: 'disabled' });
    assert.equal(await states.locator('tbody td').first().evaluate(element => getComputedStyle(element).textAlign), 'center');
    await states.getByRole('rowheader', { name: 'Bahia · BA', exact: true }).locator('..').getByRole('cell').first().click();
    const member = explorer.getByRole('button', { name: 'Detalhar gerência BARREIRAS-CENTRO por estado', exact: true });
    assert.deepEqual(await member.locator('.territory-state-seat-uf').allTextContents(), ['BA', 'CE']); assert.match(await member.innerText(), /Muda de estado/);
    for (const width of [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await details.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `state detail fits ${width}px`);
      assert.equal(await explorer.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `state contents fit ${width}px`);
      await page.screenshot({ path: `tmp/territory-state-layout-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await member.click();
    const focused = details;
    const returnStates = focused.getByRole('button', { name: 'Voltar ao indicador', exact: true });
    await returnStates.waitFor();
    await page.screenshot({ path: 'tmp/territory-state-return-button-desktop.png', animations: 'disabled' });
    await focused.getByRole('button', { name: 'Detalhar agência 101', exact: true }).click();
    await focused.getByRole('button', { name: 'Detalhar loja 11', exact: true }).click();
    await focused.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
    await returnStates.click();
    await member.waitFor();
    await explorer.getByRole('navigation', { name: 'Navegação dos estados da sede' }).getByRole('button', { name: 'Estados das sedes', exact: true }).click();
    assert.equal(await details.locator('.territory-summary-dialog__body').evaluate(element => element.scrollTop), 0, 'state navigation restores the heading');
    await explorer.getByRole('button', { name: 'Pernambuco · PE', exact: true }).click();
    assert.match(await explorer.innerText(), /Troca de sede no mesmo estado/);
    await explorer.getByRole('checkbox', { name: 'Somente mudanças de estado', exact: true }).check();
    assert.equal(await explorer.locator('.territory-state-members>button').count(), 0);
    await explorer.getByRole('button', { name: 'Ver mudanças', exact: true }).click();
    assert.equal(await explorer.locator('.territory-state-members>button').count(), 1);
    await explorer.screenshot({ path: 'tmp/territory-states-moves-desktop.png', animations: 'disabled' });
    await explorer.getByRole('navigation', { name: 'Navegação dos estados da sede' }).getByRole('button', { name: 'Resumo', exact: true }).click();
    await details.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.textContent === 'Estados com sede');
    assert.equal(await summary.getByRole('button', { name: 'Estados com sede', exact: true }).evaluate(element => element === document.activeElement), true, 'focus returns to the indicator');
    const openIndicator = async label => {
      await summary.getByRole('rowheader', { name: label, exact: true }).locator('..').getByRole('cell').last().click();
      const modal = page.getByRole('dialog', { name: label, exact: true }); await modal.waitFor(); return modal;
    };
    const seats = await openIndicator('Sedes alteradas');
    assert.equal(await seats.getByRole('button', { name: 'Nova sede', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await seats.locator('.tm-manager-table tbody tr').count(), Number(await seats.locator('.territory-summary-dialog__totals dd').nth(1).innerText()));
    assert.equal(await seats.locator('.tm-manager-table .tm-tabular-rows dd').first().evaluate(element => getComputedStyle(element).textAlign), 'center');
    for (const width of [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await seats.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `indicator modal fits ${width}px`);
      await page.screenshot({ path: `tmp/territory-summary-seats-modal-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.keyboard.press('Escape'); await seats.waitFor({ state: 'hidden' });
    for (const [label, count] of [['Agências participantes', 2], ['Lojas ativas participantes', 3]]) {
      const units = await openIndicator(label);
      assert.equal(await units.locator('.territory-summary-units tbody tr').count(), count);
      await units.getByRole('textbox', { name: 'Buscar unidades do indicador', exact: true }).fill('sem resultado');
      assert.equal(await units.locator('.territory-summary-units tbody tr').count(), 0);
      await units.getByRole('textbox', { name: 'Buscar unidades do indicador', exact: true }).fill('');
      await units.locator('.territory-summary-units tbody tr td').first().click();
      await units.getByRole('button', { name: 'Voltar ao indicador', exact: true }).waitFor();
      await units.getByRole('button', { name: 'Voltar ao indicador', exact: true }).click();
      assert.equal(await units.locator('.territory-summary-units tbody tr').count(), count);
      await page.keyboard.press('Escape'); await units.waitFor({ state: 'hidden' });
    }
    const labels = await summary.locator('tbody th button').allTextContents();
    for (const label of labels) {
      await summary.getByRole('button', { name: label, exact: true }).focus(); await page.keyboard.press('Enter');
      const modal = page.getByRole('dialog', { name: label, exact: true }); await modal.waitFor();
      await modal.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
      await page.waitForFunction(() => document.querySelector('.territory-summary-dialog')?.contains(document.activeElement));
      assert.equal(await modal.locator('.territory-summary-dialog__totals dd').count(), 2);
      await page.keyboard.press('Escape'); await modal.waitFor({ state: 'hidden' });
      await page.waitForFunction(label => document.activeElement?.textContent === label, label);
    }
    const downloaded = page.waitForEvent('download'); await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    await (await downloaded).saveAs('tmp/territory-states-summary.xlsx');
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook(); await workbook.xlsx.readFile('tmp/territory-states-summary.xlsx');
    const rows = workbook.getWorksheet('Resumo').getRows(2, workbook.getWorksheet('Resumo').rowCount - 1);
    assert.equal(rows.find(row => row.getCell(1).value === 'Estados com sede').getCell(3).value, 2);
    assert.equal(rows.find(row => row.getCell(1).value === 'Gerentes com mudança de estado da sede').getCell(3).value, 1);
    assert.equal(simulationRequests, 1, 'investigative navigation never recalculates or refetches the simulation');
    assert.deepEqual(errors, []);
    console.log('PASS: full-row and keyboard indicator modals, state→manager→agency→store and return, new-seat filter, units/search, centered numeric columns, 1440/800/390/320px layouts, focus restoration and Excel parity.');
    return;
  }
  if (['summary-only', 'unit-portfolios-only'].includes(process.argv[4])) {
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('Home');
    }
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    const summaryTable = dialog.getByRole('region', { name: 'Comparação das principais métricas', exact: true });
    await summaryTable.waitFor();
    assert.deepEqual(await summaryTable.getByRole('columnheader').allTextContents(), ['Indicador', 'Atual', 'Proposta', 'Variação']);
    assert.equal(await summaryTable.locator('tbody td').first().evaluate(element => getComputedStyle(element).textAlign), 'center');
    const downloaded = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    await (await downloaded).saveAs('tmp/territory-summary-desktop.xlsx');
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook();
    await workbook.xlsx.readFile('tmp/territory-summary-desktop.xlsx');
    const pageSummary = workbook.getWorksheet('Resumo');
    const storeBalance = dialog.getByRole('region', { name: 'Equilíbrio de lojas por gerente', exact: true });
    await storeBalance.waitFor();
    const balanceTable = storeBalance.getByRole('region', { name: 'Comparação do equilíbrio de lojas', exact: true });
    const balanceLabels = ['Média de lojas por gerente', 'Faixa orientativa · mínimo de lojas', 'Faixa orientativa · máximo de lojas',
      'Menor carteira (lojas)', 'Maior carteira (lojas)', 'Gerentes abaixo da faixa', 'Gerentes acima da faixa'];
    for (const label of balanceLabels) {
      const excel = pageSummary.getRows(2, pageSummary.rowCount - 1).find(row => row.getCell(1).value === label);
      assert.ok(excel, `exported store-balance indicator: ${label}`);
      const visible = balanceTable.getByRole('rowheader', { name: label, exact: true }).locator('..');
      assert.deepEqual(await visible.getByRole('cell').allTextContents(), [2, 3].map(column =>
        excel.getCell(column).value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })), label);
    }
    assert.equal(await balanceTable.getByRole('rowheader', { name: 'Média de lojas por gerente', exact: true }).locator('..').getByRole('cell').last().textContent(), '1,5');
    await storeBalance.locator('summary').focus(); await page.keyboard.press('Enter');
    assert.equal(await storeBalance.locator('details').getAttribute('open') != null, true);
    assert.equal(await storeBalance.getByRole('listitem').count(), 2, 'both indivisible portfolios stay outside the orientative band without blocking the simulation');
    await storeBalance.getByText('BARREIRAS-CENTRO', { exact: true }).waitFor();
    await storeBalance.getByText('BALSAS - MA', { exact: true }).waitFor();
    assert.equal(await storeBalance.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await storeBalance.screenshot({ path: 'tmp/territory-soft-balance-desktop.png', animations: 'disabled' });
    const labels = ['Índice de equilíbrio', 'Gerentes participantes', 'Agências participantes', 'Lojas ativas participantes', 'Distância média (km)', 'Distância máxima (km)', 'Agências movidas', 'Sedes alteradas'];
    for (const label of labels) {
      const excel = pageSummary.getRows(2, pageSummary.rowCount - 1).find(row => row.getCell(1).value === label);
      const visible = summaryTable.getByRole('rowheader', { name: label, exact: true }).locator('..');
      const cells = await visible.getByRole('cell').allTextContents();
      assert.deepEqual(cells.slice(0, 2), [2, 3].map(column => excel.getCell(column).value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })), label);
    }
    assert.match(await summaryTable.getByRole('row').filter({ hasText: 'Agências movidas' }).innerText(), /\+2/);
    assert.equal(await summaryTable.getByRole('row').filter({ hasText: 'Distância média (km)' }).locator('td').last().getAttribute('data-trend'), 'better');
    await summaryTable.getByRole('rowheader', { name: 'Crédito médio mensal', exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.getByRole('button', { name: 'Resumo', exact: true }).click();
    assert.equal(await summaryTable.isVisible(), true);
    await summaryTable.getByRole('rowheader', { name: 'Sedes alteradas', exact: true }).locator('..').getByRole('cell').nth(1).click();
    const unchangedSeats = page.getByRole('dialog', { name: 'Sedes alteradas', exact: true });
    await unchangedSeats.getByText('Nenhuma gerência encontrada para esses filtros.', { exact: true }).waitFor();
    assert.equal(await unchangedSeats.locator('.tm-manager-table tbody tr').count(), 0);
    await unchangedSeats.getByRole('button', { name: 'Close', exact: true }).click(); await unchangedSeats.waitFor({ state: 'hidden' });
    await summaryTable.getByRole('rowheader', { name: 'Agências movidas', exact: true }).locator('..').getByRole('cell').last().click();
    const movedAgencies = page.getByRole('dialog', { name: 'Agências movidas', exact: true });
    assert.equal(await movedAgencies.locator('.territory-summary-units tbody tr').count(), 2);
    await movedAgencies.getByRole('button', { name: 'Close', exact: true }).click(); await movedAgencies.waitFor({ state: 'hidden' });
    if (process.argv[4] === 'unit-portfolios-only') await runUnitPortfolioFlow({ page, summaryTable, simulationRequests: () => simulationRequests });
    await dialog.getByRole('region', { name: 'Resumo comparativo da simulação', exact: true }).screenshot({ path: 'tmp/territory-summary-table-desktop.png', animations: 'disabled' });
    assert.deepEqual(errors, []);
    console.log('PASS: desktop summary table, exact Excel current/proposed parity, numeric deltas/trends, production, tab navigation and export.');
    return;
  }
  if (process.argv[4] === 'preview-return-only') {
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('Home');
    }
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    const summary = await dialog.locator('.territory-simulation__summary').innerText();
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    await waitCounts(3, 2);
    await controls.getByRole('button', { name: 'Ocultar áreas de atuação', exact: true }).click();
    for (const name of ['Atual', 'Proposta', 'Comparar']) {
      await controls.getByRole('button', { name, exact: true }).click();
      await page.waitForFunction(() => ['territory-fill','territory-shared-fill','territory-line','territory-focus-line','territory-simulation-proposed-outline','territory-simulation-proposed-fill','territory-simulation-proposed-focus'].every(id => window.testMap.getLayoutProperty(id, 'visibility') === 'none'));
      await waitCounts(3, 2);
      assert.ok(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.some(f => f.geometry.type === 'Point')), 'seat markers remain present');
    }
    await controls.getByRole('button', { name: 'Mostrar áreas de atuação', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-fill','visibility') === 'visible' && window.testMap.getLayoutProperty('territory-simulation-proposed-outline','visibility') === 'visible');
    await controls.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
    await dialog.waitFor();
    assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), summary);
    assert.equal(await dialog.getByRole('navigation', { name: 'Visualização da simulação' }).getByRole('button', { name: 'Gerentes', exact: true }).getAttribute('aria-pressed'), 'true', 'the previous managers tab is restored');
    await showSimulationConfiguration(dialog);
    assert.equal(await dialog.getByRole('slider', { name: 'Prioridade de equilíbrio', exact: true }).inputValue(), '0');
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).fill('barreiras');
    await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
    const focused = page.getByRole('dialog', { name: 'Gerência BARREIRAS-CENTRO', exact: true });
    await focused.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
    await focused.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
    await focused.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
    await focused.waitFor({ state: 'hidden' });
    for (const width of [1440,800,390,320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await controls.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
      await page.screenshot({ path: `tmp/territory-preview-return-${width}.png`, animations: 'disabled' });
    }
    await controls.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
    await focused.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
    assert.equal(simulationRequests, 1, 'returning does not refetch or recalculate the simulation');
    await focused.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'Gerências', exact: true }).click();
    assert.equal(await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).inputValue(), 'barreiras');
    await dialog.getByRole('button', { name: 'Mapa', exact: true }).click();
    const comparison = dialog.locator('.territory-comparison-map');
    await comparison.getByRole('button', { name: 'Proposta simulada', exact: true }).click();
    await comparison.getByRole('textbox', { name: 'Buscar agência no mapa comparativo', exact: true }).fill('102');
    await comparison.getByRole('checkbox', { name: 'Lojas da agência no mapa', exact: true }).check();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    await controls.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
    assert.equal(await comparison.getByRole('textbox', { name: 'Buscar agência no mapa comparativo', exact: true }).inputValue(), '102');
    assert.equal(await comparison.getByRole('checkbox', { name: 'Lojas da agência no mapa', exact: true }).isChecked(), true);
    assert.deepEqual(errors, []);
    console.log('PASS: back to unchanged result/criteria/tab/manager/agency/store/search without refetch; circular area toggle hides all current/proposed/comparison polygons while keeping markers; responsive layout.');
    return;
  }
  if (process.argv[4] === 'regional-seat-overview-only') {
    failSeatDirections = false;
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('End');
    }
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    let releaseRoads; seatDirectionsGate = new Promise(resolve => { releaseRoads = resolve; });
    await dialog.getByRole('button', { name: 'Análise regional', exact: true }).click();
    const analysis = page.getByRole('dialog', { name: 'Análise de impacto regional', exact: true });
    const table = analysis.locator('.tri-regions-table');
    await table.getByText('Calculando rota…', { exact: true }).waitFor();
    releaseRoads(); seatDirectionsGate = Promise.resolve();
    await table.getByText('123,5 km', { exact: true }).waitFor();
    await table.getByRole('button', { name: 'Detalhar trocas de sede de GESTÃO TESTE', exact: true }).click();
    await analysis.getByRole('heading', { name: 'GESTÃO TESTE', exact: true }).waitFor();
    assert.equal(await analysis.locator('.tri-seat-list>button').count(), 1);
    await analysis.getByRole('button', { name: 'Voltar às regiões', exact: true }).click();
    await analysis.getByRole('group', { name: 'Nível da análise regional' }).getByRole('button', { name: 'Ger. Comercial', exact: true }).click();
    const seatFilters = analysis.getByRole('group', { name: 'Filtrar alterações de sede', exact: true });
    assert.equal(await table.locator('tbody tr').count(), 2);
    assert.equal(await table.locator('tbody tr[data-seat-change=true]').count(), 1);
    await table.getByText('Sede mantida', { exact: true }).waitFor();
    await table.getByRole('button', { name: 'Comparar troca de sede de BARREIRAS-CENTRO no mapa', exact: true }).waitFor();
    assert.equal(await seatFilters.getByRole('button', { name: /^Com troca de sede/ }).locator('b').innerText(), '1');
    assert.equal(await seatFilters.getByRole('button', { name: /^Sem troca de sede/ }).locator('b').innerText(), '1');
    await seatFilters.getByRole('button', { name: /^Com troca de sede/ }).click();
    assert.equal(await table.locator('tbody tr').count(), 1); assert.match(await table.innerText(), /BARREIRAS-CENTRO/);
    const search = analysis.getByRole('textbox', { name: 'Buscar região na análise', exact: true });
    await search.fill('Jamerson'); assert.equal(await table.locator('tbody tr').count(), 0);
    assert.equal(await seatFilters.getByRole('button', { name: /^Com troca de sede/ }).locator('b').innerText(), '0');
    await seatFilters.getByRole('button', { name: /^Sem troca de sede/ }).click();
    assert.equal(await table.locator('tbody tr').count(), 1); assert.match(await table.innerText(), /BALSAS - MA/);
    await search.fill(''); await seatFilters.getByRole('button', { name: /^Gerências absorvidas/ }).click();
    assert.equal(await table.locator('tbody tr').count(), 0);
    await seatFilters.getByRole('button', { name: /^Todas/ }).click();
    const ordering = analysis.getByRole('combobox', { name: 'Ordenar impacto regional', exact: true });
    for (const name of ['Mais trocas de sede', 'Maior distância · sedes', 'Menor distância · sedes']) {
      await ordering.click(); await page.getByRole('option', { name, exact: true }).click();
      assert.match(await table.locator('tbody tr').first().innerText(), /BARREIRAS-CENTRO/);
    }
    const sortHeading = table.getByRole('button', { name: 'Ordenar sedes por distância', exact: true });
    await sortHeading.click(); assert.equal(await sortHeading.locator('..').getAttribute('aria-sort'), 'descending');
    await sortHeading.click(); assert.equal(await sortHeading.locator('..').getAttribute('aria-sort'), 'ascending');
    for (const width of [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 }); await seatFilters.scrollIntoViewIfNeeded();
      assert.equal(await analysis.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `seat overview fits ${width}px`);
      assert.equal(await seatFilters.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `seat filters fit ${width}px`);
      await page.screenshot({ path: `tmp/territory-regional-seat-overview-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await table.getByRole('button', { name: 'Comparar troca de sede de BARREIRAS-CENTRO no mapa', exact: true }).click();
    await analysis.waitFor({ state: 'hidden' });
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    const focus = page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true });
    await focus.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
    await focus.getByText('123,5 km', { exact: true }).waitFor();
    assert.equal(await controls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
    await waitKeys([1]); await waitCounts(2, 1);
    assert.equal(simulationRequests, 1); assert.equal(seatDirectionsCalls.length, 1, 'regional filters and map navigation reuse the loaded driving route');
    assert.deepEqual(errors, []);
    console.log('PASS: regional seat-change badges/row accents, measured driving km/loading, hierarchy details, combined search/seat filters/counts, numeric sorting/header toggle, direct map comparison and 1440/800/390/320px layouts.');
    return;
  }
  if (process.argv[4] === 'regional-impact-only') {
    assert.equal(await dialog.getByRole('button', { name: 'Análise regional', exact: true }).count(), 0);
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('Home');
    }
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Análise regional', exact: true }).waitFor();
    const summary = await dialog.locator('.territory-simulation__summary').innerText();
    await dialog.getByRole('button', { name: 'Análise regional', exact: true }).click();
    const analysis = page.getByRole('dialog', { name: 'Análise de impacto regional', exact: true });
    await analysis.waitFor();
    assert.match(await analysis.locator('.tri-scope').innerText(), /2 de 3 gerências/);
    assert.equal(seatDirectionsCalls.length, 0, 'no driving requests without a relocated seat');
    assert.equal(await analysis.locator('.tri-regions-table tbody tr').count(), 1);
    await analysis.getByRole('group', { name: 'Nível da análise regional' }).getByRole('button', { name: 'Ger. Comercial III', exact: true }).click();
    assert.equal(await analysis.locator('.tri-regions-table tbody tr').count(), 1);
    await analysis.getByRole('group', { name: 'Nível da análise regional' }).getByRole('button', { name: 'Ger. Comercial', exact: true }).click();
    assert.equal(await analysis.locator('.tri-regions-table tbody tr').count(), 2);
    const search = analysis.getByRole('textbox', { name: 'Buscar região na análise', exact: true });
    await search.fill('Jamerson'); assert.equal(await analysis.locator('.tri-regions-table tbody tr').count(), 1);
    await search.fill('');
    await analysis.getByRole('button', { name: 'Detalhar impacto de BARREIRAS-CENTRO', exact: true }).click();
    await analysis.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
    assert.equal(await analysis.getByRole('cell', { name: 'Índice de equilíbrio', exact: true }).count(), 0, 'a manager has no personal balance index');
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), true, 'Escape closes only the additional analysis');
    assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), summary);
    await dialog.getByRole('button', { name: 'Análise regional', exact: true }).click();
    await analysis.getByRole('button', { name: 'Detalhar impacto de GESTÃO TESTE', exact: true }).click();
    await analysis.getByRole('button', { name: 'COMERCIAL TESTE', exact: false }).click();
    await analysis.getByRole('button', { name: 'BARREIRAS-CENTRO', exact: false }).click();
    await analysis.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
    await analysis.getByRole('button', { name: 'Voltar às regiões', exact: true }).click();
    for (const width of [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await analysis.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `regional analysis fits ${width}px`);
      await page.screenshot({ path: `tmp/territory-regional-impact-${width}.png`, animations: 'disabled' });
      await analysis.getByRole('button', { name: 'Detalhar impacto de GESTÃO TESTE', exact: true }).click();
      assert.equal(await analysis.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `regional detail fits ${width}px`);
      await page.screenshot({ path: `tmp/territory-regional-detail-${width}.png`, animations: 'disabled' });
      await analysis.getByRole('button', { name: 'Voltar às regiões', exact: true }).click();
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    territoryRevision++;
    await page.evaluate(() => window.testQueryClient.refetchQueries({ queryKey: ['territories'] }));
    assert.equal(await analysis.isVisible(), true); assert.equal(simulationRequests, 1, 'analysis does not reload the input or rerun the solver');
    const downloaded = page.waitForEvent('download');
    await analysis.getByRole('button', { name: 'Exportar relatório', exact: true }).click();
    const download = await downloaded; assert.equal(download.suggestedFilename(), 'impacto-regional-202610.xlsx');
    await download.saveAs('tmp/territory-regional-impact.xlsx');
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook();
    await workbook.xlsx.readFile('tmp/territory-regional-impact.xlsx');
    assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Resumo', 'Ger. Gestão', 'Comercial III', 'Ger. Comercial', 'Sedes']);
    assert.equal(workbook.getWorksheet('Ger. Gestão').getCell(2, 1).value, 'GESTÃO TESTE');
    await page.keyboard.press('Escape');
    assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), summary);
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('End');
    }
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Análise regional', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.tri-export')?.disabled === false);
    assert.match(await analysis.locator('.tri-road-summary').innerText(), /2 de 2 distâncias calculadas/);
    assert.match(await analysis.locator('.tri-road-summary').innerText(), /carro e linha reta/);
    await analysis.getByRole('button', { name: 'Ver trocas de sede por gerência', exact: true }).click();
    const seatRows = analysis.locator('.tri-seat-list>button');
    assert.equal(await seatRows.count(), 2);
    assert.match(await seatRows.first().innerText(), /BARREIRAS-CENTRO/);
    assert.match(await seatRows.last().innerText(), /linha reta/);
    failSeatDirections = false;
    await analysis.getByRole('button', { name: 'Tentar rotas novamente', exact: true }).click();
    await analysis.locator('.tri-road-summary').getByText(/2 de 2 distâncias calculadas/).waitFor();
    await page.waitForFunction(() => document.querySelector('.tri-export')?.disabled === false);
    assert.match(await analysis.locator('.tri-road-summary').innerText(), /2 de 2 distâncias calculadas/);
    assert.match(await analysis.locator('.tri-road-summary').innerText(), /358 km/);
    assert.equal(seatDirectionsCalls.length, 3, 'retry reuses the successful driving route');
    assert.equal(await seatRows.count(), 2);
    assert.match(await seatRows.first().innerText(), /BALSAS - MA/);
    const seatOrder = analysis.getByRole('combobox', { name: 'Ordenar trocas de sede', exact: true });
    await seatOrder.click(); await page.getByRole('option', { name: 'Menor distância', exact: true }).click();
    assert.match(await seatRows.first().innerText(), /BARREIRAS-CENTRO/);
    await seatOrder.click(); await page.getByRole('option', { name: 'Nome A–Z', exact: true }).click();
    assert.match(await seatRows.first().innerText(), /BALSAS - MA/);
    await seatOrder.click(); await page.getByRole('option', { name: 'Maior distância', exact: true }).click();
    assert.match(await seatRows.first().innerText(), /234,6 km/);
    for (const width of [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 }); await seatOrder.scrollIntoViewIfNeeded();
      assert.equal(await analysis.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `seat list fits ${width}px`);
      await page.screenshot({ path: `tmp/territory-regional-seat-list-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    assert.match(await analysis.locator('.tri-seat-list').innerText(), /101 - Agência 1/);
    const routesDownloaded = page.waitForEvent('download');
    await analysis.getByRole('button', { name: 'Exportar relatório', exact: true }).click();
    await (await routesDownloaded).saveAs('tmp/territory-regional-seat-routes.xlsx');
    await workbook.xlsx.readFile('tmp/territory-regional-seat-routes.xlsx');
    assert.equal(workbook.getWorksheet('Sedes').getCell(2, 7).value, 123.45);
    assert.equal(workbook.getWorksheet('Sedes').getCell(3, 7).value, 234.56);
    await page.keyboard.press('Escape');
    const originalDownloaded = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    await (await originalDownloaded).saveAs('tmp/territory-regional-original-export.xlsx');
    await workbook.xlsx.readFile('tmp/territory-regional-original-export.xlsx');
    assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Resumo', 'Gerentes', 'Movimentações', 'Sedes', 'Lojas']);
    await dialog.getByRole('button', { name: 'Análise regional', exact: true }).click();
    await analysis.getByRole('button', { name: 'Ver trocas de sede por gerência', exact: true }).click();
    await analysis.getByRole('button', { name: 'Ver BARREIRAS-CENTRO no mapa', exact: true }).focus(); await page.keyboard.press('Enter');
    await analysis.waitFor({ state: 'hidden' }); await dialog.waitFor({ state: 'hidden' });
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    const focusCard = page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true });
    await focusCard.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
    assert.equal(await controls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
    await waitKeys([1]); await waitCounts(2, 1);
    await focusCard.getByText('123,5 km', { exact: true }).waitFor();
    await controls.getByRole('checkbox', { name: 'Rotas de troca de sede', exact: true }).check();
    await page.waitForFunction(() => window.testMap.getSource('territory-seat-routes').serialize().data.features[0]?.properties.label === '123,5 km');
    for (const name of ['Atual', 'Proposta', 'Comparar']) {
      await controls.getByRole('button', { name, exact: true }).click(); await waitCounts(2, 1);
      assert.match(await focusCard.innerText(), /BARREIRAS-CENTRO/);
    }
    territoryRevision++; await page.evaluate(() => window.testQueryClient.refetchQueries({ queryKey: ['territories'] }));
    assert.match(await focusCard.innerText(), /BARREIRAS-CENTRO/);
    assert.equal(seatDirectionsCalls.length, 3, 'the map reuses the driving routes already loaded by the analysis');
    assert.equal(simulationRequests, 1, 'opening the region on the map uses the same frozen input and result');
    await page.screenshot({ path: 'tmp/territory-regional-seat-focus-map.png', animations: 'disabled' });
    await focusCard.getByRole('button', { name: 'Limpar foco da gerência', exact: true }).click();
    await focusCard.waitFor({ state: 'hidden' });
    await controls.getByRole('button', { name: 'Atual', exact: true }).click();
    assert.equal(await focusCard.count(), 0, 'the initial focus is applied once and can be cleared normally');
    await controls.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
    await analysis.waitFor();
    assert.equal(await analysis.locator('.tri-seat-list>button').count(), 2, 'return restores the regional detail used to open the map');
    assert.deepEqual(errors, []);
    console.log('PASS: regional hierarchy/search/drilldown, numeric driving-km sorting, clickable seat rows opening a focused real-map comparison, all three modes, clear focus, route cache, preserved input/Excel, partial route retry and 1440/800/390/320px layouts.');
    return;
  }
  if (['productive-reduction-only', 'manager-limits-only'].includes(process.argv[4])) {
    await dialog.getByRole('switch', { name: 'Permitir redução de gerências', exact: true }).click();
    const maximum = dialog.getByRole('spinbutton', { name: 'Máximo de gerentes na proposta', exact: true });
    assert.equal(await maximum.inputValue(), '');
    assert.equal(await dialog.getByRole('spinbutton', { name: /Mínimo|Tolerância/ }).count(), 0);
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'Informe o máximo de gerentes' }).waitFor();
    await maximum.fill('1');
    assert.equal(await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).inputValue(), '');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 → 1/);
    assert.match(await dialog.innerText(), /sem limite obrigatório/);
    assert.equal(await dialog.getByRole('row').filter({ hasText: 'Distância média ponderada pela produção (km)' }).count(), 1);
    const downloaded = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    await (await downloaded).saveAs('tmp/territory-productive-reduction.xlsx');
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook();
    await workbook.xlsx.readFile('tmp/territory-productive-reduction.xlsx');
    const rows = workbook.getWorksheet('Resumo').getRows(2, workbook.getWorksheet('Resumo').rowCount - 1);
    assert.equal(rows.find(row => row.getCell(1).value === 'Máximo de gerências solicitado (participantes)').getCell(3).value, 1);
    assert.match(rows.find(row => row.getCell(1).value === 'Raio máximo (km)').getCell(2).value, /Orientativo/);
    assert.equal(rows.find(row => row.getCell(1).value === 'Transferências entre Gestões').getCell(3).value, 'Permitidas');
    await showSimulationConfiguration(dialog);
    await dialog.getByRole('combobox', { name: 'Definir equipe por', exact: true }).click();
    await page.getByRole('option', { name: 'Redução da equipe (%)', exact: true }).click();
    const percent = dialog.getByRole('spinbutton', { name: 'Redução da equipe (%)', exact: true });
    await percent.fill('50');
    assert.equal(await maximum.count(), 0);
    assert.match(await dialog.locator('.territory-simulation__consolidation').innerText(), /Alvo: 1 gerente · redução efetiva de 50%/);
    await page.screenshot({ path: 'tmp/territory-productive-options-1440.png', animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 → 1/);
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    await controls.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
    await dialog.waitFor(); await showSimulationConfiguration(dialog); assert.equal(await percent.inputValue(), '50');
    assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 → 1/);
    await dialog.getByRole('button', { name: 'Como a redistribuição é calculada', exact: true }).click();
    const help = page.getByRole('dialog', { name: 'Como funciona a redistribuição', exact: true });
    assert.match(await help.innerText(), /50% da equipe/);
    await help.getByText('Como funciona a redução de gerências?', { exact: true }).click();
    assert.match(await help.innerText(), /46 gerentes com redução de 10% gera alvo de 41/);
    await help.getByRole('button', { name: 'Voltar ao simulador', exact: true }).click();
    await percent.fill('100');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'menos de 100%' }).waitFor();
    await percent.fill('50');
    await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('1');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'raio' }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).count(), 0);
    await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await page.screenshot({ path: 'tmp/territory-productive-result-1440.png', animations: 'disabled' });
    // Clearing all participants must not throw while the percentage preview is visible.
    await showSimulationConfiguration(dialog);
    await dialog.getByRole('button', { name: 'Limpar', exact: true }).click();
    assert.equal(await dialog.getByRole('button', { name: 'Simular', exact: true }).isDisabled(), true);
    assert.deepEqual(errors, []);
    console.log('PASS: desktop maximum/percentage reduction to one manager, blank radius advisory, productive summary and Excel, strict explicit radius, preserved map return, help and empty selection.');
    return;
  }
  if (process.argv[4] === 'manager-list-only') {
    failSeatDirections = false;
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('End');
    }
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    const downloaded = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    const download = await downloaded; await download.saveAs('tmp/territory-manager-list.xlsx');
    const Excel = await import('exceljs'), workbook = new (Excel.default ?? Excel).Workbook();
    await workbook.xlsx.readFile('tmp/territory-manager-list.xlsx');
    for (const title of ['Gerentes', 'Sedes']) {
      assert.equal(workbook.getWorksheet(title).getCell(2, 1).value, 'GESTÃO TESTE');
      assert.equal(workbook.getWorksheet(title).getCell(2, 2).value, 'COMERCIAL TESTE');
    }
    const seats = workbook.getWorksheet('Sedes'), headers = new Map(); seats.getRow(1).eachCell((cell, column) => headers.set(String(cell.value), column));
    const firstSeat = seats.getRow(2), secondSeat = seats.getRow(3);
    assert.equal(firstSeat.getCell(headers.get('Situação da sede')).value, 'Trocada');
    assert.equal(firstSeat.getCell(headers.get('Distância da troca de sede (km)')).value, 123.45);
    assert.equal(secondSeat.getCell(headers.get('Situação da sede')).value, 'Mantida');
    assert.equal(secondSeat.getCell(headers.get('Distância da troca de sede (km)')).value, null);
    assert.equal(seatDirectionsCalls.length, 1, 'export calculates changed-seat driving km before opening the map');
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    await controls.getByRole('button', { name: 'Gerências', exact: true }).click();
    const list = panel.getByRole('list', { name: 'Lista de gerências da simulação', exact: true });
    await list.waitFor();
    assert.equal(await list.getByRole('listitem').count(), 2);
    assert.equal(await panel.getByRole('heading', { name: 'Visão geral', exact: true }).count(), 0);
    const status = panel.getByRole('combobox', { name: 'Filtrar situação da sede', exact: true });
    await status.click(); await page.getByRole('option', { name: 'Sede trocada', exact: true }).click();
    assert.equal(await list.getByRole('listitem').count(), 1); assert.match(await list.innerText(), /BARREIRAS-CENTRO/);
    assert.equal(await list.locator('[data-seat-status=changed]').count(), 1);
    await status.click(); await page.getByRole('option', { name: 'Sede mantida', exact: true }).click();
    assert.equal(await list.getByRole('listitem').count(), 1); assert.match(await list.innerText(), /BALSAS - MA/);
    await status.click(); await page.getByRole('option', { name: 'Todas as sedes', exact: true }).click();
    await panel.getByRole('combobox', { name: 'Ordenar gerências na prévia', exact: true }).click();
    await page.getByRole('option', { name: 'Mais lojas na proposta', exact: true }).click();
    assert.match(await list.getByRole('listitem').first().innerText(), /BARREIRAS-CENTRO/);
    const search = panel.getByRole('textbox', { name: 'Buscar gerência na prévia', exact: true });
    await search.fill('Jamerson'); assert.equal(await list.getByRole('listitem').count(), 1);
    await panel.getByRole('button', { name: 'Minimizar território', exact: true }).click();
    await controls.getByRole('button', { name: 'Gerências', exact: true }).click();
    assert.equal(await search.inputValue(), 'Jamerson', 'collapsing the list preserves search and sorting');
    await panel.getByRole('button', { name: 'Exibir filtradas no mapa', exact: true }).click(); await waitKeys([2]);
    await list.getByRole('checkbox', { name: 'Exibir BALSAS - MA no mapa', exact: true }).uncheck(); await waitKeys([]);
    await list.getByRole('button', { name: 'Selecionar BALSAS - MA no mapa', exact: true }).click(); await waitKeys([2]);
    await search.fill('');
    await list.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
    await page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true }).getByText('123,5 km', { exact: true }).waitFor();
    assert.equal(seatDirectionsCalls.length, 1, 'the map summary reuses the distance already exported');
    await waitKeys([1, 2]);
    for (const name of ['Atual', 'Comparar', 'Proposta']) {
      await controls.getByRole('button', { name, exact: true }).click(); await waitCounts(2, 1);
      assert.deepEqual(await page.evaluate(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features.map(feature => feature.properties.cod_ag)), ['101'], `focused agency markers stay scoped in ${name}`);
      assert.equal(await list.getByRole('checkbox', { checked: true }).count(), 2, 'focusing a manager preserves the checked regions');
    }
    await list.getByRole('button', { name: 'Selecionar BALSAS - MA no mapa', exact: true }).click(); await waitCounts(1, 1);
    assert.deepEqual(await page.evaluate(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features.map(feature => feature.properties.cod_ag)), ['102']);
    await search.fill('Leomiro');
    await panel.getByRole('button', { name: 'Desmarcar todas', exact: true }).click(); await waitKeys([]); await waitCounts(0, 0);
    await page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true }).waitFor({ state: 'hidden' });
    await search.fill('');
    assert.equal(await list.getByRole('checkbox', { checked: true }).count(), 0, 'clear removes every selected manager, including those hidden by search');
    assert.equal(await panel.getByRole('button', { name: 'Desmarcar todas', exact: true }).isDisabled(), true);
    await panel.getByRole('button', { name: 'Exibir filtradas no mapa', exact: true }).click(); await waitKeys([1, 2]); await waitCounts(3, 2);
    await list.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click(); await waitCounts(2, 1);
    for (const width of [1440, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await panel.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
      const heights = await list.getByRole('listitem').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
      assert.ok(heights.every(height => height <= 120), `manager rows remain compact at ${width}px`);
      await page.screenshot({ path: `tmp/territory-manager-list-${width}.png`, animations: 'disabled' });
    }
    await panel.getByRole('button', { name: 'Minimizar território', exact: true }).click();
    await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
    assert.deepEqual(errors, []);
    console.log('PASS: focused store/agency markers override bulk visibility in all three modes, global clear across search filters, compact manager rows, seat status/filter, sorting/search, map visibility/focus, responsive widths, hierarchy and driving seat distances.');
    return;
  }
  if (process.argv[4] === 'seat-summary-only') {
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    const summary = page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true });
    const distance = summary.getByRole('group', { name: 'Distância da troca de sede', exact: true });
    const toggle = controls.getByRole('checkbox', { name: 'Rotas de troca de sede', exact: true });
    const clickRegion = async coordinates => {
      await page.waitForFunction(() => window.testMap.loaded() && !window.testMap.isMoving());
      const point = await page.evaluate(coordinates => { const map = window.testMap, p = map.project(coordinates), box = map.getCanvas().getBoundingClientRect(); return { x: box.left + p.x, y: box.top + p.y }; }, coordinates);
      await page.mouse.click(point.x, point.y);
    };
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('End');
    }
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    let releaseDirections;
    seatDirectionsGate = new Promise(resolve => { releaseDirections = resolve; });
    await clickRegion([-48.5, -23.25]);
    await distance.getByText('Calculando trajeto de carro…', { exact: true }).waitFor();
    assert.equal(await toggle.isChecked(), false, 'summary loads distance without enabling map lines');
    releaseDirections(); seatDirectionsGate = Promise.resolve();
    await distance.getByText('123,5 km', { exact: true }).waitFor();
    assert.equal(seatDirectionsCalls.length, 1);
    assert.equal(await page.evaluate(() => window.testMap.getSource('territory-seat-routes').serialize().data.features.length), 0);
    await toggle.check();
    await page.waitForFunction(() => window.testMap.getSource('territory-seat-routes').serialize().data.features[0]?.properties.label === '123,5 km');
    await toggle.uncheck();
    await page.waitForFunction(() => window.testMap.getSource('territory-seat-routes').serialize().data.features.length === 0);
    assert.equal(await distance.getByText('123,5 km', { exact: true }).isVisible(), true, 'hiding map lines preserves the summary distance');
    assert.equal(seatDirectionsCalls.length, 1, 'summary and map share the same cached driving response');
    for (const name of ['Atual', 'Comparar', 'Proposta']) {
      await controls.getByRole('button', { name, exact: true }).click();
      await distance.getByText('123,5 km', { exact: true }).waitFor();
    }
    await page.evaluate(() => window.testMap.jumpTo({ center: [-47.5, -23.25], zoom: 7 }));
    await clickRegion([-47.5, -23.25]);
    await summary.getByRole('heading', { name: 'BALSAS - MA', exact: true }).waitFor();
    await distance.getByText('linha reta', { exact: true }).waitFor();
    assert.equal(await distance.getByText('123,5 km', { exact: true }).count(), 0, 'another manager cannot inherit the prior distance');
    failSeatDirections = false;
    await distance.getByRole('button', { name: 'Tentar rota de carro', exact: true }).click();
    await distance.getByText('234,6 km', { exact: true }).waitFor();
    assert.equal(seatDirectionsCalls.length, 3);
    for (const width of process.argv[5] === 'desktop-only' ? [1440] : [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await summary.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
      await distance.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `tmp/territory-seat-summary-${width}.png`, animations: 'disabled' });
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: summary automatically loads driving seat-change km, shares the map cache, survives modes/toggle, isolates managers, handles failures/retry and fits ${process.argv[5] === 'desktop-only' ? 'desktop 1440px' : '1440/390/320px'}.`);
    return;
  }
  if (process.argv[4] === 'map-focus-only') {
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    const summary = page.getByRole('region', { name: 'Gerência em foco no mapa', exact: true });
    const clickRegion = async coordinates => {
      await page.waitForFunction(() => window.testMap.loaded() && !window.testMap.isMoving());
      const point = await page.evaluate(coordinates => { const map = window.testMap, p = map.project(coordinates), box = map.getCanvas().getBoundingClientRect();
        return { x: box.left + p.x, y: box.top + p.y }; }, coordinates);
      await page.mouse.click(point.x, point.y);
    };
    const assertStores = async (before, after) => assert.deepEqual(await summary.getByRole('group', { name: 'Lojas ativas', exact: true }).locator('dd').allTextContents(), [String(before), String(after)]);
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('Home');
    }
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    await controls.waitFor();
    assert.equal(await summary.count(), 0);
    const clickSeat = async key => {
      await page.waitForFunction(() => window.testMap.loaded() && !window.testMap.isMoving());
      await page.evaluate(key => {
        const map = window.testMap;
        const feature = map.getSource('territory-simulation').serialize().data.features.find(feature => feature.geometry.type === 'Point' && feature.properties.chave_supervisao === key);
        map.jumpTo({ center: feature.geometry.coordinates, zoom: 7 });
      }, key);
      await page.waitForFunction(key => {
        const map = window.testMap, feature = map.getSource('territory-simulation').serialize().data.features.find(feature => feature.geometry.type === 'Point' && feature.properties.chave_supervisao === key);
        const p = map.project(feature.geometry.coordinates);
        return map.queryRenderedFeatures([p.x, p.y - 22], { layers: ['territory-simulation-seat-badge'] }).some(feature => feature.properties.chave_supervisao === key);
      }, key);
      const point = await page.evaluate(key => {
        const map = window.testMap, feature = map.getSource('territory-simulation').serialize().data.features.find(feature => feature.geometry.type === 'Point' && feature.properties.chave_supervisao === key);
        const p = map.project(feature.geometry.coordinates), box = map.getCanvas().getBoundingClientRect();
        return { x: box.left + p.x, y: box.top + p.y - 22 };
      }, key);
      await page.mouse.click(point.x, point.y);
    };
    for (const mode of ['Atual', 'Proposta', 'Comparar']) {
      await controls.getByRole('button', { name: mode, exact: true }).click();
      await clickSeat(1);
      assert.equal(await summary.count(), 0, 'opening a seat popup does not select its region');
      await page.locator('.territory-seat-map-popup').getByRole('button', { name: 'Focar na região', exact: true }).click();
      await summary.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
      await assertStores(2, 1);
      await clickSeat(1);
      await summary.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
      await page.locator('.territory-seat-map-popup').getByRole('button', { name: 'Focar na região', exact: true }).click();
      await summary.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor();
      await summary.getByRole('button', { name: 'Limpar foco da gerência', exact: true }).click();
      await summary.waitFor({ state: 'hidden' });
    }
    await controls.getByRole('button', { name: 'Ocultar áreas de atuação', exact: true }).click();
    await clickSeat(2);
    assert.equal(await summary.count(), 0);
    await page.locator('.territory-seat-map-popup').getByRole('button', { name: 'Focar na região', exact: true }).click();
    await summary.getByRole('heading', { name: 'BALSAS - MA', exact: true }).waitFor();
    await clickSeat(2);
    await page.locator('.territory-seat-map-popup').getByRole('button', { name: 'Fechar informações da sede', exact: true }).click();
    await summary.getByRole('heading', { name: 'BALSAS - MA', exact: true }).waitFor();
    await summary.getByRole('button', { name: 'Limpar foco da gerência', exact: true }).click();
    await summary.waitFor({ state: 'hidden' });
    await controls.getByRole('button', { name: 'Mostrar áreas de atuação', exact: true }).click();
    await controls.getByRole('button', { name: 'Proposta', exact: true }).click();
    await clickRegion([-48.5, -23.25]);
    await summary.getByRole('heading', { name: 'BALSAS - MA', exact: true }).waitFor(); await assertStores(1, 2);
    assert.equal(await summary.getByRole('group', { name: 'Distância da troca de sede', exact: true }).count(), 0, 'unchanged seats have no transfer distance');
    assert.match(await summary.innerText(), /102 - Agência 2/);
    assert.doesNotMatch(await summary.innerText(), /-48,7|-23,7/);
    await clickRegion([-48.5, -23.25]); await summary.waitFor({ state: 'hidden' });
    await controls.getByRole('button', { name: 'Atual', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getSource('territory-areas').serialize().data.features.some(feature => feature.properties.chave_supervisao === 1 && feature.geometry.coordinates[0][0][0][0] < -48.5));
    await clickRegion([-48.5, -23.25]);
    await summary.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor(); await assertStores(2, 1);
    const unchangedSummary = await summary.innerText();
    for (const name of ['Proposta', 'Comparar', 'Atual']) {
      await controls.getByRole('button', { name, exact: true }).click();
      assert.equal(await summary.innerText(), unchangedSummary, `focus survives switching to ${name}`);
      await waitCounts(name === 'Proposta' ? 1 : name === 'Comparar' ? 3 : 2, name === 'Comparar' ? 2 : 1);
      if (name !== 'Comparar') assert.deepEqual(await page.evaluate(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features.map(feature => feature.properties.cod_ag)), [name === 'Proposta' ? '102' : '101'], `polygon focus follows ${name} ownership instead of showing both checked portfolios`);
    }
    await controls.getByRole('button', { name: 'Comparar', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-proposed-fill', 'visibility') === 'visible');
    await clickRegion([-48.5, -23.25]);
    await summary.getByRole('heading', { name: 'BALSAS - MA', exact: true }).waitFor(); await assertStores(1, 2);
    await clickRegion([-47.5, -23.25]);
    await summary.getByRole('heading', { name: 'BARREIRAS-CENTRO', exact: true }).waitFor(); await assertStores(2, 1);
    assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation-proposed-areas').serialize().data.features.length), 2, 'other proposed regions remain available while focused');
    const focusedFilter = await page.evaluate(() => window.testMap.getFilter('territory-simulation-proposed-focus'));
    assert.equal(focusedFilter.at(-1), 1);
    territoryRevision++;
    await page.evaluate(() => window.testQueryClient.refetchQueries({ queryKey: ['territories'] }));
    await assertStores(2, 1);
    const markerIds = kind => page.evaluate(kind => window.testMap.getSource(`region-overlay-${kind}`).serialize().data.features.map(feature => String(kind === 'lojas' ? feature.properties.chave_loja : feature.properties.cod_ag)).sort(), kind);
    const assertFilterFits = async (includeDistances = false) => {
      await page.waitForFunction(() => !window.testMap.isMoving());
      const layout = await page.evaluate(includeDistances => {
        const map = window.testMap, canvas = map.getCanvas().getBoundingClientRect();
        const summary = document.querySelector('.tm-map-focus-dock').getBoundingClientRect();
        const controls = document.querySelector('[data-territory-preview-stack]').getBoundingClientRect();
        const search = document.querySelector('[data-map-search-controls]').getBoundingClientRect();
        const points = ['lojas', 'agencias'].flatMap(kind => map.getSource(`region-overlay-${kind}`).serialize().data.features)
          .map(feature => map.project(feature.geometry.coordinates));
        const links = includeDistances ? map.getSource('territory-simulation').serialize().data.features.filter(feature => feature.geometry.type === 'LineString') : [];
        for (const feature of links) for (const position of feature.geometry.coordinates) points.push(map.project(position));
        const beside = controls.left - canvas.left - 32 - 24 >= 240;
        const top = beside ? search.bottom : Math.max(search.bottom, controls.bottom);
        return { count: points.length, zoom: map.getZoom(), points, top, bottom: summary.top, right: controls.left, fits: points.every(point =>
          canvas.left + point.x >= canvas.left + 16 && canvas.left + point.x <= (beside ? controls.left : canvas.right) - 16
          && canvas.top + point.y >= top + 16 && canvas.top + point.y <= summary.top - 16) };
      }, includeDistances);
      assert.ok(layout.count > 0);
      assert.ok(layout.zoom <= 10, `indicator zoom stays at a readable scale: ${JSON.stringify(layout)}`);
      assert.ok(layout.fits, `filtered points and distance endpoints fit above the focus card: ${JSON.stringify(layout)}`);
    };
    for (const label of ['Agências', 'Lojas ativas', 'Distância média', 'Distância máxima', 'Crédito', 'Trx. negócios', 'Trx. contábeis', 'Ativos no equilíbrio']) {
      for (const view of ['Atual', 'Proposta']) {
        const button = summary.getByRole('button', { name: `Ver ${label} · ${view} no mapa`, exact: true });
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        assert.equal(await controls.getByRole('button', { name: view, exact: true }).getAttribute('aria-pressed'), 'true');
        const agencies = label === 'Agências';
        const expected = view === 'Proposta' ? [agencies ? '102' : '13'] : agencies ? ['101'] : label === 'Distância máxima' ? ['11'] : ['11', '12'];
        await page.waitForFunction(({ agencies, expected }) => {
          const map = window.testMap;
          const ids = kind => map.getSource(`region-overlay-${kind}`).serialize().data.features.map(feature => String(kind === 'lojas' ? feature.properties.chave_loja : feature.properties.cod_ag)).sort();
          return JSON.stringify(ids(agencies ? 'agencias' : 'lojas')) === JSON.stringify(expected) && ids(agencies ? 'lojas' : 'agencias').length === 0;
        }, { agencies, expected });
        if (label.startsWith('Distância')) {
          await page.waitForFunction(count => window.testMap.getSource('territory-simulation').serialize().data.features.filter(feature => feature.geometry.type === 'LineString').length === count, expected.length);
        }
        await assertFilterFits(label.startsWith('Distância'));
      }
    }
    for (const [width, height] of [[1913, 894], [800, 900], [390, 900], [320, 900]]) {
      await page.setViewportSize({ width, height });
      await summary.getByRole('button', { name: 'Ver Lojas ativas · Atual no mapa', exact: true }).click();
      await page.waitForTimeout(800);
      await assertFilterFits();
      await summary.getByRole('button', { name: 'Ver Lojas ativas · Proposta no mapa', exact: true }).click();
      await assertFilterFits();
      if (width === 1913) await page.screenshot({ path: 'tmp/territory-filter-fit-desktop.png', animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log('PASS: all current/proposed indicator points and distance endpoints fit the unobstructed viewport; store filters also fit at 1913/800/390/320px.');
    await summary.getByRole('button', { name: 'Ver lojas boas de Crédito · Atual no mapa', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getSource('region-overlay-lojas').serialize().data.features.length === 2);
    const beforeMinimize = await markerIds('lojas');
    await summary.getByRole('button', { name: 'Minimizar painel da gerência', exact: true }).click();
    await summary.getByRole('button', { name: 'Expandir painel da gerência', exact: true }).waitFor();
    assert.equal(await summary.locator('.tm-map-focus-metric').count(), 0);
    assert.deepEqual(await markerIds('lojas'), beforeMinimize, 'minimizing preserves the active map filter');
    await summary.getByRole('button', { name: 'Expandir painel da gerência', exact: true }).click();
    assert.equal(await summary.getByRole('button', { name: 'Ver lojas boas de Crédito · Atual no mapa', exact: true }).getAttribute('aria-pressed'), 'true');
    await summary.getByRole('button', { name: 'Limpar filtro', exact: true }).click();
    await controls.getByRole('button', { name: 'Comparar', exact: true }).click();
    for (const [width, height] of process.argv[5] === 'desktop-only' ? [[1440, 1000]] : [[1440, 1000], [800, 900], [390, 900], [320, 900], [390, 500]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const controls = document.querySelector('[aria-label="Visualização da redistribuição"]')?.getBoundingClientRect();
        const summary = document.querySelector('[aria-label="Gerência em foco no mapa"]')?.getBoundingClientRect();
        const navigation = document.querySelector('[data-map-top-controls]')?.getBoundingClientRect();
        const search = document.querySelector('[data-map-search-controls]')?.getBoundingClientRect();
        const surface = document.querySelector('[data-map-surface]')?.getBoundingClientRect();
        const bottom = document.querySelector('[data-map-bottom-controls]')?.getBoundingClientRect();
        if (!controls || !summary || !navigation || !search || !surface || !bottom) return false;
        const overlapsSearch = summary.left < search.right && summary.right > search.left && summary.top < search.bottom && summary.bottom > search.top;
        return summary.left >= surface.left + 15 && summary.right <= bottom.left - 11
          && summary.top - controls.bottom >= 7 && navigation.left - controls.right >= 16 && !overlapsSearch
          && Math.abs(surface.bottom - summary.bottom - 28) <= 1 && summary.bottom <= innerHeight;
      });
      assert.equal(await summary.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `focus summary fits ${width}x${height}`);
      if (width === 1440) {
        const layout = await summary.evaluate(element => {
          const identity = element.querySelector('header').getBoundingClientRect();
          const metrics = [...element.querySelectorAll('.tm-map-focus-metric')].map(metric => metric.getBoundingClientRect());
          const seats = element.querySelector('.tm-map-focus-seats').getBoundingClientRect();
          return { sameRow: Math.abs(identity.top - metrics[0].top) < 1 && Math.abs(seats.top - identity.top) < 1,
            fourColumns: new Set(metrics.slice(0, 4).map(metric => metric.left)).size === 4,
            twoRows: metrics[4].top > metrics[0].bottom && element.scrollHeight <= element.clientHeight + 1 };
        });
        assert.deepEqual(layout, { sameRow: true, fourColumns: true, twoRows: true }, 'desktop matches the horizontal reference with eight indicators visible');
        await summary.screenshot({ path: 'tmp/territory-map-focus-desktop-card.png', animations: 'disabled' });
      }
      if (width < 768) assert.equal(await page.getByRole('button', { name: 'Reabrir Território de Atuação', exact: true }).isVisible(), false, 'the redundant mobile rail must not cover the focus card');
      await page.screenshot({ path: `tmp/territory-map-focus-${width}-${height}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await summary.getByRole('button', { name: 'Limpar foco da gerência', exact: true }).focus(); await page.keyboard.press('Enter');
    await summary.waitFor({ state: 'hidden' });
    assert.equal(await controls.isVisible(), true);
    await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
    assert.equal(await summary.count(), 0);
    assert.deepEqual(errors, []);
    console.log(`PASS: current/proposed polygon selection, manager indicator cards, preserved focus across modes/refresh, switching managers, keyboard clear and ${process.argv[5] === 'desktop-only' ? 'horizontal desktop reference at 1440px' : 'responsive 1440/800/390/320px layouts'}.`);
    return;
  }
  if (process.argv[4] === 'seat-routes-only') {
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    const routeToggle = controls.getByRole('checkbox', { name: 'Rotas de troca de sede', exact: true });
    const routeData = () => page.evaluate(() => window.testMap.getSource('territory-seat-routes')?.serialize().data.features ?? []);
    const waitRouteCount = count => page.waitForFunction(count => window.testMap.getSource('territory-seat-routes')?.serialize().data.features.length === count, count);
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    await routeToggle.check();
    await controls.getByText('Nenhuma sede alterada neste recorte.', { exact: true }).waitFor();
    assert.equal(seatDirectionsCalls.length, 0, 'unchanged seats do not request routes');
    await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    for (const name of ['Prioridade de equilíbrio', 'Preservar carteira atual']) {
      await dialog.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('End');
    }
    await dialog.getByRole('switch', { name: 'Permitir mudar a sede', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 sedes/);
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    let releaseDirections;
    seatDirectionsGate = new Promise(resolve => { releaseDirections = resolve; });
    const requests = Promise.all([-47.5, -48.7].map(lng => page.waitForRequest(request => request.url().includes(`/directions/v5/mapbox/driving/${lng},`))));
    await routeToggle.check(); await requests;
    await controls.getByText('Buscando rotas de carro…', { exact: true }).waitFor();
    await routeToggle.uncheck();
    const responses = Promise.all([-47.5, -48.7].map(lng => page.waitForResponse(response => response.url().includes(`/directions/v5/mapbox/driving/${lng},`))));
    releaseDirections(); await responses; await waitRouteCount(0);
    assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-seat-routes-line', 'visibility')), 'none', 'late responses cannot re-enable routes');
    seatDirectionsGate = Promise.resolve();
    await routeToggle.check();
    await controls.getByText(/1 distância em linha reta/).waitFor(); await waitRouteCount(2);
    assert.equal(await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).isVisible(), true);
    failSeatDirections = false;
    await controls.getByRole('button', { name: 'Tentar rotas de carro novamente', exact: true }).click();
    await page.waitForFunction(() => window.testMap.getSource('territory-seat-routes').serialize().data.features.every(feature => feature.properties.distanceSource === 'driving') && window.testMap.getSource('territory-seat-routes').serialize().data.features.length === 2);
    const routes = await routeData();
    assert.deepEqual(routes.map(feature => feature.properties.label).sort(), ['123,5 km', '234,6 km']);
    assert.ok(routes.every(feature => feature.geometry.coordinates.length === 3), 'map uses returned road geometry rather than a straight line');
    assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-seat-routes-label', 'symbol-placement')), 'line-center');
    assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-simulation-links', 'visibility')), 'none', 'agency links stay independently disabled');
    const loadedRequestCount = seatDirectionsCalls.length;
    for (const name of ['Atual', 'Comparar', 'Proposta']) {
      await controls.getByRole('button', { name, exact: true }).click(); await waitRouteCount(2);
    }
    assert.equal(seatDirectionsCalls.length, loadedRequestCount, 'changing display mode reuses the routes');
    await page.waitForFunction(() => new Set(window.testMap.queryRenderedFeatures({ layers: ['territory-seat-routes-label'] }).map(feature => feature.properties.chave_supervisao)).size === 2);
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForFunction(() => {
        const card = document.querySelector('[aria-label="Visualização da redistribuição"]')?.getBoundingClientRect();
        const buttons = document.querySelector('[data-map-top-controls]')?.getBoundingClientRect();
        return card && buttons && card.left >= 0 && buttons.left - card.right >= 16;
      });
      await page.screenshot({ path: `tmp/territory-seat-routes-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await controls.getByRole('button', { name: 'Gerências', exact: true }).click();
    await panel.getByRole('button', { name: 'Selecionar BARREIRAS-CENTRO no mapa', exact: true }).click();
    await waitRouteCount(1);
    assert.equal((await routeData())[0].properties.chave_supervisao, 1, 'manager focus filters the road routes');
    await routeToggle.uncheck(); await waitRouteCount(0);
    await routeToggle.check(); await waitRouteCount(1);
    assert.equal(seatDirectionsCalls.length, loadedRequestCount, 're-enabling a completed route uses the shared Directions cache');
    await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click(); await waitRouteCount(0);
    assert.deepEqual(errors, []);
    console.log('PASS: driving seat-change routes, km labels rendered over road geometry, partial failure/retry, cancellation, cache, manager focus, independent agency links and 1440/390/320px layout.');
    return;
  }
  if (process.argv[4] === 'session-only') {
    const refreshTerritories = () => page.evaluate(() => window.testQueryClient.refetchQueries({ queryKey: ['territories'] }));
    const refreshInBackground = async () => { territoryRevision++; await refreshTerritories(); };
    const returnToApp = () => page.evaluate(async () => {
      window.testQueryClient.getQueryCache().findAll().forEach(query => query.invalidate());
      window.testFocusManager.setFocused(false); window.testFocusManager.setFocused(true);
      window.testOnlineManager.setOnline(false); window.testOnlineManager.setOnline(true);
      // Await React Query notifications, including any resumed fetches.
      await new Promise(resolve => setTimeout(resolve, 100));
      await Promise.all(window.testQueryClient.getQueryCache().findAll().map(query => query.state.fetchStatus === 'fetching' ? query.fetch() : null));
    });
    await dialog.getByRole('slider', { name: 'Prioridade de equilíbrio', exact: true }).focus(); await page.keyboard.press('Home');
    await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('Home');
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    const summary = await dialog.locator('.territory-simulation__summary').innerText();
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
    const focusDialog = page.getByRole('dialog', { name: 'Gerência BARREIRAS-CENTRO', exact: true });
    await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
    await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
    const storeHeading = focusDialog.getByRole('heading', { name: 'Classificação de produção', exact: true });
    await storeHeading.waitFor();
    await refreshInBackground(); await returnToApp();
    assert.equal(await storeHeading.isVisible(), true, 'background refresh and focus preserve the selected store and manager');
    assert.equal(simulationRequests, 1, 'returning to the tab or reconnecting does not reload an active simulation');
    await page.evaluate(() => window.testQueryClient.setQueriesData({ queryKey: ['territory-simulation'] }, data => data && ({ ...data, productionAvailable: false, agencies: [] })));
    assert.equal(await storeHeading.isVisible(), true, 'cache updates cannot replace the input used by an existing result');
    failTerritories = true; await refreshTerritories();
    assert.equal(await storeHeading.isVisible(), true, 'a background HTTP failure does not unmount the dialog');
    failTerritories = false; await refreshInBackground();
    await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'Gerências', exact: true }).click();
    await dialog.getByRole('button', { name: 'Resumo', exact: true }).click();
    assert.equal(await dialog.locator('.territory-simulation__summary').innerText(), summary, 'result remains tied to the original input');
    const downloadPending = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
    const download = await downloadPending; await download.saveAs('tmp/territory-session-regression.xlsx');
    assert.ok((await stat('tmp/territory-session-regression.xlsx')).size > 5000, 'export remains available with the captured input');
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    const controls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
    await controls.getByRole('button', { name: 'Comparar', exact: true }).click();
    await controls.getByRole('checkbox', { name: 'Ligações às agências', exact: true }).check();
    await waitCounts(3, 2);
    await refreshInBackground(); await returnToApp(); await waitCounts(3, 2);
    assert.equal(await controls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await controls.getByRole('checkbox', { name: 'Ligações às agências', exact: true }).isChecked(), true);
    failTerritories = true; await refreshTerritories(); await waitCounts(3, 2);
    assert.equal(await controls.isVisible(), true, 'background failure preserves the map preview');
    await controls.getByRole('button', { name: 'Gerências', exact: true }).click();
    await panel.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
    await page.waitForFunction(() => window.testQueryClient.getQueryCache().findAll({ queryKey: ['territories'] }).every(query => query.state.fetchStatus !== 'fetching'));
    assert.equal(await controls.isVisible(), true, 'retrying an update does not end the preview');
    failTerritories = false; await refreshInBackground();
    await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
    await waitKeys([1, 2, 3]); await waitCounts(3, 2);
    assert.equal(await controls.count(), 0, 'explicit end returns to the live portfolio');
    await page.evaluate(() => window.testQueryClient.removeQueries({ queryKey: ['territory-simulation'] }));
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
    await controls.getByRole('button', { name: 'Gerências', exact: true }).click();
    await panel.getByRole('textbox', { name: 'Buscar gerência na prévia', exact: true }).fill('Barreiras');
    await panel.getByRole('button', { name: 'Exibir filtradas no mapa', exact: true }).click();
    await waitKeys([1]);
    assert.equal(await controls.isVisible(), true, 'filtering the manager list preserves the simulation');
    await controls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
    await management.click(); await page.getByRole('menuitemcheckbox', { name: 'NORDESTE 1', exact: true }).click(); await page.keyboard.press('Escape');
    await waitKeys([1]);
    assert.equal(await controls.count(), 0, 'a genuine filter change ends the old scoped preview');
    assert.deepEqual(errors, []);
    console.log('PASS: simulation details, export and main-map modes survive query refreshes, tab focus, reconnect, cache replacement and HTTP errors; explicit end and scope changes still reset.');
    return;
  }
  if (process.argv[4] === 'loading-only') {
    assert.deepEqual(errors, []);
    console.log('PASS: loading spinner advances across frames in normal and reduced-motion settings, fits 1440/800/390/320px and settles when data arrives.');
    return;
  }
  assert.equal(await dialog.getByRole('checkbox').count(), 3);
  const helpButton = dialog.getByRole('button', { name: 'Como a redistribuição é calculada', exact: true });
  await helpButton.focus(); await page.keyboard.press('Enter');
  const help = page.getByRole('dialog', { name: 'Como funciona a redistribuição', exact: true });
  await help.waitFor();
  assert.match(await help.getByRole('region', { name: 'Ajustes atuais da simulação', exact: true }).innerText(), /60%[\s\S]*25%/);
  await help.getByText('Como ajustar prioridade e preservação da carteira?', { exact: true }).click();
  await help.getByText('Como funciona a redução de gerências?', { exact: true }).click();
  assert.match(await help.innerText(), /240 lojas/);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await help.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `simulation help fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-simulation-help-${width}.png`, animations: 'disabled' });
  }
  await page.keyboard.press('Escape');
  await help.waitFor({ state: 'hidden' });
  assert.equal(await dialog.isVisible(), true, 'Escape closes only the help');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await helpButton.click();
  await help.getByRole('button', { name: 'Voltar ao simulador', exact: true }).click();
  await help.waitFor({ state: 'hidden' });
  assert.equal(await helpButton.evaluate(element => document.activeElement === element), true, 'closing help returns keyboard focus');
  if (process.argv[4] === 'help-only') {
    assert.deepEqual(errors, []);
    console.log('PASS: calculation help opens by keyboard, shows current settings, explains controls, fits 1440/390/320px, closes without dismissing the simulator and restores focus.');
    return;
  }
  await page.screenshot({ path: 'tmp/territory-simulation-config-desktop.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Ativos no ponto de equilíbrio', exact: true }).click();
  assert.equal(await dialog.getByRole('button', { name: 'Ativos no ponto de equilíbrio', exact: true }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('slider', { name: 'Prioridade de equilíbrio', exact: true }).focus(); await page.keyboard.press('Home');
  await dialog.getByRole('slider', { name: 'Preservar carteira atual', exact: true }).focus(); await page.keyboard.press('Home');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 agências/);
  const balanceCard = dialog.locator('.territory-simulation__summary>div').filter({ hasText: 'Índice de equilíbrio' });
  const balanceValues = (await balanceCard.locator('strong').innerText()).split(' → ');
  const balanceButton = balanceCard.getByRole('button', { name: 'Entender o índice de equilíbrio', exact: true });
  const balanceHelp = page.getByRole('dialog', { name: 'Sobre o índice de equilíbrio', exact: true });
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await balanceButton.scrollIntoViewIfNeeded(); await balanceButton.click();
    await balanceHelp.waitFor();
    assert.deepEqual(await balanceHelp.locator('dd').allTextContents(), balanceValues);
    await balanceHelp.getByText('Como é calculado?', { exact: true }).click();
    assert.match(await balanceHelp.innerText(), /índice de Jain/);
    assert.equal(await balanceHelp.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `balance explanation fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-balance-help-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape'); await balanceHelp.waitFor({ state: 'hidden' });
    assert.equal(await dialog.isVisible(), true, 'closing balance help preserves the simulation');
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await balanceButton.click(); await balanceHelp.getByRole('button', { name: 'Entendi', exact: true }).click();
  await balanceHelp.waitFor({ state: 'hidden' });
  if (process.argv[4] === 'balance-help-only') {
    assert.deepEqual(errors, []);
    console.log('PASS: balance-card question icon displays actual/simulated values, formula and interpretation, fits 1440/390/320px and closes without losing the simulation.');
    return;
  }
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('columnheader', { name: 'Ativos no equilíbrio', exact: true }).waitFor();
  assert.equal(await dialog.locator('tbody tr').count(), 2);
  await page.screenshot({ path: 'tmp/territory-management-overview-desktop.png', animations: 'disabled' });
  await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).fill('barreiras');
  assert.equal(await dialog.locator('tbody tr').count(), 1);
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
  const focusDialog = page.getByRole('dialog', { name: 'Gerência BARREIRAS-CENTRO', exact: true });
  await focusDialog.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  assert.equal(await focusDialog.getByRole('complementary', { name: 'Configuração da simulação' }).count(), 0);
  assert.equal(await focusDialog.getByRole('navigation', { name: 'Visualização da simulação' }).count(), 0);
  assert.match(await focusDialog.locator('.tm-seat-card').innerText(), /101 - Agência 1/);
  assert.doesNotMatch(await focusDialog.locator('.tm-seat-card').innerText(), /-23,5|-47,5|Coordenadas/);
  await page.screenshot({ path: 'tmp/territory-management-manager-desktop.png', animations: 'disabled' });
  await focusDialog.getByRole('group', { name: 'Filtrar agências da gerência' }).getByRole('button', { name: 'Recebidas', exact: true }).click();
  assert.equal(await focusDialog.getByRole('button', { name: 'Detalhar agência 101', exact: true }).count(), 0);
  await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Lojas desta agência', exact: true }).waitFor();
  await page.screenshot({ path: 'tmp/territory-management-agency-desktop.png', animations: 'disabled' });
  await focusDialog.getByRole('textbox', { name: 'Buscar loja da agência', exact: true }).fill('nao existe');
  assert.equal(await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).count(), 0);
  await focusDialog.getByRole('textbox', { name: 'Buscar loja da agência', exact: true }).fill('13');
  await focusDialog.getByRole('button', { name: 'Lojas boas nos critérios', exact: true }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
  assert.match(await focusDialog.locator('.tm-store-distance').innerText(), /0 km/);
  await page.screenshot({ path: 'tmp/territory-management-store-desktop.png', animations: 'disabled' });
  await focusDialog.getByRole('complementary', { name: 'Navegação das gerências' }).getByRole('button', { name: /^BALSAS - MA/ }).click();
  const otherFocus = page.getByRole('dialog', { name: 'Gerência BALSAS - MA', exact: true });
  await otherFocus.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  assert.equal(await otherFocus.getByRole('heading', { name: 'Classificação de produção', exact: true }).count(), 0);
  await otherFocus.getByRole('complementary', { name: 'Navegação das gerências' }).getByRole('button', { name: /^BARREIRAS-CENTRO/ }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
  await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'Agência 102', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Lojas desta agência', exact: true }).waitFor();
  await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'BARREIRAS-CENTRO', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Agências desta gerência', exact: true }).waitFor();
  await focusDialog.getByRole('navigation', { name: 'Navegação da gerência' }).getByRole('button', { name: 'Gerências', exact: true }).click();
  assert.equal(await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).inputValue(), 'barreiras', 'overview search survives focus navigation');
  await dialog.getByRole('textbox', { name: 'Buscar gerência na simulação', exact: true }).fill('');
  await dialog.getByRole('group', { name: 'Filtrar impacto por gerência' }).getByRole('button', { name: 'Nova sede', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 0);
  await dialog.getByRole('group', { name: 'Filtrar impacto por gerência' }).getByRole('button', { name: 'Todas', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 2);
  assert.equal(await dialog.getByRole('button', { name: 'Movimentações', exact: true }).count(), 0);
  await dialog.getByRole('button', { name: 'Mapa', exact: true }).click();
  const comparison = dialog.locator('.territory-comparison-map');
  const comparisonMap = comparison.getByRole('region', { name: 'Mapa geográfico da comparação', exact: true });
  await comparisonMap.waitFor();
  const waitComparison = predicate => page.waitForFunction(predicate);
  await waitComparison(() => window.testComparisonMap?.getSource('simulation-comparison')?.serialize().data.features.filter(f => f.geometry.type === 'LineString').length === 2);
  assert.equal(await dialog.getByRole('complementary', { name: 'Configuração da simulação' }).count(), 0);
  await comparison.getByRole('button', { name: 'Comparar agência 101', exact: true }).click();
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.some(f => f.properties.id === '101' && f.properties.selected));
  await comparison.getByRole('button', { name: 'Carteira atual', exact: true }).click();
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.filter(f => f.geometry.type === 'LineString').length === 1);
  await comparison.getByRole('combobox', { name: 'Filtrar gerência no mapa comparativo', exact: true }).click();
  await page.getByRole('option', { name: 'BARREIRAS-CENTRO', exact: true }).click();
  assert.equal(await comparison.locator('.ts-map-list>button').count(), 1);
  assert.equal(await comparison.getByRole('button', { name: 'Comparar agência 101', exact: true }).count(), 1);
  await comparison.getByRole('button', { name: 'Proposta simulada', exact: true }).click();
  assert.equal(await comparison.getByRole('button', { name: 'Comparar agência 102', exact: true }).count(), 1);
  await comparison.getByRole('combobox', { name: 'Filtrar gerência no mapa comparativo', exact: true }).click();
  await page.getByRole('option', { name: 'Todas as gerências', exact: true }).click();
  await comparison.getByRole('button', { name: 'Comparar mudanças', exact: true }).click();
  await comparison.getByRole('textbox', { name: 'Buscar agência no mapa comparativo', exact: true }).fill('102');
  assert.equal(await comparison.locator('.ts-map-list>button').count(), 1);
  await comparison.getByRole('checkbox', { name: 'Lojas da agência no mapa', exact: true }).check();
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.filter(f => f.properties.kind === 'store').length === 1);
  await comparison.getByRole('textbox', { name: 'Buscar agência no mapa comparativo', exact: true }).fill('');
  await comparison.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await waitComparison(() => !window.testComparisonMap.isMoving() && !window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.some(f => f.geometry.type === 'LineString'));
  const agencyPoint = await page.evaluate(() => { const point = window.testComparisonMap.project([-48.8, -23.8]); return { x: point.x, y: point.y }; });
  await comparisonMap.locator('canvas').click({ position: agencyPoint });
  await waitComparison(() => window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.some(f => f.properties.id === '101' && f.properties.selected));
  await comparison.getByRole('button', { name: 'Comparar agência 102', exact: true }).click();
  await waitComparison(() => !window.testComparisonMap.isMoving() && window.testComparisonMap.getSource('simulation-comparison').serialize().data.features.filter(f => f.geometry.type === 'LineString').length === 2);
  assert.equal(await comparison.getByRole('alert').count(), 0);
  await page.screenshot({ path: 'tmp/territory-comparison-map-desktop.png', animations: 'disabled' });
  await page.screenshot({ path: 'tmp/territory-simulation-result-desktop.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Resumo', exact: true }).click();
  const downloadPending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).click();
  const download = await downloadPending; await download.saveAs('tmp/territory-simulation.xlsx');
  assert.ok((await stat('tmp/territory-simulation.xlsx')).size > 5000);
  await showSimulationConfiguration(dialog);
  await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('0,001');
  assert.equal(await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).count(), 0, 'config changes invalidate the old result');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Não foi encontrada' }).waitFor();
  await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Visualizar no mapa', exact: true }).click();
  const previewControls = page.getByRole('region', { name: 'Visualização da redistribuição', exact: true });
  const waitPreviewLayout = () => page.waitForFunction(() => {
    const card = document.querySelector('[aria-label="Visualização da redistribuição"]')?.getBoundingClientRect();
    const navigation = document.querySelector('[data-map-top-controls]')?.getBoundingClientRect();
    const search = document.querySelector('[data-map-search-controls]')?.getBoundingClientRect();
    if (!card || !navigation || !search) return false;
    const overlapsSearch = card.left < search.right && card.right > search.left && card.top < search.bottom && card.bottom > search.top;
    return navigation.left - card.right >= 16 && Math.abs(navigation.top - card.top) <= 1 && !overlapsSearch;
  });
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).waitFor();
  assert.equal(await panel.count(), 0, 'preview opens the map with the sidebar minimized');
  await page.waitForFunction(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features
    .some(feature => feature.properties.cod_ag === '101' && feature.properties.gerente_comercial === 'Jamerson de Sousa Figueira'));
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.length), 4);
  await page.screenshot({ path: 'tmp/territory-simulation-main-map.png', animations: 'disabled' });
  await page.waitForFunction(() => !window.testMap.isMoving());
  const camera = await page.evaluate(() => [...window.testMap.getCenter().toArray(), window.testMap.getZoom()]);
  await previewControls.getByRole('button', { name: 'Atual', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getSource('region-overlay-agencias').serialize().data.features.some(feature => feature.properties.cod_ag === '101' && feature.properties.gerente_comercial === 'Leomiro Prachedes de Macedo'));
  await page.waitForFunction(() => !window.testMap.getLayer('territory-simulation-proposed-halo'));
  await previewControls.getByRole('button', { name: 'Comparar', exact: true }).click();
  await page.waitForFunction(() => window.testMap.getSource('territory-simulation').serialize().data.features.length === 6);
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation-changes').serialize().data.features.length), 5);
  assert.deepEqual(await page.evaluate(() => [...window.testMap.getCenter().toArray(), window.testMap.getZoom()]), camera, 'view switches preserve the camera');
  await page.waitForFunction(() => { const map = window.testMap, point = map.project([-47.5, -23.5]); return map.queryRenderedFeatures([point.x, point.y - 20], { layers: ['territory-simulation-seat-badge'] }).some(feature => feature.properties.view === 'both'); });
  const seatClick = await page.evaluate(() => { const map = window.testMap, point = map.project([-47.5, -23.5]), box = map.getCanvas().getBoundingClientRect(); return { x: box.left + point.x, y: box.top + point.y - 20 }; });
  await page.mouse.click(seatClick.x, seatClick.y);
  await page.getByText('Sede atual e proposta', { exact: true }).waitFor();
  await page.locator('.mapboxgl-popup-close-button').click();
  assert.equal(await page.evaluate(() => window.testMap.getLayoutProperty('territory-simulation-links', 'visibility')), 'none');
  await previewControls.getByRole('checkbox', { name: 'Ligações às agências', exact: true }).check();
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-links-current', 'visibility') === 'visible');
  await waitPreviewLayout();
  await page.screenshot({ path: 'tmp/territory-main-map-compare-1440.png', animations: 'disabled' });
  await previewControls.getByRole('button', { name: 'Gerências', exact: true }).click();
  await panel.waitFor();
  assert.equal(await previewControls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  await page.waitForFunction(() => window.testMap.getLayoutProperty('territory-simulation-links', 'visibility') === 'none');
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).focus(); await page.keyboard.press('Enter');
  await focusDialog.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).waitFor();
  await waitKeys([1]); await waitCounts(1, 1);
  assert.equal(await page.evaluate(() => window.testMap.getSource('territory-simulation').serialize().data.features.length), 2);
  await page.screenshot({ path: 'tmp/territory-management-focus-map.png', animations: 'disabled' });
  await previewControls.getByRole('button', { name: 'Atual', exact: true }).click(); await waitCounts(2, 1);
  await previewControls.getByRole('button', { name: 'Comparar', exact: true }).click(); await waitCounts(3, 2);
  await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click();
  await waitCounts(0, 2);
  await page.waitForFunction(() => window.testMap.getSource('territory-simulation-changes').serialize().data.features.every(feature => feature.properties.kind !== 'store'));
  await previewControls.getByRole('button', { name: 'Proposta', exact: true }).click(); await waitCounts(0, 1);
  await page.getByRole('button', { name: 'Mostrar lojas no mapa', exact: true }).click(); await waitCounts(1, 1);
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  await waitKeys([1, 2, 3]); await waitCounts(3, 2);
  for (const width of [800, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
    await dialog.getByText('2 selecionados', { exact: true }).waitFor();
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.querySelector('.territory-simulation__config').scrollWidth <= el.querySelector('.territory-simulation__config').clientWidth + 1), true);
    await page.screenshot({ path: `tmp/territory-simulation-config-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
    await dialog.locator('.territory-simulation__summary').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `tmp/territory-simulation-result-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Mapa', exact: true }).click();
    await waitComparison(() => Boolean(window.testComparisonMap?.getSource('simulation-comparison')) && !window.testComparisonMap.isMoving());
    await comparisonMap.scrollIntoViewIfNeeded();
    assert.equal(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, `geographic map fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-comparison-map-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
    await dialog.locator('.tm-heading').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `tmp/territory-management-overview-${width}.png`, animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
    assert.equal(await focusDialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.querySelector('.tm-focus-main').scrollWidth <= el.querySelector('.tm-focus-main').clientWidth + 1), true, `focus layout fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-management-manager-${width}.png`, animations: 'disabled' });
    await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
    await page.screenshot({ path: `tmp/territory-management-agency-${width}.png`, animations: 'disabled' });
    await focusDialog.getByRole('button', { name: 'Detalhar loja 13', exact: true }).click();
    await focusDialog.getByRole('heading', { name: 'Classificação de produção', exact: true }).waitFor();
    await page.screenshot({ path: `tmp/territory-management-store-${width}.png`, animations: 'disabled' });
    await focusDialog.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
    await previewControls.getByRole('button', { name: 'Comparar', exact: true }).click();
    await waitCounts(3, 2);
    const previewBox = await previewControls.boundingBox();
    assert.ok(previewBox.x >= 0 && previewBox.x + previewBox.width <= width, `preview controls fit ${width}px`);
    await waitPreviewLayout();
    await page.screenshot({ path: `tmp/territory-main-map-compare-${width}.png`, animations: 'disabled' });
    await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  }
  largeAgency = true; await page.setViewportSize({ width: 1440, height: 1000 }); await page.reload();
  await selectCurrentHierarchy();
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Focar gerência BARREIRAS-CENTRO', exact: true }).click();
  await focusDialog.getByRole('button', { name: 'Detalhar agência 102', exact: true }).click();
  assert.equal(await focusDialog.locator('.tm-store-card').count(), 25);
  await focusDialog.getByRole('button', { name: 'Próxima', exact: true }).click();
  assert.equal(await focusDialog.locator('.tm-store-card').count(), 1);
  await focusDialog.getByRole('textbox', { name: 'Buscar loja da agência', exact: true }).fill('ampliada 26');
  assert.equal(await focusDialog.locator('.tm-store-card').count(), 1);
  assert.equal(await focusDialog.getByRole('button', { name: 'Próxima', exact: true }).count(), 0, 'search resets pagination to the matching result');
  await focusDialog.getByRole('button', { name: 'Detalhar loja 13-26', exact: true }).click();
  await focusDialog.getByRole('heading', { name: 'Loja ampliada 26', exact: true }).waitFor();
  largeAgency = false; failSimulation = true; await page.reload();
  await selectCurrentHierarchy();
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Base da simulação indisponível' }).waitFor();
  failSimulation = false;
  await dialog.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await dialog.getByText('2 selecionados', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  await dialog.getByRole('switch', { name: 'Permitir redução de gerências', exact: false }).click();
  await dialog.getByRole('spinbutton', { name: 'Máximo de gerentes na proposta', exact: true }).fill('1');
  await dialog.getByRole('textbox', { name: 'Raio máximo (km)', exact: true }).fill('400');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__summary').innerText(), /2 → 1/);
  await dialog.getByRole('button', { name: 'Gerentes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Absorvidas', exact: true }).click();
  assert.equal(await dialog.locator('tbody tr').count(), 1);
  await dialog.getByRole('button', { name: /^Focar gerência/ }).click();
  await page.getByText('Gerência absorvida na proposta.', { exact: true }).waitFor();
  assert.equal(await page.locator('.tm-seat-card').count(), 0, 'absorbed manager has no proposed seat');
  await page.getByRole('button', { name: 'Ver gerência no mapa', exact: true }).click();
  assert.equal(await previewControls.getByRole('button', { name: 'Comparar', exact: true }).getAttribute('aria-pressed'), 'true');
  await previewControls.getByRole('button', { name: 'Encerrar prévia', exact: true }).click();
  noisyCoordinates = true; await page.reload();
  await selectCurrentHierarchy();
  await panel.getByRole('button', { name: 'Simular redistribuição', exact: true }).click();
  assert.equal(await dialog.getByRole('switch', { name: 'Desconsiderar coordenadas suspeitas', exact: false }).getAttribute('aria-checked'), 'true');
  await dialog.getByRole('button', { name: 'Revisar lojas com coordenadas suspeitas', exact: true }).click();
  const coordinatePane = dialog.getByLabel('Revisão das lojas sinalizadas', { exact: true });
  await coordinatePane.getByRole('heading', { name: 'Lojas com coordenadas suspeitas', exact: true }).waitFor();
  const waitReviewStores = count => page.waitForFunction(count => window.testCoordinateReviewMap?.getSource('coordinate-review')?.serialize().data.features.filter(point => point.properties.kind === 'store').length === count, count);
  await waitReviewStores(1);
  assert.equal(await dialog.getByText('Configure os critérios e clique em Simular', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).count(), 0, 'coordinate review is available before simulation');
  await coordinatePane.getByRole('textbox', { name: 'Buscar loja sinalizada', exact: true }).fill('inexistente');
  await waitReviewStores(0);
  await coordinatePane.getByRole('textbox', { name: 'Buscar loja sinalizada', exact: true }).fill('revisao 40');
  await waitReviewStores(1);
  await coordinatePane.getByRole('combobox', { name: 'Filtrar gerência das lojas sinalizadas', exact: true }).click();
  await page.getByRole('option', { name: 'BARREIRAS-CENTRO', exact: true }).click();
  await coordinatePane.getByRole('combobox', { name: 'Filtrar agência das lojas sinalizadas', exact: true }).click();
  await page.getByRole('option', { name: '101 - Agência 1', exact: true }).click();
  await waitReviewStores(1);
  await coordinatePane.getByRole('checkbox', { name: 'Selecionar loja review-40 para o mapa', exact: true }).check();
  await coordinatePane.getByRole('button', { name: 'Filtrar selecionadas no mapa', exact: true }).click();
  await waitReviewStores(1);
  await coordinatePane.getByRole('button', { name: 'Limpar seleção', exact: true }).click();
  await waitReviewStores(0);
  await coordinatePane.getByRole('button', { name: 'Mostrar todas filtradas', exact: true }).click();
  await waitReviewStores(1);
  await coordinatePane.getByRole('button', { name: 'Localizar loja review-40 no mapa', exact: true }).click();
  await page.waitForFunction(() => window.testCoordinateReviewMap.getZoom() >= 10.9 && !window.testCoordinateReviewMap.isMoving());
  assert.deepEqual(await page.evaluate(() => window.testCoordinateReviewMap.getSource('coordinate-review').serialize().data.features.find(point => point.properties.kind === 'store').geometry.coordinates), [-62, -4]);
  for (const width of [1440, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await coordinatePane.scrollIntoViewIfNeeded();
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, `coordinate review fits ${width}px`);
    await page.screenshot({ path: `tmp/territory-coordinate-list-map-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await coordinatePane.getByRole('button', { name: 'Voltar à simulação', exact: true }).click();
  await dialog.getByText('Configure os critérios e clique em Simular', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  const review = dialog.locator('.territory-simulation__quality');
  await review.locator('summary').first().click();
  assert.match(await review.innerText(), /1 coordenada suspeita · 1 fora/);
  await review.getByText('review-40 - Loja para revisão 40', { exact: true }).waitFor();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await review.scrollIntoViewIfNeeded();
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await page.screenshot({ path: `tmp/territory-simulation-coordinate-review-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await showSimulationConfiguration(dialog);
  await dialog.getByRole('switch', { name: 'Desconsiderar coordenadas suspeitas', exact: false }).click();
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar Excel', exact: true }).waitFor();
  assert.match(await dialog.locator('.territory-simulation__quality').innerText(), /1 coordenada suspeita · 0 fora/);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log('PASS: management dashboard, full-panel focus, manager/agency/store navigation, search, filters, keyboard, scoped map preview/restore, simulation and 1440/800/390/320px layouts.');
  })();
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser?.close(); await vite?.close();
  await Promise.all([unlink(html).catch(() => {}), unlink(app).catch(() => {})]);
}
