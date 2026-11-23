import type mapboxgl from 'mapbox-gl';
import type { GeoJSON } from 'geojson';
import { summarizeMapGeometry, type GeometrySummary } from './mapGeometry';

const MAX_ERRORS = 50;
const MAX_SESSIONS = 5;
const MAX_SOURCES = 100;
const now = () => performance.now();

/** Remove credenciais e query strings antes de reter mensagens no diagnóstico. */
export function sanitizeMapDiagnostic(value: string): string {
  return value
    .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => url.split(/[?#]/, 1)[0])
    .replace(/((?:access_token|sku|token|api_key)=)[^&\s"'<>]+/gi, '$1[redacted]')
    .replace(/\b(?:pk|sk)\.[\w.-]+/g, '[redacted]')
    .slice(0, 1000);
}

interface SourceMetrics {
  updates: number;
  skippedUpdates: number;
  geometry?: GeometrySummary;
}
interface MapSession {
  id: number;
  style: string;
  startedAt: string;
  loadMs?: number;
  idleMs?: number;
  visibleMs?: number;
  removed: boolean;
  failures: number;
}
const sessions: MapSession[] = [];
const sources = new Map<string, SourceMetrics>();
const errors: Array<{ sessionId: number; sourceId?: string; message: string; count: number }> = [];
const activeMaps = new WeakMap<mapboxgl.Map, { session: MapSession; started: number }>();
let nextSessionId = 0;

export function recordMapSourceUpdate(sourceId: string, data: GeoJSON | string, skipped: boolean): void {
  if (!sources.has(sourceId) && sources.size >= MAX_SOURCES) return;
  const metric = sources.get(sourceId) ?? { updates: 0, skippedUpdates: 0 };
  if (skipped) metric.skippedUpdates += 1;
  else {
    metric.updates += 1;
    if (typeof data !== 'string') metric.geometry = summarizeMapGeometry(data);
    else delete metric.geometry;
  }
  sources.set(sourceId, metric);
}

export function getMapDiagnostics() {
  // Cópia independente: o console não pode alterar os contadores internos.
  return JSON.parse(JSON.stringify({ sessions, sources: Object.fromEntries(sources), errors }));
}

declare global {
  interface Window {
    __MAP_DIAGNOSTICS__?: { snapshot: typeof getMapDiagnostics };
  }
}

/** Somente memória local e limitada. Não envia telemetria nem guarda pontos/usuários. */
export function attachMapDiagnostics(map: mapboxgl.Map, style: string, started = now()): void {
  if (activeMaps.has(map)) return;
  const session: MapSession = {
    id: ++nextSessionId, style: sanitizeMapDiagnostic(style),
    startedAt: new Date().toISOString(), removed: false, failures: 0,
  };
  sessions.push(session);
  if (sessions.length > MAX_SESSIONS) sessions.shift();
  activeMaps.set(map, { session, started });
  if (typeof window !== 'undefined') window.__MAP_DIAGNOSTICS__ = { snapshot: getMapDiagnostics };
  const onLoad = () => { session.loadMs = Math.round(now() - started); };
  const onIdle = () => { session.idleMs = Math.round(now() - started); };
  const onError = (event: mapboxgl.ErrorEvent & { sourceId?: string }) => {
    session.failures += 1;
    const message = sanitizeMapDiagnostic(event.error?.message ?? 'Erro desconhecido');
    const sourceId = event.sourceId ? sanitizeMapDiagnostic(event.sourceId) : undefined;
    const previous = errors.find((item) => item.sessionId === session.id && item.message === message && item.sourceId === sourceId);
    if (previous) previous.count += 1;
    else {
      errors.push({ sessionId: session.id, sourceId, message, count: 1 });
      if (errors.length > MAX_ERRORS) errors.shift();
    }
  };
  const onRemove = () => {
    session.removed = true;
    map.off('load', onLoad);
    map.off('idle', onIdle);
    map.off('error', onError);
    map.off('remove', onRemove);
    activeMaps.delete(map);
  };
  map.once('load', onLoad);
  map.once('idle', onIdle);
  map.on('error', onError);
  map.once('remove', onRemove);
}

export function markMapVisible(map: mapboxgl.Map): void {
  const active = activeMaps.get(map);
  if (active && active.session.visibleMs == null) {
    active.session.visibleMs = Math.round(now() - active.started);
  }
}
