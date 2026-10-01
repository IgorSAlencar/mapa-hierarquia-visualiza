import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
let calls = [];
let failAgenda = false;
let rows = [
  { COD_FUNC: 10, NOME_FUNC: 'Maria Silva', CHAVE_SUPERVISAO: 1, DESC_SUPERVISAO: 'Centro', COD_AG: 100, LON: -46, LAT: -23, CHAVE_GERENCIA_AREA: 3, DESC_GERENCIA_AREA: 'Gestão', CHAVE_COORDENACAO: 2, DESC_COORDENACAO: 'Coordenação' },
  { COD_FUNC: 11, NOME_FUNC: 'João Santos', CHAVE_SUPERVISAO: 2, DESC_SUPERVISAO: 'Norte', COD_AG: 101, LON: null, LAT: null, CHAVE_GERENCIA_AREA: 3, DESC_GERENCIA_AREA: 'Gestão', CHAVE_COORDENACAO: 2, DESC_COORDENACAO: 'Coordenação' },
];
mock.module('../db/sqlServer.js', { namedExports: {
  sql: { MAX: -1, NVarChar: () => 'nvarchar', Date: 'date' }, poolConnect: Promise.resolve(),
  pool: { request() {
    const parameters = {};
    return { parameters, input(name, type, value) { parameters[name] = { value: arguments.length === 2 ? type : value }; return this; },
      async query(query) {
        calls.push({ query, parameters });
        if (!parameters.owners) return { recordset: rows };
        if (failAgenda) throw new Error('SQL indisponível');
        return { recordset: [{ COD_FUNC_RESPONSAVEL: 10, CHAVE_SUPERVISAO: 1, routeId: 'route', stopId: 9, name: 'Loja', lng: -48, lat: -22, minutesPerVisit: 40, visitId: 50, plannedDate: new Date('2026-09-30T00:00:00Z'), plannedTime: '09:00', status: 'PENDENTE' }] };
      } };
  } },
} });
const { fetchTeamNowOwners, teamNowAgendaSql } = await import('./teamNowRepository.js');
const { getTeamNow } = await import('../services/teamNowService.js');
const admin = { role: 'admin', isAdmin: true, funcional: '1' };
const now = new Date('2026-09-30T12:00:00Z');
test.beforeEach(() => { calls = []; failAgenda = false; });

test('leitura em lote inclui sede ausente e gerente sem roteiro', async () => {
  const result = await getTeamNow(admin, {}, now);
  assert.equal(calls.length, 2);
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.counts, { seat: 0, visit: 1, travel: 0, unavailable: 1 });
  assert.equal(JSON.parse(calls[1].parameters.owners.value).length, 2);
});
test('gestores consultam apenas o predicado do cargo autenticado', async () => {
  for (const [role, table] of [['gerente_area', 'TB_COORD_GA'], ['coordenador', 'TB_COORD_COORDENADOR']]) {
    calls = [];
    await fetchTeamNowOwners({ role, funcional: '123', isAdmin: false });
    assert.match(calls[0].query, new RegExp(table));
    assert.equal(calls[0].parameters.teamNowActor.value, 123);
  }
});
test('perfis bloqueados não chegam ao banco', async () => {
  await assert.rejects(getTeamNow({ role: 'supervisor' }, {}, now), { status: 403 });
  await assert.rejects(getTeamNow(null, {}, now), { status: 401 });
  assert.equal(calls.length, 0);
});
test('filtros externos são rejeitados antes da consulta de agenda', async () => {
  await assert.rejects(getTeamNow(admin, { chaveSupervisao: '999' }, now), { status: 403 });
  assert.equal(calls.length, 1);
  calls = [];
  const result = await getTeamNow(admin, { chaveSupervisao: '1' }, now);
  assert.equal(result.items.length, 1);
  assert.deepEqual(JSON.parse(calls[1].parameters.owners.value), [{ funcional: '0000010', chaveSupervisao: 1 }]);
});
test('falha de agenda é propagada e não inventa posições na sede', async () => {
  failAgenda = true;
  await assert.rejects(getTeamNow(admin, {}, now), /SQL indisponível/);
});
test('query seleciona versão vigente antes de filtrar cancelamento e considera reagendamentos', () => {
  const query = teamNowAgendaSql(true);
  assert.match(query, /PARTITION BY r.COD_FUNC_RESPONSAVEL, r.DATA_ROTEIRO/);
  assert.match(query, /ORDER BY r.VERSAO DESC, r.CRIADO_EM DESC, r.ID DESC/);
  assert.ok(query.indexOf("r.STATUS_GESTAO = 'ATIVO'") > query.indexOf('WHERE r.rn = 1'));
  assert.match(query, /currentVisit.EH_ATUAL = 1/);
  assert.match(query, /COALESCE\(v.DATA_PLANEJADA, r.DATA_ROTEIRO\)/);
  assert.match(query, /o.funcional = r.COD_FUNC_RESPONSAVEL AND o.chaveSupervisao = r.CHAVE_SUPERVISAO/);
  assert.match(query, /p.ATIVO = 1/);
  assert.match(query, /effectiveDate BETWEEN DATEADD\(DAY, -1, @today\) AND @today/);
  const legacy = teamNowAgendaSql(false);
  assert.doesNotMatch(legacy, /TB_VISITA_TRATATIVA|STATUS_GESTAO|p.ATIVO/);
  assert.match(legacy, /p.HORARIO AS plannedTime/);
});
test('quantidade de gerentes não é limitada a quinze', async () => {
  const previous = rows;
  try {
    rows = Array.from({ length: 30 }, (_, i) => ({ ...previous[0], COD_FUNC: 100 + i, CHAVE_SUPERVISAO: 100 + i }));
    const result = await getTeamNow(admin, {}, now);
    assert.equal(result.items.length, 30);
    assert.equal(JSON.parse(calls[1].parameters.owners.value).length, 30);
  } finally { rows = previous; }
});
