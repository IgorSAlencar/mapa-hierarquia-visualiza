import assert from 'node:assert/strict';
import test from 'node:test';
import { territoryFocusAfterMapChange, territoryKeyAtClick, toggleTerritoryFocus } from './territorySelection.ts';
import type { TerritoryData, TerritoryMapState } from './territoryApi';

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
