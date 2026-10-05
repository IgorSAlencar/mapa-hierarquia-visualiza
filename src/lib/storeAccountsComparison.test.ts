import test from 'node:test';
import assert from 'node:assert/strict';
import { compareAccountsDays, previousAccountsPeriod } from './storeAccountsComparison.ts';

test('mês anterior atravessa a virada do ano', () => {
  assert.equal(previousAccountsPeriod('2026-01'), '2025-12');
  assert.equal(previousAccountsPeriod('2026-09'), '2026-08');
});

test('compara somente dias disponíveis nos dois meses sem fabricar zeros nas lacunas', () => {
  const result = compareAccountsDays([{ day: 1, value: 0 }, { day: 3, value: 8 }], [{ day: 1, value: 2 }, { day: 2, value: 20 }, { day: 3, value: 2 }, { day: 4, value: 50 }]);
  assert.equal(result.commonDays, 2);
  assert.equal(result.currentTotal, 8);
  assert.equal(result.previousTotal, 4);
  assert.equal(result.difference, 4);
  assert.equal(result.percentage, 100);
  assert.equal(result.data[1].value, null);
  assert.equal(result.data[3].value, null);
});

test('base zero permite diferença absoluta mas não percentual infinito', () => {
  const result = compareAccountsDays([{ day: 1, value: 3 }], [{ day: 1, value: 0 }]);
  assert.equal(result.difference, 3);
  assert.equal(result.percentage, null);
});

test('período sem dias em comum não produz uma conclusão de comparação', () => {
  const result = compareAccountsDays([{ day: 2, value: 6 }], [{ day: 1, value: 5 }]);
  assert.equal(result.commonDays, 0);
  assert.equal(result.difference, null);
  assert.equal(result.percentage, null);
  assert.equal(compareAccountsDays([{ day: 1, value: 2 }], []).data[0].comparison, null);
});
