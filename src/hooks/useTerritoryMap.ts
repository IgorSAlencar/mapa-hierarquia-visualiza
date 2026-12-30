import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import mapboxgl from 'mapbox-gl';
import { coverageColors, type SharedTerritory, type TerritoryFocus, type TerritoryMapState } from '@/lib/territoryApi';
import { territoryKeyAtClick } from '@/lib/territorySelection';
import { territoryLabels, territoryOpacity, territoryOutlineWidth } from '@/lib/territoryMapStyle';
import { dissolveTerritoryGroups, sharedAcrossGroups } from '@/lib/territoryHierarchyColors';
import { simulationComparisonPoints, simulationPresentationFeatures } from '@/lib/territorySimulationPresentation';
import { comparisonColors } from '@/lib/territorySimulationComparison';
import { createTerritorySeatPopup } from '@/lib/territorySeatPopup';
import { createRouteLineAnimation } from '@/lib/routeLineAnimation';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const COVERAGE_LAYERS = ['territory-coverage-fill', 'territory-coverage-line'];
const coverageColor: mapboxgl.Expression = ['match', ['get', 'method'], 'active', coverageColors.active,
  'history', coverageColors.history, 'neighbor', coverageColors.neighbor, '#64748b'];
const GROUP_LAYERS = ['territory-group-fill', 'territory-group-line', 'territory-proposed-group-fill', 'territory-proposed-group-line'];
const SEAT_ROUTE_LINES = ['territory-seat-routes-casing', 'territory-seat-routes-line'];
const SEAT_ROUTE_LAYERS = [...SEAT_ROUTE_LINES, 'territory-seat-routes-label'];
const seatRouteAnimation = createRouteLineAnimation('territory-seat-routes', ...SEAT_ROUTE_LINES);
const LAYERS = ['territory-label', 'territory-fill', 'territory-shared-fill', 'territory-line', 'territory-focus-line', 'territory-performance-label', 'territory-simulation-links', 'territory-simulation-links-current', 'territory-simulation-seats', 'territory-simulation-seat-badge', 'territory-simulation-proposed-fill', 'territory-simulation-proposed-outline', 'territory-simulation-proposed-focus', ...SEAT_ROUTE_LAYERS];

function seatPin(color: string) {
  const width = 64, height = 80, data = new Uint8Array(width * height * 4);
  const rgb = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
  const letter = ['01110', '10001', '10000', '01110', '00001', '10001', '01110'];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const px = x / 2, py = y / 2, distance = Math.hypot(px - 16, py - 14);
    const outer = distance <= 14 || py >= 20 && py <= 40 && Math.abs(px - 16) <= (40 - py) * .45;
    if (!outer) continue;
    const inner = distance <= 12 || py >= 20 && py <= 37 && Math.abs(px - 16) <= (37 - py) * .4;
    const lx = Math.floor((px - 11) / 2), ly = Math.floor((py - 7) / 2);
    const white = !inner || lx >= 0 && lx < 5 && ly >= 0 && ly < 7 && letter[ly][lx] === '1';
    const offset = (y * width + x) * 4;
    data.set(white ? [255, 255, 255, 255] : [...rgb, 255], offset);
  }
  return { width, height, data };
}

