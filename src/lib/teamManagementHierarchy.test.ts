import test from "node:test";
import assert from "node:assert/strict";
import { buildPreviewHierarchy, buildTeamHierarchy, previewAssignments } from "./teamManagementHierarchy.ts";
import type { TeamMember, TeamPreview2027 } from "./teamManagementApi.ts";

const member = (id: string, level: TeamMember["level"], areaKey = 1, coordinationKey = 2): TeamMember => ({
  id, employeeId: Number(id), name: `Pessoa ${id}`, level, key: Number(id),
  label: `Região ${id}`, areaKey, coordinationKey: level === 5 ? 0 : coordinationKey,
  regionKey: level === 3 ? Number(id) : 0,
  areaLabel: `Gestão ${areaKey}`, coordinationLabel: `Equipe ${coordinationKey}`,
  startedAt: "2026-01-01", endedAt: null, version: 0, canManage: false,
  situation: { status: "ativo", registered: false }, scheduled: [],
});

test("a filtered regional manager keeps actual ancestors, without unrelated people or areas", () => {
  const items = [member("1", 5), member("2", 4), member("3", 3), member("4", 3), member("5", 5, 9)];
  const result = buildTeamHierarchy(items, [items[2]]);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].managers.map((m) => m.id), ["1"]);
  assert.deepEqual(result[0].coordinations[0].managers.map((m) => m.id), ["2"]);
  assert.deepEqual(result[0].coordinations[0].members.map((m) => m.id), ["3"]);
  assert.deepEqual(buildTeamHierarchy(items, []), []);
});

test("branches are scoped by area and preserve distinct assignments for the same person", () => {
  const items = [member("1", 3), { ...member("2", 3, 9), employeeId: 1 }];
  const result = buildTeamHierarchy(items, items);
  assert.equal(result.length, 2);
  assert.equal(result[0].coordinations[0].key, result[1].coordinations[0].key);
  assert.deepEqual(result.flatMap((a) => a.coordinations.flatMap((c) => c.members.map((m) => m.id))), ["1", "2"]);
  assert.equal(result[0].managers.length, 0, "missing ancestors are not fabricated");
});

test("ended assignments cannot become ancestors or results, and duplicate IDs appear once", () => {
  const current = member("3", 3);
  const items = [{ ...member("1", 5), endedAt: "2026-11-01" }, current, current];
  const result = buildTeamHierarchy(items, items);
  assert.equal(result[0].managers.length, 0);
  assert.equal(result[0].coordinations[0].members.length, 1);
  assert.equal(items.length, 3, "input is not modified");
});

test("a management-only match remains visible without pulling nonmatching reports", () => {
  const items = [member("1", 5), member("2", 4), member("3", 3)];
  assert.equal(buildTeamHierarchy(items, [items[0]])[0].coordinations.length, 0);
  const result = buildTeamHierarchy(items, [items[1]]);
  assert.equal(result[0].managers[0].id, "1");
  assert.equal(result[0].coordinations[0].members.length, 0);
});

test("preview journeys resolve active assignments without treating a simulated path as an employee ID", () => {
  const current = { ...member("51", 4), name: "Maria Silva" };
  const former = { ...member("52", 5), name: current.name, endedAt: "2026-11-01" };
  const people = [former, current];
  const owner = { name: "  MARIA  silva ", employeeId: null };
  assert.deepEqual(previewAssignments(people, owner), [current]);
  assert.deepEqual(previewAssignments(people, { ...owner, employeeId: 52 }), []);
  assert.deepEqual(previewAssignments(people, { name: null, employeeId: null }), []);
  assert.deepEqual(previewAssignments(people, { name: "Maria", employeeId: null }), []);
  const other = { ...member("53", 3), name: current.name };
  assert.deepEqual(previewAssignments([current, other], owner), [current, other]);
  assert.deepEqual(previewAssignments([current, other], { ...owner, employeeId: 53 }), [other]);
  assert.deepEqual(previewAssignments([current, other], owner, 53), [other]);
});

test("2027 skips unassigned agencies without hiding a valid assignment for the same code", () => {
  const level = (key: number | null) => ({ key, region: null, name: null, employeeId: null });
  const unassigned = (code: string, key: number | null) => ({
    code, agencies: 1, pas: 2, stores: 3,
    hierarchy: { area: level(key), coordination: level(key), commercial: level(key) },
  });
  const data: TeamPreview2027 = {
    period: 202611, snapshot: "2026-12-06", storesAvailable: true,
    items: [unassigned("1", null), unassigned("2", 0)],
  };
  assert.deepEqual(buildPreviewHierarchy(data), []);

  const assigned = { code: "1", agencies: 1, pas: 4, stores: 5,
    hierarchy: { area: level(51), coordination: level(41), commercial: level(31) } };
  const areas = buildPreviewHierarchy({ ...data, items: [...data.items, assigned] });
  assert.deepEqual(areas.map(area => area.key), [51]);
  assert.deepEqual(areas[0].managers[0].counts, { id: "51", agencies: 1, pas: 4, stores: 5 });
  assert.equal(areas[0].coordinations[0].members[0].id, "51-41-31");
});

test("2027 totals follow the agency at all three levels, including stores of closed agencies", () => {
  const agency = (code: string, area: number, commercial: number, agencies: number, pas: number, stores: number) => ({
    code, agencies, pas, stores, hierarchy: {
      area: { key: area, region: "Sênior " + area, name: "Ana", employeeId: null },
      coordination: { key: 11, region: "Líder", name: "João", employeeId: null },
      commercial: { key: commercial, region: "Comercial " + commercial, name: commercial === 31 ? "Ana Lima" : null, employeeId: null },
    },
  });
  const first = agency("1", 1, 31, 1, 2, 4);
  const data: TeamPreview2027 = { period: 202611, snapshot: "2026-12-06", storesAvailable: true,
    items: [first, first, agency("2", 1, 31, 0, 0, 2), agency("3", 1, 32, 1, 1, 8), agency("4", 2, 31, 1, 1, 5)] };
  const [a, b] = buildPreviewHierarchy(data);
  const leader = a.coordinations[0];
  assert.deepEqual(a.managers[0].counts, { id: "1", agencies: 2, pas: 3, stores: 14 });
  assert.deepEqual(leader.managers[0].counts, { id: "1-11", agencies: 2, pas: 3, stores: 14 });
  assert.deepEqual(leader.members[0].counts, { id: "1-11-31", agencies: 1, pas: 2, stores: 6 });
  assert.equal(leader.members[0].name, "Ana Lima");
  assert.equal(leader.members[0].label, "Comercial 31");
  assert.equal(leader.members[1].name, "Comercial 32");
  assert.equal(b.coordinations[0].members[0].counts.stores, 5);
  const missing = buildPreviewHierarchy({ ...data, storesAvailable: false, snapshot: null });
  assert.deepEqual(missing[0].managers[0].counts, { id: "1", agencies: null, pas: null, stores: null });
});
