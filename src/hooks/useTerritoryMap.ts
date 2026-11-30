import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import mapboxgl from 'mapbox-gl';
import type { SharedTerritory, TerritoryFocus, TerritoryMapState } from '@/lib/territoryApi';
import { territoryKeyAtClick } from '@/lib/territorySelection';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const LAYERS = ['territory-fill', 'territory-shared-fill', 'territory-line', 'territory-focus-line', 'territory-performance-label', 'territory-simulation-links', 'territory-simulation-seats'];

export function useTerritoryMap({ mapRef, version, state, focus, expanded, onSelect, onShared, onError }: {
  mapRef: RefObject<mapboxgl.Map | null>; version: number; state: TerritoryMapState | null;
  focus: TerritoryFocus | null; expanded: boolean;
  onSelect?: (key: number) => void;
  onShared?: (shared: SharedTerritory | null) => void; onError?: (message: string | null) => void;
}) {
  const callbacks = useRef({ focus, onSelect, onShared, onError });
  callbacks.current = { focus, onSelect, onShared, onError };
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
      write('territory-simulation', EMPTY);
      for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      return;
    }
    try {
      for (const id of ['territory-areas', 'territory-shared', 'territory-simulation']) {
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
      const before = ['region-overlay-lojas-cir', 'region-overlay-agencias-cir'].find((id) => map.getLayer(id));
      if (!map.getLayer('territory-fill')) map.addLayer({ id: 'territory-fill', type: 'fill', source: 'territory-areas', paint: { 'fill-color': ['get', 'compare_color'], 'fill-opacity': 0.18 } }, before);
      if (!map.getLayer('territory-shared-fill')) map.addLayer({ id: 'territory-shared-fill', type: 'fill', source: 'territory-shared', paint: { 'fill-pattern': 'territory-hatch', 'fill-opacity': 0.8 } }, before);
      if (!map.getLayer('territory-line')) map.addLayer({ id: 'territory-line', type: 'line', source: 'territory-areas', paint: { 'line-color': ['get', 'compare_color'], 'line-opacity': 0.9, 'line-width': 1.8 } }, before);
      if (!map.getLayer('territory-focus-line')) map.addLayer({ id: 'territory-focus-line', type: 'line', source: 'territory-areas', filter: ['==', ['get', 'chave_supervisao'], -1], paint: { 'line-color': ['get', 'compare_color'], 'line-width': 3 } }, before);
      if (!map.getLayer('territory-simulation-links')) map.addLayer({ id: 'territory-simulation-links', type: 'line', source: 'territory-simulation', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'moved'], 2, 1], 'line-opacity': .6 } }, before);
      if (!map.getLayer('territory-simulation-seats')) map.addLayer({ id: 'territory-simulation-seats', type: 'circle', source: 'territory-simulation', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': ['get', 'color'], 'circle-radius': 7, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
      if (state.presentation === 'performance' && !map.getLayer('territory-performance-label')) map.addLayer({
        id: 'territory-performance-label', type: 'symbol', source: 'territory-areas',
        layout: { 'text-field': ['format',
          ['get', 'performance_region'], { 'font-scale': 1.15 },
          '\n', {}, ['get', 'performance_manager'], { 'font-scale': 0.8 },
          '\n', {}, ['get', 'performance_value'], { 'font-scale': 1 },
        ], 'text-size': 11, 'text-max-width': 18, 'text-padding': 8 },
        paint: { 'text-color': '#0f172a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      });
      write('territory-areas', visible.areas); write('territory-shared', visible.shared);
      write('territory-simulation', { type: 'FeatureCollection', features: state.simulationLinks?.features.filter(feature => state.selectedKeys.includes(Number(feature.properties?.chave_supervisao))) ?? [] });
      map.setPaintProperty('territory-fill', 'fill-opacity', state.presentation === 'performance' ? 0.52 : 0.18);
      for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', id === 'territory-performance-label' && state.presentation !== 'performance' ? 'none' : 'visible');
      for (const id of ['territory-simulation-links', 'territory-simulation-seats']) map.setLayoutProperty(id, 'visibility', state.presentation === 'simulation' ? 'visible' : 'none');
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
      const markerLayers = ['region-overlay-lojas-cir', 'region-overlay-agencias-cir', 'region-overlay-agencias-badge',
        'region-overlay-supervisores-cir', 'structure-people-circles',
        'selected-overlay-loja-cir', 'selected-overlay-agencia-cir', 'selected-overlay-agencia-badge']
        .filter((id) => map.getLayer(id));
      if (markerLayers.length && map.queryRenderedFeatures(event.point, { layers: markerLayers }).length) return;
      const key = territoryKeyAtClick((event.features ?? []).map((feature) => Number(feature.properties?.chave_supervisao)), callbacks.current.focus);
      if (key == null) return;
      const shared = map.getLayer('territory-shared-fill')
        ? map.queryRenderedFeatures(event.point, { layers: ['territory-shared-fill'] })[0]?.properties : null;
      const keys = shared ? (typeof shared.managerKeys === 'string' ? JSON.parse(shared.managerKeys) : shared.managerKeys) : [];
      callbacks.current.onShared?.(shared ? { municipalityCode: String(shared.municipalityCode), managerKeys: keys } : null);
      callbacks.current.onSelect?.(key);
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    map.on('click', 'territory-fill', click);
    map.on('mouseenter', 'territory-fill', enter);
    map.on('mouseleave', 'territory-fill', leave);
    return () => {
      map.off('click', 'territory-fill', click);
      map.off('mouseenter', 'territory-fill', enter);
      map.off('mouseleave', 'territory-fill', leave);
    };
  }, [mapRef, version, state]);

  const lastFit = useRef<{ key: string; scope: string; layout: string } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !state) { lastFit.current = null; return; }
    const fit = (duration = 650) => {
    if (!map.getLayer('territory-focus-line')) return;
    map.setFilter('territory-focus-line', ['==', ['get', 'chave_supervisao'], focus?.key ?? -1]);
    const container = map.getContainer();
    const rect = container.getBoundingClientRect();
    const width = container.clientWidth;
    const height = container.clientHeight;
    const performance = state.presentation === 'performance';
    const root = container.parentElement;
    const legend = performance ? root?.querySelector<HTMLElement>('.pade-territories')?.getBoundingClientRect() : null;
    const sidebar = performance && expanded && width >= 768
      ? root?.querySelector<HTMLElement>('.pade-team')?.getBoundingClientRect() : null;
    const left = performance ? sidebar ? Math.min(sidebar.right - rect.left + 24, Math.max(24, width - 160)) : 24
      : expanded && width >= 768 ? 442 : 32;
    // Compare beside the legend when there is enough width; otherwise use the map above it.
    const besideLegend = Boolean(legend && width - left - 24 >= legend.width + 360);
    const padding = {
      top: performance ? 72 : 48,
      bottom: performance && legend && !besideLegend
        ? Math.min(Math.ceil(rect.bottom - legend.top) + 16, Math.max(48, height - 160)) : 48,
      left,
      right: performance ? legend && besideLegend ? Math.ceil(rect.right - legend.left) + 16 : 84 : 64,
    };
    const layout = `${width}:${height}:${padding.top}:${padding.bottom}:${padding.left}:${padding.right}`;
    const fitScope = `${version}:${state.data?.generatedAt}:${state.filterKey ?? 'all'}:`;
    const fitKey = `${fitScope}${focus?.tick ?? 0}:${layout}`;
    if (fitKey === lastFit.current?.key) return;
    // Clearing selection removes the highlight and markers without moving the map.
    if (!focus && lastFit.current?.scope === fitScope && lastFit.current.layout === layout) {
      lastFit.current = { key: fitKey, scope: fitScope, layout };
      return;
    }
    const features = focus ? visible.areas.features.filter((f) => Number(f.properties?.chave_supervisao) === focus.key) : visible.areas.features;
    if (!features.length && !focus && !state.simulationLinks?.features.length) return;
    const bounds = new mapboxgl.LngLatBounds();
    const extend = (value: unknown) => {
      if (!Array.isArray(value)) return;
      if (typeof value[0] === 'number' && typeof value[1] === 'number') bounds.extend([value[0], value[1]]);
      else value.forEach(extend);
    };
    features.forEach((feature) => { if ('coordinates' in feature.geometry) extend(feature.geometry.coordinates); });
    if (state.presentation === 'simulation') state.simulationLinks?.features.forEach(feature => {
      const key = Number(feature.properties?.chave_supervisao);
      if (state.selectedKeys.includes(key) && (!focus || key === focus.key) && 'coordinates' in feature.geometry) extend(feature.geometry.coordinates);
    });
    if (focus) [...visible.stores.features, ...visible.agencies.features].forEach((feature) => {
      if (feature.geometry.type === 'Point') extend(feature.geometry.coordinates);
    });
    if (bounds.isEmpty()) return;
    lastFit.current = { key: fitKey, scope: fitScope, layout };
    if (performance && Object.values(map.getPadding()).some((value) => value !== 0)) {
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    }
    map.fitBounds(bounds, { padding, ...(performance ? { retainPadding: false } : {}), maxZoom: 10, duration });
    };
    const fitOnIdle = () => fit();
    if (map.getLayer('territory-focus-line')) fit();
    else map.once('idle', fitOnIdle);
    const observer = state.presentation === 'performance' ? new ResizeObserver(() => { map.resize(); fit(0); }) : null;
    if (observer) {
      observer.observe(map.getContainer());
      const legend = map.getContainer().parentElement?.querySelector('.pade-territories');
      if (legend) observer.observe(legend);
    }
    return () => { observer?.disconnect(); map.off('idle', fitOnIdle); };
  }, [mapRef, version, state, focus, visible, expanded]);
}
