// Application tables are read only. Fixture data stays in transaction-local temp tables.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { fetchAgencyCoordinates } from '../server/repositories/mapDataRepository.js';

let transaction;
try {
  await poolConnect;
  transaction = new sql.Transaction(pool);
  await transaction.begin();
  await new sql.Request(transaction).batch(`
    CREATE TABLE #Agencies(COD_AG varchar(50), NOME_AG nvarchar(100), LONGITUDE float, LATITUDE float,
      ENDERECO nvarchar(100), BAIRRO nvarchar(100), CEP varchar(10), MUNICIPIO nvarchar(100), UF char(2));
    INSERT #Agencies(COD_AG,NOME_AG,LONGITUDE,LATITUDE) VALUES
      ('0001',N'Active',-46,-23),('2',N'Closed before snapshot',-46,-23),
      ('3',N'Closed on snapshot',-46,-23),('4',N'Future closure',-47,-24),
      ('5',N'Previous snapshot only',-46,-23),('6',N'PA only',-46,-23),
      ('7',N'Missing network unit',-46,-23),('8',N'Another hierarchy',-46,-23),
      ('9',N'Missing coordinates',NULL,-23);
    CREATE TABLE #Units(COD bigint,COD_AG bigint,TIPO varchar(2),DT_DATA datetime2(0),DT_ENCERRAMENTO datetime2(0),
      CHAVE_GERENCIA_AREA int,CHAVE_COORDENACAO int,CHAVE_SUPERVISAO int);
    INSERT #Units VALUES
      (1,1,'AG','20261206',NULL,10,20,30),(1,1,'AG','20261206',NULL,10,20,30),
      (2,2,'AG','20261206','20261205',10,20,30),(3,3,'AG','20261206','20261206',10,20,30),
      (4,4,'AG','20261206','20270101',10,20,30),(5,5,'AG','20261205',NULL,10,20,30),
      (6,1,'PA','20261206',NULL,10,20,30),(8,8,'AG','20261206',NULL,11,21,31),
      (9,9,'AG','20261206',NULL,10,20,30);
    CREATE TABLE #AreaManagers(COD_FUNC int,CHAVE_GERENCIA_AREA int);
    CREATE TABLE #Coordinators(COD_FUNC int,CHAVE_COORDENACAO int);
    CREATE TABLE #Supervisors(COD_FUNC int,CHAVE_SUPERVISAO int);
    INSERT #AreaManagers VALUES (100,10);
    INSERT #Coordinators VALUES (200,20);
    INSERT #Supervisors VALUES (300,30);
  `);
  const tables = {
    'TESTE..TB_COORD_AG_IGOR': '#Agencies',
    'PADE.dbo.ESTRUTURA_REDES': '#Units',
    'TESTE..TB_COORD_GA': '#AreaManagers',
    'TESTE..TB_COORD_COORDENADOR': '#Coordinators',
    'TESTE..TB_COORD_SUP': '#Supervisors',
  };
  const requestMock = mock.method(pool, 'request', () => {
    const request = new sql.Request(transaction);
    const query = request.query.bind(request);
    request.query = source => {
      for (const [table, replacement] of Object.entries(tables)) source = source.replaceAll(table, replacement);
      assert.doesNotMatch(source, /\b(?:TESTE|PADE|MESU)\s*\./i);
      return query(source);
    };
    return request;
  });
  const codes = async options => (await fetchAgencyCoordinates(options)).map(row => Number(row.COD_AG)).sort((a, b) => a - b);
  const admin = { isAdmin: true };
  assert.deepEqual(await codes({ user: admin }), [1, 4, 8], 'active AG only, latest global snapshot, no duplicate markers');
  assert.deepEqual(await codes(), [1, 4, 8], 'the active filter also applies without a hierarchy or user');
  for (const hierarchy of [
    { chaveGerenciaArea: 10 }, { chaveCoordenacao: 20 }, { chaveSupervisao: 30 },
    { codGerArea: 10 }, { codCoord: 20 }, { codSupervisao: 30 },
  ]) assert.deepEqual(await codes({ user: admin, hierarchy }), [1, 4]);
  assert.deepEqual(await codes({ user: admin, hierarchy: { codAg: 1 } }), [1], 'zero-padded coordinate codes match numeric network codes');
  assert.deepEqual(await codes({ user: admin, hierarchy: { codAg: 2 } }), [], 'selecting a closed agency cannot bypass the filter');
  assert.deepEqual(await codes({ user: admin, hierarchy: { chaveGerenciaArea: 10, chaveSupervisao: 31 } }), []);
  for (const [role, funcional] of [['gerente_area', '100'], ['coordenador', '200'], ['supervisor', '300']]) {
    const user = { role, funcional };
    assert.deepEqual(await codes({ user }), [1, 4], role);
    assert.deepEqual(await codes({ user, hierarchy: { chaveSupervisao: 31 } }), [], 'hierarchy filters cannot widen access');
  }
  assert.deepEqual(await codes({ user: { role: 'supervisor', funcional: '999' } }), []);
  assert.deepEqual(await codes({ user: admin, bbox: { minLng: -47.5, maxLng: -46.5, minLat: -24.5, maxLat: -23.5 } }), [4]);
  const limited = await codes({ user: admin, limit: 1 });
  assert.equal(limited.length, 1);
  assert.ok([1, 4, 8].includes(limited[0]));
  await new sql.Request(transaction).query('DELETE FROM #Units;');
  assert.deepEqual(await codes({ user: admin }), [], 'missing snapshot never falls back to unfiltered coordinates');
  requestMock.mock.restore();
  await transaction.rollback();
  transaction = null;
  console.log('Agency map SQL fixtures OK: snapshot, closures, AG/PA, duplicates, coordinates, hierarchy, access, bbox and limit.');

  const live = await fetchAgencyCoordinates({ user: admin });
  const expected = await pool.request().query(`
    SELECT a.COD_AG FROM TESTE..TB_COORD_AG_IGOR a
    WHERE a.LONGITUDE IS NOT NULL AND a.LATITUDE IS NOT NULL
      AND TRY_CONVERT(bigint,a.COD_AG) IN (
        SELECT COD FROM PADE.dbo.ESTRUTURA_REDES
        WHERE DT_DATA=(SELECT MAX(DT_DATA) FROM PADE.dbo.ESTRUTURA_REDES)
          AND TIPO='AG' AND (DT_ENCERRAMENTO IS NULL OR DT_ENCERRAMENTO>DT_DATA)
      );
  `);
  assert.deepEqual(live.map(row => String(row.COD_AG)).sort(), expected.recordset.map(row => String(row.COD_AG)).sort());
  console.log(`Live agency markers match the organogram active-agency rule: ${live.length} coordinate rows.`);
} finally {
  mock.restoreAll();
  if (transaction) await transaction.rollback().catch(() => {});
  await pool.close();
}
