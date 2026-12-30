import { useEffect, useRef, type RefObject } from 'react';
import mapboxgl from 'mapbox-gl';
import { padePortfolioPlaces, type PadePlaceSelection, type PadePortfolioMapState } from '@/lib/padeTeam';
import { PLANNER_PRIORITY_BADGE_LAYER_IDS } from '@/lib/plannerPriorityBadges';

const LAYERS = ['region-overlay-lojas-cir', 'region-overlay-agencias-cir', 'region-overlay-agencias-badge',
  'selected-overlay-loja-cir', 'selected-overlay-agencia-cir', 'selected-overlay-agencia-badge', ...PLANNER_PRIORITY_BADGE_LAYER_IDS];
const isOtherOverlay = (id: string) => /^(structure-|supervision-area-|supervisions-compare-|planner-)/.test(id)
  && !PLANNER_PRIORITY_BADGE_LAYER_IDS.some((layer) => layer === id);

export function usePadePortfolioMap({ mapRef, version, state, expanded, statusRail, onSelect, onError }: {
  mapRef: RefObject<mapboxgl.Map | null>; version: number; state: PadePortfolioMapState | null;
  expanded: boolean; statusRail: boolean; onSelect?: (place: PadePlaceSelection) => void; onError?: (message: string | null) => void;
}) {
  const live = useRef({ state, expanded, statusRail, onSelect, onError });
  live.current = { state, expanded, statusRail, onSelect, onError };
  const drawRef = useRef<(() => void) | null>(null);
  const active = state !== null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !active || !map.getLayer('region-overlay-lojas-cir')) return;
    const hidden = new Map<string, 'visible' | 'none'>();
    let hiding = false;
    let disposed = false;
    let fittedTick = -1;
    const hideOriginals = () => {
      if (hiding || disposed) return;
      hiding = true;
      try {
        for (const layer of map.getStyle().layers ?? []) {
          if (!isOtherOverlay(layer.id)) continue;
          const visibility = map.getLayoutProperty(layer.id, 'visibility') === 'none' ? 'none' : 'visible';
          if (!hidden.has(layer.id) || visibility === 'visible') hidden.set(layer.id, visibility);
          if (visibility !== 'none') map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      } finally { hiding = false; }
    };
    try {
      // Dados e seleção passam pelas fontes e pelos marcadores já existentes no MapComponent.
      hideOriginals();
      map.on('styledata', hideOriginals);
      const draw = () => {
        const current = live.current.state;
        if (!current || disposed) return;
        try {
          const places = padePortfolioPlaces(current.portfolio).filter((place) =>
            place.coordinates && (!current.storesOnly || place.kind === 'loja'));
          if (current.tick !== fittedTick) {
            fittedTick = current.tick;
            const targets = current.focus ? places.filter((place) => place.kind === current.focus!.kind && place.id === current.focus!.id) : places;
            if (targets.length) {
              const bounds = new mapboxgl.LngLatBounds(); targets.forEach((place) => bounds.extend(place.coordinates!));
              const width = map.getContainer().clientWidth;
              const rail = live.current.statusRail;
              map.fitBounds(bounds, { padding: { top: rail ? 120 : 65, right: 45, bottom: 75,
                left: (live.current.expanded && width >= 768 ? 435 : 35) + (rail ? 65 : 0) },
                maxZoom: current.focus ? 15 : 12, duration: 650 });
            }
            live.current.onError?.(targets.length ? null : 'Nenhum item desta carteira possui coordenadas disponíveis.');
          }
        } catch { live.current.onError?.('Não foi possível localizar a carteira no mapa. Tente localizar novamente.'); }
      };
      drawRef.current = draw;
      const clicked = new WeakSet<MouseEvent>();
      const click = (event: mapboxgl.MapLayerMouseEvent) => {
        const current = live.current.state;
        if (!current || clicked.has(event.originalEvent)) return;
        clicked.add(event.originalEvent);
        const feature = event.features?.[0];
        const properties = feature?.properties;
        if (properties?.kind === 'loja' || properties?.kind === 'agencia') {
          const id = String(properties.kind === 'loja' ? properties.chave_loja ?? String(properties.id).replace(/^sql-loja-/, '') : properties.cod_ag);
          if (padePortfolioPlaces(current.portfolio).some((place) => place.kind === properties.kind && place.id === id)) {
            live.current.onSelect?.({ kind: properties.kind, id });
          }
        }
      };
      const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
      const leave = () => { map.getCanvas().style.cursor = ''; };
      const interactive = LAYERS.filter((id) => map.getLayer(id));
      interactive.forEach((id) => { map.on('click', id, click); map.on('mouseenter', id, enter); map.on('mouseleave', id, leave); });
      draw();
      return () => {
        disposed = true; drawRef.current = null;
        map.off('styledata', hideOriginals);
        interactive.forEach((id) => { map.off('click', id, click); map.off('mouseenter', id, enter); map.off('mouseleave', id, leave); });
        try {
          map.getCanvas().style.cursor = '';
          hidden.forEach((visibility, id) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility); });
        } catch { /* A troca de estilo pode ja ter destruido esta instancia. */ }
      };
    } catch {
      map.off('styledata', hideOriginals);
      hidden.forEach((visibility, id) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility); });
      live.current.onError?.('Não foi possível desenhar a carteira no mapa. Tente localizar novamente.');
    }
  }, [mapRef, version, active]);

  useEffect(() => { drawRef.current?.(); }, [state, expanded]);
}
