import { SelectField } from '@/components/ui/select-field';
import { executiveStateDistribution, type ExecutiveStateBasis } from '@/lib/territoryExecutiveStates';
import { useEffect, useMemo, useRef } from 'react';
import { ArrowLeft, ArrowRight, Building2, ChevronRight, MapPin, Search, Store, Users } from 'lucide-react';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { simulationStateDistribution, stateNames, seatStateLabels, type SimulationStateView } from '@/lib/territorySimulationStates';

export default function TerritorySimulationStates({ input, result, view, onNavigate: navigate, onManager }: {
  input: SimulationData; result: SimulationResult; view: NonNullable<SimulationStateView>;
  onNavigate: (view: SimulationStateView) => void; onManager: (key: number) => void;
}) {
  const basis = view.basis ?? 'seat';
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    sectionRef.current?.closest('.territory-summary-dialog__body')?.scrollTo({ top: 0 });
  }, [view.uf, view.changesOnly, view.all, basis]);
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
  return <section ref={sectionRef} className="territory-simulation-summary territory-state-explorer" aria-label={basis === 'seat' ? 'Distribuição por estado da sede' : 'Distribuição por estado da operação'}>
    <nav aria-label={basis === 'seat' ? 'Navegação dos estados da sede' : 'Navegação dos estados da operação'}><button type="button" onClick={() => onNavigate(null)}><ArrowLeft size={13} />Resumo</button><ChevronRight size={12} /><button type="button" onClick={() => onNavigate({})}>{basis === 'seat' ? 'Estados das sedes' : 'Estados da operação'}</button>{listMode && <><ChevronRight size={12} /><strong>{ufName ?? (view.changesOnly ? 'Mudanças de estado' : 'Gerências participantes')}</strong></>}</nav>
    <div className="territory-state-heading">
      <header><span className="territory-state-eyebrow">{basis === 'seat' ? 'CARTEIRAS POR UF DA SEDE' : 'LOCALIZAÇÃO DA OPERAÇÃO'}</span><h3>{ufName ?? (view.changesOnly ? 'Mudanças de estado' : view.all ? 'Gerências participantes' : 'Distribuição por estado')}{ufName && view.uf !== 'unknown' && <span className="territory-state-uf">{view.uf}</span>}</h3><p>{ufName ? basis === 'seat' ? 'Gerências com sede neste estado, na carteira atual ou na proposta.' : 'Gerências responsáveis por agências e lojas neste estado.' : 'Compare a carteira atual e a proposta e selecione um estado para explorar.'}</p></header>
      <label className="territory-state-basis"><span>Visualizar por</span><SelectField aria-label="Visão dos estados" value={basis} onValueChange={value => onNavigate({ ...view, basis: value as ExecutiveStateBasis, changesOnly: false, page: 1 })} options={[{ value: 'seat', label: 'Carteiras por UF da sede' }, { value: 'operation', label: 'Localização da operação' }]} /></label>
    </div>
    {selectedBusinessState && <div className="executive-state-kpis territory-state-kpis">{([{ label: 'Gerentes', key: 'managers', icon: Users }, { label: 'Agências', key: 'agencies', icon: Building2 }, { label: 'Lojas ativas', key: 'stores', icon: Store }] as const).map(({ label, key, icon: Icon }) => <div key={key}><div className="territory-state-kpi-label"><Icon size={16} aria-hidden="true" /><span>{label}</span></div><div className="territory-state-kpi-values"><span><small>Atual</small><strong>{selectedBusinessState.before[key].toLocaleString('pt-BR')}</strong></span><ArrowRight size={16} aria-hidden="true" /><span><small>Proposta</small><strong>{selectedBusinessState.after[key].toLocaleString('pt-BR')}</strong></span></div></div>)}</div>}
    {flow && basis === 'seat' && <div className="territory-state-flows" aria-label="Movimentação de gerências no estado"><span>Entram de outra UF <b>{flow.received}</b></span><span>Saem para outra UF <b>{flow.ceded}</b></span><span>Gerências absorvidas <b>{flow.absorbed}</b></span></div>}
    <div className="territory-state-answer" data-changed={data.moved > 0}><MapPin size={18} aria-hidden="true" /><div><strong>{data.moved ? `${data.moved} ${data.moved === 1 ? 'gerente mudaria' : 'gerentes mudariam'} de estado.` : 'Nenhuma mudança de estado confirmada.'}</strong><p>Na simulação: {data.beforeCount} {data.beforeCount === 1 ? 'estado' : 'estados'} com sede atualmente → {data.afterCount} na proposta · Trocas de sede no mesmo estado: {data.sameState}.</p></div>{data.moved > 0 && <button type="button" onClick={() => onNavigate({ changesOnly: true })}>Ver mudanças<ChevronRight size={14} aria-hidden="true" /></button>}</div>
    {(data.unknownBefore > 0 || data.unknownAfter > 0 || data.missingManagers > 0) && <p className="territory-simulation__warning">Comparação incompleta: {data.unknownBefore} sedes atuais e {data.unknownAfter} propostas sem UF identificada.{data.missingManagers > 0 && ` ${data.missingManagers} participantes sem cadastro de gerência.`} Esses casos não contam como mudança confirmada de estado. Estados desconhecidos não entram na contagem de estados.</p>}
    {!listMode ? <div className="territory-simulation-summary__table" tabIndex={0} role="region" aria-label="Gerentes por estado antes e depois"><table><thead><tr><th>{basis === 'seat' ? 'Estado da sede' : 'Estado da operação'}</th><th>Gerentes · atual → proposta</th><th>Agências · atual → proposta</th><th>Lojas · atual → proposta</th>{result.executiveProposal && <th>Carteiras executivas · atual → proposta</th>}</tr></thead><tbody>{business.rows.map(state => <tr key={state.uf} className="territory-summary-row" onClick={() => onNavigate({ uf: state.uf })}><th scope="row"><button type="button" className="territory-summary-link" onClick={event => { event.stopPropagation(); onNavigate({ uf: state.uf }); }}>{state.name}{state.uf !== 'unknown' && ` · ${state.uf}`}<ChevronRight size={12} /></button></th>{(['managers', 'agencies', 'stores'] as const).map(key => <td key={key}><span className="executive-state-before">{state.before[key].toLocaleString('pt-BR')}</span> → <strong>{state.after[key].toLocaleString('pt-BR')}</strong></td>)}{result.executiveProposal && <td>{state.before.executiveGroups} → <strong>{state.after.executiveGroups}</strong></td>}</tr>)}</tbody></table></div>
      : <div className="territory-state-list">
        <div className="territory-state-list-heading"><div><h4>Gerências neste recorte <span>{members.length.toLocaleString('pt-BR')}</span></h4><p>Selecione uma gerência para detalhar agências e lojas.</p></div></div>
        <div className="territory-state-list-tools"><label className="territory-state-search"><Search size={16} aria-hidden="true" /><input aria-label="Buscar gerente por estado da sede" placeholder="Buscar gerência, responsável ou agência…" value={view.search ?? ''} onChange={event => onNavigate({ ...view, search: event.target.value, page: 1 })} /></label>
          {view.uf && basis === 'seat' && <label className="territory-state-filter"><input type="checkbox" checked={view.changesOnly ?? false} onChange={event => onNavigate({ ...view, changesOnly: event.target.checked, page: 1 })} />Somente mudanças de estado</label>}
        </div>
        <div className="territory-state-member-columns" aria-hidden="true"><span>Gerência e responsável</span><span>Sede atual</span><span>Sede proposta</span><span>Situação</span><span /></div>
        <div className="territory-state-members">{members.slice((page - 1) * 25, page * 25).map(row => <button type="button" key={row.key} aria-label={`Detalhar gerência ${row.name} por estado`} onClick={() => onManager(row.key)}>
          <span className="territory-state-member-identity"><strong>{row.name}</strong><small>{row.person || 'Responsável não informado'}</small></span>
          <span className="territory-state-member-seat"><span className="territory-state-mobile-label">Sede atual</span><b className="territory-state-seat-uf">{row.currentUf ?? 'UF não identificada'}</b><small>{row.currentSeat}</small></span>
          <span className="territory-state-member-seat territory-state-member-seat--proposed"><span className="territory-state-mobile-label">Sede proposta</span><b className="territory-state-seat-uf">{row.retained ? row.proposedUf ?? 'UF não identificada' : 'Absorvida'}</b><small>{row.proposedSeat}</small></span>
          <span className="territory-state-status" data-state-status={row.status}>{seatStateLabels[row.status]}</span><ChevronRight size={16} aria-hidden="true" />
        </button>)}</div>
        {!members.length && <p className="territory-state-empty"><Users size={24} aria-hidden="true" /><strong>Nenhuma gerência neste recorte.</strong><span>Ajuste a busca ou o filtro de mudanças para conferir outras gerências.</span></p>}
        {pages > 1 && <div className="territory-state-pagination"><button type="button" disabled={page <= 1} onClick={() => onNavigate({ ...view, page: page - 1 })}>Anterior</button><span>{page} de {pages}</span><button type="button" disabled={page >= pages} onClick={() => onNavigate({ ...view, page: page + 1 })}>Próxima</button></div>}
      </div>}
    <details className="territory-state-explanation"><summary>Como interpretar este recorte</summary><p>O recorte considera apenas os participantes da simulação. {basis === 'seat' ? 'Lojas e agências são atribuídas à UF da sede do gerente responsável; essa UF não indica a localização física das unidades.' : 'Agências usam a UF cadastrada; lojas usam a UF do código de município cadastrado. Gerentes podem atender mais de um estado: não some os gerentes entre UFs.'}</p><p>A mesma gerência pode aparecer na origem e no destino; não some as listas dos estados. Entradas e saídas são mudanças de UF confirmadas. Gerências absorvidas são contabilizadas separadamente.</p><p>O estudo sugere realocação da sede; não altera o cadastro. Na visão de operação, reagrupar responsáveis não muda a localização das lojas ou agências.</p></details>
  </section>;
}
