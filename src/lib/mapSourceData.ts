import type mapboxgl from 'mapbox-gl';
import type { Feature, GeoJSON, Geometry } from 'geojson';
import { recordMapSourceUpdate } from './mapDiagnostics';

type SourceSnapshot = string | Array<{ geometry: Geometry | string | null; metadata: string }>;
const snapshots = new WeakMap<mapboxgl.GeoJSONSource, SourceSnapshot>();

/** Registra a carga inicial para não reenviar os mesmos dados no primeiro efeito. */
export function addMapSource(map: mapboxgl.Map, id: string, options: mapboxgl.SourceSpecification): void {
  map.addSource(id, options);
  if (options.type !== 'geojson' || options.data == null) return;
  const source = map.getSource(id) as mapboxgl.GeoJSONSource;
  snapshots.set(source, snapshotData(options.data));
  recordMapSourceUpdate(id, options.data, false);
}

function snapshotFeature(feature: Feature) {
  return {
    // Pontos são reconstruídos pelos filtros. Comparar suas poucas coordenadas
    // evita reenvio mesmo quando a referência muda; polígonos ficam por referência.
    geometry: feature.geometry?.type === 'Point' ? JSON.stringify(feature.geometry) : feature.geometry,
    metadata: JSON.stringify([feature.id, feature.bbox, feature.properties]),
  };
}

function snapshotData(data: GeoJSON | string): SourceSnapshot {
  if (typeof data === 'string') return data;
  if (data.type === 'FeatureCollection') return data.features.map(snapshotFeature);
  if (data.type === 'Feature') return [snapshotFeature(data)];
  return [{ geometry: data, metadata: '' }];
}

/**
 * Evita serializar/reprocessar a malha inteira para props iguais ou limpezas
 * repetidas. As geometrias devem ser imutáveis; só suas referências são comparadas.
 * Todos os escritores da fonte precisam passar por esta função.
 * O cache é por instância de fonte: trocar o estilo nunca perde a restauração.
 */
export function setMapSourceData(
  source: mapboxgl.GeoJSONSource | undefined | null,
  data: GeoJSON | string,
): boolean {
  if (!source) return false;
  const previous = snapshots.get(source);
  const next = snapshotData(data);
  const unchanged = typeof next === 'string'
    ? previous === next
    : Array.isArray(previous) && previous.length === next.length && next.every((feature, index) =>
        feature.geometry === previous[index].geometry && feature.metadata === previous[index].metadata
      );
  if (!unchanged) {
    source.setData(data);
    snapshots.set(source, next);
  }
  recordMapSourceUpdate(source.id, data, unchanged);
  return !unchanged;
}
