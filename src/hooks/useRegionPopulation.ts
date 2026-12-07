import { useEffect, useMemo, useState, type RefObject } from 'react';
import type mapboxgl from 'mapbox-gl';
import { fetchPopulationDataset, populationFeatures, type PopulationDataset, type PopulationIndicator } from '@/lib/regionPopulation';
import { buildProductionHeatmapFillColorExpression } from '@/lib/municipalityChoropleth';
import { runWhenMapStyleReady } from '@/lib/mapboxRuntime';

const SOURCE = 'region-population';
const LAYER = 'region-population-fill';

export function useRegionPopulation({ mapRef, version, uf, municipalityCode, enabled, indicator, loadMesh }: {
  mapRef: RefObject<mapboxgl.Map | null>;
  version: number;
  uf: string | null;
  municipalityCode: string | null;
  enabled: boolean;
  indicator: PopulationIndicator;
  loadMesh: RefObject<(uf: string) => Promise<GeoJSON.FeatureCollection | null>>;
}) {
  const [loaded, setLoaded] = useState<{ uf: string; data: PopulationDataset } | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [mapLoading, setMapLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const dataset = loaded?.uf === uf ? loaded.data : null;
  const rows = useMemo(() => dataset?.rows.filter((row) => row.uf === uf) ?? [], [dataset, uf]);
  const selection = municipalityCode ? rows.find((row) => row.code === municipalityCode) : null;
  const population = municipalityCode
    ? selection?.population ?? null
    : rows.length ? rows.reduce((total, row) => total + (row.population ?? 0), 0) : null;

  // A contagem de municípios usa a mesma base SQL, mesmo com o calor desligado.
  useEffect(() => {
    if (!uf) { setDataLoading(false); setDataError(null); return; }
    const controller = new AbortController();
    setDataLoading(true);
    setDataError(null);
    void fetchPopulationDataset(uf, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setLoaded({ uf, data }); })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setDataError(reason instanceof Error ? reason.message : 'Falha ao consultar a população no SQL.');
      })
      .finally(() => { if (!controller.signal.aborted) setDataLoading(false); });
    return () => controller.abort();
  }, [uf, retry]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    let cancelled = false;
    let cancelPaint: (() => void) | undefined;
    const hide = () => { if (m.getLayer(LAYER)) m.setLayoutProperty(LAYER, 'visibility', 'none'); };
    cancelPaint = runWhenMapStyleReady(m, hide);
    if (!enabled || !uf || !dataset) {
      setMapLoading(false);
      setMapError(null);
      return () => { cancelled = true; cancelPaint?.(); };
    }
    setMapLoading(true);
    setMapError(null);
    void loadMesh.current?.(uf)
      .then((mesh) => {
        if (cancelled) return;
        if (!mesh?.features.length) throw new Error('Não foi possível carregar a malha municipal.');
        const { collection } = populationFeatures(mesh, dataset.rows, indicator, municipalityCode);
        cancelPaint?.();
        cancelPaint = runWhenMapStyleReady(m, () => {
          if (cancelled) return;
          const source = m.getSource(SOURCE) as mapboxgl.GeoJSONSource | undefined;
          if (source) source.setData(collection);
          else m.addSource(SOURCE, { type: 'geojson', data: collection });
          if (!m.getLayer(LAYER)) {
            m.addLayer({ id: LAYER, type: 'fill', source: SOURCE, paint: {
              'fill-color': ['case', ['==', ['get', 'heatMissing'], 1], '#cbd5e1',
                buildProductionHeatmapFillColorExpression(null)] as mapboxgl.ExpressionSpecification,
              'fill-opacity': 0.72,
              'fill-emissive-strength': 1,
            } }, m.getLayer('municipalities-context-line') ? 'municipalities-context-line' : undefined);
          }
          m.setLayoutProperty(LAYER, 'visibility', 'visible');
          setMapLoading(false);
        });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setMapError(reason instanceof Error ? reason.message : 'Falha ao carregar a população.');
        setMapLoading(false);
      });
    return () => { cancelled = true; cancelPaint?.(); };
  }, [mapRef, version, uf, municipalityCode, enabled, indicator, loadMesh, retry, dataset]);

  const scale = useMemo(() => populationFeatures({ type: 'FeatureCollection', features: [] }, rows, indicator, null).scale, [rows, indicator]);
  return {
    loading: dataLoading || (enabled && mapLoading), error: dataError ?? mapError,
    population, municipalityCount: !dataset ? null : municipalityCode ? (selection ? 1 : 0) : rows.length,
    source: dataset?.source ?? 'ibge.dbo.IBGE_POP', scale, onRetry: () => setRetry((value) => value + 1),
  };
}
