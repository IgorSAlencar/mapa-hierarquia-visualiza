import type { PadeAgency, PadePortfolio, PadeStore } from './padeTeam';
import type { PadeView } from './padePerformance';
import type { PlannerPriorityBand } from './plannerPriorityBadges';
import { padeStoreMetric } from '../../shared/padeStoreMetrics.js';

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

const quantity = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export function formatPortfolioProduction(value: number | null | undefined, indicator: number) {
  const metric = padeStoreMetric(indicator);
  if (value == null || !metric) return 'Dados indisponíveis';
  if (metric.startsWith('vlr')) return currency.format(value);
  const unit = metric === 'qtdContas' ? (value === 1 ? 'conta' : 'contas')
    : metric === 'qtdCartao' ? (value === 1 ? 'cartão' : 'cartões')
    : value === 1 ? 'seguro' : 'seguros';
  return `${quantity.format(value)} ${unit}`;
}

export const formatPortfolioAccounts = (value: number | null | undefined) => formatPortfolioProduction(value, 270);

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
