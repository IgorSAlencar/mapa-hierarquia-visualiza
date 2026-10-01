export type TeamNowStatus = 'seat' | 'visit' | 'travel' | 'unavailable';
export interface TeamNowOwner {
  id: string;
  funcional: string;
  nome: string;
  chaveSupervisao: number;
  descricaoSupervisao: string;
  chaveGerenciaArea: number;
  descricaoGerenciaArea: string;
  chaveCoordenacao: number;
  descricaoCoordenacao: string;
}
export interface TeamNowVisit {
  id: string | null;
  routeId: string;
  stopId: number;
  name: string;
  startsAtLocal: string;
  endsAtLocal: string;
  position: [number, number] | null;
}
export interface TeamNowItem {
  id: string;
  owner: TeamNowOwner;
  seat: { name: string; position: [number, number] | null };
  position: [number, number] | null;
  status: TeamNowStatus;
  reason: string | null;
  currentVisit: TeamNowVisit | null;
  nextVisit: TeamNowVisit | null;
  routeId: string | null;
}
export interface TeamNowResponse {
  generatedAt: string;
  date: string;
  timeZone: string;
  counts: Record<TeamNowStatus, number>;
  items: TeamNowItem[];
}
export interface TeamNowMapView {
  items: TeamNowItem[];
  generatedAt: string | null;
  stale: boolean;
}
export const TEAM_NOW_LABELS: Record<TeamNowStatus, string> = {
  seat: 'Na sede — previsto', visit: 'Em visita — previsto',
  travel: 'Deslocamento previsto', unavailable: 'Posição indisponível',
};
export const TEAM_NOW_COLORS: Record<TeamNowStatus, string> = {
  seat: '#2563eb', visit: '#059669', travel: '#d97706', unavailable: '#64748b',
};

/** Exact co-location stays selectable even after map clustering stops at high zoom. */
export function teamNowGeoJson(items: TeamNowItem[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const groups = new Map<string, TeamNowItem[]>();
  for (const item of items) {
    if (!item.position) continue;
    const key = item.position.join(',');
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return {
    type: 'FeatureCollection', features: [...groups.values()].map((group) => {
      const initials = group[0].owner.nome.trim().split(/\s+/).filter(Boolean);
      return { type: 'Feature', geometry: { type: 'Point', coordinates: group[0].position! }, properties: {
        ids: JSON.stringify(group.map(({ id }) => id)), count: group.length,
        label: group.length > 1 ? String(group.length) : `${initials[0]?.[0] ?? ''}${initials.length > 1 ? initials.at(-1)?.[0] ?? '' : ''}`,
        color: TEAM_NOW_COLORS[group[0].status],
      } };
    }),
  };
}
