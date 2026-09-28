import assert from 'node:assert/strict';
import test from 'node:test';
import { territoryKeyAtClick, toggleTerritoryFocus } from './territorySelection.ts';

test('card and map clicks select, switch and clear the same territory focus', () => {
  const selected = toggleTerritoryFocus(null, 100, 1);
  assert.deepEqual(selected, { key: 100, tick: 1 });
  assert.equal(toggleTerritoryFocus(selected, 100, 2), null);
  assert.deepEqual(toggleTerritoryFocus(selected, 200, 3), { key: 200, tick: 3 });
  const clickedKey = territoryKeyAtClick([200], selected);
  assert.deepEqual(toggleTerritoryFocus(selected, clickedKey!, 4), { key: 200, tick: 4 });
});

test('overlapping polygons allow deselection instead of selecting the owner behind the focused region', () => {
  const selected = { key: 100, tick: 1 };
  assert.equal(territoryKeyAtClick([200, 100, 200], selected), 100);
  assert.equal(toggleTerritoryFocus(selected, territoryKeyAtClick([200, 100], selected)!, 2), null);
  assert.equal(territoryKeyAtClick([200, 100], null), 200);
  assert.equal(territoryKeyAtClick([NaN, 0, -1, 100], null), 100);
  assert.equal(territoryKeyAtClick([], selected), null);
});
