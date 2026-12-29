import type { VisitRoute } from '@/data/visitRoutes';
import type { SqlMapPoint } from '@/lib/mapDataApi';
import type { TravelMode, fetchTravelRoute } from '@/lib/mapboxDirections';

export type DistanceAnalysisMapPointKind = 'loja' | 'agencia';

export interface DistanceAnalysisMapPoint {
  id: string;
  kind: DistanceAnalysisMapPointKind;
  label: string;
  description: string;
  lngLat: [number, number];
}

export interface DistanceAnalysisMapSelection {
  tick: number;
  point: DistanceAnalysisMapPoint;
}

export type EndpointKind = 'endereco' | 'loja' | 'agencia';

export interface DistanceEndpoint {
  id: string;
  kind: EndpointKind;
  label: string;
  description: string;
  lngLat: [number, number];
}

function pointLabel(point: SqlMapPoint): string {
  if (point.kind === 'agencia') {
    return [String(point.codAg ?? '').trim(), point.nome].filter(Boolean).join(' - ');
  }
  return [String(point.chaveLoja ?? '').trim(), point.nome].filter(Boolean).join(' - ');
}

function pointDescription(point: SqlMapPoint): string {
  if (point.enderecoFormatado) return point.enderecoFormatado;
  const location = [point.municipio, point.uf].filter(Boolean).join('/');
  if (point.kind === 'loja' && point.codAg) {
    return [location, `Agência ${point.codAg}`].filter(Boolean).join(' · ');
  }
  return location || (point.kind === 'agencia' ? 'Agência localizada no mapa' : 'Loja localizada no mapa');
}

export function toEndpoint(point: SqlMapPoint, kind: DistanceAnalysisMapPointKind): DistanceAnalysisMapPoint {
  return {
    id: `${kind}-${point.id}`,
    kind,
    label: pointLabel(point),
    description: pointDescription(point),
    lngLat: point.lngLat,
  };
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes} min`;
  if (!remainder) return `${hours}h`;
  return `${hours}h ${remainder}min`;
}

export function formatDistance(meters: number): string {
  if (meters < 1_000) return `${Math.max(1, Math.round(meters))} m`;
  return `${(meters / 1_000).toLocaleString('pt-BR', {
    minimumFractionDigits: meters < 10_000 ? 1 : 0,
    maximumFractionDigits: 1,
  })} km`;
}

function routeCacheKey(
  origin: DistanceEndpoint,
  destination: DistanceEndpoint,
  mode: TravelMode
): string {
  const coordinates = [...origin.lngLat, ...destination.lngLat]
    .map((value) => value.toFixed(5))
    .join('-');
  return `analise-distancia-${mode}-${coordinates}`;
}

export async function calculateDistanceRoute(
  origin: DistanceEndpoint,
  destination: DistanceEndpoint,
  mode: TravelMode,
  fetchRoute: typeof fetchTravelRoute
) {
  if (![origin, destination].every(({ lngLat: [lng, lat] }) =>
    Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90
  )) return { error: 'Coordenadas inválidas para o trajeto.' };

  if (Math.abs(origin.lngLat[0] - destination.lngLat[0]) < 0.000001 &&
      Math.abs(origin.lngLat[1] - destination.lngLat[1]) < 0.000001) {
    return { error: 'O ponto de partida e o ponto de ida precisam ser diferentes.' };
  }
  const key = routeCacheKey(origin, destination, mode);
  const travelRoute = await fetchRoute(key, [origin.lngLat, destination.lngLat], mode);
  if (!travelRoute) {
    return { error: mode === 'walking'
      ? 'Não encontramos um trajeto a pé entre esses pontos. Tente ajustar a origem ou o destino.'
      : 'Não encontramos um trajeto dirigindo entre esses pontos. Tente ajustar a origem ou o destino.' };
  }
  const route: VisitRoute = {
    id: key,
    chaveSupervisao: 0,
    gerenteComercial: 'Análise de distância',
    nome: `${origin.label} → ${destination.label}`,
    data: 'Rota calculada agora',
    distanciaKm: Number((travelRoute.distanceMeters / 1_000).toFixed(1)),
    duracaoEstimada: formatDuration(travelRoute.durationSeconds),
    distanceMeters: Math.round(travelRoute.distanceMeters),
    durationBreakdown: {
      travelMinutes: Math.max(1, Math.round(travelRoute.durationSeconds / 60)),
      visitMinutes: 0,
      minutesPerVisit: 0,
      source: 'calculated',
    },
    routeGeometry: travelRoute.geometry,
    stops: [],
    origin: { nome: origin.label, lng: origin.lngLat[0], lat: origin.lngLat[1] },
    destination: {
      nome: destination.label,
      lng: destination.lngLat[0],
      lat: destination.lngLat[1],
    },
  };

  return { route, distanceMeters: travelRoute.distanceMeters, durationSeconds: travelRoute.durationSeconds };
}

// A agência do cadastro pode ficar longe da loja. Só o código determina o vínculo.
export function relationshipAgency(points: SqlMapPoint[], codAg: string | null | undefined) {
  const normalize = (value?: string | null) => String(value ?? '').trim().replace(/^0+/, '');
  const key = normalize(codAg);
  if (!key) return null;
  return points.find(point => point.kind === 'agencia' && normalize(point.codAg) === key) ?? null;
}
