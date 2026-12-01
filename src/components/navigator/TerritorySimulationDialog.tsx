import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Building2, Download, Loader2, Map, MapPin, Play, Scale, Shuffle, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { fetchTerritorySimulation, type TerritoryData, type TerritorySimulationView } from '@/lib/territoryApi';
import { simulationMetricLabels, simulationBreakEvenAvailable, type SimulationData, type SimulationMetric, type SimulationOptions, type SimulationResult } from '@/lib/territorySimulation';
import { ACCOUNTING_BREAK_EVEN_TARGET, BUSINESS_BREAK_EVEN_TARGET } from '../../../shared/storeBreakEven.js';
import './TerritorySimulationDialog.css';
import TerritorySimulationManagement from './TerritorySimulationManagement';
import TerritorySimulationComparisonMap from './TerritorySimulationComparisonMap';
import { simulationCoordinateOutliers } from '@/lib/territorySimulationCoordinates';
import TerritorySimulationQualityReview from './TerritorySimulationQualityReview';
import TerritoryCoordinateReview from './TerritoryCoordinateReview';
import TerritorySimulationHelp from './TerritorySimulationHelp';
import TerritoryBalanceHelp from './TerritoryBalanceHelp';

interface Props {
  base: TerritoryData; scopeKey: string; ga: string[]; coord: string[]; initialSelected: number[]; onClose: () => void;
  onPreview: (data: TerritoryData, input: SimulationData, result: SimulationResult, managerKey?: number, view?: TerritorySimulationView) => void;
}
const number = (value: number | null | undefined, decimals = 0) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
const km = (value: number | null) => value == null ? '—' : `${number(value, 1)} km`;
const period = (value: number) => `${String(value % 100).padStart(2, '0')}/${Math.floor(value / 100)}`;
const tabs = ['Resumo', 'Gerentes', 'Movimentações', 'Mapa'] as const;
const TerritoryRegionalImpactDialog = lazy(() => import('./TerritoryRegionalImpactDialog'));

