// Real app navigation with simulated API responses and a lightweight map renderer.
// Optional argument: absolute path to a bundled playwright/index.mjs.
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2]
  ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const owner = { funcional: '1', nome: 'Gerente de teste', chaveSupervisao: 1 };
const plannedDate = new Date().toLocaleDateString('en-CA');
const route = {
  id: 'route-1', nome: 'Roteiro da notificação', chaveSupervisao: 1,
  gerenteComercial: owner.nome, data: plannedDate, plannedDate, owner,
  distanciaKm: 10, distanceMeters: 10000, duracaoEstimada: '1h',
  stops: [{
    id: 1, ordem: 1, nome: 'Loja de teste', horario: '09:00', status: 'pendente',
    endereco: 'Rua de teste', cep: '01000-000', produtoFoco: 'Contas',
    ultimaVisita: '', proximaAcao: '', lat: -23.55, lng: -46.63,
    currentVisitId: 'visit-1', visitStatus: 'PENDENTE',
  }],
};
const notification = {
  id: 'notification-1', type: 'VISITA_AGENDADA', priority: 'NORMAL',
  title: 'Visita agendada', message: 'Você tem uma visita agendada.',
  routeId: route.id, visitId: 'visit-1', visitProductId: null,
  destination: { section: 'visitas' }, actions: ['VER_ROTEIRO'],
  createdAt: new Date().toISOString(), deliveryCount: 1, readAt: null, rowVersion: '1',
};
let server;
let browser;
try {
  server = await createServer({
    server: { host: '127.0.0.1', port: 0, open: false },
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''),
      'import.meta.env.VITE_VISITS_TREATMENT_ENABLED': JSON.stringify('true'),
      'import.meta.env.VITE_NOTIFICATIONS_ENABLED': JSON.stringify('true'),
    },
    plugins: [{
      name: 'notification-route-test-renderer', enforce: 'pre',
      load(id) {
        const filename = id.replaceAll('\\', '/');
        if (filename.endsWith('/src/components/MapComponent.tsx')) {
          return `import React from 'react';
            export default function Map({ visitRoute, navigatorOverlays }) {
              return React.createElement('div', {style:{position:'relative',height:'90vh'}},
                React.createElement('output', {'data-testid':'map-route'}, visitRoute?.id ?? ''),
                navigatorOverlays);
            }`;
        }
        if (filename.endsWith('/src/components/mini-pet/MiniPet.tsx')) {
          return 'export default function MiniPet() { return null; }';
        }
      },
    }],
  });
  await server.listen();
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  const actions = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**', (request) => request.abort());
  await page.route('**/api/**', async (request) => {
    const url = new URL(request.request().url());
    const respond = (data) => request.fulfill({
      contentType: 'application/json', body: JSON.stringify(data),
    });
    if (url.pathname === '/api/auth/me') return respond({ user: {
      ...owner, role: 'supervisor', scope: { supervisoes: [1], coordenacoes: [], gerenciasArea: [] },
    } });
    if (url.pathname === '/api/notificacoes/contador') return respond({ unread: 1 });
    if (url.pathname === '/api/notificacoes') return respond({ items: [notification] });
    if (url.pathname === '/api/notificacoes/notification-1/acoes') {
      actions.push(request.request().postDataJSON().action);
      return respond({ notification, destination: notification.destination });
    }
    if (url.pathname === '/api/roteiros/responsaveis') return respond({ items: [owner] });
    if (url.pathname === '/api/roteiros/route-1') return respond({ route });
    if (url.pathname === '/api/roteiros') return respond({ items: [{
      ...route, version: 1, savedAt: new Date().toISOString(), createdBy: owner,
      stopCount: 1, durationMinutes: 60,
    }] });
    return respond({ items: [], points: [] });
  });
  const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;
  const details = page.locator('[data-route-details-panel]');
  const mapRoute = page.getByTestId('map-route');
  const openOnMap = async () => {
    await page.getByRole('button', { name: 'Ver no mapa', exact: true }).click();
    await details.waitFor({ state: 'visible', timeout: 4000 });
    assert.match(await details.innerText(), /Loja de teste/);
    assert.equal(await mapRoute.textContent(), route.id);
    assert.equal(await page.locator('[data-visit-treatment-drawer]').count(), 0);
  };

  // Both notification entry points must open only the sidebar, then allow map details.
  for (const entry of ['bell', 'center']) {
    await page.goto(entry === 'bell' ? baseUrl : `${baseUrl}/notificacoes`);
    if (entry === 'bell') {
      await page.getByRole('button', { name: '1 notificações não lidas', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Ver roteiro', exact: true }).click();
    await page.waitForURL('**/\?**routePanelOnly=1**');
    await page.waitForFunction(() => document.querySelector('[data-testid="map-route"]')?.textContent === 'route-1');
    assert.equal(await details.count(), 0);
    await openOnMap();
    // Selecting the same route again must keep the details usable.
    await openOnMap();
    console.log(`PASS: ${entry} → Ver roteiro → Ver no mapa (same route)`);
  }

  // Existing navigation without a notification must continue working.
  await page.goto(baseUrl);
  await page.getByRole('button', { name: 'Reabrir painel Navegar', exact: true }).click();
  await page.getByRole('button', { name: 'Visitas e Roteiros', exact: true }).click();
  assert.equal(await mapRoute.textContent(), '');
  await openOnMap();
  assert.deepEqual(actions, ['VER_ROTEIRO', 'VER_ROTEIRO']);
  assert.deepEqual(errors, []);
  console.log('PASS: Visitas e Roteiros → Ver no mapa; no browser errors');
} finally {
  await browser?.close();
  await server?.close();
}
