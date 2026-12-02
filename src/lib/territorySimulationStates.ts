import type { SimulationData, SimulationResult } from './territorySimulation';

export const stateNames: Record<string, string> = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
export const validSeatUf = (value?: string | null) => { const uf = value?.trim().toUpperCase(); return uf && Object.prototype.hasOwnProperty.call(stateNames, uf) ? uf : null; };
export type SimulationStateView = { uf?: string; changesOnly?: boolean; all?: boolean; search?: string; page?: number; basis?: 'seat' | 'operation' } | null;
export type SeatStateStatus = 'moved-state' | 'same-state' | 'maintained' | 'absorbed' | 'unknown';
export const seatStateLabels: Record<SeatStateStatus, string> = { 'moved-state': 'Muda de estado', 'same-state': 'Troca de sede no mesmo estado', maintained: 'Sede mantida', absorbed: 'Gerência absorvida', unknown: 'UF não identificada' };
export function simulationStateDistribution(input: SimulationData, result: SimulationResult) {
  const managers = new Map(input.managers.map(manager => [manager.key, manager]));
  const agencies = new Map(input.agencies.map(agency => [agency.id, agency]));
  const active = new Set(result.activeManagerKeys);
  const members = result.before.flatMap(before => {
    const manager = managers.get(before.key); if (!manager) return [];
    const seatAgency = manager.seatAgencyId ? agencies.get(manager.seatAgencyId) : undefined;
    const registered = validSeatUf(manager.seatUf), agencyUf = validSeatUf(seatAgency?.uf);
    const currentUf = registered && agencyUf && registered !== agencyUf ? null : registered ?? agencyUf;
    const retained = active.has(manager.key), proposedId = result.seatAgencies[manager.key];
    const proposedAgency = proposedId != null ? agencies.get(proposedId) : seatAgency;
    const proposedUf = !retained ? null : proposedId != null ? validSeatUf(proposedAgency?.uf) : currentUf;
    const status: SeatStateStatus = !retained ? 'absorbed' : !currentUf || !proposedUf ? 'unknown' : currentUf !== proposedUf ? 'moved-state' : proposedId != null ? 'same-state' : 'maintained';
    return [{ key: manager.key, name: manager.name, person: manager.person, currentUf, proposedUf, retained, status,
      currentSeat: [manager.seatAgencyId, manager.seatAgencyName].filter(Boolean).join(' - ') || 'Sede não informada',
      proposedSeat: !retained ? 'Gerência absorvida' : proposedId != null ? [proposedId, proposedAgency?.name].filter(Boolean).join(' - ') : [manager.seatAgencyId, manager.seatAgencyName].filter(Boolean).join(' - ') || 'Sede não informada' }];
  });
  const beforeStates = new Set(members.flatMap(row => row.currentUf ? [row.currentUf] : []));
  const afterStates = new Set(members.flatMap(row => row.retained && row.proposedUf ? [row.proposedUf] : []));
  const unknownBefore = members.filter(row => !row.currentUf).length, unknownAfter = members.filter(row => row.retained && !row.proposedUf).length;
  const keys = new Set([...beforeStates, ...afterStates]); if (unknownBefore || unknownAfter) keys.add('unknown');
  const states = [...keys].map(uf => {
    const matches = (value: string | null) => uf === 'unknown' ? !value : value === uf;
    return { uf, name: stateNames[uf] ?? 'UF não identificada', before: members.filter(row => matches(row.currentUf)).length,
      after: members.filter(row => row.retained && matches(row.proposedUf)).length,
      received: members.filter(row => row.status === 'moved-state' && matches(row.proposedUf)).length,
      ceded: members.filter(row => row.status === 'moved-state' && matches(row.currentUf)).length,
      absorbed: members.filter(row => !row.retained && matches(row.currentUf)).length };
  }).sort((a, b) => a.uf === 'unknown' ? 1 : b.uf === 'unknown' ? -1 : a.name.localeCompare(b.name, 'pt-BR'));
  return { members, states, beforeCount: beforeStates.size, afterCount: afterStates.size, moved: members.filter(row => row.status === 'moved-state').length,
    sameState: members.filter(row => row.status === 'same-state').length, unknownBefore, unknownAfter, missingManagers: result.before.length - members.length };
}
