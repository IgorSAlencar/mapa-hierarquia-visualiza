import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MapComponent from '@/components/MapComponent';
import MiniPet from '@/components/mini-pet/MiniPet';
import type { ExpressinhoReport } from '@/lib/expressinhoInsights';
import { formatTeamNowUpdatedAt, type TeamNowMapView } from '@/lib/teamNow';
import { ProgramsHud } from '@/components/ProgramsHud';
import PadeTeamPanel from '@/components/navigator/PadeTeamPanel';
import { canOpenPadePanel, type PadeEntity, type PadeSelection, type PadePortfolioMapState, type PadePlaceSelection } from '@/lib/padeTeam';
import { canViewPadePerformance } from '@/lib/padePerformance';
import NavigatorPanel, { type NavigatorSection } from '@/components/navigator/NavigatorPanel';
import CompararAreasPanel from '@/components/navigator/CompararAreasPanel';
import { canViewTerritories, type TerritoryMapState, type TerritoryFocus, type SharedTerritory } from '@/lib/territoryApi';
import { territoryFocusAfterMapChange, toggleTerritoryFocus } from '@/lib/territorySelection';
import VisitasRoteirosPanel from '@/components/navigator/VisitasRoteirosPanel';
import MultiRouteMapLegend from '@/components/navigator/MultiRouteMapLegend';
import VisitStopDetailCard from '@/components/navigator/VisitStopDetailCard';
import RouteDetailsPanel from '@/components/navigator/RouteDetailsPanel';
import RoutePlannerPanel from '@/components/navigator/RoutePlannerPanel';
import TeamRoutePlannerPanel from '@/components/navigator/TeamRoutePlannerPanel';
import type { TeamRouteMapSelection, TeamRouteMapState } from '@/lib/teamRouteMap';
import { canPlanTeamRoutes } from '@/lib/teamRoutePlanning';
import DistanceAnalysisPanel from '@/components/navigator/DistanceAnalysisPanel';
import ProductionHeatmapPanel from '@/components/navigator/ProductionHeatmapPanel';
import type { VisitRoute, VisitStop } from '@/data/visitRoutes';
import type { RegionMapPoint } from '@/data/regionMapPointsMock';
import type { DeviceLocation } from '@/lib/deviceGeolocation';
import type { DistanceAnalysisMapPoint, DistanceAnalysisMapSelection } from '@/lib/distanceAnalysis';
import {
  fetchProductionHeatmap,
  fetchProductionHeatmapOptions,
  type ProductionHeatmapData,
  type ProductionHeatmapMetric,
  type SqlMapPoint,
} from '@/lib/mapDataApi';
import { buildProductionQuantileScale, productionNavigationScope } from '@/lib/municipalityChoropleth';
import { usePanelDrag } from '@/hooks/usePanelDrag';
import {
  FILTROS_INICIAIS,
  buildSqlHierarchyFilterFromUi,
  type FiltrosEstrutura,
  getMarcadoresParaFiltros,
} from '@/data/commercialStructureMock';
import { Eye, EyeOff, Map as MapIcon, LogOut, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { fetchDrivingRoute } from '@/lib/mapboxDirections';
import { useAuth } from '@/context/AuthContext';
import { padeStoreMetric } from '../../shared/padeStoreMetrics.js';
import type { AuthUser } from '@/lib/authApi';
import VisitTreatmentDrawer from '@/components/visits/VisitTreatmentDrawer';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import type { VisitTreatment } from '@/lib/visitsApi';
import { fetchSavedRoute } from '@/lib/visitRoutesApi';
import { formatRouteTime, getRouteStartTime, routeTimeToMinutes } from '@/lib/routeSchedule';
import type { VisitRouteMapView } from '@/lib/visitRouteComparison';
import NotificationBell from '@/components/notifications/NotificationBell';
import { cn } from '@/lib/utils';
import { TutorialCenterButton } from '@/tutorials/TutorialCenterButton';
import { WelcomeDialog } from '@/tutorials/WelcomeDialog';
import {
  TUTORIAL_SECTION_EVENT,
  TUTORIAL_SESSION_EVENT,
  type TutorialSectionEventDetail,
  type TutorialSessionEventDetail,
} from '@/tutorials/tutorialEvents';

const NAVIGATOR_PANEL_DOCK = { x: 16, y: 150 } as const;
const DISTANCE_PANEL_TOP = 150;
const ROLE_LABEL: Record<AuthUser['role'], string> = {
  admin: 'Administrador',
  gerente_area: 'Ger. Gestão',
  coordenador: 'Ger. Comercial III',
  supervisor: 'Ger. Comercial',
};

function baseFiltersForUser(user: AuthUser | null): FiltrosEstrutura {
  const base = { ...FILTROS_INICIAIS };
  if (!user || user.isAdmin || !user.scope) return base;
  if (user.scope.gerenciasArea.length === 1) {
    base.chaveGerenciaArea = String(user.scope.gerenciasArea[0]);
  }
  if (user.role !== 'gerente_area' && user.scope.coordenacoes.length === 1) {
    base.chaveCoordenacao = String(user.scope.coordenacoes[0]);
  }
  if (user.role === 'supervisor' && user.scope.supervisoes.length === 1) {
    base.chaveSupervisao = String(user.scope.supervisoes[0]);
  }
  return base;
}

function formatRouteDuration(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safeMinutes / 60);
  const remainingMinutes = safeMinutes % 60;
  if (hours === 0) return `${remainingMinutes} min`;
  if (remainingMinutes === 0) return `${hours}h`;
  return `${hours}h ${remainingMinutes}min`;
}

function manualRouteId(routeId: string, stops: VisitStop[]): string {
  const baseId = routeId.replace(/-manual-order-[\d_-]+$/, '');
  return `${baseId}-manual-order-${stops.map((stop) => stop.id).join('_')}`;
}

interface PlannerRouteEndpoint {
  id: string;
  nome: string;
  codAg?: string;
  lngLat: [number, number];
  enderecoFormatado?: string;
}

interface PlannerAgencyEndpoint extends PlannerRouteEndpoint {
  codAg: string;
}

interface PlannerOpportunityFocus {
  tick: number;
  id: string;
  lngLat: [number, number];
}

