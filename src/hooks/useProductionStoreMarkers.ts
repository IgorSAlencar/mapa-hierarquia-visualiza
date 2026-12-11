import { useEffect, useState } from 'react';
import { fetchProductionHeatmapStores, type ProductionHeatmapStoreRow } from '@/lib/mapDataApi';

const EMPTY_STORES: ProductionHeatmapStoreRow[] = [];

export function useProductionStoreMarkers({ enabled, metricId, period, uf, municipalityCode }: {
  enabled: boolean;
  metricId?: string;
  period: number | null;
  uf: string | null;
  municipalityCode: string | null;
}) {
  const [retry, setRetry] = useState(0);
  const key = `${metricId}|${period}|${uf}|${municipalityCode}|${retry}`;
  const [result, setResult] = useState<{
    key: string; stores: ProductionHeatmapStoreRow[]; loading: boolean; error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!enabled || !metricId || !period) return;
    const controller = new AbortController();
    setResult({ key, stores: [], loading: true, error: null });
    const scope = municipalityCode ? { municipalityCode } : uf ? { uf } : { scope: 'brazil' as const };
    void fetchProductionHeatmapStores(metricId, period, scope, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key, stores: data.stores, loading: false, error: null });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, stores: [], loading: false,
        error: error instanceof Error ? error.message : 'Não foi possível carregar a situação das lojas.' });
    });
    return () => controller.abort();
  }, [enabled, metricId, period, uf, municipalityCode, key]);
  const current = result?.key === key ? result : null;
  return {
    stores: enabled ? current?.stores ?? EMPTY_STORES : EMPTY_STORES,
    loading: enabled && Boolean(metricId && period) && (current?.loading ?? true),
    error: enabled ? current?.error ?? null : null,
    retry: () => setRetry(value => value + 1),
  };
}
