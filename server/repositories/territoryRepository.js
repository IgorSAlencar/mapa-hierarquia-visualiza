import { pool } from '../db/sqlServer.js';
import { applyProductionAccessScope } from '../auth/scopeSql.js';
import { territoryFilterKeys } from '../domain/territory.js';
import { preview2027SourceSql } from './preview2027Sql.js';
import { markerStoreTypeSql, portfolioActivitySql } from './storeMarkerSql.js';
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
      CONCAT_WS(N' · ', COALESCE(NULLIF(TRIM(p.DESC_GERENCIA_LIDER), N''), CONCAT(N'Líder ', p.CHAVE_GERENCIA_LIDER)), NULLIF(TRIM(p.NOME_GERENTE_LIDER), N'')) AS nomeCoordenacao,
      p.CHAVE_GERENCIA_SENIOR AS chaveGerenciaArea,
      CONCAT_WS(N' · ', COALESCE(NULLIF(TRIM(p.DESC_GERENCIA_SENIOR), N''), CONCAT(N'Sênior ', p.CHAVE_GERENCIA_SENIOR)), NULLIF(TRIM(p.NOME_GERENTE_SENIOR), N'')) AS nomeGerenciaArea,
      TRY_CONVERT(bigint, p.Cod_ag) AS codAg, TRIM(p.Nome_ag) AS nomeAgencia
    INTO #TerritoryStructure
    ${preview2027SourceSql(request, user)} AND p.CHAVE_GERENCIA_COMERCIAL > 0;`;

  const access = applyProductionAccessScope(request, user, 'ent', 'territoryUser');
  return currentStructureSql(access);
}

export async function fetchTerritorySnapshot({ period, user, chaveGerenciaArea, chaveCoordenacao, preview2027 = false, mapMarkersAt = null }, request = pool.request()) {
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
    ${territoryPointsSql(preview2027, mapMarkersAt)}
  `);
  return { available: Boolean(result.recordsets[0][0]?.available), preview2027,
    optionsStructure: result.recordsets[1], structure: result.recordsets[2], stores: result.recordsets[3],
    storePoints: result.recordsets[4], agencyPoints: result.recordsets[5], coverageVotes: result.recordsets[6] };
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

