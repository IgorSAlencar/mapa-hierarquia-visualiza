import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SelectField } from '@/components/ui/select-field';
import { MultiSelectField } from '@/components/ui/multi-select-field';
import { Switch } from '@/components/ui/switch';
import { HierarchyViewSelector } from '@/components/HierarchyViewSelector';
import { TerritoryCoverageControl } from '@/components/TerritoryCoverageControl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cachedTerritory, TERRITORY_TTL } from '@/lib/territoryCache';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  Layers3,
  Loader2,
  MapPinned,
  MapPin,
  Minus,
  Palette,
  Search,
  Shuffle,
  Store,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import SupervisionOutlineButton from '@/components/SupervisionOutlineButton';
import { fetchTerritories, territoryCalendarKey, type SharedTerritory, type TerritoryFocus, type TerritoryMapState } from '@/lib/territoryApi';
import type { CoverageMethod, TerritoryData, TerritoryMarkers } from '@/lib/territoryApi';
import { territoryHierarchyColors, territoryLegendGroups, territoryRegionName, type TerritoryColorLevel } from '@/lib/territoryHierarchyColors';
import { cn } from '@/lib/utils';
import TerritorySimulationDialog from './TerritorySimulationDialog';
import TerritorySelectionDetails, { TerritoryRadius } from './TerritorySelectionDetails';
import TerritoryOverview from './TerritoryOverview';
import TerritorySimulationPreviewControls from './TerritorySimulationPreviewControls';
import { territorySimulationChanges, territorySimulationCurrent, territorySimulationLinks } from '@/lib/territorySimulationMap';
import type { TerritorySimulationView } from '@/lib/territoryApi';
import { useTerritorySeatRoutes } from '@/hooks/useTerritorySeatRoutes';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { managerSeatMovement, simulationMapManagerSummary } from '@/lib/territorySimulationManagement';
import TerritorySimulationManagerList from './TerritorySimulationManagerList';
import TerritoryExecutiveMapSummary from './TerritoryExecutiveMapSummary';
import type { ExecutiveMapNavigation } from '@/lib/territoryExecutiveView';
import { executiveMapKeys } from '@/lib/territoryExecutiveStates';
import { executiveCurrentMapColors, executiveCurrentMapGroups, executiveMapColors } from '@/lib/territoryExecutiveMap';
import type { ExecutiveLevel } from '@/lib/territoryExecutivePortfolios';
import { simulationIndicatorMapFilter, type MapIndicatorSelection } from '@/lib/territorySimulationMapIndicators';

interface Props {
  onBack: () => void;
  onClose: () => void;
  onMapChange: (state: TerritoryMapState | null) => void;
  focus: TerritoryFocus | null;
  onSelect: (key: number) => void;
  onExpandedChange: (expanded: boolean) => void;
  shared: SharedTerritory | null;
  mapError: string | null;
}

const format = (value: number) => value.toLocaleString('pt-BR');
type Sort = 'storeCount' | 'municipalityCount' | 'agencyCount' | 'nome' | 'averageKm' | 'maximumKm' | 'minimumKm';
const EMPTY_SEAT_ROUTES: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function TerritoryLoading({ preview, regions, ready, onComplete }: {
  preview: boolean; regions: number; ready: boolean; onComplete: () => void;
}) {
  const ring = useRef<SVGCircleElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const from = progress.current;
    const duration = 350 + 750 * (1 - from);
    const holdMs = reduced ? 1 : 240;
    const fadeMs = reduced ? 0 : 220;
    let completedAt: number | undefined;
    let frame: number;
    const draw = (now: number) => {
      const elapsed = Math.max(0, now - start);
      // The API has no percentage. Reserve the last part of the arc for success.
      if (!ready) {
        progress.current = reduced ? 0 : .94 * (1 - Math.exp(-elapsed / 2300));
      } else {
        const t = reduced ? 1 : Math.min(1, elapsed / duration);
        progress.current = t === 1 ? 1 : from + (1 - from) * t * t * (3 - 2 * t);
      }
      ring.current?.setAttribute('stroke-dashoffset', String(100 * (1 - progress.current)));
      if (progress.current === 1) {
        // Paint the full circle before fading out, even after a slow frame.
        completedAt ??= now;
        const fadeElapsed = now - completedAt - holdMs;
        if (fadeElapsed >= fadeMs) return onComplete();
        if (fadeElapsed > 0 && container.current) container.current.style.opacity = String(1 - fadeElapsed / fadeMs);
      }
      if (ready || (!reduced && progress.current < .9399)) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [ready, onComplete]);

  return <div ref={container} role="status" className="grid min-h-48 flex-1 place-items-center px-6 py-8 text-center">
    <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      <div aria-hidden="true" className="relative mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-white shadow-sm ring-8 ring-rose-50">
        <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full -rotate-90" fill="none" strokeWidth="3">
          <circle cx="32" cy="32" r="30.5" className="stroke-rose-100" />
          <circle ref={ring} cx="32" cy="32" r="30.5" pathLength="100" strokeDasharray="100" strokeDashoffset="100"
            strokeLinecap="round" stroke="#b00b2c" />
        </svg>
        <MapPinned className="h-7 w-7 text-[#b00b2c]" strokeWidth={1.7} />
      </div>
      <p className="text-base font-semibold tracking-tight text-slate-900">Carregando territórios</p>
      <p className="mt-1.5 text-[13px] leading-5 text-slate-600">
        {preview ? 'Prévia 2027' : 'Visão atual'} <span aria-hidden="true" className="mx-1 text-slate-400">·</span> {regions === 0 ? 'Todas as regiões' : regions === 1 ? '1 região selecionada' : regions + ' regiões selecionadas'}
      </p>
    </div>
  </div>;
}

