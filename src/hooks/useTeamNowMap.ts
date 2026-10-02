import { useEffect, useRef } from 'react';
import type mapboxgl from 'mapbox-gl';
import { teamNowGeoJson, type TeamNowMapView } from '@/lib/teamNow';
import { MANAGER_MARKER_RADIUS, MANAGER_VISIT_HALO_RADIUS } from '@/lib/managerMarkerStyle';

const SOURCE = 'team-now';
const VISIT_HALO = 'team-now-visit-halo';
const POINTS = 'team-now-points';
export const TEAM_NOW_LAYERS = [VISIT_HALO, POINTS];
function remove(map: mapboxgl.Map) {
  for (const id of [...TEAM_NOW_LAYERS].reverse()) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SOURCE)) map.removeSource(SOURCE);
}

export function useTeamNowMap(map: mapboxgl.Map | null, readyVersion: number, view: TeamNowMapView | null, selectedIds: string[], onSelect?: (ids: string[]) => void, markerColors?: ReadonlyMap<string, string>) {
  const fitSignature = useRef('');
  const selectedSignature = useRef('');
  const callback = useRef(onSelect);
  const selection = useRef(selectedIds);
  callback.current = onSelect;
  selection.current = selectedIds;
  useEffect(() => {
    if (!map) return;
    if (!view) { remove(map); fitSignature.current = ''; selectedSignature.current = ''; return; }
    let disposed = false;
    let needsSync = true;
    const sync = () => {
      if (disposed || !map.isStyleLoaded()) return;
      needsSync = false;
      const collection = teamNowGeoJson(view.items, markerColors);
      if (!map.getSource(SOURCE)) map.addSource(SOURCE, {
        type: 'geojson', data: collection,
      });
      else (map.getSource(SOURCE) as mapboxgl.GeoJSONSource).setData(collection);
      if (!map.getLayer(VISIT_HALO)) map.addLayer({ id: VISIT_HALO, type: 'circle', source: SOURCE,
        filter: ['==', ['get', 'status'], 'visit'],
        paint: { 'circle-radius': MANAGER_VISIT_HALO_RADIUS, 'circle-color': '#10b981',
          'circle-opacity': 0.28, 'circle-blur': 0.2, 'circle-stroke-width': 2,
          'circle-stroke-color': '#059669', 'circle-stroke-opacity': 0.85 },
      });
      if (!map.getLayer(POINTS)) map.addLayer({ id: POINTS, type: 'circle', source: SOURCE,
        paint: { 'circle-radius': MANAGER_MARKER_RADIUS, 'circle-color': ['get', 'color'],
          'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.95 },
      });
      for (const id of TEAM_NOW_LAYERS) map.moveLayer(id);
      const signature = view.items.map(({ id }) => id).sort().join('|');
      const points = view.items.flatMap(({ position }) => position ? [position] : []);
      if (signature !== fitSignature.current && points.length) {
        fitSignature.current = signature;
        if (view.items.some(({ id }) => selection.current.includes(id))) return;
        const lngs = points.map(([lng]) => lng); const lats = points.map(([, lat]) => lat);
        const width = map.getContainer().clientWidth;
        map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
          padding: { top: 100, bottom: 90, left: width >= 768 ? 440 : 40, right: 60 }, maxZoom: 12, duration: 700,
        });
      }
    };
    const click = (event: mapboxgl.MapLayerMouseEvent) => {
      const features = map.queryRenderedFeatures(event.point, { layers: [POINTS] });
      const ids = [...new Set(features.map((feature) => String(feature.properties?.id ?? '')).filter(Boolean))];
      if (ids.length) callback.current?.(ids);
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    for (const id of [POINTS]) {
      map.on('click', id, click); map.on('mouseenter', id, enter); map.on('mouseleave', id, leave);
    }
    map.on('style.load', sync);
    map.on('idle', syncIfMissing);
    function syncIfMissing() { if (needsSync || !map.getSource(SOURCE)) sync(); }
    sync();
    return () => {
      disposed = true; map.off('style.load', sync); map.off('idle', syncIfMissing); leave();
      for (const id of [POINTS]) {
        map.off('click', id, click); map.off('mouseenter', id, enter); map.off('mouseleave', id, leave);
      }
    };
  }, [map, readyVersion, view, markerColors]);
  useEffect(() => {
    const signature = selectedIds.join('|');
    if (!map || !view || signature === selectedSignature.current) return;
    selectedSignature.current = signature;
    const item = view.items.find(({ id, position }) => selectedIds.includes(id) && position);
    if (item?.position) map.easeTo({ center: item.position, zoom: Math.max(map.getZoom(), 12),
      offset: [map.getContainer().clientWidth >= 768 ? 205 : 0, 0], duration: 600 });
  }, [map, view, selectedIds]);
  useEffect(() => () => { if (map?.getStyle()) remove(map); }, [map]);
}
