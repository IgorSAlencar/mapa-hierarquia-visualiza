import type { PortfolioInsightStore } from '../lib/portfolioInsights';

/** Entirely fictional portfolio, isolated from real portfolio and map data. */
export const PORTFOLIO_INSIGHTS_DEMO = {
  reference: '22/11/2026',
  period: 'Novembro de 2026',
  businessDays: 13,
  totalBusinessDays: 19,
  previousPeriod: 'Outubro',
  historyLabels: ['Ago', 'Set', 'Out'],
  stores: [
    { id: '465', name: 'Osasco Centro', municipality: 'Osasco/SP', agencyId: '705', agencyName: 'Colômbia', current: 18, previousComparable: 45, previousMonths: [58, 62, 65], transactions: 940, previousTransactions: 860, businessDaysSinceAccount: 4 },
    { id: '4885', name: 'São Bernardo Centro', municipality: 'São Bernardo do Campo/SP', agencyId: '705', agencyName: 'Colômbia', current: 0, previousComparable: 28, previousMonths: [34, 38, 40], transactions: 680, previousTransactions: 640, businessDaysSinceAccount: 17 },
    { id: '5719', name: 'Sé', municipality: 'São Paulo/SP', agencyId: '705', agencyName: 'Colômbia', current: 0, previousComparable: 0, previousMonths: [0, 0, 0], transactions: 420, previousTransactions: 390, businessDaysSinceAccount: null },
    { id: '8989', name: 'Carapicuíba Centro', municipality: 'Carapicuíba/SP', agencyId: '705', agencyName: 'Colômbia', current: 44, previousComparable: 40, previousMonths: [48, 55, 58], transactions: 780, previousTransactions: 750, businessDaysSinceAccount: 0 },
    { id: '3210', name: 'Barão Geraldo', municipality: 'Campinas/SP', agencyId: '595', agencyName: 'Barão de Itapura', current: 64, previousComparable: 46, previousMonths: [60, 63, 68], transactions: 1120, previousTransactions: 980, businessDaysSinceAccount: 0 },
    { id: '3211', name: 'Taquaral', municipality: 'Campinas/SP', agencyId: '595', agencyName: 'Barão de Itapura', current: 12, previousComparable: 24, previousMonths: [35, 34, 36], transactions: 350, previousTransactions: 420, businessDaysSinceAccount: 3 },
    { id: '6201', name: 'Jabaquara', municipality: 'São Paulo/SP', agencyId: '619', agencyName: 'Avenida Cupecê', current: 26, previousComparable: 24, previousMonths: [30, 33, 35], transactions: 520, previousTransactions: 505, businessDaysSinceAccount: 1 },
    { id: '6202', name: 'Vila Santa Catarina', municipality: 'São Paulo/SP', agencyId: '619', agencyName: 'Avenida Cupecê', current: 9, previousComparable: 0, previousMonths: [0, 0, 0], transactions: 260, previousTransactions: 200, businessDaysSinceAccount: 0 },
  ] satisfies PortfolioInsightStore[],
};
