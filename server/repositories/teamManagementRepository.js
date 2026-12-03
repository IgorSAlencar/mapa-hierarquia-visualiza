import { pool, sql } from "../db/sqlServer.js";
import { ApiError } from "../domain/apiError.js";
import {
  effectiveSituation,
  mayManage,
  parseSituation,
  teamDate,
  TEAM_RANK,
  validDate,
} from "../domain/teamManagement.js";

// Resolve authorization against current source assignments, never session scope arrays.
export function teamScope(request, user, alias = "v") {
  if (user?.isAdmin) return "1=1";
  const rank = TEAM_RANK[user?.role];
  const funcional = Number(user?.funcional);
  if (!rank || !Number.isInteger(funcional) || funcional <= 0) return "1=0";
  request.input("scopeActor", sql.Int, funcional);
  const [table, key] =
    rank === 5
      ? ["TB_COORD_GA", "CHAVE_GERENCIA_AREA"]
      : rank === 4
        ? ["TB_COORD_COORDENADOR", "CHAVE_COORDENACAO"]
        : ["TB_COORD_SUP", "CHAVE_SUPERVISAO"];
  return `${alias}.NIVEL <= ${rank} AND EXISTS (SELECT 1 FROM TESTE.dbo.${table} own
    WHERE own.COD_FUNC=@scopeActor AND own.${key}=${alias}.${key})${rank === 3 ? ` AND ${alias}.COD_FUNC=@scopeActor` : ""}`;
}
async function synchronize() {
  try {
    await pool.request().execute("TESTE.dbo.SP_EQUIPE_SINCRONIZAR");
  } catch (error) {
    if (error.number === 2812)
      throw new ApiError(
        "A gestão de equipe aguarda a instalação do script 10_gestao_equipe.sql.",
        { status: 503, code: "TEAM_SETUP_REQUIRED" },
      );
    throw error;
  }
}
const iso = (value) => (value ? new Date(value).toISOString() : null);
const date = (value) => iso(value)?.slice(0, 10) ?? null;
export async function nextTeamBusinessDay(end, request = pool.request()) {
  if (!validDate(end)) throw new ApiError("Informe uma data de fim válida.");
  const result = await request.input("periodEnd", sql.Date, end).query(`
    SELECT TOP (1) CONVERT(char(10), d.DT_REFERENCIA, 23) AS returnDate
    FROM MESU..TB_DIA_UTIL d
    WHERE d.DT_REFERENCIA > @periodEnd
      AND d.DT_REFERENCIA <= DATEADD(day, 31, @periodEnd)
      AND d.DT_REFERENCIA <= CONVERT(date, '99981231', 112)
      AND d.QT_DIAS_UTEIS_MES > 0
      AND ((DATEDIFF(day, CONVERT(date,'19000101',112), d.DT_REFERENCIA) % 7 + 7) % 7) < 5
      AND EXISTS (SELECT 1 FROM MESU..TB_DIA_UTIL covered WHERE covered.DT_REFERENCIA=@periodEnd)
    ORDER BY d.DT_REFERENCIA;
  `);
  const returnDate = result.recordset[0]?.returnDate;
  if (!returnDate)
    throw new ApiError(
      "Não há dias úteis cadastrados para esse período. Solicite a atualização do calendário.",
      { status: 422, code: "TEAM_BUSINESS_CALENDAR_UNAVAILABLE" },
    );
  return { end, returnDate };
}
export async function teamVacationPeriod(start, businessDays, request = pool.request()) {
  parseSituation({ status: "ferias", start, businessDays });
  const result = await request
    .input("periodStart", sql.Date, start)
    .input("businessDays", sql.Int, businessDays)
    .query(`
      WITH available AS (
        SELECT TOP (@businessDays + 1) d.DT_REFERENCIA AS businessDate
        FROM MESU..TB_DIA_UTIL d
        WHERE d.DT_REFERENCIA >= @periodStart
          AND d.DT_REFERENCIA <= CONVERT(date, '99981231', 112)
          AND d.QT_DIAS_UTEIS_MES > 0
          AND ((DATEDIFF(day, CONVERT(date,'19000101',112), d.DT_REFERENCIA) % 7 + 7) % 7) < 5
        GROUP BY d.DT_REFERENCIA
        ORDER BY d.DT_REFERENCIA
      ), numbered AS (
        SELECT businessDate, ROW_NUMBER() OVER (ORDER BY businessDate) AS dayNumber
        FROM available
      ), period AS (
        SELECT
          MAX(CASE WHEN dayNumber=@businessDays THEN businessDate END) AS periodEnd,
          MAX(CASE WHEN dayNumber=@businessDays+1 THEN businessDate END) AS returnDate
        FROM numbered
      )
      SELECT CONVERT(char(10), p.periodEnd, 23) AS [end],
        CONVERT(char(10), p.returnDate, 23) AS returnDate
      FROM period p
      WHERE p.periodEnd IS NOT NULL AND p.returnDate IS NOT NULL
        AND (SELECT COUNT(DISTINCT CONVERT(date, d.DT_REFERENCIA))
          FROM MESU..TB_DIA_UTIL d
          WHERE d.DT_REFERENCIA >= @periodStart AND d.DT_REFERENCIA <= p.returnDate
        ) = DATEDIFF(day, @periodStart, p.returnDate) + 1;
    `);
  const period = result.recordset[0];
  if (!period?.end || !period.returnDate)
    throw new ApiError(
      "Não há calendário completo de dias úteis para esse período. Solicite a atualização do calendário.",
      { status: 422, code: "TEAM_BUSINESS_CALENDAR_UNAVAILABLE" },
    );
  return { start, businessDays, end: period.end, returnDate: period.returnDate };
}
function assignment(row, user) {
  const item = {
    id: row.ID,
    employeeId: row.COD_FUNC,
    name: row.FIM_EM_UTC ? row.NOME_REGISTRO : row.NOME,
    level: row.NIVEL,
    key: row.CHAVE,
    label: row.REGION_LABEL || row.DESCRICAO,
    areaKey: row.CHAVE_GERENCIA_AREA,
    coordinationKey: row.CHAVE_COORDENACAO,
    regionKey: row.CHAVE_SUPERVISAO,
    areaLabel: row.AREA_LABEL || `Gestão ${row.CHAVE_GERENCIA_AREA}`,
    coordinationLabel:
      row.COORD_LABEL || `Coordenação ${row.CHAVE_COORDENACAO}`,
    startedAt: iso(row.INICIO_EM_UTC),
    endedAt: iso(row.FIM_EM_UTC),
    version: row.VERSAO,
    ...(user?.isAdmin
      ? {
          superiors: [
            ...(row.NIVEL < 5 && row.GA_FUNC
              ? [
                  {
                    level: 5,
                    employeeId: row.GA_FUNC,
                    name: String(row.GA_NAME ?? "").trim(),
                    region: row.AREA_LABEL || "",
                  },
                ]
              : []),
            ...(row.NIVEL < 4 && row.COORD_FUNC
              ? [
                  {
                    level: 4,
                    employeeId: row.COORD_FUNC,
                    name: String(row.COORD_NAME ?? "").trim(),
                    region: row.COORD_LABEL || "",
                  },
                ]
              : []),
          ],
        }
      : {}),
  };
  return { ...item, canManage: !item.endedAt && mayManage(user, item) };
}
function event(row) {
  return {
    id: row.ID,
    assignmentId: row.VINCULO_ID,
    employeeId: row.COD_FUNC,
    status: row.SITUACAO,
    start: date(row.INICIO),
    end: date(row.FIM),
    returnDate: date(row.RETORNO),
    notes: row.OBSERVACAO || "",
    authorName: row.AUTOR_NOME,
    authorId: row.AUTOR_FUNC,
    recordedAt: iso(row.REGISTRADO_EM_UTC),
    revision: row.REVISAO,
    cancelledAt: iso(row.CANCELADO_EM_UTC),
    cancelledBy: row.CANCELADO_POR || null,
    cancellationReason: row.MOTIVO || null,
  };
}
async function read(user, { id, former = false } = {}) {
  const request = pool.request();
  const scope = teamScope(request, user);
  if (id) request.input("id", sql.UniqueIdentifier, id);
  const result = await request.query(`
    SELECT v.*,e.NOME,e.VERSAO,
      labels.DESC_GERENCIA_AREA AS AREA_LABEL,labels.DESC_COORDENACAO AS COORD_LABEL,
      CASE v.NIVEL WHEN 5 THEN labels.DESC_GERENCIA_AREA WHEN 4 THEN labels.DESC_COORDENACAO ELSE labels.DESC_SUPERVISAO END AS REGION_LABEL
      ${user?.isAdmin ? ",ga.COD_FUNC AS GA_FUNC,ga.NOME_FUNC AS GA_NAME,coord.COD_FUNC AS COORD_FUNC,coord.NOME_FUNC AS COORD_NAME" : ""}
    FROM TESTE.dbo.TB_EQUIPE_VINCULO v JOIN TESTE.dbo.TB_EQUIPE_FUNCIONARIO e ON e.COD_FUNC=v.COD_FUNC
    OUTER APPLY (SELECT TOP(1) h.DESC_GERENCIA_AREA,h.DESC_COORDENACAO,h.DESC_SUPERVISAO FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
      WHERE h.CHAVE_GERENCIA_AREA=v.CHAVE_GERENCIA_AREA AND (v.CHAVE_COORDENACAO=0 OR h.CHAVE_COORDENACAO=v.CHAVE_COORDENACAO)
        AND (v.CHAVE_SUPERVISAO=0 OR h.CHAVE_SUPERVISAO=v.CHAVE_SUPERVISAO)) labels
    ${
      user?.isAdmin
        ? `LEFT JOIN TESTE.dbo.TB_COORD_GA ga ON ga.CHAVE_GERENCIA_AREA=v.CHAVE_GERENCIA_AREA
      LEFT JOIN TESTE.dbo.TB_COORD_COORDENADOR coord ON coord.CHAVE_COORDENACAO=v.CHAVE_COORDENACAO`
        : ""
    }
    WHERE ${scope} ${id ? "AND v.ID=@id" : former ? "" : "AND v.FIM_EM_UTC IS NULL"}
    ORDER BY e.NOME,v.NIVEL DESC,v.CHAVE;

    SELECT s.*,c.REGISTRADO_EM_UTC AS CANCELADO_EM_UTC,c.AUTOR_NOME AS CANCELADO_POR,c.MOTIVO FROM TESTE.dbo.TB_EQUIPE_SITUACAO s
    JOIN TESTE.dbo.TB_EQUIPE_VINCULO v ON v.ID=s.VINCULO_ID
    LEFT JOIN TESTE.dbo.TB_EQUIPE_CANCELAMENTO c ON c.SITUACAO_ID=s.ID
    WHERE ${scope} ${id ? "AND s.COD_FUNC=(SELECT COD_FUNC FROM TESTE.dbo.TB_EQUIPE_VINCULO WHERE ID=@id)" : ""}
    ORDER BY s.INICIO DESC,s.REVISAO DESC,s.REGISTRADO_EM_UTC DESC;
  `);
  const events = result.recordsets[1].map(event);
  const today = teamDate();
  const byEmployee = new Map();
  for (const entry of events) {
    if (!byEmployee.has(entry.employeeId)) byEmployee.set(entry.employeeId, []);
    byEmployee.get(entry.employeeId).push(entry);
  }
  const items = result.recordsets[0].map((row) => {
    const person = assignment(row, user);
    const entries = byEmployee.get(person.employeeId) ?? [];
    const reference = person.endedAt ? person.endedAt.slice(0, 10) : today;
    const applicable = person.endedAt
      ? entries.filter((e) => e.assignmentId === person.id)
      : entries;
    return {
      ...person,
      situation: effectiveSituation(applicable, reference),
      scheduled: person.endedAt
        ? []
        : entries.filter((e) => !e.cancelledAt && e.start > today),
    };
  });
  return { date: today, items, events };
}
export async function listTeam(user, former) {
  await synchronize();
  const { date, items } = await read(user, { former });
  return { date, items, generatedAt: new Date().toISOString() };
}
export async function exportTeam(user, former) {
  await synchronize();
  return {
    ...(await read(user, { former })),
    generatedAt: new Date().toISOString(),
  };
}
export async function getTeamMember(user, id) {
  await synchronize();
  const { date, items, events } = await read(user, { id });
  if (!items.length)
    throw new ApiError("Vínculo não encontrado no seu escopo.", {
      status: 404,
      code: "TEAM_MEMBER_NOT_FOUND",
    });
  return { date, member: items[0], events };
}
async function mutateMember(user, id, expectedVersion, mutate) {
  if (!/^\d+$/.test(String(expectedVersion ?? "")))
    throw new ApiError("Recarregue o funcionário antes de salvar.", {
      status: 428,
      code: "TEAM_VERSION_REQUIRED",
    });
  await synchronize();
  const tx = new sql.Transaction(pool);
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const req = new sql.Request(tx).input("id", sql.UniqueIdentifier, id);
    const scope = teamScope(req, user);
    const { recordset } =
      await req.query(`SELECT v.*,e.NOME,e.VERSAO FROM TESTE.dbo.TB_EQUIPE_VINCULO v
      JOIN TESTE.dbo.TB_EQUIPE_FUNCIONARIO e WITH(UPDLOCK,HOLDLOCK) ON e.COD_FUNC=v.COD_FUNC
      WHERE v.ID=@id AND v.FIM_EM_UTC IS NULL AND ${scope}
      AND (
        (v.NIVEL=5 AND EXISTS(SELECT 1 FROM TESTE.dbo.TB_COORD_GA current_person WHERE current_person.COD_FUNC=v.COD_FUNC AND current_person.CHAVE_GERENCIA_AREA=v.CHAVE))
        OR (v.NIVEL=4 AND EXISTS(SELECT 1 FROM TESTE.dbo.TB_COORD_COORDENADOR current_person WHERE current_person.COD_FUNC=v.COD_FUNC AND current_person.CHAVE_COORDENACAO=v.CHAVE))
        OR (v.NIVEL=3 AND EXISTS(SELECT 1 FROM TESTE.dbo.TB_COORD_SUP current_person WHERE current_person.COD_FUNC=v.COD_FUNC AND current_person.CHAVE_SUPERVISAO=v.CHAVE))
      )`);
    const row = recordset[0];
    if (!row || !mayManage(user, assignment(row, user)))
      throw new ApiError("Você não pode atualizar este funcionário.", {
        status: 403,
        code: "TEAM_WRITE_FORBIDDEN",
      });
    if (row.VERSAO !== Number(expectedVersion))
      throw new ApiError(
        "A situação foi atualizada por outra pessoa. Recarregue o histórico antes de salvar.",
        { status: 409, code: "TEAM_VERSION_CONFLICT" },
      );
    await mutate(tx, row);
    await new sql.Request(tx)
      .input("employee", sql.Int, row.COD_FUNC)
      .query(
        "UPDATE TESTE.dbo.TB_EQUIPE_FUNCIONARIO SET VERSAO=VERSAO+1 WHERE COD_FUNC=@employee;",
      );
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => {});
    throw error;
  }
  const { date, items, events } = await read(user, { id });
  if (!items.length)
    throw new ApiError("Vínculo não encontrado no seu escopo.", {
      status: 404,
      code: "TEAM_MEMBER_NOT_FOUND",
    });
  return { date, member: items[0], events };
}
export async function saveTeamSituation(user, id, body, expectedVersion) {
  const value = parseSituation(body);
  return mutateMember(user, id, expectedVersion, async (tx, row) => {
    if (value.businessDays != null) {
      const period = await teamVacationPeriod(value.start, value.businessDays, new sql.Request(tx));
      value.end = period.end;
      value.returnDate = period.returnDate;
    } else {
      value.returnDate = value.end
        ? (await nextTeamBusinessDay(value.end, new sql.Request(tx))).returnDate
        : null;
    }
    await new sql.Request(tx)
      .input("employee", sql.Int, row.COD_FUNC)
      .input("assignment", sql.UniqueIdentifier, id)
      .input("status", sql.VarChar(15), value.status)
      .input("start", sql.Date, value.start)
      .input("end", sql.Date, value.end)
      .input("returnDate", sql.Date, value.returnDate)
      .input("notes", sql.NVarChar(1000), value.notes || null)
      .input("actor", sql.Int, Number(user.funcional))
      .input("revision", sql.Int, row.VERSAO + 1)
      .input(
        "actorName",
        sql.NVarChar(200),
        String(user.nome ?? user.funcional).slice(0, 200),
      )
      .query(`INSERT TESTE.dbo.TB_EQUIPE_SITUACAO(ID,VINCULO_ID,COD_FUNC,SITUACAO,INICIO,FIM,RETORNO,OBSERVACAO,AUTOR_FUNC,AUTOR_NOME,REVISAO)
        VALUES(NEWID(),@assignment,@employee,@status,@start,@end,@returnDate,@notes,@actor,@actorName,@revision);`);
  });
}
export async function deleteTeamSituation(user, id, eventId, expectedVersion) {
  return mutateMember(user, id, expectedVersion, async (tx, row) => {
    const request = new sql.Request(tx)
      .input("eventId", sql.UniqueIdentifier, eventId)
      .input("employee", sql.Int, row.COD_FUNC);
    const scope = teamScope(request, user);
    const { recordset } = await request.query(`
      DECLARE @target uniqueidentifier;
      SELECT @target=s.ID FROM TESTE.dbo.TB_EQUIPE_SITUACAO s WITH(UPDLOCK,HOLDLOCK)
      JOIN TESTE.dbo.TB_EQUIPE_VINCULO v ON v.ID=s.VINCULO_ID
      WHERE s.ID=@eventId AND s.COD_FUNC=@employee AND ${scope};
      IF @target IS NOT NULL
      BEGIN
        DELETE FROM TESTE.dbo.TB_EQUIPE_CANCELAMENTO WHERE SITUACAO_ID=@target;
        DELETE FROM TESTE.dbo.TB_EQUIPE_SITUACAO WHERE ID=@target AND COD_FUNC=@employee;
        SELECT @@ROWCOUNT AS deleted;
      END
      ELSE SELECT 0 AS deleted;
    `);
    if (recordset[0]?.deleted !== 1)
      throw new ApiError("Registro não encontrado ou já excluído.", {
        status: 409,
        code: "TEAM_EVENT_CONFLICT",
      });
  });
}
export async function cancelTeamSituation(
  user,
  id,
  eventId,
  reason,
  expectedVersion,
) {
  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.trim().length > 1000
  )
    throw new ApiError(
      "Informe o motivo do cancelamento em até 1.000 caracteres.",
    );
  return mutateMember(user, id, expectedVersion, async (tx, row) => {
    const request = new sql.Request(tx)
      .input("eventId", sql.UniqueIdentifier, eventId)
      .input("employee", sql.Int, row.COD_FUNC)
      .input("actor", sql.Int, Number(user.funcional))
      .input(
        "actorName",
        sql.NVarChar(200),
        String(user.nome ?? user.funcional).slice(0, 200),
      )
      .input("reason", sql.NVarChar(1000), reason.trim());
    const scope = teamScope(request, user);
    const { rowsAffected } =
      await request.query(`INSERT TESTE.dbo.TB_EQUIPE_CANCELAMENTO(SITUACAO_ID,AUTOR_FUNC,AUTOR_NOME,MOTIVO)
      SELECT s.ID,@actor,@actorName,@reason FROM TESTE.dbo.TB_EQUIPE_SITUACAO s
      JOIN TESTE.dbo.TB_EQUIPE_VINCULO v ON v.ID=s.VINCULO_ID
      WHERE s.ID=@eventId AND s.COD_FUNC=@employee AND ${scope}
        AND NOT EXISTS(SELECT 1 FROM TESTE.dbo.TB_EQUIPE_CANCELAMENTO c WHERE c.SITUACAO_ID=s.ID);`);
    if (!rowsAffected[0])
      throw new ApiError("Registro não encontrado ou já cancelado.", {
        status: 409,
        code: "TEAM_EVENT_CONFLICT",
      });
  });
}
