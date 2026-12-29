import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Radius } from 'lucide-react';
import type mapboxgl from 'mapbox-gl';
import type { SqlHierarchyFilter } from '@/data/commercialStructureMock';
import { countStoresWithinKm, radiusFeatureCollection, storeDistances } from '@/lib/geographicRadius';
import { fetchStorePoints, type SqlMapPoint } from '@/lib/mapDataApi';
import { runWhenMapStyleReady } from '@/lib/mapboxRuntime';
import { setMapSourceData } from '@/lib/mapSourceData';
import { plannerCorridorBbox } from '@/lib/plannerRouteScope';

const MAX_RADIUS_KM = 100;

interface Props {
  center: [number, number];
  mapRef: RefObject<mapboxgl.Map | null>;
  version: number;
  hierarchy: SqlHierarchyFilter | null;
  stores: SqlMapPoint[] | null;
  filterStores: (stores: SqlMapPoint[]) => SqlMapPoint[];
}

export default function AgencyRadiusTool({ center, mapRef, version, hierarchy, stores, filterStores }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [radiusKm, setRadiusKm] = useState(10);
  const [response, setResponse] = useState<{ hierarchy: Props['hierarchy']; points: SqlMapPoint[] | null }>();
  const fetchNeeded = enabled && stores === null;
  useEffect(() => {
    if (!fetchNeeded) return;
    let current = true;
    setResponse(undefined);
    // Load the full slider range once, with margin for projection and query rounding.
    const bbox = plannerCorridorBbox([center], MAX_RADIUS_KM + 1);
    fetchStorePoints({ hierarchy, mapOnly: true, bbox }).then(
      points => { if (current) setResponse({ hierarchy, points }); },
      () => { if (current) setResponse({ hierarchy, points: null }); },
    );
    return () => { current = false; };
  }, [fetchNeeded, hierarchy, center]);

  const scoped = stores ?? (response?.hierarchy === hierarchy ? response?.points : undefined);
  const distances = useMemo(() => enabled && scoped ? storeDistances(center, filterStores(scoped)) : [],
    [enabled, scoped, center, filterStores]);
  const count = countStoresWithinKm(distances, radiusKm);

  useEffect(() => {
    const map = mapRef.current;
    if (!enabled || !map) return;
    return runWhenMapStyleReady(map, () => {
      setMapSourceData(map.getSource('agency-radius') as mapboxgl.GeoJSONSource, radiusFeatureCollection({ center, radiusKm }));
    }, { sources: ['agency-radius'] });
  }, [mapRef, version, enabled, center, radiusKm]);

  // Clear only this source on dismissal, never between consecutive slider values.
  useEffect(() => {
    const map = mapRef.current;
    if (!enabled || !map) return;
    return () => {
      if (map.style) setMapSourceData(map.getSource('agency-radius') as mapboxgl.GeoJSONSource, radiusFeatureCollection(null));
    };
  }, [enabled, mapRef]);

  return <div className="border-t border-slate-100 px-3 py-2">
    <button type="button" aria-pressed={enabled} onClick={() => setEnabled(value => !value)}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 aria-pressed:bg-blue-50">
      <Radius aria-hidden className="h-4 w-4" /> Lojas no raio
      <span aria-hidden className="ml-auto text-[11px]">{enabled ? 'Ocultar' : 'Exibir'}</span>
    </button>
    {enabled && <div className="mt-2 px-2 text-xs text-slate-600">
      <div className="flex justify-between">
        <span>Em linha reta</span>
        <strong className="tabular-nums text-blue-800">{radiusKm} km</strong>
      </div>
      <input type="range" min={1} max={MAX_RADIUS_KM} step={1} value={radiusKm}
        aria-label="Raio em quilômetros" aria-valuetext={`${radiusKm} km`}
        className="my-1 w-full cursor-pointer accent-blue-600" onChange={event => setRadiusKm(event.currentTarget.valueAsNumber)} />
      <p aria-live="polite">
        {scoped === null ? 'Erro ao buscar lojas. Desative e ative para tentar novamente.'
          : !scoped ? 'Buscando lojas…'
          : <><strong className="tabular-nums text-blue-800">{count.toLocaleString('pt-BR')}</strong> {count === 1 ? 'loja' : 'lojas'} no raio · todos os vínculos</>}
      </p>
    </div>}
  </div>;
}