function territoryPointsSql(preview2027, mapMarkersAt) {
  // Compare anonymous counts nationally before clipping to the authorized selection.
  // Otherwise a single filtered supervisor would inherit the whole country.
  const assignments = preview2027
    ? 'SELECT DISTINCT TRY_CONVERT(bigint, Cod_ag) AS agency, CHAVE_GERENCIA_COMERCIAL AS manager FROM TESTE.dbo.TB_Hierarquia_2027'
    : 'SELECT DISTINCT TRY_CONVERT(bigint, COD_AG) AS agency, CHAVE_SUPERVISAO AS manager FROM MESU..CONS_DISTRIBUICAO_ENTIDADES';
  return `
    SELECT CHAVE_LOJA, MAX(QTD_ATIVOS) AS QTD_ATIVOS INTO #TerritoryIndicators
    FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @territoryPeriod GROUP BY CHAVE_LOJA;

    -- Totais, raios e simulação mantêm o varejo ativo da competência.
    SELECT DISTINCT store.CHAVE_LOJA, store.COD_AG_LOJA, store.CD_MUNIC, store.NOME_LOJA,
      store.MUNICIPIO, store.UF, store.DT_ENCERRAMENTO_BACEN, store.DATA_BLOQUEIO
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
      store.COD_AG_LOJA AS codAg, store.NOME_LOJA AS nome, store.MUNICIPIO AS municipio, store.UF AS uf
    FROM #TerritoryActiveStores store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA;

    -- O mapa pode alternar entre todos os tipos e situações das agências autorizadas.
    -- A simulação só contém lojas já selecionadas pelo indicador do mês anterior.
    SELECT DISTINCT ent.chaveSupervisao, store.CHAVE_LOJA AS chaveLoja, store.COD_AG_LOJA AS codAg,
      ${mapMarkersAt ? portfolioActivitySql('store', mapMarkersAt) : 'CAST(1 AS bit) AS hasPortfolioActivity'},
      ${mapMarkersAt ? markerStoreTypeSql('store') : "N'Varejo'"} AS tipoPosto,
      CONVERT(char(10), store.DT_ENCERRAMENTO_BACEN, 23) AS dataEncerramentoBacen,
      CONVERT(char(10), TRY_CONVERT(date, NULLIF(store.DATA_BLOQUEIO, '')), 23) AS dataBloqueio,
      store.NOME_LOJA AS nome, CAST(coord.LONGITUDE AS float) AS lng, CAST(coord.LATITUDE AS float) AS lat
    FROM ${mapMarkersAt ? 'DATALAKE..DL_BRADESCO_EXPRESSO' : '#TerritoryActiveStores'} store
    INNER JOIN #TerritoryFiltered ent ON ent.codAg = store.COD_AG_LOJA
    INNER JOIN TESTE..TB_COORD_BE_IGOR coord ON coord.CHAVE_LOJA = store.CHAVE_LOJA
    WHERE coord.LONGITUDE IS NOT NULL AND coord.LATITUDE IS NOT NULL
    ORDER BY chaveSupervisao, chaveLoja, codAg;

    SELECT DISTINCT ent.chaveSupervisao, ent.codAg,
      ${preview2027 ? 'ent.nomeAgencia' : 'agency.NOME_AG'} AS nome, UPPER(NULLIF(LTRIM(RTRIM(agency.UF)), '')) AS uf, CAST(agency.LONGITUDE AS float) AS lng, CAST(agency.LATITUDE AS float) AS lat
    FROM #TerritoryFiltered ent
    INNER JOIN TESTE..TB_COORD_AG_IGOR agency ON TRY_CONVERT(bigint, agency.COD_AG) = ent.codAg
    WHERE agency.LONGITUDE IS NOT NULL AND agency.LATITUDE IS NOT NULL;

    DECLARE @cutoff date = DATEADD(month, 1, DATEFROMPARTS(@territoryPeriod / 100, @territoryPeriod % 100, 1));
    WITH assignments AS (${assignments}),
    visible AS (SELECT DISTINCT codAg, chaveSupervisao FROM #TerritoryFiltered)
    SELECT s.CD_MUNIC AS cdMunic, a.manager AS chaveSupervisao, v.codAg,
      COUNT(DISTINCT CASE WHEN i.QTD_ATIVOS > 0 AND TRIM(s.TIPO_POSTO) IN (N'Tradicional',N'Ilha')
        THEN s.CHAVE_LOJA END) AS activeCount,
      COUNT(DISTINCT CASE WHEN s.BE_INAUGURADO = 1
        OR s.DT_ENCERRAMENTO_BACEN < @cutoff OR s.DATA_RETIRADA_EQPTO < @cutoff
        OR (s.COD_BLOQUEIO IN (3,32,45,66,110,130,131,107,117,77,92)
            AND TRY_CONVERT(date, NULLIF(s.DATA_BLOQUEIO, '')) < @cutoff)
        THEN s.CHAVE_LOJA END) AS historyCount
    FROM DATALAKE..DL_BRADESCO_EXPRESSO s
    JOIN assignments a ON a.agency = s.COD_AG_LOJA
    LEFT JOIN visible v ON v.codAg = a.agency AND v.chaveSupervisao = a.manager
    LEFT JOIN #TerritoryIndicators i ON i.CHAVE_LOJA = s.CHAVE_LOJA
    WHERE a.manager > 0 AND a.agency > 0 AND s.CD_MUNIC IS NOT NULL
      AND EXISTS (SELECT 1 FROM #TerritoryIndicators) AND EXISTS (SELECT 1 FROM visible)
    GROUP BY s.CD_MUNIC, a.manager, v.codAg;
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
