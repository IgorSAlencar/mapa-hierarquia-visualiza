import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

// Invoked by the SQL integration script with its connection-local fixture.
export async function verifyNotificationGroupingUi(service, user, request, runtimePath) {
  const { chromium } = await import(pathToFileURL(path.resolve(runtimePath)).href);
  const owner = { funcional: '1', nome: 'Maria', chaveSupervisao: 1 };
  const route = {
    id: '11111111-1111-1111-1111-111111111111', nome: 'Roteiro Centro',
    chaveSupervisao: 1, gerenteComercial: 'Maria', owner,
    data: '2026-11-10', plannedDate: '2026-11-10', distanciaKm: 10,
    distanceMeters: 10000, duracaoEstimada: '1h',
    stops: [{ id: 1, ordem: 1, nome: 'Loja de teste', horario: '09:00',
      status: 'pendente', endereco: 'Rua de teste', cep: '01000-000',
      produtoFoco: 'Contas', ultimaVisita: '', proximaAcao: '',
      lat: -23.55, lng: -46.63, currentVisitId: '1', visitStatus: 'PENDENTE' }],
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
      plugins: [{ name: 'notification-grouping-fixture-map', enforce: 'pre', load(id) {
        const filename = id.replaceAll('\\', '/');
        if (filename.endsWith('/src/components/MapComponent.tsx')) return `import React from 'react';
          export default function Map({visitRoute, navigatorOverlays}) {return React.createElement('div',
            {style:{position:'relative',height:'90vh'}},
            React.createElement('output',{'data-testid':'map-route'},visitRoute?.id ?? ''),navigatorOverlays);}`;
        if (filename.endsWith('/src/components/mini-pet/MiniPet.tsx')) return 'export default function MiniPet(){return null;}';
      } }],
    });
    await server.listen();
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('https://**', (route) => route.abort());
    await page.route('**/api/**', async (intercept) => {
      const httpRequest = intercept.request();
      const url = new URL(httpRequest.url());
      const respond = (data) => intercept.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
      if (url.pathname === '/api/auth/me') return respond({ user: { ...owner, role: 'supervisor',
        scope: { supervisoes: [1], coordenacoes: [], gerenciasArea: [] } } });
      if (url.pathname === '/api/notificacoes/contador') return respond({ unread: await service.unreadCount(user) });
      if (url.pathname === '/api/notificacoes') return respond(await service.listNotifications(user,
        Object.fromEntries(url.searchParams)));
      const action = url.pathname.match(/^\/api\/notificacoes\/(\d+)\/acoes$/);
      if (action) return respond(await service.executeNotificationAction(action[1], httpRequest.postDataJSON(),
        { user, get: (name) => httpRequest.headers()[name.toLowerCase()] }));
      if (url.pathname === '/api/roteiros/responsaveis') return respond({ items: [owner] });
      if (url.pathname === `/api/roteiros/${route.id}`) return respond({ route });
      if (url.pathname === '/api/roteiros') return respond({ items: [{ ...route, version: 1,
        savedAt: new Date().toISOString(), createdBy: owner, stopCount: 10, durationMinutes: 60 }] });
      return respond({ items: [], points: [] });
    });
    const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;
    for (const entry of ['bell', 'center']) {
      await request().query("UPDATE #recipients SET STATUS = 'NOVA', LIDA_EM_UTC = NULL");
      await page.goto(entry === 'bell' ? baseUrl : `${baseUrl}/notificacoes`);
      if (entry === 'bell') await page.getByRole('button', { name: '1 notificações não lidas', exact: true }).click();
      const summary = page.getByText(/10 de 10 lojas sem tratativa registrada/);
      await summary.waitFor();
      assert.equal(await summary.count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Registrar visita', exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Reagendar', exact: true }).count(), 0);
      await page.screenshot({ path: `tmp/notification-grouping-${entry}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Ver roteiro', exact: true }).click();
      await page.waitForURL('**/\?**routePanelOnly=1**');
      assert.equal(await page.locator('[data-visit-treatment-drawer]').count(), 0);
      assert.equal(await service.unreadCount(user), 0);
      await page.getByRole('button', { name: 'Ver no mapa', exact: true }).click();
      await page.locator('[data-route-details-panel]').waitFor();
      assert.equal(await page.getByTestId('map-route').textContent(), route.id);
      console.log(`PASS: ${entry} → one summary from SQL → Ver roteiro → route details; whole alert read`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
  }
}
