import type { CommercialSeatLevel, SqlMapPoint } from './mapDataApi';
import type { TerritoryItem } from './territoryApi';

/** Reuse commercial seat markers, scoped and colored by the visible territories. */
export function territoryOverlaySeats(items: readonly TerritoryItem[], managerKeys: readonly number[], seats: readonly SqlMapPoint[],
  levels: readonly CommercialSeatLevel[] = ['supervisor'], colorByManager?: ReadonlyMap<number, string>): SqlMapPoint[] {
  const visible = new Set(managerKeys);
  const colors = new Map(items.filter(item => visible.has(item.chaveSupervisao))
    .map(item => [item.chaveSupervisao, colorByManager?.get(item.chaveSupervisao) ?? item.color]));
  const managers = seats.filter(point => point.commercialLevel === 'supervisor' && colors.has(Number(point.chaveEntidade)));
  const coordinators = new Set(managers.map(point => Number(point.chaveCoordenacao)).filter(key => Number.isSafeInteger(key) && key > 0));
  const areaManagers = new Set(managers.map(point => Number(point.chaveGerenciaArea)).filter(key => Number.isSafeInteger(key) && key > 0));
  return seats.filter(point => point.kind === 'supervisor' && point.commercialLevel && levels.includes(point.commercialLevel)
    && (point.commercialLevel === 'supervisor' ? colors.has(Number(point.chaveEntidade))
      : point.commercialLevel === 'coordenador' ? coordinators.has(Number(point.chaveEntidade)) : areaManagers.has(Number(point.chaveEntidade)))
    && point.lngLat.every(Number.isFinite))
    .map(point => point.commercialLevel === 'supervisor' ? { ...point, seatColor: colors.get(Number(point.chaveEntidade))! } : point);
}

function pointKey(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const number = Number(raw);
  return Number.isSafeInteger(number) ? String(number) : raw;
}

/** Uses the territory snapshot as the point universe and the standard API for marker details. */
export function territoryOverlayPoints(
  collection: GeoJSON.FeatureCollection | undefined,
  managerKey: number | readonly number[] | null,
  kind: 'loja' | 'agencia',
  details: SqlMapPoint[] = [],
): SqlMapPoint[] {
  if (managerKey == null) return [];
  const managerKeys = new Set(typeof managerKey === 'number' ? [managerKey] : managerKey);
  const detailByKey = new Map(details.filter((point) => point.kind === kind).map((point) => [
    pointKey(kind === 'loja' ? point.chaveLoja : point.codAg), point,
  ]));
  const points = new Map<string, SqlMapPoint>();
  for (const feature of collection?.features ?? []) {
    if (feature.geometry.type !== 'Point' || !managerKeys.has(Number(feature.properties?.chave_supervisao))) continue;
    const key = pointKey(feature.properties?.id);
    const [lng, lat] = feature.geometry.coordinates;
    if (!key || !Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const detail = detailByKey.get(key);
    points.set(key, {
      ...detail,
      id: detail?.id ?? `sql-${kind}-${key}`,
      nome: detail?.nome ?? String(feature.properties?.nome ?? key),
      kind,
      lngLat: [lng, lat],
      codAg: detail?.codAg ?? String(feature.properties?.codAg ?? (kind === 'agencia' ? key : '')),
      gerenteComercial: detail?.gerenteComercial ?? feature.properties?.gerenteComercial,
      descSupervisao: detail?.descSupervisao ?? feature.properties?.descSupervisao,
      ...(kind === 'loja' ? {
        chaveLoja: key, tipoPosto: detail?.tipoPosto ?? feature.properties?.tipoPosto ?? 'Varejo',
        hasPortfolioActivity: detail?.hasPortfolioActivity ?? feature.properties?.hasPortfolioActivity === true,
        dataEncerramentoBacen: detail?.dataEncerramentoBacen ?? feature.properties?.dataEncerramentoBacen,
        dataBloqueio: detail?.dataBloqueio ?? feature.properties?.dataBloqueio,
      } : { codAg: key }),
    });
  }
  return [...points.values()];
}
