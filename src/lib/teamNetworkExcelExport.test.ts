import test from "node:test";
import assert from "node:assert/strict";
import { buildTeamNetworkWorkbook } from "./teamNetworkExcelExport.ts";
import { filterTeamNetworkRows, teamNetworkFilename, teamNetworkSummary } from "./teamNetworkModel.ts";
import type { TeamNetworkDetails, TeamNetworkRow } from "./teamManagementApi";

const member = { name: "Ana Carvalho", label: "Região Centro", employeeId: 300, level: 5 as const };
const row = (n: number): TeamNetworkRow => ({
  code: String(n).padStart(4, "0"), name: `Agência ${n}`, agencyCode: "0001", agencyName: "Agência Centro",
  storeCounts: { total: 7, traditional: 5, island: 2 },
  hierarchy: {
    area: { key: 10, region: "São Paulo", name: "Gabriela Santos", employeeId: 100 },
    coordination: { key: 20, region: "Capital", name: "Ricardo Almeida", employeeId: 200 },
    commercial: { key: 30 + n % 2, region: "Centro", name: n % 2 ? "José Mendes" : "Ana Moura", employeeId: n % 2 ? 301 : 300 },
  },
});
const data: TeamNetworkDetails = { kind: "AG", period: 202611, snapshot: "2026-12-06 00:00:00", available: true,
  total: 123, items: Array.from({ length: 123 }, (_, n) => row(n + 1)) };

test("2027 PA and store exports show the agency and simulated roles without employee IDs", async () => {
  for (const kind of ["PA", "BE"] as const) {
    const workbook = await buildTeamNetworkWorkbook({ member: { ...member, level: 3 },
      data: { ...data, preview2027: true, kind }, rows: [row(1)], search: "" });
    const sheet = workbook.getWorksheet("Carteira")!;
    assert.equal(sheet.getCell("C2").value, "0001 - Agência Centro");
    const headers = sheet.getRow(1).values as string[];
    assert.equal(sheet.getCell(2, headers.indexOf("Gestor · Gerência Sênior")).value, "Gabriela Santos");
    assert.equal(sheet.getCell(2, headers.indexOf("Gestor · Gerência Líder")).value, "Ricardo Almeida");
    assert.equal(sheet.getCell(2, headers.indexOf("Região · Gerência Comercial")).value, "Centro");
    assert.equal(sheet.getCell(2, headers.indexOf("Gestor · Gerência Comercial")).value, "José Mendes");
    assert.doesNotMatch(headers.join(" "), /Funcional|Comercial III/);
  }
});

test("search covers the full hierarchy and regional summary deduplicates managers", () => {
  assert.equal(filterTeamNetworkRows(data.items, "jose mendes").length, 62);
  assert.equal(filterTeamNetworkRows(data.items, "sao paulo").length, 123);
  assert.equal(filterTeamNetworkRows(data.items, "200").length, 123);
  assert.equal(filterTeamNetworkRows(data.items, "0007").length, 1);
  assert.equal(filterTeamNetworkRows(data.items, "sem resultado").length, 0);
  assert.deepEqual(teamNetworkSummary(data.items), { records: 123, coordinations: 1, commercialManagers: 2 });
});

test("Excel round trip preserves all filtered rows across pages, codes and the complete hierarchy", async () => {
  const rows = filterTeamNetworkRows(data.items, "jose mendes");
  rows[0] = { ...rows[0], name: "=SUM(1,2)" };
  const workbook = await buildTeamNetworkWorkbook({ member, data, rows, search: "jose mendes" });
  const ExcelJS = (await import("exceljs")).default;
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = reloaded.getWorksheet("Carteira")!;
  assert.equal(sheet.rowCount, rows.length + 1);
  assert.equal(sheet.getCell("A1").value, "Cod. AG", "the workbook starts with the column headers");
  assert.equal(sheet.getCell("A2").value, "0001");
  assert.equal(sheet.getCell("A2").numFmt, "@");
  assert.equal(sheet.getCell("B2").value, "=SUM(1,2)", "database names remain literal text, not formulas");
  const columns = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, index) => columns.set(String(cell.value), index));
  assert.equal(sheet.getCell(2, columns.get("Gestor · Ger. Gestão")!).value, "Gabriela Santos");
  assert.equal(sheet.getCell(2, columns.get("Região · Ger. Comercial III")!).value, "Capital");
  assert.equal(sheet.getCell(2, columns.get("Gestor · Ger. Comercial")!).value, "José Mendes");
  assert.equal(sheet.getCell(2, columns.get("Funcional · Ger. Comercial")!).value, 301);
  assert.equal(sheet.getCell(2, columns.get("Chave · Ger. Gestão")!).value, 10);
  assert.equal(sheet.getCell(2, columns.get("Lojas ativas (Varejo)")!).value, 7);
  const view = sheet.views[0];
  assert.ok("ySplit" in view);
  assert.equal(view.ySplit, 1);
  assert.ok(sheet.autoFilter);
});

test("PA and BE exports include their linked agency and keep missing managers blank", async () => {
  for (const kind of ["PA", "BE"] as const) {
    const item = row(1);
    item.hierarchy.commercial = { key: 31, region: null, name: null, employeeId: null };
    const workbook = await buildTeamNetworkWorkbook({ member, data: { ...data, kind }, rows: [item], search: "" });
    const sheet = workbook.getWorksheet("Carteira")!;
    assert.equal(sheet.getCell("A1").value, kind === "BE" ? "Chave Loja" : "Cod. PA");
    assert.equal(sheet.getCell("C1").value, "Agência vinculada");
    assert.equal(sheet.getCell("C2").value, "0001 - Agência Centro");
    const columns = new Map<string, number>();
    sheet.getRow(1).eachCell((cell, index) => columns.set(String(cell.value), index));
    assert.equal(sheet.getCell(2, columns.get("Gestor · Ger. Comercial")!).value, null);
    assert.equal(sheet.getCell(2, columns.get("Funcional · Ger. Comercial")!).value, null);
  }
});

test("commercial managers get a compact Excel with retail counts and no hierarchy", async () => {
  const workbook = await buildTeamNetworkWorkbook({ member: { ...member, level: 3 }, data, rows: [row(1)], search: "" });
  const sheet = workbook.getWorksheet("Carteira")!;
  assert.deepEqual((sheet.getRow(1).values as unknown[]).slice(1), ["Cod. AG", "Nome", "Lojas ativas (Varejo)", "Tradicional", "Ilha"]);
  assert.deepEqual((sheet.getRow(2).values as unknown[]).slice(1), ["0001", "Agência 1", 7, 5, 2]);
  assert.equal(filterTeamNetworkRows(data.items, "gabriela santos", false).length, 0, "compact search uses visible fields");
});

test("download names use the region with spaces and no employee ID or underscores", () => {
  assert.equal(teamNetworkFilename("AG", "Região Centro"), "Carteira de Agências - Região Centro.xlsx");
  assert.equal(teamNetworkFilename("PA", "São Paulo / Centro_01"), "Carteira de PAs - São Paulo Centro 01.xlsx");
  assert.equal(teamNetworkFilename("BE", "Capital"), "Carteira de BEs - Capital.xlsx");
});
