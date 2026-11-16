export function isRoutePendingNotification(row) {
  return row.ROTEIRO_ID != null
    && ['TRATATIVA_PENDENTE', 'ATRASO_TRATATIVA_EQUIPE'].includes(row.TIPO);
}

export function routePendingActions(row) {
  return row.TIPO === 'ATRASO_TRATATIVA_EQUIPE'
    ? ['VER_ROTEIRO'] : ['VER_ROTEIRO', 'ADIAR_LEMBRETE'];
}

export function routePendingSummary(row) {
  const pending = Number(row.PENDING_STORE_COUNT);
  const total = row.ROUTE_STORE_COUNT == null ? null : Number(row.ROUTE_STORE_COUNT);
  const date = row.ROTEIRO_DATA == null ? ''
    : new Date(row.ROTEIRO_DATA).toISOString().slice(0, 10).split('-').reverse().join('/');
  const route = row.ROTEIRO_NOME ? `“${row.ROTEIRO_NOME}”` : 'de visitas';
  const quantity = total == null ? `${pending} ${pending === 1 ? 'loja' : 'lojas'}`
    : `${pending} de ${total} ${total === 1 ? 'loja' : 'lojas'}`;
  return {
    title: 'Tratativas pendentes no roteiro',
    message: `O roteiro ${route}${date ? ` de ${date}` : ''} tem ${quantity} sem tratativa registrada.`,
    pendingStoreCount: pending,
    totalStoreCount: total,
  };
}
