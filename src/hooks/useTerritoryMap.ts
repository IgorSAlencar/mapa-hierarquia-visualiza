import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import mapboxgl from 'mapbox-gl';
import type { SharedTerritory, TerritoryFocus, TerritoryMapState } from '@/lib/territoryApi';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const LAYERS = ['territory-fill', 'territory-shared-fill', 'territory-line', 'territory-focus-line', 'territory-store-points', 'territory-agency-points'];

export function useTerritoryMap({ mapRef, version, state, focus, expanded, onShared, onError }: {
  mapRef: RefObject<mapboxgl.Map | null>; version: number; state: TerritoryMapState | null;
  focus: TerritoryFocus | null; expanded: boolean;
  onShared?: (shared: SharedTerritory | null) => void; onError?: (message: string | null) => void;
}) {
  const callbacks = useRef({ onShared, onError });
  callbacks.current = { onShared, onError };
  const visible = useMemo(() => {
    const selected = new Set(state?.selectedKeys ?? []);
    return {
      areas: { type: 'FeatureCollection', features: state?.data?.areas.features.filter((feature) => selected.has(Number(feature.properties?.chave_supervisao))) ?? [] } as GeoJSON.FeatureCollection,
      shared: { type: 'FeatureCollection', features: state?.data?.sharedMunicipalities.features.filter((feature) => {
        const keys = feature.properties?.managerKeys as number[];
        return keys?.filter((key) => selected.has(key)).length > 1;
      }) ?? [] } as GeoJSON.FeatureCollection,
      stores: { type: 'FeatureCollection', features: state?.data?.storePoints?.features.filter((feature) => selected.has(Number(feature.properties?.chave_supervisao)) && Number(feature.properties?.chave_supervisao) === focus?.key) ?? [] } as GeoJSON.FeatureCollection,
      agencies: { type: 'FeatureCollection', features: state?.data?.agencyPoints?.features.filter((feature) => selected.has(Number(feature.properties?.chave_supervisao)) && Number(feature.properties?.chave_supervisao) === focus?.key) ?? [] } as GeoJSON.FeatureCollection,
    };
  }, [state, focus?.key]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
    const write = (id: string, data: GeoJSON.FeatureCollection) => (map.getSource(id) as mapboxgl.GeoJSONSource | undefined)?.setData(data);
    if (!state) {
      write('territory-areas', EMPTY); write('territory-shared', EMPTY);
      write('territory-stores', EMPTY); write('territory-agencies', EMPTY);
      for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      return;
    }
    try {
      for (const id of ['territory-areas', 'territory-shared', 'territory-stores', 'territory-agencies']) {
        if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
      }
      if (!map.hasImage('territory-hatch')) {
        const size = 8;
        const data = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const at = (y * size + x) * 4;
          data[at] = 30; data[at + 1] = 41; data[at + 2] = 59;
          data[at + 3] = (x + y) % size < 2 ? 155 : 0;
        }
        map.addImage('territory-hatch', { width: size, height: size, data });
      }
      const before = map.getLayer('region-overlay-agencias') ? 'region-overlay-agencias' : undefined;
      if (!map.getLayer('territory-fill')) map.addLayer({ id: 'territory-fill', type: 'fill', source: 'territory-areas', paint: { 'fill-color': ['get', 'compare_color'], 'fill-opacity': 0.08 } }, before);
      if (!map.getLayer('territory-shared-fill')) map.addLayer({ id: 'territory-shared-fill', type: 'fill', source: 'territory-shared', paint: { 'fill-pattern': 'territory-hatch', 'fill-opacity': 0.8 } }, before);
      if (!map.getLayer('territory-line')) map.addLayer({ id: 'territory-line', type: 'line', source: 'territory-areas', paint: { 'line-color': ['get', 'compare_color'], 'line-opacity': 0.6, 'line-width': 1.4 } }, before);
      if (!map.getLayer('territory-focus-line')) map.addLayer({ id: 'territory-focus-line', type: 'line', source: 'territory-areas', filter: ['==', ['get', 'chave_supervisao'], -1], paint: { 'line-color': '#900F15', 'line-width': 3 } }, before);
      if (!map.getLayer('territory-store-points')) map.addLayer({ id: 'territory-store-points', type: 'circle', source: 'territory-stores', paint: { 'circle-radius': 4.5, 'circle-color': '#CC092F', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } });
      if (!map.getLayer('territory-agency-points')) map.addLayer({ id: 'territory-agency-points', type: 'circle', source: 'territory-agencies', paint: { 'circle-radius': 6, 'circle-color': '#52525b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.8 } });
      write('territory-areas', visible.areas); write('territory-shared', visible.shared);
      write('territory-stores', visible.stores); write('territory-agencies', visible.agencies);
      for (const id of LAYERS) map.setLayoutProperty(id, 'visibility', 'visible');
      callbacks.current.onError?.(null);
    } catch (error) {
      console.error('Falha ao desenhar territórios:', error);
      callbacks.current.onError?.('Não foi possível desenhar os territórios. Tente atualizar.');
    }
    };
    if (map.isStyleLoaded()) sync();
    else map.once('idle', sync);
    return () => { map.off('idle', sync); };
  }, [mapRef, version, state, visible]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !state) return;
    const click = (event: mapboxgl.MapLayerMouseEvent) => {
      const props = event.features?.[0]?.properties;
      if (!props) return;
      const keys = typeof props.managerKeys === 'string' ? JSON.parse(props.managerKeys) : props.managerKeys;
      callbacks.current.onShared?.({ municipalityCode: String(props.municipalityCode), managerKeys: keys });
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    map.on('click', 'territory-shared-fill', click);
    map.on('mouseenter', 'territory-shared-fill', enter);
    map.on('mouseleave', 'territory-shared-fill', leave);
    return () => {
      map.off('click', 'territory-shared-fill', click);
      map.off('mouseenter', 'territory-shared-fill', enter);
      map.off('mouseleave', 'territory-shared-fill', leave);
    };
  }, [mapRef, version, state]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !state) return;
    const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: true });
    const layers = ['territory-store-points', 'territory-agency-points'];
    const click = (event: mapboxgl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const container = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = feature.layer.id === 'territory-store-points' ? 'Loja ativa' : 'Agência';
      const name = document.createElement('div');
      name.textContent = String(feature.properties?.nome ?? '');
      container.append(title, name);
      popup.setLngLat(feature.geometry.coordinates as [number, number]).setDOMContent(container).addTo(map);
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    for (const layer of layers) {
      map.on('click', layer, click);
      map.on('mouseenter', layer, enter);
      map.on('mouseleave', layer, leave);
    }
    return () => {
      popup.remove();
      for (const layer of layers) {
        map.off('click', layer, click);
        map.off('mouseenter', layer, enter);
        map.off('mouseleave', layer, leave);
      }
    };
  }, [mapRef, version, state]);

  const lastFit = useRef('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !state) { lastFit.current = ''; return; }
    const fit = () => {
    if (!map.getLayer('territory-focus-line')) return;
    map.setFilter('territory-focus-line', ['==', ['get', 'chave_supervisao'], focus?.key ?? -1]);
    const fitKey = `${version}:${state.data?.generatedAt}:${focus?.tick ?? 0}`;
    if (fitKey === lastFit.current) return;
    const features = focus ? visible.areas.features.filter((f) => Number(f.properties?.chave_supervisao) === focus.key) : visible.areas.features;
    if (!features.length && !focus) return;
    const bounds = new mapboxgl.LngLatBounds();
    const extend = (value: unknown) => {
      if (!Array.isArray(value)) return;
      if (typeof value[0] === 'number' && typeof value[1] === 'number') bounds.extend([value[0], value[1]]);
      else value.forEach(extend);
    };
    features.forEach((feature) => { if ('coordinates' in feature.geometry) extend(feature.geometry.coordinates); });
    if (focus) [...visible.stores.features, ...visible.agencies.features].forEach((feature) => {
      if (feature.geometry.type === 'Point') extend(feature.geometry.coordinates);
    });
    if (bounds.isEmpty()) return;
    const width = map.getContainer().clientWidth;
    lastFit.current = fitKey;
    map.fitBounds(bounds, { padding: { top: 48, bottom: 48, left: expanded && width >= 768 ? 442 : 32, right: 64 }, maxZoom: 10, duration: 650 });
    };
    if (map.getLayer('territory-focus-line')) fit();
    else map.once('idle', fit);
    return () => { map.off('idle', fit); };
  }, [mapRef, version, state, focus, visible, expanded]);
}
