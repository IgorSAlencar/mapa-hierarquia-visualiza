import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import dotenv from "dotenv";
import sql from "mssql";
import ExcelJS from "exceljs";
import {
  CATALOG_URL,
  LOCATOR_BASE,
  latestWorkbook,
  workbookCatalog,
  normalizeMunicipality,
  publicRead,
} from "./source.mjs";

const [command, ...args] = process.argv.slice(2),
  options = {};
for (let n = 0; n < args.length; n += 2) {
  if (
    !["--env", "--run-id", "--sql-dir"].includes(args[n]) ||
    !args[n + 1] ||
    options[args[n]]
  )
    throw new Error("Argumentos inválidos.");
  options[args[n]] = args[n + 1];
}
if (!["install", "sync", "status", "validate", "rollback"].includes(command))
  throw new Error(
    "Uso: node cli.mjs install|sync|status|validate|rollback --env ARQUIVO [--run-id ID] [--sql-dir PASTA]",
  );
if (
  command === "rollback" &&
  !/^[1-9]\d{0,14}$/.test(options["--run-id"] ?? "")
)
  throw new Error("Rollback exige --run-id válido.");
const values = options["--env"]
  ? dotenv.parse(await readFile(path.resolve(options["--env"])))
  : process.env;
const get = (key) => values[`INSS_SQL_${key}`] ?? values[`SQL_${key}`];
if (
  !get("SERVER") ||
  !get("USER") ||
  !get("PASSWORD") ||
  get("DATABASE") !== "TESTE"
)
  throw new Error(
    "Configure explicitamente servidor, usuário, senha e banco TESTE. Não há credenciais padrão.",
  );
function booleanOption(key, fallback) {
  const value = String(get(key) ?? fallback)
    .trim()
    .toLowerCase();
  if (!["true", "false"].includes(value))
    throw new Error(`INSS_SQL_${key} deve ser true ou false.`);
  return value === "true";
}
const port = Number(get("PORT") ?? 1433);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Porta SQL inválida.");
const config = {
  server: get("SERVER"),
  port,
  database: "TESTE",
  user: get("USER"),
  password: get("PASSWORD"),
  connectionTimeout: 30000,
  requestTimeout: 120000,
  pool: { max: 1, min: 1, idleTimeoutMillis: 3600000 },
  options: {
    encrypt: booleanOption("ENCRYPT", true),
    trustServerCertificate: booleanOption("TRUST_SERVER_CERTIFICATE", false),
  },
};
const directory = path.resolve(
  options["--sql-dir"] ??
    fileURLToPath(new URL("../../create_table/", import.meta.url)),
);
const pool = new sql.ConnectionPool(config);
let locked = false,
  lockSession = null,
  runId = null,
  disconnected = false,
  stopping = false;
