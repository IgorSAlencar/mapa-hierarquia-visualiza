// Audita arquivos locais sem consultar APIs nem guardar coordenadas no relatório.
import { readFile } from 'node:fs/promises';
import geojsonvt from 'geojson-vt';
import { BRAZIL_CUTOUT_SOURCE_OPTIONS, summarizeMapGeometry } from '../src/lib/mapGeometry.ts';
import { buildOutsideBrazilMaskFeature } from '../src/lib/brazilOutsideMask.ts';

const zooms = [0, 4, 6, 8];
function tileStats(data, tolerance, fallback = false) {
  // Mesma conversão de pixels do GeoJSONSource do GL JS (EXTENT / tileSize).
  const scale = 8192 / 512;
  const index = geojsonvt(data, { tolerance: tolerance * scale, maxZoom: fallback ? 0 : 18, extent: 8192, buffer: fallback ? 0 : 128 * scale });
  return zooms.map((z) => {
    const n = 2 ** z;
    const tileY = (lat) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    const x0 = Math.max(0, Math.floor((-75 + 180) / 360 * n));
    const x1 = Math.min(n - 1, Math.floor((-34 + 180) / 360 * n));
    const y0 = Math.max(0, tileY(6));
    const y1 = Math.min(n - 1, tileY(-35));
    let maxPolygonVertices = 0;
    let maxRingVertices = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const tile = fallback ? index.getTile(0, 0, 0) : index.getTile(z, x, y);
      for (const feature of tile?.features ?? []) {
        if (feature.type !== 3) continue;
        maxPolygonVertices = Math.max(maxPolygonVertices, feature.geometry.reduce((sum, ring) => sum + ring.length, 0));
        for (const ring of feature.geometry) maxRingVertices = Math.max(maxRingVertices, ring.length);
      }
    }
    return { zoom: z, maxPolygonVertices, maxRingVertices };
  });
}

const report = [];
for (const [detail, file] of [
  ['overview', 'brasil-limite-ibge-overview.geojson'],
  ['integral', 'brasil-limite-ibge.geojson'],
  ['fallback', 'brasil-limite-ibge-fallback.geojson'],
]) {
  const data = JSON.parse(await readFile(new URL(`../public/geo/${file}`, import.meta.url), 'utf8'));
  for (const [source, geometry] of [['boundary', data], ['outside-mask', buildOutsideBrazilMaskFeature(data.features[0])]]) {
    const tolerance = detail === 'fallback' ? 0 : BRAZIL_CUTOUT_SOURCE_OPTIONS.tolerance;
    report.push({
      detail, source, file, input: summarizeMapGeometry(geometry),
      before: tileStats(geometry, 0, detail === 'fallback'), after: tileStats(geometry, tolerance, detail === 'fallback'),
    });
  }
}
console.log(JSON.stringify({
  note: 'Coordenadas de entrada/tiles; o renderer pode gerar vértices adicionais. Avisos do basemap precisam ser isolados no navegador.',
  tolerance: BRAZIL_CUTOUT_SOURCE_OPTIONS.tolerance,
  sources: report,
}, null, 2));
