import test from "node:test";
import assert from "node:assert/strict";
import {
  effectiveSituation,
  mayManage,
  parseSituation,
  teamDate,
  validDate,
} from "./teamManagement.js";
const event = (
  status,
  start,
  end = null,
  recordedAt = "2026-01-01T00:00:00Z",
) => ({ status, start, end, recordedAt });
test("validates calendar dates, ordering and vacation return", () => {
  assert.equal(validDate("2026-02-30"), false);
  assert.equal(validDate("2028-02-29"), true);
  assert.equal(validDate("25/11/2026"), false);
  for (const body of [
    null,
    { status: "unknown" },
    { status: "ativo", start: "2026-02-30" },
    { status: "ferias", start: "2026-11-01" },
    {
      status: "ferias",
      start: "2026-11-20",
      end: "2026-11-10",
      returnDate: "2026-11-21",
    },
    {
      status: "ferias",
      start: "2026-11-01",
      end: "2026-11-10",
      returnDate: "2026-11-10",
    },
    { status: "ativo", start: "2026-11-01", end: "2026-11-20" },
    { status: "afastado", start: "2026-11-01", notes: "a".repeat(1001) },
    { status: "licenca", start: "2026-11-01", returnDate: "2026-11-02" },
  ])
    assert.throws(() => parseSituation(body));
  assert.equal(
    parseSituation({ status: "licenca", start: "2026-11-01", notes: " teste " })
      .notes,
    "teste",
  );
  assert.equal(
    parseSituation({
      status: "ferias",
      start: "2026-11-01",
      end: "2026-11-10",
      returnDate: "2026-11-11",
    }).status,
    "ferias",
  );
});
test("vacation duration accepts whole calendar days only for finite vacation", () => {
  const value = parseSituation({ status: "ferias", start: "2026-12-24", calendarDays: 5 });
  assert.equal(value.calendarDays, 5);
  assert.equal(value.end, "2026-12-28");
  for (const calendarDays of [0, -1, 1.5, "5", 366, NaN, Infinity]) {
    assert.throws(() => parseSituation({ status: "ferias", start: "2026-12-24", calendarDays }));
  }
  for (const status of ["ativo", "licenca", "afastado"]) {
    assert.throws(() => parseSituation({ status, start: "2026-12-24", calendarDays: 5 }));
  }
  assert.throws(() => parseSituation({ status: "ferias", start: "2026-12-24", calendarDays: 5, indefinite: true }));
});
test("vacation counts the start, weekends, holidays and date boundaries", () => {
  for (const [start, calendarDays, end] of [
    ["2026-12-24", 1, "2026-12-24"],
    ["2026-12-24", 5, "2026-12-28"],
    ["2026-11-28", 1, "2026-11-28"],
    ["2026-11-27", 15, "2026-12-11"],
    ["2026-12-24", 15, "2027-01-07"],
    ["2028-02-28", 3, "2028-03-01"],
    ["2026-01-01", 365, "2026-12-31"],
  ]) {
    assert.equal(parseSituation({ status: "ferias", start, calendarDays }).end, end);
  }
  assert.equal(parseSituation({
    status: "ferias", start: "2026-11-27", calendarDays: 5, end: "2030-01-01",
  }).end, "2026-12-01");
  assert.throws(() => parseSituation({ status: "ferias", start: "2026-02-30", calendarDays: 5 }));
  assert.throws(() => parseSituation({ status: "ferias", start: "9998-12-31", calendarDays: 2 }));
});
test("business-day vacation requests are rejected even when an end is provided", () => {
  for (const extra of [{}, { end: "2026-12-28" }, { calendarDays: 5 }]) {
    assert.throws(() => parseSituation({
      status: "ferias", start: "2026-12-24", businessDays: 5, ...extra,
    }), /dias corridos/);
  }
});
test("finite vacation accepts start/end and leaves business-day return calculation to the repository", () => {
  const value = parseSituation({
    status: "ferias",
    start: "2026-11-25",
    end: "2026-11-27",
  });
  assert.equal(value.end, "2026-11-27");
  assert.equal(value.returnDate, null);
  assert.throws(() =>
    parseSituation({
      status: "ferias",
      start: "2026-11-25",
      returnDate: "2026-11-30",
    }),
  );
});
test("future scheduling preserves today, boundaries are inclusive and return is automatic", () => {
  const events = [
    event("afastado", "2026-10-01", "2026-10-30"),
    event("ferias", "2026-11-10", "2026-11-20"),
  ];
  assert.equal(effectiveSituation(events, "2026-11-09").status, "ativo");
  assert.equal(effectiveSituation(events, "2026-11-10").status, "ferias");
  assert.equal(effectiveSituation(events, "2026-11-20").status, "ferias");
  assert.equal(effectiveSituation(events, "2026-11-21").status, "ativo");
  assert.equal(effectiveSituation([], "2026-11-01").registered, false);
});
test("corrections, early return and cancellation preserve deterministic status", () => {
  const events = [
    event("afastado", "2026-10-01"),
    event("ferias", "2026-11-10", "2026-11-20"),
  ];
  assert.equal(
    effectiveSituation(events, "2026-11-21").status,
    "ativo",
    "does not resurrect indefinite old absence",
  );
  events.push(event("ativo", "2026-11-15"));
  assert.equal(effectiveSituation(events, "2026-11-16").status, "ativo");
  const corrections = [
    event("ferias", "2026-11-01", null, "2026-10-01T00:00:00Z"),
    event("licenca", "2026-11-01", null, "2026-10-02T00:00:00Z"),
  ];
  assert.equal(effectiveSituation(corrections, "2026-11-10").status, "licenca");
  corrections[1].cancelledAt = "2026-10-03T00:00:00Z";
  assert.equal(effectiveSituation(corrections, "2026-11-10").status, "ferias");
});
test("commercial ranks cannot edit other peers or superiors", () => {
  const employee = { level: 3, employeeId: 50, endedAt: null };
  assert.equal(
    mayManage({ role: "coordenador", funcional: "10" }, employee),
    true,
  );
  assert.equal(
    mayManage({ role: "supervisor", funcional: "10" }, employee),
    false,
  );
  assert.equal(
    mayManage({ role: "gerente_area", funcional: "50" }, employee),
    false,
  );
  assert.equal(
    mayManage(
      { role: "coordenador", funcional: "10" },
      { ...employee, level: 4 },
    ),
    false,
  );
  assert.equal(
    mayManage(
      { role: "gerente_area", funcional: "10" },
      { ...employee, endedAt: "2026-01-01" },
    ),
    false,
  );
  assert.equal(mayManage({ isAdmin: true }, employee), true);
});
test("each commercial rank can manage their own current assignment at the same level", () => {
  for (const [role, level] of [["supervisor", 3], ["coordenador", 4], ["gerente_area", 5]]) {
    const user = { role, funcional: "50" };
    const own = { level, employeeId: 50, endedAt: null };
    assert.equal(mayManage(user, own), true);
    assert.equal(mayManage(user, { ...own, employeeId: 51 }), false);
    assert.equal(mayManage(user, { ...own, level: level + 1 }), false);
    assert.equal(mayManage(user, { ...own, endedAt: "2026-01-01" }), false);
  }
  assert.equal(mayManage({ role: "unknown", funcional: "50" }, { level: 3, employeeId: 50 }), false);
});
test("reference day follows Brasília across midnight UTC", () => {
  assert.equal(teamDate(new Date("2026-11-25T01:00:00Z")), "2026-11-24");
});
test("employee revision breaks timestamp ties for same-day corrections", () => {
  const first = { ...event("ferias", "2026-11-01"), revision: 1 };
  const second = { ...event("licenca", "2026-11-01"), revision: 2 };
  assert.equal(
    effectiveSituation([first, second], "2026-11-01").status,
    "licenca",
  );
});
test("indefinite absences require only a valid start and reject contradictory dates", () => {
  for (const status of ["ferias", "afastado", "licenca"]) {
    const parsed = parseSituation({
      status,
      start: "2026-11-01",
      indefinite: true,
    });
    assert.equal(parsed.end, null);
    assert.equal(parsed.returnDate, null);
    assert.equal(
      effectiveSituation(
        [{ ...parsed, recordedAt: "2026-11-01T12:00:00Z" }],
        "2030-01-01",
      ).status,
      status,
    );
    assert.throws(() => parseSituation({ status, indefinite: true }));
    assert.throws(() =>
      parseSituation({
        status,
        start: "2026-11-01",
        indefinite: true,
        end: "2026-11-20",
      }),
    );
    assert.throws(() =>
      parseSituation({
        status,
        start: "2026-11-01",
        indefinite: true,
        returnDate: "2026-11-21",
      }),
    );
  }
  assert.throws(() =>
    parseSituation({
      status: "ferias",
      start: "2026-11-01",
      indefinite: "true",
    }),
  );
  assert.throws(() =>
    parseSituation({ status: "ativo", start: "2026-11-01", indefinite: true }),
  );
});
