import { useEffect, useMemo, useState } from 'react';
import { fetchDrivingRoute } from '@/lib/mapboxDirections';
import { loadTerritorySeatRoutes, simulationSeatRouteCandidates } from '@/lib/territorySeatRoutes';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';

const EMPTY_DISTANCES = new Map<number, number>();
const EMPTY_KEYS = new Set<number>();
const EMPTY_SOURCES = new Map<number, string>();

/** Share the map/export route cache, with independent per-manager failure and loading states. */
export function useSimulationSeatDistances(input: SimulationData, result: SimulationResult, enabled: boolean) {
  const candidates = useMemo(() => simulationSeatRouteCandidates(input, result), [input, result]);
  const requestKey = JSON.stringify(candidates.map(candidate => [candidate.managerKey, candidate.cacheKey]));
  const candidateKeys = useMemo(() => new Set(candidates.map(candidate => candidate.managerKey)), [candidates]);
  const [state, setState] = useState<{ requestKey: string; distances: Map<number, number>; sources: Map<number, string>; completed: Set<number> } | null>(null);
  useEffect(() => {
    if (!enabled || !candidates.length) { setState(null); return; }
    const controller = new AbortController();
    setState({ requestKey, distances: EMPTY_DISTANCES, sources: EMPTY_SOURCES, completed: EMPTY_KEYS });
    void loadTerritorySeatRoutes(candidates, (key, coordinates) => fetchDrivingRoute(key, coordinates), {
      signal: controller.signal,
      onProgress: progress => {
        if (controller.signal.aborted) return;
        setState({ requestKey, completed: new Set(progress.completedKeys), sources: new Map(progress.data.features.map(feature => [Number(feature.properties?.chave_supervisao), String(feature.properties?.distanceSource)])), distances: new Map(progress.data.features.map(feature => [
          Number(feature.properties?.chave_supervisao), Number(feature.properties?.distanceKm),
        ])) });
      },
    });
    return () => controller.abort();
  }, [enabled, candidates, requestKey]);
  const active = enabled && state?.requestKey === requestKey ? state : null;
  return { distances: active?.distances ?? EMPTY_DISTANCES, sources: active?.sources ?? EMPTY_SOURCES, completed: active?.completed ?? EMPTY_KEYS, candidateKeys };
}
