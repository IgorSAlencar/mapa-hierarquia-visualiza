import type { GeoJSON, Geometry, Position } from 'geojson';

// Mesma simplificação para contorno, clip e máscara: evita bordas divergentes.
// O GeoJSON original é preservado; o detalhamento cresce com o zoom nos tiles.
export const BRAZIL_CUTOUT_SOURCE_OPTIONS = { tolerance: 0.375 } as const;

export interface GeometrySummary {
  features: number;
  vertices: number;
  largestRing: number;
  largestPolygon: number;
}

const geometrySummaries = new WeakMap<Geometry, Omit<GeometrySummary, 'features'>>();

function geometrySummary(geometry: Geometry): Omit<GeometrySummary, 'features'> {
  const cached = geometrySummaries.get(geometry);
  if (cached) return cached;
  const result = { vertices: 0, largestRing: 0, largestPolygon: 0 };
  const addPolygon = (rings: Position[][]) => {
    const vertices = rings.reduce((sum, ring) => sum + ring.length, 0);
    result.vertices += vertices;
    result.largestPolygon = Math.max(result.largestPolygon, vertices);
    for (const ring of rings) result.largestRing = Math.max(result.largestRing, ring.length);
  };
  switch (geometry.type) {
    case 'Polygon': addPolygon(geometry.coordinates); break;
    case 'MultiPolygon': geometry.coordinates.forEach(addPolygon); break;
    case 'GeometryCollection':
      for (const child of geometry.geometries) {
        const summary = geometrySummary(child);
        result.vertices += summary.vertices;
        result.largestRing = Math.max(result.largestRing, summary.largestRing);
        result.largestPolygon = Math.max(result.largestPolygon, summary.largestPolygon);
      }
      break;
    case 'Point': result.vertices = 1; break;
    case 'MultiPoint':
    case 'LineString': result.vertices = geometry.coordinates.length; break;
    case 'MultiLineString':
      result.vertices = geometry.coordinates.reduce((sum, line) => sum + line.length, 0);
      break;
  }
  geometrySummaries.set(geometry, result);
  return result;
}

/** Conta coordenadas de entrada, não os vértices adicionais gerados pelo renderer. */
export function summarizeMapGeometry(data: GeoJSON): GeometrySummary {
  const result: GeometrySummary = { features: 0, vertices: 0, largestRing: 0, largestPolygon: 0 };
  const add = (geometry: Geometry | null) => {
    result.features += 1;
    if (!geometry) return;
    const summary = geometrySummary(geometry);
    result.vertices += summary.vertices;
    result.largestRing = Math.max(result.largestRing, summary.largestRing);
    result.largestPolygon = Math.max(result.largestPolygon, summary.largestPolygon);
  };
  if (data.type === 'FeatureCollection') data.features.forEach((feature) => add(feature.geometry));
  else if (data.type === 'Feature') add(data.geometry);
  else add(data);
  return result;
}
