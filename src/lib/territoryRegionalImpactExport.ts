import type { SimulationData, SimulationResult } from './territorySimulation';
import { appendExecutiveWorksheets } from './territoryExecutiveExport.ts';
import { simulationMetricLabels } from './territorySimulation.ts';
import { buildRegionalImpact, impactIndicators, impactStatusLabels, regionalSeatDistance, regionalSeatDistanceMethod, type ImpactRegion } from './territoryRegionalImpact.ts';
import { simulationSeatRouteCandidates, withSeatRouteFallbacks } from './territorySeatRoutes.ts';

export async function buildRegionalImpactWorkbook(input: SimulationData, result: SimulationResult, routes: GeoJSON.FeatureCollection) {
  routes = withSeatRouteFallbacks(simulationSeatRouteCandidates(input, result), routes);
  const module = await import('exceljs'), ExcelJS = module.default ?? module, workbook = new ExcelJS.Workbook();
  workbook.creator = 'Análise de impacto regional'; workbook.created = new Date();
  const report = buildRegionalImpact(input, result), indicators = impactIndicators(report);
  const sheet = (name: string, headers: string[], rows: (string | number | null)[][]) => {
    const page = workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
    page.columns = headers.map(header => ({ header, width: Math.min(42, Math.max(18, header.length * .7)) })); page.addRows(rows);
    page.getRow(1).height = 42;
    page.getRow(1).eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCC092F' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    page.eachRow((row, index) => { if (index > 1) row.eachCell(cell => { cell.alignment = { vertical: 'middle', ...(typeof cell.value === 'number' ? { horizontal: 'center' } : {}) };
      if (typeof cell.value === 'number') cell.numFmt = '#,##0.0'; }); });
    page.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, page.rowCount), column: headers.length } };
    return page;
  };
  const comparison = (node: ImpactRegion) => indicators.flatMap(indicator => {
    const before = indicator.value(node.before), after = indicator.value(node.after);
    return [before, after, before == null || after == null ? null : after - before];
  });
  const notes = [
    'Indicadores das gerências e agências participantes; gerências fora da simulação e vínculos compartilhados não entram nos volumes.',
    'A média regional de distância é ponderada pelo número de lojas consideradas. Distâncias sede → lojas são em linha reta.',
    'Trocas de sede usam a distância de carro da Mapbox; quando indisponível, usam a distância em linha reta, identificada na situação da rota.',
    'Produção redistribuída não representa produção nova. Lojas boas usam o P75 original da simulação.',
    'O índice regional compara as gerências da região; índices não são somáveis. Gerências individuais não possuem índice comparativo.',
    'Um índice alto com apenas uma gerência não comprova capacidade de atendimento. O estudo não garante o ótimo global.',
    'Uma agência transferida entre regiões aparece na origem e no destino; o total geral conta cada transferência uma vez.',
    result.options.flexibleConsolidation ? 'Quantidade de lojas é referência de equilíbrio, sem limite obrigatório de capacidade. Raio em branco é orientativo.' : 'A verificação de capacidade inclui as lojas dos vínculos fixos, como no simulador; esses vínculos não entram nos volumes redistribuídos.',
  ];
  const overallRoads = regionalSeatDistance(report.overall, routes);
  sheet('Resumo', ['Indicador', 'Atual', 'Proposta', 'Variação'], [
    ['Competência', input.period, input.period, null], ['Gerências no escopo carregado', report.overall.universeCount, report.overall.universeAfter, -report.overall.absorbed],
    ['Gerências participantes', report.overall.before.managers, report.overall.after.managers, -report.overall.absorbed],
    ...indicators.filter(indicator => indicator.key !== 'managers').map(indicator => {
      const before = indicator.value(report.overall.before), after = indicator.value(report.overall.after);
      return [indicator.label, before, after, before == null || after == null ? null : after - before] as (string | number | null)[];
    }),
    ['Agências com mudança de responsável', 0, report.overall.movedAgencies, report.overall.movedAgencies],
    ['Sedes trocadas', 0, report.overall.seatKeys.length, report.overall.seatKeys.length],
    ['Distância entre sedes (km · carro ou linha reta)', null, overallRoads.km, null],
    ['Método das distâncias entre sedes', null, regionalSeatDistanceMethod(report.overall, routes), null],
    ['Rotas de sede calculadas / total', null, `${overallRoads.calculated} / ${overallRoads.total}`, null],
    ['Critérios da simulação', result.options.metrics.map(metric => simulationMetricLabels[metric]).join(', '), null, null],
    ['Produção: média dos períodos', input.productionPeriods.join(', '), null, null],
    ['Prioridade de equilíbrio (%)', result.options.priority, null, null], ['Preservar carteira (%)', result.options.preserve, null, null],
    ['Permitir mudar a sede', result.options.relocate ? 'Sim' : 'Não', null, null],
    ...(result.options.productiveProximity ? [
      ['Distância média ponderada pela produção (km)', result.productiveAverageBefore ?? null, result.productiveAverageAfter ?? null, result.productiveAverageBefore != null && result.productiveAverageAfter != null ? result.productiveAverageAfter - result.productiveAverageBefore : null],
      ['Peso da proximidade', 'Produtos normalizados com igual participação; 95% produção positiva e 5% peso uniforme. Sem produção positiva: pesos iguais', null, null],
    ] as (string | number | null)[][] : []),
    ['Transferências entre Gestões', null, (!result.options.reduceManagers || result.options.allowCrossGestao) ? 'Permitidas' : 'Dentro da mesma Gestão', null],
    ['Redução da equipe solicitada (%)', null, result.options.reductionPercent ?? null, null],
    ['Redução efetiva da equipe (%)', 0, 100 * result.removedManagerKeys.length / Math.max(1, result.before.length), null],
    ['Permitir redução de gerências', result.options.reduceManagers ? 'Sim' : 'Não', null, null],
    ['Tolerância acima da média de lojas (%)', result.options.reduceManagers && !result.options.flexibleConsolidation ? result.options.storeTolerancePercent ?? 20 : null, null, null],
    ['Desconsiderar coordenadas suspeitas nas distâncias', result.options.ignoreCoordinateOutliers ? 'Sim' : 'Não', null, null],
    ['Gerências protegidas da redução', (result.options.protectedManagerKeys ?? []).map(key => input.managers.find(row => row.key === key)?.name ?? String(key)).join(', ') || 'Nenhuma', null, null],
    ['Raio máximo (km)', result.radiusAdvisory ? 'Orientativo, sem limite obrigatório' : result.radiusKm, null, null], ['Mínimo de participantes solicitado', result.options.flexibleConsolidation ? 'Não aplicado' : result.options.minimumManagers ?? 'Automático', null, null],
    ['Máximo de participantes solicitado', result.options.maximumManagers ?? 'Não informado', null, null],
    ['Agências compartilhadas fora da redistribuição', report.excludedSharedAgencies, null, null],
    ['Coordenadas suspeitas na carteira atual', report.overall.flaggedCoordinates, null, null],
    ['Coordenadas fora das distâncias', report.overall.excludedCoordinates, null, null],
    ...notes.map(note => ['Nota de leitura', note, null, null]), ...result.warnings.map(note => ['Observação da simulação', note, null, null]),
  ]);
  const headers = ['Ger. Gestão', 'Ger. Comercial III', 'Ger. Comercial', 'Gerente comercial', 'Leitura dos indicadores',
    'Gerências no escopo atuais', 'Gerências no escopo propostas', 'Participação completa?', 'Hierarquia completa?',
    ...indicators.flatMap(indicator => [`${indicator.label} · atual`, `${indicator.label} · proposta`, `${indicator.label} · variação`]),
    'Agências recebidas de fora', 'Agências cedidas para fora', 'Agências com mudança de responsável', 'Gerências absorvidas', 'Sedes trocadas',
    'Gerências com distância média menor', 'Gerências com distância média maior', 'Carteiras acima do limite na proposta',
    'Distância entre sedes (km)', 'Distâncias de sede calculadas', 'Trocas de sede solicitadas', 'Método das distâncias', 'Pontos de leitura'];
  for (const [level, title] of [['area', 'Ger. Gestão'], ['coordination', 'Comercial III'], ['manager', 'Ger. Comercial']] as const) {
    const nodes = report.regions.filter(region => region.level === level);
    const page = sheet(title, headers, nodes.map(node => {
      const roads = regionalSeatDistance(node, routes);
      return [node.area, node.coordination || null, level === 'manager' ? node.name : null, node.person || null, impactStatusLabels[node.status],
        node.universeCount, node.universeAfter, node.partial ? 'Parcial' : 'Completa', node.hierarchyIncomplete ? 'Não' : 'Sim',
        ...comparison(node), node.received, node.ceded, node.movedAgencies, node.absorbed, node.seatKeys.length,
        node.improvedManagers, node.worsenedManagers, node.overCapacity, roads.km, roads.calculated, roads.total, roads.km == null ? null : regionalSeatDistanceMethod(node, routes), node.reasons.join('; ') || 'Sem variação relevante nos indicadores comparáveis'];
    }));
    for (let index = 1; index <= 4; index++) page.getColumn(index).width = 30;
    indicators.forEach((indicator, index) => { if (indicator.kind === 'count') for (const column of [10 + index * 3, 11 + index * 3, 12 + index * 3]) page.getColumn(column).eachCell((cell, row) => { if (row > 1) cell.numFmt = '#,##0'; }); });
  }
  const distanceByKey = new Map(routes.features.map(feature => [Number(feature.properties?.chave_supervisao), feature.properties?.distanceKm as number | undefined]));
  sheet('Sedes', ['Ger. Gestão', 'Ger. Comercial III', 'Ger. Comercial', 'Gerente comercial', 'Sede atual', 'Sede proposta', 'Distância da troca de sede (km)', 'Situação da rota'],
    report.overall.seatKeys.map(key => {
      const manager = input.managers.find(row => row.key === key)!, agency = input.agencies.find(row => row.id === result.seatAgencies[key]);
      const km = distanceByKey.get(key);
      return [manager.areaRegion || null, manager.coordinatorRegion || null, manager.name, manager.person,
        [manager.seatAgencyId, manager.seatAgencyName].filter(Boolean).join(' - ') || null,
        [result.seatAgencies[key], agency?.name].filter(Boolean).join(' - ') || null,
        typeof km === 'number' && Number.isFinite(km) && km >= 0 ? km : null, typeof km === 'number' && Number.isFinite(km) && km >= 0 ? `Calculada · ${regionalSeatDistanceMethod({ seatKeys: [key] }, routes)}` : 'Sem coordenadas válidas'];
    }));
  if (result.executiveProposal) workbook.getWorksheet('Resumo')!.addRow(['Organização da análise regional', 'Regiões da estrutura atual como referência', 'Novas carteiras nas abas executivas', null]);
  appendExecutiveWorksheets(workbook, input, result);
  return workbook;
}

export async function downloadRegionalImpact(input: SimulationData, result: SimulationResult, routes: GeoJSON.FeatureCollection) {
  const workbook = await buildRegionalImpactWorkbook(input, result, routes), buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url; link.download = `impacto-regional-${input.period}.xlsx`;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
