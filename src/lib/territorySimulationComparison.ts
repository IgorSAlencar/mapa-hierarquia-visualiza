import type { SimulationData, SimulationResult, Position } from './territorySimulation.ts';
import { agencyComparison } from './territorySimulationManagement.ts';
import { isStoreClosed, storeMapDate } from './storeMapVisibility.ts';

export type ComparisonMapMode = 'changes' | 'current' | 'proposed';
export const comparisonColors = { current: '#c66912', proposed: '#1769cc', both: '#7553a6', agency: '#172f4d', store: '#14816b' };
export const samePosition = (a: Position | null | undefined, b: Position | null | undefined) => Boolean(a && b && a[0] === b[0] && a[1] === b[1]);
export function simulationComparisonRows(input: SimulationData, result: SimulationResult) {
  return input.agencies.filter(agency => result.assignments[agency.id] != null).map(agency => {
    const row = agencyComparison(agency, input, result);
    return { ...row, transferred: agency.owner !== row.nextOwner,
      changed: agency.owner !== row.nextOwner || !samePosition(row.beforeSeat, row.afterSeat),
      reduction: row.before.averageKm == null || row.after.averageKm == null ? null : row.before.averageKm - row.after.averageKm };
  }).sort((a, b) => (b.reduction ?? -Infinity) - (a.reduction ?? -Infinity) || a.agency.id.localeCompare(b.agency.id, 'pt-BR', { numeric: true }));
}
export type SimulationComparisonRow = ReturnType<typeof simulationComparisonRows>[number];

/** Only the selected agency has links. Context points remain available without a web of lines. */
export function simulationComparisonGeometry(rows: SimulationComparisonRow[], selected: SimulationComparisonRow | undefined,
  mode: ComparisonMapMode, showStores: boolean, colors: Map<number, string>) {
  const features: GeoJSON.Feature[] = [];
  const labels: { position: Position; text: string; color: string }[] = [];
  const bounds: Position[] = [];
  const point = (position: Position | null | undefined, properties: Record<string, unknown>) => {
    if (position) features.push({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: position } });
  };
  for (const row of rows) {
    const active = row.agency.id === selected?.agency.id;
    point(row.agency.position, { kind: 'agency', id: row.agency.id, selected: active,
      color: mode === 'changes' ? comparisonColors.agency : colors.get(mode === 'current' ? row.agency.owner : row.nextOwner) ?? comparisonColors.agency });
    if (!selected && row.agency.position) bounds.push(row.agency.position);
  }
  if (selected) {
    const agency = selected.agency;
    if (agency.position) {
      bounds.push(agency.position);
      labels.push({ position: agency.position, text: `Agência ${agency.id}`, color: comparisonColors.agency });
    }
    const together = samePosition(selected.beforeSeat, selected.afterSeat);
    const seats = together && mode === 'changes'
      ? [{ position: selected.beforeSeat, kind: 'both' as const, text: 'Sedes no mesmo local' }]
      : [mode !== 'proposed' ? { position: selected.beforeSeat, kind: 'current' as const, text: 'Sede atual' } : null,
        mode !== 'current' ? { position: selected.afterSeat, kind: 'proposed' as const, text: 'Sede proposta' } : null].filter(seat => seat != null);
    for (const seat of seats) {
      if (!seat.position) continue;
      const color = comparisonColors[seat.kind];
      bounds.push(seat.position);
      labels.push({ position: seat.position, text: seat.text, color });
      point(seat.position, { kind: 'seat', tone: seat.kind, color });
      if (agency.position) features.push({ type: 'Feature', properties: { kind: 'link', tone: seat.kind, color },
        geometry: { type: 'LineString', coordinates: [seat.position, agency.position] } });
    }
    // A carteira da simulação já exige atividade no mês anterior.
    const today = storeMapDate();
    if (showStores) for (const store of agency.stores) {
      if (isStoreClosed(store.dataEncerramentoBacen, today)) continue;
      point(store.position, { kind: 'store', color: comparisonColors.store, id: store.id });
      if (store.position) bounds.push(store.position);
    }
  }
  return { data: { type: 'FeatureCollection' as const, features }, labels, bounds };
}
