import { apiFetch } from '@/lib/apiClient';
import type { AuthUser } from '@/lib/authApi';
import type { CommercialStructureItem } from '@/lib/commercialStructureApi';
import type { SqlMapPoint } from './mapDataApi';
import type { SimulationData } from './territorySimulation';

export interface TerritoryItem {
  chaveSupervisao: number;
  chaveCoordenacao?: number | null;
  chaveGerenciaArea?: number | null;
  nome: string;
  gerenteComercial: string;
  color: string;
  municipalityCount: number;
  storeCount: number;
  agencyCount: number;
  unmappedStoreCount: number;
  municipalityCodes: string[];
  storeRadius?: {
    averageKm: number | null;
    maximumKm: number | null;
    minimumKm: number | null;
    calculatedStoreCount: number;
    invalidSeat?: boolean;
    maximumStoreId?: string;
    checkMunicipality?: boolean;
  };
}
export interface TerritoryAreaGroup {
  name: string;
  color: string;
  managerKeys: number[];
}
export interface TerritoryData {
  areaGroups?: TerritoryAreaGroup[];
  coverageSummary?: { active: number; history: number; boundary: number; island: number };
  preview2027?: boolean;
  previewSeats?: SqlMapPoint[];
  period: number;
  available: boolean;
  generatedAt: string;
  summary: { managerCount: number; municipalityCount: number; storeCount: number; agencyCount: number; unmappedStoreCount: number };
  missingGeometryCodes: string[];
  options: { gerencias: CommercialStructureItem[]; coordenacoes: CommercialStructureItem[] };
  items: TerritoryItem[];
  areas: GeoJSON.FeatureCollection;
  municipalityLabels?: Record<string, string>;
  sharedMunicipalities: GeoJSON.FeatureCollection;
  storePoints: GeoJSON.FeatureCollection;
  agencyPoints: GeoJSON.FeatureCollection;
}
export type TerritorySimulationView = 'current' | 'proposed' | 'compare';
export interface TerritorySimulationComparison {
  mode: TerritorySimulationView;
  current: TerritoryData;
  proposed: TerritoryData;
  currentLinks: GeoJSON.FeatureCollection;
  proposedLinks: GeoJSON.FeatureCollection;
  changes: GeoJSON.FeatureCollection;
  showLinks: boolean;
  showAreas?: boolean;
  seatRoutes?: GeoJSON.FeatureCollection;
  indicatorLinks?: GeoJSON.FeatureCollection;
}
export interface TerritoryPointFilter { stores: string[]; agencies: string[] }
export const coverageColors = { active: '#007D70', history: '#D97706', neighbor: '#7450C1' };
export type CoverageMethod = keyof typeof coverageColors;
export type TerritoryMarkers = { agencies: boolean; stores?: boolean };
export type CoverageLayers = GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, {
  method: CoverageMethod; count: number; islands: number;
}>;
export interface TerritoryMapState {
  data: TerritoryData | null;
  coverageLayers?: CoverageLayers;
  selectedKeys: number[];
  hiddenAreaKey?: number;
  onHiddenAreaChange?: (key: number | undefined) => void;
  legend?: {
    groups: { key: number; name: string; color: string; managerKeys: number[] }[];
    activeKeys: number[];
    onChange: (keys: number[]) => void;
  };
  colorByManager?: ReadonlyMap<number, string>;
  pointFilter?: TerritoryPointFilter;
  markerVisibility?: { agencies: boolean; stores: boolean };
  pointControls?: {
    markers: TerritoryMarkers;
    setMarkers: (update: (current: TerritoryMarkers) => TerritoryMarkers) => void;
  };
  cameraKey?: string;
  showAllPoints?: boolean;
  presentation?: 'performance' | 'simulation';
  filterKey?: string;
  simulationLinks?: GeoJSON.FeatureCollection;
  simulationComparison?: TerritorySimulationComparison;
}
export interface TerritoryFocus { key: number; tick: number }
export interface SharedTerritory { municipalityCode: string; managerKeys: number[] }

export function canViewTerritories(user: AuthUser | null) {
  return Boolean(user?.isAdmin || user?.role === 'gerente_area' || user?.role === 'coordenador');
}

export async function fetchTerritorySimulation(ga: readonly string[], coord: readonly string[], signal?: AbortSignal): Promise<SimulationData> {
  const params = new URLSearchParams();
  if (ga.length) params.set('chaveGerenciaArea', ga.join(','));
  if (coord.length) params.set('chaveCoordenacao', coord.join(','));
  const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/map/territorios-atuacao/simulacao?${params}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? 'Não foi possível carregar a simulação.');
  return response.json();
}

export function territoryCalendarKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(now);
}

type TerritoryRequest = { ga: string | readonly string[]; coord: string | readonly string[]; preview2027?: boolean; refresh?: boolean; signal?: AbortSignal };
export function fetchTerritories(options: TerritoryRequest & { layerKeys: number[] }): Promise<CoverageLayers>;
export function fetchTerritories(options: TerritoryRequest): Promise<TerritoryData>;
export async function fetchTerritories({ ga, coord, preview2027, refresh, signal, layerKeys }: TerritoryRequest & { layerKeys?: number[] }) {
  const query = new URLSearchParams();
  if (layerKeys) query.set('camadas', layerKeys.join(','));
  if (preview2027) query.set('previa', '2027');
  const gaFilter = typeof ga === 'string' ? ga : ga.join(',');
  const coordFilter = typeof coord === 'string' ? coord : coord.join(',');
  if (gaFilter) query.set('chaveGerenciaArea', gaFilter);
  if (coordFilter) query.set('chaveCoordenacao', coordFilter);
  if (refresh) query.set('refresh', '1');
  const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/map/territorios-atuacao?${query}`, { signal, cache: 'no-store' });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? 'Não foi possível carregar os territórios.');
  }
  return response.json();
}
