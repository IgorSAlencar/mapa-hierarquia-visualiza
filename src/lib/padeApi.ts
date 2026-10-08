import { apiFetch } from '@/lib/apiClient';
import type { PadePerformance } from './padePerformance';
import type { PadeEntity, PadePortfolio, PadeTeamData, PadeHierarchyData } from './padeTeam';

export async function fetchPadePerformance(period?: string, signal?: AbortSignal): Promise<PadePerformance> {
  const params = new URLSearchParams();
  if (period) params.set('period', period);
  const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/pade/desempenho?${params}`, {
    cache: 'no-store', signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.detail ?? body.message ?? 'Não foi possível carregar o desempenho.');
  return body as PadePerformance;
}

async function readPade<T>(path: string, params: URLSearchParams, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/pade/${path}?${params}`, { cache: 'no-store', signal });
  const body = await response.json();
  if (!response.ok) throw new Error(body.detail ?? body.message ?? 'Não foi possível carregar os dados da equipe.');
  return body;
}
function entityParams(entity?: PadeEntity | null) {
  const params = new URLSearchParams();
  if (entity?.entityKey != null) {
    params.set('entityType', String(entity.entityType)); params.set('entityKey', String(entity.entityKey));
  }
  return params;
}
export function fetchPadeHierarchy(period?: string, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (period) params.set('period', period);
  return readPade<PadeHierarchyData>('hierarquia', params, signal);
}
export function fetchPadeTeam({ indicator, period, entity, level, signal }: {
  indicator: number; period?: string; entity?: PadeEntity | null; level: 'direct' | 'commercial'; signal?: AbortSignal;
}) {
  const params = entityParams(entity);
  params.set('indicator', String(indicator)); params.set('level', level);
  if (period) params.set('period', period);
  return readPade<PadeTeamData>('equipe', params, signal);
}
export function fetchPadePortfolio(entity?: PadeEntity | null, signal?: AbortSignal, production?: { indicator: number; period: string }) {
  const params = entityParams(entity);
  if (production) { params.set('indicator', String(production.indicator)); params.set('period', production.period); }
  return readPade<PadePortfolio>('carteira', params, signal);
}
