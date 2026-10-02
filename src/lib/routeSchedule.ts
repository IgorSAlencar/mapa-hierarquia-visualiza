import type { VisitRoute } from '../data/visitRoutes';

const START_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function routeTimeToMinutes(value: string): number {
  const match = /^(?:\+(\d+)d )?((?:[01]\d|2[0-3])):([0-5]\d)$/.exec(value);
  if (!match) throw new Error('Horário do roteiro inválido.');
  return Number(match[1] ?? 0) * 1440 + Number(match[2]) * 60 + Number(match[3]);
}

export function formatRouteTime(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) throw new Error('Horário do roteiro inválido.');
  const minutes = Math.round(totalMinutes);
  const days = Math.floor(minutes / 1440);
  const clock = `${String(Math.floor((minutes % 1440) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return days > 0 ? `+${days}d ${clock}` : clock;
}

export function getRouteStartTime(route: VisitRoute): string {
  // Compatibilidade com rascunhos antigos sem um horário de saída explícito.
  return route.startTime ?? '08:00';
}

export function withRouteDeparture(route: VisitRoute, plannedDate: string, startTime: string): VisitRoute {
  const date = new Date(`${plannedDate}T12:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(plannedDate)
    || Number.isNaN(date.getTime())
    || `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` !== plannedDate) {
    throw new Error('Selecione uma data válida para a partida.');
  }
  if (!START_TIME_PATTERN.test(startTime)) throw new Error('Selecione um horário válido para a partida.');

  const difference = routeTimeToMinutes(startTime) - routeTimeToMinutes(getRouteStartTime(route));
  return {
    ...route,
    plannedDate,
    startTime,
    data: new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(date),
    stops: route.stops.map((stop) => ({
      ...stop,
      horario: formatRouteTime(routeTimeToMinutes(stop.horario) + difference),
    })),
  };
}
