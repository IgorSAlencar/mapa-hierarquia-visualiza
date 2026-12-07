import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, CircleHelp, Download, Map as MapIcon, Network, Search, TriangleAlert, Users } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { simulationMetricLabels, type SimulationData, type SimulationResult } from '@/lib/territorySimulation';
import { executiveGroupingSnapshot, executiveLevelLabels, executiveTotals, type ExecutiveLevel, type ExecutiveProposal } from '@/lib/territoryExecutivePortfolios';
import { executiveStateDistribution } from '@/lib/territoryExecutiveStates';
import type { ExecutivePortfolioView } from '@/lib/territoryExecutiveView';
import './TerritoryExecutivePortfolios.css';

const number = (value: number | null, currency = false) => value == null ? '—' : value.toLocaleString('pt-BR', currency
  ? { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 1 });

export default function TerritoryExecutivePortfolios({ input, result, view, onView, onApply, onManager, onMap }: {
  input: SimulationData; result: SimulationResult; view: ExecutivePortfolioView; onView: (view: ExecutivePortfolioView) => void;
  onApply: (proposal?: ExecutiveProposal) => void; onManager: (key: number) => void; onMap: (groupId: string) => void;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [help, setHelp] = useState(false);
  const [exporting, setExporting] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);
  const proposal = result.executiveProposal;
  const highlightMetric = result.options.metrics.find(metric => metric !== 'stores') ?? 'credit';
  const totals = useMemo(() => executiveTotals(result.after.filter(row => result.activeManagerKeys.includes(row.key))), [result]);
  const states = useMemo(() => executiveStateDistribution(input, result), [input, result]);
  const focused = proposal?.groups.find(group => group.id === view.focused);
  const stats = useMemo(() => new Map(result.after.map(row => [row.key, row])), [result]);
  const identities = useMemo(() => new Map(input.managers.map(row => [row.key, row])), [input]);
  const change = (next: Partial<ExecutivePortfolioView>) => onView({ ...view, ...next, page: next.page ?? 1 });
  const cancel = () => { worker.current?.terminate(); worker.current = null; setBusy(false); };
  const exportDistribution = async () => {
    if (!proposal || busy || exporting) return;
    setExporting(true); setError(null);
    try {
      const { downloadExecutiveDistribution } = await import('@/lib/territoryExecutiveExport');
      await downloadExecutiveDistribution(input, result);
    } catch { setError('Não foi possível exportar a distribuição das carteiras. Tente novamente.'); }
    finally { setExporting(false); }
  };
  const run = () => {
    cancel(); setError(null);
    const count = Number(view.count), maximumSpanKm = view.maximumSpan.trim() ? Number(view.maximumSpan.replace(',', '.')) : null;
    if (!Number.isInteger(count) || count < 1 || count > result.activeManagerKeys.length) { setError('Informe de 1 até o total de gerentes comerciais da proposta.'); return; }
    setBusy(true);
    try {
      const task = new Worker(new URL('../../lib/territoryExecutivePortfolios.worker.ts', import.meta.url), { type: 'module' }); worker.current = task;
      task.onmessage = ({ data }) => {
        if (worker.current !== task) return;
        cancel();
        if (data.error) setError(data.error); else { onApply(data.proposal); change({ focused: null, search: '', stateUf: 'all' }); }
      };
      task.onerror = () => { if (worker.current !== task) return; cancel(); setError('O cálculo das carteiras foi interrompido. Tente novamente.'); };
      task.postMessage({ input: executiveGroupingSnapshot(input), result, options: { level: view.level, count, maximumSpanKm } });
    } catch { cancel(); setError('Não foi possível iniciar a organização das carteiras.'); }
  };
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const memberRows = (focused?.managerKeys ?? []).filter(key => {
    const identity = identities.get(key); return normalize(`${identity?.name} ${identity?.person}`).includes(normalize(view.search))
      && (view.stateUf === 'all' || states.seats.members.some(row => row.key === key && (view.stateUf === 'unknown' ? !row.proposedUf : row.proposedUf === view.stateUf)));
  }).sort((a, b) => (identities.get(a)?.name ?? '').localeCompare(identities.get(b)?.name ?? '', 'pt-BR'));
  const pages = Math.max(1, Math.ceil(memberRows.length / 25)), page = Math.min(view.page, pages);
  return <section className="executive-portfolios" aria-label="Organização executiva das carteiras">
    <header className="executive-heading"><div><span className="tm-eyebrow">SEGUNDA ETAPA · PROPOSTA PRESERVADA</span><h3>Gerentes comerciais em novas carteiras</h3><p>Agrupe os {totals.managers} gerentes da proposta em carteiras de Gestão ou Comercial III. Cada gerente leva toda a carteira simulada.</p></div><button type="button" aria-label="Entender a organização executiva" aria-expanded={help} onClick={() => setHelp(!help)}><CircleHelp size={17} /></button></header>
    {help && <div className="executive-method"><h4>Equipes equilibradas e divisão geográfica coerente</h4><p>O cálculo combina a quantidade de gerentes, a carga de lojas e os produtos selecionados com a proximidade entre sedes. Prefere manter estados inteiros quando a carga permite e dividir os maiores entre gerentes vizinhos. Com equipe suficiente, impede carteiras com apenas um gerente comercial: o mínimo é metade da média, arredondada para baixo, com piso de dois gerentes. O máximo é 150% da média, arredondado para cima; a busca procura equipes próximas da média dentro dessa faixa.</p><p>O índice executivo compara as cargas das novas carteiras, de 0 a 100, usando a média do índice de Jain dos critérios selecionados. É diferente do índice entre gerentes comerciais. O comparativo usa a mesma produção da proposta agrupada de duas formas; um índice alto não comprova capacidade de atendimento.</p><p>As distâncias entre sedes são em linha reta. Um limite preenchido é obrigatório para as sedes conhecidas. Grandes separações geográficas são evitadas, mas não congelam equipes pequenas. Se o limite de distância impedir uma equipe mínima coerente, o redesenho é recusado. Poucas carteiras e gerentes com carga muito alta podem limitar o equilíbrio. Os alertas e a dispersão ficam visíveis; a busca não garante o ótimo global.</p><p>A organização anterior não limita o agrupamento. O nível escolhido é um estudo independente: o outro nível não é redesenhado nem apresentado como uma hierarquia completa. As etiquetas das novas carteiras não nomeiam pessoas para os cargos. A distribuição de agências, lojas, produção e sedes já simulada permanece igual. O escopo e as exclusões de vínculos compartilhados da simulação continuam valendo.</p></div>}
    <div className="executive-config">
      <label>Nível das novas carteiras<SelectField aria-label="Nível das carteiras executivas" value={view.level} onValueChange={value => change({ level: value as ExecutiveLevel })} options={Object.entries(executiveLevelLabels).map(([value, label]) => ({ value, label }))} /></label>
      <label>Quantidade de carteiras<input type="number" min="1" max={totals.managers} step="1" aria-label="Quantidade de carteiras executivas" value={view.count} onChange={event => change({ count: event.target.value })} /></label>
      <label>Máximo entre sedes · km <small>opcional</small><input aria-label="Distância máxima entre sedes executivas" placeholder="Referência geográfica, sem teto" value={view.maximumSpan} onChange={event => change({ maximumSpan: event.target.value })} /></label>
      <button type="button" className="executive-primary" disabled={busy} onClick={run}><Network size={15} />{busy ? 'Organizando…' : 'Gerar carteiras'}</button>
    </div>
    {busy && <p className="executive-status" role="status">Avaliando núcleos, vizinhança e carga das carteiras… <button type="button" onClick={cancel}>Cancelar organização</button></p>}
    {error && <p className="territory-simulation__warning" role="alert">{error}</p>}
    {!proposal && <div className="executive-empty"><Network size={27} /><strong>Uma organização nova sobre o cenário que você já simulou</strong><p>Exemplo: selecionar Ger. Gestão e informar 4 cria quatro carteiras com os gerentes comerciais participantes, sem usar a Gestão atual como limite.</p><span>{number(totals.managers)} gerentes · {number(totals.agencies)} agências · {number(totals.stores)} lojas na proposta</span></div>}
    {proposal && <>
      <div className="executive-export"><div><strong>Distribuição das carteiras</strong><span>Exporte todas as carteiras geradas, os gerentes e o resumo numérico.</span></div><button type="button" disabled={busy || exporting} aria-busy={exporting} onClick={() => void exportDistribution()}><Download size={14} aria-hidden="true" />{exporting ? 'Exportando…' : 'Exportar Excel das carteiras'}</button></div>
      <div className="executive-overview"><div><small>{executiveLevelLabels[proposal.options.level]} · carteiras</small><strong>{proposal.originalGroupCount}<ArrowRight size={13} />{proposal.groups.length}</strong><span>Organização atual → novo desenho</span></div><div><small>Gerentes distribuídos</small><strong>{totals.managers}</strong><span>Todos os gerentes mantidos na proposta</span></div><div><small>Equilíbrio entre carteiras</small><strong>{number(proposal.balanceBefore)}<ArrowRight size={13} />{number(proposal.balanceAfter)}</strong><span>Mesma produção já redistribuída · 0 a 100</span></div><div><small>Estados das sedes</small><strong>{states.afterStateCount}</strong><span>{number(totals.agencies)} agências · {number(totals.stores)} lojas</span></div></div>
      <div className="executive-note"><span>O comparativo organizacional usa as carteiras da proposta nos dois lados. Reagrupar gerentes não altera a produção nem movimenta sedes.</span><button type="button" disabled={busy} onClick={() => { cancel(); onApply(undefined); change({ focused: null }); }}>Remover organização executiva</button></div>
      {proposal.warnings.map(warning => <p key={warning} className="territory-simulation__warning"><TriangleAlert size={14} />{warning}</p>)}
      {focused ? <>
        <div className="executive-group-heading"><button type="button" onClick={() => change({ focused: null })}><ArrowLeft size={13} />Todas as carteiras</button><h4><i style={{ background: focused.color }} />{focused.name}</h4><button type="button" onClick={() => onMap(focused.id)}><MapIcon size={14} />Ver carteira no mapa</button></div>
        <p className="executive-note">Sedes em {focused.states.join(', ') || 'UF não identificada'}{focused.unknownStates ? ` · ${focused.unknownStates} sem UF` : ''} · Maior distância entre sedes: {number(focused.spanKm)} km. Origem: {focused.originNames.join(' · ')}.</p>
        <div className="executive-member-tools"><label><Search size={14} /><input aria-label="Buscar gerente na carteira executiva" placeholder="Buscar gerência ou responsável…" value={view.search} onChange={event => change({ search: event.target.value })} /></label><SelectField aria-label="Filtrar estado na carteira executiva" value={view.stateUf} onValueChange={stateUf => change({ stateUf })} options={[{ value: 'all', label: 'Todas as UFs das sedes' }, ...focused.states.map(uf => ({ value: uf, label: uf })), ...(focused.unknownStates ? [{ value: 'unknown', label: 'Sem UF identificada' }] : [])]} /></div>
        <div className="executive-members" role="region" aria-label="Gerentes da carteira executiva">{memberRows.slice((page - 1) * 25, page * 25).map(key => { const manager = identities.get(key)!, row = stats.get(key)!;
          return <button type="button" key={key} aria-label={`Detalhar gerente ${manager.name} na carteira executiva`} onClick={() => onManager(key)}><span><strong>{manager.name}</strong><small>{manager.person}</small></span><span>{row.agencies} agências · {row.stores} lojas</span><span>{number(row.credit, true)}<small>Crédito médio mensal</small></span><ChevronRight size={14} /></button>;
        })}</div>
        {!memberRows.length && <p className="executive-note">Nenhum gerente neste recorte.</p>}
        {pages > 1 && <div className="territory-state-pagination"><button type="button" disabled={page <= 1} onClick={() => change({ page: page - 1 })}>Anterior</button>{page} de {pages}<button type="button" disabled={page >= pages} onClick={() => change({ page: page + 1 })}>Próxima</button></div>}
      </> : <div className="executive-groups">{proposal.groups.map(group => <article key={group.id} style={{ borderTopColor: group.color }}>
        <header><h4><i style={{ background: group.color }} />{group.name}</h4><button type="button" aria-label={`Ver ${group.name} no mapa`} onClick={() => onMap(group.id)}><MapIcon size={14} /></button></header>
        <button className="executive-group-content" type="button" aria-label={`Abrir ${group.name}`} onClick={() => change({ focused: group.id, search: '', stateUf: 'all' })}>
          <dl><div><dt>Gerentes</dt><dd>{group.totals.managers}</dd></div><div><dt>Agências</dt><dd>{group.totals.agencies}</dd></div><div><dt>Lojas</dt><dd>{number(group.totals.stores)}</dd></div></dl>
          <div className="executive-load-bar" title="Carga em lojas comparada à maior carteira"><span style={{ width: `${100 * group.totals.stores / Math.max(1, ...proposal.groups.map(item => item.totals.stores))}%`, background: group.color }} /></div>
          <div className="executive-group-secondary"><span>{input.productionAvailable ? number(group.totals[highlightMetric], highlightMetric === 'credit') : 'Indisponível'}<small>{input.productionAvailable ? `${simulationMetricLabels[highlightMetric]} · média mensal` : 'Produção'}</small></span><span>{number(group.spanKm)} km<small>Maior distância entre sedes</small></span></div>
          <p>{group.states.join(' · ') || 'UF das sedes não identificada'}{group.unknownStates > 0 && ` · ${group.unknownStates} sem UF`}</p>
          {group.warnings.map(warning => <small className="executive-geographic-warning" key={warning}><TriangleAlert size={12} />{warning}</small>)}
          <span className="executive-drill"><Users size={12} />Explorar gerentes, agências e lojas<ChevronRight size={13} /></span>
        </button>
      </article>)}</div>}
      <p className="executive-note">Referência de equipe: {number(totals.managers / proposal.groups.length)} gerentes por carteira · mínimo de {proposal.minimumManagers} e máximo de {proposal.maximumManagers}. Equipe e lojas entram sempre no equilíbrio; critérios selecionados: {proposal.criteria.join(' · ')}. Análise de separação de núcleos: ligações maiores que {number(proposal.separationThresholdKm)} km (limiar de análise, não limite de atendimento). A referência geográfica não cria uma nova sede.</p>
    </>}
  </section>;
}
