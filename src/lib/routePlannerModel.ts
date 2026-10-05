import type { VisitRoute } from '../data/visitRoutes.ts';
import type { SqlMapPoint, ChecklistStatus } from './mapDataApi.ts';
import { opportunitySnapshotFromStoreFlags, opportunityFocus, type OpportunitySnapshot } from '../data/opportunities.ts';
import { computeRouteDetourKm, detourKmToMinutes, distanceKm, scoreRouteOpportunity } from './routeOpportunityScore.ts';
const VISIT_DURATION_MINUTES = 40;

export interface PlannerOpportunity extends OpportunitySnapshot {
  /** Dados originais preservam os markers e detalhes padrão durante a revisão. */
  mapPoint?: SqlMapPoint;
  id: string;
  chaveLoja: string;
  nome: string;
  codAg: string;
  nomeAg: string;
  dataPending: boolean;
  dataComplete: boolean;
  statusTablet: string;
  checklist: ChecklistStatus | null;
  endereco: string;
  municipio: string;
  uf: string;
  lngLat: [number, number];
  routeRole: SqlMapPoint['routeRole'];
  potential: number;
  daysWithoutVisit: number | null;
  commercialScore: number;
  detourKm: number;
  deviationMinutes: number;
  cieloHadPreviousProduction: boolean;
  creditoHadPreviousProduction: boolean;
  negocioHadPreviousProduction: boolean;
  suggestionTier: 0 | 1;
  suggestionScore: number;
  suggestionReasons: string[];
}

function sqlStoreLocation(point: SqlMapPoint): { municipio: string; uf: string } {
  return {
    municipio: String(point.municipio ?? '').trim() || 'Município não informado',
    uf: String(point.uf ?? '').trim().toUpperCase(),
  };
}

export function toPlannerOpportunity(
  point: SqlMapPoint,
  originCoordinates: [number, number] | null,
  destinationCoordinates: [number, number] | null
): PlannerOpportunity {
  const location = sqlStoreLocation(point);
  const seed = `${point.id}|${point.chaveLoja ?? ''}|${point.lngLat.join(',')}`;
  const opportunities = opportunitySnapshotFromStoreFlags(point);
  const detourKm = computeRouteDetourKm(point.lngLat, originCoordinates, destinationCoordinates);
  const scoreInput = {
    ...opportunities,
    detourKm,
    cieloM0: point.cieloM0,
    cieloHistorico: point.cieloHistorico,
    cieloHistoricoMeses: point.cieloHistoricoMeses,
    creditoM0: point.creditoM0,
    creditoHistorico: point.creditoHistorico,
    creditoHistoricoMeses: point.creditoHistoricoMeses,
    negocioM0: point.negocioM0,
    negocioHistorico: point.negocioHistorico,
    negocioHistoricoMeses: point.negocioHistoricoMeses,
  };
  const suggestion = scoreRouteOpportunity(scoreInput);
  const commercialScore = scoreRouteOpportunity({ ...scoreInput, detourKm: 0 }).score - 35;
  return {
    mapPoint: point,
    id: point.id || seed,
    chaveLoja: String(point.chaveLoja ?? '').trim(),
    nome: point.nome,
    codAg: String(point.codAg ?? '').trim(),
    nomeAg: String(point.nomeAg ?? '').trim(),
    dataPending: point.plannerDataPending === true,
    dataComplete: point.plannerDataPending !== true && [point.cieloM0, point.creditoM0, point.negocioM0, point.ativoPadeM0, point.propostaValor].every(value => typeof value === 'boolean'),
    statusTablet: String(point.statusTablet ?? '').trim(),
    checklist: point.checklist ?? null,
    endereco: String(point.enderecoFormatado ?? '').trim(),
    municipio: location.municipio,
    uf: location.uf,
    lngLat: point.lngLat,
    routeRole: point.routeRole,
    potential: commercialScore,
    daysWithoutVisit: null,
    commercialScore,
    detourKm,
    deviationMinutes: detourKmToMinutes(detourKm),
    cieloHadPreviousProduction: point.cieloM0 === false && point.cieloHistorico === true,
    creditoHadPreviousProduction: point.creditoM0 === false && point.creditoHistorico === true,
    negocioHadPreviousProduction: point.negocioM0 === false && point.negocioHistorico === true,
    suggestionTier: suggestion.tier,
    suggestionScore: suggestion.score,
    suggestionReasons: suggestion.reasons,
    ...opportunities,
  };
}

export function formatDurationMinutes(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  return `${Math.floor(safeMinutes / 60)}h${String(safeMinutes % 60).padStart(2, '0')}`;
}

export function formatClockMinutes(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Math.round(totalMinutes));
  const dayOffset = Math.floor(safeMinutes / (24 * 60));
  const clockMinutes = safeMinutes % (24 * 60);
  const clock = `${String(Math.floor(clockMinutes / 60)).padStart(2, '0')}:${String(clockMinutes % 60).padStart(2, '0')}`;
  return dayOffset > 0 ? `+${dayOffset}d ${clock}` : clock;
}

export function drivingRouteCacheKey(date: string, coordinates: [number, number][]): string {
  let hash = 2166136261;
  const signature = `${date}|${coordinates.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';')}`;
  for (const char of signature) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `planejado-${date}-${(hash >>> 0).toString(36)}`;
}

