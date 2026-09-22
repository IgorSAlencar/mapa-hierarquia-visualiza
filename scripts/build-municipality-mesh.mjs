import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio';
const inputIndex = process.argv.indexOf('--input');
let mesh;
if (inputIndex >= 0) mesh = JSON.parse(await readFile(process.argv[inputIndex + 1], 'utf8'));
else {
  const response = await fetch(source, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`Falha ao carregar malha IBGE (${response.status}).`);
  mesh = await response.json();
}
if (mesh.type !== 'FeatureCollection' || mesh.features?.length < 5500) throw new Error('Malha nacional incompleta.');
const codes = new Set();
for (const feature of mesh.features) {
  const code = String(feature.properties?.codarea ?? feature.properties?.id ?? '');
  if (!/^\d{7}$/.test(code) || codes.has(code) || !['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) {
    throw new Error(`Município inválido ou duplicado: ${code}`);
  }
  codes.add(code);
  feature.properties = { codarea: code };
}
mesh.features.sort((a, b) => a.properties.codarea.localeCompare(b.properties.codarea));
mesh.metadata = { source, generatedAt: new Date().toISOString(), quality: 'minima' };
await writeFile(new URL('../server/data/municipios-ibge.geojson', import.meta.url), JSON.stringify(mesh) + '\n');
console.log(`Malha IBGE salva: ${codes.size} municípios.`);
