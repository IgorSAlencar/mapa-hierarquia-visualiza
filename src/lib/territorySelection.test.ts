import assert from 'node:assert/strict';
import test from 'node:test';
import { territoryFocusAfterMapChange, territoryKeyAtClick, territoryMarkerScope, toggleTerritoryFocus } from './territorySelection.ts';
import type { TerritoryData, TerritoryMapState } from './territoryApi';
import { territoryHierarchyColors, territoryLegendGroups } from './territoryHierarchyColors.ts';

test('hierarchy colors use keys, stay stable across filters and never replace the manager palette', () => {
  const data = {
    options: { gerencias: [1, 2].map(chave => ({ chave, descricao: 'Área' })),
      coordenacoes: [11, 12, 21].map(chave => ({ chave, descricao: 'Região' })) },
    items: [11, 11, 12, 21].map((chaveCoordenacao, chaveSupervisao) => ({
      chaveSupervisao, chaveCoordenacao, chaveGerenciaArea: Math.floor(chaveCoordenacao / 10), color: '#abc',
    })),
  } as TerritoryData;
  const leaders = territoryHierarchyColors(data, 'coordination')!;
  assert.deepEqual(leaders.groups.map(g => g.managerKeys), [[0, 1], [2], [3]]);
  const checked = [1, 3];
  assert.deepEqual(territoryLegendGroups(data, leaders, checked).map(g => g.managerKeys), [[1], [3]]);
  assert.deepEqual(territoryLegendGroups(data, undefined, checked).map(g => g.key), [1, 3]);
  assert.deepEqual(territoryLegendGroups(data, leaders, []), []);
  assert.deepEqual(checked, [1, 3]);
  assert.equal(new Set(leaders.colorByManager.values()).size, 3);
  const areas = territoryHierarchyColors(data, 'area')!;
  assert.deepEqual(areas.groups.map(g => g.managerKeys), [[0, 1, 2], [3]]);
  assert.equal(new Set(areas.colorByManager.values()).size, 2);
  const narrowed = territoryHierarchyColors({ ...data, items: data.items.slice(3), preview2027: true }, 'coordination')!;
  assert.equal(narrowed.colorByManager.get(3), leaders.colorByManager.get(3));
  assert.equal(territoryHierarchyColors(data, 'commercial'), undefined);
  assert.ok(data.items.every(item => item.color === '#abc'));
});

test('focused markers override bulk visibility in current, proposed and comparison views without changing checked regions', () => {
  const data = { items: [100, 200, 300].map(chaveSupervisao => ({ chaveSupervisao })) } as TerritoryData;
  for (const mode of ['current', 'proposed', 'compare'] as const) {
    const state: TerritoryMapState = { data, selectedKeys: [100, 200], showAllPoints: true, presentation: 'simulation',
      simulationComparison: { mode } as NonNullable<TerritoryMapState['simulationComparison']> };
    assert.deepEqual(territoryMarkerScope(state, { key: 100, tick: 1 }), { managerKey: 100, visibleManagerKeys: [100] });
    assert.deepEqual(territoryMarkerScope(state, { key: 200, tick: 2 }), { managerKey: 200, visibleManagerKeys: [200] });
    assert.deepEqual(territoryMarkerScope(state, null), { managerKey: null, visibleManagerKeys: [100, 200] });
    assert.deepEqual(state.selectedKeys, [100, 200]);
    assert.deepEqual(territoryMarkerScope({ ...state, selectedKeys: [] }, { key: 100, tick: 1 }), { managerKey: null, visibleManagerKeys: [] });
    assert.deepEqual(territoryMarkerScope({ ...state, showAllPoints: false }, { key: 100, tick: 1 }), { managerKey: 100, visibleManagerKeys: [100] });
    assert.deepEqual(territoryMarkerScope({ ...state, showAllPoints: false }, null), { managerKey: null, visibleManagerKeys: [] });
  }
  assert.deepEqual(territoryMarkerScope(null, { key: 100, tick: 1 }), { managerKey: null, visibleManagerKeys: [] });
  assert.deepEqual(territoryMarkerScope({ data, selectedKeys: [100, 999], showAllPoints: true }, { key: 999, tick: 1 }), { managerKey: null, visibleManagerKeys: [100] });
});

test('card and map clicks select, switch and clear the same territory focus', () => {
  const selected = toggleTerritoryFocus(null, 100, 1);
  assert.deepEqual(selected, { key: 100, tick: 1 });
  assert.equal(toggleTerritoryFocus(selected, 100, 2), null);
  assert.deepEqual(toggleTerritoryFocus(selected, 200, 3), { key: 200, tick: 3 });
  const clickedKey = territoryKeyAtClick([200], selected);
  assert.deepEqual(toggleTerritoryFocus(selected, clickedKey!, 4), { key: 200, tick: 4 });
});

test('simulation focus survives current/proposed switches but clears for another scope, baseline or hidden manager', () => {
  const current = { generatedAt: 'current' } as TerritoryData, proposed = { generatedAt: 'proposed' } as TerritoryData;
  const comparison = { current, proposed } as NonNullable<TerritoryMapState['simulationComparison']>;
  const previous: TerritoryMapState = { data: current, selectedKeys: [100], presentation: 'simulation', filterKey: 'scope:simulation', simulationComparison: comparison };
  const next = { ...previous, data: proposed };
  const focus = { key: 100, tick: 1 };
  assert.equal(territoryFocusAfterMapChange(focus, previous, next), focus);
  assert.equal(territoryFocusAfterMapChange(focus, previous, { ...next, filterKey: 'another-scope' }), null);
  assert.equal(territoryFocusAfterMapChange(focus, previous, { ...next, selectedKeys: [] }), null);
  assert.equal(territoryFocusAfterMapChange(focus, previous, { ...next, simulationComparison: { ...comparison, current: { ...current } } }), null);
  assert.equal(territoryFocusAfterMapChange(focus, previous, null), null);
  assert.equal(territoryFocusAfterMapChange(focus, { ...previous, presentation: undefined }, { ...next, presentation: undefined }), null);
});

test('overlapping polygons allow deselection instead of selecting the owner behind the focused region', () => {
  const selected = { key: 100, tick: 1 };
  assert.equal(territoryKeyAtClick([200, 100, 200], selected), 100);
  assert.equal(toggleTerritoryFocus(selected, territoryKeyAtClick([200, 100], selected)!, 2), null);
  assert.equal(territoryKeyAtClick([200, 100], null), 200);
  assert.equal(territoryKeyAtClick([NaN, 0, -1, 100], null), 100);
  assert.equal(territoryKeyAtClick([], selected), null);
});
