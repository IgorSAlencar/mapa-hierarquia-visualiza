import type { TeamEvent, TeamMember } from "./teamManagementApi";

export type TeamView = "overview" | "organogram" | "absences" | "calendar" | "former";
export type TeamScope = {
  area?: number;
  coordination?: number;
  region?: number;
};
export interface TeamFilters {
  view: TeamView;
  scope: TeamScope;
  search: string;
  status: string;
  level: string;
}
const normalized = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export function filterTeamMembers(
  items: TeamMember[],
  filters: TeamFilters,
): TeamMember[] {
  const { view, scope, search, status, level } = filters;
  const term = normalized(search);
  return items.filter(
    (m) =>
      (view === "former" ? Boolean(m.endedAt) : !m.endedAt) &&
      (!scope.area || m.areaKey === scope.area) &&
      (!scope.coordination || m.coordinationKey === scope.coordination) &&
      (!scope.region || m.regionKey === scope.region) &&
      (status === "all" || m.situation.status === status) &&
      (level === "all" || String(m.level) === level) &&
      (view !== "absences" ||
        m.situation.status !== "ativo" ||
        m.scheduled.length > 0) &&
      normalized(
        `${m.name} ${m.employeeId} ${m.label} ${m.areaLabel} ${m.coordinationLabel} ${(m.superiors ?? []).map((s) => `${s.name} ${s.region}`).join(" ")}`,
      ).includes(term),
  );
}
export interface VacationSegment {
  employeeId: number;
  eventId: string;
  start: string;
  end: string;
  indefinite: boolean;
}
const dayBefore = (date: string) =>
  new Date(Date.parse(`${date}T12:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);
// Match the same effective-date/revision precedence as the operational status.
// Returns interrupt the original vacation; cancellations never become blocks.
export function vacationSegments(
  events: TeamEvent[],
  year: number,
): VacationSegment[] {
  return absenceSegments(events, year)
    .filter(entry => entry.status === "ferias")
    .map(({ employeeId, eventId, start, end, indefinite }) => ({ employeeId, eventId, start, end, indefinite }));
}
export interface AbsenceSegment extends VacationSegment {
  status: Exclude<TeamEvent["status"], "ativo">;
  actualStart: string;
  actualEnd: string | null;
}
export function absenceSegments(events: TeamEvent[], year: number): AbsenceSegment[] {
  if (!Number.isInteger(year) || year < 1900 || year > 9998)
    throw new Error("Informe um ano entre 1900 e 9998.");
  const first = `${year}-01-01`,
    last = `${year}-12-31`;
  const byEmployee = new Map<number, TeamEvent[]>();
  for (const event of events) {
    if (event.cancelledAt) continue;
    if (!byEmployee.has(event.employeeId)) byEmployee.set(event.employeeId, []);
    byEmployee.get(event.employeeId)!.push(event);
  }
  const segments: AbsenceSegment[] = [];
  for (const [employeeId, entries] of byEmployee) {
    entries.sort(
      (a, b) =>
        a.start.localeCompare(b.start) ||
        b.revision - a.revision ||
        b.recordedAt.localeCompare(a.recordedAt) ||
        b.id.localeCompare(a.id),
    );
    const effective = entries.filter(
      (e, i) => i === 0 || e.start !== entries[i - 1].start,
    );
    for (let i = 0; i < effective.length; i++) {
      const entry = effective[i];
      if (entry.status === "ativo") continue;
      const next = effective[i + 1];
      const actualEnd = next && (!entry.end || next.start <= entry.end) ? dayBefore(next.start) : entry.end;
      const end = actualEnd && actualEnd < last ? actualEnd : last;
      const start = entry.start < first ? first : entry.start;
      if (end >= start)
        segments.push({
          employeeId,
          eventId: entry.id,
          status: entry.status,
          actualStart: entry.start,
          actualEnd,
          start,
          end,
          indefinite: !entry.end && !next,
        });
    }
  }
  return segments.sort(
    (a, b) => a.start.localeCompare(b.start) || a.employeeId - b.employeeId,
  );
}
