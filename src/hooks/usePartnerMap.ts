import { useEffect, useMemo, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import mapboxgl from 'mapbox-gl';
import { useAuth } from '@/context/AuthContext';
import type { SqlHierarchyFilter } from '@/data/commercialStructureMock';
import { filterRegionMapPoints } from '@/data/regionMapPointsMock';
import { fetchPartnerPoints, type PartnerKind, type PartnerPoint } from '@/lib/mapDataApi';
import { buildAgencyCirclePaint } from '@/lib/agencyMarkerStyle';
import { AGENCY_MARKER_BADGE_ICON_SIZE } from '@/lib/agencyMarkerBadge';
import { setMarkerSourceData } from '@/lib/mapMarkerSources';
import { multiplierColors } from '@/lib/markerColors';
import { MANAGER_VISIT_HALO_RADIUS } from '@/lib/managerMarkerStyle';
import { agencyMapPopupHoverOptions } from '@/components/AgencyInfoPopup';

export const PARTNERS = {
  multiplicador: { name: 'Multiplicador', label: 'Multiplicadores', color: '#7043c5', badge: 'M' },
  funcionario: { name: 'Funcionário do multiplicador', label: 'Funcionários dos multiplicadores', color: '#007e78', badge: 'F' },
  consultor: { name: 'Consultor', label: 'Consultores', color: '#1d62b9', badge: 'C' },
} as const;
export const partnerKinds = Object.keys(PARTNERS) as PartnerKind[];
export const PARTNER_LAYER = 'partner-points';
const SOURCE = 'partner-network';
const HALO = 'partner-highlight';
const BADGES = 'partner-badges';
const BADGE_SIZE = 64;

function badge(kind: PartnerKind, color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = BADGE_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(32, 32, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'white';
  ctx.font = 'bold 43px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(PARTNERS[kind].badge, 32, 34);
  return ctx.getImageData(0, 0, BADGE_SIZE, BADGE_SIZE);
}

function hoverCard(point: PartnerPoint, color: string) {
  const box = document.createElement('div');
  box.className = 'agency-popup-card agency-popup-card--compact';
  const label = document.createElement('strong');
  const style = PARTNERS[point.kind];
  label.className = 'text-[11px] uppercase tracking-wide';
  label.style.color = color;
  label.textContent = style.name;
  const title = document.createElement('h3');
  title.className = 'agency-popup-title';
  title.textContent = point.nome;
  const city = document.createElement('p');
  city.className = 'agency-popup-address';
  city.textContent = [point.municipio, point.uf].filter(Boolean).join(' / ');
  box.append(label, title, city);
  return box;
}

interface Options {
  mapRef: RefObject<mapboxgl.Map | null>;
  version: number;
  styleUrl: string;
  hierarchy: SqlHierarchyFilter | null;
  codAg: string | null;
  municipality: GeoJSON.Feature | null;
  state: GeoJSON.Feature | null;
  otherSelection: unknown;
  onRouteToPoint: (coordinates: [number, number], name: string) => boolean;
}

export function usePartnerMap({ mapRef, version, styleUrl, hierarchy, codAg, municipality, state,
  otherSelection, onRouteToPoint }: Options) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [levels, setLevels] = useState<PartnerKind[]>(partnerKinds);
  const [colorByMultiplier, setColorByMultiplier] = useState(false);
  const [hits, setHits] = useState<PartnerPoint[]>([]);
  const [index, setIndex] = useState(0);
  const [areaHidden, setAreaHidden] = useState(false);
  const [networkVisibility, setNetworkVisibility] = useState({ agencies: true, stores: true });
  // Pré-carrega o escopo autenticado. Abrir o menu ou ativar uma camada reutiliza a mesma consulta.
  const query = useQuery({
    queryKey: ['partner-map', user?.funcional, user?.role, user?.isAdmin, hierarchy, codAg],
    queryFn: ({ signal }) => fetchPartnerPoints(hierarchy, codAg, signal),
    enabled: !!user,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const pointColor = useMemo(() => {
    const colors = colorByMultiplier ? multiplierColors(query.data?.points ?? []) : null;
    return (point: PartnerPoint) => (point.codMult != null && colors?.get(point.codMult)) || PARTNERS[point.kind].color;
  }, [colorByMultiplier, query.data]);
  const available = useMemo(() => filterRegionMapPoints(query.data?.points ?? [], municipality, state),
    [query.data, municipality, state]);
  const points = useMemo(() => enabled ? available.filter(p => levels.includes(p.kind)) : [],
    [enabled, available, levels]);
  const selected = points.includes(hits[index]) ? hits[index] : null;
  const area = selected?.codMult != null ? query.data?.areas?.[selected.codMult] : undefined;
  const network = selected?.codMult != null ? query.data?.networks?.[selected.codMult] : undefined;
  useEffect(() => { setHits([]); }, [points, otherSelection]);
  useEffect(() => {
    setAreaHidden(false);
    setNetworkVisibility({ agencies: true, stores: true });
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !points.length) return;
    const popup = new mapboxgl.Popup({ ...agencyMapPopupHoverOptions, maxWidth: '285px' });
    const icons = new Map<string, { kind: PartnerKind; color: string }>();
    const data: GeoJSON.FeatureCollection<GeoJSON.Point> = {
      type: 'FeatureCollection',
      features: points.map((p, id) => {
        const color = pointColor(p);
        const icon = `partner-${p.kind}-${color.slice(1)}`;
        icons.set(icon, { kind: p.kind, color });
        return {
          type: 'Feature', geometry: { type: 'Point', coordinates: p.lngLat },
          properties: { id, kind: p.kind, color, icon, priority: p.kind === 'multiplicador' ? 1 : 0 },
        };
      }),
    };
    function draw() {
      if (!map || map.getLayer(PARTNER_LAYER)) return;
      if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      setMarkerSourceData(map, map.getSource(SOURCE) as mapboxgl.GeoJSONSource, data);
      for (const [key, { kind, color }] of icons) {
        if (!map.hasImage(key)) map.addImage(key, badge(kind, color));
      }
      map.addLayer({ id: HALO, type: 'circle', source: SOURCE, filter: ['==', ['get', 'id'], -1],
        paint: { 'circle-radius': MANAGER_VISIT_HALO_RADIUS, 'circle-color': ['get', 'color'],
          'circle-opacity': 0.22, 'circle-stroke-width': 1.5, 'circle-stroke-color': ['get', 'color'] } });
      map.addLayer({ id: PARTNER_LAYER, type: 'circle', source: SOURCE,
        layout: { 'circle-sort-key': ['get', 'priority'] },
        paint: { ...buildAgencyCirclePaint(styleUrl), 'circle-color': ['get', 'color'] } });
      map.addLayer({ id: BADGES, type: 'symbol', source: SOURCE,
        layout: { 'icon-image': ['get', 'icon'], 'symbol-sort-key': ['get', 'priority'],
          'icon-size': AGENCY_MARKER_BADGE_ICON_SIZE, 'icon-allow-overlap': true,
          'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' } });
    }
    const click = (event: mapboxgl.MapLayerMouseEvent) => {
      const matches = [...new Set((event.features ?? []).map(f => points[f.properties.id]).filter(Boolean))];
      const first = matches[0];
      if (!first) return;
      popup.remove();
      if (event.originalEvent.shiftKey && onRouteToPoint(first.lngLat, first.nome)) return;
      setAreaHidden(false);
      setNetworkVisibility({ agencies: true, stores: true });
      setHits(matches);
      setIndex(0);
    };
    let hovered: PartnerPoint | undefined;
    const move = (event: mapboxgl.MapLayerMouseEvent) => {
      const point = points[event.features?.[0]?.properties.id];
      if (!point || hovered === point) return;
      hovered = point;
      map.getCanvas().style.cursor = 'pointer';
      const geometry = event.features?.[0]?.geometry;
      const anchor = geometry?.type === 'Point' ? geometry.coordinates as [number, number] : point.lngLat;
      popup.setLngLat(anchor).setDOMContent(hoverCard(point, pointColor(point))).addTo(map);
    };
    const leave = () => {
      hovered = undefined;
      map.getCanvas().style.cursor = '';
      popup.remove();
    };
    map.on('style.load', draw);
    map.on('idle', draw);
    map.on('click', PARTNER_LAYER, click);
    map.on('mousemove', PARTNER_LAYER, move);
    map.on('mouseleave', PARTNER_LAYER, leave);
    if (map.isStyleLoaded() || map.getLayer('region-overlay-lojas-cir')) draw();
    return () => {
      leave();
      map.off('style.load', draw);
      map.off('idle', draw);
      map.off('click', PARTNER_LAYER, click);
      map.off('mousemove', PARTNER_LAYER, move);
      map.off('mouseleave', PARTNER_LAYER, leave);
      for (const id of [BADGES, PARTNER_LAYER, HALO]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE)) {
        setMarkerSourceData(map, map.getSource(SOURCE) as mapboxgl.GeoJSONSource, { type: 'FeatureCollection', features: [] });
        map.removeSource(SOURCE);
      }
      for (const key of icons.keys()) if (map.hasImage(key)) map.removeImage(key);
    };
  }, [mapRef, version, points, styleUrl, onRouteToPoint, pointColor]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !points.length) return;
    const highlight = () => {
      if (map.getLayer(HALO)) map.setFilter(HALO, ['==', ['get', 'id'], selected ? points.indexOf(selected) : -1]);
    };
    highlight();
    map.on('style.load', highlight);
    return () => { map.off('style.load', highlight); };
  }, [mapRef, version, points, styleUrl, selected, pointColor]);

  return { open, setOpen, enabled, setEnabled, levels, setLevels, available, selected, index, setIndex, hits,
    area, areaHidden, toggleArea: () => setAreaHidden(hidden => !hidden),
    network, networkVisibility, setNetworkVisibility,
    colorByMultiplier, setColorByMultiplier, pointColor,
    close: () => setHits([]), links: query.data?.links ?? [], loading: query.isLoading, error: query.isError,
    retry: () => void query.refetch(), loaded: !!query.data };
}
