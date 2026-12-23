import { pool } from '../db/sqlServer.js';
import { applyProductionAccessScope } from '../auth/scopeSql.js';
import { territoryFilterKeys } from '../domain/territory.js';
import { preview2027SourceSql } from './preview2027Sql.js';
import { fetchProductionHeatmapPeriods, fetchProductionHeatmapStores } from './mapDataRepository.js';
import { averageSimulationProduction, SIMULATION_PRODUCTION_METRICS } from '../domain/territorySimulation.js';

function territoryStructureSql(request, user, preview2027) {
  if (preview2027) return `
    SELECT p.CHAVE_GERENCIA_COMERCIAL AS chaveSupervisao,
      LTRIM(RTRIM(p.DESC_GERENCIA_COMERCIAL)) AS nomeSupervisao,
      LTRIM(RTRIM(sup.NOME_FUNC)) AS nomeGerenteComercial,
      TRY_CONVERT(bigint, sup.COD_AG) AS codAgSede,
      TRY_CONVERT(float, sup.LON) AS seatLng, TRY_CONVERT(float, sup.LAT) AS seatLat,
      p.CHAVE_GERENCIA_LIDER AS chaveCoordenacao,
      CONCAT_WS(N' · ', TRIM(p.DESC_GERENCIA_LIDER), NULLIF(TRIM(p.NOME_GERENTE_LIDER), N'')) AS nomeCoordenacao,
      p.CHAVE_GERENCIA_SENIOR AS chaveGerenciaArea,
      CONCAT_WS(N' · ', TRIM(p.DESC_GERENCIA_SENIOR), NULLIF(TRIM(p.NOME_GERENTE_SENIOR), N'')) AS nomeGerenciaArea,
      TRY_CONVERT(bigint, p.Cod_ag) AS codAg, TRIM(p.Nome_ag) AS nomeAgencia
    INTO #TerritoryStructure
    ${preview2027SourceSql(request, user)} AND p.CHAVE_GERENCIA_COMERCIAL > 0;`;

  const access = applyProductionAccessScope(request, user, 'ent', 'territoryUser');
  return currentStructureSql(access);
}

export async function fetchTerritorySnapshot({ period, user, chaveGerenciaArea, chaveCoordenacao, preview2027 = false }, request = pool.request()) {
  request.input('territoryPeriod', period);
  const filters = [];
  for (const [name, column, value] of [
    ['territoryGa', 'chaveGerenciaArea', chaveGerenciaArea],
    ['territoryCoord', 'chaveCoordenacao', chaveCoordenacao],
  ]) {
    const keys = territoryFilterKeys(value);
    if (keys.length) {
      const parameters = keys.map((key, index) => {
        const parameter = `${name}${index}`;
        request.input(parameter, key);
        return `@${parameter}`;
      });
      filters.push(`${column} IN (${parameters.join(', ')})`);
    }
  }
  const result = await request.query(`
    ${territoryStructureSql(request, user, preview2027)}
    SELECT * INTO #TerritoryFiltered FROM #TerritoryStructure
    ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''};
    ${territoryPointsSql(preview2027)}
  `);
  return { available: Boolean(result.recordsets[0][0]?.available), preview2027,
    optionsStructure: result.recordsets[1], structure: result.recordsets[2], stores: result.recordsets[3],
    storePoints: result.recordsets[4], agencyPoints: result.recordsets[5] };
}

