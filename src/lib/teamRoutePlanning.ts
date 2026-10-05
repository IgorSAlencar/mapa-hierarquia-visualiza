import type { AuthUser } from './authApi.ts';
import type { VisitRoute, VisitRouteOwner } from '../data/visitRoutes.ts';
import type { BboxQuery, SqlMapPoint } from './mapDataApi.ts';
import type { DrivingRouteResult } from './mapboxDirections.ts';
import { isStoreOpenForRoute } from './routeStoreEligibility.ts';
import { distanceKm, opportunityPriorityBand } from './routeOpportunityScore.ts';
import { createSqlSuggestedRoute, enrichRouteWithDrivingData, toPlannerOpportunity, type PlannerOpportunity } from './routePlannerModel.ts';
import { suggestRoute, suggestionTimeMinutes } from './routeSuggestion.ts';
import { PLANNER_ROUTE_CORRIDOR_KM, plannerCorridorBbox, distanceToPlannerRouteKm } from './plannerRouteScope.ts';

export type TeamRoutePriority = 'inteligente' | 'converter_cielo' | 'deslocamento' | 'sem_visita';
export interface TeamRouteEndpoint {
  id: string;
  label: string;
  coordinates: [number, number];
  storeKey?: string;
  codAg?: string;
}
export interface TeamRouteSettings { date: string; startTime: string }
export interface TeamRoutePlan {
  origin: TeamRouteEndpoint;
  destination: TeamRouteEndpoint | null;
  radiusKm: number | null;
  priority: TeamRoutePriority;
}
export interface TeamRouteResult {
  candidates: PlannerOpportunity[];
  selectedIds: string[];
  reasons: Record<string, string>;
  route: VisitRoute | null;
  message: string;
}
export interface TeamRouteDependencies {
  loadStores: (query: { bbox?: BboxQuery; codAg?: string }) => Promise<SqlMapPoint[]>;
  measure: (coordinates: [number, number][]) => Promise<DrivingRouteResult | null>;
}

