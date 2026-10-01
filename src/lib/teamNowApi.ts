import { apiFetch } from './apiClient';
import type { TeamNowResponse } from './teamNow';

export async function fetchTeamNow(signal?: AbortSignal): Promise<TeamNowResponse> {
  const response = await apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/roteiros/equipe-agora`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Não foi possível atualizar a posição prevista da equipe.');
  return response.json();
}
