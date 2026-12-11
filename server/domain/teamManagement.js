import { ApiError } from "./apiError.js";

export const TEAM_STATUS = ["ativo", "ferias", "afastado", "licenca"];
export const TEAM_RANK = { supervisor: 3, coordenador: 4, gerente_area: 5 };
export function teamDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= "1900-01-01" &&
    value <= "9998-12-31" &&
    Number.isFinite(Date.parse(`${value}T12:00:00Z`)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function parseSituation(body) {
  if (!body || !TEAM_STATUS.includes(body.status))
    throw new ApiError("Selecione uma situação válida.");
  const start = body.start;
  let end = body.end || null;
  const returnDate = body.returnDate || null;
  if (body.indefinite != null && typeof body.indefinite !== "boolean")
    throw new ApiError("Informe uma opção válida para período indeterminado.");
  const indefinite = body.indefinite === true;
  if (body.businessDays != null)
    throw new ApiError("Informe a duração das férias em dias corridos.");
  const calendarDays = body.calendarDays;
  if (calendarDays != null && (
    body.status !== "ferias" || indefinite ||
    !Number.isInteger(calendarDays) || calendarDays < 1 || calendarDays > 365
  ))
    throw new ApiError("Informe de 1 a 365 dias corridos para férias com período definido.");
  if (indefinite && (body.status === "ativo" || end || returnDate))
    throw new ApiError(
      "O período indeterminado exige uma ausência sem data de fim ou retorno.",
    );
  if (
    !validDate(start) ||
    (end && !validDate(end)) ||
    (returnDate && !validDate(returnDate))
  )
    throw new ApiError("Informe datas válidas.");
  if (calendarDays != null) {
    const lastDay = new Date(`${start}T12:00:00Z`);
    lastDay.setUTCDate(lastDay.getUTCDate() + calendarDays - 1);
    end = lastDay.toISOString().slice(0, 10);
    if (!validDate(end)) throw new ApiError("Informe datas válidas.");
  }
  if (end && end < start)
    throw new ApiError("O fim deve ser igual ou posterior ao início.");
  if (returnDate && (!end || returnDate <= end))
    throw new ApiError("O retorno deve ser posterior ao fim do período.");
  if (body.status === "ferias" && !indefinite && !end)
    throw new ApiError("Informe o início e o fim das férias.");
  if (body.status === "ativo" && (end || returnDate))
    throw new ApiError("A situação ativo não recebe fim ou retorno.");
  if (body.notes != null && typeof body.notes !== "string")
    throw new ApiError("Observação inválida.");
  const notes = String(body.notes ?? "").trim();
  if (notes.length > 1000)
    throw new ApiError("A observação deve ter até 1.000 caracteres.");
  return { status: body.status, start, end, returnDate, notes,
    ...(calendarDays != null ? { calendarDays } : {}),
  };
}
export function mayManage(user, assignment) {
  const rank = TEAM_RANK[user?.role];
  const isSelf = Number(user?.funcional) === assignment.employeeId;
  return Boolean(
    user?.isAdmin ||
      (!assignment.endedAt &&
        (isSelf ? rank === assignment.level : rank > assignment.level)),
  );
}
// Most recent effective date wins; a later recording corrects the same date.
// An expired episode resolves to active rather than resurrecting an older absence.
export function effectiveSituation(events, date) {
  const applicable = events
    .filter((e) => !e.cancelledAt && e.start <= date)
    .sort(
      (a, b) =>
        b.start.localeCompare(a.start) ||
        (b.revision ?? 0) - (a.revision ?? 0) ||
        b.recordedAt.localeCompare(a.recordedAt),
    );
  const event = applicable[0];
  return event && (!event.end || event.end >= date)
    ? { ...event, registered: true }
    : {
        status: "ativo",
        registered: Boolean(event),
        start: null,
        end: null,
        returnDate: null,
        notes: "",
      };
}
