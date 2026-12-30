import { useLayoutEffect, useRef, useState } from 'react';
import { calculateDistanceRoute, relationshipAgency, toEndpoint, type DistanceEndpoint } from '@/lib/distanceAnalysis';
import { fetchAgencyPoints, type SqlMapPoint } from '@/lib/mapDataApi';
import { fetchTravelRoute } from '@/lib/mapboxDirections';
import type { VisitRoute } from '@/data/visitRoutes';

type RouteStatus = { loading?: boolean; error?: string; route?: VisitRoute; destinationAgency?: SqlMapPoint };

export function useMarkerRoute(
  selected: SqlMapPoint | null,
  stores: SqlMapPoint[],
  agencies: SqlMapPoint[]
) {
  const [status, setStatus] = useState<RouteStatus | null>(null);
  const generation = useRef(0);
  // A hidratação substitui as coordenadas do tile pelas originais da mesma loja.
  const originKey = selected && JSON.stringify([selected.kind, selected.chaveLoja || selected.id, selected.codAg]);
  useLayoutEffect(() => {
    setStatus(null);
    return () => { generation.current += 1; };
  }, [originKey]);

  const clear = () => {
    generation.current += 1;
    setStatus(null);
  };

  const draw = async (target?: DistanceEndpoint, showDestinationPoint = false) => {
    if (!selected || (!target && selected.kind !== 'loja')) return;
    const request = ++generation.current;
    setStatus({ loading: true });
    // A geometria do marcador pode ter sido arredondada no tile do Mapbox.
    const original = (point: SqlMapPoint | DistanceEndpoint) =>
      (point.kind === 'loja' ? stores : point.kind === 'agencia' ? agencies : []).find(item => item.id === point.id);
    const origin: DistanceEndpoint = selected.kind === 'supervisor'
      ? { id: selected.id, kind: 'endereco', label: selected.personName || selected.nome, description: selected.nome, lngLat: selected.lngLat }
      : toEndpoint(original(selected) ?? selected, selected.kind);
    try {
      let destination: DistanceEndpoint;
      let destinationAgency: SqlMapPoint | undefined;
      if (target) {
        destination = { ...target, lngLat: original(target)?.lngLat ?? target.lngLat };
      } else {
        const codAg = String(selected.codAg ?? '').trim();
        if (!codAg) {
          setStatus({ error: 'Loja sem agência de relacionamento informada.' });
          return;
        }
        const agency = relationshipAgency(agencies, codAg) ??
          relationshipAgency(await fetchAgencyPoints({ codAg }), codAg);
        if (generation.current !== request) return;
        if (!agency) {
          setStatus({ error: 'Agência de relacionamento indisponível no mapa.' });
          return;
        }
        destinationAgency = agency;
        destination = toEndpoint(agency, 'agencia');
      }
      const response = await calculateDistanceRoute(origin, destination, 'driving', fetchTravelRoute);
      if (generation.current !== request) return;
      setStatus(response.route
        ? { route: { ...response.route, useMapMarkers: true, showDestinationPoint }, destinationAgency }
        : { error: response.error });
    } catch {
      if (generation.current === request) setStatus({ error: 'Não foi possível consultar o trajeto.' });
    }
  };

  return { status, draw, clear };
}