pool.on("error", () => {
  disconnected = true;
});
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});
const hash = (buffer) => createHash("sha256").update(buffer).digest("hex");
const log = (info) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), ...info }));
async function execute(procedure, parameters = {}) {
  if (disconnected)
    throw new Error(
      "Conexão SQL perdida; interrompido para preservar a reserva da sessão.",
    );
  const request = pool.request();
  for (const [key, value] of Object.entries(parameters))
    request.input(
      key,
      key === "cargaId"
        ? sql.BigInt
        : key === "payload"
          ? sql.NVarChar(sql.MAX)
          : key === "liberar"
            ? sql.Bit
            : sql.VarChar(20),
      value,
    );
  return request.execute(`dbo.${procedure}`);
}
async function operate(acao, payload = {}) {
  return execute("SP_INSS_COLETOR", {
    acao,
    cargaId: runId,
    payload: JSON.stringify(payload),
  });
}
async function sqlFile(name) {
  const source = await readFile(path.join(directory, name), "utf8");
  for (const batch of source.split(/^\s*GO\s*$/gim).filter((s) => s.trim()))
    await pool.request().batch(batch);
}
async function reserve() {
  const result = await execute("SP_INSS_LOCK");
  locked = true;
  lockSession = result.recordset[0].sessionId;
}
async function checkSession() {
  const result = await execute("SP_INSS_LOCK");
  if (result.recordset[0].sessionId !== lockSession)
    throw new Error(
      "Sessão SQL mudou durante a coleta; carga não será publicada.",
    );
  await execute("SP_INSS_LOCK", { liberar: true });
}
let reads = 0;
async function read(url, maxBytes) {
  if (stopping)
    throw new Error("Coleta interrompida pelo operador; progresso preservado.");
  if (++reads > 2500)
    throw new Error("Limite de consultas nacionais atingido.");
  if (reads > 1) await delay(2000);
  return publicRead(url, { maxBytes });
}
try {
  await pool.connect();
  if (command === "install") {
    for (const file of [
      "13_inss_base.sql",
      "14_inss_operacao.sql",
      "16_inss_api.sql",
    ])
      await sqlFile(file);
    log({ event: "installed", database: "TESTE", schema: "dbo" });
  } else if (command === "validate") {
    await sqlFile("15_inss_validacao.sql");
    log({
      event: "validated",
      runs: (await execute("SP_INSS_STATUS")).recordset,
    });
  } else if (command === "status")
    log({ runs: (await execute("SP_INSS_STATUS")).recordset });
  else if (command === "rollback") {
    await reserve();
    await execute("SP_INSS_ROLLBACK", { cargaId: options["--run-id"] });
    log({ event: "rollback", runId: options["--run-id"] });
  } else {
    await reserve();
    const catalog = JSON.parse((await read(CATALOG_URL)).toString("utf8")),
      selected = latestWorkbook(catalog);
    const workbookBytes = await read(selected.resource.url, 5_000_000);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(workbookBytes);
    const units = workbookCatalog(workbook);
    await checkSession();
    const initial = await operate("INICIAR", {
      hash: hash(workbookBytes),
      period: selected.period,
      machine: os.hostname(),
      units,
      source: {
        catalogUrl: CATALOG_URL,
        dataset: selected.dataset.name,
        resourceUrl: selected.resource.url,
        resourceName: selected.resource.name,
        catalogModified: selected.dataset.metadata_modified,
      },
    });
    runId = initial.recordsets[0][0].runId;
    const municipalities = initial.recordsets[1];
    log({
      event: "started",
      runId,
      catalogUnits: units.length,
      pendingMunicipalities: municipalities.length,
    });
    for (let n = 0; n < municipalities.length; n++) {
      const expected = municipalities[n],
        url = `${LOCATOR_BASE}buscaMunicipio/${expected.municipalityCode}`;
      const response = await read(url),
        payload = JSON.parse(response.toString("utf8"));
      const normalized = normalizeMunicipality(payload, expected);
      if (
        !payload.municipio ||
        payload.municipio.length > 200 ||
        normalized.agencies.some(
          (a) =>
            a.name.length > 300 ||
            (a.address?.length ?? 0) > 600 ||
            (a.openingHours?.length ?? 0) > 500,
        )
      )
        throw new Error("Resposta institucional excede o contrato validado.");
      await checkSession();
      await operate("REGISTRAR", {
        ...expected,
        municipality: payload.municipio,
        url,
        hash: hash(response),
        ...normalized,
      });
      if (n === 0 || (n + 1) % 10 === 0 || n + 1 === municipalities.length)
        log({
          event: "progress",
          runId,
          processed: n + 1,
          total: municipalities.length,
          uf: expected.uf,
        });
    }
    await checkSession();
    await operate("PUBLICAR");
    log({
      event: "published",
      runId,
      requests: reads,
      runs: (await execute("SP_INSS_STATUS")).recordset,
    });
  }
} catch (error) {
  if (runId && !disconnected)
    await operate("FALHAR", { error: error.message }).catch(() => {});
  log({ event: "failed", runId, error: error.message });
  process.exitCode = 1;
} finally {
  if (locked) await execute("SP_INSS_LOCK", { liberar: true }).catch(() => {});
  await pool.close();
}
