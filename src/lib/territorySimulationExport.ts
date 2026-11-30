import type { SimulationData, SimulationResult } from './territorySimulation';
import { simulationMetricLabels, straightLineKm } from './territorySimulation.ts';

export async function buildTerritorySimulationWorkbook(input: SimulationData, result: SimulationResult) {
  const module = await import('exceljs');
  const ExcelJS = module.default ?? module;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Território de Atuação'; workbook.created = new Date();
  const name = (key: number) => input.managers.find(m => m.key === key)?.name ?? String(key);
  const sheet = (title: string, headers: string[], rows: (string | number | null)[][]) => {
    const page = workbook.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
    page.columns = headers.map(header => ({ header, width: Math.min(40, Math.max(18, header.length + 3)) }));
    page.addRows(rows);
    page.getRow(1).height = 30;
    page.getRow(1).eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCC092F' } }; cell.font = { color: { argb: 'FFFFFFFF' }, bold: true }; });
    page.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, page.rowCount), column: headers.length } };
    page.eachRow((row, index) => { if (index > 1) row.eachCell(cell => { if (typeof cell.value === 'number') cell.numFmt = '#,##0.00'; }); });
  };
  sheet('Resumo', ['Indicador', 'Atual', 'Simulado'], [
    ['Índice de equilíbrio', result.balanceBefore, result.balanceAfter], ['Distância média (km)', result.averageBefore, result.averageAfter],
    ['Distância máxima (km)', result.maximumBefore, result.maximumAfter], ['Agências movidas', 0, result.movedAgencies], ['Sedes alteradas', 0, result.movedSeats],
    ['Produção: média dos períodos', input.productionPeriods.join(', '), input.productionPeriods.join(', ')],
    ['Lojas consideradas', 'Somente Tradicional e Ilha ativas', 'Somente Tradicional e Ilha ativas'],
    ['Critérios', result.options.metrics.map(metric => simulationMetricLabels[metric]).join(', '), null],
    ['Prioridade de equilíbrio (%)', result.options.priority, null], ['Preservação da carteira (%)', result.options.preserve, null],
    ['Raio máximo (km)', result.radiusKm, null], ['Natureza', 'Estudo de redistribuição. A carteira real não foi alterada.', null],
    ...Object.entries(result.thresholds).map(([metric, threshold]) => [`P75 · ${simulationMetricLabels[metric as keyof typeof simulationMetricLabels]}`, Number.isFinite(threshold) ? threshold : null, null] as (string | number | null)[]),
    ...result.warnings.map(warning => ['Observação', warning, null] as (string | number | null)[]),
  ]);
  sheet('Gerentes', ['Gerente', 'Cenário', 'Agências', 'Lojas ativas', 'Crédito', 'Trx. negócios', 'Trx. contábeis', 'Boas: crédito', 'Boas: negócios', 'Boas: contábeis', 'Km médio', 'Km máximo', 'Lojas com coordenadas'],
    (['before', 'after'] as const).flatMap(scenario => result[scenario].map(row => [name(row.key), scenario === 'before' ? 'Atual' : 'Simulado', row.agencies, row.stores,
      row.credit, row.business, row.accounting, row.good.credit ?? null, row.good.business ?? null, row.good.accounting ?? null, row.averageKm, row.maximumKm, row.mappedStores])));
  const agencies = input.agencies.filter(a => result.assignments[a.id] != null);
  sheet('Movimentações', ['Agência', 'Nome', 'Gerente atual', 'Gerente simulado', 'Lojas ativas'], agencies.filter(a => result.assignments[a.id] !== a.owner)
    .map(a => [a.id, a.name, name(a.owner), name(result.assignments[a.id]), a.stores.length]));
  sheet('Sedes', ['Gerente', 'Agência sugerida', 'Longitude atual', 'Latitude atual', 'Longitude simulada', 'Latitude simulada'], result.after.map(row => {
    const current = input.managers.find(m => m.key === row.key)?.seat;
    return [name(row.key), result.seatAgencies[row.key] ?? 'Sede atual mantida', current?.[0] ?? null, current?.[1] ?? null, ...result.seats[row.key]];
  }));
  sheet('Lojas', ['Loja', 'Nome', 'Agência', 'Município', 'Gerente atual', 'Gerente simulado', 'Crédito médio', 'Negócios médios', 'Contábeis médias', 'Meses com registro', 'Distância atual (km)', 'Distância simulada (km)'],
    agencies.flatMap(a => a.stores.map(store => {
      const current = input.managers.find(m => m.key === a.owner)?.seat;
      const next = result.seats[result.assignments[a.id]];
      return [store.id, store.name, a.id, store.municipalityCode, name(a.owner), name(result.assignments[a.id]), store.credit, store.business,
        store.accounting, store.months, store.position && current ? straightLineKm(current, store.position) : null, store.position ? straightLineKm(next, store.position) : null];
    })));
  return workbook;
}

export async function downloadTerritorySimulation(input: SimulationData, result: SimulationResult) {
  const workbook = await buildTerritorySimulationWorkbook(input, result);
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url; link.download = `simulacao-territorio-${input.period}.xlsx`;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
