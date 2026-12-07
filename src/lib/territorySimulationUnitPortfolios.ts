import type { SimulationData, SimulationResult } from './territorySimulation';

export type UnitPortfolioMode = 'current' | 'proposed' | 'compare';
export type UnitPortfolioMovement = 'received' | 'ceded' | 'maintained' | 'changed';
export interface UnitPortfolioView {
  managerKey: number | null; mode: UnitPortfolioMode; movement: UnitPortfolioMovement | 'all'; search: string; page: number;
}
export const initialUnitPortfolioView: UnitPortfolioView = { managerKey: null, mode: 'proposed', movement: 'all', search: '', page: 1 };
export interface UnitPortfolioRow {
  id: string; name: string; agency: string; agencyName: string; store?: string;
  beforeKey: number; afterKey: number;
  before: { region: string; person: string }; after: { region: string; person: string };
  stores: number; credit: number; business: number; accounting: number;
}

export function simulationUnitPortfolioRows(input: Pick<SimulationData, 'managers' | 'agencies'>, result: Pick<SimulationResult, 'assignments'>, unit: 'agencies' | 'stores', movedOnly = false): UnitPortfolioRow[] {
  const names = new Map(input.managers.map(manager => [manager.key, { region: manager.name, person: manager.person || 'Responsável não informado' }]));
  return input.agencies.flatMap(agency => {
    const owner = result.assignments[agency.id];
    if (owner == null || movedOnly && owner === agency.owner) return [];
    const identity = { agency: agency.id, agencyName: agency.name, beforeKey: agency.owner, afterKey: owner,
      before: names.get(agency.owner) ?? { region: String(agency.owner), person: 'Responsável não informado' },
      after: names.get(owner) ?? { region: String(owner), person: 'Responsável não informado' } };
    if (unit === 'stores') return agency.stores.map(store => ({ ...identity, id: store.id, name: store.name, store: store.id,
      stores: 1, credit: store.credit, business: store.business, accounting: store.accounting }));
    return [{ ...identity, id: agency.id, name: agency.name, stores: agency.stores.length,
      credit: agency.stores.reduce((sum, store) => sum + store.credit, 0), business: agency.stores.reduce((sum, store) => sum + store.business, 0),
      accounting: agency.stores.reduce((sum, store) => sum + store.accounting, 0) }];
  });
}

function totals(rows: UnitPortfolioRow[]) {
  return { units: rows.length, agencies: new Set(rows.map(row => row.agency)).size,
    stores: rows.reduce((sum, row) => sum + row.stores, 0), credit: rows.reduce((sum, row) => sum + row.credit, 0),
    business: rows.reduce((sum, row) => sum + row.business, 0), accounting: rows.reduce((sum, row) => sum + row.accounting, 0) };
}
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function simulationUnitPortfolio(rows: UnitPortfolioRow[], view: UnitPortfolioView) {
  const key = view.managerKey;
  const current = rows.filter(row => key == null || row.beforeKey === key), proposed = rows.filter(row => key == null || row.afterKey === key);
  const scope = view.mode === 'current' ? current : view.mode === 'proposed' ? proposed : rows.filter(row => key == null || row.beforeKey === key || row.afterKey === key);
  const movement = (row: UnitPortfolioRow): UnitPortfolioMovement => row.beforeKey === row.afterKey ? 'maintained'
    : key == null ? 'changed' : row.afterKey === key ? 'received' : 'ceded';
  const search = normalize(view.search);
  const filtered = scope.filter(row => (view.mode !== 'compare' || view.movement === 'all' || movement(row) === view.movement)
    && normalize(`${row.id} ${row.name} ${row.agency} ${row.agencyName} ${row.before.region} ${row.before.person} ${row.after.region} ${row.after.person}`).includes(search));
  return { rows: filtered.map(row => ({ ...row, movement: movement(row) })), total: scope.length,
    current: totals(current), proposed: totals(proposed),
    received: totals(key == null ? [] : proposed.filter(row => row.beforeKey !== key)),
    ceded: totals(key == null ? [] : current.filter(row => row.afterKey !== key)),
    maintained: totals(rows.filter(row => row.beforeKey === row.afterKey && (key == null || row.beforeKey === key))) };
}

export function unitPortfolioDetailManager(row: UnitPortfolioRow, view: UnitPortfolioView) {
  return view.mode === 'current' ? row.beforeKey : view.mode === 'compare' && view.managerKey != null ? view.managerKey : row.afterKey;
}
