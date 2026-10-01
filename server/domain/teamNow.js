export const TEAM_NOW_TIME_ZONE = 'America/Sao_Paulo';
const DAY = 86_400_000;
const MINUTE = 60_000;
const ignoredStatuses = new Set(['CANCELADA', 'NAO_REALIZADA', 'REAGENDADA', 'cancelada', 'nao_realizada', 'reagendada']);

function apiError(message, status) {
  return Object.assign(new Error(message), { status });
}

export function assertTeamNowAccess(user) {
  if (!user) throw apiError('Autenticação necessária.', 401);
  if (!['admin', 'gerente_area', 'coordenador'].includes(user.role)) {
    throw apiError('Acompanhamento disponível apenas para gestores.', 403);
  }
}

export function teamNowFilters(query = {}) {
  const filters = {};
  for (const name of ['chaveGerenciaArea', 'chaveCoordenacao', 'chaveSupervisao']) {
    if (query[name] == null || query[name] === '') continue;
    if (!/^\d+$/.test(String(query[name])) || !Number.isSafeInteger(Number(query[name])) || Number(query[name]) <= 0 || Array.isArray(query[name])) {
      throw apiError('Filtro de equipe inválido.', 400);
    }
    filters[name] = Number(query[name]);
  }
  return filters;
}

export function filterTeamNowOwners(owners, filters) {
  for (const [key, value] of Object.entries(filters)) {
    if (!owners.some((owner) => owner[key] === value)) throw apiError('Filtro fora do escopo autorizado.', 403);
  }
  return owners.filter((owner) => Object.entries(filters).every(([key, value]) => owner[key] === value));
}

export function teamNowClock(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TEAM_NOW_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, civilTime: Date.parse(`${date}T${parts.hour}:${parts.minute}:${parts.second}Z`) };
}

export function coordinate(lng, lat) {
  if (lng == null || lat == null || lng === '' || lat === '') return null;
  const point = [Number(lng), Number(lat)];
  return point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90
    && !(point[0] === 0 && point[1] === 0) ? point : null;
}

export function scheduleStart(date, time) {
  const day = Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`);
  const match = String(time ?? '').trim().match(/^(?:\+(\d+)d\s+)?([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (!Number.isFinite(day) || !match) return null;
  return day + Number(match[1] ?? 0) * DAY + (Number(match[2]) * 60 + Number(match[3])) * MINUTE + Number(match[4] ?? 0) * 1000;
}

function visitDto(visit) {
  return {
    id: visit.id ?? null, routeId: visit.routeId, stopId: visit.stopId, name: visit.name,
    startsAtLocal: new Date(visit.start).toISOString().slice(0, 19),
    endsAtLocal: new Date(visit.end).toISOString().slice(0, 19),
    position: coordinate(visit.lng, visit.lat),
  };
}

/** Civil timestamps deliberately compare agenda wall times in the declared business zone. */
export function predictTeamMember(owner, visits, now = new Date()) {
  const { date, civilTime } = teamNowClock(now);
  const dayStart = Date.parse(`${date}T00:00:00Z`);
  const base = {
    id: owner.id, owner, seat: { name: owner.seatName, position: owner.seatPosition },
    position: null, status: 'unavailable', reason: null, currentVisit: null, nextVisit: null, routeId: null,
  };
  const agenda = [];
  for (const visit of visits) {
    if (visit.active === false || ignoredStatuses.has(visit.status)) continue;
    const start = scheduleStart(visit.date, visit.time);
    const duration = visit.minutesPerVisit == null ? 40 : Number(visit.minutesPerVisit);
    if (start == null || !Number.isFinite(duration) || duration <= 0 || duration > 1440) {
      if (visit.date === date) return { ...base, reason: 'Horário ou duração da agenda indisponível.' };
      continue;
    }
    const end = start + duration * MINUTE;
    if (start >= dayStart + DAY || end <= dayStart) continue;
    agenda.push({ ...visit, start, end });
  }
  agenda.sort((a, b) => a.start - b.start || a.stopId - b.stopId);
  if (agenda.some((visit, index) => index > 0 && visit.start < agenda[index - 1].end)) {
    return { ...base, reason: 'Agenda com horários sobrepostos.' };
  }
  const current = agenda.find((visit) => visit.start <= civilTime && civilTime < visit.end);
  const next = agenda.find((visit) => visit.start > civilTime);
  const previous = agenda.filter((visit) => visit.end <= civilTime).at(-1);
  base.nextVisit = next ? visitDto(next) : null;
  base.currentVisit = current ? visitDto(current) : null;
  base.routeId = current?.routeId ?? next?.routeId ?? previous?.routeId ?? null;
  if (current || (previous && next)) {
    const place = current ?? previous;
    const position = coordinate(place.lng, place.lat);
    return { ...base, position, status: position ? (current ? 'visit' : 'travel') : 'unavailable',
      reason: position ? null : 'Coordenadas da visita indisponíveis.' };
  }
  return { ...base, position: owner.seatPosition, status: owner.seatPosition ? 'seat' : 'unavailable',
    reason: owner.seatPosition ? (previous ? 'Retorno previsto à sede.' : null) : 'Sede sem coordenadas válidas ou com cadastro conflitante.' };
}

export function buildTeamNow(owners, visits, now = new Date()) {
  const grouped = new Map();
  for (const visit of visits) {
    const key = visit.ownerId;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(visit);
  }
  const items = owners.map((owner) => predictTeamMember(owner, grouped.get(owner.id) ?? [], now));
  const counts = { seat: 0, visit: 0, travel: 0, unavailable: 0 };
  for (const item of items) counts[item.status] += 1;
  return { generatedAt: now.toISOString(), date: teamNowClock(now).date, timeZone: TEAM_NOW_TIME_ZONE, counts, items };
}