function TerritoryColorControl({ preview2027, level, onChange }: {
  preview2027: boolean;
  level: TerritoryColorLevel;
  onChange: (level: TerritoryColorLevel) => void;
}) {
  return <section aria-label="Cores dos territórios" className="border-b border-slate-200 bg-white px-4 py-3">
    <div className="mb-1.5 flex h-6 items-center justify-between text-[11px] font-semibold text-slate-700">
      <span id="territory-color-label" className="flex items-center gap-1.5">
        <Palette className="h-3.5 w-3.5 text-[#900F15]" aria-hidden="true" />Colorir por
      </span>
    </div>
    <div role="group" aria-labelledby="territory-color-label" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
      {([
        ['area', preview2027 ? 'Sênior' : 'Gestão'],
        ['coordination', preview2027 ? 'Líder' : 'Comercial III'],
        ['commercial', preview2027 ? 'Comercial' : 'Comercial I'],
      ] as const).map(([key, label]) => (
        <button type="button" key={key} aria-pressed={level === key} onClick={() => onChange(key)}
          className="min-h-8 rounded-lg text-[11px] font-semibold text-slate-600 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F] aria-pressed:bg-[#900F15] aria-pressed:text-white aria-pressed:shadow-sm aria-pressed:hover:bg-[#900F15]">
          {label}
        </button>
      ))}
    </div>
  </section>;
}

