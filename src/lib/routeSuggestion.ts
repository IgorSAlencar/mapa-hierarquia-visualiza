export type SuggestionCoordinates = [number, number];

export interface RouteSuggestionCandidate {
  id: string;
  name: string;
  coordinates: SuggestionCoordinates;
  dataComplete: boolean;
  band: 'alta' | 'media' | 'baixa';
  commercialScore: number;
  hasCielo: boolean;
  reactivateCielo: boolean;
  reactivateCredito: boolean;
  reactivateNegocio: boolean;
  creditWithCielo: boolean;
}

export interface SuggestionDrivingRoute {
  durationSeconds: number;
}

export interface RouteSuggestionInput {
  candidates: RouteSuggestionCandidate[];
  origin: SuggestionCoordinates | null;
  destination: SuggestionCoordinates | null;
  territoryRadiusKm: number | null;
  priority: string;
  intention: string;
  startTime: string;
  endTime?: string;
  maxDetourMinutes?: number;
  /** O planejamento da equipe pode sugerir visitas sem teto de agenda ou desvio. */
  constraints?: 'schedule-and-detour' | 'none';
}

export interface RouteSuggestionResult {
  status: 'ready' | 'empty' | 'unavailable' | 'invalid-time' | 'unsupported-priority' | 'cancelled';
  ids: string[];
  reasons: Record<string, string>;
  travelMinutes: number;
  detourMinutes: number;
  agendaMinutes: number;
  message: string;
}

export const SUGGESTED_VISIT_MINUTES = 40;
export const SUGGESTION_MARGIN_MINUTES = 20;
const MAX_CANDIDATES = 32;
const MAX_REQUESTS = 24;
const MAX_VISITS = 12;

export function suggestionTimeMinutes(value: string): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function distance(a: SuggestionCoordinates, b: SuggestionCoordinates): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(Math.max(0, 1 - value)));
}

function validCoordinates(value: SuggestionCoordinates): boolean {
  return value.length === 2 && value.every(Number.isFinite) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
}

function valueFor(candidate: RouteSuggestionCandidate, input: RouteSuggestionInput): number {
  let value = candidate.commercialScore;
  if (input.priority === 'converter_cielo') {
    if (candidate.hasCielo) return 0;
    value += candidate.reactivateCielo ? 50 : 35;
  }
  if (input.priority === 'deslocamento') value = 25 + value * 0.3;
  if (input.intention === 'pendencias') value += candidate.band === 'alta' ? 20 : candidate.band === 'media' ? 10 : 0;
  if (input.intention === 'prospectar' && !candidate.hasCielo) value += 15;
  if (input.intention === 'rotina' && (candidate.reactivateCielo || candidate.reactivateCredito || candidate.reactivateNegocio)) value += 12;
  // A visita precisa ter um motivo comercial; não preenche a agenda com lojas Ótimo.
  return value >= 12 ? value : 0;
}

function reasonFor(candidate: RouteSuggestionCandidate, input: RouteSuggestionInput): string {
  if (input.priority === 'deslocamento') return 'Pouco deslocamento entre visitas';
  if (candidate.reactivateCielo) return 'Reativar Cielo';
  if (input.priority === 'converter_cielo' || (input.intention === 'prospectar' && !candidate.hasCielo)) return 'Converter Cielo';
  if (candidate.creditWithCielo) return 'Crédito + Cielo';
  if (candidate.reactivateCredito) return 'Reativar Crédito';
  if (candidate.reactivateNegocio) return 'Reativar Negócio';
  return candidate.band === 'alta' ? 'Alerta com oportunidades no percurso' : 'Oportunidades próximas do percurso';
}

function result(status: RouteSuggestionResult['status'], message: string): RouteSuggestionResult {
  return { status, message, ids: [], reasons: {}, travelMinutes: 0, detourMinutes: 0, agendaMinutes: 0 };
}

/**
 * Heurística de inserção: valor comercial por minuto adicional de agenda.
 * Distâncias em linha reta servem somente para limitar as consultas; toda
 * seleção aplicada é validada por estrada, com destino, visitas e margem.
 */
