import assert from 'node:assert/strict';
import test from 'node:test';
import type { VisitRoute } from '../data/visitRoutes.ts';
import { formatRouteTime, getRouteStartTime, routeTimeToMinutes, withRouteDeparture } from './routeSchedule.ts';

function makeRoute(): VisitRoute {
  return {
    id: 'draft', nome: 'Origem → Destino', data: '01/10/2026', plannedDate: '2026-10-01',
    startTime: '10:15', chaveSupervisao: 1, gerenteComercial: 'Gerente', distanciaKm: 30,
    duracaoEstimada: '2h',
    stops: ['10:45', '11:55'].map((horario, index) => ({
      id: index + 1, ordem: index + 1, nome: `Loja ${index + 1}`, horario, status: 'pendente',
      endereco: '', cep: '', produtoFoco: '', ultimaVisita: '', proximaAcao: '', lat: -23, lng: -46,
    })),
  };
}

test('confirma a saída da origem e desloca as visitas preservando seus intervalos', () => {
  const original = makeRoute();
  const updated = withRouteDeparture(original, '2026-10-03', '13:30');
  assert.equal(updated.plannedDate, '2026-10-03');
  assert.equal(updated.startTime, '13:30');
  assert.match(updated.data, /3 de outubro de 2026/);
  assert.deepEqual(updated.stops.map((stop) => stop.horario), ['14:00', '15:10']);
  assert.equal(updated.distanciaKm, original.distanciaKm);
  assert.equal(updated.duracaoEstimada, original.duracaoEstimada);
  assert.equal(original.startTime, '10:15');
  assert.deepEqual(original.stops.map((stop) => stop.horario), ['10:45', '11:55']);
});

test('alterar somente a data mantém os horários das visitas', () => {
  const original = makeRoute();
  const updated = withRouteDeparture(original, '2027-01-01', original.startTime!);
  assert.deepEqual(updated.stops, original.stops);
  assert.equal(updated.plannedDate, '2027-01-01');
});

test('preserva a virada de dia ao adiar e antecipar a saída', () => {
  const updated = withRouteDeparture(makeRoute(), '2026-10-01', '23:45');
  assert.deepEqual(updated.stops.map((stop) => stop.horario), ['+1d 00:15', '+1d 01:25']);
  const earlier = withRouteDeparture(updated, '2026-10-01', '00:00');
  assert.deepEqual(earlier.stops.map((stop) => stop.horario), ['00:30', '01:40']);
  assert.equal(routeTimeToMinutes('+2d 00:15'), 2895);
  assert.equal(formatRouteTime(2895), '+2d 00:15');
});

test('rejeita datas e horários inválidos antes do salvamento', () => {
  for (const date of ['', '2026-02-30', '2026-13-01', '01/10/2026']) {
    assert.throws(() => withRouteDeparture(makeRoute(), date, '08:00'), /data válida/);
  }
  for (const time of ['', '24:00', '08:60', '+1d 08:00']) {
    assert.throws(() => withRouteDeparture(makeRoute(), '2026-10-01', time), /horário válido/);
  }
  assert.equal(withRouteDeparture(makeRoute(), '2028-02-29', '08:00').plannedDate, '2028-02-29');
});

test('rascunhos anteriores mantêm a saída padrão, sem usar a primeira chegada', () => {
  const route = makeRoute();
  delete route.startTime;
  assert.equal(getRouteStartTime(route), '08:00');
  assert.equal(getRouteStartTime(makeRoute()), '10:15');
});
