import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthUser } from './authApi.ts';
import { canViewPadePerformance, formatPadePercentage, formatPadeValue, padeRingProgress } from './padePerformance.ts';

test('administrador nunca ve o hub, mesmo com chaves de supervisao', () => {
  const user = { role: 'supervisor', isAdmin: false } as AuthUser;
  assert.equal(canViewPadePerformance(user), true);
  assert.equal(canViewPadePerformance({ ...user, isAdmin: true }), false);
  assert.equal(canViewPadePerformance({ ...user, role: 'admin' }), false);
  assert.equal(canViewPadePerformance(null), false);
});
test('texto preserva mais de 100%; so o desenho do anel fica limitado', () => {
  assert.equal(formatPadePercentage(182.45), '182,5%');
  assert.equal(padeRingProgress(182.45), 100);
  assert.equal(padeRingProgress(-10), 0);
  assert.equal(formatPadePercentage(null), '—');
});
test('valores completos sem casas decimais preservam quantidades pequenas e valores ausentes', () => {
  assert.equal(formatPadeValue(7, 'quantity_thousands'), '7');
  assert.equal(formatPadeValue(2173000.72, 'currency_millions'), 'R$ 2.173.001');
  assert.equal(formatPadeValue(null, 'currency_millions'), '—');
});
