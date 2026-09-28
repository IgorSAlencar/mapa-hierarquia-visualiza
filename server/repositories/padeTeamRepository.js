import { pool, sql } from '../db/sqlServer.js';
import { createPadeProductReader, PADE_PROGRAMS, periodToSnapshot } from '../domain/padePerformance.js';
import { TEAM_LEVELS, padeTeamScope, padePaceReference, parseTeamQuery, teamEntities, selectTeamStructure, teamCoverage, buildPadePortfolio } from '../domain/padeTeam.js';
import { ApiError } from '../domain/apiError.js';
import { getPadePerformance } from './padeRepository.js';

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

async function context(user, query, portfolio = false) {
  const scope = padeTeamScope(user);
  const selection = parseTeamQuery(query, { portfolio });
  const result = await request(scope).query(`
    SELECT DISTINCT ${scope.key} AS entityKey FROM TESTE..${scope.table} WHERE COD_FUNC = @funcional;
    SELECT DISTINCT h.CHAVE_GERENCIA_AREA, h.DESC_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.DESC_COORDENACAO,
      h.CHAVE_SUPERVISAO, h.DESC_SUPERVISAO, h.COD_AG,
      ga.NOME_FUNC AS gaName, coord.NOME_FUNC AS coordName, sup.NOME_FUNC AS supName
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
    LEFT JOIN TESTE..TB_COORD_GA ga ON ga.CHAVE_GERENCIA_AREA = h.CHAVE_GERENCIA_AREA
    LEFT JOIN TESTE..TB_COORD_COORDENADOR coord ON coord.CHAVE_COORDENACAO = h.CHAVE_COORDENACAO
    LEFT JOIN TESTE..TB_COORD_SUP sup ON sup.CHAVE_SUPERVISAO = h.CHAVE_SUPERVISAO
    WHERE ${assignment(scope)}
    ORDER BY h.CHAVE_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO;
  `);
  const ownKeys = result.recordsets[0].map((row) => Number(row.entityKey));
  if (!ownKeys.length) throw new ApiError('Nenhuma entidade está vinculada ao seu perfil.', { status: 403, code: 'PADE_NO_SCOPE' });
  const structure = result.recordsets[1];
  const selected = selectTeamStructure(structure, ownKeys, scope, selection);
  return { scope, selection, ownKeys, structure, selected };
}

export async function getPadeTeam(user, query, now = new Date()) {
  const { scope, selection, ownKeys, selected } = await context(user, query);
  const ownPerformance = await getPadePerformance(user, query.period, now);
  const type = selection.entityType ?? scope.type;
  const keys = selection.entityKey ? [selection.entityKey] : ownKeys;
  const nodes = teamEntities(selected, type).filter((node) => keys.includes(node.entityKey));
  const entity = keys.length === 1
    ? nodes[0] ?? { entityType: type, entityKey: keys[0], label: `${TEAM_LEVELS[type].label} ${keys[0]}`, name: '', roleLabel: TEAM_LEVELS[type].label }
    : { entityType: type, entityKey: null, label: `${scope.type === 3 ? 'Minhas regiões' : scope.type === 4 ? 'Gerentes Comerciais III' : 'Minhas gerências'} (${keys.length})`, name: '', roleLabel: TEAM_LEVELS[type].label };
  const childType = type === 5 && selection.level !== 'commercial' ? 4 : type > 3 ? 3 : null;
  const children = childType ? teamEntities(selected, childType) : [];
  const period = ownPerformance.period;
  const paceReference = period ? padePaceReference(period, now) : null;
  const result = { period, availablePeriods: ownPerformance.availablePeriods, entity, product: null, items: [],
    paceApplicable: Boolean(paceReference), paceCalendar: null,
    coordinations: type === 5 ? teamEntities(selected, 4) : [],
    indicators: PADE_PROGRAMS.flatMap((program) => {
      const data = ownPerformance.programs.find((item) => item.indicator === program.indicator);
      return data ? [{ indicator: data.indicator, label: data.title }, ...data.items.map((item) => ({ indicator: item.indicator, label: `${data.title} · ${item.label}` }))] : [];
    }), coverage: { monthly: teamCoverage([], 'monthly'), accumulated: teamCoverage([], 'accumulated') } };
  if (!period) return result;
  const calendarPromise = paceReference ? readPadeBusinessDays(paceReference).catch((error) => {
    console.error('Erro ao consultar dias úteis PADE:', error);
    return null;
  }) : Promise.resolve(null);
  // Leitura PADE usa EXISTS, nunca JOIN com agencias, para nao multiplicar resultados.
  const data = await request(scope).input('snapshot', sql.Int, periodToSnapshot(period)).input('indicator', sql.Int, selection.indicator).query(`
    SELECT s.TIPO_ENTIDADE, s.CHAVE, s.IND, s.DESC_IND, s.DT_DATA, s.APURACAO, s.META, s.REALIZADO
    FROM PADE..TB_SUPERA_2026 s
    WHERE s.IND = @indicator AND s.DT_DATA BETWEEN 20260101 AND @snapshot AND s.DT_DATA % 100 = 1
      AND ((s.TIPO_ENTIDADE = ${scope.type} AND EXISTS (SELECT 1 FROM TESTE..${scope.table} assigned WHERE assigned.COD_FUNC = @funcional AND assigned.${scope.key} = s.CHAVE))
      OR (s.TIPO_ENTIDADE < ${scope.type} AND s.TIPO_ENTIDADE IN (3,4) AND EXISTS (
        SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h WHERE ${assignment(scope)}
          AND ((s.TIPO_ENTIDADE = 3 AND h.CHAVE_SUPERVISAO = s.CHAVE) OR (s.TIPO_ENTIDADE = 4 AND h.CHAVE_COORDENACAO = s.CHAVE))
      )));
  `);
  const readers = new Map([3, 4, 5].map((level) => [level, createPadeProductReader(data.recordset.filter((row) => row.TIPO_ENTIDADE === level), period)]));
  result.product = readers.get(type)(selection.indicator, keys);
  result.items = children.map((node) => ({ ...node, product: readers.get(childType)(selection.indicator, [node.entityKey]) }));
  result.coverage = { monthly: teamCoverage(result.items, 'monthly'), accumulated: teamCoverage(result.items, 'accumulated') };
  result.paceCalendar = await calendarPromise;
  return result;
}

export async function getPadePortfolio(user, query) {
  const { scope, selection, selected } = await context(user, query, true);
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
  return buildPadePortfolio(selected, result.recordsets[0], result.recordsets[1]);
}
