import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

let rows = [];
let fail = false;
mock.module('../db/sqlServer.js', { namedExports: { pool: { request() {
  const inputs = {};
  return {
    input(name, value) { inputs[name] = value; return this; },
    async query(query) {
      assert.equal(inputs.chaveLoja, '123');
      assert.equal(inputs.period, 202601);
      assert.equal(inputs.periodStart, '2026-01-01');
      assert.match(query, /A\.CHAVE_LOJA = @chaveLoja/);
      assert.match(query, /QTD_CONTAS_TABLET_POS/);
      assert.match(query, /QTD_CONTA_SALARIO/);
      assert.match(query, /GROUP BY CONVERT\(date, A\.ANO_MES\)/);
      if (fail) throw new Error('SQL indisponível');
      return { recordset: rows };
    },
  };
} } } });
const { fetchStoreAccountsDaily } = await import('./mapDataRepository.js');
test('diário distingue zero, ausência de período, calendário incompleto e falha', async () => {
  rows = [{ day: 1, value: 0 }, { day: 2, value: 7 }];
  assert.deepEqual(await fetchStoreAccountsDaily('123', '2026-01'), { period: '2026-01', available: true, points: [{ day: 1, value: 0 }, { day: 2, value: 7 }] });
  for (const unavailable of [[], [{ day: null, value: 4 }], [{ day: 1, value: 5 }, { day: null, value: 4 }]]) {
    rows = unavailable;
    assert.deepEqual(await fetchStoreAccountsDaily('123', '2026-01'), { period: '2026-01', available: false, points: [] });
  }
  fail = true;
  await assert.rejects(fetchStoreAccountsDaily('123', '2026-01'), /SQL indisponível/);
});
