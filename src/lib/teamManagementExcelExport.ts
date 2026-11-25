import type { Worksheet, Workbook } from "exceljs";
import type {
  TeamEvent,
  TeamMember,
  TeamExportData,
} from "./teamManagementApi";
import { vacationSegments } from "./teamManagementModel.ts";

const RED = "FFCC092F",
  INK = "FF253041",
  GREY = "FF6B7280",
  LIGHT = "FFF4F5F7";
const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const ROLES: Record<number, string> = {
  3: "Ger. Comercial",
  4: "Ger. Comercial III",
  5: "Ger. Gestão",
};
const STATUSES = {
  ativo: "Ativo",
  ferias: "Férias",
  afastado: "Afastado",
  licenca: "Licença",
};
const COLORS = [
  "FFCC092F",
  "FF5366A4",
  "FF23744D",
  "FFA26C23",
  "FF7D5597",
  "FF007C91",
  "FFB65560",
  "FF56667B",
];
const fill = (color: string) => ({
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: color },
});
const excelDate = (date?: string | null) =>
  date ? new Date(`${date.slice(0, 10)}T00:00:00Z`) : "";
const shortDate = (date: string) =>
  date.slice(5, 10).split("-").reverse().join("/");
const superior = (member: TeamMember, level: number) =>
  member.superiors?.find((s) => s.level === level)?.name || "";
