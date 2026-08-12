import assert from 'node:assert/strict';
import test from 'node:test';
import { isStoreOpenForRoute } from './routeStoreEligibility.ts';

test('permite no roteiro somente lojas sem data de encerramento BACEN', () => {
  assert.equal(isStoreOpenForRoute({}), true);
  assert.equal(isStoreOpenForRoute({ dataEncerramentoBacen: null }), true);
  assert.equal(isStoreOpenForRoute({ dataEncerramentoBacen: '2026-08-11T00:00:00.000Z' }), false);
  assert.equal(isStoreOpenForRoute({ dataEncerramentoBacen: '' }), false);
  assert.equal(isStoreOpenForRoute(null), false);
});
