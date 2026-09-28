import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { fetchAgencyPoints, fetchStorePoints } from '@/lib/mapDataApi';
import { territoryOverlayPoints } from '@/lib/territoryOverlayPoints';
import type { TerritoryFocus, TerritoryMapState } from '@/lib/territoryApi';

export function useTerritoryOverlayPoints(state: TerritoryMapState | null, focus: TerritoryFocus | null) {
  const { user } = useAuth();
  const managerKey = focus && state?.selectedKeys.includes(focus.key)
    && state.data?.items.some((item) => item.chaveSupervisao === focus.key) ? focus.key : null;
  const query = useQuery({
    queryKey: ['territory-marker-details', user?.funcional, user?.role, user?.isAdmin, managerKey, state?.data?.generatedAt],
    enabled: managerKey != null,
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
  const stores = useMemo(() => territoryOverlayPoints(state?.data?.storePoints, managerKey, 'loja', query.data?.stores),
    [state?.data?.storePoints, managerKey, query.data?.stores]);
  const agencies = useMemo(() => territoryOverlayPoints(state?.data?.agencyPoints, managerKey, 'agencia', query.data?.agencies),
    [state?.data?.agencyPoints, managerKey, query.data?.agencies]);
  return { managerKey, stores, agencies, error: query.error };
}
