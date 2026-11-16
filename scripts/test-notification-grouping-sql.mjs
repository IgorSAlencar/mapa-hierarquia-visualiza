// Integration coverage using connection-local temporary tables; application data is untouched.
// node --experimental-test-module-mocks scripts/test-notification-grouping-sql.mjs
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';

await poolConnect;
const fixture = new sql.Transaction(pool);
await fixture.begin();
const tables = {
  TB_NOTIFICACAO_USUARIO: '#recipients', TB_NOTIFICACAO: '#notifications',
  ROTEIROS_MAPA: '#routes', ROTEIRO_PARADAS_MAPA: '#stops',
  TB_VISITA_TRATATIVA: '#visits', TB_EVENTO_OUTBOX: '#outbox',
  TB_VISITA_PRODUTO: '#products',
  TB_COORD_COORDENADOR: '#coordinators', CONS_DISTRIBUICAO_ENTIDADES: '#entities',
};
const fixtureSql = (query) => query.replace(/(?:TESTE|MESU)\.\.([A-Z_]+)/g,
  (_match, table) => {
    assert.ok(tables[table], `No fixture for ${table}; refusing access to application tables`);
    return tables[table];
  });
let queue = Promise.resolve();
const request = () => {
  const result = new sql.Request(fixture);
  const query = result.query.bind(result);
  result.query = (text) => {
    queue = queue.catch(() => {}).then(() => query(fixtureSql(text)));
    return queue;
  };
  return result;
};
class FixtureTransaction {
  async begin() {}
  async commit() {}
  async rollback() {}
}
mock.module('../server/db/sqlServer.js', { namedExports: {
  pool: { request }, poolConnect: Promise.resolve(),
  sql: { ...sql, Request: class { constructor() { return request(); } }, Transaction: FixtureTransaction },
} });

