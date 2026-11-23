import { apiFetch } from '@/lib/apiClient';
import type { AuthUser } from '@/lib/authApi';
import type { CommercialStructureItem } from '@/lib/commercialStructureApi';

export interface TerritoryItem {
  chaveSupervisao: number;
  nome: string;
  gerenteComercial: string;
  color: string;
  municipalityCount: number;
  storeCount: number;
  agencyCount: number;
  unmappedStoreCount: number;
  municipalityCodes: string[];
}
export interface TerritoryData {
  period: number;
  available: boolean;
  generatedAt: string;
  summary: { managerCount: number; municipalityCount: number; storeCount: number; agencyCount: number; unmappedStoreCount: number };
  missingGeometryCodes: string[];
  options: { gerencias: CommercialStructureItem[]; coordenacoes: CommercialStructureItem[] };
  items: TerritoryItem[];
  areas: GeoJSON.FeatureCollection;
  sharedMunicipalities: GeoJSON.FeatureCollection;
  storePoints: GeoJSON.FeatureCollection;
  agencyPoints: GeoJSON.FeatureCollection;
}
export interface TerritoryMapState { data: TerritoryData | null; selectedKeys: number[]; presentation?: 'performance'; filterKey?: string }
export interface TerritoryFocus { key: number; tick: number }
export interface SharedTerritory { municipalityCode: string; managerKeys: number[] }

export function canViewTerritories(user: AuthUser | null) {
  return Boolean(user?.isAdmin || user?.role === 'gerente_area' || user?.role === 'coordenador');
}

export function territoryCalendarKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(now);
}

export async function fetchTerritories({ ga, coord, refresh, signal }: { ga: string; coord: string; refresh?: boolean; signal?: AbortSignal }): Promise<TerritoryData> {
  const query = new URLSearchParams();
  if (ga) query.set('chaveGerenciaArea', ga);
  if (coord) query.set('chaveCoordenacao', coord);
  if (refresh) query.set('refresh', '1');
  const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/map/territorios-atuacao?${query}`, { signal, cache: 'no-store' });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? 'Não foi possível carregar os territórios.');
  }
  return response.json();
}
