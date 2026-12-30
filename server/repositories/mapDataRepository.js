import { pool } from '../db/sqlServer.js';
import { employeeProfileColumns } from './employeeProfileSql.js';
import { previousTerritoryPeriod } from '../domain/territory.js';
import { markerStoreTypeSql, portfolioActivitySql } from './storeMarkerSql.js';
import {
  applyAccessScope,
  applyProductionAccessScope,
  accessScopeExistsForEntity,
  productionAccessScopeExistsForEntity,
} from '../auth/scopeSql.js';

import {
  productionCacheMetricSql,
  productionHeatmapPeriodWindow,
  productionMetricSql,
  storeBusinessQuantitySql,
  storeCreditQuantitySql,
  PRODUCTION_OPTIONAL_SOURCE_COLUMNS,
} from '../domain/productionMetrics.js';

let optionalProductionColumnsCache = null;

export async function sourceProductionMetricSql(metricId, indicatorAlias = 'A', consortiumAlias = 'E') {
  if (!['qtdSuper', 'qtdSegDebito', 'segTotal'].includes(metricId)) {
    return productionMetricSql(metricId, indicatorAlias, consortiumAlias);
  }
  // Share the metadata lookup across concurrent store clicks; refresh after schema updates.
  if (!optionalProductionColumnsCache || optionalProductionColumnsCache.expiresAt <= Date.now()) {
    const entry = { expiresAt: Date.now() + 60_000, promise: null };
    entry.promise = pool.request().query(`
      SELECT name
      FROM DATAWAREHOUSE.sys.columns
      WHERE object_id = OBJECT_ID('DATAWAREHOUSE..TB_INDICADORES_BE')
    `).then(result => new Set(result.recordset
      .map(row => String(row.name).toUpperCase())
      .filter(name => PRODUCTION_OPTIONAL_SOURCE_COLUMNS.includes(name))))
      .catch(error => {
        if (optionalProductionColumnsCache === entry) optionalProductionColumnsCache = null;
        throw error;
      });
    optionalProductionColumnsCache = entry;
  }
  return productionMetricSql(metricId, indicatorAlias, consortiumAlias, await optionalProductionColumnsCache.promise);
}