export async function suggestRoute(
  input: RouteSuggestionInput,
  measure: (coordinates: SuggestionCoordinates[]) => Promise<SuggestionDrivingRoute | null>,
  isCurrent: () => boolean = () => true,
): Promise<RouteSuggestionResult> {
  const start = suggestionTimeMinutes(input.startTime);
  const limited = input.constraints !== 'none';
  const end = input.endTime === undefined ? null : suggestionTimeMinutes(input.endTime);
  if (start === null || (limited && (end === null || end <= start || !Number.isFinite(input.maxDetourMinutes) || input.maxDetourMinutes < 0))) {
    return result('invalid-time', 'Escolha um horário de término posterior à partida.');
  }
  if (!input.origin || !validCoordinates(input.origin) || (input.destination && !validCoordinates(input.destination))) {
    return result('unavailable', 'Defina uma origem e um destino válidos para sugerir visitas.');
  }
  if (input.priority === 'sem_visita') {
    return result('unsupported-priority', 'O histórico de visitas ainda não está disponível para sugerir lojas por esse critério. Use outra prioridade ou selecione as lojas.');
  }
  if (!isCurrent()) return result('cancelled', '');
  const origin = input.origin;
  const budget = limited ? end! - start : Number.POSITIVE_INFINITY;
  let requests = 0;
  const measureSafely = async (coordinates: SuggestionCoordinates[]) => {
    if (!isCurrent()) return null;
    requests += 1;
    try {
      const route = await measure(coordinates);
      return route && Number.isFinite(route.durationSeconds) && route.durationSeconds >= 0 ? route : null;
    } catch {
      return null;
    }
  };
  const baseline = input.destination ? await measureSafely([origin, input.destination]) : { durationSeconds: 0 };
  if (!isCurrent()) return result('cancelled', '');
  if (!baseline) return result('unavailable', 'Não foi possível validar o percurso por estrada. Tente novamente ou selecione suas lojas.');
  const baselineMinutes = Math.ceil(baseline.durationSeconds / 60);
  if (baselineMinutes + SUGGESTION_MARGIN_MINUTES + SUGGESTED_VISIT_MINUTES > budget) {
    return result('empty', 'O trajeto até o destino e a margem da agenda não deixam tempo para uma visita. Ajuste o horário limite.');
  }
  const unique = new Map<string, RouteSuggestionCandidate>();
  for (const candidate of input.candidates) {
    if (!candidate.dataComplete || !validCoordinates(candidate.coordinates) || !Number.isFinite(candidate.commercialScore)) continue;
    if (input.territoryRadiusKm !== null && distance(origin, candidate.coordinates) > input.territoryRadiusKm) continue;
    if (valueFor(candidate, input) <= 0) continue;
    unique.set(candidate.id, candidate);
  }
  let remaining = [...unique.values()].sort((a, b) => {
    const efficiency = (candidate: RouteSuggestionCandidate) => {
      const km = distance(origin, candidate.coordinates) + (input.destination ? distance(candidate.coordinates, input.destination) - distance(origin, input.destination) : 0);
      return valueFor(candidate, input) / (SUGGESTED_VISIT_MINUTES + Math.max(0, km) * 1.5);
    };
    return efficiency(b) - efficiency(a) || a.id.localeCompare(b.id);
  }).slice(0, MAX_CANDIDATES);
  const selected: RouteSuggestionCandidate[] = [];
  let travelMinutes = baselineMinutes;
  let verifiedCandidates = 0;
  while (remaining.length > 0 && selected.length < MAX_VISITS && requests < MAX_REQUESTS && isCurrent()) {
    const points = [origin, ...selected.map(candidate => candidate.coordinates), ...(input.destination ? [input.destination] : [])];
    const trials = remaining.map(candidate => {
      let insertion = selected.length;
      let addedKm = Number.POSITIVE_INFINITY;
      for (let index = 0; index <= selected.length; index += 1) {
        const from = points[index];
        const to = points[index + 1];
        const km = distance(from, candidate.coordinates) + (to ? distance(candidate.coordinates, to) - distance(from, to) : 0);
        if (km < addedKm) { insertion = index; addedKm = km; }
      }
      const minutes = Math.max(0, addedKm) * 1.5;
      const proximityWeight = input.intention === 'viagem' || input.priority === 'deslocamento' ? 2 : 1;
      return { candidate, insertion, efficiency: valueFor(candidate, input) / (SUGGESTED_VISIT_MINUTES + minutes * proximityWeight) };
    }).sort((a, b) => b.efficiency - a.efficiency || a.candidate.id.localeCompare(b.candidate.id))
      .slice(0, Math.min(4, MAX_REQUESTS - requests));
    const evaluated = await Promise.all(trials.map(async trial => {
      const stores = [...selected];
      stores.splice(trial.insertion, 0, trial.candidate);
      const route = await measureSafely([origin, ...stores.map(candidate => candidate.coordinates), ...(input.destination ? [input.destination] : [])]);
      if (!route) return { ...trial, feasible: false, minutes: 0, value: 0 };
      verifiedCandidates += 1;
      const minutes = Math.ceil(route.durationSeconds / 60);
      const agenda = minutes + stores.length * SUGGESTED_VISIT_MINUTES + SUGGESTION_MARGIN_MINUTES;
      const detour = Math.max(0, minutes - baselineMinutes);
      const feasible = !limited || (agenda <= budget && (!input.destination || detour <= input.maxDetourMinutes!));
      const proximityWeight = input.intention === 'viagem' || input.priority === 'deslocamento' ? 2 : 1;
      return { ...trial, feasible, minutes, value: valueFor(trial.candidate, input) / (SUGGESTED_VISIT_MINUTES + Math.max(0, minutes - travelMinutes) * proximityWeight) };
    }));
    if (!isCurrent()) return result('cancelled', '');
    const best = evaluated.filter(trial => trial.feasible).sort((a, b) => b.value - a.value || a.candidate.id.localeCompare(b.candidate.id))[0];
    if (best) {
      selected.splice(best.insertion, 0, best.candidate);
      travelMinutes = best.minutes;
      remaining = remaining.filter(candidate => candidate.id !== best.candidate.id);
    } else {
      const attempted = new Set(trials.map(trial => trial.candidate.id));
      remaining = remaining.filter(candidate => !attempted.has(candidate.id));
    }
  }
  if (!isCurrent()) return result('cancelled', '');
  if (selected.length === 0) {
    if (unique.size > 0 && verifiedCandidates === 0) return result('unavailable', 'Não foi possível validar os trajetos das lojas. Tente novamente ou faça sua seleção.');
    return result('empty', unique.size === 0 ? 'Nenhuma loja com indicadores completos e oportunidade adequada neste recorte.' : 'Nenhuma visita cabe no horário e no limite de desvio escolhidos.');
  }
  return {
    status: 'ready', ids: selected.map(candidate => candidate.id),
    reasons: Object.fromEntries(selected.map(candidate => [candidate.id, reasonFor(candidate, input)])),
    travelMinutes, detourMinutes: Math.max(0, travelMinutes - baselineMinutes),
    agendaMinutes: travelMinutes + selected.length * SUGGESTED_VISIT_MINUTES + SUGGESTION_MARGIN_MINUTES,
    message: limited ? 'Seleção validada por estrada, com tempo de visita e margem na agenda.' : 'Seleção validada por estrada, priorizando oportunidades comerciais.',
  };
}
