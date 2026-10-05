import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateTeamRoute, canPlanTeamRoutes, generateTeamRoute, teamOwnerKey, validTeamRouteSettings, type TeamRoutePlan, type TeamRouteSettings } from './teamRoutePlanning.ts';
import type { SqlMapPoint } from './mapDataApi.ts';
import type { DrivingRouteResult } from './mapboxDirections.ts';

const settings: TeamRouteSettings = { date: '2026-10-05', startTime: '08:00' };
const plan: TeamRoutePlan = { origin: { id: 'a', label: 'Origem', coordinates: [-46.63, -23.55] }, destination: { id: 'b', label: 'Destino', coordinates: [-46.60, -23.54] }, priority: 'inteligente', radiusKm: null };
const store = (id: string, extra: Partial<SqlMapPoint> = {}): SqlMapPoint => ({ id, chaveLoja: id, nome: `Loja ${id}`, kind: 'loja', lngLat: [-46.62, -23.55], cieloM0: false, creditoM0: false, negocioM0: false, ativoPadeM0: false, propostaValor: false, ...extra });
const measure = async (coordinates: [number, number][]): Promise<DrivingRouteResult> => ({ geometry: coordinates, distanceMeters: (coordinates.length - 1) * 1000, durationSeconds: (coordinates.length - 1) * 300, legDurationsSeconds: coordinates.slice(1).map(() => 300) });

test('somente perfis superiores e administrador acessam o planejamento da equipe', () => {
  assert.equal(canPlanTeamRoutes(null), false);
  assert.equal(canPlanTeamRoutes({ role: 'supervisor', isAdmin: false }), false);
  for (const role of ['coordenador', 'gerente_area', 'admin'] as const) assert.equal(canPlanTeamRoutes({ role, isAdmin: role === 'admin' }), true);
  assert.notEqual(teamOwnerKey({ funcional: '1', nome: 'A', chaveSupervisao: 1 }), teamOwnerKey({ funcional: '1', nome: 'A', chaveSupervisao: 2 }));
});
test('valida data civil e saída sem exigir término ou limite de desvio', () => {
  assert.equal(validTeamRouteSettings(settings), true);
  for (const patch of [{ date: '2026-02-30' }, { date: '' }, { startTime: '25:00' }, { startTime: '' }]) assert.equal(validTeamRouteSettings({ ...settings, ...patch }), false);
});
test('sugestão exclui encerradas, duplicadas, incompletas e a loja de origem e calcula horários reais', async () => {
  const result = await generateTeamRoute({ ...plan, origin: { ...plan.origin, storeKey: 'origin' } }, settings, {
    loadStores: async () => [store('1'), store('1'), store('closed', { dataEncerramentoBacen: '2025-01-01' }), store('pending', { cieloM0: null }), store('origin')], measure,
  });
  assert.deepEqual(result.selectedIds, ['1']);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.route?.stops[0].horario, '08:05');
  assert.equal(result.route?.durationBreakdown?.source, 'calculated');
  assert.equal(result.route?.distanceMeters, 2000);
  assert.equal(result.route?.plannedDate, settings.date);
  assert.equal(result.route?.stops[0].status, 'pendente');
});
test('raio restringe também as lojas disponíveis para edição manual', async () => {
  const result = await generateTeamRoute({ ...plan, destination: null, radiusKm: 5 }, settings, {
    loadStores: async () => [store('near'), store('far', { lngLat: [-47, -24] })], measure,
  });
  assert.deepEqual(result.candidates.map(s => s.id), ['near']);
  assert.equal(result.route?.destination, undefined);
});

