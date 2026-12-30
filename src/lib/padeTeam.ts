import type { AuthUser } from './authApi';
import type { PadeProduct, PadeView, PadeMetric } from './padePerformance';
import type { SqlMapPoint } from './mapDataApi';
export { formatPadeValue as formatPadeBalance } from './padePerformance.ts';

export interface PadeSelection { indicator: number | null; period?: string; view: PadeView }
export interface PadeEntity { entityType: 3 | 4 | 5; entityKey: number | null; label: string; name: string; roleLabel: string }
export interface PadeTeamItem extends PadeEntity { entityKey: number; product: PadeProduct }
export interface PadeHierarchyRow extends PadeEntity {
  entityType: 3 | 4; entityKey: number; parentKey: number | null; products: PadeProduct[];
}
export interface PadeHierarchyData {
  period: string | null; availablePeriods: string[];
  programs: { id: string; indicator: number; label: string; title: string; color: string }[];
  rows: PadeHierarchyRow[];
}
export interface PadeCoverage { total: number; evaluable: number; achieved: number; unavailable: number }
export interface PadeBusinessCalendar {
  asOfDate: string; totalBusinessDays: number; elapsedBusinessDays: number; remainingBusinessDays: number;
}
export interface PadeTeamData {
  period: string | null; availablePeriods: string[]; entity: PadeEntity;
  product: PadeProduct | null; items: PadeTeamItem[]; coordinations: PadeEntity[];
  indicators: { indicator: number; label: string }[];
  coverage: Record<PadeView, PadeCoverage>;
  paceApplicable: boolean; paceCalendar: PadeBusinessCalendar | null;
}
export interface PadePlace { id: string; name: string; municipality: string; uf: string; coordinates: [number, number] | null }
export interface PadeStoreProduction {
  monthly: number | null; accumulated: number | null; recentProduction: boolean | null;
  months?: { period: number; value: number | null }[];
}
export interface PadeProductionSummary { value: number | null; producing: number; zero: number; unavailable: number }
export interface PadeProductionTotals { monthly: PadeProductionSummary; accumulated: PadeProductionSummary }
export interface PadePortfolioProduction extends PadeProductionTotals {
  indicator: number; period: string; monthlyReady: boolean; accumulatedReady: boolean; historyReady: boolean; failed: boolean;
}
export interface PadeStore extends PadePlace { agencyId: string; production?: PadeStoreProduction }
export interface PadeAgency extends PadePlace { managers: PadeEntity[]; stores: PadeStore[]; production?: PadeProductionTotals }
export interface PadePortfolio {
  generatedAt: string; basis: 'current'; agencies: PadeAgency[];
  production?: PadePortfolioProduction;
  summary: { agencyCount: number; storeCount: number; unmappedAgencyCount: number; unmappedStoreCount: number };
}
export interface PadePlaceSelection { kind: 'agencia' | 'loja'; id: string }
export interface PadePortfolioMapState {
  portfolio: PadePortfolio; entity: PadeEntity | null; label: string; focus: PadePlaceSelection | null; tick: number;
  productionView?: PadeView;
  storesOnly?: boolean;
}
export type PadeTeamSort = 'gap' | 'percentage' | 'near' | 'name';
export const canOpenPadePanel = (user: AuthUser | null) => Boolean(user && !user.isAdmin && ['gerente_area', 'coordenador', 'supervisor'].includes(user.role));
export const canManagePadeTeam = (user: AuthUser | null) => Boolean(user && !user.isAdmin && ['gerente_area', 'coordenador'].includes(user.role));
export const remainingPadeTarget = (metric: PadeMetric) => metric.status === 'ok' && metric.target !== null && metric.delivered !== null
  ? Math.max(metric.target - metric.delivered, 0) : null;
export function calculatePadePace(metric: PadeMetric, calendar: PadeBusinessCalendar) {
  const remaining = remainingPadeTarget(metric);
  if (remaining === null) return null;
  const currentDaily = calendar.elapsedBusinessDays > 0 ? metric.delivered! / calendar.elapsedBusinessDays : null;
  const requiredDaily = calendar.remainingBusinessDays > 0 ? remaining / calendar.remainingBusinessDays : remaining === 0 ? 0 : null;
  const status = remaining === 0 ? 'achieved' : calendar.remainingBusinessDays === 0 ? 'no_days_left'
    : currentDaily === null ? 'not_started' : currentDaily >= requiredDaily! ? 'on_track' : 'accelerate';
  return { currentDaily, requiredDaily, status } as const;
}
const normalized = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function selectPadeTeamRows(items: PadeTeamItem[], view: PadeView, sort: PadeTeamSort, search: string) {
  const term = normalized(search.trim());
  return items.filter((item) => normalized(`${item.name} ${item.label} ${item.entityKey}`).includes(term))
    .filter((item) => sort !== 'near' || item.product[view].status !== 'ok' || (item.product[view].percentage ?? 100) < 100)
    .sort((a, b) => {
      const am = a.product[view]; const bm = b.product[view];
      const invalid = Number(am.status !== 'ok') - Number(bm.status !== 'ok');
      if (invalid) return invalid;
      if (sort === 'name') return (a.name || a.label).localeCompare(b.name || b.label, 'pt-BR') || a.entityKey - b.entityKey;
      if (am.status !== 'ok') return a.entityKey - b.entityKey;
      if (sort === 'gap') return remainingPadeTarget(bm)! - remainingPadeTarget(am)! || am.percentage! - bm.percentage! || a.entityKey - b.entityKey;
      return (sort === 'near' ? -1 : 1) * (am.percentage! - bm.percentage!) || a.entityKey - b.entityKey;
    });
}

export function padePortfolioPlaces(portfolio: PadePortfolio) {
  return portfolio.agencies.flatMap((agency) => [
    { ...agency, kind: 'agencia' as const },
    ...agency.stores.map((store) => ({ ...store, kind: 'loja' as const })),
  ]);
}

/** A carteira restringe os pontos usados pelo renderizador padrão de lojas e agências. */
export function padePortfolioPoints(portfolio: PadePortfolio | undefined, details: SqlMapPoint[] = []) {
  const key = (value: unknown) => String(Number(value));
  const detailByKey = new Map(details.map((point) => [
    `${point.kind}:${key(point.kind === 'loja' ? point.chaveLoja : point.codAg)}`, point,
  ]));
  const agencies: SqlMapPoint[] = [];
  const stores: SqlMapPoint[] = [];
  for (const agency of portfolio?.agencies ?? []) {
    const shared = { codAg: agency.id, nomeAg: agency.name,
      gerenteComercial: agency.managers.map((manager) => manager.name).filter(Boolean).join(', '),
      descSupervisao: agency.managers.map((manager) => manager.label).join(', ') };
    if (agency.coordinates) agencies.push({
      ...shared, id: `sql-agencia-${agency.id}`, ...detailByKey.get(`agencia:${key(agency.id)}`),
      kind: 'agencia', nome: agency.name, codAg: agency.id, lngLat: agency.coordinates,
      municipio: agency.municipality, uf: agency.uf,
    });
    for (const store of agency.stores) {
      if (!store.coordinates) continue;
      stores.push({ ...shared, id: `sql-loja-${store.id}`, tipoPosto: 'Varejo', ...detailByKey.get(`loja:${key(store.id)}`),
        kind: 'loja', nome: store.name, chaveLoja: store.id, codAg: agency.id, lngLat: store.coordinates,
        municipio: store.municipality, uf: store.uf });
    }
  }
  return { agencies, stores };
}
