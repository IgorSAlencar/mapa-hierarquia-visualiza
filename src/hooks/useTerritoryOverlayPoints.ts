import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { fetchAgencyPoints, fetchCommercialSeatPoints, fetchStorePoints, type CommercialSeatLevel } from '@/lib/mapDataApi';
import { territoryOverlayPoints, territoryOverlaySeats } from '@/lib/territoryOverlayPoints';
import { simulationComparisonPoints } from '@/lib/territorySimulationPresentation';
import { territoryMarkerScope } from '@/lib/territorySelection';
import { filterExecutivePoints } from '@/lib/territoryExecutiveMap';
import type { TerritoryFocus, TerritoryMapState } from '@/lib/territoryApi';

export function useTerritoryOverlayPoints(state: TerritoryMapState | null, focus: TerritoryFocus | null,
  seatVisibility: boolean | null = null, seatLevels?: readonly CommercialSeatLevel[]) {
  const { user } = useAuth();
  const { managerKey, visibleManagerKeys } = useMemo(() => territoryMarkerScope(state, focus), [state, focus]);
  const pointsVisible = visibleManagerKeys.length > 0;
  // The commercial-team button controls seats independently of agency/store markers.
  const seatManagerKeys = useMemo(() => seatVisibility === false ? [] : territoryMarkerScope(
    state && seatVisibility === true ? { ...state, showAllPoints: true } : state, focus).visibleManagerKeys,
  [state, focus, seatVisibility]);
  const seatQuery = useQuery({
    queryKey: ['territory-commercial-seats', user?.funcional, user?.role, user?.isAdmin, state?.data?.generatedAt],
    enabled: seatManagerKeys.length > 0 && state?.presentation !== 'simulation',
    queryFn: () => fetchCommercialSeatPoints({ hierarchy: null }),
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
  const seats = useMemo(() => state?.presentation === 'simulation' ? []
    : territoryOverlaySeats(state?.data?.items ?? [], seatManagerKeys, seatQuery.data ?? [], seatLevels),
  [state?.presentation, state?.data?.items, seatManagerKeys, seatQuery.data, seatLevels]);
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
  const stores = useMemo(() => territoryOverlayPoints(filterExecutivePoints(comparison?.mode === 'compare' ? simulationComparisonPoints(comparison, visibleManagerKeys, 'store') : state?.data?.storePoints, state?.pointFilter?.stores),
    visibleManagerKeys, 'loja', state?.presentation === 'simulation' ? undefined : query.data?.stores),
    [comparison, state?.data?.storePoints, state?.presentation, visibleManagerKeys, query.data?.stores, state?.pointFilter?.stores]);
  const agencies = useMemo(() => territoryOverlayPoints(filterExecutivePoints(comparison?.mode === 'compare' ? simulationComparisonPoints(comparison, visibleManagerKeys, 'agency') : state?.data?.agencyPoints, state?.pointFilter?.agencies),
    visibleManagerKeys, 'agencia', state?.presentation === 'simulation' ? undefined : query.data?.agencies),
    [comparison, state?.data?.agencyPoints, state?.presentation, visibleManagerKeys, query.data?.agencies, state?.pointFilter?.agencies]);
  return { managerKey, pointsVisible, stores, agencies, seats, seatsLoading: seatQuery.isFetching, error: query.error ?? seatQuery.error };
}
