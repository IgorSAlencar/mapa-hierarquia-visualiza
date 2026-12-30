import { useEffect, useRef, type RefObject } from 'react';
import type mapboxgl from 'mapbox-gl';
import { teamRouteMapBounds, teamRouteMapGeoJson, type TeamRouteMapState } from '@/lib/teamRouteMap';
import { PLANNER_MARKER_COLORS } from '@/lib/plannerMarkerStyle';
import { createRouteLineAnimation } from '@/lib/routeLineAnimation';

const SOURCE = 'team-route-preview';
const LINE = `${SOURCE}-line`, ENDPOINTS = `${SOURCE}-endpoints`, LABELS = `${SOURCE}-labels`;
const LAYERS = [LINE, ENDPOINTS, LABELS];
const routeAnimation = createRouteLineAnimation(SOURCE, LINE);
const otherOverlay = (id: string) => !/^(region-overlay-lojas|selected-overlay-loja|planner-route-lojas|planner-selected-lojas|planner-priority-badges)/.test(id)
  && /^(region-overlay-|structure-|supervision-area-|supervisions-compare-|planner-|selected-overlay-|visit-route|team-now-|territory-)/.test(id);

export function useTeamRouteMap({ mapRef, version, state, onError }: {
  mapRef: RefObject<mapboxgl.Map | null>; version: number; state: TeamRouteMapState | null;
  onError?: (message: string | null) => void;
}) {
  const live = useRef({ state, onError });
  live.current = { state, onError };
  const drawRef = useRef<() => void>();
  const active = state !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !active) return;
    const hidden = new Map<string, 'visible' | 'none'>();
    let disposed = false, hiding = false, pending = true, cameraSignature = '';
    const hideOriginals = () => {
      if (disposed || hiding) return;
      hiding = true;
      try {
        for (const layer of map.getStyle()?.layers ?? []) {
          if (!otherOverlay(layer.id)) continue;
          const visibility = map.getLayoutProperty(layer.id, 'visibility') === 'none' ? 'none' : 'visible';
          if (!hidden.has(layer.id)) hidden.set(layer.id, visibility);
          if (visibility !== 'none') map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      } finally { hiding = false; }
    };
    const draw = () => {
      const current = live.current.state;
      if (disposed || !current) return;
      // Fontes/tiles pendentes mantêm isStyleLoaded false, inclusive durante
      // o halo animado dos markers. Um estilo já criado aceita atualizar a rota.
      if (!map.getStyle()?.layers) { pending = true; return; }
      pending = false;
      try {
        hideOriginals();
        const data = teamRouteMapGeoJson(current);
        if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', lineMetrics: true, data });
        else (map.getSource(SOURCE) as mapboxgl.GeoJSONSource).setData(data);
        if (!map.getLayer(LINE)) map.addLayer({ id: LINE, type: 'line', source: SOURCE, slot: 'top', filter: ['==', ['get', 'kind'], 'route'],
          layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': PLANNER_MARKER_COLORS.route, 'line-width': 4, 'line-opacity': .95, 'line-emissive-strength': 1 } });
        routeAnimation.sync(map, data);
        if (!map.getLayer(ENDPOINTS)) map.addLayer({ id: ENDPOINTS, type: 'circle', source: SOURCE, filter: ['==', ['get', 'kind'], 'endpoint'],
          paint: { 'circle-radius': 12, 'circle-color': PLANNER_MARKER_COLORS.endpoint, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-emissive-strength': 1 } });
        if (!map.getLayer(LABELS)) map.addLayer({ id: LABELS, type: 'symbol', source: SOURCE, filter: ['!=', ['get', 'kind'], 'route'],
          layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-anchor': 'center', 'text-padding': 0, 'text-font': ['DIN Offc Pro Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': true, 'text-ignore-placement': true },
          paint: { 'text-color': '#ffffff', 'text-emissive-strength': 1 } });
        for (const layer of LAYERS) map.moveLayer(layer);
        const signature = `${current.ownerKey}:${current.cameraTick}:${current.collapsed}`;
        if (signature !== cameraSignature) {
          cameraSignature = signature;
          const width = map.getContainer().clientWidth, height = map.getContainer().clientHeight;
          const padding = { top: 95, right: 55, bottom: width < 768 && !current.collapsed ? Math.min(410, height * .52) : 70,
            left: width >= 768 && !current.collapsed ? Math.min(430, width - 300) : 35 };
          const focused = current.candidates.find(store => store.id === current.focusedId);
          const bounds = focused ? [focused.lngLat, focused.lngLat] as [[number, number], [number, number]] : teamRouteMapBounds(current);
          if (bounds) map.fitBounds(bounds, { padding, maxZoom: focused ? 15 : 13, duration: 600 });
        }
        live.current.onError?.(null);
      } catch { pending = true; live.current.onError?.('Não foi possível exibir a revisão no mapa. Tente enquadrar novamente.'); }
    };
    drawRef.current = draw;
    const idle = () => { if (pending || !map.getSource(SOURCE)) draw(); };
    map.on('styledata', hideOriginals); map.on('style.load', draw); map.on('render', idle);
    draw();
    return () => {
      disposed = true; drawRef.current = undefined;
      routeAnimation.clear(map);
      map.off('styledata', hideOriginals); map.off('style.load', draw); map.off('render', idle);
      try {
        for (const id of [...LAYERS].reverse()) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
        hidden.forEach((visibility, id) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility); });
        map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      } catch { /* A troca de estilo pode ter removido as camadas. */ }
    };
  }, [mapRef, version, active]);
  useEffect(() => { drawRef.current?.(); }, [state]);
}
