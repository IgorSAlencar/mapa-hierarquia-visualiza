import type { ExpressionSpecification } from 'mapbox-gl';

export const territoryOpacity = 0.38;
export const territoryOutlineWidth: ExpressionSpecification =
  ['interpolate', ['linear'], ['zoom'], 3, 1, 6, 1.8, 10, 3];

export function territoryLabels(areas: GeoJSON.FeatureCollection, hiddenKey?: number | null): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: areas.features.flatMap(({ properties }) => {
    if (!properties?.labelPoint || hiddenKey != null && properties.chave_supervisao === hiddenKey) return [];
    const { labelPoint, labelArea, nome_supervisao, performance_region, performance_manager, performance_value } = properties;
    return [{ type: 'Feature' as const, properties: { labelArea, nome_supervisao,
      performance_region, performance_manager, performance_value },
      geometry: { type: 'Point' as const, coordinates: labelPoint } }];
  }) };
}
