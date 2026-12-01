import { useEffect, useMemo, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import { ArrowLeft, Check, LocateFixed, MapPin, Search } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { MAPBOX_CONFIG } from '@/lib/mapbox-config';
import { ensureMapboxRuntime } from '@/lib/mapboxRuntime';
import type { SimulationData } from '@/lib/territorySimulation';
import type { CoordinateOutlier } from '@/lib/territorySimulationCoordinates';
import { coordinateReviewGeometry, coordinateReviewRows, filterCoordinateReview } from '@/lib/territoryCoordinateReview';
import './TerritoryCoordinateReview.css';

const km = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;

export default function TerritoryCoordinateReview({ input, suspects, ignored, onBack }: {
  input: SimulationData; suspects: CoordinateOutlier[]; ignored: boolean; onBack: () => void;
}) {
  const rows = useMemo(() => coordinateReviewRows(input, suspects), [input, suspects]);
  const [search, setSearch] = useState(''), [manager, setManager] = useState('all'), [agency, setAgency] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(() => new Set()), [onlySelected, setOnlySelected] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null), [page, setPage] = useState(1);
  const [ready, setReady] = useState(false), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const container = useRef<HTMLDivElement>(null), mapRef = useRef<mapboxgl.Map | null>(null);
  const onPoint = useRef<(id: string) => void>(() => {});
  const heading = useRef<HTMLHeadingElement>(null);
  const filtered = useMemo(() => filterCoordinateReview(rows, search, manager, agency), [rows, search, manager, agency]);
  const geometry = useMemo(() => coordinateReviewGeometry(filtered, selected, onlySelected, focusedId), [filtered, selected, onlySelected, focusedId]);
  const managerOptions = useMemo(() => [...new Map(rows.map(row => [row.managerKey, { value: String(row.managerKey), label: row.managerName }])).values()], [rows]);
  const agencyOptions = useMemo(() => [...new Map(rows.filter(row => manager === 'all' || String(row.managerKey) === manager)
    .map(row => [row.agencyId, { value: row.agencyId, label: `${row.agencyId} - ${row.agencyName}` }])).values()], [rows, manager]);
  const selectedCount = rows.filter(row => selected.has(row.reviewId)).length;
  const pages = Math.max(1, Math.ceil(filtered.length / 20)), currentPage = Math.min(page, pages);
  const focusStore = (id: string) => { setSelected(new Set([id])); setOnlySelected(true); setFocusedId(id); };
  onPoint.current = id => { focusStore(id); const index = filtered.findIndex(row => row.reviewId === id); if (index >= 0) setPage(Math.floor(index / 20) + 1); };

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!container.current) return;
    setReady(false); setError(false);
    let map: mapboxgl.Map | undefined, observer: ResizeObserver | undefined;
    try {
      ensureMapboxRuntime();
      map = new mapboxgl.Map({ container: container.current, style: MAPBOX_CONFIG.styles.default, center: MAPBOX_CONFIG.center,
        zoom: 4, minZoom: 1, maxZoom: 18, projection: MAPBOX_CONFIG.projection, dragRotate: false, pitchWithRotate: false,
        localIdeographFontFamily: MAPBOX_CONFIG.localIdeographFontFamily });
      mapRef.current = map;
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new mapboxgl.ScaleControl({ unit: 'metric' }), 'bottom-left');
      map.touchZoomRotate.disableRotation();
      const instance = map;
      map.on('load', () => {
        instance.addSource('coordinate-review', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        instance.addLayer({ id: 'coordinate-review-points', type: 'circle', source: 'coordinate-review', paint: {
          'circle-color': ['case', ['==', ['get', 'kind'], 'agency'], '#2563eb', '#cc092f'],
          'circle-radius': ['case', ['==', ['get', 'focused'], true], 9, ['==', ['get', 'kind'], 'agency'], 5, 6],
          'circle-stroke-width': 2, 'circle-stroke-color': '#fff', 'circle-opacity': .95 } });
        instance.on('click', 'coordinate-review-points', event => {
          const point = event.features?.find(feature => feature.properties?.kind === 'store');
          if (point?.properties?.reviewId) onPoint.current(String(point.properties.reviewId));
        });
        instance.on('mouseenter', 'coordinate-review-points', () => { instance.getCanvas().style.cursor = 'pointer'; });
        instance.on('mouseleave', 'coordinate-review-points', () => { instance.getCanvas().style.cursor = ''; });
        setReady(true);
      });
      map.on('error', () => setError(true));
      observer = new ResizeObserver(() => instance.resize()); observer.observe(container.current);
    } catch { setError(true); }
    return () => { observer?.disconnect(); mapRef.current = null; map?.remove(); };
  }, [retry]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('coordinate-review') as mapboxgl.GeoJSONSource).setData(geometry.data);
    const focused = geometry.visible.find(row => row.reviewId === focusedId);
    if (focused?.position) map.flyTo({ center: focused.position, zoom: 11, duration: 450 });
    else if (geometry.data.features.length) {
      const bounds = geometry.data.features.reduce((box, feature) => box.extend((feature.geometry as GeoJSON.Point).coordinates as [number, number]), new mapboxgl.LngLatBounds());
      map.fitBounds(bounds, { padding: 55, maxZoom: 11, duration: 350 });
    }
  }, [ready, geometry, focusedId]);

  return <div className="territory-coordinate-review" aria-label="Revisão das lojas sinalizadas" aria-live="off">
    <header><button type="button" className="tcr-back" onClick={onBack}><ArrowLeft size={14} />Voltar à simulação</button>
      <h3 ref={heading} tabIndex={-1}>Lojas com coordenadas suspeitas</h3><p>{rows.length} {rows.length === 1 ? 'loja sinalizada' : 'lojas sinalizadas'} · {ignored ? 'Fora dos cálculos de distância' : 'Incluídas nos cálculos de distância'}. Quantidades e produção permanecem completas.</p></header>
    <div className="tcr-filters">
      <label className="tcr-search"><Search size={14} /><input aria-label="Buscar loja sinalizada" placeholder="Buscar loja, código, agência ou gerente…" value={search} onChange={e => { setSearch(e.target.value); setPage(1); setFocusedId(null); }} /></label>
      <SelectField aria-label="Filtrar gerência das lojas sinalizadas" value={manager} onValueChange={value => { setManager(value); setAgency('all'); setPage(1); setFocusedId(null); }} options={[{ value: 'all', label: 'Todas as gerências' }, ...managerOptions]} />
      <SelectField aria-label="Filtrar agência das lojas sinalizadas" value={agency} onValueChange={value => { setAgency(value); setPage(1); setFocusedId(null); }} options={[{ value: 'all', label: 'Todas as agências' }, ...agencyOptions]} />
    </div>
    <div className="tcr-selection"><span><Check size={13} />{selectedCount} selecionadas · {filtered.length} encontradas</span>
      <button type="button" disabled={!filtered.length} onClick={() => setSelected(current => new Set([...current, ...filtered.map(row => row.reviewId)]))}>Selecionar filtradas</button>
      <button type="button" onClick={() => { setSelected(new Set()); setFocusedId(null); }}>Limpar seleção</button>
      <button type="button" className="tcr-map-filter" disabled={!selectedCount} aria-pressed={onlySelected} onClick={() => { setOnlySelected(true); setFocusedId(null); }}>Filtrar selecionadas no mapa</button>
      <button type="button" aria-pressed={!onlySelected} onClick={() => { setOnlySelected(false); setFocusedId(null); }}>Mostrar todas filtradas</button>
    </div>
    <div className="tcr-layout"><div className="tcr-list" aria-label="Lista de lojas com coordenadas suspeitas">
      {filtered.slice((currentPage - 1) * 20, currentPage * 20).map(row => <article key={row.reviewId} data-focused={focusedId === row.reviewId}>
        <div className="tcr-store-title"><input type="checkbox" aria-label={`Selecionar loja ${row.storeId} para o mapa`} checked={selected.has(row.reviewId)} onChange={e => { setSelected(current => { const next = new Set(current); if (e.target.checked) next.add(row.reviewId); else next.delete(row.reviewId); return next; }); }} /><strong>{row.storeId} - {row.storeName}</strong></div>
        <p>{row.managerName}</p><small>{row.agencyId} - {row.agencyName}</small>
        <small>{km(row.distanceFromClusterKm)} do conjunto da carteira{row.nearestAgencyKm == null ? '' : ` · ${km(row.nearestAgencyKm)} da agência mais próxima`}</small>
        <button type="button" aria-label={`Localizar loja ${row.storeId} no mapa`} disabled={!row.position} onClick={() => focusStore(row.reviewId)}><MapPin size={12} />Localizar no mapa</button>
      </article>)}
      {!filtered.length && <p className="tcr-empty">{rows.length ? 'Nenhuma loja corresponde aos filtros.' : 'Nenhuma coordenada suspeita encontrada entre os gerentes selecionados.'}</p>}
      {pages > 1 && <div className="tcr-pagination"><button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>{currentPage} de {pages}</span><button type="button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></div>}
    </div><div className="tcr-geography"><div ref={container} data-coordinate-review-map role="region" aria-label="Mapa das lojas com coordenadas suspeitas" className="tcr-canvas" />
      {!ready && !error && <span className="tcr-map-status" role="status">Carregando mapa…</span>}
      {error && <div className="tcr-map-status" role="alert">Não foi possível carregar o mapa.<button type="button" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div>}
      {ready && !geometry.visible.length && <span className="tcr-map-status">Nenhuma loja no mapa com estes filtros.</span>}
      <button type="button" className="tcr-overview" onClick={() => { setFocusedId(null); if (focusedId == null && mapRef.current && geometry.data.features.length) {
        const bounds = geometry.data.features.reduce((box, feature) => box.extend((feature.geometry as GeoJSON.Point).coordinates as [number, number]), new mapboxgl.LngLatBounds());
        mapRef.current.fitBounds(bounds, { padding: 55, maxZoom: 11, duration: 350 });
      } }}><LocateFixed size={13} />Enquadrar lojas</button>
      <div className="tcr-map-caption" role="status"><span><i />Lojas sinalizadas</span><span><i />Agências vinculadas</span><b>{geometry.visible.length} {geometry.visible.length === 1 ? 'loja no mapa' : 'lojas no mapa'}</b></div>
    </div></div>
    <p className="tcr-note">Sinalização para revisão, sem correção automática. O mapa usa as coordenadas cadastradas; o município informado não foi tratado como prova de localização.</p>
  </div>;
}