function title(
  sheet: Worksheet,
  text: string,
  subtitle: string,
  columns: number,
) {
  sheet.mergeCells(1, 1, 1, columns);
  sheet.getCell(1, 1).value = text;
  sheet.getCell(1, 1).font = {
    name: "Aptos",
    bold: true,
    size: 17,
    color: { argb: "FFFFFFFF" },
  };
  sheet.getCell(1, 1).fill = fill(RED);
  sheet.getRow(1).height = 36;
  sheet.mergeCells(2, 1, 2, columns);
  sheet.getCell(2, 1).value = subtitle;
  sheet.getCell(2, 1).font = { name: "Aptos", size: 10, color: { argb: GREY } };
  sheet.getRow(2).height = 28;
  sheet.properties.defaultRowHeight = 24;
}
function table(
  sheet: Worksheet,
  headers: string[],
  rows: Array<Array<string | number | Date>>,
  widths: number[],
) {
  sheet.getRow(5).values = headers;
  sheet.getRow(5).height = 36;
  sheet.getRow(5).eachCell((cell) => {
    cell.fill = fill(RED);
    cell.font = {
      name: "Aptos",
      bold: true,
      size: 11,
      color: { argb: "FFFFFFFF" },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
  });
  // Use genuine blank cells, rather than shared empty-string values.
  sheet.addRows(
    rows.map((row) => row.map((value) => (value === "" ? null : value))),
  );
  for (let row = 6; row <= sheet.rowCount; row++) {
    sheet.getRow(row).height = Math.min(
      409,
      Math.max(
        34,
        ...rows[row - 6].map((value, i) =>
          typeof value === "string"
            ? Math.ceil(value.length / Math.max(8, widths[i] * 0.9)) * 15 + 10
            : 34,
        ),
      ),
    );
    for (let column = 1; column <= headers.length; column++) {
      const cell = sheet.getCell(row, column);
      cell.font = { name: "Aptos", size: 11, color: { argb: INK } };
      cell.alignment = { vertical: "middle", wrapText: true };
      if (row % 2 === 0) cell.fill = fill("FFFAFAFC");
      if (cell.value instanceof Date) cell.numFmt = "dd/mm/yyyy";
    }
  }
  widths.forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });
  sheet.getColumn(2).numFmt = "@";
  sheet.getColumn(2).alignment = { horizontal: "left", vertical: "middle" };
  sheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: Math.max(5, sheet.rowCount), column: headers.length },
  };
}
export interface TeamExcelInput {
  data: TeamExportData;
  members: TeamMember[];
  events: TeamEvent[];
  year: number;
  includeHierarchy: boolean;
  context: string;
}
export async function createTeamWorkbook(
  input: TeamExcelInput,
): Promise<Workbook> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Gestão de Equipe";
  workbook.created = new Date(input.data.generatedAt);
  const { members, events, year, includeHierarchy } = input;
  const subtitle = `${input.context} · Referência: ${input.data.date.split("-").reverse().join("/")} · ${members.length} vínculos`;
  const calendar = workbook.addWorksheet("Calendário de férias", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false }],
    pageSetup: {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  title(calendar, `Calendário de férias ${year}`, subtitle, 33);
  calendar.mergeCells("A3:AG3");
  calendar.getCell("A3").value =
    "Blocos identificam a pessoa e o período. F = férias. Fins de semana em cinza.";
  calendar.mergeCells("A4:AG4");
  calendar.getCell("A4").value =
    "Sem previsão: bloco até 31/12 apenas para visualização; a data de término continua em aberto.";
  [3, 4].forEach((row) => {
    calendar.getRow(row).height = 23;
    calendar.getCell(row, 1).font = {
      name: "Aptos",
      size: 10,
      color: { argb: GREY },
    };
  });
  calendar.getColumn(1).width = 32;
  calendar.getColumn(2).width = 32;
  for (let day = 1; day <= 31; day++) calendar.getColumn(day + 2).width = 5.7;
  const segments = vacationSegments(events, year);
  const people = [
    ...new Map(members.map((m) => [m.employeeId, m])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const color = new Map(
    people.map((person, i) => [person.employeeId, COLORS[i % COLORS.length]]),
  );
  let row = 6;
  for (let month = 1; month <= 12; month++) {
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthStart = `${year}-${String(month).padStart(2, "0")}-01`,
      monthEnd = `${year}-${String(month).padStart(2, "0")}-${days}`;
    if (month > 1) calendar.getRow(row).addPageBreak();
    calendar.mergeCells(row, 1, row, 33);
    calendar.getCell(row, 1).value = `${MONTHS[month - 1]} ${year}`;
    calendar.getCell(row, 1).font = {
      name: "Aptos",
      bold: true,
      size: 13,
      color: { argb: "FFFFFFFF" },
    };
    calendar.getCell(row, 1).fill = fill("FF900F15");
    calendar.getRow(row++).height = 28;
    const header = calendar.getRow(row++);
    header.height = 34;
    header.getCell(1).value = "Funcionário";
    header.getCell(2).value = "Região";
    for (let day = 1; day <= days; day++) {
      const weekday = new Intl.DateTimeFormat("pt-BR", {
        weekday: "short",
        timeZone: "UTC",
      })
        .format(new Date(Date.UTC(year, month - 1, day)))
        .replace(".", "");
      header.getCell(day + 2).value =
        `${String(day).padStart(2, "0")}\n${weekday}`;
    }
    header.eachCell((cell) => {
      cell.fill = fill(LIGHT);
      cell.font = { name: "Aptos", bold: true, size: 10, color: { argb: INK } };
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };
    });
    const monthSegments = segments.filter(
      (s) => s.start <= monthEnd && s.end >= monthStart,
    );
    const inMonth = people.filter((person) =>
      monthSegments.some((s) => s.employeeId === person.employeeId),
    );
    if (!inMonth.length) {
      calendar.mergeCells(row, 1, row, 33);
      calendar.getCell(row, 1).value = "Sem férias registradas neste mês";
      calendar.getCell(row, 1).font = {
        name: "Aptos",
        italic: true,
        size: 11,
        color: { argb: GREY },
      };
      row++;
    }
    for (const person of inMonth) {
      calendar.getRow(row).height = 34;
      calendar.getCell(row, 1).value = person.name;
      calendar.getCell(row, 2).value = person.label;
      for (let col = 1; col <= 33; col++) {
        const cell = calendar.getCell(row, col);
        cell.font = { name: "Aptos", size: 11, color: { argb: INK } };
        cell.alignment = { vertical: "middle", wrapText: true };
        if (col > 2) {
          const weekday = new Date(
            Date.UTC(year, month - 1, col - 2),
          ).getUTCDay();
          if (col - 2 > days || weekday === 0 || weekday === 6)
            cell.fill = fill(LIGHT);
        }
      }
      for (const segment of monthSegments.filter(
        (s) => s.employeeId === person.employeeId,
      )) {
        const from = Math.max(
          1,
          Number(
            (segment.start < monthStart ? monthStart : segment.start).slice(
              8,
              10,
            ),
          ),
        );
        const to = Math.min(
          days,
          Number(
            (segment.end > monthEnd ? monthEnd : segment.end).slice(8, 10),
          ),
        );
        if (to > from) calendar.mergeCells(row, from + 2, row, to + 2);
        const cell = calendar.getCell(row, from + 2);
        cell.value =
          to - from >= 3
            ? `${person.name}${segment.indefinite ? " · sem previsão" : ""}`
            : "F";
        cell.fill = fill(color.get(person.employeeId)!);
        cell.font = {
          name: "Aptos",
          bold: true,
          size: 10,
          color: { argb: "FFFFFFFF" },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: "center",
          wrapText: true,
        };
      }
      row++;
    }
    row += 2;
  }
  calendar.pageSetup.printArea = `A1:AG${row - 1}`;
  const team = workbook.addWorksheet("Equipe", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false }],
  });
  const headers = [
    "Funcionário",
    "Funcional",
    "Cargo",
    "Região",
    ...(includeHierarchy
      ? ["Ger. Gestão superior", "Ger. Comercial III superior"]
      : []),
    "Situação",
    "Início",
    "Fim",
    "Retorno previsto",
    "Período indeterminado",
    "Vínculo",
    "Observação",
  ];
  title(team, "Gestão de equipe", subtitle, headers.length);
  table(
    team,
    headers,
    members.map((m) => [
      m.name,
      String(m.employeeId),
      ROLES[m.level],
      m.label,
      ...(includeHierarchy ? [superior(m, 5), superior(m, 4)] : []),
      STATUSES[m.situation.status],
      excelDate(m.situation.start),
      excelDate(m.situation.end),
      excelDate(m.situation.returnDate),
      m.situation.status !== "ativo" && !m.situation.end ? "Sim" : "Não",
      m.endedAt ? "Encerrado" : "Atual",
      m.situation.notes || "",
    ]),
    [
      32,
      16,
      24,
      32,
      ...(includeHierarchy ? [30, 30] : []),
      18,
      16,
      16,
      18,
      23,
      16,
      52,
    ],
  );
  const history = workbook.addWorksheet("Registros", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false }],
  });
  const names = new Map(members.map((m) => [m.employeeId, m.name]));
  const historyHeaders = [
    "Funcionário",
    "Funcional",
    "Situação",
    "Início",
    "Fim",
    "Retorno previsto",
    "Período indeterminado",
    "Registro",
    "Autor",
    "Data do registro (UTC)",
    "Observação",
    "Cancelado por",
    "Data do cancelamento (UTC)",
    "Motivo do cancelamento",
  ];
  title(history, "Registros de situação", subtitle, historyHeaders.length);
  table(
    history,
    historyHeaders,
    events.map((e) => [
      names.get(e.employeeId) || String(e.employeeId),
      String(e.employeeId),
      STATUSES[e.status],
      excelDate(e.start),
      excelDate(e.end),
      excelDate(e.returnDate),
      e.status !== "ativo" && !e.end ? "Sim" : "Não",
      e.cancelledAt
        ? "Cancelado"
        : e.start > input.data.date
          ? "Programado"
          : "Registrado",
      e.authorName,
      new Date(e.recordedAt),
      e.notes,
      e.cancelledBy || "",
      e.cancelledAt ? new Date(e.cancelledAt) : "",
      e.cancellationReason || "",
    ]),
    [32, 16, 18, 16, 16, 18, 23, 18, 30, 20, 52, 30, 20, 52],
  );
  [10, 13].forEach((column) => {
    history.getColumn(column).numFmt = "dd/mm/yyyy hh:mm";
  });
  return workbook;
}
export async function exportTeamToExcel(
  input: TeamExcelInput,
): Promise<string> {
  const workbook = await createTeamWorkbook(input);
  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `gestao-equipe_${input.year}_${input.data.date}.xlsx`;
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
