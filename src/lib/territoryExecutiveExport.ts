import type { Workbook } from 'exceljs';
import type { SimulationData, SimulationResult } from './territorySimulation';
import { executiveLevelLabels, executiveGroupFor, executiveTotals, originalExecutiveIdentity } from './territoryExecutivePortfolios.ts';
import { executiveStateDistribution } from './territoryExecutiveStates.ts';

/** A compact snapshot of the generated organization; no rerun, store export or driving-route requests. */
export async function buildExecutiveDistributionWorkbook(input: SimulationData, result: SimulationResult) {
  const proposal = result.executiveProposal;
  if (!proposal) throw new Error('Gere as carteiras antes de exportar a distribuição.');
  const module = await import('exceljs'), ExcelJS = module.default ?? module;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Território de Atuação'; workbook.created = new Date();
  const active = new Set(result.activeManagerKeys), rows = result.after.filter(row => active.has(row.key));
  const totals = executiveTotals(rows), originalGroups = new Map<string, typeof rows>();
  for (const row of rows) {
    const id = originalExecutiveIdentity(input, row.key, proposal.options.level).id;
    const group = originalGroups.get(id) ?? []; group.push(row); originalGroups.set(id, group);
  }
  const originalTotals = [...originalGroups.values()].map(executiveTotals), proposedTotals = proposal.groups.map(group => group.totals);
  const states = executiveStateDistribution(input, result);
  const summary = workbook.addWorksheet('Resumo', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
  summary.columns = [{ header: 'Indicador', width: 46 }, { header: 'Estrutura atual no cenário simulado', width: 48 }, { header: 'Novas carteiras', width: 48 }];
  const summaryRows: (string | number | null)[][] = [
    ['Competência analisada', input.period, input.period],
    ['Produção · média dos períodos', input.productionPeriods.join(', '), input.productionPeriods.join(', ')],
    ['Gerentes comerciais distribuídos', totals.managers, totals.managers],
    ['Agências da proposta', totals.agencies, totals.agencies],
    ['Lojas ativas da proposta', totals.stores, totals.stores],
    ['Estados das sedes propostas', states.afterStateCount, states.afterStateCount],
    ['Crédito médio mensal (R$)', input.productionAvailable ? totals.credit : null, input.productionAvailable ? totals.credit : null],
    ['Trx. negócios · média mensal', input.productionAvailable ? totals.business : null, input.productionAvailable ? totals.business : null],
    ['Trx. contábeis · média mensal', input.productionAvailable ? totals.accounting : null, input.productionAvailable ? totals.accounting : null],
    ['Ativos no ponto de equilíbrio · média mensal', input.productionAvailable ? totals.breakEven : null, input.productionAvailable ? totals.breakEven : null],
    ['Gerentes por carteira · média', totals.managers / originalTotals.length, totals.managers / proposedTotals.length],
    ['Lojas por carteira · média', totals.stores / originalTotals.length, totals.stores / proposedTotals.length],
    ['Gerentes na menor carteira', Math.min(...originalTotals.map(group => group.managers)), Math.min(...proposedTotals.map(group => group.managers))],
    ['Gerentes na maior carteira', Math.max(...originalTotals.map(group => group.managers)), Math.max(...proposedTotals.map(group => group.managers))],
    ['Lojas na menor carteira', Math.min(...originalTotals.map(group => group.stores)), Math.min(...proposedTotals.map(group => group.stores))],
    ['Lojas na maior carteira', Math.max(...originalTotals.map(group => group.stores)), Math.max(...proposedTotals.map(group => group.stores))],
    ['Lojas consideradas', 'Tradicional e Ilha ativas', 'Tradicional e Ilha ativas'],
  ];
  summary.addRows(summaryRows);
  appendExecutiveWorksheets(workbook, input, result);
  summary.eachRow((row, index) => {
    row.height = index === 1 ? 36 : 32;
    row.eachCell(cell => {
      cell.alignment = { horizontal: index === 1 || typeof cell.value === 'number' ? 'center' : 'left', vertical: 'middle', wrapText: true };
      if (index === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCC092F' } }; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      } else if (typeof cell.value === 'number') {
        const label = String(row.getCell(1).value);
        cell.numFmt = label === 'Crédito médio mensal (R$)' ? '"R$" #,##0.00' : /média|Equilíbrio|distância|limite automático/i.test(label) ? '#,##0.00' : '#,##0';
      } else if (String(cell.value ?? '').length > 80) row.height = Math.max(row.height, 60);
    });
  });
  return workbook;
}

export async function downloadExecutiveDistribution(input: SimulationData, result: SimulationResult) {
  const workbook = await buildExecutiveDistributionWorkbook(input, result), buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url;
  link.download = `distribuicao-carteiras-${result.executiveProposal!.options.level === 'area' ? 'gestao' : 'comercial-iii'}-${input.period}.xlsx`;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Original and new organization remain separate: this is a flat study of the selected executive level. */
export function proposedExecutiveIdentity(input: SimulationData, result: SimulationResult, key: number) {
  const manager = input.managers.find(row => row.key === key), proposal = result.executiveProposal, group = executiveGroupFor(result, key);
  if (!proposal) return [manager?.areaRegion || null, manager?.coordinatorRegion || null, manager?.name || String(key), manager?.person || null];
  return [proposal.options.level === 'area' ? group?.name ?? null : 'Não redesenhado neste estudo',
    proposal.options.level === 'coordination' ? group?.name ?? null : 'Não redesenhado neste estudo', manager?.name || String(key), manager?.person || null];
}

export function appendExecutiveWorksheets(workbook: Workbook, input: SimulationData, result: SimulationResult) {
  const proposal = result.executiveProposal; if (!proposal) return;
  const sheet = (name: string, headers: string[], rows: (string | number | null)[][]) => {
    const page = workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
    page.columns = headers.map(header => ({ header, width: Math.min(45, Math.max(18, header.length * .8)) })); page.addRows(rows);
    page.getRow(1).height = 44; page.getRow(1).eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCC092F' } }; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
    page.eachRow((row, index) => { if (index > 1) row.eachCell((cell, column) => { cell.alignment = { vertical: 'middle', ...(typeof cell.value === 'number' ? { horizontal: 'center' } : {}) }; if (typeof cell.value === 'number') cell.numFmt = /^(Gerentes|Agências|Lojas|Sedes sem|Carteiras executivas)/.test(headers[column - 1]) ? '#,##0' : '#,##0.00'; }); });
    page.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, page.rowCount), column: headers.length } };
    return page;
  };
  const summary = workbook.getWorksheet('Resumo')!;
  summary.addRows([
    ['Organização executiva · nível', executiveLevelLabels[proposal.options.level], executiveLevelLabels[proposal.options.level]],
    ['Carteiras executivas', proposal.originalGroupCount, proposal.groups.length],
    ['Equilíbrio entre carteiras executivas', proposal.balanceBefore, proposal.balanceAfter],
    ['Base do comparativo organizacional', 'Gerentes e produção da proposta, agrupados pela estrutura atual', 'Mesmos gerentes e produção da proposta, agrupados nas novas carteiras'],
    ['Unidade da organização executiva', 'Gerente comercial completo', 'Agências, lojas, produção e sedes da simulação preservadas'],
    ['Regra geográfica executiva', 'Referência atual', 'Vizinhança entre sedes e UFs; estados inteiros quando a carga permite, divisão geográfica dos maiores'],
    ['Gerentes por carteira · mínimo da busca', null, proposal.minimumManagers],
    ['Gerentes por carteira · máximo da busca', null, proposal.maximumManagers],
    ['Equilíbrio automático executivo', null, 'Equipe e lojas, além dos produtos selecionados; grandes separações evitadas sem isolar equipes pequenas'],
    ['Máxima distância executiva entre sedes (km)', null, proposal.options.maximumSpanKm ?? 'Sem teto obrigatório'],
    ['Limite automático de separação de núcleos (km)', null, proposal.separationThresholdKm],
    ['Núcleos geográficos detectados', null, proposal.naturalClusters],
    ['Nível não selecionado', 'Estrutura original preservada como referência', 'Não redesenhado; não representa uma nova hierarquia completa ou nomeação de pessoas'],
    ...proposal.warnings.map(warning => ['Observação executiva', warning, null]),
  ]);
  summary.eachRow((row, index) => { if (index > 1) row.eachCell(cell => { if (typeof cell.value === 'number') { cell.alignment = { horizontal: 'center', vertical: 'middle' }; if (!cell.numFmt) cell.numFmt = '#,##0.00'; } }); });
  summary.autoFilter = { from: { row: 1, column: 1 }, to: { row: summary.rowCount, column: summary.columnCount } };
  sheet('Carteiras executivas', ['Nível', 'Carteira proposta', 'Gerentes comerciais', 'Agências da proposta', 'Lojas da proposta', 'Crédito médio mensal', 'Trx. negócios médias',
    'Trx. contábeis médias', 'Ativos no ponto de equilíbrio', 'Lojas boas · crédito', 'Lojas boas · negócios', 'UFs das sedes', 'Sedes sem UF',
    'Maior distância entre sedes (km · linha reta)', 'Distância média à referência (km · linha reta)', 'Gerência de referência geográfica', 'Sedes sem coordenadas', 'Origem dos gerentes', 'Alertas'],
  proposal.groups.map(group => [executiveLevelLabels[proposal.options.level], group.name, group.totals.managers, group.totals.agencies, group.totals.stores,
    input.productionAvailable ? group.totals.credit : null, input.productionAvailable ? group.totals.business : null, input.productionAvailable ? group.totals.accounting : null,
    input.productionAvailable ? group.totals.breakEven : null, input.productionAvailable ? group.totals.good.credit ?? null : null, input.productionAvailable ? group.totals.good.business ?? null : null,
    group.states.join(', '), group.unknownStates, group.spanKm, group.meanSeatDistanceKm, input.managers.find(row => row.key === group.referenceKey)?.name ?? null,
    group.unknownSeats, group.originNames.join(' | '), group.warnings.join(' | ')]));
  const seatRows = new Map(executiveStateDistribution(input, result).seats.members.map(row => [row.key, row]));
  const before = new Map(result.before.map(row => [row.key, row]));
  sheet('Gerentes por carteira', ['Ger. Gestão atual', 'Ger. Comercial III atual', 'Ger. Comercial', 'Gerente comercial', 'Nível do novo desenho', 'Carteira executiva proposta',
    'UF sede atual', 'UF sede proposta', 'Agências atuais', 'Agências simuladas', 'Lojas atuais', 'Lojas simuladas', 'Crédito simulado', 'Trx. negócios simuladas', 'Trx. contábeis simuladas'],
  result.after.filter(row => result.activeManagerKeys.includes(row.key)).map(row => {
    const manager = input.managers.find(manager => manager.key === row.key)!;
    return [manager.areaRegion ?? null, manager.coordinatorRegion ?? null, manager.name, manager.person, executiveLevelLabels[proposal.options.level], executiveGroupFor(result, row.key)?.name ?? null,
      seatRows.get(row.key)?.currentUf ?? null, seatRows.get(row.key)?.proposedUf ?? null, before.get(row.key)?.agencies ?? null, row.agencies, before.get(row.key)?.stores ?? null, row.stores,
      input.productionAvailable ? row.credit : null, input.productionAvailable ? row.business : null, input.productionAvailable ? row.accounting : null];
  }));
  for (const basis of ['seat', 'operation'] as const) {
    const data = executiveStateDistribution(input, result, basis);
    const page = sheet(basis === 'seat' ? 'Estados - sedes' : 'Estados - operação', ['UF', 'Estado', 'Gerentes atuais', 'Gerentes propostos', 'Agências atuais', 'Agências propostas', 'Lojas atuais', 'Lojas propostas',
      'Carteiras executivas atuais', 'Carteiras executivas propostas', 'Leitura do recorte'], data.rows.map(row => [row.uf, row.name, row.before.managers, row.after.managers,
      row.before.agencies, row.after.agencies, row.before.stores, row.after.stores, row.before.executiveGroups, row.after.executiveGroups,
      basis === 'seat' ? 'Carteiras por UF da sede do gerente; não é a localização física das unidades' : 'Agências: UF cadastrada. Lojas: UF do código de município. Um gerente ou carteira pode atender vários estados; não somar esses headcounts entre UFs']));
    for (let column = 3; column <= 10; column++) page.getColumn(column).eachCell((cell, row) => { if (row > 1) cell.numFmt = '#,##0'; });
  }
}
