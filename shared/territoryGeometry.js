import { topology } from 'topojson-server';
import { merge } from 'topojson-client';
import { union, xor } from 'polyclip-ts';
import polylabel from 'polylabel';

const topologies = new WeakMap();
const territoryTopologies = new WeakMap();

// These polygons have already been repaired and dissolved by supervision.
// Keep their internal rings intact when stitching the next hierarchy level.
export function mergeTerritories(areas, keys) {
  if (!territoryTopologies.has(areas)) {
    const shapes = Object.fromEntries(areas.features.map(f => [f.properties.chave_supervisao, f.geometry]));
    territoryTopologies.set(areas, topology(shapes));
  }
  const topo = territoryTopologies.get(areas);
  return merge(topo, keys.map(key => topo.objects[key]));
}

export function municipalityRings(geometry) {
  if (geometry?.type === 'Polygon') return geometry.coordinates;
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates.flat();
  throw new Error('Geometria municipal inválida.');
}

// Restore detached islands encoded as inner rings without filling real enclaves.
function normalizeGeometry(geometry) {
  const rings = municipalityRings(geometry).filter(ring => ring.length >= 4);
  if (!rings.length) throw new Error('Geometria municipal inválida.');
  if (rings.length === 1) return { type: 'Polygon', coordinates: rings };
  return { type: 'MultiPolygon', coordinates: xor(...rings.map(ring => [ring])) };
}

// IBGE polygons share exact vertices. Build the arcs once per mesh, retaining
// the same coordinates on both sides of every boundary at every zoom.
export function municipalityTopology(mesh) {
  if (!topologies.has(mesh)) {
    const geometries = Object.fromEntries([...mesh].map(([code, feature]) => [code, normalizeGeometry(feature.geometry)]));
    topologies.set(mesh, topology(geometries));
  }
  return topologies.get(mesh);
}

export function municipalityArea(codes, mesh) {
  const selected = [...new Set(codes)].filter(code => mesh.has(code)).sort();
  if (!selected.length) return null;
  // For small isolated portfolios a direct union also handles partially matching edges.
  if (selected.length <= 3) {
    const parts = selected.map(code => normalizeGeometry(mesh.get(code).geometry).coordinates);
    return { type: 'MultiPolygon', coordinates: union(...parts) };
  }
  const topo = municipalityTopology(mesh);
  const geometry = merge(topo, selected.map(code => topo.objects[code]));
  if (!geometry.coordinates.length) throw new Error('Área de atuação vazia.');
  return geometry;
}

function ringArea(ring) {
  let area = 0;
  for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  return Math.abs(area) / 2;
}

export function territoryLabel(geometry) {
  let largest, area = 0;
  for (const polygon of geometry.coordinates) {
    const size = polygon.reduce((sum, ring, i) => sum + (i ? -1 : 1) * ringArea(ring), 0);
    if (size > area) { largest = polygon; area = size; }
  }
  if (!largest) return {};
  const flattened = largest.map(ring => ring.map(([x, y]) => [x / 2, y]));
  let point = polylabel(flattened, Math.min(.02, Math.sqrt(area) / 20));
  if (!(point.distance > 0)) point = polylabel(flattened, .000001);
  if (!(point.distance > 0)) return {};
  return { labelPoint: [point[0] * 2, point[1]], labelArea: area };
}

// Active and historical counts are separate elections. A tie goes to the lower numeric key.
export function territoryLeader(votes) {
  const totals = new Map();
  for (const { key, count } of votes) {
    if (key > 0 && count > 0) totals.set(key, (totals.get(key) ?? 0) + count);
  }
  let leader, best = 0;
  for (const [key, count] of totals) {
    if (count > best || count === best && key < leader) { leader = key; best = count; }
  }
  return leader;
}

export function territoryFeature(item, codes, mesh) {
  const geometry = municipalityArea(codes, mesh);
  if (!geometry) return null;
  return { type: 'Feature', id: item.chaveSupervisao, geometry,
    properties: { chave_supervisao: item.chaveSupervisao, nome_supervisao: item.nome,
      compare_color: item.color, qtd_municipios: codes.length, municipios: codes,
      ...territoryLabel(geometry) } };
}
