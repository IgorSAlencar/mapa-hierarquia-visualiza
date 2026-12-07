import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  officialCode,
  latestWorkbook,
  workbookCatalog,
  normalizeMunicipality,
  publicRead,
  toGeoJson,
} from "./source.mjs";

const expected = { uf: "MS", municipalityCode: "6011" };
const raw = {
  codigo: "06001010",
  nome: "AGÊNCIA AQUIDAUANA",
  codigoMunicipio: "6011",
  latitude: "-20.476816",
  longitude: "-55.791141",
};
const payload = (rows) => ({
  uf: "MS",
  municipio: "AQUIDAUANA",
  listaAps: rows,
});

test("preserves INSS leading zeros and rejects unusable identifiers", () => {
  assert.equal(officialCode(6001010), "06001010");
  for (const value of [null, "", 0, -1, "6e7", "06001010x", "123456789"])
    assert.throws(() => officialCode(value));
});
test("selects reference month rather than resource order or upload date", () => {
  const choice = latestWorkbook({
    success: true,
    result: {
      results: [
        {
          title: "Perfil das Unidades",
          resources: [
            { name: "Perfil das Unidades Novembro 2026", format: "XLSX" },
            { name: "Perfil das Unidades Dezembro 2025", format: "XLSX" },
            { name: "Perfil das Unidades Março 2026", format: "XLSX" },
          ],
        },
      ],
    },
  });
  assert.equal(choice.period, "2026-11");
  assert.throws(() => latestWorkbook({ success: false }));
});
test("keeps presence distinct from operating status and emits longitude first", () => {
  const { agencies } = normalizeMunicipality(payload([raw]), expected);
  assert.equal(agencies[0].sourceId, "inss:06001010");
  assert.equal(agencies[0].operatingStatus, "unconfirmed");
  assert.equal(agencies[0].listedInPublicLocator, true);
  assert.deepEqual(
    toGeoJson(agencies).features[0].geometry.coordinates,
    [-55.791141, -20.476816],
  );
});
test("quarantines missing, swapped, zero and malformed coordinates", () => {
  for (const changes of [
    { latitude: "" },
    { longitude: null },
    { longitude: 0 },
    { latitude: raw.longitude, longitude: raw.latitude },
    { latitude: false },
    { latitude: "-20.2xyz" },
  ]) {
    const result = normalizeMunicipality(
      payload([{ ...raw, ...changes }]),
      expected,
    );
    assert.equal(result.agencies.length, 0);
    assert.equal(result.rejected.length, 1);
  }
});
test("rejects schema changes and duplicates; excludes neighboring municipalities", () => {
  assert.throws(() => normalizeMunicipality({}, expected));
  assert.throws(() => normalizeMunicipality(payload([raw, raw]), expected));
  assert.equal(
    normalizeMunicipality(
      payload([{ ...raw, codigoMunicipio: "6026" }]),
      expected,
    ).outsideMunicipality,
    1,
  );
  assert.deepEqual(normalizeMunicipality(payload([]), expected).agencies, []);
});
test("prevents arbitrary destinations before any network access", async () => {
  for (const url of [
    "http://dadosabertos.inss.gov.br/",
    "https://example.com/",
    "https://dadosabertos.inss.gov.br:444/",
  ]) {
    await assert.rejects(
      publicRead(url, {
        fetchImpl: () => {
          throw new Error("Should never fetch");
        },
      }),
      /fontes oficiais/,
    );
  }
});
test("stops at access blocks or rate limits, without retries", async () => {
  for (const status of [401, 403, 429, 500]) {
    let calls = 0;
    await assert.rejects(
      publicRead("https://dadosabertos.inss.gov.br/", {
        fetchImpl: async () => {
          calls++;
          return new Response("", { status });
        },
      }),
      new RegExp(`HTTP ${status}`),
    );
    assert.equal(calls, 1);
  }
});
test("caps streamed responses and only uses unauthenticated GET", async () => {
  await assert.rejects(
    publicRead("https://dadosabertos.inss.gov.br/", {
      maxBytes: 3,
      fetchImpl: async (url, options) => {
        assert.equal(options.method, "GET");
        assert.equal(options.credentials, "omit");
        assert.equal(options.redirect, "error");
        return new Response("1234");
      },
    }),
    /limite de tamanho/,
  );
});

test("refuses to silently use an older workbook when the latest format changes", () => {
  assert.throws(
    () =>
      latestWorkbook({
        success: true,
        result: {
          results: [
            {
              title: "Perfil das Unidades",
              resources: [
                { name: "Perfil das Unidades Novembro 2026", format: "XLSX" },
                { name: "Perfil das Unidades Dezembro 2026", format: "CSV" },
              ],
            },
          ],
        },
      }),
    /mudou de formato/,
  );
});

test("requires a national catalog and preserves typed agency identifiers", () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("unidadeorganica");
  sheet.addRow([
    "IdUnidadeOrganica",
    "NmUnidadeOrganica",
    "SgUF",
    "IdMunicipioPrev",
    "TeEndereco",
  ]);
  const ufs =
    "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
      " ",
    );
  for (let i = 0; i < 1000; i++)
    sheet.addRow([
      3001010 + i,
      `AGÊNCIA ${i}`,
      ufs[i % 27],
      3000 + i,
      "ENDEREÇO",
    ]);
  const units = workbookCatalog(workbook);
  assert.equal(units.length, 1000);
  assert.equal(units[0].code, "03001010");
  sheet.getRow(1001).getCell(1).value = 3001010;
  assert.throws(() => workbookCatalog(workbook), /duplicada/);
  sheet.getRow(1001).getCell(1).value = 3002009;
  sheet.getRow(2).getCell(3).value = "ZZ";
  assert.throws(() => workbookCatalog(workbook), /inválida/);
  const partial = new ExcelJS.Workbook();
  partial.addWorksheet("empty");
  assert.throws(() => workbookCatalog(partial), /catálogo/);
});
