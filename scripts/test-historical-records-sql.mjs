// Integration test against the application's configured SQL Server.
// All writes, including audit and idempotency rows, are rolled back.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { historicalRecordsRepository as repository } from '../server/repositories/historicalRecordsRepository.js';
import { createHistoricalRecordsService } from '../server/services/historicalRecordsService.js';

const rollback = new Error('ROLLBACK_HISTORICAL_INTEGRATION_TEST');
async function counts() {
  return (await pool.request().query(`SELECT
    (SELECT COUNT(*) FROM TESTE..REGISTROS_HISTORICOS) AS records,
    (SELECT COUNT(*) FROM TESTE..REGISTROS_HISTORICOS_PARADAS) AS stops,
    (SELECT COUNT(*) FROM TESTE..REGISTROS_HISTORICOS_AUDITORIA) AS audit`)).recordset[0];
}
try {
  await poolConnect;
  const fixture = (await pool.request().query(`SELECT TOP (1)
      sup.COD_FUNC AS ownerCode, sup.NOME_FUNC AS ownerName, sup.CHAVE_SUPERVISAO AS supervisionKey,
      LTRIM(RTRIM(CONVERT(NVARCHAR(100), be.CHAVE_LOJA))) AS storeKey
    FROM TESTE..TB_COORD_SUP sup
    JOIN MESU..CONS_DISTRIBUICAO_ENTIDADES ent ON ent.CHAVE_SUPERVISAO = sup.CHAVE_SUPERVISAO
    JOIN DATALAKE..DL_BRADESCO_EXPRESSO be ON TRY_CAST(be.COD_AG_LOJA AS BIGINT) = TRY_CAST(ent.COD_AG AS BIGINT)
    WHERE sup.COD_FUNC IS NOT NULL AND be.DT_ENCERRAMENTO_BACEN IS NULL
    ORDER BY sup.COD_FUNC`)).recordset[0];
  assert.ok(fixture, 'É necessária uma loja ativa com GC na base para validar a transação.');
  const user = { role: 'supervisor', funcional: String(fixture.ownerCode).padStart(7, '0'), nome: fixture.ownerName, scope: { supervisoes: [fixture.supervisionKey] } };
  const before = await counts();
  const requestKey = crypto.randomUUID();
  const body = { type: 'VISITA', date: '1900-01-01', stops: [{ storeKey: fixture.storeKey, status: 'REALIZADA', notes: 'Teste transacional: será revertido.' }], confirmedDuplicates: true };
  let testedId;
  try {
    await repository.transaction(async (tx) => {
      const service = createHistoricalRecordsService({ transaction: (handler) => handler(tx) });
      const save = (options = {}) => service.save({ user, body, key: requestKey, ...options });
      const first = await save();
      testedId = first.record.id;
      assert.equal(first.record.version, 1);
      assert.equal(first.record.stops.length, 1);
      assert.equal(first.record.stops[0].startedAt, null);
      assert.deepEqual(first.record.stops[0].products, []);
      assert.equal((await save()).replayed, true);
      await assert.rejects(save({ body: { ...body, date: '1900-01-02' } }), { code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' });
      const updated = await save({ id: testedId, version: '"1"', body: { ...body, type: 'ROTEIRO', name: 'Roteiro transacional', stops: [
        { ...body.stops[0], startedAt: '09:00', endedAt: '09:30', products: ['CREDITO'], commercialResult: 'INTERESSE' },
        { storeKey: fixture.storeKey, status: 'NAO_REALIZADA', reason: 'OUTRO', justification: 'Teste de motivo' },
      ] } });
      assert.equal(updated.record.version, 2);
      assert.deepEqual(updated.record.stops.map((stop) => stop.order), [1, 2]);
      assert.equal(updated.record.stops[0].startedAt, '09:00');
      assert.equal(updated.record.stops[1].justification, 'Teste de motivo');
      await assert.rejects(save({ id: testedId, version: '1' }), { code: 'HISTORICAL_VERSION_CONFLICT' });
      assert.equal((await save()).record.version, 1, 'Replay mantém a resposta original mesmo após correção.');
      assert.equal(await tx.getForUpdate(testedId, { ...user, funcional: '9999999' }), null);
      await assert.rejects(save({ key: crypto.randomUUID(), body: { ...body, confirmedDuplicates: false } }), { code: 'HISTORICAL_DUPLICATES' });
      await assert.rejects(save({ key: crypto.randomUUID(), body: { ...body, stops: [{ ...body.stops[0], storeKey: '__outside_test_portfolio__' }] } }), { code: 'HISTORICAL_STORE_FORBIDDEN' });
      throw rollback;
    }, user);
  } catch (error) { if (error !== rollback) throw error; }
  assert.deepEqual(await counts(), before, 'O teste não pode deixar linhas persistidas.');
  await assert.rejects(repository.get(testedId, user), { code: 'HISTORICAL_NOT_FOUND' });
  const result = await repository.list(user, { from: '1900-01-01', to: '1900-01-01', status: null, ownerCode: null, offset: 0, limit: 30 });
  assert.ok(Array.isArray(result.items));
  assert.ok(!result.items.some((record) => record.id === testedId));
  console.log('SQL OK: criação, paradas, auditoria, replay, correção, conflito, carteira, duplicidade, consulta e rollback. Nenhum registro de teste persistido.');
} finally {
  await pool.close();
}