export default function CompararAreasPanel({ onBack, onClose, onMapChange, focus, onSelect, onExpandedChange, shared, mapError }: Props) {
  const { user } = useAuth();
  const [minimized, setMinimized] = useState(false);
  const [preview2027, setPreview2027] = useState(true);
  const [colorLevel, setColorLevel] = useState<TerritoryColorLevel>('commercial');
  const [currentFilters, setCurrentFilters] = useState<{ ga: string[]; coord: string[] }>({ ga: [], coord: [] });
  const [previewFilters, setPreviewFilters] = useState<{ ga: string[]; coord: string[] }>({ ga: [], coord: [] });
  const { ga, coord } = preview2027 ? previewFilters : currentFilters;
  const setFilters = preview2027 ? setPreviewFilters : setCurrentFilters;
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('storeCount');
  const [selected, setSelected] = useState<number[]>([]);
  const [regionKeys, setRegionKeys] = useState<number[]>([]);
  const listScroll = useRef(0);
  const [hiddenAreaKey, setHiddenAreaKey] = useState<number>();
  useEffect(() => setHiddenAreaKey(undefined), [focus, selected]);
  const [showAllPoints, setShowAllPoints] = useState(false);
  const [markers, setMarkers] = useState<TerritoryMarkers>({ agencies: false });
  const [simulationSession, setSimulationSession] = useState<{ scopeKey: string; base: TerritoryData } | null>(null);
  const [simulationPreview, setSimulationPreview] = useState<{ scopeKey: string; input: SimulationData; result: SimulationResult; current: TerritoryData; data: TerritoryData; links: GeoJSON.FeatureCollection; currentLinks: GeoJSON.FeatureCollection; changes: GeoJSON.FeatureCollection; previousSelected: number[]; previousPoints: boolean; focusKey?: number } | null>(null);
  const simulationFocusApplied = useRef<typeof simulationPreview>(null);
  const [simulationMapOpen, setSimulationMapOpen] = useState(false);
  const [simulationShowAreas, setSimulationShowAreas] = useState(true);
  const [simulationView, setSimulationView] = useState<TerritorySimulationView>('proposed');
  const [simulationColorLevel, setSimulationColorLevel] = useState<ExecutiveLevel | 'default'>('default');
  const [simulationShowLinks, setSimulationShowLinks] = useState(false);
  const [simulationShowSeatRoutes, setSimulationShowSeatRoutes] = useState(false);
  const [indicatorSelection, setIndicatorSelection] = useState<(MapIndicatorSelection & { managerKey: number; focusTick: number }) | null>(null);
  const [executiveMapGroup, setExecutiveMapGroup] = useState('all'), [executiveMapUf, setExecutiveMapUf] = useState('all');
  const [simulationNavigation, setSimulationNavigation] = useState<ExecutiveMapNavigation | null>(null);
  const [calendar, setCalendar] = useState(territoryCalendarKey);
  const forceRefresh = useRef(false);
  const selectionScope = useRef('');
  const optionsRef = useRef<TerritoryData['options']>({ gerencias: [], coordenacoes: [] });
  const queryClient = useQueryClient();
  const queryKey = [preview2027 ? 'territories-2027' : 'territories', user?.funcional, user?.role, user?.isAdmin, user?.scope, calendar, [...ga].sort(), [...coord].sort(), 'store-markers-v3'];
  const scopeKey = JSON.stringify(queryKey);
  const query = useQuery({
    queryKey,
    enabled: !!user,
    queryFn: ({ signal }) => {
      const refresh = forceRefresh.current;
      forceRefresh.current = false;
      // Explicit refetches and invalidations must not restore the same cached data.
      const useStored = !refresh && !queryClient.getQueryState(queryKey)?.dataUpdatedAt;
      return cachedTerritory(scopeKey, signal, useStored, () => fetchTerritories({ ga, coord, preview2027, signal, refresh }));
    },
    // Restoring a snapshot after a reload does not restart its lifetime.
    staleTime: ({ state }) => Math.max(0, (state.data?.expiresAt ?? 0) - state.dataUpdatedAt),
    gcTime: 10 * 60_000, retry: false,
  });
  const [loadingScope, setLoadingScope] = useState<string | null>(null);
  const finishLoading = React.useCallback(() => setLoadingScope(null), []);
  const fetchingFirstResult = query.isFetching && !query.data;
  const showLoader = !minimized && !query.isError && (fetchingFirstResult || (loadingScope === scopeKey && query.isSuccess));
  React.useLayoutEffect(() => {
    if (!showLoader) setLoadingScope(null);
    else if (fetchingFirstResult) setLoadingScope(scopeKey);
  }, [scopeKey, fetchingFirstResult, showLoader]);
  const sourceData = query.isError || showLoader ? undefined : query.data?.data;
  // A preview belongs to its scope and frozen baseline, not a background query's object identity.
  const previewActive = simulationPreview !== null && simulationPreview.scopeKey === scopeKey;
  const colors = useMemo(() => previewActive ? undefined : territoryHierarchyColors(sourceData, colorLevel),
    [sourceData, colorLevel, previewActive]);
  const groups = useMemo(() => sourceData && !previewActive ? territoryLegendGroups(sourceData, colors, selected) : [],
    [sourceData, previewActive, colors, selected]);
  // The legend only narrows the managers already checked in the sidebar.
  const activeRegions = useMemo(() => {
    const keys = new Set(regionKeys);
    const active = groups.filter(group => keys.has(group.key));
    return { groups: active, keys: active.map(group => group.key), managerKeys: active.flatMap(group => group.managerKeys) };
  }, [groups, regionKeys]);
  const mapKeys = activeRegions.keys.length ? activeRegions.managerKeys : selected;
  const target = useMemo(() => {
    if (previewActive || !sourceData?.available || !sourceData.coverageSummary) return null;
    const manager = focus && mapKeys.includes(focus.key) ? focus.key : mapKeys.length === 1 ? mapKeys[0] : undefined;
    if (!manager && !activeRegions.keys.length) return null;
    const visible = new Set(manager ? [manager] : mapKeys);
    const areas = sourceData.areas.features.filter(({ properties }) =>
      visible.has(properties?.chave_supervisao) && properties?.chave_supervisao !== hiddenAreaKey);
    if (!areas.length) return null;
    const name = manager && (focus || !activeRegions.keys.length) ? areas[0].properties?.nome_supervisao
      : activeRegions.keys.length === 1 ? groups.find(group => group.key === activeRegions.keys[0])?.name
      : activeRegions.keys.length + ' regiões selecionadas';
    return { name: territoryRegionName(name || 'Região selecionada'),
      keys: areas.map(f => Number(f.properties?.chave_supervisao)),
      count: areas.reduce((sum, f) => sum + f.properties?.municipios.length, 0) };
  }, [previewActive, sourceData, focus, mapKeys, activeRegions, groups, hiddenAreaKey]);
  const [methods, setMethods] = useState<CoverageMethod[] | null>(null);
  const targetId = JSON.stringify([scopeKey, colorLevel, target?.keys, focus?.tick]);
  useEffect(() => setMethods(null), [targetId]);
  const layers = useQuery({
    queryKey: ['territory-layers', scopeKey, sourceData?.generatedAt, target?.keys],
    enabled: !!target && methods !== null,
    queryFn: async ({ signal }) => {
      const result = await fetchTerritories({ ga, coord, preview2027, signal, layerKeys: target!.keys });
      if (result.features.reduce((sum, f) => sum + f.properties.count, 0) !== target!.count) throw new Error('Território desatualizado.');
      return result;
    },
    staleTime: TERRITORY_TTL, gcTime: 10 * 60_000, retry: false,
  });
  const coverageLayers = useMemo(() => target && methods && layers.data && !layers.isError
    ? { ...layers.data, features: layers.data.features.filter(f => methods.includes(f.properties.method)) }
    : undefined, [target, methods, layers.data, layers.isError]);
  useEffect(() => {
    if (activeRegions.keys.length !== regionKeys.length) setRegionKeys(activeRegions.keys);
  }, [activeRegions, regionKeys.length]);
  const currentPreview = useMemo(() => !previewActive ? null : simulationColorLevel === 'default' ? simulationPreview.current
    : executiveCurrentMapColors(simulationPreview.current, simulationPreview.input, simulationPreview.result, simulationColorLevel), [previewActive, simulationPreview, simulationColorLevel]);
  const currentColorGroups = useMemo(() => {
    if (!previewActive || simulationColorLevel === 'default') return [];
    const keys = new Set(selected);
    return executiveCurrentMapGroups(simulationPreview.input, simulationColorLevel).map(group => ({ ...group, managerKeys: group.managerKeys.filter(key => keys.has(key)) })).filter(group => group.managerKeys.length);
  }, [previewActive, simulationPreview, simulationColorLevel, selected]);
  const data = previewActive ? simulationView === 'proposed' ? simulationPreview.data : currentPreview : sourceData;
  const focusedSummary = useMemo(() => previewActive && simulationPreview && focus && selected.includes(focus.key)
    ? simulationMapManagerSummary(simulationPreview.input, simulationPreview.result, focus.key) : null,
    [previewActive, simulationPreview, focus, selected]);
  const activeIndicator = focusedSummary && indicatorSelection && focus && indicatorSelection.managerKey === focus.key && indicatorSelection.focusTick === focus.tick
    && indicatorSelection.view === simulationView ? indicatorSelection : null;
  const indicatorMap = useMemo(() => activeIndicator && simulationPreview
    ? simulationIndicatorMapFilter(simulationPreview.input, simulationPreview.result, activeIndicator.managerKey, activeIndicator) : null,
  [activeIndicator, simulationPreview]);
  const seatRoutes = useTerritorySeatRoutes(simulationPreview?.currentLinks, simulationPreview?.links, selected, focus?.key,
    previewActive && (simulationShowSeatRoutes || focusedSummary?.seatChanged === true));
  const visibleSeatRoutes = simulationShowSeatRoutes ? seatRoutes.data : EMPTY_SEAT_ROUTES;
  const focusedSeatRoute = seatRoutes.data.features.find(feature => feature.properties?.chave_supervisao === focusedSummary?.manager.key);
  const focusedSeatDistance = focusedSeatRoute?.properties?.distanceKm ?? (focusedSummary && simulationPreview
    ? managerSeatMovement(focusedSummary.manager, simulationPreview.result).distanceKm : null);
  if (data) optionsRef.current = data.options;
  const options = data?.options ?? optionsRef.current;
  const regionOption = (item: { chave: number; descricao: string }) => ({
    value: item.chave, label: preview2027 ? territoryRegionName(item.descricao) : item.descricao,
  });

  useEffect(() => {
    const timer = window.setInterval(() => setCalendar(territoryCalendarKey()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { onExpandedChange(!minimized); }, [minimized, onExpandedChange]);
  useEffect(() => {
    if (shared && !previewActive) setMinimized(false);
  }, [shared, previewActive]);
  useEffect(() => {
    if (!previewActive) simulationFocusApplied.current = null;
    if (!data) { onMapChange(null); return; }
    if (selectionScope.current !== scopeKey) {
      selectionScope.current = scopeKey;
      setRegionKeys([]);
      setSelected(data.items.map((item) => item.chaveSupervisao));
      return;
    }
    onMapChange({ data, coverageLayers, selectedKeys: mapKeys, colorByManager: colors?.colorByManager, pointFilter: indicatorMap?.pointFilter, markerVisibility: indicatorMap?.markerVisibility,
      hiddenAreaKey, onHiddenAreaChange: setHiddenAreaKey, legend: groups.length ? { groups, activeKeys: activeRegions.keys, onChange: setRegionKeys } : undefined,
      cameraKey: previewActive ? JSON.stringify([executiveMapGroup, executiveMapUf, 'seat', simulationColorLevel, activeIndicator])
        : activeRegions.keys.length ? `regions:${colorLevel}:${activeRegions.keys.join(',')}` : undefined,
      showAllPoints, pointControls: previewActive ? undefined : { markers, setMarkers },
      filterKey: scopeKey + (previewActive ? ':simulation' : ''),
      ...(previewActive ? { presentation: 'simulation', simulationLinks: simulationView === 'current' ? simulationPreview.currentLinks : simulationPreview.links,
        simulationComparison: { mode: simulationView, current: currentPreview!, proposed: simulationPreview.data,
          currentLinks: simulationPreview.currentLinks, proposedLinks: simulationPreview.links, changes: simulationPreview.changes,
          showLinks: simulationShowLinks, showAreas: simulationShowAreas, seatRoutes: visibleSeatRoutes, indicatorLinks: indicatorMap?.links.features.length ? indicatorMap.links : undefined } } : {}) });
    // Apply the requested focus once, after the map receives the new preview baseline.
    if (previewActive && simulationPreview.focusKey != null && simulationFocusApplied.current !== simulationPreview) {
      simulationFocusApplied.current = simulationPreview;
      onSelect(simulationPreview.focusKey);
    }
  }, [data, coverageLayers, colors, colorLevel, groups, activeRegions, hiddenAreaKey, currentPreview, scopeKey, mapKeys, executiveMapGroup, executiveMapUf, activeIndicator, indicatorMap, markers, showAllPoints, previewActive, simulationPreview, simulationView, simulationColorLevel, simulationShowLinks, simulationShowAreas, visibleSeatRoutes, onMapChange, onSelect]);
  useEffect(() => () => onMapChange(null), [onMapChange]);

  const rows = useMemo(() => {
    const term = search.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return (data?.items ?? []).filter((item) => `${item.nome} ${item.gerenteComercial} ${item.chaveSupervisao}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(term))
      .sort((a, b) => {
        const byName = () => a.nome.localeCompare(b.nome, 'pt-BR');
        if (sort === 'nome') return byName();
        if (sort === 'averageKm' || sort === 'maximumKm' || sort === 'minimumKm') {
          const left = a.storeRadius?.[sort];
          const right = b.storeRadius?.[sort];
          if (left == null) return right == null ? byName() : 1;
          if (right == null) return -1;
          return (sort === 'minimumKm' ? left - right : right - left) || byName();
        }
        return b[sort] - a[sort] || byName();
      });
  }, [data, search, sort]);
  const selectedInScope = useMemo(
    () => mapKeys.filter((key) => data?.items.some((item) => item.chaveSupervisao === key)).length,
    [data, mapKeys]
  );

  const selectTerritory = (key: number) => {
    if (!mapKeys.includes(key)) setRegionKeys([]);
    if (previewActive) { setExecutiveMapGroup('all'); setExecutiveMapUf('all'); }
    setSelected((current) => current.includes(key) ? current : [...current, key]);
    onSelect(key);
  };
  const refresh = () => { forceRefresh.current = true; void query.refetch(); };
  const changeHierarchy = (preview: boolean) => {
    optionsRef.current = { gerencias: [], coordenacoes: [] };
    setSearch('');
    setSimulationPreview(null);
    setSimulationSession(null);
    setPreview2027(preview);
  };
  const endPreview = (keepSession = false) => {
    if (!simulationPreview) return;
    setIndicatorSelection(null);
    setSelected(simulationPreview.previousSelected); setShowAllPoints(simulationPreview.previousPoints); setSimulationPreview(null); setMinimized(false);
    setSimulationMapOpen(false);
    if (!keepSession) { setSimulationSession(null); setSimulationNavigation(null); }
  };
  const applyExecutiveScope = (groupId: string, uf: string, basis: 'seat', mode = simulationView, clearFocus = true) => {
    if (!simulationPreview) return;
    setIndicatorSelection(null);
    setExecutiveMapGroup(groupId); setExecutiveMapUf(uf);
    const keys = executiveMapKeys(simulationPreview.input, simulationPreview.result, mode, groupId, uf, basis); setSelected(keys);
    if (focus && (clearFocus || !keys.includes(focus.key))) onSelect(focus.key);
  };
  const previewControls = (inline = false) => previewActive && <TerritorySimulationPreviewControls inline={inline} mode={simulationView} showLinks={simulationShowLinks} showAreas={simulationShowAreas} onAreas={setSimulationShowAreas} onReturn={() => endPreview(true)}
    colorLevel={simulationColorLevel} colorGroups={currentColorGroups} onColorLevel={level => {
      setIndicatorSelection(null);
      setSimulationColorLevel(level);
      if (level === 'default') return;
      setSimulationView('current'); setExecutiveMapGroup('all'); setExecutiveMapUf('all');
      setSelected(simulationPreview.result.options.managerKeys); setShowAllPoints(true);
      if (focus) onSelect(focus.key);
    }}
    showSeatRoutes={simulationShowSeatRoutes} seatRoutesLoading={seatRoutes.loading} seatRouteCount={seatRoutes.total} seatRouteFailures={seatRoutes.failed}
    onSeatRoutes={setSimulationShowSeatRoutes} onRetrySeatRoutes={seatRoutes.retry}
    focusedSummary={focusedSummary} onClearFocus={() => { if (focus) onSelect(focus.key); }}
    activeIndicator={activeIndicator} onIndicator={selection => {
      if (!selection) { setIndicatorSelection(null); return; }
      if (!focus || !focusedSummary) return;
      setExecutiveMapGroup('all'); setExecutiveMapUf('all');
      setSimulationView(selection.view);
      setIndicatorSelection(activeIndicator?.metric === selection.metric && activeIndicator.view === selection.view && !!activeIndicator.goodOnly === !!selection.goodOnly
        ? null : { ...selection, managerKey: focus.key, focusTick: focus.tick });
    }}
    focusedSeatDistanceKm={typeof focusedSeatDistance === 'number' && Number.isFinite(focusedSeatDistance) ? focusedSeatDistance : null}
    focusedSeatDistanceSource={focusedSeatRoute?.properties?.distanceSource === 'driving' ? 'driving' : 'straight-line'}
    onMode={mode => { setIndicatorSelection(null); setSimulationView(mode); if (executiveMapGroup !== 'all' || executiveMapUf !== 'all') applyExecutiveScope(executiveMapGroup, executiveMapUf, 'seat', mode, false); }} onLinks={setSimulationShowLinks} onEnd={() => endPreview()} onExpand={inline ? undefined : () => setMinimized(current => !current)}
    executiveContent={<TerritoryExecutiveMapSummary input={simulationPreview.input} result={simulationPreview.result} groupId={executiveMapGroup} uf={executiveMapUf}
      onScope={applyExecutiveScope} onDetails={request => { setSimulationNavigation(request); setSimulationMapOpen(false); }} />} />;
  const periodLabel = data ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(Math.floor(data.period / 100), data.period % 100 - 1, 1))) : 'mês anterior';

  const previewManagerList = previewActive && <TerritorySimulationManagerList hidden={minimized} input={simulationPreview.input} result={simulationPreview.result}
    error={query.error?.message ?? mapError} onRetry={refresh}
    selected={selected} focusedKey={focus?.key} onSelectedChange={keys => { setExecutiveMapGroup('all'); setExecutiveMapUf('all'); setSelected(keys); }} onMinimize={() => setMinimized(true)} onSelect={key => {
      if (simulationPreview.result.removedManagerKeys.includes(key)) setSimulationView('compare');
      selectTerritory(key);
    }} />;

  const simulationDialog = simulationSession?.scopeKey === scopeKey && <TerritorySimulationDialog open={!simulationMapOpen} key={scopeKey} scopeKey={scopeKey} base={simulationSession.base} ga={ga} coord={coord} initialSelected={selected} navigation={simulationNavigation}
      onClose={() => {
        setSimulationNavigation(null);
        if (previewActive) { setSimulationMapOpen(true); return; }
        setSimulationSession(null); setSimulationMapOpen(false);
      }} onPreview={(preview, input, result, managerKey, view, executiveGroupId) => {
        setIndicatorSelection(null);
        const base = simulationSession.base;
        setSimulationMapOpen(true);
        setSimulationPreview({ scopeKey, input, result, current: executiveCurrentMapColors(territorySimulationCurrent(input.territory ?? base, input, result), input, result), data: executiveMapColors(preview, result), links: territorySimulationLinks(input, result, base),
          currentLinks: territorySimulationLinks(input, result, base, false), changes: territorySimulationChanges(input, result), previousSelected: simulationPreview?.previousSelected ?? selected, previousPoints: simulationPreview?.previousPoints ?? showAllPoints, focusKey: managerKey });
        setSimulationView(view ?? (managerKey != null && result.removedManagerKeys.includes(managerKey) ? 'compare' : 'proposed')); setSimulationShowLinks(false); setSimulationShowSeatRoutes(false); setSimulationShowAreas(true);
        setSimulationColorLevel('default');
        setExecutiveMapGroup(executiveGroupId ?? 'all'); setExecutiveMapUf('all');
        setSelected(managerKey != null ? [managerKey] : executiveGroupId ? executiveMapKeys(input, result, view ?? 'proposed', executiveGroupId) : result.options.managerKeys); setShowAllPoints(true); setMinimized(true);
      }} />;

  if (previewActive && !minimized) return <>{simulationDialog}{previewControls()}{previewManagerList}</>;

  const focused = focus && mapKeys.includes(focus.key) ? data?.items.find(item => item.chaveSupervisao === focus.key) : undefined;
  const showDetail = !previewActive && !!(focused || activeRegions.keys.length || (target && methods));
  const detailItems = focused ? [focused] : showDetail ? data?.items.filter(item => mapKeys.includes(item.chaveSupervisao)) ?? [] : [];
  const hasArea = data?.areas.features.some(f => detailItems.some(item => item.chaveSupervisao === f.properties?.chave_supervisao)) ?? false;
  const coverageControl = target && <TerritoryCoverageControl name={minimized ? target.name : undefined} methods={methods}
    layers={layers.data} error={layers.isError} retry={() => { refresh(); void layers.refetch(); }}
    onChange={next => {
      if (next && window.innerWidth < 768) setMinimized(true);
      setMethods(next);
    }} />;
  if (minimized) return <>{simulationDialog}{previewControls()}{previewManagerList}
    {coverageControl && <div className={cn('pointer-events-auto absolute bottom-24 left-3 z-30 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl md:bottom-5 md:left-16',
      methods && 'w-[min(380px,calc(100vw-24px))] md:w-80')}>{coverageControl}</div>}
    <button type="button" onClick={() => setMinimized(false)} aria-label="Reabrir Território de Atuação"
    className={cn('pointer-events-auto absolute left-0 top-1/2 z-30 flex w-14 -translate-y-1/2 flex-col items-center gap-2 rounded-r-2xl border border-l-0 border-slate-200 bg-white px-2 py-3 text-slate-700 shadow-xl shadow-slate-900/10 transition-colors hover:bg-red-50', (previewActive || (target && methods)) && 'max-md:hidden')}>
    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#CC092F] text-white"><Layers3 className="h-4 w-4" /></span>
    <span className="rotate-180 text-[10px] font-bold uppercase tracking-[0.12em] [writing-mode:vertical-rl]">{preview2027 ? 'Prévia 2027' : 'Visão atual'}</span>
    <ChevronRight className="h-4 w-4 text-[#CC092F]" />
  </button></>;

  const colorControl = <TerritoryColorControl preview2027={preview2027} level={colorLevel} onChange={level => { setRegionKeys([]); setColorLevel(level); }} />;
  const municipality = shared && data?.sharedMunicipalities.features.find(
    feature => feature.properties?.municipalityCode === shared.municipalityCode
  )?.properties;
  const counts: Record<number, number> = municipality?.activeStores ?? {};
  const leader = municipality?.leaderKey;
  const sharedItems = data && shared
    ? data.items.filter(item => shared.managerKeys.includes(item.chaveSupervisao))
      .sort((a, b) => (counts[b.chaveSupervisao] ?? 0) - (counts[a.chaveSupervisao] ?? 0)
        || a.chaveSupervisao - b.chaveSupervisao)
    : [];
  const tied = counts[leader] != null && sharedItems.some(item =>
    item.chaveSupervisao !== leader && counts[item.chaveSupervisao] === counts[leader]);
  const sharedInfo = data && shared && sharedItems.length > 0 && (
    <details key={shared.municipalityCode} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 hover:bg-slate-50 focus-visible:outline-offset-[-3px]">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#900F15]">
          <MapPin size={16} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium text-slate-500">Município compartilhado</span>
          <span className="block break-words text-[13px] font-semibold leading-5 text-slate-900">
            {data.municipalityLabels?.[shared.municipalityCode] || `IBGE ${shared.municipalityCode}`}
          </span>
          <span className="mt-0.5 block text-[11px] text-slate-600">
            Atendido por <strong className="font-semibold text-[#900F15]">{sharedItems.length} {sharedItems.length === 1 ? 'região' : 'regiões'}</strong>
          </span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex justify-between border-t border-slate-100 bg-slate-50 py-2 pl-4 pr-11 text-[11px] font-semibold text-slate-600">
        <span>Região</span><span>Lojas ativas</span>
      </div>
      <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto overscroll-contain border-t border-slate-100">
        {sharedItems.map(item => {
          const active = focus?.key === item.chaveSupervisao;
          return <button type="button" key={item.chaveSupervisao} onClick={() => selectTerritory(item.chaveSupervisao)}
            aria-pressed={active} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 aria-pressed:bg-rose-50 aria-pressed:text-[#900F15]">
            <span className="min-w-0 flex-1 break-words">
              {territoryRegionName(item.nome)}
              {item.chaveSupervisao === leader && <span className="mt-0.5 block text-[11px] font-semibold text-[#900F15]">
                Líder da mancha{tied && ' · Desempate pelo menor código'}
              </span>}
            </span>
            <span className="shrink-0 text-[13px] font-semibold tabular-nums">
              {counts[item.chaveSupervisao]?.toLocaleString('pt-BR') ?? '—'}
            </span>
            {active ? <Check size={15} className="shrink-0" aria-hidden="true" /> : <ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" />}
          </button>;
        })}
      </div>
    </details>
  );
  const errorMessage = (query.isError || mapError) && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"><p>{query.error?.message ?? mapError}</p><button type="button" onClick={refresh} className="mt-2 font-semibold underline">Tentar novamente</button></div>;
  const storesOn = markers.stores ?? !!focused;
  const pointsOn = selectedInScope > 0 && (storesOn || markers.agencies);
  const pointsControl = (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-50 text-[#CC092F]"><Eye aria-hidden="true" className="h-3.5 w-3.5" /></span>
      <div className="min-w-0 flex-1">
        <label htmlFor="territory-all-points" className="cursor-pointer text-xs font-semibold text-slate-900">Exibir todos os pontos</label>
        <p id="territory-all-points-description" className="text-[11px] leading-4 text-slate-500">
          {!selectedInScope ? 'Selecione uma região' : !pointsOn ? 'Lojas e agências da seleção'
            : storesOn && markers.agencies ? 'Lojas e agências visíveis' : storesOn ? 'Somente lojas visíveis' : 'Somente agências visíveis'}
        </p>
      </div>
      <Switch id="territory-all-points" aria-describedby="territory-all-points-description" checked={pointsOn} disabled={!selectedInScope}
        onCheckedChange={visible => setMarkers({ stores: visible, agencies: visible })}
        className="h-5 w-9 data-[state=checked]:bg-[#CC092F] [&>span]:h-4 [&>span]:w-4 [&>span[data-state=checked]]:translate-x-4" />
    </div>
  );

  return <>{simulationDialog}<aside aria-labelledby="territory-title" data-territory-sidebar
    className="pointer-events-auto absolute inset-y-0 left-0 z-30 flex w-[min(94vw,410px)] flex-col overflow-hidden border-r border-slate-200 bg-white shadow-2xl shadow-slate-950/20">
    <header className="shrink-0 space-y-3 border-b border-slate-200 bg-white px-4 pb-2.5 pt-3.5 text-slate-950">
      <div className="flex items-start gap-3">
        <button type="button" onClick={onBack} aria-label="Voltar ao menu Navegar" className="mt-0.5 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#900F15]"><ArrowLeft className="h-4 w-4" /></button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#CC092F] text-white"><Layers3 className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="territory-title" className="text-base font-bold leading-tight">Território de Atuação</h2>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-600" title="Competência analisada">
            <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            {data ? `Dados de ${periodLabel}` : 'Dados do mês anterior'}
            {query.isFetching && data && <span role="status" className="inline-flex items-center text-[#ad1032]">
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 motion-safe:animate-spin" />
              <span className="sr-only">Atualizando territórios</span>
            </span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => setMinimized(true)} aria-label="Minimizar território" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#900F15]"><Minus className="h-4 w-4" /></button>
          <button type="button" onClick={onClose} aria-label="Fechar território" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#900F15]"><X className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="border-t border-slate-200 pt-2.5">
        <HierarchyViewSelector preview={preview2027} onChange={changeHierarchy} />
      </div>
    </header>
    {showDetail && data ? <TerritorySelectionDetails key={JSON.stringify([scopeKey, focused?.chaveSupervisao, activeRegions.keys])} items={detailItems} groups={activeRegions.groups}
      focused={focused} available={data.available} hasArea={hasArea} onSelect={selectTerritory} coverage={coverageControl}
      onBack={() => {
        setMethods(null);
        if (focused) onSelect(focused.chaveSupervisao);
        else setRegionKeys([]);
      }}
      outline={focused && hasArea && <SupervisionOutlineButton hidden={hiddenAreaKey === focused.chaveSupervisao}
        onToggle={() => setHiddenAreaKey(hiddenAreaKey === focused.chaveSupervisao ? undefined : focused.chaveSupervisao)} />}>
      {errorMessage}
      {sharedInfo}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">{!methods && colorControl}{pointsControl}</div>
    </TerritorySelectionDetails> : <>
    {coverageControl && <div className="shrink-0 border-b border-slate-200 bg-white">{coverageControl}</div>}
    <div ref={node => { if (node) node.scrollTop = listScroll.current; }} onScroll={event => { listScroll.current = event.currentTarget.scrollTop; }}
      className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]',
        !data && 'flex flex-col [&>section]:shrink-0')}>
      {(preview2027 || user?.role !== 'coordenador') && <section aria-label="Filtros do território" className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0 text-[10px] font-medium text-slate-600">{preview2027 ? 'Sênior' : 'Gestão'}
          <MultiSelectField aria-label={preview2027 ? 'Gerente Sênior' : 'Gerente de Gestão'} selectionLabel="regiões" className="mt-1" value={ga} onValueChange={(value) => { setSimulationPreview(null); setSimulationSession(null); setFilters({ ga: value, coord: [] }); }}
            options={options.gerencias.map(regionOption)} />
        </label>
        <label className="min-w-0 text-[10px] font-medium text-slate-600">{preview2027 ? 'Líder' : 'Comercial III'}
          <MultiSelectField aria-label={preview2027 ? 'Gerente Líder' : 'Gerente Comercial III'} selectionLabel={preview2027 ? 'regiões' : 'coordenações'} className="mt-1" value={coord} onValueChange={value => { setSimulationPreview(null); setSimulationSession(null); setFilters({ ga, coord: value }); }}
            options={options.coordenacoes.filter((item) => ga.length === 0 || ga.includes(String(item.chaveGerenciaArea))).map(regionOption)} />
        </label>
      </div>
      </section>}
      {colorControl}
      {showLoader && !data && <TerritoryLoading key={scopeKey} preview={preview2027} regions={coord.length || ga.length}
        ready={query.isSuccess} onComplete={finishLoading} />}
      {errorMessage}
      {data && <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
        {previewActive && previewControls(true)}
        {!data.available && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">A base de {periodLabel} ainda não está disponível. Nenhum outro mês foi utilizado.</p>}
        <TerritoryOverview data={data} />
        {sharedInfo && <div className="px-4 pt-3">{sharedInfo}</div>}
        <section aria-label="Comparação de gerentes" className="space-y-3 px-4 py-4">
          <div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#900F15]">Comparação</p><h3 className="mt-0.5 text-sm font-bold text-slate-950">Gerentes Comerciais</h3></div><span className="text-[11px] font-medium text-slate-500">{rows.length} resultados</span></div>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" /><input aria-label="Buscar gerente" placeholder="Buscar gerente…" value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs shadow-sm outline-none transition placeholder:text-slate-400 focus:border-[#CC092F] focus:ring-4 focus:ring-red-100" /></div>
            <SelectField aria-label="Ordenar gerentes" value={sort} onValueChange={(value) => setSort(value as typeof sort)} className="h-10 w-[142px] shrink-0"
              options={[{ value: 'storeCount', label: 'Mais lojas' }, { value: 'municipalityCount', label: 'Mais municípios' }, { value: 'agencyCount', label: 'Mais agências' }, { value: 'nome', label: 'Nome A–Z' }, { value: 'averageKm', label: 'Maior média (km)' }, { value: 'maximumKm', label: 'Maior máxima (km)' }, { value: 'minimumKm', label: 'Menor mínima (km)' }]} />
          </div>
          <div role="group" aria-label="Opções de comparação" className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-3 py-1.5 text-[10px]">
              <span className="flex items-center gap-1.5 whitespace-nowrap font-medium text-slate-600"><Check aria-hidden="true" className="h-3.5 w-3.5 text-[#CC092F]" /><strong className="text-slate-900">{selectedInScope}</strong> de {data.items.length} no mapa</span>
              <div className="ml-auto flex items-center gap-0.5"><button type="button" onClick={() => setSelected(data.items.map((item) => item.chaveSupervisao))} className="rounded-md px-1.5 py-1.5 font-semibold text-[#900F15] transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">Selecionar todos</button><span className="h-3 w-px bg-slate-200" /><button type="button" onClick={() => setSelected([])} className="rounded-md px-1.5 py-1.5 font-semibold text-slate-500 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">Limpar</button></div>
            </div>
            {pointsControl}
            {!preview2027 && <button type="button" aria-label="Simular redistribuição" aria-describedby="territory-redistribution-description" onClick={() => { if (sourceData) { setSimulationMapOpen(false); setSimulationSession({ scopeKey, base: sourceData }); } }}
              className="group flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-red-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#CC092F]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-50 text-[#CC092F]"><Shuffle aria-hidden="true" className="h-3.5 w-3.5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-slate-900">Simular redistribuição</span>
                <span id="territory-redistribution-description" className="block text-[10px] leading-4 text-slate-500">Equilibra carteiras e raio de atuação dos gerentes</span>
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[#CC092F] transition-transform group-hover:translate-x-0.5" />
            </button>}
          </div>
          {rows.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">Nenhum gerente encontrado neste filtro.</p>}
          <div className="space-y-2.5">
          {rows.map((item) => {
            const isSelected = selected.includes(item.chaveSupervisao);
            const hasArea = data.areas.features.some(area => Number(area.properties?.chave_supervisao) === item.chaveSupervisao);
            return <article key={item.chaveSupervisao} className="group overflow-hidden rounded-lg border border-slate-200 bg-white transition-colors hover:border-slate-300">
            <div className="flex items-start gap-3 px-3.5 py-3">
              <span className="mt-0.5 h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: colors?.colorByManager.get(item.chaveSupervisao) ?? item.color }} />
              <button type="button" onClick={() => selectTerritory(item.chaveSupervisao)} aria-label={`Selecionar ${item.nome} no mapa`} className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-5 text-slate-900 transition group-hover:text-[#900F15]">{item.nome}</span><span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{item.gerenteComercial || 'Gerente comercial não informado'}</span></span>
                <ArrowUpRight aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-[#900F15]" />
              </button>
              <label className="relative mt-0.5 shrink-0 cursor-pointer" title="Exibir região no mapa"><input type="checkbox" aria-label={`Exibir ${item.nome} no mapa`} checked={isSelected} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.chaveSupervisao] : current.filter((key) => key !== item.chaveSupervisao))} className="peer sr-only" /><span className="flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-transparent transition peer-checked:border-[#CC092F] peer-checked:bg-[#CC092F] peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-red-100"><Check className="h-3 w-3" /></span></label>
            </div>
            <dl className="grid grid-cols-3 gap-2 border-t border-slate-100 px-4 py-2.5">
              <div className="flex min-w-0 flex-col-reverse"><dt className="flex items-center gap-1 text-[10px] text-slate-500"><MapPin aria-hidden="true" className="h-3 w-3 shrink-0" />Municípios</dt><dd className="text-[15px] font-semibold tabular-nums text-slate-800">{data.available ? format(item.municipalityCount) : '—'}</dd></div>
              <div className="flex min-w-0 flex-col-reverse"><dt className="flex items-center gap-1 text-[10px] text-slate-500"><Store aria-hidden="true" className="h-3 w-3 shrink-0 text-[#CC092F]" />Lojas ativas</dt><dd className="text-[15px] font-semibold tabular-nums text-[#900F15]">{data.available ? format(item.storeCount) : '—'}</dd></div>
              <div className="flex min-w-0 flex-col-reverse"><dt className="flex items-center gap-1 text-[10px] text-slate-500"><Building2 aria-hidden="true" className="h-3 w-3 shrink-0" />Agências</dt><dd className="text-[15px] font-semibold tabular-nums text-slate-800">{format(item.agencyCount)}</dd></div>
            </dl>
            <TerritoryRadius item={item} />
            {preview2027 && data.available && item.storeCount === 0 &&
              <p className="border-t border-slate-100 px-3.5 py-2 text-[11px] text-slate-600">Sem lojas ativas nesta competência.</p>}
            {data.coverageSummary && !hasArea && item.storeCount > item.unmappedStoreCount &&
              <p className="border-t border-slate-100 px-3.5 py-2 text-[11px] text-slate-600">Esta supervisão atua apenas em municípios onde outra supervisão lidera. Selecione o cartão para ver os pontos.</p>}
            {item.unmappedStoreCount > 0 && <p className="border-t border-amber-100 bg-amber-50 px-3.5 py-2 text-[9px] font-medium text-amber-700">{format(item.unmappedStoreCount)} lojas sem representação no contorno.</p>}
          </article>})}
          </div>
        </section>
      </div>}
    </div>
    <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-3"><div className="mb-2 flex gap-4 text-[10px] text-slate-600"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-teal-600" />Lojas ativas</span><span className="flex items-center gap-1.5"><img src="/agencia.png" alt="" className="h-4 w-4 object-contain" />Agências</span></div><div className="flex items-start gap-2.5"><span className="mt-0.5 h-4 w-6 shrink-0 rounded border border-slate-300" style={{ backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 3px, #64748b 3px, #64748b 4px)' }} /><p className="text-[9px] leading-relaxed text-slate-500"><strong className="font-semibold text-slate-700">Áreas hachuradas</strong> indicam municípios compartilhados. Clique no mapa para ver os responsáveis.</p></div></footer>
    </>}

  </aside></>;
}
