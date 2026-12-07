import { useEffect, useRef, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import mapboxgl from "mapbox-gl";
import { fetchInssMap, type InssAgencyPoint } from "@/lib/inssApi";
import {
  agencyMapPopupClickOptions,
  buildAgencyPopupHtml,
} from "@/components/AgencyInfoPopup";

export const INSS_LAYERS = [
  "inss-clusters",
  "inss-cluster-count",
  "inss-points",
  "inss-point-label",
];
const SOURCE = "inss-agencies";

function popupContent(point: InssAgencyPoint): HTMLElement {
  const wrapper = document.createElement("div");
  const name =
    point.name
      .replace(/^AG[ÊE]NCIA DA PREVID[ÊE]NCIA SOCIAL\s*/iu, "")
      .trim() || point.name;
  wrapper.innerHTML = buildAgencyPopupHtml(
    {
      nome: name,
      sub: "Agência INSS",
      kind: "agencia",
      codAg: point.code,
      enderecoFormatado: point.address ?? "",
      commercialLevel: null,
      chaveEntidade: null,
      personName: "",
      warName: "",
      email: "",
    },
    { compact: true },
  );
  const root = wrapper.firstElementChild as HTMLElement;
  const city = document.createElement("p");
  city.className = "agency-popup-address inss-popup-city";
  city.textContent = point.municipality
    ? `${point.municipality}/${point.uf}`
    : point.uf;
  root.querySelector(".agency-popup-title")?.after(city);
  if (point.openingHours) {
    const hours = document.createElement("p");
    hours.className = "agency-popup-address inss-popup-hours";
    hours.textContent = point.openingHours;
    root.append(hours);
  }
  const link = document.createElement("a");
  link.href = "https://meu.inss.gov.br/aberto/localizador-aps";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Consultar no Meu INSS ↗";
  link.className = "inss-popup-source";
  root.append(link);
  return root;
}

export function useInssMap({
  mapRef,
  version,
  enabled,
  searchEnabled = false,
  selection,
}: {
  mapRef: RefObject<mapboxgl.Map | null>;
  version: number;
  enabled: boolean;
  searchEnabled?: boolean;
  selection?: { id: string; tick: number } | null;
}) {
  const query = useQuery({
    queryKey: ["inss-map"],
    queryFn: ({ signal }) => fetchInssMap(signal),
    enabled: enabled || searchEnabled,
    staleTime: 60_000,
    retry: false,
  });
  const popup = useRef<mapboxgl.Popup | null>(null);
  const handledSelection = useRef<number | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !enabled || !query.data) return;
    let disposed = false;
    let pendingSelection: (() => void) | null = null;
    const data = query.data;
    const byId = new Map(data.points.map((point) => [point.id, point]));
    const openPopup = (point: InssAgencyPoint) => {
      if (disposed) return;
      popup.current?.remove();
      popup.current = new mapboxgl.Popup({
        ...agencyMapPopupClickOptions,
        className: `${agencyMapPopupClickOptions.className} inss-map-popup`,
      })
        .setLngLat(point.lngLat)
        .setDOMContent(popupContent(point))
        .addTo(map);
    };
    const geojson: GeoJSON.FeatureCollection<GeoJSON.Point> = {
      type: "FeatureCollection",
      features: data.points.map((point) => ({
        type: "Feature",
        id: point.id,
        geometry: { type: "Point", coordinates: point.lngLat },
        properties: { id: point.id, code: point.code },
      })),
    };
    const draw = (styleJustLoaded = false) => {
      if (disposed || (!styleJustLoaded && !map.isStyleLoaded())) return;
      if (!map.getSource(SOURCE))
        map.addSource(SOURCE, {
          type: "geojson",
          data: geojson,
          cluster: true,
          clusterRadius: 44,
          clusterMaxZoom: 10,
        });
      if (!map.getLayer("inss-clusters"))
        map.addLayer({
          id: "inss-clusters",
          type: "circle",
          source: SOURCE,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#2563eb",
            "circle-radius": [
              "step",
              ["get", "point_count"],
              17,
              20,
              21,
              100,
              25,
            ],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          },
        });
      if (!map.getLayer("inss-cluster-count"))
        map.addLayer({
          id: "inss-cluster-count",
          type: "symbol",
          source: SOURCE,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-size": 11,
            "text-allow-overlap": true,
          },
          paint: { "text-color": "#ffffff" },
        });
      if (!map.getLayer("inss-points"))
        map.addLayer({
          id: "inss-points",
          type: "circle",
          source: SOURCE,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": "#2563eb",
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              3,
              5,
              12,
              10,
            ],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          },
        });
      if (!map.getLayer("inss-point-label"))
        map.addLayer({
          id: "inss-point-label",
          type: "symbol",
          source: SOURCE,
          minzoom: 10,
          filter: ["!", ["has", "point_count"]],
          layout: {
            "text-field": "INSS",
            "text-size": 9,
            "text-offset": [0, 1.5],
            "text-anchor": "top",
          },
          paint: {
            "text-color": "#1e40af",
            "text-halo-color": "#ffffff",
            "text-halo-width": 1.5,
          },
        });
      if (selection && handledSelection.current !== selection.tick && !pendingSelection) {
        const point = byId.get(selection.id);
        if (point) {
          const showSelection = () => {
            pendingSelection = null;
            handledSelection.current = selection.tick;
            openPopup(point);
          };
          if (map.isMoving()) {
            pendingSelection = showSelection;
            map.once("moveend", pendingSelection);
          } else showSelection();
        }
      }
    };
    const pointClick = (event: mapboxgl.MapLayerMouseEvent) => {
      const point = byId.get(String(event.features?.[0]?.properties?.id));
      if (!point) return;
      openPopup(point);
    };
    const clusterClick = (event: mapboxgl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== "Point") return;
      const coordinates = feature.geometry.coordinates as [number, number];
      try {
        const source = map.getSource(SOURCE) as mapboxgl.GeoJSONSource;
        source.getClusterExpansionZoom(
          Number(feature.properties?.cluster_id),
          (error, zoom) => {
            if (!disposed && !error && typeof zoom === "number")
              map.easeTo({ center: coordinates, zoom });
          },
        );
      } catch {
        /* Style changes can remove the source during this asynchronous lookup. */
      }
    };
    const enter = () => {
      map.getCanvas().style.cursor = "pointer";
    };
    const leave = () => {
      map.getCanvas().style.cursor = "";
    };
    const styleLoaded = () => draw(true);
    const idle = () => draw();
    map.on("style.load", styleLoaded);
    map.on("idle", idle);
    map.on("click", "inss-points", pointClick);
    map.on("click", "inss-clusters", clusterClick);
    for (const id of ["inss-points", "inss-clusters"]) {
      map.on("mouseenter", id, enter);
      map.on("mouseleave", id, leave);
    }
    draw();
    return () => {
      disposed = true;
      if (pendingSelection) map.off("moveend", pendingSelection);
      map.getCanvas().style.cursor = "";
      popup.current?.remove();
      popup.current = null;
      map.off("style.load", styleLoaded);
      map.off("idle", idle);
      map.off("click", "inss-points", pointClick);
      map.off("click", "inss-clusters", clusterClick);
      for (const id of ["inss-points", "inss-clusters"]) {
        map.off("mouseenter", id, enter);
        map.off("mouseleave", id, leave);
      }
      for (const id of [...INSS_LAYERS].reverse())
        if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [mapRef, version, enabled, query.data, selection]);
  return {
    data: query.data,
    loading: enabled && query.isFetching,
    error: query.error instanceof Error ? query.error.message : null,
    retry: () => {
      void query.refetch();
    },
  };
}
