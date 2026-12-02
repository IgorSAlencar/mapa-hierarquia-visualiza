import { SelectField } from '@/components/ui/select-field';
import { executiveStateDistribution, type ExecutiveStateBasis } from '@/lib/territoryExecutiveStates';
import { useMemo } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, MapPin, Search } from 'lucide-react';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { simulationStateDistribution, stateNames, seatStateLabels, type SimulationStateView } from '@/lib/territorySimulationStates';

export default function TerritorySimulationStates({ input, result, view, onNavigate: navigate, onManager }: {
  input: SimulationData; result: SimulationResult; view: NonNullable<SimulationStateView>;
  onNavigate: (view: SimulationStateView) => void; onManager: (key: number) => void;
}) {
  const basis = view.basis ?? 'seat';
  const onNavigate = (next: SimulationStateView) => navigate(next ? { ...next, basis: next.basis ?? basis } : null);
  const business = useMemo(() => executiveStateDistribution(input, result, basis), [input, result, basis]);
  const selectedBusinessState = business.rows.find(row => row.uf === view.uf);
  const stateKeys = new Set([...(selectedBusinessState?.beforeKeys ?? []), ...(selectedBusinessState?.afterKeys ?? [])]);
  const data = useMemo(() => simulationStateDistribution(input, result), [input, result]);
  const flow = data.states.find(row => row.uf === view.uf);
  const listMode = Boolean(view.uf || view.changesOnly || view.all);
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const members = data.members.filter(row => (!view.uf || stateKeys.has(row.key))
    && (!view.changesOnly || row.status === 'moved-state') && normalize(`${row.name} ${row.person} ${row.currentSeat} ${row.proposedSeat}`).includes(normalize(view.search ?? '')))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const pages = Math.max(1, Math.ceil(members.length / 25)), page = Math.min(view.page ?? 1, pages);
  const ufName = view.uf ? stateNames[view.uf] ?? 'UF não identificada' : null;
  return <section className="territory-simulation-summary territory-state-explorer" aria-label={basis === 'seat' ? 'Distribuição por estado da sede' : 'Distribuição por estado da operação'}>
    <nav aria-label={basis === 'seat' ? 'Navegação dos estados da sede' : 'Navegação dos estados da operação'}><button type="button" onClick={() => onNavigate(null)}><ArrowLeft size={13} />Resumo</button><ChevronRight size={12} /><button type="button" onClick={() => onNavigate({})}>{basis === 'seat' ? 'Estados das sedes' : 'Estados da operação'}</button>{listMode && <><ChevronRight size={12} /><strong>{ufName ?? (view.changesOnly ? 'Mudanças de estado' : 'Gerências participantes')}</strong></>}</nav>
    <header><h3>{listMode ? ufName ? basis === 'seat' ? `Gerentes com sede em ${ufName} · atual ou proposta` : `Gerentes responsáveis pela operação em ${ufName}` : view.changesOnly ? 'Gerentes que mudariam de estado' : 'Gerências participantes' : basis === 'seat' ? 'Distribuição dos gerentes por estado da sede' : 'Distribuição da operação por estado'}</h3><p>O recorte considera apenas os participantes da simulação. {basis === 'seat' ? 'Lojas e agências são atribuídas à UF da sede do gerente responsável; não é a localização física dessas unidades.' : 'Agências usam a UF cadastrada; lojas usam a UF do código de município cadastrado. Gerentes podem atender mais de um estado: não some os gerentes entre UFs.'}</p></header>
    <div className="executive-state-tools"><SelectField aria-label="Visão dos estados" value={basis} onValueChange={value => onNavigate({ ...view, basis: value as ExecutiveStateBasis, changesOnly: false, page: 1 })} options={[{ value: 'seat', label: 'Carteiras por UF da sede' }, { value: 'operation', label: 'Localização da operação' }]} /><span>Atual → Proposta · lojas, agências e gerentes</span></div>
    {selectedBusinessState && <div className="executive-state-kpis">{[['Gerentes', 'managers'], ['Agências', 'agencies'], ['Lojas', 'stores']].map(([label, key]) => <div key={key}><small>{label}</small><strong>{selectedBusinessState.before[key as 'stores']} → {selectedBusinessState.after[key as 'stores']}</strong></div>)}</div>}
    {flow && basis === 'seat' && <p className="executive-note">Gerentes que entram de outra UF: {flow.received} · Saem para outra UF: {flow.ceded} · Gerências absorvidas: {flow.absorbed}.</p>}
    <div className="territory-state-answer"><MapPin size={17} /><div><strong>{data.moved ? `${data.moved} ${data.moved === 1 ? 'gerente mudaria' : 'gerentes mudariam'} de estado.` : 'Nenhuma mudança de estado confirmada.'}</strong><p>{data.beforeCount} {data.beforeCount === 1 ? 'estado' : 'estados'} com sede atualmente → {data.afterCount} na proposta · Trocas de sede no mesmo estado: {data.sameState}.</p></div><button type="button" onClick={() => onNavigate({ changesOnly: true })}>Ver mudanças<ChevronRight size={13} /></button></div>
    {(data.unknownBefore > 0 || data.unknownAfter > 0 || data.missingManagers > 0) && <p className="territory-simulation__warning">Comparação incompleta: {data.unknownBefore} sedes atuais e {data.unknownAfter} propostas sem UF identificada.{data.missingManagers > 0 && ` ${data.missingManagers} participantes sem cadastro de gerência.`} Esses casos não contam como mudança confirmada de estado. Estados desconhecidos não entram na contagem de estados.</p>}
    {!listMode ? <div className="territory-simulation-summary__table" tabIndex={0} role="region" aria-label="Gerentes por estado antes e depois"><table><thead><tr><th>{basis === 'seat' ? 'Estado da sede' : 'Estado da operação'}</th><th>Gerentes · atual → proposta</th><th>Agências · atual → proposta</th><th>Lojas · atual → proposta</th>{result.executiveProposal && <th>Carteiras executivas · atual → proposta</th>}</tr></thead><tbody>{business.rows.map(state => <tr key={state.uf}><th scope="row"><button type="button" className="territory-summary-link" onClick={() => onNavigate({ uf: state.uf })}>{state.name}{state.uf !== 'unknown' && ` · ${state.uf}`}<ChevronRight size={12} /></button></th>{(['managers', 'agencies', 'stores'] as const).map(key => <td key={key}><span className="executive-state-before">{state.before[key].toLocaleString('pt-BR')}</span> → <strong>{state.after[key].toLocaleString('pt-BR')}</strong></td>)}{result.executiveProposal && <td>{state.before.executiveGroups} → <strong>{state.after.executiveGroups}</strong></td>}</tr>)}</tbody></table></div>
      : <><label className="territory-state-search"><Search size={14} /><input aria-label="Buscar gerente por estado da sede" placeholder="Buscar gerência, responsável ou agência…" value={view.search ?? ''} onChange={event => onNavigate({ ...view, search: event.target.value, page: 1 })} /></label>
        {view.uf && basis === 'seat' && <label className="territory-state-filter"><input type="checkbox" checked={view.changesOnly ?? false} onChange={event => onNavigate({ ...view, changesOnly: event.target.checked, page: 1 })} />Somente mudanças de estado</label>}
        <p className="territory-simulation-summary__note">{members.length} {members.length === 1 ? 'gerência' : 'gerências'} · Clique para detalhar agências e lojas. A mesma gerência pode aparecer na origem e no destino; não some as listas dos estados.</p>
        <div className="territory-state-members">{members.slice((page - 1) * 25, page * 25).map(row => <button type="button" key={row.key} aria-label={`Detalhar gerência ${row.name} por estado`} onClick={() => onManager(row.key)}><span><strong>{row.name}</strong><small>{row.person}</small></span><span><b>{row.currentUf ?? 'UF não identificada'}<ArrowRight size={12} />{row.retained ? row.proposedUf ?? 'UF não identificada' : 'Absorvida'}</b><small>{row.currentSeat} → {row.proposedSeat}</small></span><span className="territory-state-status" data-state-status={row.status}>{seatStateLabels[row.status]}</span><ChevronRight size={14} /></button>)}</div>
        {!members.length && <p className="territory-simulation-summary__note">Nenhuma gerência neste recorte.</p>}
        {pages > 1 && <div className="territory-state-pagination"><button type="button" disabled={page <= 1} onClick={() => onNavigate({ ...view, page: page - 1 })}>Anterior</button><span>{page} de {pages}</span><button type="button" disabled={page >= pages} onClick={() => onNavigate({ ...view, page: page + 1 })}>Próxima</button></div>}
      </>}
    <p className="territory-simulation-summary__note">A navegação desce de estado para gerência, agência e loja. Na visão de operação, reagrupar responsáveis não muda a localização das lojas ou agências.</p>
    <p className="territory-simulation-summary__note">Entradas e saídas são mudanças de UF confirmadas. Gerências absorvidas são contabilizadas separadamente. O estudo sugere realocação da sede; não altera o cadastro.</p>
  </section>;
}
