import { pool, sql } from '../db/sqlServer.js';
import { ApiError } from '../domain/apiError.js';
import {
  buildPadePrograms, currentPadePeriod, padeScopeForUser, parsePadePeriod,
  periodToSnapshot, snapshotToPeriod,
} from '../domain/padePerformance.js';

export async function getPadePerformance(user, requestedPeriod, now = new Date()) {
  const scope = padeScopeForUser(user);
  const currentPeriod = currentPadePeriod(now);
  const chosenPeriod = parsePadePeriod(requestedPeriod, currentPeriod);
  // Os identificadores SQL sao constantes do servidor; as chaves nunca vem do cliente.
  const assignment = `EXISTS (SELECT 1 FROM TESTE..${scope.table} assigned
    WHERE assigned.COD_FUNC = @funcional AND assigned.${scope.key} = s.CHAVE)`;
  const request = () => pool.request()
    .input('funcional', sql.Int, scope.funcional)
    .input('entityType', sql.Int, scope.type)
    .input('maxSnapshot', sql.Int, Math.min(20261201, periodToSnapshot(currentPeriod)));

  const metadata = await request().query(`
    SELECT DISTINCT assigned.${scope.key} AS entityKey,
      (SELECT MAX(h.${scope.description}) FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
       WHERE h.${scope.key} = assigned.${scope.key}) AS label
    FROM TESTE..${scope.table} assigned
    WHERE assigned.COD_FUNC = @funcional;
    SELECT DISTINCT s.DT_DATA FROM PADE..TB_SUPERA_2026 s
    WHERE s.TIPO_ENTIDADE = @entityType AND ${assignment}
      AND s.DT_DATA BETWEEN 20260101 AND @maxSnapshot AND s.DT_DATA % 100 = 1
    ORDER BY s.DT_DATA DESC;
  `);
  const entities = metadata.recordsets[0];
  if (!entities.length) throw new ApiError('Nenhuma entidade está vinculada ao seu perfil.', { status: 403, code: 'PADE_NO_SCOPE' });
  const availablePeriods = metadata.recordsets[1].map((row) => snapshotToPeriod(row.DT_DATA));
  const period = chosenPeriod ?? availablePeriods[0] ?? null;
  if (chosenPeriod && !availablePeriods.includes(chosenPeriod)) {
    throw new ApiError('Não há dados de desempenho para o mês selecionado.', { status: 404, code: 'PADE_PERIOD_NOT_FOUND' });
  }
  const result = {
    period, availablePeriods,
    scope: { type: scope.type, label: scope.label, entities },
    programs: [],
  };
  if (!period) return result;

  const data = await request().input('snapshot', sql.Int, periodToSnapshot(period)).query(`
    SELECT s.DT_DATA, s.CHAVE, s.IND, s.DESC_IND, s.APURACAO, s.META, s.REALIZADO
    FROM PADE..TB_SUPERA_2026 s
    WHERE s.TIPO_ENTIDADE = @entityType AND ${assignment}
      AND s.DT_DATA BETWEEN 20260101 AND @snapshot AND s.DT_DATA % 100 = 1;
  `);
  result.programs = buildPadePrograms(data.recordset, period, entities.map((entity) => entity.entityKey));
  return result;
}
