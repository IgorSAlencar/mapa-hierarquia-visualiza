import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { fetchAgencyPoints, fetchStorePoints } from '@/lib/mapDataApi';
import { padePortfolioPoints, type PadePortfolioMapState } from '@/lib/padeTeam';

export function usePadePortfolioPoints(state: PadePortfolioMapState | null) {
  const { user } = useAuth();
  const entityType = state?.entity?.entityType;
  const entityKey = state?.entity?.entityKey;
  const query = useQuery({
    queryKey: ['pade-map-details', user?.funcional, user?.role, user?.isAdmin, entityType, entityKey, state?.portfolio.generatedAt],
    enabled: state !== null,
    queryFn: async () => {
      const hierarchy = entityKey == null ? null : entityType === 5 ? { chaveGerenciaArea: entityKey }
        : entityType === 4 ? { chaveCoordenacao: entityKey } : { chaveSupervisao: entityKey };
      const [agencies, stores] = await Promise.all([
        fetchAgencyPoints({ hierarchy }),
        fetchStorePoints({ hierarchy, popupReady: true, segment: 'varejo', excludeClosed: true }),
      ]);
      return [...agencies, ...stores];
    },
    staleTime: 5 * 60_000, gcTime: 5 * 60_000, retry: false,
  });
  return useMemo(() => padePortfolioPoints(state?.portfolio, query.data), [state?.portfolio, query.data]);
}
