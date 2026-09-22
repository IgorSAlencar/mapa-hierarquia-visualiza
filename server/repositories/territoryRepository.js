import { pool } from '../db/sqlServer.js';
import { applyProductionAccessScope } from '../auth/scopeSql.js';

export async function fetchTerritorySnapshot({ period, user, chaveGerenciaArea, chaveCoordenacao }, request = pool.request()) {
  request.input('territoryPeriod', period);
  const access = applyProductionAccessScope(request, user, 'ent', 'territoryUser');
  const filters = [];
  for (const [name, column, value] of [
    ['territoryGa', 'chaveGerenciaArea', chaveGerenciaArea],
    ['territoryCoord', 'chaveCoordenacao', chaveCoordenacao],
  ]) {
    if (value != null) { request.input(name, value); filters.push(`${column} = @${name}`); }
  }
  const result = await request.query(`
    SELECT DISTINCT
      ent.CHAVE_SUPERVISAO AS chaveSupervisao,
      LTRIM(RTRIM(ent.DESC_SUPERVISAO)) AS nomeSupervisao,
      ent.CHAVE_COORDENACAO AS chaveCoordenacao,
      LTRIM(RTRIM(ent.DESC_COORDENACAO)) AS nomeCoordenacao,
      ent.CHAVE_GERENCIA_AREA AS chaveGerenciaArea,
      LTRIM(RTRIM(ent.DESC_GERENCIA_AREA)) AS nomeGerenciaArea,
      TRY_CONVERT(bigint, ent.COD_AG) AS codAg
    INTO #TerritoryStructure
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES ent
    WHERE ent.CHAVE_SUPERVISAO > 0 AND TRY_CONVERT(bigint, ent.COD_AG) > 0
      ${access};

    SELECT * INTO #TerritoryFiltered FROM #TerritoryStructure
    ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''};

    SELECT DISTINCT CHAVE_LOJA, QTD_ATIVOS INTO #TerritoryIndicators
    FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @territoryPeriod;

    SELECT CAST(CASE WHEN EXISTS(SELECT 1 FROM #TerritoryIndicators) THEN 1 ELSE 0 END AS bit) AS available;
    SELECT * FROM #TerritoryStructure;
    SELECT * FROM #TerritoryFiltered;
    SELECT DISTINCT ent.chaveSupervisao, store.CHAVE_LOJA AS chaveLoja, store.CD_MUNIC AS cdMunic
    FROM DATALAKE..DL_BRADESCO_EXPRESSO store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA
    WHERE EXISTS (SELECT 1 FROM #TerritoryIndicators i
      WHERE i.CHAVE_LOJA = store.CHAVE_LOJA AND i.QTD_ATIVOS > 0);
  `);
  return { available: Boolean(result.recordsets[0][0]?.available),
    optionsStructure: result.recordsets[1], structure: result.recordsets[2], stores: result.recordsets[3] };
}
