import type { SimulationData, SimulationResult } from './territorySimulation';
import { simulationStateDistribution, stateNames, validSeatUf } from './territorySimulationStates.ts';

export type ExecutiveStateBasis = 'seat' | 'operation';
export interface ExecutiveStateCounts { managers: number; agencies: number; stores: number; executiveGroups: number }
export interface ExecutiveStateRow { uf: string; name: string; before: ExecutiveStateCounts; after: ExecutiveStateCounts; beforeKeys: number[]; afterKeys: number[] }
const prefixes: Record<string, string> = { '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL', '28': 'SE', '29': 'BA',
  '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR', '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF' };
export function registeredStoreUf(code: string) {
  const normalized = code.trim(); return /^\d{7}$/.test(normalized) ? prefixes[normalized.slice(0, 2)] ?? null : null;
}

/** Seat portfolios and physical operation are separate lenses; stores/agencies never physically move in this study. */
export function executiveStateDistribution(input: SimulationData, result: SimulationResult, basis: ExecutiveStateBasis = 'seat', managerKeys?: readonly number[]) {
  const seats = simulationStateDistribution(input, result), members = new Map(seats.members.map(member => [member.key, member]));
  const scope = new Set(managerKeys ?? result.options.managerKeys), active = new Set(result.activeManagerKeys);
  const before = new Map(result.before.map(row => [row.key, row])), after = new Map(result.after.map(row => [row.key, row]));
  const states = new Map<string, { uf: string; beforeKeys: Set<number>; afterKeys: Set<number>; beforeAgencies: Set<string>; afterAgencies: Set<string>;
    beforeStores: Set<string>; afterStores: Set<string>; beforeGroups: Set<string>; afterGroups: Set<string> }>();
  const get = (uf: string | null) => {
    const key = uf ?? 'unknown';
    if (!states.has(key)) states.set(key, { uf: key, beforeKeys: new Set(), afterKeys: new Set(), beforeAgencies: new Set(), afterAgencies: new Set(),
      beforeStores: new Set(), afterStores: new Set(), beforeGroups: new Set(), afterGroups: new Set() });
    return states.get(key)!;
  };
  const groupId = (key: number, proposed: boolean) => {
    const proposal = result.executiveProposal, manager = input.managers.find(row => row.key === key);
    if (!proposal) return null;
    if (proposed) return proposal.assignments[key] ?? null;
    return JSON.stringify([proposal.options.level, proposal.options.level === 'area' ? manager?.areaManagerKey ?? manager?.areaRegion ?? 'unknown' : manager?.coordinatorKey ?? manager?.coordinatorRegion ?? 'unknown']);
  };
  const mark = (key: number, uf: string | null, proposed: boolean, agency?: string, store?: string) => {
    if (!scope.has(key) || !before.has(key) || proposed && !active.has(key)) return;
    const state = get(uf), side = proposed ? 'after' : 'before';
    state[`${side}Keys`].add(key);
    if (agency) state[`${side}Agencies`].add(agency);
    if (store) state[`${side}Stores`].add(store);
    const group = groupId(key, proposed); if (group) state[`${side}Groups`].add(group);
  };
  if (basis === 'seat') {
    for (const key of scope) {
      if (before.has(key)) mark(key, members.get(key)?.currentUf ?? null, false);
      if (after.has(key) && active.has(key)) mark(key, members.get(key)?.proposedUf ?? null, true);
    }
    for (const agency of input.agencies) {
      const to = result.assignments[agency.id]; if (to == null) continue;
      mark(agency.owner, members.get(agency.owner)?.currentUf ?? null, false, agency.id);
      mark(to, members.get(to)?.proposedUf ?? null, true, agency.id);
      for (const store of agency.stores) {
        mark(agency.owner, members.get(agency.owner)?.currentUf ?? null, false, undefined, store.id);
        mark(to, members.get(to)?.proposedUf ?? null, true, undefined, store.id);
      }
    }
  } else {
    for (const agency of input.agencies) {
      const to = result.assignments[agency.id]; if (to == null) continue;
      mark(agency.owner, validSeatUf(agency.uf), false, agency.id); mark(to, validSeatUf(agency.uf), true, agency.id);
      for (const store of agency.stores) {
        const uf = registeredStoreUf(store.municipalityCode);
        mark(agency.owner, uf, false, undefined, store.id); mark(to, uf, true, undefined, store.id);
      }
    }
  }
  const rows: ExecutiveStateRow[] = [...states.values()].map(state => ({ uf: state.uf, name: stateNames[state.uf] ?? 'UF não identificada',
    before: { managers: state.beforeKeys.size, agencies: state.beforeAgencies.size, stores: state.beforeStores.size, executiveGroups: state.beforeGroups.size },
    after: { managers: state.afterKeys.size, agencies: state.afterAgencies.size, stores: state.afterStores.size, executiveGroups: state.afterGroups.size },
    beforeKeys: [...state.beforeKeys].sort((a, b) => a - b), afterKeys: [...state.afterKeys].sort((a, b) => a - b) }))
    .sort((a, b) => a.uf === 'unknown' ? 1 : b.uf === 'unknown' ? -1 : a.name.localeCompare(b.name, 'pt-BR'));
  return { basis, rows, seats, beforeStateCount: rows.filter(row => row.uf !== 'unknown' && (row.before.managers || row.before.agencies || row.before.stores)).length,
    afterStateCount: rows.filter(row => row.uf !== 'unknown' && (row.after.managers || row.after.agencies || row.after.stores)).length };
}

export function executiveMapKeys(input: SimulationData, result: SimulationResult, mode: 'current' | 'proposed' | 'compare', groupId = 'all', uf = 'all', basis: ExecutiveStateBasis = 'seat') {
  const group = result.executiveProposal?.groups.find(row => row.id === groupId);
  const scope = group ? group.managerKeys : result.options.managerKeys;
  if (uf === 'all') return [...scope];
  const state = executiveStateDistribution(input, result, basis, scope).rows.find(row => row.uf === uf);
  if (!state) return [];
  return mode === 'current' ? state.beforeKeys : mode === 'proposed' ? state.afterKeys : [...new Set([...state.beforeKeys, ...state.afterKeys])].sort((a, b) => a - b);
}