const STORE_MARKERS_TIMEOUT_MS = (() => {
  const value = Number(process.env.STORE_MARKERS_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 600_000;
})();

function applyBboxFilter(request, bbox, lonExpr, latExpr) {
  if (!bbox) return '';
  request.input('minLng', bbox.minLng);
  request.input('maxLng', bbox.maxLng);
  request.input('minLat', bbox.minLat);
  request.input('maxLat', bbox.maxLat);
  return `
    AND ${lonExpr} BETWEEN @minLng AND @maxLng
    AND ${latExpr} BETWEEN @minLat AND @maxLat
  `;
}

function normalizeCodAgParam(codAg) {
  const raw = String(codAg ?? '').trim();
  if (!raw) return '';
  const asNumber = Number(raw.replace(',', '.'));
  if (Number.isFinite(asNumber)) return String(Math.trunc(asNumber));
  return raw;
}

function normalizeStoreSearchParam(search) {
  return String(search ?? '').trim().replace(/\s+/g, ' ');
}

function escapeSqlLike(value) {
  return value.replace(/[\\%_[\]]/g, '\\$&');
}

function applyHierarchyFilter(request, hierarchy = null, escadaAlias = 'esc') {
  if (!hierarchy) return '';
  const clauses = [];
  const mappings = [
    ['chaveGerenciaArea', 'CHAVE_GERENCIA_AREA', 'chaveGerenciaArea'],
    ['chaveCoordenacao', 'CHAVE_COORDENACAO', 'chaveCoordenacao'],
    ['chaveSupervisao', 'CHAVE_SUPERVISAO', 'chaveSupervisao'],
    // Compatibilidade com parâmetros antigos.
    ['codGerArea', 'CHAVE_GERENCIA_AREA', 'codGerArea'],
    ['codCoord', 'CHAVE_COORDENACAO', 'codCoord'],
    ['codSupervisao', 'CHAVE_SUPERVISAO', 'codSupervisao'],
    ['codAg', 'COD_AG', 'codAg'],
  ];
  for (const [field, column, param] of mappings) {
    const value = Number(hierarchy[field]);
    if (!Number.isFinite(value) || value <= 0) continue;
    request.input(param, Math.round(value));
    clauses.push(`${escadaAlias}.${column} = @${param}`);
  }
  if (clauses.length === 0) return '';
  return ` AND ${clauses.join(' AND ')}`;
}

export async function fetchAgencyCoordinates({ bbox = null, limit = null, hierarchy = null, user = null } = {}) {
  const request = pool.request();
  const hasLimit = Number.isFinite(limit) && Number(limit) > 0;
  if (hasLimit) request.input('limit', Math.round(limit));
  const bboxSql = applyBboxFilter(
    request,
    bbox,
    'CAST(a.LONGITUDE AS float)',
    'CAST(a.LATITUDE AS float)'
  );
  const hierarchySql = applyHierarchyFilter(request, hierarchy, 'esc');
  const authSql = applyAccessScope(request, user, 'esc');
  const topSql = hasLimit ? 'TOP (@limit)' : '';
  const result = await request.query(agencyPointsSql({ topSql, bboxSql, hierarchySql, authSql }));
  return result.recordset;
}

function agencyPointsSql({ topSql = '', bboxSql = '', hierarchySql = '', authSql = '', partners = false }) {
  // Same active-agency universe as the organogram, including snapshot hierarchy.
  // EXISTS keeps repeated network rows from multiplying coordinate markers.
  const networkFilterSql = `
    AND EXISTS (
      SELECT 1
      FROM PADE.dbo.ESTRUTURA_REDES AS esc
      WHERE esc.COD = TRY_CONVERT(bigint, a.COD_AG)
        AND esc.TIPO = 'AG'
        AND esc.DT_DATA = (SELECT MAX(DT_DATA) FROM PADE.dbo.ESTRUTURA_REDES)
        AND (esc.DT_ENCERRAMENTO IS NULL OR esc.DT_ENCERRAMENTO > esc.DT_DATA)
      ${hierarchySql}
      ${authSql}
    )
  `;

  return `
    SELECT ${topSql} ${partners ? 'v.codMult,' : ''}
      a.COD_AG AS COD_AG,
      a.NOME_AG AS NOME,
      CAST(a.LONGITUDE AS float) AS lon,
      CAST(a.LATITUDE AS float) AS lat,
      a.ENDERECO,
      a.BAIRRO,
      a.CEP,
      a.MUNICIPIO,
      a.UF
    FROM TESTE..TB_COORD_AG_IGOR AS a
      ${partners ? 'JOIN #Vinculos v ON v.codAg = TRY_CONVERT(bigint, a.COD_AG)' : ''}
    WHERE a.LONGITUDE IS NOT NULL
      AND a.LATITUDE IS NOT NULL
      ${bboxSql}
      ${networkFilterSql}
  `;
}

export async function fetchAgencyDetail({ codAg, user = null }) {
  const request = pool.request();
  request.input('agencyDetailCodAg', String(codAg).trim());
  const activeStorePeriod = previousTerritoryPeriod();
  const activeStoreJoin = activeRetailStoreJoin(request, user, activeStorePeriod);
  const authSql = accessScopeExistsForEntity(
    request,
    user,
    `TRY_CONVERT(bigint, auth_ent.COD_AG) = TRY_CONVERT(bigint, agency.COD_AG)`,
    'auth_ent'
  );

  const result = await request.query(`
    SELECT TOP (1)
      LTRIM(RTRIM(CAST(agency.COD_AG AS NVARCHAR(50)))) AS COD_AG,
      agency.NOME_AG,
      linked.qtdLojas,
      ${activeStoreCountSql},
      hierarchy.CHAVE_SUPERVISAO,
      hierarchy.DESC_SUPERVISAO,
      supervisor.NOME_FUNC AS SUPERVISOR_NOME_FUNC,
      supervisor.GUERRA_FUNC AS SUPERVISOR_GUERRA_FUNC,
      hierarchy.CHAVE_COORDENACAO,
      hierarchy.DESC_COORDENACAO,
      coordinator.NOME_FUNC AS COORDENADOR_NOME_FUNC,
      coordinator.GUERRA_FUNC AS COORDENADOR_GUERRA_FUNC,
      hierarchy.CHAVE_GERENCIA_AREA,
      hierarchy.DESC_GERENCIA_AREA,
      areaManager.NOME_FUNC AS GERENTE_AREA_NOME_FUNC,
      areaManager.GUERRA_FUNC AS GERENTE_AREA_GUERRA_FUNC
    FROM TESTE..TB_COORD_AG_IGOR AS agency
    OUTER APPLY (
      SELECT ${linkedStoreCountsSql(true)}
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
      JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS store
        ON TRY_CONVERT(bigint, store.COD_AG_LOJA) = TRY_CONVERT(bigint, ent.COD_AG)
      ${activeStoreJoin}
      WHERE TRY_CONVERT(bigint, ent.COD_AG) = TRY_CONVERT(bigint, agency.COD_AG)
    ) AS linked
    OUTER APPLY (
      SELECT TOP (1)
        ent.CHAVE_SUPERVISAO,
        ent.DESC_SUPERVISAO,
        ent.CHAVE_COORDENACAO,
        ent.DESC_COORDENACAO,
        ent.CHAVE_GERENCIA_AREA,
        ent.DESC_GERENCIA_AREA
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
      WHERE TRY_CONVERT(bigint, ent.COD_AG) = TRY_CONVERT(bigint, agency.COD_AG)
      ORDER BY ent.CHAVE_SUPERVISAO, ent.CHAVE_COORDENACAO, ent.CHAVE_GERENCIA_AREA
    ) AS hierarchy
    LEFT JOIN TESTE..TB_COORD_SUP AS supervisor
      ON supervisor.CHAVE_SUPERVISAO = hierarchy.CHAVE_SUPERVISAO
    LEFT JOIN TESTE..TB_COORD_COORDENADOR AS coordinator
      ON coordinator.CHAVE_COORDENACAO = hierarchy.CHAVE_COORDENACAO
    LEFT JOIN TESTE..TB_COORD_GA AS areaManager
      ON areaManager.CHAVE_GERENCIA_AREA = hierarchy.CHAVE_GERENCIA_AREA
    WHERE TRY_CONVERT(bigint, agency.COD_AG) = TRY_CONVERT(bigint, @agencyDetailCodAg)
      ${authSql}
  `);

  const row = result.recordset[0];
  return row ? { ...row, activeStorePeriod } : null;
}

// Sem carga na competência, a quantidade de ativas é desconhecida, inclusive em agências sem lojas.
const activeStoreCountSql = `CASE WHEN EXISTS (
  SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @activeStorePeriod
) THEN linked.qtdLojasAtivas END AS qtdLojasAtivas`;

function linkedStoreCountsSql(includeActive) {
  const key = 'LTRIM(RTRIM(CONVERT(NVARCHAR(100), store.CHAVE_LOJA)))';
  return `COUNT(DISTINCT ${key}) AS qtdLojas
    ${includeActive ? `, COUNT(DISTINCT CASE WHEN indicator.CHAVE_LOJA IS NOT NULL
      THEN ${key} END) AS qtdLojasAtivas` : ''}`;
}

// Critério comum aos cards de agência, supervisão e rede de parceiros.
function activeRetailStoreJoin(request, user, period) {
  request.input('activeStorePeriod', period);
  return `
      LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS indicator
        ON indicator.CHAVE_LOJA = store.CHAVE_LOJA
        AND indicator.PERIODO = @activeStorePeriod AND indicator.QTD_ATIVOS > 0
        AND LTRIM(RTRIM(store.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
        AND TRY_CONVERT(bigint, ent.COD_AG) > 0
        ${applyProductionAccessScope(request, user, 'ent')}`;
}

/** Mesmo caminho de autorização das lojas. O vínculo pode envolver mais de uma agência. */
export async function fetchPartnerCoordinates({ hierarchy, user }) {
  if (!user || (!user.isAdmin && !(Number(user.funcional) > 0))) throw new Error('Sessão inválida.');
  const request = pool.request();
  const hierarchySql = applyHierarchyFilter(request, hierarchy, 'ent');
  const authSql = applyAccessScope(request, user, 'ent');
  const activeStoreJoin = activeRetailStoreJoin(request, user, previousTerritoryPeriod());
  // Só o administrador sem filtro pode consultar cadastros sem agência.
  const scope = user.isAdmin && !hierarchy ? '' :
    'AND EXISTS (SELECT 1 FROM #Vinculos v WHERE v.codMult = p.COD_MULT)';
  const result = await request.query(`
    SELECT store.COD_MULT AS codMult, store.COD_AG_LOJA AS codAg,
           MAX(store.NOME_AG) AS nomeAg, MAX(ent.DESC_SUPERVISAO) AS supervisao,
           COUNT(DISTINCT store.CHAVE_LOJA) AS storeCount,
           COUNT(DISTINCT CASE WHEN indicator.CHAVE_LOJA IS NOT NULL THEN store.CHAVE_LOJA END) AS activeCount
    INTO #Vinculos
    FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO store
    JOIN MESU.dbo.CONS_DISTRIBUICAO_ENTIDADES ent ON TRY_CONVERT(bigint,ent.COD_AG)=store.COD_AG_LOJA
    ${activeStoreJoin}
    WHERE store.COD_MULT IS NOT NULL ${hierarchySql} ${authSql}
    GROUP BY store.COD_MULT, store.COD_AG_LOJA;

    SELECT codMult, codAg, nomeAg, supervisao, storeCount, @activeStorePeriod AS activeStorePeriod,
           CASE WHEN EXISTS (SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @activeStorePeriod)
                THEN activeCount END AS activeStoreCount
    FROM #Vinculos ORDER BY codMult, codAg;
    SELECT p.COD_MULT AS codMult, p.NOME_MULT AS nome, p.RESPONSAVEL AS responsavel,
           p.ENDERECO AS endereco, p.CEP AS cep, p.MUNICIPIO AS municipio, p.UF AS uf,
           p.LONGITUDE AS lon, p.LATITUDE AS lat
    FROM TESTE.dbo.TB_COORD_MULTIPLICADOR p WHERE 1=1 ${scope};

    SELECT DISTINCT p.COD_MULT AS codMult, p.NOME AS nome, p.NOME_MULT AS nomeMult,
           p.MULTIPLICADOR_ES AS multiplicador, p.ENDERECO AS endereco, p.NUMERO AS numero,
           p.COMPLEMENTO AS complemento, p.BAIRRO AS bairro, p.MUNICIPIO AS municipio,
           p.UF AS uf, p.CEP AS cep, p.LONGITUDE AS lon, p.LATITUDE AS lat
    FROM TESTE.dbo.TB_COORD_MULTIPLICADOR_FUNCIONARIOS p
    WHERE p.LATITUDE IS NOT NULL AND p.LONGITUDE IS NOT NULL ${scope};

    SELECT p.NOME AS nome, p.COD_MULT AS codMult, p.COD_EMPRESA AS codEmpresa,
           p.RAZAO_SOCIAL AS empresa, p.ENDERECO AS endereco, p.NUMERO AS numero,
           p.COMPLEMENTO AS complemento, p.BAIRRO AS bairro, p.MUNICIPIO AS municipio,
           p.UF AS uf, p.CEP AS cep, p.LONGITUDE AS lon, p.LATITUDE AS lat
    FROM TESTE.dbo.TB_COORD_CONSULTOR p
    WHERE p.LATITUDE IS NOT NULL AND p.LONGITUDE IS NOT NULL ${scope};

    -- A área acompanha o total de lojas das agências autorizadas, inclusive em carteiras compartilhadas.
    SELECT DISTINCT v.codMult, store.CD_MUNIC AS cdMunic
    FROM #Vinculos v
    JOIN DATALAKE.dbo.DL_BRADESCO_EXPRESSO store
      ON store.COD_MULT=v.codMult AND store.COD_AG_LOJA=v.codAg
    WHERE store.CHAVE_LOJA IS NOT NULL AND store.CD_MUNIC IS NOT NULL;
    -- Mesmos pontos e dados de card da supervisão, limitados aos pares autorizados.
    ${agencyPointsSql({ partners: true })};
    ${storePopupSql({ partners: true })};
    DROP TABLE #Vinculos;
  `);
  return result.recordsets;
}

function storePopupSql({ topSql = '', filters = '', orderBySql = '', partners = false }) {
  return `
    SELECT ${topSql} ${partners ? 'v.codMult,' : ''}
      l.CHAVE_LOJA,
      be.COD_AG_LOJA AS COD_AG,
      be.NOME_AG,
      supervision.DESC_SUPERVISAO,
      supervisor.GUERRA_FUNC AS NOME_GERENTE_COMERCIAL,
      CASE
        WHEN UPPER(LTRIM(RTRIM(be.BE_ORG_PAGADOR))) = 'S' THEN 1
        ELSE 0
      END AS ORGAO_PAGADOR,
      CAST(l.LONGITUDE AS float) AS lon,
      CAST(l.LATITUDE AS float) AS lat,
      be.NOME_LOJA,
      be.MUNICIPIO,
      be.UF,
      be.DT_ENCERRAMENTO_BACEN,
      ${portfolioActivitySql('be')},
      be.STATUS_TABLET,
      be.DATA_BLOQUEIO AS DT_BLOQUEIO,
      be.MOTIVO_BLOQUEIO,
      ${markerStoreTypeSql('be')} AS TIPO_POSTO,
      be.DESC_SEGTO,
      be.DT_INAUG_LOJA,
      be.DATA_ULT_TRANSACAO AS DT_ULT_TRX,
      CASE WHEN ind.QTD_CIELO > 0 THEN 1 ELSE 0 END AS CIELO_M0,
      ISNULL(ind.VLR_FAT_CIELO, 0) AS VLR_FAT_CIELO_M0,
      CASE WHEN missingProposal.CHAVE_LOJA IS NULL THEN 1 ELSE 0 END AS PROPOSTA_VALOR,
      CASE
        WHEN LTRIM(RTRIM(be.TIPO_POSTO)) IN (
          N'Gerenciada',
          N'Casas Bahia',
          N'Mesa de Negócios',
          N'Exclusivo'
        ) THEN N'NÃO APTO'
        WHEN checklist.DT_VENCIMENTO_CHECKLIST > GETDATE() THEN N'OK'
        ELSE N'VENCIDO'
      END AS STATUS_CHECKLIST
    FROM TESTE..TB_COORD_BE_IGOR AS l
    INNER JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS be
      ON be.CHAVE_LOJA = l.CHAVE_LOJA
    ${partners ? 'JOIN #Vinculos v ON v.codMult = be.COD_MULT AND v.codAg = be.COD_AG_LOJA' : ''}
    LEFT JOIN MESU..CONS_DISTRIBUICAO_ENTIDADES AS supervision
      ON TRY_CONVERT(bigint, supervision.COD_AG) = TRY_CONVERT(bigint, be.COD_AG_LOJA)
    LEFT JOIN TESTE..TB_COORD_SUP AS supervisor
      ON supervisor.CHAVE_SUPERVISAO = supervision.CHAVE_SUPERVISAO
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS ind
      ON ind.CHAVE_LOJA = l.CHAVE_LOJA
      AND ind.PERIODO = YEAR(GETDATE()) * 100 + MONTH(GETDATE())
    LEFT JOIN TESTE..TB_PORTAL_COMERCIAL_LOJAS_S_PROPOSTA_VALOR AS missingProposal
      ON missingProposal.CHAVE_LOJA = CONVERT(VARCHAR(50), l.CHAVE_LOJA)
    LEFT JOIN (
      SELECT
        DATEADD(YEAR, 1, MAX(DT_CADASTRO)) AS DT_VENCIMENTO_CHECKLIST,
        CHAVE_LOJA
      FROM PAA.DBO.TB_ANALISE_CHECKLIST_AG WITH (NOLOCK)
      WHERE ID_STATUS_CHECKLIST_AG = 1
      GROUP BY CHAVE_LOJA
    ) AS checklist
      ON checklist.CHAVE_LOJA = l.CHAVE_LOJA
    WHERE l.LONGITUDE IS NOT NULL
      AND l.LATITUDE IS NOT NULL
      ${filters}
    ${orderBySql}
  `;
}

export async function fetchStoreCoordinates({
  bbox = null,
  limit = null,
  codAg = null,
  hierarchy = null,
  sortByCenter = false,
  search = null,
  mapOnly = false,
  popupReady = false,
  /** Grupo comercial: `varejo` = Tradicional + Ilha. */
  segment = null,
  excludeClosed = false,
  user = null,
} = {}) {
  const request = pool.request();
  // A consulta nacional de lojas pode ultrapassar o padrão de 15 s do driver.
  request.timeout = STORE_MARKERS_TIMEOUT_MS;
  const hasLimit = Number.isFinite(limit) && Number(limit) > 0;
  if (hasLimit) request.input('limit', Math.round(limit));
  const codAgNorm = normalizeCodAgParam(codAg);
  const hasCodAg = codAgNorm.length > 0;
  if (hasCodAg) request.input('codAg', codAgNorm);
  const storeSearch = normalizeStoreSearchParam(search);
  const hasStoreSearch = storeSearch.length >= 2;
  if (hasStoreSearch) {
    const escapedSearch = escapeSqlLike(storeSearch);
    request.input('storeSearchExact', storeSearch);
    request.input('storeSearchPrefix', `${escapedSearch}%`);
    request.input('storeSearchContains', `%${escapedSearch}%`);
  }

  const bboxSql = hasCodAg
    ? ''
    : applyBboxFilter(
        request,
        bbox,
        'CAST(l.LONGITUDE AS float)',
        'CAST(l.LATITUDE AS float)'
      );
  const codAgSql = hasCodAg
    ? ` AND TRY_CAST(be.COD_AG_LOJA AS BIGINT) = TRY_CAST(@codAg AS BIGINT)`
    : '';
  const hierarchyForFilter =
    hasCodAg && hierarchy
      ? (() => {
          const { codAg: _omitCodAg, ...rest } = hierarchy;
          return Object.keys(rest).length > 0 ? rest : null;
        })()
      : hierarchy;
  const hierarchySql = applyHierarchyFilter(request, hierarchyForFilter, 'esc');
  const authSql = applyAccessScope(request, user, 'esc');
  const hierarchyFilterSql = hierarchySql || authSql
    ? `
      AND EXISTS (
        SELECT 1
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
        WHERE TRY_CAST(esc.COD_AG AS NVARCHAR(50)) = LTRIM(RTRIM(CAST(be.COD_AG_LOJA AS NVARCHAR(50))))
        ${hierarchySql}
        ${authSql}
      )
    `
    : '';
  const normalizedSegment = String(segment ?? '').trim().toLowerCase();
  // Oportunidades do roteiro (gerente): somente Varejo = Tradicional + Ilha.
  const segmentFilterSql =
    normalizedSegment === 'varejo'
      ? ` AND LTRIM(RTRIM(be.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')`
      : '';
  const closedStoreFilterSql = excludeClosed
    ? ' AND be.DT_ENCERRAMENTO_BACEN IS NULL'
    : '';
  const storeKeySql = `LTRIM(RTRIM(CONVERT(NVARCHAR(100), l.CHAVE_LOJA))) COLLATE Latin1_General_100_CI_AI`;
  const storeNameSql = `LTRIM(RTRIM(CONVERT(NVARCHAR(255), be.NOME_LOJA))) COLLATE Latin1_General_100_CI_AI`;
  const searchFilterSql = hasStoreSearch
    ? `
      AND (
        ${storeKeySql} LIKE @storeSearchPrefix ESCAPE N'\\'
        OR ${storeNameSql} LIKE @storeSearchContains ESCAPE N'\\'
      )
    `
    : '';
  const topSql = hasLimit ? 'TOP (@limit)' : '';
  const shouldSortByCenter = Boolean(sortByCenter && bbox && !hasCodAg);
  if (shouldSortByCenter) {
    request.input('centerLng', (bbox.minLng + bbox.maxLng) / 2);
    request.input('centerLat', (bbox.minLat + bbox.maxLat) / 2);
  }
  const orderBySql = hasStoreSearch
    ? `
      ORDER BY
        CASE
          WHEN ${storeKeySql} = @storeSearchExact THEN 0
          WHEN ${storeKeySql} LIKE @storeSearchPrefix ESCAPE N'\\' THEN 1
          WHEN ${storeNameSql} = @storeSearchExact THEN 2
          WHEN ${storeNameSql} LIKE @storeSearchPrefix ESCAPE N'\\' THEN 3
          ELSE 4
        END,
        ${storeNameSql},
        ${storeKeySql}
    `
    : shouldSortByCenter
    ? `
      ORDER BY
        POWER((CAST(l.LONGITUDE AS float) - @centerLng) * COS(RADIANS(@centerLat)), 2) +
        POWER(CAST(l.LATITUDE AS float) - @centerLat, 2),
        l.CHAVE_LOJA
    `
    : '';
  const creditQuantitySql = storeCreditQuantitySql('ind');
  const businessQuantitySql = storeBusinessQuantitySql('ind', 'consortium');

  // Pontos leves para desenhar no mapa (planner/prefetch espacial).
  if (mapOnly) {
    const result = await request.query(`
      SELECT ${topSql}
        l.CHAVE_LOJA,
        be.COD_AG_LOJA AS COD_AG,
        be.NOME_AG,
        CAST(l.LONGITUDE AS float) AS lon,
        CAST(l.LATITUDE AS float) AS lat,
        be.NOME_LOJA,
        be.MUNICIPIO,
        be.UF,
        be.DT_ENCERRAMENTO_BACEN,
        ${portfolioActivitySql('be')},
        be.DATA_BLOQUEIO AS DT_BLOQUEIO,
        ${markerStoreTypeSql('be')} AS TIPO_POSTO,
        be.DESC_SEGTO
      FROM TESTE..TB_COORD_BE_IGOR AS l
      INNER JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS be
        ON be.CHAVE_LOJA = l.CHAVE_LOJA
      WHERE l.LONGITUDE IS NOT NULL
        AND l.LATITUDE IS NOT NULL
        ${codAgSql}
        ${hierarchyFilterSql}
        ${bboxSql}
        ${searchFilterSql}
        ${segmentFilterSql}
        ${closedStoreFilterSql}
      ${orderBySql}
    `);
    return result.recordset;
  }

  // Payload do popup/card: indicadores do hover sem histórico crédito/negócio do planner.
  if (popupReady) {
    const filters = [codAgSql, hierarchyFilterSql, bboxSql, searchFilterSql, segmentFilterSql, closedStoreFilterSql].join('\n');
    const result = await request.query(storePopupSql({ topSql, filters, orderBySql }));
    return result.recordset;
  }

  const query = `
    SELECT ${topSql}
      l.CHAVE_LOJA,
      be.COD_AG_LOJA AS COD_AG,
      be.NOME_AG,
      supervision.DESC_SUPERVISAO,
      supervisor.GUERRA_FUNC AS NOME_GERENTE_COMERCIAL,
      CASE
        WHEN UPPER(LTRIM(RTRIM(be.BE_ORG_PAGADOR))) = 'S' THEN 1
        ELSE 0
      END AS ORGAO_PAGADOR,
      CAST(l.LONGITUDE AS float) AS lon,
      CAST(l.LATITUDE AS float) AS lat,
      be.NOME_LOJA,
      be.MUNICIPIO,
      be.UF,
      be.DT_ENCERRAMENTO_BACEN,
      ${portfolioActivitySql('be')},
      be.STATUS_TABLET,
      be.DATA_BLOQUEIO AS DT_BLOQUEIO,
      be.MOTIVO_BLOQUEIO,
      ${markerStoreTypeSql('be')} AS TIPO_POSTO,
      be.DESC_SEGTO,
      be.DT_INAUG_LOJA,
      be.DATA_ULT_TRANSACAO AS DT_ULT_TRX,
      CASE WHEN ind.QTD_CIELO > 0 THEN 1 ELSE 0 END AS CIELO_M0,
      ISNULL(ind.VLR_FAT_CIELO, 0) AS VLR_FAT_CIELO_M0,
      CASE WHEN previousCielo.CHAVE_LOJA IS NOT NULL THEN 1 ELSE 0 END AS CIELO_HISTORICO,
      CASE
        WHEN previousCielo.ULTIMO_PERIODO IS NULL THEN NULL
        ELSE DATEDIFF(
          MONTH,
          DATEFROMPARTS(previousCielo.ULTIMO_PERIODO / 100, previousCielo.ULTIMO_PERIODO % 100, 1),
          DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
        )
      END AS CIELO_HISTORICO_MESES,
      CASE WHEN (${creditQuantitySql}) > 0 THEN 1 ELSE 0 END AS CREDITO_M0,
      CASE WHEN previousCredito.CHAVE_LOJA IS NOT NULL THEN 1 ELSE 0 END AS CREDITO_HISTORICO,
      CASE
        WHEN previousCredito.ULTIMO_PERIODO IS NULL THEN NULL
        ELSE DATEDIFF(
          MONTH,
          DATEFROMPARTS(previousCredito.ULTIMO_PERIODO / 100, previousCredito.ULTIMO_PERIODO % 100, 1),
          DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
        )
      END AS CREDITO_HISTORICO_MESES,
      CASE WHEN (${businessQuantitySql}) > 0 THEN 1 ELSE 0 END AS NEGOCIO_M0,
      CASE WHEN previousNegocio.CHAVE_LOJA IS NOT NULL THEN 1 ELSE 0 END AS NEGOCIO_HISTORICO,
      CASE
        WHEN previousNegocio.ULTIMO_PERIODO IS NULL THEN NULL
        ELSE DATEDIFF(
          MONTH,
          DATEFROMPARTS(previousNegocio.ULTIMO_PERIODO / 100, previousNegocio.ULTIMO_PERIODO % 100, 1),
          DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
        )
      END AS NEGOCIO_HISTORICO_MESES,
      CASE
        WHEN ISNULL(ind.QTD_TRX_CONTABIL_DTLHES, 0) >= 200
          OR (${businessQuantitySql}) >= 5
        THEN 1
        ELSE 0
      END AS ATIVO_PADE_M0,
      CASE WHEN missingProposal.CHAVE_LOJA IS NULL THEN 1 ELSE 0 END AS PROPOSTA_VALOR,
      CASE
        WHEN LTRIM(RTRIM(be.TIPO_POSTO)) IN (
          N'Gerenciada',
          N'Casas Bahia',
          N'Mesa de Negócios',
          N'Exclusivo'
        ) THEN N'NÃO APTO'
        WHEN checklist.DT_VENCIMENTO_CHECKLIST > GETDATE() THEN N'OK'
        ELSE N'VENCIDO'
      END AS STATUS_CHECKLIST
    FROM TESTE..TB_COORD_BE_IGOR AS l
    INNER JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS be
      ON be.CHAVE_LOJA = l.CHAVE_LOJA
    LEFT JOIN MESU..CONS_DISTRIBUICAO_ENTIDADES AS supervision
      ON TRY_CONVERT(bigint, supervision.COD_AG) = TRY_CONVERT(bigint, be.COD_AG_LOJA)
    LEFT JOIN TESTE..TB_COORD_SUP AS supervisor
      ON supervisor.CHAVE_SUPERVISAO = supervision.CHAVE_SUPERVISAO
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS ind
      ON ind.CHAVE_LOJA = l.CHAVE_LOJA
      AND ind.PERIODO = YEAR(GETDATE()) * 100 + MONTH(GETDATE())
    LEFT JOIN (
      SELECT
        CHAVE_LOJA,
        MAX(TRY_CONVERT(int, PERIODO)) AS ULTIMO_PERIODO
      FROM DATAWAREHOUSE..TB_INDICADORES_BE
      WHERE TRY_CONVERT(int, PERIODO) >=
          YEAR(DATEADD(MONTH, -12, GETDATE())) * 100
            + MONTH(DATEADD(MONTH, -12, GETDATE()))
        AND TRY_CONVERT(int, PERIODO) < YEAR(GETDATE()) * 100 + MONTH(GETDATE())
        AND ISNULL(VLR_FAT_CIELO, 0) > 0
      GROUP BY CHAVE_LOJA
    ) AS previousCielo
      ON previousCielo.CHAVE_LOJA = l.CHAVE_LOJA
    LEFT JOIN (
      SELECT
        prevCred.CHAVE_LOJA,
        MAX(TRY_CONVERT(int, prevCred.PERIODO)) AS ULTIMO_PERIODO
      FROM DATAWAREHOUSE..TB_INDICADORES_BE AS prevCred
      WHERE TRY_CONVERT(int, prevCred.PERIODO) >=
          YEAR(DATEADD(MONTH, -12, GETDATE())) * 100
            + MONTH(DATEADD(MONTH, -12, GETDATE()))
        AND TRY_CONVERT(int, prevCred.PERIODO) < YEAR(GETDATE()) * 100 + MONTH(GETDATE())
        AND (${storeCreditQuantitySql('prevCred')}) > 0
      GROUP BY prevCred.CHAVE_LOJA
    ) AS previousCredito
      ON previousCredito.CHAVE_LOJA = l.CHAVE_LOJA
    LEFT JOIN (
      SELECT
        prevNeg.CHAVE_LOJA,
        MAX(TRY_CONVERT(int, prevNeg.PERIODO)) AS ULTIMO_PERIODO
      FROM DATAWAREHOUSE..TB_INDICADORES_BE AS prevNeg
      LEFT JOIN (
        SELECT
          CHAVE_LOJA,
          ANO_MES,
          SUM(REALIZADO) AS REALIZADO
        FROM PADE..REALIZADO_CREDITO_CONCEDIDO
        WHERE INDICADOR = 'CONSORCIO'
        GROUP BY CHAVE_LOJA, ANO_MES
      ) AS prevNegConsortium
        ON prevNegConsortium.CHAVE_LOJA = prevNeg.CHAVE_LOJA
        AND prevNegConsortium.ANO_MES = TRY_CONVERT(int, prevNeg.PERIODO)
      WHERE TRY_CONVERT(int, prevNeg.PERIODO) >=
          YEAR(DATEADD(MONTH, -12, GETDATE())) * 100
            + MONTH(DATEADD(MONTH, -12, GETDATE()))
        AND TRY_CONVERT(int, prevNeg.PERIODO) < YEAR(GETDATE()) * 100 + MONTH(GETDATE())
        AND (${storeBusinessQuantitySql('prevNeg', 'prevNegConsortium')}) > 0
      GROUP BY prevNeg.CHAVE_LOJA
    ) AS previousNegocio
      ON previousNegocio.CHAVE_LOJA = l.CHAVE_LOJA
    LEFT JOIN (
      SELECT
        CHAVE_LOJA,
        SUM(REALIZADO) AS REALIZADO
      FROM PADE..REALIZADO_CREDITO_CONCEDIDO
      WHERE INDICADOR = 'CONSORCIO'
        AND ANO_MES = YEAR(GETDATE()) * 100 + MONTH(GETDATE())
      GROUP BY CHAVE_LOJA
    ) AS consortium
      ON consortium.CHAVE_LOJA = ind.CHAVE_LOJA
    LEFT JOIN TESTE..TB_PORTAL_COMERCIAL_LOJAS_S_PROPOSTA_VALOR AS missingProposal
      ON missingProposal.CHAVE_LOJA = CONVERT(VARCHAR(50), l.CHAVE_LOJA)
    LEFT JOIN (
      SELECT
        DATEADD(YEAR, 1, MAX(DT_CADASTRO)) AS DT_VENCIMENTO_CHECKLIST,
        CHAVE_LOJA
      FROM PAA.DBO.TB_ANALISE_CHECKLIST_AG WITH (NOLOCK)
      WHERE ID_STATUS_CHECKLIST_AG = 1
      GROUP BY CHAVE_LOJA
    ) AS checklist
      ON checklist.CHAVE_LOJA = l.CHAVE_LOJA
    WHERE l.LONGITUDE IS NOT NULL
      AND l.LATITUDE IS NOT NULL
      ${codAgSql}
      ${hierarchyFilterSql}
      ${bboxSql}
      ${searchFilterSql}
      ${segmentFilterSql}
      ${closedStoreFilterSql}
    ${orderBySql}
  `;

  const result = await request.query(query);
  return result.recordset;
}

const COMMERCIAL_SEAT_DETAIL_CONFIG = {
  supervisor: {
    table: 'TB_COORD_SUP',
    key: 'CHAVE_SUPERVISAO',
    description: 'DESC_SUPERVISAO',
    parentTable: 'TB_COORD_COORDENADOR',
    parentKey: 'CHAVE_COORDENACAO',
    parentDescription: 'DESC_COORDENACAO',
    parentLevel: 'Gerente Comercial III',
    grandParentTable: 'TB_COORD_GA',
    grandParentKey: 'CHAVE_GERENCIA_AREA',
    grandParentDescription: 'DESC_GERENCIA_AREA',
    grandParentLevel: 'Gerente de Gestão',
  },
  coordenador: {
    table: 'TB_COORD_COORDENADOR',
    key: 'CHAVE_COORDENACAO',
    description: 'DESC_COORDENACAO',
    parentTable: 'TB_COORD_GA',
    parentKey: 'CHAVE_GERENCIA_AREA',
    parentDescription: 'DESC_GERENCIA_AREA',
    parentLevel: 'Gerente de Gestão',
    grandParentTable: null,
    grandParentKey: null,
    grandParentDescription: null,
    grandParentLevel: null,
  },
  gerente_area: {
    table: 'TB_COORD_GA',
    key: 'CHAVE_GERENCIA_AREA',
    description: 'DESC_GERENCIA_AREA',
    parentTable: null,
    parentKey: null,
    parentDescription: null,
    parentLevel: null,
    grandParentTable: null,
    grandParentKey: null,
    grandParentDescription: null,
    grandParentLevel: null,
  },
};

export async function fetchCommercialSeatDetail({ commercialLevel, chaveEntidade, user = null }) {
  const config = COMMERCIAL_SEAT_DETAIL_CONFIG[commercialLevel];
  if (!config) return null;

  const request = pool.request();
  request.input('seatDetailKey', Math.round(Number(chaveEntidade)));
  const authSql = applyAccessScope(request, user, 'ent');
  const isSupervisor = commercialLevel === 'supervisor';
  const activeStorePeriod = isSupervisor ? previousTerritoryPeriod() : null;
  const activeStoreJoin = activeStorePeriod ? activeRetailStoreJoin(request, user, activeStorePeriod) : '';
  const grandParentSelectSql = config.grandParentTable
    ? `,
          CAST(ent.${config.grandParentKey} AS BIGINT) AS superiorAcimaChave,
          ent.${config.grandParentDescription} AS superiorAcimaDescricao,
          superiorAcima.NOME_FUNC AS superiorAcimaPessoaNome,
          superiorAcima.GUERRA_FUNC AS superiorAcimaNomeGuerra`
    : `,
          CAST(NULL AS BIGINT) AS superiorAcimaChave,
          CAST(NULL AS NVARCHAR(255)) AS superiorAcimaDescricao,
          CAST(NULL AS NVARCHAR(255)) AS superiorAcimaPessoaNome,
          CAST(NULL AS NVARCHAR(255)) AS superiorAcimaNomeGuerra`;
  const grandParentJoinSql = config.grandParentTable
    ? `LEFT JOIN TESTE..${config.grandParentTable} AS superiorAcima
          ON superiorAcima.${config.grandParentKey} = ent.${config.grandParentKey}`
    : '';
  const parentApplySql = config.parentTable
    ? `
      OUTER APPLY (
        SELECT TOP (1)
          CAST(ent.${config.parentKey} AS BIGINT) AS superiorChave,
          ent.${config.parentDescription} AS superiorDescricao,
          superior.NOME_FUNC AS superiorPessoaNome,
          superior.GUERRA_FUNC AS superiorNomeGuerra
          ${grandParentSelectSql}
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
        LEFT JOIN TESTE..${config.parentTable} AS superior
          ON superior.${config.parentKey} = ent.${config.parentKey}
        ${grandParentJoinSql}
        WHERE ent.${config.key} = person.${config.key}
        ORDER BY ent.${config.parentKey}
      ) AS parentInfo
    `
    : `
      OUTER APPLY (
        SELECT
          CAST(NULL AS BIGINT) AS superiorChave,
          CAST(NULL AS NVARCHAR(255)) AS superiorDescricao,
          CAST(NULL AS NVARCHAR(255)) AS superiorPessoaNome,
          CAST(NULL AS NVARCHAR(255)) AS superiorNomeGuerra,
          CAST(NULL AS BIGINT) AS superiorAcimaChave,
          CAST(NULL AS NVARCHAR(255)) AS superiorAcimaDescricao,
          CAST(NULL AS NVARCHAR(255)) AS superiorAcimaPessoaNome,
          CAST(NULL AS NVARCHAR(255)) AS superiorAcimaNomeGuerra
      ) AS parentInfo
    `;

  const result = await request.query(`
    SELECT TOP (1)
      CAST(person.${config.key} AS BIGINT) AS chaveEntidade,
      person.${config.description} AS entidadeNome,
      seatAgency.seatUf,
      person.NOME_FUNC AS pessoaNome,
      person.GUERRA_FUNC AS nomeGuerra,
      person.EMAIL_FUNC AS email,
      ${isSupervisor ? employeeProfileColumns + ',' : ''}
      parentInfo.superiorChave,
      parentInfo.superiorDescricao,
      parentInfo.superiorPessoaNome,
      parentInfo.superiorNomeGuerra,
      parentInfo.superiorAcimaChave,
      parentInfo.superiorAcimaDescricao,
      parentInfo.superiorAcimaPessoaNome,
      parentInfo.superiorAcimaNomeGuerra,
      ISNULL(linked.qtdAgencias, 0) AS qtdAgencias,
      ISNULL(linked.qtdLojas, 0) AS qtdLojas
      ${activeStorePeriod ? `, ${activeStoreCountSql}` : ''}
    FROM TESTE..${config.table} AS person
    ${isSupervisor ? 'LEFT JOIN MESU..FUNCIONARIOS AS employee ON employee.COD_FUNC = person.COD_FUNC' : ''}
    OUTER APPLY (
      SELECT CASE WHEN COUNT(DISTINCT UPPER(NULLIF(LTRIM(RTRIM(agency.UF)), ''))) = 1
        THEN MAX(UPPER(NULLIF(LTRIM(RTRIM(agency.UF)), ''))) END AS seatUf
      FROM TESTE..TB_COORD_AG_IGOR AS agency
      WHERE TRY_CONVERT(bigint, agency.COD_AG) = TRY_CONVERT(bigint, person.COD_AG)
    ) AS seatAgency
    ${parentApplySql}
    OUTER APPLY (
      SELECT
        COUNT(DISTINCT TRY_CONVERT(bigint, ent.COD_AG)) AS qtdAgencias,
        ${linkedStoreCountsSql(isSupervisor)}
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
      LEFT JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS store
        ON TRY_CONVERT(bigint, store.COD_AG_LOJA) = TRY_CONVERT(bigint, ent.COD_AG)
      ${activeStoreJoin}
      WHERE ent.${config.key} = person.${config.key}
    ) AS linked
    WHERE person.${config.key} = @seatDetailKey
      AND EXISTS (
        SELECT 1
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
        WHERE ent.${config.key} = person.${config.key}
        ${authSql}
      )
  `);

  const row = result.recordset[0];
  return row
    ? {
        ...row,
        commercialLevel,
        activeStorePeriod,
        superiorNivel: config.parentLevel,
        superiorAcimaNivel: config.grandParentLevel,
      }
    : null;
}

/**
 * Série mensal dos indicadores comerciais de uma loja.
 *
 * Mantém as mesmas regras de negócio da consulta validada para o painel e
 * limita a leitura aos 13 períodos mais recentes (12 meses visíveis + base
 * suficiente para comparações de variação).
 */
export async function hasStoreAccess(chaveLoja, user) {
  const request = pool.request();
  request.input('accessChaveLoja', String(chaveLoja ?? '').trim());
  const authSql = productionAccessScopeExistsForEntity(
    request,
    user,
    `TRY_CAST(auth_ent.COD_AG AS NVARCHAR(50)) =
      LTRIM(RTRIM(CAST(store_auth.COD_AG_LOJA AS NVARCHAR(50))))`,
    'auth_ent'
  );
  const result = await request.query(`
    SELECT TOP (1) 1 AS allowed
    FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store_auth
    WHERE LTRIM(RTRIM(CAST(store_auth.CHAVE_LOJA AS NVARCHAR(100)))) = @accessChaveLoja
      ${authSql}
  `);
  return result.recordset.length > 0;
}

async function productionHeatmapCacheReady(period = null) {
  try {
    const result = await pool.request().query(`
      SELECT CAST(CASE WHEN EXISTS (
        SELECT 1
        FROM TESTE.sys.tables AS t
        INNER JOIN TESTE.sys.schemas AS s ON s.schema_id = t.schema_id
        INNER JOIN TESTE.sys.partitions AS p
          ON p.object_id = t.object_id
         AND p.index_id IN (0, 1)
        WHERE s.name = 'dbo'
          AND t.name = 'TB_MAPA_PRODUCAO_LOJA'
          AND p.rows > 0
      ) THEN 1 ELSE 0 END AS bit) AS ready;
    `);
    if (!result.recordset?.[0]?.ready) return false;
    if (period == null) return true;
    const coverage = await pool.request().input('cachePeriod', period).query(`
      SELECT CAST(CASE WHEN EXISTS (
        SELECT 1 FROM TESTE..TB_MAPA_PRODUCAO_LOJA WHERE PERIODO = @cachePeriod
      ) THEN 1 ELSE 0 END AS bit) AS ready;
    `);
    return Boolean(coverage.recordset?.[0]?.ready);
  } catch (error) {
    console.warn('[mapa-producao] Falha ao verificar cache materializado:', error?.message ?? error);
    return false;
  }
}

async function fetchProductionHeatmapPeriodsFromCache() {
  const result = await pool.request().query(`
    SELECT DISTINCT TOP (12) PERIODO AS periodo
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA
    WHERE PERIODO <= YEAR(GETDATE()) * 100 + MONTH(GETDATE())
    ORDER BY periodo DESC;
  `);
  return result.recordset ?? [];
}

async function fetchProductionHeatmapPeriodsFromSource() {
  const result = await pool.request().query(`
    SELECT DISTINCT TOP (12)
      TRY_CONVERT(int, PERIODO) AS periodo
    FROM DATAWAREHOUSE..TB_INDICADORES_BE
    WHERE TRY_CONVERT(int, PERIODO) IS NOT NULL
      AND TRY_CONVERT(int, PERIODO) <= YEAR(GETDATE()) * 100 + MONTH(GETDATE())
    ORDER BY periodo DESC
  `);
  return result.recordset;
}

export async function fetchProductionHeatmapPeriods() {
  if (await productionHeatmapCacheReady()) {
    const [cache, source] = await Promise.allSettled([
      fetchProductionHeatmapPeriodsFromCache(), fetchProductionHeatmapPeriodsFromSource(),
    ]);
    // A historical cache must not hide newer months already present in the source.
    const rows = [cache, source].flatMap(result => result.status === 'fulfilled' ? result.value : []);
    if (rows.length) return [...new Map(rows.map(row => [Number(row.periodo), row])).values()];
    if (source.status === 'rejected') throw source.reason;
    return source.value;
  }
  return fetchProductionHeatmapPeriodsFromSource();
}

async function fetchProductionHeatmapRowsFromCache({ metricId, period, user }) {
  const cacheMetric = productionCacheMetricSql(metricId, 'cache');
  if (!cacheMetric) throw new Error('Indicador de mapa de produção inválido.');

  const request = pool.request();
  request.input('period', period);
  const accessSql = applyProductionAccessScope(
    request,
    user,
    'esc',
    'heatmapCacheAuthCodFunc'
  );

  const result = await request.query(`
    SELECT
      cache.CHAVE_LOJA,
      cache.COD_MUNICIPIO AS municipalityCode,
      cache.NOME_MUNICIPIO AS municipalityName,
      cache.UF AS uf,
      CAST(${cacheMetric.value} AS float) AS metricValue
    INTO #ProductionHeatmapCacheBase
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache
    WHERE cache.PERIODO = @period
      AND EXISTS (
        SELECT 1
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
        WHERE TRY_CONVERT(bigint, esc.COD_AG) = cache.COD_AG
          ${accessSql}
      );

    SELECT
      municipalityCode,
      MAX(municipalityName) AS municipalityName,
      MAX(uf) AS uf,
      SUM(metricValue) AS value,
      COUNT(CASE WHEN metricValue <> 0 THEN 1 END) AS producingStores,
      COUNT(*) AS storeCount
    FROM #ProductionHeatmapCacheBase
    WHERE LEN(municipalityCode) = 7
      AND municipalityCode NOT LIKE '%[^0-9]%'
    GROUP BY municipalityCode
    HAVING COUNT(CASE WHEN metricValue <> 0 THEN 1 END) > 0
    ORDER BY municipalityCode;

    SELECT
      ISNULL(SUM(CASE
        WHEN LEN(municipalityCode) = 7 AND municipalityCode NOT LIKE '%[^0-9]%'
          THEN metricValue ELSE 0 END), 0) AS value,
      COUNT(CASE
        WHEN LEN(municipalityCode) = 7
          AND municipalityCode NOT LIKE '%[^0-9]%'
          AND metricValue <> 0
          THEN 1 END) AS producingStores,
      COUNT(DISTINCT CASE
        WHEN LEN(municipalityCode) = 7
          AND municipalityCode NOT LIKE '%[^0-9]%'
          AND metricValue <> 0
          THEN municipalityCode END) AS municipalitiesWithData,
      COUNT(CASE
        WHEN municipalityCode IS NULL
          OR LEN(municipalityCode) <> 7
          OR municipalityCode LIKE '%[^0-9]%'
          THEN 1 END) AS excludedStoresWithoutMunicipality,
      COUNT(CASE
        WHEN LEN(municipalityCode) = 7 AND municipalityCode NOT LIKE '%[^0-9]%'
          THEN 1 END) AS storeCount,
      (
        SELECT COUNT(*)
        FROM ibge..IBGE_POP AS ibge
        WHERE ibge.UF IS NOT NULL
          AND LTRIM(RTRIM(CONVERT(varchar(2), ibge.UF))) <> ''
      ) AS municipalityCount
    FROM #ProductionHeatmapCacheBase;

    SELECT
      COALESCE(stores.uf, ibge.uf) AS uf,
      ISNULL(stores.storeCount, 0) AS storeCount,
      ISNULL(ibge.municipalityCount, 0) AS municipalityCount
    FROM (
      SELECT uf, COUNT(*) AS storeCount
      FROM #ProductionHeatmapCacheBase
      WHERE LEN(municipalityCode) = 7
        AND municipalityCode NOT LIKE '%[^0-9]%'
      GROUP BY uf
    ) AS stores
    FULL OUTER JOIN (
      SELECT
        UPPER(LTRIM(RTRIM(CONVERT(varchar(2), UF)))) AS uf,
        COUNT(*) AS municipalityCount
      FROM ibge..IBGE_POP
      WHERE UF IS NOT NULL
        AND LTRIM(RTRIM(CONVERT(varchar(2), UF))) <> ''
      GROUP BY UPPER(LTRIM(RTRIM(CONVERT(varchar(2), UF))))
    ) AS ibge
      ON ibge.uf = stores.uf
    ORDER BY COALESCE(stores.uf, ibge.uf);

    SELECT DISTINCT municipalityCode
    FROM #ProductionHeatmapCacheBase
    WHERE LEN(municipalityCode) = 7 AND municipalityCode NOT LIKE '%[^0-9]%';
  `);

  return {
    rows: result.recordsets?.[0] ?? [],
    summary: result.recordsets?.[1]?.[0] ?? null,
    universeByUf: result.recordsets?.[2] ?? [],
    municipalities: result.recordsets?.[3] ?? [],
  };
}

async function fetchProductionHeatmapRowsFromSource({ metricId, period, user }) {
  const metricExpression = await sourceProductionMetricSql(metricId, 'A', 'E');
  if (!metricExpression) throw new Error('Indicador de mapa de produção inválido.');

  const request = pool.request();
  request.input('period', period);
  const accessSql = applyProductionAccessScope(request, user, 'esc', 'heatmapAuthCodFunc');

  const result = await request.query(`
    -- Define o território autorizado uma única vez e o reutiliza nos totais
    -- de produção/lojas, no mapa e no painel lateral.
    SELECT DISTINCT
      store.CHAVE_LOJA AS sourceStoreKey,
      CASE
        WHEN store.CD_MUNIC IS NULL THEN NULL
        ELSE RIGHT(
          REPLICATE('0', 7) + LTRIM(RTRIM(STR(ROUND(CONVERT(float, store.CD_MUNIC), 0), 20, 0))),
          7
        )
      END AS municipalityCode,
      LTRIM(RTRIM(CONVERT(nvarchar(200), store.MUNICIPIO))) AS municipalityName,
      UPPER(LTRIM(RTRIM(CONVERT(varchar(2), store.UF)))) AS uf,
      LTRIM(RTRIM(CONVERT(nvarchar(100), store.CHAVE_LOJA))) AS chaveLoja
    INTO #HeatmapStoreUniverse
    FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store
    WHERE EXISTS (
      SELECT 1
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
      WHERE TRY_CONVERT(bigint, esc.COD_AG) = TRY_CONVERT(bigint, store.COD_AG_LOJA)
        ${accessSql}
    );

    SELECT
      municipalityCode,
      MAX(municipalityName) AS municipalityName,
      MAX(uf) AS uf,
      COUNT(DISTINCT chaveLoja) AS storeCount
    INTO #HeatmapMunicipalityUniverse
    FROM #HeatmapStoreUniverse
    WHERE LEN(municipalityCode) = 7
      AND municipalityCode NOT LIKE '%[^0-9]%'
    GROUP BY municipalityCode;

    SELECT DISTINCT
      store.chaveLoja AS CHAVE_LOJA,
      store.municipalityCode,
      store.municipalityName,
      store.uf,
      CAST(${metricExpression} AS float) AS metricValue
    INTO #ProductionHeatmapBase
    FROM DATAWAREHOUSE..TB_INDICADORES_BE AS A
    INNER JOIN #HeatmapStoreUniverse AS store
      ON TRY_CONVERT(bigint, store.sourceStoreKey) = TRY_CONVERT(bigint, A.CHAVE_LOJA)
    LEFT JOIN (
      SELECT
        ANO_MES,
        CHAVE_LOJA,
        SUM(REALIZADO) AS REALIZADO
      FROM PADE..REALIZADO_CREDITO_CONCEDIDO
      WHERE INDICADOR = 'CONSORCIO'
      GROUP BY ANO_MES, CHAVE_LOJA
    ) AS E
      ON TRY_CONVERT(int, E.ANO_MES) = TRY_CONVERT(int, A.PERIODO)
      AND E.CHAVE_LOJA = A.CHAVE_LOJA
    WHERE TRY_CONVERT(int, A.PERIODO) = @period;

    SELECT
      prod.municipalityCode,
      MAX(prod.municipalityName) AS municipalityName,
      MAX(prod.uf) AS uf,
      SUM(prod.metricValue) AS value,
      COUNT(DISTINCT CASE WHEN prod.metricValue <> 0 THEN prod.CHAVE_LOJA END) AS producingStores,
      ISNULL(MAX(univ.storeCount), COUNT(DISTINCT prod.CHAVE_LOJA)) AS storeCount
    FROM (
      SELECT
        municipalityCode,
        municipalityName,
        uf,
        CHAVE_LOJA,
        metricValue
      FROM #ProductionHeatmapBase
      WHERE LEN(municipalityCode) = 7
        AND municipalityCode NOT LIKE '%[^0-9]%'
    ) AS prod
    LEFT JOIN #HeatmapMunicipalityUniverse AS univ
      ON univ.municipalityCode = prod.municipalityCode
    GROUP BY prod.municipalityCode
    HAVING COUNT(DISTINCT CASE WHEN prod.metricValue <> 0 THEN prod.CHAVE_LOJA END) > 0
    ORDER BY prod.municipalityCode;

    SELECT
      ISNULL(SUM(CASE
        WHEN LEN(municipalityCode) = 7 AND municipalityCode NOT LIKE '%[^0-9]%'
          THEN metricValue ELSE 0 END), 0) AS value,
      COUNT(DISTINCT CASE
        WHEN LEN(municipalityCode) = 7
          AND municipalityCode NOT LIKE '%[^0-9]%'
          AND metricValue <> 0
          THEN CHAVE_LOJA END) AS producingStores,
      COUNT(DISTINCT CASE
        WHEN LEN(municipalityCode) = 7
          AND municipalityCode NOT LIKE '%[^0-9]%'
          AND metricValue <> 0
          THEN municipalityCode END) AS municipalitiesWithData,
      COUNT(DISTINCT CASE
        WHEN municipalityCode IS NULL
          OR LEN(municipalityCode) <> 7
          OR municipalityCode LIKE '%[^0-9]%'
          THEN CHAVE_LOJA END) AS excludedStoresWithoutMunicipality,
      (SELECT ISNULL(SUM(storeCount), 0) FROM #HeatmapMunicipalityUniverse) AS storeCount,
      -- Total oficial de municípios (IBGE), não só os que têm loja/produção.
      (
        SELECT COUNT(*)
        FROM ibge..IBGE_POP AS ibge
        WHERE ibge.UF IS NOT NULL
          AND LTRIM(RTRIM(CONVERT(varchar(2), ibge.UF))) <> ''
      ) AS municipalityCount
    FROM #ProductionHeatmapBase;

    SELECT
      COALESCE(stores.uf, ibge.uf) AS uf,
      ISNULL(stores.storeCount, 0) AS storeCount,
      ISNULL(ibge.municipalityCount, 0) AS municipalityCount
    FROM (
      SELECT
        uf,
        SUM(storeCount) AS storeCount
      FROM #HeatmapMunicipalityUniverse
      GROUP BY uf
    ) AS stores
    FULL OUTER JOIN (
      SELECT
        UPPER(LTRIM(RTRIM(CONVERT(varchar(2), UF)))) AS uf,
        COUNT(*) AS municipalityCount
      FROM ibge..IBGE_POP
      WHERE UF IS NOT NULL
        AND LTRIM(RTRIM(CONVERT(varchar(2), UF))) <> ''
      GROUP BY UPPER(LTRIM(RTRIM(CONVERT(varchar(2), UF))))
    ) AS ibge
      ON ibge.uf = stores.uf
    ORDER BY COALESCE(stores.uf, ibge.uf);

    SELECT municipalityCode FROM #HeatmapMunicipalityUniverse WHERE storeCount > 0;
  `);

  return {
    rows: result.recordsets?.[0] ?? [],
    summary: result.recordsets?.[1]?.[0] ?? null,
    universeByUf: result.recordsets?.[2] ?? [],
    municipalities: result.recordsets?.[3] ?? [],
  };
}

export async function fetchProductionHeatmapRows(args) {
  if (await productionHeatmapCacheReady(args.period)) {
    try {
      return await fetchProductionHeatmapRowsFromCache(args);
    } catch (error) {
      console.warn('[mapa-producao] Cache do mapa indisponível; usando fonte:', error?.message ?? error);
    }
  }
  return fetchProductionHeatmapRowsFromSource(args);
}

/**
 * Lojas do mapa de produção por município ou UF.
 * Base = todas as lojas do escopo (não só as com produção no período).
 */
async function fetchProductionHeatmapStoresFromSource({
  metricId,
  period,
  municipalityCode = null,
  uf = null,
  scope = null,
  storeKeys = null,
  includeHistory = true,
  user,
}) {
  const metricExpression = await sourceProductionMetricSql(metricId, 'A', 'E');
  const historyMetricExpression = await sourceProductionMetricSql(metricId, 'AH', 'EH');
  if (!metricExpression) throw new Error('Indicador de mapa de produção inválido.');

  const code = String(municipalityCode ?? '').trim();
  const ufCode = String(uf ?? '').trim().toUpperCase();
  if (!code && !ufCode && !Array.isArray(storeKeys) && scope !== 'brazil') {
    throw new Error('Informe municipalityCode ou uf para lojas do mapa de produção.');
  }

  const request = pool.request();
  request.input('period', period);
  if (code) request.input('municipalityCode', code);
  if (ufCode) request.input('uf', ufCode);
  if (storeKeys) request.input('heatmapStoreKeys', JSON.stringify(storeKeys));
  const accessSql = applyProductionAccessScope(
    request,
    user,
    'esc',
    'heatmapStoresAuthCodFunc'
  );

  const scopeFilter = storeKeys
    ? 'AND LTRIM(RTRIM(CONVERT(nvarchar(100), store.CHAVE_LOJA))) IN (SELECT value FROM OPENJSON(@heatmapStoreKeys))'
    : code
    ? `AND RIGHT(
        REPLICATE('0', 7) + LTRIM(RTRIM(STR(ROUND(CONVERT(float, store.CD_MUNIC), 0), 20, 0))),
        7
      ) = @municipalityCode`
    : ufCode ? `AND UPPER(LTRIM(RTRIM(CONVERT(varchar(2), store.UF)))) = @uf` : '';

  const result = await request.query(`
    ;WITH ConsortiumProduction AS (
      SELECT
        ANO_MES,
        CHAVE_LOJA,
        SUM(REALIZADO) AS REALIZADO
      FROM PADE..REALIZADO_CREDITO_CONCEDIDO
      WHERE INDICADOR = 'CONSORCIO'
        ${includeHistory ? '' : 'AND TRY_CONVERT(int, ANO_MES) = @period'}
      GROUP BY ANO_MES, CHAVE_LOJA
    )
    SELECT DISTINCT
      LTRIM(RTRIM(CONVERT(nvarchar(100), store.CHAVE_LOJA))) AS chaveLoja,
      LTRIM(RTRIM(CONVERT(nvarchar(255), store.NOME_LOJA))) AS nome,
      LTRIM(RTRIM(CONVERT(nvarchar(50), store.COD_AG_LOJA))) AS codAg,
      LTRIM(RTRIM(CONVERT(nvarchar(200), store.NOME_AG))) AS nomeAg,
      CASE
        WHEN store.CD_MUNIC IS NULL THEN NULL
        ELSE RIGHT(
          REPLICATE('0', 7) + LTRIM(RTRIM(STR(ROUND(CONVERT(float, store.CD_MUNIC), 0), 20, 0))),
          7
        )
      END AS municipalityCode,
      LTRIM(RTRIM(CONVERT(nvarchar(200), store.MUNICIPIO))) AS municipalityName,
      UPPER(LTRIM(RTRIM(CONVERT(varchar(2), store.UF)))) AS uf,
      CAST(ISNULL(${metricExpression}, 0) AS float) AS value,
      CAST(${includeHistory ? 'ISNULL(history.hasProductionLast4Months, 0)' : 'NULL'} AS bit) AS hasProductionLast4Months,
      CAST(
        ISNULL(A.QTD_CONTAS_TABLET_POS, 0) + ISNULL(A.QTD_CONTA_SALARIO, 0)
        AS float
      ) AS qtdContas,
      CAST(coord.LONGITUDE AS float) AS lon,
      CAST(coord.LATITUDE AS float) AS lat,
      store.DT_ENCERRAMENTO_BACEN AS dataEncerramentoBacen,
      ${portfolioActivitySql('store')},
      store.DATA_BLOQUEIO AS dataBloqueio,
      ${markerStoreTypeSql('store')} AS tipoPosto,
      LTRIM(RTRIM(store.DESC_SEGTO)) AS segmento
    FROM DATALAKE..DL_BRADESCO_EXPRESSO AS store
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS A
      ON A.CHAVE_LOJA = store.CHAVE_LOJA
      AND TRY_CONVERT(int, A.PERIODO) = @period
    LEFT JOIN TESTE..TB_COORD_BE_IGOR AS coord
      ON coord.CHAVE_LOJA = store.CHAVE_LOJA
    LEFT JOIN ConsortiumProduction AS E
      ON TRY_CONVERT(int, E.ANO_MES) = @period
      AND E.CHAVE_LOJA = store.CHAVE_LOJA
    ${includeHistory ? `OUTER APPLY (
      SELECT MAX(
        CASE WHEN ISNULL(${historyMetricExpression}, 0) <> 0 THEN 1 ELSE 0 END
      ) AS hasProductionLast4Months
      FROM DATAWAREHOUSE..TB_INDICADORES_BE AS AH
      LEFT JOIN ConsortiumProduction AS EH
        ON TRY_CONVERT(int, EH.ANO_MES) = TRY_CONVERT(int, AH.PERIODO)
        AND EH.CHAVE_LOJA = AH.CHAVE_LOJA
      WHERE AH.CHAVE_LOJA = store.CHAVE_LOJA
        AND TRY_CONVERT(int, AH.PERIODO) BETWEEN
          YEAR(DATEADD(month, -3, DATEFROMPARTS(@period / 100, @period % 100, 1))) * 100
            + MONTH(DATEADD(month, -3, DATEFROMPARTS(@period / 100, @period % 100, 1)))
          AND @period
    ) AS history` : ''}
    WHERE ${storeKeys ? '1 = 1' : 'store.CD_MUNIC IS NOT NULL'}
      ${scopeFilter}
      AND EXISTS (
        SELECT 1
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
        WHERE TRY_CONVERT(bigint, esc.COD_AG) = TRY_CONVERT(bigint, store.COD_AG_LOJA)
          ${accessSql}
      )
    ORDER BY value DESC, nome ASC
  `);

  return result.recordset ?? [];
}

async function fetchProductionHeatmapStoresFromCache({
  metricId,
  period,
  municipalityCode = null,
  uf = null,
  scope = null,
  storeKeys = null,
  user,
}) {
  const cacheMetric = productionCacheMetricSql(metricId, 'cache');
  if (!cacheMetric) throw new Error('Indicador de mapa de produção inválido.');

  const code = String(municipalityCode ?? '').trim();
  const ufCode = String(uf ?? '').trim().toUpperCase();
  if (!code && !ufCode && !Array.isArray(storeKeys) && scope !== 'brazil') {
    throw new Error('Informe municipalityCode ou uf para lojas do mapa de produção.');
  }

  const request = pool.request();
  request.input('period', period);
  if (code) request.input('municipalityCode', code);
  if (ufCode) request.input('uf', ufCode);
  if (storeKeys) request.input('heatmapStoreKeys', JSON.stringify(storeKeys));
  const accessSql = applyProductionAccessScope(
    request,
    user,
    'esc',
    'heatmapStoresCacheAuthCodFunc'
  );
  const scopeFilter = storeKeys
    ? 'AND CONVERT(nvarchar(100), cache.CHAVE_LOJA) IN (SELECT value FROM OPENJSON(@heatmapStoreKeys))'
    : code
    ? 'AND cache.COD_MUNICIPIO = @municipalityCode'
    : ufCode ? 'AND cache.UF = @uf' : '';

  const result = await request.query(`
    SELECT
      CONVERT(nvarchar(100), cache.CHAVE_LOJA) AS chaveLoja,
      cache.NOME_LOJA AS nome,
      CONVERT(nvarchar(50), cache.COD_AG) AS codAg,
      cache.NOME_AG AS nomeAg,
      cache.COD_MUNICIPIO AS municipalityCode,
      cache.NOME_MUNICIPIO AS municipalityName,
      cache.UF AS uf,
      CAST(${cacheMetric.value} AS float) AS value,
      CAST(${cacheMetric.producedLast4Months} AS bit) AS hasProductionLast4Months,
      CAST(cache.QTD_CONTAS AS float) AS qtdContas,
      CAST(cache.LONGITUDE AS float) AS lon,
      CAST(cache.LATITUDE AS float) AS lat,
      details.DT_ENCERRAMENTO_BACEN AS dataEncerramentoBacen,
      ${portfolioActivitySql('details')},
      details.DATA_BLOQUEIO AS dataBloqueio,
      ${markerStoreTypeSql('details')} AS tipoPosto,
      LTRIM(RTRIM(details.DESC_SEGTO)) AS segmento
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache
    LEFT JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS details
      ON TRY_CONVERT(bigint, details.CHAVE_LOJA) = cache.CHAVE_LOJA
    WHERE cache.PERIODO = @period
      ${storeKeys ? '' : 'AND cache.MUNICIPIO_INFORMADO = 1'}
      ${scopeFilter}
      AND EXISTS (
        SELECT 1
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
        WHERE TRY_CONVERT(bigint, esc.COD_AG) = cache.COD_AG
          ${accessSql}
      )
    ORDER BY value DESC, nome ASC;
  `);

  return result.recordset ?? [];
}

export async function fetchProductionHeatmapStores(args) {
  // An explicit empty territory must never turn into an unfiltered query.
  if (Array.isArray(args.storeKeys) && args.storeKeys.length === 0) return [];
  if (await productionHeatmapCacheReady(args.period)) {
    try {
      return await fetchProductionHeatmapStoresFromCache(args);
    } catch (error) {
      console.warn('[mapa-producao] Cache do ranking indisponível; usando fonte:', error?.message ?? error);
    }
  }
  return fetchProductionHeatmapStoresFromSource(args);
}

function bindProductionExportPeriods(request, period) {
  const periods = productionHeatmapPeriodWindow(period, 4);
  periods.forEach((value, index) => request.input(`exportPeriodM${index}`, value));
  return periods;
}

function productionExportScope({ municipalityCode, uf }) {
  const code = String(municipalityCode ?? '').trim();
  const ufCode = String(uf ?? '').trim().toUpperCase();
  if (!code && !ufCode) {
    throw new Error('Informe municipalityCode ou uf para exportar as lojas.');
  }
  return { code, ufCode };
}

async function fetchProductionHeatmapStoresExportFromCache({
  metricId,
  period,
  municipalityCode = null,
  uf = null,
  user,
}) {
  const currentMetric = productionCacheMetricSql(metricId, 'cache');
  const historyMetric = productionCacheMetricSql(metricId, 'historyCache');
  if (!currentMetric || !historyMetric) {
    throw new Error('Indicador de mapa de produção inválido.');
  }
  const { code, ufCode } = productionExportScope({ municipalityCode, uf });
  const request = pool.request();
  bindProductionExportPeriods(request, period);
  if (code) request.input('exportMunicipalityCode', code);
  if (ufCode) request.input('exportUf', ufCode);
  const accessSql = applyProductionAccessScope(
    request,
    user,
    'esc',
    'heatmapExportCacheAuthCodFunc'
  );
  const scopeFilter = code
    ? 'AND cache.COD_MUNICIPIO = @exportMunicipalityCode'
    : 'AND cache.UF = @exportUf';

  const result = await request.query(`
    SELECT
      cache.CHAVE_LOJA AS chaveLoja,
      cache.NOME_LOJA AS nome,
      cache.COD_AG AS codAg,
      cache.NOME_AG AS nomeAg,
      cache.COD_MUNICIPIO AS municipalityCode,
      cache.NOME_MUNICIPIO AS municipalityName,
      cache.UF AS uf,
      cache.LONGITUDE AS longitude,
      cache.LATITUDE AS latitude,
      CASE
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) IN (N'Tradicional', N'Ilha') THEN N'Varejo'
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) = N'Gerenciada' THEN N'Grandes Redes'
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) = N'Exclusivo' THEN N'Exclusivo'
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) = N'Mesa de Negócios' THEN N'Casas Bahia'
        ELSE LTRIM(RTRIM(details.TIPO_POSTO))
      END AS tipoPosto,
      LTRIM(RTRIM(details.DESC_SEGTO)) AS segmento,
      CAST(CASE WHEN UPPER(LTRIM(RTRIM(details.BE_ORG_PAGADOR))) = 'S' THEN 1 ELSE 0 END AS bit) AS orgaoPagador,
      LTRIM(RTRIM(details.STATUS_TABLET)) AS statusTablet,
      LTRIM(RTRIM(details.DATA_BLOQUEIO)) AS dataBloqueio,
      LTRIM(RTRIM(details.MOTIVO_BLOQUEIO)) AS motivoBloqueio,
      details.DATA_ULT_TRANSACAO AS dataUltimaTransacao,
      hierarchy.CHAVE_GERENCIA_AREA AS chaveGerenciaArea,
      hierarchy.DESC_GERENCIA_AREA AS descGerenciaArea,
      areaManager.NOME_FUNC AS gerenteArea,
      areaManager.GUERRA_FUNC AS gerenteAreaGuerra,
      hierarchy.CHAVE_COORDENACAO AS chaveCoordenacao,
      hierarchy.DESC_COORDENACAO AS descCoordenacao,
      coordinator.NOME_FUNC AS coordenador,
      coordinator.GUERRA_FUNC AS coordenadorGuerra,
      hierarchy.CHAVE_SUPERVISAO AS chaveSupervisao,
      hierarchy.DESC_SUPERVISAO AS descSupervisao,
      supervisor.NOME_FUNC AS supervisor,
      supervisor.GUERRA_FUNC AS supervisorGuerra,
      CAST(${currentMetric.value} AS float) AS valueM0,
      CAST(ISNULL(history.valueM1, 0) AS float) AS valueM1,
      CAST(ISNULL(history.valueM2, 0) AS float) AS valueM2,
      CAST(ISNULL(history.valueM3, 0) AS float) AS valueM3
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache
    INNER JOIN DATALAKE..DL_BRADESCO_EXPRESSO AS details
      ON TRY_CONVERT(bigint, details.CHAVE_LOJA) = cache.CHAVE_LOJA
    OUTER APPLY (
      SELECT
        MAX(CASE WHEN historyCache.PERIODO = @exportPeriodM1 THEN ${historyMetric.value} END) AS valueM1,
        MAX(CASE WHEN historyCache.PERIODO = @exportPeriodM2 THEN ${historyMetric.value} END) AS valueM2,
        MAX(CASE WHEN historyCache.PERIODO = @exportPeriodM3 THEN ${historyMetric.value} END) AS valueM3
      FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS historyCache
      WHERE historyCache.CHAVE_LOJA = cache.CHAVE_LOJA
        AND historyCache.PERIODO IN (@exportPeriodM1, @exportPeriodM2, @exportPeriodM3)
    ) AS history
    OUTER APPLY (
      SELECT TOP (1)
        ent.CHAVE_GERENCIA_AREA,
        ent.DESC_GERENCIA_AREA,
        ent.CHAVE_COORDENACAO,
        ent.DESC_COORDENACAO,
        ent.CHAVE_SUPERVISAO,
        ent.DESC_SUPERVISAO
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
      WHERE TRY_CONVERT(bigint, ent.COD_AG) = cache.COD_AG
      ORDER BY ent.CHAVE_SUPERVISAO, ent.CHAVE_COORDENACAO, ent.CHAVE_GERENCIA_AREA
    ) AS hierarchy
    LEFT JOIN TESTE..TB_COORD_GA AS areaManager
      ON areaManager.CHAVE_GERENCIA_AREA = hierarchy.CHAVE_GERENCIA_AREA
    LEFT JOIN TESTE..TB_COORD_COORDENADOR AS coordinator
      ON coordinator.CHAVE_COORDENACAO = hierarchy.CHAVE_COORDENACAO
    LEFT JOIN TESTE..TB_COORD_SUP AS supervisor
      ON supervisor.CHAVE_SUPERVISAO = hierarchy.CHAVE_SUPERVISAO
    WHERE cache.PERIODO = @exportPeriodM0
      AND cache.MUNICIPIO_INFORMADO = 1
      ${scopeFilter}
      AND EXISTS (
        SELECT 1
        FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
        WHERE TRY_CONVERT(bigint, esc.COD_AG) = cache.COD_AG
          ${accessSql}
      )
    ORDER BY valueM0 DESC, nome ASC;
  `);
  return result.recordset ?? [];
}

async function fetchProductionHeatmapStoresExportFromSource({
  metricId,
  period,
  municipalityCode = null,
  uf = null,
  user,
}) {
  const metricExpressions = await Promise.all(['A0', 'A1', 'A2', 'A3'].map((alias, index) =>
    sourceProductionMetricSql(metricId, alias, `E${index}`)
  ));
  if (metricExpressions.some((expression) => !expression)) {
    throw new Error('Indicador de mapa de produção inválido.');
  }
  const { code, ufCode } = productionExportScope({ municipalityCode, uf });
  const request = pool.request();
  bindProductionExportPeriods(request, period);
  if (code) request.input('exportMunicipalityCode', code);
  if (ufCode) request.input('exportUf', ufCode);
  const accessSql = applyProductionAccessScope(
    request,
    user,
    'esc',
    'heatmapExportSourceAuthCodFunc'
  );
  const scopeFilter = code
    ? `AND RIGHT(REPLICATE('0', 7) + LTRIM(RTRIM(STR(ROUND(CONVERT(float, details.CD_MUNIC), 0), 20, 0))), 7) = @exportMunicipalityCode`
    : `AND UPPER(LTRIM(RTRIM(CONVERT(varchar(2), details.UF)))) = @exportUf`;

  const result = await request.query(`
    ;WITH ConsortiumProduction AS (
      SELECT TRY_CONVERT(int, ANO_MES) AS PERIODO, CHAVE_LOJA, SUM(REALIZADO) AS REALIZADO
      FROM PADE..REALIZADO_CREDITO_CONCEDIDO
      WHERE INDICADOR = 'CONSORCIO'
      GROUP BY TRY_CONVERT(int, ANO_MES), CHAVE_LOJA
    )
    SELECT DISTINCT
      details.CHAVE_LOJA AS chaveLoja,
      LTRIM(RTRIM(details.NOME_LOJA)) AS nome,
      details.COD_AG_LOJA AS codAg,
      LTRIM(RTRIM(details.NOME_AG)) AS nomeAg,
      RIGHT(REPLICATE('0', 7) + LTRIM(RTRIM(STR(ROUND(CONVERT(float, details.CD_MUNIC), 0), 20, 0))), 7) AS municipalityCode,
      LTRIM(RTRIM(details.MUNICIPIO)) AS municipalityName,
      UPPER(LTRIM(RTRIM(CONVERT(varchar(2), details.UF)))) AS uf,
      coord.LONGITUDE AS longitude,
      coord.LATITUDE AS latitude,
      CASE
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) IN (N'Tradicional', N'Ilha') THEN N'Varejo'
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) = N'Gerenciada' THEN N'Grandes Redes'
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) = N'Exclusivo' THEN N'Exclusivo'
        WHEN LTRIM(RTRIM(details.TIPO_POSTO)) = N'Mesa de Negócios' THEN N'Casas Bahia'
        ELSE LTRIM(RTRIM(details.TIPO_POSTO))
      END AS tipoPosto,
      LTRIM(RTRIM(details.DESC_SEGTO)) AS segmento,
      CAST(CASE WHEN UPPER(LTRIM(RTRIM(details.BE_ORG_PAGADOR))) = 'S' THEN 1 ELSE 0 END AS bit) AS orgaoPagador,
      LTRIM(RTRIM(details.STATUS_TABLET)) AS statusTablet,
      LTRIM(RTRIM(details.DATA_BLOQUEIO)) AS dataBloqueio,
      LTRIM(RTRIM(details.MOTIVO_BLOQUEIO)) AS motivoBloqueio,
      details.DATA_ULT_TRANSACAO AS dataUltimaTransacao,
      hierarchy.CHAVE_GERENCIA_AREA AS chaveGerenciaArea,
      hierarchy.DESC_GERENCIA_AREA AS descGerenciaArea,
      areaManager.NOME_FUNC AS gerenteArea,
      areaManager.GUERRA_FUNC AS gerenteAreaGuerra,
      hierarchy.CHAVE_COORDENACAO AS chaveCoordenacao,
      hierarchy.DESC_COORDENACAO AS descCoordenacao,
      coordinator.NOME_FUNC AS coordenador,
      coordinator.GUERRA_FUNC AS coordenadorGuerra,
      hierarchy.CHAVE_SUPERVISAO AS chaveSupervisao,
      hierarchy.DESC_SUPERVISAO AS descSupervisao,
      supervisor.NOME_FUNC AS supervisor,
      supervisor.GUERRA_FUNC AS supervisorGuerra,
      CAST(ISNULL(${metricExpressions[0]}, 0) AS float) AS valueM0,
      CAST(ISNULL(${metricExpressions[1]}, 0) AS float) AS valueM1,
      CAST(ISNULL(${metricExpressions[2]}, 0) AS float) AS valueM2,
      CAST(ISNULL(${metricExpressions[3]}, 0) AS float) AS valueM3
    FROM DATALAKE..DL_BRADESCO_EXPRESSO AS details
    LEFT JOIN TESTE..TB_COORD_BE_IGOR AS coord ON coord.CHAVE_LOJA = details.CHAVE_LOJA
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS A0 ON A0.CHAVE_LOJA = details.CHAVE_LOJA AND TRY_CONVERT(int, A0.PERIODO) = @exportPeriodM0
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS A1 ON A1.CHAVE_LOJA = details.CHAVE_LOJA AND TRY_CONVERT(int, A1.PERIODO) = @exportPeriodM1
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS A2 ON A2.CHAVE_LOJA = details.CHAVE_LOJA AND TRY_CONVERT(int, A2.PERIODO) = @exportPeriodM2
    LEFT JOIN DATAWAREHOUSE..TB_INDICADORES_BE AS A3 ON A3.CHAVE_LOJA = details.CHAVE_LOJA AND TRY_CONVERT(int, A3.PERIODO) = @exportPeriodM3
    LEFT JOIN ConsortiumProduction AS E0 ON E0.CHAVE_LOJA = details.CHAVE_LOJA AND E0.PERIODO = @exportPeriodM0
    LEFT JOIN ConsortiumProduction AS E1 ON E1.CHAVE_LOJA = details.CHAVE_LOJA AND E1.PERIODO = @exportPeriodM1
    LEFT JOIN ConsortiumProduction AS E2 ON E2.CHAVE_LOJA = details.CHAVE_LOJA AND E2.PERIODO = @exportPeriodM2
    LEFT JOIN ConsortiumProduction AS E3 ON E3.CHAVE_LOJA = details.CHAVE_LOJA AND E3.PERIODO = @exportPeriodM3
    OUTER APPLY (
      SELECT TOP (1)
        ent.CHAVE_GERENCIA_AREA, ent.DESC_GERENCIA_AREA,
        ent.CHAVE_COORDENACAO, ent.DESC_COORDENACAO,
        ent.CHAVE_SUPERVISAO, ent.DESC_SUPERVISAO
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
      WHERE TRY_CONVERT(bigint, ent.COD_AG) = TRY_CONVERT(bigint, details.COD_AG_LOJA)
      ORDER BY ent.CHAVE_SUPERVISAO, ent.CHAVE_COORDENACAO, ent.CHAVE_GERENCIA_AREA
    ) AS hierarchy
    LEFT JOIN TESTE..TB_COORD_GA AS areaManager ON areaManager.CHAVE_GERENCIA_AREA = hierarchy.CHAVE_GERENCIA_AREA
    LEFT JOIN TESTE..TB_COORD_COORDENADOR AS coordinator ON coordinator.CHAVE_COORDENACAO = hierarchy.CHAVE_COORDENACAO
    LEFT JOIN TESTE..TB_COORD_SUP AS supervisor ON supervisor.CHAVE_SUPERVISAO = hierarchy.CHAVE_SUPERVISAO
    WHERE details.CD_MUNIC IS NOT NULL
      ${scopeFilter}
      AND EXISTS (
        SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS esc
        WHERE TRY_CONVERT(bigint, esc.COD_AG) = TRY_CONVERT(bigint, details.COD_AG_LOJA)
          ${accessSql}
      )
    ORDER BY valueM0 DESC, nome ASC;
  `);
  return result.recordset ?? [];
}

export async function fetchProductionHeatmapStoresExport(args) {
  if (await productionHeatmapCacheReady(args.period)) {
    try {
      return await fetchProductionHeatmapStoresExportFromCache(args);
    } catch (error) {
      console.warn('[mapa-producao] Cache da exportação indisponível; usando fonte:', error?.message ?? error);
    }
  }
  return fetchProductionHeatmapStoresExportFromSource(args);
}

export async function fetchStoreProductionHistory(chaveLoja) {
  const request = pool.request();
  request.input('chaveLoja', String(chaveLoja ?? '').trim());
  const businessQuantitySql = storeBusinessQuantitySql('A', 'E');
  const creditQuantitySql = storeCreditQuantitySql('A');
  const consigQuantitySql = productionMetricSql('qtdConsig', 'A', 'E') ?? '0';
  const consigValueSql = productionMetricSql('vlrConsig', 'A', 'E') ?? '0';
  const [superQuantitySql, debitInsuranceQuantitySql, insuranceQuantitySql] = await Promise.all([
    sourceProductionMetricSql('qtdSuper'),
    sourceProductionMetricSql('qtdSegDebito'),
    sourceProductionMetricSql('segTotal'),
  ]);

  const result = await request.query(`
    SELECT
      historico.periodo,
      historico.qtdTrxContabil,
      historico.qtdTrxNegocio,
      historico.qtdContas,
      historico.qtdConsig,
      historico.vlrConsig,
      historico.qtdLime,
      historico.vlrLime,
      historico.qtdCreditoParcelado,
      historico.vlrCreditoParcelado,
      historico.qtdCartao,
      historico.vlrFatCielo,
      historico.qtdFgts,
      historico.qtdVida,
      historico.qtdMicro,
      historico.qtdResidencial,
      historico.qtdDental,
      historico.qtdSuper,
      historico.qtdSegDebito,
      historico.qtdConsorcio,
      historico.qtdExpSorte,
      historico.qtdCred,
      historico.vlrCred,
      historico.segTotal
    FROM (
      SELECT TOP (13)
        TRY_CONVERT(int, A.PERIODO) AS periodo,
        ISNULL(A.QTD_TRX_CONTABIL_DTLHES, 0) AS qtdTrxContabil,

        ${businessQuantitySql} AS qtdTrxNegocio,

        ISNULL(A.QTD_CONTAS_TABLET_POS, 0)
          + ISNULL(A.QTD_CONTA_SALARIO, 0) AS qtdContas,

        ${consigQuantitySql} AS qtdConsig,

        ${consigValueSql} AS vlrConsig,

        ISNULL(A.QTD_LIME_DTLHES, 0)
          + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0) AS qtdLime,

        ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO, 0)
          + ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO_PLATAFORMA, 0) AS vlrLime,

        ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0) AS qtdCreditoParcelado,

        ISNULL(A.VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO, 0) AS vlrCreditoParcelado,

        ISNULL(A.QTD_CARTAO_CONTRATADO, 0)
          + ISNULL(A.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
          + ISNULL(A.QTD_CARTAO_AVULSO_PLATAFORMA, 0) AS qtdCartao,

        ISNULL(A.VLR_FAT_CIELO, 0) AS vlrFatCielo,

        ISNULL(A.QTD_FGTS, 0) AS qtdFgts,
        ISNULL(A.QTD_MICRO_VIVAVIDA, 0) AS qtdVida,
        ISNULL(A.QTD_MICROSSEGUROS, 0) AS qtdMicro,
        ISNULL(A.QTD_SEG_RESIDENCIAL, 0) AS qtdResidencial,

        ISNULL(A.QTD_PLANO_ODONTO, 0)
          + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0) AS qtdDental,

        ${superQuantitySql} AS qtdSuper,

        ${debitInsuranceQuantitySql} AS qtdSegDebito,

        CASE
          WHEN TRY_CONVERT(int, A.PERIODO) > 202606
            AND ISNULL(E.REALIZADO, 0) > 0 THEN 1
          ELSE 0
        END AS qtdConsorcio,

        CASE
          WHEN TRY_CONVERT(int, A.PERIODO) <= 202606
            THEN ISNULL(A.VLR_EXP_SORTE, 0) / 50.0
          ELSE FLOOR(ISNULL(A.VLR_EXP_SORTE, 0) / 50.0)
        END AS qtdExpSorte,

        ${creditQuantitySql} AS qtdCred,

        ISNULL(A.VLR_CONSIG_CONTRATO_AVERBADO, 0)
          + ISNULL(A.VLR_CONSIG_CONTRATO_AVERBADO_PLATAF, 0)
          + ISNULL(A.VLR_EMPRESTIMO_CRED_CONSIG_PUB_AVERB, 0)
          + ISNULL(A.VLR_EMPRESTIMO_CRED_CONSIG_PRIV_AVERB, 0)
          + ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO, 0)
          + ISNULL(A.VLR_LIME_DTLHES_EMPRESTIMO_PLATAFORMA, 0)
          + ISNULL(A.VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO, 0) AS vlrCred,

        ${insuranceQuantitySql} AS segTotal
      FROM DATAWAREHOUSE..TB_INDICADORES_BE AS A
      LEFT JOIN (
        SELECT
          ANO_MES,
          CHAVE_LOJA,
          SUM(REALIZADO) AS REALIZADO
        FROM PADE..REALIZADO_CREDITO_CONCEDIDO
        WHERE INDICADOR = 'CONSORCIO'
        GROUP BY ANO_MES, CHAVE_LOJA
      ) AS E
        ON TRY_CONVERT(int, E.ANO_MES) = TRY_CONVERT(int, A.PERIODO)
        AND E.CHAVE_LOJA = A.CHAVE_LOJA
      WHERE A.CHAVE_LOJA = @chaveLoja
        AND TRY_CONVERT(int, A.PERIODO) IS NOT NULL
        AND TRY_CONVERT(int, A.PERIODO) <= YEAR(GETDATE()) * 100 + MONTH(GETDATE())
      ORDER BY TRY_CONVERT(int, A.PERIODO) DESC
    ) AS historico
    ORDER BY historico.periodo ASC
  `);

  return result.recordset;
}

/**
 * Certificações vinculadas à loja.
 *
 * Mantém uma linha sem pessoa quando a loja ainda não possui certificado,
 * permitindo distinguir o prazo inicial de 60 dias do bloqueio definitivo.
 */
export async function fetchStoreCertifications(chaveLoja) {
  const request = pool.request();
  request.input('certificationChaveLoja', String(chaveLoja ?? '').trim());

  const result = await request.query(`
    WITH LOJAS AS (
      SELECT
        A.CHAVE_LOJA,
        A.CNPJ_LOJA,
        MAX(B.DATA_INAUGURACAO) AS DATA_INAUGURACAO
      FROM MESU..TB_CERTIFICADOS_PRACTA AS A
      INNER JOIN MESU..TB_CERTIFICADOS_TOTUM AS B
        ON A.CHAVE_LOJA = B.CHAVE_LOJA
      INNER JOIN MESU..TB_EMPRESAS AS C
        ON C.COD_EMP = A.COD_EMP
      WHERE C.COD_EMP NOT IN (
        '29000',
        '29001',
        '29002',
        '29003',
        '97463',
        '32399',
        '20077',
        '257956'
      )
        AND LTRIM(RTRIM(CONVERT(NVARCHAR(100), A.CHAVE_LOJA))) =
          @certificationChaveLoja
      GROUP BY
        A.CHAVE_LOJA,
        A.CNPJ_LOJA
    ),
    ULTIMOS_CERTIFICADOS AS (
      SELECT
        certificado.CNPJ,
        certificado.CPF,
        MAX(certificado.DATA_CERTIFICACAO) AS MAX_DATA_CERTIFICACAO
      FROM MESU..TB_CERTIFICADOS AS certificado
      INNER JOIN LOJAS AS loja
        ON loja.CNPJ_LOJA = certificado.CNPJ
      GROUP BY
        certificado.CNPJ,
        certificado.CPF
    ),
    CERTIFICADOS AS (
      SELECT
        certificado.CNPJ,
        certificado.CPF,
        certificado.NOME_INSCRITO,
        certificado.DATA_CERTIFICACAO
      FROM ULTIMOS_CERTIFICADOS AS ultimo
      INNER JOIN MESU..TB_CERTIFICADOS AS certificado
        ON ultimo.CPF = certificado.CPF
       AND ultimo.CNPJ = certificado.CNPJ
       AND ultimo.MAX_DATA_CERTIFICACAO = certificado.DATA_CERTIFICACAO
    ),
    BASE AS (
      SELECT
        loja.CHAVE_LOJA,
        certificado.NOME_INSCRITO,
        certificado.CPF,
        CASE
          WHEN certificado.DATA_CERTIFICACAO IS NOT NULL
               AND DATEDIFF(
                 DAY,
                 GETDATE(),
                 DATEADD(YEAR, 5, certificado.DATA_CERTIFICACAO)
               ) BETWEEN 1 AND 90
            THEN 'CERTIFICAÇÃO OK - PENDENTE RENOVAÇÃO'
          WHEN certificado.DATA_CERTIFICACAO IS NOT NULL
               AND DATEADD(YEAR, 5, certificado.DATA_CERTIFICACAO) > GETDATE()
            THEN 'CERTIFICAÇÃO OK'
          WHEN certificado.DATA_CERTIFICACAO IS NOT NULL
               AND GETDATE() >= DATEADD(YEAR, 5, certificado.DATA_CERTIFICACAO)
            THEN 'BLOQUEADO - PERDA DA CERTIFICAÇÃO'
          WHEN certificado.DATA_CERTIFICACAO IS NULL
               AND DATEDIFF(DAY, loja.DATA_INAUGURACAO, GETDATE()) >= 60
            THEN 'BLOQUEADO - SEM CERTIFICAÇÃO'
          WHEN certificado.DATA_CERTIFICACAO IS NULL
               AND DATEDIFF(DAY, loja.DATA_INAUGURACAO, GETDATE()) < 60
            THEN 'A BLOQUEAR - SEM CERTIFICAÇÃO'
          ELSE 'SEM CERTIFICAÇÃO'
        END AS STATUS_CERTIFICACAO,
        certificado.DATA_CERTIFICACAO,
        CASE
          WHEN certificado.DATA_CERTIFICACAO IS NULL THEN NULL
          ELSE DATEADD(YEAR, 5, certificado.DATA_CERTIFICACAO)
        END AS DATA_VENCIMENTO
      FROM LOJAS AS loja
      LEFT JOIN CERTIFICADOS AS certificado
        ON certificado.CNPJ = loja.CNPJ_LOJA
    )
    SELECT DISTINCT
      CHAVE_LOJA,
      CASE
        WHEN NOME_INSCRITO IS NULL THEN NULL
        ELSE UPPER(
          LTRIM(
            RTRIM(
              REPLACE(
                REPLACE(
                  REPLACE(NOME_INSCRITO, ' ', '<>'),
                  '><',
                  ''
                ),
                '<>',
                ' '
              )
            )
          )
        )
      END AS NOME_INSCRITO,
      CPF,
      STATUS_CERTIFICACAO,
      DATA_CERTIFICACAO,
      DATA_VENCIMENTO
    FROM BASE
    ORDER BY
      DATA_VENCIMENTO ASC,
      NOME_INSCRITO ASC
  `);

  return result.recordset ?? [];
}

/**
 * Contas por dia útil do período selecionado. Agrega antes de juntar o calendário.
 */
export async function fetchStoreAccountsDaily(chaveLoja, period) {
  const request = pool.request();
  request.input('chaveLoja', String(chaveLoja).trim());
  request.input('period', Number(period.replace('-', '')));
  request.input('periodStart', `${period}-01`);
  const result = await request.query(`
    WITH calendar AS (
      SELECT CONVERT(date, DT_REFERENCIA) AS date,
        MAX(CASE WHEN QT_DIAS_UTEIS_MES = 0 THEN 1 ELSE QT_DIAS_UTEIS_MES END) AS day
      FROM MESU..TB_DIA_UTIL
      WHERE DT_REFERENCIA >= CONVERT(date, @periodStart, 23)
        AND DT_REFERENCIA < DATEADD(month, 1, CONVERT(date, @periodStart, 23))
      GROUP BY CONVERT(date, DT_REFERENCIA)
    ), availableDates AS (
      SELECT DISTINCT CONVERT(date, ANO_MES) AS date
      FROM DATAWAREHOUSE..TB_INDICADORES_BE_DIA
      WHERE PERIODO = @period
    ), production AS (
      SELECT CONVERT(date, A.ANO_MES) AS date,
        SUM(CAST(${productionMetricSql('qtdContas', 'A')} AS float)) AS value
      FROM DATAWAREHOUSE..TB_INDICADORES_BE_DIA A
      WHERE A.PERIODO = @period AND A.CHAVE_LOJA = @chaveLoja
      GROUP BY CONVERT(date, A.ANO_MES)
    )
    SELECT calendar.day, SUM(ISNULL(production.value, 0)) AS value
    FROM availableDates
    LEFT JOIN calendar ON calendar.date = availableDates.date
    LEFT JOIN production ON production.date = availableDates.date
    GROUP BY calendar.day
    ORDER BY calendar.day;
  `);
  const rows = result.recordset ?? [];
  // Never turn a missing calendar or source period into a partial/zero chart.
  const available = rows.length > 0 && rows.every((row) => Number.isInteger(Number(row.day)) && Number(row.day) > 0 && Number.isFinite(Number(row.value)));
  return { period, available, points: available ? rows.map((row) => ({ day: Number(row.day), value: Number(row.value) })) : [] };
}

/** Produção de negócios por dia útil dos três períodos mais recentes. */
export async function fetchStoreBusinessDailyHistory(chaveLoja) {
  const request = pool.request();
  request.input('chaveLoja', String(chaveLoja ?? '').trim());

  const result = await request.query(`
    WITH producaoDiaria AS (
      SELECT
        TRY_CONVERT(int, A.PERIODO) AS periodo,
        CASE
          WHEN ISNULL(B.QT_DIAS_UTEIS_MES, 0) = 0 THEN 1
          ELSE B.QT_DIAS_UTEIS_MES
        END AS diaUtil,
        SUM(
          CASE
            WHEN TRY_CONVERT(int, A.PERIODO) <= 202606 THEN
              ISNULL(A.QTD_CONTAS_TABLET_POS, 0)
                + ISNULL(A.QTD_CONTA_SALARIO, 0)
                + ISNULL(A.QTD_CONSIG_AVERBADO, 0)
                + ISNULL(A.QTD_CONSIG_AVERBADO_PLATAF, 0)
                + ISNULL(A.QTD_LIME_DTLHES, 0)
                + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0)
                + ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0)
                + ISNULL(A.QTD_CARTAO_CONTRATADO, 0)
                + ISNULL(A.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
                + ISNULL(A.QTD_CARTAO_AVULSO_PLATAFORMA, 0)
                + ISNULL(A.QTD_FGTS, 0)
                + ISNULL(A.QTD_MICRO_VIVAVIDA, 0)
                + ISNULL(A.QTD_MICROSSEGUROS, 0)
                + ISNULL(A.QTD_SEG_RESIDENCIAL, 0)
                + ISNULL(A.QTD_PLANO_ODONTO, 0)
                + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0)
                + ISNULL(A.QTD_SUPER_PROTEGIDO, 0)
                + ISNULL(A.QTD_SUPERPROTEGIDO_PLATAFORMA, 0)
                + ISNULL(A.QTD_SEG_CARTAO_DEB_CTA, 0)
                + ISNULL(A.QTD_SEG_CARTAO_DEB_DESBL, 0)
                + (ISNULL(A.VLR_EXP_SORTE, 0) / 50.0)
            ELSE
              ISNULL(A.QTD_CONTAS_TABLET_POS, 0)
                + ISNULL(A.QTD_CONTA_SALARIO, 0)
                + ISNULL(A.QTD_CONSIG_AVERBADO, 0)
                + ISNULL(A.QTD_CONSIG_AVERBADO_PLATAF, 0)
                + ISNULL(A.QTD_LIME_DTLHES, 0)
                + ISNULL(A.QTD_LIME_DTLHES_PLATAFORMA, 0)
                + ISNULL(A.QTD_CREDITO_PARCEL_DTLHES, 0)
                + ISNULL(A.QTD_CARTAO_CONTRATADO, 0)
                + ISNULL(A.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
                + ISNULL(A.QTD_CARTAO_AVULSO_PLATAFORMA, 0)
                + ISNULL(A.QTD_FGTS, 0)
                + FLOOR(ISNULL(A.QTD_MICRO_VIVAVIDA, 0) / 3.0)
                + FLOOR(ISNULL(A.QTD_MICROSSEGUROS, 0) / 3.0)
                + ISNULL(A.QTD_SEG_RESIDENCIAL, 0)
                + ISNULL(A.QTD_PLANO_ODONTO, 0)
                + ISNULL(A.QTD_DEPENDENTES_ODONTO, 0)
                + ISNULL(A.QTD_SUPER_PROTEGIDO, 0)
                + ISNULL(A.QTD_SUPERPROTEGIDO_PLATAFORMA, 0)
                + ISNULL(A.QTD_SEG_CARTAO_DEB_CTA, 0)
                + ISNULL(A.QTD_SEG_CARTAO_DEB_DESBL, 0)
                + FLOOR(ISNULL(A.VLR_EXP_SORTE, 0) / 50.0)
          END
        ) AS qtdNeg
      FROM DATAWAREHOUSE..TB_INDICADORES_BE_DIA AS A
      LEFT JOIN MESU..TB_DIA_UTIL AS B
        ON CONVERT(VARCHAR(8), A.ANO_MES, 112) = CONVERT(VARCHAR(8), B.DT_REFERENCIA, 112)
      WHERE A.CHAVE_LOJA = @chaveLoja
        AND TRY_CONVERT(int, A.PERIODO) IS NOT NULL
        AND TRY_CONVERT(int, A.PERIODO) <= YEAR(GETDATE()) * 100 + MONTH(GETDATE())
      GROUP BY
        TRY_CONVERT(int, A.PERIODO),
        CASE
          WHEN ISNULL(B.QT_DIAS_UTEIS_MES, 0) = 0 THEN 1
          ELSE B.QT_DIAS_UTEIS_MES
        END
    ), periodosRecentes AS (
      SELECT
        periodo,
        diaUtil,
        qtdNeg,
        DENSE_RANK() OVER (ORDER BY periodo DESC) AS ordemPeriodo
      FROM producaoDiaria
    )
    SELECT
      periodo,
      diaUtil,
      qtdNeg
    FROM periodosRecentes
    WHERE ordemPeriodo <= 3
    ORDER BY periodo ASC, diaUtil ASC
  `);

  return result.recordset;
}

function normalizeSeatHierarchy(hierarchy = null) {
  if (!hierarchy) return { ga: null, coord: null, sup: null };
  const parse = (...keys) => {
    for (const key of keys) {
      const value = Number(hierarchy[key]);
      if (Number.isFinite(value) && value > 0) return Math.round(value);
    }
    return null;
  };
  return {
    ga: parse('chaveGerenciaArea', 'codGerArea'),
    coord: parse('chaveCoordenacao', 'codCoord'),
    sup: parse('chaveSupervisao', 'codSupervisao'),
  };
}

export async function fetchCommercialSeatCoordinates({ hierarchy = null, user = null } = {}) {
  const request = pool.request();
  const normalized = normalizeSeatHierarchy(hierarchy);
  const hasSupervisao = Number.isFinite(normalized.sup);
  const hasCoordenacao = Number.isFinite(normalized.coord);
  const hasGerenciaArea = Number.isFinite(normalized.ga);

  if (hasGerenciaArea) request.input('seatChaveGerenciaArea', normalized.ga);
  if (hasCoordenacao) request.input('seatChaveCoordenacao', normalized.coord);
  if (hasSupervisao) request.input('seatChaveSupervisao', normalized.sup);

  const gaFilterSql = hasGerenciaArea ? ' AND ent.CHAVE_GERENCIA_AREA = @seatChaveGerenciaArea' : '';
  const coordFilterSql = hasCoordenacao ? ' AND ent.CHAVE_COORDENACAO = @seatChaveCoordenacao' : '';
  const supFilterSql = hasSupervisao ? ' AND ent.CHAVE_SUPERVISAO = @seatChaveSupervisao' : '';
  const gaDirectFilterSql = hasGerenciaArea ? ' AND g.CHAVE_GERENCIA_AREA = @seatChaveGerenciaArea' : '';
  const coordDirectFilterSql = hasCoordenacao ? ' AND c.CHAVE_COORDENACAO = @seatChaveCoordenacao' : '';
  const supDirectFilterSql = hasSupervisao ? ' AND s.CHAVE_SUPERVISAO = @seatChaveSupervisao' : '';
  const entAuthSql = applyAccessScope(request, user, 'ent');
  const gaAccessSql = accessScopeExistsForEntity(
    request,
    user,
    'auth_ent.CHAVE_GERENCIA_AREA = g.CHAVE_GERENCIA_AREA',
    'auth_ent'
  );
  const coordAccessSql = accessScopeExistsForEntity(
    request,
    user,
    'auth_ent.CHAVE_COORDENACAO = c.CHAVE_COORDENACAO',
    'auth_ent'
  );
  const supAccessSql = accessScopeExistsForEntity(
    request,
    user,
    'auth_ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO',
    'auth_ent'
  );

  let query = '';
  if (hasSupervisao) {
    query = `
      SELECT
        CAST(s.CHAVE_SUPERVISAO AS BIGINT) AS entidadeChave,
        s.DESC_SUPERVISAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST((
          SELECT TOP 1 ent.CHAVE_COORDENACAO
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(s.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(s.LON AS float) AS lon,
        CAST(s.LAT AS float) AS lat,
        CAST('supervisor' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_SUP AS s
      WHERE s.LON IS NOT NULL
        AND s.LAT IS NOT NULL
        ${supDirectFilterSql}
        ${supAccessSql}
    `;
  } else if (hasCoordenacao) {
    query = `
      SELECT
        CAST(c.CHAVE_COORDENACAO AS BIGINT) AS entidadeChave,
        c.DESC_COORDENACAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_COORDENACAO = c.CHAVE_COORDENACAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST(c.CHAVE_COORDENACAO AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(c.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(c.LON AS float) AS lon,
        CAST(c.LAT AS float) AS lat,
        CAST('coordenador' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_COORDENADOR AS c
      WHERE c.LON IS NOT NULL
        AND c.LAT IS NOT NULL
        ${coordDirectFilterSql}
        ${coordAccessSql}
      UNION ALL
      SELECT
        CAST(s.CHAVE_SUPERVISAO AS BIGINT) AS entidadeChave,
        s.DESC_SUPERVISAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST((
          SELECT TOP 1 ent.CHAVE_COORDENACAO
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(s.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(s.LON AS float) AS lon,
        CAST(s.LAT AS float) AS lat,
        CAST('supervisor' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_SUP AS s
      WHERE s.LON IS NOT NULL
        AND s.LAT IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
          ${coordFilterSql}
          ${entAuthSql}
        )
    `;
  } else if (hasGerenciaArea) {
    query = `
      SELECT
        CAST(g.CHAVE_GERENCIA_AREA AS BIGINT) AS entidadeChave,
        g.DESC_GERENCIA_AREA AS entidadeNome,
        CAST(g.CHAVE_GERENCIA_AREA AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST(NULL AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(g.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(g.LON AS float) AS lon,
        CAST(g.LAT AS float) AS lat,
        CAST('gerente_area' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_GA AS g
      WHERE g.LON IS NOT NULL
        AND g.LAT IS NOT NULL
        ${gaDirectFilterSql}
        ${gaAccessSql}
      UNION ALL
      SELECT
        CAST(c.CHAVE_COORDENACAO AS BIGINT) AS entidadeChave,
        c.DESC_COORDENACAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_COORDENACAO = c.CHAVE_COORDENACAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST(c.CHAVE_COORDENACAO AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(c.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(c.LON AS float) AS lon,
        CAST(c.LAT AS float) AS lat,
        CAST('coordenador' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_COORDENADOR AS c
      WHERE c.LON IS NOT NULL
        AND c.LAT IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_COORDENACAO = c.CHAVE_COORDENACAO
          ${gaFilterSql}
          ${entAuthSql}
        )
      UNION ALL
      SELECT
        CAST(s.CHAVE_SUPERVISAO AS BIGINT) AS entidadeChave,
        s.DESC_SUPERVISAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST((
          SELECT TOP 1 ent.CHAVE_COORDENACAO
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(s.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(s.LON AS float) AS lon,
        CAST(s.LAT AS float) AS lat,
        CAST('supervisor' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_SUP AS s
      WHERE s.LON IS NOT NULL
        AND s.LAT IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
          ${gaFilterSql}
          ${entAuthSql}
        )
    `;
  } else {
    query = `
      SELECT
        CAST(g.CHAVE_GERENCIA_AREA AS BIGINT) AS entidadeChave,
        g.DESC_GERENCIA_AREA AS entidadeNome,
        CAST(g.CHAVE_GERENCIA_AREA AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST(NULL AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(g.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(g.LON AS float) AS lon,
        CAST(g.LAT AS float) AS lat,
        CAST('gerente_area' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_GA AS g
      WHERE g.LON IS NOT NULL
        AND g.LAT IS NOT NULL
        ${gaAccessSql}
      UNION ALL
      SELECT
        CAST(c.CHAVE_COORDENACAO AS BIGINT) AS entidadeChave,
        c.DESC_COORDENACAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_COORDENACAO = c.CHAVE_COORDENACAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST(c.CHAVE_COORDENACAO AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(c.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(c.LON AS float) AS lon,
        CAST(c.LAT AS float) AS lat,
        CAST('coordenador' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_COORDENADOR AS c
      WHERE c.LON IS NOT NULL
        AND c.LAT IS NOT NULL
        ${coordAccessSql}
      UNION ALL
      SELECT
        CAST(s.CHAVE_SUPERVISAO AS BIGINT) AS entidadeChave,
        s.DESC_SUPERVISAO AS entidadeNome,
        CAST((
          SELECT TOP 1 ent.CHAVE_GERENCIA_AREA
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_GERENCIA_AREA,
        CAST((
          SELECT TOP 1 ent.CHAVE_COORDENACAO
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
        ) AS BIGINT) AS CHAVE_COORDENACAO,
        CAST(s.COD_AG AS NVARCHAR(50)) AS COD_AG,
        CAST(s.LON AS float) AS lon,
        CAST(s.LAT AS float) AS lat,
        CAST('supervisor' AS NVARCHAR(30)) AS commercialLevel
      FROM TESTE..TB_COORD_SUP AS s
      WHERE s.LON IS NOT NULL
        AND s.LAT IS NOT NULL
        ${supAccessSql}
    `;
  }

  const enrichedQuery = `
    WITH seatPoints AS (
      ${query}
    )
    SELECT
      seatPoints.*,
      seatAgency.seatUf,
      COALESCE(supervisor.NOME_FUNC, coordinator.NOME_FUNC, areaManager.NOME_FUNC) AS pessoaNome,
      COALESCE(supervisor.GUERRA_FUNC, coordinator.GUERRA_FUNC, areaManager.GUERRA_FUNC) AS nomeGuerra,
      COALESCE(supervisor.EMAIL_FUNC, coordinator.EMAIL_FUNC, areaManager.EMAIL_FUNC) AS email
    FROM seatPoints
    OUTER APPLY (
      SELECT CASE WHEN COUNT(DISTINCT UPPER(NULLIF(LTRIM(RTRIM(agency.UF)), ''))) = 1
        THEN MAX(UPPER(NULLIF(LTRIM(RTRIM(agency.UF)), ''))) END AS seatUf
      FROM TESTE..TB_COORD_AG_IGOR AS agency
      WHERE TRY_CONVERT(bigint, agency.COD_AG) = TRY_CONVERT(bigint, seatPoints.COD_AG)
    ) AS seatAgency
    LEFT JOIN TESTE..TB_COORD_SUP AS supervisor
      ON seatPoints.commercialLevel = 'supervisor'
      AND supervisor.CHAVE_SUPERVISAO = seatPoints.entidadeChave
    LEFT JOIN TESTE..TB_COORD_COORDENADOR AS coordinator
      ON seatPoints.commercialLevel = 'coordenador'
      AND coordinator.CHAVE_COORDENACAO = seatPoints.entidadeChave
    LEFT JOIN TESTE..TB_COORD_GA AS areaManager
      ON seatPoints.commercialLevel = 'gerente_area'
      AND areaManager.CHAVE_GERENCIA_AREA = seatPoints.entidadeChave
  `;

  const result = await request.query(enrichedQuery);
  return result.recordset;
}
