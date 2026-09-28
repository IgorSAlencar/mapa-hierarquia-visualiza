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
      NULLIF(LTRIM(RTRIM(supervisor.NOME_FUNC)), '') AS nomeGerenteComercial,
      ent.CHAVE_COORDENACAO AS chaveCoordenacao,
      LTRIM(RTRIM(ent.DESC_COORDENACAO)) AS nomeCoordenacao,
      ent.CHAVE_GERENCIA_AREA AS chaveGerenciaArea,
      LTRIM(RTRIM(ent.DESC_GERENCIA_AREA)) AS nomeGerenciaArea,
      TRY_CONVERT(bigint, ent.COD_AG) AS codAg
    INTO #TerritoryStructure
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES ent
    LEFT JOIN TESTE..TB_COORD_SUP supervisor ON supervisor.CHAVE_SUPERVISAO = ent.CHAVE_SUPERVISAO
    WHERE ent.CHAVE_SUPERVISAO > 0 AND TRY_CONVERT(bigint, ent.COD_AG) > 0
      ${access};

    SELECT * INTO #TerritoryFiltered FROM #TerritoryStructure
    ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''};

    SELECT DISTINCT CHAVE_LOJA, QTD_ATIVOS INTO #TerritoryIndicators
    FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @territoryPeriod;

    -- One store universe for card totals, overview, contours and map markers.
    SELECT DISTINCT store.CHAVE_LOJA, store.COD_AG_LOJA, store.CD_MUNIC, store.NOME_LOJA
    INTO #TerritoryActiveStores
    FROM DATALAKE..DL_BRADESCO_EXPRESSO store
    WHERE LTRIM(RTRIM(store.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
      AND EXISTS (SELECT 1 FROM #TerritoryFiltered ent WHERE ent.codAg = store.COD_AG_LOJA)
      AND EXISTS (SELECT 1 FROM #TerritoryIndicators i
        WHERE i.CHAVE_LOJA = store.CHAVE_LOJA AND i.QTD_ATIVOS > 0);

    SELECT CAST(CASE WHEN EXISTS(SELECT 1 FROM #TerritoryIndicators) THEN 1 ELSE 0 END AS bit) AS available;
    SELECT * FROM #TerritoryStructure;
    SELECT * FROM #TerritoryFiltered;
    SELECT DISTINCT ent.chaveSupervisao, store.CHAVE_LOJA AS chaveLoja, store.CD_MUNIC AS cdMunic
    FROM #TerritoryActiveStores store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA;

    SELECT DISTINCT ent.chaveSupervisao, store.CHAVE_LOJA AS chaveLoja,
      store.NOME_LOJA AS nome, CAST(coord.LONGITUDE AS float) AS lng, CAST(coord.LATITUDE AS float) AS lat
    FROM #TerritoryActiveStores store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA
    INNER JOIN TESTE..TB_COORD_BE_IGOR coord ON coord.CHAVE_LOJA = store.CHAVE_LOJA
    WHERE coord.LONGITUDE IS NOT NULL AND coord.LATITUDE IS NOT NULL;

    SELECT DISTINCT ent.chaveSupervisao, ent.codAg,
      agency.NOME_AG AS nome, CAST(agency.LONGITUDE AS float) AS lng, CAST(agency.LATITUDE AS float) AS lat
    FROM #TerritoryFiltered ent
    INNER JOIN TESTE..TB_COORD_AG_IGOR agency ON TRY_CONVERT(bigint, agency.COD_AG) = ent.codAg
    WHERE agency.LONGITUDE IS NOT NULL AND agency.LATITUDE IS NOT NULL;
  `);
  return { available: Boolean(result.recordsets[0][0]?.available),
    optionsStructure: result.recordsets[1], structure: result.recordsets[2], stores: result.recordsets[3],
    storePoints: result.recordsets[4], agencyPoints: result.recordsets[5] };
}
