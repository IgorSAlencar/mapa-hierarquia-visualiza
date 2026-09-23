import type { SqlMapPoint } from './mapDataApi';

function pointKey(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const number = Number(raw);
  return Number.isSafeInteger(number) ? String(number) : raw;
}

/** Uses the territory snapshot as the point universe and the standard API for marker details. */
export function territoryOverlayPoints(
  collection: GeoJSON.FeatureCollection | undefined,
  managerKey: number | null,
  kind: 'loja' | 'agencia',
  details: SqlMapPoint[] = [],
): SqlMapPoint[] {
  if (managerKey == null) return [];
  const detailByKey = new Map(details.filter((point) => point.kind === kind).map((point) => [
    pointKey(kind === 'loja' ? point.chaveLoja : point.codAg), point,
  ]));
  const points = new Map<string, SqlMapPoint>();
  for (const feature of collection?.features ?? []) {
    if (feature.geometry.type !== 'Point' || Number(feature.properties?.chave_supervisao) !== managerKey) continue;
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
      ...(kind === 'loja' ? { chaveLoja: key } : { codAg: key }),
    });
  }
  return [...points.values()];
}
