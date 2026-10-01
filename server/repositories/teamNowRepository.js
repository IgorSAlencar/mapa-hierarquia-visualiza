import { pool, poolConnect, sql } from '../db/sqlServer.js';
import { applyProductionAccessScope } from '../auth/scopeSql.js';
import { FEATURES } from '../config/features.js';
import { coordinate } from '../domain/teamNow.js';

export async function fetchTeamNowOwners(user) {
  await poolConnect;
  const request = pool.request();
  const scope = applyProductionAccessScope(request, user, 'ent', 'teamNowActor');
  const result = await request.query(`
    SELECT DISTINCT s.COD_FUNC, s.NOME_FUNC, s.CHAVE_SUPERVISAO, s.DESC_SUPERVISAO,
      s.COD_AG, s.LON, s.LAT, ent.CHAVE_GERENCIA_AREA, ent.DESC_GERENCIA_AREA,
      ent.CHAVE_COORDENACAO, ent.DESC_COORDENACAO
    FROM TESTE..TB_COORD_SUP s
    INNER JOIN MESU..CONS_DISTRIBUICAO_ENTIDADES ent ON ent.CHAVE_SUPERVISAO = s.CHAVE_SUPERVISAO
    WHERE s.COD_FUNC IS NOT NULL ${scope}
    ORDER BY s.NOME_FUNC, s.CHAVE_SUPERVISAO;
  `);
  const unique = new Map();
  for (const row of result.recordset) {
    const funcional = String(row.COD_FUNC).padStart(7, '0');
    const id = `${funcional}:${row.CHAVE_SUPERVISAO}`;
    const seatPosition = coordinate(row.LON, row.LAT);
    if (unique.has(id)) {
      const previous = unique.get(id);
      if (JSON.stringify(previous.seatPosition) !== JSON.stringify(seatPosition)) previous.seatPosition = null;
      continue;
    }
    unique.set(id, {
      id, funcional, nome: row.NOME_FUNC, chaveSupervisao: Number(row.CHAVE_SUPERVISAO),
      descricaoSupervisao: row.DESC_SUPERVISAO,
      chaveGerenciaArea: Number(row.CHAVE_GERENCIA_AREA), descricaoGerenciaArea: row.DESC_GERENCIA_AREA,
      chaveCoordenacao: Number(row.CHAVE_COORDENACAO), descricaoCoordenacao: row.DESC_COORDENACAO,
      seatName: `${row.DESC_SUPERVISAO ?? 'Sede'}${row.COD_AG ? ` · Agência ${row.COD_AG}` : ''}`, seatPosition,
    });
  }
  return [...unique.values()];
}

export function teamNowAgendaSql(withVisits) {
  return `
    ;WITH ranked AS (
      SELECT r.*, ROW_NUMBER() OVER (
        PARTITION BY r.COD_FUNC_RESPONSAVEL, r.DATA_ROTEIRO
        ORDER BY r.VERSAO DESC, r.CRIADO_EM DESC, r.ID DESC
      ) AS rn
      FROM TESTE..ROTEIROS_MAPA r
      INNER JOIN OPENJSON(@owners) WITH (funcional INT, chaveSupervisao INT) o
        ON o.funcional = r.COD_FUNC_RESPONSAVEL AND o.chaveSupervisao = r.CHAVE_SUPERVISAO
    ), agenda AS (
      SELECT r.COD_FUNC_RESPONSAVEL, r.CHAVE_SUPERVISAO, r.ID AS routeId,
        p.ID AS stopId, p.NOME AS name, p.LNG AS lng, p.LAT AS lat, r.MINUTOS_POR_VISITA AS minutesPerVisit,
        ${withVisits ? 'v.ID' : 'NULL'} AS visitId,
        ${withVisits ? 'COALESCE(v.DATA_PLANEJADA, r.DATA_ROTEIRO)' : 'r.DATA_ROTEIRO'} AS plannedDate,
        ${withVisits ? "COALESCE(CONVERT(VARCHAR(8), v.HORARIO_PLANEJADO, 108), p.HORARIO)" : 'p.HORARIO'} AS plannedTime,
        ${withVisits ? 'COALESCE(v.STATUS, p.STATUS)' : 'p.STATUS'} AS status
      FROM ranked r
      INNER JOIN TESTE..ROTEIRO_PARADAS_MAPA p ON p.ROTEIRO_ID = r.ID
      ${withVisits ? `OUTER APPLY (
        SELECT TOP (1) currentVisit.ID, currentVisit.DATA_PLANEJADA, currentVisit.HORARIO_PLANEJADO, currentVisit.STATUS
        FROM TESTE..TB_VISITA_TRATATIVA currentVisit
        WHERE currentVisit.PARADA_ROTEIRO_ID = p.ID AND currentVisit.EH_ATUAL = 1
        ORDER BY currentVisit.ID DESC
      ) v` : ''}
      WHERE r.rn = 1 ${withVisits ? "AND r.STATUS_GESTAO = 'ATIVO' AND p.ATIVO = 1" : ''}
    ), dated AS (
      SELECT *, DATEADD(DAY, CASE WHEN plannedTime LIKE '+%d %' THEN
        COALESCE(TRY_CONVERT(INT, SUBSTRING(plannedTime, 2, CHARINDEX('d ', plannedTime) - 2)), 0)
        ELSE 0 END, plannedDate) AS effectiveDate
      FROM agenda
    )
    SELECT * FROM dated
    WHERE effectiveDate BETWEEN DATEADD(DAY, -1, @today) AND @today;
  `;
}

export async function fetchTeamNowAgenda(owners, date) {
  if (!owners.length) return [];
  const request = pool.request();
  request.input('owners', sql.NVarChar(sql.MAX), JSON.stringify(owners.map(({ funcional, chaveSupervisao }) => ({ funcional, chaveSupervisao }))));
  request.input('today', sql.Date, date);
  const result = await request.query(teamNowAgendaSql(FEATURES.visits));
  return result.recordset.map((row) => ({
    ownerId: `${String(row.COD_FUNC_RESPONSAVEL).padStart(7, '0')}:${row.CHAVE_SUPERVISAO}`,
    id: row.visitId == null ? null : String(row.visitId), routeId: String(row.routeId), stopId: Number(row.stopId),
    name: row.name, lng: row.lng, lat: row.lat, minutesPerVisit: row.minutesPerVisit,
    date: row.plannedDate instanceof Date ? row.plannedDate.toISOString().slice(0, 10) : String(row.plannedDate).slice(0, 10),
    time: row.plannedTime, status: row.status,
  }));
}
