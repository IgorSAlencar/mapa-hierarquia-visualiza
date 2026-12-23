import test from "node:test";
import assert from "node:assert/strict";
import { absenceSegments, filterTeamMembers, vacationSegments } from "./teamManagementModel.ts";
import type { TeamEvent, TeamMember } from "./teamManagementApi.ts";
const event = (
  id: string,
  status: TeamEvent["status"],
  start: string,
  end: string | null = null,
  revision = 1,
): TeamEvent => ({
  id,
  status,
  start,
  end,
  revision,
  employeeId: 1,
  assignmentId: "assignment",
  returnDate: null,
  notes: "",
  recordedAt: "2026-01-01T12:00:00Z",
  authorName: "Gestor",
  authorId: 2,
  cancelledAt: null,
  cancelledBy: null,
  cancellationReason: null,
});
test("calendar uses effective periods across leave types, returns and leap days", () => {
  const events = [
    event("a","licenca","2023-12-20"),
    event("b","ferias","2024-02-29","2024-03-14"),
    { ...event("c","ativo","2024-03-02"), cancelledAt:"2024-03-01" },
    event("d","afastado","2024-03-05"),
    event("e","ativo","2024-03-10"),
  ];
  assert.deepEqual(absenceSegments(events, 2024).map(e => [e.status,e.start,e.end]), [
    ["licenca","2024-01-01","2024-02-28"],
    ["ferias","2024-02-29","2024-03-04"],
    ["afastado","2024-03-05","2024-03-09"],
  ]);
  assert.deepEqual(vacationSegments(events, 2024).map(e => e.eventId), ["b"]);
});
test("vacation calendar clips across years and stops at early return", () => {
  const segments = vacationSegments(
    [
      event("vacation", "ferias", "2025-12-20", "2026-01-20"),
      event("return", "ativo", "2026-01-10"),
    ],
    2026,
  );
  assert.deepEqual(
    segments.map((s) => [s.start, s.end]),
    [["2026-01-01", "2026-01-09"]],
  );
});
test("cancelled and corrected situations do not produce stale calendar blocks", () => {
  const cancelled = {
    ...event("cancelled", "ferias", "2026-02-01", "2026-02-20"),
    cancelledAt: "2026-01-02T12:00:00Z",
  };
  const segments = vacationSegments(
    [
      cancelled,
      event("old", "ferias", "2026-03-01", "2026-03-20", 2),
      event("correction", "licenca", "2026-03-01", null, 3),
      event("valid", "ferias", "2026-04-01", "2026-04-15"),
    ],
    2026,
  );
  assert.deepEqual(
    segments.map((s) => s.eventId),
    ["valid"],
  );
});
test("indefinite vacation remains explicitly open and a later status bounds it", () => {
  assert.equal(
    vacationSegments(
      [
        event("open", "ferias", "2026-12-20"),
        event("back", "ativo", "2027-01-10"),
      ],
      2026,
    )[0].indefinite,
    false,
  );
  assert.equal(
    vacationSegments([event("open", "ferias", "2026-12-20")], 2026)[0]
      .indefinite,
    true,
  );
  const segments = vacationSegments(
    [
      event("open", "ferias", "2026-12-20"),
      event("back", "ativo", "2027-01-10"),
    ],
    2027,
  );
  assert.deepEqual(
    segments.map((s) => [s.start, s.end, s.indefinite]),
    [["2027-01-01", "2027-01-09", false]],
  );
  assert.equal(
    vacationSegments(
      [event("future", "ferias", "2027-01-01", "2027-01-20")],
      2026,
    ).length,
    0,
  );
});
test("scope, former employees, accent-insensitive search and superior search match export filters", () => {
  const member = {
    id: "1",
    employeeId: 1,
    name: "André",
    areaKey: 11,
    coordinationKey: 21,
    regionKey: 31,
    label: "Jardins",
    areaLabel: "São Paulo",
    coordinationLabel: "Capital",
    level: 3,
    endedAt: null,
    situation: { status: "ativo" },
    scheduled: [],
    superiors: [
      { name: "Patrícia", region: "Capital", level: 4, employeeId: 2 },
    ],
  } as TeamMember;
  const filters = {
    view: "overview" as const,
    scope: { area: 11 },
    status: "all",
    level: "all",
    search: "patricia",
  };
  assert.equal(filterTeamMembers([member], filters).length, 1);
  assert.equal(
    filterTeamMembers([member], { ...filters, scope: { area: 12 } }).length,
    0,
  );
  assert.equal(
    filterTeamMembers([{ ...member, endedAt: "2026-01-01" }], filters).length,
    0,
  );
  assert.equal(
    filterTeamMembers([member], { ...filters, view: "absences" }).length,
    0,
  );
});
