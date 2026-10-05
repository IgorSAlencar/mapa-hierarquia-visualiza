import type { CirclePaint, ExpressionSpecification } from 'mapbox-gl';

/** Identidade compartilhada pelos planejadores individual e da equipe. */
export const PLANNER_MARKER_COLORS = {
  selected: '#f97316',
  selectedStroke: '#fff7ed',
  endpoint: '#2563eb',
  nearby: '#475569',
  route: '#3b82f6',
} as const;

export const PLANNER_SELECTED_STORE_CIRCLE_RADIUS: ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'], 3, 4.5, 6, 6, 10, 8.25, 14, 11,
];

export const PLANNER_SELECTED_STORE_PAINT: CirclePaint = {
  'circle-radius': PLANNER_SELECTED_STORE_CIRCLE_RADIUS,
  'circle-color': PLANNER_MARKER_COLORS.selected,
  'circle-stroke-width': 2.5,
  'circle-stroke-color': PLANNER_MARKER_COLORS.selectedStroke,
  'circle-opacity': 1,
};
