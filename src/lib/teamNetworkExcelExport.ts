import type { TeamMember, TeamNetworkDetails, TeamNetworkRow } from "./teamManagementApi";
import { linkedAgencyLabel, PREVIEW_NETWORK_LEVELS, TEAM_NETWORK_CODE_LABELS, TEAM_NETWORK_LEVELS, TEAM_NETWORK_STORE_COLUMNS, teamNetworkDisplay, teamNetworkFilename } from "./teamNetworkModel.ts";

export interface TeamNetworkExportInput {
  member: Pick<TeamMember, "label" | "level">;
  data: TeamNetworkDetails;
  rows: TeamNetworkRow[];
  search: string;
}

export async function buildTeamNetworkWorkbook({ member, data, rows }: TeamNetworkExportInput) {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Organograma · Carteira da região";
  const sheet = workbook.addWorksheet("Carteira", { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }] });
  const display = teamNetworkDisplay(member.level, data.kind, data.preview2027);
  const levels = data.preview2027 ? PREVIEW_NETWORK_LEVELS : display.hierarchy ? TEAM_NETWORK_LEVELS : [];
  const columns = levels.flatMap(({ key, label }) => {
    const fields = [
      { field: "key", title: "Chave", width: data.preview2027 ? 22 : 18 },
      { field: "region", title: "Região", width: 32 },
      { field: "name", title: "Gestor", width: 34 },
      { field: "employeeId", title: "Funcional", width: 18 },
    ] as const;
    return fields.filter(({ field }) => !data.preview2027 || field !== "employeeId")
      .map(({ field, title, width }) => ({ key, field, header: `${title} · ${label}`, width }));
  });
  const headers = [TEAM_NETWORK_CODE_LABELS[data.kind], "Nome", ...(display.linkedAgency ? ["Agência vinculada"] : []),
    ...(display.storeType ? ["Tipo de posto"] : []), ...(display.storeCounts ? TEAM_NETWORK_STORE_COLUMNS.map(column => column.label) : []),
    ...columns.map(column => column.header)];
  const widths = [18, 38, ...(display.linkedAgency ? [44] : []), ...(display.storeType ? [18] : []),
    ...(display.storeCounts ? [24, 18, 18] : []), ...columns.map(column => column.width)];
  sheet.columns = widths.map(width => ({ width }));
  sheet.getRow(1).values = headers;
  sheet.getRow(1).height = 36;
  sheet.getRow(1).eachCell(cell => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB52A42" } };
    cell.font = { name: "Aptos", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  for (const row of rows) {
    const entry = sheet.addRow([row.code, row.name, ...(display.linkedAgency ? [linkedAgencyLabel(row)] : []),
      ...(display.storeType ? [row.storeType ?? null] : []),
      ...(display.storeCounts ? TEAM_NETWORK_STORE_COLUMNS.map(column => row.storeCounts?.[column.key] ?? null) : []),
      ...columns.map(({ key, field }) => row.hierarchy?.[key]?.[field] ?? null)]);
    entry.height = 40;
    entry.eachCell({ includeEmpty: true }, cell => {
      cell.font = { name: "Aptos", size: 11, color: { argb: "FF29232B" } };
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "hair", color: { argb: "FFEDE5E8" } } };
      if (entry.number % 2) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAF7F8" } };
    });
    entry.getCell(1).numFmt = "@";
    if (display.linkedAgency) entry.getCell(3).numFmt = "@";
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: headers.length } };
  sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" };
  return workbook;
}

export async function downloadTeamNetworkExcel(input: TeamNetworkExportInput) {
  const workbook = await buildTeamNetworkWorkbook(input);
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = (input.data.preview2027 ? "Prévia 2027 - " : "") + teamNetworkFilename(input.data.kind, input.member.label);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