const Index = () => {
  const { user, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [storeStatusBadgesVisible, setStoreStatusBadgesVisible] = useState(true);
  const baseFilters = useMemo(() => baseFiltersForUser(user), [user]);
  const [filters, setFilters] = useState<FiltrosEstrutura>(() => baseFiltersForUser(user));

  useEffect(() => {
    setFilters(baseFilters);
  }, [baseFilters]);

  const [navigatorMinimized, setNavigatorMinimized] = useState(true);
  const [activeSection, setActiveSection] = useState<NavigatorSection | null>(null);
  const [teamRouteMapState, setTeamRouteMapState] = useState<TeamRouteMapState | null>(null);
  const [teamRouteMapSelection, setTeamRouteMapSelection] = useState<TeamRouteMapSelection | null>(null);
  const [teamRouteMapError, setTeamRouteMapError] = useState<string | null>(null);
  const [padeSelection, setPadeSelection] = useState<PadeSelection>({ indicator: null, view: 'accumulated' });
  const [padeInitialPath, setPadeInitialPath] = useState<PadeEntity[]>([]);
  const [expressinhoReport, setExpressinhoReport] = useState<ExpressinhoReport | null>(null);
  const [padePortfolioState, setPadePortfolioState] = useState<PadePortfolioMapState | null>(null);
  const [padeStoresRequested, setPadeStoresRequested] = useState(false);
  const [padeExpanded, setPadeExpanded] = useState(true);
  const [padeMapError, setPadeMapError] = useState<string | null>(null);
  const [padeTerritoryState, setPadeTerritoryState] = useState<TerritoryMapState | null>(null);
  const [padeTerritoryFocus, setPadeTerritoryFocus] = useState<TerritoryFocus | null>(null);
  const [padeTerritoryShared, setPadeTerritoryShared] = useState<SharedTerritory | null>(null);
  const [padeTerritoryError, setPadeTerritoryError] = useState<string | null>(null);
  const handlePadeTerritoryMapChange = useCallback((state: TerritoryMapState | null) => {
    setPadeTerritoryState(state);
    if (!state) { setPadeTerritoryFocus(null); setPadeTerritoryShared(null); setPadeTerritoryError(null); }
    else {
      setPadeTerritoryFocus((current) => current && state.selectedKeys.includes(current.key) ? current : null);
      setPadeTerritoryShared((current) => current && current.managerKeys.filter((key) => state.selectedKeys.includes(key)).length > 1 ? current : null);
    }
  }, []);
  const handlePadeTerritorySelect = useCallback((key: number) => {
    setPadeTerritoryFocus((current) => toggleTerritoryFocus(current, key, Date.now()));
  }, []);
  const handlePadePlaceSelect = useCallback((focus: PadePlaceSelection | null) => {
    setPadePortfolioState((current) => current ? { ...current, focus } : null);
  }, []);
  const handlePadeMapChange = useCallback((state: React.SetStateAction<PadePortfolioMapState | null>) => {
    setPadePortfolioState(state); setPadeMapError(null);
  }, []);
  const [visitsPanelExpanded, setVisitsPanelExpanded] = useState(true);
  const [activeRoute, setActiveRoute] = useState<VisitRoute | null>(null);
  const [routeMapView, setRouteMapView] = useState<VisitRouteMapView | null>(null);
  const [teamNowView, setTeamNowView] = useState<TeamNowMapView | null>(null);
  const [selectedTeamNowIds, setSelectedTeamNowIds] = useState<string[]>([]);
  const [selectedMapRouteId, setSelectedMapRouteId] = useState<string | null>(null);
  const [selectedMapStopKey, setSelectedMapStopKey] = useState<string | null>(null);
  const [isolatedMapRouteId, setIsolatedMapRouteId] = useState<string | null>(null);
  const [routeMapFitTick, setRouteMapFitTick] = useState(0);
  const activeRouteIdRef = useRef<string | null>(null);
  const [routeDetailsOpen, setRouteDetailsOpen] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<number | null>(null);
  const [treatmentStopId, setTreatmentStopId] = useState<number | null>(null);
  const [treatmentInitialStep, setTreatmentInitialStep] = useState(0);
  const deepLinkHandledRef = useRef('');
  const [visitFocus, setVisitFocus] = useState<{ tick: number; stopId: number | null } | null>(null);
  const [plannerTerritory, setPlannerTerritory] = useState<string | null>(null);
  const [plannerGenerationTick, setPlannerGenerationTick] = useState(0);
  const [plannerJourneyComplete, setPlannerJourneyComplete] = useState(false);
  const [plannerTerritoryRadiusKm, setPlannerTerritoryRadiusKm] = useState<number | null>(null);
  const [plannerAgencyFocus, setPlannerAgencyFocus] = useState<(PlannerAgencyEndpoint & { tick: number }) | null>(null);
  const [plannerOriginAgency, setPlannerOriginAgency] = useState<PlannerRouteEndpoint | null>(null);
  const [plannerDestination, setPlannerDestination] = useState<PlannerRouteEndpoint | null>(null);
  const [plannerSqlStores, setPlannerSqlStores] = useState<SqlMapPoint[]>([]);
  const [plannerStoresLoading, setPlannerStoresLoading] = useState(false);
  const [plannerSelectedStoreIds, setPlannerSelectedStoreIds] = useState<string[]>([]);
  const [plannerVisibleStoreIds, setPlannerVisibleStoreIds] = useState<string[] | null>(null);
  const [plannerOpportunityFocus, setPlannerOpportunityFocus] = useState<PlannerOpportunityFocus | null>(null);
  const [plannerHoveredStoreId, setPlannerHoveredStoreId] = useState<string | null>(null);
  const [plannerStoreClassifications, setPlannerStoreClassifications] = useState<Record<string, 'alta' | 'media' | 'baixa'>>({});
  const [plannerResultsPanelExpanded, setPlannerResultsPanelExpanded] = useState(false);
  const [plannerRouteReviewOpen, setPlannerRouteReviewOpen] = useState(false);
  const [distanceAnalysisRoute, setDistanceAnalysisRoute] = useState<VisitRoute | null>(null);
  const [distanceMapSelection, setDistanceMapSelection] = useState<DistanceAnalysisMapSelection | null>(null);
  const [territoryState, setTerritoryState] = useState<TerritoryMapState | null>(null);
  const [territoryFocus, setTerritoryFocus] = useState<TerritoryFocus | null>(null);
  const [territoryShared, setTerritoryShared] = useState<SharedTerritory | null>(null);
  const [territoryExpanded, setTerritoryExpanded] = useState(true);
  const [territoryMapError, setTerritoryMapError] = useState<string | null>(null);
  const territoryStateRef = useRef<TerritoryMapState | null>(null);
  const handleTerritoryMapChange = useCallback((state: TerritoryMapState | null) => {
    const previous = territoryStateRef.current;
    if (previous?.data !== state?.data) setTerritoryShared(null);
    setTerritoryFocus(current => territoryFocusAfterMapChange(current, previous, state));
    territoryStateRef.current = state;
    setTerritoryState(state);
  }, []);
  const handleTerritorySelect = useCallback((key: number) => {
    setTerritoryFocus((current) => toggleTerritoryFocus(current, key, Date.now()));
  }, []);
  const [heatmapMetrics, setHeatmapMetrics] = useState<ProductionHeatmapMetric[]>([]);
  const [heatmapPeriods, setHeatmapPeriods] = useState<number[]>([]);
  const [heatmapMetricId, setHeatmapMetricId] = useState('');
  const [heatmapPeriod, setHeatmapPeriod] = useState<number | null>(null);
  const [loadedHeatmap, setHeatmapData] = useState<ProductionHeatmapData | null>(null);
  const [heatmapAutoOpen, setHeatmapAutoOpen] = useState(false);
  const restrictedHeatmap = user != null && !user.isAdmin && ['supervisor', 'coordenador', 'gerente_area'].includes(user.role);
  // Mesmo sem indicador selecionado, a carteira determina onde é possível navegar.
  const requestedMetricId = heatmapMetricId || (restrictedHeatmap ? heatmapMetrics[0]?.id : '');
  const currentHeatmap = loadedHeatmap?.period === heatmapPeriod && loadedHeatmap?.metric.id === requestedMetricId
    ? loadedHeatmap : null;
  const heatmapData = heatmapAutoOpen || !heatmapMetricId ? null : currentHeatmap;
  const heatmapScope = useMemo(() => activeSection === 'heatmap' && restrictedHeatmap
    ? productionNavigationScope(currentHeatmap) : null, [activeSection, restrictedHeatmap, currentHeatmap]);
  const [heatmapUf, setHeatmapUf] = useState<string | null>(null);
  const [returnToTerritoryOnHeatmapExit, setReturnToTerritoryOnHeatmapExit] = useState(false);
  const [heatmapMunicipality, setHeatmapMunicipality] = useState<{ code: string; name: string } | null>(null);
  const [heatmapStateLabel, setHeatmapStateLabel] = useState<string | null>(null);
  const [heatmapMunicipalityLabel, setHeatmapMunicipalityLabel] = useState<string | null>(null);
  const [heatmapStoresPanelExpanded, setHeatmapStoresPanelExpanded] = useState(false);
  const [heatmapMunicipalitiesRequest, setHeatmapMunicipalitiesRequest] = useState(0);
  const [heatmapOptionsLoading, setHeatmapOptionsLoading] = useState(false);
  const [heatmapDataLoading, setHeatmapDataLoading] = useState(false);
  const [heatmapOptionsError, setHeatmapOptionsError] = useState<string | null>(null);
  const [heatmapDataError, setHeatmapDataError] = useState<string | null>(null);
  const [heatmapRetryTick, setHeatmapRetryTick] = useState(0);
  /** No escopo Brasil o calor é por estado; o usuário pode optar por ver por município. */
  const [heatmapViewByMunicipality, setHeatmapViewByMunicipality] = useState(false);

  const navigatorDrag = usePanelDrag(NAVIGATOR_PANEL_DOCK);
  const plannerDrag = usePanelDrag(NAVIGATOR_PANEL_DOCK);
  const distanceDrag = usePanelDrag({ x: 316, y: DISTANCE_PANEL_TOP });
  // Abre encostado à direita, antes da coluna de controles do mapa, com o topo
  // alinhado ao dock de controles (top-4 = 16px). Offset = 16 (margem à direita)
  // + 56 (largura do dock) + 12 (mesmo respiro da legenda até os botões).
  const [routeDetailsInitial] = useState(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 320 - 84) : 678,
    y: 16,
  }));
  const routeDetailsDrag = usePanelDrag(routeDetailsInitial);
  const setRouteDetailsPosition = routeDetailsDrag.setPosition;
  const routeDetailsPosition = routeDetailsDrag.position;
  const [stopDetailInitial] = useState(() => ({
    x: Math.max(16, routeDetailsInitial.x - 320 - 12),
    y: routeDetailsInitial.y,
  }));
  const stopDetailDrag = usePanelDrag(stopDetailInitial);
  const setStopDetailPosition = stopDetailDrag.setPosition;
  const openStopDetails = useCallback((stopId: number) => {
    setStopDetailPosition({
      x: Math.max(16, routeDetailsPosition.x - 320 - 12),
      y: Math.max(16, routeDetailsPosition.y),
    });
    setSelectedStopId(stopId);
  }, [
    routeDetailsPosition.x,
    routeDetailsPosition.y,
    setStopDetailPosition,
  ]);

  const mapMarkers = useMemo(() => getMarcadoresParaFiltros(filters), [filters]);

  useEffect(() => {
    if (activeSection !== 'heatmap') return;
    const controller = new AbortController();
    setHeatmapOptionsLoading(true);
    setHeatmapOptionsError(null);
    void fetchProductionHeatmapOptions(controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return;
        setHeatmapMetrics(Array.isArray(options.metrics) ? options.metrics : []);
        setHeatmapPeriods(Array.isArray(options.periods) ? options.periods : []);
        setHeatmapPeriod((current) =>
          current && options.periods.includes(current)
            ? current
            : options.currentPeriod ?? options.periods.at(-1) ?? null
        );
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setHeatmapOptionsError(error instanceof Error ? error.message : 'Falha ao carregar os períodos.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setHeatmapOptionsLoading(false);
      });
    return () => controller.abort();
  }, [activeSection, heatmapRetryTick]);

  useEffect(() => {
    if (activeSection !== 'heatmap' || !requestedMetricId || !heatmapPeriod) {
      setHeatmapData(null);
      setHeatmapDataLoading(false);
      setHeatmapDataError(null);
      return;
    }
    const controller = new AbortController();
    setHeatmapData(null);
    setHeatmapDataLoading(true);
    setHeatmapDataError(null);
    void fetchProductionHeatmap(requestedMetricId, heatmapPeriod, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setHeatmapData(data);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setHeatmapDataError(error instanceof Error ? error.message : 'Falha ao carregar a produção.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setHeatmapDataLoading(false);
      });
    return () => controller.abort();
  }, [activeSection, requestedMetricId, heatmapPeriod, heatmapRetryTick]);

  useEffect(() => {
    if (!heatmapScope || !currentHeatmap) return;
    // Revalida também o atalho da ficha regional e a troca de período.
    const outside = heatmapUf && !heatmapScope.allowsState(heatmapUf);
    if (outside || (heatmapMunicipality && !heatmapScope.allowsMunicipality(heatmapMunicipality.code))) {
      setHeatmapMunicipality(null);
    }
    if (outside) {
      setHeatmapStateLabel(null);
      setHeatmapUf(null);
    }
    if ((heatmapAutoOpen || outside) && heatmapScope.singleUf) {
      setHeatmapUf(heatmapScope.singleUf);
      setHeatmapMetricId(currentHeatmap.metric.id);
    }
    setHeatmapAutoOpen(false);
  }, [heatmapAutoOpen, currentHeatmap, heatmapScope, heatmapUf, heatmapMunicipality]);

  // Município quando um estado está selecionado OU quando o usuário pede a visão detalhada.
  const heatmapByMunicipality = Boolean(heatmapUf) || heatmapViewByMunicipality;

  const heatmapRows = useMemo(
    () => heatmapData?.rows.filter((row) => (!heatmapUf || row.uf === heatmapUf)
      && (!heatmapMunicipality || row.municipalityCode === heatmapMunicipality.code)) ?? [],
    [heatmapData, heatmapUf, heatmapMunicipality]
  );
  // Agregado por UF para o calor no escopo Brasil (uma cor por estado).
  const heatmapStateRows = useMemo(() => {
    if (!heatmapData) return [];
    const byUf = new Map<
      string,
      { uf: string; value: number; producingStores: number; municipalitiesWithData: number }
    >();
    for (const row of heatmapData.rows) {
      const uf = String(row.uf ?? '').toUpperCase();
      if (!uf) continue;
      const entry = byUf.get(uf) ?? { uf, value: 0, producingStores: 0, municipalitiesWithData: 0 };
      entry.value += Number(row.value) || 0;
      entry.producingStores += Number(row.producingStores) || 0;
      entry.municipalitiesWithData += 1;
      byUf.set(uf, entry);
    }
    return Array.from(byUf.values());
  }, [heatmapData]);
  const heatmapScale = useMemo(
    () =>
      buildProductionQuantileScale(
        heatmapByMunicipality
          ? heatmapRows.map((row) => row.value)
          : heatmapStateRows.map((state) => state.value)
      ),
    [heatmapByMunicipality, heatmapRows, heatmapStateRows]
  );
  const heatmapSummary = useMemo(() => {
    if (!heatmapData) return null;
    if (!heatmapUf) return heatmapData.summary;
    const ufKey = heatmapUf.toUpperCase();
    const ufUniverse = !heatmapMunicipality ? heatmapData.universeByUf?.find((row) => row.uf === ufKey) : null;
    const producingStores = heatmapRows.reduce(
      (sum, row) => sum + (Number(row.producingStores) || 0),
      0
    );
    const municipalitiesWithData = heatmapRows.filter(
      (row) => (Number(row.producingStores) || 0) > 0 || (Number(row.value) || 0) !== 0
    ).length;
    return {
      value: heatmapRows.reduce((sum, row) => sum + row.value, 0),
      producingStores,
      municipalitiesWithData:
        municipalitiesWithData > 0 ? municipalitiesWithData : heatmapRows.length,
      storeCount: Math.max(
        producingStores,
        ufUniverse?.storeCount ?? 0,
        heatmapRows.reduce((sum, row) => sum + (Number(row.storeCount) || 0), 0)
      ),
      municipalityCount: Math.max(
        municipalitiesWithData,
        heatmapMunicipality ? 1 : ufUniverse?.municipalityCount ?? 0
      ),
      excludedStoresWithoutMunicipality: 0,
    };
  }, [heatmapData, heatmapRows, heatmapUf, heatmapMunicipality]);

  const selectedStop = useMemo(
    () => activeRoute?.stops.find((stop) => stop.id === selectedStopId) ?? null,
    [activeRoute, selectedStopId]
  );
  const treatmentStop = useMemo(
    () => activeRoute?.stops.find((stop) => stop.id === treatmentStopId) ?? null,
    [activeRoute, treatmentStopId]
  );
  const treatmentOpen = FEATURE_FLAGS.visits
    && Boolean(activeRoute && treatmentStop?.currentVisitId);

  const positionRouteDetails = useCallback((resultsPanelExpanded: boolean) => {
    const viewportWidth = window.innerWidth;
    const resultsPanelWidth = Math.min(viewportWidth * 0.96, 480);
    const canPlaceBesideResults = resultsPanelExpanded && viewportWidth >= resultsPanelWidth + 420;
    setRouteDetailsPosition({
      x: canPlaceBesideResults
        ? Math.max(16, Math.round(viewportWidth - resultsPanelWidth - 320 - 84))
        : Math.max(16, viewportWidth - 320 - 84),
      y: 16,
    });
  }, [setRouteDetailsPosition]);

  const activeRouteId = activeRoute?.id ?? null;
  useEffect(() => {
    if (!activeRouteId || !routeDetailsOpen || activeSection !== 'planejar') return;
    positionRouteDetails(plannerResultsPanelExpanded);
  }, [activeRouteId, activeSection, plannerResultsPanelExpanded, positionRouteDetails, routeDetailsOpen]);

  const plannerPreviewRoute = useMemo<VisitRoute | null>(() => {
    if (!plannerOriginAgency || activeSection !== 'planejar') return null;
    return {
      id: `planner-preview-${plannerOriginAgency.id}-${plannerDestination?.id ?? 'origem'}`,
      chaveSupervisao: 0,
      gerenteComercial: 'Meu roteiro',
      nome: plannerDestination
        ? `${plannerOriginAgency.nome} → ${plannerDestination.nome}`
        : `Saída: ${plannerOriginAgency.nome}`,
      data: 'Prévia do roteiro',
      distanciaKm: 0,
      duracaoEstimada: 'Calculando...',
      stops: [],
      origin: {
        nome: plannerOriginAgency.nome,
        lng: plannerOriginAgency.lngLat[0],
        lat: plannerOriginAgency.lngLat[1],
      },
      destination: plannerDestination
        ? {
            nome: plannerDestination.nome,
            lng: plannerDestination.lngLat[0],
            lat: plannerDestination.lngLat[1],
          }
        : undefined,
    };
  }, [activeSection, plannerOriginAgency, plannerDestination]);

  const plannerRouteAgencies = useMemo(() => {
    if (!plannerOriginAgency || !plannerDestination || activeSection !== 'planejar') {
      return null;
    }
    return { origin: plannerOriginAgency, destination: plannerDestination };
  }, [activeSection, plannerOriginAgency, plannerDestination]);

  const plannerTerritoryFocus = useMemo(() => {
    if (!plannerOriginAgency || !plannerTerritoryRadiusKm || activeSection !== 'planejar') {
      return null;
    }
    return { center: plannerOriginAgency.lngLat, radiusKm: plannerTerritoryRadiusKm };
  }, [activeSection, plannerOriginAgency, plannerTerritoryRadiusKm]);

  const handlePlannerOriginAgencyFocus = useCallback((agency: RegionMapPoint) => {
    const codAg = String(agency.codAg ?? '').trim();
    if (!codAg) return;
    const endpoint: PlannerAgencyEndpoint = {
      id: agency.id,
      nome: agency.nome,
      codAg,
      lngLat: agency.lngLat,
      enderecoFormatado: agency.enderecoFormatado,
    };
    setPlannerOriginAgency(endpoint);
    setPlannerDestination(null);
    setPlannerTerritoryRadiusKm(null);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus(null);
    setPlannerAgencyFocus({ tick: Date.now(), ...endpoint });
  }, []);

  const handlePlannerOriginStoreFocus = useCallback((store: SqlMapPoint) => {
    const codAg = String(store.codAg ?? '').trim();
    const endpoint: PlannerRouteEndpoint = {
      id: store.id,
      nome: store.nome,
      codAg: codAg || undefined,
      lngLat: store.lngLat,
      enderecoFormatado: store.enderecoFormatado ?? undefined,
    };
    setPlannerOriginAgency(endpoint);
    setPlannerDestination(null);
    setPlannerTerritoryRadiusKm(null);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus({ tick: Date.now(), stopId: null });
    setPlannerAgencyFocus(codAg ? { tick: Date.now(), ...endpoint, codAg } : null);
  }, []);

  const handlePlannerDestinationAgencyFocus = useCallback((agency: RegionMapPoint) => {
    const codAg = String(agency.codAg ?? '').trim();
    if (!codAg) return;
    setPlannerDestination({
      id: agency.id,
      nome: agency.nome,
      codAg,
      lngLat: agency.lngLat,
      enderecoFormatado: agency.enderecoFormatado,
    });
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus(null);
  }, []);

  const handlePlannerDestinationLocationFocus = useCallback((location: DeviceLocation) => {
    setPlannerDestination({
      id: `destination-location-${location.longitude.toFixed(6)}-${location.latitude.toFixed(6)}`,
      nome: location.label ?? 'Destino selecionado',
      lngLat: [location.longitude, location.latitude],
    });
    setPlannerTerritoryRadiusKm(null);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus(null);
  }, []);

  const clearPlannerDestination = useCallback(() => {
    setPlannerDestination(null);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus(null);
  }, []);

  const handlePlannerTerritoryRadiusChange = useCallback((radiusKm: number | null) => {
    setPlannerDestination(null);
    setPlannerTerritoryRadiusKm(radiusKm);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus(null);
  }, []);

  const handlePlannerOriginLocationFocus = useCallback((location: DeviceLocation) => {
    const lngLat: [number, number] = [location.longitude, location.latitude];
    setPlannerOriginAgency({
      id: `origin-location-${location.longitude.toFixed(6)}-${location.latitude.toFixed(6)}`,
      nome: location.label ?? 'Endereço selecionado',
      lngLat,
    });
    setPlannerDestination(null);
    setPlannerTerritoryRadiusKm(null);
    setPlannerAgencyFocus(null);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus({ tick: Date.now(), stopId: null });
  }, []);

  const clearPlannerOrigin = useCallback(() => {
    setPlannerOriginAgency(null);
    setPlannerDestination(null);
    setPlannerTerritoryRadiusKm(null);
    setPlannerAgencyFocus(null);
    setPlannerSelectedStoreIds([]);
    setPlannerOpportunityFocus(null);
    setVisitFocus(null);
  }, []);

  const handlePlannerOpportunityFocus = useCallback((opportunity: {
    id: string;
    lngLat: [number, number];
  }) => {
    setPlannerOpportunityFocus({ ...opportunity, tick: Date.now() });
  }, []);

  const clearVisitState = () => {
    setTeamNowView(null);
    setSelectedTeamNowIds([]);
    activeRouteIdRef.current = null;
    setActiveRoute(null);
    setRouteMapView(null);
    setSelectedMapRouteId(null);
    setSelectedMapStopKey(null);
    setIsolatedMapRouteId(null);
    setRouteDetailsOpen(false);
    setSelectedStopId(null);
    setVisitFocus(null);
  };

  /** The territory panel owns its filters; closing preserves the general map filters. */
  const clearCompareState = () => {
    setTerritoryState(null);
    setTerritoryFocus(null);
    setTerritoryShared(null);
    setTerritoryMapError(null);
  };

  const handleSelectSection = (section: NavigatorSection | null, returnToTerritory = false) => {
    if (section === 'pade-equipe' && !canOpenPadePanel(user)) return;
    if (section !== 'pade-equipe') {
      setPadeStoresRequested(false);
      setPadeInitialPath([]);
      setPadePortfolioState(null); setPadeMapError(null);
      handlePadeTerritoryMapChange(null);
      if (activeSection === 'pade-equipe') {
        setPadeSelection((current) => ({ ...current, indicator: null }));
      }
    }
    if (section === 'pade-equipe') { setNavigatorMinimized(true); setPadeExpanded(true); }
    if (section === 'comparar' && !canViewTerritories(user)) return;
    if (section === 'planejar-equipe' && !canPlanTeamRoutes(user)) return;
    const leavingComparar = activeSection === 'comparar' && section !== 'comparar';
    const leavingPlanner = activeSection === 'planejar' && section !== 'planejar';
    const leavingHeatmap = activeSection === 'heatmap' && section !== 'heatmap';
    setReturnToTerritoryOnHeatmapExit(leavingHeatmap && returnToTerritory);
    if (section === 'heatmap' && activeSection !== 'heatmap') {
      setHeatmapAutoOpen(restrictedHeatmap);
      setHeatmapMetrics([]);
      setHeatmapMetricId('');
      setHeatmapData(null);
      setHeatmapDataError(null);
      setHeatmapUf(null);
      setHeatmapMunicipality(null);
      setHeatmapStateLabel(null);
      setHeatmapViewByMunicipality(false);
    }
    setActiveSection(section);
    if (section !== 'planejar-equipe') { setTeamRouteMapState(null); setTeamRouteMapSelection(null); setTeamRouteMapError(null); }
    if (section === 'planejar-equipe') setNavigatorMinimized(true);
    if (section === 'comparar') {
      setNavigatorMinimized(true);
      setTerritoryExpanded(true);
    }
    if (section === 'visitas') {
      setNavigatorMinimized(true);
      setVisitsPanelExpanded(true);
    }
    if (section === 'heatmap') {
      navigatorDrag.setPosition(NAVIGATOR_PANEL_DOCK);
      setNavigatorMinimized(true);
    }
    if (section === 'planejar') {
      if (activeSection !== 'planejar') setPlannerJourneyComplete(false);
      const viewportHeight = window.innerHeight;
      const compactNotebook = window.innerWidth <= 1600 && viewportHeight <= 900;
      const plannerHeightLimit = compactNotebook ? 468 : 520;
      const plannerHeight = Math.min(
        plannerHeightLimit,
        Math.max(320, viewportHeight - 96)
      );
      const responsivePlannerTop = Math.max(
        16,
        Math.min(150, Math.round((viewportHeight - plannerHeight) / 2))
      );
      navigatorDrag.setPosition(NAVIGATOR_PANEL_DOCK);
      plannerDrag.setPosition({
        x: NAVIGATOR_PANEL_DOCK.x,
        y: responsivePlannerTop,
      });
      setNavigatorMinimized(true);
    }
    if (section === 'distancia') {
      navigatorDrag.setPosition(NAVIGATOR_PANEL_DOCK);
      distanceDrag.setPosition({ x: 16, y: DISTANCE_PANEL_TOP });
      setNavigatorMinimized(true);
    }
    if (leavingHeatmap) {
      setHeatmapAutoOpen(false);
      setHeatmapMunicipality(null);
      setHeatmapMetricId('');
      setHeatmapData(null);
      setHeatmapDataError(null);
      setHeatmapUf(null);
      setHeatmapStateLabel(null);
      setHeatmapViewByMunicipality(false);
      setHeatmapStoresPanelExpanded(false);
    }
    if (section !== 'planejar') {
      setPlannerTerritory(null);
      setPlannerTerritoryRadiusKm(null);
      setPlannerAgencyFocus(null);
      setPlannerOriginAgency(null);
      setPlannerDestination(null);
      setPlannerSqlStores([]);
      setPlannerStoresLoading(false);
      setPlannerSelectedStoreIds([]);
      setPlannerVisibleStoreIds(null);
      setPlannerOpportunityFocus(null);
      setPlannerHoveredStoreId(null);
      setPlannerStoreClassifications({});
      setPlannerResultsPanelExpanded(false);
      setPlannerRouteReviewOpen(false);
    }
    if (section !== 'distancia') {
      setDistanceAnalysisRoute(null);
      setDistanceMapSelection(null);
    }
    if (leavingPlanner || (section !== 'visitas' && section !== 'planejar')) clearVisitState();
    if (leavingComparar) clearCompareState();
  };
  const handleSelectSectionRef = useRef(handleSelectSection);
  handleSelectSectionRef.current = handleSelectSection;

  const handleCompareActiveChange = (active: boolean) => {
    handleSelectSection(active ? 'comparar' : null);
  };

  const handleRouteChange = (route: VisitRoute | null, options?: { resultsPanelExpanded?: boolean; resetManualOrder?: boolean }) => {
    const currentRouteId = activeRouteIdRef.current;
    if (
      route &&
      !options?.resetManualOrder &&
      currentRouteId?.startsWith(`${route.id}-manual-order-`)
    ) {
      return;
    }
    const isNewRoute = Boolean(route && activeRouteIdRef.current !== route.id);
    if (route) {
      setRouteMapView(null);
      setSelectedMapRouteId(null);
      setSelectedMapStopKey(null);
      setIsolatedMapRouteId(null);
    }
    activeRouteIdRef.current = route?.id ?? null;
    // A notificação pode carregar o mesmo roteiro com os detalhes ainda fechados.
    if (route && (isNewRoute || !routeDetailsOpen)) {
      positionRouteDetails(options?.resultsPanelExpanded ?? plannerResultsPanelExpanded);
      setRouteDetailsOpen(true);
      setSelectedStopId(null);
      // O MapComponent já faz fitBounds ao receber a nova rota; evitar um
      // segundo movimento de câmera que competia com o sync das camadas.
    }
    setActiveRoute(route);
    if (!route) {
      setRouteDetailsOpen(false);
      setSelectedStopId(null);
      setVisitFocus(null);
    }
  };

  const handlePlannerStopsReorder = (stops: VisitStop[]) => {
    if (!activeRoute || activeSection !== 'planejar') return;

    const timeSlots = activeRoute.stops.map((stop) => stop.horario);
    const reorderedStops = stops.map((stop, index) => ({
      ...stop,
      ordem: index + 1,
      horario: timeSlots[index] ?? stop.horario,
    }));
    const reorderedRoute: VisitRoute = {
      ...activeRoute,
      id: manualRouteId(activeRoute.id, reorderedStops),
      stops: reorderedStops,
      routeGeometry: undefined,
      distanceMeters: undefined,
      saved: undefined,
    };

    activeRouteIdRef.current = reorderedRoute.id;
    setActiveRoute(reorderedRoute);
    setSelectedStopId((current) => reorderedStops.some((stop) => stop.id === current) ? current : null);

    const coordinates: [number, number][] = [
      ...(reorderedRoute.origin
        ? [[reorderedRoute.origin.lng, reorderedRoute.origin.lat] as [number, number]]
        : []),
      ...reorderedStops.map((stop) => [stop.lng, stop.lat] as [number, number]),
      ...(reorderedRoute.destination
        ? [[reorderedRoute.destination.lng, reorderedRoute.destination.lat] as [number, number]]
        : []),
    ];
    if (coordinates.length < 2) return;

    void fetchDrivingRoute(reorderedRoute.id, coordinates).then((drivingRoute) => {
      if (!drivingRoute) return;
      const minutesPerVisit = reorderedRoute.durationBreakdown?.minutesPerVisit ?? 40;
      const startMinutes = routeTimeToMinutes(getRouteStartTime(reorderedRoute));
      let elapsedMinutes = 0;
      const hasOrigin = Boolean(reorderedRoute.origin);
      const recalculatedStops = reorderedStops.map((stop, index) => {
        const legIndex = hasOrigin ? index : index - 1;
        if (legIndex >= 0) {
          elapsedMinutes += Math.ceil((drivingRoute.legDurationsSeconds[legIndex] ?? 0) / 60);
        }
        const horario = formatRouteTime(startMinutes + elapsedMinutes);
        elapsedMinutes += minutesPerVisit;
        return { ...stop, horario };
      });
      const travelMinutes = Math.ceil(drivingRoute.durationSeconds / 60);
      const visitMinutes = recalculatedStops.length * minutesPerVisit;

      setActiveRoute((current) => current?.id === reorderedRoute.id ? {
        ...current,
        distanceMeters: Math.round(drivingRoute.distanceMeters),
        routeGeometry: drivingRoute.geometry,
        stops: recalculatedStops,
        distanciaKm: Math.max(1, Math.round(drivingRoute.distanceMeters / 1000)),
        duracaoEstimada: formatRouteDuration(travelMinutes + visitMinutes),
        durationBreakdown: {
          travelMinutes,
          visitMinutes,
          minutesPerVisit,
          source: 'calculated',
        },
      } : current);
    });
  };

  const handleStopStep = (direction: -1 | 1) => {
    if (!activeRoute || !selectedStop) return;
    const next = activeRoute.stops.find((stop) => stop.ordem === selectedStop.ordem + direction);
    if (next) setSelectedStopId(next.id);
  };

  const openTreatment = (stop: VisitStop, initialStep = 0) => {
    if (!stop.currentVisitId) return;
    setActiveSection('visitas');
    setNavigatorMinimized(true);
    setRouteDetailsOpen(true);
    setSelectedStopId(stop.id);
    setTreatmentStopId(stop.id);
    setTreatmentInitialStep(initialStep);
    setVisitFocus({ tick: Date.now(), stopId: stop.id });
  };

  const handleVisitUpdated = (visit: VisitTreatment) => {
    const status = {
      PENDENTE: 'pendente',
      EM_ANDAMENTO: 'em_andamento',
      REALIZADA: 'concluida',
      NAO_REALIZADA: 'nao_realizada',
      REAGENDADA: 'reagendada',
      CANCELADA: 'cancelada',
    }[visit.status] as VisitStop['status'];
    setActiveRoute((current) => current ? {
      ...current,
      stops: current.stops.map((stop) => stop.id === Number(visit.stopId)
        ? {
            ...stop,
            status,
            visitStatus: visit.status,
            currentVisitId: visit.id,
            visitRowVersion: visit.rowVersion,
            productProgress: visit.productProgress,
          }
        : stop),
    } : current);
  };

  const clearTreatmentDeepLink = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('routeId');
    next.delete('visitId');
    next.delete('visitProductId');
    next.delete('drawer');
    next.delete('step');
    next.delete('focus');
    setSearchParams(next, { replace: true });
  };

  const closeTreatment = () => {
    setTreatmentStopId(null);
    clearTreatmentDeepLink();
  };

  const finishTreatment = () => {
    setTreatmentStopId(null);
    setSelectedStopId(null);
    setRouteDetailsOpen(true);
    setActiveSection('visitas');
    setNavigatorMinimized(true);
    clearTreatmentDeepLink();
  };

  useEffect(() => {
    if (!FEATURE_FLAGS.visits) return;
    const routeId = searchParams.get('routeId');
    const visitId = searchParams.get('visitId');
    const routePanelOnly = searchParams.get('routePanelOnly') === '1';
    const focus = searchParams.get('focus') ?? '';
    const signature = `${routeId ?? ''}:${visitId ?? ''}:${searchParams.get('step') ?? ''}:${routePanelOnly}:${focus}`;
    if (!routeId || deepLinkHandledRef.current === signature) return;
    deepLinkHandledRef.current = signature;
    setActiveSection('visitas');
    setNavigatorMinimized(true);
    if (routePanelOnly) {
      setRouteDetailsOpen(false);
      setSelectedStopId(null);
      setTreatmentStopId(null);
    }
    void fetchSavedRoute(routeId).then((route) => {
      activeRouteIdRef.current = route.id;
      setActiveRoute(route);
      if (routePanelOnly) return;
      setRouteDetailsOpen(true);
      const stop = visitId
        ? route.stops.find((item) => item.currentVisitId === visitId)
        : null;
      if (stop && searchParams.get('drawer') !== '0') {
        setSelectedStopId(stop.id);
        setTreatmentStopId(stop.id);
        setTreatmentInitialStep(Math.max(0, Math.min(2, Number(searchParams.get('step')) || 0)));
        setVisitFocus({ tick: Date.now(), stopId: stop.id });
      } else if (!visitId && route.stops.length > 0) {
        // Reabre o roteiro no mapa mesmo sem visita específica (Ver roteiro / Abrir no mapa).
        const first = route.stops
          .filter((item) => item.active !== false)
          .sort((a, b) => a.ordem - b.ordem)[0] ?? route.stops[0];
        if (first) {
          setSelectedStopId(first.id);
          setVisitFocus({ tick: Date.now(), stopId: first.id });
        }
      }
    }).catch(() => {
      deepLinkHandledRef.current = '';
    });
  }, [searchParams]);

  const handleNavigatorMinimize = () => {
    navigatorDrag.setPosition(NAVIGATOR_PANEL_DOCK);
    if (activeSection === 'distancia') distanceDrag.setPosition({ x: 16, y: DISTANCE_PANEL_TOP });
    setNavigatorMinimized(true);
  };

  const handleNavigatorRestore = () => {
    if (activeSection === 'distancia') distanceDrag.setPosition({ x: 316, y: DISTANCE_PANEL_TOP });
    if (activeSection === 'visitas') handleSelectSection(null);
    setNavigatorMinimized(false);
  };

  const tutorialRestoreRef = useRef<{
    activeSection: NavigatorSection | null;
    navigatorMinimized: boolean;
  } | null>(null);

  useEffect(() => {
    const onTutorialSession = (event: Event) => {
      const detail = (event as CustomEvent<TutorialSessionEventDetail>).detail;
      if (detail.state === 'started') {
        tutorialRestoreRef.current = { activeSection, navigatorMinimized };
        return;
      }
      const previous = tutorialRestoreRef.current;
      tutorialRestoreRef.current = null;
      if (!previous) return;
      handleSelectSectionRef.current(previous.activeSection);
      setNavigatorMinimized(previous.navigatorMinimized);
    };
    const onTutorialSection = (event: Event) => {
      const { section } = (event as CustomEvent<TutorialSectionEventDetail>).detail;
      handleSelectSectionRef.current(section);
      setNavigatorMinimized(section === 'visitas');
    };
    window.addEventListener(TUTORIAL_SESSION_EVENT, onTutorialSession);
    window.addEventListener(TUTORIAL_SECTION_EVENT, onTutorialSection);
    return () => {
      window.removeEventListener(TUTORIAL_SESSION_EVENT, onTutorialSession);
      window.removeEventListener(TUTORIAL_SECTION_EVENT, onTutorialSection);
    };
  }, [activeSection, navigatorMinimized]);

  const visitasRoteirosPanel = activeSection === 'visitas' ? (
    <VisitasRoteirosPanel
      onTeamNowChange={setTeamNowView}
      selectedTeamNowIds={selectedTeamNowIds}
      onTeamNowSelect={setSelectedTeamNowIds}
      onBack={() => {
        handleSelectSection(null);
        setNavigatorMinimized(false);
      }}
      onClose={() => handleSelectSection(null)}
      activeRoute={activeRoute}
      onRouteChange={handleRouteChange}
      routeMapView={routeMapView}
      onRouteMapViewChange={(view) => {
        setRouteMapView(view);
        setSelectedMapRouteId(null);
        setSelectedMapStopKey(null);
        setIsolatedMapRouteId(null);
        if (view) {
          handleRouteChange(null);
          setRouteDetailsOpen(false);
          setSelectedStopId(null);
          setVisitFocus(null);
        }
      }}
      onExpandedChange={setVisitsPanelExpanded}
    />
  ) : null;

  const treatmentRoutePanel = treatmentOpen && activeRoute && routeDetailsOpen ? (
    <RouteDetailsPanel
      route={activeRoute}
      selectedStopId={treatmentStopId}
      onStopSelect={(stopId) => {
        const stop = activeRoute.stops.find((item) => item.id === stopId);
        if (stop) setVisitFocus({ tick: Date.now(), stopId: stop.id });
      }}
      onClose={() => setRouteDetailsOpen(false)}
      shellStyle={{
        position: 'absolute',
        right: 16,
        top: 16,
        zIndex: 40,
        maxHeight: 'calc(100vh - 113px)',
      }}
    />
  ) : null;

  const navigatorOverlays = (
    <>
      {treatmentOpen ? treatmentRoutePanel : activeSection === 'visitas' || activeSection === 'comparar' || activeSection === 'pade-equipe' || activeSection === 'planejar-equipe' || activeSection === 'heatmap' ? null : navigatorMinimized ? (
        <NavigatorPanel
          minimized
          onMinimize={handleNavigatorMinimize}
          onRestore={handleNavigatorRestore}
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
        />
      ) : (
        <>
          <NavigatorPanel
            minimized={false}
            onMinimize={handleNavigatorMinimize}
            onRestore={handleNavigatorRestore}
            activeSection={activeSection}
            onSelectSection={handleSelectSection}
            shellStyle={navigatorDrag.shellStyle}
            headerDragProps={navigatorDrag.headerDragProps}
          />
        </>
      )}

      {/* Visitas substitui o painel Navegar e reutiliza sua posição enquanto o menu fica recolhido. */}
      {!treatmentOpen && visitasRoteirosPanel}
      {!treatmentOpen && activeSection === 'pade-equipe' && user && canOpenPadePanel(user) && (
        <PadeTeamPanel user={user} selection={padeSelection} onSelectionChange={setPadeSelection} initialPath={padeInitialPath}
          onExpressinhoReport={setExpressinhoReport}
          onClose={() => handleSelectSection(null)} onExpandedChange={setPadeExpanded}
          mapState={padePortfolioState} onMapChange={handlePadeMapChange} mapError={padeMapError}
          storesRequested={padeStoresRequested}
          onTerritoryMapChange={handlePadeTerritoryMapChange} territoryState={padeTerritoryState} territoryFocus={padeTerritoryFocus}
          territoryShared={padeTerritoryShared} onTerritorySelect={handlePadeTerritorySelect} territoryMapError={padeTerritoryError} />
      )}
      {!treatmentOpen && activeSection === 'comparar' && canViewTerritories(user) && (
        <CompararAreasPanel
          onBack={() => { handleSelectSection(null); setNavigatorMinimized(false); }}
          onClose={() => handleSelectSection(null)}
          onMapChange={handleTerritoryMapChange}
          focus={territoryFocus}
          onSelect={handleTerritorySelect}
          onExpandedChange={setTerritoryExpanded}
          shared={territoryShared}
          mapError={territoryMapError}
        />
      )}

      {/* O planejador é irmão do painel Navegar: minimizar o menu não desmonta o roteiro. */}
      {!treatmentOpen && activeSection === 'planejar-equipe' && canPlanTeamRoutes(user) && (
        <TeamRoutePlannerPanel key={user.funcional} onClose={() => handleSelectSection(null)} onViewRoutes={() => handleSelectSection('visitas')}
          onMapChange={setTeamRouteMapState} mapSelection={teamRouteMapSelection} mapError={teamRouteMapError} />
      )}
      {!treatmentOpen && activeSection === 'planejar' && (
        <RoutePlannerPanel
          journeyComplete={plannerJourneyComplete}
          onJourneyCompleteChange={complete => {
            setPlannerJourneyComplete(complete);
            if (complete) setPlannerGenerationTick(tick => tick + 1);
          }}
          onPlanTeam={canPlanTeamRoutes(user) ? () => handleSelectSection('planejar-equipe') : undefined}
          onBack={() => {
            handleSelectSection(null);
            navigatorDrag.setPosition(NAVIGATOR_PANEL_DOCK);
            setNavigatorMinimized(false);
          }}
          onClose={() => handleSelectSection(null)}
          onRouteChange={handleRouteChange}
          onAgencyFocus={handlePlannerOriginAgencyFocus}
          onOriginStoreFocus={handlePlannerOriginStoreFocus}
          onOriginLocationFocus={handlePlannerOriginLocationFocus}
          onOriginClear={clearPlannerOrigin}
          onDestinationAgencyFocus={handlePlannerDestinationAgencyFocus}
          onDestinationLocationFocus={handlePlannerDestinationLocationFocus}
          onDestinationClear={clearPlannerDestination}
          onTerritoryRadiusChange={handlePlannerTerritoryRadiusChange}
          onOpportunitySelectionChange={setPlannerSelectedStoreIds}
          onOpportunityVisibilityChange={setPlannerVisibleStoreIds}
          onOpportunityFocus={handlePlannerOpportunityFocus}
          onOpportunityHover={setPlannerHoveredStoreId}
          onOpportunityClassificationsChange={setPlannerStoreClassifications}
          onResultsPanelExpandedChange={setPlannerResultsPanelExpanded}
          routeReviewOpen={plannerRouteReviewOpen}
          onRouteReviewOpenChange={setPlannerRouteReviewOpen}
          plannerStores={plannerSqlStores}
          plannerStoresLoading={plannerStoresLoading}
          territory={plannerTerritory}
          shellStyle={plannerDrag.shellStyle}
          headerDragProps={plannerDrag.headerDragProps}
        />
      )}

      {!treatmentOpen && activeSection === 'heatmap' && (
        <ProductionHeatmapPanel
          metrics={heatmapMetrics}
          periods={heatmapPeriods}
          selectedMetricId={heatmapMetricId}
          selectedPeriod={heatmapPeriod}
          contextUf={heatmapUf}
          contextLabel={heatmapMunicipalityLabel ?? heatmapMunicipality?.name ?? heatmapStateLabel ?? heatmapUf ?? 'Brasil'}
          backLabel={heatmapMunicipality ? 'Voltar ao estado' : heatmapUf ? 'Voltar à visão nacional' : 'Voltar ao menu Navegar'}
          optionsLoading={heatmapOptionsLoading}
          dataLoading={heatmapDataLoading}
          error={heatmapOptionsError ?? heatmapDataError}
          viewByMunicipality={heatmapViewByMunicipality}
          onToggleViewByMunicipality={() => setHeatmapViewByMunicipality((value) => !value)}
          onOpenMunicipalities={() => {
            setHeatmapMunicipality(null);
            setHeatmapMunicipalitiesRequest((request) => request + 1);
          }}
          onMetricChange={setHeatmapMetricId}
          onPeriodChange={setHeatmapPeriod}
          onBack={() => {
            if (heatmapMunicipality) {
              setHeatmapMunicipality(null);
              return;
            }
            if (!heatmapUf) {
              handleSelectSection(null);
              return;
            }
            setHeatmapUf(null);
            setHeatmapStateLabel(null);
            setHeatmapViewByMunicipality(false);
          }}
          onRetry={() => {
            setHeatmapRetryTick((tick) => tick + 1);
          }}
          onClose={() => handleSelectSection(null, true)}
          sidePanelExpanded={heatmapStoresPanelExpanded}
        />
      )}

      {!treatmentOpen && activeSection === 'distancia' && (
        <DistanceAnalysisPanel
          onBack={() => {
            handleSelectSection(null);
            navigatorDrag.setPosition(NAVIGATOR_PANEL_DOCK);
            setNavigatorMinimized(false);
          }}
          onClose={() => handleSelectSection(null)}
          onRouteChange={setDistanceAnalysisRoute}
          mapSelection={distanceMapSelection}
          shellStyle={distanceDrag.shellStyle}
          headerDragProps={distanceDrag.headerDragProps}
        />
      )}

      {!treatmentOpen && activeRoute && routeDetailsOpen && (
        <RouteDetailsPanel
          route={activeRoute}
          selectedStopId={selectedStopId}
          onStopSelect={openStopDetails}
          onStopsReorder={activeSection === 'planejar'
            ? handlePlannerStopsReorder
            : undefined}
          onRouteSaved={(savedRoute) => {
            if (activeSection === 'planejar') {
              handleSelectSection(null);
              return;
            }
            activeRouteIdRef.current = savedRoute.id;
            setActiveRoute(savedRoute);
            setSelectedStopId(null);
          }}
          onTreatStop={FEATURE_FLAGS.visits ? (stop) => openTreatment(stop) : undefined}
          onBack={activeSection === 'planejar'
            ? () => {
                setPlannerRouteReviewOpen(false);
                handleRouteChange(null, { resultsPanelExpanded: true });
              }
            : undefined}
          onClose={activeSection === 'planejar'
            ? () => handleSelectSection(null)
            : () => handleRouteChange(null)}
          shellStyle={{ ...routeDetailsDrag.shellStyle, zIndex: 40 }}
          headerDragProps={routeDetailsDrag.headerDragProps}
        />
      )}

      {!treatmentOpen && activeRoute && selectedStop && (
        <VisitStopDetailCard
          route={activeRoute}
          stop={selectedStop}
          onClose={() => setSelectedStopId(null)}
          onOpenOnMap={() => setVisitFocus({ tick: Date.now(), stopId: selectedStop.id })}
          onPrev={() => handleStopStep(-1)}
          onNext={() => handleStopStep(1)}
          onTreat={FEATURE_FLAGS.visits && selectedStop.currentVisitId
            ? () => openTreatment(selectedStop)
            : undefined}
          shellStyle={{ ...stopDetailDrag.shellStyle, zIndex: 40 }}
          headerDragProps={stopDetailDrag.headerDragProps}
        />
      )}

      {FEATURE_FLAGS.visits && activeRoute && treatmentStop?.currentVisitId && (
        <VisitTreatmentDrawer
          key={`${treatmentStop.currentVisitId}:${treatmentInitialStep}`}
          route={activeRoute}
          stop={treatmentStop}
          visitId={treatmentStop.currentVisitId}
          initialStep={treatmentInitialStep}
          onClose={closeTreatment}
          onVisitUpdated={handleVisitUpdated}
          onFinished={finishTreatment}
        />
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-background">
      {user && <WelcomeDialog key={`${user.funcional}:${user.role}`} user={user} />}
      <header className="border-b bg-map-surface" data-tutorial="app-header">
        <div className="w-full px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex shrink-0 items-center gap-3" data-tutorial="app-identity">
              <div className="rounded-lg bg-map-primary/10 p-2">
                <MapIcon className="h-6 w-6 text-map-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold">Mapa Comercial</h1>
                <p className="text-sm text-muted-foreground">
                  Gestão 360° - Igor Alencar
                </p>
              </div>
            </div>
            <div
              id="route-planner-header-summary"
              className="ml-auto hidden min-w-0 items-center justify-end md:flex"
              aria-live="polite"
            />
            {user && (
              <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-3">
                <Link to="/equipe" aria-label="Abrir gestão de equipe" title="Gestão de equipe" className="flex items-center gap-2 rounded-xl border bg-background px-2 py-2 transition hover:border-[#CC092F]/30 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CC092F]/30 sm:px-3 sm:py-1.5">
                  <UserRound className="h-4 w-4 text-map-primary" />
                  <div className="hidden max-w-[190px] leading-tight sm:block">
                    <p className="truncate text-xs font-semibold">{user.nome}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {ROLE_LABEL[user.role]}
                    </p>
                  </div>
                </Link>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setStoreStatusBadgesVisible((visible) => !visible)}
                      className={cn(
                        'relative text-slate-500',
                        storeStatusBadgesVisible && 'bg-slate-100 text-slate-700'
                      )}
                      aria-label={
                        storeStatusBadgesVisible
                          ? 'Ocultar identificação de lojas encerradas e bloqueadas'
                          : 'Mostrar identificação de lojas encerradas e bloqueadas'
                      }
                      aria-pressed={storeStatusBadgesVisible}
                    >
                      {storeStatusBadgesVisible ? (
                        <Eye className="h-4 w-4" aria-hidden />
                      ) : (
                        <EyeOff className="h-4 w-4" aria-hidden />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {storeStatusBadgesVisible
                      ? 'Ocultar identificação de lojas encerradas e bloqueadas'
                      : 'Mostrar identificação de lojas encerradas e bloqueadas'}
                  </TooltipContent>
                </Tooltip>
                {FEATURE_FLAGS.notifications && <NotificationBell />}
                <TutorialCenterButton />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" onClick={() => void logout()} aria-label="Sair">
                      <LogOut className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Sair da conta</TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>
        </div>
      </header>

      <main
        data-map-workspace
        data-tutorial="map-main-area"
        className="relative isolate h-[calc(100vh-81px)] overflow-hidden bg-slate-100"
      >
        <MapComponent
          teamNowView={activeSection === 'visitas' ? teamNowView : null}
          selectedTeamNowIds={selectedTeamNowIds}
          onTeamNowSelect={setSelectedTeamNowIds}
          mapMarkers={mapMarkers}
          storeStatusBadgesVisible={storeStatusBadgesVisible}
          onStoreStatusBadgesVisibilityChange={setStoreStatusBadgesVisible}
          hierarchyFilter={buildSqlHierarchyFilterFromUi(filters)}
          fitInitialAgencyScope={!user?.isAdmin}
          initialTerritoryRole={user?.role}
          productionHeatmapActive={activeSection === 'heatmap'}
          productionHeatmapScope={heatmapScope}
          returnToTerritoryOnHeatmapExit={returnToTerritoryOnHeatmapExit}
          productionHeatmapRows={heatmapRows}
          productionHeatmapScale={heatmapScale}
          productionHeatmapMetric={
            heatmapData?.metric ?? (heatmapAutoOpen ? null : heatmapMetrics.find((metric) => metric.id === heatmapMetricId)) ?? null
          }
          productionHeatmapPeriod={heatmapPeriod}
          productionHeatmapUf={heatmapUf}
          productionHeatmapMunicipalityCode={heatmapMunicipality?.code ?? null}
          productionHeatmapSummary={heatmapSummary}
          productionHeatmapLevel={heatmapByMunicipality ? 'municipio' : 'estado'}
          productionHeatmapStateRows={heatmapStateRows}
          onProductionHeatmapStateChange={(uf, label) => {
            setHeatmapAutoOpen(false);
            setHeatmapMunicipality(null);
            setHeatmapUf(uf);
            setHeatmapStateLabel(label);
          }}
          onProductionHeatmapRequest={(scope) => {
            handleSelectSection('heatmap');
            if (scope) {
              setHeatmapAutoOpen(false);
              setHeatmapUf(scope.uf);
              setHeatmapStateLabel(scope.label);
              setHeatmapMunicipality(scope.municipalityCode ? {
                code: scope.municipalityCode, name: scope.municipalityName ?? scope.municipalityCode,
              } : null);
            }
          }}
          onProductionStoresPanelExpandedChange={setHeatmapStoresPanelExpanded}
          onProductionMunicipalityLabelChange={setHeatmapMunicipalityLabel}
          productionMunicipalitiesRequest={heatmapMunicipalitiesRequest}
          visitRoute={activeRoute ?? distanceAnalysisRoute ?? plannerPreviewRoute}
          selectedVisitStopId={selectedStopId}
          onVisitStopSelect={openStopDetails}
          visitRouteMapItems={isolatedMapRouteId
            ? routeMapView?.items.filter(({ route }) => route.id === isolatedMapRouteId)
            : routeMapView?.items}
          selectedVisitRouteId={selectedMapRouteId}
          selectedVisitRouteStopKey={selectedMapStopKey}
          onVisitRouteMapFeatureSelect={(feature) => {
            setSelectedMapRouteId(feature.routeId);
            setSelectedMapStopKey(feature.kind === 'stop' ? feature.stopKey : null);
          }}
          visitRouteMapFitTick={routeMapFitTick}
          visitFocus={visitFocus}
          plannerMode={activeSection === 'planejar'}
          plannerGenerationTick={plannerGenerationTick}
          onPlannerTerritorySelect={setPlannerTerritory}
          plannerAgencyFocus={plannerAgencyFocus}
          plannerRouteAgencies={plannerRouteAgencies}
          plannerTerritoryFocus={plannerTerritoryFocus}
          plannerSelectedStoreIds={plannerSelectedStoreIds}
          plannerVisibleStoreIds={plannerVisibleStoreIds}
          plannerOpportunityFocus={plannerOpportunityFocus}
          plannerHoveredStoreId={plannerHoveredStoreId}
          plannerStoreClassifications={plannerStoreClassifications}
          plannerResultsPanelExpanded={plannerResultsPanelExpanded}
          treatmentPanelOpen={treatmentOpen}
          leftManagementPanelExpanded={(activeSection === 'visitas' && visitsPanelExpanded) || (activeSection === 'comparar' && territoryExpanded) || (activeSection === 'pade-equipe' && padeExpanded) || (activeSection === 'planejar-equipe' && teamRouteMapState !== null && !teamRouteMapState.collapsed)}
          teamRouteMapState={activeSection === 'planejar-equipe' ? teamRouteMapState : null}
          onTeamRouteMapSelect={setTeamRouteMapSelection}
          onTeamRouteMapError={setTeamRouteMapError}
          padePortfolioState={activeSection === 'pade-equipe' ? padePortfolioState : null}
          onShowPadeStores={activeSection === 'pade-equipe' && user?.role === 'supervisor' && padeStoreMetric(padeSelection.indicator)
            ? () => setPadeStoresRequested(true) : undefined}
          onPadePlaceSelect={handlePadePlaceSelect}
          onPadeMapError={setPadeMapError}
          territoryState={activeSection === 'comparar' ? territoryState : activeSection === 'pade-equipe' ? padeTerritoryState : null}
          territoryFocus={activeSection === 'pade-equipe' ? padeTerritoryFocus : territoryFocus}
          onTerritorySelect={activeSection === 'pade-equipe' ? handlePadeTerritorySelect : handleTerritorySelect}
          onTerritorySharedSelect={activeSection === 'pade-equipe' ? setPadeTerritoryShared : setTerritoryShared}
          onTerritoryMapError={activeSection === 'pade-equipe' ? setPadeTerritoryError : setTerritoryMapError}
          territoryPanelActive={activeSection === 'comparar' || (activeSection === 'pade-equipe' && padeTerritoryState !== null)}
          onPlannerStoresChange={setPlannerSqlStores}
          onPlannerStoresLoadingChange={setPlannerStoresLoading}
          distanceAnalysisMode={activeSection === 'distancia'}
          onDistanceAnalysisPointSelect={(point: DistanceAnalysisMapPoint) => {
            setDistanceMapSelection({ tick: Date.now(), point });
          }}
          compareSupervisionAreas={false}
          onCompareSupervisionAreasChange={handleCompareActiveChange}
          navigatorOverlays={navigatorOverlays}
        />
        {activeSection === 'visitas' && teamNowView && <div className={cn(
          'pointer-events-none absolute bottom-4 z-20 max-w-[220px] rounded-xl border bg-white/95 px-3 py-2 text-[11px] shadow transition-[left] duration-300',
          visitsPanelExpanded ? 'hidden md:block md:left-[426px]' : 'left-4',
          teamNowView.stale ? 'border-amber-300 text-amber-900' : 'border-blue-100 text-blue-900'
        )}>
          <strong className="block">Localização prevista pela agenda</strong>
          <span>{teamNowView.stale ? 'Dados desatualizados · ' : ''}{teamNowView.generatedAt ? `Atualizado às ${formatTeamNowUpdatedAt(teamNowView.generatedAt)}` : 'Carregando equipe…'}</span>
        </div>}
        {activeSection === null && canViewPadePerformance(user) && <ProgramsHud user={user} selection={padeSelection}
          onSelectionChange={setPadeSelection} onOpenPanel={(selection, path = []) => {
            setPadeSelection(selection); setPadeInitialPath(path); handleSelectSection('pade-equipe');
          }} />}
        {activeSection === 'visitas' && routeMapView && routeMapView.items.length > 0 && (
          <div
            className={cn(
              'absolute bottom-4 z-20 transition-[left] duration-300',
              visitsPanelExpanded ? 'left-4 md:left-[426px]' : 'left-4'
            )}
          >
            <MultiRouteMapLegend
              view={routeMapView}
              selectedRouteId={selectedMapRouteId}
              isolatedRouteId={isolatedMapRouteId}
              onSelectRoute={(routeId) => {
                setSelectedMapRouteId(routeId);
                setSelectedMapStopKey(null);
              }}
              onIsolateRoute={(routeId) => {
                setIsolatedMapRouteId(routeId);
                setSelectedMapRouteId(routeId);
                setSelectedMapStopKey(null);
                setRouteMapFitTick((tick) => tick + 1);
              }}
              onShowAll={() => {
                setIsolatedMapRouteId(null);
                setSelectedMapRouteId(null);
                setSelectedMapStopKey(null);
                setRouteMapFitTick((tick) => tick + 1);
              }}
              onFitRoutes={() => setRouteMapFitTick((tick) => tick + 1)}
              onClear={() => {
                setRouteMapView(null);
                setSelectedMapRouteId(null);
                setSelectedMapStopKey(null);
                setIsolatedMapRouteId(null);
              }}
            />
          </div>
        )}
        {activeSection !== 'comparar' && activeSection !== 'heatmap' &&
          !(activeSection === 'planejar' && plannerJourneyComplete) && <MiniPet performance={activeSection === 'pade-equipe' && !treatmentOpen && user?.role === 'supervisor'
          && !user.isAdmin && expressinhoReport?.owner === user.funcional && expressinhoReport.indicator === padeSelection.indicator
          && expressinhoReport.view === padeSelection.view && (!padeSelection.period || expressinhoReport.period === padeSelection.period)
          ? expressinhoReport : null} />}
      </main>
    </div>
  );
};

export default Index;
