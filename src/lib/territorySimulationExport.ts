import type { ManagerSimulationStats, SimulationData, SimulationResult } from './territorySimulation';
import { simulationMetricLabels, straightLineKm } from './territorySimulation.ts';
import { simulationDistanceAudit } from './territorySimulationCoordinates.ts';
import { ACCOUNTING_BREAK_EVEN_TARGET, BUSINESS_BREAK_EVEN_TARGET } from '../../shared/storeBreakEven.js';
import { loadTerritorySeatRoutes, simulationSeatRouteCandidates, withSeatRouteFallbacks } from './territorySeatRoutes.ts';
import { simulationStateDistribution } from './territorySimulationStates.ts';
import { appendExecutiveWorksheets, proposedExecutiveIdentity } from './territoryExecutiveExport.ts';
import { goodStoreMetrics } from './territorySimulationManagement.ts';
import { simulationStoreBalanceRows } from './territorySimulationSummary.ts';

export async function buildTerritorySimulationWorkbook(input: SimulationData, result: SimulationResult, seatRoutes?: GeoJSON.FeatureCollection) {
  seatRoutes = withSeatRouteFallbacks(simulationSeatRouteCandidates(input, result), seatRoutes);
  const module = await import('exceljs');
  const ExcelJS = module.default ?? module;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Território de Atuação'; workbook.created = new Date();
  const name = (key: number) => input.managers.find(m => m.key === key)?.name ?? String(key);
  const identityHeaders = ['Ger. Gestão', 'Ger. Comercial III', 'Ger. Comercial', 'Gerente comercial'];
  const identity = (key: number) => {
    const manager = input.managers.find(row => row.key === key);
    return [manager?.areaRegion || null, manager?.coordinatorRegion || null, name(key), manager?.person || null];
  };
  const pairedIdentityHeaders = [
    'Ger. Gestão atual', 'Ger. Comercial III atual', 'Ger. Comercial atual', 'Gerente comercial atual',
    'Ger. Gestão simulado', 'Ger. Comercial III simulado', 'Ger. Comercial simulado', 'Gerente comercial simulado',
  ];
  const sheet = (title: string, headers: string[], rows: (string | number | null)[][]) => {
    const page = workbook.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
    page.columns = headers.map(header => ({ header, width: Math.min(40, Math.max(18, header.length + 3)) }));
    page.addRows(rows);
    page.getRow(1).height = 30;
    page.getRow(1).eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCC092F' } }; cell.font = { color: { argb: 'FFFFFFFF' }, bold: true }; cell.alignment = { horizontal: 'center', vertical: 'middle' }; });
    page.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, page.rowCount), column: headers.length } };
    page.eachRow((row, index) => { if (index > 1) row.eachCell(cell => { if (typeof cell.value === 'number') { cell.numFmt = '#,##0.00'; cell.alignment = { horizontal: 'center', vertical: 'middle' }; } }); });
  };
  const stateDistribution = simulationStateDistribution(input, result);
  sheet('Resumo', ['Indicador', 'Atual', 'Simulado'], [
    ['Índice de equilíbrio', result.balanceBefore, result.balanceAfter],
    ['Escopo do índice', 'Comparação entre carteiras dos gerentes', 'Comparação entre carteiras dos gerentes; sem índice individual por loja'],
    ['Gerentes participantes', result.before.length, result.activeManagerKeys.length],
    ['Estados com sede', stateDistribution.beforeCount, stateDistribution.afterCount],
    ['Gerentes com mudança de estado da sede', 0, stateDistribution.moved],
    ['Sedes sem UF identificada', stateDistribution.unknownBefore, stateDistribution.unknownAfter],
    ['Agências participantes', result.before.reduce((sum, row) => sum + row.agencies, 0), result.after.reduce((sum, row) => sum + row.agencies, 0)],
    ['Lojas ativas participantes', result.before.reduce((sum, row) => sum + row.stores, 0), result.after.reduce((sum, row) => sum + row.stores, 0)],
    ...simulationStoreBalanceRows(result).map(row => [row.label, row.before, row.after] as (string | number | null)[]),
    ...(result.storeBalance ? [
      ['Equilíbrio automático de lojas', 'Faixa orientativa de 80% a 120% da média global dos participantes; agências compartilhadas excluídas', 'Preferência suave; produção e proximidade preservadas; não bloqueia a proposta'],
      ['Tolerância orientativa de lojas (%)', result.storeBalance.tolerancePercent, result.storeBalance.tolerancePercent],
      ['Coeficiente da penalização suave de lojas', result.storeBalance.penaltyWeight, result.storeBalance.penaltyWeight],
    ] as (string | number | null)[][] : []),
    ['Distância média (km)', result.averageBefore, result.averageAfter],
    ['Distância máxima (km)', result.maximumBefore, result.maximumAfter], ['Agências movidas', 0, result.movedAgencies], ['Sedes alteradas', 0, result.movedSeats],
    ['Produção: média dos períodos', input.productionPeriods.join(', '), input.productionPeriods.join(', ')],
    ['Lojas consideradas', 'Somente Tradicional e Ilha ativas', 'Somente Tradicional e Ilha ativas'],
    ['Critérios', result.options.metrics.map(metric => simulationMetricLabels[metric]).join(', '), null],
    ['Prioridade de equilíbrio (%)', result.options.priority, null], ['Preservação da carteira (%)', result.options.preserve, null],
    ['Permitir mudar a sede', 'Sede cadastrada', result.options.relocate ? 'Sim' : 'Não'],
    ['Distância máxima da troca de sede (km · linha reta)', null, result.options.relocate ? result.options.maximumSeatMoveKm ?? 'Sem limite adicional' : 'Mudança de sede desabilitada'],
    ['Raio máximo (km)', result.radiusAdvisory ? 'Orientativo, sem limite obrigatório' : result.radiusKm, null], ['Natureza', 'Estudo de redistribuição. A carteira real não foi alterada.', null],
    ...(result.options.productiveProximity ? [
      ['Distância média ponderada pela produção (km)', result.productiveAverageBefore ?? null, result.productiveAverageAfter ?? null],
      ['Peso da proximidade', 'Produtos normalizados com igual participação; 95% produção positiva e 5% peso uniforme. Sem produção positiva: pesos iguais', null],
    ] as (string | number | null)[][] : []),
    ['Transferências entre Gestões', null, (!result.options.reduceManagers || result.options.allowCrossGestao) ? 'Permitidas' : 'Dentro da mesma Gestão'],
    ['Redução da equipe solicitada (%)', null, result.options.reductionPercent ?? null],
    ['Redução efetiva da equipe (%)', 0, 100 * result.removedManagerKeys.length / Math.max(1, result.before.length)],
    ['Permitir redução de gerências', 'Não', result.options.reduceManagers ? 'Sim' : 'Não'],
    ['Mínimo de gerências solicitado (participantes)', null, result.options.reduceManagers && !result.options.flexibleConsolidation ? result.options.minimumManagers ?? 'Automático' : null],
    ['Máximo de gerências solicitado (participantes)', null, result.options.reduceManagers ? result.options.maximumManagers ?? 'Não informado' : null],
    ['Gerências absorvidas', 0, result.removedManagerKeys.length],
    ['Tolerância sobre a média por Ger. Gestão (%)', null, result.options.reduceManagers && !result.options.flexibleConsolidation ? result.options.storeTolerancePercent ?? 20 : null],
    ['Coordenadas suspeitas', result.coordinateOutliers.length, result.coordinateOutliers.length],
    ['Lojas fora das distâncias', result.excludedDistanceStoreIds.length, result.excludedDistanceStoreIds.length],
    ['Ativos no ponto de equilíbrio (média mensal)', result.before.every(row => row.breakEven != null) ? result.before.reduce((sum, row) => sum + row.breakEven!, 0) : null,
      result.after.every(row => row.breakEven != null) ? result.after.reduce((sum, row) => sum + row.breakEven!, 0) : null],
    ['Regra de ponto de equilíbrio', `Por mês: ${ACCOUNTING_BREAK_EVEN_TARGET} transações contábeis OU ${BUSINESS_BREAK_EVEN_TARGET} de negócio`, 'Média mensal da quantidade de lojas que atingiram a regra nos dois meses'],
    ...Object.entries(result.thresholds).map(([metric, threshold]) => [`P75 · ${simulationMetricLabels[metric as keyof typeof simulationMetricLabels]}`, Number.isFinite(threshold) ? threshold : null, null] as (string | number | null)[]),
    ...result.warnings.map(warning => ['Observação', warning, null] as (string | number | null)[]),
  ]);
  const quantityIndicators = new Set(['Gerentes participantes', 'Estados com sede', 'Gerentes com mudança de estado da sede', 'Sedes sem UF identificada', 'Agências participantes', 'Lojas ativas participantes', 'Agências movidas', 'Sedes alteradas',
    ...simulationStoreBalanceRows(result).filter(row => row.unit === 'count').map(row => row.label),
    'Mínimo de gerências solicitado (participantes)', 'Máximo de gerências solicitado (participantes)']);
  workbook.getWorksheet('Resumo')!.getColumn(1).width = 34;
  workbook.getWorksheet('Resumo')!.eachRow(row => {
    if (quantityIndicators.has(String(row.getCell(1).value))) { row.getCell(2).numFmt = '#,##0'; row.getCell(3).numFmt = '#,##0'; }
  });
  const comparisons: { headers: [string, string]; value: (row: ManagerSimulationStats) => number | null; integer?: boolean }[] = [
    { headers: ['Agências atuais', 'Agências simuladas'], value: row => row.agencies, integer: true },
    { headers: ['Lojas ativas atuais', 'Lojas ativas simuladas'], value: row => row.stores, integer: true },
    { headers: ['Crédito atual', 'Crédito simulado'], value: row => row.credit },
    { headers: ['Trx. negócios atuais', 'Trx. negócios simuladas'], value: row => row.business },
    { headers: ['Trx. contábeis atuais', 'Trx. contábeis simuladas'], value: row => row.accounting },
    { headers: ['Lojas boas (crédito) atuais', 'Lojas boas (crédito) simuladas'], value: row => row.good.credit ?? null, integer: true },
    { headers: ['Lojas boas (negócios) atuais', 'Lojas boas (negócios) simuladas'], value: row => row.good.business ?? null, integer: true },
    { headers: ['Lojas boas (contábeis) atuais', 'Lojas boas (contábeis) simuladas'], value: row => row.good.accounting ?? null, integer: true },
    { headers: ['Km médio atual', 'Km médio simulado'], value: row => row.averageKm },
    { headers: ['Km máximo atual', 'Km máximo simulado'], value: row => row.maximumKm },
    { headers: ['Lojas com coordenadas atuais', 'Lojas com coordenadas simuladas'], value: row => row.mappedStores, integer: true },
  ];
  if (result.before.some(row => row.breakEven != null)) comparisons.splice(2, 0, {
    headers: ['Ativos no ponto de equilíbrio atuais', 'Ativos no ponto de equilíbrio simulados'], value: row => row.breakEven,
  });
  const beforeByKey = new Map(result.before.map(row => [row.key, row]));
  const audit = simulationDistanceAudit(input, result), auditByKey = new Map(audit.map(row => [row.key, row]));
  const statusHeaders = result.options.reduceManagers ? ['Situação na proposta', ...(!result.options.flexibleConsolidation ? ['Média de lojas da Ger. Gestão', 'Limite de lojas com tolerância'] : [])] : [];
  const auditHeaders = result.coordinateOutliers.length ? ['Km médio atual com todos os pontos', 'Km máximo atual com todos os pontos', 'Km mínimo atual com todos os pontos', 'Km mínimo atual considerado', 'Km médio simulado com todos os pontos', 'Km máximo simulado com todos os pontos', 'Km mínimo simulado com todos os pontos', 'Km mínimo simulado considerado'] : [];
  sheet('Gerentes', [...identityHeaders, ...comparisons.flatMap(comparison => comparison.headers), ...statusHeaders, ...auditHeaders,
    ...(result.storeBalance ? ['Faixa orientativa de lojas na proposta'] : [])],
    result.after.map(after => {
      const limits = result.capacity.find(row => row.key === after.key), distances = auditByKey.get(after.key)!;
      return [...identity(after.key), ...comparisons.flatMap(comparison => [comparison.value(beforeByKey.get(after.key)!), comparison.value(after)]),
        ...(result.options.reduceManagers ? [result.removedManagerKeys.includes(after.key) ? 'Absorvida' : 'Mantida', ...(!result.options.flexibleConsolidation ? [limits?.targetStores ?? null, limits?.maximumStores ?? null] : [])] : []),
        ...(result.coordinateOutliers.length ? [distances.currentRaw.averageKm, distances.currentRaw.maximumKm, distances.currentRaw.minimumKm, distances.currentUsed.minimumKm,
          distances.proposedRaw.averageKm, distances.proposedRaw.maximumKm, distances.proposedRaw.minimumKm, distances.proposedUsed.minimumKm] : []),
        ...(result.storeBalance ? [!result.activeManagerKeys.includes(after.key) ? 'Absorvida'
          : result.storeBalance.after.belowManagerKeys.includes(after.key) ? 'Abaixo da faixa'
          : result.storeBalance.after.aboveManagerKeys.includes(after.key) ? 'Acima da faixa' : 'Dentro da faixa'] : [])];
    }));
  const managersSheet = workbook.getWorksheet('Gerentes')!;
  identityHeaders.forEach((_, index) => { managersSheet.getColumn(index + 1).width = 34; });
  managersSheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
  managersSheet.getRow(1).height = 42;
  managersSheet.getRow(1).eachCell(cell => { cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
  comparisons.forEach((comparison, index) => {
    const currentColumn = identityHeaders.length + index * 2 + 1;
    for (const column of [currentColumn, currentColumn + 1]) managersSheet.getColumn(column).eachCell((cell, row) => {
      if (row > 1 && typeof cell.value === 'number') cell.numFmt = comparison.integer ? '#,##0' : '#,##0.00';
    });
    managersSheet.getCell(1, currentColumn).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
  });
  const agencies = input.agencies.filter(a => result.assignments[a.id] != null);
  sheet('Movimentações', ['Agência', 'Nome', ...pairedIdentityHeaders, 'Lojas ativas'], agencies.filter(a => result.assignments[a.id] !== a.owner)
    .map(a => [a.id, a.name, ...identity(a.owner), ...proposedExecutiveIdentity(input, result, result.assignments[a.id]), a.stores.length]));
  const drivingDistances = new Map((seatRoutes?.features ?? []).filter(feature => typeof feature.properties?.distanceKm === 'number'
    && Number.isFinite(feature.properties.distanceKm) && feature.properties.distanceKm >= 0)
    .map(feature => [Number(feature.properties!.chave_supervisao), Number(feature.properties!.distanceKm)]));
  sheet('Sedes', [...identityHeaders, 'Situação da sede', 'Agência atual', 'Nome agência atual', 'Agência sugerida', 'Nome agência sugerida',
    'Distância da troca de sede (km)', 'Situação da rota', 'Longitude atual', 'Latitude atual', 'Longitude simulada', 'Latitude simulada'], result.after.map(row => {
    const manager = input.managers.find(m => m.key === row.key)!;
    const current = manager.seat, absorbed = result.removedManagerKeys.includes(row.key), changed = result.seatAgencies[row.key] != null && !absorbed;
    const suggested = input.agencies.find(agency => agency.id === result.seatAgencies[row.key]);
    const distance = changed ? drivingDistances.get(row.key) ?? null : null;
    return [...identity(row.key), absorbed ? 'Absorvida' : changed ? 'Trocada' : 'Mantida', manager.seatAgencyId ?? null, manager.seatAgencyName || null,
      absorbed ? null : result.seatAgencies[row.key] ?? manager.seatAgencyId ?? null, absorbed ? null : suggested?.name || manager.seatAgencyName || null,
      distance, !changed ? 'Não se aplica' : distance == null ? 'Sem coordenadas válidas' : seatRoutes.features.find(feature => Number(feature.properties?.chave_supervisao) === row.key)?.properties?.distanceSource === 'straight-line' ? 'Calculada · linha reta' : 'Calculada · carro (Mapbox)',
      current?.[0] ?? null, current?.[1] ?? null, ...(result.seats[row.key] ?? [null, null])];
  }));
  const seatsSheet = workbook.getWorksheet('Sedes')!;
  seatsSheet.getRow(1).height = 42;
  seatsSheet.getRow(1).eachCell(cell => { cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
  seatsSheet.eachRow((row, index) => {
    if (index === 1) return;
    const status = row.getCell(5);
    status.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: status.value === 'Trocada' ? 'FFFEF3C7' : status.value === 'Mantida' ? 'FFD1FAE5' : 'FFE2E8F0' } };
    status.alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(10).numFmt = '#,##0.0';
  });
  const storeHeaders = [...pairedIdentityHeaders, 'Agência', 'Nome da agência', 'Loja', 'Nome da loja', 'Município',
    'Loja boa (P75)', 'Critérios de loja boa', 'Qualidade da coordenada', 'Uso nos cálculos de distância',
    'Crédito médio', 'Negócios médios', 'Contábeis médias', 'Ativo no ponto de equilíbrio (média mensal)', 'Meses com registro', 'Distância atual (km)', 'Distância simulada (km)'];
  const classificationAvailable = input.productionAvailable && Object.values(result.thresholds).some(Number.isFinite);
  const currentSeats = new Map(input.managers.map(manager => [manager.key, manager.seat]));
  const suspectStores = new Set(result.coordinateOutliers.map(row => row.storeId)), excludedStores = new Set(result.excludedDistanceStoreIds);
  sheet('Lojas', storeHeaders,
    agencies.flatMap(a => a.stores.map(store => {
      const current = currentSeats.get(a.owner);
      const next = result.seats[result.assignments[a.id]];
      const good = classificationAvailable ? goodStoreMetrics(store, result) : [];
      return [...identity(a.owner), ...proposedExecutiveIdentity(input, result, result.assignments[a.id]), a.id, a.name, store.id, store.name, store.municipalityCode,
        !classificationAvailable ? 'Sem classificação' : good.length ? 'Sim' : 'Não',
        good.length ? good.map(metric => simulationMetricLabels[metric as keyof typeof simulationMetricLabels]).join(' | ') : null,
        !store.position ? 'Sem coordenadas' : suspectStores.has(store.id) ? 'Suspeita para revisão' : 'Sem sinal de isolamento',
        !store.position || excludedStores.has(store.id) ? 'Fora das distâncias; lojas e produção mantidas' : 'Incluída',
        store.credit, store.business, store.accounting, store.breakEven ?? null, store.months,
        store.position && current ? straightLineKm(current, store.position) : null, store.position && next ? straightLineKm(next, store.position) : null];
    })));
  const storesSheet = workbook.getWorksheet('Lojas')!;
  const storeColumns = new Map(storeHeaders.map((header, index) => [header, index + 1]));
  storesSheet.getRow(1).height = 44;
  storesSheet.getRow(1).eachCell(cell => { cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
  pairedIdentityHeaders.forEach((header, index) => {
    const column = storeColumns.get(header)!;
    storesSheet.getColumn(column).width = 34;
    if (index < identityHeaders.length) storesSheet.getCell(1, column).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
  });
  for (const [header, width] of [['Agência', 14], ['Nome da agência', 38], ['Loja', 16], ['Nome da loja', 38], ['Município', 16], ['Critérios de loja boa', 36], ['Uso nos cálculos de distância', 48]] as const)
    storesSheet.getColumn(storeColumns.get(header)!).width = width;
  storesSheet.getColumn(storeColumns.get('Meses com registro')!).numFmt = '#,##0';
  const classificationColumn = storeColumns.get('Loja boa (P75)')!;
  storesSheet.getCell(1, classificationColumn).note = 'Sim: produção positiva igual ou superior ao P75 em pelo menos um dos critérios selecionados, como na aplicação. Os limiares originais da simulação estão na aba Resumo. Sem classificação: não há critério P75 com produção disponível.';
  storesSheet.getColumn(classificationColumn).eachCell((cell, row) => {
    if (row === 1) return;
    const good = cell.value === 'Sim', unavailable = cell.value === 'Sem classificação';
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: good ? 'FFD1FAE5' : unavailable ? 'FFFEF3C7' : 'FFF1F5F9' } };
    cell.font = { bold: true, color: { argb: good ? 'FF166534' : unavailable ? 'FF92400E' : 'FF475569' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  if (result.coordinateOutliers.length) sheet('Coordenadas', ['Loja', 'Nome', 'Agência', ...identityHeaders, 'Distância ao conjunto da carteira (km)', 'Distância à agência mais próxima (km)', 'Limiar de isolamento (km)', 'Longitude cadastrada', 'Latitude cadastrada', 'Tratamento na simulação'],
    result.coordinateOutliers.map(row => {
      const store = input.agencies.find(agency => agency.id === row.agencyId)?.stores.find(store => store.id === row.storeId);
      return [row.storeId, row.storeName, row.agencyId, ...identity(row.managerKey), row.distanceFromClusterKm, row.nearestAgencyKm, row.thresholdKm,
        store?.position?.[0] ?? null, store?.position?.[1] ?? null, result.excludedDistanceStoreIds.includes(row.storeId) ? 'Fora das distâncias; revisar coordenada' : 'Somente sinalizada; incluída nas distâncias'];
    }));
  if (result.executiveProposal) {
    for (const title of ['Gerentes', 'Sedes']) {
      const page = workbook.getWorksheet(title)!;
      const first = page.columnCount + 1;
      page.getCell(1, first).value = 'Nível da organização executiva'; page.getCell(1, first + 1).value = 'Carteira executiva proposta';
      result.after.forEach((row, index) => { page.getCell(index + 2, first).value = result.executiveProposal!.options.level === 'area' ? 'Ger. Gestão' : 'Ger. Comercial III';
        page.getCell(index + 2, first + 1).value = result.removedManagerKeys.includes(row.key) ? 'Gerência absorvida' : result.executiveProposal!.groups.find(group => group.id === result.executiveProposal!.assignments[row.key])?.name ?? null; });
      for (const column of [first, first + 1]) { page.getColumn(column).width = 35; const header = page.getCell(1, column); header.style = { ...page.getCell(1, 1).style, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } }; }
      page.autoFilter = { from: { row: 1, column: 1 }, to: { row: page.rowCount, column: page.columnCount } };
    }
  }
  appendExecutiveWorksheets(workbook, input, result);
  return workbook;
}

export async function downloadTerritorySimulation(input: SimulationData, result: SimulationResult, onRoutesProgress?: (completed: number, total: number) => void) {
  const candidates = simulationSeatRouteCandidates(input, result);
  let seatRoutes: GeoJSON.FeatureCollection | undefined;
  if (candidates.length) {
    onRoutesProgress?.(0, candidates.length);
    const { fetchDrivingRoute } = await import('./mapboxDirections');
    const loaded = await loadTerritorySeatRoutes(candidates, (key, coordinates) => fetchDrivingRoute(key, coordinates, { retryFailed: true }),
      { onProgress: progress => onRoutesProgress?.(progress.completed, candidates.length) });
    seatRoutes = loaded.data;
  }
  const workbook = await buildTerritorySimulationWorkbook(input, result, seatRoutes);
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url; link.download = `simulacao-territorio-${input.period}.xlsx`;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
