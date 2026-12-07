import test from "node:test";
import assert from "node:assert/strict";
import { filterInssSearchOptions } from "./inssSearch.ts";
import type { InssAgencyPoint } from "./inssApi";

const point = (
  code: string,
  municipality: string,
  uf: string,
): InssAgencyPoint => ({
  id: `inss:${code}`,
  kind: "inss",
  code,
  name: `AGÊNCIA DA PREVIDÊNCIA SOCIAL ${municipality}`,
  municipality,
  uf,
  municipalityPrevidCode: "6011",
  municipalityIbgeCode: null,
  lngLat: [-55.791141, -20.476816],
  address: "RUA 7 DE SETEMBRO, 940",
  openingHours: null,
  lastCheckedAt: "2026-12-07T00:00:00Z",
  currentCheckOk: true,
  sourceUrl: "https://meu.inss.gov.br/",
  operatingStatus: "unconfirmed",
});
const points = [
  point("06001010", "AQUIDAUANA", "MS"),
  point("21023080", "DOIS CÓRREGOS", "SP"),
];

test("finds INSS by name, city and accent-insensitive INSS prefix", () => {
  assert.equal(
    filterInssSearchOptions(points, "inss dois corregos")[0]?.point.code,
    "21023080",
  );
  assert.equal(
    filterInssSearchOptions(points, "áquidauana")[0]?.point.code,
    "06001010",
  );
  assert.equal(
    filterInssSearchOptions(points, "inss MS")[0]?.point.code,
    "06001010",
  );
  assert.equal(filterInssSearchOptions(points, "inss dois MS").length, 0);
});
test("preserves official codes and prioritizes exact codes", () => {
  const result = filterInssSearchOptions(
    [point("16001010", "OUTRA UNIDADE", "SP"), ...points],
    "6001010",
  );
  assert.equal(result[0]?.point.code, "06001010");
  assert.equal(result[0]?.kind, "inss");
  assert.match(result[0]?.detail ?? "", /^06001010 · AQUIDAUANA\/MS$/);
  assert.equal(result[0]?.label, "AQUIDAUANA");
});
test("ignores short queries and bounds generic INSS results without mutating the catalog", () => {
  assert.deepEqual(filterInssSearchOptions(points, "a"), []);
  assert.equal(filterInssSearchOptions(points, "inss", 1).length, 1);
  assert.deepEqual(
    points.map((p) => p.code),
    ["06001010", "21023080"],
  );
});
