// Public institutional data only. No authentication, database or application imports.
export const CATALOG_URL =
  "https://dadosabertos.inss.gov.br/api/3/action/package_search?q=perfil%20unidades&rows=10";
export const LOCATOR_BASE =
  "https://vip-pmeuinss-api.inss.gov.br/apis/localizadorApsServices/";
const ALLOWED_HOSTS = new Set([
  "dadosabertos.inss.gov.br",
  "vip-pmeuinss-api.inss.gov.br",
  "armazenamento-dadosabertos.s3.sa-east-1.amazonaws.com",
]);
const MONTHS = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const UFS = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
    " ",
  ),
);
const normalizeText = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function workbookCatalog(workbook) {
  const sheet = workbook.worksheets.find((s) =>
    s.getRow(1).values.includes("IdUnidadeOrganica"),
  );
  if (!sheet || sheet.rowCount > 10000)
    throw new Error("Estrutura/tamanho do catálogo oficial inválido.");
  const headers = sheet.getRow(1).values;
  const column = (name) => {
    const index = headers.indexOf(name);
    if (index < 1) throw new Error(`Coluna oficial ausente: ${name}`);
    return index;
  };
  const fields = Object.fromEntries(
    [
      "IdUnidadeOrganica",
      "NmUnidadeOrganica",
      "SgUF",
      "IdMunicipioPrev",
      "TeEndereco",
    ].map((name) => [name, column(name)]),
  );
  const units = [],
    seen = new Set();
  for (let n = 2; n <= sheet.rowCount; n++) {
    const row = sheet.getRow(n);
    if (row.values.every((v) => v == null)) continue;
    const get = (key) => String(row.getCell(fields[key]).value ?? "").trim();
    const code = officialCode(get("IdUnidadeOrganica"));
    const name = get("NmUnidadeOrganica"),
      uf = get("SgUF"),
      municipalityCode = get("IdMunicipioPrev"),
      address = get("TeEndereco");
    if (
      seen.has(code) ||
      !name ||
      name.length > 300 ||
      address.length > 600 ||
      !UFS.has(uf) ||
      !/^\d{1,7}$/.test(municipalityCode) ||
      Number(municipalityCode) === 0
    )
      throw new Error(`Unidade de catálogo inválida/duplicada: ${code}`);
    seen.add(code);
    units.push({ code, name, uf, municipalityCode, address });
  }
  if (new Set(units.map((u) => u.uf)).size !== 27 || units.length < 1000)
    throw new Error("Catálogo nacional incompleto.");
  return units;
}

export function officialCode(value, length = 8) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text) || text.length > length || Number(text) === 0)
    throw new Error("Código oficial inválido.");
  return text.padStart(length, "0");
}

export function latestWorkbook(catalog) {
  if (catalog?.success !== true || !Array.isArray(catalog.result?.results))
    throw new Error("Catálogo INSS inválido.");
  const candidates = catalog.result.results
    .flatMap((dataset) =>
      (dataset.resources ?? []).map((resource) => {
        const name = normalizeText(resource.name);
        const year = name.match(/\b(20\d{2})\b/)?.[1];
        const month = MONTHS.findIndex((m) => name.includes(m));
        return {
          dataset,
          resource,
          period:
            year && month >= 0
              ? `${year}-${String(month + 1).padStart(2, "0")}`
              : null,
        };
      }),
    )
    .filter(
      (item) =>
        item.period &&
        /perfil.*unidades/.test(normalizeText(item.dataset.title)),
    );
  candidates.sort((a, b) => b.period.localeCompare(a.period));
  if (!candidates.length)
    throw new Error(
      "Nenhum arquivo mensal XLSX reconhecido; revisar o catálogo.",
    );
  if (candidates[0].resource.format?.toUpperCase() !== "XLSX")
    throw new Error(
      "O recurso mensal mais recente mudou de formato; revisar o coletor antes de atualizar.",
    );
  return candidates[0];
}

