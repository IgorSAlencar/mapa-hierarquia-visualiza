import { useEffect, useMemo, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import { ArrowRight, Building2, LocateFixed, MapPin, Search } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { MAPBOX_CONFIG } from '@/lib/mapbox-config';
import { ensureMapboxRuntime } from '@/lib/mapboxRuntime';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import type { TerritoryData } from '@/lib/territoryApi';
import { comparisonColors, samePosition, simulationComparisonGeometry, simulationComparisonRows, type ComparisonMapMode } from '@/lib/territorySimulationComparison';
import 'mapbox-gl/dist/mapbox-gl.css';
import './TerritorySimulationComparisonMap.css';

interface Props { input: SimulationData; result: SimulationResult; base: TerritoryData; onManager: (key: number) => void }
const km = (value: number | null) => value == null ? 'Sem distância' : `${value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
const normalized = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function TerritorySimulationComparisonMap({ input, result, base, onManager }: Props) {
  const rows = useMemo(() => simulationComparisonRows(input, result), [input, result]);
  const managers = useMemo(() => new Map(input.managers.map(manager => [manager.key, manager])), [input]);
  const colors = useMemo(() => new Map(base.items.map(item => [item.chaveSupervisao, item.color])), [base]);
  const [mode, setMode] = useState<ComparisonMapMode>('changes');
  const [managerKey, setManagerKey] = useState('all'), [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [showStores, setShowStores] = useState(false), [page, setPage] = useState(1);
  const [ready, setReady] = useState(false), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const container = useRef<HTMLDivElement>(null), mapRef = useRef<mapboxgl.Map | null>(null);
  const onAgencyClick = useRef<(id: string) => void>(() => {});
  const changedCount = rows.filter(row => row.changed).length;
  const visible = useMemo(() => {
    const term = normalized(search);
    return rows.filter(row => (mode !== 'changes' || row.changed) && (managerKey === 'all' || mode !== 'proposed' && row.agency.owner === Number(managerKey) || mode !== 'current' && row.nextOwner === Number(managerKey))
      && normalized(`${row.agency.id} ${row.agency.name} ${managers.get(row.agency.owner)?.name} ${managers.get(row.nextOwner)?.name}`).includes(term));
  }, [rows, mode, managerKey, search, managers]);
  const selected = selectedId === null ? undefined : visible.find(row => row.agency.id === selectedId) ?? visible[0];
  const geometry = useMemo(() => simulationComparisonGeometry(visible, selected, mode, showStores, colors), [visible, selected, mode, showStores, colors]);
  const selectedMunicipalities = useMemo(() => {
    const codes = new Set(selected?.agency.stores.map(store => store.municipalityCode) ?? []);
    return { type: 'FeatureCollection' as const, features: input.municipalities.features.filter(feature => codes.has(String(feature.properties?.municipalityCode))) };
  }, [input, selected]);
  onAgencyClick.current = id => setSelectedId(id);

  useEffect(() => {
    if (!container.current) return;
    setReady(false); setError(false);
    let map: mapboxgl.Map;
    let observer: ResizeObserver | undefined;
    try {
      ensureMapboxRuntime();
      map = new mapboxgl.Map({ container: container.current, style: MAPBOX_CONFIG.styles.default,
        center: MAPBOX_CONFIG.center, zoom: 4, minZoom: 2, maxZoom: 18, projection: MAPBOX_CONFIG.projection,
        dragRotate: false, pitchWithRotate: false, attributionControl: true, localIdeographFontFamily: MAPBOX_CONFIG.localIdeographFontFamily });
      mapRef.current = map;
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new mapboxgl.ScaleControl({ unit: 'metric' }), 'bottom-left');
      map.touchZoomRotate.disableRotation();
      map.on('load', () => {
        map.addSource('simulation-comparison', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addSource('simulation-municipalities', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: 'simulation-municipalities-fill', type: 'fill', source: 'simulation-municipalities', paint: { 'fill-color': '#1769cc', 'fill-opacity': .08 } });
        map.addLayer({ id: 'simulation-municipalities-line', type: 'line', source: 'simulation-municipalities', paint: { 'line-color': '#7694b6', 'line-width': 1, 'line-opacity': .5 } });
        map.addLayer({ id: 'simulation-comparison-link-casing', type: 'line', source: 'simulation-comparison', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#ffffff', 'line-width': 6 } });
        map.addLayer({ id: 'simulation-comparison-current', type: 'line', source: 'simulation-comparison', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'tone'], 'current']], paint: { 'line-color': comparisonColors.current, 'line-width': 3, 'line-dasharray': [2, 2] } });
        map.addLayer({ id: 'simulation-comparison-proposed', type: 'line', source: 'simulation-comparison', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'tone'], 'current']], paint: { 'line-color': ['get', 'color'], 'line-width': 3 } });
        map.addLayer({ id: 'simulation-comparison-points', type: 'circle', source: 'simulation-comparison', filter: ['==', ['geometry-type'], 'Point'], paint: {
          'circle-color': ['get', 'color'], 'circle-radius': ['case', ['==', ['get', 'kind'], 'store'], 3, ['==', ['get', 'kind'], 'seat'], 7, ['==', ['get', 'selected'], true], 9, 4],
          'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-opacity': ['case', ['all', ['==', ['get', 'kind'], 'agency'], ['!=', ['get', 'selected'], true]], .5, 1] } });
        map.on('click', 'simulation-comparison-points', event => { const feature = event.features?.find(feature => feature.properties?.kind === 'agency'); if (feature?.properties?.id) onAgencyClick.current(String(feature.properties.id)); });
        map.on('mouseenter', 'simulation-comparison-points', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'simulation-comparison-points', () => { map.getCanvas().style.cursor = ''; });
        setReady(true);
      });
      map.on('error', () => setError(true));
      observer = new ResizeObserver(() => map.resize()); observer.observe(container.current);
    } catch { setError(true); }
    return () => { observer?.disconnect(); mapRef.current = null; map?.remove(); };
  }, [retry]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('simulation-comparison') as mapboxgl.GeoJSONSource).setData(geometry.data);
    (map.getSource('simulation-municipalities') as mapboxgl.GeoJSONSource).setData(selectedMunicipalities);
    const grouped = new Map<string, typeof geometry.labels>();
    for (const label of geometry.labels) { const key = label.position.join(','); grouped.set(key, [...(grouped.get(key) ?? []), label]); }
    const markers = [...grouped.values()].map(labels => {
      const element = document.createElement('div'); element.className = 'ts-map-label';
      for (const label of labels) { const line = document.createElement('span'); line.textContent = label.text; line.style.color = label.color; element.append(line); }
      return new mapboxgl.Marker({ element, anchor: 'bottom', offset: [0, -12] }).setLngLat(labels[0].position).addTo(map);
    });
    if (geometry.bounds.length) {
      const bounds = geometry.bounds.reduce((box, point) => box.extend(point), new mapboxgl.LngLatBounds());
      map.fitBounds(bounds, { padding: { top: 80, right: 60, bottom: 60, left: 60 }, maxZoom: 12, duration: 450 });
    }
    return () => { markers.forEach(marker => marker.remove()); };
  }, [ready, geometry, selectedMunicipalities]);

  const pages = Math.max(1, Math.ceil(visible.length / 20));
  const currentPage = Math.min(page, pages);
  return <div className="territory-comparison-map">
    <div className="ts-map-heading"><div><h3>Onde a carteira muda</h3><p>{result.movedAgencies} agências transferidas · {result.movedSeats} sedes sugeridas. Selecione uma agência para comparar.</p></div></div>
    <div className="ts-map-toolbar">
      <div role="group" aria-label="Modo de comparação do mapa" className="ts-map-modes">{([['changes', 'Comparar mudanças'], ['current', 'Carteira atual'], ['proposed', 'Proposta simulada']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => { setMode(value); setPage(1); }}>{label}</button>)}</div>
      <SelectField aria-label="Filtrar gerência no mapa comparativo" value={managerKey} onValueChange={value => { setManagerKey(value); setSelectedId(undefined); setPage(1); }} options={[{ value: 'all', label: 'Todas as gerências' }, ...result.after.map(row => ({ value: row.key, label: managers.get(row.key)?.name ?? String(row.key) }))]} />
    </div>
    <div className="ts-map-layout">
      <div className="ts-map-geography">
        <div className="ts-map-canvas" data-simulation-comparison-map ref={container} role="region" aria-label="Mapa geográfico da comparação" />
        {!ready && !error && <p className="ts-map-status" role="status">Carregando mapa…</p>}
        {error && <div className="ts-map-error" role="alert"><span>Não foi possível carregar a base geográfica.</span><button type="button" onClick={() => setRetry(value => value + 1)}>Recarregar mapa</button></div>}
        <button type="button" className="ts-map-overview" onClick={() => { setSelectedId(null); }}><LocateFixed size={14} />Visão geral</button>
        {selected && <div className="ts-map-caption"><MapPin size={14} /><span>Agência {selected.agency.id} · {selected.agency.name}</span></div>}
      </div>
      <aside className="ts-map-detail" aria-label="Agências no mapa comparativo">
        {selected && <div className="ts-map-selection">
          <span className="ts-map-eyebrow">{selected.transferred ? 'AGÊNCIA TRANSFERIDA' : selected.changed ? 'NOVA SEDE DE ATENDIMENTO' : 'AGÊNCIA MANTIDA'}</span>
          <h4>{selected.agency.id} · {selected.agency.name}</h4>
          <div className="ts-map-owner" data-tone="current"><span>Sede atual</span><strong>{managers.get(selected.agency.owner)?.name}</strong></div>
          <ArrowRight size={14} className="ts-map-route-arrow" />
          <div className="ts-map-owner" data-tone="proposed"><span>Sede proposta</span><strong>{managers.get(selected.nextOwner)?.name}</strong></div>
          {samePosition(selected.beforeSeat, selected.afterSeat) && <p className="ts-map-note">As sedes ficam no mesmo local{selected.transferred ? '; muda o responsável' : ''}.</p>}
          <div className="ts-map-distances"><div><span>Média atual</span><strong>{km(selected.before.averageKm)}</strong></div><div><span>Média proposta</span><strong>{km(selected.after.averageKm)}</strong></div></div>
          {selected.reduction != null && <p className="ts-map-impact" data-improved={selected.reduction > 0}>{selected.reduction > 0 ? `${km(selected.reduction)} a menos` : selected.reduction < 0 ? `${km(-selected.reduction)} a mais` : 'Mesma distância média'} por loja</p>}
          <p className="ts-map-note">{selected.agency.stores.length} lojas ativas · {selected.after.mapped} com distância calculada</p>
          {!selected.agency.position && <p className="ts-map-note">Agência sem coordenadas. As sedes e lojas disponíveis continuam acessíveis.</p>}
          <label className="ts-map-stores"><input type="checkbox" checked={showStores} onChange={event => setShowStores(event.target.checked)} />Lojas da agência no mapa</label>
          <button type="button" className="ts-map-open-manager" onClick={() => onManager(selected.nextOwner)}><Building2 size={13} />Detalhar gerência proposta</button>
        </div>}
        <div className="ts-map-list-heading"><strong>{visible.length} {mode === 'changes' ? 'agências com mudanças' : 'agências'}</strong><label><Search size={13} /><input aria-label="Buscar agência no mapa comparativo" placeholder="Buscar agência ou gerência…" value={search} onChange={event => { setSearch(event.target.value); setSelectedId(undefined); setPage(1); }} /></label></div>
        <div className="ts-map-list">{visible.slice((currentPage - 1) * 20, currentPage * 20).map(row => <button type="button" key={row.agency.id} aria-label={`Comparar agência ${row.agency.id}`} aria-pressed={row.agency.id === selected?.agency.id} onClick={() => setSelectedId(row.agency.id)}><span><strong>{row.agency.id} · {row.agency.name}</strong><small>{managers.get(row.agency.owner)?.name} → {managers.get(row.nextOwner)?.name}</small></span><span className="ts-map-list-distance">{row.reduction == null ? '—' : `${row.reduction > 0 ? '−' : row.reduction < 0 ? '+' : ''}${km(Math.abs(row.reduction))}`}</span></button>)}</div>
        {!visible.length && <p className="ts-map-empty">{!changedCount && mode === 'changes' ? 'A proposta mantém as agências e sedes atuais. Não há mudanças para destacar. Use Carteira atual para explorar.' : 'Nenhuma agência encontrada neste filtro.'}</p>}
        {pages > 1 && <div className="ts-map-pagination"><button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>{currentPage}/{pages}</span><button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></div>}
      </aside>
    </div>
    <div className="ts-map-legend">
      {mode === 'changes' && selected && samePosition(selected.beforeSeat, selected.afterSeat) ? <span><i data-tone="both" />Sedes no mesmo local</span> : <>
        {mode !== 'proposed' && <span><i data-tone="current" />Ligação atual</span>}
        {mode !== 'current' && <span><i data-tone="proposed" />Ligação proposta</span>}
      </>}
      <span><b style={{ background: mode === 'changes' || !selected ? comparisonColors.agency : colors.get(mode === 'current' ? selected.agency.owner : selected.nextOwner) }} />Agência selecionada</span>
      {showStores && <span><b style={{ background: comparisonColors.store }} />Lojas da agência</span>}
      <small>Distâncias em linha reta da sede às lojas. As linhas do mapa ligam a sede à agência.</small>
    </div>
  </div>;
}
