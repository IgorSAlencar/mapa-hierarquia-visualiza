import { pool, sql } from '../db/sqlServer.js';
import { createPadeProductReader, PADE_INDICATORS, PADE_PROGRAMS, currentPadePeriod, parsePadePeriod, periodToSnapshot, snapshotToPeriod } from '../domain/padePerformance.js';
import { TEAM_LEVELS, padeTeamScope, padePaceReference, parseTeamQuery, teamEntities, selectTeamStructure, teamCoverage, buildPadePortfolio } from '../domain/padeTeam.js';
import { ApiError } from '../domain/apiError.js';
import { sourceProductionMetricSql } from './mapDataRepository.js';
import { padeStoreMetric } from '../../shared/padeStoreMetrics.js';
import { attachPortfolioProduction, portfolioProductionWindow } from '../domain/padePortfolioProduction.js';

function assignment(scope, alias = 'h') {
  return `EXISTS (SELECT 1 FROM TESTE..${scope.table} assigned WHERE assigned.COD_FUNC = @funcional AND assigned.${scope.key} = ${alias}.${scope.key})`;
}
function request(scope) { return pool.request().input('funcional', sql.Int, scope.funcional); }

async function readPadeBusinessDays(reference) {
  const { recordset } = await pool.request()
    .input('periodStart', sql.VarChar(10), reference.periodStart)
    .input('asOfDate', sql.VarChar(10), reference.asOfDate)
    .query(`
      WITH days AS (
        SELECT CAST(D.DT_REFERENCIA AS date) AS DATA,
          CASE WHEN D.QT_DIAS_UTEIS_MES = 0 THEN 1 ELSE D.QT_DIAS_UTEIS_MES END AS DU,
          D.QT_DIAS_UTEIS_MES AS rawDU
        FROM MESU..TB_DIA_UTIL D
        WHERE D.DT_REFERENCIA >= CONVERT(date, @periodStart, 23)
          AND D.DT_REFERENCIA < DATEADD(month, 1, CONVERT(date, @periodStart, 23))
      )
      SELECT MAX(DU) AS totalBusinessDays,
        COALESCE(MAX(CASE WHEN DATA <= CONVERT(date, @asOfDate, 23) AND rawDU > 0 THEN DU END), 0) AS elapsedBusinessDays
      FROM days;
    `);
  const totalBusinessDays = Number(recordset[0]?.totalBusinessDays);
  const elapsedBusinessDays = Number(recordset[0]?.elapsedBusinessDays);
  if (!Number.isInteger(totalBusinessDays) || totalBusinessDays < 1 || totalBusinessDays > 31
    || !Number.isInteger(elapsedBusinessDays) || elapsedBusinessDays < 0 || elapsedBusinessDays > totalBusinessDays) return null;
  return { asOfDate: reference.asOfDate, totalBusinessDays, elapsedBusinessDays,
    remainingBusinessDays: totalBusinessDays - elapsedBusinessDays };
}

