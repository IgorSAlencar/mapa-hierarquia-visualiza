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

export function formatTeamNowUpdatedAt(generatedAt: string, timeZone = 'America/Sao_Paulo'): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone,
  }).format(new Date(generatedAt));
}

/** One existing-style GC marker per manager, even when positions coincide. */
export function teamNowGeoJson(items: TeamNowItem[], markerColors: ReadonlyMap<string, string> = new Map()): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection', features: items.filter((item) => item.position).map((item) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: item.position! }, properties: {
        id: item.id, name: item.owner.nome, status: item.status,
        color: markerColors.get(item.id) ?? '#7c3aed',
      },
    })),
  };
}
