import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTeamNowAccess, buildTeamNow, filterTeamNowOwners, predictTeamMember, scheduleStart, teamNowClock, teamNowFilters } from './teamNow.js';

const owner = { id: '0000010:1', nome: 'Maria Silva', seatName: 'Sede Centro', seatPosition: [-46, -23], chaveSupervisao: 1, chaveCoordenacao: 2, chaveGerenciaArea: 3 };
const visit = (time, extra = {}) => ({ ownerId: owner.id, routeId: 'route', stopId: 1, name: 'Loja Centro', date: '2026-09-30', time, minutesPerVisit: 40, lng: -47, lat: -22, status: 'PENDENTE', ...extra });
const at = (clock) => new Date(`2026-09-30T${clock}:00-03:00`);

test('sem roteiro e antes da primeira visita usa a sede cadastrada', () => {
  assert.equal(predictTeamMember(owner, [], at('08:00')).status, 'seat');
  const result = predictTeamMember(owner, [visit('09:00')], at('08:59'));
  assert.deepEqual(result.position, owner.seatPosition);
  assert.equal(result.nextVisit.startsAtLocal, '2026-09-30T09:00:00');
});
test('início inclusivo, fim exclusivo e retorno após a última visita', () => {
  assert.equal(predictTeamMember(owner, [visit('09:00')], at('09:00')).status, 'visit');
  assert.equal(predictTeamMember(owner, [visit('09:00')], at('09:39')).status, 'visit');
  const ended = predictTeamMember(owner, [visit('09:00')], at('09:40'));
  assert.equal(ended.status, 'seat'); assert.match(ended.reason, /Retorno/);
});
test('intervalo mantém a última loja e início da próxima assume a posição', () => {
  const stops = [visit('09:00'), visit('10:00', { stopId: 2, lng: -48 })];
  const result = predictTeamMember(owner, stops, at('09:40'));
  assert.equal(result.status, 'travel'); assert.deepEqual(result.position, [-47, -22]);
  assert.equal(result.nextVisit.stopId, 2);
  assert.deepEqual(predictTeamMember(owner, stops, at('10:00')).position, [-48, -22]);
});
test('duração antiga ausente adota 40 minutos, duração inválida não indica sede', () => {
  assert.equal(predictTeamMember(owner, [visit('09:00', { minutesPerVisit: null })], at('09:39')).status, 'visit');
  assert.equal(predictTeamMember(owner, [visit('09:00', { minutesPerVisit: 0 })], at('09:00')).status, 'unavailable');
});
test('agenda reagendada usa a data e o horário efetivos', () => {
  assert.equal(predictTeamMember(owner, [visit('09:00', { date: '2026-10-01' })], at('09:00')).status, 'seat');
  assert.equal(predictTeamMember(owner, [visit('09:00')], at('09:00')).status, 'visit');
});
test('horários sobrepostos tornam a posição indisponível; horários adjacentes são válidos', () => {
  const result = predictTeamMember(owner, [visit('09:00'), visit('09:20', { stopId: 2 })], at('09:30'));
  assert.equal(result.status, 'unavailable'); assert.equal(result.position, null); assert.match(result.reason, /sobrepostos/);
  assert.equal(predictTeamMember(owner, [visit('09:00'), visit('09:40', { stopId: 2 })], at('09:40')).currentVisit.stopId, 2);
});
test('visitas excluídas da agenda e paradas inativas não deslocam gerente', () => {
  for (const status of ['CANCELADA', 'NAO_REALIZADA', 'REAGENDADA', 'cancelada', 'nao_realizada']) {
    assert.equal(predictTeamMember(owner, [visit('09:00', { status })], at('09:00')).status, 'seat');
  }
  assert.equal(predictTeamMember(owner, [visit('09:00', { active: false })], at('09:00')).status, 'seat');
});
test('check-in e conclusão preservam sequência prevista pela agenda', () => {
  for (const status of ['REALIZADA', 'EM_ANDAMENTO']) {
    assert.equal(predictTeamMember(owner, [visit('09:00', { status })], at('09:10')).status, 'visit');
    assert.equal(predictTeamMember(owner, [visit('09:00', { status })], at('10:00')).status, 'seat');
  }
});
test('falta de coordenadas não cai para sede; sede ausente não impede visita válida', () => {
  assert.equal(predictTeamMember(owner, [visit('09:00', { lng: null })], at('09:00')).status, 'unavailable');
  assert.equal(predictTeamMember({ ...owner, seatPosition: null }, [], at('09:00')).status, 'unavailable');
  assert.equal(predictTeamMember({ ...owner, seatPosition: null }, [visit('09:00')], at('09:00')).status, 'visit');
});
test('horário malformado torna posição indisponível', () => {
  assert.equal(predictTeamMember(owner, [visit('25:00')], at('09:00')).status, 'unavailable');
});
test('relógio de negócio usa São Paulo mesmo após meia-noite UTC', () => {
  assert.equal(teamNowClock(new Date('2026-10-01T01:00:00Z')).date, '2026-09-30');
});
test('deslocamento +Nd e visitas atravessando meia-noite mantêm posição correta', () => {
  assert.equal(scheduleStart('2026-09-29', '+1d 09:00'), scheduleStart('2026-09-30', '09:00'));
  assert.equal(predictTeamMember(owner, [visit('+1d 09:00', { date: '2026-09-29' })], at('09:00')).status, 'visit');
  assert.equal(predictTeamMember(owner, [visit('23:50', { date: '2026-09-29' })], at('00:10')).status, 'visit');
  assert.equal(predictTeamMember(owner, [visit('23:50', { date: '2026-09-29' })], at('00:30')).status, 'seat');
});
test('contadores incluem gerentes sem roteiro e não misturam responsáveis', () => {
  const result = buildTeamNow([owner, { ...owner, id: 'other' }], [visit('09:00')], at('09:00'));
  assert.deepEqual(result.counts, { seat: 1, visit: 1, travel: 0, unavailable: 0 });
  assert.equal(result.items.length, 2);
});
test('somente os três perfis gestores acessam a visão', () => {
  for (const role of ['admin', 'gerente_area', 'coordenador']) assert.doesNotThrow(() => assertTeamNowAccess({ role }));
  for (const role of ['supervisor', 'unknown']) assert.throws(() => assertTeamNowAccess({ role, isAdmin: true }), { status: 403 });
  assert.throws(() => assertTeamNowAccess(null), { status: 401 });
});
test('filtros validados não ampliam escopo, inclusive tentativas inválidas', () => {
  assert.deepEqual(teamNowFilters({ chaveSupervisao: '1' }), { chaveSupervisao: 1 });
  for (const value of ['x', '1.5', '-1', ['1']]) assert.throws(() => teamNowFilters({ chaveSupervisao: value }), { status: 400 });
  assert.deepEqual(filterTeamNowOwners([owner], { chaveSupervisao: 1 }), [owner]);
  assert.throws(() => filterTeamNowOwners([owner], { chaveCoordenacao: 99 }), { status: 403 });
});
