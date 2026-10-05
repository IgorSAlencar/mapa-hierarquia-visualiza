import type { BboxQuery } from './mapDataApi.ts';

/** A jornada individual e a gestão da equipe usam o mesmo corredor viário. */
export const PLANNER_ROUTE_CORRIDOR_KM = 20;

export function plannerCorridorBbox(coordinates: [number, number][], radiusKm: number): BboxQuery {
  const lngs = coordinates.map(([lng]) => lng);
  const lats = coordinates.map(([, lat]) => lat);
  const meanLat = lats.reduce((sum, lat) => sum + lat, 0) / Math.max(1, lats.length);
  const latPad = radiusKm / 111;
  const lngPad = radiusKm / Math.max(20, 111 * Math.cos((meanLat * Math.PI) / 180));
  return {
    minLng: Math.min(...lngs) - lngPad, minLat: Math.min(...lats) - latPad,
    maxLng: Math.max(...lngs) + lngPad, maxLat: Math.max(...lats) + latPad,
  };
}

export function distanceToPlannerSegmentKm(point: [number, number], from: [number, number], to: [number, number]): number {
  const meanLatRad = (((from[1] + to[1] + point[1]) / 3) * Math.PI) / 180;
  const kmPerLng = 111 * Math.cos(meanLatRad);
  const project = ([lng, lat]: [number, number]) => [lng * kmPerLng, lat * 111] as [number, number];
  const p = project(point), a = project(from), b = project(to);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function distanceToPlannerRouteKm(point: [number, number], routeCoordinates: [number, number][]): number {
  let shortest = Infinity;
  for (let index = 1; index < routeCoordinates.length; index += 1) {
    shortest = Math.min(shortest, distanceToPlannerSegmentKm(point, routeCoordinates[index - 1], routeCoordinates[index]));
  }
  return shortest;
}
