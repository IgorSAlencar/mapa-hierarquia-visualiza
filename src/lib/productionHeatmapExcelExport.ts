import type {
  ProductionHeatmapExportRow,
  ProductionHeatmapExportStatus,
  ProductionHeatmapStoresExportData,
} from '@/lib/mapDataApi';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function formatProductionExportPeriod(period: number): string {
  const year = Math.trunc(period / 100);
  const month = period % 100;
  if (!Number.isInteger(period) || month < 1 || month > 12) return String(period);
  return `${MONTHS[month - 1]}'${String(year).slice(-2)}`;
}

export function productionExportStatusLabel(
  status: ProductionHeatmapExportStatus,
  periods: readonly number[]
): string {
  const [m0, m1, , m3] = periods.map(formatProductionExportPeriod);
  if (status === 'produziu') return `Com produção em ${m0}`;
  if (status === 'producao_anterior') {
    return `Sem produção em ${m0}; produziu entre ${m1} e ${m3}`;
  }
  return `Sem produção de ${m0} a ${m3}`;
}

function nullableText(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

function excelDate(value: string | null): Date | string {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed;
}

export interface ProductionExcelModel {
  title: string;
  subtitle: string;
  periodLabels: [string, string, string, string];
  headers: string[];
  rows: Array<Array<string | number | boolean | Date>>;
}

export function buildProductionHeatmapExcelModel(
  data: ProductionHeatmapStoresExportData
): ProductionExcelModel {
  const periodLabels = data.periods.map(formatProductionExportPeriod) as [
    string,
    string,
    string,
    string,
  ];
  const scopeName = data.scope === 'municipality'
    ? `${data.municipalityName || data.municipalityCode} - ${data.uf}`
    : data.uf;
  const headers = [
    'Ranking',
    'Status da produção',
    'Chave da loja',
    'Loja',
    'Código da agência',
    'Agência',
    'Código do município',
    'Município',
    'UF',
    'Tipo de posto',
    'Segmento',
    'Órgão pagador',
    'Status do tablet',
    'Data de bloqueio',
    'Motivo do bloqueio',
    'Última transação',
    'Longitude',
    'Latitude',
    'Chave GA',
    'Gerência de área',
    'Gerente de área',
    'Nome de guerra - GA',
    'Chave coordenação',
    'Coordenação',
    'Coordenador',
    'Nome de guerra - coordenação',
    'Chave supervisão',
    'Supervisão',
    'Supervisor',
    'Nome de guerra - supervisão',
    ...periodLabels.map((label) => `Produção ${label}`),
  ];

  return {
    title: `Mapa de produção - ${data.metric.label}`,
    subtitle: `${scopeName} | indicador ${data.metric.id} | ${periodLabels[0]} a ${periodLabels[3]}`,
    periodLabels,
    headers,
    rows: data.stores.map((store) => productionExcelRow(store, data.periods)),
  };
}

function productionExcelRow(
  store: ProductionHeatmapExportRow,
  periods: ProductionHeatmapStoresExportData['periods']
): Array<string | number | boolean | Date> {
  return [
    store.rank,
    productionExportStatusLabel(store.status, periods),
    nullableText(store.chaveLoja),
    store.nome,
    nullableText(store.codAg),
    nullableText(store.nomeAg),
    nullableText(store.municipalityCode),
    nullableText(store.municipalityName),
    store.uf,
    nullableText(store.tipoPosto),
    nullableText(store.segmento),
    store.orgaoPagador ? 'Sim' : 'Não',
    nullableText(store.statusTablet),
    nullableText(store.dataBloqueio),
    nullableText(store.motivoBloqueio),
    excelDate(store.dataUltimaTransacao),
    store.longitude ?? '',
    store.latitude ?? '',
    nullableText(store.chaveGerenciaArea),
    nullableText(store.descGerenciaArea),
    nullableText(store.gerenteArea),
    nullableText(store.gerenteAreaGuerra),
    nullableText(store.chaveCoordenacao),
    nullableText(store.descCoordenacao),
    nullableText(store.coordenador),
    nullableText(store.coordenadorGuerra),
    nullableText(store.chaveSupervisao),
    nullableText(store.descSupervisao),
    nullableText(store.supervisor),
    nullableText(store.supervisorGuerra),
    store.valueM0,
    store.valueM1,
    store.valueM2,
    store.valueM3,
  ];
}

export function productionHeatmapExcelFilename(data: ProductionHeatmapStoresExportData): string {
  const scope = data.scope === 'municipality'
    ? data.municipalityName || data.municipalityCode || data.uf
    : data.uf;
  const safe = `${data.metric.id}_${scope}_${data.period}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `mapa-producao-lojas_${safe || data.period}.xlsx`;
}

export async function exportProductionHeatmapStoresToExcel(
  data: ProductionHeatmapStoresExportData
): Promise<string> {
  const ExcelJSImport = await import('exceljs');
  const ExcelJS = ExcelJSImport.default;
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Lojas', {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 5 }],
    properties: { defaultRowHeight: 18 },
  });
  const model = buildProductionHeatmapExcelModel(data);
  const lastColumn = model.headers.length;

  workbook.creator = 'Mapa de Produção';
  workbook.created = new Date(data.generatedAt);
  workbook.modified = new Date();

  worksheet.mergeCells(1, 1, 1, lastColumn);
  worksheet.getCell(1, 1).value = model.title;
  worksheet.getCell(1, 1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 16 };
  worksheet.getCell(1, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } };
  worksheet.getCell(1, 1).alignment = { vertical: 'middle', horizontal: 'left' };
  worksheet.getRow(1).height = 30;

  worksheet.mergeCells(2, 1, 2, lastColumn);
  worksheet.getCell(2, 1).value = model.subtitle;
  worksheet.getCell(2, 1).font = { bold: true, color: { argb: 'FF334155' }, size: 10 };
  worksheet.getCell(2, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCFBF1' } };

  worksheet.mergeCells(3, 1, 3, lastColumn);
  worksheet.getCell(3, 1).value = `Gerado em ${new Date(data.generatedAt).toLocaleString('pt-BR')} | ${data.stores.length.toLocaleString('pt-BR')} lojas`;
  worksheet.getCell(3, 1).font = { italic: true, color: { argb: 'FF475569' }, size: 9 };

  const headerRowNumber = 5;
  const headerRow = worksheet.getRow(headerRowNumber);
  headerRow.values = model.headers;
  headerRow.height = 34;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF134E4A' } } };
  });

  worksheet.addRows(model.rows);
  worksheet.autoFilter = { from: { row: headerRowNumber, column: 1 }, to: { row: headerRowNumber, column: lastColumn } };

  const widths = [10, 37, 16, 30, 17, 28, 20, 24, 8, 18, 20, 15, 18, 17, 28, 18, 13, 13,
    14, 24, 24, 20, 18, 24, 24, 25, 18, 24, 24, 24, 18, 18, 18, 18];
  widths.forEach((width, index) => { worksheet.getColumn(index + 1).width = width; });

  const valueFormat = data.metric.unit === 'currency' ? '"R$" #,##0.00' : '#,##0';
  const lastRow = worksheet.rowCount;
  for (let rowNumber = headerRowNumber + 1; rowNumber <= lastRow; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    row.height = 32;
    row.alignment = { vertical: 'middle' };
    row.getCell(3).numFmt = '@';
    row.getCell(5).numFmt = '@';
    row.getCell(7).numFmt = '@';
    row.getCell(16).numFmt = 'dd/mm/yyyy';
    [31, 32, 33, 34].forEach((column) => {
      row.getCell(column).numFmt = valueFormat;
      row.getCell(column).alignment = { vertical: 'middle', horizontal: 'right' };
    });
    const status = data.stores[rowNumber - headerRowNumber - 1]?.status;
    const color = status === 'produziu' ? 'FFDCFCE7' : status === 'producao_anterior' ? 'FFFEF3C7' : 'FFFEE2E2';
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    row.getCell(2).font = { bold: true, color: { argb: 'FF334155' } };
    row.getCell(2).alignment = { vertical: 'middle', wrapText: true };
  }

  [31, 32, 33, 34].forEach((column, offset) => {
    worksheet.getCell(headerRowNumber, column).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: offset === 0 ? 'FF0F766E' : 'FF0369A1' },
    };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = productionHeatmapExcelFilename(data);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return filename;
}