export function useTerritoryMap({ mapRef, version, state, focus, expanded, onSelect, onShared, onError, markerVisibility, onRouteToPoint, storeIds }: {
  mapRef: RefObject<mapboxgl.Map | null>; version: number; state: TerritoryMapState | null;
  focus: TerritoryFocus | null; expanded: boolean;
  onSelect?: (key: number) => void;
  onRouteToPoint?: (lngLat: [number, number]) => boolean;
  onShared?: (shared: SharedTerritory | null) => void; onError?: (message: string | null) => void;
  markerVisibility?: { stores: boolean; agencies: boolean };
  storeIds: ReadonlySet<string> | null;
}) {
  const callbacks = useRef({ focus, onSelect, onShared, onError, onRouteToPoint });
  callbacks.current = { focus, onSelect, onShared, onError, onRouteToPoint };
  const groups = state?.data?.areaGroups ?? (state?.colorByManager ? state.legend?.groups : undefined);
  const proposed = state?.simulationComparison?.mode === 'compare' ? state.simulationComparison.proposed : undefined;
  const grouped = useMemo(() => state?.data && groups
    ? dissolveTerritoryGroups(state.data.areas, groups, state.selectedKeys, state.hiddenAreaKey) : null,
  [state?.data, groups, state?.selectedKeys, state?.hiddenAreaKey]);
  const groupedProposal = useMemo(() => proposed?.areaGroups
    ? dissolveTerritoryGroups(proposed.areas, proposed.areaGroups, state?.selectedKeys ?? [], state?.hiddenAreaKey) : null,
  [proposed, state?.selectedKeys, state?.hiddenAreaKey]);
  const visible = useMemo(() => {
    const selected = new Set(state?.selectedKeys ?? []);
    const agencyIds = state?.pointFilter ? new Set(state.pointFilter.agencies) : null;
    const simulation = state?.simulationComparison ? simulationPresentationFeatures(state.simulationComparison, state.selectedKeys, focus?.key) : null;
    if (simulation) simulation.changes.features = simulation.changes.features.filter(feature => feature.properties?.kind === 'store'
      ? markerVisibility?.stores !== false && (!storeIds || storeIds.has(String(feature.properties.id)))
      : markerVisibility?.agencies !== false && (!agencyIds || agencyIds.has(String(feature.properties?.id))));
    return {
      simulation,
      areas: { type: 'FeatureCollection', features: state?.data?.areas.features.flatMap(feature => {
        const key = Number(feature.properties?.chave_supervisao);
        if (!selected.has(key)) return [];
        const color = state.colorByManager?.get(key);
        return [color ? { ...feature, properties: { ...feature.properties, compare_color: color } } : feature];
      }) ?? [] } as GeoJSON.FeatureCollection,
      shared: { type: 'FeatureCollection', features: state?.data?.sharedMunicipalities.features.filter((feature) => {
        const keys = feature.properties?.managerKeys as number[];
        const leader = feature.properties?.leaderKey;
        if (!keys || leader != null && (!selected.has(leader) || leader === state.hiddenAreaKey)) return false;
        return grouped ? sharedAcrossGroups(keys, grouped.members)
          : keys.filter((key) => selected.has(key) && key !== state.hiddenAreaKey).length > 1;
      }) ?? [] } as GeoJSON.FeatureCollection,
      stores: { type: 'FeatureCollection', features: state?.data?.storePoints?.features.filter(feature =>
        Number(feature.properties?.chave_supervisao) === focus?.key && storeIds?.has(String(feature.properties?.id))) ?? [] } as GeoJSON.FeatureCollection,
      agencies: { type: 'FeatureCollection', features: state?.data?.agencyPoints?.features.filter((feature) => selected.has(Number(feature.properties?.chave_supervisao)) && Number(feature.properties?.chave_supervisao) === focus?.key) ?? [] } as GeoJSON.FeatureCollection,
    };
  }, [state, grouped, focus?.key, markerVisibility?.stores, markerVisibility?.agencies, storeIds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
    // Remove comparison rings retained by an already-mounted map after an update.
    for (const view of ['current', 'proposed']) {
      const id = `territory-simulation-${view}-halo`;
      if (map.getLayer(id)) map.removeLayer(id);
    }
    const write = (id: string, data: GeoJSON.FeatureCollection) => (map.getSource(id) as mapboxgl.GeoJSONSource | undefined)?.setData(data);
    if (!state) {
      write('territory-coverage', EMPTY);
      write('territory-areas', EMPTY); write('territory-shared', EMPTY); write('territory-labels', EMPTY);
      write('territory-groups', EMPTY); write('territory-proposed-groups', EMPTY);
      write('territory-simulation', EMPTY);
      write('territory-simulation-changes', EMPTY); write('territory-simulation-proposed-areas', EMPTY);
      write('territory-seat-routes', EMPTY);
      seatRouteAnimation.clear(map);
      for (const id of [...LAYERS, ...GROUP_LAYERS, ...COVERAGE_LAYERS]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      return;
    }
    try {
      for (const id of ['territory-areas', 'territory-groups', 'territory-proposed-groups', 'territory-shared', 'territory-labels', 'territory-simulation', 'territory-simulation-changes', 'territory-simulation-proposed-areas', 'territory-seat-routes']) {
        if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY, lineMetrics: id === 'territory-seat-routes' });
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
      if (state.coverageLayers && !map.getSource('territory-coverage')) map.addSource('territory-coverage', { type: 'geojson', data: EMPTY });
      if (state.coverageLayers && !map.getLayer('territory-coverage-fill')) map.addLayer({
        id: 'territory-coverage-fill', type: 'fill', source: 'territory-coverage',
        paint: { 'fill-color': coverageColor, 'fill-opacity': .58 },
      }, before);
      if (state.coverageLayers && !map.getLayer('territory-coverage-line')) map.addLayer({
        id: 'territory-coverage-line', type: 'line', source: 'territory-coverage',
        layout: { 'line-join': 'round' }, paint: { 'line-color': coverageColor, 'line-width': 1.4 },
      }, before);
      write('territory-coverage', state.coverageLayers ?? EMPTY);
      for (const id of COVERAGE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', state.coverageLayers ? 'visible' : 'none');
      if (!map.getLayer('territory-fill')) map.addLayer({ id: 'territory-fill', type: 'fill', source: 'territory-areas', paint: { 'fill-color': ['get', 'compare_color'], 'fill-opacity': territoryOpacity, 'fill-opacity-transition': { duration: 0 } } }, before);
      if (!map.getLayer('territory-group-fill')) map.addLayer({ id: 'territory-group-fill', type: 'fill', source: 'territory-groups',
        paint: { 'fill-color': ['get', 'compare_color'], 'fill-opacity': territoryOpacity } }, before);
      if (!map.getLayer('territory-shared-fill')) map.addLayer({ id: 'territory-shared-fill', type: 'fill', source: 'territory-shared', paint: { 'fill-pattern': 'territory-hatch', 'fill-opacity': 0.8 } }, before);
      if (!map.getLayer('territory-line')) map.addLayer({ id: 'territory-line', type: 'line', source: 'territory-areas',
        layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'compare_color'], 'line-width': territoryOutlineWidth } }, before);
      if (!map.getLayer('territory-group-line')) map.addLayer({ id: 'territory-group-line', type: 'line', source: 'territory-groups',
        layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'compare_color'], 'line-width': territoryOutlineWidth } }, before);
      if (!map.getLayer('territory-focus-line')) map.addLayer({ id: 'territory-focus-line', type: 'line', source: 'territory-areas', filter: ['==', ['get', 'chave_supervisao'], -1], paint: { 'line-color': ['get', 'compare_color'], 'line-width': 3 } }, before);
      if (!map.getLayer('territory-simulation-links')) map.addLayer({ id: 'territory-simulation-links', type: 'line', source: 'territory-simulation', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'view'], 'current']], paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'moved'], 2, 1], 'line-opacity': .6 } }, before);
      if (!map.getLayer('territory-simulation-links-current')) map.addLayer({ id: 'territory-simulation-links-current', type: 'line', source: 'territory-simulation', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'view'], 'current']], paint: { 'line-color': comparisonColors.current, 'line-width': 2, 'line-opacity': .7, 'line-dasharray': [2, 2] } }, before);
      if (!map.getLayer('territory-seat-routes-casing')) map.addLayer({ id: 'territory-seat-routes-casing', type: 'line', source: 'territory-seat-routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': .9 } }, before);
      if (!map.getLayer('territory-seat-routes-line')) map.addLayer({ id: 'territory-seat-routes-line', type: 'line', source: 'territory-seat-routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7c3aed', 'line-width': 4, 'line-opacity': .95 } }, before);
      if (!map.getLayer('territory-seat-routes-label')) map.addLayer({ id: 'territory-seat-routes-label', type: 'symbol', source: 'territory-seat-routes',
        layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'label'], 'text-size': 13, 'text-padding': 6,
          'text-offset': [0, -.8], 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'text-keep-upright': true },
        paint: { 'text-color': '#5b21b6', 'text-halo-color': '#ffffff', 'text-halo-width': 2.5 } });
      if (!map.getLayer('territory-simulation-seats')) map.addLayer({ id: 'territory-simulation-seats', type: 'circle', source: 'territory-simulation', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': ['get', 'color'], 'circle-radius': 7, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
      for (const view of ['current', 'proposed', 'both'] as const) if (!map.hasImage(`simulation-seat-${view}`)) map.addImage(`simulation-seat-${view}`, seatPin(comparisonColors[view]), { pixelRatio: 2 });
      for (const feature of visible.simulation?.links.features ?? []) {
        const icon = feature.properties?.seatIcon, color = feature.properties?.color;
        if (feature.geometry.type === 'Point' && typeof icon === 'string' && typeof color === 'string' && !map.hasImage(icon)) map.addImage(icon, seatPin(color), { pixelRatio: 2 });
      }
      if (!map.getLayer('territory-simulation-seat-badge')) map.addLayer({ id: 'territory-simulation-seat-badge', type: 'symbol', source: 'territory-simulation', filter: ['==', ['geometry-type'], 'Point'],
        layout: { 'icon-image': ['coalesce', ['get', 'seatIcon'], ['match', ['get', 'view'], 'current', 'simulation-seat-current', 'both', 'simulation-seat-both', 'simulation-seat-proposed']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
      if (!map.getLayer('territory-simulation-proposed-outline')) map.addLayer({ id: 'territory-simulation-proposed-outline', type: 'line', source: 'territory-simulation-proposed-areas', paint: { 'line-color': comparisonColors.proposed, 'line-width': 2.2, 'line-opacity': .85 } }, before);
      if (!map.getLayer('territory-simulation-proposed-fill')) map.addLayer({ id: 'territory-simulation-proposed-fill', type: 'fill', source: 'territory-simulation-proposed-areas',
        paint: { 'fill-color': comparisonColors.proposed, 'fill-opacity': .02 } }, 'territory-simulation-proposed-outline');
      if (!map.getLayer('territory-proposed-group-fill')) map.addLayer({ id: 'territory-proposed-group-fill', type: 'fill', source: 'territory-proposed-groups',
        paint: { 'fill-color': comparisonColors.proposed, 'fill-opacity': .02 } }, before);
      if (!map.getLayer('territory-proposed-group-line')) map.addLayer({ id: 'territory-proposed-group-line', type: 'line', source: 'territory-proposed-groups',
        layout: { 'line-join': 'round' }, paint: { 'line-color': comparisonColors.proposed, 'line-width': 2.2, 'line-opacity': .85 } }, before);
      if (!map.getLayer('territory-simulation-proposed-focus')) map.addLayer({ id: 'territory-simulation-proposed-focus', type: 'line', source: 'territory-simulation-proposed-areas',
        filter: ['==', ['get', 'chave_supervisao'], -1], paint: { 'line-color': comparisonColors.proposed, 'line-width': 3.5 } }, before);
      if (state.presentation === 'performance' && !map.getLayer('territory-performance-label')) map.addLayer({
        id: 'territory-performance-label', type: 'symbol', source: 'territory-labels',
        layout: { 'text-field': ['format',
          ['get', 'performance_region'], { 'font-scale': 1.15 },
          '\n', {}, ['get', 'performance_manager'], { 'font-scale': 0.8 },
          '\n', {}, ['get', 'performance_value'], { 'font-scale': 1 },
        ], 'text-size': 11, 'text-max-width': 18, 'text-padding': 8 },
        paint: { 'text-color': '#0f172a', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      });
      if (!map.getLayer('territory-label')) map.addLayer({
        id: 'territory-label', type: 'symbol', source: 'territory-labels',
        // Offer every region at every zoom. Mapbox checks actual screen collisions.
        layout: { 'text-field': ['get', 'nome_supervisao'], 'text-transform': 'uppercase',
          'symbol-sort-key': ['-', 0, ['get', 'labelArea']], 'text-allow-overlap': false,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-letter-spacing': .025,
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 7, 11, 10, 13],
          'text-max-width': ['step', ['zoom'], 7, 6, 10, 8, 16],
          'text-line-height': 1.12, 'text-justify': 'center', 'text-padding': 3 },
        paint: { 'text-color': '#17263b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
      });
      write('territory-groups', grouped?.areas ?? EMPTY);
      write('territory-proposed-groups', groupedProposal?.areas ?? EMPTY);
      write('territory-labels', territoryLabels(grouped?.areas ?? visible.areas, state.hiddenAreaKey));
      write('territory-areas', visible.areas); write('territory-shared', visible.shared);
      write('territory-simulation', visible.simulation?.links ?? { type: 'FeatureCollection', features: state.simulationLinks?.features.filter(feature => state.selectedKeys.includes(Number(feature.properties?.chave_supervisao))) ?? [] });
      write('territory-simulation-changes', visible.simulation?.changes ?? EMPTY);
      write('territory-simulation-proposed-areas', visible.simulation?.areas ?? EMPTY);
      const comparison = state.simulationComparison;
      const seatRoutes = comparison?.seatRoutes ?? EMPTY;
      write('territory-seat-routes', seatRoutes);
      seatRouteAnimation.sync(map, seatRoutes);
      const comparing = comparison?.mode === 'compare';
      const withPoints = markerVisibility?.stores || state.showAllPoints || state.presentation === 'simulation' || callbacks.current.focus != null;
      map.setLayoutProperty('territory-label', 'text-anchor', withPoints ? 'bottom' : 'center');
      map.setLayoutProperty('territory-label', 'text-offset', withPoints ? [0, -1] : [0, 0]);
      // Keep the individual polygons queryable for selection without painting their internal borders.
      map.setPaintProperty('territory-fill', 'fill-opacity', grouped || state.coverageLayers ? 0 : state.presentation === 'performance' ? .52 : comparing ? .08 : territoryOpacity);
      map.setPaintProperty('territory-group-fill', 'fill-opacity', comparing ? .08 : territoryOpacity);
      map.setPaintProperty('territory-group-line', 'line-color', comparing ? comparisonColors.current : ['get', 'compare_color']);
      map.setPaintProperty('territory-group-line', 'line-dasharray', comparing ? [2, 2] : null);
      map.setPaintProperty('territory-simulation-proposed-fill', 'fill-opacity', groupedProposal ? 0 : .02);
      map.setPaintProperty('territory-line', 'line-color', comparing ? comparisonColors.current : ['get', 'compare_color']);
      map.setPaintProperty('territory-line', 'line-dasharray', comparing ? [2, 2] : null);
      map.setPaintProperty('territory-focus-line', 'line-color', comparing ? comparisonColors.current : ['get', 'compare_color']);
      map.setPaintProperty('territory-simulation-seats', 'circle-color', comparing ? ['match', ['get', 'view'], 'current', comparisonColors.current, 'proposed', comparisonColors.proposed, comparisonColors.both] : ['get', 'color']);
      map.setLayoutProperty('territory-simulation-seat-badge', 'icon-image', ['coalesce', ['get', 'seatIcon'], ['match', ['get', 'view'], 'current', 'simulation-seat-current', 'both', 'simulation-seat-both', 'simulation-seat-proposed']]);
      map.setPaintProperty('territory-simulation-links', 'line-color', comparing ? comparisonColors.proposed : ['get', 'color']);
      map.setPaintProperty('territory-simulation-links-current', 'line-color', comparing ? comparisonColors.current : ['get', 'color']);
      for (const id of LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', id === 'territory-performance-label' && state.presentation !== 'performance' ? 'none' : 'visible');
      map.setLayoutProperty('territory-simulation-seats', 'visibility', state.presentation === 'simulation' && !comparison ? 'visible' : 'none');
      map.setLayoutProperty('territory-simulation-seat-badge', 'visibility', comparison ? 'visible' : 'none');
      for (const id of ['territory-simulation-links', 'territory-simulation-links-current']) map.setLayoutProperty(id, 'visibility', state.presentation === 'simulation' && (!comparison || comparison.showLinks || comparison.indicatorLinks?.features.length) ? 'visible' : 'none');
      map.setLayoutProperty('territory-label', 'visibility', state.presentation === 'performance' || comparing || comparison?.showAreas === false ? 'none' : 'visible');
      for (const id of GROUP_LAYERS) {
        const active = id.startsWith('territory-proposed-') ? groupedProposal : grouped;
        map.setLayoutProperty(id, 'visibility', active && comparison?.showAreas !== false ? 'visible' : 'none');
      }
      map.setLayoutProperty('territory-line', 'visibility', grouped ? 'none' : 'visible');
      if (state.coverageLayers) {
        for (const id of ['territory-group-fill', 'territory-shared-fill', 'territory-label', 'territory-focus-line']) {
          map.setLayoutProperty(id, 'visibility', 'none');
        }
        // Keep the full perimeter visible as a reference when a layer is unchecked.
        const outline = grouped && !callbacks.current.focus ? 'territory-group-line' : 'territory-line';
        map.setLayoutProperty('territory-group-line', 'visibility', outline === 'territory-group-line' ? 'visible' : 'none');
        map.setLayoutProperty('territory-line', 'visibility', outline === 'territory-line' ? 'visible' : 'none');
        map.setPaintProperty(outline, 'line-color', '#475569');
        map.setPaintProperty(outline, 'line-dasharray', [2, 2]);
      }
      map.setLayoutProperty('territory-simulation-proposed-outline', 'visibility', comparing && !groupedProposal ? 'visible' : 'none');
      map.setLayoutProperty('territory-simulation-proposed-fill', 'visibility', comparing ? 'visible' : 'none');
      map.setLayoutProperty('territory-simulation-proposed-focus', 'visibility', comparing ? 'visible' : 'none');
      if (comparison?.showAreas === false) for (const id of ['territory-fill', 'territory-shared-fill', 'territory-line', 'territory-focus-line', 'territory-simulation-proposed-outline', 'territory-simulation-proposed-fill', 'territory-simulation-proposed-focus']) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      }
      for (const id of SEAT_ROUTE_LAYERS) map.setLayoutProperty(id, 'visibility', comparison?.seatRoutes?.features.length ? 'visible' : 'none');
      callbacks.current.onError?.(null);
    } catch (error) {
      console.error('Falha ao desenhar territórios:', error);
      callbacks.current.onError?.('Não foi possível desenhar os territórios. Tente atualizar.');
    }
    };
    if (map.isStyleLoaded()) sync();
    else map.once('idle', sync);
    return () => { map.off('idle', sync); };
  }, [mapRef, version, state, visible, grouped, groupedProposal, markerVisibility?.stores]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || state?.presentation !== 'simulation') return;
    let popup: mapboxgl.Popup | undefined;
    const click = (event: mapboxgl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const properties = feature.properties ?? {};
      const key = territoryKeyAtClick([Number(properties.chave_supervisao)], callbacks.current.focus);
      const onFocus = key != null && state.selectedKeys.includes(key) && callbacks.current.onSelect ? () => {
        callbacks.current.onShared?.(null);
        if (callbacks.current.focus?.key !== key) callbacks.current.onSelect?.(key);
        popup?.remove(); popup = undefined;
      } : undefined;
      popup?.remove(); popup = new mapboxgl.Popup({ offset: 18, maxWidth: '280px', className: 'territory-seat-map-popup' })
        .setLngLat(feature.geometry.coordinates as [number, number]).setDOMContent(createTerritorySeatPopup(properties, onFocus)).addTo(map);
      const close = popup.getElement().querySelector<HTMLButtonElement>('.mapboxgl-popup-close-button');
      close?.setAttribute('aria-label', 'Fechar informações da sede');
      close?.setAttribute('title', 'Fechar');
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    for (const layer of ['territory-simulation-seats', 'territory-simulation-seat-badge']) { map.on('click', layer, click); map.on('mouseenter', layer, enter); map.on('mouseleave', layer, leave); }
    return () => { popup?.remove(); for (const layer of ['territory-simulation-seats', 'territory-simulation-seat-badge']) { map.off('click', layer, click); map.off('mouseenter', layer, enter); map.off('mouseleave', layer, leave); } };
  }, [mapRef, version, state]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !state) return;
    const overMarker = (point: mapboxgl.Point) => {
      const markerLayers = ['region-overlay-lojas-cir', 'region-overlay-agencias-cir', 'region-overlay-agencias-badge',
        'region-overlay-supervisores-cir', 'structure-people-circles', 'inss-points',
        'selected-overlay-loja-cir', 'selected-overlay-agencia-cir', 'selected-overlay-agencia-badge', 'territory-simulation-seats', 'territory-simulation-seat-badge']
        .filter((id) => map.getLayer(id));
      return markerLayers.length > 0 && map.queryRenderedFeatures(point, { layers: markerLayers }).length > 0;
    };
    // Wait for the pointer to rest before querying the map. This also covers
    // labels suppressed by collision detection or outside the current viewport.
    let hint: mapboxgl.Popup | undefined;
    let timer: number | undefined;
    const hideHint = () => {
      window.clearTimeout(timer);
      hint?.remove();
      hint = undefined;
    };
    const hover = ({ point, lngLat }: mapboxgl.MapMouseEvent) => {
      hideHint();
      if (map.isMoving()) return;
      timer = window.setTimeout(() => {
        if (state.coverageLayers) {
          if (!map.getLayer('territory-coverage-fill') || overMarker(point)) return;
          const method = map.queryRenderedFeatures(point, { layers: ['territory-coverage-fill'] })[0]?.properties?.method;
          if (method) hint = new mapboxgl.Popup({ closeButton: false, focusAfterOpen: false, offset: 12 })
            .setLngLat(lngLat).setText(method === 'active' ? 'Lojas ativas' : method === 'history' ? 'Histórico da carteira' : 'Vizinhança').addTo(map);
          return;
        }
        const fill = grouped ? 'territory-group-fill' : 'territory-fill';
        if (!map.getLayer(fill) || !map.getLayer('territory-label') || overMarker(point)) return;
        const name = map.queryRenderedFeatures(point, { layers: [fill] })[0]?.properties?.nome_supervisao;
        if (!name || map.queryRenderedFeatures({ layers: ['territory-label'] })
          .some(label => label.properties?.nome_supervisao === name)) return;
        hint = new mapboxgl.Popup({ closeButton: false, focusAfterOpen: false, offset: 12, maxWidth: '240px',
          className: 'territory-name-hint' }).setLngLat(lngLat).setText(name).addTo(map);
      }, 250);
    };
    const click = (event: mapboxgl.MapMouseEvent) => {
      hideHint();
      if (overMarker(event.point)) return;
      // O destino livre independe de malha, foco e limites do território.
      if (event.originalEvent?.shiftKey && callbacks.current.onRouteToPoint?.([event.lngLat.lng, event.lngLat.lat])) return;
      const edges = ['territory-line', 'territory-simulation-proposed-outline'].filter(id => map.getLayer(id));
      const outlines = edges.length ? map.queryRenderedFeatures([[event.point.x - 3, event.point.y - 3], [event.point.x + 3, event.point.y + 3]], { layers: edges }) : [];
      const fills = ['territory-fill', 'territory-simulation-proposed-fill'].filter(id => map.getLayer(id));
      const regions = outlines.length ? outlines : fills.length ? map.queryRenderedFeatures(event.point, { layers: fills }) : [];
      const topLayer = regions[0]?.layer.id;
      const key = territoryKeyAtClick(regions.filter(feature => feature.layer.id === topLayer)
        .map(feature => Number(feature.properties?.chave_supervisao)), callbacks.current.focus);
      if (key == null) return;
      const shared = map.getLayer('territory-shared-fill')
        ? map.queryRenderedFeatures(event.point, { layers: ['territory-shared-fill'] })[0]?.properties : null;
      const keys = shared ? (typeof shared.managerKeys === 'string' ? JSON.parse(shared.managerKeys) : shared.managerKeys) : [];
      callbacks.current.onShared?.(shared ? { municipalityCode: String(shared.municipalityCode), managerKeys: keys } : null);
      callbacks.current.onSelect?.(key);
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    const hitLayers = ['territory-fill', 'territory-simulation-proposed-fill', 'territory-line', 'territory-simulation-proposed-outline'];
    // A single handler prevents overlapping current/proposed fills from toggling focus twice.
    map.on('click', click);
    if (state.presentation !== 'performance' && state.simulationComparison?.mode !== 'compare' && state.simulationComparison?.showAreas !== false) {
      map.on('mousemove', hover);
      map.on('mouseout', hideHint);
      map.on('movestart', hideHint);
    }
    for (const layer of hitLayers) { map.on('mouseenter', layer, enter); map.on('mouseleave', layer, leave); }
    return () => {
      map.off('click', click);
      hideHint();
      map.off('mousemove', hover);
      map.off('mouseout', hideHint);
      map.off('movestart', hideHint);
      for (const layer of hitLayers) { map.off('mouseenter', layer, enter); map.off('mouseleave', layer, leave); }
    };
  }, [mapRef, version, state, grouped]);

  const lastFit = useRef<{ key: string; scope: string; layout: string } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !state) { lastFit.current = null; return; }
    const fit = (duration = 650) => {
    if (!map.getLayer('territory-focus-line')) return;
    const hidden = focus && focus.key === state.hiddenAreaKey;
    for (const layer of ['territory-fill', 'territory-line']) {
      map.setFilter(layer, state.coverageLayers && focus ? ['==', ['get', 'chave_supervisao'], focus.key]
        : state.hiddenAreaKey != null ? ['!=', ['get', 'chave_supervisao'], state.hiddenAreaKey] : null);
    }
    map.setFilter('territory-focus-line', ['==', ['get', 'chave_supervisao'], hidden ? -1 : focus?.key ?? -1]);
    if (map.getLayer('territory-simulation-proposed-focus')) map.setFilter('territory-simulation-proposed-focus', ['==', ['get', 'chave_supervisao'], focus?.key ?? -1]);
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
    const simulation = state.presentation === 'simulation';
    if (state.coverageLayers && !expanded) {
      if (width >= 768) padding.left = 400;
      else padding.bottom = Math.min(height - 130, Math.ceil(height * .54) + 108);
    }
    if (simulation && focus) {
      const dock = root?.querySelector<HTMLElement>('.tm-map-focus-dock')?.getBoundingClientRect();
      const controls = root?.querySelector<HTMLElement>('[data-territory-preview-stack]')?.getBoundingClientRect();
      const search = root?.querySelector<HTMLElement>('[data-map-search-controls]')?.getBoundingClientRect();
      // Fit into the unobstructed map above the focus card, beside the preview controls.
      if (dock?.height) padding.bottom = Math.max(48, Math.ceil(rect.bottom - dock.top) + 24);
      if (controls?.height) {
        const right = Math.max(64, Math.ceil(rect.right - controls.left) + 24);
        if (width - padding.left - right >= 240) padding.right = right;
        else padding.top = Math.max(padding.top, Math.ceil(controls.bottom - rect.top) + 24);
      }
      if (search?.height) padding.top = Math.max(padding.top, Math.ceil(search.bottom - rect.top) + 24);
      // Keep a valid camera viewport even on short or narrow screens.
      padding.left = Math.min(padding.left, Math.max(16, width - padding.right - 64));
      padding.right = Math.min(padding.right, Math.max(16, width - padding.left - 64));
      padding.bottom = Math.min(padding.bottom, Math.max(16, height - padding.top - 64));
      padding.top = Math.min(padding.top, Math.max(16, height - padding.bottom - 64));
    }
    const layout = `${width}:${height}:${padding.top}:${padding.bottom}:${padding.left}:${padding.right}`;
    const fitScope = `${version}:${state.simulationComparison?.current.generatedAt ?? state.data?.generatedAt}:${state.filterKey ?? 'all'}:${state.cameraKey ?? ''}:`;
    const fitKey = `${fitScope}${focus?.tick ?? 0}:${layout}`;
    if (fitKey === lastFit.current?.key) return;
    // Clearing selection removes the highlight and markers without moving the map.
    if (!focus && lastFit.current?.scope === fitScope && lastFit.current.layout === layout) {
      lastFit.current = { key: fitKey, scope: fitScope, layout };
      return;
    }
    const features = focus ? visible.areas.features.filter((f) => Number(f.properties?.chave_supervisao) === focus.key) : visible.areas.features;
    if (!features.length && !focus && !state.simulationLinks?.features.length && !state.data?.previewSeats?.length) return;
    const bounds = new mapboxgl.LngLatBounds();
    const extend = (value: unknown) => {
      if (!Array.isArray(value)) return;
      if (typeof value[0] === 'number' && typeof value[1] === 'number') bounds.extend([value[0], value[1]]);
      else value.forEach(extend);
    };
    if (state.pointFilter) {
      state.simulationComparison?.indicatorLinks?.features.forEach(feature => { if ('coordinates' in feature.geometry) extend(feature.geometry.coordinates); });
      const stores = storeIds ?? new Set(state.pointFilter.stores), agencies = new Set(state.pointFilter.agencies);
      const collections = state.simulationComparison
        ? [simulationComparisonPoints(state.simulationComparison, state.selectedKeys, 'store'), simulationComparisonPoints(state.simulationComparison, state.selectedKeys, 'agency')]
        : [state.data?.storePoints, state.data?.agencyPoints];
      collections.forEach((collection, index) => {
        if (index === 0 ? markerVisibility?.stores === false : markerVisibility?.agencies === false) return;
        for (const feature of collection?.features ?? []) if ((index === 0 ? stores : agencies).has(String(feature.properties?.id))
          && state.selectedKeys.includes(Number(feature.properties?.chave_supervisao)) && feature.geometry.type === 'Point') extend(feature.geometry.coordinates);
      });
    } else {
    features.forEach((feature) => { if ('coordinates' in feature.geometry) extend(feature.geometry.coordinates); });
    for (const seat of state.coverageLayers ? [] : state.data?.previewSeats ?? []) {
      const key = Number(seat.chaveEntidade);
      if (state.selectedKeys.includes(key) && (!focus || focus.key === key)) extend(seat.lngLat);
    }
    if (state.simulationComparison) {
      for (const data of [state.simulationComparison.current, state.simulationComparison.proposed]) data.areas.features.forEach(feature => {
        const key = Number(feature.properties?.chave_supervisao);
        if (state.selectedKeys.includes(key) && (!focus || key === focus.key) && 'coordinates' in feature.geometry) extend(feature.geometry.coordinates);
      });
    }
    const linksForFit = state.simulationComparison ? [...state.simulationComparison.currentLinks.features, ...state.simulationComparison.proposedLinks.features] : state.simulationLinks?.features;
    if (state.presentation === 'simulation') linksForFit?.forEach(feature => {
      const key = Number(feature.properties?.chave_supervisao);
      if (state.selectedKeys.includes(key) && (!focus || key === focus.key) && 'coordinates' in feature.geometry) extend(feature.geometry.coordinates);
    });
    if (focus && !state.coverageLayers) [...visible.stores.features, ...visible.agencies.features].forEach((feature) => {
      if (feature.geometry.type === 'Point') extend(feature.geometry.coordinates);
    });
    }
    if (bounds.isEmpty()) return;
    lastFit.current = { key: fitKey, scope: fitScope, layout };
    if ((performance || simulation) && Object.values(map.getPadding()).some((value) => value !== 0)) {
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    }
    map.fitBounds(bounds, { padding, ...((performance || simulation) ? { retainPadding: false } : {}), maxZoom: state.pointFilter && !simulation ? 12 : 10, duration });
    };
    const fitOnIdle = () => fit();
    if (map.getLayer('territory-focus-line')) fit();
    else map.once('idle', fitOnIdle);
    const observer = state.presentation === 'performance' || state.presentation === 'simulation'
      ? new ResizeObserver(() => { map.resize(); fit(0); }) : null;
    if (observer) {
      observer.observe(map.getContainer());
      const legend = map.getContainer().parentElement?.querySelector('.pade-territories');
      if (legend) observer.observe(legend);
      if (state.presentation === 'simulation') {
        map.getContainer().parentElement?.querySelectorAll('.tm-map-focus-dock, [data-territory-preview-stack], [data-map-search-controls]')
          .forEach(element => observer.observe(element));
      }
    }
    return () => { observer?.disconnect(); map.off('idle', fitOnIdle); };
  }, [mapRef, version, state, focus, visible, expanded, markerVisibility?.stores, markerVisibility?.agencies, storeIds]);
}
