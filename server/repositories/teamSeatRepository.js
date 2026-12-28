import { pool, sql } from "../db/sqlServer.js";
import { ApiError } from "../domain/apiError.js";
import { TEAM_RANK } from "../domain/teamManagement.js";
import { teamScope } from "./teamManagementRepository.js";

const levels = new Map([
  [5, ["TB_COORD_GA", "CHAVE_GERENCIA_AREA"]],
  [4, ["TB_COORD_COORDENADOR", "CHAVE_COORDENACAO"]],
  [3, ["TB_COORD_SUP", "CHAVE_SUPERVISAO"]],
]);

const forbidden = () => new ApiError("Você não tem permissão para alterar esta sede.", {
  status: 403, code: "TEAM_SEAT_FORBIDDEN",
});
const conflict = () => new ApiError("Uma sede mudou ou uma agência está indisponível. Nenhuma alteração foi salva. Reabra o cadastro.", {
  status: 409, code: "TEAM_SEAT_CONFLICT",
});

function seatScope(request, user, batch) {
  if (!user?.isAdmin && !(TEAM_RANK[user?.role] >= (batch ? 4 : 3))) throw forbidden();
  const scope = teamScope(request, user);
  if (user.isAdmin) return scope;
  if (!request.parameters.scopeActor) throw forbidden();
  request.input("rank", sql.Int, TEAM_RANK[user.role]);
  return `(${scope}) AND ((v.NIVEL=@rank AND v.COD_FUNC=@scopeActor)
    OR (v.NIVEL<@rank AND v.COD_FUNC<>@scopeActor))`;
}

const validAgency = `TRY_CONVERT(int, COD_AG)>0 AND NULLIF(TRIM(NOME_AG),'') IS NOT NULL
  AND LATITUDE BETWEEN -90 AND 90 AND LONGITUDE BETWEEN -180 AND 180`;

export async function getTeamSeat(user, id, list = false) {
  const request = pool.request();
  const scope = seatScope(request, user, !id);
  if (id) request.input("id", sql.UniqueIdentifier, id);
  const sources = [...levels].map(([level, [table, key]]) => `
    SELECT ${level} AS NIVEL, ${key} AS CHAVE, COD_FUNC, CONVERT(varchar(20), COD_AG) AS COD_AG, NOME_AG
    FROM TESTE.dbo.${table}`).join(" UNION ALL ");
  const { recordsets } = await request.query(`
    SELECT v.ID AS id, TRIM(t.COD_AG) AS code, TRIM(t.NOME_AG) AS name
    FROM TESTE.dbo.TB_EQUIPE_VINCULO v
    JOIN (${sources}) t ON t.NIVEL=v.NIVEL AND t.CHAVE=v.CHAVE AND t.COD_FUNC=v.COD_FUNC
    WHERE v.FIM_EM_UTC IS NULL AND ${scope} ${id ? "AND v.ID=@id" : ""};
    ${list ? `SELECT TRIM(CONVERT(varchar(20), COD_AG)) AS code, TRIM(NOME_AG) AS name
      FROM TESTE.dbo.TB_COORD_AG_IGOR WHERE ${validAgency} ORDER BY TRY_CONVERT(int,COD_AG);` : ""}`);
  const agencies = recordsets[1] ?? [];
  if (!id) return { seats: recordsets[0], agencies };
  if (recordsets[0].length !== 1) throw forbidden();
  const { code, name } = recordsets[0][0];
  return { seat: { code, name }, agencies };
}

export function updateTeamSeat(user, id, body) {
  return writeSeats(user, [{ id, code: body?.code, previous: body?.previous }], false);
}

export function updateTeamSeats(user, changes) {
  return writeSeats(user, changes, true);
}

async function writeSeats(user, changes, batch) {
  const ids = new Set();
  if (!Array.isArray(changes) || !changes.length) throw new ApiError("Selecione uma sede.");
  for (const change of changes) {
    if (typeof change?.id !== "string" || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(change.id)
        || ids.has(change.id.toLowerCase()) || typeof change.code !== "string" || !/^\d{1,20}$/.test(change.code)
        || !(change.previous === null || (typeof change.previous === "string" && change.previous.length <= 20)))
      throw new ApiError("Confira os vínculos e as agências selecionadas.");
    ids.add(change.id.toLowerCase());
  }
  const tx = new sql.Transaction(pool);
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const request = new sql.Request(tx);
    const scope = seatScope(request, user, batch);
    request.input("changes", sql.NVarChar(sql.MAX), JSON.stringify(changes.map(({id,code,previous}) => ({id,code,previous}))));
    // Join on the active employee and region again on write. Count every output before committing.
    const updates = [...levels].map(([level, [table, key]]) => `
      UPDATE t SET COD_AG=a.code, NOME_AG=a.name, LAT=a.LATITUDE, LON=a.LONGITUDE
      OUTPUT v.ID, inserted.COD_AG, inserted.NOME_AG INTO @saved
      FROM TESTE.dbo.${table} t
      JOIN #targets v ON v.NIVEL=${level} AND v.COD_FUNC=t.COD_FUNC AND v.CHAVE=t.${key}
      JOIN #agencies a ON a.code=v.code
      WHERE TRIM(CONVERT(varchar(20), t.COD_AG))=v.previous OR (t.COD_AG IS NULL AND v.previous IS NULL);`).join("\n");
    const {recordsets} = await request.query(`
      SET NOCOUNT ON;
      SELECT v.ID,v.NIVEL,v.CHAVE,v.COD_FUNC,c.code,c.previous INTO #targets
      FROM OPENJSON(@changes) WITH (id uniqueidentifier, code varchar(20), previous varchar(20)) c
      JOIN TESTE.dbo.TB_EQUIPE_VINCULO v ON v.ID=c.id
      WHERE v.FIM_EM_UTC IS NULL AND ${scope};
      SELECT COUNT(*) AS authorized FROM #targets;
      SELECT TRIM(CONVERT(varchar(20), COD_AG)) AS code, TRIM(NOME_AG) AS name, LATITUDE, LONGITUDE
      INTO #agencies FROM TESTE.dbo.TB_COORD_AG_IGOR WHERE ${validAgency}
        AND TRIM(CONVERT(varchar(20), COD_AG)) IN (SELECT code FROM #targets)
      GROUP BY TRIM(CONVERT(varchar(20), COD_AG)),TRIM(NOME_AG),LATITUDE,LONGITUDE;
      DELETE FROM #agencies WHERE code IN (SELECT code FROM #agencies GROUP BY code HAVING COUNT(*)>1);
      DECLARE @saved TABLE (id uniqueidentifier, code varchar(20), name nvarchar(max));
      ${updates}
      SELECT id, code, name FROM @saved;`);
    if (recordsets[0][0].authorized !== changes.length) throw forbidden();
    const saved = recordsets[1];
    if (saved.length !== ids.size || new Set(saved.map(row => row.id)).size !== ids.size) throw conflict();
    await tx.commit();
    return batch ? { updated: saved.length } : { code: saved[0].code, name: saved[0].name };
  } catch (error) {
    await tx.rollback().catch(() => {});
    throw error;
  }
}
