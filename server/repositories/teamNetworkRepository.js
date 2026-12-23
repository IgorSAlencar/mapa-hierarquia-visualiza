import { pool, sql } from "../db/sqlServer.js";
import { ApiError } from "../domain/apiError.js";
import { previousTerritoryPeriod } from "../domain/territory.js";
import { teamScope } from "./teamManagementRepository.js";
import { preview2027SourceSql } from "./preview2027Sql.js";

// The simulation changes ownership only. Apply current access rules by agency
// before grouping, never by comparing simulated keys with the user's real keys.
export async function getTeamPreview2027(user, selection = null, now = new Date(), request = pool.request()) {
  const period = previousTerritoryPeriod(now);
  request.input("networkPeriod", period);
  const filters = [];
  const kind = selection?.kind;
  if (selection) {
    if (!["AG", "PA", "BE"].includes(kind) || !/^\d{1,10}(?:-\d{1,10}){0,2}$/.test(selection.path))
      throw new ApiError("Seleção da prévia inválida.");
    const keys = ["areaKey", "coordinationKey", "commercialKey"];
    selection.path.split("-").forEach((value, i) => {
      if (Number(value) > 2147483647) throw new ApiError("Chave da prévia inválida.");
      request.input(`key${i}`, sql.Int, Number(value));
      // The preview groups missing keys and zero under the same unidentified card.
      filters.push(`AND ISNULL(p.${keys[i]}, 0) = @key${i}`);
    });
  }

  const start = Date.now();
  let stage = "conexao/compilacao";
  const timings = {};
  const progress = ({ message }) => {
    if (!message.startsWith("preview27/")) return;
    stage = message.slice(10);
    timings[stage] = Date.now() - start;
  };
  request.on?.("info", progress);
  let result;
  try {
    result = await request.query(`
    SET NOCOUNT ON;
    RAISERROR('preview27/referencias', 10, 1) WITH NOWAIT;
    ${networkReferenceSql}
    RAISERROR('preview27/hierarquia', 10, 1) WITH NOWAIT;
    SELECT TRY_CONVERT(bigint, p.Cod_ag) AS COD_AG, LTRIM(RTRIM(p.Nome_ag)) AS agencyName,
      p.CHAVE_GERENCIA_SENIOR AS areaKey, p.DESC_GERENCIA_SENIOR AS areaRegion,
      p.NOME_GERENTE_SENIOR AS areaName,
      p.CHAVE_GERENCIA_LIDER AS coordinationKey, p.DESC_GERENCIA_LIDER AS coordinationRegion,
      p.NOME_GERENTE_LIDER AS coordinationName,
      p.CHAVE_GERENCIA_COMERCIAL AS commercialKey, p.DESC_GERENCIA_COMERCIAL AS commercialRegion,
      sup.NOME_FUNC AS commercialName
    INTO #Preview ${preview2027SourceSql(request, user)};
    CREATE UNIQUE CLUSTERED INDEX IX_Preview ON #Preview(COD_AG);

    -- One parent agency per unit. The snapshot supplies no hierarchy keys here.
    RAISERROR('preview27/agencias-pa', 10, 1) WITH NOWAIT;
    SELECT r.TIPO, r.COD, ${kind === "PA" ? "MIN(r.NOME) AS nome," : ""} MIN(p.COD_AG) AS COD_AG
    INTO #Units FROM PADE.dbo.ESTRUTURA_REDES r
    JOIN #Preview p ON p.COD_AG = TRY_CONVERT(bigint, CASE WHEN r.TIPO = 'AG' THEN r.COD ELSE r.COD_AG END)
    WHERE r.DT_DATA = @Snapshot AND r.TIPO IN ('AG', 'PA')
      AND (r.DT_ENCERRAMENTO IS NULL OR r.DT_ENCERRAMENTO > @Snapshot)
    GROUP BY r.TIPO, r.COD;

    RAISERROR('preview27/lojas', 10, 1) WITH NOWAIT;
    SELECT s.CHAVE_LOJA, MIN(p.COD_AG) AS COD_AG,
      ${kind === "BE" ? "MIN(NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(200), s.NOME_LOJA))), N'')) AS nome," : ""}
      CASE WHEN MAX(CASE WHEN LTRIM(RTRIM(s.TIPO_POSTO)) = N'Tradicional' THEN 1 ELSE 0 END) = 1
        THEN N'Tradicional' ELSE N'Ilha' END AS storeType
    INTO #Stores FROM DATALAKE..DL_BRADESCO_EXPRESSO s
    JOIN #Preview p ON p.COD_AG = TRY_CONVERT(bigint, s.COD_AG_LOJA)
    WHERE LTRIM(RTRIM(s.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
      AND EXISTS (SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE i
        WHERE i.PERIODO = @networkPeriod AND i.QTD_ATIVOS > 0 AND i.CHAVE_LOJA = s.CHAVE_LOJA)
    GROUP BY s.CHAVE_LOJA OPTION (MAX_GRANT_PERCENT = 1);

    RAISERROR('preview27/totais', 10, 1) WITH NOWAIT;
    SELECT CONVERT(varchar(19), @Snapshot, 120) AS snapshot, @StoresAvailable AS storesAvailable;
    SELECT p.*, CONVERT(varchar(50), p.COD_AG) AS agencyCode,
    ${kind === "BE" ? `
      CONVERT(varchar(50), s.CHAVE_LOJA) AS code, COALESCE(s.nome, CONVERT(nvarchar(50), s.CHAVE_LOJA)) AS name, s.storeType
      FROM #Preview p JOIN #Stores s ON s.COD_AG = p.COD_AG
    ` : kind === "PA" ? `
      CONVERT(varchar(50), r.COD) AS code, r.nome AS name
      FROM #Preview p JOIN #Units r ON r.COD_AG = p.COD_AG AND r.TIPO = 'PA'
    ` : `
      CONVERT(varchar(50), p.COD_AG) AS code, p.agencyName AS name,
      ISNULL(units.agencies, 0) AS agencies, ISNULL(units.pas, 0) AS pas,
      ISNULL(stores.total, 0) AS activeStores, ISNULL(stores.traditional, 0) AS traditionalStores,
      ISNULL(stores.total - stores.traditional, 0) AS islandStores
      FROM #Preview p
      LEFT JOIN (SELECT COD_AG, COUNT(CASE WHEN TIPO = 'AG' THEN 1 END) AS agencies,
        COUNT(CASE WHEN TIPO = 'PA' THEN 1 END) AS pas FROM #Units GROUP BY COD_AG) units ON units.COD_AG = p.COD_AG
      LEFT JOIN (SELECT COD_AG, COUNT(*) AS total, COUNT(CASE WHEN storeType = N'Tradicional' THEN 1 END) AS traditional
        FROM #Stores GROUP BY COD_AG) stores ON stores.COD_AG = p.COD_AG
    `}
    -- Filter after deduplication so a unit cannot change parent between summary and detail.
    WHERE 1=1 ${kind === "AG" ? "AND units.agencies > 0" : ""} ${filters.join(" ")}
    ORDER BY name, code;
    `);
  } catch (error) {
    console.error("[previa-2027]", { stage, code: error.code, number: error.number, line: error.lineNumber, elapsedMs: Date.now() - start, startedAtMs: timings });
    throw error;
  } finally {
    request.off?.("info", progress);
  }
  if (Date.now() - start >= 5000 || process.env.DEBUG_PREVIEW_2027 === "1") {
    console.info("[previa-2027]", { elapsedMs: Date.now() - start, startedAtMs: timings });
  }
  const [meta] = result.recordsets[0];
  const rows = result.recordsets[1];
  if (!selection) return { period, ...meta, items: rows.map(row => ({
    code: row.code, hierarchy: networkHierarchy(row), agencies: row.agencies, pas: row.pas, stores: row.activeStores,
  })) };
  if (!meta.storesAvailable && kind === "AG") {
    for (const row of rows) row.activeStores = row.traditionalStores = row.islandStores = null;
  }
  return { ...networkDetails(kind, period, meta, rows), preview2027: true };
}

const networkReferenceSql = `
  DECLARE @Snapshot datetime2(0) = (SELECT MAX(DT_DATA) FROM PADE.dbo.ESTRUTURA_REDES);
  DECLARE @StoresAvailable bit = CASE WHEN EXISTS (
    SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @networkPeriod
  ) THEN 1 ELSE 0 END;`;

function networkHierarchy(row) {
  return Object.fromEntries(["area", "coordination", "commercial"].map(level => [level, {
    key: row[`${level}Key`], region: row[`${level}Region`]?.trim() || null,
    name: row[`${level}Name`]?.trim() || null, employeeId: row[`${level}EmployeeId`] ?? null,
  }]));
}

// Shared universe for counts and modal lists: current authorized assignment,
// latest network snapshot, closures, previous-month active Tradicional/Ilha stores.
function networkSourceSql(scope, oneOwner = false) {
  return `
    SET NOCOUNT ON;
    SELECT v.ID, v.NIVEL, v.CHAVE, v.CHAVE_GERENCIA_AREA, v.CHAVE_COORDENACAO, v.CHAVE_SUPERVISAO
    INTO #NetworkOwners FROM TESTE.dbo.TB_EQUIPE_VINCULO v
    WHERE v.FIM_EM_UTC IS NULL AND ${scope} ${oneOwner ? "AND v.ID = @networkOwner" : ""};

    ${networkReferenceSql}

    SELECT DISTINCT r.COD, r.TIPO, r.CHAVE_GERENCIA_AREA, r.CHAVE_COORDENACAO, r.CHAVE_SUPERVISAO
    INTO #NetworkUnits FROM PADE.dbo.ESTRUTURA_REDES r
    WHERE r.DT_DATA = @Snapshot AND r.TIPO IN ('AG', 'PA')
      AND (r.DT_ENCERRAMENTO IS NULL OR r.DT_ENCERRAMENTO > @Snapshot)
      AND EXISTS (SELECT 1 FROM #NetworkOwners o WHERE
        (o.NIVEL = 5 AND o.CHAVE = r.CHAVE_GERENCIA_AREA)
        OR (o.NIVEL = 4 AND o.CHAVE = r.CHAVE_COORDENACAO)
        OR (o.NIVEL = 3 AND o.CHAVE = r.CHAVE_SUPERVISAO));

    SELECT DISTINCT TRY_CONVERT(bigint, h.COD_AG) AS COD_AG,
      h.CHAVE_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO
    INTO #NetworkHierarchy FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
    WHERE EXISTS (SELECT 1 FROM #NetworkOwners o WHERE
      (o.NIVEL = 5 AND o.CHAVE = h.CHAVE_GERENCIA_AREA)
      OR (o.NIVEL = 4 AND o.CHAVE = h.CHAVE_COORDENACAO)
      OR (o.NIVEL = 3 AND o.CHAVE = h.CHAVE_SUPERVISAO));

    SELECT DISTINCT CHAVE_LOJA INTO #NetworkActiveIndicators
    FROM DATAWAREHOUSE..TB_INDICADORES_BE
    WHERE PERIODO = @networkPeriod AND QTD_ATIVOS > 0;
    CREATE UNIQUE CLUSTERED INDEX IX_NetworkActiveIndicators ON #NetworkActiveIndicators (CHAVE_LOJA);

    -- Same active-store universe as fetchTerritorySnapshot, without requiring coordinates.
    SELECT s.CHAVE_LOJA, s.COD_AG_LOJA AS COD_AG, h.CHAVE_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO,
      CASE WHEN MAX(CASE WHEN LTRIM(RTRIM(s.TIPO_POSTO)) = N'Tradicional' THEN 1 ELSE 0 END) = 1
        THEN N'Tradicional' ELSE N'Ilha' END AS TIPO_POSTO
    INTO #NetworkStores FROM DATALAKE..DL_BRADESCO_EXPRESSO s
    JOIN #NetworkHierarchy h ON h.COD_AG = TRY_CONVERT(bigint, s.COD_AG_LOJA)
    JOIN #NetworkActiveIndicators i ON i.CHAVE_LOJA = s.CHAVE_LOJA
    WHERE LTRIM(RTRIM(s.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
    GROUP BY s.CHAVE_LOJA, s.COD_AG_LOJA, h.CHAVE_GERENCIA_AREA, h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO
    OPTION (MAX_GRANT_PERCENT = 1);
  `;
}

// Count units/stores separately to avoid multiplying totals by joins.
export async function getTeamNetwork(user, now = new Date(), request = pool.request()) {
  const period = previousTerritoryPeriod(now);
  request.input("networkPeriod", period);
  const result = await request.query(`
    ${networkSourceSql(teamScope(request, user))}
    SELECT CONVERT(varchar(19), @Snapshot, 120) AS snapshot, @StoresAvailable AS storesAvailable;
    SELECT o.ID AS id,
      CASE WHEN @Snapshot IS NOT NULL THEN units.agencies END AS agencies,
      CASE WHEN @Snapshot IS NOT NULL THEN units.pas END AS pas,
      CASE WHEN @StoresAvailable = 1 THEN stores.total END AS stores
    FROM #NetworkOwners o
    OUTER APPLY (SELECT COUNT(DISTINCT CASE WHEN r.TIPO = 'AG' THEN r.COD END) AS agencies,
      COUNT(DISTINCT CASE WHEN r.TIPO = 'PA' THEN r.COD END) AS pas
      FROM #NetworkUnits r WHERE
        (o.NIVEL = 5 AND o.CHAVE = r.CHAVE_GERENCIA_AREA)
        OR (o.NIVEL = 4 AND o.CHAVE = r.CHAVE_COORDENACAO)
        OR (o.NIVEL = 3 AND o.CHAVE = r.CHAVE_SUPERVISAO)) units
    OUTER APPLY (SELECT COUNT(DISTINCT s.CHAVE_LOJA) AS total FROM #NetworkStores s WHERE
      (o.NIVEL = 5 AND o.CHAVE = s.CHAVE_GERENCIA_AREA)
      OR (o.NIVEL = 4 AND o.CHAVE = s.CHAVE_COORDENACAO)
      OR (o.NIVEL = 3 AND o.CHAVE = s.CHAVE_SUPERVISAO)) stores;
  `);
  return { period, ...result.recordsets[0][0], items: result.recordsets[1] };
}

export async function getTeamNetworkDetails(user, id, kind, now = new Date(), request = pool.request()) {
  if (!["AG", "PA", "BE"].includes(kind)) throw new ApiError("Tipo de rede inválido.");
  const period = previousTerritoryPeriod(now);
  request.input("networkPeriod", period).input("networkOwner", sql.UniqueIdentifier, id);
  if (kind !== "BE") request.input("networkKind", sql.VarChar(2), kind);
  const result = await request.query(`
    ${networkSourceSql(teamScope(request, user), true)}
    SELECT COD_AG, COUNT(DISTINCT CHAVE_LOJA) AS activeStores,
      COUNT(DISTINCT CASE WHEN TIPO_POSTO = N'Tradicional' THEN CHAVE_LOJA END) AS traditionalStores,
      COUNT(DISTINCT CASE WHEN TIPO_POSTO = N'Ilha' THEN CHAVE_LOJA END) AS islandStores
    INTO #NetworkStoreCounts FROM #NetworkStores GROUP BY COD_AG;
    SELECT CONVERT(varchar(19), @Snapshot, 120) AS snapshot, @StoresAvailable AS storesAvailable,
      (SELECT COUNT(*) FROM #NetworkOwners) AS authorized;
    ${kind === "BE" ? `
      SELECT CONVERT(varchar(50), s.CHAVE_LOJA) AS code,
        COALESCE(MIN(NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(200), s.NOME_LOJA))), N'')), CONVERT(nvarchar(50), s.CHAVE_LOJA)) AS name,
        CONVERT(varchar(50), MIN(s.COD_AG_LOJA)) AS agencyCode,
        MIN(CONVERT(nvarchar(200), a.NOME_AG)) AS agencyName,
        MIN(allowed.CHAVE_GERENCIA_AREA) AS areaKey, MIN(allowed.CHAVE_COORDENACAO) AS coordinationKey,
        MIN(allowed.CHAVE_SUPERVISAO) AS commercialKey, MIN(allowed.TIPO_POSTO) AS storeType
      INTO #NetworkDetails
      FROM DATALAKE..DL_BRADESCO_EXPRESSO s
      LEFT JOIN TESTE..TB_COORD_AG_IGOR a ON TRY_CONVERT(bigint, a.COD_AG) = s.COD_AG_LOJA
      JOIN #NetworkStores allowed ON allowed.CHAVE_LOJA = s.CHAVE_LOJA AND allowed.COD_AG = s.COD_AG_LOJA
      WHERE LTRIM(RTRIM(s.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
      GROUP BY s.CHAVE_LOJA
      OPTION (MAX_GRANT_PERCENT = 1);
    ` : `
      SELECT CONVERT(varchar(50), r.COD) AS code, MIN(r.NOME) AS name,
        CONVERT(varchar(50), MIN(r.COD_AG)) AS agencyCode, MIN(r.NOME_AG) AS agencyName,
        MIN(r.CHAVE_GERENCIA_AREA) AS areaKey, MIN(r.CHAVE_COORDENACAO) AS coordinationKey,
        MIN(r.CHAVE_SUPERVISAO) AS commercialKey, CAST(NULL AS nvarchar(30)) AS storeType
      INTO #NetworkDetails
      FROM PADE.dbo.ESTRUTURA_REDES r
      WHERE r.DT_DATA = @Snapshot AND r.TIPO = @networkKind
        AND (r.DT_ENCERRAMENTO IS NULL OR r.DT_ENCERRAMENTO > @Snapshot)
        AND EXISTS (SELECT 1 FROM #NetworkUnits allowed WHERE allowed.COD = r.COD AND allowed.TIPO = r.TIPO)
      GROUP BY r.COD;
    `}
    -- Resolve names without multiplying units when a source contains duplicates.
    -- Unit keys come from the network snapshot; store keys follow the current
    -- hierarchy used to count the previous month's active stores.
    SELECT d.*,
      CASE WHEN @StoresAvailable = 1 THEN COALESCE(counts.activeStores, 0) END AS activeStores,
      CASE WHEN @StoresAvailable = 1 THEN COALESCE(counts.traditionalStores, 0) END AS traditionalStores,
      CASE WHEN @StoresAvailable = 1 THEN COALESCE(counts.islandStores, 0) END AS islandStores,
      labels.DESC_GERENCIA_AREA AS areaRegion,
      labels.DESC_COORDENACAO AS coordinationRegion, labels.DESC_SUPERVISAO AS commercialRegion,
      ga.NOME_FUNC AS areaName, ga.COD_FUNC AS areaEmployeeId,
      coord.NOME_FUNC AS coordinationName, coord.COD_FUNC AS coordinationEmployeeId,
      sup.NOME_FUNC AS commercialName, sup.COD_FUNC AS commercialEmployeeId
    FROM #NetworkDetails d
    LEFT JOIN #NetworkStoreCounts counts ON counts.COD_AG = TRY_CONVERT(bigint, d.agencyCode)
    OUTER APPLY (SELECT TOP (1) h.DESC_GERENCIA_AREA, h.DESC_COORDENACAO, h.DESC_SUPERVISAO
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
      WHERE TRY_CONVERT(bigint, h.COD_AG) = TRY_CONVERT(bigint, d.agencyCode)
        AND h.CHAVE_GERENCIA_AREA = d.areaKey AND h.CHAVE_COORDENACAO = d.coordinationKey
        AND h.CHAVE_SUPERVISAO = d.commercialKey
      ORDER BY h.DESC_GERENCIA_AREA, h.DESC_COORDENACAO, h.DESC_SUPERVISAO) labels
    OUTER APPLY (SELECT TOP (1) m.NOME_FUNC, m.COD_FUNC FROM TESTE.dbo.TB_COORD_GA m
      WHERE m.CHAVE_GERENCIA_AREA = d.areaKey ORDER BY m.COD_FUNC, m.NOME_FUNC) ga
    OUTER APPLY (SELECT TOP (1) m.NOME_FUNC, m.COD_FUNC FROM TESTE.dbo.TB_COORD_COORDENADOR m
      WHERE m.CHAVE_COORDENACAO = d.coordinationKey ORDER BY m.COD_FUNC, m.NOME_FUNC) coord
    OUTER APPLY (SELECT TOP (1) m.NOME_FUNC, m.COD_FUNC FROM TESTE.dbo.TB_COORD_SUP m
      WHERE m.CHAVE_SUPERVISAO = d.commercialKey ORDER BY m.COD_FUNC, m.NOME_FUNC) sup
    ORDER BY d.name, d.code;
  `);
  const meta = result.recordsets[0][0];
  if (!meta.authorized) throw new ApiError("Vínculo não encontrado no seu escopo.", { status: 404, code: "TEAM_MEMBER_NOT_FOUND" });
  return networkDetails(kind, period, meta, result.recordsets[1]);
}

function networkDetails(kind, period, meta, rows) {
  const available = kind === "BE" ? Boolean(meta.storesAvailable) : Boolean(meta.snapshot);
  const items = available ? rows.map(row => ({
    code: row.code, name: row.name, agencyCode: row.agencyCode, agencyName: row.agencyName,
    ...(kind === "AG" ? { storeCounts: { total: row.activeStores, traditional: row.traditionalStores, island: row.islandStores } } : {}),
    ...(kind === "BE" ? { storeType: row.storeType } : {}),
    hierarchy: networkHierarchy(row),
  })) : [];
  return { kind, period, snapshot: meta.snapshot, available, total: items.length, items };
}