export function enrichRouteWithDrivingData(
  route: VisitRoute,
  startMinutes: number,
  distanceMeters: number,
  durationSeconds: number,
  legDurationsSeconds: number[],
  geometry: [number, number][]
): VisitRoute {
  let elapsedMinutes = 0;
  const stops = route.stops.map((stop, index) => {
    elapsedMinutes += Math.ceil((legDurationsSeconds[index] ?? 0) / 60);
    const horario = formatClockMinutes(startMinutes + elapsedMinutes);
    elapsedMinutes += VISIT_DURATION_MINUTES;
    return { ...stop, horario };
  });
  const travelMinutes = Math.ceil(durationSeconds / 60);
  const visitMinutes = stops.length * VISIT_DURATION_MINUTES;
  return {
    ...route,
    distanceMeters: Math.round(distanceMeters),
    routeGeometry: geometry,
    distanciaKm: Math.max(1, Math.round(distanceMeters / 1000)),
    duracaoEstimada: formatDurationMinutes(travelMinutes + visitMinutes),
    durationBreakdown: {
      travelMinutes,
      visitMinutes,
      minutesPerVisit: VISIT_DURATION_MINUTES,
      source: 'calculated',
    },
    stops,
  };
}

export function createSqlSuggestedRoute({
  date,
  startMinutes,
  originName,
  originCoordinates,
  destinationName,
  destinationCoordinates,
  stores,
}: {
  date: string;
  startMinutes: number;
  originName: string;
  originCoordinates: [number, number];
  destinationName: string;
  destinationCoordinates: [number, number] | null;
  stores: PlannerOpportunity[];
}): VisitRoute | null {
  if (stores.length === 0) return null;
  const ordered = stores;
  const linePoints = [
    originCoordinates,
    ...ordered.map((store) => store.lngLat),
    ...(destinationCoordinates ? [destinationCoordinates] : []),
  ];
  const fallbackLegMinutes = linePoints.slice(1).map(
    (point, index) => Math.ceil((distanceKm(linePoints[index], point) / 45) * 60)
  );
  let elapsedMinutes = 0;
  const stops = ordered.map((store, index) => {
    elapsedMinutes += fallbackLegMinutes[index] ?? 0;
    const horario = formatClockMinutes(startMinutes + elapsedMinutes);
    elapsedMinutes += VISIT_DURATION_MINUTES;
    const opportunities: OpportunitySnapshot = {
      oportunidadeCielo: store.oportunidadeCielo,
      oportunidadeCredito: store.oportunidadeCredito,
      oportunidadeNegocio: store.oportunidadeNegocio,
      oportunidadeAtivoPade: store.oportunidadeAtivoPade,
      oportunidadePropostaValor: store.oportunidadePropostaValor,
    };
    const focus = opportunityFocus(opportunities);
    return {
    id: index + 1,
    ordem: index + 1,
    nome: store.nome,
    horario,
    status: 'pendente' as const,
    endereco: store.endereco || [store.municipio, store.uf].filter(Boolean).join('/'),
    cep: store.codAg
      ? `Agência: ${store.codAg}${store.nomeAg ? ` - ${store.nomeAg}` : ''}`
      : 'Visita planejada',
    chaveLoja: store.chaveLoja,
    codAg: store.codAg,
    nomeAg: store.nomeAg || null,
    statusTablet: store.statusTablet || null,
    checklist: store.checklist,
    municipio: store.municipio || null,
    uf: store.uf || null,
    oportunidades: opportunities,
    focos: focus.labels,
    produtoFoco: focus.text,
    ultimaVisita: store.daysWithoutVisit === null ? 'Histórico de visitas indisponível' : `Há ${store.daysWithoutVisit} dias`,
    proximaAcao: `Desenvolver ${focus.text} e registrar a visita.`,
    lat: store.lngLat[1],
    lng: store.lngLat[0],
  };
  });
  const totalKm = linePoints.slice(1).reduce(
    (total, point, index) => total + distanceKm(linePoints[index], point),
    0
  );
  const fallbackTravelMinutes = fallbackLegMinutes.reduce((total, minutes) => total + minutes, 0);

  return {
    id: drivingRouteCacheKey(date, linePoints),
    plannedDate: date,
    startTime: formatClockMinutes(startMinutes),
    chaveSupervisao: 0,
    gerenteComercial: 'Meu roteiro',
    nome: `${originName} → ${destinationName}`,
    data: new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date(`${date}T12:00:00`)),
    distanciaKm: Math.round(totalKm),
    duracaoEstimada: `≈ ${formatDurationMinutes(fallbackTravelMinutes + stops.length * VISIT_DURATION_MINUTES)}`,
    durationBreakdown: {
      travelMinutes: fallbackTravelMinutes,
      visitMinutes: stops.length * VISIT_DURATION_MINUTES,
      minutesPerVisit: VISIT_DURATION_MINUTES,
      source: 'approximate',
    },
    stops,
    origin: { nome: originName, lng: originCoordinates[0], lat: originCoordinates[1] },
    destination: destinationCoordinates
      ? { nome: destinationName, lng: destinationCoordinates[0], lat: destinationCoordinates[1] }
      : undefined,
  };
}