export default function TerritorySimulationDialog({ base, scopeKey, ga, coord, initialSelected, onClose, onPreview }: Props) {
  // Keep calculation, details, export and map on the same input throughout this session.
  const [input, setInput] = useState<SimulationData | null>(null);
  const query = useQuery({ queryKey: ['territory-simulation', scopeKey, base.generatedAt, ga, coord],
    queryFn: ({ signal }) => fetchTerritorySimulation(ga, coord, signal), enabled: input === null,
    staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false });
  const [selected, setSelected] = useState(initialSelected);
  const [metrics, setMetrics] = useState<SimulationMetric[]>(['stores', 'credit', 'business']);
  const [priority, setPriority] = useState(60), [preserve, setPreserve] = useState(25);
  const [radius, setRadius] = useState(''), [relocate, setRelocate] = useState(false);
  const [reduceManagers, setReduceManagers] = useState(false), [minimumManagers, setMinimumManagers] = useState('');
  const [maximumManagers, setMaximumManagers] = useState('');
  const [tolerance, setTolerance] = useState('20'), [protectedKeys, setProtectedKeys] = useState<number[]>([]);
  const [ignoreOutliers, setIgnoreOutliers] = useState(true);
  const [coordinateReviewOpen, setCoordinateReviewOpen] = useState(false);
  const [busy, setBusy] = useState(false), [exporting, setExporting] = useState(false);
  const [exportRoutesProgress, setExportRoutesProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<{ result: SimulationResult; preview: TerritoryData } | null>(null);
  const [tab, setTab] = useState<typeof tabs[number]>('Resumo');
  const [managerFocus, setManagerFocus] = useState<number | null>(null);
  const [regionalImpactOpen, setRegionalImpactOpen] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    if (input || !query.data) return;
    const snapshot = query.data;
    setInput(snapshot);
    setSelected(current => current.filter(key => snapshot.managers.some(manager => manager.key === key && manager.seat)
      && snapshot.agencies.some(agency => agency.owner === key && !agency.locked)));
    if (!snapshot.productionAvailable) setMetrics(['stores']);
  }, [input, query.data]);
  const reset = () => { worker.current?.terminate(); worker.current = null; setBusy(false); setOutput(null); setError(null); setManagerFocus(null); setRegionalImpactOpen(false); };
  const eligible = input?.managers.filter(manager => manager.seat && input.agencies.some(a => a.owner === manager.key && !a.locked)) ?? [];
  const run = () => {
    if (!input) return;
    reset(); setCoordinateReviewOpen(false); setBusy(true);
    try {
      const task = new Worker(new URL('../../lib/territorySimulation.worker.ts', import.meta.url), { type: 'module' });
      worker.current = task;
      const options: SimulationOptions = { managerKeys: selected, metrics, priority, preserve, radiusKm: radius.trim() ? Number(radius.replace(',', '.')) : null, relocate,
        reduceManagers, minimumManagers: minimumManagers.trim() ? Number(minimumManagers) : undefined,
        maximumManagers: maximumManagers.trim() ? Number(maximumManagers) : undefined, storeTolerancePercent: tolerance.trim() ? Number(tolerance) : NaN,
        protectedManagerKeys: protectedKeys.filter(key => selected.includes(key)), ignoreCoordinateOutliers: ignoreOutliers };
      task.onmessage = ({ data }) => {
        if (worker.current !== task) return;
        setBusy(false); task.terminate(); worker.current = null;
        if (data.error) setError(data.error); else { setOutput(data); setTab('Resumo'); }
      };
      task.onerror = () => { if (worker.current !== task) return; reset(); setError('O cálculo foi interrompido. Tente novamente.'); };
      task.postMessage({ input, options, base: input.territory ?? base });
    } catch { reset(); setError('Não foi possível iniciar a simulação neste navegador.'); }
  };
  const exportResult = async () => {
    if (!output || !input) return;
    setExporting(true); setExportRoutesProgress(null);
    try { const { downloadTerritorySimulation } = await import('@/lib/territorySimulationExport'); await downloadTerritorySimulation(input, output.result,
      (completed, total) => setExportRoutesProgress(`Rotas de carro: ${completed} de ${total}`)); }
    catch { setError('Não foi possível exportar o Excel. Tente novamente.'); }
    finally { setExporting(false); setExportRoutesProgress(null); }
  };
  const result = output?.result;
  const coordinateReview = useMemo(() => input ? simulationCoordinateOutliers(input, selected) : [], [input, selected]);
  const breakEvenAvailable = useMemo(() => input ? simulationBreakEvenAvailable(input) : false, [input]);
  const focusedManager = result && input && managerFocus != null ? input.managers.find(manager => manager.key === managerFocus) : null;
  const mapExpanded = Boolean(result && tab === 'Mapa' && !focusedManager);
  const managerName = (key: number) => input?.managers.find(m => m.key === key)?.name ?? String(key);
  const moves = input?.agencies.filter(a => result?.assignments[a.id] != null && result.assignments[a.id] !== a.owner) ?? [];
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className={`territory-simulation${focusedManager ? ' territory-simulation--focused' : ''}${mapExpanded ? ' territory-simulation--map' : ''}`} aria-busy={busy}>
      <header className="territory-simulation__header">
        <span>{focusedManager ? <Building2 size={22} /> : <Shuffle size={22} />}</span><div><DialogTitle>{focusedManager ? `Gerência ${focusedManager.name}` : 'Simular redistribuição de carteira'}</DialogTitle>
          <DialogDescription>{focusedManager ? `${focusedManager.person || 'Gerente comercial'} · Explore a carteira, as agências e as lojas da proposta.` : 'Move agências inteiras com suas lojas ativas para equilibrar produção e raio de atuação. A carteira real permanece igual.'}</DialogDescription></div>
        <TerritorySimulationHelp settings={{ periods: input?.productionPeriods, metrics, priority, preserve, radius, relocate, reduceManagers,
          minimumManagers: minimumManagers.trim() ? Number(minimumManagers) : null,
          maximumManagers: maximumManagers.trim() ? Number(maximumManagers) : null, tolerance, ignoreOutliers }} />
      </header>
      <div className="territory-simulation__body">
        {!focusedManager && !mapExpanded && <aside className="territory-simulation__config" aria-label="Configuração da simulação">
          {query.isPending && <SimulationLoadingConfiguration />}
          {query.isError && <div role="alert"><p>{query.error.message}</p><button type="button" onClick={() => void query.refetch()}>Tentar novamente</button></div>}
          {input && <>
            <p className="territory-simulation__basis">Produção: média mensal de {input.productionPeriods.map(period).join(' e ')}, na mesma base do Mapa de Produção.<br />{number(input.managers.length)} gerentes · {number(input.agencies.length)} agências · {number(input.agencies.reduce((n, a) => n + a.stores.length, 0))} lojas ativas.</p>
            <p className="territory-simulation__basis mt-2">Lojas consideradas: <strong>Tradicional e Ilha ativas</strong>.</p>
            {!input.productionAvailable && <p className="territory-simulation__warning">Produção incompleta. O critério Lojas ativas continua disponível.</p>}
            <fieldset><legend>Gerentes participantes</legend>
              <div className="territory-simulation__tools"><button type="button" onClick={() => { reset(); setSelected(eligible.map(m => m.key)); }}>Todos</button><button type="button" onClick={() => { reset(); setSelected([]); }}>Limpar</button></div>
              <div className="territory-simulation__participants">{input.managers.map(manager => {
                const valid = eligible.some(m => m.key === manager.key);
                return <label key={manager.key} title={valid ? manager.person : 'Sede ausente ou nenhuma agência com vínculo único'}>
                  <input type="checkbox" disabled={!valid} checked={selected.includes(manager.key)} onChange={e => { reset(); setSelected(current => e.target.checked ? [...current, manager.key] : current.filter(key => key !== manager.key)); }} />
                  <i style={{ background: base.items.find(item => item.chaveSupervisao === manager.key)?.color }} /><span>{manager.name}{!valid && <small>Indisponível para simulação</small>}</span>
                </label>;
              })}</div>
              <small>{selected.length} selecionados</small>
              {selected.length < 2 && <small className="block">Selecione pelo menos dois gerentes para comparar carteiras.</small>}
            </fieldset>
            <fieldset><legend>Equilibrar por</legend><div className="territory-simulation__criteria">{(Object.keys(simulationMetricLabels) as SimulationMetric[]).map(metric =>
              <button key={metric} type="button" aria-pressed={metrics.includes(metric)} className={metric === 'breakEven' ? 'territory-simulation__criterion-wide' : undefined} disabled={metric !== 'stores' && !input.productionAvailable || metric === 'breakEven' && !breakEvenAvailable}
                onClick={() => { reset(); setMetrics(current => current.includes(metric) ? current.filter(value => value !== metric) : [...current, metric]); }}>{simulationMetricLabels[metric]}</button>)}</div>
              <small>Crédito e transações equilibram volume e lojas boas (P75). Lojas ativas e ponto de equilíbrio equilibram quantidades.</small>
              <small className="block">Ponto de equilíbrio: {ACCOUNTING_BREAK_EVEN_TARGET} transações contábeis ou {BUSINESS_BREAK_EVEN_TARGET} de negócio por mês. Usa a média mensal de lojas que atingiram a regra nos dois meses.</small>
              {!breakEvenAvailable && input.productionAvailable && <small className="block">Atualize os dados da simulação para habilitar o ponto de equilíbrio.</small>}
            </fieldset>
            <label className="territory-simulation__range">Prioridade<input aria-label="Prioridade de equilíbrio" type="range" min="0" max="100" step="5" value={priority} onChange={e => { reset(); setPriority(Number(e.target.value)); }} /><span><small>Proximidade</small><b>{priority}% equilíbrio</b><small>Equilíbrio</small></span></label>
            <label className="territory-simulation__range">Preservar carteira atual<input aria-label="Preservar carteira atual" type="range" min="0" max="100" step="5" value={preserve} onChange={e => { reset(); setPreserve(Number(e.target.value)); }} /><span><small>Livre</small><b>{preserve}%</b><small>Menos mudanças</small></span></label>
            <label className="territory-simulation__radius">Raio máximo (km)<input aria-label="Raio máximo (km)" inputMode="decimal" placeholder="Padrão: pior distância atual" value={radius} onChange={e => { reset(); setRadius(e.target.value); }} /></label>
            <div className="territory-simulation__options" role="group" aria-label="Opções da simulação">
              <SimulationOption id="simulation-relocate" icon={<Building2 size={14} />} title="Permitir mudar a sede" description="Sugere outra agência da carteira" checked={relocate} onChange={value => { reset(); setRelocate(value); }} />
              <SimulationOption id="simulation-outliers" icon={<MapPin size={14} />} title="Desconsiderar coordenadas suspeitas" description={`${coordinateReview.length} ${coordinateReview.length === 1 ? 'loja sinalizada' : 'lojas sinalizadas'} · revisar no mapa`} checked={ignoreOutliers}
                onReview={() => { setManagerFocus(null); setCoordinateReviewOpen(true); }} onChange={value => { reset(); setIgnoreOutliers(value); setCoordinateReviewOpen(true); }} />
              <SimulationOption id="simulation-reduce" icon={<Users size={14} />} title="Permitir redução de gerências" description="Dentro da mesma Ger. Gestão" checked={reduceManagers} onChange={value => { reset(); setReduceManagers(value); }} />
            </div>
            {reduceManagers && <fieldset className="territory-simulation__consolidation"><legend>Limites da consolidação</legend>
              <label className="territory-simulation__radius">Mínimo de gerências na proposta <small>(opcional)</small><input aria-label="Mínimo de gerências na proposta" type="number" min="1" max={selected.length} step="1" value={minimumManagers} placeholder="Automático" onChange={e => { reset(); setMinimumManagers(e.target.value); }} /></label>
              <label className="territory-simulation__radius">Máximo de gerências na proposta <small>(opcional)</small><input aria-label="Máximo de gerências na proposta" type="number" min="1" max={selected.length} step="1" value={maximumManagers} placeholder="Sem teto adicional" onChange={e => { reset(); setMaximumManagers(e.target.value); }} /></label>
              <small>Os limites valem para as gerências selecionadas. Em branco, a busca reduz até onde for viável. Com máximo informado, busca ficar dentro desse teto sem ficar abaixo do mínimo.</small>
              <label className="territory-simulation__radius">Tolerância acima da média (%)<input aria-label="Tolerância acima da média (%)" type="number" min="0" max="100" value={tolerance} onChange={e => { reset(); setTolerance(e.target.value); }} /></label>
              <small>Total de lojas da Ger. Gestão no escopo ÷ gerências que permanecerem, incluindo as não participantes. O limite é essa média + tolerância, arredondado para cima. Agências são transferidas inteiras.</small>
              <details><summary>Gerências que precisam permanecer</summary><div className="territory-simulation__participants">{eligible.filter(manager => selected.includes(manager.key)).map(manager => <label key={manager.key}><input type="checkbox" checked={protectedKeys.includes(manager.key)} onChange={e => { reset(); setProtectedKeys(current => e.target.checked ? [...current, manager.key] : current.filter(key => key !== manager.key)); }} />{manager.name}</label>)}</div></details>
            </fieldset>}
            <button className="territory-simulation__run" type="button" disabled={busy || selected.length < 2 || !metrics.length || !input.available} onClick={run}>{busy ? <SimulationSpinner size={17} /> : <Play size={17} />}{busy ? 'Simulando…' : 'Simular'}</button>
            {busy && <button type="button" className="territory-simulation__cancel" onClick={reset}>Cancelar cálculo</button>}
          </>}
        </aside>}
        <section className="territory-simulation__results" aria-label={coordinateReviewOpen ? 'Revisão das coordenadas' : 'Resultado da simulação'} aria-live="polite">
          {exporting && exportRoutesProgress && <p role="status" className="px-3 py-2 text-xs text-slate-500">Preparando Excel · {exportRoutesProgress}</p>}
          {error && <p role="alert" className="territory-simulation__warning">{error}</p>}
          {query.isPending && <div className="territory-simulation__loading" role="status">
            <div className="territory-simulation__loading-content">
              <span className="territory-simulation__loading-icon"><SimulationSpinner size={23} /></span>
              <span className="territory-simulation__loading-eyebrow">PREPARANDO A SIMULAÇÃO</span>
              <h3>Carregando lojas e produção…</h3>
              <p>Estamos reunindo a carteira das gerências e a produção dos dois meses para você configurar a redistribuição.</p>
              <div className="territory-simulation__loading-scope"><span>Tradicional e Ilha</span><span>Média de dois meses</span></div>
              <small>Os critérios estarão disponíveis assim que os dados forem carregados.</small>
            </div>
          </div>}
          {coordinateReviewOpen && input && <TerritoryCoordinateReview input={input} suspects={coordinateReview} ignored={ignoreOutliers} onBack={() => setCoordinateReviewOpen(false)} />}
          {!coordinateReviewOpen && !result && !query.isPending && <div className="territory-simulation__empty">{busy ? <SimulationSpinner size={34} /> : <Scale size={34} />}<strong>{busy ? 'Calculando uma distribuição…' : query.isError && !input ? 'Não foi possível preparar a simulação' : 'Configure os critérios e clique em Simular'}</strong><p>{query.isError && !input ? 'Use “Tentar novamente” para carregar os dados da carteira.' : 'As distâncias são em linha reta, da sede às lojas. O raio máximo é respeitado; a redução de gerências depende dos limites configurados.'}</p></div>}
          {!coordinateReviewOpen && result && input && <>
            {!focusedManager && <>
            <div className="territory-simulation__actions"><span>Atual → Simulado</span><button type="button" onClick={() => setRegionalImpactOpen(true)}><BarChart3 size={15} />Análise regional</button><button type="button" disabled={exporting} onClick={() => void exportResult()}>{exporting ? <SimulationSpinner size={15} /> : <Download size={15} />}Exportar Excel</button><button type="button" onClick={() => { onPreview(output!.preview, input, result); onClose(); }}><Map size={15} />Visualizar no mapa</button></div>
            <div className="territory-simulation__summary">{[
              ['Índice de equilíbrio', `${number(result.balanceBefore, 1)} → ${number(result.balanceAfter, 1)}`],
              ['Distância média', `${km(result.averageBefore)} → ${km(result.averageAfter)}`],
              ['Distância máxima', `${km(result.maximumBefore)} → ${km(result.maximumAfter)}`],
              ['Mudanças', `${number(result.movedAgencies)} agências · ${number(result.movedSeats)} sedes`],
              ...(result.options.reduceManagers ? [['Gerências', `${result.before.length} → ${result.activeManagerKeys.length} · ${result.removedManagerKeys.length} absorvidas`]] : []),
            ].map(([label, value]) => <div key={label}><div className="territory-simulation__summary-label"><small>{label}</small>{label === 'Índice de equilíbrio' && <TerritoryBalanceHelp before={result.balanceBefore} after={result.balanceAfter} consolidated={Boolean(result.options.reduceManagers)} />}</div><strong>{value}</strong></div>)}</div>
            <nav aria-label="Visualização da simulação">{tabs.map(name => <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</nav>
            </>}
            {!focusedManager && tab === 'Resumo' && <div className="territory-simulation__notes"><h3>Uma proposta para comparar</h3><p>Foram consideradas {number(result.before.reduce((n, row) => n + row.agencies, 0))} agências dos {result.before.length} gerentes participantes. Agências e suas lojas permanecem juntas.</p><p>Limite de distância: <strong>{km(result.radiusKm)}</strong>. O índice de equilíbrio vai de 0 a 100; valores mais altos indicam carteiras mais parecidas nos critérios escolhidos.</p><p>A proposta busca melhorar o equilíbrio e a proximidade de acordo com os pesos configurados. Pode manter a distribuição atual quando não encontrar uma alternativa melhor dentro dos limites.</p><p>Use “Visualizar no mapa” para explorar a proposta no mapa da aplicação e “Voltar à carteira atual” para sair da prévia.</p>{result.warnings.map(warning => <p className="territory-simulation__warning" key={warning}>{warning}</p>)}</div>}
            {(tab === 'Gerentes' || focusedManager) && <TerritorySimulationManagement input={input} result={result} base={base} focusedKey={managerFocus}
              onFocus={key => { setManagerFocus(key); setTab('Gerentes'); }} onMap={key => { onPreview(output!.preview, input, result, key); onClose(); }} />}
            {!focusedManager && tab === 'Resumo' && <div className="territory-simulation__notes">
              {result.options.reduceManagers && <><h3>Consolidação por Ger. Gestão</h3><p>{result.before.length} gerências atuais → {result.activeManagerKeys.length} na proposta. A redução respeita o raio e a média de lojas por Ger. Gestão com {result.options.storeTolerancePercent ?? 20}% de tolerância.</p>
                <p>Limites dos participantes: mínimo {result.options.minimumManagers ?? 'automático'} · máximo {result.options.maximumManagers ?? 'não informado'}.</p>
                {result.removedManagerKeys.map(key => <p key={key}><strong>{managerName(key)}</strong> seria absorvida. Destino das agências: {Array.from(new Set(moves.filter(agency => agency.owner === key).map(agency => managerName(result.assignments[agency.id])))).join(', ')}.</p>)}</>}
              <TerritorySimulationQualityReview input={input} result={result} onManager={key => { setManagerFocus(key); setTab('Gerentes'); }} />
            </div>}
            {!focusedManager && tab === 'Movimentações' && <div className="territory-simulation__notes"><h3>{moves.length} agências mudam de gerente</h3>{moves.length === 0 && <p>As agências permanecem com os gerentes atuais.</p>}{moves.map(agency => <div className="territory-simulation__move" key={agency.id}><strong>{agency.id} · {agency.name}</strong><p>{managerName(agency.owner)} → {managerName(result.assignments[agency.id])}</p><small>{agency.stores.length} lojas ativas acompanham a agência</small></div>)}<h3>Sedes sugeridas</h3>{Object.entries(result.seatAgencies).length === 0 ? <p>Sedes atuais mantidas.</p> : Object.entries(result.seatAgencies).map(([key, id]) => <p key={key}>{managerName(Number(key))}: sede atual → {id} · {input.agencies.find(a => a.id === id)?.name}</p>)}</div>}
            {!focusedManager && tab === 'Mapa' && <TerritorySimulationComparisonMap input={input} result={result} base={base} onManager={key => { setManagerFocus(key); setTab('Gerentes'); }} />}
          </>}
        </section>
      </div>
    </DialogContent>
    {regionalImpactOpen && input && result && <Suspense fallback={null}><TerritoryRegionalImpactDialog input={input} result={result} onClose={() => setRegionalImpactOpen(false)} onMap={key => { onPreview(output!.preview, input, result, key, 'compare'); onClose(); }} /></Suspense>}
  </Dialog>;
}

function SimulationOption({ id, icon, title, description, checked, onChange, onReview }: {
  id: string; icon: ReactNode; title: string; description: string; checked: boolean; onChange: (value: boolean) => void; onReview?: () => void;
}) {
  const content = <><span className="territory-simulation__option-icon" aria-hidden="true">{icon}</span><span className="territory-simulation__option-copy">{title}<small id={`${id}-description`}>{description}</small></span></>;
  return <div className="territory-simulation__option" data-enabled={checked}>
    {onReview ? <button type="button" className="territory-simulation__option-trigger" aria-label="Revisar lojas com coordenadas suspeitas" onClick={onReview}>{content}</button> : <label htmlFor={id}>{content}</label>}
    <Switch id={id} aria-label={title} aria-describedby={`${id}-description`} checked={checked} onCheckedChange={onChange}
      className="h-[18px] w-8 shrink-0 data-[state=checked]:bg-[#CC092F] focus-visible:ring-[#CC092F]/20 [&>span]:h-3.5 [&>span]:w-3.5 [&>span[data-state=checked]]:translate-x-3.5" />
  </div>;
}

function SimulationLoadingConfiguration() {
  return <div className="territory-simulation__loading-config" aria-hidden="true">
    <div className="territory-simulation__loading-caption"><SimulationSpinner size={15} /><span>Preparando a carteira</span></div>
    <div className="territory-simulation__skeleton-summary"><span className="territory-simulation__skeleton" /><span className="territory-simulation__skeleton" /></div>
    <div className="territory-simulation__skeleton-group"><span className="territory-simulation__skeleton-label territory-simulation__skeleton" /><div className="territory-simulation__skeleton-participants">{[0, 1, 2, 3].map(row => <div key={row}><i className="territory-simulation__skeleton" /><span className="territory-simulation__skeleton" /></div>)}</div></div>
    <div className="territory-simulation__skeleton-group"><span className="territory-simulation__skeleton-label territory-simulation__skeleton" /><div className="territory-simulation__skeleton-criteria">{[0, 1, 2, 3].map(row => <span className="territory-simulation__skeleton" key={row} />)}</div></div>
    <div className="territory-simulation__skeleton-group"><span className="territory-simulation__skeleton-label territory-simulation__skeleton" /><span className="territory-simulation__skeleton-range territory-simulation__skeleton" /></div>
    <div className="territory-simulation__skeleton-group"><span className="territory-simulation__skeleton-label territory-simulation__skeleton" /><span className="territory-simulation__skeleton-range territory-simulation__skeleton" /></div>
  </div>;
}

function SimulationSpinner({ size }: { size: number }) {
  return <span className="territory-simulation__spinner" style={{ width: size, height: size }} aria-hidden="true"><Loader2 size={size} /></span>;
}
