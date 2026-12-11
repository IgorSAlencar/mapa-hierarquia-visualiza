import test from 'node:test';
import assert from 'node:assert/strict';
import { padeHierarchyDisplayRows, padeHierarchyPath, sortPadeHierarchyRows } from './padeHierarchy.ts';
import type { PadeHierarchyRow } from './padeTeam';

const row = (key: number, name: string, monthly: number | null, accumulated: number | null, parentKey: number | null = null): PadeHierarchyRow => {
  const metric = (percentage: number | null) => ({ percentage, target: percentage === null ? null : 100, delivered: percentage, gap: percentage === null ? null : percentage - 100, status: percentage === null ? 'missing_data' as const : 'ok' as const });
  return { entityKey: key, entityType: parentKey === null ? 4 : 3, parentKey, name, label: `Região ${key}`, roleLabel: 'Gerente',
    products: [{ indicator: 272, label: 'Crédito', unit: 'currency_millions', positionIndicator: false,
      monthly: metric(monthly), accumulated: metric(accumulated) }] };
};

test('ordena por nome nas duas direcoes, sem alterar os dados da consulta', () => {
  const rows = [row(1, 'Zélia', 100, 100), row(2, 'Álvaro', 100, 100), row(3, 'Bruno', 100, 100)];
  assert.deepEqual(sortPadeHierarchyRows(rows, 'monthly', { column: 'name', direction: 'asc' }).map((row) => row.entityKey), [2, 3, 1]);
  assert.deepEqual(sortPadeHierarchyRows(rows, 'monthly', { column: 'name', direction: 'desc' }).map((row) => row.entityKey), [1, 3, 2]);
  assert.deepEqual(sortPadeHierarchyRows(rows, 'monthly', null), rows);
  assert.deepEqual(rows.map((row) => row.entityKey), [1, 2, 3]);
});

test('ordena o percentual da visao ativa, mantendo ausentes no fim e desempates estaveis', () => {
  const rows = [row(1, 'Ana', 50, 140), row(2, 'Bruno', 120, 30), row(3, 'Carla', null, null), row(4, 'Diego', 120, 60)];
  assert.deepEqual(sortPadeHierarchyRows(rows, 'monthly', { column: 272, direction: 'desc' }).map((row) => row.entityKey), [2, 4, 1, 3]);
  assert.deepEqual(sortPadeHierarchyRows(rows, 'monthly', { column: 272, direction: 'asc' }).map((row) => row.entityKey), [1, 2, 4, 3]);
  assert.deepEqual(sortPadeHierarchyRows(rows, 'accumulated', { column: 272, direction: 'desc' }).map((row) => row.entityKey), [1, 4, 2, 3]);
  assert.deepEqual(sortPadeHierarchyRows(rows, 'monthly', { column: 337, direction: 'asc' }).map((row) => row.entityKey), [1, 2, 3, 4]);
});

test('caminho de abertura distingue coordenacao e gerente com a mesma chave e preserva pai', () => {
  const parent = row(2, 'Coordenação', 100, 100);
  const child = row(2, 'Gerente', 80, 80, 2);
  assert.deepEqual(padeHierarchyPath([parent, child], child).map((entity) => [entity.entityType, entity.entityKey]), [[4, 2], [3, 2]]);
  assert.deepEqual(padeHierarchyPath([parent, child], parent).map((entity) => [entity.entityType, entity.entityKey]), [[4, 2]]);
  assert.equal('products' in padeHierarchyPath([parent, child], child)[1], false);
  assert.deepEqual(padeHierarchyPath([child], child).map((entity) => entity.entityType), [3]);
});

test('drill-down preserva a posição dos grupos e ordena apenas os filhos de cada coordenação', () => {
  const rows = [row(1, 'Ana', 50, 140), row(10, 'Zélia', 120, 30, 1), row(11, 'Bruno', 60, 110, 1),
    row(2, 'Diego', 130, 80), row(20, 'Carla', 160, 90, 2), row(21, 'André', null, null, 2)];
  const expanded = new Set([1, 2]);
  const displayed = (column: 'name' | number, direction: 'asc' | 'desc', view: 'monthly' | 'accumulated' = 'monthly', order = [1, 2]) =>
    padeHierarchyDisplayRows(rows, view, { column, direction }, 'hierarchy', expanded, order).map((row) => row.entityKey);
  assert.deepEqual(displayed(272, 'desc'), [1, 10, 11, 2, 20, 21]);
  assert.deepEqual(displayed(272, 'asc'), [1, 11, 10, 2, 20, 21]);
  assert.deepEqual(displayed('name', 'asc'), [1, 11, 10, 2, 21, 20]);
  assert.deepEqual(displayed('name', 'desc'), [1, 10, 11, 2, 20, 21]);
  assert.deepEqual(displayed(272, 'desc', 'accumulated'), [1, 11, 10, 2, 20, 21]);
  assert.deepEqual(displayed(272, 'asc', 'monthly', [2, 1]), [2, 20, 21, 1, 11, 10], 'Preserva também a ordem de uma lista ordenada antes de expandir.');
  assert.deepEqual(padeHierarchyDisplayRows(rows, 'monthly', { column: 272, direction: 'desc' }, 'hierarchy', new Set(), null)
    .map((row) => row.entityKey), [2, 1], 'Sem drill-down, ordena as coordenações.');
  assert.deepEqual(rows.map((row) => row.entityKey), [1, 10, 11, 2, 20, 21]);
});

test('lista completa ordena comerciais de todas as coordenações e mantém o caminho de origem', () => {
  const rows = [row(1, 'Ana', 50, 140), row(10, 'Zélia', 120, 30, 1), row(11, 'Bruno', 60, 110, 1),
    row(2, 'Diego', 130, 80), row(20, 'Carla', 160, 90, 2), row(21, 'André', null, null, 2)];
  const displayed = (column: 'name' | number, direction: 'asc' | 'desc', view: 'monthly' | 'accumulated' = 'monthly') =>
    padeHierarchyDisplayRows(rows, view, { column, direction }, 'commercial', new Set([1]), [1, 2]);
  assert.deepEqual(displayed(272, 'desc').map((row) => row.entityKey), [20, 10, 11, 21]);
  assert.deepEqual(displayed(272, 'asc').map((row) => row.entityKey), [11, 10, 20, 21]);
  assert.deepEqual(displayed('name', 'asc').map((row) => row.entityKey), [21, 11, 20, 10]);
  assert.deepEqual(displayed(272, 'desc', 'accumulated').map((row) => row.entityKey), [11, 20, 10, 21]);
  assert.deepEqual(padeHierarchyPath(rows, displayed(272, 'desc')[0]).map((row) => row.entityKey), [2, 20]);
  assert.deepEqual(padeHierarchyDisplayRows([rows[0]], 'monthly', null, 'commercial', new Set(), null), []);
});