export function workbookMunicipalities(workbook, requestedUfs) {
  const sheet = workbook.worksheets.find((s) =>
    s.getRow(1).values.includes("IdUnidadeOrganica"),
  );
  if (!sheet) throw new Error("Estrutura da planilha oficial mudou.");
  const headers = sheet.getRow(1).values;
  const column = (name) => {
    const index = headers.indexOf(name);
    if (index < 1) throw new Error(`Coluna oficial ausente: ${name}`);
    return index;
  };
  const ufCol = column("SgUF");
  const municipalityCol = column("IdMunicipioPrev");
  const agencyCol = column("IdUnidadeOrganica");
  const result = new Map();
  const codes = new Set();
  for (let n = 2; n <= sheet.rowCount; n++) {
    const row = sheet.getRow(n);
    if (row.values.every((value) => value == null)) continue;
    const code = officialCode(row.getCell(agencyCol).value);
    if (codes.has(code))
      throw new Error(`Código de unidade duplicado no catálogo: ${code}`);
    codes.add(code);
    const uf = String(row.getCell(ufCol).value ?? "").trim();
    if (requestedUfs.includes(uf) && !result.has(uf)) {
      const municipalityCode = String(
        row.getCell(municipalityCol).value ?? "",
      ).trim();
      if (!/^\d{1,7}$/.test(municipalityCode) || Number(municipalityCode) === 0)
        throw new Error("Município previdenciário inválido.");
      result.set(uf, { uf, municipalityCode, catalogAgencyCode: code });
    }
  }
  if (requestedUfs.some((uf) => !result.has(uf)))
    throw new Error("UF solicitada não encontrada no catálogo.");
  return {
    catalogRows: codes.size,
    schema: headers.slice(1),
    samples: requestedUfs.map((uf) => result.get(uf)),
  };
}

function coordinate(value, min, max) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^-?\d+(?:[.,]\d+)?$/.test(value.trim()))
    return null;
  const number = Number(String(value).trim().replace(",", "."));
  return Number.isFinite(number) && number >= min && number <= max
    ? number
    : null;
}

export function normalizeMunicipality(payload, expected) {
  if (payload?.uf !== expected.uf || !Array.isArray(payload.listaAps))
    throw new Error("Resposta municipal incompatível; revisão necessária.");
  const agencies = [];
  const rejected = [];
  const seen = new Set();
  let outsideMunicipality = 0;
  for (const raw of payload.listaAps) {
    // The official UI also filters by codigoMunicipio: a search may include nearby cities.
    if (String(raw.codigoMunicipio) !== expected.municipalityCode) {
      outsideMunicipality++;
      continue;
    }
    const code = officialCode(raw.codigo);
    if (seen.has(code))
      throw new Error(`Unidade duplicada na consulta: ${code}`);
    seen.add(code);
    const latitude = coordinate(raw.latitude, -34, 6);
    const longitude = coordinate(raw.longitude, -74, -28);
    const name = typeof raw.nome === "string" ? raw.nome.trim() : "";
    if (latitude === null || longitude === null || !name) {
      rejected.push({
        code,
        reason: "Nome ausente ou coordenadas inválidas para o Brasil.",
      });
      continue;
    }
    agencies.push({
      sourceId: `inss:${code}`,
      code,
      name,
      uf: expected.uf,
      municipalityCode: expected.municipalityCode,
      municipalityCodeSystem: "INSS/previdenciário (não IBGE)",
      municipality: payload.municipio ?? null,
      address: raw.enderecoAps ?? null,
      latitude,
      longitude,
      openingHours: raw.horarioAtendimento ?? null,
      listedInPublicLocator: true,
      operatingStatus: "unconfirmed",
    });
  }
  return { agencies, rejected, outsideMunicipality };
}

export function toGeoJson(agencies) {
  return {
    type: "FeatureCollection",
    features: agencies.map(({ latitude, longitude, ...properties }) => ({
      type: "Feature",
      id: properties.sourceId,
      geometry: { type: "Point", coordinates: [longitude, latitude] },
      properties,
    })),
  };
}

export async function publicRead(
  url,
  { maxBytes = 2_000_000, fetchImpl = fetch } = {},
) {
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" ||
    parsed.port ||
    parsed.username ||
    parsed.password ||
    !ALLOWED_HOSTS.has(parsed.hostname)
  )
    throw new Error("Destino fora da lista de fontes oficiais permitidas.");
  const response = await fetchImpl(url, {
    method: "GET",
    redirect: "error",
    credentials: "omit",
    headers: {
      Accept:
        "application/json, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok)
    throw new Error(
      `Fonte oficial retornou HTTP ${response.status}. Teste interrompido, sem repetição automática.`,
    );
  if (Number(response.headers.get("content-length")) > maxBytes)
    throw new Error("Resposta oficial excedeu o limite de tamanho.");
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes)
        throw new Error("Resposta oficial excedeu o limite de tamanho.");
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}
