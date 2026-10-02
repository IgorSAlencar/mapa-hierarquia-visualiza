import type mapboxgl from 'mapbox-gl';

/** Shared size for the existing GC seat markers and their agenda positions. */
export const MANAGER_MARKER_RADIUS: mapboxgl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  3, 4, 6, 6, 10, 8, 14, 11,
];

export const MANAGER_VISIT_HALO_RADIUS: mapboxgl.ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  3, 12, 6, 14, 10, 16, 14, 19,
];
