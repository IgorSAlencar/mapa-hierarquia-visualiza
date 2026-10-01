import assert from 'node:assert/strict';
import test from 'node:test';
import { teamNowGeoJson, type TeamNowItem } from './teamNow.ts';

function item(id: string, position: [number, number] | null): TeamNowItem {
  return { id, position, status: 'seat', owner: { nome: 'Maria Silva' } } as TeamNowItem;
}
test('marcadores coincidentes preservam todos os gerentes selecionáveis', () => {
  const result = teamNowGeoJson([item('1', [-46, -23]), item('2', [-46, -23]), item('3', [-47, -22]), item('4', null)]);
  assert.equal(result.features.length, 2);
  assert.deepEqual(JSON.parse(result.features[0].properties!.ids), ['1', '2']);
  assert.equal(result.features[0].properties!.count, 2);
  assert.equal(result.features[1].properties!.label, 'MS');
});
test('equipe sem posição não gera marcador inventado', () => {
  assert.deepEqual(teamNowGeoJson([item('1', null)]).features, []);
});