function currentStructureSql(access) {
  return `
    SELECT DISTINCT
      ent.CHAVE_SUPERVISAO AS chaveSupervisao,
      LTRIM(RTRIM(ent.DESC_SUPERVISAO)) AS nomeSupervisao,
      NULLIF(LTRIM(RTRIM(supervisor.NOME_FUNC)), '') AS nomeGerenteComercial,
      NULLIF(LTRIM(RTRIM(coordinator.NOME_FUNC)), '') AS nomeCoordenador,
      NULLIF(LTRIM(RTRIM(areaManager.NOME_FUNC)), '') AS nomeGerenteArea,
      TRY_CONVERT(bigint, supervisor.COD_AG) AS codAgSede,
      NULLIF(LTRIM(RTRIM(seatAgency.NOME_AG)), '') AS nomeAgSede,
      UPPER(NULLIF(LTRIM(RTRIM(seatAgency.UF)), '')) AS seatUf,
      TRY_CONVERT(float, supervisor.LON) AS seatLng,
      TRY_CONVERT(float, supervisor.LAT) AS seatLat,
      ent.CHAVE_COORDENACAO AS chaveCoordenacao,
      LTRIM(RTRIM(ent.DESC_COORDENACAO)) AS nomeCoordenacao,
      ent.CHAVE_GERENCIA_AREA AS chaveGerenciaArea,
      LTRIM(RTRIM(ent.DESC_GERENCIA_AREA)) AS nomeGerenciaArea,
      TRY_CONVERT(bigint, ent.COD_AG) AS codAg
    INTO #TerritoryStructure
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES ent
    LEFT JOIN TESTE..TB_COORD_SUP supervisor ON supervisor.CHAVE_SUPERVISAO = ent.CHAVE_SUPERVISAO
    LEFT JOIN TESTE..TB_COORD_COORDENADOR coordinator ON coordinator.CHAVE_COORDENACAO = ent.CHAVE_COORDENACAO
    LEFT JOIN TESTE..TB_COORD_GA areaManager ON areaManager.CHAVE_GERENCIA_AREA = ent.CHAVE_GERENCIA_AREA
    LEFT JOIN TESTE..TB_COORD_AG_IGOR seatAgency ON TRY_CONVERT(bigint, seatAgency.COD_AG) = TRY_CONVERT(bigint, supervisor.COD_AG)
    WHERE ent.CHAVE_SUPERVISAO > 0 AND TRY_CONVERT(bigint, ent.COD_AG) > 0
      ${access};`;
}

function territoryPointsSql(preview2027) {
  return `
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
    SELECT DISTINCT ent.chaveSupervisao, store.CHAVE_LOJA AS chaveLoja, store.CD_MUNIC AS cdMunic,
      store.COD_AG_LOJA AS codAg, store.NOME_LOJA AS nome
    FROM #TerritoryActiveStores store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA;

    SELECT DISTINCT ent.chaveSupervisao, store.CHAVE_LOJA AS chaveLoja, store.COD_AG_LOJA AS codAg,
      store.NOME_LOJA AS nome, CAST(coord.LONGITUDE AS float) AS lng, CAST(coord.LATITUDE AS float) AS lat
    FROM #TerritoryActiveStores store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA
    INNER JOIN TESTE..TB_COORD_BE_IGOR coord ON coord.CHAVE_LOJA = store.CHAVE_LOJA
    WHERE coord.LONGITUDE IS NOT NULL AND coord.LATITUDE IS NOT NULL;

    SELECT DISTINCT ent.chaveSupervisao, ent.codAg,
      ${preview2027 ? 'ent.nomeAgencia' : 'agency.NOME_AG'} AS nome, UPPER(NULLIF(LTRIM(RTRIM(agency.UF)), '')) AS uf, CAST(agency.LONGITUDE AS float) AS lng, CAST(agency.LATITUDE AS float) AS lat
    FROM #TerritoryFiltered ent
    INNER JOIN TESTE..TB_COORD_AG_IGOR agency ON TRY_CONVERT(bigint, agency.COD_AG) = ent.codAg
    WHERE agency.LONGITUDE IS NOT NULL AND agency.LATITUDE IS NOT NULL;
  `;
}

export async function fetchTerritorySimulationProduction({ period, previousPeriod, storeKeys, agencyKeys, user }) {
  const available = new Set((await fetchProductionHeatmapPeriods()).map(row => Number(row.periodo)));
  const batches = await Promise.all([previousPeriod, period].filter(month => available.has(month)).flatMap(month =>
    Object.entries(SIMULATION_PRODUCTION_METRICS).map(async ([metric, metricId]) => ({
      period: month, metric, rows: await fetchProductionHeatmapStores({ metricId, period: month, storeKeys, user, includeHistory: false }),
    }))));
  const request = pool.request();
  request.input('agencies', JSON.stringify(agencyKeys));
  const result = await request.query(`
    SELECT TRY_CONVERT(bigint, COD_AG) AS id, COUNT(DISTINCT CHAVE_SUPERVISAO) AS owners
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES
    WHERE TRY_CONVERT(bigint, COD_AG) IN (SELECT value FROM OPENJSON(@agencies)) AND CHAVE_SUPERVISAO > 0
    GROUP BY TRY_CONVERT(bigint, COD_AG);
  `);
  return { production: averageSimulationProduction(batches, period, previousPeriod), ownership: result.recordset };
}
