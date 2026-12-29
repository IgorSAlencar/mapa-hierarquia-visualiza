import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateDistanceRoute, formatDistance, relationshipAgency, toEndpoint } from './distanceAnalysis.ts';
import type { SqlMapPoint } from './mapDataApi.ts';

const store: SqlMapPoint = { id: 'l', nome: 'Loja', kind: 'loja', chaveLoja: '1', codAg: '0020', lngLat: [-46, -23] };
const near: SqlMapPoint = { id: 'a', nome: 'Perto', kind: 'agencia', codAg: '10', lngLat: [-46.01, -23] };
const linked: SqlMapPoint = { id: 'b', nome: 'Vinculada', kind: 'agencia', codAg: '20', lngLat: [-47, -23] };
const origin = toEndpoint(store, 'loja');
const destination = toEndpoint(linked, 'agencia');

test('o vínculo usa COD_AG, ignora loja com o mesmo código e não substitui agência ausente pela mais próxima', () => {
  assert.equal(relationshipAgency([store, near, linked], store.codAg), linked);
  assert.equal(relationshipAgency([store, near], store.codAg), null);
  assert.equal(relationshipAgency([near], ''), null);
});

test('uma consulta fornece geometria, distância e duração com a chave da análise', async () => {
  let calls = 0;
  const geometry = [store.lngLat, near.lngLat, linked.lngLat];
  const result = await calculateDistanceRoute(origin, destination, 'driving', async (key, coords, mode) => {
    calls++;
    assert.equal(key, 'analise-distancia-driving--46.00000--23.00000--47.00000--23.00000');
    assert.equal(mode, 'driving');
    assert.deepEqual(coords, [store.lngLat, linked.lngLat]);
    return { geometry, distanceMeters: 120500, durationSeconds: 5400, legDurationsSeconds: [5400] };
  });
  assert.equal(calls, 1);
  assert.equal(result.route?.routeGeometry, geometry);
  assert.equal(result.route?.destination?.nome, '20 - Vinculada');
  assert.equal(result.route?.duracaoEstimada, '1h 30min');
  assert.equal(formatDistance(result.route!.distanceMeters!), '120,5 km');
});

test('coordenadas iguais ou inválidas não consultam Directions e falhas não criam uma linha reta', async () => {
  for (const point of [origin, { ...origin, lngLat: [NaN, -23] as [number, number] }]) {
    const result = await calculateDistanceRoute(origin, point, 'driving', async () => assert.fail());
    assert.ok(result.error);
  }
  const result = await calculateDistanceRoute(origin, destination, 'driving', async () => null);
  assert.match(result.error!, /dirigindo/);
  assert.equal(result.route, undefined);
});
