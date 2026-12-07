import { useEffect, useMemo, useState } from 'react';
import { fetchDrivingRoute } from '@/lib/mapboxDirections';
import { loadTerritorySeatRoutes, territorySeatRouteCandidates, type TerritorySeatRouteResult } from '@/lib/territorySeatRoutes';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export function useTerritorySeatRoutes(current: GeoJSON.FeatureCollection | undefined, proposed: GeoJSON.FeatureCollection | undefined,
  selectedKeys: number[], focusKey: number | undefined, enabled: boolean) {
  const candidates = useMemo(() => territorySeatRouteCandidates(current ?? EMPTY, proposed ?? EMPTY, selectedKeys, focusKey),
    [current, proposed, selectedKeys, focusKey]);
  const requestKey = JSON.stringify(candidates.map(candidate => [candidate.managerKey, candidate.cacheKey]));
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<(TerritorySeatRouteResult & { requestKey: string; loading: boolean }) | null>(null);
  useEffect(() => {
    if (!enabled || !candidates.length) { setState(null); return; }
    const controller = new AbortController();
    setState({ requestKey, data: { type: 'FeatureCollection', features: [] }, completed: 0, failed: 0, completedKeys: [], loading: true });
    void loadTerritorySeatRoutes(candidates, (key, coordinates) => fetchDrivingRoute(key, coordinates, { retryFailed: true }), {
      signal: controller.signal,
      onProgress: result => { if (!controller.signal.aborted) setState({ ...result, requestKey, loading: result.completed < candidates.length }); },
    });
    return () => controller.abort();
  }, [enabled, candidates, requestKey, attempt]);
  const active = enabled && state?.requestKey === requestKey ? state : null;
  return { data: active?.data ?? EMPTY, total: candidates.length, failed: active?.failed ?? 0,
    loading: enabled && candidates.length > 0 && (!active || active.loading), retry: () => setAttempt(value => value + 1) };
}
