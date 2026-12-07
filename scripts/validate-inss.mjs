// Real SQL and authenticated API checks. SQL fixtures are always rolled back.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { once } from "node:events";
import express from "express";
import { pool, poolConnect } from "../server/db/sqlServer.js";
import {
  createSession,
  destroySession,
  SESSION_COOKIE,
} from "../server/auth/sessionStore.js";
import { requireAuth } from "../server/auth/authMiddleware.js";
import inssRoutes from "../server/routes/inssRoutes.js";

let server;
const tokens = [];
const report = {
  checkedAt: new Date().toISOString(),
  transactionalTests: [],
  apiProfiles: [],
};
async function runFile(name) {
  const sql = await readFile(
    new URL(`../create_table/${name}`, import.meta.url),
    "utf8",
  );
  const sets = [];
  for (const batch of sql.split(/^\s*GO\s*$/gim).filter((s) => s.trim())) {
    const result = await pool.request().batch(batch);
    sets.push(...(result.recordsets ?? []));
  }
  return sets;
}
try {
  await poolConnect;
  const validation = await runFile("15_inss_validacao.sql");
  report.runs = validation[0];
  report.byUf = validation[1];
  report.pendingMunicipalities = validation[2];
  report.rejectedResponses = validation[3];
  report.duplicates = validation[4];
  const quality = await runFile("18_inss_qualidade.sql");
  [report.pendingUnits, report.unmatchedMunicipalities, report.locatorAdditionalUnits] = quality;
  assert.equal(
    report.runs.filter((r) => r.published).length,
    1,
    "Uma única versão deve estar publicada.",
  );
  assert.equal(
    report.pendingMunicipalities.filter((row) => row.PUBLICADA).length,
    0,
    "A carga nacional deve estar completa.",
  );
  assert.equal(report.duplicates.length, 0);
  const tests = await runFile("17_inss_teste_transacional.sql");
  report.transactionalTests = tests.flat().filter((row) => row.test);
  assert.equal(report.transactionalTests.length, 4);
  assert.ok(report.transactionalTests.every((row) => row.passed));
  const app = express();
  app.use("/api", requireAuth);
  app.use("/api/map", inssRoutes);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/map/inss`;
  assert.equal((await fetch(url)).status, 401);
  for (const role of ["admin", "gerente_area", "coordenador", "supervisor"]) {
    const token = createSession({
      role,
      isAdmin: role === "admin",
      funcional: "inss-validation",
      nome: "Validação INSS",
      scope: null,
    });
    tokens.push(token);
    const response = await fetch(url, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /private/);
    const data = await response.json();
    assert.equal(data.points.length, data.metadata.points);
    assert.equal(
      new Set(data.points.map((p) => p.id)).size,
      data.points.length,
    );
    assert.ok(
      data.points.every(
        (p) =>
          /^inss:\d{8}$/.test(p.id) &&
          p.kind === "inss" &&
          p.operatingStatus === "unconfirmed" &&
          p.lngLat[0] >= -74 &&
          p.lngLat[0] <= -28 &&
          p.lngLat[1] >= -34 &&
          p.lngLat[1] <= 6,
      ),
    );
    report.apiProfiles.push({
      role,
      status: response.status,
      points: data.points.length,
    });
    report.metadata = data.metadata;
  }
  report.passed = true;
  assert.equal(report.pendingUnits.length, report.metadata.pendingCoordinates);
  assert.equal(report.unmatchedMunicipalities.length, report.metadata.unmatchedIbge);
  assert.equal(report.locatorAdditionalUnits.length,
    report.metadata.points - (report.metadata.catalogUnits - report.metadata.pendingCoordinates));
  await mkdir(new URL("../tmp/", import.meta.url), { recursive: true });
  await writeFile(
    new URL("../tmp/inss-validation-report.local.json", import.meta.url),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  for (const token of tokens) destroySession(token);
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.close();
}