export function canPlanTeamRoutes(user: Pick<AuthUser, 'role' | 'isAdmin'> | null | undefined): boolean {
  return Boolean(user && (user.isAdmin || user.role === 'coordenador' || user.role === 'gerente_area'));
}
export function teamOwnerKey(owner: VisitRouteOwner): string { return `${owner.funcional}:${owner.chaveSupervisao}`; }
export function validTeamRouteSettings(settings: TeamRouteSettings): boolean {
  const start = suggestionTimeMinutes(settings.startTime);
  const date = new Date(`${settings.date}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(settings.date) && Number.isFinite(date.getTime())
    && date.toISOString().slice(0, 10) === settings.date
    && start !== null;
}
function agencyKey(value: string | null | undefined): string {
  const key = value?.trim() ?? '';
  return key && Number.isFinite(Number(key)) ? String(Number(key)) : key;
}
function assertCurrent(isCurrent: () => boolean) { if (!isCurrent()) throw new Error('Cálculo substituído.'); }

/** Mesmas oportunidades, tempos de visita e heurística usados no roteiro individual. */
export async function generateTeamRoute(plan: TeamRoutePlan, settings: TeamRouteSettings, deps: TeamRouteDependencies, isCurrent = () => true): Promise<TeamRouteResult> {
  if (!validTeamRouteSettings(settings)) throw new Error('Confira a data e o horário de saída.');
  const line = plan.destination ? [plan.origin.coordinates, plan.destination.coordinates] : [plan.origin.coordinates];
  const baseline = plan.destination ? await deps.measure(line) : null;
  assertCurrent(isCurrent);
  if (plan.destination && !baseline) throw new Error('Não foi possível calcular o percurso por estrada. Tente novamente.');
  const routeCoordinates = baseline?.geometry ?? line;
  const originKey = agencyKey(plan.origin.codAg), destinationKey = agencyKey(plan.destination?.codAg);
  const endpointRequests = new Map<string, 'origin' | 'destination'>();
  if (plan.radiusKm === null) {
    if (originKey) endpointRequests.set(originKey, 'origin');
    if (destinationKey && destinationKey !== originKey) endpointRequests.set(destinationKey, 'destination');
  }
  // A carteira das agências não depende da distância até a rota. Todas as
  // consultas são limitadas à supervisão do gerente pelo chamador.
  const [areaPoints, ...endpointGroups] = await Promise.all([
    deps.loadStores({ bbox: plannerCorridorBbox(routeCoordinates, plan.radiusKm ?? PLANNER_ROUTE_CORRIDOR_KM) }),
    ...[...endpointRequests].map(async ([codAg, routeRole]) =>
      (await deps.loadStores({ codAg })).map(point => ({ ...point, routeRole }))),
  ]);
  assertCurrent(isCurrent);
  const points: SqlMapPoint[] = [
    ...areaPoints.filter(point => plan.radiusKm !== null
      ? distanceKm(plan.origin.coordinates, point.lngLat) <= plan.radiusKm
      : distanceToPlannerRouteKm(point.lngLat, routeCoordinates) <= PLANNER_ROUTE_CORRIDOR_KM)
      .map(point => ({ ...point, routeRole: originKey && agencyKey(point.codAg) === originKey ? 'origin' as const
        : destinationKey && agencyKey(point.codAg) === destinationKey ? 'destination' as const : 'corridor' as const })),
    ...endpointGroups.flat(),
  ];
  const unique = new Map(points.filter(point => point.kind === 'loja' && isStoreOpenForRoute(point)
    && point.chaveLoja && point.chaveLoja !== plan.origin.storeKey)
    .map(point => [point.chaveLoja, point]));
  const candidates = [...unique.values()].map(point => toPlannerOpportunity(point, plan.origin.coordinates, plan.destination?.coordinates ?? null))
    .filter(store => store.dataComplete && (plan.radiusKm === null || distanceKm(plan.origin.coordinates, store.lngLat) <= plan.radiusKm))
    .sort((a, b) => a.suggestionTier - b.suggestionTier || b.suggestionScore - a.suggestionScore);
  const result = await suggestRoute({
    origin: plan.origin.coordinates, destination: plan.destination?.coordinates ?? null, territoryRadiusKm: plan.radiusKm,
    priority: plan.priority, intention: 'rotina', constraints: 'none', ...settings,
    candidates: candidates.map(store => ({
      id: store.id, name: store.nome, coordinates: store.lngLat, dataComplete: store.dataComplete,
      band: opportunityPriorityBand(store), commercialScore: store.commercialScore,
      hasCielo: store.oportunidadeCielo, reactivateCielo: store.cieloHadPreviousProduction,
      reactivateCredito: store.creditoHadPreviousProduction, reactivateNegocio: store.negocioHadPreviousProduction,
      creditWithCielo: !store.oportunidadeCredito && (store.oportunidadeCielo || store.cieloHadPreviousProduction),
    })),
  }, deps.measure, isCurrent);
  assertCurrent(isCurrent);
  if (result.status === 'unavailable' || result.status === 'invalid-time') throw new Error(result.message);
  const route = result.ids.length ? await calculateTeamRoute(plan, settings, candidates, result.ids, deps.measure, isCurrent) : null;
  return { candidates, selectedIds: result.ids, reasons: result.reasons, route, message: result.message };
}

/** Toda edição é validada de novo por estrada antes de poder ser salva. */
export async function calculateTeamRoute(plan: TeamRoutePlan, settings: TeamRouteSettings, candidates: PlannerOpportunity[], ids: string[], measure: TeamRouteDependencies['measure'], isCurrent = () => true): Promise<VisitRoute> {
  if (!validTeamRouteSettings(settings)) throw new Error('Confira a data e o horário de saída.');
  if (!ids.length || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Selecione de 1 a 12 lojas diferentes.');
  const stores = ids.map(id => candidates.find(store => store.id === id));
  if (stores.some(store => !store?.dataComplete)) throw new Error('Uma das lojas não está disponível. Gere a sugestão novamente.');
  const start = suggestionTimeMinutes(settings.startTime)!;
  const route = createSqlSuggestedRoute({ date: settings.date, startMinutes: start, originName: plan.origin.label,
    originCoordinates: plan.origin.coordinates, destinationName: plan.destination?.label ?? `Território de ${plan.radiusKm} km`,
    destinationCoordinates: plan.destination?.coordinates ?? null, stores });
  const coordinates = [plan.origin.coordinates, ...stores.map(store => store.lngLat), ...(plan.destination ? [plan.destination.coordinates] : [])];
  const driving = await measure(coordinates);
  assertCurrent(isCurrent);
  if (!driving || driving.distanceMeters < 1 || driving.legDurationsSeconds.length < coordinates.length - 1) {
    throw new Error('Não foi possível validar a rota por estrada. Tente novamente.');
  }
  return enrichRouteWithDrivingData(route!, start, driving.distanceMeters, driving.durationSeconds, driving.legDurationsSeconds, driving.geometry);
}
