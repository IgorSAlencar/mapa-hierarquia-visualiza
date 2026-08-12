export interface RouteStoreClosureData {
  dataEncerramentoBacen?: unknown;
}

/** Lojas encerradas no BACEN nunca podem participar da montagem de roteiro. */
export function isStoreOpenForRoute(
  store: RouteStoreClosureData | null | undefined
): boolean {
  return store != null && store.dataEncerramentoBacen == null;
}