async function context(user, query, { portfolio = false, hierarchy = false, maxSnapshot } = {}) {
  const scope = padeTeamScope(user);
  const selection = parseTeamQuery(query, { portfolio: portfolio || hierarchy });
  const req = request(scope);
  if (!portfolio) req.input('maxSnapshot', sql.Int, maxSnapshot);
  const selectionSql = selection.entityType === null ? '' : `AND h.${TEAM_LEVELS[selection.entityType].key} = @entityKey`;
  if (selection.entityType !== null) req.input('entityKey', sql.Int, selection.entityKey);
  const result = await req.query(`
    SELECT DISTINCT ${scope.key} AS entityKey INTO #PadeOwnEntities
    FROM TESTE..${scope.table} WHERE COD_FUNC = @funcional;

    -- Reduz a hierarquia antes de buscar os nomes; desempenho nao precisa de agencias.
    SELECT DISTINCT h.CHAVE_GERENCIA_AREA, h.DESC_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.DESC_COORDENACAO,
      h.CHAVE_SUPERVISAO, h.DESC_SUPERVISAO${portfolio ? ', h.COD_AG' : ''}
    INTO #PadeStructure
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
    WHERE EXISTS (SELECT 1 FROM #PadeOwnEntities own WHERE own.entityKey = h.${scope.key}) ${selectionSql};

    SELECT entityKey FROM #PadeOwnEntities;
    WITH ga AS (
      SELECT CHAVE_GERENCIA_AREA, MIN(NOME_FUNC) AS name FROM TESTE..TB_COORD_GA n
      WHERE EXISTS (SELECT 1 FROM #PadeStructure h WHERE h.CHAVE_GERENCIA_AREA = n.CHAVE_GERENCIA_AREA)
      GROUP BY CHAVE_GERENCIA_AREA
    ), coord AS (
      SELECT CHAVE_COORDENACAO, MIN(NOME_FUNC) AS name FROM TESTE..TB_COORD_COORDENADOR n
      WHERE EXISTS (SELECT 1 FROM #PadeStructure h WHERE h.CHAVE_COORDENACAO = n.CHAVE_COORDENACAO)
      GROUP BY CHAVE_COORDENACAO
    ), sup AS (
      SELECT CHAVE_SUPERVISAO, MIN(NOME_FUNC) AS name FROM TESTE..TB_COORD_SUP n
      WHERE EXISTS (SELECT 1 FROM #PadeStructure h WHERE h.CHAVE_SUPERVISAO = n.CHAVE_SUPERVISAO)
      GROUP BY CHAVE_SUPERVISAO
    )
    SELECT h.*, ga.name AS gaName, coord.name AS coordName, sup.name AS supName
    FROM #PadeStructure h
    LEFT JOIN ga ON ga.CHAVE_GERENCIA_AREA = h.CHAVE_GERENCIA_AREA
    LEFT JOIN coord ON coord.CHAVE_COORDENACAO = h.CHAVE_COORDENACAO
    LEFT JOIN sup ON sup.CHAVE_SUPERVISAO = h.CHAVE_SUPERVISAO
    ORDER BY h.CHAVE_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO;

    ${portfolio ? '' : `
    -- Somente os periodos: o catalogo de indicadores nao depende de ler os valores do HUD.
    SELECT DISTINCT s.DT_DATA FROM PADE..TB_SUPERA_2026 s
    WHERE s.TIPO_ENTIDADE = ${scope.type}
      AND EXISTS (SELECT 1 FROM #PadeOwnEntities own WHERE own.entityKey = s.CHAVE)
      AND s.DT_DATA BETWEEN 20260101 AND @maxSnapshot AND s.DT_DATA % 100 = 1
    ORDER BY s.DT_DATA DESC;`}
  `);
  const ownKeys = result.recordsets[0].map((row) => Number(row.entityKey));
  if (!ownKeys.length) throw new ApiError('Nenhuma entidade está vinculada ao seu perfil.', { status: 403, code: 'PADE_NO_SCOPE' });
  const structure = result.recordsets[1];
  const selected = selectTeamStructure(structure, ownKeys, scope, selection);
  return { scope, selection, ownKeys, selected,
    availablePeriods: portfolio ? [] : result.recordsets[2].map((row) => snapshotToPeriod(row.DT_DATA)) };
}

export async function getPadeTeam(user, query, now = new Date()) {
  const currentPeriod = currentPadePeriod(now);
  const chosenPeriod = parsePadePeriod(query.period, currentPeriod);
  const { scope, selection, ownKeys, selected, availablePeriods } = await context(user, query, {
    maxSnapshot: Math.min(20261201, periodToSnapshot(currentPeriod)),
  });
  const period = chosenPeriod ?? availablePeriods[0] ?? null;
  if (chosenPeriod && !availablePeriods.includes(chosenPeriod)) {
    throw new ApiError('Não há dados de desempenho para o mês selecionado.', { status: 404, code: 'PADE_PERIOD_NOT_FOUND' });
  }
  const type = selection.entityType ?? scope.type;
  const keys = selection.entityKey ? [selection.entityKey] : ownKeys;
  const nodes = teamEntities(selected, type).filter((node) => keys.includes(node.entityKey));
  const entity = keys.length === 1
    ? nodes[0] ?? { entityType: type, entityKey: keys[0], label: `${TEAM_LEVELS[type].label} ${keys[0]}`, name: '', roleLabel: TEAM_LEVELS[type].label }
    : { entityType: type, entityKey: null, label: `${scope.type === 3 ? 'Minhas regiões' : scope.type === 4 ? 'Gerentes Comerciais III' : 'Minhas gerências'} (${keys.length})`, name: '', roleLabel: TEAM_LEVELS[type].label };
  const childType = type === 5 && selection.level !== 'commercial' ? 4 : type > 3 ? 3 : null;
  const children = childType ? teamEntities(selected, childType) : [];
  const paceReference = period ? padePaceReference(period, now) : null;
  const result = { period, availablePeriods, entity, product: null, items: [],
    paceApplicable: Boolean(paceReference), paceCalendar: null,
    coordinations: type === 5 ? teamEntities(selected, 4) : [],
    indicators: period ? PADE_INDICATORS : [],
    coverage: { monthly: teamCoverage([], 'monthly'), accumulated: teamCoverage([], 'accumulated') } };
  if (!period) return result;
  const calendarPromise = paceReference ? readPadeBusinessDays(paceReference).catch((error) => {
    console.error('Erro ao consultar dias úteis PADE:', error);
    return null;
  }) : Promise.resolve(null);
  // Chaves exclusivamente do contexto autorizado, limitadas ao resumo e aos filhos exibidos.
  // A PK impede multiplicacao por agencias/vinculos e fornece estatisticas ao otimizador.
  const entities = [...keys.map((entityKey) => ({ entityType: type, entityKey })), ...children];
  const data = await pool.request()
    .input('entities', sql.NVarChar(sql.MAX), JSON.stringify(entities.map(({ entityType, entityKey }) => ({ entityType, entityKey }))))
    .input('snapshot', sql.Int, periodToSnapshot(period)).input('indicator', sql.Int, selection.indicator).query(`
    CREATE TABLE #PadeEntities (entityType int NOT NULL, entityKey int NOT NULL, PRIMARY KEY (entityType, entityKey));
    INSERT INTO #PadeEntities (entityType, entityKey)
    SELECT DISTINCT entityType, entityKey FROM OPENJSON(@entities) WITH (entityType int, entityKey int);

    SELECT s.TIPO_ENTIDADE, s.CHAVE, s.IND, s.DT_DATA, s.APURACAO, s.META, s.REALIZADO
    FROM PADE..TB_SUPERA_2026 s
    INNER JOIN #PadeEntities entity ON entity.entityType = s.TIPO_ENTIDADE AND entity.entityKey = s.CHAVE
    WHERE s.IND = @indicator AND s.DT_DATA BETWEEN 20260101 AND @snapshot AND s.DT_DATA % 100 = 1;
  `);
  const readers = new Map([3, 4, 5].map((level) => [level, createPadeProductReader(data.recordset.filter((row) => row.TIPO_ENTIDADE === level), period)]));
  result.product = readers.get(type)(selection.indicator, keys);
  result.items = children.map((node) => ({ ...node, product: readers.get(childType)(selection.indicator, [node.entityKey]) }));
  result.coverage = { monthly: teamCoverage(result.items, 'monthly'), accumulated: teamCoverage(result.items, 'accumulated') };
  result.paceCalendar = await calendarPromise;
  return result;
}

export async function getPadeHierarchy(user, query, now = new Date()) {
  const scope = padeTeamScope(user);
  if (![4, 5].includes(scope.type)) {
    throw new ApiError('A hierarquia de desempenho é restrita à gestão e coordenação.', { status: 403, code: 'PADE_FORBIDDEN' });
  }
  const currentPeriod = currentPadePeriod(now);
  const chosenPeriod = parsePadePeriod(query.period, currentPeriod);
  // Não aceita seleções de entidades do cliente: toda a árvore vem do vínculo funcional.
  const { ownKeys, selected, availablePeriods } = await context(user, {}, {
    hierarchy: true, maxSnapshot: Math.min(20261201, periodToSnapshot(currentPeriod)),
  });
  const period = chosenPeriod ?? availablePeriods[0] ?? null;
  if (chosenPeriod && !availablePeriods.includes(chosenPeriod)) {
    throw new ApiError('Não há dados de desempenho para o mês selecionado.', { status: 404, code: 'PADE_PERIOD_NOT_FOUND' });
  }
  const structure = selected.filter((row) => ownKeys.includes(Number(row[scope.key])));
  const coordinations = teamEntities(structure, 4);
  if (scope.type === 4) {
    for (const entityKey of ownKeys) {
      if (!coordinations.some((node) => node.entityKey === entityKey)) {
        coordinations.push({ entityType: 4, entityKey, label: `Coordenação ${entityKey}`, name: '', roleLabel: TEAM_LEVELS[4].label });
      }
    }
    coordinations.sort((a, b) => a.entityKey - b.entityKey);
  }
  const nodes = coordinations.flatMap((coordination) => [
    { ...coordination, parentKey: null },
    ...teamEntities(structure.filter((row) => Number(row.CHAVE_COORDENACAO) === coordination.entityKey), 3)
      .map((node) => ({ ...node, parentKey: coordination.entityKey })),
  ]);
  const programs = PADE_PROGRAMS.map(({ id, indicator, label, title, color }) => ({ id, indicator, label, title, color }));
  const result = { period, availablePeriods, programs, rows: [] };
  if (!period || !nodes.length) return result;
  const data = await pool.request()
    .input('entities', sql.NVarChar(sql.MAX), JSON.stringify(nodes.map(({ entityType, entityKey }) => ({ entityType, entityKey }))))
    .input('indicators', sql.NVarChar(sql.MAX), JSON.stringify(programs.map((program) => program.indicator)))
    .input('snapshot', sql.Int, periodToSnapshot(period)).query(`
      CREATE TABLE #PadeEntities (entityType int NOT NULL, entityKey int NOT NULL, PRIMARY KEY (entityType, entityKey));
      INSERT INTO #PadeEntities (entityType, entityKey)
      SELECT DISTINCT entityType, entityKey FROM OPENJSON(@entities) WITH (entityType int, entityKey int);

      SELECT s.TIPO_ENTIDADE, s.CHAVE, s.IND, s.DT_DATA, s.APURACAO, s.META, s.REALIZADO
      FROM PADE..TB_SUPERA_2026 s
      INNER JOIN #PadeEntities entity ON entity.entityType = s.TIPO_ENTIDADE AND entity.entityKey = s.CHAVE
      WHERE s.IND IN (SELECT CONVERT(int, value) FROM OPENJSON(@indicators))
        AND s.DT_DATA BETWEEN 20260101 AND @snapshot AND s.DT_DATA % 100 = 1;
    `);
  const readers = new Map([3, 4].map((type) => [type,
    createPadeProductReader(data.recordset.filter((row) => Number(row.TIPO_ENTIDADE) === type), period),
  ]));
  result.rows = nodes.map((node) => ({ ...node,
    products: programs.map((program) => readers.get(node.entityType)(program.indicator, [node.entityKey])),
  }));
  return result;
}

export async function getPadePortfolio(user, query) {
  if (query.indicator !== undefined && !PADE_INDICATORS.some((item) => String(item.indicator) === query.indicator)) {
    throw new ApiError('Indicador inválido.', { code: 'PADE_INVALID_INDICATOR' });
  }
  const period = parsePadePeriod(query.period);
  const indicator = Number(query.indicator);
  const metric = padeStoreMetric(indicator);
  if (metric && !period) throw new ApiError('Selecione o mês da produção.', { code: 'PADE_INVALID_PERIOD' });
  const { scope, selection, selected } = await context(user, query, { portfolio: true });
  const req = request(scope);
  let selectionSql = '';
  if (selection.entityType !== null) {
    req.input('entityKey', sql.Int, selection.entityKey);
    selectionSql = `AND h.${TEAM_LEVELS[selection.entityType].key} = @entityKey`;
  }
  const result = await req.query(`
    SELECT DISTINCT TRY_CONVERT(bigint, h.COD_AG) AS codAg INTO #PadeAgencies
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
    WHERE TRY_CONVERT(bigint, h.COD_AG) > 0 AND ${assignment(scope)} ${selectionSql};

    SELECT a.COD_AG AS id, a.NOME_AG AS name, a.MUNICIPIO AS municipality, a.UF AS uf,
      TRY_CONVERT(float, a.LONGITUDE) AS lng, TRY_CONVERT(float, a.LATITUDE) AS lat
    FROM TESTE..TB_COORD_AG_IGOR a
    WHERE EXISTS (SELECT 1 FROM #PadeAgencies permitted WHERE permitted.codAg = TRY_CONVERT(bigint, a.COD_AG))
    ORDER BY a.COD_AG, a.NOME_AG, a.LONGITUDE, a.LATITUDE;

    SELECT s.CHAVE_LOJA AS id, s.COD_AG_LOJA AS agencyId, s.NOME_LOJA AS name, s.MUNICIPIO AS municipality, s.UF AS uf,
      TRY_CONVERT(float, c.LONGITUDE) AS lng, TRY_CONVERT(float, c.LATITUDE) AS lat
    FROM DATALAKE..DL_BRADESCO_EXPRESSO s
    LEFT JOIN TESTE..TB_COORD_BE_IGOR c ON c.CHAVE_LOJA = s.CHAVE_LOJA
    WHERE LTRIM(RTRIM(s.TIPO_POSTO)) IN (N'Tradicional', N'Ilha') AND s.DT_ENCERRAMENTO_BACEN IS NULL
      AND EXISTS (SELECT 1 FROM #PadeAgencies permitted WHERE permitted.codAg = TRY_CONVERT(bigint, s.COD_AG_LOJA))
    ORDER BY s.CHAVE_LOJA, s.COD_AG_LOJA, c.LONGITUDE, c.LATITUDE;
  `);
  const portfolio = buildPadePortfolio(selected, result.recordsets[0], result.recordsets[1]);
  if (!metric) return portfolio;
  const window = portfolioProductionWindow(period);
  try {
    const expression = await sourceProductionMetricSql(metric);
    if (!expression) throw new Error('Indicador sem expressão de produção por loja.');
    // Keys come exclusively from the server-authorized, deduplicated portfolio.
    const production = await pool.request()
      .input('stores', sql.NVarChar(sql.MAX), JSON.stringify(portfolio.agencies.flatMap((agency) => agency.stores.map((store) => store.id))))
      .input('start', sql.Int, window.start).input('end', sql.Int, window.monthly)
      .query(`
        SELECT DISTINCT TRY_CONVERT(int, PERIODO) AS period
        FROM DATAWAREHOUSE..TB_INDICADORES_BE
        WHERE TRY_CONVERT(int, PERIODO) BETWEEN @start AND @end;

        SELECT LTRIM(RTRIM(CONVERT(nvarchar(100), A.CHAVE_LOJA))) AS storeId,
          TRY_CONVERT(int, A.PERIODO) AS period,
          SUM(CAST(${expression} AS float)) AS value
        FROM DATAWAREHOUSE..TB_INDICADORES_BE A
        WHERE TRY_CONVERT(int, A.PERIODO) BETWEEN @start AND @end
          AND EXISTS (SELECT 1 FROM OPENJSON(@stores) permitted
            WHERE TRY_CONVERT(bigint, permitted.value) = TRY_CONVERT(bigint, A.CHAVE_LOJA))
        GROUP BY A.CHAVE_LOJA, TRY_CONVERT(int, A.PERIODO);
      `);
    return attachPortfolioProduction(portfolio, period, production.recordsets[1], production.recordsets[0].map((row) => row.period), false, indicator);
  } catch (error) {
    console.error('Erro ao consultar produção da carteira PADE:', error);
    return attachPortfolioProduction(portfolio, period, [], [], true, indicator);
  }
}
