import type mapboxgl from 'mapbox-gl';
import { MAPBOX_CONFIG } from '@/lib/mapbox-config';

const { interactive3d, zoom: zoomConfig } = MAPBOX_CONFIG;

export type SavedMapCamera = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

export function getPointCoordinates(
  input: GeoJSON.Feature | mapboxgl.LngLatLike
): [number, number] | null {
  if (Array.isArray(input) && input.length >= 2) {
    return [input[0], input[1]];
  }
  if (input && typeof input === 'object' && 'lng' in input && 'lat' in input) {
    const ll = input as mapboxgl.LngLat;
    return [ll.lng, ll.lat];
  }
  const feature = input as GeoJSON.Feature;
  const geom = feature?.geometry;
  if (geom?.type === 'Point') {
    const { original_lng, original_lat } = feature.properties ?? {};
    if (Number.isFinite(original_lng) && Number.isFinite(original_lat)) return [original_lng, original_lat];
    const c = geom.coordinates as [number, number];
    return [c[0], c[1]];
  }
  return null;
}

export function fitMapToBrazilOverview(m: mapboxgl.Map, options?: { duration?: number }): void {
  const { center, zoom } = MAPBOX_CONFIG.initialBrazilView;
  const duration = options?.duration ?? 0;
  try {
    if (duration <= 0) {
      m.jumpTo({ center, zoom, pitch: 0, bearing: 0 });
      return;
    }
    m.easeTo({ center, zoom, pitch: 0, bearing: 0, duration, essential: true });
  } catch {
    /* ignore */
  }
}

export function applyMapScrollZoomSettings(m: mapboxgl.Map): void {
  const cfg = MAPBOX_CONFIG.scrollZoom;
  if (!cfg) return;
  try {
    m.scrollZoom.enable();
    const handler = m.scrollZoom as typeof m.scrollZoom & {
      setWheelZoomRate?: (rate: number) => void;
      setZoomRate?: (rate: number) => void;
    };
    if (cfg.wheelZoomRate != null && typeof handler.setWheelZoomRate === 'function') {
      handler.setWheelZoomRate(cfg.wheelZoomRate);
    }
    if (cfg.zoomRate != null && typeof handler.setZoomRate === 'function') {
      handler.setZoomRate(cfg.zoomRate);
    }
  } catch {
    /* ignore */
  }
}

/** Liga/desliga o zoom por retângulo (Shift+arrastar) do Mapbox. */
export function setMapBoxZoomEnabled(m: mapboxgl.Map, enabled: boolean): void {
  try {
    if (enabled) m.boxZoom.enable();
    else m.boxZoom.disable();
  } catch {
    /* ignore */
  }
}

/**
 * Garante que um foco programatico de camera nao deixe o mapa preso.
 * Cada handler e restaurado isoladamente para manter compatibilidade entre
 * versoes do Mapbox GL e dispositivos com mouse ou toque.
 *
 * `enableBoxZoom` deve ficar `false` na jornada de análise de distância,
 * onde Shift+clique seleciona pontos A/B e o boxZoom do Mapbox conflita.
 */
export function enableMapInteractions(
  m: mapboxgl.Map,
  options?: { enableBoxZoom?: boolean }
): void {
  const enableBoxZoom = options?.enableBoxZoom ?? true;
  try { m.dragPan.enable(); } catch { /* ignore */ }
  setMapBoxZoomEnabled(m, enableBoxZoom);
  try { m.doubleClickZoom.enable(); } catch { /* ignore */ }
  try { m.keyboard.enable(); } catch { /* ignore */ }
  try { m.dragRotate.enable(); } catch { /* ignore */ }
  try { m.touchZoomRotate.enable(); } catch { /* ignore */ }
  applyMapScrollZoomSettings(m);
}

export function captureMapCamera(m: mapboxgl.Map): SavedMapCamera {
  const center = m.getCenter();
  return {
    center: [center.lng, center.lat],
    zoom: m.getZoom(),
    bearing: m.getBearing(),
    pitch: m.getPitch(),
  };
}

export function restoreMapCamera(m: mapboxgl.Map, camera: SavedMapCamera): void {
  try {
    m.jumpTo({
      center: camera.center,
      zoom: camera.zoom,
      bearing: camera.bearing,
      pitch: camera.pitch,
    });
  } catch {
    /* ignore */
  }
}

function resolveFocusZoom(currentZoom: number): number {
  // Incremento leve (+0.6) para não “pular” o zoom quando já está perto da região.
  const target = Math.max(
    interactive3d.focusZoomMin,
    Math.min(zoomConfig.max, Math.max(currentZoom + 0.6, interactive3d.focusZoomStreet))
  );
  return target;
}

export function animateToPointFocus(m: mapboxgl.Map, center: [number, number], options?: { minZoom?: number }): void {
  const currentZoom = m.getZoom();
  const targetZoom = Math.min(zoomConfig.max, Math.max(resolveFocusZoom(currentZoom), options?.minZoom ?? 0));
  const zoomDelta = Math.abs(currentZoom - targetZoom);
  const useFlyTo = zoomDelta > interactive3d.focusFlyToZoomDelta;

  const camera = {
    center,
    zoom: targetZoom,
    pitch: interactive3d.focusPitch,
    bearing: m.getBearing(),
    offset: interactive3d.focusOffset,
    duration: interactive3d.focusDurationMs,
    essential: true,
  };

  try {
    if (useFlyTo) {
      m.flyTo(camera);
    } else {
      m.easeTo(camera);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Vista superior (pitch 0) e norte para cima (bearing 0).
 * Mantém o ponto e o zoom atuais; cancela animação em curso para o reset valer.
 */
export function resetToTopDownView(m: mapboxgl.Map): void {
  try {
    m.stop();
    const center = m.getCenter();
    m.easeTo({
      center: [center.lng, center.lat],
      zoom: m.getZoom(),
      pitch: 0,
      bearing: 0,
      duration: interactive3d.flatDurationMs,
      essential: true,
    });
  } catch {
    /* ignore */
  }
}

/** Restaura câmera salva antes do foco; sem `restore`, apenas nivela pitch/bearing em 0. */
export function animateToFlatView(m: mapboxgl.Map, restore?: SavedMapCamera | null): void {
  try {
    if (restore) {
      m.easeTo({
        center: restore.center,
        zoom: restore.zoom,
        bearing: restore.bearing,
        pitch: restore.pitch,
        duration: interactive3d.flatDurationMs,
        essential: true,
      });
      return;
    }
    resetToTopDownView(m);
  } catch {
    /* ignore */
  }
}
