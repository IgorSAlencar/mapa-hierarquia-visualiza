import type mapboxgl from 'mapbox-gl';
import type { FeatureCollection } from 'geojson';
import { hasDistinctMarkerKinds, MARKER_DETAIL_ZOOM, spreadMarkers } from './markerSpread';
import { setMapSourceData } from './mapSourceData';

// A posição de cada categoria independe da ordem das respostas.
const layers = new Map([
  ['region-overlay-supervisores', 'region-overlay-supervisores-cir'],
  ['structure-people', 'structure-people-circles'],
  ['region-overlay-agencias', 'region-overlay-agencias-cir'],
  ['structure-agencies', 'structure-agencies-point'],
  ['region-overlay-lojas', 'region-overlay-lojas-cir'],
  ['partner-network', 'partner-points'],
]);

type Entry = { source: mapboxgl.GeoJSONSource; data: FeatureCollection };
const layouts = new WeakMap<mapboxgl.Map, ReturnType<typeof createLayout>>();

function createLayout(map: mapboxgl.Map) {
  const entries = new Map<string, Entry>();
  let pending = false;
  let mixed = false;
  let removed = false;
  let lastZoom = map.getZoom();
  let lastPitch = map.getPitch();
  let visibility = '';
  const visibleLayers = () => [...layers].filter(([id, layer]) =>
    entries.has(id) && map.getLayer(layer) && map.getLayoutProperty(layer, 'visibility') !== 'none'
  ).map(([id]) => id);

  const render = () => {
    pending = false;
    if (removed) return;
    lastZoom = map.getZoom();
    lastPitch = map.getPitch();
    const visible = visibleLayers();
    visibility = visible.join(',');
    const originals = new Map<string, FeatureCollection>();
    for (const id of visible) {
      const entry = entries.get(id)!;
      if (map.getSource(id) === entry.source) originals.set(id, entry.data);
    }
    mixed = hasDistinctMarkerKinds(originals);
    const display = mixed ? spreadMarkers(originals, lastZoom,
      coords => map.project(coords), pixel => map.unproject(pixel).toArray()) : originals;
    for (const [id, data] of display) setMapSourceData(entries.get(id)!.source, data);
  };
  const schedule = () => {
    if (pending || removed) return;
    pending = true;
    queueMicrotask(render);
  };
  // Em voos longos, evita que um pequeno deslocamento vire quilômetros na tela.
  map.on('zoom', () => {
    if (!mixed) return;
    const zoom = map.getZoom();
    if ((zoom >= MARKER_DETAIL_ZOOM) !== (lastZoom >= MARKER_DETAIL_ZOOM)
      || (zoom < MARKER_DETAIL_ZOOM && Math.abs(zoom - lastZoom) >= 0.75)) schedule();
  });
  map.on('moveend', () => {
    if (mixed && map.getZoom() < MARKER_DETAIL_ZOOM && (lastZoom !== map.getZoom() || map.getPitch() || lastPitch)) schedule();
  });
  map.on('styledata', () => {
    if (!pending && visibility !== visibleLayers().join(',')) schedule();
  });
  map.once('remove', () => { removed = true; entries.clear(); layouts.delete(map); });
  return { entries, schedule };
}

/** Mantém as coordenadas originais fora da fonte de exibição. Agrupa alterações do mesmo ciclo. */
export function setMarkerSourceData(
  map: mapboxgl.Map,
  source: mapboxgl.GeoJSONSource | undefined,
  data: FeatureCollection,
) {
  if (!source) return;
  if (!layers.has(source.id)) {
    setMapSourceData(source, data);
    return;
  }
  let layout = layouts.get(map);
  if (!layout) {
    layout = createLayout(map);
    layouts.set(map, layout);
  }
  if (data.features.length) layout.entries.set(source.id, { source, data });
  else {
    layout.entries.delete(source.id);
    setMapSourceData(source, data);
  }
  layout.schedule();
}
