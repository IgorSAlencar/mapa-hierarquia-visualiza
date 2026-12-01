import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { fetchAgencyPoints, fetchStorePoints } from '@/lib/mapDataApi';
import { territoryOverlayPoints } from '@/lib/territoryOverlayPoints';
import { simulationComparisonPoints } from '@/lib/territorySimulationPresentation';
import { territoryMarkerScope } from '@/lib/territorySelection';
import type { TerritoryFocus, TerritoryMapState } from '@/lib/territoryApi';

export function useTerritoryOverlayPoints(state: TerritoryMapState | null, focus: TerritoryFocus | null) {
  const { user } = useAuth();
  const { managerKey, visibleManagerKeys } = useMemo(() => territoryMarkerScope(state, focus), [state, focus]);
  const pointsVisible = visibleManagerKeys.length > 0;
  const query = useQuery({
    queryKey: ['territory-marker-details', user?.funcional, user?.role, user?.isAdmin, managerKey, state?.data?.generatedAt],
    // Bulk markers use the snapshot; enrich details only for a focused manager.
    enabled: managerKey != null && state?.presentation !== 'simulation',
    queryFn: async () => {
      const hierarchy = { chaveSupervisao: managerKey! };
      const [agencies, stores] = await Promise.all([
        fetchAgencyPoints({ hierarchy }),
        fetchStorePoints({ hierarchy, popupReady: true, segment: 'varejo' }),
      ]);
      return { agencies, stores };
    },
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
  const comparison = state?.simulationComparison;
  const stores = useMemo(() => territoryOverlayPoints(comparison?.mode === 'compare' ? simulationComparisonPoints(comparison, visibleManagerKeys, 'store') : state?.data?.storePoints,
    visibleManagerKeys, 'loja', state?.presentation === 'simulation' ? undefined : query.data?.stores),
    [comparison, state?.data?.storePoints, state?.presentation, visibleManagerKeys, query.data?.stores]);
  const agencies = useMemo(() => territoryOverlayPoints(comparison?.mode === 'compare' ? simulationComparisonPoints(comparison, visibleManagerKeys, 'agency') : state?.data?.agencyPoints,
    visibleManagerKeys, 'agencia', state?.presentation === 'simulation' ? undefined : query.data?.agencies),
    [comparison, state?.data?.agencyPoints, state?.presentation, visibleManagerKeys, query.data?.agencies]);
  return { managerKey, pointsVisible, stores, agencies, error: query.error };
}
