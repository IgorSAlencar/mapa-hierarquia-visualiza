// Isolated, read-only pilot. Does not load .env, SQL Server, user sessions or application code.
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import ExcelJS from 'exceljs';
import { CATALOG_URL, LOCATOR_BASE, latestWorkbook, workbookMunicipalities, normalizeMunicipality, publicRead, toGeoJson } from './lib/inssPublicSource.mjs';

const args = process.argv.slice(2);
if (args.some(arg => !/^--ufs=[A-Z]{2}(,[A-Z]{2}){0,4}$/.test(arg)) || args.length > 1) throw new Error('Uso: node scripts/test-inss-public-source.mjs [--ufs=MS,SP,AM,PE,RS] (máximo 5 UFs)');
const ufs = (args[0]?.slice(6) ?? 'MS,SP,AM').split(',');
if (new Set(ufs).size !== ufs.length) throw new Error('Não repita UFs.');
const output = path.resolve('tmp', `inss-public-pilot-${new Date().toISOString().replace(/[^0-9]/g, '')}.local`);
await mkdir(output, { recursive: true });
const report = {
  mode: 'read-only-pilot', startedAt: new Date().toISOString(), complete: false,
  controls: { maxRequests: 7, intervalMs: 1500, timeoutMs: 15000, retries: 0, databaseWrites: 0, scheduled: false },
  requests: [], samples: [],
  limitations: [
    'O localizador não confirma ativa/inativa; presença significa apenas unidade listada na consulta pública.',
    'Ausência ou falha de consulta nunca autoriza exclusão ou inativação.',
    'Amostra de um município por UF; não é uma extração nacional.',
    'Serviço usado pelo site, sem contrato de API pública estável validado neste teste.',
    'Código INSS deve ter namespace próprio; não vincular diretamente ao COD_AG bancário.',
  ],
};
const agencies = [];
async function read(url, maxBytes) {
  if (report.requests.length >= report.controls.maxRequests) throw new Error('Limite de requisições atingido.');
  if (report.requests.length) await delay(report.controls.intervalMs);
  const entry = { url, startedAt: new Date().toISOString() };
  report.requests.push(entry);
  const buffer = await publicRead(url, { maxBytes });
  entry.bytes = buffer.length;
  entry.sha256 = createHash('sha256').update(buffer).digest('hex');
  return buffer;
}
try {
  const catalog = JSON.parse((await read(CATALOG_URL)).toString('utf8'));
  const selected = latestWorkbook(catalog);
  report.source = { catalogUrl: CATALOG_URL, dataset: selected.dataset.name, catalogModified: selected.dataset.metadata_modified,
    resourceName: selected.resource.name, period: selected.period, resourceUrl: selected.resource.url };
  const workbookBytes = await read(selected.resource.url, 5_000_000);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(workbookBytes);
  const sample = workbookMunicipalities(workbook, ufs);
  report.catalog = { rows: sample.catalogRows, columns: sample.schema, hasCoordinates: sample.schema.some(s => /latitude|longitude/i.test(s)),
    hasExplicitOperatingStatus: sample.schema.some(s => /situacao|status|ativ[ao]/i.test(s)) };
  for (const municipality of sample.samples) {
    const url = `${LOCATOR_BASE}buscaMunicipio/${municipality.municipalityCode}`;
    const payload = JSON.parse((await read(url)).toString('utf8'));
    const normalized = normalizeMunicipality(payload, municipality);
    agencies.push(...normalized.agencies);
    report.samples.push({ ...municipality, municipality: payload.municipio, url,
      responseFields: [...new Set(payload.listaAps.flatMap(row => Object.keys(row)))].sort(),
      returned: payload.listaAps.length, accepted: normalized.agencies.length, rejected: normalized.rejected,
      outsideMunicipality: normalized.outsideMunicipality,
      catalogAgencyFound: normalized.agencies.some(a => a.code === municipality.catalogAgencyCode) });
  }
  report.complete = true;
} catch (error) {
  report.error = error.message;
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  report.summary = { municipalities: report.samples.length, agenciesWithValidCoordinates: agencies.length,
    rejected: report.samples.reduce((n, s) => n + s.rejected.length, 0),
    confirmedActive: 0, operatingStatus: 'unconfirmed', requests: report.requests.length };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  await writeFile(path.join(output, 'agencies.json'), JSON.stringify(agencies, null, 2), { flag: 'wx' });
  await writeFile(path.join(output, 'agencies.geojson'), JSON.stringify(toGeoJson(agencies), null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ output, complete: report.complete, ...report.summary, error: report.error }, null, 2));
}
