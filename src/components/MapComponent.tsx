import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AgencyLayersControl from '@/components/AgencyLayersControl';
import MapLayerMenu, { MapLayerMenuGroup, MapLayerOption } from '@/components/MapLayerMenu';
import StoreLayerMenu from '@/components/StoreLayerMenu';
import { isActivePortfolioStore, storeMapDate } from '@/lib/storeMapVisibility';
import { useInssMap, INSS_LAYERS } from '@/hooks/useInssMap';
import { PARTNER_LAYER, usePartnerMap } from '@/hooks/usePartnerMap';
import { PartnerInfoCard, PartnerLayersControl } from '@/components/PartnerMapControls';
import { filterInssSearchOptions, type InssSearchOption } from '@/lib/inssSearch';
import { createPortal } from 'react-dom';
import { useTeamNowMap, TEAM_NOW_LAYERS } from '@/hooks/useTeamNowMap';
import type { TeamNowMapView } from '@/lib/teamNow';
import { MANAGER_MARKER_RADIUS } from '@/lib/managerMarkerStyle';
import { buildAgencyCirclePaint } from '@/lib/agencyMarkerStyle';
import { hslToHex } from '@/lib/markerColors';
import mapboxgl, { type FilterSpecification } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import {
  Box,
  Building2,
  LayoutGrid,
  Layers,
  Landmark,
  MapPinOff,
  MousePointer2,
  Search,
  ChevronLeft,
  Store,
  Users,
  X,
} from 'lucide-react';
import ExpressoStatePanel from '@/components/ExpressoStatePanel';
import { useRegionPopulation } from '@/hooks/useRegionPopulation';
import ProductionHeatmapStoresPanel, {
  type ProductionMunicipalityDetail,
} from '@/components/navigator/ProductionHeatmapStoresPanel';
import MapOverlayMarkerInfoPanel from '@/components/MapOverlayMarkerInfoPanel';
import AgencyRadiusTool from '@/components/AgencyRadiusTool';
import { radiusFeatureCollection } from '@/lib/geographicRadius';
import {
  agencyMapPopupHoverOptions,
  buildAgencyPopupHtml,
  readAgencyPopupInfoFromProperties,
  type AgencyPopupInfo,
} from '@/components/AgencyInfoPopup';
import {
  buildStorePopupHtml,
  readStorePopupInfoFromProperties,
  type StorePopupInfo,
} from '@/components/StoreInfoPopup';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { buildOutsideBrazilMaskFeature } from '@/lib/brazilOutsideMask';
import { BRAZIL_CUTOUT_SOURCE_OPTIONS } from '@/lib/mapGeometry';
import { attachMapDiagnostics, markMapVisible, sanitizeMapDiagnostic } from '@/lib/mapDiagnostics';
import { setMarkerSourceData } from '@/lib/mapMarkerSources';
import { addMapSource, setMapSourceData } from '@/lib/mapSourceData';
import { attachMapPointerGestureGuard } from '@/lib/mapPointerGestures';
import { cn } from '@/lib/utils';
import { MAPBOX_CONFIG } from '@/lib/mapbox-config';
import {
  ensureMapboxRuntime,
  resolveMapStyleForInit,
  runWhenMapStyleReady,
} from '@/lib/mapboxRuntime';
import {
  animateToFlatView,
  animateToPointFocus,
  captureMapCamera,
  restoreMapCamera,
  resetToTopDownView,
  fitMapToBrazilOverview,
  applyMapScrollZoomSettings,
  enableMapInteractions,
  getPointCoordinates,
  setMapBoxZoomEnabled,
  type SavedMapCamera,
} from '@/lib/mapCameraFocus';
import {
  buildExpressoRegionMetrics,
  type ExpressoRegionMetrics,
} from '@/lib/expressoRegionMock';
import {
  resolveSqlHierarchyFromUiMarkerId,
  type MarcadorMapa,
  type SqlHierarchyFilter,
} from '@/data/commercialStructureMock';
import {
  filterRegionMapPoints,
  COMMERCIAL_TEAM_LEVEL_LABEL,
  COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL,
  regionPointsToFeatureCollection,
  type CommercialTeamLevel,
} from '@/data/regionMapPointsMock';
import {
  mergeProductionHeatmapIntoFeatureCollection,
  productionQuantileClass,
  buildProductionQuantileScale,
  buildProductionHeatmapFillColorExpression,
  productionHeatmapColorForClass,
  municipalityCodeFromProperties,
  type ProductionNavigationScope,
  type ProductionQuantileScale,
} from '@/lib/municipalityChoropleth';
import {
  fetchAgencyPoints,
  fetchCommercialSeatPoints,
  fetchRouteStorePoints,
  fetchStorePoints,
  type BboxQuery,
  type ProductionHeatmapMetric,
  type ProductionHeatmapRow,
  type SqlMapPoint,
} from '@/lib/mapDataApi';
import { fetchExpressoStateMetrics } from '@/lib/expressoApi';
import { isStoreOpenForRoute } from '@/lib/routeStoreEligibility';
import { loadSupervisionAreas } from '@/lib/supervisionAreas';
import { territoryOpacity, territoryOutlineWidth } from '@/lib/territoryMapStyle';
import {
  getVisitRouteBounds,
  getVisitRoutesBounds,
  removeVisitRouteFromMap,
  syncVisitRouteOnMap,
  syncVisitRoutesOnMap,
  type VisitRouteMapFeatureClick,
  type VisitRouteMapItem,
} from '@/lib/visitRouteMapLayer';

import { fetchDrivingGeometry } from '@/lib/mapboxDirections';
import {
  fetchGerenciasArea,
  fetchCoordenacoes,
  type CommercialStructureItem,
} from '@/lib/commercialStructureApi';
import {
  addPlannerPriorityBadgeLayers,
  buildPlannerPriorityBadgeFeatureCollection,
  PLANNER_PRIORITY_BADGE_LAYER_IDS,
  PLANNER_PRIORITY_BADGE_SOURCE_ID,
  syncPlannerPriorityBadges,
  type PlannerPriorityBand,
} from '@/lib/plannerPriorityBadges';
import {
  AGENCY_MARKER_BADGE_ICON_SIZE,
  AGENCY_MARKER_BADGE_ICON_SIZE_HIGHLIGHT,
  AGENCY_MARKER_BADGE_IMAGE_ID,
  loadAgencyMarkerBadgeImage,
} from '@/lib/agencyMarkerBadge';
import {
  loadStoreBlockedBadgeImage,
  loadStoreClosureBadgeImage,
  STORE_BLOCKED_BADGE_FILTER,
  STORE_BLOCKED_BADGE_IMAGE_ID,
  STORE_CLOSURE_BADGE_FILTER,
  STORE_CLOSURE_BADGE_ICON_SIZE,
  STORE_CLOSURE_BADGE_IMAGE_ID,
} from '@/lib/storeClosureBadge';
import {
  clearPlannerMapArtifacts,
  PLANNER_TRANSIENT_SOURCE_IDS,
} from '@/lib/plannerMapArtifacts';
import RouteLegend from '@/components/navigator/RouteLegend';
import ProductionStoreStatusRail from '@/components/navigator/ProductionStoreStatusRail';
import { useProductionStoreMarkers } from '@/hooks/useProductionStoreMarkers';
import { productionStoresToMapPoints, productionStoreClassifications, productionMarkerCounts } from '@/lib/productionStoreMarkers';
import { StoreTutorialHud } from '@/tutorials/StoreTutorialHud';
import {
  TUTORIAL_MAP_DEMO_EVENT,
  reportTutorialAction,
  requestTutorialNav,
  type TutorialMapDemoEventDetail,
} from '@/tutorials/tutorialEvents';
import type { TutorialMapDemo } from '@/tutorials/tutorialTypes';
import {
  ProductionHeatmapThermometer,
  ProductionHeatmapTotalsCard,
  type ProductionHeatmapPanelSummary,
} from '@/components/navigator/ProductionHeatmapPanel';
import { isCompareScopeHierarchy } from '@/lib/compareAreasScope';
import { useTerritoryMap } from '@/hooks/useTerritoryMap';
import { useTerritoryOverlayPoints } from '@/hooks/useTerritoryOverlayPoints';
import TerritoryRegionLegend from '@/components/TerritoryRegionLegend';
import SupervisionOutlineButton from '@/components/SupervisionOutlineButton';
import { usePadePortfolioMap } from '@/hooks/usePadePortfolioMap';
import { useTeamRouteMap } from '@/hooks/useTeamRouteMap';
import { teamRouteMapStores, type TeamRouteMapSelection, type TeamRouteMapState } from '@/lib/teamRouteMap';
import { PLANNER_MARKER_COLORS, PLANNER_SELECTED_STORE_PAINT } from '@/lib/plannerMarkerStyle';
import { PLANNER_ROUTE_CORRIDOR_KM, plannerCorridorBbox, distanceToPlannerRouteKm, distanceToPlannerSegmentKm } from '@/lib/plannerRouteScope';
import { opportunityPriorityBand } from '@/lib/routeOpportunityScore';
import { usePadePortfolioPoints } from '@/hooks/usePadePortfolioPoints';
import type { PadePlaceSelection, PadePortfolioMapState } from '@/lib/padeTeam';
import { formatPortfolioAccounts, formatPortfolioPeriod, portfolioBadgeClassifications, portfolioStatusLabel } from '@/lib/padePortfolioProduction';
import type { TerritoryMapState, TerritoryFocus, SharedTerritory } from '@/lib/territoryApi';
import {
  fetchSupervisoesForCompareScope,
  mergeCompareSupervisionList,
  writeCompareSupervisionsToMap,
} from '@/lib/compareSupervisionsGeoJson';
import type { VisitRoute } from '@/data/visitRoutes';
import { relationshipAgency, type DistanceAnalysisMapPoint } from '@/lib/distanceAnalysis';
import { useMarkerRoute } from '@/hooks/useMarkerRoute';

/** Limite nacional dissolvido da malha municipal do IBGE (arquivo local). */
const EMPTY_VISIT_ROUTE_MAP_ITEMS: VisitRouteMapItem[] = [];
const BRAZIL_BOUNDARY_GEOJSON = '/geo/brasil-limite-ibge.geojson';
const BRAZIL_BOUNDARY_OVERVIEW_GEOJSON = '/geo/brasil-limite-ibge-overview.geojson';
const BRAZIL_MASK_FALLBACK_GEOJSON = '/geo/brasil-limite-ibge-fallback.geojson';
const BRAZIL_BOUNDARY_DETAIL_MIN_ZOOM = 6;
const BRAZIL_STATES_GEOJSON =
  'https://raw.githubusercontent.com/codeforamerica/click_that_hood/master/public/data/brazil-states.geojson';
const GEODATA_BR_BASE =
  'https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson';
const UF_TO_IBGE_CODE: Record<string, string> = {
  AC: '12',
  AL: '27',
  AP: '16',
  AM: '13',
  BA: '29',
  CE: '23',
  DF: '53',
  ES: '32',
  GO: '52',
  MA: '21',
  MT: '51',
  MS: '50',
  MG: '31',
  PA: '15',
  PB: '25',
  PR: '41',
  PE: '26',
  PI: '22',
  RJ: '33',
  RN: '24',
  RS: '43',
  RO: '11',
  RR: '14',
  SC: '42',
  SP: '35',
  SE: '28',
  TO: '17',
};

type Bounds = [[number, number], [number, number]];
type BrazilBoundaryDetail = 'overview' | 'integral';

const cachedBrazilBoundaryFeatures: Partial<Record<BrazilBoundaryDetail, GeoJSON.Feature>> = {};
const loadingBrazilBoundaryFeatures: Partial<
  Record<BrazilBoundaryDetail, Promise<GeoJSON.Feature>>
> = {};
const brazilBoundaryDetailByMap = new WeakMap<mapboxgl.Map, BrazilBoundaryDetail>();
let cachedBrazilMaskFallbackFeature: GeoJSON.Feature | null = null;
let loadingBrazilMaskFallbackFeature: Promise<GeoJSON.Feature> | null = null;

function brazilBoundaryDetailForZoom(zoom: number): BrazilBoundaryDetail {
  return zoom >= BRAZIL_BOUNDARY_DETAIL_MIN_ZOOM ? 'integral' : 'overview';
}

/** Carrega a visão geral na abertura e a malha integral somente em zoom costeiro. */
async function loadBrazilBoundaryFeature(
  detail: BrazilBoundaryDetail
): Promise<GeoJSON.Feature> {
  const cached = cachedBrazilBoundaryFeatures[detail];
  if (cached) return cached;

  const pending = loadingBrazilBoundaryFeatures[detail];
  if (pending) return pending;

  const url =
    detail === 'integral' ? BRAZIL_BOUNDARY_GEOJSON : BRAZIL_BOUNDARY_OVERVIEW_GEOJSON;
  const request = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`GeoJSON Brasil (${detail}): ${res.status}`);
    const fc = (await res.json()) as GeoJSON.FeatureCollection;
    const br =
      fc.features.find((f) => String(f.properties?.codarea ?? '').toUpperCase() === 'BR') ??
      fc.features[0];
    if (!br?.geometry) throw new Error('Brasil não encontrado no GeoJSON');
    cachedBrazilBoundaryFeatures[detail] = br;
    return br;
  })();

  loadingBrazilBoundaryFeatures[detail] = request;
  try {
    return await request;
  } finally {
    delete loadingBrazilBoundaryFeatures[detail];
  }
}

/** Geometria expandida usada apenas atrás da máscara exata para cobrir tiles em trânsito. */
async function loadBrazilMaskFallbackFeature(): Promise<GeoJSON.Feature> {
  if (cachedBrazilMaskFallbackFeature) return cachedBrazilMaskFallbackFeature;
  if (loadingBrazilMaskFallbackFeature) return loadingBrazilMaskFallbackFeature;

  loadingBrazilMaskFallbackFeature = (async () => {
    const res = await fetch(BRAZIL_MASK_FALLBACK_GEOJSON);
    if (!res.ok) throw new Error(`GeoJSON Brasil (máscara fixa): ${res.status}`);
    const fc = (await res.json()) as GeoJSON.FeatureCollection;
    const br = fc.features[0];
    if (!br?.geometry) throw new Error('Buffer de segurança do Brasil não encontrado');
    cachedBrazilMaskFallbackFeature = br;
    return br;
  })();

  try {
    return await loadingBrazilMaskFallbackFeature;
  } finally {
    loadingBrazilMaskFallbackFeature = null;
  }
}

function brazilBoundaryFeatureCollection(
  brazil: GeoJSON.Feature
): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [brazil] };
}

function paintColorToCss(c: unknown): string | null {
  if (typeof c === 'string') return c;
  if (Array.isArray(c) && c[0] === 'rgba' && c.length >= 5) {
    const [, r, g, b, a] = c as [string, number, number, number, number];
    return `rgba(${r},${g},${b},${a})`;
  }
  return null;
}

function resolveLandMatchMaskColor(m: mapboxgl.Map): string {
  const tryIds = ['land', 'national-park'];
  for (const id of tryIds) {
    if (!m.getLayer(id)) continue;
    try {
      const parsed = paintColorToCss(m.getPaintProperty(id, 'fill-color'));
      if (parsed) return parsed;
    } catch {
      /* skip */
    }
  }
  return MAPBOX_CONFIG.outsideBrazilMaskColor;
}

/** Cor sólida da máscara “fora do Brasil”, alinhada ao fundo de cada layout. */
function resolveOutsideBrazilMaskColor(m: mapboxgl.Map, styleUrl: string): string {
  if (styleUrl.includes('satellite')) {
    try {
      if (m.getLayer('background')) {
        const bg = paintColorToCss(m.getPaintProperty('background', 'background-color'));
        if (bg) return bg;
      }
    } catch {
      /* skip */
    }
    return '#0c1018';
  }

  if (isStandardStyleUrl(styleUrl)) {
    try {
      const theme = m.getConfigProperty('basemap', 'theme');
      if (theme === 'cool') return '#9ecae8';
    } catch {
      /* skip */
    }
    // Azul original do fundo do tema Warm: #98D5F5.
    return '#F1F3F5';
  }

  // streets-v12 expõe `land` como expressão (varia por zoom) e tem camadas
  // coloridas que "vazam" no recorte: usa cinza sólido fixo em vez de casar `land`.
  if (styleUrl.includes('streets')) {
    return MAPBOX_CONFIG.outsideBrazilMaskColor;
  }

  return resolveLandMatchMaskColor(m);
}

const BRAZIL_OUTLINE_LINE = '#7b8590';

function ensureBrazilBoundaryOutlineLayers(
  m: mapboxgl.Map,
  styleUrl: string,
  beforeId?: string
): void {
  const linePaint = linePaintForStandard(styleUrl, {
    'line-color': BRAZIL_OUTLINE_LINE,
    // Hairline centralizada no limite. O antigo halo de 5 px avançava para
    // dentro do território e parecia recortar ilhas e trechos costeiros.
    'line-width': 1,
    'line-opacity': 1,
  });

  if (m.getLayer('brazil-boundary-halo')) {
    try {
      m.removeLayer('brazil-boundary-halo');
    } catch {
      /* estilo recarregando */
    }
  }

  if (!m.getLayer('brazil-boundary-line')) {
    m.addLayer(
      {
        id: 'brazil-boundary-line',
        type: 'line',
        source: 'brazil-boundary',
        paint: linePaint,
      },
      beforeId
    );
  } else {
    try {
      m.setPaintProperty('brazil-boundary-line', 'line-color', BRAZIL_OUTLINE_LINE);
      m.setPaintProperty('brazil-boundary-line', 'line-width', 1);
      if (isStandardStyleUrl(styleUrl)) {
        m.setPaintProperty('brazil-boundary-line', 'line-emissive-strength', 1);
      }
    } catch {
      /* ignore */
    }
  }
}

function findMaskInsertBeforeLayerId(m: mapboxgl.Map): string | undefined {
  const layers = m.getStyle().layers ?? [];
  const symbol = layers.find((l) => l.type === 'symbol');
  if (symbol) return symbol.id;

  const labelLike = layers.find((l) => {
    const id = l.id.toLowerCase();
    return (
      id.includes('place') ||
      id.includes('label') ||
      id.includes('settlement') ||
      id.includes('road-name') ||
      id.includes('poi')
    );
  });
  return labelLike?.id;
}

const BRAZIL_CUTOUT_LAYER_IDS = [
  'brazil-outside-clip',
  'brazil-outside-mask-fallback-fill',
  'brazil-outside-mask-fill',
  'brazil-boundary-line',
] as const;

/**
 * Tints de contexto que ficam propositalmente no meio do basemap (abaixo dos
 * símbolos) e NÃO devem ancorar a máscara — senão ela cai abaixo das linhas de
 * estrada/fronteira do estilo e o mapa base "vaza" por cima do recorte.
 */
const BRAZIL_CONTEXT_TINT_LAYER_IDS = ['brasil-context-fill'] as const;

/** Primeira camada de dados do app (máscara/clip ficam logo abaixo). */
function findFirstAppDataLayerId(m: mapboxgl.Map): string | undefined {
  const cutout = new Set<string>(BRAZIL_CUTOUT_LAYER_IDS);
  const contextTints = new Set<string>(BRAZIL_CONTEXT_TINT_LAYER_IDS);
  for (const layer of m.getStyle().layers ?? []) {
    if (cutout.has(layer.id) || contextTints.has(layer.id)) continue;
    if (
      layer.id.startsWith('brazil-') ||
      layer.id.startsWith('brasil-') ||
      layer.id.startsWith('br-states') ||
      layer.id.startsWith('structure-') ||
      layer.id.startsWith('br-')
    ) {
      return layer.id;
    }
  }
  return undefined;
}

function repositionBrazilCutoutLayers(m: mapboxgl.Map): void {
  const beforeId = findFirstAppDataLayerId(m);
  for (const id of BRAZIL_CUTOUT_LAYER_IDS) {
    if (!m.getLayer(id)) continue;
    try {
      m.moveLayer(id, beforeId);
    } catch {
      /* estilo recarregando */
    }
  }
}

function ensureBrazilOutsideClipLayer(m: mapboxgl.Map, beforeId?: string): void {
  if (m.getLayer('brazil-outside-clip')) return;
  try {
    m.addLayer(
      {
        id: 'brazil-outside-clip',
        type: 'clip',
        source: 'brazil-outside-mask',
        layout: {
          'clip-layer-types': ['symbol', 'model'],
        },
      } as mapboxgl.LayerSpecification,
      beforeId
    );
  } catch {
    /* Mapbox GL sem clip layer ou estilo incompatível */
  }
}

function ensureBrazilOutsideFallbackLayer(
  m: mapboxgl.Map,
  styleUrl: string,
  maskColor: string,
  beforeId?: string
): void {
  if (!m.getLayer('brazil-outside-mask-fallback-fill')) {
    m.addLayer(
      {
        id: 'brazil-outside-mask-fallback-fill',
        type: 'fill',
        source: 'brazil-outside-mask-fallback',
        paint: fillPaintForStandard(styleUrl, {
          'fill-color': maskColor,
          'fill-opacity': 1,
          'fill-antialias': false,
        }),
      },
      beforeId
    );
    return;
  }

  try {
    m.setPaintProperty('brazil-outside-mask-fallback-fill', 'fill-color', maskColor);
    m.setPaintProperty('brazil-outside-mask-fallback-fill', 'fill-opacity', 1);
    m.setPaintProperty('brazil-outside-mask-fallback-fill', 'fill-antialias', false);
    m.setPaintProperty(
      'brazil-outside-mask-fallback-fill',
      'fill-emissive-strength',
      isStandardStyleUrl(styleUrl) ? 1 : 0
    );
  } catch {
    /* estilo recarregando */
  }
}

async function ensureBrazilOutsideMask(
  m: mapboxgl.Map,
  styleUrl: string,
  _legacyBeforeId?: string
): Promise<boolean> {
  if (!MAPBOX_CONFIG.maskOutsideBrazil) return false;

  const stackBeforeId = findFirstAppDataLayerId(m);

  const maskColor = resolveOutsideBrazilMaskColor(m, styleUrl);

  try {
    const detail = brazilBoundaryDetailForZoom(m.getZoom());
    const [br, fallbackBrazil] = await Promise.all([
      loadBrazilBoundaryFeature(detail),
      loadBrazilMaskFallbackFeature(),
    ]);
    // Evita aplicar a visão geral caso o usuário tenha aproximado o mapa
    // enquanto o arquivo menor ainda estava em trânsito.
    if (detail === 'overview' && brazilBoundaryDetailForZoom(m.getZoom()) === 'integral') {
      return ensureBrazilOutsideMask(m, styleUrl);
    }
    const boundaryFc = brazilBoundaryFeatureCollection(br);
    const mask = buildOutsideBrazilMaskFeature(br);
    const fallbackMask = buildOutsideBrazilMaskFeature(fallbackBrazil);
    const currentDetail = brazilBoundaryDetailByMap.get(m);

    const boundarySrc = m.getSource('brazil-boundary') as mapboxgl.GeoJSONSource | undefined;
    if (boundarySrc) {
      if (currentDetail !== detail) setMapSourceData(boundarySrc, boundaryFc);
    } else {
      addMapSource(m, 'brazil-boundary', {
        type: 'geojson',
        data: boundaryFc,
        ...BRAZIL_CUTOUT_SOURCE_OPTIONS,
      });
    }

    const maskSrc = m.getSource('brazil-outside-mask') as mapboxgl.GeoJSONSource | undefined;
    if (maskSrc) {
      if (currentDetail !== detail) setMapSourceData(maskSrc, mask);
    } else {
      addMapSource(m, 'brazil-outside-mask', {
        type: 'geojson',
        data: mask,
        ...BRAZIL_CUTOUT_SOURCE_OPTIONS,
      });
    }

    if (!m.getSource('brazil-outside-mask-fallback')) {
      addMapSource(m, 'brazil-outside-mask-fallback', {
        type: 'geojson',
        data: fallbackMask,
        // Um único tile mundial, sempre reutilizado em qualquer zoom. A área
        // transparente tem buffer externo e nunca encobre território brasileiro.
        maxzoom: 0,
        tolerance: 0,
        buffer: 0,
      });
    }

    ensureBrazilOutsideClipLayer(m, stackBeforeId);
    ensureBrazilOutsideFallbackLayer(m, styleUrl, maskColor, stackBeforeId);

    const existingMaskFill = m.getLayer('brazil-outside-mask-fill');
    if (!existingMaskFill) {
      m.addLayer(
        {
          id: 'brazil-outside-mask-fill',
          type: 'fill',
          source: 'brazil-outside-mask',
          paint: fillPaintForStandard(styleUrl, {
            'fill-color': maskColor,
            'fill-opacity': 1,
            // A borda deve terminar na coordenada do IBGE, sem misturar pixels
            // da máscara com o lado interno do litoral.
            'fill-antialias': false,
          }),
        },
        stackBeforeId
      );
    } else {
      try {
        m.setPaintProperty('brazil-outside-mask-fill', 'fill-color', maskColor);
        m.setPaintProperty('brazil-outside-mask-fill', 'fill-opacity', 1);
        m.setPaintProperty('brazil-outside-mask-fill', 'fill-antialias', false);
        if (isStandardStyleUrl(styleUrl)) {
          m.setPaintProperty('brazil-outside-mask-fill', 'fill-emissive-strength', 1);
        } else {
          m.setPaintProperty('brazil-outside-mask-fill', 'fill-emissive-strength', 0);
        }
      } catch {
        /* estilo recarregando */
      }
    }

    ensureBrazilBoundaryOutlineLayers(m, styleUrl, stackBeforeId ?? findMaskInsertBeforeLayerId(m));
    repositionBrazilCutoutLayers(m);
    scheduleBrazilBasemapLabelTweaks(m);
    brazilBoundaryDetailByMap.set(m, detail);
    return true;
  } catch (e) {
    console.warn('Máscara fora do Brasil não aplicada:', e);
    return false;
  }
}

function keepOnlyStateAndCityLabels(m: mapboxgl.Map) {
  const style = m.getStyle();
  const layers = style.layers;
  if (!layers) return;
  for (const layer of layers) {
    if (layer.type !== 'symbol') continue;
    // Números, indicadores e badges do aplicativo não são rótulos do mapa-base.
    if (style.sources[layer.source]?.type === 'geojson') continue;
    const id = layer.id.toLowerCase();
    const sourceLayer = String(
      (layer as mapboxgl.SymbolLayerSpecification)['source-layer'] ?? ''
    ).toLowerCase();
    // No Standard, o rótulo "Brazil"/"Brasil" costuma vir em camadas country/admin-0.
    const hideForeign =
      id.includes('country') ||
      id.includes('continent') ||
      id.includes('admin-0') ||
      id.includes('admin0') ||
      id.includes('region-label') ||
      id.includes('marine') ||
      id.includes('water-name') ||
      id.includes('waterway') ||
      sourceLayer.includes('country');
    const keep =
      !hideForeign &&
      (id.includes('settlement') ||
        id.includes('place-label') ||
        id.includes('place_label') ||
        id.includes('state-label') ||
        id.includes('admin-1') ||
        id.includes('admin1') ||
        sourceLayer.includes('place_label'));
    try {
      m.setLayoutProperty(layer.id, 'visibility', keep ? 'visible' : 'none');
    } catch {
      /* skip */
    }
  }
}

/**
 * Nomes de cidades geram bastante trabalho de colisão e renderização. Eles só
 * agregam informação quando o usuário já está numa visão regional próxima.
 */
const CITY_LABEL_MIN_ZOOM = 7.56;

function isCityLabelLayer(layer: mapboxgl.LayerSpecification): boolean {
  if (layer.type !== 'symbol') return false;

  const id = layer.id.toLowerCase();
  if (
    id.includes('state') ||
    id.includes('province') ||
    id.includes('admin-1') ||
    id.includes('admin1')
  ) {
    return false;
  }

  if (
    id.includes('city') ||
    id.includes('settlement') ||
    id.includes('town') ||
    id.includes('village')
  ) {
    return true;
  }

  // Alguns estilos usam IDs genéricos para place labels, mas separam as
  // classes por filtro. Nesses casos, identifica apenas filtros municipais.
  const filter = JSON.stringify((layer as mapboxgl.SymbolLayerSpecification).filter ?? '').toLowerCase();
  return (
    filter.includes('settlement') ||
    filter.includes('city') ||
    filter.includes('town') ||
    filter.includes('village')
  );
}

function applyCityLabelZoomThreshold(m: mapboxgl.Map): void {
  for (const layer of m.getStyle().layers ?? []) {
    if (!isCityLabelLayer(layer)) continue;
    try {
      m.setLayerZoomRange(
        layer.id,
        Math.max(layer.minzoom ?? 0, CITY_LABEL_MIN_ZOOM),
        layer.maxzoom ?? 24
      );
    } catch {
      /* estilo recarregando */
    }
  }
}

const BR_ISO_FILTER: FilterSpecification = ['==', ['get', 'iso_3166_1'], 'BR'];
/** Remove rótulos de país (ex.: "Brazil") mantendo estados e cidades. */
const HIDE_COUNTRY_PLACE_FILTER: FilterSpecification = [
  '!',
  [
    'in',
    ['coalesce', ['get', 'class'], ['get', 'type'], ''],
    ['literal', ['country', 'disputed_country', 'dependency', 'continent']],
  ],
];
const HIDE_BRAZIL_COUNTRY_NAME_FILTER: FilterSpecification = [
  'all',
  ['!=', ['downcase', ['to-string', ['coalesce', ['get', 'name_en'], '']]], 'brazil'],
  ['!=', ['downcase', ['to-string', ['coalesce', ['get', 'name'], '']]], 'brazil'],
  ['!=', ['downcase', ['to-string', ['coalesce', ['get', 'name'], '']]], 'brasil'],
  ['!=', ['downcase', ['to-string', ['coalesce', ['get', 'name_pt'], '']]], 'brasil'],
  ['!=', ['downcase', ['to-string', ['coalesce', ['get', 'name_preferred'], '']]], 'brazil'],
  ['!=', ['downcase', ['to-string', ['coalesce', ['get', 'name_preferred'], '']]], 'brasil'],
];
const SYMBOL_SOURCE_LAYERS_BR_ONLY = new Set(['place_label', 'airport_label']);

function restrictSymbolLayersToBrazil(m: mapboxgl.Map) {
  const layers = m.getStyle().layers;
  if (!layers) return;

  for (const layer of layers) {
    if (layer.type !== 'symbol') continue;
    const id = layer.id;
    if (id.startsWith('brazil-') || id.startsWith('brasil-') || id.startsWith('structure-')) continue;

    const sourceLayer = (layer as mapboxgl.SymbolLayerSpecification)['source-layer'];
    if (!sourceLayer || !SYMBOL_SOURCE_LAYERS_BR_ONLY.has(sourceLayer)) continue;

    const existing = (layer as mapboxgl.SymbolLayerSpecification).filter;
    const combined: FilterSpecification = existing
      ? ([
          'all',
          existing,
          BR_ISO_FILTER,
          HIDE_COUNTRY_PLACE_FILTER,
          HIDE_BRAZIL_COUNTRY_NAME_FILTER,
        ] as FilterSpecification)
      : ([
          'all',
          BR_ISO_FILTER,
          HIDE_COUNTRY_PLACE_FILTER,
          HIDE_BRAZIL_COUNTRY_NAME_FILTER,
        ] as FilterSpecification);

    try {
      m.setFilter(id, combined);
    } catch {
      /* skip */
    }
  }
}

/** Camadas `place-*` do Standard podem não usar `source-layer` clássico; aplica filtro de país. */
function hideCountryLabelsOnPlaceSymbolLayers(m: mapboxgl.Map) {
  for (const layer of m.getStyle().layers ?? []) {
    if (layer.type !== 'symbol') continue;
    const id = layer.id.toLowerCase();
    if (id.startsWith('brazil-') || id.startsWith('brasil-') || id.startsWith('structure-')) continue;

    const sourceLayer = String(
      (layer as mapboxgl.SymbolLayerSpecification)['source-layer'] ?? ''
    ).toLowerCase();

    // Standard: esconde camadas de país por visibilidade (filtro às vezes não aplica).
    if (
      id.includes('country') ||
      id.includes('continent') ||
      id.includes('admin-0') ||
      id.includes('admin0') ||
      sourceLayer.includes('country')
    ) {
      try {
        m.setLayoutProperty(layer.id, 'visibility', 'none');
      } catch {
        /* skip */
      }
      continue;
    }

    const looksLikePlace =
      id.includes('place') ||
      id.includes('settlement') ||
      sourceLayer.includes('place_label') ||
      sourceLayer.includes('place');
    if (!looksLikePlace) continue;

    try {
      const existing = (layer as mapboxgl.SymbolLayerSpecification).filter;
      const combined: FilterSpecification = existing
        ? ([
            'all',
            existing,
            HIDE_COUNTRY_PLACE_FILTER,
            HIDE_BRAZIL_COUNTRY_NAME_FILTER,
          ] as FilterSpecification)
        : (['all', HIDE_COUNTRY_PLACE_FILTER, HIDE_BRAZIL_COUNTRY_NAME_FILTER] as FilterSpecification);
      m.setFilter(layer.id, combined);
    } catch {
      /* skip */
    }
  }
}

/** Fonte de rótulos próprios (Streets v8) quando o Standard some os place labels. */
const BR_PLACES_SOURCE_ID = 'brazil-places';

function mapImportsStandardBasemap(m: mapboxgl.Map): boolean {
  try {
    m.getConfigProperty('basemap', 'showPlaceLabels');
    return true;
  } catch {
    return false;
  }
}

function hideImportedStandardCountryLabel(m: mapboxgl.Map): boolean {
  if (!mapImportsStandardBasemap(m)) return false;
  try {
    if (m.getConfigProperty('basemap', 'showPlaceLabels') !== false) {
      m.setConfigProperty('basemap', 'showPlaceLabels', false);
    }
    return true;
  } catch {
    return false;
  }
}

function ensureCustomBrazilPlaceLabels(m: mapboxgl.Map) {
  try {
    if (!m.getSource(BR_PLACES_SOURCE_ID)) {
      addMapSource(m, BR_PLACES_SOURCE_ID, {
        type: 'vector',
        url: 'mapbox://mapbox.mapbox-streets-v8',
      });
    }
    if (!m.getLayer('brazil-state-labels')) {
      m.addLayer({
        id: 'brazil-state-labels',
        type: 'symbol',
        source: BR_PLACES_SOURCE_ID,
        'source-layer': 'place_label',
        minzoom: 3,
        maxzoom: 9,
        filter: [
          'all',
          ['==', ['get', 'iso_3166_1'], 'BR'],
          ['==', ['get', 'class'], 'state'],
        ],
        layout: {
          'text-field': ['coalesce', ['get', 'name_pt'], ['get', 'name']],
          'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 9.5, 6, 13],
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.12,
          'text-max-width': 7,
        },
        paint: {
          'text-color': '#8a94a6',
          'text-halo-color': 'rgba(255,255,255,0.9)',
          'text-halo-width': 1.2,
          'text-emissive-strength': 1,
        },
      });
    }
    if (!m.getLayer('brazil-city-labels')) {
      m.addLayer({
        id: 'brazil-city-labels',
        type: 'symbol',
        source: BR_PLACES_SOURCE_ID,
        'source-layer': 'place_label',
        minzoom: CITY_LABEL_MIN_ZOOM,
        filter: [
          'all',
          ['==', ['get', 'iso_3166_1'], 'BR'],
          ['==', ['get', 'class'], 'settlement'],
          ['<=', ['coalesce', ['get', 'symbolrank'], 16], 14],
        ],
        layout: {
          'text-field': ['coalesce', ['get', 'name_pt'], ['get', 'name']],
          'text-font': ['DIN Pro Regular', 'Arial Unicode MS Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 8, 12.5, 12, 16],
          'text-max-width': 8,
        },
        paint: {
          'text-color': '#3f4a5a',
          'text-halo-color': 'rgba(255,255,255,0.92)',
          'text-halo-width': 1.1,
          'text-emissive-strength': 1,
        },
      });
    }
  } catch (error) {
    console.warn('Falha ao criar rótulos próprios de estados/cidades:', error);
  }
}

function applyBrazilBasemapLabelTweaks(m: mapboxgl.Map) {
  // Estilo Bradesco importa o Standard: o rótulo "Brazil" não é filtrável via setFilter.
  if (hideImportedStandardCountryLabel(m)) {
    ensureCustomBrazilPlaceLabels(m);
  }
  keepOnlyStateAndCityLabels(m);
  restrictSymbolLayersToBrazil(m);
  hideCountryLabelsOnPlaceSymbolLayers(m);
  applyCityLabelZoomThreshold(m);
}

const labelTweaksSchedules = new WeakMap<
  mapboxgl.Map,
  { idleHandler: () => void; timers: number[] }
>();

/** Standard carrega rótulos em fragmentos assíncronos — reaplica a remoção de "Brazil". */
function scheduleBrazilBasemapLabelTweaks(m: mapboxgl.Map) {
  const previous = labelTweaksSchedules.get(m);
  if (previous) {
    m.off('idle', previous.idleHandler);
    for (const timer of previous.timers) window.clearTimeout(timer);
  }

  applyBrazilBasemapLabelTweaks(m);
  const reapply = () => {
    try {
      if (!m.getStyle()) return;
      applyBrazilBasemapLabelTweaks(m);
    } catch {
      /* mapa removido durante troca de estilo */
    }
  };
  m.once('idle', reapply);
  // Fragmentos do Standard podem chegar depois do primeiro idle.
  const timers = [window.setTimeout(reapply, 400), window.setTimeout(reapply, 1200)];
  labelTweaksSchedules.set(m, { idleHandler: reapply, timers });
}

function firstSymbolLayerId(m: mapboxgl.Map): string | undefined {
  return findMaskInsertBeforeLayerId(m);
}

function isStandardStyleUrl(styleUrl: string): boolean {
  return styleUrl.includes('mapbox/standard');
}

type FillPaint = NonNullable<mapboxgl.FillLayerSpecification['paint']>;
type LinePaint = NonNullable<mapboxgl.LineLayerSpecification['paint']>;
type CirclePaint = NonNullable<mapboxgl.CircleLayerSpecification['paint']>;

/** Standard usa iluminação do basemap; fills precisam de emissive para não “apagarem”. */
function fillPaintForStandard(styleUrl: string, paint: FillPaint): FillPaint {
  if (!isStandardStyleUrl(styleUrl)) return paint;
  return { ...paint, 'fill-emissive-strength': 1 };
}

function linePaintForStandard(styleUrl: string, paint: LinePaint): LinePaint {
  if (!isStandardStyleUrl(styleUrl)) return paint;
  return { ...paint, 'line-emissive-strength': 1 };
}

function circlePaintForStandard(styleUrl: string, paint: CirclePaint): CirclePaint {
  if (!isStandardStyleUrl(styleUrl)) return paint;
  return { ...paint, 'circle-emissive-strength': 1 };
}

function disableBasemapClouds(m: mapboxgl.Map) {
  if (MAPBOX_CONFIG.standardBasemap.showClouds === false) {
    try {
      m.setConfigProperty('basemap', 'showClouds', false);
    } catch {
      /* GL/estilo sem showClouds */
    }
  }
  for (const layer of m.getStyle().layers ?? []) {
    if (!layer.id.toLowerCase().includes('cloud')) continue;
    try {
      m.setLayoutProperty(layer.id, 'visibility', 'none');
    } catch {
      /* skip */
    }
  }
}

function applyStandardThemeBasemap(
  m: mapboxgl.Map,
  theme: 'warm' | 'cool',
  buildings3dEnabled = !REDUCE_MAP_VISUAL_LOAD
) {
  const tryTheme = (t: string) => {
    try {
      m.setConfigProperty('basemap', 'theme', t);
      return true;
    } catch {
      return false;
    }
  };
  if (!tryTheme(theme)) tryTheme('default');
  try {
    m.setConfigProperty('basemap', 'show3dObjects', buildings3dEnabled);
    m.setConfigProperty('basemap', 'lightPreset', 'day');
    // No Standard os rótulos ficam num import inacessível via setFilter;
    // desliga todos os place labels e usa camadas próprias (sem "Brazil").
    m.setConfigProperty('basemap', 'showPlaceLabels', false);
    disableBasemapClouds(m);
  } catch {
    /* ignore */
  }
  ensureCustomBrazilPlaceLabels(m);
  scheduleBrazilBasemapLabelTweaks(m);
  repositionBrazilCutoutLayers(m);
}

const BUILDINGS_3D_LAYER_ID = 'map-buildings-3d';

function syncMapBuildings3d(m: mapboxgl.Map, styleUrl: string, enabled: boolean) {
  if (isStandardStyleUrl(styleUrl)) {
    try {
      m.setConfigProperty('basemap', 'show3dObjects', enabled);
    } catch {
      /* estilo ainda carregando */
    }
    return;
  }

  if (m.getLayer(BUILDINGS_3D_LAYER_ID)) {
    m.setLayoutProperty(BUILDINGS_3D_LAYER_ID, 'visibility', enabled ? 'visible' : 'none');
    return;
  }
  if (!enabled || !m.getSource('composite')) return;

  try {
    m.addLayer(
      {
        id: BUILDINGS_3D_LAYER_ID,
        source: 'composite',
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 14,
        filter: ['==', ['get', 'extrude'], 'true'],
        paint: {
          'fill-extrusion-color': '#d6d3d1',
          'fill-extrusion-height': ['coalesce', ['get', 'height'], 5],
          'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
          'fill-extrusion-opacity': 0.82,
        },
      },
      firstSymbolLayerId(m)
    );
  } catch {
    /* layout sem a camada building do Mapbox Streets */
  }
}

function syncMapTerrain(m: mapboxgl.Map) {
  const { terrainEnabled, terrainDemSourceId, terrainExaggeration } = MAPBOX_CONFIG.interactive3d;
  try {
    if (!terrainEnabled) {
      m.setTerrain(null);
      return;
    }
    if (!m.getSource(terrainDemSourceId)) {
      addMapSource(m, terrainDemSourceId, {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512,
        maxzoom: 14,
      });
    }
    m.setTerrain({ source: terrainDemSourceId, exaggeration: terrainExaggeration });
  } catch {
    /* estilo sem suporte a terrain */
  }
}

function enableMapPitchAndRotation(m: mapboxgl.Map) {
  const maxPitch = MAPBOX_CONFIG.interactive3d.maxPitch;
  try {
    m.setMaxPitch(maxPitch);
    m.setMinPitch(0);
    m.dragRotate.enable();
    m.touchZoomRotate.enableRotation();
  } catch {
    /* ignore */
  }
}

function markersToFeatureCollection(
  markers: MarcadorMapa[],
  panelHierarchy?: SqlHierarchyFilter | null
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: markers.map((mk) => {
      const cargo = mk.cargo ?? '';
      let chaveEntidade: number | null = null;
      let commercialLevel = '';
      if (cargo === 'supervisor') {
        commercialLevel = 'supervisor';
        if (Number.isFinite(Number(panelHierarchy?.chaveSupervisao))) {
          chaveEntidade = Math.trunc(Number(panelHierarchy!.chaveSupervisao));
        }
      } else if (cargo === 'coordenador') {
        commercialLevel = 'coordenador';
        if (Number.isFinite(Number(panelHierarchy?.chaveCoordenacao))) {
          chaveEntidade = Math.trunc(Number(panelHierarchy!.chaveCoordenacao));
        }
      } else if (cargo === 'gerente_area') {
        commercialLevel = 'gerente_area';
        if (Number.isFinite(Number(panelHierarchy?.chaveGerenciaArea))) {
          chaveEntidade = Math.trunc(Number(panelHierarchy!.chaveGerenciaArea));
        }
      }
      return {
        type: 'Feature' as const,
        properties: {
          id: mk.id,
          nome: mk.nome,
          subtitulo: mk.subtitulo,
          kind: mk.kind,
          cargo,
          detalhe_agencias: mk.detalheAgencias ?? '',
          commercial_level: commercialLevel,
          chave_entidade: chaveEntidade,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: mk.lngLat,
        },
      };
    }),
  };
}

function markersToFeatureCollectionByKind(
  markers: MarcadorMapa[],
  kind: MarcadorMapa['kind'],
  panelHierarchy?: SqlHierarchyFilter | null
): GeoJSON.FeatureCollection {
  return markersToFeatureCollection(
    markers.filter((m) => m.kind === kind),
    panelHierarchy
  );
}

function readHierarchyFilterFromSeatFeature(
  feature: GeoJSON.Feature,
  panelHierarchy: SqlHierarchyFilter | null | undefined
): SqlHierarchyFilter | null {
  const props = (feature.properties ?? {}) as Record<string, unknown>;
  const level = String(props.commercial_level ?? '').trim().toLowerCase();
  const chaveEntidade = Number(props.chave_entidade);
  if (Number.isFinite(chaveEntidade) && chaveEntidade > 0) {
    if (level === 'supervisor') return { chaveSupervisao: Math.trunc(chaveEntidade) };
    if (level === 'coordenador') return { chaveCoordenacao: Math.trunc(chaveEntidade) };
    if (level === 'gerente_area') return { chaveGerenciaArea: Math.trunc(chaveEntidade) };
  }

  const cargo = String(props.cargo ?? '').trim().toLowerCase();
  if (cargo === 'supervisor') {
    if (Number.isFinite(Number(panelHierarchy?.chaveSupervisao))) {
      return { chaveSupervisao: Math.trunc(Number(panelHierarchy!.chaveSupervisao)) };
    }
    return resolveSqlHierarchyFromUiMarkerId(String(props.id ?? ''));
  }
  if (cargo === 'coordenador') {
    if (Number.isFinite(Number(panelHierarchy?.chaveCoordenacao))) {
      return { chaveCoordenacao: Math.trunc(Number(panelHierarchy!.chaveCoordenacao)) };
    }
    return resolveSqlHierarchyFromUiMarkerId(String(props.id ?? ''));
  }
  if (cargo === 'gerente_area') {
    if (Number.isFinite(Number(panelHierarchy?.chaveGerenciaArea))) {
      return { chaveGerenciaArea: Math.trunc(Number(panelHierarchy!.chaveGerenciaArea)) };
    }
    return resolveSqlHierarchyFromUiMarkerId(String(props.id ?? ''));
  }

  return null;
}

const AGENCY_LAYER_IDS = [
  'structure-agencies-clusters',
  'structure-agencies-cluster-count',
  'structure-agencies-point',
  'structure-agencies-badge',
] as const;

function setAgencyLayersVisibility(m: mapboxgl.Map, visible: boolean) {
  const vis = visible ? 'visible' : 'none';
  for (const id of AGENCY_LAYER_IDS) {
    if (!m.getLayer(id)) continue;
    try {
      m.setLayoutProperty(id, 'visibility', vis);
    } catch {
      /* skip */
    }
  }
}

function expandBoundsFromCoords(coords: unknown, bounds: mapboxgl.LngLatBounds) {
  if (!Array.isArray(coords)) return;
  if (
    coords.length >= 2 &&
    typeof coords[0] === 'number' &&
    typeof coords[1] === 'number' &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1])
  ) {
    bounds.extend([coords[0], coords[1]]);
    return;
  }

  for (const item of coords) expandBoundsFromCoords(item, bounds);
}

function featureBounds(feature: GeoJSON.Feature): Bounds | null {
  const geometry = feature.geometry;
  if (!geometry) return null;
  const bounds = new mapboxgl.LngLatBounds();
  if (geometry.type === 'GeometryCollection') {
    for (const g of geometry.geometries) {
      expandBoundsFromCoords((g as Exclude<GeoJSON.Geometry, GeoJSON.GeometryCollection>).coordinates, bounds);
    }
  } else {
    expandBoundsFromCoords(geometry.coordinates, bounds);
  }
  if (bounds.isEmpty()) return null;
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  return [
    [sw.lng, sw.lat],
    [ne.lng, ne.lat],
  ];
}

function featureCollectionBounds(fc: GeoJSON.FeatureCollection): Bounds | null {
  const bounds = new mapboxgl.LngLatBounds();
  for (const feature of fc.features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    if (geometry.type === 'GeometryCollection') {
      for (const item of geometry.geometries) {
        expandBoundsFromCoords(
          (item as Exclude<GeoJSON.Geometry, GeoJSON.GeometryCollection>).coordinates,
          bounds
        );
      }
    } else {
      expandBoundsFromCoords(geometry.coordinates, bounds);
    }
  }
  if (bounds.isEmpty()) return null;
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  return [[sw.lng, sw.lat], [ne.lng, ne.lat]];
}

function resetMunicipalityVisuals(
  m: mapboxgl.Map,
  fcRef?: React.MutableRefObject<GeoJSON.FeatureCollection>,
  rawFcRef?: React.MutableRefObject<GeoJSON.FeatureCollection>
) {
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  const contextSource = m.getSource('municipalities-context') as mapboxgl.GeoJSONSource | undefined;
  setMapSourceData(contextSource, empty);
  const selectedSource = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
  setMapSourceData(selectedSource, empty);
  if (fcRef) fcRef.current = empty;
  if (rawFcRef) rawFcRef.current = empty;
}

function clearSelectedMunicipalityVisual(m: mapboxgl.Map) {
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  const selectedSource = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
  setMapSourceData(selectedSource, empty);
}

function applySelectionLayerTransitions(m: mapboxgl.Map) {
  const transition = { duration: 260, delay: 0 };
  const setPaintTransition = (
    layerId: string,
    property:
      | 'fill-color-transition'
      | 'fill-opacity-transition'
      | 'line-color-transition'
      | 'line-opacity-transition'
      | 'line-width-transition'
  ) => {
    if (!m.getLayer(layerId)) return;
    try {
      m.setPaintProperty(layerId, property, transition);
    } catch {
      /* camada pode não suportar a propriedade */
    }
  };

  setPaintTransition('br-states-selected', 'fill-opacity-transition');
  setPaintTransition('br-states-selected', 'fill-color-transition');
  setPaintTransition('br-states-dim', 'fill-opacity-transition');
  setPaintTransition('br-states-dim', 'fill-color-transition');
  setPaintTransition('br-states-choropleth', 'fill-opacity-transition');
  setPaintTransition('br-states-choropleth', 'fill-color-transition');

  setPaintTransition('selected-municipality-fill', 'fill-opacity-transition');
  setPaintTransition('selected-municipality-line', 'line-opacity-transition');
  setPaintTransition('selected-municipality-line', 'line-color-transition');
  setPaintTransition('selected-municipality-line', 'line-width-transition');
}

function clearRegionOverlaySources(m: mapboxgl.Map, preserveProductionStores = false) {
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  for (const sourceId of [
    'region-overlay-agencias',
    'region-overlay-supervisores',
    'region-overlay-lojas',
    'supervision-area',
    'supervisions-compare',
  ] as const) {
    if (preserveProductionStores && sourceId === 'region-overlay-lojas') continue;
    const source = m.getSource(sourceId) as mapboxgl.GeoJSONSource | undefined;
    setMarkerSourceData(m, source, empty);
  }
}

const AGENCY_CLICK_LAYER_IDS = [
  'selected-overlay-agencia-badge',
  'selected-overlay-agencia-cir',
  'region-overlay-agencias-badge',
  'region-overlay-agencias-cir',
  'structure-agencies-badge',
  'structure-agencies-point',
] as const;
const LOJA_CLICK_LAYER_IDS = [
  'selected-overlay-loja-cir',
  'planner-hovered-loja-cir',
  'planner-selected-lojas-cir',
  'planner-route-lojas-cir',
  'region-overlay-lojas-cir',
] as const;
/** Bolinhas de gerentes — sempre acima de agências/lojas no mapa. */
const MANAGER_CIRCLE_LAYER_IDS = [
  'region-overlay-supervisores-cir',
  'structure-people-circles',
] as const;

/**
 * Preferência visual e de clique (topo → base):
 * Loja selecionada/hover → badges de produção → gerentes → agências → lojas.
 * Seleção e hover ficam no topo para não sumirem no meio de muitas lojas.
 */
const MARKER_LAYER_STACK_BOTTOM_TO_TOP = [
  'territory-simulation-links-current',
  'territory-simulation-links',
  'territory-seat-routes-casing',
  'territory-seat-routes-line',
  'territory-simulation-current-halo',
  'territory-simulation-proposed-halo',
  'region-overlay-lojas-cir',
  'planner-route-lojas-cir',
  'planner-selected-lojas-cir',
  'structure-agencies-clusters',
  'structure-agencies-cluster-count',
  'structure-agencies-point',
  'structure-agencies-badge',
  'region-overlay-agencias-cir',
  'region-overlay-agencias-badge',
  'region-overlay-supervisores-cir',
  'structure-people-circles',
  'territory-simulation-seats',
  'territory-simulation-seat-badge',
  'territory-seat-routes-label',
  ...PLANNER_PRIORITY_BADGE_LAYER_IDS,
  'region-overlay-lojas-blocked-badge',
  'region-overlay-lojas-closed-badge',
  'planner-hovered-loja-halo',
  'planner-hovered-loja-cir',
  'selected-overlay-loja-halo',
  'selected-overlay-loja-cir',
  'selected-overlay-agencia-halo',
  'selected-overlay-agencia-cir',
  'selected-overlay-agencia-badge',
  // A ordem do roteiro deve continuar legível durante hover e seleção.
  'visit-route-stops',
  'visit-route-stop-numbers',
  'team-route-preview-endpoints',
  'team-route-preview-labels',
] as const;

/** circle-sort-key: maior = desenhado por cima (dentro da mesma layer). */
const MARKER_CIRCLE_SORT_KEY: mapboxgl.ExpressionSpecification = [
  'match',
  [
    'downcase',
    [
      'to-string',
      [
        'coalesce',
        ['get', 'commercial_level'],
        ['get', 'cargo'],
        ['get', 'kind'],
        '',
      ],
    ],
  ],
  'gerente_area',
  300,
  'coordenador',
  200,
  'supervisor',
  100,
  'agencia',
  50,
  'loja',
  10,
  0,
];

function markerPreferenceRank(feature: GeoJSON.Feature | mapboxgl.MapboxGeoJSONFeature | undefined): number {
  if (!feature?.properties) return -1;
  const props = feature.properties;
  const level = String(props.commercial_level ?? props.cargo ?? '')
    .trim()
    .toLowerCase();
  if (level === 'gerente_area') return 300;
  if (level === 'coordenador') return 200;
  if (level === 'supervisor') return 100;
  const kind = String(props.kind ?? '')
    .trim()
    .toLowerCase();
  const layerId = 'layer' in feature ? feature.layer?.id : undefined;
  if (kind === 'agencia' || layerId === 'structure-agencies-point') return 50;
  if (kind === 'loja') return 10;
  if (kind === 'supervisor') return 100;
  return 0;
}

function pickHighestPreferenceFeature(
  hits: mapboxgl.MapboxGeoJSONFeature[]
): GeoJSON.Feature | null {
  if (hits.length === 0) return null;
  let best = hits[0] as GeoJSON.Feature;
  let bestRank = markerPreferenceRank(best);
  for (let i = 1; i < hits.length; i++) {
    const candidate = hits[i] as GeoJSON.Feature;
    const rank = markerPreferenceRank(candidate);
    if (rank > bestRank) {
      best = candidate;
      bestRank = rank;
    }
  }
  return best;
}

/** Empilha markers na ordem de preferência (lojas embaixo → gestão no topo). */
function ensureMarkerLayerStackOrder(m: mapboxgl.Map): void {
  for (const layerId of MARKER_LAYER_STACK_BOTTOM_TO_TOP) {
    if (!m.getLayer(layerId)) continue;
    try {
      m.moveLayer(layerId);
    } catch {
      /* estilo recarregando */
    }
  }
}

/** Raio dinâmico (agência / gerentes): zoom 3→4px … 14→11px, linear entre stops. */
const MARKER_CIRCLE_RADIUS = MANAGER_MARKER_RADIUS;

const MARKER_CIRCLE_RADIUS_HIGHLIGHT: mapboxgl.ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  3,
  6,
  6,
  8,
  10,
  11,
  14,
  14,
];

/** Lojas ~70% do raio das agências/gerentes. */
const OVERLAY_LOJA_CIRCLE_RADIUS: mapboxgl.ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  3,
  3,
  6,
  4,
  10,
  5.5,
  14,
  8,
];

/** Marker da loja selecionada no painel — maior que a bolinha verde comum. */
const SELECTED_OVERLAY_LOJA_CIRCLE_RADIUS: mapboxgl.ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  3,
  5.5,
  6,
  7,
  10,
  9.5,
  14,
  13,
];

const SELECTED_OVERLAY_LOJA_COLOR = '#f59e0b';
const SELECTED_OVERLAY_LOJA_STROKE = '#fffbeb';
const SELECTED_OVERLAY_AGENCIA_COLOR = '#dc2626';
const SELECTED_OVERLAY_AGENCIA_STROKE = '#fee2e2';

function storePopupInfoFromPoint(point: SqlMapPoint): StorePopupInfo {
  return {
    kind: 'loja',
    nome: String(point.nome ?? '').trim() || 'Loja',
    chaveLoja: String(point.chaveLoja ?? '').trim(),
    codAg: String(point.codAg ?? '').trim(),
    nomeAg: String(point.nomeAg ?? '').trim(),
    descSupervisao: String(point.descSupervisao ?? '').trim(),
    gerenteComercial: String(point.gerenteComercial ?? '').trim(),
    orgaoPagador: point.orgaoPagador ?? null,
    dataEncerramentoBacen: String(point.dataEncerramentoBacen ?? '').trim(),
    statusTablet: String(point.statusTablet ?? '').trim(),
    dataBloqueio: String(point.dataBloqueio ?? '').trim(),
    motivoBloqueio: String(point.motivoBloqueio ?? '').trim(),
    tipoPosto: String(point.tipoPosto ?? '').trim(),
    segmento: String(point.segmento ?? '').trim(),
    dataUltimaTransacao: String(point.dataUltimaTransacao ?? '').trim(),
    dataInauguracaoLoja: String(point.dataInauguracaoLoja ?? '').trim(),
    cieloM0: point.cieloM0 ?? null,
    cieloFaturamentoM0: point.cieloFaturamentoM0 ?? null,
    propostaValor: point.propostaValor ?? null,
    checklist: point.checklist ?? null,
  };
}

function storePopupInfoIsComplete(info: StorePopupInfo): boolean {
  return info.cieloM0 != null && info.propostaValor != null;
}

async function fetchCompleteStorePoint(chaveLoja: string): Promise<SqlMapPoint | null> {
  const key = String(chaveLoja ?? '').trim();
  if (!key) return null;
  const points = await fetchStorePoints({
    search: key,
    limit: 8,
    hierarchy: null,
    popupReady: true,
  });
  return points.find((point) => String(point.chaveLoja ?? '').trim() === key) ?? null;
}

/** interpolate no topo; case só nos valores de cada stop (Mapbox não aceita zoom dentro de case). */
function overlayLojaCircleRadiusForRouteRole(): mapboxgl.ExpressionSpecification {
  const isCorridor: mapboxgl.ExpressionSpecification = [
    '==',
    ['get', 'route_role'],
    'corridor',
  ];
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    3,
    ['case', isCorridor, 2.25, 3],
    6,
    ['case', isCorridor, 3, 4],
    10,
    ['case', isCorridor, 4, 5.5],
    14,
    ['case', isCorridor, 5.5, 8],
  ];
}

function normalizeCodAgKey(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const n = Number(raw.replace(',', '.'));
  if (Number.isFinite(n)) return String(Math.trunc(n));
  return raw;
}

function buildOverlayLojaCirclePaint(
  styleUrl: string,
  _agencyHighlightKey: string | null
): CirclePaint {
  const base = {
    'circle-radius': overlayLojaCircleRadiusForRouteRole(),
    'circle-color': [
      'match',
      ['get', 'route_role'],
      'origin',
      '#2563eb',
      'destination',
      '#10b981',
      'corridor',
      PLANNER_MARKER_COLORS.nearby,
      '#0d9488',
    ] as mapboxgl.ExpressionSpecification,
    'circle-stroke-width': [
      'case',
      ['==', ['get', 'route_role'], 'corridor'],
      1.5,
      2,
    ] as mapboxgl.ExpressionSpecification,
    'circle-stroke-color': '#ffffff',
    'circle-opacity': [
      'case',
      ['==', ['get', 'route_role'], 'corridor'],
      0.78,
      0.96,
    ] as mapboxgl.ExpressionSpecification,
  } satisfies CirclePaint;

  return circlePaintForStandard(styleUrl, base);
}

/** Raio de toque em px — maior com zoom distante (bolinha pequena na tela). */
function agencyClickPaddingPx(zoom: number): number {
  return Math.min(44, Math.max(18, 56 - zoom * 2.4));
}

function pickAgencyFeatureAtPoint(m: mapboxgl.Map, point: mapboxgl.Point): GeoJSON.Feature | null {
  const pad = agencyClickPaddingPx(m.getZoom());
  const box: [mapboxgl.PointLike, mapboxgl.PointLike] = [
    [point.x - pad, point.y - pad],
    [point.x + pad, point.y + pad],
  ];
  const layers = AGENCY_CLICK_LAYER_IDS.filter((id) => m.getLayer(id));
  if (layers.length === 0) return null;

  const hits = m.queryRenderedFeatures(box, { layers: [...layers] });
  if (hits.length === 0) return null;

  const sqlAgency = hits.find((f) => String(f.properties?.kind ?? '') === 'agencia');
  if (sqlAgency) return sqlAgency as GeoJSON.Feature;

  const structureAgency = hits.find((f) => f.layer?.id === 'structure-agencies-point');
  return (structureAgency ?? hits[0]) as GeoJSON.Feature;
}

function pickLojaFeatureAtPoint(m: mapboxgl.Map, point: mapboxgl.Point): GeoJSON.Feature | null {
  const pad = agencyClickPaddingPx(m.getZoom());
  const box: [mapboxgl.PointLike, mapboxgl.PointLike] = [
    [point.x - pad, point.y - pad],
    [point.x + pad, point.y + pad],
  ];
  const layers = LOJA_CLICK_LAYER_IDS.filter((id) => m.getLayer(id));
  if (layers.length === 0) return null;
  const hits = m.queryRenderedFeatures(box, { layers: [...layers] });
  if (hits.length === 0) return null;
  const loja = hits.find((f) => String(f.properties?.kind ?? '') === 'loja');
  return (loja ?? hits[0]) as GeoJSON.Feature;
}

function resolveStateId(props?: GeoJSON.GeoJsonProperties): string {
  return String(
    props?.sigla ??
      props?.code_hasc ??
      props?.name ??
      props?.name_pt ??
      props?.nome ??
      props?.id ??
      ''
  );
}

function resolveStateName(props?: GeoJSON.GeoJsonProperties): string {
  return String(props?.name ?? props?.name_pt ?? props?.nome ?? props?.sigla ?? 'Estado');
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function municipalityNameFromProperties(props?: GeoJSON.GeoJsonProperties): string {
  return String(
    props?.name ??
      props?.nome ??
      props?.NM_MUNICIP ??
      props?.NOME ??
      props?.municipio ??
      props?.city ??
      ''
  );
}

function resolveMunicipalityIbgeCode(props?: GeoJSON.GeoJsonProperties): number | null {
  if (!props) return null;
  const candidates = [
    props.CD_MUN,
    props.cd_mun,
    props.COD_IBGE,
    props.cod_ibge,
    props.IBGE,
    props.ibge,
    props.id,
    props.code,
  ];
  for (const raw of candidates) {
    const digits = String(raw ?? '').replace(/\D/g, '');
    if (digits.length >= 6) {
      const parsed = Number.parseInt(digits.slice(0, 7), 10);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

/**
 * O hit renderizado define qual município o usuário enxergou. Depois recupera
 * a feature completa do GeoJSON bruto, pois o Mapbox pode devolver geometria
 * recortada por tile em `queryRenderedFeatures`.
 */
function resolveFullMunicipalityFromRenderedHit(
  rendered: GeoJSON.Feature,
  fullCollection: GeoJSON.FeatureCollection
): GeoJSON.Feature {
  const renderedCode = resolveMunicipalityIbgeCode(rendered.properties);
  if (renderedCode != null) {
    const byCode = fullCollection.features.find(
      (feature) => resolveMunicipalityIbgeCode(feature.properties) === renderedCode
    );
    if (byCode) return byCode;
  }

  const renderedName = normalizeText(municipalityNameFromProperties(rendered.properties));
  if (renderedName) {
    const byName = fullCollection.features.find(
      (feature) => normalizeText(municipalityNameFromProperties(feature.properties)) === renderedName
    );
    if (byName) return byName;
  }
  return rendered;
}

function parseUfFromShortCode(shortCode: unknown): string | null {
  const raw = String(shortCode ?? '').toUpperCase();
  const m = raw.match(/^BR-([A-Z]{2})/);
  return m?.[1] ?? null;
}

function resolveStateCode(props?: GeoJSON.GeoJsonProperties): string | null {
  const sigla = String(props?.sigla ?? '').toUpperCase();
  if (UF_TO_IBGE_CODE[sigla]) return sigla;
  const hasc = String(props?.code_hasc ?? '').toUpperCase();
  const hascUf = hasc.startsWith('BR.') ? hasc.slice(3) : '';
  if (UF_TO_IBGE_CODE[hascUf]) return hascUf;
  return null;
}

function cityLabelLayerIds(m: mapboxgl.Map): string[] {
  const layers = m.getStyle().layers ?? [];
  return layers
    .filter(isCityLabelLayer)
    .map((layer) => layer.id);
}

type MapStyleMode = 'default' | 'satellite' | 'dark' | 'standardWarm' | 'standardCool' | 'custom';

const MAP_STYLE_URL: Record<MapStyleMode, string> = {
  default: MAPBOX_CONFIG.styles.default,
  satellite: MAPBOX_CONFIG.styles.satellite,
  dark: MAPBOX_CONFIG.styles.dark,
  standardWarm: MAPBOX_CONFIG.styles.standardWarm,
  standardCool: MAPBOX_CONFIG.styles.standardCool,
  custom: MAPBOX_CONFIG.styles.custom,
};

const MAP_LAYOUT_OPTIONS: {
  id: MapStyleMode;
  label: string;
  caption: string;
  previewClass: string;
}[] = [
  {
    id: 'default',
    label: 'Mapa claro (Light)',
    caption: 'Claro',
    previewClass: 'bg-gradient-to-br from-sky-100 via-emerald-100 to-blue-200',
  },
  {
    id: 'dark',
    label: 'Mapa escuro (Dark)',
    caption: 'Dark',
    previewClass: 'bg-gradient-to-br from-slate-950 via-slate-700 to-blue-950',
  },
  {
    id: 'satellite',
    label: 'Satélite com ruas',
    caption: 'Sat.',
    previewClass: 'bg-gradient-to-br from-emerald-950 via-lime-800 to-sky-900',
  },
  {
    id: 'standardWarm',
    label: 'Mapbox Standard (tema warm)',
    caption: 'Warm',
    previewClass: 'bg-gradient-to-br from-amber-100 via-orange-100 to-sky-200',
  },
  {
    id: 'standardCool',
    label: 'Mapbox Standard (tema cool)',
    caption: 'Cool',
    previewClass: 'bg-gradient-to-br from-cyan-100 via-blue-100 to-slate-200',
  },
  {
    id: 'custom',
    label: 'Bradesco',
    caption: 'Bradesco',
    previewClass: 'bg-gradient-to-br from-blue-700 via-sky-400 to-rose-500',
  },
];

type RegionSearchOption = {
  id: string;
  label: string;
  kind: 'estado' | 'municipio';
  feature: GeoJSON.Feature;
  uf?: string | null;
};

type PointSearchOption = {
  id: string;
  label: string;
  detail: string;
  kind: 'agencia' | 'loja';
  point: SqlMapPoint;
};

type SearchOption = RegionSearchOption | PointSearchOption | InssSearchOption;

function buildStateSearchOptions(statesFc: GeoJSON.FeatureCollection): RegionSearchOption[] {
  const options = statesFc.features
    .map((feature) => {
      const label = resolveStateName(feature.properties);
      const uf = resolveStateCode(feature.properties);
      const id = resolveStateId(feature.properties);
      if (!label || !id) return null;
      return {
        id: `state-${id}`,
        label,
        kind: 'estado' as const,
        feature,
        uf,
      };
    })
    .filter(Boolean) as RegionSearchOption[];
  return options.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function buildMunicipalitySearchOptions(
  municipalitiesFc: GeoJSON.FeatureCollection,
  stateUf: string | null
): RegionSearchOption[] {
  const options = municipalitiesFc.features
    .map((feature, index) => {
      const name = municipalityNameFromProperties(feature.properties);
      if (!name) return null;
      return {
        id: `muni-${stateUf ?? 'uf'}-${index}-${normalizeText(name)}`,
        label: name,
        kind: 'municipio' as const,
        feature,
        uf: stateUf,
      };
    })
    .filter(Boolean) as RegionSearchOption[];
  return options.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function canSelectProductionMunicipality(
  scope: ProductionNavigationScope | null,
  state: string | null,
  feature: GeoJSON.Feature
) {
  if (!scope) return true;
  const code = municipalityCodeFromProperties(feature.properties);
  return scope.allowsMunicipality(code) && (!state || !!code?.startsWith(UF_TO_IBGE_CODE[state]));
}

function filterMunicipalitySearchOptions(
  municipalitiesFc: GeoJSON.FeatureCollection,
  query: string,
  limit: number,
  scope: ProductionNavigationScope | null,
  state: string | null
): RegionSearchOption[] {
  const q = normalizeText(query);
  if (q.length < 2) return [];
  const options = municipalitiesFc.features
    .map((feature, index) => {
      const name = municipalityNameFromProperties(feature.properties);
      if (!name || !normalizeText(name).includes(q)) return null;
      if (!canSelectProductionMunicipality(scope, state, feature)) return null;
      return {
        id: `muni-br-${index}-${normalizeText(name)}`,
        label: name,
        kind: 'municipio' as const,
        feature,
        uf: String(feature.properties?.heatUf ?? '').trim().toUpperCase() || null,
      };
    })
    .filter(Boolean) as RegionSearchOption[];
  return options.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')).slice(0, limit);
}

function filterAgencySearchOptions(
  points: SqlMapPoint[],
  query: string,
  limit: number
): PointSearchOption[] {
  const q = normalizeText(query);
  if (q.length < 2) return [];

  return points
    .map((point) => {
      const codAg = String(point.codAg ?? '').trim();
      const normalizedCode = normalizeText(codAg);
      const normalizedName = normalizeText(point.nome);
      if (!normalizedCode.includes(q) && !normalizedName.includes(q)) return null;

      const rank =
        normalizedCode === q
          ? 0
          : normalizedCode.startsWith(q)
            ? 1
            : normalizedName.startsWith(q)
              ? 2
              : 3;
      return {
        option: {
          id: `search-agency-${point.id}`,
          label: point.nome,
          detail:
            [codAg, [point.municipio, point.uf].filter(Boolean).join('/')]
              .filter(Boolean)
              .join(' · ') || 'Identificação não informada',
          kind: 'agencia' as const,
          point,
        },
        rank,
      };
    })
    .filter((entry): entry is Exclude<typeof entry, null> => entry != null)
    .sort(
      (a, b) =>
        a.rank - b.rank || a.option.label.localeCompare(b.option.label, 'pt-BR')
    )
    .slice(0, limit)
    .map((entry) => entry.option);
}

function buildStoreSearchOptions(points: SqlMapPoint[]): PointSearchOption[] {
  return points.map((point) => {
    const chaveLoja = String(point.chaveLoja ?? '').trim();
    const location = [point.municipio, point.uf].filter(Boolean).join('/');
    const code = chaveLoja;
    return {
      id: `search-store-${point.id}`,
      label: point.nome,
      detail: [code, location].filter(Boolean).join(' · ') || 'Identificação não informada',
      kind: 'loja',
      point,
    };
  });
}

function fitMapToRegionFeature(
  m: mapboxgl.Map,
  feature: GeoJSON.Feature,
  kind: RegionSearchOption['kind']
) {
  const bounds = featureBounds(feature);
  if (!bounds) return;
  const fit =
    kind === 'estado'
      ? { padding: 64, maxZoom: 7.8, duration: 700 }
      : { padding: 52, maxZoom: 11.5, duration: 700 };
  try {
    m.fitBounds(bounds, fit);
  } catch {
    /* ignore */
  }
}

function hasPanelHierarchyFilter(filter: SqlHierarchyFilter | null | undefined): boolean {
  if (!filter) return false;
  return Object.values(filter).some((v) => v != null && Number.isFinite(Number(v)) && Number(v) > 0);
}

function parseOverlaySeatHierarchyKey(key: string | null): SqlHierarchyFilter | null {
  if (!key) return null;
  try {
    const parsed = JSON.parse(key) as SqlHierarchyFilter;
    return hasPanelHierarchyFilter(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Painel tem prioridade; senão usa o filtro definido por clique na sede (bolinha) no mapa. */
function resolveCompareScopeHierarchy(
  panel: SqlHierarchyFilter | null | undefined,
  overlayKey: string | null
): SqlHierarchyFilter | null {
  if (isCompareScopeHierarchy(panel)) return panel!;
  const overlay = parseOverlaySeatHierarchyKey(overlayKey);
  return isCompareScopeHierarchy(overlay) ? overlay : null;
}

function resolveSeatPointsFetchHierarchy(
  panel: SqlHierarchyFilter | null | undefined,
  overlayKey: string | null
): SqlHierarchyFilter | null | undefined {
  if (isCompareScopeHierarchy(panel)) return panel;
  const overlay = parseOverlaySeatHierarchyKey(overlayKey);
  if (overlay) return overlay;
  return panel ?? null;
}

/** Distância máxima das lojas cinzas até a rota: 20 km para cada lado. */
const PLANNER_ROUTE_PREFETCH_MARGIN_KM = 8;
const PLANNER_ROUTE_PREFETCH_LIMIT = 800;
const PLANNER_ROUTE_DETAIL_LIMIT = 420;
const PLANNER_ROUTE_ENDPOINT_LIMIT = 200;
const PLANNER_ROUTE_MAX_VISIBLE_STORES = 300;
const HIDDEN_OVERLAY_SOURCE_SIGNATURE = '__hidden__';
const EMPTY_PLANNER_SELECTED_STORE_IDS: string[] = [];

const REDUCE_MAP_VISUAL_LOAD = (() => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const hasLimitedCpu = Number.isFinite(navigator.hardwareConcurrency) && navigator.hardwareConcurrency <= 4;
  const hasLimitedMemory = Number.isFinite(deviceMemory) && Number(deviceMemory) <= 4;
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return hasLimitedCpu || hasLimitedMemory || prefersReducedMotion;
})();

function overlayPointCacheKey(point: SqlMapPoint): string {
  const id = String(point.id ?? '').trim();
  if (id) return id;
  const cod = String(point.codAg ?? '').trim();
  if (cod) return `cod-${cod}`;
  return `${point.lngLat[0]}:${point.lngLat[1]}`;
}

function mergeOverlayPointsIntoCache(cache: Map<string, SqlMapPoint>, incoming: SqlMapPoint[]): void {
  for (const p of incoming) {
    cache.set(overlayPointCacheKey(p), p);
  }
}

function overlayPointsSignature(points: SqlMapPoint[]): string {
  if (points.length === 0) return '0';
  // Inclui a cor: só o id não detecta mudança de paleta (ex.: variação por GC III).
  const ids = points
    .map((p) =>
      [
        p.id,
        p.nome,
        p.kind,
        p.lngLat.join(','),
        p.chaveLoja,
        p.codAg,
        p.enderecoFormatado,
        p.nomeAg,
        p.descSupervisao,
        p.gerenteComercial,
        p.orgaoPagador,
        p.personName,
        p.warName,
        p.email,
        p.seatColor,
        p.kind === 'supervisor' ? p.uf : '',
        p.dataEncerramentoBacen,
        p.statusTablet,
        p.dataBloqueio,
        p.motivoBloqueio,
        p.tipoPosto,
        p.segmento,
        p.dataUltimaTransacao,
        p.dataInauguracaoLoja,
        p.cieloM0,
        p.cieloFaturamentoM0,
        p.cieloHistorico,
        p.creditoM0,
        p.negocioM0,
        p.ativoPadeM0,
        p.propostaValor,
        p.checklist,
      ].join('#')
    )
    .sort();
  return `${points.length}|${ids.join('|')}`;
}

function hierarchyFilterSignature(filter: SqlHierarchyFilter | null | undefined): string {
  if (!filter) return '';
  return [
    filter.chaveGerenciaArea,
    filter.chaveCoordenacao,
    filter.chaveSupervisao,
    filter.direReg,
    filter.codGerReg,
    filter.codGerArea,
    filter.codCoord,
    filter.codSupervisao,
    filter.codAg,
  ]
    .map((value) => value ?? '')
    .join('|');
}

function tutorialStoreScore(point: SqlMapPoint): number {
  return [
    point.chaveLoja,
    point.codAg,
    point.nomeAg,
    point.descSupervisao,
    point.gerenteComercial,
    point.statusTablet,
    point.tipoPosto,
    point.segmento,
    point.dataUltimaTransacao,
    point.checklist,
  ].filter((value) => value != null && String(value).trim() !== '').length;
}

function tutorialPointCluster(
  points: SqlMapPoint[],
  anchor: SqlMapPoint | null,
  limit = 7,
): SqlMapPoint[] {
  if (points.length <= limit) return points;
  const center = anchor ?? points[0];
  return [...points]
    .sort((a, b) => {
      const distanceA =
        (a.lngLat[0] - center.lngLat[0]) ** 2 + (a.lngLat[1] - center.lngLat[1]) ** 2;
      const distanceB =
        (b.lngLat[0] - center.lngLat[0]) ** 2 + (b.lngLat[1] - center.lngLat[1]) ** 2;
      return distanceA - distanceB;
    })
    .slice(0, limit);
}

/** Escolhe uma loja que realmente está desenhada/visível no viewport do mapa. */
function pickVisibleTutorialStore(
  mapInstance: mapboxgl.Map,
  points: SqlMapPoint[],
  preferred: SqlMapPoint | null,
): SqlMapPoint | null {
  if (points.length === 0) return null;
  const byId = new Map(points.map((point) => [point.id, point]));
  const byChave = new Map(
    points.flatMap((point) => {
      const chave = String(point.chaveLoja ?? '').trim();
      return chave ? [[chave, point] as const] : [];
    }),
  );

  const width = mapInstance.getContainer().clientWidth;
  const height = mapInstance.getContainer().clientHeight;
  const pad = 56;
  let visible: SqlMapPoint[] = [];
  const layerId = 'region-overlay-lojas-cir';
  if (mapInstance.getLayer(layerId) && width > pad * 2 && height > pad * 2) {
    const hits = mapInstance.queryRenderedFeatures(
      [
        [pad, pad],
        [width - pad, height - pad],
      ],
      { layers: [layerId] },
    );
    const seen = new Set<string>();
    for (const feature of hits) {
      const id = String(feature.properties?.id ?? '');
      const chave = String(feature.properties?.chave_loja ?? '').trim();
      const match = (id ? byId.get(id) : null) ?? (chave ? byChave.get(chave) : null);
      if (!match || seen.has(match.id)) continue;
      seen.add(match.id);
      visible.push(match);
    }
  }

  if (visible.length === 0) {
    visible = points.filter((point) => {
      const projected = mapInstance.project(point.lngLat);
      return (
        Number.isFinite(projected.x)
        && Number.isFinite(projected.y)
        && projected.x >= pad
        && projected.y >= pad
        && projected.x <= width - pad
        && projected.y <= height - pad
      );
    });
  }

  if (visible.length === 0) return preferred ?? points[0] ?? null;

  if (preferred) {
    const preferredVisible = visible.find(
      (point) =>
        point.id === preferred.id
        || (
          String(point.chaveLoja ?? '').trim() !== ''
          && String(point.chaveLoja ?? '').trim() === String(preferred.chaveLoja ?? '').trim()
        ),
    );
    if (preferredVisible) return preferredVisible;
  }

  return [...visible].sort((a, b) => tutorialStoreScore(b) - tutorialStoreScore(a))[0] ?? null;
}

function waitForMapIdle(mapInstance: mapboxgl.Map, timeoutMs = 1400): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      mapInstance.off('idle', finish);
      resolve();
    };
    mapInstance.once('idle', finish);
    window.setTimeout(finish, timeoutMs);
  });
}

interface TutorialMapFocusOverlayProps {
  mapInstance: mapboxgl.Map | null;
  points: SqlMapPoint[];
  kind: 'agency' | 'store';
}

const TutorialMapFocusOverlay: React.FC<TutorialMapFocusOverlayProps> = ({
  mapInstance,
  points,
  kind,
}) => {
  const [screenPoints, setScreenPoints] = useState<Array<{ id: string; x: number; y: number }>>([]);
  const [size, setSize] = useState({ width: 1, height: 1 });

  useEffect(() => {
    if (!mapInstance || points.length === 0) {
      setScreenPoints([]);
      return;
    }
    const update = () => {
      const container = mapInstance.getContainer();
      setSize({ width: container.clientWidth || 1, height: container.clientHeight || 1 });
      setScreenPoints(points.map((point) => {
        const projected = mapInstance.project(point.lngLat);
        return { id: point.id, x: projected.x, y: projected.y };
      }));
    };
    mapInstance.on('move', update);
    mapInstance.on('resize', update);
    update();
    return () => {
      mapInstance.off('move', update);
      mapInstance.off('resize', update);
    };
  }, [mapInstance, points]);

  if (screenPoints.length === 0) return null;
  const radius = kind === 'store' ? 30 : 34;
  return (
    <svg
      className="tutorial-map-focus-overlay"
      viewBox={`0 0 ${size.width} ${size.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <mask id="tutorial-map-focus-mask">
          <rect width={size.width} height={size.height} fill="white" />
          {screenPoints.map((point) => (
            <circle key={point.id} cx={point.x} cy={point.y} r={radius} fill="black" />
          ))}
        </mask>
      </defs>
      <rect
        width={size.width}
        height={size.height}
        fill="#020617"
        fillOpacity={kind === 'store' ? 0.74 : 0.58}
        mask="url(#tutorial-map-focus-mask)"
      />
      {screenPoints.map((point) => (
        <circle
          key={point.id}
          className="tutorial-map-focus-ring"
          cx={point.x}
          cy={point.y}
          r={radius + 3}
        />
      ))}
    </svg>
  );
};

interface TutorialMapCursorProps {
  mapInstance: mapboxgl.Map | null;
  point: SqlMapPoint;
  run: number;
  label?: string;
}

/** Ponta do ícone MousePointer2 (aprox.). */
const TUTORIAL_CURSOR_TIP_X = 6;
const TUTORIAL_CURSOR_TIP_Y = 4;
const TUTORIAL_CURSOR_BEAM_RADIUS = 100;
const TUTORIAL_CURSOR_HOLD_START_MS = 900;
const TUTORIAL_CURSOR_TRAVEL_MS = 5200;
const TUTORIAL_CURSOR_SETTLE_MS = 500;

function tutorialCursorEase(t: number) {
  // smootherstep — acelera/desacelera bem suave
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Curva cúbica de Bézier (mais curvilínea que a quadrática). */
function tutorialCursorCubic(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
) {
  const u = 1 - t;
  return (
    u * u * u * p0
    + 3 * u * u * t * p1
    + 3 * u * t * t * p2
    + t * t * t * p3
  );
}

type TutorialCursorFrame = {
  tipX: number;
  tipY: number;
  targetX: number;
  targetY: number;
  opacity: number;
  pressed: boolean;
};

const TutorialMapCursor: React.FC<TutorialMapCursorProps> = ({ mapInstance, point, run, label }) => {
  const [frame, setFrame] = useState<TutorialCursorFrame | null>(null);
  const host = mapInstance?.getContainer() ?? null;
  const targetLabel = (label ?? point.nome ?? 'Loja').trim() || 'Loja';

  useEffect(() => {
    if (!mapInstance) {
      setFrame(null);
      return;
    }

    let cancelled = false;
    let raf = 0;
    let tries = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const holdMs = reducedMotion ? 250 : TUTORIAL_CURSOR_HOLD_START_MS;
    const travelMs = reducedMotion ? 1400 : TUTORIAL_CURSOR_TRAVEL_MS;
    const totalMs = holdMs + travelMs + (reducedMotion ? 160 : TUTORIAL_CURSOR_SETTLE_MS);

    const measure = () => {
      const container = mapInstance.getContainer();
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width < 120 || height < 120) return null;
      const projected = mapInstance.project(point.lngLat);
      if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y)) return null;
      // Fora da área útil = loja ainda não projetada direito.
      if (
        projected.x < -40
        || projected.y < -40
        || projected.x > width + 40
        || projected.y > height + 40
      ) {
        return null;
      }
      return { width, height, targetX: projected.x, targetY: projected.y };
    };

    const startCorner = (width: number, height: number, targetX: number, targetY: number) => {
      const inset = 40;
      // Sempre um canto real da tela do mapa — nunca perto do centro.
      const corners = [
        { x: inset, y: height - inset, id: 'bl' },
        { x: width - inset, y: height - inset, id: 'br' },
        { x: inset, y: inset, id: 'tl' },
        { x: width - inset, y: inset, id: 'tr' },
      ] as const;
      return corners.reduce((best, corner) => {
        const dist = (corner.x - targetX) ** 2 + (corner.y - targetY) ** 2;
        const bestDist = (best.x - targetX) ** 2 + (best.y - targetY) ** 2;
        return dist > bestDist ? corner : best;
      });
    };

    const runAnimation = (initial: NonNullable<ReturnType<typeof measure>>) => {
      const start = startCorner(
        initial.width,
        initial.height,
        initial.targetX,
        initial.targetY,
      );
      const dx = initial.targetX - start.x;
      const dy = initial.targetY - start.y;
      const len = Math.hypot(dx, dy) || 1;
      // Normal perpendicular → arco bem marcado no caminho.
      const nx = -dy / len;
      const ny = dx / len;
      const bulge = Math.min(168, Math.max(72, len * 0.38));
      const c1 = {
        x: start.x + dx * 0.25 + nx * bulge,
        y: start.y + dy * 0.25 + ny * bulge,
      };
      const c2 = {
        x: start.x + dx * 0.7 + nx * bulge * 0.45,
        y: start.y + dy * 0.7 + ny * bulge * 0.45,
      };

      // Primeiro frame JÁ no canto — sem depender de ref/rAF posterior.
      setFrame({
        tipX: start.x,
        tipY: start.y,
        targetX: initial.targetX,
        targetY: initial.targetY,
        opacity: 1,
        pressed: false,
      });

      const startedAt = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const live = measure();
        const targetX = live?.targetX ?? initial.targetX;
        const targetY = live?.targetY ?? initial.targetY;
        const elapsed = now - startedAt;

        if (elapsed <= holdMs) {
          setFrame({
            tipX: start.x,
            tipY: start.y,
            targetX,
            targetY,
            opacity: 1,
            pressed: false,
          });
          raf = window.requestAnimationFrame(tick);
          return;
        }

        const travelElapsed = elapsed - holdMs;
        const travelT = Math.min(1, travelElapsed / travelMs);
        const eased = tutorialCursorEase(travelT);
        setFrame({
          tipX: tutorialCursorCubic(start.x, c1.x, c2.x, targetX, eased),
          tipY: tutorialCursorCubic(start.y, c1.y, c2.y, targetY, eased),
          targetX,
          targetY,
          opacity: 1,
          pressed: travelT >= 1 && travelElapsed < travelMs + 280,
        });

        if (elapsed < totalMs) {
          raf = window.requestAnimationFrame(tick);
        }
      };

      raf = window.requestAnimationFrame(tick);
    };

    const boot = () => {
      if (cancelled) return;
      const initial = measure();
      if (!initial) {
        if (tries < 50) {
          tries += 1;
          window.setTimeout(boot, 60);
        }
        return;
      }
      runAnimation(initial);
    };

    // Garante que o easeTo do mapa já estabilizou antes de medir.
    window.setTimeout(boot, 80);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      setFrame(null);
    };
  }, [mapInstance, point.lngLat[0], point.lngLat[1], point.id, run]);

  if (!host || !frame) return null;

  return createPortal(
    <div className="tutorial-map-cursor-stage" aria-hidden="true">
      <div
        className="tutorial-map-cursor-target"
        style={{ left: frame.targetX, top: frame.targetY }}
      >
        <span className="tutorial-map-cursor-target-ring" />
        <span className="tutorial-map-cursor-target-dot" />
        <span className="tutorial-map-cursor-target-label">{targetLabel}</span>
      </div>

      <div
        className="tutorial-map-cursor-beam"
        style={{
          left: frame.tipX - TUTORIAL_CURSOR_BEAM_RADIUS,
          top: frame.tipY - TUTORIAL_CURSOR_BEAM_RADIUS,
          width: TUTORIAL_CURSOR_BEAM_RADIUS * 2,
          height: TUTORIAL_CURSOR_BEAM_RADIUS * 2,
          opacity: frame.opacity,
        }}
      />

      <div
        className={`tutorial-map-cursor${frame.pressed ? ' tutorial-map-cursor--pressed' : ''}`}
        style={{
          left: frame.tipX - TUTORIAL_CURSOR_TIP_X,
          top: frame.tipY - TUTORIAL_CURSOR_TIP_Y,
          opacity: frame.opacity,
        }}
      >
        <MousePointer2 className="tutorial-map-cursor-icon" />
        {frame.pressed ? <span className="tutorial-map-cursor-ripple" /> : null}
      </div>
    </div>,
    host,
  );
};

interface MapComponentProps {
  mapMarkers: MarcadorMapa[];
  storeStatusBadgesVisible?: boolean;
  onStoreStatusBadgesVisibilityChange?: (visible: boolean) => void;
  hierarchyFilter?: SqlHierarchyFilter | null;
  fitInitialAgencyScope?: boolean;
  initialTerritoryRole?: 'admin' | 'gerente_area' | 'coordenador' | 'supervisor';
  territoryFocusTick?: number;
  productionHeatmapActive?: boolean;
  productionHeatmapScope?: ProductionNavigationScope | null;
  returnToTerritoryOnHeatmapExit?: boolean;
  productionHeatmapRows?: ProductionHeatmapRow[];
  productionHeatmapScale?: ProductionQuantileScale;
  productionHeatmapMetric?: ProductionHeatmapMetric | null;
  productionHeatmapPeriod?: number | null;
  productionHeatmapUf?: string | null;
  productionHeatmapSummary?: ProductionHeatmapPanelSummary | null;
  /** No escopo Brasil: 'estado' pinta o polígono do estado; 'municipio' desenha a malha municipal. */
  productionHeatmapLevel?: 'estado' | 'municipio';
  productionHeatmapStateRows?: Array<{
    uf: string;
    value: number;
    producingStores: number;
    municipalitiesWithData: number;
  }>;
  onProductionHeatmapStateChange?: (uf: string, label: string) => void;
  onProductionMunicipalityLabelChange?: (label: string | null) => void;
  onProductionHeatmapRequest?: (scope?: { uf: string; label: string; municipalityCode?: string; municipalityName?: string }) => void;
  productionHeatmapMunicipalityCode?: string | null;
  /** Painel lateral de lojas do heatmap expandido (para recentrar controles no Index). */
  onProductionStoresPanelExpandedChange?: (expanded: boolean) => void;
  productionMunicipalitiesRequest?: number;
  /** Roteiro de visitas ativo (linha + paradas numeradas no mapa). */
  visitRoute?: VisitRoute | null;
  selectedVisitStopId?: number | null;
  onVisitStopSelect?: (stopId: number) => void;
  /** Comparação operacional ou histórica, separada da rota individual editável. */
  visitRouteMapItems?: VisitRouteMapItem[];
  selectedVisitRouteId?: string | null;
  selectedVisitRouteStopKey?: string | null;
  onVisitRouteMapFeatureSelect?: (feature: VisitRouteMapFeatureClick) => void;
  visitRouteMapFitTick?: number;
  teamNowView?: TeamNowMapView | null;
  selectedTeamNowIds?: string[];
  onTeamNowSelect?: (ids: string[]) => void;
  /** Comando de foco da câmera: `stopId` null enquadra o roteiro inteiro. */
  visitFocus?: { tick: number; stopId: number | null } | null;
  /** Modo "Comparar áreas das supervisões" (controlado pelo pai, ex. painel Navegar). */
  compareSupervisionAreas?: boolean;
  onCompareSupervisionAreasChange?: (active: boolean) => void;
  /** Incrementado pelo painel Navegar a cada "Comparar áreas no mapa" (pipeline único). */
  compareApplyTick?: number;
  /** "Todos" em GG e GC III no painel: compara as áreas de toda a estrutura. */
  compareAllTerritory?: boolean;
  plannerMode?: boolean;
  /** Incrementado ao gerar oportunidades para desmarcar as camadas gerais do mapa. */
  plannerGenerationTick?: number;
  onPlannerTerritorySelect?: (territory: string) => void;
  plannerAgencyFocus?: {
    tick: number;
    id: string;
    nome: string;
    codAg: string;
    lngLat: [number, number];
    enderecoFormatado?: string;
  } | null;
  plannerRouteAgencies?: {
    origin: {
      id: string;
      nome: string;
      codAg?: string;
      lngLat: [number, number];
      enderecoFormatado?: string;
    };
    destination: {
      id: string;
      nome: string;
      codAg?: string;
      lngLat: [number, number];
      enderecoFormatado?: string;
    };
  } | null;
  plannerTerritoryFocus?: {
    center: [number, number];
    radiusKm: number;
  } | null;
  plannerSelectedStoreIds?: string[];
  plannerVisibleStoreIds?: string[] | null;
  plannerOpportunityFocus?: {
    tick: number;
    id: string;
    lngLat: [number, number];
  } | null;
  plannerHoveredStoreId?: string | null;
  plannerStoreClassifications?: Record<string, 'alta' | 'media' | 'baixa'>;
  plannerResultsPanelExpanded?: boolean;
  treatmentPanelOpen?: boolean;
  /** Sidebar de gestão aberta à esquerda; desloca a busca do mapa no desktop. */
  leftManagementPanelExpanded?: boolean;
  padePortfolioState?: PadePortfolioMapState | null;
  onShowPadeStores?: () => void;
  teamRouteMapState?: TeamRouteMapState | null;
  onTeamRouteMapSelect?: (selection: TeamRouteMapSelection) => void;
  onTeamRouteMapError?: (message: string | null) => void;
  onPadePlaceSelect?: (place: PadePlaceSelection | null) => void;
  onPadeMapError?: (message: string | null) => void;
  territoryState?: TerritoryMapState | null;
  territoryFocus?: TerritoryFocus | null;
  territoryPanelActive?: boolean;
  onTerritorySharedSelect?: (shared: SharedTerritory | null) => void;
  onTerritorySelect?: (key: number) => void;
  onTerritoryMapError?: (message: string | null) => void;
  onPlannerStoresChange?: (points: SqlMapPoint[]) => void;
  onPlannerStoresLoadingChange?: (loading: boolean) => void;
  distanceAnalysisMode?: boolean;
  onDistanceAnalysisPointSelect?: (point: DistanceAnalysisMapPoint) => void;
  /** Painéis flutuantes do Navegar (abaixo da UI do mapa: busca, AG, lojas, equipe). */
  navigatorOverlays?: React.ReactNode;
}

const COMMERCIAL_TEAM_LEVEL_OPTIONS: Array<{ id: CommercialTeamLevel; label: string }> = [
  { id: 'supervisor', label: COMMERCIAL_TEAM_LEVEL_LABEL.supervisor },
  { id: 'coordenador', label: COMMERCIAL_TEAM_LEVEL_LABEL.coordenador },
  { id: 'gerente_area', label: COMMERCIAL_TEAM_LEVEL_LABEL.gerente_area },
];

type StoreSegmentKey = 'varejo' | 'grandes_redes' | 'exclusivo' | 'casas_bahia';

const STORE_SEGMENT_OPTIONS: Array<{ id: StoreSegmentKey; label: string }> = [
  { id: 'varejo', label: 'Varejo' },
  { id: 'grandes_redes', label: 'Grandes Redes' },
  { id: 'exclusivo', label: 'Exclusivo' },
  { id: 'casas_bahia', label: 'Casas Bahia' },
];

function seatBaseHue(chaveGerenciaArea: number | null | undefined): number {
  if (!Number.isFinite(Number(chaveGerenciaArea))) return 220;
  return (Math.abs(Number(chaveGerenciaArea)) * 47) % 360;
}

/** Deslocamentos de matiz por GC III dentro da mesma gerência — diferença evidente, mesma família. */
const SEAT_COORD_HUE_OFFSETS = [0, 32, -32, 58, -58, 84, -84] as const;

function seatCoordHueOffset(coordIndex: number | null | undefined): number {
  if (coordIndex == null || !Number.isFinite(coordIndex)) return 0;
  return SEAT_COORD_HUE_OFFSETS[Math.abs(Math.trunc(coordIndex)) % SEAT_COORD_HUE_OFFSETS.length];
}

/**
 * Índice estável de cada GC III por gerência (ordenado pela chave),
 * para atribuir cores distintas dentro da paleta da GG.
 */
function buildCoordColorIndexByGa(points: Array<{
  chaveGerenciaArea?: number | null;
  chaveCoordenacao?: number | null;
  chaveEntidade?: number | null;
  commercialLevel?: string | null;
}>): Map<string, number> {
  const byGa = new Map<number, Set<number>>();
  for (const point of points) {
    const ga = Number(point.chaveGerenciaArea);
    if (!Number.isFinite(ga) || ga <= 0) continue;
    let coord = Number(point.chaveCoordenacao);
    if ((!Number.isFinite(coord) || coord <= 0) && point.commercialLevel === 'coordenador') {
      coord = Number(point.chaveEntidade);
    }
    if (!Number.isFinite(coord) || coord <= 0) continue;
    let set = byGa.get(ga);
    if (!set) {
      set = new Set();
      byGa.set(ga, set);
    }
    set.add(Math.trunc(coord));
  }
  const index = new Map<string, number>();
  for (const [ga, coords] of byGa) {
    [...coords]
      .sort((a, b) => a - b)
      .forEach((coord, i) => {
        index.set(`${ga}:${coord}`, i);
      });
  }
  return index;
}

function resolvePointCoordKey(point: {
  chaveGerenciaArea?: number | null;
  chaveCoordenacao?: number | null;
  chaveEntidade?: number | null;
  commercialLevel?: string | null;
}): { ga: number | null; coord: number | null } {
  const gaRaw = Number(point.chaveGerenciaArea);
  const ga = Number.isFinite(gaRaw) && gaRaw > 0 ? Math.trunc(gaRaw) : null;
  let coord = Number(point.chaveCoordenacao);
  if ((!Number.isFinite(coord) || coord <= 0) && point.commercialLevel === 'coordenador') {
    coord = Number(point.chaveEntidade);
  }
  return {
    ga,
    coord: Number.isFinite(coord) && coord > 0 ? Math.trunc(coord) : null,
  };
}

/**
 * Cor da sede: matiz base da gerência + variação por GC III.
 * GG usa só a cor da gerência; GC III sempre varia por coordenação.
 * GC (supervisor) só herda a variante do GC III quando o detalhe da coordenação está ativo.
 */
function seatColorByLevel(
  chaveGerenciaArea: number | null | undefined,
  level: CommercialTeamLevel | string | null | undefined,
  chaveCoordenacao?: number | null,
  coordIndex?: number | null,
  options?: { varySupervisorByCoord?: boolean }
): string {
  const baseHue = seatBaseHue(chaveGerenciaArea);
  const varySupervisor = options?.varySupervisorByCoord === true;
  const useCoordShift =
    level === 'coordenador' || (level === 'supervisor' && varySupervisor);
  const hue = useCoordShift
    ? (baseHue + seatCoordHueOffset(coordIndex) + 360) % 360
    : baseHue;
  // Saturação um pouco maior nas variantes de GC III para reforçar a diferença visual.
  const sat =
    useCoordShift && coordIndex != null && coordIndex > 0
      ? 78
      : 72;
  const light =
    level === 'gerente_area' ? 44 : level === 'coordenador' ? 52 : level === 'supervisor' ? 66 : 60;
  return hslToHex(hue, sat, light);
}

function resolveStoreSegment(point: SqlMapPoint): StoreSegmentKey {
  const tipoPosto = normalizeText(point.tipoPosto);
  if (tipoPosto.includes('casas bahia')) return 'casas_bahia';
  if (tipoPosto.includes('grandes redes') || tipoPosto.includes('grande rede')) {
    return 'grandes_redes';
  }
  if (tipoPosto.includes('exclusivo')) return 'exclusivo';
  // Varejo = Tradicional + Ilha (rótulo já normalizado pelo backend ou valor bruto).
  if (
    tipoPosto.includes('varejo') ||
    tipoPosto.includes('tradicional') ||
    tipoPosto.includes('ilha')
  ) {
    return 'varejo';
  }

  // Compatibilidade com pontos antigos/mock que ainda não possuem TIPO_POSTO.
  const cod = String(point.codAg ?? '').trim();
  const id = point.id.trim().toLowerCase();
  const nome = point.nome.trim().toLowerCase();
  if (nome.includes('bahia') || id.includes('bahia')) return 'casas_bahia';
  const seedRaw = cod || id || nome || '0';
  let hash = 0;
  for (let i = 0; i < seedRaw.length; i += 1) {
    hash = (hash * 31 + seedRaw.charCodeAt(i)) % 9973;
  }
  const bucket = Math.abs(hash) % 4;
  return STORE_SEGMENT_OPTIONS[bucket].id;
}

/** Oportunidades do roteiro: somente Varejo (Tradicional + Ilhas). */
function isPlannerOpportunityStore(point: SqlMapPoint): boolean {
  return isStoreOpenForRoute(point) && resolveStoreSegment(point) === 'varejo';
}

const MapComponent: React.FC<MapComponentProps> = ({
  mapMarkers,
  storeStatusBadgesVisible = true,
  onStoreStatusBadgesVisibilityChange,
  hierarchyFilter: hierarchyFilterProp = null,
  fitInitialAgencyScope = false,
  initialTerritoryRole,
  territoryFocusTick = 0,
  productionHeatmapActive = false,
  productionHeatmapScope = null,
  returnToTerritoryOnHeatmapExit = false,
  productionHeatmapRows = [],
  productionHeatmapScale = { thresholds: [], ranges: [] },
  productionHeatmapMetric = null,
  productionHeatmapPeriod = null,
  productionHeatmapUf = null,
  productionHeatmapSummary = null,
  productionHeatmapLevel = 'municipio',
  productionHeatmapStateRows = [],
  onProductionHeatmapStateChange,
  onProductionMunicipalityLabelChange,
  onProductionHeatmapRequest,
  productionHeatmapMunicipalityCode = null,
  onProductionStoresPanelExpandedChange,
  productionMunicipalitiesRequest = 0,
  visitRoute = null,
  selectedVisitStopId = null,
  onVisitStopSelect,
  visitRouteMapItems = EMPTY_VISIT_ROUTE_MAP_ITEMS,
  selectedVisitRouteId = null,
  selectedVisitRouteStopKey = null,
  onVisitRouteMapFeatureSelect,
  visitRouteMapFitTick = 0,
  teamNowView = null,
  selectedTeamNowIds = [],
  onTeamNowSelect,
  visitFocus = null,
  compareSupervisionAreas: compareSupervisionAreasProp = false,
  onCompareSupervisionAreasChange,
  compareApplyTick = 0,
  compareAllTerritory = false,
  plannerMode = false,
  plannerGenerationTick = 0,
  onPlannerTerritorySelect,
  plannerAgencyFocus = null,
  plannerRouteAgencies = null,
  plannerTerritoryFocus = null,
  plannerSelectedStoreIds = EMPTY_PLANNER_SELECTED_STORE_IDS,
  plannerVisibleStoreIds = null,
  plannerOpportunityFocus = null,
  plannerHoveredStoreId = null,
  plannerStoreClassifications = {},
  plannerResultsPanelExpanded = false,
  treatmentPanelOpen = false,
  leftManagementPanelExpanded = false,
  padePortfolioState = null,
  onShowPadeStores,
  teamRouteMapState = null,
  onTeamRouteMapSelect,
  onTeamRouteMapError,
  onPadePlaceSelect,
  onPadeMapError,
  territoryState = null,
  territoryFocus = null,
  territoryPanelActive = false,
  onTerritorySharedSelect,
  onTerritorySelect,
  onTerritoryMapError,
  onPlannerStoresChange,
  onPlannerStoresLoadingChange,
  distanceAnalysisMode = false,
  onDistanceAnalysisPointSelect,
  navigatorOverlays,
}) => {
  // O pai pode recriar o objeto em qualquer render (por exemplo, ao arrastar um
  // painel). Mantém a referência estável enquanto os valores reais não mudarem,
  // evitando efeitos de mapa, setData e fetches redundantes.
  const hierarchyFilterStableRef = useRef<{
    signature: string;
    value: SqlHierarchyFilter | null;
  }>({
    signature: hierarchyFilterSignature(hierarchyFilterProp),
    value: hierarchyFilterProp,
  });
  const nextHierarchyFilterSignature = hierarchyFilterSignature(hierarchyFilterProp);
  if (hierarchyFilterStableRef.current.signature !== nextHierarchyFilterSignature) {
    hierarchyFilterStableRef.current = {
      signature: nextHierarchyFilterSignature,
      value: hierarchyFilterProp,
    };
  }
  const hierarchyFilter = hierarchyFilterStableRef.current.value;

  const mapContainer = useRef<HTMLDivElement>(null);
  const municipalityPreviewRef = useRef<mapboxgl.Popup | null>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const mapMarkersRef = useRef(mapMarkers);
  mapMarkersRef.current = mapMarkers;
  const onVisitStopSelectRef = useRef(onVisitStopSelect);
  onVisitStopSelectRef.current = onVisitStopSelect;
  const onVisitRouteMapFeatureSelectRef = useRef(onVisitRouteMapFeatureSelect);
  onVisitRouteMapFeatureSelectRef.current = onVisitRouteMapFeatureSelect;
  const onPlannerTerritorySelectRef = useRef(onPlannerTerritorySelect);
  onPlannerTerritorySelectRef.current = onPlannerTerritorySelect;
  const distanceAnalysisModeRef = useRef(distanceAnalysisMode);
  distanceAnalysisModeRef.current = distanceAnalysisMode;
  const onDistanceAnalysisPointSelectRef = useRef(onDistanceAnalysisPointSelect);
  onDistanceAnalysisPointSelectRef.current = onDistanceAnalysisPointSelect;
  const productionHeatmapActiveRef = useRef(productionHeatmapActive);
  productionHeatmapActiveRef.current = productionHeatmapActive;
  const productionHeatmapScopeRef = useRef(productionHeatmapScope);
  productionHeatmapScopeRef.current = productionHeatmapScope;
  // Sync via effect (abaixo): clique seta UF otimista; não sobrescrever com null no render.
  const productionHeatmapUfRef = useRef(productionHeatmapUf);
  const productionHeatmapMetricRef = useRef(productionHeatmapMetric);
  productionHeatmapMetricRef.current = productionHeatmapMetric;
  const productionHeatmapPeriodRef = useRef(productionHeatmapPeriod);
  productionHeatmapPeriodRef.current = productionHeatmapPeriod;
  const onProductionHeatmapStateChangeRef = useRef(onProductionHeatmapStateChange);
  onProductionHeatmapStateChangeRef.current = onProductionHeatmapStateChange;
  const productionHeatmapPopupRef = useRef<mapboxgl.Popup | null>(null);
  /** Faixas do termômetro selecionadas (índices 0–4). `null` = todas. */
  const [productionHeatmapClassFilter, setProductionHeatmapClassFilter] = useState<number[] | null>(
    null
  );
  /** Painel lateral de lojas/municípios do mapa de produção. */
  const [productionStoresPanelOpen, setProductionStoresPanelOpen] = useState(false);
  const [productionStoresPanelMinimized, setProductionStoresPanelMinimized] = useState(false);
  const [productionStoreMarkersEnabled, setProductionStoreMarkersEnabled] = useState(false);
  const [productionMarkerBandFilter, setProductionMarkerBandFilter] = useState<PlannerPriorityBand | null>(null);
  /** Município aberto no painel: markers + sem calor. */
  const [productionMunicipalityDetail, setProductionMunicipalityDetail] =
    useState<ProductionMunicipalityDetail | null>(null);
  /** Loja apontada no ranking lateral: destaque roxo somente no mapa. */
  const [productionHoveredStoreKey, setProductionHoveredStoreKey] = useState<string | null>(null);
  /** Pedido de seleção de município a partir do popup do mapa. */
  const [productionMunicipalitySelectRequest, setProductionMunicipalitySelectRequest] = useState<{
    row: ProductionHeatmapRow;
    tick: number;
  } | null>(null);
  const productionMunicipalitySelectTickRef = useRef(0);
  const lastProductionMunicipalitiesRequestRef = useRef(productionMunicipalitiesRequest);
  const requestProductionMunicipalitySelectRef = useRef<(row: ProductionHeatmapRow) => void>(
    () => undefined
  );
  const lastDistanceMapSelectionRef = useRef<{ key: string; at: number } | null>(null);
  const pendingProductionMunicipalityFocusRef = useRef<ProductionHeatmapRow | null>(null);
  const applyProductionMunicipalityCameraRef = useRef<(row: ProductionHeatmapRow) => boolean>(
    () => false
  );

  useEffect(() => {
    if (lastProductionMunicipalitiesRequestRef.current === productionMunicipalitiesRequest) return;
    lastProductionMunicipalitiesRequestRef.current = productionMunicipalitiesRequest;
    setProductionMunicipalitySelectRequest(null);
    setProductionStoresPanelOpen(true);
    setProductionStoresPanelMinimized(false);
  }, [productionMunicipalitiesRequest]);

  // Mantém UF otimista do clique até a prop do pai chegar (ou limpar de verdade).
  useEffect(() => {
    productionHeatmapUfRef.current = productionHeatmapUf;
  }, [productionHeatmapUf]);

  useEffect(() => {
    requestProductionMunicipalitySelectRef.current = (row: ProductionHeatmapRow) => {
      const scope = productionHeatmapScopeRef.current;
      if (scope && !scope.allowsMunicipality(row.municipalityCode)) return;
      setProductionStoresPanelOpen(true);
      setProductionStoresPanelMinimized(false);
      setProductionMunicipalitySelectRequest({
        row,
        tick: ++productionMunicipalitySelectTickRef.current,
      });
    };
  }, []);

  useEffect(() => {
    if (!productionHeatmapActive) {
      setProductionHeatmapClassFilter(null);
      setProductionStoresPanelOpen(false);
      setProductionStoresPanelMinimized(false);
      setProductionMunicipalityDetail(null);
      setProductionMunicipalitySelectRequest(null);
      setProductionStoreMarkersEnabled(false);
    }
  }, [productionHeatmapActive]);

  useEffect(() => {
    setProductionMarkerBandFilter(null);
  }, [productionHeatmapMetric?.id, productionHeatmapPeriod, productionHeatmapUf,
    productionHeatmapMunicipalityCode, productionMunicipalityDetail?.municipality?.municipalityCode,
    padePortfolioState?.portfolio.production?.indicator, padePortfolioState?.portfolio.production?.period,
    padePortfolioState?.productionView, padePortfolioState?.tick]);

  const visitRouteFitIdRef = useRef<string | null>(null);
  const visitRoutesFitSignatureRef = useRef<string | null>(null);
  const journeyRoute = useMemo(() => {
    if (visitRouteMapItems.length > 0) return null;
    if (!visitRoute) return null;
    const temporaryPlannerRoute =
      visitRoute.id.startsWith('planner-preview-') ||
      visitRoute.id.startsWith('planejado-');
    return !plannerMode && temporaryPlannerRoute ? null : visitRoute;
  }, [plannerMode, visitRoute, visitRouteMapItems.length]);
  const { toast } = useToast();
  const clickHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const stateClickHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const cityClickHandlerRef = useRef<((e: mapboxgl.MapMouseEvent) => void) | null>(null);
  const municipalityClickHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const selectStateFeatureRef = useRef<((feature: GeoJSON.Feature) => void) | null>(null);
  const selectMunicipalityFeatureRef = useRef<((feature: GeoJSON.Feature) => void) | null>(null);
  const municipiosCacheRef = useRef<Record<string, GeoJSON.FeatureCollection>>({});
  const municipiosPendingRef = useRef<Record<string, Promise<GeoJSON.FeatureCollection>>>({});
  const allMunicipalitiesFcRef = useRef<GeoJSON.FeatureCollection>({
    type: 'FeatureCollection',
    features: [],
  });
  const loadingAllMunicipalitiesRef = useRef(false);
  const loadingAllMunicipalitiesPromiseRef = useRef<Promise<GeoJSON.FeatureCollection> | null>(
    null
  );
  const loadAllMunicipalitiesRef = useRef<() => Promise<GeoJSON.FeatureCollection>>(async () => ({
    type: 'FeatureCollection',
    features: [],
  }));
  const productionHeatmapRowsRef = useRef(productionHeatmapRows);
  productionHeatmapRowsRef.current = productionHeatmapRows;
  const productionHeatmapScaleRef = useRef(productionHeatmapScale);
  productionHeatmapScaleRef.current = productionHeatmapScale;
  const loadMunicipiosByUfRef = useRef<
    (uf: string) => Promise<GeoJSON.FeatureCollection | null>
  >(async () => null);
  const paintProductionUfRequestRef = useRef(0);
  /** Municípios do UF atual (mesmo dado da fonte municipalities-context) para hit-test por polígono. */
  const municipalitiesFcRef = useRef<GeoJSON.FeatureCollection>({
    type: 'FeatureCollection',
    features: [],
  });
  /** GeoJSON municipal bruto (sem heatValue), para restaurar após coropleto. */
  const municipalitiesRawFcRef = useRef<GeoJSON.FeatureCollection>({
    type: 'FeatureCollection',
    features: [],
  });
  const selectedStateCodeRef = useRef<string | null>(null);
  const [selectedStateLabel, setSelectedStateLabel] = useState<string | null>(null);
  const [selectedStateFeature, setSelectedStateFeature] = useState<GeoJSON.Feature | null>(null);
  const [selectedCityLabel, setSelectedCityLabel] = useState<string | null>(null);
  const [selectedMunicipalityIbge, setSelectedMunicipalityIbge] = useState<number | null>(null);
  const [selectedMunicipalityFeature, setSelectedMunicipalityFeature] = useState<GeoJSON.Feature | null>(
    null
  );
  const [overlayAgencias, setOverlayAgencias] = useState(false);
  const [overlayInss, setOverlayInss] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [inssSearchSelection, setInssSearchSelection] = useState<{ id: string; tick: number } | null>(null);
  const plannerGenerationTickRef = useRef(plannerGenerationTick);
  plannerGenerationTickRef.current = plannerGenerationTick;
  const [overlaySupervisores, setOverlaySupervisores] = useState(false);
  const [territoryTeamVisibility, setTerritoryTeamVisibility] = useState<boolean | null>(null);
  const [commercialTeamMenuOpen, setCommercialTeamMenuOpen] = useState(false);
  const [commercialTeamLevelVisibility, setCommercialTeamLevelVisibility] = useState<
    Record<CommercialTeamLevel, boolean>
  >({
    supervisor: true,
    coordenador: false,
    gerente_area: false,
  });
  const [overlayLojas, setOverlayLojas] = useState(false);
  const [tutorialMapDemoMode, setTutorialMapDemoMode] = useState<TutorialMapDemo>('clear');
  const [tutorialFocusPoints, setTutorialFocusPoints] = useState<SqlMapPoint[]>([]);
  const tutorialDemoStoreRef = useRef<SqlMapPoint | null>(null);
  const tutorialHoverPopupRef = useRef<mapboxgl.Popup | null>(null);
  const tutorialMapDemoGenerationRef = useRef(0);
  const [tutorialCursor, setTutorialCursor] = useState<{
    point: SqlMapPoint;
    run: number;
  } | null>(null);
  /** Modo "Comparar áreas das supervisões": pinta as áreas de todas as supervisões filhas da GA/Coord ativa. */
  const [compareSupervisionAreasLocal, setCompareSupervisionAreasLocal] = useState(false);
  const compareSupervisionAreas = onCompareSupervisionAreasChange
    ? compareSupervisionAreasProp
    : compareSupervisionAreasLocal;
  const setCompareSupervisionAreas = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      const next = typeof value === 'function' ? value(compareSupervisionAreas) : value;
      if (onCompareSupervisionAreasChange) onCompareSupervisionAreasChange(next);
      else setCompareSupervisionAreasLocal(next);
    },
    [compareSupervisionAreas, onCompareSupervisionAreasChange]
  );
  const compareSupervisionAreasRef = useRef(false);
  const [storeSegmentMenuOpen, setStoreSegmentMenuOpen] = useState(false);
  const [activeStoresOnly, setActiveStoresOnly] = useState(true);
  const [storeSegmentVisibility, setStoreSegmentVisibility] = useState<Record<StoreSegmentKey, boolean>>(() => {
    const varejoOnly = initialTerritoryRole === 'gerente_area' || initialTerritoryRole === 'coordenador' || initialTerritoryRole === 'supervisor';
    return { varejo: true, grandes_redes: !varejoOnly, exclusivo: !varejoOnly, casas_bahia: !varejoOnly };
  });
  const today = storeMapDate();
  const matchesStoreFilters = useCallback((point: SqlMapPoint) =>
    (!activeStoresOnly || isActivePortfolioStore(point, today)) &&
    storeSegmentVisibility[resolveStoreSegment(point)],
  [activeStoresOnly, storeSegmentVisibility, today]);
  const [sqlAgencyPoints, setSqlAgencyPoints] = useState<SqlMapPoint[]>([]);
  const [sqlSeatPoints, setSqlSeatPoints] = useState<SqlMapPoint[]>([]);
  const [seatLegendGerencias, setSeatLegendGerencias] = useState<CommercialStructureItem[]>([]);
  const [seatLegendCoordenacoes, setSeatLegendCoordenacoes] = useState<CommercialStructureItem[]>([]);
  const [apiSupervisoesForCompare, setApiSupervisoesForCompare] = useState<
    Array<{ chave: number; descricao: string }>
  >([]);
  const [sqlStorePoints, setSqlStorePoints] = useState<SqlMapPoint[]>([]);
  const teamRouteMapActive = teamRouteMapState !== null;
  const teamRouteStores = useMemo(() => teamRouteMapState ? teamRouteMapStores(teamRouteMapState) : [], [teamRouteMapState]);
  const teamRoutePoints = useMemo(() => teamRouteStores.filter(matchesStoreFilters), [teamRouteStores, matchesStoreFilters]);
  // Filtra só os marcadores e seus números, sem alterar as paradas do roteiro.
  const teamRouteDisplay = useMemo(() => {
    if (!teamRouteMapState) return null;
    const visibleIds = new Set(teamRoutePoints.map(point => point.id));
    return { ...teamRouteMapState, candidates: teamRouteMapState.candidates.filter(store => visibleIds.has(store.id)) };
  }, [teamRouteMapState, teamRoutePoints]);
  const teamRoutePriorityBadges = useMemo(() => buildPlannerPriorityBadgeFeatureCollection(teamRoutePoints,
    Object.fromEntries((teamRouteMapState?.candidates ?? []).filter(store => store.dataComplete).map(store => [store.id, opportunityPriorityBand(store)]))), [teamRoutePoints, teamRouteMapState]);
  const teamRoutePreviewRef = useRef({ state: teamRouteMapState, onSelect: onTeamRouteMapSelect });
  teamRoutePreviewRef.current = { state: teamRouteMapState, onSelect: onTeamRouteMapSelect };
  const selectedCommercialTeamLevels = useMemo(
    () => COMMERCIAL_TEAM_LEVEL_OPTIONS.filter((option) => commercialTeamLevelVisibility[option.id]).map((option) => option.id),
    [commercialTeamLevelVisibility]
  );
  const [storeFilterCodAg, setStoreFilterCodAg] = useState<string | null>(null);
  const [localTerritoryMarkers, setLocalTerritoryMarkers] = useState<{ agencies: boolean; stores?: boolean }>({ agencies: false });
  const territoryMarkerVisibility = territoryState?.pointControls?.markers ?? localTerritoryMarkers;
  const setTerritoryMarkerVisibility = territoryState?.pointControls?.setMarkers ?? setLocalTerritoryMarkers;
  const territoryPoints = useTerritoryOverlayPoints(territoryPanelActive ? territoryState : null, territoryFocus,
    territoryTeamVisibility, territoryTeamVisibility === true ? selectedCommercialTeamLevels : undefined,
    territoryMarkerVisibility.stores ?? (storeFilterCodAg ? true : undefined));
  const padePoints = usePadePortfolioPoints(padePortfolioState);
  const [padeMarkerVisibility, setPadeMarkerVisibility] = useState({ agencies: true, stores: true });
  const padePortfolioActive = padePortfolioState !== null;
  const personalPortfolio = padePortfolioActive && initialTerritoryRole === 'supervisor';
  const padeProduction = padePortfolioState?.portfolio.production;
  const personalStoreStatus = personalPortfolio && Boolean(padeProduction?.monthlyReady);
  useEffect(() => {
    if (overlayLojas && !padePortfolioActive) onShowPadeStores?.();
  }, [overlayLojas, padePortfolioActive, onShowPadeStores]);
  const baseAgenciesVisible = padePortfolioActive ? padeMarkerVisibility.agencies : territoryPanelActive
    ? territoryPoints.agencies.length > 0 && territoryMarkerVisibility.agencies : overlayAgencias;
  const productionMarkerMode = productionHeatmapActive && Boolean(productionHeatmapMetric)
    && !padePortfolioActive && !territoryPanelActive && !teamRouteMapActive && !plannerMode;
  const baseStoresVisible = padePortfolioActive ? padeMarkerVisibility.stores : territoryPanelActive
    ? territoryPoints.pointsVisible
    : productionMarkerMode ? productionStoreMarkersEnabled : overlayLojas;
  const productionMarkerData = useProductionStoreMarkers({
    enabled: productionMarkerMode && productionStoreMarkersEnabled && !productionMunicipalityDetail,
    metricId: productionHeatmapMetric?.id, period: productionHeatmapPeriod,
    uf: productionHeatmapUf,
    municipalityCode: selectedMunicipalityIbge != null ? String(selectedMunicipalityIbge) : productionHeatmapMunicipalityCode,
  });
  const productionMarkerStores = productionMunicipalityDetail?.stores ?? productionMarkerData.stores;
  const productionFocusStorePoints = useMemo(() => productionStoresToMapPoints(productionMarkerStores), [productionMarkerStores]);
  const productionFocusClassifications = useMemo(() => {
    if (padePortfolioState) {
      if (!padePortfolioState.productionView || !padePortfolioState.portfolio.production) return {};
      // A situação mensal das lojas independe da visão da meta do gerente.
      return portfolioBadgeClassifications(padePortfolioState.portfolio, personalPortfolio ? 'monthly' : padePortfolioState.productionView);
    }
    return productionStoreClassifications(productionMarkerStores);
  }, [padePortfolioState, personalPortfolio, productionMarkerStores]);
  const supervisorsOverlayVisible = territoryPanelActive ? territoryTeamVisibility ?? territoryPoints.seats.length > 0 : overlaySupervisores;
  useEffect(() => {
    if (padePortfolioActive) setPadeMarkerVisibility({ agencies: !padePortfolioState?.storesOnly, stores: true });
  }, [padePortfolioActive, padePortfolioState?.storesOnly]);
  /** Lojas temporárias do planejador; não altera os toggles/filtros globais do mapa. */
  const [plannerStorePoints, setPlannerStorePoints] = useState<SqlMapPoint[]>([]);
  const [plannerStoresLoading, setPlannerStoresLoading] = useState(false);
  const plannerStorePointsRef = useRef<SqlMapPoint[]>([]);
  plannerStorePointsRef.current = plannerStorePoints;
  const visiblePlannerStorePoints = useMemo(() => {
    const visibleIds = plannerVisibleStoreIds === null ? null : new Set(plannerVisibleStoreIds);
    return plannerStorePoints.filter(point => (!visibleIds || visibleIds.has(point.id)) && matchesStoreFilters(point));
  }, [plannerStorePoints, plannerVisibleStoreIds, matchesStoreFilters]);
  const visiblePlannerStoreIdSet = useMemo(
    () => new Set(visiblePlannerStorePoints.map((point) => point.id)),
    [visiblePlannerStorePoints]
  );
  const visibleSelectedPlannerStoreCount = useMemo(
    () => plannerSelectedStoreIds.filter((id) => visiblePlannerStoreIdSet.has(id)).length,
    [plannerSelectedStoreIds, visiblePlannerStoreIdSet]
  );
  const hoveredPlannerStore = useMemo(
    () => visiblePlannerStorePoints.find((point) => point.id === plannerHoveredStoreId) ?? null,
    [plannerHoveredStoreId, visiblePlannerStorePoints]
  );
  const plannerPriorityBadgeFeatureCollection = useMemo(
    () => buildPlannerPriorityBadgeFeatureCollection(
      visiblePlannerStorePoints,
      plannerStoreClassifications
    ),
    [plannerStoreClassifications, visiblePlannerStorePoints]
  );
  const [loadingAgencyPoints, setLoadingAgencyPoints] = useState(false);
  const [loadingSeatPoints, setLoadingSeatPoints] = useState(false);
  const [loadingStorePoints, setLoadingStorePoints] = useState(false);
  /** Quando definido, destaca no mapa as lojas com este COD_AG (demais ficam esmaecidas). */
  const [storeFilterAgencyName, setStoreFilterAgencyName] = useState<string | null>(null);
  const [agencyRadiusScope, setAgencyRadiusScope] = useState<{ base: SqlHierarchyFilter | null; seat: SqlHierarchyFilter | null } | null>(null);
  const [pinnedAgencyPoint, setPinnedAgencyPoint] = useState<SqlMapPoint | null>(null);
  const [searchFocusedPoint, setSearchFocusedPoint] = useState<SqlMapPoint | null>(null);
  /** Detalhe do marcador clicado (barra inferior); hover continua no popup do mapa. */
  const [overlayMarkerSelection, setOverlayMarkerSelection] = useState<
    AgencyPopupInfo | StorePopupInfo | null
  >(null);
  /** Coordenadas do marker de loja selecionado — destaque visual no mapa. */
  const [selectedStoreHighlightPoint, setSelectedStoreHighlightPoint] = useState<SqlMapPoint | null>(
    null
  );
  /** Coordenadas da agência selecionada — badge ampliado e halo pulsante exclusivos. */
  const [selectedAgencyHighlightPoint, setSelectedAgencyHighlightPoint] =
    useState<SqlMapPoint | null>(null);
  const activeStoreHighlightPoint = teamRouteMapState
    ? teamRouteStores.find(point => point.id === teamRouteMapState.focusedId) ?? null : padePortfolioState
    ? padePortfolioState.focus?.kind === 'loja'
      ? padePoints.stores.find((point) => point.chaveLoja === padePortfolioState.focus!.id) ?? null : null
    : selectedStoreHighlightPoint;
  const activeAgencyHighlightPoint = teamRouteMapState ? null : padePortfolioState
    ? padePortfolioState.focus?.kind === 'agencia'
      ? padePoints.agencies.find((point) => point.codAg === padePortfolioState.focus!.id) ?? null : null
    : selectedAgencyHighlightPoint;
  // A seleção da carteira também alimenta o card completo abaixo dos controles do mapa.
  const activeOverlayMarkerSelection = padePortfolioState || teamRouteMapState
    ? activeStoreHighlightPoint ? storePopupInfoFromPoint(activeStoreHighlightPoint) : null
    : overlayMarkerSelection;
  const padeSelectedStore = padePortfolioState?.focus?.kind === 'loja'
    ? padePortfolioState.portfolio.agencies.flatMap((agency) => agency.stores).find((store) => store.id === padePortfolioState.focus!.id) : undefined;
  const padeProductionDetail = padeSelectedStore && padePortfolioState?.productionView && padePortfolioState.portfolio.production?.indicator === 270
    ? { value: formatPortfolioAccounts(padeSelectedStore.production?.[padePortfolioState.productionView]),
      selectedPeriod: padePortfolioState.portfolio.production.period,
      view: padePortfolioState.productionView,
      production: padeSelectedStore.production,
      status: portfolioStatusLabel(padeSelectedStore, padePortfolioState.productionView),
      period: formatPortfolioPeriod(padePortfolioState.portfolio.production.period, padePortfolioState.productionView) } : undefined;
  const storeSelectionHydrationGenerationRef = useRef(0);
  const selectStorePointRef = useRef<
    (point: SqlMapPoint, initialInfo?: StorePopupInfo | null) => void
  >(() => undefined);
  selectStorePointRef.current = (point, initialInfo = null) => {
    const info = initialInfo ?? storePopupInfoFromPoint(point);
    const chaveLoja = String(point.chaveLoja ?? info.chaveLoja ?? '').trim();
    const generation = ++storeSelectionHydrationGenerationRef.current;

    setSelectedAgencyHighlightPoint(null);
    setSelectedStoreHighlightPoint(point);

    if (!chaveLoja || storePopupInfoIsComplete(info)) {
      setOverlayMarkerSelection(info);
      return;
    }
    // Overlay popupReady já traz o card completo. Hidrata só fallback
    // (ex.: loja do planner carregada com mapOnly) enquanto o gráfico pode esperar.
    setOverlayMarkerSelection(info);
    void fetchCompleteStorePoint(chaveLoja)
      .then((completePoint) => {
        if (
          !completePoint ||
          generation !== storeSelectionHydrationGenerationRef.current
        ) {
          return;
        }
        setSelectedStoreHighlightPoint(completePoint);
        setOverlayMarkerSelection(storePopupInfoFromPoint(completePoint));
      })
      .catch(() => {
        if (generation === storeSelectionHydrationGenerationRef.current) {
          // Fallback: histórico continua acessível mesmo sem detalhe complementar.
          setOverlayMarkerSelection(info);
        }
      });
  };
  useEffect(() => {
    if (overlayMarkerSelection?.kind !== 'agencia') {
      setSelectedAgencyHighlightPoint(null);
    }
  }, [overlayMarkerSelection]);
  useEffect(() => {
    if (productionHeatmapActive) return;
    storeSelectionHydrationGenerationRef.current += 1;
    setProductionHoveredStoreKey(null);
    setSelectedStoreHighlightPoint(null);
  }, [productionHeatmapActive]);
  const storeFilterCodAgRef = useRef<string | null>(null);
  const overlaySeatHierarchyRef = useRef<SqlHierarchyFilter | null>(null);
  const hierarchyFilterRef = useRef<SqlHierarchyFilter | null | undefined>(hierarchyFilter);
  const selectAgencyForStoresRef = useRef<
    (codAg: string, agencyName?: string | null, agencyPoint?: SqlMapPoint | null) => Promise<void>
  >(async () => {});
  const overlayAgencyCacheRef = useRef(new Map<string, SqlMapPoint>());
  const overlayStoreCacheRef = useRef(new Map<string, SqlMapPoint>());
  const loadedAgencyScopeRef = useRef<string | null>(null);
  const initialAgencyScopeFittedRef = useRef(false);
  const handledTerritoryFocusTickRef = useRef(0);
  const loadedStoreScopeRef = useRef<string | null>(null);
  const lastOverlayFcSignatureRef = useRef<Record<string, string>>({});
  const lastOverlaySourceRef = useRef<Record<string, mapboxgl.GeoJSONSource | undefined>>({});
  const clearPreparedOverlaySource = useCallback((sourceId: string) => {
    const source = map.current?.getSource(sourceId) as mapboxgl.GeoJSONSource | undefined;
    try {
      if (map.current) setMarkerSourceData(map.current, source, { type: 'FeatureCollection', features: [] });
      lastOverlayFcSignatureRef.current[sourceId] = HIDDEN_OVERLAY_SOURCE_SIGNATURE;
      lastOverlaySourceRef.current[sourceId] = source;
    } catch {
      /* estilo recarregando */
    }
  }, []);
  const syncOverlayGeoJsonSource = useCallback((
    sourceId: string,
    layerId: string,
    visible: boolean,
    points: Parameters<typeof regionPointsToFeatureCollection>[0]
  ) => {
    const mapInstance = map.current;
    if (!mapInstance) return;
    const visibilityLayerIds = sourceId === 'region-overlay-agencias'
      ? [layerId, 'region-overlay-agencias-badge']
      : [layerId];
    for (const visibilityLayerId of visibilityLayerIds) {
      if (!mapInstance.getLayer(visibilityLayerId)) continue;
      try {
        mapInstance.setLayoutProperty(
          visibilityLayerId,
          'visibility',
          visible ? 'visible' : 'none'
        );
      } catch {
        /* estilo recarregando */
      }
    }

    if (sourceId === 'region-overlay-lojas') {
      for (const badgeLayerId of [
        'region-overlay-lojas-blocked-badge',
        'region-overlay-lojas-closed-badge',
      ]) {
        if (!mapInstance.getLayer(badgeLayerId)) continue;
        try {
          mapInstance.setLayoutProperty(
            badgeLayerId,
            'visibility',
            visible && storeStatusBadgesVisible ? 'visible' : 'none'
          );
        } catch {
          /* estilo recarregando */
        }
      }
    }

    const source = mapInstance.getSource(sourceId) as mapboxgl.GeoJSONSource | undefined;
    if (!source) return;
    if (lastOverlaySourceRef.current[sourceId] !== source) {
      lastOverlaySourceRef.current[sourceId] = source;
      delete lastOverlayFcSignatureRef.current[sourceId];
    }

    // Uma camada escondida não deve continuar serializando milhares de pontos em segundo plano.
    if (!visible) {
      if (lastOverlayFcSignatureRef.current[sourceId] !== HIDDEN_OVERLAY_SOURCE_SIGNATURE) {
        setMarkerSourceData(mapInstance, source, { type: 'FeatureCollection', features: [] });
        lastOverlayFcSignatureRef.current[sourceId] = HIDDEN_OVERLAY_SOURCE_SIGNATURE;
      }
      return;
    }

    const signature = overlayPointsSignature(points);
    if (lastOverlayFcSignatureRef.current[sourceId] === signature) return;
    setMarkerSourceData(mapInstance, source, regionPointsToFeatureCollection(points));
    lastOverlayFcSignatureRef.current[sourceId] = signature;
  }, [storeStatusBadgesVisible]);
  /** Gerações de fetch: ignora respostas antigas e permite pan durante loading. */
  const overlayAgencyFetchGenRef = useRef(0);
  const overlayStoreFetchGenRef = useRef(0);
  const plannerStoreFetchGenRef = useRef(0);
  const mapInitGenRef = useRef(0);
  const [overlaySeatFilterKey, setOverlaySeatFilterKey] = useState<string | null>(null);
  /** Histórico de filtros da legenda para o botão Voltar (GG → GC III → GC). */
  const seatLegendHistoryRef = useRef<Array<string | null>>([]);
  const overlaySeatFilterKeyRef = useRef<string | null>(null);
  const mapTransitionTimerRef = useRef<number | null>(null);
  const mapTransitionStartRef = useRef<number>(Date.now());
  const [mapReadyVersion, setMapReadyVersion] = useState(0);
  const [hiddenSeat, setHiddenSeat] = useState<AgencyPopupInfo | null>(null);
  const selectedSeat = !territoryPanelActive && activeOverlayMarkerSelection?.kind === 'supervisor'
    && 'commercialLevel' in activeOverlayMarkerSelection && activeOverlayMarkerSelection.commercialLevel === 'supervisor'
    ? activeOverlayMarkerSelection : null;
  const seatOutlineHidden = selectedSeat !== null && hiddenSeat === selectedSeat;
  const inssSearchEnabled = searchOpen && normalizeText(searchQuery).length >= 2;
  useTeamRouteMap({ mapRef: map, version: mapReadyVersion, state: teamRouteDisplay, onError: onTeamRouteMapError });
  const padePortfolioRef = useRef(padePortfolioState);
  padePortfolioRef.current = padePortfolioState;
  usePadePortfolioMap({ mapRef: map, version: mapReadyVersion, state: padePortfolioState,
    expanded: leftManagementPanelExpanded, statusRail: personalStoreStatus, onSelect: onPadePlaceSelect, onError: onPadeMapError });
  useEffect(() => {
    const mapInstance = map.current;
    if (!mapInstance || overlaySeatHierarchyRef.current?.chaveSupervisao != null) return;
    return runWhenMapStyleReady(mapInstance, () => {
      if (overlaySeatHierarchyRef.current?.chaveSupervisao != null) return;
      const source = mapInstance.getSource('supervision-area') as
        | mapboxgl.GeoJSONSource
        | undefined;
      setMapSourceData(source, { type: 'FeatureCollection', features: [] });
    }, { sources: ['supervision-area'] });
  }, [mapReadyVersion, overlaySeatFilterKey]);
  const markerRouteDrawRef = useRef<ReturnType<typeof useMarkerRoute>['draw'] | null>(null);
  const territorySeatsRef = useRef(territoryPoints.seats);
  territorySeatsRef.current = territoryPoints.seats;
  const routeToMapPoint = useCallback((lngLat: [number, number], markerName?: string) => {
    if (!markerRouteDrawRef.current) return false;
    const label = markerName ?? 'Ponto no mapa';
    void markerRouteDrawRef.current({ kind: 'endereco', id: lngLat.join(','), label, description: label, lngLat }, markerName == null);
    return true;
  }, []);
  const territoryPanelActiveRef = useRef(territoryPanelActive);
  const territorySeatSelectionRef = useRef(territoryPanelActive);
  territorySeatSelectionRef.current = territoryPanelActive;
  const territorySeat = territoryPanelActive && activeOverlayMarkerSelection?.kind === 'supervisor'
    && 'commercialLevel' in activeOverlayMarkerSelection ? activeOverlayMarkerSelection : null;
  const seatKey = territorySeat?.chaveEntidade;
  const seatLevel = territorySeat?.commercialLevel;
  const hasTerritoryArea = seatLevel === 'supervisor' && seatKey != null && territoryState?.onHiddenAreaChange
    && territoryState.selectedKeys.includes(seatKey)
    && territoryState.data?.areas.features.some(area => Number(area.properties?.chave_supervisao) === seatKey);
  useEffect(() => {
    const instance = map.current;
    if (!instance || !seatKey || !seatLevel) return;
    const layer = 'region-overlay-supervisores-cir';
    const cancel = runWhenMapStyleReady(instance, () => {
      instance.setPaintProperty(layer, 'circle-stroke-color', [
        'case', ['all', ['==', ['get', 'commercial_level'], seatLevel],
          ['==', ['get', 'chave_entidade'], seatKey]], '#0f172a', '#fff',
      ]);
    }, { layers: [layer] });
    return () => {
      cancel();
      if (map.current === instance && instance.getLayer(layer)) instance.setPaintProperty(layer, 'circle-stroke-color', '#fff');
    };
  }, [mapReadyVersion, seatKey, seatLevel]);
  territoryPanelActiveRef.current = territoryPanelActive || padePortfolioState !== null || teamRouteMapState !== null;
  const mapStyleSwapPreserveRef = useRef(false);
  const preservedCameraForStyleSwapRef = useRef<SavedMapCamera | null>(null);
  const [isMapTransitionLoading, setIsMapTransitionLoading] = useState(true);
  const [stateSearchOptions, setStateSearchOptions] = useState<RegionSearchOption[]>([]);
  const stateSearchOptionsRef = useRef(stateSearchOptions);
  stateSearchOptionsRef.current = stateSearchOptions;
  const [municipalitySearchOptions, setMunicipalitySearchOptions] = useState<RegionSearchOption[]>([]);
  const [storeSearchOptions, setStoreSearchOptions] = useState<PointSearchOption[]>([]);
  const [storeSearchLoading, setStoreSearchLoading] = useState(false);
  const [allMunicipalityNames, setAllMunicipalityNames] = useState<string[]>([]);
  const [mapStyleMode, setMapStyleMode] = useState<MapStyleMode>('standardWarm');
  const [buildings3dEnabled, setBuildings3dEnabled] = useState(false);
  /** Abre o seletor de layout ao clicar (útil sem hover, ex.: touch). Combinado com hover no botão Layers. */
  const [mapLayoutMenuPinned, setMapLayoutMenuPinned] = useState(false);
  const [mapLayoutFlyoutHover, setMapLayoutFlyoutHover] = useState(false);
  const layoutFlyoutHoverTimerRef = useRef<number | null>(null);
  const mapLayoutPickerRef = useRef<HTMLDivElement>(null);

  const clearLayoutHoverTimer = useCallback(() => {
    if (layoutFlyoutHoverTimerRef.current != null) {
      window.clearTimeout(layoutFlyoutHoverTimerRef.current);
      layoutFlyoutHoverTimerRef.current = null;
    }
  }, []);

  const scheduleLayoutHoverEnd = useCallback(() => {
    clearLayoutHoverTimer();
    layoutFlyoutHoverTimerRef.current = window.setTimeout(() => {
      setMapLayoutFlyoutHover(false);
      layoutFlyoutHoverTimerRef.current = null;
    }, 140);
  }, [clearLayoutHoverTimer]);

  const openLayoutFlyoutHover = useCallback(() => {
    clearLayoutHoverTimer();
    setMapLayoutFlyoutHover(true);
  }, [clearLayoutHoverTimer]);

  useEffect(() => () => clearLayoutHoverTimer(), [clearLayoutHoverTimer]);

  const showLayoutFlyout = mapLayoutMenuPinned || mapLayoutFlyoutHover;
  const [sqlExpressoMetrics, setSqlExpressoMetrics] = useState<ExpressoRegionMetrics | null>(null);
  /** Incrementa quando o GeoJSON de municípios (UF ou Brasil) é escrito nos refs — refs sozinhos não disparam o efeito do coroplético. */
  const [municipalitiesGeoVersion, setMunicipalitiesGeoVersion] = useState(0);
  /** Malha municipal (preenchimento + contornos do contexto); não afeta zoom nem contorno do município selecionado. */
  const [municipalityMeshVisible, setMunicipalityMeshVisible] = useState(false);
  const [populationScope, setPopulationScope] = useState<string | null>(null);
  const productionHeatmapMunicipalityCodeRef = useRef(productionHeatmapMunicipalityCode);
  productionHeatmapMunicipalityCodeRef.current = productionHeatmapMunicipalityCode;
  const municipalityMeshVisibleRef = useRef(municipalityMeshVisible);
  const [outsideMaskColor, setOutsideMaskColor] = useState<string>(MAPBOX_CONFIG.outsideBrazilMaskColor);
  const activeBaseStyle = MAP_STYLE_URL[mapStyleMode];
  const partnerMap = usePartnerMap({
    mapRef: map, version: mapReadyVersion, styleUrl: activeBaseStyle,
    hierarchy: parseOverlaySeatHierarchyKey(overlaySeatFilterKey) ?? hierarchyFilter,
    codAg: overlayMarkerSelection?.kind === 'agencia' ? overlayMarkerSelection.codAg || storeFilterCodAg : storeFilterCodAg,
    municipality: selectedMunicipalityFeature, state: selectedStateFeature,
    otherSelection: overlayMarkerSelection, onRouteToPoint: routeToMapPoint,
  });
  const { selected: partner, area: partnerArea, areaHidden: partnerAreaHidden } = partnerMap;
  // Usa as camadas normais sem substituir o escopo carregado antes de abrir o card.
  const partnerNetwork = !territoryPanelActive && !padePortfolioActive && !plannerMode && !teamRouteMapActive && !productionMarkerMode
    ? partnerMap.network : undefined;
  const agenciesOverlayVisible = partnerNetwork ? partnerMap.networkVisibility.agencies : baseAgenciesVisible;
  const storesOverlayVisible = partnerNetwork ? partnerMap.networkVisibility.stores : baseStoresVisible;
  const [focusedNetwork, setFocusedNetwork] = useState<typeof partnerNetwork>();
  const focusNetwork = !!partnerNetwork && focusedNetwork === partnerNetwork;
  useEffect(() => { setFocusedNetwork(undefined); }, [partner]);
  const partnerColor = partner && partnerMap.pointColor(partner);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const layers = ['supervision-area-line', 'supervision-area-fill', 'partner-area-line', 'partner-area-fill'];
    return runWhenMapStyleReady(instance, () => {
      // Preserva a seleção do supervisor sem sobrepor duas áreas quando o card muda.
      const supervisorVisible = !seatOutlineHidden && !partnerArea;
      const partnerVisible = partnerArea && !partnerAreaHidden;
      for (const layer of layers) {
        const visible = layer.startsWith('partner-') ? partnerVisible : supervisorVisible;
        instance.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none');
      }
      const source = instance.getSource('partner-area') as mapboxgl.GeoJSONSource;
      setMapSourceData(source, partnerArea ?? { type: 'FeatureCollection', features: [] });
      if (partnerArea && partnerColor) {
        instance.setPaintProperty('partner-area-fill', 'fill-color', partnerColor);
        instance.setPaintProperty('partner-area-line', 'line-color', partnerColor);
      }
    }, { layers, sources: ['partner-area'] });
  }, [mapReadyVersion, seatOutlineHidden, partnerArea, partnerAreaHidden, partnerColor]);
  const inssMap = useInssMap({ mapRef: map, version: mapReadyVersion, enabled: overlayInss,
    onRouteToPoint: routeToMapPoint,
    styleUrl: activeBaseStyle, searchEnabled: inssSearchEnabled, selection: inssSearchSelection });
  const activeStandardTheme: 'warm' | 'cool' | null =
    mapStyleMode === 'standardCool' ? 'cool' : mapStyleMode === 'standardWarm' ? 'warm' : null;

  useEffect(() => {
    const m = map.current;
    if (!m?.isStyleLoaded()) return;
    syncMapBuildings3d(m, activeBaseStyle, buildings3dEnabled);
  }, [activeBaseStyle, buildings3dEnabled, mapReadyVersion]);

  useEffect(() => {
    if (!mapLayoutMenuPinned) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = mapLayoutPickerRef.current;
      if (root && !root.contains(e.target as Node)) {
        setMapLayoutMenuPinned(false);
        setMapLayoutFlyoutHover(false);
        clearLayoutHoverTimer();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [mapLayoutMenuPinned, clearLayoutHoverTimer]);

  const fallbackExpressoMetrics = useMemo(
    () => buildExpressoRegionMetrics(mapMarkers, selectedMunicipalityFeature ?? selectedStateFeature),
    [mapMarkers, selectedStateFeature, selectedMunicipalityFeature]
  );
  const expressoMetrics = sqlExpressoMetrics ?? fallbackExpressoMetrics;

  const filteredRegionAgencias = useMemo(() => {
    if (partnerNetwork) return partnerNetwork.agencies;
    if (padePortfolioState) return padePoints.agencies;
    // Keep other destinations available for Shift + click after selecting an agency.
    if (territoryPanelActive) return territoryPoints.agencies;
    let points: SqlMapPoint[];
    if (storeFilterCodAg) {
      if (pinnedAgencyPoint) points = [pinnedAgencyPoint];
      else {
        const key = normalizeCodAgKey(storeFilterCodAg);
        points = sqlAgencyPoints.filter((p) => normalizeCodAgKey(p.codAg) === key);
      }
    } else {
      points = filterRegionMapPoints(
        sqlAgencyPoints,
        selectedMunicipalityFeature,
        selectedStateFeature
      );
    }
    if (
      searchFocusedPoint?.kind === 'agencia' &&
      !points.some((point) => point.id === searchFocusedPoint.id)
    ) {
      return [...points, searchFocusedPoint];
    }
    return points;
  }, [
    padePortfolioState,
    partnerNetwork,
    padePoints.agencies,
    territoryPanelActive,
    territoryPoints.agencies,
    sqlAgencyPoints,
    storeFilterCodAg,
    pinnedAgencyPoint,
    searchFocusedPoint,
    selectedMunicipalityFeature,
    selectedStateFeature,
  ]);
  const seatCoordColorIndex = useMemo(
    () => buildCoordColorIndexByGa(sqlSeatPoints),
    [sqlSeatPoints]
  );

  /** Filtro de sede ativo (clique na legenda/mapa ou painel): GG, GC III ou GC. */
  const activeSeatScope = useMemo(() => {
    const fromOverlay = parseOverlaySeatHierarchyKey(overlaySeatFilterKey);
    const parse = (value: unknown) => {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
    };
    return {
      ga: parse(fromOverlay?.chaveGerenciaArea) ?? parse(hierarchyFilter?.chaveGerenciaArea),
      coord: parse(fromOverlay?.chaveCoordenacao) ?? parse(hierarchyFilter?.chaveCoordenacao),
      sup: parse(fromOverlay?.chaveSupervisao) ?? parse(hierarchyFilter?.chaveSupervisao),
    };
  }, [
    overlaySeatFilterKey,
    hierarchyFilter?.chaveGerenciaArea,
    hierarchyFilter?.chaveCoordenacao,
    hierarchyFilter?.chaveSupervisao,
  ]);

  /**
   * Na visão geral (sem seleção), GC ficam com cor uniforme da gerência.
   * Com GG/GC III/GC selecionado, os GC herdam a variante de cor do seu GC III.
   */
  const varySupervisorSeatColorByCoord =
    activeSeatScope.ga != null || activeSeatScope.coord != null || activeSeatScope.sup != null;

  const teamNowMarkerColors = useMemo(() => new Map((teamNowView?.items ?? []).map(({ id, owner }) => [
    id,
    seatColorByLevel(
      owner.chaveGerenciaArea, 'supervisor', owner.chaveCoordenacao,
      seatCoordColorIndex.get(`${owner.chaveGerenciaArea}:${owner.chaveCoordenacao}`) ?? null,
      { varySupervisorByCoord: varySupervisorSeatColorByCoord }
    ),
  ])), [teamNowView?.items, seatCoordColorIndex, varySupervisorSeatColorByCoord]);

  const filteredRegionSupervisores = useMemo(
    () => {
      if (territoryPanelActive) return territoryPoints.seats.map(point => point.commercialLevel === 'supervisor' ? point : {
        ...point, seatColor: seatColorByLevel(point.chaveGerenciaArea, point.commercialLevel, point.chaveCoordenacao),
      });
      const visibleLevels = new Set(selectedCommercialTeamLevels);
      const { ga: scopeGa, coord: scopeCoord, sup: scopeSup } = activeSeatScope;

      // Dados do GC selecionado (para manter GC III/GG pais visíveis quando um GC está ativo).
      const selectedSupPoint =
        scopeSup != null
          ? sqlSeatPoints.find(
              (p) => p.commercialLevel === 'supervisor' && Number(p.chaveEntidade) === scopeSup
            )
          : undefined;
      const supParentCoord = selectedSupPoint ? Number(selectedSupPoint.chaveCoordenacao) : NaN;
      const supParentGa = selectedSupPoint ? Number(selectedSupPoint.chaveGerenciaArea) : NaN;
      const selectedCoordPoint =
        scopeCoord != null
          ? sqlSeatPoints.find(
              (p) => p.commercialLevel === 'coordenador' && Number(p.chaveEntidade) === scopeCoord
            )
          : undefined;
      const coordParentGa =
        scopeGa ?? (selectedCoordPoint ? Number(selectedCoordPoint.chaveGerenciaArea) : NaN);

      /** Mantém só pontos do escopo selecionado — some com bolinhas de outras gerências/coordenações. */
      const inActiveScope = (point: SqlMapPoint): boolean => {
        if (scopeSup != null) {
          if (point.commercialLevel === 'supervisor') {
            return Number(point.chaveEntidade) === scopeSup;
          }
          if (point.commercialLevel === 'coordenador') {
            return Number(point.chaveEntidade) === supParentCoord;
          }
          if (point.commercialLevel === 'gerente_area') {
            return Number(point.chaveEntidade) === supParentGa;
          }
          return true;
        }
        if (scopeCoord != null) {
          if (point.commercialLevel === 'coordenador') {
            return Number(point.chaveEntidade) === scopeCoord;
          }
          if (point.commercialLevel === 'supervisor') {
            return Number(point.chaveCoordenacao) === scopeCoord;
          }
          if (point.commercialLevel === 'gerente_area') {
            return Number(point.chaveEntidade) === coordParentGa;
          }
          return true;
        }
        if (scopeGa != null) {
          return Number(point.chaveGerenciaArea) === scopeGa;
        }
        return true;
      };

      const filteredByLevel = sqlSeatPoints
        .filter((point) => !teamNowView || point.commercialLevel !== 'supervisor')
        .filter((point) => !point.commercialLevel || visibleLevels.has(point.commercialLevel))
        .filter(inActiveScope)
        .map((point) => {
          const { ga, coord } = resolvePointCoordKey(point);
          const coordIndex =
            ga != null && coord != null ? seatCoordColorIndex.get(`${ga}:${coord}`) ?? null : null;
          return {
            ...point,
            seatColor: seatColorByLevel(
              point.chaveGerenciaArea,
              point.commercialLevel,
              coord,
              coordIndex,
              { varySupervisorByCoord: varySupervisorSeatColorByCoord }
            ),
          };
        });
      return filterRegionMapPoints(filteredByLevel, selectedMunicipalityFeature, selectedStateFeature);
    },
    [
      territoryPanelActive,
      territoryPoints.seats,
      sqlSeatPoints,
      teamNowView,
      selectedMunicipalityFeature,
      selectedStateFeature,
      selectedCommercialTeamLevels,
      activeSeatScope,
      seatCoordColorIndex,
      varySupervisorSeatColorByCoord,
    ]
  );
  const compareScopeHierarchy = useMemo(() => {
    const resolved = resolveCompareScopeHierarchy(hierarchyFilter, overlaySeatFilterKey);
    if (resolved) return resolved;
    // "Todos" em GG e GC III no painel: escopo vazio = estrutura inteira,
    // desde que não haja uma supervisão única filtrada.
    const supKey = Number(hierarchyFilter?.chaveSupervisao);
    if (compareAllTerritory && !(Number.isFinite(supKey) && supKey > 0)) {
      return {} as SqlHierarchyFilter;
    }
    return null;
  }, [hierarchyFilter, overlaySeatFilterKey, compareAllTerritory]);

  /**
   * Lista de supervisões filhas da GA/Coord ativa para o modo "Comparar áreas".
   * Usa sedes do mapa; se ainda vazio, cai na lista da API de estrutura comercial.
   */
  const compareSupervisionsList = useMemo(() => {
    if (!compareScopeHierarchy) return [] as ReturnType<typeof mergeCompareSupervisionList>;
    return mergeCompareSupervisionList(
      sqlSeatPoints,
      apiSupervisoesForCompare,
      compareScopeHierarchy
    );
  }, [sqlSeatPoints, compareScopeHierarchy, apiSupervisoesForCompare]);

  /** Habilita o botão de comparar quando há GA ou Coord no painel ou via clique na sede no mapa. */
  const canCompareSupervisionAreas = useMemo(
    () => Boolean(compareScopeHierarchy) && compareSupervisionsList.length > 0,
    [compareScopeHierarchy, compareSupervisionsList.length]
  );

  /** Gerente Comercial (supervisor) não vê o controle de equipe comercial. */
  const canShowCommercialTeamOverlay = initialTerritoryRole !== 'supervisor';

  useEffect(() => {
    if (canShowCommercialTeamOverlay) return;
    setOverlaySupervisores(false);
    setCommercialTeamMenuOpen(false);
  }, [canShowCommercialTeamOverlay]);

  /** Só exibe o controle de comparar áreas com GG ou GC III visíveis em "Mostrar Equipe Comercial". */
  const showCompareSupervisionAreasButton = useMemo(
    () =>
      canShowCommercialTeamOverlay &&
      overlaySupervisores &&
      (commercialTeamLevelVisibility.coordenador || commercialTeamLevelVisibility.gerente_area),
    [
      canShowCommercialTeamOverlay,
      overlaySupervisores,
      commercialTeamLevelVisibility,
    ]
  );

  const compareScopeLabel = useMemo(() => {
    const scope = compareScopeHierarchy;
    if (!scope) return '';

    const coord = Number(scope.chaveCoordenacao);
    if (Number.isFinite(coord) && coord > 0) {
      const coordPoint = sqlSeatPoints.find(
        (p) => p.commercialLevel === 'coordenador' && Number(p.chaveEntidade) === coord
      );
      const nome = String(coordPoint?.nome ?? '').trim();
      return nome || `${COMMERCIAL_TEAM_LEVEL_LABEL.coordenador} ${coord}`;
    }
    const ga = Number(scope.chaveGerenciaArea);
    if (Number.isFinite(ga) && ga > 0) {
      const gaPoint = sqlSeatPoints.find(
        (p) => p.commercialLevel === 'gerente_area' && Number(p.chaveEntidade) === ga
      );
      const nome = String(gaPoint?.nome ?? '').trim();
      return nome || `${COMMERCIAL_TEAM_LEVEL_LABEL.gerente_area} ${ga}`;
    }
    return 'Toda a estrutura';
  }, [compareScopeHierarchy, sqlSeatPoints]);

  const seatLegendSupervisorFilter = useMemo(() => {
    const fromOverlay = parseOverlaySeatHierarchyKey(overlaySeatFilterKey);
    const chave =
      Number(fromOverlay?.chaveSupervisao) ||
      Number(hierarchyFilter?.chaveSupervisao) ||
      NaN;
    return Number.isFinite(chave) && chave > 0 ? Math.trunc(chave) : null;
  }, [overlaySeatFilterKey, hierarchyFilter?.chaveSupervisao]);

  const seatLegendCoordenacaoFilter = useMemo(() => {
    if (seatLegendSupervisorFilter != null) return null;
    const fromOverlay = parseOverlaySeatHierarchyKey(overlaySeatFilterKey);
    const chave =
      Number(fromOverlay?.chaveCoordenacao) ||
      Number(hierarchyFilter?.chaveCoordenacao) ||
      NaN;
    return Number.isFinite(chave) && chave > 0 ? Math.trunc(chave) : null;
  }, [
    seatLegendSupervisorFilter,
    overlaySeatFilterKey,
    hierarchyFilter?.chaveCoordenacao,
  ]);

  const seatLegendGerenciaFilter = useMemo(() => {
    if (seatLegendSupervisorFilter != null || seatLegendCoordenacaoFilter != null) return null;
    const fromOverlay = parseOverlaySeatHierarchyKey(overlaySeatFilterKey);
    const chave =
      Number(fromOverlay?.chaveGerenciaArea) ||
      Number(hierarchyFilter?.chaveGerenciaArea) ||
      NaN;
    return Number.isFinite(chave) && chave > 0 ? Math.trunc(chave) : null;
  }, [
    seatLegendSupervisorFilter,
    seatLegendCoordenacaoFilter,
    overlaySeatFilterKey,
    hierarchyFilter?.chaveGerenciaArea,
  ]);

  /** Com GC selecionado: só nome + chave da supervisão (sem coluna GC). */
  const seatLegendSelectedGc = useMemo(() => {
    if (seatLegendSupervisorFilter == null) return null;
    const point =
      sqlSeatPoints.find(
        (p) =>
          p.commercialLevel === 'supervisor' &&
          Number(p.chaveEntidade) === seatLegendSupervisorFilter
      ) ??
      sqlSeatPoints.find((p) => Number(p.chaveEntidade) === seatLegendSupervisorFilter) ??
      null;
    if (!point) {
      return {
        chave: String(seatLegendSupervisorFilter),
        nome: `${COMMERCIAL_TEAM_LEVEL_LABEL.supervisor} ${seatLegendSupervisorFilter}`,
        color: seatColorByLevel(null, 'supervisor'),
        lngLat: null as [number, number] | null,
      };
    }
    const { ga, coord } = resolvePointCoordKey(point);
    const coordIndex =
      ga != null && coord != null ? seatCoordColorIndex.get(`${ga}:${coord}`) ?? null : null;
    return {
      chave: String(seatLegendSupervisorFilter),
      nome:
        String(point.nome ?? '').trim() ||
        `${COMMERCIAL_TEAM_LEVEL_LABEL.supervisor} ${seatLegendSupervisorFilter}`,
      color: seatColorByLevel(ga, 'supervisor', coord, coordIndex, {
        varySupervisorByCoord: true,
      }),
      lngLat: point.lngLat,
    };
  }, [seatLegendSupervisorFilter, sqlSeatPoints, seatCoordColorIndex]);

  /** Com GC III selecionado: lista todos os GC da coordenação. */
  const seatLegendGcEntries = useMemo(() => {
    if (seatLegendCoordenacaoFilter == null) return [];
    const coord = seatLegendCoordenacaoFilter;
    const entries: Array<{
      chave: string;
      nome: string;
      color: string;
      lngLat: [number, number] | null;
    }> = [];

    for (const point of sqlSeatPoints) {
      if (point.commercialLevel !== 'supervisor') continue;
      const pointCoord = Number(point.chaveCoordenacao);
      if (pointCoord !== coord) continue;
      const chave = Number(point.chaveEntidade);
      if (!Number.isFinite(chave) || chave <= 0) continue;
      const { ga } = resolvePointCoordKey(point);
      const coordIndex =
        ga != null ? seatCoordColorIndex.get(`${ga}:${coord}`) ?? null : null;
      entries.push({
        chave: String(chave),
        nome:
          String(point.nome ?? '').trim() ||
          `${COMMERCIAL_TEAM_LEVEL_LABEL.supervisor} ${chave}`,
        color: seatColorByLevel(ga, 'supervisor', coord, coordIndex, {
          varySupervisorByCoord: true,
        }),
        lngLat: point.lngLat,
      });
    }

    return entries.sort((a, b) => Number(a.chave) - Number(b.chave));
  }, [seatLegendCoordenacaoFilter, sqlSeatPoints, seatCoordColorIndex]);

  /** Com GG selecionado: lista GC III da gerência + quantidade de GC em cada um. */
  const seatLegendGc3Entries = useMemo(() => {
    if (seatLegendGerenciaFilter == null) return [];
    const ga = seatLegendGerenciaFilter;
    const map = new Map<
      number,
      { chave: string; nome: string; color: string; gcCount: number; lngLat: [number, number] | null }
    >();
    const regionNames = new Map(
      seatLegendCoordenacoes
        .filter((item) => Number(item.chaveGerenciaArea) === ga)
        .map((item) => [item.chave, item.descricao.trim()] as const)
    );
    for (const [chave, nome] of regionNames) {
      const coordIndex = seatCoordColorIndex.get(`${ga}:${chave}`) ?? null;
      map.set(chave, {
        chave: String(chave),
        nome: nome || `${COMMERCIAL_TEAM_LEVEL_LABEL.coordenador} ${chave}`,
        color: seatColorByLevel(ga, 'coordenador', chave, coordIndex),
        gcCount: 0,
        lngLat: null,
      });
    }

    for (const point of sqlSeatPoints) {
      if (Number(point.chaveGerenciaArea) !== ga) continue;
      if (point.commercialLevel === 'coordenador') {
        const chave = Number(point.chaveEntidade ?? point.chaveCoordenacao);
        if (!Number.isFinite(chave) || chave <= 0) continue;
        const existing = map.get(chave);
        const coordIndex = seatCoordColorIndex.get(`${ga}:${chave}`) ?? null;
        map.set(chave, {
          chave: String(chave),
          nome:
            regionNames.get(chave) ||
            String(point.nome ?? '').trim() ||
            `${COMMERCIAL_TEAM_LEVEL_LABEL.coordenador} ${chave}`,
          color: seatColorByLevel(ga, 'coordenador', chave, coordIndex),
          gcCount: existing?.gcCount ?? 0,
          lngLat: point.lngLat ?? existing?.lngLat ?? null,
        });
        continue;
      }
      if (point.commercialLevel === 'supervisor') {
        const chave = Number(point.chaveCoordenacao);
        if (!Number.isFinite(chave) || chave <= 0) continue;
        const existing = map.get(chave);
        const coordIndex = seatCoordColorIndex.get(`${ga}:${chave}`) ?? null;
        if (existing) {
          existing.gcCount += 1;
        } else {
          map.set(chave, {
            chave: String(chave),
            nome: `${COMMERCIAL_TEAM_LEVEL_LABEL.coordenador} ${chave}`,
            color: seatColorByLevel(ga, 'coordenador', chave, coordIndex),
            gcCount: 1,
            lngLat: null,
          });
        }
      }
    }

    return [...map.values()].sort((a, b) => Number(a.chave) - Number(b.chave));
  }, [seatLegendGerenciaFilter, sqlSeatPoints, seatCoordColorIndex, seatLegendCoordenacoes]);

  const seatLegendGc3Total = useMemo(
    () => seatLegendGc3Entries.reduce((sum, entry) => sum + entry.gcCount, 0),
    [seatLegendGc3Entries]
  );

  const seatLegendEntries = useMemo(() => {
    const map = new Map<
      number,
      { ga: string; gaNome: string; color: string; gcCount: number }
    >();
    // A região existe independentemente de haver um gerente/sede no mapa.
    const regionNames = new Map(seatLegendGerencias.map((item) => [item.chave, item.descricao.trim()]));
    for (const [ga, nome] of regionNames) {
      map.set(ga, {
        ga: String(ga),
        gaNome: nome || `${COMMERCIAL_TEAM_LEVEL_LABEL.gerente_area} ${ga}`,
        color: seatColorByLevel(ga, 'gerente_area'),
        gcCount: 0,
      });
    }
    for (const point of sqlSeatPoints) {
      const ga = Number(point.chaveGerenciaArea);
      if (!Number.isFinite(ga)) continue;
      let entry = map.get(ga);
      if (!entry) {
        entry = {
          ga: String(ga),
          gaNome: `${COMMERCIAL_TEAM_LEVEL_LABEL.gerente_area} ${ga}`,
          color: seatColorByLevel(ga, 'gerente_area'),
          gcCount: 0,
        };
        map.set(ga, entry);
      }
      if (point.commercialLevel === 'gerente_area') {
        const nome = String(point.nome ?? '').trim();
        if (nome && !regionNames.get(ga)) entry.gaNome = nome;
      }
      if (point.commercialLevel === 'supervisor') {
        entry.gcCount += 1;
      }
    }
    return [...map.values()].sort((a, b) => Number(a.ga) - Number(b.ga));
  }, [sqlSeatPoints, seatLegendGerencias]);
  const seatLegendGcTotal = useMemo(
    () => seatLegendEntries.reduce((sum, entry) => sum + entry.gcCount, 0),
    [seatLegendEntries]
  );
  const seatLegendCompact = seatLegendSelectedGc != null;
  const seatLegendGc3Detail = seatLegendCoordenacaoFilter != null;
  const seatLegendGgDetail = seatLegendGerenciaFilter != null;
  const filterStoreScope = useCallback((stores: SqlMapPoint[]) => {
    const visible = territoryPanelActive ? stores : filterRegionMapPoints(stores, selectedMunicipalityFeature, selectedStateFeature);
    return visible.filter(matchesStoreFilters);
  }, [matchesStoreFilters, territoryPanelActive, selectedMunicipalityFeature, selectedStateFeature]);

  const regionStorePoints = useMemo(() => {
    if (partnerNetwork) return partnerNetwork.stores.filter(matchesStoreFilters);
    if (teamRouteMapState) return teamRoutePoints;
    if (padePortfolioState) return padePoints.stores.filter(matchesStoreFilters);

    const agencyKey = normalizeCodAgKey(storeFilterCodAg);
    const sourcePoints = territoryPanelActive ? territoryPoints.stores
      : productionMarkerMode ? productionFocusStorePoints : sqlStorePoints;
    const storesInAgency = agencyKey
      ? sourcePoints.filter((point) => normalizeCodAgKey(point.codAg) === agencyKey)
      : sourcePoints;

    const points = filterStoreScope(storesInAgency);
    if (territoryPanelActive) return points;
    if (
      !agencyKey && !productionMarkerMode && searchFocusedPoint?.kind === 'loja' && matchesStoreFilters(searchFocusedPoint) &&
      !points.some((point) => point.id === searchFocusedPoint.id)
    ) {
      return [...points, searchFocusedPoint];
    }
    return points;
  }, [
    partnerNetwork,
    matchesStoreFilters,
    teamRouteMapState,
    teamRoutePoints,
    padePortfolioState,
    padePoints.stores,
    territoryPanelActive,
    territoryPoints.stores,
    sqlStorePoints,
    storeFilterCodAg,
    searchFocusedPoint,
    filterStoreScope,
    productionMarkerMode,
    productionFocusStorePoints,
  ]);
  const productionStatusCounts = useMemo(() => productionMarkerCounts(regionStorePoints, productionFocusClassifications),
    [regionStorePoints, productionFocusClassifications]);
  const filteredRegionLojas = useMemo(() => (productionMarkerMode || personalStoreStatus) && productionMarkerBandFilter
    ? regionStorePoints.filter(point => productionFocusClassifications[point.id] === productionMarkerBandFilter)
    : regionStorePoints, [productionMarkerMode, personalStoreStatus, productionMarkerBandFilter, regionStorePoints, productionFocusClassifications]);
  const territoryStoreIds = useMemo(() => territoryPanelActive
    ? new Set(filteredRegionLojas.map(point => String(point.chaveLoja))) : null, [territoryPanelActive, filteredRegionLojas]);
  useTerritoryMap({ mapRef: map, version: mapReadyVersion, state: territoryState,
    onRouteToPoint: routeToMapPoint, storeIds: territoryStoreIds,
    focus: territoryFocus, expanded: leftManagementPanelExpanded,
    onSelect: onTerritorySelect, onShared: onTerritorySharedSelect, onError: onTerritoryMapError,
    markerVisibility: { stores: baseStoresVisible, agencies: baseAgenciesVisible } });

  const markerOrigin = distanceAnalysisMode || journeyRoute || visitRouteMapItems.length || teamRouteMapState || padePortfolioState
    ? null
    : activeOverlayMarkerSelection?.kind === 'loja' ? activeStoreHighlightPoint
    : activeOverlayMarkerSelection?.kind === 'agencia' ? activeAgencyHighlightPoint
    : territorySeat && supervisorsOverlayVisible ? territoryPoints.seats.find(point =>
      point.commercialLevel === seatLevel && Number(point.chaveEntidade) === seatKey) ?? null : null;
  const markerRoute = useMarkerRoute(markerOrigin, filteredRegionLojas,
    territoryPanelActive ? territoryPoints.agencies : sqlAgencyPoints);
  const routeAgency = markerOrigin?.kind === 'loja' ? markerRoute.status?.destinationAgency : undefined;
  const visibleVisitRoute = journeyRoute ?? markerRoute.status?.route ?? null;
  markerRouteDrawRef.current = markerOrigin ? markerRoute.draw : null;
  // Shift+arrastar do Mapbox captura o gesto de seleção de destino.
  const routeGestureActive = distanceAnalysisMode || Boolean(markerOrigin);
  const routeGestureActiveRef = useRef(routeGestureActive);
  routeGestureActiveRef.current = routeGestureActive;
  useEffect(() => {
    if (map.current) setMapBoxZoomEnabled(map.current, !routeGestureActive);
  }, [routeGestureActive]);

  const radiusStores = useMemo(() => {
    if (territoryPanelActive) return territoryPoints.stores;
    if (!productionMarkerMode) return null;
    return productionMarkerBandFilter
      ? productionFocusStorePoints.filter(point => productionFocusClassifications[point.id] === productionMarkerBandFilter)
      : productionFocusStorePoints;
  }, [territoryPanelActive, territoryPoints.stores, productionMarkerMode, productionMarkerBandFilter, productionFocusStorePoints, productionFocusClassifications]);

  // Desligar a camada limpa o filtro de lojas, mas pode manter a agência selecionada.
  const selectedAgencyCode = storeFilterCodAg || (activeOverlayMarkerSelection?.kind === 'agencia'
    ? activeOverlayMarkerSelection.codAg : null);
  const linkedStoreCountForAgency = useMemo(() => {
    if (!selectedAgencyCode || !storesOverlayVisible) return 0;
    const key = normalizeCodAgKey(selectedAgencyCode);
    return filteredRegionLojas.filter((p) => normalizeCodAgKey(p.codAg) === key).length;
  }, [selectedAgencyCode, storesOverlayVisible, filteredRegionLojas]);

  const clearOverlayPointCaches = useCallback(() => {
    overlayAgencyCacheRef.current.clear();
    overlayStoreCacheRef.current.clear();
  }, []);

  const applyAgencyFetchResult = useCallback(
    (points: SqlMapPoint[], mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        overlayAgencyCacheRef.current.clear();
      }
      mergeOverlayPointsIntoCache(overlayAgencyCacheRef.current, points);
      setSqlAgencyPoints([...overlayAgencyCacheRef.current.values()]);
    },
    []
  );

  const applyStoreFetchResult = useCallback(
    (points: SqlMapPoint[], mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        overlayStoreCacheRef.current.clear();
      }
      mergeOverlayPointsIntoCache(overlayStoreCacheRef.current, points);
      setSqlStorePoints([...overlayStoreCacheRef.current.values()]);
    },
    []
  );

  const fitMapToLngLatPoints = useCallback((
    points: Array<{ lngLat: [number, number] }>,
    options?: { padding?: number; maxZoom?: number; duration?: number }
  ) => {
    const m = map.current;
    if (!m || points.length === 0) return false;
    const lngs = points.map((p) => p.lngLat[0]);
    const lats = points.map((p) => p.lngLat[1]);
    const bounds: mapboxgl.LngLatBoundsLike = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
    try {
      m.fitBounds(bounds, {
        padding: options?.padding ?? 72,
        maxZoom: options?.maxZoom ?? (points.length === 1 ? 14 : 12),
        duration: options?.duration ?? 300,
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  /** Clique na legenda: aplica filtro hierárquico + zoom (troca o conteúdo da legenda). */
  const applySeatLegendHierarchy = (
    hierarchy: SqlHierarchyFilter | null,
    zoomPoints: Array<{ lngLat: [number, number] }>,
    options?: { fromBack?: boolean }
  ) => {
    if (!options?.fromBack) {
      seatLegendHistoryRef.current.push(overlaySeatFilterKeyRef.current);
    }
    if (!hierarchy) {
      overlaySeatHierarchyRef.current = null;
      overlaySeatFilterKeyRef.current = null;
      setOverlaySeatFilterKey(null);
    } else {
      const nextKey = JSON.stringify(hierarchy);
      overlaySeatHierarchyRef.current = hierarchy;
      overlaySeatFilterKeyRef.current = nextKey;
      setOverlaySeatFilterKey(nextKey);
    }
    // Navegação na legenda não deve ligar os overlays de agências/lojas:
    // preserva o que o usuário escolheu nos toggles e só limpa o pin de agência.
    clearOverlayPointCaches();
    setStoreFilterCodAg(null);
    setStoreFilterAgencyName(null);
    setPinnedAgencyPoint(null);
    storeFilterCodAgRef.current = null;
    if (zoomPoints.length > 0) fitMapToLngLatPoints(zoomPoints);
  };

  const focusSeatLegendGerencia = (chaveGerenciaArea: string, options?: { fromBack?: boolean }) => {
    const ga = Number(chaveGerenciaArea);
    if (!Number.isFinite(ga) || ga <= 0) return;
    const points = sqlSeatPoints.filter((p) => Number(p.chaveGerenciaArea) === ga);
    applySeatLegendHierarchy({ chaveGerenciaArea: Math.trunc(ga) }, points, options);
  };

  const focusSeatLegendSelectedGc = () => {
    if (!seatLegendSelectedGc?.lngLat) return;
    fitMapToLngLatPoints([{ lngLat: seatLegendSelectedGc.lngLat }]);
  };

  // Zoom automático da legenda acontece apenas no nível gerente de gestão:
  // GC III e GC mantêm a câmera onde está (zoomPoints vazio).
  const focusSeatLegendGc3 = (chaveCoordenacao: string, options?: { fromBack?: boolean }) => {
    const coord = Number(chaveCoordenacao);
    if (!Number.isFinite(coord) || coord <= 0) return;
    applySeatLegendHierarchy({ chaveCoordenacao: Math.trunc(coord) }, [], options);
  };

  const focusSeatLegendGc = (chaveSupervisao: string, _lngLat: [number, number] | null) => {
    const chave = Number(chaveSupervisao);
    if (!Number.isFinite(chave) || chave <= 0) return;
    applySeatLegendHierarchy({ chaveSupervisao: Math.trunc(chave) }, []);
  };

  /** Volta ao estado anterior da legenda (histórico de cliques). */
  const goBackSeatLegend = () => {
    const previousKey =
      seatLegendHistoryRef.current.length > 0
        ? seatLegendHistoryRef.current.pop() ?? null
        : null;
    const previous = parseOverlaySeatHierarchyKey(previousKey);

    if (!previous) {
      // Voltar à visão geral não mexe na câmera (zoom só no nível GG).
      applySeatLegendHierarchy(null, [], { fromBack: true });
      return;
    }

    if (previous.chaveSupervisao != null) {
      const chave = Math.trunc(Number(previous.chaveSupervisao));
      applySeatLegendHierarchy({ chaveSupervisao: chave }, [], { fromBack: true });
      return;
    }

    if (previous.chaveCoordenacao != null) {
      focusSeatLegendGc3(String(Math.trunc(Number(previous.chaveCoordenacao))), { fromBack: true });
      return;
    }

    if (previous.chaveGerenciaArea != null) {
      focusSeatLegendGerencia(String(Math.trunc(Number(previous.chaveGerenciaArea))), {
        fromBack: true,
      });
    }
  };

  const seatLegendCanGoBack =
    seatLegendCompact || seatLegendGc3Detail || seatLegendGgDetail;

  const loadStoreOverlayPoints = useCallback(
    async (options?: {
      codAg?: string | null;
      silent?: boolean;
      hierarchy?: SqlHierarchyFilter | null;
      mapOnly?: boolean;
      popupReady?: boolean;
    }) => {
      const fetchGen = ++overlayStoreFetchGenRef.current;
      const codAg = options?.codAg !== undefined ? options.codAg : null;
      const seatHierarchy = options?.hierarchy ?? overlaySeatHierarchyRef.current;
      const silent = options?.silent === true;
      const hierarchyForFetch =
        options?.hierarchy !== undefined
          ? options.hierarchy
          : codAg
            ? null
            : seatHierarchy ?? null;
      const mapOnly = options?.mapOnly === true;
      const popupReady = !mapOnly && options?.popupReady !== false;

      if (!silent) {
        setLoadingStorePoints(true);
      }
      try {
        const resolvedHierarchy = hierarchyForFetch ?? hierarchyFilterRef.current ?? null;
        const points = await fetchStorePoints(
          codAg
            ? { codAg, hierarchy: null, mapOnly, popupReady }
            : { hierarchy: resolvedHierarchy, mapOnly, popupReady }
        );
        if (fetchGen !== overlayStoreFetchGenRef.current) return points;
        applyStoreFetchResult(points, 'replace');
        loadedStoreScopeRef.current = codAg
          ? `agency:${normalizeCodAgKey(codAg)}:popup`
          : `${hierarchyFilterSignature(resolvedHierarchy)}:popup`;
        return points;
      } finally {
        if (!silent && fetchGen === overlayStoreFetchGenRef.current) setLoadingStorePoints(false);
      }
    },
    [applyStoreFetchResult]
  );

  const resetAgencyStoreFilterSync = useCallback(() => {
    ++overlayStoreFetchGenRef.current;
    overlayStoreCacheRef.current.clear();
    loadedStoreScopeRef.current = null;
    storeFilterCodAgRef.current = null;
    overlaySeatHierarchyRef.current = null;
    seatLegendHistoryRef.current = [];
    overlaySeatFilterKeyRef.current = null;
    setOverlaySeatFilterKey(null);
    setStoreFilterCodAg(null);
    setStoreFilterAgencyName(null);
    setPinnedAgencyPoint(null);
    setSqlStorePoints([]);
    setOverlayMarkerSelection(null);
    setSearchFocusedPoint(null);
    setSelectedStoreHighlightPoint(null);
    setSelectedAgencyHighlightPoint(null);
  }, []);

  const resetAgencyStoreFilterSyncRef = useRef(resetAgencyStoreFilterSync);
  useEffect(() => {
    resetAgencyStoreFilterSyncRef.current = resetAgencyStoreFilterSync;
  }, [resetAgencyStoreFilterSync]);

  useEffect(() => {
    if (plannerGenerationTick === 0) return;
    // As lojas e os pontos do roteiro usam camadas próprias e continuam visíveis.
    setOverlayAgencias(false);
    setOverlayLojas(false);
    setStoreSegmentMenuOpen(false);
    ++overlayStoreFetchGenRef.current;
    setLoadingStorePoints(false);
    storeFilterCodAgRef.current = null;
    setStoreFilterCodAg(null);
    setStoreFilterAgencyName(null);
    setPinnedAgencyPoint(null);
  }, [plannerGenerationTick]);

  const previousTerritoryPanelActive = useRef(false);
  const territoryPreview2027 = territoryState?.data?.preview2027 === true;
  useEffect(() => { setTerritoryTeamVisibility(null); }, [territoryPanelActive, territoryPreview2027]);
  useEffect(() => {
    storeSelectionHydrationGenerationRef.current += 1;
    storeFilterCodAgRef.current = null; setStoreFilterCodAg(null); setStoreFilterAgencyName(null); setPinnedAgencyPoint(null);
    setOverlayMarkerSelection(null); setSelectedStoreHighlightPoint(null); setSelectedAgencyHighlightPoint(null);
    agencyHoverPopupRef.current?.remove();
  }, [territoryState?.simulationComparison?.mode]);
  useEffect(() => {
    if (!territoryPanelActive && !previousTerritoryPanelActive.current) return;
    previousTerritoryPanelActive.current = territoryPanelActive;
    // Clear only transient selection; preserve the normal map's points and toggles.
    storeSelectionHydrationGenerationRef.current += 1;
    storeFilterCodAgRef.current = null;
    setStoreFilterCodAg(null);
    setStoreFilterAgencyName(null);
    setPinnedAgencyPoint(null);
    setOverlayMarkerSelection(null);
    setSelectedStoreHighlightPoint(null);
    setSelectedAgencyHighlightPoint(null);
    setSearchFocusedPoint(null);
    agencyHoverPopupRef.current?.remove();
  }, [territoryPanelActive, territoryPoints.managerKey, territoryState?.showAllPoints, territoryState?.selectedKeys, territoryState?.markerVisibility]);

  useEffect(() => {
    setLocalTerritoryMarkers(territoryState?.markerVisibility ?? { agencies: false });
  }, [territoryPanelActive, territoryState?.filterKey, territoryState?.markerVisibility]);
  useEffect(() => {
    setLocalTerritoryMarkers(current => ({ ...current, stores: territoryState?.markerVisibility?.stores }));
  }, [territoryState?.showAllPoints, territoryState?.markerVisibility?.stores]);

  useEffect(() => {
    if (!territoryPoints.error) return;
    toast({ title: 'Detalhes dos marcadores indisponíveis',
      description: 'Os pontos do território continuam visíveis. Selecione uma loja ou agência para consultar seus detalhes.',
      variant: 'destructive' });
  }, [territoryPoints.error, toast]);

  const clearStoreAgencyFilter = useCallback(async () => {
    if (territoryPanelActive) {
      storeSelectionHydrationGenerationRef.current += 1;
      storeFilterCodAgRef.current = null;
      setStoreFilterCodAg(null);
      setStoreFilterAgencyName(null);
      setPinnedAgencyPoint(null);
      setOverlayMarkerSelection(null);
      setSelectedStoreHighlightPoint(null);
      setSelectedAgencyHighlightPoint(null);
      return;
    }
    resetAgencyStoreFilterSync();
    if (!overlayLojas) {
      return;
    }
    await loadStoreOverlayPoints({
      codAg: null,
      hierarchy: hierarchyFilterRef.current ?? null,
      popupReady: true,
    });
  }, [territoryPanelActive, loadStoreOverlayPoints, overlayLojas, resetAgencyStoreFilterSync]);

  const selectAgencyForStores = useCallback(
    async (codAg: string, agencyName?: string | null, agencyPoint?: SqlMapPoint | null) => {
      const raw = codAg.trim();
      if (!raw) return;
      const asNum = Number(raw.replace(',', '.'));
      const normalized = Number.isFinite(asNum) ? String(Math.trunc(asNum)) : raw;
      const agencyLabel = agencyName?.trim() || 'Agência';
      if (territoryPanelActive) {
        storeFilterCodAgRef.current = normalized;
        setStoreFilterCodAg(normalized);
        setStoreFilterAgencyName(agencyLabel);
        setSelectedStoreHighlightPoint(null);
        if (agencyPoint) setSelectedAgencyHighlightPoint(agencyPoint);
        setTerritoryMarkerVisibility(current => current.stores === false ? { ...current, stores: undefined } : current);
        return;
      }
      const pinned =
        agencyPoint ??
        sqlAgencyPoints.find((p) => normalizeCodAgKey(p.codAg) === normalized) ??
        null;

      storeFilterCodAgRef.current = normalized;
      // Agency selection replaces the overlay with linked stores. Keep its original hierarchy for geographic analysis.
      setAgencyRadiusScope({ base: hierarchyFilterRef.current ?? null, seat: overlaySeatHierarchyRef.current ?? null });
      overlaySeatHierarchyRef.current = null;
      seatLegendHistoryRef.current = [];
      overlaySeatFilterKeyRef.current = null;
      setOverlaySeatFilterKey(null);
      setStoreFilterCodAg(normalized);
      setStoreFilterAgencyName(agencyLabel);
      setPinnedAgencyPoint(pinned);
      setSelectedStoreHighlightPoint(null);
      if (pinned) setSelectedAgencyHighlightPoint(pinned);
      setOverlayLojas(true);

      try {
        const linked = await loadStoreOverlayPoints({ codAg: normalized, popupReady: true });
        if (linked.length === 0) {
          toast({
            title: 'Nenhuma loja vinculada',
            description: `Não há lojas vinculadas à agência ${normalized} - ${agencyLabel}.`,
          });
        }
      } catch (error) {
        console.error('Falha ao carregar lojas da agência:', error);
        toast({
          title: 'Falha ao carregar lojas',
          description:
            error instanceof Error ? error.message : 'Não foi possível buscar lojas vinculadas.',
          variant: 'destructive',
        });
      }
    },
    [territoryPanelActive, setTerritoryMarkerVisibility, loadStoreOverlayPoints, sqlAgencyPoints, toast]
  );

  useEffect(() => {
    selectAgencyForStoresRef.current = selectAgencyForStores;
  }, [selectAgencyForStores]);

  useEffect(() => {
    if (!plannerAgencyFocus) return;
    const m = map.current;
    if (!m) return;

    let released = false;
    let fallbackTimer: number | null = null;
    const releaseInteractions = () => {
      if (released) return;
      released = true;
      if (fallbackTimer != null) window.clearTimeout(fallbackTimer);
      m.off('moveend', releaseInteractions);
      enableMapInteractions(m, { enableBoxZoom: !routeGestureActiveRef.current });
    };

    try {
      m.stop();
      m.once('moveend', releaseInteractions);
      m.easeTo({
        center: plannerAgencyFocus.lngLat,
        zoom: Math.max(m.getZoom(), 9.4),
        pitch: m.getPitch(),
        bearing: m.getBearing(),
        offset: MAPBOX_CONFIG.interactive3d.focusOffset,
        // Foco direto para a agência, sem desaceleração perceptível no final.
        duration: 140,
        easing: (progress) => 1 - Math.pow(1 - progress, 3),
        essential: true,
      });
      // Protege contra estilos/dispositivos que nao disparam moveend ao
      // interromper a animacao. O usuario volta a controlar o mapa logo apos o foco.
      fallbackTimer = window.setTimeout(releaseInteractions, 220);
    } catch {
      /* mapa ainda ajustando o estilo */
      releaseInteractions();
    }

    return () => {
      if (fallbackTimer != null) window.clearTimeout(fallbackTimer);
      m.off('moveend', releaseInteractions);
      enableMapInteractions(m, { enableBoxZoom: !routeGestureActiveRef.current });
    };
  }, [plannerAgencyFocus]);

  useEffect(() => {
    if (!plannerMode || !plannerOpportunityFocus) return;
    const m = map.current;
    if (!m) return;

    const focusOpportunity = () => {
      const mapInst = map.current;
      if (!mapInst) return;
      const mapRect = mapInst.getContainer().getBoundingClientRect();
      const panelRect = document
        .querySelector<HTMLElement>('[data-route-planner-results]')
        ?.getBoundingClientRect();
      const padding = { top: 40, bottom: 40, left: 40, right: 80 };
      const panelOverlapsMap = panelRect
        && panelRect.right > mapRect.left
        && panelRect.left < mapRect.right
        && panelRect.bottom > mapRect.top
        && panelRect.top < mapRect.bottom;
      if (panelOverlapsMap) {
        const panelOnLeft = panelRect.left <= mapRect.left + mapRect.width / 2;
        const minimumVisibleWidth = 180;
        if (panelOnLeft) {
          const coveredWidth = Math.max(0, panelRect.right - mapRect.left + 20);
          padding.left = Math.min(
            coveredWidth,
            Math.max(40, mapRect.width - padding.right - minimumVisibleWidth)
          );
        } else {
          const coveredWidth = Math.max(0, mapRect.right - panelRect.left + 20);
          padding.right = Math.min(
            coveredWidth,
            Math.max(40, mapRect.width - padding.left - minimumVisibleWidth)
          );
        }
      }

      try {
        mapInst.stop();
        mapInst.easeTo({
          center: plannerOpportunityFocus.lngLat,
          zoom: Math.max(mapInst.getZoom(), 10),
          bearing: mapInst.getBearing(),
          pitch: mapInst.getPitch(),
          padding,
          retainPadding: false,
          duration: 180,
          easing: (progress) => progress,
          essential: true,
        });
      } catch {
        /* mapa ainda ajustando o estilo */
      }
    };

    return runWhenMapStyleReady(m, focusOpportunity);
  }, [mapReadyVersion, plannerMode, plannerOpportunityFocus]);

  useEffect(() => {
    if (!plannerMode || !plannerAgencyFocus || plannerRouteAgencies || plannerTerritoryFocus) return;
    const fetchGen = ++plannerStoreFetchGenRef.current;
    setPlannerStoresLoading(true);
    const agencyKey = normalizeCodAgKey(plannerAgencyFocus.codAg);
    const cached = [...overlayStoreCacheRef.current.values()]
      .filter((point) => normalizeCodAgKey(point.codAg) === agencyKey)
      .filter(isStoreOpenForRoute)
      .map((point) => ({ ...point, routeRole: 'origin' as const }));

    // O cache pré-aquecido dá resposta imediata; a consulta abaixo confirma
    // o conjunto completo sem interferir no overlay global de lojas nem
    // reposicionar a camera depois que o usuario comecou a navegar no mapa.
    setPlannerStorePoints(cached);
    void fetchRouteStorePoints({
      codAg: plannerAgencyFocus.codAg,
      hierarchy: null,
    })
      .then((points) => {
        if (fetchGen !== plannerStoreFetchGenRef.current) return;
        const originStores = points
          .filter(isStoreOpenForRoute)
          .map((point) => ({ ...point, routeRole: 'origin' as const }));
        setPlannerStorePoints(originStores);
        setPlannerStoresLoading(false);
      })
      .catch((error) => {
        if (fetchGen === plannerStoreFetchGenRef.current) {
          console.error('Falha ao carregar lojas da origem do roteiro:', error);
          setPlannerStoresLoading(false);
        }
      });
  }, [plannerAgencyFocus, plannerMode, plannerRouteAgencies, plannerTerritoryFocus]);

  useEffect(() => {
    if (!plannerMode || !plannerTerritoryFocus) return;
    const mapInst = map.current;
    if (!mapInst) return;
    const [lng, lat] = plannerTerritoryFocus.center;
    const latPad = plannerTerritoryFocus.radiusKm / 111;
    const lngPad = plannerTerritoryFocus.radiusKm /
      Math.max(20, 111 * Math.cos((lat * Math.PI) / 180));
    const wideViewport = mapInst.getContainer().clientWidth >= 900;

    try {
      mapInst.fitBounds(
        [
          [lng - lngPad, lat - latPad],
          [lng + lngPad, lat + latPad],
        ],
        {
          padding: { top: 64, bottom: 64, left: wideViewport ? 480 : 64, right: 80 },
          maxZoom: 13,
          duration: 220,
          essential: true,
        }
      );
    } catch {
      /* mapa ainda ajustando o estilo */
    }
  }, [plannerMode, plannerTerritoryFocus]);

  useEffect(() => {
    const mapInst = map.current;
    if (!mapInst) return;
    const visible = plannerMode && plannerTerritoryFocus != null;
    const featureCollection = radiusFeatureCollection(
      visible ? plannerTerritoryFocus : null
    );

    return runWhenMapStyleReady(mapInst, () => {
      const currentMap = map.current;
      if (!currentMap) return;
      const source = currentMap.getSource('planner-territory-area') as
        | mapboxgl.GeoJSONSource
        | undefined;
      setMapSourceData(source, featureCollection);
      for (const layerId of ['planner-territory-area-fill', 'planner-territory-area-line']) {
        if (!currentMap.getLayer(layerId)) continue;
        currentMap.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
      }
    });
  }, [mapReadyVersion, plannerMode, plannerTerritoryFocus]);

  useEffect(() => {
    if (!plannerMode || !plannerTerritoryFocus) return;
    let active = true;
    const fetchGen = ++plannerStoreFetchGenRef.current;
    setPlannerStoresLoading(true);
    const { center, radiusKm } = plannerTerritoryFocus;
    const originKey = normalizeCodAgKey(plannerAgencyFocus?.codAg);
    const bbox = plannerCorridorBbox([center], radiusKm);
    setPlannerStorePoints([]);

    void fetchRouteStorePoints({
      bbox,
      hierarchy: null,
      segment: 'varejo',
    })
      .then((points) => {
        if (!active || fetchGen !== plannerStoreFetchGenRef.current) return;
        const territoryStores = points
          .filter(isPlannerOpportunityStore)
          .map((point) => ({
            point,
            distanceKm: distanceToPlannerSegmentKm(point.lngLat, center, center),
          }))
          .filter(({ distanceKm }) => distanceKm <= radiusKm)
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .map(({ point }) => ({
            ...point,
            routeRole: originKey && normalizeCodAgKey(point.codAg) === originKey
              ? 'origin' as const
              : 'corridor' as const,
          }));
        setPlannerStorePoints(territoryStores);
        setPlannerStoresLoading(false);
      })
      .catch((error) => {
        if (active && fetchGen === plannerStoreFetchGenRef.current) {
          console.error('Falha ao carregar lojas do território do roteiro:', error);
          setPlannerStoresLoading(false);
        }
      });

    return () => { active = false; };
  }, [plannerAgencyFocus?.codAg, plannerMode, plannerTerritoryFocus]);

  useEffect(() => {
    if (!plannerRouteAgencies) return;
    let active = true;
    let emitTimer: number | null = null;
    const fetchGen = ++plannerStoreFetchGenRef.current;
    setPlannerStoresLoading(true);
    const { origin, destination } = plannerRouteAgencies;
    const routeId = `planner-preview-${origin.id}-${destination.id}`;
    const originKey = normalizeCodAgKey(origin.codAg);
    const destinationKey = normalizeCodAgKey(destination.codAg);
    const retainedOriginStores = plannerStorePointsRef.current
      .filter((point) => normalizeCodAgKey(point.codAg) === originKey)
      .filter(isPlannerOpportunityStore)
      .map((point) => ({ ...point, routeRole: 'origin' as const }));
    setPlannerStorePoints(retainedOriginStores);

    void (async () => {
      const pointKey = (point: SqlMapPoint) =>
        `${normalizeCodAgKey(point.codAg)}|${point.lngLat[0].toFixed(6)}|${point.lngLat[1].toFixed(6)}|${point.nome}`;
      const visible = new Map<string, SqlMapPoint>();
      for (const point of retainedOriginStores) {
        visible.set(pointKey(point), point);
      }

      const isCurrent = () => active && fetchGen === plannerStoreFetchGenRef.current;
      const emitVisibleStores = () => {
        if (!isCurrent() || emitTimer != null) return;
        // Agrupa respostas que chegam quase juntas para evitar vários reparses do mesmo GeoJSON.
        emitTimer = window.setTimeout(() => {
          emitTimer = null;
          if (isCurrent()) setPlannerStorePoints([...visible.values()]);
        }, 32);
      };
      const replaceCorridorStores = (
        points: SqlMapPoint[],
        routeCoordinates: [number, number][]
      ) => {
        if (!isCurrent()) return;
        for (const [key, point] of visible) {
          if (point.routeRole === 'corridor') visible.delete(key);
        }
        for (const point of points) {
          if (!isPlannerOpportunityStore(point)) continue;
          const codAg = normalizeCodAgKey(point.codAg);
          if (codAg === originKey || codAg === destinationKey) continue;
          if (distanceToPlannerRouteKm(point.lngLat, routeCoordinates) > PLANNER_ROUTE_CORRIDOR_KM) {
            continue;
          }
          visible.set(pointKey(point), { ...point, routeRole: 'corridor' });
          if (visible.size >= PLANNER_ROUTE_MAX_VISIBLE_STORES) break;
        }
        emitVisibleStores();
      };

      const fallbackRouteCoordinates: [number, number][] = [origin.lngLat, destination.lngLat];
      const cachedCorridorStores = [...overlayStoreCacheRef.current.values()]
        .filter(isPlannerOpportunityStore)
        .filter((point) =>
          distanceToPlannerRouteKm(point.lngLat, fallbackRouteCoordinates) <= PLANNER_ROUTE_CORRIDOR_KM
        );
      replaceCorridorStores(cachedCorridorStores, fallbackRouteCoordinates);

      const preliminaryBbox = plannerCorridorBbox(
        fallbackRouteCoordinates,
        PLANNER_ROUTE_CORRIDOR_KM + PLANNER_ROUTE_PREFETCH_MARGIN_KM
      );
      const preliminaryStoresPromise = fetchRouteStorePoints({
        bbox: preliminaryBbox,
        limit: PLANNER_ROUTE_PREFETCH_LIMIT,
        hierarchy: null,
        mapOnly: true,
        segment: 'varejo',
      }).catch((error) => {
        if (isCurrent()) console.error('Falha ao antecipar lojas do corredor:', error);
        return [] as SqlMapPoint[];
      });
      // Publica uma primeira seleção pelo corredor em linha reta enquanto a
      // geometria viária é calculada. A lista aparece cedo e é refinada depois.
      void preliminaryStoresPromise.then((points) => {
        replaceCorridorStores(
          points.map((point) => ({ ...point, plannerDataPending: true })),
          fallbackRouteCoordinates
        );
      });

      const routeCoordinatesPromise = fetchDrivingGeometry(routeId, [
        origin.lngLat,
        destination.lngLat,
      ]);
      const fetchEndpointStores = async (
        codAg: string | undefined,
        routeRole: 'origin' | 'destination'
      ): Promise<{ points: SqlMapPoint[]; routeRole: 'origin' | 'destination' }> => {
        if (!codAg) return { points: [], routeRole };
        try {
          const points = await fetchRouteStorePoints({
            codAg,
            limit: PLANNER_ROUTE_ENDPOINT_LIMIT,
            hierarchy: null,
            segment: 'varejo',
          });
          return { points: points.filter(isPlannerOpportunityStore), routeRole };
        } catch (error) {
          if (isCurrent()) console.error(`Falha ao carregar lojas de ${routeRole}:`, error);
          return { points: [], routeRole };
        }
      };

      const endpointRequests = [fetchEndpointStores(origin.codAg, 'origin')];
      if (originKey !== destinationKey) {
        endpointRequests.push(fetchEndpointStores(destination.codAg, 'destination'));
      }
      const endpointStoresPromise = Promise.all(endpointRequests).then((groups) => {
        if (!isCurrent()) return;
        for (const { points, routeRole } of groups) {
          for (const point of points) {
            visible.set(pointKey(point), { ...point, routeRole });
          }
        }
        emitVisibleStores();
      });

      const routeCoordinates =
        (await routeCoordinatesPromise) ??
        [origin.lngLat, destination.lngLat];
      if (!active || fetchGen !== plannerStoreFetchGenRef.current) return;

      const corridorBbox = plannerCorridorBbox(routeCoordinates, PLANNER_ROUTE_CORRIDOR_KM);
      // Segunda fase: busca os indicadores completos somente para a caixa
      // refinada pela rota viária; a consulta leve acima não compete com ela.
      const areaStores = await fetchRouteStorePoints({
        bbox: corridorBbox,
        limit: PLANNER_ROUTE_DETAIL_LIMIT,
        hierarchy: null,
        segment: 'varejo',
      });
      if (!isCurrent()) return;

      replaceCorridorStores(areaStores, routeCoordinates);
      await endpointStoresPromise;
      if (isCurrent()) setPlannerStoresLoading(false);
    })().catch((error) => {
      if (active && fetchGen === plannerStoreFetchGenRef.current) {
        console.error('Falha ao carregar lojas do corredor do roteiro:', error);
        setPlannerStoresLoading(false);
      }
    });

    return () => {
      active = false;
      if (emitTimer != null) window.clearTimeout(emitTimer);
    };
  }, [plannerRouteAgencies]);

  useEffect(() => {
    if (plannerMode && (plannerAgencyFocus || plannerRouteAgencies)) return;
    ++plannerStoreFetchGenRef.current;
    setPlannerStorePoints([]);
    setPlannerStoresLoading(false);
  }, [plannerMode, plannerAgencyFocus, plannerRouteAgencies]);

  useEffect(() => {
    if (plannerMode || teamRouteMapActive) return;
    const mapInstance = map.current;
    if (!mapInstance) return;
    ++plannerStoreFetchGenRef.current;
    setPlannerStorePoints([]);
    setOverlayMarkerSelection(null);
    setSelectedStoreHighlightPoint(null);
    setSelectedAgencyHighlightPoint(null);

    const clearArtifacts = () => {
      clearPlannerMapArtifacts(mapInstance);
      for (const sourceId of PLANNER_TRANSIENT_SOURCE_IDS) {
        delete lastOverlayFcSignatureRef.current[sourceId];
        delete lastOverlaySourceRef.current[sourceId];
      }
    };
    const cancelReadyClear = runWhenMapStyleReady(mapInstance, clearArtifacts);
    // Garante a limpeza mesmo se o fechamento ocorrer durante uma troca de estilo.
    mapInstance.once('idle', clearArtifacts);
    return () => {
      cancelReadyClear();
      mapInstance.off('idle', clearArtifacts);
    };
  }, [mapReadyVersion, plannerMode, teamRouteMapActive]);

  /** Remove a camada só quando não há rota individual nem comparação ativa. */
  useEffect(() => {
    if (visibleVisitRoute || visitRouteMapItems.length > 0) return;
    const mapInstance = map.current;
    if (!mapInstance) return;
    visitRouteFitIdRef.current = null;
    visitRoutesFitSignatureRef.current = null;
    // Remover uma fonte durante o evento sourcedata pode interromper a
    // atualização interna do Mapbox. Limpe aqui e repita no idle se necessário.
    removeVisitRouteFromMap(mapInstance);
    if (!mapInstance.getSource('visit-route')) return;
    const retry = () => removeVisitRouteFromMap(mapInstance);
    mapInstance.once('idle', retry);
    return () => { mapInstance.off('idle', retry); };
  }, [mapReadyVersion, visibleVisitRoute, visitRouteMapItems.length]);

  useEffect(() => {
    onPlannerStoresChange?.(plannerMode ? plannerStorePoints : []);
  }, [onPlannerStoresChange, plannerMode, plannerStorePoints]);

  useEffect(() => {
    onPlannerStoresLoadingChange?.(plannerMode && plannerStoresLoading);
  }, [onPlannerStoresLoadingChange, plannerMode, plannerStoresLoading]);

  const clearSupervisorOverlayFilter = useCallback(async () => {
    ++overlayAgencyFetchGenRef.current;
    ++overlayStoreFetchGenRef.current;
    loadedAgencyScopeRef.current = null;
    loadedStoreScopeRef.current = null;
    setLoadingAgencyPoints(false);
    setLoadingStorePoints(false);
    const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
    const supervisionAreaSource = map.current?.getSource('supervision-area') as
      | mapboxgl.GeoJSONSource
      | undefined;
    setMapSourceData(supervisionAreaSource, emptyFc);
    const supervisionsCompareSource = map.current?.getSource('supervisions-compare') as
      | mapboxgl.GeoJSONSource
      | undefined;
    setMapSourceData(supervisionsCompareSource, emptyFc);

    overlaySeatHierarchyRef.current = null;
    seatLegendHistoryRef.current = [];
    overlaySeatFilterKeyRef.current = null;
    setOverlaySeatFilterKey(null);
    setOverlayMarkerSelection(null);
    setSelectedStoreHighlightPoint(null);
    setSelectedAgencyHighlightPoint(null);
    overlayAgencyCacheRef.current.clear();
    overlayStoreCacheRef.current.clear();
    lastOverlayFcSignatureRef.current = {};
    setSqlAgencyPoints([]);
    setSqlStorePoints([]);
    setOverlayAgencias(false);
    setOverlayLojas(false);

  }, []);

  const visibleSearchOptions = useMemo(() => {
    const q = normalizeText(searchQuery);
    if (q.length < 2) return [];
    const states = stateSearchOptions.filter((item) => normalizeText(item.label).includes(q)
      && (!productionHeatmapScope || productionHeatmapScope.allowsState(item.uf ?? null)));
    const municipalities =
      municipalitySearchOptions.length > 0
        ? municipalitySearchOptions.filter((item) => normalizeText(item.label).includes(q)
          && canSelectProductionMunicipality(productionHeatmapScope, productionHeatmapUf, item.feature))
        : filterMunicipalitySearchOptions(allMunicipalitiesFcRef.current, searchQuery, 8, productionHeatmapScope, productionHeatmapUf);
    const agencies = filterAgencySearchOptions(sqlAgencyPoints, searchQuery, 6);
    const inss = filterInssSearchOptions(inssMap.data?.points ?? [], searchQuery);
    return [
      ...states.slice(0, 6),
      ...municipalities.slice(0, 8),
      ...agencies,
      ...inss,
      ...storeSearchOptions.filter(option => matchesStoreFilters(option.point)).slice(0, 8),
    ];
  }, [
    searchQuery,
    stateSearchOptions,
    productionHeatmapScope,
    productionHeatmapUf,
    municipalitySearchOptions,
    municipalitiesGeoVersion,
    sqlAgencyPoints,
    storeSearchOptions,
    matchesStoreFilters,
    inssMap.data,
  ]);

  const storeSearchHierarchyKey =
    overlaySeatFilterKey ?? hierarchyFilterSignature(hierarchyFilter);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!searchOpen || normalizeText(query).length < 2) {
      setStoreSearchOptions([]);
      setStoreSearchLoading(false);
      return;
    }

    let active = true;
    setStoreSearchOptions([]);
    setStoreSearchLoading(true);
    const timer = window.setTimeout(() => {
      const activeHierarchy = overlaySeatHierarchyRef.current ?? hierarchyFilterRef.current ?? null;
      void fetchStorePoints({
        search: query,
        limit: 8,
        hierarchy: activeHierarchy,
        popupReady: true,
      })
        .then((points) => {
          if (!active) return;
          setStoreSearchOptions(buildStoreSearchOptions(points));
        })
        .catch((error) => {
          if (!active) return;
          setStoreSearchOptions([]);
          console.warn('Falha ao buscar lojas para o autocomplete:', error);
        })
        .finally(() => {
          if (active) setStoreSearchLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchOpen, searchQuery, storeSearchHierarchyKey]);

  // O catálogo nacional possui milhares de polígonos. Carrega somente quando
  // uma busca municipal realmente precisa dele, em vez de bloquear a abertura.
  useEffect(() => {
    if (!searchOpen || normalizeText(searchQuery).length < 2) return;
    if (!/[a-z]/.test(normalizeText(searchQuery))) return;
    if (municipalitySearchOptions.length > 0) return;
    if (allMunicipalitiesFcRef.current.features.length > 0) return;
    void loadAllMunicipalitiesRef.current().catch((error) => {
      console.warn('Falha ao preparar municípios do Brasil para busca:', error);
    });
  }, [searchOpen, searchQuery, municipalitySearchOptions.length, mapReadyVersion]);

  const hasStatePanel = Boolean(selectedStateLabel && expressoMetrics);
  const [statePanelMinimized, setStatePanelMinimized] = useState(false);
  /** Painel ocupando a tela (expandido). Minimizado mantém a seleção mas libera o layout.
   *  No mapa de produção o painel de estado não existe, então não deve deslocar o layout. */
  const statePanelExpanded = hasStatePanel && !statePanelMinimized && !productionHeatmapActive;
  const productionStoresPanelExpanded =
    productionHeatmapActive && productionStoresPanelOpen && !productionStoresPanelMinimized;
  const rightSidePanelExpanded =
    plannerResultsPanelExpanded ||
    (statePanelExpanded && !plannerMode) ||
    productionStoresPanelExpanded;
  const rightMapControlsClass = statePanelExpanded && !plannerMode
    ? 'right-[calc(min(96vw,420px)+0.75rem)]'
    : 'right-[calc(min(96vw,480px)+0.75rem)]';

  useEffect(() => {
    onProductionStoresPanelExpandedChange?.(productionStoresPanelExpanded);
  }, [productionStoresPanelExpanded, onProductionStoresPanelExpandedChange]);

  useEffect(() => {
    return () => onProductionStoresPanelExpandedChange?.(false);
  }, [onProductionStoresPanelExpandedChange]);

  /** Linhas do painel de lojas: mesmo recorte visível no mapa (respeita o filtro do termômetro). */
  const productionStoresPanelRows = useMemo(() => {
    if (!productionHeatmapActive) return [];
    if (!productionHeatmapClassFilter || productionHeatmapClassFilter.length === 0) {
      return productionHeatmapRows;
    }
    return productionHeatmapRows.filter((row) =>
      productionHeatmapClassFilter.includes(
        productionQuantileClass(Number(row.value) || 0, productionHeatmapScale.thresholds)
      )
    );
  }, [
    productionHeatmapActive,
    productionHeatmapRows,
    productionHeatmapClassFilter,
    productionHeatmapScale,
  ]);

  /** Resumo do painel de lojas recalculado quando o filtro de faixas está ativo. */
  const productionStoresPanelSummary = useMemo(() => {
    if (!productionHeatmapClassFilter || productionHeatmapClassFilter.length === 0) {
      return productionHeatmapSummary;
    }
    const producingStores = productionStoresPanelRows.reduce(
      (sum, row) => sum + (Number(row.producingStores) || 0),
      0
    );
    const municipalitiesWithData = productionStoresPanelRows.filter(
      (row) => (Number(row.producingStores) || 0) > 0 || (Number(row.value) || 0) !== 0
    ).length;
    const storeCount = Math.max(
      producingStores,
      productionStoresPanelRows.reduce((sum, row) => sum + (Number(row.storeCount) || 0), 0)
    );
    const municipalityCount = Math.max(municipalitiesWithData, productionStoresPanelRows.length);
    return {
      value: productionStoresPanelRows.reduce((sum, row) => sum + (Number(row.value) || 0), 0),
      producingStores,
      municipalitiesWithData,
      storeCount,
      municipalityCount,
      excludedStoresWithoutMunicipality: 0,
    };
  }, [productionHeatmapClassFilter, productionHeatmapSummary, productionStoresPanelRows]);

  /** Foca o município clicado no painel. Se o calor está no Brasil, entra no UF primeiro. */
  const applyProductionMunicipalityCamera = useCallback((row: ProductionHeatmapRow) => {
    const m = map.current;
    if (!m) return false;
    const code = String(row.municipalityCode ?? '');
    const feature = municipalitiesFcRef.current.features.find(
      (item) => String(item.properties?.heatMunicipalityCode ?? '') === code
    );
    if (!feature) return false;
    const selectedSource = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
    setMapSourceData(selectedSource, { type: 'FeatureCollection', features: [feature] });
    const bounds = featureCollectionBounds({ type: 'FeatureCollection', features: [feature] });
    if (!bounds) return true;
    try {
      m.fitBounds(bounds, { padding: 96, maxZoom: 10.5, duration: 650 });
    } catch {
      /* ignore */
    }
    return true;
  }, []);
  applyProductionMunicipalityCameraRef.current = applyProductionMunicipalityCamera;

  const focusProductionMunicipality = useCallback((row: ProductionHeatmapRow) => {
    const scope = productionHeatmapScopeRef.current;
    if (scope && !scope.allowsMunicipality(row.municipalityCode)) return;
    const uf = String(row.uf ?? '').trim().toUpperCase();
    const currentUf = String(productionHeatmapUfRef.current ?? '').trim().toUpperCase();
    if (uf && uf !== currentUf) {
      pendingProductionMunicipalityFocusRef.current = row;
      const option = stateSearchOptionsRef.current.find(
        (item) => String(item.uf ?? '').toUpperCase() === uf
      );
      if (option?.feature) {
        selectStateFeatureRef.current?.(option.feature);
      } else {
        productionHeatmapUfRef.current = uf;
      }
      onProductionHeatmapStateChangeRef.current?.(uf, option?.label || uf);
      return;
    }
    pendingProductionMunicipalityFocusRef.current = null;
    applyProductionMunicipalityCamera(row);
  }, [applyProductionMunicipalityCamera]);

  const hoveredProductionStore = useMemo(
    () =>
      filteredRegionLojas.find(
        (point) => String(point.chaveLoja ?? '').trim() === productionHoveredStoreKey
      ) ?? null,
    [filteredRegionLojas, productionHoveredStoreKey]
  );

  const productionPriorityBadgeFeatureCollection = useMemo(
    () =>
      buildPlannerPriorityBadgeFeatureCollection(
        filteredRegionLojas,
        productionFocusClassifications
      ),
    [filteredRegionLojas, productionFocusClassifications]
  );

  /** Markers do indicador ativados pela barra de busca ou pelo ranking lateral. */
  const productionStoresOverlayActive = productionMarkerMode && productionStoreMarkersEnabled;
  /** Só no drill-down municipal: esconde o calor e foca as lojas do município. */
  const productionMunicipalityFocusActive = Boolean(
    productionMunicipalityDetail?.municipality
  );
  const productionFocusMunicipalityCode = String(
    productionMunicipalityDetail?.municipality?.municipalityCode ?? ''
  ).trim();
  const productionMunicipalityFocusActiveRef = useRef(false);
  const productionFocusMunicipalityCodeRef = useRef('');
  const productionHeatmapClassFilterRef = useRef(productionHeatmapClassFilter);
  productionMunicipalityFocusActiveRef.current = productionMunicipalityFocusActive;
  productionFocusMunicipalityCodeRef.current = productionFocusMunicipalityCode;
  productionHeatmapClassFilterRef.current = productionHeatmapClassFilter;

  /** Aplica calor municipal + oco/borda do foco (lê refs — seguro após async). */
  const applyProductionFocusChromePaint = useCallback(() => {
    const m = map.current;
    if (!m) {
      return false;
    }
    if (!m.isStyleLoaded()) {
      return false;
    }
    if (!productionHeatmapActiveRef.current) {
      return false;
    }
    if (!m.getLayer('municipalities-context-fill') || !m.getLayer('municipalities-context-line')) {
      return false;
    }

    const heatHidden = productionMunicipalityFocusActiveRef.current;
    const focusMunicipalityCode = productionFocusMunicipalityCodeRef.current;
    const metric = productionHeatmapMetricRef.current;
    const classFilter = productionHeatmapClassFilterRef.current;
    const baseFillColor = metric
      ? (buildProductionHeatmapFillColorExpression(classFilter, {
          hideZero: true,
        }) as mapboxgl.ExpressionSpecification)
      : '#c8dcf0';
    const fillColor: mapboxgl.ExpressionSpecification | string =
      heatHidden && focusMunicipalityCode
        ? ([
            'case',
            ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
            'rgba(0, 0, 0, 0)',
            baseFillColor,
          ] as unknown as mapboxgl.ExpressionSpecification)
        : baseFillColor;
    const fillOpacity: mapboxgl.ExpressionSpecification | number =
      heatHidden && focusMunicipalityCode
        ? ([
            'case',
            ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
            0,
            metric ? 0.68 : 0.18,
          ] as unknown as mapboxgl.ExpressionSpecification)
        : metric
          ? 0.68
          : 0.18;
    const boundaryColor = [
      'case',
      ...(heatHidden && focusMunicipalityCode
        ? [
            ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
            '#0f766e',
          ]
        : []),
      ['==', ['get', 'heatMissing'], 1],
      '#64748b',
      ['==', ['get', 'heatZero'], 1],
      '#64748b',
      ['in', ['get', 'heatClass'], ['literal', [3, 4]]],
      '#f1f5f9',
      '#334155',
    ] as unknown as mapboxgl.ExpressionSpecification;
    const lineColor: mapboxgl.ExpressionSpecification | string = metric
      ? ([
          'step',
          ['zoom'],
          '#475569',
          6.5,
          boundaryColor,
        ] as unknown as mapboxgl.ExpressionSpecification)
      : '#0369a1';
    const detailedLineOpacity: mapboxgl.ExpressionSpecification | number =
      heatHidden && focusMunicipalityCode
        ? ([
            'case',
            ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
            1,
            0.62,
          ] as unknown as mapboxgl.ExpressionSpecification)
        : metric
          ? ([
              'case',
              ['==', ['get', 'heatMissing'], 1],
              0.5,
              ['==', ['get', 'heatZero'], 1],
              0.5,
              ...(classFilter && classFilter.length > 0
                ? ([
                    [
                      '!',
                      ['in', ['get', 'heatClass'], ['literal', [...classFilter]]],
                    ],
                    0.42,
                  ] as const)
                : []),
              0.72,
            ] as unknown as mapboxgl.ExpressionSpecification)
          : 0.32;
    const lineOpacity: mapboxgl.ExpressionSpecification | number = metric
      ? ([
          'step',
          ['zoom'],
          0.16,
          6.5,
          detailedLineOpacity,
        ] as unknown as mapboxgl.ExpressionSpecification)
      : detailedLineOpacity;
    const lineWidth: mapboxgl.ExpressionSpecification =
      heatHidden && focusMunicipalityCode
        ? ([
            'interpolate',
            ['linear'],
            ['zoom'],
            4,
            [
              'case',
              ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
              0.65,
              0.25,
            ],
            6.4,
            [
              'case',
              ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
              1,
              0.45,
            ],
            7,
            [
              'case',
              ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
              2.6,
              0.85,
            ],
            12,
            [
              'case',
              ['==', ['get', 'heatMunicipalityCode'], focusMunicipalityCode],
              3.8,
              1.55,
            ],
          ] as unknown as mapboxgl.ExpressionSpecification)
        : ([
            'interpolate',
            ['linear'],
            ['zoom'],
            4,
            0.25,
            6.4,
            0.45,
            7,
            0.85,
            10,
            1.25,
            13,
            1.65,
          ] as unknown as mapboxgl.ExpressionSpecification);

    try {
      m.setPaintProperty('municipalities-context-fill', 'fill-color', fillColor);
      m.setPaintProperty('municipalities-context-fill', 'fill-opacity', fillOpacity);
      m.setPaintProperty('municipalities-context-line', 'line-color', lineColor);
      m.setPaintProperty('municipalities-context-line', 'line-width', lineWidth);
      m.setPaintProperty('municipalities-context-line', 'line-opacity', lineOpacity);
      if (isStandardStyleUrl(activeBaseStyle)) {
        m.setPaintProperty('municipalities-context-fill', 'fill-emissive-strength', 1);
        m.setPaintProperty('municipalities-context-line', 'line-emissive-strength', 1);
      }
    } catch {
      return false;
    }

    return true;
  }, [activeBaseStyle]);

  const applyProductionFocusChromePaintRef = useRef(applyProductionFocusChromePaint);
  applyProductionFocusChromePaintRef.current = applyProductionFocusChromePaint;

  /** Pinta o calor municipal de um UF (caminho rápido e determinístico). */
  const paintProductionHeatmapForUf = useCallback(async (uf: string) => {
    const m = map.current;
    const ufCode = String(uf ?? '').trim().toUpperCase();
    if (!m || !ufCode || !productionHeatmapActiveRef.current) return false;
    const requestId = ++paintProductionUfRequestRef.current;
    try {
      const munis = await loadMunicipiosByUfRef.current(ufCode);
      if (requestId !== paintProductionUfRequestRef.current) return false;
      if (!map.current || !munis || munis.features.length === 0) return false;
      if (!productionHeatmapActiveRef.current) return false;
      // Aborta só se outro UF já foi escolhido. UF ainda null na prop (otimista) ok.
      const currentUf = (productionHeatmapUfRef.current || '').toUpperCase();
      if (currentUf && currentUf !== ufCode) return false;

      const ufRows = productionHeatmapRowsRef.current.filter(
        (row) => String(row.uf ?? '').toUpperCase() === ufCode
      );
      const scale = buildProductionQuantileScale(
        ufRows.map((row) => Number(row.value) || 0)
      );
      const merged = mergeProductionHeatmapIntoFeatureCollection(
        munis,
        ufRows.length > 0 ? ufRows : productionHeatmapRowsRef.current,
        scale.thresholds.length > 0 ? scale : productionHeatmapScaleRef.current
      );
      municipalitiesRawFcRef.current = munis;
      municipalitiesFcRef.current = merged;
      const ctx = map.current.getSource('municipalities-context') as mapboxgl.GeoJSONSource | undefined;
      setMapSourceData(ctx, merged);
      for (const layerId of [
        'municipalities-context-fill',
        'municipalities-context-line',
      ] as const) {
        if (!map.current.getLayer(layerId)) continue;
        try {
          map.current.setLayoutProperty(layerId, 'visibility', 'visible');
        } catch {
          /* estilo recarregando */
        }
      }
      try {
        if (map.current.getLayer('br-states-choropleth')) {
          map.current.setPaintProperty('br-states-choropleth', 'fill-opacity', 0);
        }
      } catch {
        /* ignore */
      }
      const painted = applyProductionFocusChromePaintRef.current();
      const scopedMunicipality = productionHeatmapMunicipalityCodeRef.current;
      if (scopedMunicipality) {
        const row = ufRows.find((item) => item.municipalityCode === scopedMunicipality);
        if (row) applyProductionMunicipalityCameraRef.current(row);
      }
      if (!painted && map.current) {
        map.current.once('idle', () => {
          if (requestId !== paintProductionUfRequestRef.current) return;
          if (!productionHeatmapActiveRef.current) return;
          applyProductionFocusChromePaintRef.current();
        });
      }
      const pending = pendingProductionMunicipalityFocusRef.current;
      if (pending) {
        const pendingUf = String(pending.uf ?? '').trim().toUpperCase();
        if (!pendingUf || pendingUf === ufCode) {
          const applyPending = () => {
            const stillPending = pendingProductionMunicipalityFocusRef.current;
            if (!stillPending) return;
            if (applyProductionMunicipalityCameraRef.current(stillPending)) {
              pendingProductionMunicipalityFocusRef.current = null;
            }
          };
          if (!applyProductionMunicipalityCameraRef.current(pending)) {
            map.current?.once('idle', applyPending);
          } else {
            pendingProductionMunicipalityFocusRef.current = null;
          }
        }
      }
      return true;
    } catch (error) {
      console.warn('Falha ao pintar calor municipal do UF:', error);
      return false;
    }
  }, []);

  const paintProductionHeatmapForUfRef = useRef(paintProductionHeatmapForUf);
  paintProductionHeatmapForUfRef.current = paintProductionHeatmapForUf;

  const previousProductionMunicipalityCodeRef = useRef(productionHeatmapMunicipalityCode);
  useEffect(() => {
    const previous = previousProductionMunicipalityCodeRef.current;
    previousProductionMunicipalityCodeRef.current = productionHeatmapMunicipalityCode;
    if (productionHeatmapMunicipalityCode || !productionHeatmapActive || !productionHeatmapUf) return;
    if (productionHeatmapScope && !productionHeatmapScope.allowsState(productionHeatmapUf)) return;
    // A UF inicial da carteira também precisa do enquadramento e do destaque do clique.
    if (!previous && selectedStateCodeRef.current === productionHeatmapUf) return;
    const state = stateSearchOptions.find((option) => option.uf === productionHeatmapUf);
    if (state) selectStateFeatureRef.current?.(state.feature);
  }, [productionHeatmapMunicipalityCode, productionHeatmapActive, productionHeatmapUf, productionHeatmapScope, stateSearchOptions, mapReadyVersion]);

  // A seleção da UF carrega e pinta a malha municipal.
  useEffect(() => {
    if (!productionHeatmapActive || !productionHeatmapUf) return;
    void paintProductionHeatmapForUf(productionHeatmapUf);
  }, [
    productionHeatmapActive,
    productionHeatmapUf,
    productionHeatmapRows,
    productionHeatmapScale,
    productionHeatmapMetric,
    productionHeatmapClassFilter,
    mapReadyVersion,
    paintProductionHeatmapForUf,
  ]);

  // Voltar à lista do estado: remove o anel de seleção do município.
  useEffect(() => {
    if (productionMunicipalityFocusActive || productionHeatmapMunicipalityCode) return;
    const m = map.current;
    if (!m?.isStyleLoaded() || !productionHeatmapActive) return;
    try {
      const selected = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
      setMapSourceData(selected, { type: 'FeatureCollection', features: [] });
    } catch {
      /* ignore */
    }
  }, [productionMunicipalityFocusActive, productionHeatmapActive, productionHeatmapMunicipalityCode]);

  /** Toda nova seleção de estado/município reabre o painel (cancela o estado minimizado). */
  useEffect(() => {
    setStatePanelMinimized(false);
  }, [selectedStateLabel, selectedCityLabel]);

  const dismissMapMarkerDock = () => {
    if (teamRouteMapState) {
      onTeamRouteMapSelect?.({ ownerKey: teamRouteMapState.ownerKey, id: null, tick: Date.now() });
      return;
    }
    if (padePortfolioState) {
      onPadePlaceSelect?.(null);
      return;
    }
    if (storeFilterCodAg) {
      void clearStoreAgencyFilter();
      return;
    }
    if (overlaySeatFilterKey || overlaySeatHierarchyRef.current) {
      void clearSupervisorOverlayFilter();
      return;
    }
    storeSelectionHydrationGenerationRef.current += 1;
    setOverlayMarkerSelection(null);
    setSearchFocusedPoint(null);
    setSelectedStoreHighlightPoint(null);
    setSelectedAgencyHighlightPoint(null);
  };
  const hasMapSelection = Boolean(
    selectedStateFeature || selectedMunicipalityFeature || selectedCityLabel
  );
  const selectedStateUf = useMemo(
    () => resolveStateCode(selectedStateFeature?.properties),
    [selectedStateFeature]
  );
  const productionDetailMunicipality = productionMunicipalityDetail?.municipality;
  const productionMunicipalityLabel = productionHeatmapActive
    ? (productionDetailMunicipality && productionDetailMunicipality.uf === productionHeatmapUf
        ? productionDetailMunicipality.municipalityName
        : null)
      ?? (selectedStateCodeRef.current === productionHeatmapUf ? selectedCityLabel : null)
    : null;

  useEffect(() => {
    onProductionMunicipalityLabelChange?.(productionMunicipalityLabel);
  }, [onProductionMunicipalityLabelChange, productionMunicipalityLabel]);

  const populationContextKey = `${selectedStateUf ?? ''}:${selectedMunicipalityIbge ?? ''}`;
  const populationEnabled = populationScope === populationContextKey;
  useEffect(() => {
    setPopulationScope(null);
  }, [populationContextKey]);

  const regionPopulation = useRegionPopulation({
    mapRef: map, version: mapReadyVersion, uf: selectedStateUf,
    municipalityCode: selectedMunicipalityIbge == null ? null : String(selectedMunicipalityIbge),
    enabled: populationEnabled && municipalityMeshVisible && !productionHeatmapActive,
    indicator: 'population', loadMesh: loadMunicipiosByUfRef,
  });
  const municipalityCount = regionPopulation.municipalityCount;
  const [regionManagers, setRegionManagers] = useState<SqlMapPoint[] | null>(null);
  const [regionManagersLoading, setRegionManagersLoading] = useState(false);
  const [regionManagersError, setRegionManagersError] = useState(false);
  const regionManagerScopeKey = JSON.stringify(hierarchyFilter ?? {});
  useEffect(() => {
    let active = true;
    setRegionManagers(null);
    setRegionManagersError(false);
    if (!selectedStateUf || productionHeatmapActive) { setRegionManagersLoading(false); return; }
    setRegionManagersLoading(true);
    void fetchCommercialSeatPoints({ hierarchy: JSON.parse(regionManagerScopeKey) })
      .then((points) => { if (active) setRegionManagers(points); })
      .catch(() => { if (active) setRegionManagersError(true); })
      .finally(() => { if (active) setRegionManagersLoading(false); });
    return () => { active = false; };
  }, [selectedStateUf, productionHeatmapActive, regionManagerScopeKey]);
  const regionManagerCount = useMemo(() => {
    if (!regionManagers) return null;
    const points = filterRegionMapPoints(regionManagers, selectedMunicipalityFeature, selectedStateFeature);
    return new Set(points.flatMap((point) => {
      const person = point.email?.trim().toLowerCase() || normalizeText(point.personName || point.warName);
      return person ? [person] : [];
    })).size;
  }, [regionManagers, selectedMunicipalityFeature, selectedStateFeature]);

  useEffect(() => {
    let active = true;
    setSqlExpressoMetrics(null);
    if (!selectedStateUf || productionHeatmapActive) {
      return () => {
        active = false;
      };
    }

    void fetchExpressoStateMetrics(selectedStateUf, selectedMunicipalityIbge)
      .then((metrics) => {
        if (!active) return;
        if (metrics && Array.isArray(metrics.produtos) && metrics.produtos.length > 0) {
          setSqlExpressoMetrics(metrics);
          return;
        }
        setSqlExpressoMetrics(null);
      })
      .catch((error) => {
        if (!active) return;
        console.warn('Falha ao carregar métricas Expresso via SQL, usando fallback mock.', error);
        setSqlExpressoMetrics(null);
      });

    return () => {
      active = false;
    };
  }, [selectedStateUf, selectedMunicipalityIbge, productionHeatmapActive]);

  const clusterClickHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const regionOverlayClickHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const regionOverlayAgencyClickHandlerRef = useRef<
    ((e: mapboxgl.MapLayerMouseEvent) => void) | null
  >(null);

  useEffect(() => {
    municipalityMeshVisibleRef.current = municipalityMeshVisible;
    if (!municipalityMeshVisible || productionHeatmapActive) {
      municipalityPreviewRef.current?.remove();
    }
  }, [municipalityMeshVisible, productionHeatmapActive]);

  useEffect(() => {
    compareSupervisionAreasRef.current = compareSupervisionAreas;
  }, [compareSupervisionAreas]);

  useEffect(() => {
    hierarchyFilterRef.current = hierarchyFilter;
  }, [hierarchyFilter]);

  useEffect(() => {
    overlaySeatFilterKeyRef.current = overlaySeatFilterKey;
  }, [overlaySeatFilterKey]);

  useEffect(() => {
    storeFilterCodAgRef.current = storeFilterCodAg;
  }, [storeFilterCodAg]);

  const meshSelectionEnabled = () =>
    municipalityMeshVisibleRef.current || productionHeatmapActiveRef.current;
  const agencyHoverMoveHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const agencyHoverLeaveHandlerRef = useRef<((e: mapboxgl.MapLayerMouseEvent) => void) | null>(null);
  const agencyHoverPopupRef = useRef<mapboxgl.Popup | null>(null);
  const overlayMarkerHoverLayersRef = useRef<string[]>([]);
  const pointFocusCameraActiveRef = useRef(false);
  const preFocusCameraRef = useRef<SavedMapCamera | null>(null);
  useEffect(() => {
    const instance = map.current;
    if (!instance || !partner || (!partnerArea && !partnerNetwork)) return;
    const bounds = !focusNetwork && partnerArea && featureBounds(partnerArea);
    const frame = new mapboxgl.LngLatBounds(bounds || undefined);
    // Na visão geral, inclui até o funcionário que mora longe da carteira.
    if (!focusNetwork) frame.extend(partner.lngLat);
    if (partnerNetwork) {
      for (const point of [...partnerNetwork.agencies, ...partnerNetwork.stores.filter(matchesStoreFilters)]) frame.extend(point.lngLat);
    }
    if (frame.isEmpty()) return;
    pointFocusCameraActiveRef.current = false;
    preFocusCameraRef.current = null;
    const width = instance.getContainer().clientWidth;
    instance.fitBounds(frame, {
      padding: width >= 1024 ? { left: 460, top: 80, bottom: 96, right: 136 } : 48,
      maxZoom: focusNetwork || !bounds ? 15 : 10.5, pitch: 0, bearing: 0, duration: 700,
      retainPadding: false,
    });
  }, [partner, partnerArea, partnerNetwork, focusNetwork, matchesStoreFilters]);
  /** Evita seleção de UF/município no mesmo clique que saiu do foco 3D. */
  const suppressMeshSelectionClickRef = useRef(false);
  const mapPointerGestureGuardRef = useRef<ReturnType<typeof attachMapPointerGestureGuard> | null>(
    null
  );

  const handleSearchSelect = (option: SearchOption) => {
    if (option.kind === 'inss') {
      setOverlayInss(true);
      setInssSearchSelection(current => ({ id: option.point.id, tick: (current?.tick ?? 0) + 1 }));
      setSearchFocusedPoint(null);
      setOverlayMarkerSelection(null);
      setSelectedStoreHighlightPoint(null);
      setSelectedAgencyHighlightPoint(null);
      agencyHoverPopupRef.current?.remove();
      const m = map.current;
      if (m) {
        if (!pointFocusCameraActiveRef.current) preFocusCameraRef.current = captureMapCamera(m);
        animateToPointFocus(m, option.point.lngLat, { minZoom: 12 });
        pointFocusCameraActiveRef.current = true;
      }
      setSearchQuery(option.label);
      setSearchOpen(false);
      window.setTimeout(() => reportTutorialAction('map-search-result-selected'), 0);
      return;
    }
    if (option.kind === 'agencia' || option.kind === 'loja') {
      const point = option.point;
      const feature = regionPointsToFeatureCollection([point]).features[0];
      setSearchFocusedPoint(point);
      if (option.kind === 'agencia') {
        setAgencyRadiusScope({ base: hierarchyFilterRef.current ?? null, seat: overlaySeatHierarchyRef.current ?? null });
        applyAgencyFetchResult([point], 'merge');
        setOverlayAgencias(true);
        setOverlayMarkerSelection(readAgencyPopupInfoFromProperties(feature.properties));
        setSelectedStoreHighlightPoint(null);
        setSelectedAgencyHighlightPoint(point);
      } else {
        applyStoreFetchResult([point], 'merge');
        setOverlayLojas(true);
        setOverlayMarkerSelection(readStorePopupInfoFromProperties(feature.properties));
        setSelectedAgencyHighlightPoint(null);
        setSelectedStoreHighlightPoint(point);
      }

      const m = map.current;
      if (m) {
        if (!pointFocusCameraActiveRef.current) {
          preFocusCameraRef.current = captureMapCamera(m);
        }
        animateToPointFocus(m, point.lngLat);
        pointFocusCameraActiveRef.current = true;
      }
      setSearchQuery(option.label);
      setSearchOpen(false);
      window.setTimeout(() => reportTutorialAction('map-search-result-selected'), 0);
      return;
    }
    if (!('feature' in option)) return;

    if (!meshSelectionEnabled()) {
      const m = map.current;
      if (m) {
        fitMapToRegionFeature(m, option.feature, option.kind);
      }
      setSearchQuery(option.label);
      setSearchOpen(false);
      window.setTimeout(() => reportTutorialAction('map-search-result-selected'), 0);
      return;
    }
    if (option.kind === 'estado') {
      selectStateFeatureRef.current?.(option.feature);
      window.setTimeout(() => reportTutorialAction('map-search-result-selected'), 0);
      return;
    }
    selectMunicipalityFeatureRef.current?.(option.feature);
    window.setTimeout(() => reportTutorialAction('map-search-result-selected'), 0);
  };

  const handleZoomIn = () => {
    const m = map.current;
    if (!m) return;
    try {
      m.zoomIn({ duration: 250 });
    } catch {
      /* ignore */
    }
  };

  const handleZoomOut = () => {
    const m = map.current;
    if (!m) return;
    try {
      m.zoomOut({ duration: 250 });
    } catch {
      /* ignore */
    }
  };

  const handleResetMapView2d = () => {
    const m = map.current;
    if (!m) return;
    preFocusCameraRef.current = null;
    pointFocusCameraActiveRef.current = false;
    resetToTopDownView(m);
  };

  const startMapTransitionLoading = () => {
    mapTransitionStartRef.current = Date.now();
    setIsMapTransitionLoading(true);
  };

  const finishMapTransitionLoading = () => {
    const elapsed = Date.now() - mapTransitionStartRef.current;
    const remaining = Math.max(0, MAPBOX_CONFIG.styleTransitionMinMs - elapsed);
    if (mapTransitionTimerRef.current != null) {
      window.clearTimeout(mapTransitionTimerRef.current);
    }
    mapTransitionTimerRef.current = window.setTimeout(() => {
      setIsMapTransitionLoading(false);
      mapTransitionTimerRef.current = null;
    }, remaining);
  };

  const handleToggleAgencias = async () => {
    if (partnerNetwork) {
      partnerMap.setNetworkVisibility(current => ({ ...current, agencies: !current.agencies }));
      return;
    }
    const generationAtRequest = plannerGenerationTickRef.current;
    if (padePortfolioState) {
      setPadeMarkerVisibility((current) => ({ ...current, agencies: !current.agencies }));
      return;
    }
    if (territoryPanelActive) {
      if (!territoryPoints.agencies.length) {
        toast({ title: 'Nenhuma agência para exibir', description: 'Selecione uma região com agências que tenham coordenadas no período atual.' });
        return;
      }
      setTerritoryMarkerVisibility((current) => ({ ...current, agencies: !current.agencies }));
      return;
    }
    if (overlayAgencias) {
      // Mantém os dados em memória e apenas oculta a camada.
      setOverlayAgencias(false);
      return;
    }

    // Prioriza a hierarquia selecionada na legenda (ex.: gerente comercial em foco);
    // sem seleção, carrega todas as agências disponíveis.
    const seatHierarchy = overlaySeatHierarchyRef.current;
    const activeHierarchy = seatHierarchy ?? hierarchyFilter ?? null;
    const scopeSignature = hierarchyFilterSignature(activeHierarchy);
    if (loadedAgencyScopeRef.current === scopeSignature) {
      setOverlayAgencias(true);
      window.setTimeout(() => reportTutorialAction('map-agencies-shown'), 0);
      return;
    }
    setLoadingAgencyPoints(true);
    setOverlayAgencias(false);
    if (!routeAgency) clearPreparedOverlaySource('region-overlay-agencias');
    try {
      const points = await fetchAgencyPoints({
        hierarchy: activeHierarchy,
      });
      applyAgencyFetchResult(points, 'replace');
      loadedAgencyScopeRef.current = scopeSignature;
      if (generationAtRequest !== plannerGenerationTickRef.current) return;
      setOverlayAgencias(true);
      window.setTimeout(() => reportTutorialAction('map-agencies-shown'), 0);
      if (points.length === 0) {
        toast({
          title: 'Nenhuma agência nesta área',
          description: hierarchyFilter
            ? 'A API respondeu, mas o filtro da escada comercial não encontrou agências com COD_AG compatível. Limpe os filtros ou ajuste o vínculo COD_AG no SQL.'
            : 'Verifique se há agências com coordenadas cadastradas.',
        });
      }
    } catch (error) {
      if (generationAtRequest !== plannerGenerationTickRef.current) return;
      console.error('Falha ao carregar agências SQL:', error);
      setOverlayAgencias(false);
      toast({
        title: 'Falha ao carregar agências',
        description:
          error instanceof Error
            ? error.message
            : 'Não foi possível buscar agências. Confira se a API está rodando (npm run dev:api).',
        variant: 'destructive',
      });
    } finally {
      setLoadingAgencyPoints(false);
    }
  };

  const handleToggleCommercialTeamOverlay = () => {
    if (!canShowCommercialTeamOverlay) return;
    if (territoryPanelActive) {
      setTerritoryTeamVisibility(!supervisorsOverlayVisible);
      setCommercialTeamMenuOpen(!supervisorsOverlayVisible);
      return;
    }
    if (overlaySupervisores) {
      setOverlaySupervisores(false);
      setCommercialTeamMenuOpen(false);
      return;
    }
    setOverlaySupervisores(true);
    setCommercialTeamMenuOpen(true);
  };

  const handleToggleCommercialLevel = (level: CommercialTeamLevel) => {
    const next = { ...commercialTeamLevelVisibility, [level]: !commercialTeamLevelVisibility[level] };
    if (!Object.values(next).some(Boolean)) return;
    setCommercialTeamLevelVisibility(next);
    if (territoryPanelActive) {
      setTerritoryTeamVisibility(true);
      return;
    }
    setOverlaySupervisores(true);
  };

  const handleStoreFiltersChange = () => {
    if (overlayMarkerSelection?.kind === 'loja') {
      storeSelectionHydrationGenerationRef.current += 1;
      setSelectedStoreHighlightPoint(null);
      setOverlayMarkerSelection(null);
    }
    if (!storesOverlayVisible && !loadingStorePoints && !productionMarkerData.loading) void handleToggleLojas();
  };

  const handleToggleStoreSegment = (segment: StoreSegmentKey) => {
    const next = { ...storeSegmentVisibility, [segment]: !storeSegmentVisibility[segment] };
    if (!Object.values(next).some(Boolean)) return;
    setStoreSegmentVisibility(next);
    handleStoreFiltersChange();
  };

  const handleToggleLojas = async () => {
    if (partnerNetwork) {
      partnerMap.setNetworkVisibility(current => ({ ...current, stores: !current.stores }));
      setStoreSegmentMenuOpen(!storesOverlayVisible);
      return;
    }
    // Cada ativação começa com a situação visível; o olho pode ocultá-la depois.
    if (!storesOverlayVisible) onStoreStatusBadgesVisibilityChange?.(true);
    if (onShowPadeStores && !padePortfolioActive && !storesOverlayVisible) {
      setStoreSegmentMenuOpen(false);
      onShowPadeStores();
      return;
    }
    if (productionMarkerMode) {
      setProductionStoreMarkersEnabled(!storesOverlayVisible);
      setStoreSegmentMenuOpen(!storesOverlayVisible);
      return;
    }
    const generationAtRequest = plannerGenerationTickRef.current;
    if (padePortfolioState) {
      setPadeMarkerVisibility((current) => ({ ...current, stores: !current.stores }));
      setProductionMarkerBandFilter(null);
      if (padePortfolioState.focus?.kind === 'loja') onPadePlaceSelect?.(null);
      setStoreSegmentMenuOpen(false);
      return;
    }
    if (territoryPanelActive) {
      setTerritoryMarkerVisibility(current => ({ ...current, stores: !storesOverlayVisible }));
      setStoreSegmentMenuOpen(!storesOverlayVisible);
      return;
    }
    if (overlayLojas) {
      // Mantém os pontos preparados em memória para a reabertura ser instantânea.
      ++overlayStoreFetchGenRef.current;
      setLoadingStorePoints(false);
      storeFilterCodAgRef.current = null;
      setStoreFilterCodAg(null);
      setStoreFilterAgencyName(null);
      setPinnedAgencyPoint(null);
      setOverlayLojas(false);
      setStoreSegmentMenuOpen(false);
      return;
    }

    setStoreFilterCodAg(null);
    // Carrega o escopo completo uma única vez; mover ou dar zoom não troca o conjunto de lojas.
    setStoreSegmentMenuOpen(true);
    const activeHierarchy = overlaySeatHierarchyRef.current ?? hierarchyFilter ?? null;
    const scopeSignature = `${hierarchyFilterSignature(activeHierarchy)}:popup`;
    if (loadedStoreScopeRef.current === scopeSignature) {
      setOverlayLojas(true);
      window.setTimeout(() => reportTutorialAction('map-stores-shown'), 0);
      return;
    }
    setOverlayLojas(false);
    clearPreparedOverlaySource('region-overlay-lojas');
    try {
      await loadStoreOverlayPoints({
        codAg: null,
        hierarchy: activeHierarchy,
        popupReady: true,
      });
      if (generationAtRequest !== plannerGenerationTickRef.current) return;
      setOverlayLojas(true);
      window.setTimeout(() => reportTutorialAction('map-stores-shown'), 0);
    } catch (error) {
      if (generationAtRequest !== plannerGenerationTickRef.current) return;
      console.error('Falha ao carregar lojas SQL:', error);
      setOverlayLojas(false);
      setStoreSegmentMenuOpen(false);
      toast({
        title: 'Falha ao carregar lojas',
        description: 'Não foi possível buscar lojas no SQL Server.',
        variant: 'destructive',
      });
    }
  };

  const tutorialAgencyPointsRef = useRef(filteredRegionAgencias);
  tutorialAgencyPointsRef.current = filteredRegionAgencias;
  const tutorialStorePointsRef = useRef(filteredRegionLojas);
  tutorialStorePointsRef.current = filteredRegionLojas;

  useEffect(() => {
    let disposed = false;

    const removeTutorialHover = () => {
      tutorialHoverPopupRef.current?.remove();
      tutorialHoverPopupRef.current = null;
    };

    const clearTutorialPresentation = () => {
      removeTutorialHover();
      setTutorialMapDemoMode('clear');
      setTutorialFocusPoints([]);
      setTutorialCursor(null);
    };

    const ensureTutorialAgencies = async (): Promise<SqlMapPoint[]> => {
      const visible = tutorialAgencyPointsRef.current;
      if (visible.length > 0) return visible;
      const hierarchy = overlaySeatHierarchyRef.current ?? hierarchyFilterRef.current ?? null;
      const points = await fetchAgencyPoints({ hierarchy });
      if (disposed) return [];
      applyAgencyFetchResult(points, 'replace');
      loadedAgencyScopeRef.current = hierarchyFilterSignature(hierarchy);
      setOverlayAgencias(true);
      return points;
    };

    const ensureTutorialStores = async (): Promise<SqlMapPoint[]> => {
      const visible = tutorialStorePointsRef.current;
      if (visible.length > 0) return visible;
      const points = await loadStoreOverlayPoints({
        hierarchy: overlaySeatHierarchyRef.current ?? hierarchyFilterRef.current ?? null,
        popupReady: true,
      });
      if (disposed) return [];
      setOverlayLojas(true);
      setStoreSegmentMenuOpen(false);
      return points.filter(matchesStoreFilters);
    };

    const focusTutorialPoints = (
      points: SqlMapPoint[],
      kind: 'agency' | 'store',
      anchor: SqlMapPoint | null,
    ) => {
      const focusPoints = tutorialPointCluster(points, anchor);
      setTutorialMapDemoMode(kind === 'store' ? 'store-focus' : 'agency-focus');
      setTutorialFocusPoints(focusPoints);
      fitMapToLngLatPoints(focusPoints, {
        padding: 118,
        maxZoom: kind === 'store' ? 13 : 11,
        duration: 700,
      });
    };

    const onTutorialMapDemo = (event: Event) => {
      const { mode } = (event as CustomEvent<TutorialMapDemoEventDetail>).detail;
      const generation = ++tutorialMapDemoGenerationRef.current;
      if (mode === 'clear') {
        clearTutorialPresentation();
        return;
      }
      if (mode === 'prepare-agencies') {
        clearTutorialPresentation();
        setOverlayAgencias(false);
        return;
      }
      if (mode === 'prepare-stores') {
        clearTutorialPresentation();
        setOverlayLojas(false);
        setStoreSegmentMenuOpen(false);
        return;
      }

      void (async () => {
        try {
          if (mode === 'agency-focus') {
            removeTutorialHover();
            const points = await ensureTutorialAgencies();
            if (
              disposed
              || generation !== tutorialMapDemoGenerationRef.current
              || points.length === 0
            ) return;
            setOverlayAgencias(true);
            focusTutorialPoints(points, 'agency', points[0] ?? null);
            return;
          }

          const points = await ensureTutorialStores();
          if (
            disposed
            || generation !== tutorialMapDemoGenerationRef.current
            || points.length === 0
          ) return;
          setOverlayLojas(true);
          const demoStore = points.find(point => point.id === tutorialDemoStoreRef.current?.id)
            ?? [...points].sort((a, b) => tutorialStoreScore(b) - tutorialStoreScore(a))[0]
            ?? null;
          if (!demoStore) return;
          tutorialDemoStoreRef.current = demoStore;

          if (mode === 'store-focus') {
            removeTutorialHover();
            storeSelectionHydrationGenerationRef.current += 1;
            setOverlayMarkerSelection(null);
            setSelectedStoreHighlightPoint(null);
            focusTutorialPoints(points, 'store', demoStore);
            return;
          }

          if (mode === 'store-hover-ready') {
            const mapInstance = map.current;
            if (!mapInstance) return;
            removeTutorialHover();
            storeSelectionHydrationGenerationRef.current += 1;
            setOverlayMarkerSelection(null);
            setSelectedStoreHighlightPoint(null);
            setTutorialCursor(null);
            setTutorialFocusPoints([]);
            setTutorialMapDemoMode('store-hover-ready');
            setOverlayLojas(true);
            // Garante os círculos reais no mapa antes de mirar o cursor.
            syncOverlayGeoJsonSource(
              'region-overlay-lojas',
              'region-overlay-lojas-cir',
              true,
              points,
            );
            const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const cluster = tutorialPointCluster(points, demoStore, 9);
            await new Promise<void>((resolve) => {
              let finished = false;
              const finish = () => {
                if (finished) return;
                finished = true;
                mapInstance.off('moveend', finish);
                resolve();
              };
              mapInstance.once('moveend', finish);
              window.setTimeout(finish, 1000);
              fitMapToLngLatPoints(cluster, {
                padding: 110,
                maxZoom: 13,
                duration: reducedMotion ? 220 : 750,
              });
            });
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
            await waitForMapIdle(mapInstance, reducedMotion ? 400 : 1200);
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;

            const visibleStore = pickVisibleTutorialStore(mapInstance, points, demoStore);
            if (!visibleStore) return;
            tutorialDemoStoreRef.current = visibleStore;

            // Centraliza a loja real sem “apertar” tanto a ponto de sumir as vizinhas.
            await new Promise<void>((resolve) => {
              let finished = false;
              const finish = () => {
                if (finished) return;
                finished = true;
                mapInstance.off('moveend', finish);
                resolve();
              };
              mapInstance.once('moveend', finish);
              window.setTimeout(finish, 900);
              mapInstance.easeTo({
                center: visibleStore.lngLat,
                zoom: Math.min(12.6, Math.max(11, mapInstance.getZoom())),
                pitch: 0,
                bearing: mapInstance.getBearing(),
                duration: reducedMotion ? 200 : 650,
                essential: true,
              });
            });
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
            await waitForMapIdle(mapInstance, reducedMotion ? 250 : 700);
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;

            // Confirma de novo após o ease — usa só loja ainda renderizada.
            const aimedStore = pickVisibleTutorialStore(mapInstance, points, visibleStore)
              ?? visibleStore;
            tutorialDemoStoreRef.current = aimedStore;

            await new Promise((resolve) => window.setTimeout(resolve, reducedMotion ? 60 : 280));
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
            setTutorialCursor({ point: aimedStore, run: generation });
            // Animação lenta: pausa no canto + Bézier ~5.2s + settle.
            await new Promise((resolve) => window.setTimeout(resolve, reducedMotion ? 1800 : 6800));
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
            const popup = new mapboxgl.Popup({
              ...agencyMapPopupHoverOptions,
              className: 'agency-map-popup tutorial-store-demo-popup',
              anchor: 'bottom',
              focusAfterOpen: false,
              maxWidth: 'min(390px, calc(100vw - 56px))',
              offset: 22,
            });
            tutorialHoverPopupRef.current = popup;
            popup
              .setLngLat(aimedStore.lngLat)
              .setHTML(buildStorePopupHtml(storePopupInfoFromPoint(aimedStore), initialTerritoryRole !== 'supervisor'))
              .addTo(mapInstance);
            // Intro só demonstra o hover — Driver ainda foca o mapa.
            // O atributo do tutorial entra no passo seguinte (HUD).
            popup
              .getElement()
              .querySelector<HTMLElement>('[data-tutorial="map-store-hover"]')
              ?.removeAttribute('data-tutorial');
            // Congela cursor + holofote + popup no alvo, depois avança na hora
            // (evita o “buraco” branco sem foco esperando o autoAdvance).
            await new Promise((resolve) => window.setTimeout(resolve, reducedMotion ? 350 : 750));
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
            requestTutorialNav('next');
            return;
          }

          if (mode === 'store-hover') {
            const mapInstance = map.current;
            if (!mapInstance) return;
            const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            storeSelectionHydrationGenerationRef.current += 1;
            setOverlayMarkerSelection(null);
            setSelectedStoreHighlightPoint(null);
            setTutorialFocusPoints([]);

            let popup = tutorialHoverPopupRef.current;
            if (!popup) {
              setTutorialCursor(null);
              setTutorialMapDemoMode('store-hover-ready');
              await new Promise<void>((resolve) => {
                let finished = false;
                const finish = () => {
                  if (finished) return;
                  finished = true;
                  mapInstance.off('moveend', finish);
                  resolve();
                };
                mapInstance.once('moveend', finish);
                window.setTimeout(finish, 820);
                mapInstance.easeTo({
                  center: demoStore.lngLat,
                  zoom: Math.min(12.2, Math.max(10.2, mapInstance.getZoom())),
                  pitch: 0,
                  bearing: mapInstance.getBearing(),
                  duration: reducedMotion ? 200 : 680,
                  essential: true,
                });
              });
              if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
              setTutorialCursor({ point: demoStore, run: generation });
              await new Promise((resolve) => window.setTimeout(
                resolve,
                reducedMotion ? 1800 : 6800,
              ));
              if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
              popup = new mapboxgl.Popup({
                ...agencyMapPopupHoverOptions,
                className: 'agency-map-popup tutorial-store-demo-popup',
                anchor: 'bottom',
                focusAfterOpen: false,
                maxWidth: 'min(390px, calc(100vw - 56px))',
                offset: 22,
              });
              tutorialHoverPopupRef.current = popup;
              popup
                .setLngLat(demoStore.lngLat)
                .setHTML(buildStorePopupHtml(storePopupInfoFromPoint(demoStore), initialTerritoryRole !== 'supervisor'))
                .addTo(mapInstance);
            }

            const tutorialHoverCard = popup
              .getElement()
              .querySelector<HTMLElement>('.store-popup-card');
            // O Driver só mede depois da entrada; no fluxo contínuo o card
            // já está estável, mas ainda seguramos um frame de layout.
            tutorialHoverCard?.removeAttribute('data-tutorial');
            setTutorialCursor(null);
            await new Promise((resolve) => window.setTimeout(
              resolve,
              reducedMotion ? 40 : 120,
            ));
            if (disposed || generation !== tutorialMapDemoGenerationRef.current) return;
            tutorialHoverCard?.setAttribute('data-tutorial', 'map-store-hover');
            setTutorialMapDemoMode('store-hover');
            return;
          }

          if (mode === 'store-selected') {
            removeTutorialHover();
            setTutorialMapDemoMode('store-selected');
            const mapInstance = map.current;
            if (mapInstance) animateToPointFocus(mapInstance, demoStore.lngLat);
            selectStorePointRef.current(demoStore);
          }
        } catch (error) {
          if (generation === tutorialMapDemoGenerationRef.current) {
            clearTutorialPresentation();
          }
          if (import.meta.env.DEV) {
            console.warn('[tutorial] Não foi possível preparar a demonstração do mapa.', error);
          }
        }
      })();
    };

    window.addEventListener(TUTORIAL_MAP_DEMO_EVENT, onTutorialMapDemo);
    return () => {
      disposed = true;
      window.removeEventListener(TUTORIAL_MAP_DEMO_EVENT, onTutorialMapDemo);
      removeTutorialHover();
    };
  }, [applyAgencyFetchResult, fitMapToLngLatPoints, loadStoreOverlayPoints, matchesStoreFilters, syncOverlayGeoJsonSource]);

  const clearSelectedState = ({ fitBrazil = true }: { fitBrazil?: boolean } = {}) => {
    municipalityPreviewRef.current?.remove();
    setPopulationScope(null);
    resetAgencyStoreFilterSync();
    const m = map.current;
    if (m?.getLayer('br-states-selected')) {
      m.setFilter('br-states-selected', ['==', ['get', 'sigla'], '__none__']);
    }
    if (m?.getLayer('br-states-dim')) {
      m.setFilter('br-states-dim', ['==', ['get', 'sigla'], '__none__']);
    }
    if (m?.getLayer('br-states-outline')) {
      m.setFilter('br-states-outline', null);
    }
    const statesSrc = m?.getSource('br-states') as mapboxgl.GeoJSONSource | undefined;
    if (statesSrc && m?.isStyleLoaded()) {
      try {
        setMapSourceData(statesSrc, BRAZIL_STATES_GEOJSON);
      } catch {
        /* ignore */
      }
    }
    if (m?.getLayer('br-states-choropleth')) {
      try {
        m.setPaintProperty('br-states-choropleth', 'fill-color', '#bfdbfe');
        m.setPaintProperty('br-states-choropleth', 'fill-opacity', 0);
      } catch {
        /* ignore */
      }
    }
    if (m) clearRegionOverlaySources(m);
    if (m) resetMunicipalityVisuals(m, municipalitiesFcRef, municipalitiesRawFcRef);
    setSelectedStateLabel(null);
    setSelectedStateFeature(null);
    setSelectedCityLabel(null);
    setSelectedMunicipalityIbge(null);
    setSelectedMunicipalityFeature(null);
    setMunicipalitySearchOptions([]);
    setSearchQuery('');
    setSearchOpen(false);
    setStatePanelMinimized(false);
    setSqlExpressoMetrics(null);
    selectedStateCodeRef.current = null;
    if (fitBrazil && m) {
      fitMapToBrazilOverview(m, { duration: 650 });
    }
  };

  const productionHeatmapTerritoryOriginRef = useRef<{
    state: GeoJSON.Feature;
    municipality: GeoJSON.Feature | null;
    meshVisible: boolean;
  } | null>(null);
  const wasProductionHeatmapActiveRef = useRef(false);
  const previousProductionUfRef = useRef(productionHeatmapUf);
  useEffect(() => {
    const previousUf = previousProductionUfRef.current;
    previousProductionUfRef.current = productionHeatmapUf;
    if (previousUf && !productionHeatmapUf) {
      ++paintProductionUfRequestRef.current;
      pendingProductionMunicipalityFocusRef.current = null;
      setProductionMunicipalityDetail(null);
      setProductionMunicipalitySelectRequest(null);
      if (productionHeatmapActive) {
        productionHeatmapPopupRef.current?.remove();
        productionHeatmapPopupRef.current = null;
        clearSelectedState();
      }
    }
    if (productionHeatmapActive) {
      wasProductionHeatmapActiveRef.current = true;
      return;
    }
    if (!wasProductionHeatmapActiveRef.current) return;
    wasProductionHeatmapActiveRef.current = false;
    productionHeatmapPopupRef.current?.remove();
    productionHeatmapPopupRef.current = null;
    const origin = productionHeatmapTerritoryOriginRef.current;
    productionHeatmapTerritoryOriginRef.current = null;
    if (returnToTerritoryOnHeatmapExit && origin && selectStateFeatureRef.current) {
      clearSelectedState({ fitBrazil: false });
      setMunicipalityMeshVisible(origin.meshVisible);
      selectStateFeatureRef.current(origin.state);
      if (origin.municipality) selectMunicipalityFeatureRef.current?.(origin.municipality);
      return;
    }
    clearSelectedState();
  }, [productionHeatmapActive, productionHeatmapUf, returnToTerritoryOnHeatmapExit]);

  const initializeMap = async () => {
    if (!mapContainer.current) return;
    const initGen = ++mapInitGenRef.current;
    const mapLoadStarted = performance.now();

    try {
      ensureMapboxRuntime();
      const resolvedStyle = await resolveMapStyleForInit(activeBaseStyle);
      if (!mapContainer.current || initGen !== mapInitGenRef.current) return;

      const mapInit: mapboxgl.MapOptions & {
        config?: { basemap: Record<string, string | boolean> };
      } = {
        container: mapContainer.current,
        style: resolvedStyle,
        // Crossfade curto mantém o tile anterior até o seguinte estar pronto,
        // evitando flashes no basemap sem prolongar a renderização.
        fadeDuration: 150,
        // Evita refresh automático de tiles expirados durante interação.
        refreshExpiredTiles: false,
        renderWorldCopies: false,
        localIdeographFontFamily: MAPBOX_CONFIG.localIdeographFontFamily,
        projection: MAPBOX_CONFIG.projection,
        center: MAPBOX_CONFIG.initialBrazilView.center,
        zoom: MAPBOX_CONFIG.initialBrazilView.zoom,
        pitch: 0,
        bearing: 0,
        minPitch: 0,
        maxPitch: MAPBOX_CONFIG.interactive3d.maxPitch,
        dragRotate: true,
        touchPitch: true,
        minZoom: MAPBOX_CONFIG.zoom.min,
        maxZoom: MAPBOX_CONFIG.zoom.max,
        scrollZoom: true,
        attributionControl: false,
        antialias: false,
      };
      if (activeStandardTheme) {
        mapInit.config = {
          basemap: {
            theme: activeStandardTheme,
            show3dObjects: buildings3dEnabled,
            lightPreset: 'day',
            showClouds: MAPBOX_CONFIG.standardBasemap.showClouds,
            // Standard não permite esconder só o rótulo de país ("Brazil");
            // desligamos todos e desenhamos estados/cidades com camadas próprias.
            showPlaceLabels: false,
          },
        };
      } else if (activeBaseStyle === MAPBOX_CONFIG.styles.custom) {
        // Layout Bradesco importa o Standard com showPlaceLabels: true (rótulo "Brazil").
        mapInit.config = {
          basemap: {
            showPlaceLabels: false,
          },
        };
      }

      map.current = new mapboxgl.Map(mapInit);
      attachMapDiagnostics(map.current, activeBaseStyle, mapLoadStarted);
      if (initGen !== mapInitGenRef.current) {
        map.current.remove();
        map.current = null;
        return;
      }
      applyMapScrollZoomSettings(map.current);
      setMapBoxZoomEnabled(map.current, !routeGestureActiveRef.current);
      mapPointerGestureGuardRef.current?.detach();
      mapPointerGestureGuardRef.current = attachMapPointerGestureGuard(map.current);

      map.current.on('load', async () => {
        if (initGen !== mapInitGenRef.current || map.current == null) return;

        const m = map.current!;
        setMapBoxZoomEnabled(m, !routeGestureActiveRef.current);
        if (activeStandardTheme) {
          applyStandardThemeBasemap(m, activeStandardTheme, buildings3dEnabled);
        } else if (activeBaseStyle === MAPBOX_CONFIG.styles.custom) {
          try {
            m.setConfigProperty('basemap', 'showPlaceLabels', false);
          } catch {
            /* import Standard ainda não resolvido */
          }
          ensureCustomBrazilPlaceLabels(m);
          scheduleBrazilBasemapLabelTweaks(m);
        }
        syncMapBuildings3d(m, activeBaseStyle, buildings3dEnabled);
        try {
          m.setProjection(MAPBOX_CONFIG.projection);
        } catch {
          /* estilo antigo sem API de projeção */
        }
        syncMapTerrain(m);
        enableMapPitchAndRotation(m);
        const sym = firstSymbolLayerId(m);
        const agencyMarkerBadgeReady = await loadAgencyMarkerBadgeImage(m);
        const storeClosureBadgeReady = loadStoreClosureBadgeImage(m);
        const storeBlockedBadgeReady = loadStoreBlockedBadgeImage(m);

        const beginPointFocusCamera = (coords: [number, number]) => {
          if (!pointFocusCameraActiveRef.current) {
            preFocusCameraRef.current = captureMapCamera(m);
          }
          animateToPointFocus(m, coords);
          pointFocusCameraActiveRef.current = true;
        };

        const dismissPointFocusCamera = () => {
          if (!pointFocusCameraActiveRef.current) return;
          setSelectedAgencyHighlightPoint(null);
          const restore = preFocusCameraRef.current;
          preFocusCameraRef.current = null;
          pointFocusCameraActiveRef.current = false;
          suppressMeshSelectionClickRef.current = true;
          window.setTimeout(() => {
            suppressMeshSelectionClickRef.current = false;
          }, 0);
          animateToFlatView(m, restore);
        };

        const partnerAt = (point: { x: number; y: number }) => m.getLayer(PARTNER_LAYER) &&
          m.queryRenderedFeatures([point.x, point.y], { layers: [PARTNER_LAYER] }).length > 0;
        const isMeshSelectionClick = (e: { point: { x: number; y: number } }) => {
          if (partnerAt(e.point)) return false;
          if (suppressMeshSelectionClickRef.current) return false;
          const guard = mapPointerGestureGuardRef.current;
          if (!guard?.isSelectionClick(e)) return false;
          return true;
        };

        const commitPointFocusBaseline = () => {
          const mapInst = map.current;
          if (!mapInst) return;
          preFocusCameraRef.current = captureMapCamera(mapInst);
        };

        const markOverlayPointerClick = () => {
          suppressMeshSelectionClickRef.current = true;
          window.setTimeout(() => {
            suppressMeshSelectionClickRef.current = false;
          }, 480);
        };

        const managerAt = (point: mapboxgl.Point) => {
          const layers = MANAGER_CIRCLE_LAYER_IDS.filter(id => m.getLayer(id));
          return layers.length ? pickHighestPreferenceFeature(m.queryRenderedFeatures(point, { layers })) : null;
        };
        let visibleHoverFeature: GeoJSON.Feature | null = null;
        let handledOverlayClickEvent: MouseEvent | null = null;
        const takeVisibleHoverFeatureForClick = (
          event: Pick<mapboxgl.MapLayerMouseEvent, 'point' | 'originalEvent'>,
          fallback: GeoJSON.Feature | null
        ): GeoJSON.Feature | null => {
          const originalEvent = event.originalEvent;
          if (partnerAt(event.point)) return null;
          if (handledOverlayClickEvent === originalEvent) return null;
          handledOverlayClickEvent = originalEvent;
          window.setTimeout(() => {
            if (handledOverlayClickEvent === originalEvent) {
              handledOverlayClickEvent = null;
            }
          }, 0);

          const hovered = visibleHoverFeature;
          visibleHoverFeature = null;
          if (fallback?.properties?.kind === 'agencia') return managerAt(event.point) ?? fallback;
          if (fallback || !hovered) return fallback;
          const coordinates = hovered.geometry.type === 'Point' ? hovered.geometry.coordinates as [number, number] : null;
          if (!coordinates) return fallback;
          const screenPoint = m.project(coordinates);
          const distance = Math.hypot(screenPoint.x - event.point.x, screenPoint.y - event.point.y);
          return distance <= 18 ? hovered : fallback;
        };

        const pinOverlayMarkerSelection = (feature: GeoJSON.Feature) => {
          agencyHoverPopupRef.current?.remove();
          const agencyInfo = readAgencyPopupInfoFromProperties(feature.properties);
          if (agencyInfo.kind === 'loja') {
            const storeInfo = readStorePopupInfoFromProperties(feature.properties);
            const coords =
              getPointCoordinates(feature) ??
              (feature.geometry?.type === 'Point'
                ? (feature.geometry.coordinates as [number, number])
                : null);
            if (coords) {
              selectStorePointRef.current({
                id: String(feature.properties?.id ?? `map-loja-${storeInfo.chaveLoja || coords.join('-')}`),
                nome: storeInfo.nome || 'Loja',
                kind: 'loja',
                lngLat: coords,
                chaveLoja: storeInfo.chaveLoja || undefined,
                codAg: storeInfo.codAg || undefined,
                nomeAg: storeInfo.nomeAg || undefined,
                descSupervisao: storeInfo.descSupervisao || undefined,
                gerenteComercial: storeInfo.gerenteComercial || undefined,
                orgaoPagador: storeInfo.orgaoPagador,
                dataEncerramentoBacen: storeInfo.dataEncerramentoBacen || undefined,
                statusTablet: storeInfo.statusTablet || undefined,
                dataBloqueio: storeInfo.dataBloqueio || undefined,
                motivoBloqueio: storeInfo.motivoBloqueio || undefined,
                tipoPosto: storeInfo.tipoPosto || undefined,
                segmento: storeInfo.segmento || undefined,
                dataUltimaTransacao: storeInfo.dataUltimaTransacao || undefined,
                dataInauguracaoLoja: storeInfo.dataInauguracaoLoja || undefined,
                cieloM0: storeInfo.cieloM0,
                cieloFaturamentoM0: storeInfo.cieloFaturamentoM0,
                propostaValor: storeInfo.propostaValor,
                checklist: storeInfo.checklist,
              }, storeInfo);
            } else {
              storeSelectionHydrationGenerationRef.current += 1;
              setOverlayMarkerSelection(storeInfo);
              setSelectedStoreHighlightPoint(null);
            }
            return;
          }
          storeSelectionHydrationGenerationRef.current += 1;
          setOverlayMarkerSelection(agencyInfo);
          setSelectedStoreHighlightPoint(null);
          const coords = territorySeatSelectionRef.current && agencyInfo.kind === 'supervisor'
            ? null : getPointCoordinates(feature);
          setSelectedAgencyHighlightPoint(
            coords
              ? {
                  id: String(feature.properties?.id ?? `map-agencia-${agencyInfo.codAg || coords.join('-')}`),
                  nome: agencyInfo.nome || 'Agência',
                  kind: 'agencia',
                  lngLat: coords,
                  codAg: agencyInfo.codAg || undefined,
                  enderecoFormatado: agencyInfo.enderecoFormatado || undefined,
                }
              : null
          );
        };

        const tryDistanceAnalysisPointSelection = (
          feature: GeoJSON.Feature,
          lngLat: mapboxgl.LngLatLike,
          kind: 'loja' | 'agencia',
          shiftKey: boolean
        ): boolean => {
          if (!shiftKey || !routeGestureActiveRef.current) return false;
          const onSelect = distanceAnalysisModeRef.current
            ? onDistanceAnalysisPointSelectRef.current : markerRouteDrawRef.current;
          const coords = getPointCoordinates(feature) ?? getPointCoordinates(lngLat);
          if (!onSelect || !coords) return false;

          const properties = feature.properties ?? {};
          const selectionKey = `${kind}:${coords[0].toFixed(6)}:${coords[1].toFixed(6)}`;
          const now = Date.now();
          const lastSelection = lastDistanceMapSelectionRef.current;
          if (distanceAnalysisModeRef.current && lastSelection?.key === selectionKey && now - lastSelection.at < 300) return true;
          lastDistanceMapSelectionRef.current = { key: selectionKey, at: now };

          if (kind === 'agencia') {
            const info = readAgencyPopupInfoFromProperties(properties);
            const label = [info.codAg, info.nome].filter(Boolean).join(' - ') || 'Agência';
            onSelect({
              id: String(properties.id ?? `map-agencia-${info.codAg || coords.join('-')}`),
              kind,
              label,
              description: info.enderecoFormatado || 'Agência selecionada no mapa',
              lngLat: coords,
            });
          } else {
            const info = readStorePopupInfoFromProperties(properties);
            const label = [info.chaveLoja, info.nome].filter(Boolean).join(' - ') || 'Loja';
            const agencyDescription = [info.codAg, info.nomeAg].filter(Boolean).join(' - ');
            onSelect({
              id: String(properties.id ?? `map-loja-${info.chaveLoja || coords.join('-')}`),
              kind,
              label,
              description: agencyDescription
                ? `Agência vinculada: ${agencyDescription}`
                : 'Loja selecionada no mapa',
              lngLat: coords,
            });
          }

          markOverlayPointerClick();
          return true;
        };

        const handleLojaFeatureClick = (
          feature: GeoJSON.Feature,
          lngLat: mapboxgl.LngLatLike,
          shiftKey = false
        ) => {
          if (!map.current) return;
          const preview = teamRoutePreviewRef.current;
          if (preview.state) {
            const store = preview.state.candidates.find(item => item.id === String(feature.properties?.id)
              || item.chaveLoja === String(feature.properties?.chave_loja));
            if (!store) return;
            agencyHoverPopupRef.current?.remove();
            markOverlayPointerClick();
            preview.onSelect?.({ ownerKey: preview.state.ownerKey, id: store.id, tick: Date.now() });
            return;
          }
          if (tryDistanceAnalysisPointSelection(feature, lngLat, 'loja', shiftKey)) return;
          const coords =
            getPointCoordinates(feature) ?? getPointCoordinates(lngLat);
          if (coords) {
            beginPointFocusCamera(coords);
          }
          pinOverlayMarkerSelection(feature);
        };

        const handleAgencyFeatureClick = (
          feature: GeoJSON.Feature,
          lngLat: mapboxgl.LngLatLike,
          shiftKey = false
        ) => {
          if (!map.current) return;
          if (tryDistanceAnalysisPointSelection(feature, lngLat, 'agencia', shiftKey)) return;
          markOverlayPointerClick();
          const coords =
            getPointCoordinates(feature) ?? getPointCoordinates(lngLat);
          if (coords) {
            beginPointFocusCamera(coords);
          }
          const info = readAgencyPopupInfoFromProperties(feature.properties);
          pinOverlayMarkerSelection(feature);
          if (info.kind === 'agencia' && info.codAg) {
            let agencyPoint: SqlMapPoint | null = null;
            if (coords) {
              agencyPoint = {
                id: String(feature.properties?.id ?? `sql-agencia-${info.codAg}`),
                nome: info.nome || 'Agência',
                kind: 'agencia',
                lngLat: coords,
                codAg: info.codAg,
                enderecoFormatado: info.enderecoFormatado || null,
              };
            }
            void selectAgencyForStoresRef.current(info.codAg, info.nome, agencyPoint);
          }
        };

        const applySupervisionAreaForHierarchy = async (
          hierarchy: SqlHierarchyFilter
        ): Promise<void> => {
          const mapInst = map.current;
          if (!mapInst) return;
          const areaSource = mapInst.getSource('supervision-area') as
            | mapboxgl.GeoJSONSource
            | undefined;
          if (!areaSource) return;
          const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

          // Áreas só existem para o nível de supervisão; em coordenador/gerente_area
          // zeramos para não deixar polígono de outra seleção "vazando" no mapa.
          if (hierarchy.chaveSupervisao == null) {
            setMapSourceData(areaSource, emptyFc);
            return;
          }

          try {
            const index = await loadSupervisionAreas();
            if (map.current !== mapInst || overlaySeatHierarchyRef.current !== hierarchy) return;
            const liveSource = map.current.getSource('supervision-area') as
              | mapboxgl.GeoJSONSource
              | undefined;
            if (!liveSource) return;
            const areaFeature = index.getByChave(hierarchy.chaveSupervisao);
            setMapSourceData(liveSource,
              areaFeature
                ? { type: 'FeatureCollection', features: [areaFeature] }
                : emptyFc
            );
            if (areaFeature) {
              const bounds = featureBounds(areaFeature);
              if (bounds) {
                pointFocusCameraActiveRef.current = false;
                preFocusCameraRef.current = null;
                try {
                  mapInst.fitBounds(bounds, {
                    padding: 72,
                    maxZoom: 10.5,
                    pitch: 0,
                    bearing: 0,
                    duration: 700,
                    essential: true,
                  });
                } catch (error) {
                  console.warn('Falha ao enquadrar área de atuação da supervisão:', error);
                }
              }
            }
          } catch (error) {
            if (map.current !== mapInst || overlaySeatHierarchyRef.current !== hierarchy) return;
            console.warn('Falha ao carregar área de atuação da supervisão:', error);
            try {
              setMapSourceData(areaSource, emptyFc);
            } catch {
              /* source pode ter sido removida em troca de estilo */
            }
          }
        };

        const handleCommercialSeatClick = async (feature: GeoJSON.Feature, lngLat: mapboxgl.LngLatLike, shiftKey = false) => {
          if (!map.current) return;
          markOverlayPointerClick();
          if (shiftKey && markerRouteDrawRef.current) {
            const seat = territorySeatSelectionRef.current
              ? territorySeatsRef.current.find(point => point.id === feature.properties?.id) : undefined;
            const coords = seat?.lngLat ?? getPointCoordinates(feature);
            if (coords && routeToMapPoint(coords, seat?.personName || seat?.nome || 'Sede comercial')) return;
          }
          if (territorySeatSelectionRef.current) {
            // A sede é um ponto independente do polígono sob o cursor.
            pinOverlayMarkerSelection(feature);
            return;
          }
          const hierarchy = readHierarchyFilterFromSeatFeature(feature, hierarchyFilterRef.current);
          // O supervisor usa os limites do território para o zoom, sem inclinar o mapa.
          if (hierarchy?.chaveSupervisao == null) {
            const coords = getPointCoordinates(feature) ?? getPointCoordinates(lngLat);
            if (coords) beginPointFocusCamera(coords);
          }
          pinOverlayMarkerSelection(feature);
          if (!hierarchy) {
            toast({
              title: `${COMMERCIAL_TEAM_LEVEL_LABEL.supervisor} não identificado`,
              description:
                `Selecione o ${COMMERCIAL_TEAM_LEVEL_LABEL.supervisor} no painel de filtros (chave SQL) ou clique no ponto da estrutura comercial no mapa.`,
            });
            return;
          }

          overlaySeatHierarchyRef.current = hierarchy;
          setSearchFocusedPoint(null);
          seatLegendHistoryRef.current.push(overlaySeatFilterKeyRef.current);
          const nextKey = JSON.stringify(hierarchy);
          overlaySeatFilterKeyRef.current = nextKey;
          setOverlaySeatFilterKey(nextKey);
          const agencyFetchGen = ++overlayAgencyFetchGenRef.current;
          const storeFetchGen = ++overlayStoreFetchGenRef.current;
          loadedAgencyScopeRef.current = null;
          loadedStoreScopeRef.current = null;
          setOverlayAgencias(false);
          setOverlayLojas(false);
          clearPreparedOverlaySource('region-overlay-agencias');
          clearPreparedOverlaySource('region-overlay-lojas');
          setStoreFilterCodAg(null);
          setStoreFilterAgencyName(null);
          setPinnedAgencyPoint(null);
          storeFilterCodAgRef.current = null;

          setLoadingAgencyPoints(true);
          setLoadingStorePoints(true);
          // Dispara o desenho da área em paralelo aos fetches de agências/lojas — falha do GeoJSON
          // (rede/parse) não pode travar o filtro principal.
          const areaPromise = applySupervisionAreaForHierarchy(hierarchy);
          const scopeSignature = hierarchyFilterSignature(hierarchy);
          const agenciesPromise = fetchAgencyPoints({ hierarchy })
            .catch(() => fetchAgencyPoints({ hierarchy }))
            .then((points) => {
              if (overlaySeatHierarchyRef.current !== hierarchy || agencyFetchGen !== overlayAgencyFetchGenRef.current) return;
              applyAgencyFetchResult(points, 'replace');
              loadedAgencyScopeRef.current = scopeSignature;
              setOverlayAgencias(true);
            })
            .catch((error) => {
              if (overlaySeatHierarchyRef.current !== hierarchy || agencyFetchGen !== overlayAgencyFetchGenRef.current) return;
              console.error('Falha ao carregar agências da supervisão:', error);
              toast({ title: 'Falha ao carregar agências da supervisão', variant: 'destructive' });
            })
            .finally(() => {
              if (agencyFetchGen === overlayAgencyFetchGenRef.current) setLoadingAgencyPoints(false);
            });
          const storesPromise = fetchStorePoints({ hierarchy, popupReady: true })
            .catch(() => fetchStorePoints({ hierarchy, popupReady: true }))
            .then((points) => {
              if (overlaySeatHierarchyRef.current !== hierarchy || storeFetchGen !== overlayStoreFetchGenRef.current) return;
              applyStoreFetchResult(points, 'replace');
              loadedStoreScopeRef.current = `${scopeSignature}:popup`;
              setOverlayLojas(true);
            })
            .catch((error) => {
              if (overlaySeatHierarchyRef.current !== hierarchy || storeFetchGen !== overlayStoreFetchGenRef.current) return;
              console.error('Falha ao carregar lojas da supervisão:', error);
              toast({ title: 'Falha ao carregar lojas da supervisão', variant: 'destructive' });
            })
            .finally(() => {
              if (storeFetchGen === overlayStoreFetchGenRef.current) setLoadingStorePoints(false);
            });
          await Promise.all([agenciesPromise, storesPromise]);
          if (overlaySeatHierarchyRef.current === hierarchy && hierarchy.chaveSupervisao == null) {
            window.setTimeout(() => {
              if (overlaySeatHierarchyRef.current === hierarchy) commitPointFocusBaseline();
            }, MAPBOX_CONFIG.interactive3d.focusDurationMs + 80);
          }
          await areaPromise;
        };

        const tryOverlayMarkerClickFirst = (
          point: mapboxgl.Point,
          lngLat: mapboxgl.LngLatLike,
          originalEvent?: MouseEvent
        ): boolean => {
          const shiftKey = Boolean(originalEvent?.shiftKey);
          if (partnerAt(point)) return true;
          const inssLayers = INSS_LAYERS.filter(id => m.getLayer(id));
          if (inssLayers.length && m.queryRenderedFeatures(point, { layers: inssLayers }).length) return true;
          if (padePortfolioRef.current) return true;
          const teamLayers = TEAM_NOW_LAYERS.filter((id) => m.getLayer(id));
          if (teamLayers.length && m.queryRenderedFeatures(point, { layers: teamLayers }).length) return true;
          // O mapa e as camadas recebem o mesmo clique. Consumir uma vez, inclusive no badge.
          if (originalEvent?.shiftKey && markerRouteDrawRef.current) {
            if (handledOverlayClickEvent === originalEvent) return true;
            const layers = [...AGENCY_CLICK_LAYER_IDS, ...LOJA_CLICK_LAYER_IDS, ...MANAGER_CIRCLE_LAYER_IDS].filter(id => m.getLayer(id));
            const hit = layers.length ? m.queryRenderedFeatures(point, { layers })[0] : null;
            const feature = takeVisibleHoverFeatureForClick({ originalEvent, point }, hit);
            if (!hit) {
              const coords = getPointCoordinates(lngLat);
              if (coords) routeToMapPoint(coords);
              return true;
            }
            if (!feature) return true;
            const { kind } = readAgencyPopupInfoFromProperties(feature.properties);
            if (kind === 'supervisor') {
              void handleCommercialSeatClick(feature, lngLat, true);
            } else if (kind === 'loja' || kind === 'agencia') {
              tryDistanceAnalysisPointSelection(feature, lngLat, kind, true);
            }
            return true;
          }
          // Um clique direto pertence à bolinha sob o cursor. A margem de toque
          // só deve buscar vizinhos quando nenhum marcador recebeu o clique.
          const markerLayers = [...AGENCY_CLICK_LAYER_IDS, ...LOJA_CLICK_LAYER_IDS, ...MANAGER_CIRCLE_LAYER_IDS]
            .filter(id => m.getLayer(id));
          if (markerLayers.length && m.queryRenderedFeatures(point, { layers: markerLayers }).length) return true;
          if (shiftKey && distanceAnalysisModeRef.current) {
            const agencyFeature = pickAgencyFeatureAtPoint(m, point);
            if (agencyFeature) {
              handleAgencyFeatureClick(agencyFeature, lngLat, true);
              return true;
            }
            const lojaFeature = pickLojaFeatureAtPoint(m, point);
            if (lojaFeature) {
              handleLojaFeatureClick(lojaFeature, lngLat, true);
              return true;
            }
          }

          // Prioriza gerentes (camada visual acima) quando há sobreposição com agência/loja.
          const seatLayers = MANAGER_CIRCLE_LAYER_IDS.filter((id) => m.getLayer(id));
          if (seatLayers.length > 0) {
            const seatHits = m.queryRenderedFeatures(
              [
                [point.x - 10, point.y - 10],
                [point.x + 10, point.y + 10],
              ],
              { layers: [...seatLayers] }
            );
            const seatFeature = pickHighestPreferenceFeature(seatHits);
            if (seatFeature?.properties) {
              const cargo = String(
                seatFeature.properties.commercial_level ?? seatFeature.properties.cargo ?? ''
              )
                .trim()
                .toLowerCase();
              const isManagerSeat =
                String(seatFeature.properties.kind ?? '') === 'supervisor' ||
                cargo === 'supervisor' ||
                cargo === 'coordenador' ||
                cargo === 'gerente_area';
              if (isManagerSeat) {
                void handleCommercialSeatClick(seatFeature, lngLat);
                return true;
              }
            }
          }

          const agencyFeature = pickAgencyFeatureAtPoint(m, point);
          if (agencyFeature) {
            handleAgencyFeatureClick(agencyFeature, lngLat, shiftKey);
            return true;
          }

          const lojaFeature = pickLojaFeatureAtPoint(m, point);
          if (lojaFeature) {
            handleLojaFeatureClick(lojaFeature, lngLat, shiftKey);
            return true;
          }

          return false;
        };

        /** GeoJSON no Mapbox pode não estar “pronto” no mesmo tick do setData; re-dispara o coroplético no próximo task. */
        const scheduleMunicipalitiesChoroplethReapply = () => {
          setMunicipalitiesGeoVersion((v) => v + 1);
        };

        const loadMunicipiosByUf = async (uf: string): Promise<GeoJSON.FeatureCollection | null> => {
          const ufCode = String(uf ?? '').trim().toUpperCase();
          if (!ufCode) return null;
          if (municipiosCacheRef.current[ufCode]) return municipiosCacheRef.current[ufCode];
          const ibgeCode = UF_TO_IBGE_CODE[ufCode];
          if (!ibgeCode) return null;
          const existing = municipiosPendingRef.current[ufCode];
          if (existing) return existing;
          const pending = (async () => {
            const url = `${GEODATA_BR_BASE}/geojs-${ibgeCode}-mun.json`;
            const response = await fetch(url);
            if (!response.ok) {
              throw new Error(`Falha ao carregar municípios de ${ufCode}: ${response.status}`);
            }
            const raw = (await response.json()) as GeoJSON.FeatureCollection;
            const fc: GeoJSON.FeatureCollection = {
              type: 'FeatureCollection',
              features: raw.features.map((feature) => {
                const municipalityCode = resolveMunicipalityIbgeCode(feature.properties);
                return {
                  ...feature,
                  properties: {
                    ...(feature.properties as GeoJSON.GeoJsonProperties),
                    heatUf: ufCode,
                    heatMunicipalityCode:
                      municipalityCode == null ? null : String(municipalityCode).padStart(7, '0'),
                  },
                } as GeoJSON.Feature;
              }),
            };
            municipiosCacheRef.current[ufCode] = fc;
            return fc;
          })();
          municipiosPendingRef.current[ufCode] = pending;
          try {
            return await pending;
          } finally {
            delete municipiosPendingRef.current[ufCode];
          }
        };
        loadMunicipiosByUfRef.current = loadMunicipiosByUf;
        const loadAllMunicipios = async (): Promise<GeoJSON.FeatureCollection> => {
          if (allMunicipalitiesFcRef.current.features.length > 0) {
            return allMunicipalitiesFcRef.current;
          }
          if (loadingAllMunicipalitiesPromiseRef.current) {
            return loadingAllMunicipalitiesPromiseRef.current;
          }
          loadingAllMunicipalitiesRef.current = true;
          const pending = (async () => {
            try {
              const ufs = Object.keys(UF_TO_IBGE_CODE);
              const chunks = await Promise.all(
                ufs.map(async (uf) => {
                  const fc = await loadMunicipiosByUf(uf);
                  return fc?.features ?? [];
                })
              );
              const merged: GeoJSON.FeatureCollection = {
                type: 'FeatureCollection',
                features: chunks.flat(),
              };
              allMunicipalitiesFcRef.current = merged;
              const names = merged.features
                .map((f) => municipalityNameFromProperties(f.properties))
                .filter((name) => name.trim().length > 0)
                .slice(0, 5000);
              setAllMunicipalityNames(names);
              scheduleMunicipalitiesChoroplethReapply();
              return merged;
            } finally {
              loadingAllMunicipalitiesRef.current = false;
              loadingAllMunicipalitiesPromiseRef.current = null;
            }
          })();
          loadingAllMunicipalitiesPromiseRef.current = pending;
          return pending;
        };
        loadAllMunicipalitiesRef.current = loadAllMunicipios;

        void fetch(BRAZIL_STATES_GEOJSON)
          .then(async (response) => {
            if (!response.ok) throw new Error(`Estados: ${response.status}`);
            const statesFc = (await response.json()) as GeoJSON.FeatureCollection;
            setStateSearchOptions(buildStateSearchOptions(statesFc));
          })
          .catch((err) => console.warn('Catálogo de estados não carregado para busca:', err));

        try {
          const boundaryDetail = brazilBoundaryDetailForZoom(m.getZoom());
          const br = await loadBrazilBoundaryFeature(boundaryDetail);
          addMapSource(m, 'brazil-boundary', {
            type: 'geojson',
            data: brazilBoundaryFeatureCollection(br),
            ...BRAZIL_CUTOUT_SOURCE_OPTIONS,
          });
          brazilBoundaryDetailByMap.set(m, boundaryDetail);
          m.addLayer(
            {
              id: 'brasil-context-fill',
              type: 'fill',
              source: 'brazil-boundary',
              paint: fillPaintForStandard(activeBaseStyle, {
                'fill-color': '#94a3b8',
                'fill-opacity': 0.12,
              }),
            },
            sym
          );
        } catch (e) {
          console.warn('Camada de contexto Brasil:', e);
        }

        const syncOutsideMaskColorState = () => {
          if (!map.current?.getLayer('brazil-outside-mask-fill')) return;
          const maskColor = resolveOutsideBrazilMaskColor(map.current, activeBaseStyle);
          setOutsideMaskColor(maskColor);
        };

        const tryApplyOutsideBrazilMask = async () => {
          const applied = await ensureBrazilOutsideMask(m, activeBaseStyle, sym);
          if (applied) syncOutsideMaskColorState();
          return applied;
        };

        const revealMapAfterMaskedRender = () => {
          if (
            initGen !== mapInitGenRef.current ||
            map.current !== m ||
            !m.getLayer('brazil-outside-mask-fill')
          ) {
            return;
          }
          // `idle` só ocorre depois de a fonte GeoJSON da máscara ser processada
          // e desenhada. A cobertura React sai no frame seguinte.
          m.once('idle', () => {
            if (initGen !== mapInitGenRef.current || map.current !== m) return;
            window.requestAnimationFrame(() => {
              if (initGen !== mapInitGenRef.current || map.current !== m) return;
              finishMapTransitionLoading();
              markMapVisible(m);
            });
          });
          m.triggerRepaint();
        };

        void tryApplyOutsideBrazilMask().then((applied) => {
          // Em `load` o estilo normalmente já aceita a máscara. Repetir sempre
          // no `idle` reenviava os mesmos GeoJSONs e reiniciava o render sem ganho.
          if (applied) {
            revealMapAfterMaskedRender();
            return;
          }
          m.once('idle', () => {
            if (!map.current) return;
            void ensureBrazilOutsideMask(map.current, activeBaseStyle).then((retried) => {
              if (!retried || !map.current) return;
              syncOutsideMaskColorState();
              disableBasemapClouds(map.current);
              repositionBrazilCutoutLayers(map.current);
              revealMapAfterMaskedRender();
            });
          });
        });

        let boundaryDetailUpgradeInFlight = false;
        const upgradeBrazilBoundaryDetail = () => {
          if (
            boundaryDetailUpgradeInFlight ||
            brazilBoundaryDetailByMap.get(m) === 'integral' ||
            m.getZoom() < BRAZIL_BOUNDARY_DETAIL_MIN_ZOOM
          ) {
            return;
          }
          boundaryDetailUpgradeInFlight = true;

          void ensureBrazilOutsideMask(m, activeBaseStyle)
            .then((applied) => {
              if (!applied || map.current !== m) return;
              syncOutsideMaskColorState();
            })
            .finally(() => {
              boundaryDetailUpgradeInFlight = false;
            });
        };
        // A malha integral é promovida uma única vez. Ao afastar, nunca fazemos
        // setData/removeLayer: a máscara atual permanece no GPU e não pode abrir
        // um frame mostrando o restante do mundo.
        m.on('zoomend', upgradeBrazilBoundaryDetail);

        addMapSource(m, 'structure-people', {
          type: 'geojson',
          data: markersToFeatureCollectionByKind(mapMarkersRef.current, 'pessoa'),
        });

        addMapSource(m, 'structure-agencies', {
          type: 'geojson',
          data: markersToFeatureCollectionByKind(mapMarkersRef.current, 'agencia'),
          cluster: true,
          clusterMaxZoom: 14,
          clusterRadius: 52,
        });

        try {
          addMapSource(m, 'br-states', {
            type: 'geojson',
            data: BRAZIL_STATES_GEOJSON,
          });

          m.addLayer({
            id: 'br-states-outline',
            type: 'line',
            source: 'br-states',
            paint: linePaintForStandard(activeBaseStyle, {
              'line-color': '#334155',
              'line-width': 1.2,
              'line-opacity': 0.45,
            }),
          });

          m.addLayer({
            id: 'br-states-selected',
            type: 'fill',
            source: 'br-states',
            filter: ['==', ['get', 'sigla'], '__none__'],
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#bfdbfe',
              'fill-opacity': 0.05,
            }),
          });
          m.addLayer({
            id: 'br-states-choropleth',
            type: 'fill',
            source: 'br-states',
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#bfdbfe',
              'fill-opacity': 0,
            }),
          });

          m.addLayer({
            id: 'br-states-dim',
            type: 'fill',
            source: 'br-states',
            filter: ['==', ['get', 'sigla'], '__none__'],
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#9ca3af',
              'fill-opacity': 0.4,
            }),
          });

          m.addLayer({
            id: 'br-states-hit',
            type: 'fill',
            source: 'br-states',
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#000000',
              'fill-opacity': 0.001,
            }),
          });

          const applyStateSelection = (f: GeoJSON.Feature) => {
            const scope = productionHeatmapScopeRef.current;
            if (scope && !scope.allowsState(resolveStateCode(f.properties))) return;
            const stateId = resolveStateId(f.properties);
            if (!stateId) return;
            municipalityPreviewRef.current?.remove();

            resetAgencyStoreFilterSyncRef.current();

            // Ao trocar de estado, desligamos overlays regionais para evitar contexto antigo na tela.
            setOverlayAgencias(false);
            setOverlayLojas(false);
            clearRegionOverlaySources(m, productionHeatmapActiveRef.current);
            clearSelectedMunicipalityVisual(m);
            setMunicipalitySearchOptions([]);
            setSelectedCityLabel(null);
            setSelectedMunicipalityIbge(null);
            setSelectedMunicipalityFeature(null);

            const uf = resolveStateCode(f.properties);
            selectedStateCodeRef.current = uf;

            m.setFilter('br-states-selected', ['==', ['get', 'sigla'], stateId]);
            m.setFilter('br-states-dim', ['!=', ['get', 'sigla'], stateId]);
            m.setFilter('br-states-outline', ['==', ['get', 'sigla'], stateId]);

            // Mapa de produção: foco visual + pintura imediata do calor municipal do UF.
            // NÃO abre Performance comercial (selectedStateLabel/Feature).
            if (productionHeatmapActiveRef.current) {
              setSelectedStateLabel(null);
              setSelectedStateFeature(null);
              setSqlExpressoMetrics(null);
              setSearchQuery('');
              setSearchOpen(false);
              const heatBounds = featureBounds(f);
              const skipStateFit = Boolean(pendingProductionMunicipalityFocusRef.current);
              if (heatBounds && !skipStateFit) {
                try {
                  m.fitBounds(heatBounds, { padding: 64, maxZoom: 7.8, duration: 700 });
                } catch {
                  /* ignore */
                }
              }
              if (uf) {
                productionHeatmapUfRef.current = uf;
                onProductionHeatmapStateChangeRef.current?.(uf, resolveStateName(f.properties));
                void paintProductionHeatmapForUfRef.current(uf);
              }
              return;
            }

            setSearchQuery(resolveStateName(f.properties));
            setSearchOpen(false);
            setSelectedStateLabel(resolveStateName(f.properties));
            setSelectedStateFeature(f);

            if (uf) {
              void loadMunicipiosByUf(uf)
                .then((munis) => {
                  if (!map.current || !munis) return;
                  if (selectedStateCodeRef.current !== uf) return;
                  const ctx = map.current.getSource('municipalities-context') as
                    | mapboxgl.GeoJSONSource
                    | undefined;
                  if (municipalityMeshVisibleRef.current) {
                    setMapSourceData(ctx, munis);
                  }
                  municipalitiesFcRef.current = munis;
                  municipalitiesRawFcRef.current = munis;
                  setMunicipalitySearchOptions(buildMunicipalitySearchOptions(munis, uf));
                  scheduleMunicipalitiesChoroplethReapply();
                })
                .catch((err) => console.warn('Municípios do estado não carregados:', err));
            }

            const b = featureBounds(f);
            if (!b) return;
            try {
              m.fitBounds(b, { padding: 64, maxZoom: 7.8, duration: 700 });
            } catch {
              /* ignore */
            }
          };

          selectStateFeatureRef.current = applyStateSelection;

          const onStateClick = (e: mapboxgl.MapLayerMouseEvent) => {
            if (territoryPanelActiveRef.current) return;
            if (!isMeshSelectionClick(e)) return;
            if (tryOverlayMarkerClickFirst(e.point, e.lngLat, e.originalEvent)) return;
            if (pointFocusCameraActiveRef.current) {
              dismissPointFocusCamera();
              return;
            }
            if (!meshSelectionEnabled()) return;
            // No Brasil do mapa de produção, o clique no estado tem prioridade —
            // malha residual não pode engolir a seleção do UF.
            const heatmapPickingState =
              productionHeatmapActiveRef.current && !productionHeatmapUfRef.current;
            // Estado e município ocupam o mesmo ponto. Com UF já focado, deixa o
            // handler municipal ser o responsável dentro da malha.
            if ((!heatmapPickingState || productionHeatmapScopeRef.current) && m.getLayer('municipalities-context-fill')) {
              const municipalityAtPoint = m.queryRenderedFeatures(e.point, {
                layers: ['municipalities-context-fill'],
              });
              if (municipalityAtPoint.length > 0) return;
            }
            const f = e.features?.[0] as GeoJSON.Feature | undefined;
            if (!f) return;
            applyStateSelection(f);
          };

          stateClickHandlerRef.current = onStateClick;
          m.on('click', 'br-states-hit', onStateClick);
          m.on('mousemove', 'br-states-hit', (event) => {
            if (!meshSelectionEnabled()) return;
            const scope = productionHeatmapScopeRef.current;
            const uf = resolveStateCode(event.features?.[0]?.properties);
            m.getCanvas().style.cursor = !scope || scope.allowsState(uf) ? 'pointer' : '';
          });
          m.on('mouseleave', 'br-states-hit', () => {
            m.getCanvas().style.cursor = '';
          });
        } catch (e) {
          console.warn('Camadas de estados não aplicadas:', e);
        }

        try {
          addMapSource(m, 'municipalities-context', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });

          m.addLayer({
            id: 'municipalities-context-fill',
            type: 'fill',
            source: 'municipalities-context',
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#67e8f9',
              'fill-opacity': 0.06,
            }),
          }, sym);

          m.addLayer({
            id: 'municipalities-context-line',
            type: 'line',
            source: 'municipalities-context',
            paint: linePaintForStandard(activeBaseStyle, {
              'line-color': '#0891b2',
              'line-width': 1.1,
              'line-opacity': 0.42,
            }),
          }, sym);

          addMapSource(m, 'selected-municipality', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });

          m.addLayer({
            id: 'selected-municipality-fill',
            type: 'fill',
            source: 'selected-municipality',
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#bae6fd',
              'fill-opacity': 0.08,
            }),
          }, sym);

          m.addLayer({
            id: 'selected-municipality-line',
            type: 'line',
            source: 'selected-municipality',
            paint: linePaintForStandard(activeBaseStyle, {
              'line-color': '#0284c7',
              'line-width': 2.2,
              'line-opacity': 0.85,
            }),
          }, sym);

          const selectMunicipalityFeature = (feature: GeoJSON.Feature) => {
            if (!canSelectProductionMunicipality(productionHeatmapScopeRef.current, productionHeatmapUfRef.current, feature)) return;
            const source = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
            if (!source) return;
            municipalityPreviewRef.current?.remove();

            resetAgencyStoreFilterSyncRef.current();

            // Ao trocar de município, desligamos overlays regionais para o usuário reativar no novo contexto.
            setOverlayAgencias(false);
            setOverlayLojas(false);
            clearRegionOverlaySources(m, productionHeatmapActiveRef.current);
            setMapSourceData(source, { type: 'FeatureCollection', features: [feature] });
            const municipalityName = municipalityNameFromProperties(feature.properties) || 'Município';
            const municipalityIbge = resolveMunicipalityIbgeCode(feature.properties);
            setSelectedMunicipalityFeature(feature);
            setSelectedCityLabel(municipalityName);
            onPlannerTerritorySelectRef.current?.(municipalityName);
            setSelectedMunicipalityIbge(municipalityIbge);
            setSearchQuery(municipalityName);
            setSearchOpen(false);
            const muniBounds = featureBounds(feature);
            if (!muniBounds) return;
            try {
              m.fitBounds(muniBounds, { padding: 52, maxZoom: 11.5, duration: 700 });
            } catch {
              /* ignore */
            }
          };

          selectMunicipalityFeatureRef.current = selectMunicipalityFeature;

          const previewMunicipality = (feature: GeoJSON.Feature, lngLat: mapboxgl.LngLat) => {
            const uf = selectedStateCodeRef.current;
            const name = municipalityNameFromProperties(feature.properties);
            if (!uf || !name) return;
            const ibge = resolveMunicipalityIbgeCode(feature.properties);
            if (ibge && !String(ibge).startsWith(UF_TO_IBGE_CODE[uf])) return;

            municipalityPreviewRef.current?.remove();
            const popup = new mapboxgl.Popup({
              className: 'municipality-selection-popup',
              closeOnClick: true,
              maxWidth: '250px',
              offset: 12,
            });
            const content = document.createElement('div');
            content.className = 'min-w-[176px] p-3 pr-7 font-sans';
            const context = document.createElement('p');
            context.className = 'text-[11px] font-medium text-teal-700';
            context.textContent = `Município · ${uf}`;
            const title = document.createElement('p');
            title.className = 'mt-0.5 break-words text-sm font-semibold leading-snug text-slate-900';
            title.textContent = name;
            const select = document.createElement('button');
            select.type = 'button';
            select.className = 'mt-2.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700';
            select.textContent = 'Selecionar';
            select.setAttribute('aria-label', `Selecionar ${name}`);
            select.onclick = () => {
              popup.remove();
              if (selectedStateCodeRef.current === uf && municipalityMeshVisibleRef.current &&
                  !productionHeatmapActiveRef.current && !territoryPanelActiveRef.current) {
                selectMunicipalityFeature(feature);
              }
            };
            content.append(context, title, select);
            popup.on('close', () => {
              if (municipalityPreviewRef.current === popup) municipalityPreviewRef.current = null;
            });
            municipalityPreviewRef.current = popup;
            popup.setLngLat(lngLat).setDOMContent(content).addTo(m);
            const popupElement = popup.getElement();
            popupElement.querySelector('.mapboxgl-popup-close-button')?.setAttribute('aria-label', 'Fechar prévia do município');
            popupElement.addEventListener('keydown', (event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              popup.remove();
              m.getCanvas().focus();
            });
          };

          const onMapClick = async (e: mapboxgl.MapMouseEvent) => {
            if (territoryPanelActiveRef.current) return;
            if (
              e.originalEvent.shiftKey &&
              routeGestureActiveRef.current &&
              tryOverlayMarkerClickFirst(e.point, e.lngLat, e.originalEvent)
            ) {
              return;
            }
            if (!isMeshSelectionClick(e)) return;
            if (tryOverlayMarkerClickFirst(e.point, e.lngLat)) return;

            if (pointFocusCameraActiveRef.current) {
              dismissPointFocusCamera();
              return;
            }

            const topStack = m.queryRenderedFeatures(e.point);
            if (topStack.length > 0) {
              const topId = topStack[0].layer.id;
              if (
                topId === 'region-overlay-agencias-badge' ||
                topId === 'region-overlay-agencias-cir' ||
                topId === 'structure-agencies-badge' ||
                topId === 'structure-agencies-point'
              ) {
                return;
              }
              if (topId === 'br-states-hit') return;
              if (topId === 'municipalities-context-fill') return;
              if (topId.startsWith('selected-municipality')) return;
              if (topId.startsWith('structure-')) return;
              if (topId.startsWith('region-overlay-')) return;
            }

            if (meshSelectionEnabled()) {
              const renderedMunicipality = m.queryRenderedFeatures(e.point, {
                layers: ['municipalities-context-fill'],
              })[0] as GeoJSON.Feature | undefined;
              if (renderedMunicipality) {
                // O handler da camada trata a seleção quando o clique atinge um polígono.
                return;
              }
            }

            // O rótulo do mapa base não comprova o código IBGE. Use o polígono validado.
            if (productionHeatmapScopeRef.current) return;
            const labelLayers = cityLabelLayerIds(m);
            if (labelLayers.length === 0) {
              dismissPointFocusCamera();
              return;
            }
            const clickBox: [mapboxgl.PointLike, mapboxgl.PointLike] = [
              [e.point.x - 5, e.point.y - 5],
              [e.point.x + 5, e.point.y + 5],
            ];
            const features = m.queryRenderedFeatures(clickBox, { layers: labelLayers });
            const city = features.find((feature) => {
              if (!feature.geometry || feature.geometry.type !== 'Point') return false;
              const props = feature.properties ?? {};
              const name = String(props.name ?? props.name_pt ?? props.nome ?? '');
              return name.trim().length > 0;
            });
            if (!city) {
              dismissPointFocusCamera();
              return;
            }

            if (!meshSelectionEnabled()) {
              dismissPointFocusCamera();
              return;
            }

            const geom = city.geometry;
            if (!geom || geom.type !== 'Point') return;
            const coords = geom.coordinates as [number, number];
            const cityName = String(city.properties?.name ?? city.properties?.name_pt ?? 'Cidade');

            if (!productionHeatmapActiveRef.current) {
              const normalizedCity = normalizeText(cityName);
              const match = municipalitiesRawFcRef.current.features.find((feature) =>
                normalizeText(municipalityNameFromProperties(feature.properties)) === normalizedCity
              );
              if (match) previewMunicipality(match, e.lngLat);
              return;
            }

            resetAgencyStoreFilterSyncRef.current();
            setSelectedCityLabel(cityName);
            setSelectedMunicipalityIbge(null);

            const guessedUf =
              selectedStateCodeRef.current ?? parseUfFromShortCode(city.properties?.short_code);
            if (guessedUf) {
              try {
                const municipios = await loadMunicipiosByUf(guessedUf);
                const contextSource = m.getSource('municipalities-context') as
                  | mapboxgl.GeoJSONSource
                  | undefined;
                const source = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
                if (!municipios || !source || !contextSource) return;
                if (selectedStateCodeRef.current && selectedStateCodeRef.current !== guessedUf) return;

                setMapSourceData(contextSource, municipios);
                municipalitiesFcRef.current = municipios;
                municipalitiesRawFcRef.current = municipios;
                scheduleMunicipalitiesChoroplethReapply();

                const cityNameNorm = normalizeText(cityName);
                const match = municipios.features.find((feature) => {
                  const muniName = municipalityNameFromProperties(feature.properties);
                  return normalizeText(muniName) === cityNameNorm;
                });

                if (match) {
                  selectMunicipalityFeature(match);
                  return;
                } else {
                  setMapSourceData(source, { type: 'FeatureCollection', features: [] });
                  setSelectedMunicipalityFeature(null);
                }
              } catch (error) {
                console.warn('Não foi possível carregar contorno do município:', error);
              }
            }

            try {
              m.easeTo({ center: coords, zoom: Math.max(m.getZoom(), 9.6), duration: 700 });
            } catch {
              /* ignore */
            }
          };

          const onMunicipalityPolygonClick = (e: mapboxgl.MapLayerMouseEvent) => {
            if (territoryPanelActiveRef.current) return;
            if (!isMeshSelectionClick(e)) return;
            if (tryOverlayMarkerClickFirst(e.point, e.lngLat, e.originalEvent)) return;
            if (pointFocusCameraActiveRef.current) {
              dismissPointFocusCamera();
              return;
            }
            if (!meshSelectionEnabled()) return;
            const direct = (e.features?.[0] as GeoJSON.Feature | undefined) ?? null;
            if (!direct) return;
            if (productionHeatmapActiveRef.current) {
              const directUf = String(direct.properties?.heatUf ?? '').trim().toUpperCase();
              const scope = productionHeatmapScopeRef.current;
              if (scope && (!scope.allowsState(directUf)
                || !canSelectProductionMunicipality(scope, productionHeatmapUfRef.current, direct))) return;
              if (!productionHeatmapUfRef.current) {
                if (!directUf) return;
                const stateHit = m.queryRenderedFeatures(e.point, { layers: ['br-states-hit'] })[0] as
                  | GeoJSON.Feature
                  | undefined;
                const stateLabel = stateHit ? resolveStateName(stateHit.properties) : directUf;
                // Aplica o efeito de foco/escurecer nos demais estados e enquadra a região,
                // reaproveitando a mesma seleção usada fora do mapa de produção.
                if (stateHit) selectStateFeatureRef.current?.(stateHit);
                onProductionHeatmapStateChangeRef.current?.(directUf, stateLabel || directUf);
                return;
              }

              const fullFeature = resolveFullMunicipalityFromRenderedHit(
                direct,
                municipalitiesRawFcRef.current
              );
              const selectedSource = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
              setMapSourceData(selectedSource, { type: 'FeatureCollection', features: [fullFeature] });

              const props = direct.properties ?? {};
              const name = String(
                props.heatMunicipalityName ?? municipalityNameFromProperties(props) ?? 'Município'
              );
              const ufLabel = directUf || productionHeatmapUfRef.current || '';
              const value = Number(props.heatValue);
              const stores = Math.max(0, Number(props.heatStores) || 0);
              const metric = productionHeatmapMetricRef.current;
              const period = productionHeatmapPeriodRef.current;
              const formattedValue = Number.isFinite(value)
                ? metric?.unit === 'currency'
                  ? value.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                      maximumFractionDigits: 0,
                    })
                  : Math.round(value).toLocaleString('pt-BR')
                : 'Sem dado';
              let periodLabel = '';
              if (period) {
                const year = Math.trunc(period / 100);
                const month = period % 100;
                if (month >= 1 && month <= 12) {
                  const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
                    .format(new Date(year, month - 1, 1))
                    .replace('.', '')
                    .trim();
                  periodLabel = `${monthShort}'${String(year).slice(-2)}`;
                } else {
                  periodLabel = String(period);
                }
              }

              const content = document.createElement('div');
              content.className =
                'w-[200px] overflow-hidden rounded-xl border border-slate-200/90 bg-white font-sans text-slate-700 shadow-lg shadow-slate-900/10';

              const header = document.createElement('div');
              header.className = 'flex items-baseline gap-1.5 border-b border-slate-100 py-2 pl-2.5 pr-8';
              const title = document.createElement('p');
              title.className = 'min-w-0 truncate text-[12px] font-semibold leading-tight text-slate-900';
              title.textContent = name;
              title.title = name;
              header.append(title);
              if (ufLabel) {
                const ufChip = document.createElement('span');
                ufChip.className =
                  'shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400';
                ufChip.textContent = ufLabel;
                header.append(ufChip);
              }

              const body = document.createElement('div');
              body.className = 'px-2.5 py-2';

              const metricRow = document.createElement('div');
              metricRow.className = 'flex items-baseline justify-between gap-2';
              const metricLabel = document.createElement('span');
              metricLabel.className = 'text-[10px] font-medium text-slate-500';
              metricLabel.textContent = metric?.shortLabel || metric?.label || 'Produção';
              const metricValue = document.createElement('span');
              metricValue.className =
                'text-[13px] font-semibold tabular-nums tracking-tight text-slate-900';
              metricValue.textContent = formattedValue;
              metricRow.append(metricLabel, metricValue);

              const metaRow = document.createElement('div');
              metaRow.className = 'mt-1.5 flex items-center justify-between gap-2';
              const storesLine = document.createElement('span');
              storesLine.className = 'text-[10px] text-slate-500';
              storesLine.textContent = `${stores.toLocaleString('pt-BR')} ${
                stores === 1 ? 'loja produtora' : 'lojas produtoras'
              }`;
              metaRow.append(storesLine);
              if (periodLabel) {
                const periodChip = document.createElement('span');
                periodChip.className =
                  'shrink-0 text-[10px] font-semibold capitalize tabular-nums text-teal-700';
                periodChip.textContent = periodLabel;
                metaRow.append(periodChip);
              }

              body.append(metricRow, metaRow);

              if (metric && period) {
                const code = String(
                  props.heatMunicipalityCode ??
                    municipalityCodeFromProperties(props) ??
                    ''
                ).trim();
                if (code) {
                  const selectBtn = document.createElement('button');
                  selectBtn.type = 'button';
                  selectBtn.className =
                    'mt-2 w-full rounded-lg border border-sky-300 bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm shadow-sky-300 transition-colors hover:bg-sky-700';
                  selectBtn.textContent = 'Selecionar';
                  selectBtn.setAttribute('aria-label', `Selecionar ${name}`);
                  selectBtn.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    requestProductionMunicipalitySelectRef.current({
                      municipalityCode: code,
                      municipalityName: name,
                      uf: ufLabel,
                      value: Number.isFinite(value) ? value : 0,
                      producingStores: stores,
                      storeCount: productionHeatmapRowsRef.current.find(row => row.municipalityCode === code)?.storeCount ?? stores,
                    });
                    productionHeatmapPopupRef.current?.remove();
                    productionHeatmapPopupRef.current = null;
                  });
                  body.append(selectBtn);
                }
              }

              content.append(header, body);

              productionHeatmapPopupRef.current?.remove();
              productionHeatmapPopupRef.current = new mapboxgl.Popup({
                closeButton: true,
                closeOnClick: true,
                maxWidth: '220px',
                className: 'production-heatmap-muni-popup',
                offset: 14,
              })
                .setLngLat(e.lngLat)
                .setDOMContent(content)
                .addTo(m);
              return;
            }
            previewMunicipality(
              resolveFullMunicipalityFromRenderedHit(direct, municipalitiesRawFcRef.current),
              e.lngLat
            );
          };

          cityClickHandlerRef.current = onMapClick;
          m.on('click', onMapClick);
          municipalityClickHandlerRef.current = onMunicipalityPolygonClick;
          m.on('click', 'municipalities-context-fill', onMunicipalityPolygonClick);
          m.on('mousemove', 'municipalities-context-fill', (event) => {
            if (!meshSelectionEnabled()) return;
            const feature = event.features?.[0];
            m.getCanvas().style.cursor = feature && canSelectProductionMunicipality(
              productionHeatmapScopeRef.current, productionHeatmapUfRef.current, feature
            ) ? 'pointer' : '';
          });
          m.on('mouseleave', 'municipalities-context-fill', () => {
            m.getCanvas().style.cursor = '';
          });

          applySelectionLayerTransitions(m);
        } catch (e) {
          console.warn('Seleção de cidade não aplicada:', e);
        }

        m.addLayer({
          id: 'structure-agencies-clusters',
          type: 'circle',
          source: 'structure-agencies',
          filter: ['has', 'point_count'],
          layout: { visibility: 'none' },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-color': 'rgba(185, 28, 28, 0.92)',
            'circle-radius': ['step', ['get', 'point_count'], 18, 10, 24, 28, 30, 100, 38],
            'circle-stroke-width': 2,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': 0.95,
          }),
        });

        m.addLayer({
          id: 'structure-agencies-cluster-count',
          type: 'symbol',
          source: 'structure-agencies',
          filter: ['has', 'point_count'],
          layout: {
            visibility: 'none',
            'text-field': ['get', 'point_count_abbreviated'],
            'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
            'text-size': 13,
          },
          paint: {
            'text-color': '#ffffff',
          },
        });

        m.addLayer({
          id: 'structure-agencies-point',
          type: 'circle',
          source: 'structure-agencies',
          filter: ['!', ['has', 'point_count']],
          layout: {
            visibility: 'none',
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: buildAgencyCirclePaint(activeBaseStyle),
        });

        if (agencyMarkerBadgeReady) {
          m.addLayer({
            id: 'structure-agencies-badge',
            type: 'symbol',
            source: 'structure-agencies',
            filter: ['!', ['has', 'point_count']],
            layout: {
              visibility: 'none',
              'icon-image': AGENCY_MARKER_BADGE_IMAGE_ID,
              'icon-size': AGENCY_MARKER_BADGE_ICON_SIZE,
              'icon-anchor': 'center',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
            paint: {
              'icon-opacity': 1,
            },
          });
        }

        m.addLayer({
          id: 'structure-people-circles',
          type: 'circle',
          source: 'structure-people',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': MARKER_CIRCLE_RADIUS,
            'circle-color': [
              'match',
              ['get', 'cargo'],
              'diretoria_regional',
              '#7c3aed',
              'gerente_regional',
              '#2563eb',
              'gerente_area',
              '#16a34a',
              'coordenador',
              '#ea580c',
              'supervisor',
              '#dc2626',
              '#64748b',
            ],
            'circle-stroke-width': 2,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': 0.95,
          }),
        });

        const onStructClick = (e: mapboxgl.MapLayerMouseEvent) => {
          e.originalEvent?.stopPropagation();
          const fallback = (e.features?.[0] as GeoJSON.Feature | undefined) ?? null;
          const f = takeVisibleHoverFeatureForClick(e, fallback);
          if (!f || !f.properties || !map.current) return;
          const info = readAgencyPopupInfoFromProperties(f.properties);
          if (info.kind === 'loja') {
            handleLojaFeatureClick(f, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          if (info.kind === 'agencia') {
            handleAgencyFeatureClick(f as GeoJSON.Feature, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          const cargo = String(f.properties.cargo ?? '').trim().toLowerCase();
          if (cargo === 'supervisor' || cargo === 'coordenador' || cargo === 'gerente_area') {
            e.originalEvent?.stopPropagation();
            void handleCommercialSeatClick(f as GeoJSON.Feature, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          const nome = String(f.properties.nome ?? '');
          const sub = String(f.properties.subtitulo ?? '');
          const det = String(f.properties.detalhe_agencias ?? '').trim();
          const detHtml = det
            ? `<div class="mt-2 pt-2 border-t border-gray-200 text-xs text-gray-600 whitespace-pre-line">${escapeHtml(det)}</div>`
            : '';
          new mapboxgl.Popup({ maxWidth: '300px' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div class="text-sm"><strong>${escapeHtml(nome)}</strong><br/><span class="text-gray-600">${escapeHtml(sub)}</span>${detHtml}</div>`
            )
            .addTo(map.current);
        };

        const onClusterClick = (e: mapboxgl.MapLayerMouseEvent) => {
          if (partnerAt(e.point)) return;
          const feat = e.features?.[0];
          const mapInst = map.current;
          if (!feat?.properties || !mapInst) return;
          const clusterId = feat.properties.cluster_id as number | undefined;
          const src = mapInst.getSource('structure-agencies') as mapboxgl.GeoJSONSource | undefined;
          if (clusterId === undefined || !src) return;
          src.getClusterExpansionZoom(clusterId, (err, zoom) => {
            if (err || zoom == null || !map.current) return;
            const geom = feat.geometry;
            if (!geom || geom.type !== 'Point') return;
            const coords = geom.coordinates as [number, number];
            try {
              map.current.easeTo({ center: coords, zoom, duration: 420 });
            } catch {
              /* ignore */
            }
          });
        };

        clusterClickHandlerRef.current = onClusterClick;
        clickHandlerRef.current = onStructClick;

        m.on('click', 'structure-people-circles', onStructClick);
        m.on('click', 'structure-agencies-point', onStructClick);
        m.on('click', 'structure-agencies-clusters', onClusterClick);

        const setStructPointer = () => {
          m.getCanvas().style.cursor = 'pointer';
        };
        const clearStructPointer = () => {
          m.getCanvas().style.cursor = '';
        };
        for (const layerId of [
          'structure-people-circles',
          'structure-agencies-point',
          'structure-agencies-clusters',
        ] as const) {
          m.on('mouseenter', layerId, setStructPointer);
          m.on('mouseleave', layerId, clearStructPointer);
        }

        const emptyRegionFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
        addMapSource(m, 'region-overlay-agencias', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'region-overlay-supervisores', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'region-overlay-lojas', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'planner-route-lojas', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'planner-selected-lojas', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'planner-hovered-loja', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'selected-overlay-loja', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'selected-overlay-agencia', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'planner-territory-area', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'agency-radius', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'supervision-area', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'partner-area', { type: 'geojson', data: emptyRegionFc });
        addMapSource(m, 'supervisions-compare', { type: 'geojson', data: emptyRegionFc });

        // Área de atuação da supervisão selecionada (fica abaixo dos pontos, acima do basemap).
        // Usamos a primeira camada de estrutura como `beforeId` para os círculos continuarem por cima.
        const structureBeforeId = m.getLayer('structure-people-circles')
          ? 'structure-people-circles'
          : sym;
        m.addLayer({
          id: 'agency-radius-fill', type: 'fill', source: 'agency-radius',
          paint: fillPaintForStandard(activeBaseStyle, { 'fill-color': '#2563eb', 'fill-opacity': 0.16 }),
        }, structureBeforeId);
        m.addLayer({
          id: 'agency-radius-line', type: 'line', source: 'agency-radius',
          paint: linePaintForStandard(activeBaseStyle, { 'line-color': '#2563eb', 'line-width': 2, 'line-opacity': 0.8 }),
        }, structureBeforeId);
        m.addLayer(
          {
            id: 'planner-territory-area-fill',
            type: 'fill',
            source: 'planner-territory-area',
            layout: { visibility: 'none' },
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#38bdf8',
              'fill-opacity': 0.16,
            }),
          },
          structureBeforeId
        );
        m.addLayer(
          {
            id: 'planner-territory-area-line',
            type: 'line',
            source: 'planner-territory-area',
            layout: { visibility: 'none' },
            paint: linePaintForStandard(activeBaseStyle, {
              'line-color': '#0284c7',
              'line-width': 2,
              'line-opacity': 0.7,
            }),
          },
          structureBeforeId
        );
        m.addLayer(
          {
            id: 'supervisions-compare-fill',
            type: 'fill',
            source: 'supervisions-compare',
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': ['coalesce', ['to-color', ['get', 'compare_color']], '#94a3b8'],
              'fill-opacity': territoryOpacity,
            }),
          },
          structureBeforeId
        );
        m.addLayer(
          {
            id: 'supervisions-compare-line',
            type: 'line',
            source: 'supervisions-compare',
            paint: linePaintForStandard(activeBaseStyle, {
              'line-color': ['coalesce', ['to-color', ['get', 'compare_color']], '#475569'],
              'line-width': territoryOutlineWidth,
            }),
          },
          structureBeforeId
        );
        m.addLayer(
          {
            id: 'supervision-area-fill',
            type: 'fill',
            source: 'supervision-area',
            paint: fillPaintForStandard(activeBaseStyle, {
              'fill-color': '#7c3aed',
              'fill-opacity': territoryOpacity,
            }),
          },
          structureBeforeId
        );
        m.addLayer(
          {
            id: 'supervision-area-line',
            type: 'line',
            source: 'supervision-area',
            paint: linePaintForStandard(activeBaseStyle, {
              'line-color': '#7c3aed',
              'line-width': territoryOutlineWidth,
            }),
          },
          structureBeforeId
        );

        m.addLayer({
          id: 'partner-area-fill', type: 'fill', source: 'partner-area',
          layout: { visibility: 'none' },
          paint: fillPaintForStandard(activeBaseStyle, { 'fill-opacity': territoryOpacity }),
        }, structureBeforeId);
        m.addLayer({
          id: 'partner-area-line', type: 'line', source: 'partner-area',
          layout: { visibility: 'none' },
          paint: linePaintForStandard(activeBaseStyle, { 'line-width': territoryOutlineWidth }),
        }, structureBeforeId);
        m.addLayer({
          id: 'region-overlay-agencias-cir',
          type: 'circle',
          source: 'region-overlay-agencias',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: buildAgencyCirclePaint(activeBaseStyle),
        });
        if (agencyMarkerBadgeReady) {
          m.addLayer({
            id: 'region-overlay-agencias-badge',
            type: 'symbol',
            source: 'region-overlay-agencias',
            layout: {
              'icon-image': AGENCY_MARKER_BADGE_IMAGE_ID,
              'icon-size': AGENCY_MARKER_BADGE_ICON_SIZE,
              'icon-anchor': 'center',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
            paint: {
              'icon-opacity': 1,
            },
          });
        }
        m.addLayer({
          id: 'region-overlay-supervisores-cir',
          type: 'circle',
          source: 'region-overlay-supervisores',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': MARKER_CIRCLE_RADIUS,
            'circle-color': ['coalesce', ['to-color', ['get', 'seat_color']], '#7c3aed'],
            'circle-stroke-width': 2,
            'circle-stroke-color': '#fff',
            'circle-opacity': 0.95,
          }),
        });
        m.addLayer({
          id: 'region-overlay-lojas-cir',
          type: 'circle',
          source: 'region-overlay-lojas',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': OVERLAY_LOJA_CIRCLE_RADIUS,
            'circle-color': '#0d9488',
            'circle-stroke-width': 2,
            'circle-stroke-color': '#fff',
            'circle-opacity': 0.95,
          }),
        });
        if (storeClosureBadgeReady) {
          m.addLayer({
            id: 'region-overlay-lojas-closed-badge',
            type: 'symbol',
            source: 'region-overlay-lojas',
            filter: STORE_CLOSURE_BADGE_FILTER,
            layout: {
              visibility: 'none',
              'icon-image': STORE_CLOSURE_BADGE_IMAGE_ID,
              'icon-size': STORE_CLOSURE_BADGE_ICON_SIZE,
              'icon-anchor': 'center',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
            paint: {
              'icon-opacity': 0.94,
            },
          });
        }
        if (storeBlockedBadgeReady) {
          m.addLayer({
            id: 'region-overlay-lojas-blocked-badge',
            type: 'symbol',
            source: 'region-overlay-lojas',
            filter: STORE_BLOCKED_BADGE_FILTER,
            layout: {
              visibility: 'none',
              'icon-image': STORE_BLOCKED_BADGE_IMAGE_ID,
              'icon-size': STORE_CLOSURE_BADGE_ICON_SIZE,
              'icon-anchor': 'center',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
            paint: {
              'icon-opacity': 0.9,
            },
          });
        }
        m.addLayer({
          id: 'planner-route-lojas-cir',
          type: 'circle',
          source: 'planner-route-lojas',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: buildOverlayLojaCirclePaint(activeBaseStyle, null),
        });
        m.addLayer({
          id: 'planner-selected-lojas-cir',
          type: 'circle',
          source: 'planner-selected-lojas',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, PLANNER_SELECTED_STORE_PAINT),
        });
        m.addLayer({
          id: 'planner-hovered-loja-halo',
          type: 'circle',
          source: 'planner-hovered-loja',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': 16,
            'circle-color': '#7c3aed',
            'circle-opacity': 0.24,
            'circle-blur': 0.35,
            'circle-stroke-width': 0,
          }),
        });
        m.addLayer({
          id: 'planner-hovered-loja-cir',
          type: 'circle',
          source: 'planner-hovered-loja',
          layout: {
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': 9,
            'circle-color': '#7c3aed',
            'circle-opacity': 1,
            'circle-stroke-width': 3,
            'circle-stroke-color': '#f5f3ff',
          }),
        });
        m.addLayer({
          id: 'selected-overlay-loja-halo',
          type: 'circle',
          source: 'selected-overlay-loja',
          layout: {
            visibility: 'none',
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': 16,
            'circle-color': SELECTED_OVERLAY_LOJA_COLOR,
            'circle-opacity': 0.28,
            'circle-blur': 0.4,
            'circle-stroke-width': 0,
          }),
        });
        m.addLayer({
          id: 'selected-overlay-loja-cir',
          type: 'circle',
          source: 'selected-overlay-loja',
          layout: {
            visibility: 'none',
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': SELECTED_OVERLAY_LOJA_CIRCLE_RADIUS,
            'circle-color': SELECTED_OVERLAY_LOJA_COLOR,
            'circle-opacity': 1,
            'circle-stroke-width': 3.5,
            'circle-stroke-color': SELECTED_OVERLAY_LOJA_STROKE,
          }),
        });
        m.addLayer({
          id: 'selected-overlay-agencia-halo',
          type: 'circle',
          source: 'selected-overlay-agencia',
          layout: {
            visibility: 'none',
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': 18,
            'circle-color': SELECTED_OVERLAY_AGENCIA_COLOR,
            'circle-opacity': 0.32,
            'circle-blur': 0.42,
            'circle-stroke-width': 0,
          }),
        });
        m.addLayer({
          id: 'selected-overlay-agencia-cir',
          type: 'circle',
          source: 'selected-overlay-agencia',
          layout: {
            visibility: 'none',
            'circle-sort-key': MARKER_CIRCLE_SORT_KEY,
          },
          paint: circlePaintForStandard(activeBaseStyle, {
            'circle-radius': MARKER_CIRCLE_RADIUS_HIGHLIGHT,
            'circle-color': SELECTED_OVERLAY_AGENCIA_COLOR,
            'circle-opacity': 1,
            'circle-stroke-width': 3.5,
            'circle-stroke-color': SELECTED_OVERLAY_AGENCIA_STROKE,
          }),
        });
        if (agencyMarkerBadgeReady) {
          m.addLayer({
            id: 'selected-overlay-agencia-badge',
            type: 'symbol',
            source: 'selected-overlay-agencia',
            layout: {
              visibility: 'none',
              'icon-image': AGENCY_MARKER_BADGE_IMAGE_ID,
              'icon-size': AGENCY_MARKER_BADGE_ICON_SIZE_HIGHLIGHT,
              'icon-anchor': 'center',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
          });
        }
        addPlannerPriorityBadgeLayers(m);

        const onRegionOverlayMarkerClick = (e: mapboxgl.MapLayerMouseEvent) => {
          if (padePortfolioRef.current) return;
          e.originalEvent?.stopPropagation();
          const fallback = (e.features?.[0] as GeoJSON.Feature | undefined) ?? null;
          const f = takeVisibleHoverFeatureForClick(e, fallback);
          if (!f?.properties || !map.current) return;
          const info = readAgencyPopupInfoFromProperties(f.properties);
          if (info.kind === 'loja') {
            handleLojaFeatureClick(f, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          if (info.kind !== 'agencia') {
            void handleCommercialSeatClick(f, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          if (tryDistanceAnalysisPointSelection(f, e.lngLat, 'agencia', e.originalEvent.shiftKey)) return;
          pinOverlayMarkerSelection(f);
        };

        const onRegionAgencyOverlayClick = (e: mapboxgl.MapLayerMouseEvent) => {
          if (padePortfolioRef.current) return;
          e.originalEvent?.stopPropagation();
          const fallback =
            (e.features?.[0] as GeoJSON.Feature | undefined) ??
            pickAgencyFeatureAtPoint(m, e.point);
          const f = takeVisibleHoverFeatureForClick(e, fallback);
          if (!f) return;
          const info = readAgencyPopupInfoFromProperties(f.properties);
          if (info.kind === 'loja') {
            handleLojaFeatureClick(f, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          if (info.kind !== 'agencia') {
            void handleCommercialSeatClick(f, e.lngLat, e.originalEvent.shiftKey);
            return;
          }
          handleAgencyFeatureClick(f, e.lngLat, e.originalEvent.shiftKey);
        };

        regionOverlayClickHandlerRef.current = onRegionOverlayMarkerClick;
        regionOverlayAgencyClickHandlerRef.current = onRegionAgencyOverlayClick;

        m.on('click', 'region-overlay-agencias-cir', onRegionAgencyOverlayClick);
        m.on('mouseenter', 'region-overlay-agencias-cir', setStructPointer);
        m.on('mouseleave', 'region-overlay-agencias-cir', clearStructPointer);
        for (const layerId of [
          'selected-overlay-agencia-cir',
          'selected-overlay-agencia-badge',
        ] as const) {
          if (!m.getLayer(layerId)) continue;
          m.on('click', layerId, onRegionAgencyOverlayClick);
          m.on('mouseenter', layerId, setStructPointer);
          m.on('mouseleave', layerId, clearStructPointer);
        }

        for (const layerId of [
          'region-overlay-supervisores-cir',
          'region-overlay-lojas-cir',
          'planner-route-lojas-cir',
          'planner-selected-lojas-cir',
          'planner-hovered-loja-cir',
          'selected-overlay-loja-cir',
        ] as const) {
          m.on('click', layerId, onRegionOverlayMarkerClick);
          m.on('mouseenter', layerId, setStructPointer);
          m.on('mouseleave', layerId, clearStructPointer);
        }

        // Ordem: lojas → agências → gerentes → badges → hover/seleção no topo.
        ensureMarkerLayerStackOrder(m);

        const hoverPopup = new mapboxgl.Popup(agencyMapPopupHoverOptions);
        agencyHoverPopupRef.current = hoverPopup;

        const onOverlayMarkerHoverMove = (e: mapboxgl.MapLayerMouseEvent) => {
          if (partnerAt(e.point)) return;
          const f = e.features?.[0];
          if (!f?.properties || !map.current || !f.geometry || f.geometry.type !== 'Point') return;
          if (f.properties.kind === 'agencia' && managerAt(e.point)) return;
          if (visibleHoverFeature?.properties?.id === f.properties.id &&
              visibleHoverFeature?.properties?.kind === f.properties.kind && hoverPopup.isOpen()) return;
          const coordinates = [...(f.geometry.coordinates as [number, number])] as [number, number];
          const info = readAgencyPopupInfoFromProperties(f.properties);
          const storeInfo =
            info.kind === 'loja'
              ? readStorePopupInfoFromProperties(f.properties)
              : null;

          map.current.getCanvas().style.cursor = 'pointer';
          visibleHoverFeature = f as GeoJSON.Feature;
          hoverPopup
            .setLngLat(coordinates)
            .setHTML(
              storeInfo
                ? buildStorePopupHtml(storeInfo, initialTerritoryRole !== 'supervisor')
                : buildAgencyPopupHtml(info, { compact: true })
            )
            .addTo(map.current);
        };

        const onOverlayMarkerHoverLeave = () => {
          if (!map.current) return;
          visibleHoverFeature = null;
          map.current.getCanvas().style.cursor = '';
          hoverPopup.remove();
        };

        const onOverlayMarkerPointerDown = () => {
          hoverPopup.remove();
        };

        agencyHoverMoveHandlerRef.current = onOverlayMarkerHoverMove;
        agencyHoverLeaveHandlerRef.current = onOverlayMarkerHoverLeave;

        const overlayHoverLayerIds = [
          'structure-agencies-point',
          'region-overlay-agencias-cir',
          'region-overlay-lojas-cir',
          'planner-route-lojas-cir',
          'planner-selected-lojas-cir',
          'planner-hovered-loja-cir',
          'selected-overlay-loja-cir',
          'selected-overlay-agencia-cir',
          'selected-overlay-agencia-badge',
          'region-overlay-supervisores-cir',
          'structure-people-circles',
        ] as const;
        overlayMarkerHoverLayersRef.current = overlayHoverLayerIds.filter((id) => Boolean(m.getLayer(id)));

        for (const layerId of overlayHoverLayerIds) {
          if (!m.getLayer(layerId)) continue;
          m.on('mousemove', layerId, onOverlayMarkerHoverMove);
          m.on('mouseleave', layerId, onOverlayMarkerHoverLeave);
          m.on('mousedown', layerId, onOverlayMarkerPointerDown);
        }

        setAgencyLayersVisibility(m, mapMarkersRef.current.some((x) => x.kind === 'agencia'));

        try {
          m.resize();
        } catch {
          /* ignore */
        }
        const preserved = preservedCameraForStyleSwapRef.current;
        if (mapStyleSwapPreserveRef.current && preserved) {
          mapStyleSwapPreserveRef.current = false;
          preservedCameraForStyleSwapRef.current = null;
          restoreMapCamera(m, preserved);
        } else {
          fitMapToBrazilOverview(m, { duration: 0 });
        }

        if (initGen === mapInitGenRef.current && map.current) {
          setMapReadyVersion((v) => v + 1);
        }
      });

      map.current.on('error', (e) => {
        console.error('Erro no MapBox:', sanitizeMapDiagnostic(e.error?.message || 'Erro desconhecido'));
        toast({
          title: 'Erro no mapa',
          description: 'Erro ao carregar o mapa: ' + (e.error?.message || 'Erro desconhecido'),
          variant: 'destructive',
        });
      });
    } catch (error) {
      console.error('Erro ao inicializar mapa:', error);
      toast({
        title: 'Erro de inicialização',
        description: 'Falha ao inicializar o MapBox.',
        variant: 'destructive',
      });
    }
  };

  useEffect(() => {
    const m = map.current;
    if (!m) return;

    const syncStructureSources = () => {
      const mapInst = map.current;
      if (!mapInst) return;
      const srcPeople = mapInst.getSource('structure-people') as mapboxgl.GeoJSONSource | undefined;
      const srcAgencies = mapInst.getSource('structure-agencies') as mapboxgl.GeoJSONSource | undefined;
      if (srcPeople) {
        const selectedSupervisor = parseOverlaySeatHierarchyKey(overlaySeatFilterKey)?.chaveSupervisao;
        const visiblePeople = selectedSupervisor == null
          ? mapMarkers
          : mapMarkers.filter((marker) =>
              marker.kind !== 'pessoa' ||
              marker.cargo !== 'supervisor' ||
              Number(resolveSqlHierarchyFromUiMarkerId(marker.id)?.chaveSupervisao) === Number(selectedSupervisor)
            );
        setMarkerSourceData(mapInst, srcPeople,
          markersToFeatureCollectionByKind(visiblePeople, 'pessoa', hierarchyFilter ?? null)
        );
      }
      if (srcAgencies) {
        setMarkerSourceData(mapInst, srcAgencies, markersToFeatureCollectionByKind(mapMarkers, 'agencia'));
      }

      if (mapMarkers.length === 0 || overlaySeatFilterKey) return;

      const overviewZoom = MAPBOX_CONFIG.initialBrazilView.zoom;
      if (mapInst.getZoom() > overviewZoom + 0.35) {
        return;
      }

      const coords = mapMarkers.map((x) => x.lngLat);
      const lngs = coords.map((c) => c[0]);
      const lats = coords.map((c) => c[1]);
      const lngSpan = Math.max(...lngs) - Math.min(...lngs);
      const latSpan = Math.max(...lats) - Math.min(...lats);
      if (lngSpan > 20 && latSpan > 14) {
        fitMapToBrazilOverview(mapInst, { duration: 650 });
        return;
      }

      const b: mapboxgl.LngLatBoundsLike = [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ];

      try {
        mapInst.fitBounds(b, { padding: 72, maxZoom: MAPBOX_CONFIG.zoom.max, duration: 650 });
      } catch {
        /* ignore */
      }
    };

    return runWhenMapStyleReady(m, syncStructureSources, {
      sources: ['structure-people', 'structure-agencies'],
    });
  }, [mapMarkers, hierarchyFilter, mapReadyVersion, overlaySeatFilterKey]);

  useEffect(() => {
    if (!mapContainer.current) return;
    const isStyleSwap = Boolean(map.current);
    if (isStyleSwap) {
      preservedCameraForStyleSwapRef.current = captureMapCamera(map.current!);
      mapStyleSwapPreserveRef.current = true;
    }
    startMapTransitionLoading();
    mapInitGenRef.current += 1;
    if (map.current) {
      mapPointerGestureGuardRef.current?.detach();
      mapPointerGestureGuardRef.current = null;
      map.current.remove();
      map.current = null;
    }
    void initializeMap();
  }, [activeBaseStyle, activeStandardTheme]);

  /** Reaplica seleção geográfica e overlays no mapa após troca de estilo (camadas custom são recriadas no load). */
  useEffect(() => {
    const m = map.current;
    if (!m?.isStyleLoaded()) return;
    if (!m.getLayer('br-states-selected')) return;

    lastOverlayFcSignatureRef.current = {};

    const state = selectedStateFeature;
    if (state) {
      const stateId = resolveStateId(state.properties);
      if (stateId) {
        try {
          m.setFilter('br-states-selected', ['==', ['get', 'sigla'], stateId]);
          m.setFilter('br-states-dim', ['!=', ['get', 'sigla'], stateId]);
          m.setFilter('br-states-outline', ['==', ['get', 'sigla'], stateId]);
        } catch {
          /* estilo recarregando */
        }
      }
      const munis = municipalitiesFcRef.current;
      const ctx = m.getSource('municipalities-context') as mapboxgl.GeoJSONSource | undefined;
      if (ctx && municipalityMeshVisibleRef.current && munis.features.length > 0) {
        try {
          setMapSourceData(ctx, munis);
        } catch {
          /* ignore */
        }
      }
    }

    if (selectedMunicipalityFeature) {
      const sel = m.getSource('selected-municipality') as mapboxgl.GeoJSONSource | undefined;
      try {
        setMapSourceData(sel, {
          type: 'FeatureCollection',
          features: [selectedMunicipalityFeature],
        });
      } catch {
        /* ignore */
      }
    }

    const hierarchy = overlaySeatHierarchyRef.current;
    if (hierarchy?.chaveSupervisao != null) {
      void (async () => {
        try {
          const index = await loadSupervisionAreas();
          const mapInst = map.current;
          if (mapInst !== m || !mapInst?.isStyleLoaded() || overlaySeatHierarchyRef.current !== hierarchy) return;
          const src = mapInst.getSource('supervision-area') as mapboxgl.GeoJSONSource | undefined;
          if (!src) return;
          const areaFeature = index.getByChave(hierarchy.chaveSupervisao!);
          setMapSourceData(src,
            areaFeature
              ? { type: 'FeatureCollection', features: [areaFeature] }
              : { type: 'FeatureCollection', features: [] }
          );
        } catch (error) {
          console.warn('Falha ao restaurar área de supervisão após troca de estilo:', error);
        }
      })();
    }

    if (compareSupervisionAreas && compareSupervisionsList.length > 0) {
      void writeCompareSupervisionsToMap(m, compareSupervisionsList).catch((error) => {
        console.warn('Falha ao restaurar comparação de áreas após troca de estilo:', error);
      });
    }
  }, [
    mapReadyVersion,
    selectedStateFeature,
    selectedMunicipalityFeature,
    compareSupervisionAreas,
    compareSupervisionsList,
  ]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    return runWhenMapStyleReady(m, () => {
      const mapInst = map.current;
      if (!mapInst) return;
      const showStructureAgencies =
        !storeFilterCodAg && mapMarkers.some((x) => x.kind === 'agencia');
      setAgencyLayersVisibility(mapInst, showStructureAgencies);
      try {
        mapInst.resize();
      } catch {
        /* ignore */
      }
    });
  }, [mapMarkers, storeFilterCodAg, mapReadyVersion]);

  useEffect(() => {
    if (!compareApplyTick || !compareSupervisionAreas || !compareScopeHierarchy) return;

    let cancelled = false;
    const scope = compareScopeHierarchy;

    setLoadingSeatPoints(true);

    void (async () => {
      try {
        const [seatPoints, apiItems] = await Promise.all([
          fetchCommercialSeatPoints({ hierarchy: scope }),
          fetchSupervisoesForCompareScope(scope),
        ]);
        if (cancelled) return;

        setSqlSeatPoints(seatPoints);
        setApiSupervisoesForCompare(apiItems);

        const list = mergeCompareSupervisionList(seatPoints, apiItems, scope);
        const m = map.current;
        if (m?.isStyleLoaded()) {
          await writeCompareSupervisionsToMap(m, list);
          for (const layerId of ['supervisions-compare-fill', 'supervisions-compare-line'] as const) {
            if (!m.getLayer(layerId)) continue;
            try {
              m.setLayoutProperty(layerId, 'visibility', 'visible');
            } catch {
              /* estilo recarregando */
            }
          }
        }
      } catch (error) {
        console.warn('Falha ao aplicar comparação de áreas pelo Navegar:', error);
      } finally {
        if (!cancelled) setLoadingSeatPoints(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [compareApplyTick, compareSupervisionAreas, compareScopeHierarchy, mapReadyVersion]);

  useEffect(() => {
    if (!compareSupervisionAreas || !compareScopeHierarchy) {
      setApiSupervisoesForCompare([]);
      return;
    }
    let cancelled = false;
    void fetchSupervisoesForCompareScope(compareScopeHierarchy)
      .then((items) => {
        if (!cancelled) setApiSupervisoesForCompare(items);
      })
      .catch((error) => {
        console.warn('Falha ao carregar supervisões para comparar áreas:', error);
        if (!cancelled) setApiSupervisoesForCompare([]);
      });
    return () => {
      cancelled = true;
    };
  }, [compareSupervisionAreas, compareScopeHierarchy]);

  /** Ao comparar pela barra de camadas, liga a equipe comercial se ainda não estiver ativa. */
  useEffect(() => {
    if (!compareSupervisionAreas || !compareScopeHierarchy) return;
    if (compareApplyTick > 0) return;
    setCommercialTeamLevelVisibility({
      supervisor: true,
      coordenador: false,
      gerente_area: false,
    });
    setOverlaySupervisores(true);
  }, [compareSupervisionAreas, compareScopeHierarchy, compareApplyTick]);

  useEffect(() => {
    if (!overlaySupervisores) return;
    let cancelled = false;
    const load = async (
      fetchItems: () => Promise<CommercialStructureItem[]>,
      setItems: (items: CommercialStructureItem[]) => void
    ) => {
      try {
        const items = await fetchItems();
        if (!cancelled) setItems(items);
      } catch (error) {
        console.warn('Falha ao carregar regiões da legenda comercial:', error);
      }
    };
    void Promise.allSettled([
      load(fetchGerenciasArea, setSeatLegendGerencias),
      load(fetchCoordenacoes, setSeatLegendCoordenacoes),
    ]);
    return () => { cancelled = true; };
  }, [overlaySupervisores]);

  useEffect(() => {
    const seatHierarchy =
      compareSupervisionAreas && compareScopeHierarchy
        ? compareScopeHierarchy
        : resolveSeatPointsFetchHierarchy(hierarchyFilter, overlaySeatFilterKey);
    const shouldFetchSeats =
      overlaySupervisores ||
      (compareSupervisionAreas && isCompareScopeHierarchy(compareScopeHierarchy));
    if (!shouldFetchSeats) return;
    let cancelled = false;
    setLoadingSeatPoints(true);
    void fetchCommercialSeatPoints({ hierarchy: seatHierarchy ?? hierarchyFilter })
      .then((points) => {
        if (!cancelled) setSqlSeatPoints(points);
      })
      .catch((error) => {
        if (!cancelled) console.error('Falha ao atualizar sedes da estrutura:', error);
      })
      .finally(() => {
        if (!cancelled) setLoadingSeatPoints(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    overlaySupervisores,
    compareSupervisionAreas,
    compareScopeHierarchy,
    hierarchyFilter,
    overlaySeatFilterKey,
  ]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const applyVisibility = () => {
      const visibility = compareSupervisionAreas ? 'visible' : 'none';
      for (const layerId of ['supervisions-compare-fill', 'supervisions-compare-line'] as const) {
        if (!m.getLayer(layerId)) continue;
        try {
          m.setLayoutProperty(layerId, 'visibility', visibility);
        } catch {
          /* estilo recarregando */
        }
      }
    };
    // isStyleLoaded() fica false com qualquer mudança pendente (setData, tiles);
    // se desistíssemos aqui, o desligamento nunca seria aplicado. Reagenda no idle.
    if (m.isStyleLoaded()) {
      applyVisibility();
      return;
    }
    m.once('idle', applyVisibility);
    return () => {
      m.off('idle', applyVisibility);
    };
  }, [compareSupervisionAreas, mapReadyVersion]);

  useEffect(() => {
    if (
      territoryFocusTick <= 0 ||
      territoryFocusTick <= handledTerritoryFocusTickRef.current
    ) {
      return;
    }
    resetAgencyStoreFilterSync();
  }, [resetAgencyStoreFilterSync, territoryFocusTick]);

  useEffect(() => {
    clearOverlayPointCaches();
    setSqlAgencyPoints([]);
    setSqlStorePoints([]);
    loadedAgencyScopeRef.current = null;
    loadedStoreScopeRef.current = null;
    const activeHierarchy = overlaySeatHierarchyRef.current ?? hierarchyFilterRef.current ?? null;
    const scopeSignature = hierarchyFilterSignature(activeHierarchy);
    const gen = ++overlayAgencyFetchGenRef.current;
    ++overlayStoreFetchGenRef.current;

    // Agências alimentam a busca do planejador e o foco inicial do território.
    void fetchAgencyPoints({ hierarchy: activeHierarchy })
      .then((agencies) => {
        if (gen !== overlayAgencyFetchGenRef.current) return;
        applyAgencyFetchResult(agencies, 'replace');
        loadedAgencyScopeRef.current = scopeSignature;
      })
      .catch((error) => {
        if (gen === overlayAgencyFetchGenRef.current) {
          console.warn('Pré-carga de agências não concluída:', error);
        }
      });
  }, [
    hierarchyFilter,
    clearOverlayPointCaches,
    applyAgencyFetchResult,
    territoryFocusTick,
  ]);

  useEffect(() => {
    if (plannerMode || overlayLojas || overlaySeatFilterKey) return;
    const activeHierarchy = overlaySeatHierarchyRef.current ?? hierarchyFilterRef.current ?? null;
    const scopeSignature = `${hierarchyFilterSignature(activeHierarchy)}:popup`;
    if (loadedStoreScopeRef.current === scopeSignature) return;

    // Pré-aquece o payload do popup quando o navegador estiver livre.
    // Se o usuário clicar antes, o cliente reaproveita a mesma requisição/cache.
    const timer = window.setTimeout(() => {
      if (overlaySeatHierarchyRef.current) return;
      void loadStoreOverlayPoints({
        codAg: null,
        hierarchy: activeHierarchy,
        silent: true,
        popupReady: true,
      }).catch((error) => {
        console.warn('Pré-carga de lojas não concluída:', error);
      });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [
    hierarchyFilter,
    loadStoreOverlayPoints,
    overlayLojas,
    overlaySeatFilterKey,
    plannerMode,
    territoryFocusTick,
  ]);

  useEffect(() => {
    const initialFocusPending =
      fitInitialAgencyScope && !initialAgencyScopeFittedRef.current;
    const manualFocusPending =
      territoryFocusTick > handledTerritoryFocusTickRef.current;
    if (!initialFocusPending && !manualFocusPending) return;
    if (mapReadyVersion <= 0 || !map.current) return;

    if (manualFocusPending && initialTerritoryRole === 'admin') {
      fitMapToBrazilOverview(map.current, { duration: 650 });
      handledTerritoryFocusTickRef.current = territoryFocusTick;
      return;
    }

    const expectedScopeSignature = hierarchyFilterSignature(hierarchyFilter);
    if (loadedAgencyScopeRef.current !== expectedScopeSignature) return;
    if (sqlAgencyPoints.length === 0) return;

    const maxZoomByRole = {
      gerente_area: 7.5,
      coordenador: 9,
      supervisor: 11,
    } as const;
    const fitted = fitMapToLngLatPoints(sqlAgencyPoints, {
      padding: initialTerritoryRole === 'supervisor' ? 88 : 104,
      maxZoom:
        initialTerritoryRole && initialTerritoryRole !== 'admin'
          ? maxZoomByRole[initialTerritoryRole]
          : 8,
      duration: 750,
    });
    if (!fitted) return;

    // As agências servem somente para calcular os limites do território no login.
    // A camada continua desligada até o usuário clicar explicitamente no botão AG.
    setOverlayAgencias(false);
    if (initialFocusPending) initialAgencyScopeFittedRef.current = true;
    if (manualFocusPending) {
      handledTerritoryFocusTickRef.current = territoryFocusTick;
    }
  }, [
    fitInitialAgencyScope,
    fitMapToLngLatPoints,
    hierarchyFilter,
    initialTerritoryRole,
    mapReadyVersion,
    sqlAgencyPoints,
    territoryFocusTick,
  ]);

  useEffect(() => {
    const mapInstance = map.current;
    if (!mapInstance) return;
    return runWhenMapStyleReady(mapInstance, () => {
      try {
        mapInstance.setConfigProperty(
          'basemap',
          'show3dObjects',
          !plannerMode && !REDUCE_MAP_VISUAL_LOAD
        );
      } catch {
        /* estilos que não usam Mapbox Standard */
      }
    });
  }, [plannerMode, mapReadyVersion]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    return runWhenMapStyleReady(m, () => {
      // O destino usa o marcador normal da agência sem alterar a escolha de camadas.
      const agencies = agenciesOverlayVisible ? filteredRegionAgencias : [];
      syncOverlayGeoJsonSource(
        'region-overlay-agencias',
        'region-overlay-agencias-cir',
        agenciesOverlayVisible || !!routeAgency,
        routeAgency && !relationshipAgency(agencies, routeAgency.codAg)
          ? [...agencies, routeAgency]
          : agencies
      );
      syncOverlayGeoJsonSource(
        'region-overlay-supervisores',
        'region-overlay-supervisores-cir',
        supervisorsOverlayVisible,
        filteredRegionSupervisores
      );
      syncOverlayGeoJsonSource(
        'region-overlay-lojas',
        'region-overlay-lojas-cir',
        storesOverlayVisible,
        filteredRegionLojas
      );
      if (territoryPanelActive || padePortfolioState) ensureMarkerLayerStackOrder(m);
    }, {
      sources: ['region-overlay-agencias', 'region-overlay-supervisores', 'region-overlay-lojas'],
      layers: ['region-overlay-agencias-cir', 'region-overlay-agencias-badge', 'region-overlay-supervisores-cir', 'region-overlay-lojas-cir'],
    });
  }, [
    mapReadyVersion,
    agenciesOverlayVisible,
    routeAgency,
    supervisorsOverlayVisible,
    storesOverlayVisible,
    territoryPanelActive,
    padePortfolioState,
    filteredRegionAgencias,
    filteredRegionSupervisores,
    filteredRegionLojas,
    productionStoresOverlayActive,
    productionFocusStorePoints,
    syncOverlayGeoJsonSource,
  ]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const points = teamRouteMapActive ? teamRoutePoints : visiblePlannerStorePoints;
    return runWhenMapStyleReady(m, () => {
      syncOverlayGeoJsonSource(
        'planner-route-lojas',
        'planner-route-lojas-cir',
        (plannerMode || teamRouteMapActive) && points.length > 0,
        points
      );
      if (teamRouteMapActive) ensureMarkerLayerStackOrder(m);
    }, { sources: ['planner-route-lojas'], layers: ['planner-route-lojas-cir'] });
  }, [mapReadyVersion, plannerMode, teamRouteMapActive, teamRoutePoints, syncOverlayGeoJsonSource, visiblePlannerStorePoints]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const selectedStoreIds = new Set(teamRouteMapState?.selectedIds ?? plannerSelectedStoreIds);
    const selectedPlannerStores = (teamRouteMapState ? teamRoutePoints : visiblePlannerStorePoints).filter((point) => selectedStoreIds.has(point.id));
    return runWhenMapStyleReady(m, () => {
      syncOverlayGeoJsonSource(
        'planner-selected-lojas',
        'planner-selected-lojas-cir',
        (plannerMode || teamRouteMapActive) && selectedPlannerStores.length > 0,
        selectedPlannerStores
      );
      if (teamRouteMapActive) ensureMarkerLayerStackOrder(m);
    }, { sources: ['planner-selected-lojas'], layers: ['planner-selected-lojas-cir'] });
  }, [
    mapReadyVersion,
    plannerMode,
    plannerSelectedStoreIds,
    teamRouteMapState,
    teamRoutePoints,
    teamRouteMapActive,
    syncOverlayGeoJsonSource,
    visiblePlannerStorePoints,
  ]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const hoveredStore = productionStoresOverlayActive
      ? hoveredProductionStore
      : plannerMode
        ? hoveredPlannerStore
        : null;
    const hoveredStores = hoveredStore ? [hoveredStore] : [];
    const visible = hoveredStores.length > 0;
    return runWhenMapStyleReady(m, () => {
      syncOverlayGeoJsonSource(
        'planner-hovered-loja',
        'planner-hovered-loja-cir',
        visible,
        hoveredStores
      );
      if (m.getLayer('planner-hovered-loja-halo')) {
        try {
          m.setLayoutProperty('planner-hovered-loja-halo', 'visibility', visible ? 'visible' : 'none');
        } catch {
          /* estilo recarregando */
        }
      }
      if (visible) ensureMarkerLayerStackOrder(m);
    });
  }, [
    hoveredPlannerStore,
    hoveredProductionStore,
    mapReadyVersion,
    plannerMode,
    productionStoresOverlayActive,
    syncOverlayGeoJsonSource,
  ]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;

    const markers = plannerMode ? visiblePlannerStorePoints : filteredRegionLojas;
    const highlightStores = activeStoreHighlightPoint && markers.some(point => point.id === activeStoreHighlightPoint.id)
      ? [activeStoreHighlightPoint] : [];
    const visible = highlightStores.length > 0;
    const cancelReadySync = runWhenMapStyleReady(m, () => {
      syncOverlayGeoJsonSource(
        'selected-overlay-loja',
        'selected-overlay-loja-cir',
        visible,
        highlightStores
      );
      if (m.getLayer('selected-overlay-loja-halo')) {
        try {
          m.setLayoutProperty(
            'selected-overlay-loja-halo',
            'visibility',
            visible ? 'visible' : 'none'
          );
        } catch {
          /* estilo recarregando */
        }
      }
      if (visible) ensureMarkerLayerStackOrder(m);
    });

    // O pulso contínuo impede o idle que libera a cobertura inicial do mapa.
    if (!visible || isMapTransitionLoading) {
      return cancelReadySync;
    }

    let rafId = 0;
    const startedAt = performance.now();
    const pulse = (now: number) => {
      const mapInst = map.current;
      if (!mapInst?.getLayer('selected-overlay-loja-halo')) {
        rafId = window.requestAnimationFrame(pulse);
        return;
      }
      const cycle = ((now - startedAt) % 1200) / 1200;
      const wave = 0.5 + 0.5 * Math.sin(cycle * Math.PI * 2);
      try {
        mapInst.setPaintProperty('selected-overlay-loja-halo', 'circle-radius', 12 + wave * 10);
        mapInst.setPaintProperty(
          'selected-overlay-loja-halo',
          'circle-opacity',
          0.38 - wave * 0.2
        );
      } catch {
        /* estilo recarregando */
      }
      rafId = window.requestAnimationFrame(pulse);
    };
    rafId = window.requestAnimationFrame(pulse);

    return () => {
      cancelReadySync();
      window.cancelAnimationFrame(rafId);
    };
  }, [mapReadyVersion, activeStoreHighlightPoint, syncOverlayGeoJsonSource, isMapTransitionLoading,
    plannerMode, visiblePlannerStorePoints, filteredRegionLojas]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;

    const highlightAgencies = activeAgencyHighlightPoint ? [activeAgencyHighlightPoint] : [];
    const visible = highlightAgencies.length > 0;
    const selectedAgencyLayerIds = [
      'selected-overlay-agencia-halo',
      'selected-overlay-agencia-cir',
      'selected-overlay-agencia-badge',
    ] as const;
    const cancelReadySync = runWhenMapStyleReady(m, () => {
      syncOverlayGeoJsonSource(
        'selected-overlay-agencia',
        'selected-overlay-agencia-cir',
        visible,
        highlightAgencies
      );
      for (const layerId of selectedAgencyLayerIds) {
        if (!m.getLayer(layerId)) continue;
        try {
          m.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
        } catch {
          /* estilo recarregando */
        }
      }
      if (visible) ensureMarkerLayerStackOrder(m);
    });

    if (!visible || isMapTransitionLoading) return cancelReadySync;

    let rafId = 0;
    const startedAt = performance.now();
    const pulse = (now: number) => {
      const mapInst = map.current;
      if (!mapInst?.getLayer('selected-overlay-agencia-halo')) {
        rafId = window.requestAnimationFrame(pulse);
        return;
      }
      const cycle = ((now - startedAt) % 1200) / 1200;
      const wave = 0.5 + 0.5 * Math.sin(cycle * Math.PI * 2);
      try {
        mapInst.setPaintProperty('selected-overlay-agencia-halo', 'circle-radius', 15 + wave * 13);
        mapInst.setPaintProperty(
          'selected-overlay-agencia-halo',
          'circle-opacity',
          0.42 - wave * 0.24
        );
      } catch {
        /* estilo recarregando */
      }
      rafId = window.requestAnimationFrame(pulse);
    };
    rafId = window.requestAnimationFrame(pulse);

    return () => {
      cancelReadySync();
      window.cancelAnimationFrame(rafId);
    };
  }, [mapReadyVersion, activeAgencyHighlightPoint, syncOverlayGeoJsonSource, isMapTransitionLoading]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const syncPriorityBadges = () => {
      if (padePortfolioActive) {
        syncPlannerPriorityBadges(m, productionPriorityBadgeFeatureCollection,
          storesOverlayVisible && productionPriorityBadgeFeatureCollection.features.length > 0, { showAtOverview: personalPortfolio });
        ensureMarkerLayerStackOrder(m);
        return;
      }
      if (teamRouteMapActive) {
        syncPlannerPriorityBadges(m, teamRoutePriorityBadges, teamRoutePriorityBadges.features.length > 0);
        ensureMarkerLayerStackOrder(m);
        return;
      }
      if (plannerMode) {
        const visible = plannerPriorityBadgeFeatureCollection.features.length > 0;
        syncPlannerPriorityBadges(m, plannerPriorityBadgeFeatureCollection, visible);
        return;
      }
      if (productionStoresOverlayActive) {
        const visible = productionPriorityBadgeFeatureCollection.features.length > 0;
        syncPlannerPriorityBadges(m, productionPriorityBadgeFeatureCollection, visible, { showAtOverview: true });
        return;
      }
      syncPlannerPriorityBadges(m, { type: 'FeatureCollection', features: [] }, false);
    };
    const cancelReadySync = runWhenMapStyleReady(m, syncPriorityBadges, { sources: [PLANNER_PRIORITY_BADGE_SOURCE_ID], layers: PLANNER_PRIORITY_BADGE_LAYER_IDS });
    // Na primeira abertura, o estilo pode estar pronto antes de as camadas do
    // planejador serem adicionadas. O próximo idle garante a carga inicial.
    m.once('idle', syncPriorityBadges);
    return () => {
      cancelReadySync();
      m.off('idle', syncPriorityBadges);
    };
  }, [
    mapReadyVersion,
    plannerMode,
    plannerPriorityBadgeFeatureCollection,
    teamRouteMapActive,
    teamRoutePriorityBadges,
    productionStoresOverlayActive,
    productionPriorityBadgeFeatureCollection,
    padePortfolioActive,
    personalPortfolio,
    storesOverlayVisible,
  ]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;

    const applyHighlightPaint = () => {
      const mapInst = map.current;
      if (!mapInst?.getLayer('region-overlay-agencias-cir')) return;

      try {
        mapInst.setPaintProperty('region-overlay-agencias-cir', 'circle-opacity', 0.95);
        mapInst.setPaintProperty(
          'region-overlay-agencias-cir',
          'circle-radius',
          MARKER_CIRCLE_RADIUS
        );
        mapInst.setPaintProperty('region-overlay-agencias-cir', 'circle-stroke-width', 2);
        mapInst.setPaintProperty('region-overlay-agencias-cir', 'circle-stroke-opacity', 1);
        if (mapInst.getLayer('region-overlay-agencias-badge')) {
          mapInst.setLayoutProperty(
            'region-overlay-agencias-badge',
            'icon-size',
            AGENCY_MARKER_BADGE_ICON_SIZE
          );
        }

        if (mapInst.getLayer('region-overlay-lojas-cir')) {
          const lojaPaint = buildOverlayLojaCirclePaint(
            activeBaseStyle,
            storesOverlayVisible && !teamRouteMapActive && storeFilterCodAg ? normalizeCodAgKey(storeFilterCodAg) : null
          );
          for (const [key, value] of Object.entries(lojaPaint)) {
            mapInst.setPaintProperty(
              'region-overlay-lojas-cir',
              key as keyof CirclePaint,
              value
            );
          }
        }
      } catch {
        /* estilo recarregando */
      }
    };

    return runWhenMapStyleReady(m, applyHighlightPaint);
  }, [agenciesOverlayVisible, storesOverlayVisible, storeFilterCodAg, teamRouteMapActive, mapReadyVersion, activeBaseStyle]);

  /* Fluxo legado de coroplético por nome, substituído pelo modo controlado por CD_MUNIC.
  useEffect(() => {
    const m = map.current;
    if (!m?.isStyleLoaded()) return;

    const stdBasemap = isStandardStyleUrl(activeBaseStyle);
    const restoreDefaultMunicipalityPaint = () => {
      if (!m.getLayer('municipalities-context-fill')) return;
      try {
        m.setPaintProperty('municipalities-context-fill', 'fill-color', '#67e8f9');
        m.setPaintProperty('municipalities-context-fill', 'fill-opacity', 0.06);
        m.setPaintProperty('municipalities-context-line', 'line-color', '#0891b2');
        m.setPaintProperty('municipalities-context-line', 'line-width', 1.1);
        m.setPaintProperty('municipalities-context-line', 'line-opacity', 0.42);
        if (stdBasemap) {
          m.setPaintProperty('municipalities-context-fill', 'fill-emissive-strength', 1);
          m.setPaintProperty('municipalities-context-line', 'line-emissive-strength', 1);
        }
      } catch {
        estilo / ordem de camadas
      }
    };
    const restoreStateChoroplethPaint = () => {
      if (!m.getLayer('br-states-choropleth')) return;
      try {
        m.setPaintProperty('br-states-choropleth', 'fill-color', '#bfdbfe');
        m.setPaintProperty('br-states-choropleth', 'fill-opacity', 0);
        if (stdBasemap) {
          m.setPaintProperty('br-states-choropleth', 'fill-emissive-strength', 1);
        }
      } catch {
        ignore
      }
    };

    const ctx = m.getSource('municipalities-context') as mapboxgl.GeoJSONSource | undefined;
    if (!ctx) {
      setChoroplethLegend(null);
      return;
    }

    const raw = municipalitiesRawFcRef.current;
    const shouldChoropleth = municipalityChoroplethEnabled && selectedBottomProduct != null;

    if (!shouldChoropleth) {
      try {
        if (raw.features.length > 0) {
          setMapSourceData(ctx, raw);
          municipalitiesFcRef.current = raw;
        }
        restoreDefaultMunicipalityPaint();
        restoreStateChoroplethPaint();
      } catch {
        ignore
      }
      setChoroplethLegend(null);
      return;
    }
    if (productivityScope === 'estado') {
      const rows = municipalityProductivityRows;
      const { min, max } = computeValueRangeFromRows(rows, 'producaoMes');
      const valueMap = buildMunicipalityValueMap(rows, 'producaoMes');
      const statesMerged: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: stateSearchOptions.map((option) => {
          const key = normalizeText(option.label);
          const v = valueMap.get(key);
          const missing = v === undefined || !Number.isFinite(v);
          return {
            ...option.feature,
            properties: {
              ...(option.feature.properties as GeoJSON.GeoJsonProperties),
              heatMissing: missing ? 1 : 0,
              ...(missing ? {} : { heatValue: v as number }),
            },
          } as GeoJSON.Feature;
        }),
      };
      const fillColorExpr: mapboxgl.ExpressionSpecification = [
        'case',
        ['==', ['get', 'heatMissing'], 1],
        '#cbd5e1',
        ['interpolate', ['linear'], ['to-number', ['get', 'heatValue']], min, '#e0f2fe', max, '#0c4a6e'],
      ];
      try {
        const statesSource = m.getSource('br-states') as mapboxgl.GeoJSONSource | undefined;
        setMapSourceData(statesSource, statesMerged);
        restoreDefaultMunicipalityPaint();
        m.setPaintProperty('br-states-choropleth', 'fill-color', fillColorExpr);
        m.setPaintProperty('br-states-choropleth', 'fill-opacity', 0.82);
        if (stdBasemap) {
          m.setPaintProperty('br-states-choropleth', 'fill-emissive-strength', 1);
        }
        setChoroplethLegend({ min, max });
      } catch {
        restoreStateChoroplethPaint();
        setChoroplethLegend(null);
      }
      return;
    }

    const rawToUse =
      selectedStateFeature == null && allMunicipalitiesFcRef.current.features.length > 0
        ? allMunicipalitiesFcRef.current
        : raw;
    const rows = municipalityProductivityRows;
    const { min, max } = computeValueRangeFromRows(rows, 'producaoMes');
    const valueMap = buildMunicipalityValueMap(rows, 'producaoMes');
    const merged = mergeChoroplethIntoFeatureCollection(rawToUse, valueMap);
    try {
      restoreStateChoroplethPaint();
      setMapSourceData(ctx, merged);
      municipalitiesFcRef.current = merged;
      const fillColorExpr: mapboxgl.ExpressionSpecification = [
        'case',
        ['==', ['get', 'heatMissing'], 1],
        '#cbd5e1',
        ['interpolate', ['linear'], ['to-number', ['get', 'heatValue']], min, '#e0f2fe', max, '#0c4a6e'],
      ];
      m.setPaintProperty('municipalities-context-fill', 'fill-color', fillColorExpr);
      m.setPaintProperty('municipalities-context-fill', 'fill-opacity', 0.72);
      m.setPaintProperty('municipalities-context-line', 'line-color', '#64748b');
      m.setPaintProperty('municipalities-context-line', 'line-width', 0.85);
      m.setPaintProperty('municipalities-context-line', 'line-opacity', 0.55);
      if (stdBasemap) {
        m.setPaintProperty('municipalities-context-fill', 'fill-emissive-strength', 1);
        m.setPaintProperty('municipalities-context-line', 'line-emissive-strength', 1);
      }
      setChoroplethLegend({ min, max });
    } catch {
      restoreDefaultMunicipalityPaint();
      setChoroplethLegend(null);
    }
  }, [
    municipalityChoroplethEnabled,
    selectedBottomProduct,
    selectedStateFeature,
    stateSearchOptions,
    municipalitySearchOptions,
    productivityScope,
    municipalityProductivityRows,
    municipalitiesGeoVersion,
    activeBaseStyle,
  ]);
  */

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let cancelled = false;
    let cancelDeferredMunicipalityData: (() => void) | null = null;
    let cancelDeferredMunicipalityPaint: (() => void) | null = null;

    // isStyleLoaded() fica false transitoriamente durante carregamento de tiles;
    // se os dados do calor chegarem nesse momento, reagenda a pintura para o
    // próximo idle em vez de desistir (senão o calor só aplica ao mexer no slider).
    if (!m.isStyleLoaded()) {
      const retry = () => {
        if (!cancelled) applyProductionHeatmapPaint();
      };
      m.once('idle', retry);
      return () => {
        cancelled = true;
        m.off('idle', retry);
      };
    }

    function applyProductionHeatmapPaint() {
    const contextSource = m.getSource('municipalities-context') as mapboxgl.GeoJSONSource | undefined;
    if (!contextSource) return;

    if (!productionHeatmapActive) {
      productionHeatmapPopupRef.current?.remove();
      productionHeatmapPopupRef.current = null;
      try {
        // Limpa o calor por município.
        m.setPaintProperty('municipalities-context-fill', 'fill-color', '#67e8f9');
        m.setPaintProperty('municipalities-context-fill', 'fill-opacity', 0.06);
        m.setPaintProperty('municipalities-context-line', 'line-color', '#0891b2');
        m.setPaintProperty('municipalities-context-line', 'line-width', 1.1);
        m.setPaintProperty('municipalities-context-line', 'line-opacity', 0.42);
        // Limpa o calor por estado (senão os polígonos coloridos ficam no mapa após fechar).
        if (m.getLayer('br-states-choropleth')) {
          m.setPaintProperty('br-states-choropleth', 'fill-opacity', 0);
        }
      } catch {
        /* estilo recarregando */
      }
      return;
    }

    const resetStateChoropleth = () => {
      try {
        if (m.getLayer('br-states-choropleth')) {
          m.setPaintProperty('br-states-choropleth', 'fill-opacity', 0);
        }
      } catch {
        /* estilo recarregando */
      }
    };

    // Escopo Brasil por estado: pinta os polígonos dos estados e não desenha a malha municipal.
    // Com município aberto no painel, pula o calor estadual e segue para a malha.
    const skipStateHeatForMunicipalityDetail =
      productionMunicipalityFocusActiveRef.current &&
      productionHeatmapLevel === 'estado' &&
      !productionHeatmapUf;

    if (productionHeatmapLevel === 'estado' && !productionHeatmapUf && !skipStateHeatForMunicipalityDetail) {
      try {
        setMapSourceData(contextSource, { type: 'FeatureCollection', features: [] });
        municipalitiesFcRef.current = { type: 'FeatureCollection', features: [] };
      } catch {
        /* estilo recarregando */
      }

      if (!productionHeatmapMetric) {
        resetStateChoropleth();
        return;
      }

      const valueByUf = new Map(
        productionHeatmapStateRows.map((row) => [row.uf.toUpperCase(), row])
      );
      const statesMerged: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: stateSearchOptions.map((option) => {
          const uf = String(
            option.uf ?? resolveStateCode(option.feature.properties) ?? ''
          ).toUpperCase();
          const row = valueByUf.get(uf);
          const value = Number(row?.value) || 0;
          const heatClass = row
            ? productionQuantileClass(value, productionHeatmapScale.thresholds)
            : -1;
          return {
            ...option.feature,
            properties: {
              ...(option.feature.properties as GeoJSON.GeoJsonProperties),
              heatUf: uf,
              heatValue: value,
              heatStores: Number(row?.producingStores) || 0,
              heatMissing: row ? 0 : 1,
              heatClass,
            },
          } as GeoJSON.Feature;
        }),
      };
      const stateFillColor = buildProductionHeatmapFillColorExpression(
        productionHeatmapClassFilter
      ) as mapboxgl.ExpressionSpecification;
      try {
        const statesSource = m.getSource('br-states') as mapboxgl.GeoJSONSource | undefined;
        setMapSourceData(statesSource, statesMerged);
        m.setPaintProperty('br-states-choropleth', 'fill-color', stateFillColor);
        m.setPaintProperty('br-states-choropleth', 'fill-opacity', 0.72);
        if (isStandardStyleUrl(activeBaseStyle)) {
          m.setPaintProperty('br-states-choropleth', 'fill-emissive-strength', 1);
        }
      } catch {
        /* estilo recarregando */
      }
      return;
    }

    // Município: remove o calor por estado antes de desenhar a malha municipal.
    resetStateChoropleth();

    const municipalityScopeUf = (
      productionHeatmapUf ||
      productionMunicipalityDetail?.municipality?.uf ||
      ''
    ).toUpperCase() || null;

    // Com UF selecionado: caminho rápido (geo por estado). Evita esperar o catálogo nacional.
    if (municipalityScopeUf) {
      void paintProductionHeatmapForUfRef.current(municipalityScopeUf);
      return;
    }

    void loadAllMunicipalitiesRef.current()
      .then((allMunicipalities) => {
        if (cancelled || allMunicipalities.features.length === 0) return;
        const mapInstance = map.current;
        if (!mapInstance) return;

        // setData/tiles podem deixar isStyleLoaded() falso logo após a carga nacional.
        // Não perde a troca Brasil -> Municípios: força pintura no próximo estado pronto.
        cancelDeferredMunicipalityData = runWhenMapStyleReady(mapInstance, () => {
          if (cancelled) return;
          municipalitiesRawFcRef.current = allMunicipalities;
          const merged = productionHeatmapMetric
            ? mergeProductionHeatmapIntoFeatureCollection(
                allMunicipalities,
                productionHeatmapRows,
                productionHeatmapScale
              )
            : allMunicipalities;
          municipalitiesFcRef.current = merged;
          const source = mapInstance.getSource(
            'municipalities-context'
          ) as mapboxgl.GeoJSONSource | undefined;
          setMapSourceData(source, merged);
          for (const layerId of [
            'municipalities-context-fill',
            'municipalities-context-line',
          ] as const) {
            if (!mapInstance.getLayer(layerId)) continue;
            try {
              mapInstance.setLayoutProperty(layerId, 'visibility', 'visible');
            } catch {
              /* estilo recarregando */
            }
          }

          // setData pode tornar isStyleLoaded() falso enquanto o GeoJSON nacional
          // é processado. Reagenda a pintura para que a troca Estado -> Município
          // não dependa de outra alteração (por exemplo, mexer no período).
          cancelDeferredMunicipalityPaint?.();
          cancelDeferredMunicipalityPaint = runWhenMapStyleReady(mapInstance, () => {
            if (!cancelled) applyProductionFocusChromePaint();
          });
        });
      })
      .catch((error) => {
        if (!cancelled) console.warn('Malha municipal nacional não carregada:', error);
      });
    }

    applyProductionHeatmapPaint();
    return () => {
      cancelled = true;
      cancelDeferredMunicipalityData?.();
      cancelDeferredMunicipalityPaint?.();
    };
  }, [
    productionHeatmapActive,
    productionHeatmapMetric,
    productionHeatmapRows,
    productionHeatmapScale,
    productionHeatmapUf,
    productionHeatmapLevel,
    productionHeatmapStateRows,
    productionHeatmapClassFilter,
    // NÃO depende do foco municipal: senão cada abertura de município cancela o
    // reload async e a coloração do drill-down nunca aplica (ver debug H/A).
    stateSearchOptions,
    activeBaseStyle,
    municipalitiesGeoVersion,
    mapReadyVersion,
    applyProductionFocusChromePaint,
  ]);

  /**
   * Chrome do drill-down (oco + borda na cor da faixa): síncrono, sem recarregar malha.
   * Isolado do efeito pesado para não perder a pintura por race/cancel.
   */
  useEffect(() => {
    applyProductionFocusChromePaint();
  }, [
    applyProductionFocusChromePaint,
    productionMunicipalityFocusActive,
    productionFocusMunicipalityCode,
    productionHeatmapActive,
    productionHeatmapMetric,
    productionHeatmapClassFilter,
    mapReadyVersion,
  ]);

  /** Com coropleto ativo, o destaque do município não cobre o centro; no drill-down usa a cor da faixa. */
  useEffect(() => {
    const m = map.current;
    if (!m?.isStyleLoaded()) return;
    if (!m.getLayer('selected-municipality-fill') || !m.getLayer('selected-municipality-line')) return;
    const stdBasemap = isStandardStyleUrl(activeBaseStyle);
    try {
      if (productionHeatmapActive) {
        m.setPaintProperty('selected-municipality-fill', 'fill-opacity', 0);
        if (productionMunicipalityFocusActive) {
          const code = String(
            productionMunicipalityDetail?.municipality?.municipalityCode ?? ''
          ).trim();
          const feature = code
            ? municipalitiesFcRef.current.features.find(
                (item) => String(item.properties?.heatMunicipalityCode ?? '') === code
              )
            : undefined;
          const heatClass = Number(feature?.properties?.heatClass);
          const borderColor = productionHeatmapColorForClass(heatClass, '#275d8a');
          m.setPaintProperty('selected-municipality-line', 'line-width', 2.8);
          m.setPaintProperty('selected-municipality-line', 'line-opacity', 0.95);
          m.setPaintProperty('selected-municipality-line', 'line-color', borderColor);
        } else {
          m.setPaintProperty('selected-municipality-line', 'line-width', 1.1);
          m.setPaintProperty('selected-municipality-line', 'line-opacity', 0.55);
          m.setPaintProperty('selected-municipality-line', 'line-color', '#0f172a');
        }
      } else {
        m.setPaintProperty('selected-municipality-fill', 'fill-opacity', 0.08);
        m.setPaintProperty('selected-municipality-line', 'line-width', 2.2);
        m.setPaintProperty('selected-municipality-line', 'line-opacity', 0.85);
        m.setPaintProperty('selected-municipality-line', 'line-color', '#0284c7');
      }
      if (stdBasemap) {
        m.setPaintProperty('selected-municipality-fill', 'fill-emissive-strength', 1);
        m.setPaintProperty('selected-municipality-line', 'line-emissive-strength', 1);
      }
    } catch {
      /* estilo recarregando */
    }
  }, [
    productionHeatmapActive,
    productionMunicipalityFocusActive,
    productionMunicipalityDetail,
    activeBaseStyle,
    municipalitiesGeoVersion,
  ]);

  const fitVisitRouteInAvailableViewport = useCallback((m: mapboxgl.Map, route: VisitRoute, duration: number) => {
    const bounds = getVisitRouteBounds(route);
    if (!bounds) return false;
    const containerWidth = m.getContainer().clientWidth;
    const plannerPreview = plannerMode && route.id.startsWith('planner-preview-');
    const plannerGeneratedRoute = plannerMode && route.id.startsWith('planejado-');
    const resultsPanelVisible = plannerResultsPanelExpanded && containerWidth >= 920;
    const desiredRightPadding = resultsPanelVisible
      ? (plannerGeneratedRoute ? 884 : 520)
      : 100;
    const rightPadding = Math.min(desiredRightPadding, Math.max(100, containerWidth - 300));
    try {
      m.stop();
      m.fitBounds(bounds, {
        padding: plannerMode
          ? {
              top: 80,
              bottom: plannerGeneratedRoute ? 130 : 90,
              left: 80,
              right: rightPadding,
            }
          : {
              top: 90,
              bottom: 90,
              left: leftManagementPanelExpanded && containerWidth >= 768
                ? Math.min(470, Math.max(120, containerWidth - 360))
                : 120,
              right: 120,
            },
        maxZoom: plannerPreview ? 9.5 : 11.5,
        duration,
        easing: (progress: number) => 1 - Math.pow(1 - progress, 3),
        essential: true,
      });
      return true;
    } catch {
      return false;
    }
  }, [leftManagementPanelExpanded, plannerMode, plannerResultsPanelExpanded]);

  /** Camada do roteiro de visitas (linha + paradas numeradas por status). */
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (visitRouteMapItems.length > 0 || !visibleVisitRoute) return;

    const doSync = () => {
      syncVisitRouteOnMap(m, visibleVisitRoute, selectedVisitStopId, (stopId) => {
        onVisitStopSelectRef.current?.(stopId);
      });
    };

    const cancelSync = runWhenMapStyleReady(m, doSync);

    const routeId = visibleVisitRoute.id;
    const isNewRoute = visitRouteFitIdRef.current !== routeId;
    if (isNewRoute) {
      visitRouteFitIdRef.current = routeId;
      fitVisitRouteInAvailableViewport(
        m,
        visibleVisitRoute,
        routeId.startsWith('planner-preview-') ? 240 : 700
      );
      // fitBounds anima a câmera; o primeiro sync pode ocorrer no meio disso.
      // O idle NÃO é cancelado no cleanup — um re-render (ex. painel abrindo)
      // removia o listener e a rota só reaparecia ao clicar numa loja do card.
      const routeSnapshot = visibleVisitRoute;
      const stopSnapshot = selectedVisitStopId;
      m.once('idle', () => {
        if (visitRouteFitIdRef.current !== routeId) return;
        syncVisitRouteOnMap(m, routeSnapshot, stopSnapshot, (stopId) => {
          onVisitStopSelectRef.current?.(stopId);
        });
      });
    }

    return cancelSync;
  }, [
    fitVisitRouteInAvailableViewport,
    visibleVisitRoute,
    selectedVisitStopId,
    mapReadyVersion,
    visitRouteMapItems.length,
  ]);

  /** Coleção comparativa: várias rotas do dia ou histórico do mesmo gerente. */
  useTeamNowMap(map.current, mapReadyVersion, teamNowView, selectedTeamNowIds, onTeamNowSelect, teamNowMarkerColors);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (visitRouteMapItems.length === 0) {
      visitRoutesFitSignatureRef.current = null;
      return;
    }

    const doSync = () => {
      syncVisitRoutesOnMap(
        m,
        visitRouteMapItems,
        selectedVisitRouteId,
        selectedVisitRouteStopKey,
        (feature) => onVisitRouteMapFeatureSelectRef.current?.(feature)
      );
    };
    const cancelSync = runWhenMapStyleReady(m, doSync);

    const dataSignature = visitRouteMapItems.map(({ route }) => route.id).join('|');
    const fitSignature = `${dataSignature}::${visitRouteMapFitTick}`;
    if (visitRoutesFitSignatureRef.current !== fitSignature) {
      visitRoutesFitSignatureRef.current = fitSignature;
      const bounds = getVisitRoutesBounds(visitRouteMapItems);
      if (bounds) {
        const containerWidth = m.getContainer().clientWidth;
        try {
          m.stop();
          m.fitBounds(bounds, {
            padding: {
              top: 90,
              bottom: 110,
              left: leftManagementPanelExpanded && containerWidth >= 768
                ? Math.min(470, Math.max(120, containerWidth - 360))
                : 120,
              right: 120,
            },
            maxZoom: 11,
            duration: 700,
            easing: (progress: number) => 1 - Math.pow(1 - progress, 3),
            essential: true,
          });
        } catch {
          /* estilo trocando durante o enquadramento */
        }
      }
    }

    return cancelSync;
  }, [
    leftManagementPanelExpanded,
    mapReadyVersion,
    selectedVisitRouteId,
    selectedVisitRouteStopKey,
    visitRouteMapFitTick,
    visitRouteMapItems,
  ]);

  /** Foco de câmera pedido pelos painéis ("Abrir no mapa"). */
  useEffect(() => {
    const m = map.current;
    if (!m || !visitFocus || !visibleVisitRoute) return;
    if (visitFocus.stopId == null) {
      if (!fitVisitRouteInAvailableViewport(m, visibleVisitRoute, 700) && visibleVisitRoute.origin) {
        animateToPointFocus(m, [visibleVisitRoute.origin.lng, visibleVisitRoute.origin.lat]);
      }
      return;
    }
    const stop = visibleVisitRoute.stops.find((s) => s.id === visitFocus.stopId);
    if (stop) animateToPointFocus(m, [stop.lng, stop.lat]);
  }, [fitVisitRouteInAvailableViewport, visitFocus, visibleVisitRoute]);

  useEffect(() => {
    return () => {
      mapInitGenRef.current += 1;
      const m = map.current;
      if (m && clickHandlerRef.current) {
        m.off('click', 'structure-people-circles', clickHandlerRef.current);
        m.off('click', 'structure-agencies-point', clickHandlerRef.current);
      }
      if (m && clusterClickHandlerRef.current) {
        m.off('click', 'structure-agencies-clusters', clusterClickHandlerRef.current);
      }
      if (m && stateClickHandlerRef.current) {
        m.off('click', 'br-states-hit', stateClickHandlerRef.current);
      }
      if (m && cityClickHandlerRef.current) {
        m.off('click', cityClickHandlerRef.current);
      }
      if (m && municipalityClickHandlerRef.current) {
        m.off('click', 'municipalities-context-fill', municipalityClickHandlerRef.current);
      }
      if (m && regionOverlayAgencyClickHandlerRef.current) {
        m.off('click', 'region-overlay-agencias-cir', regionOverlayAgencyClickHandlerRef.current);
        for (const id of [
          'selected-overlay-agencia-cir',
          'selected-overlay-agencia-badge',
        ] as const) {
          if (m.getLayer(id)) m.off('click', id, regionOverlayAgencyClickHandlerRef.current);
        }
      }
      if (m && regionOverlayClickHandlerRef.current) {
        const h = regionOverlayClickHandlerRef.current;
        for (const id of [
          'region-overlay-supervisores-cir',
          'region-overlay-lojas-cir',
          'planner-route-lojas-cir',
          'planner-selected-lojas-cir',
          'planner-hovered-loja-cir',
        ] as const) {
          m.off('click', id, h);
        }
      }
      if (m && agencyHoverMoveHandlerRef.current && agencyHoverLeaveHandlerRef.current) {
        for (const id of overlayMarkerHoverLayersRef.current) {
          if (m.getLayer(id)) {
            m.off('mousemove', id, agencyHoverMoveHandlerRef.current);
            m.off('mouseleave', id, agencyHoverLeaveHandlerRef.current);
          }
        }
      }
      agencyHoverPopupRef.current?.remove();
      agencyHoverPopupRef.current = null;
      mapPointerGestureGuardRef.current?.detach();
      mapPointerGestureGuardRef.current = null;
      map.current?.remove();
      map.current = null;
      if (mapTransitionTimerRef.current != null) {
        window.clearTimeout(mapTransitionTimerRef.current);
        mapTransitionTimerRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative h-full rounded-lg overflow-hidden" data-map-surface data-territory-performance={territoryState?.presentation === 'performance' || undefined}>
      <div ref={mapContainer} data-map-canvas className="absolute inset-0" />
      {(
        tutorialMapDemoMode === 'agency-focus'
        || tutorialMapDemoMode === 'store-focus'
      ) ? (
        <TutorialMapFocusOverlay
          mapInstance={map.current}
          points={tutorialFocusPoints}
          kind={tutorialMapDemoMode === 'agency-focus' ? 'agency' : 'store'}
        />
      ) : null}
      {tutorialCursor ? (
        <TutorialMapCursor
          mapInstance={map.current}
          point={tutorialCursor.point}
          run={tutorialCursor.run}
          label={tutorialCursor.point.nome}
        />
      ) : null}
      <StoreTutorialHud active={tutorialMapDemoMode === 'store-hover'} />
      {!personalPortfolio && padePortfolioState?.productionView && padePortfolioState.portfolio.production && storesOverlayVisible && (
        <section aria-label="Legenda da produção de Contas" className={cn(
          'absolute bottom-4 z-20 w-[264px] max-w-[calc(100vw-88px)] rounded-xl border border-slate-200 bg-white p-3 shadow-md shadow-slate-900/10',
          leftManagementPanelExpanded ? 'hidden md:block md:left-[426px]' : 'left-4',
        )}>
          <h3 className="text-xs font-semibold text-slate-900">Legenda · Contas</h3>
          <p className="mt-1 text-[10px] text-slate-500">{formatPortfolioPeriod(padePortfolioState.portfolio.production.period, padePortfolioState.productionView)}</p>
          <ul className="mt-3 space-y-2 text-[11px] leading-4 text-slate-700">
            <li className="flex items-start gap-2"><span aria-hidden className="mt-0.5 h-3 w-3 shrink-0 rounded-full bg-[#16a34a]" /><span>Produziu {padePortfolioState.productionView === 'monthly' ? 'no mês' : 'no acumulado'}</span></li>
            {padePortfolioState.productionView === 'monthly' && <li className="flex items-start gap-2"><span aria-hidden className="mt-0.5 h-3 w-3 shrink-0 rounded-full bg-[#f59e0b]" /><span>Zerada no mês, mas produziu nos 3 anteriores</span></li>}
            <li className="flex items-start gap-2"><span aria-hidden className="mt-0.5 h-3 w-3 shrink-0 rounded-full bg-[#dc2626]" /><span>Sem produção {padePortfolioState.productionView === 'monthly' ? 'nos 4 meses' : 'no acumulado'}</span></li>
          </ul>
          <p className="mt-3 border-t border-slate-100 pt-2 text-[10px] text-slate-500">Sem badge: dados insuficientes.</p>
        </section>
      )}
      {navigatorOverlays ? (
        <div className={cn(
          'pointer-events-none absolute inset-0 overflow-visible',
          treatmentPanelOpen ? 'z-[30]' : 'z-auto'
        )}>
          {navigatorOverlays}
        </div>
      ) : null}
      {isMapTransitionLoading && (
        <div
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
          style={{ backgroundColor: outsideMaskColor }}
        >
          <div className="w-[min(86vw,340px)] rounded-xl border border-white/35 bg-white/15 px-4 py-3 shadow-sm">
            <p className="text-center text-xs font-medium text-slate-800">
              Carregando visual do mapa...
            </p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/35">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-slate-700/70" />
            </div>
          </div>
        </div>
      )}
      <div
        data-map-search-controls
        className={cn(
          'absolute top-4 z-20 w-[min(95vw,380px)] bg-transparent transition-[left] duration-300',
          padePortfolioActive && activeOverlayMarkerSelection?.kind === 'loja'
            && 'z-40 max-h-[calc(100%-2rem)] overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible',
          leftManagementPanelExpanded
            ? 'hidden lg:block lg:left-[426px]'
            : 'left-4'
        )}
      >
        <div>
          <div
            data-tutorial="map-search"
            className="relative h-10 rounded-full border border-slate-200 bg-white shadow-md shadow-slate-900/5"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setSearchOpen(false), 120);
              }}
              placeholder="Estado, município, agência ou loja..."
              className="h-full rounded-full border-0 bg-transparent pl-9 pr-3 text-sm shadow-none focus-visible:ring-0"
            />
          </div>
          {searchOpen && searchQuery.trim().length >= 2 && (
            <div
              className="relative z-30 mt-2 max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/12 ring-1 ring-slate-900/5"
              role="listbox"
              aria-label="Resultados da busca"
            >
              {visibleSearchOptions.length === 0 ? (
                <p className="px-3 py-2.5 text-xs text-slate-500">
                  {storeSearchLoading || inssMap.loading
                    ? 'Buscando agências, INSS e lojas...'
                    : 'Nenhum resultado. Tente outro nome ou código.'}
                </p>
              ) : (
                visibleSearchOptions.map((option) => {
                  const isAgency = option.kind === 'agencia';
                  const isStore = option.kind === 'loja';
                  const isInss = option.kind === 'inss';
                  const typeLabel = isInss ? 'INSS' : isAgency
                    ? 'Agência'
                    : isStore
                      ? 'Loja'
                      : option.kind === 'municipio'
                        ? 'Município'
                        : 'Estado';

                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSearchSelect(option)}
                      className="group flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-slate-100 active:bg-slate-200/80"
                    >
                      {(isAgency || isStore || isInss) && (
                        <span
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors',
                            isInss ? 'border-blue-200 bg-blue-50 text-blue-600 group-hover:bg-blue-100' : isAgency
                              ? 'border-red-200 bg-red-50 text-red-600 group-hover:bg-red-100'
                              : 'border-amber-200 bg-amber-50 text-amber-600 group-hover:bg-amber-100'
                          )}
                          aria-hidden="true"
                        >
                          {isInss ? <Landmark className="h-4 w-4" /> : isAgency ? <Building2 className="h-4 w-4" /> : <Store className="h-4 w-4" />}
                        </span>
                      )}
                      <span className={cn('min-w-0 flex-1 text-sm font-medium', isInss ? 'text-blue-800' : 'text-slate-800')}>
                        <span className="flex min-w-0 items-baseline gap-1.5">
                          <span className="truncate">{option.label}</span>
                          {option.kind === 'municipio' && option.uf && (
                            <span className="shrink-0 text-[11px] font-normal text-slate-500">
                              {option.uf}
                            </span>
                          )}
                        </span>
                        {'detail' in option && (
                          <span className="mt-0.5 block truncate text-[11px] font-normal text-slate-500">
                            {option.detail}
                          </span>
                        )}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide',
                          isInss ? 'border-blue-200 bg-blue-50 text-blue-700' : isAgency
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : isStore
                              ? 'border-amber-200 bg-amber-50 text-amber-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                        )}
                      >
                        {typeLabel}
                      </span>
                    </button>
                  );
                })
              )}
              {inssSearchEnabled && inssMap.error && !inssMap.loading && <p role="status" className="px-3 py-2 text-xs text-slate-500">
                INSS indisponível na busca. <button type="button" onMouseDown={e => e.preventDefault()} onClick={inssMap.retry} className="font-medium text-blue-700 hover:underline">Tentar novamente</button>
              </p>}
            </div>
          )}
          <MapLayerMenuGroup className="mt-2 flex flex-wrap gap-2">
            <AgencyLayersControl bankingVisible={agenciesOverlayVisible} bankingLoading={!partnerNetwork && !territoryPanelActive && loadingAgencyPoints}
              onBankingToggle={handleToggleAgencias}
              inssVisible={overlayInss} inssLoading={inssMap.loading} onInssChange={setOverlayInss}
              metadata={inssMap.data?.metadata} error={inssMap.error} onRetry={inssMap.retry} />
            {canShowCommercialTeamOverlay && territoryPreview2027 ? (
              <button type="button" aria-label="Mostrar sedes comerciais de 2027" title="Sedes comerciais da prévia de 2027"
                aria-pressed={supervisorsOverlayVisible} onClick={() => setTerritoryTeamVisibility(!supervisorsOverlayVisible)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50 aria-pressed:bg-slate-700 aria-pressed:text-white">
                <Users className="h-4 w-4" />
              </button>
            ) : canShowCommercialTeamOverlay ? (
              <MapLayerMenu open={commercialTeamMenuOpen} onOpenChange={setCommercialTeamMenuOpen}
                label="Níveis da equipe comercial" hint="Selecione pelo menos um nível." trigger={(
              <button
                type="button"
                title="Mostrar Equipe Comercial"
                aria-label="Mostrar Equipe Comercial"
                aria-haspopup="true"
                aria-expanded={commercialTeamMenuOpen}
                aria-pressed={supervisorsOverlayVisible}
                disabled={territoryPanelActive ? territoryPoints.seatsLoading : loadingSeatPoints}
                onClick={handleToggleCommercialTeamOverlay}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border shadow-sm transition-colors disabled:opacity-60 ${
                  supervisorsOverlayVisible
                    ? 'border-slate-600 bg-slate-700 text-white shadow-slate-900/15'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {(territoryPanelActive ? territoryPoints.seatsLoading : loadingSeatPoints) ? <span className="text-xs">…</span> : <Users className="h-4 w-4" />}
              </button>
                )}>
                {COMMERCIAL_TEAM_LEVEL_OPTIONS.map(option => (
                  <MapLayerOption key={option.id} label={option.label} checked={commercialTeamLevelVisibility[option.id]}
                    onChange={() => handleToggleCommercialLevel(option.id)} />
                ))}
              </MapLayerMenu>
            ) : null}
            <StoreLayerMenu open={storeSegmentMenuOpen} onOpenChange={setStoreSegmentMenuOpen}
              activeOnly={activeStoresOnly} onActiveOnlyChange={value => {
                setActiveStoresOnly(value);
                handleStoreFiltersChange();
              }} trigger={(
              <button
                data-tutorial="map-stores-toggle"
                type="button"
                title="Mostrar lojas no mapa"
                aria-label="Mostrar lojas no mapa"
                aria-haspopup="true"
                aria-expanded={storeSegmentMenuOpen}
                aria-pressed={storesOverlayVisible}
                disabled={territoryPanelActive ? !territoryPoints.hasSelection : productionMarkerMode ? productionMarkerData.loading : !partnerNetwork && loadingStorePoints}
                onClick={handleToggleLojas}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border shadow-sm transition-colors disabled:opacity-60 ${
                  storesOverlayVisible
                    ? 'border-slate-600 bg-slate-700 text-white shadow-slate-900/15'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Store className="h-4 w-4" />
              </button>
              )}>
              {STORE_SEGMENT_OPTIONS.map(option => (
                <MapLayerOption key={option.id} label={option.label} checked={storeSegmentVisibility[option.id]}
                  onChange={() => handleToggleStoreSegment(option.id)} />
              ))}
            </StoreLayerMenu>
            <PartnerLayersControl model={partnerMap} />
            {showCompareSupervisionAreasButton ? (
            <button
              type="button"
              title={
                onCompareSupervisionAreasChange ? 'Abrir Território de Atuação' : canCompareSupervisionAreas
                  ? compareSupervisionAreas
                    ? `Ocultar áreas dos ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor} — ${compareScopeLabel}`
                    : `Comparar áreas dos ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor} — ${compareScopeLabel}`
                  : `Selecione um ${COMMERCIAL_TEAM_LEVEL_LABEL.gerente_area} ou ${COMMERCIAL_TEAM_LEVEL_LABEL.coordenador} no mapa para comparar áreas`
              }
              aria-label={`Comparar áreas dos ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
              aria-pressed={territoryPanelActive || compareSupervisionAreas}
              disabled={!onCompareSupervisionAreasChange && !canCompareSupervisionAreas}
              onClick={() => onCompareSupervisionAreasChange
                ? onCompareSupervisionAreasChange(!territoryPanelActive)
                : setCompareSupervisionAreas((v) => !v)}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                compareSupervisionAreas
                  ? 'border-slate-600 bg-slate-700 text-white shadow-slate-900/15'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-4 w-4" />
            </button>
            ) : null}
          </MapLayerMenuGroup>
          {partnerMap.selected ? (
            <PartnerInfoCard model={partnerMap} key={partnerMap.selected.nome}
              focused={focusNetwork}
              onToggleFocus={partnerNetwork && (partnerNetwork.agencies.length || partnerNetwork.stores.length)
                ? () => setFocusedNetwork(focusNetwork ? undefined : partnerNetwork) : undefined} />
          ) : !distanceAnalysisMode && (!(plannerMode && plannerAgencyFocus) || activeOverlayMarkerSelection?.kind === 'loja') && (
            <MapOverlayMarkerInfoPanel
              supervisionOutline={hasTerritoryArea ?
                <SupervisionOutlineButton hidden={territoryState.hiddenAreaKey === seatKey}
                  onToggle={() => territoryState.onHiddenAreaChange?.(territoryState.hiddenAreaKey === seatKey ? undefined : seatKey)} />
                : selectedSeat && activeSeatScope.sup != null &&
                <SupervisionOutlineButton hidden={seatOutlineHidden} onToggle={() => setHiddenSeat(seatOutlineHidden ? null : selectedSeat)} />}
              markerRoute={markerOrigin ? markerRoute : null}
              storeFilterCodAg={padePortfolioState || teamRouteMapState ? null : selectedAgencyCode}
              storeFilterAgencyName={padePortfolioState || teamRouteMapState ? null : storeFilterAgencyName}
              overlayMarkerSelection={activeOverlayMarkerSelection}
              portfolioProduction={padeProductionDetail}
              storeCountOnMap={linkedStoreCountForAgency}
              agencyRadius={activeAgencyHighlightPoint && <AgencyRadiusTool
                key={`${activeAgencyHighlightPoint.id}:${activeAgencyHighlightPoint.lngLat.join(',')}`}
                center={activeAgencyHighlightPoint.lngLat}
                mapRef={map}
                version={mapReadyVersion}
                hierarchy={agencyRadiusScope?.base === hierarchyFilter ? agencyRadiusScope?.seat ?? hierarchyFilter : hierarchyFilter}
                stores={radiusStores}
                filterStores={filterStoreScope}
              />}
              overlayLojasActive={storesOverlayVisible}
              onDismiss={dismissMapMarkerDock}
            />
          )}
        </div>
      </div>
      {storesOverlayVisible && (productionStoresOverlayActive || personalStoreStatus) &&
        !productionMarkerData.loading && (filteredRegionLojas.length > 0 || productionMarkerData.error) && <ProductionStoreStatusRail
        key={mapReadyVersion}
        mapRef={map}
        counts={productionStatusCounts}
        selectedBand={productionMarkerBandFilter}
        onSelectBand={(band) => {
          setProductionMarkerBandFilter(band);
          if (padePortfolioState?.focus?.kind === 'loja') onPadePlaceSelect?.(null);
          setSelectedStoreHighlightPoint(null);
          setOverlayMarkerSelection(null);
        }}
        error={productionMarkerData.error}
        onRetry={productionMarkerData.retry}
        className={cn('absolute top-1/2 z-20 -translate-y-1/2 transition-[left] duration-300',
          !personalStoreStatus && !productionStoresPanelExpanded && 'max-sm:top-[60%]',
          leftManagementPanelExpanded ? 'hidden md:flex md:left-[426px]' : 'left-4',
          personalStoreStatus && !leftManagementPanelExpanded && 'top-[calc(50%-110px)] [@media(max-height:719px)]:top-1/2 [@media(max-height:719px)]:left-[120px]')}
      />}
      <div
        data-map-top-controls
        className={cn(
          'absolute top-4 z-20 flex-col items-end gap-2 overflow-visible transition-[right,opacity] duration-500 ease-out',
          productionHeatmapActive && 'max-[780px]:top-28',
          leftManagementPanelExpanded ? 'hidden md:flex' : 'flex',
          treatmentPanelOpen
            ? 'right-4'
            : rightSidePanelExpanded
              ? rightMapControlsClass
              : 'right-4'
        )}
      >
        <div className="flex items-start gap-2">
          {productionHeatmapActive &&
          productionHeatmapSummary &&
          productionHeatmapMetric &&
          !productionStoresPanelExpanded ? (
            <ProductionHeatmapTotalsCard
              summary={productionHeatmapSummary}
              metric={productionHeatmapMetric}
              onOpenStoresPanel={() => {
                setProductionStoresPanelOpen(true);
                setProductionStoresPanelMinimized(false);
              }}
            />
          ) : null}
          <div className="rounded-3xl border border-slate-200 bg-white p-2 shadow-lg shadow-slate-900/10">
            <div className="flex flex-col items-center gap-2">
              <div ref={mapLayoutPickerRef} className="relative z-[60] h-10 w-10 shrink-0">
                <div
                  role="radiogroup"
                  aria-label="Estilo do mapa"
                  onMouseEnter={openLayoutFlyoutHover}
                  onMouseLeave={scheduleLayoutHoverEnd}
                  className={`absolute right-full top-1/2 z-10 mr-4 flex w-max -translate-y-1/2 flex-row items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10 transition duration-200 ease-out ${
                    showLayoutFlyout
                      ? 'pointer-events-auto translate-x-0 opacity-100'
                      : 'pointer-events-none -translate-x-3 opacity-0'
                  }`}
                >
                  {MAP_LAYOUT_OPTIONS.map((opt) => {
                    const selected = mapStyleMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        title={opt.label}
                        onClick={() => {
                          setMapStyleMode(opt.id);
                          setMapLayoutMenuPinned(false);
                          setMapLayoutFlyoutHover(false);
                          clearLayoutHoverTimer();
                        }}
                        className="group flex flex-col items-center gap-1 rounded-lg p-1 transition-colors hover:bg-slate-100/90 focus:outline-none focus-visible:bg-slate-100/90"
                      >
                        <span className="sr-only">{opt.label}</span>
                        <span
                          className={`relative block h-9 w-9 shrink-0 overflow-hidden rounded-full shadow-inner transition ${
                            selected
                              ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white'
                              : 'ring-1 ring-slate-200/80 group-hover:ring-slate-300'
                          }`}
                          aria-hidden
                        >
                          <span
                            className={`block h-full w-full rounded-full ${opt.previewClass}`}
                          />
                        </span>
                        <span
                          className={`max-w-[3rem] truncate text-center text-[9px] font-semibold leading-tight ${
                            selected ? 'text-blue-700' : 'text-slate-600'
                          }`}
                        >
                          {opt.caption}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  size="icon"
                  aria-haspopup="true"
                  aria-expanded={showLayoutFlyout}
                  onClick={() => setMapLayoutMenuPinned((p) => !p)}
                  onMouseEnter={openLayoutFlyoutHover}
                  onMouseLeave={scheduleLayoutHoverEnd}
                  title="Estilo do mapa — menu à esquerda deste botão; passe o mouse ou clique para fixar"
                  aria-label="Estilo do mapa: abrir opções de layout"
                  className="h-10 w-10 rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900"
                >
                  <Layers className="h-4 w-4" />
                </Button>
              </div>
              <Button
                type="button"
                size="icon"
                aria-pressed={buildings3dEnabled}
                onClick={() => setBuildings3dEnabled((enabled) => !enabled)}
                title={buildings3dEnabled ? 'Desabilitar construções 3D' : 'Habilitar construções 3D'}
                aria-label={buildings3dEnabled ? 'Desabilitar construções 3D' : 'Habilitar construções 3D'}
                className={cn(
                  'h-10 w-10 rounded-full border shadow-sm',
                  buildings3dEnabled
                    ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                    : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                )}
              >
                <Box className="h-4 w-4" aria-hidden="true" />
              </Button>
              <div className="my-1 h-px w-8 bg-slate-200/90" />
              <Button
                type="button"
                size="icon"
                onClick={handleZoomIn}
                aria-label="Aproximar mapa"
                className="h-10 w-10 rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900"
              >
                <span className="text-xl leading-none">+</span>
              </Button>
              <Button
                type="button"
                size="icon"
                onClick={handleZoomOut}
                aria-label="Afastar mapa"
                className="h-10 w-10 rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900"
              >
                <span className="text-xl leading-none">-</span>
              </Button>
              {territoryState?.presentation !== 'performance' && (
                <Button
                  type="button"
                  size="icon"
                  onClick={handleResetMapView2d}
                  title="Vista superior e norte para cima"
                  aria-label="Reiniciar o mapa para vista 2D de cima, sem rotação"
                  className="h-10 w-10 rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900"
                >
                  <span className="text-[10px] font-bold leading-none tracking-tight">2D</span>
                </Button>
              )}
            </div>
          </div>
        </div>
        {productionHeatmapActive && productionHeatmapMetric ? (
          <ProductionHeatmapThermometer
            scale={productionHeatmapScale}
            metric={productionHeatmapMetric}
            selectedClasses={productionHeatmapClassFilter}
            onSelectedClassesChange={setProductionHeatmapClassFilter}
          />
        ) : null}
      </div>
      <div
        data-map-bottom-controls
        className={cn(
          'absolute bottom-4 z-20 max-w-[min(96vw,calc(100%-2rem))] items-end gap-3 overflow-visible pb-[env(safe-area-inset-bottom,0px)] transition-[right,opacity] duration-500 ease-out',
          leftManagementPanelExpanded ? 'hidden md:flex' : 'flex',
          treatmentPanelOpen
            ? 'right-4'
            : rightSidePanelExpanded
              ? rightMapControlsClass
              : 'right-4'
        )}
      >
        {!padePortfolioState && canShowCommercialTeamOverlay &&
        !plannerResultsPanelExpanded &&
        overlaySupervisores &&
        (seatLegendCompact ||
          seatLegendGc3Detail ||
          seatLegendGgDetail ||
          seatLegendEntries.length > 0) ? (
          <div className="pointer-events-auto min-w-0 max-w-[min(280px,calc(100vw-7rem))] shrink rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10px] text-slate-600 shadow-md shadow-slate-900/5">
            <div className="mb-1 flex items-center gap-1.5">
              {seatLegendCanGoBack ? (
                <button
                  type="button"
                  onClick={goBackSeatLegend}
                  className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded px-1 text-[9px] font-medium uppercase tracking-wide text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                  title="Voltar ao nível anterior"
                  aria-label="Voltar ao nível anterior da legenda"
                >
                  <ChevronLeft className="h-3 w-3" aria-hidden />
                  Voltar
                </button>
              ) : null}
              <p className="min-w-0 flex-1 font-medium uppercase tracking-wide text-slate-500">
                Equipe Comercial
              </p>
            </div>
            {seatLegendCompact && seatLegendSelectedGc ? (
              <button
                type="button"
                onClick={focusSeatLegendSelectedGc}
                className="flex w-full min-w-0 items-center gap-1.5 rounded text-left transition-colors hover:text-slate-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                title={`Zoom em ${seatLegendSelectedGc.nome}`}
              >
                <span
                  className="inline-flex h-3 w-1 shrink-0 rounded-[1px]"
                  style={{ backgroundColor: seatLegendSelectedGc.color }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-[10px] text-slate-500 hover:text-slate-800">
                  {seatLegendSelectedGc.nome}
                </span>
                <span className="shrink-0 tabular-nums text-[10px] text-slate-400">
                  {seatLegendSelectedGc.chave}
                </span>
              </button>
            ) : seatLegendGc3Detail ? (
              <>
                <div className="mb-1 text-[9px] uppercase tracking-wide text-slate-400">
                  {COMMERCIAL_TEAM_LEVEL_LABEL.supervisor}
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {seatLegendGcEntries.length > 0 ? (
                    seatLegendGcEntries.map((entry) => (
                      <button
                        key={entry.chave}
                        type="button"
                        onClick={() => focusSeatLegendGc(entry.chave, entry.lngLat)}
                        className="flex w-full min-w-0 items-center gap-1.5 rounded text-left transition-colors hover:text-slate-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                        title={`Zoom em ${entry.nome}`}
                      >
                        <span
                          className="inline-flex h-3 w-1 shrink-0 rounded-[1px]"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 truncate text-[10px] text-slate-500 hover:text-slate-800">
                          {entry.nome}
                        </span>
                        <span className="shrink-0 tabular-nums text-[10px] text-slate-400">
                          {entry.chave}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="text-[10px] text-slate-400">
                      {loadingSeatPoints ? 'Carregando gerentes comerciais…' : 'Nenhum gerente comercial nesta região.'}
                    </p>
                  )}
                </div>
                {seatLegendGcEntries.length > 0 ? (
                  <div className="mt-1.5 border-t border-slate-200/80 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Total{' '}
                    <span className="tabular-nums text-slate-700">{seatLegendGcEntries.length}</span>
                  </div>
                ) : null}
              </>
            ) : seatLegendGgDetail ? (
              <>
                <div className="mb-1 grid grid-cols-[minmax(0,1fr)_28px] items-center gap-1.5 text-[9px] uppercase tracking-wide text-slate-400">
                  <span>{COMMERCIAL_TEAM_LEVEL_LABEL.coordenador}</span>
                  <span className="text-center">GC</span>
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {seatLegendGc3Entries.length > 0 ? (
                    seatLegendGc3Entries.map((entry) => (
                      <div
                        key={entry.chave}
                        className="grid grid-cols-[minmax(0,1fr)_28px] items-center gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => focusSeatLegendGc3(entry.chave)}
                          className="flex min-w-0 items-center gap-1.5 rounded text-left transition-colors hover:text-slate-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                          title={`Ver ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor} de ${entry.nome}`}
                        >
                          <span
                            className="inline-flex h-3 w-1 shrink-0 rounded-[1px]"
                            style={{ backgroundColor: entry.color }}
                            aria-hidden
                          />
                          <span className="truncate text-[10px] text-slate-500 hover:text-slate-800">
                            {entry.nome}
                          </span>
                        </button>
                        <span
                          className="text-center text-[10px] font-medium tabular-nums text-slate-600"
                          title={`${entry.gcCount} ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
                        >
                          {entry.gcCount}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[10px] text-slate-400">
                      {loadingSeatPoints ? 'Carregando gerentes comerciais III…' : 'Nenhum gerente comercial III nesta região.'}
                    </p>
                  )}
                </div>
                {seatLegendGc3Entries.length > 0 ? (
                  <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_28px] items-center gap-1.5 border-t border-slate-200/80 pt-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                      Total
                    </span>
                    <span
                      className="text-center text-[10px] font-semibold tabular-nums text-slate-700"
                      title={`${seatLegendGc3Total} ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
                    >
                      {seatLegendGc3Total}
                    </span>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="mb-1 grid grid-cols-[minmax(0,1fr)_28px] items-center gap-1.5 text-[9px] uppercase tracking-wide text-slate-400">
                  <span>{COMMERCIAL_TEAM_LEVEL_LABEL.gerente_area}</span>
                  <span className="text-center">GC</span>
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {seatLegendEntries.map((entry) => (
                    <div
                      key={entry.ga}
                      className="grid grid-cols-[minmax(0,1fr)_28px] items-center gap-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => focusSeatLegendGerencia(entry.ga)}
                        className="flex min-w-0 items-center gap-1.5 rounded text-left transition-colors hover:text-slate-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                        title={`Ver ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.coordenador} de ${entry.gaNome}`}
                      >
                        <span
                          className="inline-flex h-3 w-1 shrink-0 rounded-[1px]"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden
                        />
                        <span className="truncate text-[10px] text-slate-500 hover:text-slate-800">
                          {entry.gaNome}
                        </span>
                      </button>
                      <span
                        className="text-center text-[10px] font-medium tabular-nums text-slate-600"
                        title={`${entry.gcCount} ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
                      >
                        {entry.gcCount}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_28px] items-center gap-1.5 border-t border-slate-200/80 pt-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Total
                  </span>
                  <span
                    className="text-center text-[10px] font-semibold tabular-nums text-slate-700"
                    title={`${seatLegendGcTotal} ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
                  >
                    {seatLegendGcTotal}
                  </span>
                </div>
              </>
            )}
          </div>
        ) : null}
        {journeyRoute ? <RouteLegend
          plannerMode={plannerMode}
          hasDestination={Boolean(journeyRoute.destination)}
          showOriginStores={visiblePlannerStorePoints.some((point) => point.routeRole === 'origin')}
          showDestinationStores={visiblePlannerStorePoints.some((point) => point.routeRole === 'destination')}
          showCorridorStores={visiblePlannerStorePoints.some((point) => point.routeRole === 'corridor')}
          showTerritory={Boolean(plannerTerritoryFocus)}
          territoryStoreCount={plannerTerritoryFocus ? visiblePlannerStorePoints.length : undefined}
          selectedStoreCount={visibleSelectedPlannerStoreCount}
        /> : null}
        {!padePortfolioState && compareSupervisionAreas && compareSupervisionsList.length > 0 ? (
          <div className="pointer-events-auto min-w-0 w-[min(280px,60vw)] shrink rounded-xl border border-slate-200 bg-white shadow-lg shadow-slate-900/10">
            <div className="flex items-start justify-between gap-2 px-3 pt-2.5 pb-1.5">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Áreas dos {COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}
                </p>
                <p className="truncate text-xs font-medium text-slate-800" title={compareScopeLabel}>
                  {compareScopeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareSupervisionAreas(false)}
                title={`Ocultar áreas dos ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
                aria-label={`Ocultar áreas dos ${COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL.supervisor}`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-52 overflow-auto px-3 pb-2.5">
              <ul className="space-y-1">
                {compareSupervisionsList.map((item) => (
                  <li
                    key={item.chaveSupervisao}
                    className="flex items-center gap-2 text-[11px] text-slate-700"
                  >
                    <span
                      className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate" title={item.nome}>
                      {item.nome}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        {(!plannerMode || hasMapSelection) && !productionHeatmapActive && territoryState?.presentation !== 'performance' && (!territoryPanelActive || territoryState?.legend) && (
          <div data-map-view-controls style={{ transform: 'translateY(var(--territory-view-controls-offset, 0px))' }} className="shrink-0 rounded-3xl border border-slate-200 bg-white p-2 shadow-lg shadow-slate-900/10">
            {territoryPanelActive && territoryState?.legend ? (
              <TerritoryRegionLegend legend={territoryState.legend} clearFocus={() => {
                if (territoryFocus) onTerritorySelect?.(territoryFocus.key);
              }} />
            ) : (
              <Button
                type="button"
                size="icon"
                onClick={() => {
                  if (hasMapSelection) {
                    clearSelectedState();
                  } else {
                    setMunicipalityMeshVisible((v) => !v);
                  }
                }}
                disabled={hasMapSelection && padePortfolioState !== null}
                aria-pressed={hasMapSelection ? undefined : municipalityMeshVisible}
                title={
                  hasMapSelection
                    ? 'Limpar seleção'
                    : municipalityMeshVisible
                      ? 'Ocultar malha de municípios'
                      : 'Mostrar malha de municípios'
                }
                aria-label={
                  hasMapSelection
                    ? 'Limpar seleção do mapa'
                    : municipalityMeshVisible
                      ? 'Ocultar malha de municípios no mapa'
                      : 'Mostrar malha de municípios no mapa'
                }
                className={`h-10 w-10 rounded-full border shadow-sm hover:text-slate-900 disabled:pointer-events-none disabled:opacity-40 ${
                  hasMapSelection || municipalityMeshVisible
                    ? 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50'
                    : 'border-amber-200/90 bg-amber-50/95 text-amber-900 hover:bg-amber-100/95'
                }`}
              >
                {hasMapSelection ? (
                  <MapPinOff className="h-4 w-4" />
                ) : (
                  <LayoutGrid className="h-4 w-4" />
                )}
              </Button>
            )}
          </div>
        )}
      </div>
      {!padePortfolioState && mapMarkers.length > 0 && (
        <div className="absolute left-4 top-[152px] z-10 max-w-[240px] rounded-lg border border-border/60 bg-map-surface p-3 shadow-lg">
          <p className="text-sm font-medium">Camada comercial</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {mapMarkers.filter((x) => x.kind === 'pessoa').length} correspondentes no mapa
            {mapMarkers.filter((x) => x.kind === 'agencia').length > 0 && (
              <>
                {' '}
                · {mapMarkers.filter((x) => x.kind === 'agencia').length} agências (filtros)
              </>
            )}
          </p>
        </div>
      )}
      {productionHeatmapActive &&
      productionStoresPanelOpen &&
      productionHeatmapMetric &&
      productionStoresPanelSummary ? (
        <ProductionHeatmapStoresPanel
          rows={productionStoresPanelRows}
          summary={productionStoresPanelSummary}
          metric={productionHeatmapMetric}
          period={productionHeatmapPeriod}
          contextLabel={productionHeatmapUf ?? 'Brasil'}
          onClose={() => {
            storeSelectionHydrationGenerationRef.current += 1;
            setProductionStoresPanelOpen(false);
            setProductionStoresPanelMinimized(false);
            setProductionMunicipalityDetail(null);
            setProductionStoreMarkersEnabled(false);
            setProductionMunicipalitySelectRequest(null);
            setProductionHoveredStoreKey(null);
            setSelectedStoreHighlightPoint(null);
            setOverlayMarkerSelection(null);
          }}
          minimized={productionStoresPanelMinimized}
          onMinimize={() => setProductionStoresPanelMinimized(true)}
          onRestore={() => setProductionStoresPanelMinimized(false)}
          scopeUf={productionHeatmapUf}
          onSelectMunicipality={focusProductionMunicipality}
          onHoverStore={(store) =>
            setProductionHoveredStoreKey(String(store?.chaveLoja ?? '').trim() || null)
          }
          onSelectStore={(store) => {
            if (!store) {
              storeSelectionHydrationGenerationRef.current += 1;
              setSelectedStoreHighlightPoint(null);
              setOverlayMarkerSelection(null);
              return;
            }
            const storeKey = String(store.chaveLoja ?? '').trim();
            const point =
              productionFocusStorePoints.find(
                (candidate) => String(candidate.chaveLoja ?? '').trim() === storeKey
              ) ?? null;
            if (point) {
              selectStorePointRef.current(point);
            } else {
              storeSelectionHydrationGenerationRef.current += 1;
              setSelectedStoreHighlightPoint(null);
              setOverlayMarkerSelection(null);
            }
          }}
          selectedStoreKey={
            String(selectedStoreHighlightPoint?.chaveLoja ?? '').trim() || null
          }
          onMunicipalityDetailChange={(detail) => {
            storeSelectionHydrationGenerationRef.current += 1;
            setProductionMunicipalityDetail(detail);
            if (detail) setProductionStoreMarkersEnabled(true);
            setProductionHoveredStoreKey(null);
            setSelectedStoreHighlightPoint(null);
            setOverlayMarkerSelection(null);
          }}
          municipalitySelectRequest={productionMunicipalitySelectRequest}
          municipalityListRequest={productionMunicipalitiesRequest}
        />
      ) : null}
      {hasStatePanel && !plannerMode && !productionHeatmapActive && (
        <ExpressoStatePanel
          regionName={selectedStateLabel}
          cityFocus={selectedCityLabel}
          metrics={expressoMetrics}
          metricsAvailable={sqlExpressoMetrics !== null}
          municipalityCount={municipalityCount}
          managerCount={regionManagerCount}
          managersLoading={regionManagersLoading}
          managersError={regionManagersError}
          populationEnabled={populationEnabled && municipalityMeshVisible}
          onPopulationToggle={() => {
            setPopulationScope(populationEnabled && municipalityMeshVisible ? null : populationContextKey);
            setMunicipalityMeshVisible(true);
          }}
          population={regionPopulation}
          onClose={clearSelectedState}
          onBackToState={selectedStateFeature ? () => selectStateFeatureRef.current?.(selectedStateFeature) : undefined}
          onOpenProductivitySheet={() => {
            if (!selectedStateUf || !selectedStateLabel || !selectedStateFeature || !onProductionHeatmapRequest) return;
            productionHeatmapTerritoryOriginRef.current = {
              state: selectedStateFeature,
              municipality: selectedMunicipalityFeature,
              meshVisible: municipalityMeshVisible,
            };
            setPopulationScope(null);
            onProductionHeatmapRequest({
              uf: selectedStateUf, label: selectedStateLabel,
              municipalityCode: selectedMunicipalityIbge == null ? undefined : String(selectedMunicipalityIbge),
              municipalityName: selectedCityLabel ?? undefined,
            });
          }}
          minimized={statePanelMinimized}
          onMinimize={() => setStatePanelMinimized(true)}
          onRestore={() => setStatePanelMinimized(false)}
        />
      )}
      {/* Fluxo legado de bottom sheet substituído pelo painel Mapa de produção.
      {(() => {
        const productivityDockInset = rightSidePanelExpanded ? 'left-0 right-[min(96vw,480px)]' : 'left-0 right-0';
        const showChoroplethLegend =
          municipalityChoroplethEnabled && choroplethLegend != null && selectedBottomProduct != null;

        const legendBody =
          showChoroplethLegend && choroplethLegend ? (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Produção no mês</p>
              <div
                className="mt-1.5 h-2.5 w-full rounded-full"
                style={{
                  background: 'linear-gradient(to right, #e0f2fe, #0c4a6e)',
                }}
              />
              <div className="mt-1 flex justify-between gap-2 text-[10px] tabular-nums text-slate-600">
                <span>
                  {choroplethLegend.min.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                    maximumFractionDigits: 0,
                  })}
                </span>
                <span>
                  {choroplethLegend.max.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                    maximumFractionDigits: 0,
                  })}
                </span>
              </div>
              <p className="mt-1 text-[9px] text-slate-400">Cinza: sem dado para o município</p>
            </>
          ) : null;

        if (productivitySheetOpen) {
          return (
            <div
              className={`pointer-events-none absolute bottom-0 z-30 flex flex-col-reverse gap-2 pb-[env(safe-area-inset-bottom,0px)] ${productivityDockInset}`}
            >
              { comentário interno removido }
              <div className="pointer-events-auto min-w-0 w-full">
                <ExpressoBottomSheet
                  dock
                  open={productivitySheetOpen}
                  products={productsForBottomSheet}
                  selectedProduct={selectedBottomProduct}
                  rows={municipalityProductivityRows}
                  scope={productivityScope}
                  showMunicipalityScope={Boolean(selectedStateFeature)}
                  onScopeChange={(scope) => {
                    if (scope === 'municipio' && !selectedStateFeature) return;
                    setProductivityScope(scope);
                  }}
                  rightInsetClass={rightSidePanelExpanded ? 'right-[min(96vw,480px)]' : 'right-0'}
                  onClose={() => {
                    setProductivitySheetOpen(false);
                    setSelectedBottomProduct(null);
                    setMunicipalityChoroplethEnabled(false);
                    setChoroplethLegend(null);
                  }}
                  onBackToCards={() => {
                    setSelectedBottomProduct(null);
                    setMunicipalityChoroplethEnabled(false);
                    setChoroplethLegend(null);
                  }}
                  onSelectProduct={setSelectedBottomProduct}
                  choroplethEnabled={municipalityChoroplethEnabled}
                  onChoroplethEnabledChange={setMunicipalityChoroplethEnabled}
                  canUseChoropleth
                  choroplethModeLabel={choroplethModeLabel ?? undefined}
                />
              </div>
              {legendBody ? (
                <div className="pointer-events-none mx-4 max-w-[220px] self-start rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md">
                  {legendBody}
                </div>
              ) : null}
            </div>
          );
        }

        return legendBody ? (
          <div className="pointer-events-none absolute bottom-4 left-4 z-20 max-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md">
            {legendBody}
          </div>
        ) : null;
      })()}
      */}
    </div>
  );
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default MapComponent;
