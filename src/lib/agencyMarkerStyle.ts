import type { CircleLayerSpecification } from "mapbox-gl";
import { MANAGER_MARKER_RADIUS } from "./managerMarkerStyle";

/** Estilo compartilhado pelos pontos de agências bancárias e INSS. */
export function buildAgencyCirclePaint(
  styleUrl: string,
  color = "#b91c1c",
): NonNullable<CircleLayerSpecification["paint"]> {
  return {
    "circle-radius": MANAGER_MARKER_RADIUS,
    "circle-color": color,
    "circle-stroke-width": 2,
    "circle-stroke-color": "#ffffff",
    "circle-stroke-opacity": 1,
    "circle-opacity": 0.95,
    ...(styleUrl.includes("mapbox/standard")
      ? { "circle-emissive-strength": 1 }
      : {}),
  };
}
