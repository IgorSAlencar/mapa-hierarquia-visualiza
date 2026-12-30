// Application tables are read only. Fixture data stays in transaction-local temp tables.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { fetchAgencyCoordinates } from '../server/repositories/mapDataRepository.js';
import { getAgencyDetail } from '../server/services/mapDataService.js';
import { previousTerritoryPeriod } from '../server/domain/territory.js';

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
    ALTER TABLE #AreaManagers ADD NOME_FUNC nvarchar(100), GUERRA_FUNC nvarchar(100);
    ALTER TABLE #Coordinators ADD NOME_FUNC nvarchar(100), GUERRA_FUNC nvarchar(100);
    ALTER TABLE #Supervisors ADD NOME_FUNC nvarchar(100), GUERRA_FUNC nvarchar(100);
    CREATE TABLE #Entities(COD_AG bigint,CHAVE_GERENCIA_AREA int,CHAVE_COORDENACAO int,CHAVE_SUPERVISAO int,
      DESC_GERENCIA_AREA nvarchar(100),DESC_COORDENACAO nvarchar(100),DESC_SUPERVISAO nvarchar(100));
    INSERT #Entities VALUES (1,10,20,30,'GA','CO','SUP'),(1,10,20,30,'GA','CO','SUP'),(4,10,20,30,'GA','CO','SUP');
    CREATE TABLE #Stores(COD_AG_LOJA bigint,CHAVE_LOJA int,TIPO_POSTO nvarchar(50));
    INSERT #Stores VALUES (1,10,'Tradicional'),(1,10,'Tradicional'),(1,11,'Ilha'),(1,12,'Outro'),
      (1,13,'Ilha'),(1,14,'Tradicional'),(8,15,'Tradicional');
    CREATE TABLE #Indicators(CHAVE_LOJA int,PERIODO int,QTD_ATIVOS int);
    DECLARE @period int = ${previousTerritoryPeriod()};
    INSERT #Indicators VALUES (10,@period,1),(10,@period,1),(11,@period,2),(12,@period,1),
      (13,@period,0),(14,@period-100,1),(15,@period,1);
  `);
  const tables = {
    'TESTE..TB_COORD_AG_IGOR': '#Agencies',
    'PADE.dbo.ESTRUTURA_REDES': '#Units',
    'TESTE..TB_COORD_GA': '#AreaManagers',
    'TESTE..TB_COORD_COORDENADOR': '#Coordinators',
    'TESTE..TB_COORD_SUP': '#Supervisors',
    'MESU..CONS_DISTRIBUICAO_ENTIDADES': '#Entities',
    'DATALAKE..DL_BRADESCO_EXPRESSO': '#Stores',
    'DATAWAREHOUSE..TB_INDICADORES_BE': '#Indicators',
  };
  const requestMock = mock.method(pool, 'request', () => {
    const request = new sql.Request(transaction);
    const query = request.query.bind(request);
    request.query = source => {
      for (const [table, replacement] of Object.entries(tables)) source = source.replaceAll(table, replacement);
      assert.doesNotMatch(source, /\b(?:TESTE|PADE|MESU|DATALAKE|DATAWAREHOUSE)\s*\./i);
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
  const supervisor = { role: 'supervisor', funcional: '300' };
  const detail = await getAgencyDetail('1', supervisor);
  assert.equal(detail.hierarchy.length, 3);
  assert.equal(detail.storeCount, 5);
  assert.equal(detail.activeStorePeriod, previousTerritoryPeriod());
  assert.equal(detail.activeStoreCount, 2, 'distinct active retail stores from the previous month only');
  assert.equal((await getAgencyDetail('4', admin)).activeStoreCount, 0);
  assert.equal(await getAgencyDetail('1', { role: 'supervisor', funcional: '999' }), null);
  await new sql.Request(transaction).query('DELETE FROM #Indicators;');
  assert.equal((await getAgencyDetail('1', admin)).activeStoreCount, null, 'no monthly data is distinct from zero');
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
