import type { PadeAgency, PadePortfolio, PadeStore } from './padeTeam';
import type { PadeView } from './padePerformance';
import type { PlannerPriorityBand } from './plannerPriorityBadges';

export type PortfolioProductionStatus = 'produced' | 'recent' | 'zero' | 'unknown';
export type PortfolioProductionFilter = 'all' | 'produced' | 'without' | 'recent' | 'zero';

export function formatPortfolioPeriod(period: string, view: PadeView) {
  const [year, month] = period.split('-');
  const label = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(month) - 1];
  return `${view === 'accumulated' ? 'jan até ' : ''}${label}'${year.slice(-2)}`;
}

export function portfolioStoreStatus(store: PadeStore, view: PadeView): PortfolioProductionStatus {
  const value = store.production?.[view];
  if (value == null) return 'unknown';
  if (value !== 0) return 'produced';
  if (view === 'accumulated') return 'zero';
  if (store.production?.recentProduction == null) return 'unknown';
  return store.production.recentProduction ? 'recent' : 'zero';
}

export function portfolioStatusLabel(store: PadeStore, view: PadeView) {
  const status = portfolioStoreStatus(store, view);
  if (status === 'produced') return view === 'monthly' ? 'Produziu no mês' : 'Produziu no acumulado';
  if (status === 'recent') return 'Zerada no mês · produziu nos 3 anteriores';
  if (status === 'zero') return view === 'monthly' ? 'Sem produção nos 4 meses' : 'Sem produção no acumulado';
  return store.production?.[view] === 0 ? 'Zerada no mês · histórico indisponível' : 'Dados indisponíveis';
}

export const formatPortfolioAccounts = (value: number | null | undefined) => value == null
  ? 'Dados indisponíveis' : `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value)} ${value === 1 ? 'conta' : 'contas'}`;

export function filterPortfolioAgencies(portfolio: PadePortfolio | undefined, view: PadeView, filter: PortfolioProductionFilter, search: string): PadeAgency[] {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const term = normalize(search.trim());
  const counts = new Map(portfolio?.agencies.map((agency) => [agency.id, agency.stores.length]));
  const matches = (place: PadeStore | PadeAgency) => normalize(`${place.id} ${place.name} ${place.municipality} ${place.uf}`).includes(term);
  return (portfolio?.agencies ?? []).map((agency) => ({ ...agency, stores: agency.stores.filter((store) => {
    if (!matches(agency) && !matches(store)) return false;
    if (filter === 'all') return true;
    if (filter === 'without') return store.production?.[view] === 0;
    return portfolioStoreStatus(store, view) === filter;
  }) })).filter((agency) => agency.stores.length > 0 || (filter === 'all' && matches(agency)))
    .sort((a, b) => {
      return counts.get(b.id)! - counts.get(a.id)! || a.id.localeCompare(b.id, 'pt-BR', { numeric: true });
    });
}

export function portfolioBadgeClassifications(portfolio: PadePortfolio, view: PadeView): Record<string, PlannerPriorityBand> {
  const result: Record<string, PlannerPriorityBand> = {};
  for (const store of portfolio.agencies.flatMap((agency) => agency.stores)) {
    const status = portfolioStoreStatus(store, view);
    if (status !== 'unknown') result[`sql-loja-${store.id}`] = status === 'produced' ? 'baixa' : status === 'recent' ? 'media' : 'alta';
  }
  return result;
}
