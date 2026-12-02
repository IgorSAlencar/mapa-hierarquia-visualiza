import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const queries = [];
mock.module('../db/sqlServer.js', { namedExports: { pool: { request() {
  return { parameters: {}, input(name, value) { this.parameters[name] = { value }; return this; },
    async query(query) {
      queries.push(query);
      return { recordset: [{ entidadeChave: 92, chaveEntidade: 92, entidadeNome: 'SUPERVISAO 092',
        commercialLevel: 'supervisor', COD_AG: 100, lon: -46, lat: -23, seatUf: ' sp ' }] };
    } };
} } } });
const { getCommercialSeatMapPoints, getCommercialSeatDetail } = await import('../services/mapDataService.js');
const admin = { role: 'admin', isAdmin: true, funcional: '1' };

test('all hierarchy scopes expose the headquarters agency UF without changing the supervision name', async () => {
  for (const hierarchy of [null, { chaveGerenciaArea: 1 }, { chaveCoordenacao: 2 }, { chaveSupervisao: 92 }]) {
    const points = await getCommercialSeatMapPoints({ hierarchy, user: admin });
    assert.equal(points[0].uf, 'SP');
    assert.equal(points[0].nome, 'SUPERVISAO 092');
    assert.match(queries.at(-1), /agency\.COD_AG\) = TRY_CONVERT\(bigint, seatPoints\.COD_AG\)/);
    assert.match(queries.at(-1), /COUNT\(DISTINCT UPPER/);
  }
  const detail = await getCommercialSeatDetail('supervisor', 92, admin);
  assert.equal(detail.seatUf, 'SP');
  assert.equal(detail.entidadeNome, 'SUPERVISAO 092');
  assert.match(queries.at(-1), /agency\.COD_AG\) = TRY_CONVERT\(bigint, person\.COD_AG\)/);
});
