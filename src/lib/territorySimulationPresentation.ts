import type { TerritorySimulationComparison } from './territoryApi';

/** Union the two selected portfolios in compare mode, preserving one business point per id. */
export function simulationComparisonPoints(comparison: TerritorySimulationComparison, keys: readonly number[], kind: 'store' | 'agency'): GeoJSON.FeatureCollection {
  const selected = new Set(keys);
  const property = kind === 'store' ? 'storePoints' : 'agencyPoints';
  const points = new Map<string, GeoJSON.Feature>();
  for (const collection of [comparison.current[property], comparison.proposed[property]]) for (const feature of collection.features) {
    if (!selected.has(Number(feature.properties?.chave_supervisao))) continue;
    const id = String(feature.properties?.id);
    if (!points.has(id)) points.set(id, feature);
  }
  const changes = new Map(comparison.changes.features.filter(feature => feature.properties?.kind === kind).map(feature => [String(feature.properties?.id), feature.properties!]));
  return { type: 'FeatureCollection', features: [...points].map(([id, feature]) => {
    const change = changes.get(id);
    return change ? { ...feature, properties: { ...feature.properties,
      descSupervisao: `Atual: ${change.currentRegion} · Proposta: ${change.proposedRegion}`,
      gerenteComercial: `${change.currentPerson} → ${change.proposedPerson}` } } : feature;
  }) };
}

export function simulationPresentationFeatures(comparison: TerritorySimulationComparison, keys: readonly number[], focusKey?: number | null) {
  const visible = new Set(focusKey != null && keys.includes(focusKey) ? [focusKey] : keys);
  const included = (feature: GeoJSON.Feature) => visible.has(Number(feature.properties?.chave_supervisao));
  const current = comparison.currentLinks.features.filter(included);
  const proposed = comparison.proposedLinks.features.filter(included);
  const rawFeatures = comparison.mode === 'current' ? current : comparison.mode === 'proposed' ? proposed : [
    ...current.filter(feature => feature.geometry.type !== 'Point' || feature.properties?.relocated || feature.properties?.removed),
    ...proposed.map(feature => feature.geometry.type === 'Point' && !feature.properties?.relocated
      ? { ...feature, properties: { ...feature.properties, view: 'both' } } : feature),
  ];
  const regions = comparison.mode === 'current' ? comparison.current : comparison.proposed;
  const colors = new Map((regions.items ?? []).map(item => [item.chaveSupervisao, item.color]));
  const features = comparison.mode === 'compare' ? rawFeatures : rawFeatures.map(feature => {
    const color = colors.get(Number(feature.properties?.chave_supervisao)) ?? feature.properties?.color;
    return { ...feature, properties: { ...feature.properties, color,
      ...(feature.geometry.type === 'Point' && typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)
        ? { seatIcon: `simulation-seat-color-${color.slice(1).toLowerCase()}` } : {}) } };
  });
  const changes = comparison.changes.features.filter(feature => comparison.mode === 'current' ? visible.has(Number(feature.properties?.currentKey))
    : comparison.mode === 'proposed' ? visible.has(Number(feature.properties?.proposedKey))
      : visible.has(Number(feature.properties?.currentKey)) || visible.has(Number(feature.properties?.proposedKey)));
  // Keep other selected regions clickable while one manager is in focus.
  const selected = new Set(keys);
  const areas = comparison.mode === 'compare' ? comparison.proposed.areas.features.filter(feature => selected.has(Number(feature.properties?.chave_supervisao))) : [];
  const links: GeoJSON.Feature[] = comparison.indicatorLinks ? [...features.filter(feature => feature.geometry.type === 'Point'), ...comparison.indicatorLinks.features.filter(included)] : features;
  return { links: { type: 'FeatureCollection' as const, features: links }, changes: { type: 'FeatureCollection' as const, features: changes },
    areas: { type: 'FeatureCollection' as const, features: areas } };
}
