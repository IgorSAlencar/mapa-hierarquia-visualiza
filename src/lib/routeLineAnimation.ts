import type mapboxgl from 'mapbox-gl';

const DURATION_MS = 5000;

interface RouteAnimationState {
  source: mapboxgl.GeoJSONSource;
  paths: GeoJSON.Position[][];
  frame?: number;
}

function samePath(a: GeoJSON.Position[], b: GeoJSON.Position[]) {
  return a === b || (a.length === b.length && a.every(([lng, lat], i) =>
    lng === b[i][0] && lat === b[i][1]));
}

/** A fonte precisa de lineMetrics. O Mapbox recorta a linha por distância,
 * mantendo o GeoJSON, os marcadores e as cores intactos durante a animação. */
export function createRouteLineAnimation(sourceId: string, ...layerIds: string[]) {
  const states = new WeakMap<mapboxgl.Map, RouteAnimationState>();

  function clear(map: mapboxgl.Map) {
    const state = states.get(map);
    if (state?.frame != null) cancelAnimationFrame(state.frame);
    states.delete(map);
  }

  function sync(map: mapboxgl.Map, data: GeoJSON.FeatureCollection) {
    const source = map.getSource<mapboxgl.GeoJSONSource>(sourceId);
    const paths = data.features.flatMap(({ geometry }) =>
      geometry.type === 'LineString' && geometry.coordinates.length > 1 ? [geometry.coordinates] : []);
    if (!source || !paths.length) return clear(map);

    const previous = states.get(map);
    // O idle, a seleção de uma parada e novas respostas do mesmo lote de
    // sedes não devem fazer as linhas já visíveis voltarem à origem.
    if (previous?.source === source && previous.paths.length <= paths.length &&
        previous.paths.every((path, i) => samePath(path, paths[i]))) {
      previous.paths = paths;
      return;
    }
    clear(map);
    const state: RouteAnimationState = { source, paths };
    states.set(map, state);
    const trim = (progress: number) => {
      const hidden: [number, number] = progress < 1 ? [progress, 1] : [0, 0];
      for (const id of layerIds) map.setPaintProperty(id, 'line-trim-offset', hidden);
    };
    if (typeof requestAnimationFrame !== 'function' ||
        globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      trim(1);
      return;
    }

    let start: number | undefined;
    const draw = (now: number) => {
      try {
        if (map.getSource(sourceId) !== source || !layerIds.every(id => map.getLayer(id))) {
          clear(map);
          return;
        }
        start ??= now;
        const t = Math.min(1, (now - start) / DURATION_MS);
        // Acelera e desacelera suavemente nas extremidades.
        trim(t * t * (3 - 2 * t));
        state.frame = t < 1 ? requestAnimationFrame(draw) : undefined;
      } catch {
        // O mapa pode ter sido descartado entre dois frames.
        clear(map);
      }
    };
    trim(0);
    state.frame = requestAnimationFrame(draw);
  }

  return { sync, clear };
}
