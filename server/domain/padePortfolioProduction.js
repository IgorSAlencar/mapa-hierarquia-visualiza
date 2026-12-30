// Availability belongs to the source month, not to each store's sparse rows.
export function portfolioProductionWindow(period) {
  const [year, month] = period.split('-').map(Number);
  const shift = (offset) => {
    const date = new Date(Date.UTC(year, month - 1 + offset, 1));
    return date.getUTCFullYear() * 100 + date.getUTCMonth() + 1;
  };
  const monthly = shift(0);
  const accumulated = Array.from({ length: month }, (_, i) => year * 100 + i + 1);
  const history = Array.from({ length: 4 }, (_, i) => shift(-i));
  return { monthly, accumulated, history, start: Math.min(accumulated[0], history[3]) };
}

export function attachPortfolioProduction(portfolio, period, rows, availablePeriods, failed = false, indicator = 270) {
  const window = portfolioProductionWindow(period);
  const available = new Set(availablePeriods.map(Number));
  const monthlyReady = !failed && available.has(window.monthly);
  const accumulatedReady = !failed && window.accumulated.every((month) => available.has(month));
  const historyReady = !failed && window.history.every((month) => available.has(month));
  const index = new Map();
  for (const row of rows) {
    const key = `${String(row.storeId).trim()}:${Number(row.period)}`;
    index.set(key, (index.get(key) ?? 0) + Number(row.value));
  }
  const summarize = (stores, view) => {
    const ready = view === 'monthly' ? monthlyReady : accumulatedReady;
    return {
      value: ready ? stores.reduce((sum, store) => sum + store.production[view], 0) : null,
      producing: ready ? stores.filter((store) => store.production[view] !== 0).length : 0,
      zero: ready ? stores.filter((store) => store.production[view] === 0).length : 0,
      unavailable: ready ? 0 : stores.length,
    };
  };
  const agencies = portfolio.agencies.map((agency) => {
    const stores = agency.stores.map((store) => {
      const value = (month) => index.get(`${store.id}:${month}`) ?? 0;
      return { ...store, production: {
        monthly: monthlyReady ? value(window.monthly) : null,
        accumulated: accumulatedReady ? window.accumulated.reduce((sum, month) => sum + value(month), 0) : null,
        recentProduction: historyReady ? window.history.slice(1).some((month) => value(month) !== 0) : null,
        months: window.accumulated.map((month) => ({ period: month, value: !failed && available.has(month) ? value(month) : null })),
      } };
    });
    return { ...agency, stores, production: { monthly: summarize(stores, 'monthly'), accumulated: summarize(stores, 'accumulated') } };
  });
  const stores = agencies.flatMap((agency) => agency.stores);
  return { ...portfolio, agencies, production: {
    indicator, period, monthlyReady, accumulatedReady, historyReady, failed,
    monthly: summarize(stores, 'monthly'), accumulated: summarize(stores, 'accumulated'),
  } };
}
