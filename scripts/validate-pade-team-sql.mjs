// Somente leitura: valida equipe/carteira contra o SQL e a autorizacao HTTP.
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { getPadeTeam, getPadePortfolio } from '../server/repositories/padeTeamRepository.js';
import { getPadePerformance } from '../server/repositories/padeRepository.js';
import { padePaceReference } from '../server/domain/padeTeam.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession, destroySession, SESSION_COOKIE } from '../server/auth/sessionStore.js';
import padeRoutes from '../server/routes/padeRoutes.js';
import mapRoutes from '../server/routes/mapRoutes.js';
import { getStoreAccountsDaily } from '../server/services/mapDataService.js';

const tokens = [];
let server;
const equalNumber = (actual, expected) => assert.ok(Math.abs(actual - expected) < .00011, `${actual} != ${expected}`);
try {
  await poolConnect;
  const users = {};
  for (const [role, table] of [['gerente_area', 'TB_COORD_GA'], ['coordenador', 'TB_COORD_COORDENADOR'], ['supervisor', 'TB_COORD_SUP']]) {
    const { recordset } = await pool.request().query(`SELECT TOP (1) COD_FUNC FROM TESTE..${table} WHERE COD_FUNC IS NOT NULL ORDER BY COD_FUNC`);
    users[role] = { role, funcional: String(recordset[0].COD_FUNC), isAdmin: false, scope: { gerenciasArea: [999999], coordenacoes: [999999], supervisoes: [999999] } };
  }
  for (const role of ['gerente_area', 'coordenador']) {
    const user = users[role];
    const own = await getPadePerformance(user, '2026-09');
    const team = await getPadeTeam(user, { indicator: '272', period: '2026-09' });
    const paceReference = padePaceReference(team.period);
    assert.equal(team.paceApplicable, Boolean(paceReference));
    if (paceReference) {
      const calendarDays = (await pool.request().input('periodStart', sql.VarChar(10), paceReference.periodStart).query(`
        SELECT CAST(DT_REFERENCIA AS date) AS date, QT_DIAS_UTEIS_MES AS dayNumber
        FROM MESU..TB_DIA_UTIL
        WHERE DT_REFERENCIA >= CONVERT(date, @periodStart, 23)
          AND DT_REFERENCIA < DATEADD(month, 1, CONVERT(date, @periodStart, 23));
      `)).recordset;
      const businessDays = calendarDays.filter((day) => day.dayNumber > 0);
      const total = Math.max(...businessDays.map((day) => day.dayNumber));
      const elapsed = Math.max(0, ...businessDays.filter((day) => day.date.toISOString().slice(0, 10) <= paceReference.asOfDate).map((day) => day.dayNumber));
      assert.deepEqual(team.paceCalendar, { asOfDate: paceReference.asOfDate, totalBusinessDays: total,
        elapsedBusinessDays: elapsed, remainingBusinessDays: total - elapsed });
    }
    const ownCredit = own.programs.find((item) => item.indicator === 272);
    assert.deepEqual(team.product.monthly, ownCredit.monthly);
    assert.deepEqual(team.product.accumulated, ownCredit.accumulated);
    assert.ok(team.items.length > 0);
    assert.ok(team.items.every((item) => item.entityType === (role === 'gerente_area' ? 4 : 3)));
    const all = await getPadeTeam(user, { indicator: '272', period: '2026-09', level: 'commercial' });
    assert.ok(all.items.every((item) => item.entityType === 3));
    assert.equal(new Set(all.items.map((item) => item.entityKey)).size, all.items.length);
    for (const item of [...team.items, ...all.items]) {
      const rows = (await pool.request().input('type', sql.Int, item.entityType).input('key', sql.Int, item.entityKey).query(`
        SELECT DT_DATA, SUM(META) AS target, SUM(REALIZADO) AS delivered FROM PADE..TB_SUPERA_2026
        WHERE TIPO_ENTIDADE=@type AND CHAVE=@key AND IND=272 AND DT_DATA IN (20260801,20260901) GROUP BY DT_DATA;
      `)).recordset;
      const august = rows.find((row) => row.DT_DATA === 20260801); const september = rows.find((row) => row.DT_DATA === 20260901);
      equalNumber(item.product.monthly.target, september.target - august.target);
      equalNumber(item.product.monthly.delivered, september.delivered - august.delivered);
      equalNumber(item.product.accumulated.target, september.target);
      equalNumber(item.product.accumulated.delivered, september.delivered);
    }
    const commercial = all.items[0];
    const selection = { entityType: '3', entityKey: String(commercial.entityKey) };
    const child = await getPadeTeam(user, { ...selection, indicator: '280', period: '2026-01' });
    assert.equal(child.items.length, 0);
    assert.deepEqual(child.product.monthly, child.product.accumulated);
    const portfolio = await getPadePortfolio(user, selection);
    const expected = (await pool.request().input('key', sql.Int, commercial.entityKey).query(`
      SELECT COUNT(DISTINCT TRY_CONVERT(bigint,COD_AG)) AS count FROM MESU..CONS_DISTRIBUICAO_ENTIDADES WHERE CHAVE_SUPERVISAO=@key;
      SELECT DISTINCT s.CHAVE_LOJA FROM DATALAKE..DL_BRADESCO_EXPRESSO s
      WHERE s.DT_ENCERRAMENTO_BACEN IS NULL AND LTRIM(RTRIM(s.TIPO_POSTO)) IN (N'Tradicional',N'Ilha')
      AND EXISTS (SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h WHERE h.CHAVE_SUPERVISAO=@key AND TRY_CONVERT(bigint,h.COD_AG)=TRY_CONVERT(bigint,s.COD_AG_LOJA));
    `)).recordsets;
    assert.equal(portfolio.summary.agencyCount, expected[0][0].count);
    assert.deepEqual(portfolio.agencies.flatMap((agency) => agency.stores.map((store) => store.id)).sort(), expected[1].map((row) => String(row.CHAVE_LOJA)).sort());
    for (const agency of portfolio.agencies) assert.ok(agency.managers.some((manager) => manager.entityKey === commercial.entityKey));
    await assert.rejects(getPadeTeam(user, { indicator: '272', entityType: '3', entityKey: '999999' }), { status: 404 });
    await assert.rejects(getPadePortfolio(user, { entityType: '3', entityKey: '999999' }), { status: 404 });
    console.log(`${role}: resultados proprios e equipe conferidos, carteira completa sem exigir producao, janeiro e indicador filho OK.`);
  }

  const app = express(); app.use('/api/pade', requireAuth, padeRoutes);
  app.use('/api/map', requireAuth, mapRoutes);
  server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/pade`;
  const request = (user, path) => { const token = createSession(user); tokens.push(token); return fetch(base + path, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }); };
  for (const endpoint of ['/equipe?indicator=272', '/carteira']) {
    assert.equal((await fetch(base + endpoint)).status, 401);
    assert.equal((await request({ ...users.gerente_area, role: 'admin', isAdmin: true }, endpoint)).status, 403);
    for (const user of [users.gerente_area, users.supervisor]) {
      const allowed = await request(user, endpoint);
      assert.equal(allowed.status, 200); assert.match(allowed.headers.get('cache-control'), /no-store/);
    }
  }
  const supervisorOwn = await getPadeTeam(users.supervisor, { indicator: '272', period: '2026-09' });
  assert.equal(supervisorOwn.entity.entityType, 3);
  assert.deepEqual(supervisorOwn.items, []);
  const supervisorPortfolio = await getPadePortfolio(users.supervisor, {});
  assert.ok(supervisorPortfolio.agencies.length > 0);
  for (const [role, user] of Object.entries(users)) {
    const accounts = await getPadePortfolio(user, { indicator: '270', period: '2026-09' });
    assert.equal(accounts.production.failed, false);
    const stores = accounts.agencies.flatMap((agency) => agency.stores);
    const sample = stores[0];
    const daily = await getStoreAccountsDaily(sample.id, '2026-09', user);
    assert.ok(daily);
    const dailySource = (await pool.request().input('store', sample.id).query(`
      SELECT SUM(ISNULL(QTD_CONTAS_TABLET_POS, 0) + ISNULL(QTD_CONTA_SALARIO, 0)) AS value
      FROM DATAWAREHOUSE..TB_INDICADORES_BE_DIA WHERE CHAVE_LOJA=@store AND PERIODO=202609;
    `)).recordset[0];
    if (daily.available) equalNumber(daily.points.reduce((sum, point) => sum + point.value, 0), Number(dailySource.value ?? 0));
    else console.log(`${role}: base diária indisponível em setembro; gráfico mantém estado indisponível.`);
    const token = createSession(user); tokens.push(token);
    const dailyUrl = base.replace('/api/pade', '/api/map') + `/lojas/${sample.id}/contas-diarias`;
    const headers = { Cookie: `${SESSION_COOKIE}=${token}` };
    assert.equal((await fetch(dailyUrl + '?period=2026-09')).status, 401);
    assert.equal((await fetch(dailyUrl + '?period=2026-13', { headers })).status, 400);
    assert.equal((await fetch(dailyUrl + '?period=2026-09', { headers })).status, 200);
    assert.equal(await getStoreAccountsDaily(sample.id, '2026-09', { ...user, funcional: '-1' }), null);
    const source = await pool.request().input('stores', sql.NVarChar(sql.MAX), JSON.stringify(stores.map((store) => store.id))).query(`
      SELECT CONVERT(varchar(100), A.CHAVE_LOJA) AS id, TRY_CONVERT(int, A.PERIODO) AS period,
        SUM(ISNULL(A.QTD_CONTAS_TABLET_POS, 0) + ISNULL(A.QTD_CONTA_SALARIO, 0)) AS value
      FROM DATAWAREHOUSE..TB_INDICADORES_BE A
      WHERE TRY_CONVERT(int, A.PERIODO) BETWEEN 202601 AND 202609
        AND EXISTS (SELECT 1 FROM OPENJSON(@stores) permitted WHERE TRY_CONVERT(bigint, permitted.value) = A.CHAVE_LOJA)
      GROUP BY A.CHAVE_LOJA, TRY_CONVERT(int, A.PERIODO);
    `);
    for (const store of stores) {
      const history = source.recordset.filter((row) => String(row.id).trim() === store.id);
      if (accounts.production.monthlyReady) equalNumber(store.production.monthly, history.find((row) => row.period === 202609)?.value ?? 0);
      if (accounts.production.accumulatedReady) equalNumber(store.production.accumulated, history.reduce((sum, row) => sum + Number(row.value), 0));
      if (accounts.production.historyReady) assert.equal(store.production.recentProduction, history.some((row) => row.period >= 202606 && row.period < 202609 && Number(row.value) !== 0));
    }
    for (const view of ['monthly', 'accumulated']) {
      if (accounts.production[view].value !== null) equalNumber(accounts.production[view].value, stores.reduce((sum, store) => sum + store.production[view], 0));
    }
    assert.equal((await request(user, '/carteira?indicator=270&period=2026-09')).status, 200);
    assert.equal((await request(user, '/carteira?indicator=270')).status, 400);
    console.log(`${role}: Contas por loja, mensal/acumulado e histórico conferidos com Tablet/POS + conta-salário no SQL (${stores.length} lojas).`);
  }
  const gaAll = await getPadeTeam(users.gerente_area, { indicator: '272', level: 'commercial' });
  const coordAll = await getPadeTeam(users.coordenador, { indicator: '272', level: 'commercial' });
  const outside = gaAll.items.find((item) => !coordAll.items.some((own) => item.entityKey === own.entityKey));
  assert.ok(outside, 'Base de teste deve possuir outra equipe.');
  assert.equal((await request(users.coordenador, `/equipe?indicator=272&entityType=3&entityKey=${outside.entityKey}`)).status, 404);
  assert.equal((await request(users.coordenador, `/carteira?entityType=3&entityKey=${outside.entityKey}`)).status, 404);
  const ownSupervisorKeys = (await pool.request().input('funcional', sql.Int, Number(users.supervisor.funcional)).query(`
    SELECT DISTINCT CHAVE_SUPERVISAO AS entityKey FROM TESTE..TB_COORD_SUP WHERE COD_FUNC = @funcional;
  `)).recordset.map((row) => Number(row.entityKey));
  const outsideSupervisor = gaAll.items.find((item) => !ownSupervisorKeys.includes(item.entityKey));
  assert.ok(outsideSupervisor, 'Base de teste deve possuir outro Gerente Comercial.');
  assert.equal((await request(users.supervisor, `/equipe?indicator=272&entityType=3&entityKey=${outsideSupervisor.entityKey}`)).status, 404);
  assert.equal((await request(users.supervisor, `/carteira?entityType=3&entityKey=${outsideSupervisor.entityKey}`)).status, 404);
  assert.equal((await request(users.gerente_area, '/equipe?indicator=272&entityType=3')).status, 400);
  console.log('HTTP OK: sessao, perfis, chaves fora da equipe, parametros e cache privado. Nenhum dado alterado.');
} finally {
  tokens.forEach(destroySession);
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await pool.close();
}
