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
  seatVisibility: boolean | null = null, seatLevels?: readonly CommercialSeatLevel[],
  storeVisibility?: boolean) {
  const { user } = useAuth();
  // The store and agency buttons use the same selection, independent of the
  // bulk switch. A focused manager still takes precedence over the legend.
  const { managerKey, visibleManagerKeys: agencyKeys } = useMemo(() => territoryMarkerScope(
    state ? { ...state, showAllPoints: true } : null, focus), [state, focus]);
  const showStores = storeVisibility ?? (managerKey != null || state?.showAllPoints);
  const visibleManagerKeys = useMemo(() => showStores ? agencyKeys : [], [showStores, agencyKeys]);
  const pointsVisible = visibleManagerKeys.length > 0;
  const preview2027 = state?.data?.preview2027 === true;
  const useSnapshot = preview2027 || state?.presentation === 'simulation';
  // The commercial-team button controls seats independently of agency/store markers.
  const seatManagerKeys = useMemo(() => seatVisibility === false ? [] : territoryMarkerScope(
    state && (seatVisibility === true || preview2027) ? { ...state, showAllPoints: true } : state, focus).visibleManagerKeys,
  [state, focus, seatVisibility, preview2027]);
  const seatQuery = useQuery({
    queryKey: ['territory-commercial-seats', user?.funcional, user?.role, user?.isAdmin, state?.data?.generatedAt],
    enabled: seatManagerKeys.length > 0 && !useSnapshot,
    queryFn: () => fetchCommercialSeatPoints({ hierarchy: null }),
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
  const seats = useMemo(() => state?.presentation === 'simulation' ? []
    : territoryOverlaySeats(state?.data?.items ?? [], seatManagerKeys,
      (preview2027 ? state?.data?.previewSeats : seatQuery.data) ?? [], preview2027 ? undefined : seatLevels, state?.colorByManager),
  [state?.presentation, state?.data, state?.colorByManager, preview2027, seatManagerKeys, seatQuery.data, seatLevels]);
  const query = useQuery({
    queryKey: ['territory-marker-details', user?.funcional, user?.role, user?.isAdmin, managerKey, state?.data?.generatedAt],
    // Bulk markers use the snapshot; enrich details only for a focused manager.
    enabled: managerKey != null && !useSnapshot,
    queryFn: async () => {
      const hierarchy = { chaveSupervisao: managerKey! };
      const [agencies, stores] = await Promise.all([
        fetchAgencyPoints({ hierarchy }),
        fetchStorePoints({ hierarchy, popupReady: true }),
      ]);
      return { agencies, stores };
    },
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
  const comparison = state?.simulationComparison;
  const stores = useMemo(() => territoryOverlayPoints(filterExecutivePoints(comparison?.mode === 'compare' ? simulationComparisonPoints(comparison, visibleManagerKeys, 'store') : state?.data?.storePoints, state?.pointFilter?.stores),
    visibleManagerKeys, 'loja', useSnapshot ? undefined : query.data?.stores),
    [comparison, state?.data?.storePoints, useSnapshot, visibleManagerKeys, query.data?.stores, state?.pointFilter?.stores]);
  const agencies = useMemo(() => territoryOverlayPoints(filterExecutivePoints(comparison?.mode === 'compare' ? simulationComparisonPoints(comparison, agencyKeys, 'agency') : state?.data?.agencyPoints, state?.pointFilter?.agencies),
    agencyKeys, 'agencia', useSnapshot ? undefined : query.data?.agencies),
    [comparison, state?.data?.agencyPoints, useSnapshot, agencyKeys, query.data?.agencies, state?.pointFilter?.agencies]);
  return { managerKey, hasSelection: agencyKeys.length > 0, pointsVisible, stores, agencies, seats, seatsLoading: seatQuery.isFetching, error: query.error ?? seatQuery.error };
}
