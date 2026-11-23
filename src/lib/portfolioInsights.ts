/** Model for a future daily-production source. Null means unavailable, never zero. */
export interface PortfolioInsightStore {
  id: string;
  name: string;
  municipality: string;
  agencyId: string;
  agencyName: string;
  current: number | null;
  previousComparable: number | null;
  previousMonths: [number | null, number | null, number | null];
  transactions: number | null;
  previousTransactions: number | null;
  businessDaysSinceAccount: number | null;
}

export type PortfolioInsightStatus = 'stopped' | 'slowing' | 'dormant' | 'new' | 'growing' | 'healthy' | 'unknown';
export type PortfolioInsightFilter = 'all' | 'attention' | 'opportunity' | 'healthy' | 'dormant';
export type PortfolioInsightSort = 'priority' | 'production' | 'least_production' | 'decline' | 'transactions' | 'name';
export type PortfolioInsightGroup = 'declining' | 'dormant' | 'healthy' | 'new' | 'unknown';

export const PORTFOLIO_INSIGHT_GROUPS: { id: PortfolioInsightGroup; label: string; description: string }[] = [
  { id: 'declining', label: 'Queda/parada', description: 'Parou de abrir contas ou caiu mais de 15% no mesmo número de dias úteis do mês anterior.' },
  { id: 'dormant', label: 'Zeradas há meses', description: 'Nenhuma conta no mês atual e nos três meses anteriores.' },
  { id: 'healthy', label: 'Bom ritmo', description: 'Ritmo estável ou em alta. Quedas de até 15% ficam nesta faixa.' },
  { id: 'new', label: 'Nova produção', description: 'Abriu contas neste mês, mas estava zerada no mesmo recorte do mês anterior.' },
  { id: 'unknown', label: 'Sem comparação', description: 'Não há dados suficientes para comparar o ritmo. Não significa produção zero.' },
];

export const INSIGHT_STATUS: Record<PortfolioInsightStatus, { label: string; order: number }> = {
  stopped: { label: 'Parou de produzir', order: 0 },
  slowing: { label: 'Ritmo em queda', order: 1 },
  dormant: { label: 'Sem contas há 4 meses', order: 2 },
  new: { label: 'Começou a produzir', order: 3 },
  growing: { label: 'Ritmo em alta', order: 4 },
  healthy: { label: 'Ritmo estável', order: 5 },
  unknown: { label: 'Sem base comparável', order: 6 },
};

export function analyzePortfolioStore(store: PortfolioInsightStore) {
  const { current, previousComparable: previous, previousMonths } = store;
  const delta = current !== null && previous !== null && previous > 0 ? (current / previous - 1) * 100 : null;
  const historyReady = previousMonths.every((value) => value !== null);
  const dormant = current === 0 && previous === 0 && historyReady && previousMonths.every((value) => value === 0);
  const producedBefore = previousMonths.some((value) => value !== null && value > 0);
  const status: PortfolioInsightStatus = current === null ? 'unknown'
    : dormant ? 'dormant'
      : current === 0 && ((previous !== null && previous > 0) || producedBefore) ? 'stopped'
        : previous === null ? 'unknown'
          : current > 0 && previous === 0 ? 'new'
            : delta === null ? 'unknown'
              : delta < -15 ? 'slowing' : delta >= 15 ? 'growing' : 'healthy';
  const attention = ['stopped', 'slowing', 'dormant'].includes(status);
  // A signal for investigation, not a conversion rate or a causal diagnosis.
  const opportunity = current !== null && current <= 2 && store.transactions !== null && store.transactions >= 300;
  const gap = current !== null && previous !== null ? Math.max(0, previous - current) : null;
  return { status, delta, attention, opportunity, gap };
}

/** One count per group, irrespective of the number of stores in an agency. */
export function summarizePortfolioInsights(stores: PortfolioInsightStore[]) {
  const counts: Record<PortfolioInsightGroup, number> = { declining: 0, dormant: 0, healthy: 0, new: 0, unknown: 0 };
  for (const store of stores) {
    const status = analyzePortfolioStore(store).status;
    const group = status === 'stopped' || status === 'slowing' ? 'declining'
      : status === 'growing' || status === 'healthy' ? 'healthy' : status;
    counts[group] += 1;
  }
  return PORTFOLIO_INSIGHT_GROUPS.map((group) => ({ ...group, count: counts[group.id] }));
}

export function selectPortfolioInsights(stores: PortfolioInsightStore[], filter: PortfolioInsightFilter, search: string, sort: PortfolioInsightSort) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const term = normalize(search.trim());
  return stores.filter((store) => {
    const insight = analyzePortfolioStore(store);
    const matches = filter === 'all' || (filter === 'attention' && insight.attention)
      || (filter === 'opportunity' && insight.opportunity) || (filter === 'dormant' && insight.status === 'dormant')
      || (filter === 'healthy' && ['healthy', 'growing', 'new'].includes(insight.status));
    return matches && normalize(`${store.id} ${store.name} ${store.municipality} ${store.agencyId} ${store.agencyName}`).includes(term);
  }).sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id, 'pt-BR', { numeric: true });
    if (sort === 'name') return byName;
    const ai = analyzePortfolioStore(a); const bi = analyzePortfolioStore(b);
    if (sort === 'priority') return INSIGHT_STATUS[ai.status].order - INSIGHT_STATUS[bi.status].order
      || (bi.gap ?? -1) - (ai.gap ?? -1) || byName;
    const av = sort === 'decline' ? ai.delta : sort === 'transactions' ? a.transactions : a.current;
    const bv = sort === 'decline' ? bi.delta : sort === 'transactions' ? b.transactions : b.current;
    // Missing data and zero-base comparisons stay last in either direction.
    const unavailable = Number(av === null) - Number(bv === null);
    if (unavailable) return unavailable;
    return (av !== null && bv !== null ? (sort === 'decline' || sort === 'least_production' ? av - bv : bv - av) : 0) || byName;
  });
}
