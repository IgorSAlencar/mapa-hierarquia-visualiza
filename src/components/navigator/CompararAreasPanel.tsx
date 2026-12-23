import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SelectField } from '@/components/ui/select-field';
import { MultiSelectField } from '@/components/ui/multi-select-field';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { useQuery } from '@tanstack/react-query';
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
  MapPin,
  Minus,
  Palette,
  Search,
  Shuffle,
  Store,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { fetchTerritories, territoryCalendarKey, type SharedTerritory, type TerritoryFocus, type TerritoryMapState } from '@/lib/territoryApi';
import type { TerritoryData } from '@/lib/territoryApi';
import { territoryHierarchyColors, type TerritoryColorLevel } from '@/lib/territoryHierarchyColors';
import { cn } from '@/lib/utils';
import TerritorySimulationDialog from './TerritorySimulationDialog';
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
const formatKm = (value: number | null | undefined) => value == null ? '—' : `${value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
type Sort = 'storeCount' | 'municipalityCount' | 'agencyCount' | 'nome' | 'averageKm' | 'maximumKm' | 'minimumKm';
const EMPTY_SEAT_ROUTES: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function TerritoryColorControl({ preview2027, level, onChange, colors, selected }: {
  preview2027: boolean;
  level: TerritoryColorLevel;
  onChange: (level: TerritoryColorLevel) => void;
  colors: ReturnType<typeof territoryHierarchyColors>;
  selected: number[];
}) {
  const [legendOpen, setLegendOpen] = useState(false);
  const visible = new Set(selected);
  const legend = colors?.groups.map(group => ({
    ...group, count: group.managerKeys.filter(key => visible.has(key)).length,
  })).filter(group => group.count > 0);
  return <section aria-label="Cores dos territórios" className="border-b border-slate-200 bg-white px-4 py-3">
    <div className="mb-1.5 flex h-6 items-center justify-between text-[11px] font-semibold text-slate-700">
      <span id="territory-color-label" className="flex items-center gap-1.5">
        <Palette className="h-3.5 w-3.5 text-[#900F15]" aria-hidden="true" />Colorir por
      </span>
      {legend && legend.length > 0 && <Popover open={legendOpen} onOpenChange={setLegendOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="group inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[#900F15] hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-[#CC092F] data-[state=open]:bg-red-50">
            Legenda ({legend.length})
            <ChevronDown aria-hidden="true" className="h-3 w-3 transition-transform group-data-[state=open]:rotate-180" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" collisionPadding={12} sideOffset={52} aria-label="Legenda de cores"
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setLegendOpen(false);
            }
          }}
          className="w-[min(320px,calc(100vw-40px))] overflow-hidden rounded-xl border-slate-200 bg-white p-0 text-slate-700 shadow-lg">
          <div className="flex justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-[10px] font-semibold text-slate-500">
            <span>Região</span><span>Gerentes</span>
          </div>
          <ul tabIndex={0} aria-label="Grupos no mapa"
            className="max-h-[min(160px,calc(var(--radix-popover-content-available-height)-36px))] divide-y divide-slate-100 overflow-y-auto overscroll-contain px-3 text-xs outline-none [scrollbar-width:thin]">
            {legend.map(group => <li key={group.key} className="flex min-h-8 items-center gap-2 py-1.5">
              <span className="w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: group.color }} />
              <span className="min-w-0 flex-1 break-words">{group.name}</span>
              <span className="shrink-0 font-semibold tabular-nums">{group.count}<span className="sr-only">{group.count === 1 ? ' gerente' : ' gerentes'}</span></span>
            </li>)}
          </ul>
        </PopoverContent>
      </Popover>}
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
  const [preview2027, setPreview2027] = useState(false);
  const [colorLevel, setColorLevel] = useState<TerritoryColorLevel>('commercial');
  const [currentFilters, setCurrentFilters] = useState<{ ga: string[]; coord: string[] }>({ ga: [], coord: [] });
  const [previewFilters, setPreviewFilters] = useState<{ ga: string[]; coord: string[] }>({ ga: [], coord: [] });
  const { ga, coord } = preview2027 ? previewFilters : currentFilters;
  const setFilters = preview2027 ? setPreviewFilters : setCurrentFilters;
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('storeCount');
  const [selected, setSelected] = useState<number[]>([]);
  const [showAllPoints, setShowAllPoints] = useState(false);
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
  const queryKey = [preview2027 ? 'territories-2027' : 'territories', user?.funcional, user?.role, user?.isAdmin, user?.scope, calendar, ga, coord];
  const scopeKey = JSON.stringify(queryKey);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => {
      const refresh = forceRefresh.current;
      forceRefresh.current = false;
      return fetchTerritories({ ga, coord, preview2027, signal, refresh });
    },
    staleTime: 5 * 60_000, gcTime: 5 * 60_000, refetchInterval: 5 * 60_000,
    refetchOnMount: 'always', retry: false,
  });
  const sourceData = query.isError ? undefined : query.data;
  // A preview belongs to its scope and frozen baseline, not a background query's object identity.
  const previewActive = simulationPreview !== null && simulationPreview.scopeKey === scopeKey;
  const colors = useMemo(() => previewActive ? undefined : territoryHierarchyColors(sourceData, colorLevel),
    [sourceData, colorLevel, previewActive]);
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
      setSelected(data.items.map((item) => item.chaveSupervisao));
      return;
    }
    onMapChange({ data, selectedKeys: selected, colorByManager: colors?.colorByManager, pointFilter: indicatorMap?.pointFilter, markerVisibility: indicatorMap?.markerVisibility,
      cameraKey: previewActive ? JSON.stringify([executiveMapGroup, executiveMapUf, 'seat', simulationColorLevel, activeIndicator]) : undefined, showAllPoints, filterKey: scopeKey + (previewActive ? ':simulation' : ''),
      ...(previewActive ? { presentation: 'simulation', simulationLinks: simulationView === 'current' ? simulationPreview.currentLinks : simulationPreview.links,
        simulationComparison: { mode: simulationView, current: currentPreview!, proposed: simulationPreview.data,
          currentLinks: simulationPreview.currentLinks, proposedLinks: simulationPreview.links, changes: simulationPreview.changes,
          showLinks: simulationShowLinks, showAreas: simulationShowAreas, seatRoutes: visibleSeatRoutes, indicatorLinks: indicatorMap?.links.features.length ? indicatorMap.links : undefined } } : {}) });
    // Apply the requested focus once, after the map receives the new preview baseline.
    if (previewActive && simulationPreview.focusKey != null && simulationFocusApplied.current !== simulationPreview) {
      simulationFocusApplied.current = simulationPreview;
      onSelect(simulationPreview.focusKey);
    }
  }, [data, colors, currentPreview, scopeKey, selected, executiveMapGroup, executiveMapUf, activeIndicator, indicatorMap, showAllPoints, previewActive, simulationPreview, simulationView, simulationColorLevel, simulationShowLinks, simulationShowAreas, visibleSeatRoutes, onMapChange, onSelect]);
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
    () => selected.filter((key) => data?.items.some((item) => item.chaveSupervisao === key)).length,
    [data, selected]
  );

  const selectTerritory = (key: number) => {
    if (previewActive) { setExecutiveMapGroup('all'); setExecutiveMapUf('all'); }
    setSelected((current) => current.includes(key) ? current : [...current, key]);
    onSelect(key);
  };
  const refresh = () => { forceRefresh.current = true; void query.refetch(); };
  const toggleHierarchy = () => {
    optionsRef.current = { gerencias: [], coordenacoes: [] };
    setSearch('');
    setSimulationPreview(null);
    setSimulationSession(null);
    setPreview2027(value => !value);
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

  if (minimized) return <>{simulationDialog}{previewControls()}{previewManagerList}<button type="button" onClick={() => setMinimized(false)} aria-label="Reabrir Território de Atuação"
    className={cn('pointer-events-auto absolute left-0 top-1/2 z-30 flex w-14 -translate-y-1/2 flex-col items-center gap-2 rounded-r-2xl border border-l-0 border-slate-200 bg-white px-2 py-3 text-slate-700 shadow-xl shadow-slate-900/10 transition-colors hover:bg-red-50', previewActive && 'max-md:hidden')}>
    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#CC092F] text-white"><Layers3 className="h-4 w-4" /></span>
    <span className="rotate-180 text-[10px] font-bold uppercase tracking-[0.12em] [writing-mode:vertical-rl]">{preview2027 ? 'Prévia 2027' : 'Território'}</span>
    <ChevronRight className="h-4 w-4 text-[#CC092F]" />
  </button></>;

  return <>{simulationDialog}<aside aria-labelledby="territory-title" data-territory-sidebar
    className="pointer-events-auto absolute inset-y-0 left-0 z-30 flex w-[min(94vw,410px)] flex-col overflow-hidden border-r border-slate-200 bg-white shadow-2xl shadow-slate-950/20">
    <header className="shrink-0 border-b border-slate-200 bg-white px-4 pb-4 pt-3.5 text-slate-950">
      <div className="flex items-start gap-3">
        <button type="button" onClick={onBack} aria-label="Voltar ao menu Navegar" className="mt-0.5 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#900F15]"><ArrowLeft className="h-4 w-4" /></button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#CC092F] text-white"><Layers3 className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="territory-title" className="text-base font-bold leading-tight">Território de Atuação</h2>
          <p className={cn('mt-0.5 text-[11px]', preview2027 ? 'font-semibold text-[#900F15]' : 'truncate text-slate-500')}>
            {preview2027 ? 'Prévia 2027 · Hierarquia simulada' : 'Supervisões, lojas e agências por região'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => setMinimized(true)} aria-label="Minimizar território" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#900F15]"><Minus className="h-4 w-4" /></button>
          <button type="button" onClick={onClose} aria-label="Fechar território" className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#900F15]"><X className="h-4 w-4" /></button>
        </div>
      </div>
    </header>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#900F15]"><Store className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Competência analisada</p>
            <p className="truncate text-xs font-semibold capitalize text-slate-700">{periodLabel}</p>
          </div>
        </div>
        <button type="button" aria-pressed={preview2027} onClick={toggleHierarchy}
          className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition focus-visible:ring-2 focus-visible:ring-[#CC092F]',
            preview2027 ? 'border-[#900F15] bg-[#900F15] text-white hover:bg-[#740d12]' : 'border-red-200 bg-red-50 text-[#900F15] hover:bg-red-100')}>
          <CalendarDays aria-hidden="true" className="h-4 w-4" />
          {preview2027 ? 'Visão atual' : 'Prévia 2027'}
        </button>
      </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]">
      {(preview2027 || user?.role !== 'coordenador') && <section aria-label="Filtros do território" className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0 text-[10px] font-medium text-slate-600">{preview2027 ? 'Sênior' : 'Gestão'}
          <MultiSelectField aria-label={preview2027 ? 'Gerente Sênior' : 'Gerente de Gestão'} selectionLabel={preview2027 ? 'seniores' : 'regiões'} className="mt-1" value={ga} onValueChange={(value) => { setSimulationPreview(null); setSimulationSession(null); setFilters({ ga: value, coord: [] }); }}
            options={options.gerencias.map((item) => ({ value: item.chave, label: item.descricao }))} />
        </label>
        <label className="min-w-0 text-[10px] font-medium text-slate-600">{preview2027 ? 'Líder' : 'Comercial III'}
          <MultiSelectField aria-label={preview2027 ? 'Gerente Líder' : 'Gerente Comercial III'} selectionLabel={preview2027 ? 'líderes' : 'coordenações'} className="mt-1" value={coord} onValueChange={value => { setSimulationPreview(null); setSimulationSession(null); setFilters({ ga, coord: value }); }}
            options={options.coordenacoes.filter((item) => ga.length === 0 || ga.includes(String(item.chaveGerenciaArea))).map((item) => ({ value: item.chave, label: item.descricao }))} />
        </label>
      </div>
      </section>}
      <TerritoryColorControl preview2027={preview2027} level={colorLevel} onChange={setColorLevel} colors={colors} selected={selected} />
      {query.isFetching && <p role="status" className="flex items-center gap-2 px-4 py-3 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Atualizando territórios…</p>}
      {(query.isError || mapError) && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"><p>{query.error?.message ?? mapError}</p><button type="button" onClick={refresh} className="mt-2 font-semibold underline">Tentar novamente</button></div>}
      {data && <>
        {previewActive && previewControls(true)}
        {!data.available && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">A base de {periodLabel} ainda não está disponível. Nenhum outro mês foi utilizado.</p>}
        <section aria-label="Visão geral" className="border-b border-slate-200 bg-white px-4 py-4">
          <div className="flex items-end justify-between gap-3">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#900F15]">Território</p><h3 className="mt-0.5 text-sm font-bold text-slate-950">Visão geral</h3></div>
            <span className="text-[11px] font-medium text-slate-500">Totais do escopo</span>
          </div>
          <dl className="mt-2 divide-y divide-slate-100 border-y border-slate-100">
            <div className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="text-xs font-medium text-slate-700">Lojas ativas</dt>
              <dd className="text-lg font-semibold tabular-nums text-[#900F15]">{data.available ? format(data.summary.storeCount) : '—'}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-2">
              <dt className="text-xs text-slate-600">Municípios atendidos</dt>
              <dd className="text-sm font-semibold tabular-nums text-slate-800">{data.available ? format(data.summary.municipalityCount) : '—'}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-2">
              <dt className="text-xs text-slate-600">Agências vinculadas</dt>
              <dd className="text-sm font-semibold tabular-nums text-slate-800">{format(data.summary.agencyCount)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-2">
              <dt className="text-xs text-slate-600">Gerentes comerciais</dt>
              <dd className="text-sm font-semibold tabular-nums text-slate-800">{format(data.summary.managerCount)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">{preview2027
            ? 'Cada loja ativa Tradicional ou Ilha segue a agência vinculada na prévia de 2027. O total de agências inclui as que não têm lojas ativas.'
            : 'Lojas ativas: Tradicional e Ilhas, sem duplicidade. Agências incluem vínculos atuais, mesmo sem lojas ativas.'}</p>
        </section>
        {shared && <section className="rounded-xl border border-slate-200 bg-white p-3 text-xs"><h3 className="font-semibold text-slate-900">Município compartilhado · {shared.municipalityCode}</h3><p className="mt-1 text-slate-600">Atendido por:</p><div className="mt-2 space-y-1">{data.items.filter((item) => shared.managerKeys.includes(item.chaveSupervisao)).map((item) => <button type="button" key={item.chaveSupervisao} onClick={() => selectTerritory(item.chaveSupervisao)} aria-pressed={focus?.key === item.chaveSupervisao} className="block text-left font-medium text-[#900F15] underline">{item.nome}</button>)}</div></section>}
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
            <div className="flex items-center gap-2.5 px-3 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-50 text-[#CC092F]"><Eye aria-hidden="true" className="h-3.5 w-3.5" /></span>
              <div className="min-w-0 flex-1">
                <label htmlFor="territory-all-points" className="cursor-pointer text-xs font-semibold text-slate-900">Exibir todos os pontos</label>
                <p id="territory-all-points-description" className="text-[10px] leading-4 text-slate-500">{preview2027 ? 'Lojas e agências das gerências comerciais marcadas' : 'Lojas, agências e sedes das supervisões marcadas'}</p>
              </div>
              <Switch id="territory-all-points" aria-describedby="territory-all-points-description" checked={showAllPoints} onCheckedChange={setShowAllPoints} className="h-[18px] w-8 data-[state=checked]:bg-[#CC092F] [&>span]:h-3.5 [&>span]:w-3.5 [&>span[data-state=checked]]:translate-x-3.5" />
            </div>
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
            const isHighlighted = focus?.key === item.chaveSupervisao && isSelected;
            return <article key={item.chaveSupervisao} className={cn('group overflow-hidden rounded-lg border bg-white transition-colors', isHighlighted ? 'border-[#CC092F] ring-1 ring-red-100' : 'border-slate-200 hover:border-slate-300')}>
            <div className="flex items-start gap-3 px-3.5 py-3">
              <span className="mt-0.5 h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: colors?.colorByManager.get(item.chaveSupervisao) ?? item.color }} />
              <button type="button" onClick={() => selectTerritory(item.chaveSupervisao)} aria-pressed={isHighlighted} aria-label={`${isHighlighted ? 'Desselecionar' : 'Selecionar'} ${item.nome} no mapa`} className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]">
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
            <section aria-label={`Raio de atuação de ${item.nome}`} className="px-4 pb-3.5 pt-3">
              <h4 className="text-[11px] font-semibold text-slate-700">Sede às lojas · em linha reta</h4>
              <dl className="mt-2.5 grid grid-cols-3 gap-2">
                <div><dt className="text-[11px] text-slate-500">Média</dt><dd className="mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-900">{formatKm(item.storeRadius?.averageKm)}</dd></div>
                <div><dt className="text-[11px] text-slate-500">Máxima</dt><dd className="mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-900">{formatKm(item.storeRadius?.maximumKm)}</dd></div>
                <div><dt className="text-[11px] text-slate-500">Mínima</dt><dd className="mt-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-900">{formatKm(item.storeRadius?.minimumKm)}</dd></div>
              </dl>
              <p className="mt-2 text-[11px] text-slate-500">{format(item.storeRadius?.calculatedStoreCount ?? 0)} de {format(item.storeCount)} lojas ativas no cálculo</p>
            </section>
            {preview2027 && data.available && item.storeCount === 0 &&
              <p className="border-t border-slate-100 px-3.5 py-2 text-[11px] text-slate-600">Sem lojas ativas nesta competência. Não há contorno para exibir.</p>}
            {item.unmappedStoreCount > 0 && <p className="border-t border-amber-100 bg-amber-50 px-3.5 py-2 text-[9px] font-medium text-amber-700">{format(item.unmappedStoreCount)} lojas sem representação no contorno.</p>}
          </article>})}
          </div>
        </section>
      </>}
    </div>
    <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-3"><div className="mb-2 flex gap-4 text-[10px] text-slate-600"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-teal-600" />Lojas ativas</span><span className="flex items-center gap-1.5"><img src="/agencia.png" alt="" className="h-4 w-4 object-contain" />Agências</span></div><div className="flex items-start gap-2.5"><span className="mt-0.5 h-4 w-6 shrink-0 rounded border border-slate-300" style={{ backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 3px, #64748b 3px, #64748b 4px)' }} /><p className="text-[9px] leading-relaxed text-slate-500"><strong className="font-semibold text-slate-700">Áreas hachuradas</strong> indicam municípios compartilhados. Clique no mapa para ver os responsáveis.</p></div></footer>

  </aside></>;
}
