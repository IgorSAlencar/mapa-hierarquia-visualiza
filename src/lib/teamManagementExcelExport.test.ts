import test from "node:test";
import assert from "node:assert/strict";
import { createTeamWorkbook } from "./teamManagementExcelExport.ts";
import type { TeamMember, TeamEvent } from "./teamManagementApi.ts";
const member = {
  id: "assignment",
  employeeId: 123,
  name: "Ana Teste",
  label: "Região Jardins",
  level: 3,
  endedAt: null,
  situation: {
    status: "ferias",
    start: "2026-02-25",
    end: "2026-03-05",
    returnDate: "2026-03-06",
    notes: "=texto literal",
  },
  superiors: [
    { level: 5, employeeId: 2, name: "Gestora Teste", region: "São Paulo" },
  ],
} as TeamMember;
const entry = {
  id: "event",
  assignmentId: "assignment",
  employeeId: 123,
  status: "ferias",
  start: "2026-02-25",
  end: "2026-03-05",
  returnDate: "2026-03-06",
  notes: "=texto literal",
  authorName: "Gestora Teste",
  authorId: 2,
  recordedAt: "2026-02-01T12:30:00Z",
  revision: 1,
  cancelledAt: null,
  cancelledBy: null,
  cancellationReason: null,
} as TeamEvent;
test("Excel round trip keeps typed dates, full data, hierarchy and month-spanning calendar blocks", async () => {
  const workbook = await createTeamWorkbook({
    data: {
      items: [member],
      events: [entry],
      date: "2026-02-25",
      generatedAt: "2026-02-25T12:00:00Z",
    },
    members: [member],
    events: [entry],
    year: 2026,
    includeHierarchy: true,
    context: "Teste",
  });
  const ExcelJS = (await import("exceljs")).default;
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  assert.deepEqual(
    reopened.worksheets.map((s) => s.name),
    ["Calendário de férias", "Equipe", "Registros"],
  );
  const team = reopened.getWorksheet("Equipe")!;
  const history = reopened.getWorksheet("Registros")!;
  for (const sheet of [team, history]) {
    assert.equal(sheet.getCell("A1").value, "Funcionário", "table starts on the first row");
    assert.equal(sheet.getCell("A1").isMerged, false);
    assert.equal(sheet.rowCount, 2, "only the column header and data remain");
    assert.equal(sheet.views[0].state, "frozen");
    assert.equal((sheet.views[0] as { ySplit: number }).ySplit, 1);
  }
  assert.equal(team.autoFilter, "A1:M2");
  assert.equal(history.autoFilter, "A1:N2");
  assert.equal(team.getCell("A2").value, "Ana Teste");
  assert.equal(team.getCell("E2").value, "Gestora Teste");
  assert.ok(team.getCell("H2").value instanceof Date);
  assert.equal(team.getCell("H2").numFmt, "dd/mm/yyyy");
  assert.equal(team.getCell("M2").value, "=texto literal");
  assert.equal(team.getCell("M2").type, ExcelJS.ValueType.String);
  const calendar = reopened.getWorksheet("Calendário de férias")!;
  const blocks: Array<{ row: number; col: number }> = [];
  calendar.eachRow((row) =>
    row.eachCell((cell) => {
      if (
        Number(cell.col) > 2 &&
        cell.value === "Ana Teste" &&
        cell.master.address === cell.address
      )
        blocks.push({ row: row.number, col: Number(cell.col) });
    }),
  );
  assert.equal(blocks.length, 2, "one February block and one March block");
  assert.deepEqual(
    blocks.map((b) => b.col),
    [27, 3],
  );
  assert.equal(calendar.views[0].state, "frozen");
  assert.equal(calendar.getCell("A1").value, "Calendário de férias 2026");
  assert.equal(
    history.getCell("J2").value instanceof Date,
    true,
  );
});
