const radians = value => value * Math.PI / 180;

export function validCoordinates(point) {
  return point?.lat != null && point?.lng != null
    && Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lng))
    && Math.abs(Number(point.lat)) <= 90 && Math.abs(Number(point.lng)) <= 180
    && !(Number(point.lat) === 0 && Number(point.lng) === 0);
}

// Great-circle distance; no road routes, state boundaries or portfolio constraints.
export function distanceKm(a, b) {
  const dLat = radians(Number(b.lat) - Number(a.lat));
  const dLng = radians(Number(b.lng) - Number(a.lng));
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(Number(a.lat))) * Math.cos(radians(Number(b.lat))) * Math.sin(dLng / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

function unique(rows, key) {
  const result = new Set();
  for (const row of rows) {
    if (row[key] == null || result.has(String(row[key]))) throw new Error(`Chave ausente ou duplicada: ${key}=${row[key]}`);
    result.add(String(row[key]));
  }
}

export function planStoreAgencies(stores, agencies) {
  unique(stores, 'storeKey');
  unique(agencies, 'agencyKey');
  const candidates = agencies.filter(agency => validCoordinates(agency) && /^\d+$/.test(String(agency.agencyKey)) && BigInt(agency.agencyKey) > 0n)
    .sort((a, b) => BigInt(a.agencyKey) < BigInt(b.agencyKey) ? -1 : 1);
  if (!candidates.length) throw new Error('Nenhuma agência com coordenadas válidas.');
  const byKey = new Map(candidates.map(agency => [String(agency.agencyKey), agency]));
  const assignments = [];
  const skipped = [];
  for (const store of stores) {
    if (!validCoordinates(store)) {
      skipped.push(String(store.storeKey));
      continue;
    }
    let nearest = null;
    let nearestDistanceKm = Infinity;
    for (const agency of candidates) {
      const distance = distanceKm(store, agency);
      // Sorted keys make exact-distance ties deterministic.
      if (distance < nearestDistanceKm) { nearest = agency; nearestDistanceKm = distance; }
    }
    const previous = byKey.get(String(store.agencyKey));
    assignments.push({ storeKey: String(store.storeKey), previousAgencyKey: store.agencyKey,
      previousAgencyName: store.agencyName, agencyKey: String(nearest.agencyKey), agencyName: nearest.agencyName,
      previousDistanceKm: previous ? distanceKm(store, previous) : null, distanceKm: nearestDistanceKm });
  }
  const distances = assignments.map(row => row.distanceKm).sort((a, b) => a - b);
  const previousDistances = assignments.map(row => row.previousDistanceKm).filter(value => value != null);
  const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  return { assignments, skipped, summary: { stores: stores.length, assigned: assignments.length,
    skipped: skipped.length, validAgencies: candidates.length, invalidAgencies: agencies.length - candidates.length,
    changedAgencies: assignments.filter(row => String(row.previousAgencyKey) !== row.agencyKey).length,
    agenciesWithoutStores: candidates.length - new Set(assignments.map(row => row.agencyKey)).size,
    previousMeanDistanceKm: mean(previousDistances), previousDistanceAvailable: previousDistances.length,
    previousAgencyWithoutValidCoordinates: assignments.length - previousDistances.length,
    meanDistanceKm: mean(distances), medianDistanceKm: distances[Math.floor(distances.length / 2)] ?? null,
    p95DistanceKm: distances[Math.max(0, Math.ceil(distances.length * .95) - 1)] ?? null,
    maxDistanceKm: distances.at(-1) ?? null, storesOver100Km: distances.filter(value => value > 100).length,
    storesOver500Km: distances.filter(value => value > 500).length } };
}
