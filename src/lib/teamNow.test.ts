import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTeamNowUpdatedAt, teamNowGeoJson, type TeamNowItem } from './teamNow.ts';

function item(id: string, position: [number, number] | null): TeamNowItem {
  return { id, position, status: 'seat', owner: { nome: 'Maria Silva' } } as TeamNowItem;
}
test('cada gerente mantém seu marcador, sem bolha numérica, mesmo na mesma posição', () => {
  const result = teamNowGeoJson([item('1', [-46, -23]), item('2', [-46, -23]), item('3', [-47, -22]), item('4', null)], new Map([['1', '#123456']]));
  assert.equal(result.features.length, 3);
  assert.deepEqual(result.features.slice(0, 2).map((feature) => feature.properties!.id), ['1', '2']);
  assert.deepEqual(result.features.slice(0, 2).map((feature) => feature.geometry.coordinates), [[-46, -23], [-46, -23]]);
  assert.equal(result.features[0].properties!.color, '#123456');
  assert.equal(result.features[0].properties!.status, 'seat');
  assert.equal(result.features[0].properties!.count, undefined);
});
test('equipe sem posição não gera marcador inventado', () => {
  assert.deepEqual(teamNowGeoJson([item('1', null)]).features, []);
});

test('atualização mostra apenas hora e minuto em Brasília', () => {
  assert.equal(formatTeamNowUpdatedAt('2026-10-02T00:14:13.000Z'), '21:14');
});
