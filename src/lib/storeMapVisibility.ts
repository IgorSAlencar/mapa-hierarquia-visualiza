const businessDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

export function storeMapDate(now = new Date()) {
  return businessDate.format(now);
}

// O BACEN informa uma data civil. Converter a meia-noite UTC para hora local
// anteciparia o encerramento em um dia.
export function isStoreClosed(date?: string | null, today = storeMapDate()) {
  return Boolean(date && date.slice(0, 10) <= today);
}

export function isActivePortfolioStore(
  store: { hasPortfolioActivity?: boolean; dataEncerramentoBacen?: string | null },
  today = storeMapDate(),
) {
  return store.hasPortfolioActivity === true && !isStoreClosed(store.dataEncerramentoBacen, today);
}