test('carrega carteiras de origem e destino mais o corredor viário sem duplicar lojas', async () => {
  const queries: { codAg?: string }[] = [];
  const result = await generateTeamRoute({ ...plan, origin: { ...plan.origin, codAg: '001' }, destination: { ...plan.destination!, codAg: '2' } }, settings, {
    measure,
    loadStores: async query => {
      queries.push(query);
      if (query.codAg === '1') return [store('origin-portfolio', { codAg: '1', lngLat: [-47.2, -23.55] }), store('overlap', { codAg: '1' })];
      if (query.codAg === '2') return [store('destination-portfolio', { codAg: '2', lngLat: [-46, -23.55] })];
      return [store('overlap', { codAg: '001' }), store('corridor'), store('outside', { lngLat: [-47, -24] })];
    },
  });
  assert.deepEqual(queries.map(query => query.codAg), [undefined, '1', '2']);
  assert.equal(result.candidates.length, 4);
  assert.deepEqual(Object.fromEntries(result.candidates.map(store => [store.id, store.routeRole])), {
    overlap: 'origin', corridor: 'corridor', 'origin-portfolio': 'origin', 'destination-portfolio': 'destination',
  });
});

test('mesma agência nos dois pontos só é consultada uma vez e o modo raio mantém seu limite', async () => {
  const queries: { codAg?: string }[] = [];
  const loadStores = async (query: { codAg?: string }) => { queries.push(query); return [store('near', { codAg: '1' })]; };
  const origin = { ...plan.origin, codAg: '001' };
  await generateTeamRoute({ ...plan, origin, destination: { ...plan.destination!, codAg: '1' } }, settings, { measure, loadStores });
  assert.deepEqual(queries.map(query => query.codAg), [undefined, '1']);
  queries.length = 0;
  await generateTeamRoute({ ...plan, origin, destination: null, radiusKm: 5 }, settings, { measure, loadStores });
  assert.deepEqual(queries.map(query => query.codAg), [undefined]);
});
test('respostas antigas não podem substituir uma linha já alterada', async () => {
  let current = true;
  await assert.rejects(generateTeamRoute(plan, settings, { measure, loadStores: async () => { current = false; return [store('1')]; } }, () => current), /substituído/);
});
test('indisponibilidade de estrada não entrega roteiro aproximado como pronto', async () => {
  await assert.rejects(generateTeamRoute(plan, settings, { measure: async () => null, loadStores: async () => [store('1')] }), /estrada/);
});
test('histórico indisponível mantém oportunidades para seleção manual sem inventar sugestão', async () => {
  const result = await generateTeamRoute({ ...plan, priority: 'sem_visita' }, settings, { measure, loadStores: async () => [store('1')] });
  assert.equal(result.route, null);
  assert.match(result.message, /histórico.*não está disponível/);
  assert.equal(result.candidates.length, 1);
});
test('edição valida duplicatas e lojas inexistentes e recalcula a ordem antes de salvar', async () => {
  const result = await generateTeamRoute(plan, settings, { measure, loadStores: async () => [store('1'), store('2')] });
  await assert.rejects(calculateTeamRoute(plan, settings, result.candidates, ['1', '1'], measure), /diferentes/);
  await assert.rejects(calculateTeamRoute(plan, settings, result.candidates, ['missing'], measure), /não está disponível/);
  const edited = await calculateTeamRoute(plan, settings, result.candidates, ['2', '1'], measure);
  assert.deepEqual(edited.stops.map(stop => stop.chaveLoja), ['2', '1']);
  assert.deepEqual(edited.stops.map(stop => stop.horario), ['08:05', '08:50']);
});
test('equipe sugere e permite editar visitas mesmo com grande duração e desvio', async () => {
  const slowMeasure = async (coordinates: [number, number][]) => {
    const driving = await measure(coordinates);
    return { ...driving, durationSeconds: (coordinates.length - 1) * 12 * 3600, legDurationsSeconds: coordinates.slice(1).map(() => 12 * 3600) };
  };
  const result = await generateTeamRoute(plan, settings, { measure: slowMeasure, loadStores: async () => [store('1'), store('2')] });
  assert.equal(result.selectedIds.length, 2);
  assert.equal(result.route?.durationBreakdown?.travelMinutes, 2160);
  const edited = await calculateTeamRoute(plan, { ...settings, startTime: '23:30' }, result.candidates, ['2', '1'], slowMeasure);
  assert.deepEqual(edited.stops.map(stop => stop.horario), ['+1d 11:30', '+2d 00:10']);
});
