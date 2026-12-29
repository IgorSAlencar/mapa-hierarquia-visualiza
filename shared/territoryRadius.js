// Deliberately wider than the mainland viewport, including offshore islands.
// This rejects impossible values such as (0, 0), never a distance from the seat.
function plausiblePosition(point) {
  return point && Number.isFinite(point[0]) && Number.isFinite(point[1])
    && point[0] >= -75 && point[0] <= -28 && point[1] >= -35 && point[1] <= 6;
}

export function straightLineKm(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((a[1] - b[1]) * rad / 2) ** 2
    + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((a[0] - b[0]) * rad / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

// Only flag a clear mismatch with the registered municipality. A simplified
// boundary or a registry error must never disqualify a distant store.
function outsideMunicipality([lng, lat], geometry) {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
    : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  if (!polygons.length) return false;
  let west = Infinity, east = -Infinity, north = -Infinity, south = Infinity;
  for (const [outer] of polygons) for (const [x, y] of outer) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    north = Math.max(north, y);
    south = Math.min(south, y);
  }
  const margin = 0.1; // approximately 10 km beyond the municipality's bounding box
  return lng < west - margin || lng > east + margin || lat < south - margin || lat > north + margin;
}

export function territoryRadius(seat, candidates, mesh, excluded = new Set()) {
  const result = { averageKm: null, maximumKm: null, minimumKm: null, calculatedStoreCount: 0 };
  if (!plausiblePosition(seat)) return { ...result, invalidSeat: true };
  const distinct = new Map();
  for (const store of candidates) {
    if (!store.id || excluded.has(store.id) || !plausiblePosition(store.position)) continue;
    const previous = distinct.get(store.id);
    if (previous === undefined) distinct.set(store.id, store);
    else if (previous && (previous.position[0] !== store.position[0] || previous.position[1] !== store.position[1])) {
      distinct.set(store.id, null); // conflicting coordinates, independent of input order
    }
  }
  let total = 0, farthest;
  for (const store of distinct.values()) {
    if (!store) continue;
    const km = straightLineKm(seat, store.position);
    total += km;
    if (!farthest || km > result.maximumKm || (km === result.maximumKm && store.id < farthest.id)) {
      farthest = store;
      result.maximumKm = km;
    }
    result.minimumKm = Math.min(result.minimumKm ?? km, km);
    result.calculatedStoreCount++;
  }
  if (!farthest) return result;
  return { ...result, averageKm: total / result.calculatedStoreCount, maximumStoreId: farthest.id,
    checkMunicipality: outsideMunicipality(farthest.position, mesh.get(farthest.municipalityCode)?.geometry) };
}
