import type { FeatureCollection } from 'geojson';

/** O foco em um marcador já aproxima a câmera até o zoom 9. */
export const MARKER_DETAIL_ZOOM = 9;

type Pixel = { x: number; y: number };
type Dot = Pixel & { source: string; index: number };
type Group = Pixel & { kind: string; neighbors?: Map<string, Dot[]> };

// A sede e a agência podem ocupar o mesmo lugar, com o gerente por cima.
function markerKind(feature: GeoJSON.Feature): string {
  const kind = feature.properties?.kind;
  return kind === 'supervisor' || kind === 'pessoa' ? 'agencia' : kind;
}

export function hasDistinctMarkerKinds(sources: Map<string, FeatureCollection>): boolean {
  let first: string | undefined;
  for (const data of sources.values()) {
    for (const feature of data.features) {
      const kind = markerKind(feature);
      first ??= kind;
      if (kind !== first) return true;
    }
  }
  return false;
}

/**
 * Reserva primeiro os centros reais, depois os seis lugares ao redor de cada
 * centro. A grade limita as buscas aos vizinhos imediatos, mesmo na visão Brasil.
 */
export function spreadMarkers(
  sources: Map<string, FeatureCollection>,
  zoom: number,
  project: (coordinates: [number, number]) => Pixel,
  unproject: (pixel: [number, number]) => [number, number],
): Map<string, FeatureCollection> {
  if (zoom >= MARKER_DETAIL_ZOOM) return sources;
  const result = new Map(sources);
  const groups: Group[] = [];
  const grid = new Map<string, Group[]>();
  // Raios normais da agência e da loja até o zoom de detalhe.
  const radius = zoom <= 6 ? 4 + (zoom - 3) * 2 / 3 : 6 + (zoom - 6) / 2;
  const storeRadius = zoom <= 6 ? 3 + (zoom - 3) / 3 : 4 + (zoom - 6) * 0.375;
  const radiusFor = (kind: string) => kind === 'loja' ? storeRadius : radius;
  // As bordas brancas de 2 px se sobrepõem, sem cobrir os miolos coloridos.
  const spacing = (a: string, b: string) => radiusFor(a) + radiusFor(b) + 2;
  const cell = 2 * radius + 2;
  const insert = (dot: Group) => {
    const key = `${Math.floor(dot.x / cell)},${Math.floor(dot.y / cell)}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(dot);
    else grid.set(key, [dot]);
  };
  const collision = (x: number, y: number, kind: string, mode: 'group' | 'place') => {
    const col = Math.floor(x / cell), row = Math.floor(y / cell);
    for (let i = col - 1; i <= col + 1; i++) {
      for (let j = row - 1; j <= row + 1; j++) {
        const bucket = grid.get(`${i},${j}`);
        if (!bucket) continue;
        for (const other of bucket) {
          const distance = spacing(kind, other.kind);
          const limit = mode === 'group' ? (distance + 2) / 3 : distance - 0.01;
          if ((x - other.x) ** 2 + (y - other.y) ** 2 < limit ** 2) return other;
        }
      }
    }
  };

  for (const [source, data] of sources) {
    for (const [index, feature] of data.features.entries()) {
      if (feature.geometry.type !== 'Point') continue;
      const { x, y } = project(feature.geometry.coordinates as [number, number]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const kind = markerKind(feature);
      const group = collision(x, y, kind, 'group');
      if (!group) {
        insert({ x, y, kind });
        continue;
      }
      if (group.kind === kind) continue;
      if (!group.neighbors) {
        group.neighbors = new Map();
        groups.push(group);
      }
      const dots = group.neighbors.get(kind) ?? [];
      dots.push({ x, y, source, index });
      group.neighbors.set(kind, dots);
    }
  }

  for (const group of groups) {
    // Cada tipo recebe um único deslocamento. Pontos do mesmo tipo mantêm
    // a distância entre si, inclusive quando estão exatamente sobrepostos.
    for (const [kind, dots] of group.neighbors!) {
      const dot = dots[0];
      const distance = spacing(group.kind, kind);
      const slot = Math.round(Math.atan2(dot.y - group.y, dot.x - group.x) / (Math.PI / 3));
      for (const step of [0, 1, -1, 2, -2, 3]) {
        const direction = (slot + step) * Math.PI / 3;
        const x = group.x + distance * Math.cos(direction);
        const y = group.y + distance * Math.sin(direction);
        if (collision(x, y, kind, 'place')) continue;
        insert({ x, y, kind });
        for (const item of dots) {
          const original = sources.get(item.source)!;
          if (result.get(item.source) === original) {
            result.set(item.source, { ...original, features: original.features.slice() });
          }
          const feature = original.features[item.index];
          if (feature.geometry.type !== 'Point') continue;
          const [lng, lat] = feature.geometry.coordinates;
          result.get(item.source)!.features[item.index] = {
            ...feature,
            properties: { ...feature.properties, original_lng: lng, original_lat: lat },
            geometry: { type: 'Point', coordinates: unproject([item.x + (x - dot.x), item.y + (y - dot.y)]) },
          };
        }
        break;
      }
    }
  }
  return result;
}
