import assert from 'node:assert/strict';
import test from 'node:test';
import { suggestRoute, type RouteSuggestionCandidate, type RouteSuggestionInput, type SuggestionCoordinates } from './routeSuggestion.ts';

function store(id: number, overrides: Partial<RouteSuggestionCandidate> = {}): RouteSuggestionCandidate {
  return {
    id: String(id), name: `Loja ${id}`, coordinates: [-49 + id / 1000, -27],
    dataComplete: true, band: 'alta', commercialScore: 40,
    hasCielo: false, reactivateCielo: true, reactivateCredito: false,
    reactivateNegocio: false, creditWithCielo: false, ...overrides,
  };
}

function input(overrides: Partial<RouteSuggestionInput> = {}): RouteSuggestionInput {
  return {
    origin: [-49, -27], destination: [-48.9, -27], candidates: [store(1), store(2), store(3)],
    territoryRadiusKm: null, priority: 'inteligente', intention: 'rotina',
    startTime: '08:00', endTime: '11:00', maxDetourMinutes: 45, ...overrides,
  };
}

const drive = async (coordinates: SuggestionCoordinates[]) => ({ durationSeconds: (60 + (coordinates.length - 2) * 2) * 60 });

test('inclui destino, duração das visitas e margem na agenda validada por estrada', async () => {
  const calls: SuggestionCoordinates[][] = [];
  const result = await suggestRoute(input(), async coordinates => { calls.push(coordinates); return drive(coordinates); });
  assert.equal(result.status, 'ready');
  assert.equal(result.ids.length, 2);
  assert.equal(result.agendaMinutes, 164);
  assert.equal(result.travelMinutes, 64);
  assert.equal(result.detourMinutes, 4);
  assert.ok(calls.every(coordinates => coordinates.at(-1)?.[0] === -48.9));
  assert.equal(Object.keys(result.reasons).length, 2);
});

test('não usa proximidade em linha reta como confirmação de um desvio viário', async () => {
  const result = await suggestRoute(input({ candidates: [store(1), store(2)] }), async coordinates => {
    if (coordinates.some(point => point[0] === store(1).coordinates[0])) return { durationSeconds: 300 * 60 };
    return { durationSeconds: (coordinates.length === 2 ? 60 : 65) * 60 };
  });
  assert.deepEqual(result.ids, ['2']);
  assert.equal(result.detourMinutes, 5);
});

test('limita o desvio do conjunto, mesmo quando cada visita caberia isoladamente', async () => {
  const result = await suggestRoute(input({ endTime: '18:00' }), async coordinates => ({ durationSeconds: (60 + (coordinates.length - 2) * 30) * 60 }));
  assert.equal(result.ids.length, 1);
  assert.equal(result.detourMinutes, 30);
});

test('o limite de agenda inclui o último trecho até o destino', async () => {
  const result = await suggestRoute(input(), async coordinates => ({ durationSeconds: (coordinates.length === 2 ? 30 : 130) * 60 }));
  assert.equal(result.status, 'empty');
  assert.deepEqual(result.ids, []);
});

test('ignora indicadores incompletos, coordenadas inválidas e lojas fora do raio', async () => {
  const result = await suggestRoute(input({
    territoryRadiusKm: 1,
    candidates: [store(1), store(2, { dataComplete: false }), store(3, { coordinates: [NaN, -27] }), store(1000)],
  }), drive);
  assert.deepEqual(result.ids, ['1']);
});

test('conversão de Cielo exclui lojas que já possuem produção atual', async () => {
  const result = await suggestRoute(input({ priority: 'converter_cielo', candidates: [store(1, { hasCielo: true, commercialScore: 65 }), store(2, { reactivateCielo: false })] }), drive);
  assert.deepEqual(result.ids, ['2']);
  assert.equal(result.reasons['2'], 'Converter Cielo');
});

test('não inventa histórico para a prioridade Sem visita', async () => {
  let called = false;
  const result = await suggestRoute(input({ priority: 'sem_visita' }), async () => { called = true; return null; });
  assert.equal(result.status, 'unsupported-priority');
  assert.equal(called, false);
  assert.deepEqual(result.ids, []);
});

test('falha viária não aplica uma pré-seleção baseada em estimativas', async () => {
  const result = await suggestRoute(input(), async () => null);
  assert.equal(result.status, 'unavailable');
  assert.deepEqual(result.ids, []);
});

test('alteração manual invalida a resposta ainda em andamento', async () => {
  let current = true;
  const result = await suggestRoute(input(), async () => { current = false; return { durationSeconds: 60 }; }, () => current);
  assert.equal(result.status, 'cancelled');
  assert.deepEqual(result.ids, []);
});

test('rejeita horário limite anterior à saída ou horário inválido', async () => {
  for (const endTime of ['07:00', '08:00', '24:00', '12:75', '']) {
    const result = await suggestRoute(input({ endTime }), drive);
    assert.equal(result.status, 'invalid-time');
  }
});

test('limita consultas de estrada e elimina candidatos duplicados', async () => {
  let calls = 0;
  const result = await suggestRoute(input({ endTime: '23:00', candidates: [...Array.from({ length: 100 }, (_, index) => store(index + 1)), store(1)] }), async coordinates => { calls += 1; return drive(coordinates); });
  assert.ok(calls <= 24);
  assert.ok(result.ids.length > 0);
  assert.equal(new Set(result.ids).size, result.ids.length);
});

test('território sem destino limita a agenda sem inventar um retorno à origem', async () => {
  const result = await suggestRoute(input({ destination: null, maxDetourMinutes: 0 }), drive);
  assert.ok(result.ids.length > 0);
  assert.ok(result.agendaMinutes <= 180);
});

test('não completa a sugestão com lojas sem oportunidade comercial', async () => {
  const result = await suggestRoute(input({ candidates: [store(1, { band: 'baixa', commercialScore: 0, reactivateCielo: false })] }), drive);
  assert.equal(result.status, 'empty');
});
