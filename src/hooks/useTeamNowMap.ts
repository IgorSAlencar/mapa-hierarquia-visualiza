import { useEffect, useRef } from 'react';
import type mapboxgl from 'mapbox-gl';
import { teamNowGeoJson, type TeamNowMapView } from '@/lib/teamNow';

const SOURCE = 'team-now';
export const TEAM_NOW_LAYERS = ['team-now-clusters', 'team-now-points', 'team-now-labels'];
function remove(map: mapboxgl.Map) {
  for (const id of [...TEAM_NOW_LAYERS].reverse()) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SOURCE)) map.removeSource(SOURCE);
}

export function useTeamNowMap(map: mapboxgl.Map | null, readyVersion: number, view: TeamNowMapView | null, selectedIds: string[], onSelect?: (ids: string[]) => void) {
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
      const collection = teamNowGeoJson(view.items);
      if (!map.getSource(SOURCE)) map.addSource(SOURCE, {
        type: 'geojson', data: collection, cluster: true, clusterRadius: 42, clusterMaxZoom: 14,
        clusterProperties: { managerCount: ['+', ['get', 'count']] },
      });
      else (map.getSource(SOURCE) as mapboxgl.GeoJSONSource).setData(collection);
      if (!map.getLayer(TEAM_NOW_LAYERS[0])) map.addLayer({ id: TEAM_NOW_LAYERS[0], type: 'circle', source: SOURCE, filter: ['has', 'point_count'], paint: { 'circle-radius': 23, 'circle-color': '#1e40af', 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } });
      if (!map.getLayer(TEAM_NOW_LAYERS[1])) map.addLayer({ id: TEAM_NOW_LAYERS[1], type: 'circle', source: SOURCE, filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 19, 'circle-color': ['get', 'color'], 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } });
      if (!map.getLayer(TEAM_NOW_LAYERS[2])) map.addLayer({ id: TEAM_NOW_LAYERS[2], type: 'symbol', source: SOURCE, layout: {
        'text-field': ['case', ['has', 'point_count'], ['to-string', ['get', 'managerCount']], ['get', 'label']],
        'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true,
      }, paint: { 'text-color': '#ffffff' } });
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
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      if (feature.properties?.cluster) {
        try {
          const center = feature.geometry.coordinates as [number, number];
          (map.getSource(SOURCE) as mapboxgl.GeoJSONSource).getClusterExpansionZoom(Number(feature.properties.cluster_id), (error, zoom) => {
            if (!disposed && !error && zoom != null) map.easeTo({ center, zoom, duration: 500 });
          });
        } catch { /* source may have changed during refresh */ }
      } else {
        callback.current?.(JSON.parse(String(feature.properties?.ids ?? '[]')));
      }
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { map.getCanvas().style.cursor = ''; };
    for (const id of TEAM_NOW_LAYERS.slice(0, 2)) {
      map.on('click', id, click); map.on('mouseenter', id, enter); map.on('mouseleave', id, leave);
    }
    map.on('style.load', sync);
    map.on('idle', syncIfMissing);
    function syncIfMissing() { if (needsSync || !map.getSource(SOURCE)) sync(); }
    sync();
    return () => {
      disposed = true; map.off('style.load', sync); map.off('idle', syncIfMissing); leave();
      for (const id of TEAM_NOW_LAYERS.slice(0, 2)) {
        map.off('click', id, click); map.off('mouseenter', id, enter); map.off('mouseleave', id, leave);
      }
    };
  }, [map, readyVersion, view]);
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