try {
  await request().batch(`
    CREATE TABLE #routes (ID uniqueidentifier, NOME nvarchar(100), DATA_ROTEIRO date, STATUS_GESTAO varchar(20));
    CREATE TABLE #stops (ID bigint, ATIVO bit);
    CREATE TABLE #visits (ID bigint, ROTEIRO_ID uniqueidentifier, PARADA_ROTEIRO_ID bigint,
      CHAVE_LOJA nvarchar(100), STATUS varchar(30), EH_ATUAL bit, DATA_PLANEJADA date,
      COD_FUNC_RESPONSAVEL int, NOME_RESPONSAVEL nvarchar(150), CHAVE_SUPERVISAO int);
    CREATE TABLE #notifications (ID bigint DEFAULT 1000, TIPO varchar(60), TITULO nvarchar(200), MENSAGEM nvarchar(1000),
      STATUS varchar(20) DEFAULT 'ATIVA', PRIORIDADE varchar(10), ENTIDADE_TIPO varchar(30), ENTIDADE_ID nvarchar(100),
      ROTEIRO_ID uniqueidentifier, VISITA_ID bigint, VISITA_PRODUTO_ID bigint, CHAVE_LOJA nvarchar(100),
      DESTINO_JSON nvarchar(max), ACOES_JSON nvarchar(max), CRIADO_EM_UTC datetime2 DEFAULT SYSUTCDATETIME(),
      REGRA_ID bigint, CHAVE_DEDUPLICACAO nvarchar(250), ACAO_DESTINO varchar(80), COD_FUNC_ORIGEM int,
      EVENTO_ORIGEM_ID uniqueidentifier, CORRELATION_ID uniqueidentifier,
      DISPONIVEL_EM_UTC datetime2, EXPIRA_EM_UTC datetime2, RESOLVIDA_EM_UTC datetime2,
      RESOLVIDA_POR int, MOTIVO_RESOLUCAO varchar(60));
    CREATE TABLE #recipients (ID bigint DEFAULT 1000, NOTIFICACAO_ID bigint, COD_FUNC_DESTINATARIO int,
      STATUS varchar(20) DEFAULT 'NOVA', PRIMEIRA_ENTREGA_EM_UTC datetime2 DEFAULT SYSUTCDATETIME(),
      ULTIMA_ENTREGA_EM_UTC datetime2 DEFAULT SYSUTCDATETIME(), QTD_ENTREGAS int DEFAULT 1,
      VISUALIZADA_EM_UTC datetime2, LIDA_EM_UTC datetime2, CIENCIA_EM_UTC datetime2,
      ADIADA_ATE_EM_UTC datetime2, QTD_ADIAMENTOS int DEFAULT 0, ACAO_EXECUTADA varchar(80), ACAO_EXECUTADA_EM_UTC datetime2,
      ATUALIZADO_EM_UTC datetime2, ATUALIZADO_POR int, RESOLVIDA_EM_UTC datetime2, VERSAO_LINHA rowversion);
    CREATE TABLE #outbox (EVENTO_ID uniqueidentifier, TIPO_EVENTO varchar(80), AGREGADO_TIPO varchar(30),
      AGREGADO_ID nvarchar(100), PAYLOAD_JSON nvarchar(max), CHAVE_DEDUPLICACAO nvarchar(250),
      CORRELATION_ID uniqueidentifier, OCORRIDO_EM_UTC datetime2);
    CREATE TABLE #products (ID bigint, STATUS_ACOMPANHAMENTO varchar(30));
    CREATE TABLE #coordinators (COD_FUNC int, CHAVE_COORDENACAO int);
    CREATE TABLE #entities (CHAVE_SUPERVISAO int, CHAVE_COORDENACAO int);

    DECLARE @route uniqueidentifier = '11111111-1111-1111-1111-111111111111';
    DECLARE @yesterday date = DATEADD(day, -1, CONVERT(date,
      SYSDATETIMEOFFSET() AT TIME ZONE 'E. South America Standard Time'));
    INSERT INTO #routes VALUES (@route, N'Roteiro Centro', @yesterday, 'ATIVO');
    DECLARE @i int = 1;
    WHILE @i <= 10
    BEGIN
      INSERT INTO #stops VALUES (@i, 1);
      INSERT INTO #visits VALUES (@i, @route, @i, CONCAT('LOJA-', @i), 'PENDENTE', 1, @yesterday, 1, N'Maria', 1);
      INSERT INTO #notifications (ID, TIPO, TITULO, MENSAGEM, STATUS, PRIORIDADE, ENTIDADE_TIPO, ENTIDADE_ID,
        ROTEIRO_ID, VISITA_ID, CHAVE_LOJA, DESTINO_JSON, ACOES_JSON, CRIADO_EM_UTC, DISPONIVEL_EM_UTC)
      VALUES (@i, 'TRATATIVA_PENDENTE', N'Tratativa pendente', N'Loja individual', 'ATIVA', 'ALTA', 'VISITA',
        @i, @route, @i, CONCAT('LOJA-', @i), N'{"visitId":1}', N'["REGISTRAR_VISITA","REAGENDAR"]',
        SYSUTCDATETIME(), SYSUTCDATETIME());
      INSERT INTO #recipients (ID, NOTIFICACAO_ID, COD_FUNC_DESTINATARIO, STATUS,
        PRIMEIRA_ENTREGA_EM_UTC, ULTIMA_ENTREGA_EM_UTC, QTD_ENTREGAS, QTD_ADIAMENTOS)
      VALUES (@i, @i, 1, 'NOVA', SYSUTCDATETIME(), SYSUTCDATETIME(), 1, 0),
        (@i + 100, @i, 2, 'NOVA', SYSUTCDATETIME(), SYSUTCDATETIME(), 1, 0);
      SET @i += 1;
    END;
  `);
  const repository = await import('../server/repositories/notificationsRepository.js');
  const service = await import('../server/services/notificationsService.js');
  const worker = await import('../server/repositories/workerRepository.js');
  const user = { funcional: '1' };
  let page = await service.listNotifications(user, { limit: 1 });
  assert.equal(page.items.length, 1);
  assert.equal(page.nextOffset, null, 'pagination counts groups, not stores');
  assert.equal(page.items[0].pendingStoreCount, 10);
  assert.equal(page.items[0].totalStoreCount, 10);
  assert.match(page.items[0].message, /Roteiro Centro.*10 de 10 lojas sem tratativa/);
  assert.equal(page.items[0].visitId, null);
  assert.deepEqual(page.items[0].actions, ['VER_ROTEIRO', 'ADIAR_LEMBRETE']);
  assert.equal(await service.unreadCount(user), 1);
  console.log('PASS: ten legacy alerts → one route card and one unread alert');

  if (process.argv[2]) {
    const { verifyNotificationGroupingUi } = await import('./test-notification-grouping-ui.mjs');
    await verifyNotificationGroupingUi(service, user, request, process.argv[2]);
    await request().query("UPDATE #recipients SET STATUS = 'NOVA', LIDA_EM_UTC = NULL");
  }

  // A read representative must not hide unread members, including across filters.
  await request().query("UPDATE #recipients SET STATUS = 'LIDA', LIDA_EM_UTC = SYSUTCDATETIME() WHERE ID = 1");
  assert.equal((await service.listNotifications(user, { status: 'NOVA' })).items.length, 1);
  assert.equal((await service.listNotifications(user, { status: 'LIDA' })).items.length, 0);
  page = await service.listNotifications(user);
  const action = await service.executeNotificationAction(page.items[0].id, { action: 'VER_ROTEIRO' }, {
    user, get: () => page.items[0].rowVersion,
  });
  assert.equal(action.notification.status, 'LIDA');
  assert.ok(action.notification.readAt);
  assert.equal(await service.unreadCount(user), 0);
  assert.equal(await service.unreadCount({ funcional: '2' }), 1, 'other recipient is unchanged');
  assert.equal((await service.listNotifications(user, { status: 'LIDA' })).items.length, 1);
  await assert.rejects(service.readNotification(page.items[0].id, user, page.items[0].rowVersion),
    { code: 'ROW_VERSION_MISMATCH' });
  console.log('PASS: route read applies to all members, preserves recipient isolation and version checks');

  page = await service.listNotifications(user);
  const snoozed = await service.snoozeNotification(page.items[0].id,
    { until: new Date(Date.now() + 86400000).toISOString() }, {
      user, get: () => page.items[0].rowVersion,
    });
  assert.equal(snoozed.status, 'ADIADA');
  assert.equal((await service.listNotifications(user)).items.length, 0);
  assert.equal((await service.listNotifications({ funcional: '2' })).items.length, 1);
  await request().query("UPDATE #recipients SET STATUS = 'LIDA', ADIADA_ATE_EM_UTC = NULL WHERE COD_FUNC_DESTINATARIO = 1");
  console.log('PASS: snoozing applies to the route and canonical response remains grouped');

  await request().query("UPDATE #visits SET STATUS = 'REALIZADA' WHERE ID <= 3");
  page = await service.listNotifications(user);
  assert.equal(page.items[0].pendingStoreCount, 7);
  assert.equal(page.items[0].totalStoreCount, 10);
  // Duplicate historical visits, inactive stops and rescheduled future visits cannot inflate the count.
  await request().query(`
    INSERT INTO #visits SELECT 99, ROTEIRO_ID, PARADA_ROTEIRO_ID, CHAVE_LOJA, 'PENDENTE', 0,
      DATA_PLANEJADA, COD_FUNC_RESPONSAVEL, NOME_RESPONSAVEL, CHAVE_SUPERVISAO FROM #visits WHERE ID = 1;
    UPDATE #stops SET ATIVO = 0 WHERE ID = 4;
    UPDATE #visits SET DATA_PLANEJADA = DATEADD(day, 5, DATA_PLANEJADA) WHERE ID = 5;
  `);
  page = await service.listNotifications(user);
  assert.equal(page.items[0].pendingStoreCount, 5);
  assert.equal(page.items[0].totalStoreCount, 9);
  console.log('PASS: live counts exclude treated, historical, inactive and future visits');

  assert.equal(await worker.enqueueOverdueVisitEvents(), 1);
  assert.equal(await worker.enqueueOverdueVisitEvents(), 0, 'worker stages are idempotent per route/date');
  const events = (await request().query('SELECT * FROM #outbox')).recordset;
  const payload = JSON.parse(events[0].PAYLOAD_JSON);
  assert.equal(payload.entityType, 'ROTEIRO');
  assert.equal(payload.visitId, undefined);
  assert.equal(payload.variables.pendingStoreCount, 5);
  assert.deepEqual(payload.recipients, [1]);
  console.log('PASS: overdue worker creates one route event with no individual visit destination');

  await worker.materializeNotification(events[0], {
    ID: 1, TIPO_NOTIFICACAO: 'TRATATIVA_PENDENTE', PRIORIDADE_PADRAO: 'ALTA',
    ACOES_JSON: '["REGISTRAR_VISITA","REAGENDAR"]', ATRASO_INICIAL_MINUTOS: 0, EXPIRACAO_MINUTOS: 10080,
  }, payload, { title: 'Old store template', message: 'Incomplete legacy message' });
  const stored = (await request().query('SELECT * FROM #notifications WHERE ID = 1000')).recordset[0];
  assert.match(stored.MENSAGEM, /Roteiro Centro.*5 lojas sem tratativa/);
  assert.deepEqual(JSON.parse(stored.ACOES_JSON), ['VER_ROTEIRO', 'ADIAR_LEMBRETE']);
  assert.equal(stored.VISITA_ID, null);
  assert.equal((await service.listNotifications(user)).items.length, 1);
  console.log('PASS: materialization uses route content/actions even with old database rule templates');

  // A different route and unrelated notification must retain separate cards.
  await request().query(`
    INSERT INTO #routes SELECT '22222222-2222-2222-2222-222222222222', 'Roteiro Norte', DATA_ROTEIRO, 'ATIVO' FROM #routes;
    INSERT INTO #stops VALUES (20, 1);
    INSERT INTO #visits SELECT 20, '22222222-2222-2222-2222-222222222222', 20, 'LOJA-20', 'PENDENTE', 1,
      DATA_PLANEJADA, 1, 'Maria', 1 FROM #visits WHERE ID = 1;
    INSERT INTO #notifications (ID, TIPO, STATUS, PRIORIDADE, ROTEIRO_ID, VISITA_ID, DISPONIVEL_EM_UTC)
      VALUES (20, 'ATRASO_TRATATIVA_EQUIPE', 'ATIVA', 'CRITICA', '22222222-2222-2222-2222-222222222222', 20, SYSUTCDATETIME()),
      (21, 'PRODUTO_SEM_EVOLUCAO', 'ATIVA', 'ALTA', '11111111-1111-1111-1111-111111111111', 1, SYSUTCDATETIME()),
      (22, 'ATRASO_TRATATIVA_EQUIPE', 'ATIVA', 'CRITICA', '11111111-1111-1111-1111-111111111111', 6, SYSUTCDATETIME());
    INSERT INTO #recipients (ID, NOTIFICACAO_ID, COD_FUNC_DESTINATARIO, STATUS, QTD_ENTREGAS,
      QTD_ADIAMENTOS, PRIMEIRA_ENTREGA_EM_UTC, ULTIMA_ENTREGA_EM_UTC)
      SELECT ID, ID, 1, 'NOVA', 1, 0, SYSUTCDATETIME(), SYSUTCDATETIME() FROM #notifications WHERE ID BETWEEN 20 AND 22;
  `);
  page = await service.listNotifications(user, { limit: 1 });
  assert.equal(page.nextOffset, 1);
  assert.equal((await service.listNotifications(user)).items.length, 3);
  assert.equal(await service.unreadCount(user), 3);
  const firstRoute = (await service.listNotifications(user)).items.find((item) => item.id === '1');
  assert.equal(firstRoute.priority, 'CRITICA');
  assert.equal(firstRoute.pendingStoreCount, 5, 'escalation cannot duplicate a store or route card');
  console.log('PASS: separate routes/products, grouped escalation, and pagination remain correct');

  await request().query("UPDATE #visits SET STATUS = 'REALIZADA' WHERE ROTEIRO_ID = '11111111-1111-1111-1111-111111111111'");
  assert.equal((await service.listNotifications(user)).items.length, 2);
  assert.equal(await service.unreadCount(user), 2);
  await worker.reconcileNotifications();
  await request().query("UPDATE #routes SET STATUS_GESTAO = 'CANCELADO'");
  assert.equal((await repository.fetchNotificationsForUser(1)).length, 0);
  assert.equal(await repository.fetchUnreadNotificationCount(1), 0);
  console.log('PASS: fully treated and canceled routes disappear from feed and counter');
} finally {
  await fixture.rollback();
  await pool.close();
}
