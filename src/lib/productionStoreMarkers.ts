import type { ProductionHeatmapStoreRow, SqlMapPoint } from './mapDataApi';
import type { PlannerPriorityBand } from './plannerPriorityBadges';

/** Mesma janela do ranking: mês consultado (M0) e os três anteriores. */
export function productionStorePriorityBand(store: ProductionHeatmapStoreRow): PlannerPriorityBand {
  const produced = typeof store.hasProduction === 'boolean' ? store.hasProduction : (Number(store.value) || 0) !== 0;
  return produced ? 'baixa' : store.hasProductionLast4Months ? 'media' : 'alta';
}

export function productionStoresToMapPoints(stores: ProductionHeatmapStoreRow[]): SqlMapPoint[] {
  const points = new Map<string, SqlMapPoint>();
  for (const store of stores) {
    const key = String(store.chaveLoja ?? '').trim();
    const lng = Number(store.lng);
    const lat = Number(store.lat);
    if (!key || store.lng == null || store.lat == null || !Number.isFinite(lng) || !Number.isFinite(lat)
      || Math.abs(lng) > 180 || Math.abs(lat) > 90 || (lng === 0 && lat === 0)) continue;
    points.set(key, {
      id: `sql-loja-${key}`, nome: store.nome || 'Loja', kind: 'loja', lngLat: [lng, lat],
      chaveLoja: key, codAg: store.codAg, nomeAg: store.nomeAg, municipio: store.municipalityName,
      uf: store.uf, tipoPosto: store.tipoPosto, segmento: store.segmento,
      hasPortfolioActivity: store.hasPortfolioActivity,
      dataEncerramentoBacen: store.dataEncerramentoBacen ?? null, dataBloqueio: store.dataBloqueio ?? null,
    });
  }
  return [...points.values()];
}

export function productionStoreClassifications(stores: ProductionHeatmapStoreRow[]): Record<string, PlannerPriorityBand> {
  return Object.fromEntries(stores.map(store => [`sql-loja-${String(store.chaveLoja).trim()}`, productionStorePriorityBand(store)]));
}

/** Conta exatamente as lojas com marker, após os filtros geográficos e de tipo. */
export function productionMarkerCounts(points: SqlMapPoint[], classifications: Record<string, PlannerPriorityBand>) {
  // Histórico incompleto mantém a loja no total, sem inferir uma cor.
  const counts = { total: points.length, alta: 0, media: 0, baixa: 0 };
  for (const point of points) {
    const band = classifications[point.id];
    if (!band) continue;
    counts[band] += 1;
  }
  return counts;
}
