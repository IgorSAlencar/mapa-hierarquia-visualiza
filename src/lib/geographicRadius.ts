import { straightLineKm } from '../../shared/territoryRadius.js';
import type { SqlMapPoint } from './mapDataApi';

export function radiusFeatureCollection(
  focus: { center: [number, number]; radiusKm: number } | null
): GeoJSON.FeatureCollection {
  if (!focus || !Number.isFinite(focus.radiusKm) || focus.radiusKm <= 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  const [centerLng, centerLat] = focus.center;
  const earthRadiusKm = 6371.0088;
  const angularDistance = focus.radiusKm / earthRadiusKm;
  const centerLatRad = (centerLat * Math.PI) / 180;
  const centerLngRad = (centerLng * Math.PI) / 180;
  const ring: [number, number][] = [];

  for (let index = 0; index < 96; index += 1) {
    const bearing = (index / 96) * Math.PI * 2;
    const latitude = Math.asin(
      Math.sin(centerLatRad) * Math.cos(angularDistance) +
      Math.cos(centerLatRad) * Math.sin(angularDistance) * Math.cos(bearing)
    );
    const longitude = centerLngRad + Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(centerLatRad),
      Math.cos(angularDistance) - Math.sin(centerLatRad) * Math.sin(latitude)
    );
    ring.push([(longitude * 180) / Math.PI, (latitude * 180) / Math.PI]);
  }

  ring.push(ring[0]);
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { radius_km: focus.radiusKm },
      geometry: { type: 'Polygon', coordinates: [ring] },
    }],
  };
}

// Compute once per filtered dataset. Moving the slider only changes the cutoff.
export function storeDistances(center: [number, number], points: SqlMapPoint[]) {
  const stores = new Map<string, number>();
  for (const point of points) {
    const id = String(point.chaveLoja ?? '').trim() || point.id;
    if (point.kind !== 'loja' || !id || stores.has(id)) continue;
    const [lng, lat] = point.lngLat;
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) continue;
    stores.set(id, straightLineKm(center, point.lngLat));
  }
  return [...stores.values()].sort((a, b) => a - b);
}

export function countStoresWithinKm(distances: number[], radiusKm: number) {
  let low = 0, high = distances.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (distances[middle] <= radiusKm + 1e-9) low = middle + 1;
    else high = middle;
  }
  return low;
}
