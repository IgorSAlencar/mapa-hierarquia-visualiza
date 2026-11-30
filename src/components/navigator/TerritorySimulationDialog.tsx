import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Download, Loader2, Map, Play, Scale, Shuffle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { fetchTerritorySimulation, type TerritoryData } from '@/lib/territoryApi';
import { simulationMetricLabels, type SimulationData, type SimulationMetric, type SimulationOptions, type SimulationResult } from '@/lib/territorySimulation';
import './TerritorySimulationDialog.css';
import TerritorySimulationManagement from './TerritorySimulationManagement';

interface Props {
  base: TerritoryData; ga: string[]; coord: string[]; initialSelected: number[]; onClose: () => void;
  onPreview: (data: TerritoryData, input: SimulationData, result: SimulationResult, managerKey?: number) => void;
}
const number = (value: number | null | undefined, decimals = 0) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
const km = (value: number | null) => value == null ? '—' : `${number(value, 1)} km`;
const period = (value: number) => `${String(value % 100).padStart(2, '0')}/${Math.floor(value / 100)}`;
const tabs = ['Resumo', 'Gerentes', 'Movimentações', 'Mapa'] as const;

export default function TerritorySimulationDialog({ base, ga, coord, initialSelected, onClose, onPreview }: Props) {
  const query = useQuery({ queryKey: ['territory-simulation', base.generatedAt, ga, coord],
    queryFn: ({ signal }) => fetchTerritorySimulation(ga, coord, signal), staleTime: 5 * 60_000, retry: false });
  const [selected, setSelected] = useState(initialSelected);
  const [metrics, setMetrics] = useState<SimulationMetric[]>(['stores', 'credit', 'business']);
  const [priority, setPriority] = useState(60), [preserve, setPreserve] = useState(25);
  const [radius, setRadius] = useState(''), [relocate, setRelocate] = useState(false);
  const [busy, setBusy] = useState(false), [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<{ result: SimulationResult; preview: TerritoryData } | null>(null);
  const [tab, setTab] = useState<typeof tabs[number]>('Resumo');
  const [managerFocus, setManagerFocus] = useState<number | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    const input = query.data;
    if (!input) return;
    worker.current?.terminate(); worker.current = null; setBusy(false); setOutput(null); setError(null);
    setManagerFocus(null);
    setSelected(current => current.filter(key => input.managers.some(manager => manager.key === key && manager.seat)
      && input.agencies.some(agency => agency.owner === key && !agency.locked)));
    if (!input.productionAvailable) setMetrics(['stores']);
  }, [query.data]);
  const reset = () => { worker.current?.terminate(); worker.current = null; setBusy(false); setOutput(null); setError(null); setManagerFocus(null); };
  const eligible = query.data?.managers.filter(manager => manager.seat && query.data!.agencies.some(a => a.owner === manager.key && !a.locked)) ?? [];
  const run = () => {
    if (!query.data) return;
    reset(); setBusy(true);
    try {
      const task = new Worker(new URL('../../lib/territorySimulation.worker.ts', import.meta.url), { type: 'module' });
      worker.current = task;
      const options: SimulationOptions = { managerKeys: selected, metrics, priority, preserve, radiusKm: radius.trim() ? Number(radius.replace(',', '.')) : null, relocate };
      task.onmessage = ({ data }) => {
        if (worker.current !== task) return;
        setBusy(false); task.terminate(); worker.current = null;
        if (data.error) setError(data.error); else { setOutput(data); setTab('Resumo'); }
      };
      task.onerror = () => { if (worker.current !== task) return; reset(); setError('O cálculo foi interrompido. Tente novamente.'); };
      task.postMessage({ input: query.data, options, base: query.data.territory ?? base });
    } catch { reset(); setError('Não foi possível iniciar a simulação neste navegador.'); }
  };
  const exportResult = async () => {
    if (!output || !query.data) return;
    setExporting(true);
    try { const { downloadTerritorySimulation } = await import('@/lib/territorySimulationExport'); await downloadTerritorySimulation(query.data, output.result); }
    catch { setError('Não foi possível exportar o Excel. Tente novamente.'); }
    finally { setExporting(false); }
  };
  const result = output?.result;
  const input = query.data;
  const focusedManager = result && input && managerFocus != null ? input.managers.find(manager => manager.key === managerFocus) : null;
  const managerName = (key: number) => input?.managers.find(m => m.key === key)?.name ?? String(key);
  const moves = input?.agencies.filter(a => result?.assignments[a.id] != null && result.assignments[a.id] !== a.owner) ?? [];
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className={`territory-simulation${focusedManager ? ' territory-simulation--focused' : ''}`} aria-busy={busy}>
      <header className="territory-simulation__header">
        <span>{focusedManager ? <Building2 size={22} /> : <Shuffle size={22} />}</span><div><DialogTitle>{focusedManager ? `Gerência ${focusedManager.name}` : 'Simular redistribuição de carteira'}</DialogTitle>
          <DialogDescription>{focusedManager ? `${focusedManager.person || 'Gerente comercial'} · Explore a carteira, as agências e as lojas da proposta.` : 'Move agências inteiras com suas lojas ativas para equilibrar produção e raio de atuação. A carteira real permanece igual.'}</DialogDescription></div>
      </header>
      <div className="territory-simulation__body">
        {!focusedManager && <aside className="territory-simulation__config" aria-label="Configuração da simulação">
          {query.isPending && <p role="status"><Loader2 size={16} className="animate-spin" /> Carregando lojas e produção…</p>}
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
              <button key={metric} type="button" aria-pressed={metrics.includes(metric)} disabled={metric !== 'stores' && !input.productionAvailable}
                onClick={() => { reset(); setMetrics(current => current.includes(metric) ? current.filter(value => value !== metric) : [...current, metric]); }}>{simulationMetricLabels[metric]}</button>)}</div>
              <small>Equilibra o volume e a quantidade de lojas boas (P75 entre lojas com produção) de cada métrica.</small>
            </fieldset>
            <label className="territory-simulation__range">Prioridade<input aria-label="Prioridade de equilíbrio" type="range" min="0" max="100" step="5" value={priority} onChange={e => { reset(); setPriority(Number(e.target.value)); }} /><span><small>Proximidade</small><b>{priority}% equilíbrio</b><small>Equilíbrio</small></span></label>
            <label className="territory-simulation__range">Preservar carteira atual<input aria-label="Preservar carteira atual" type="range" min="0" max="100" step="5" value={preserve} onChange={e => { reset(); setPreserve(Number(e.target.value)); }} /><span><small>Livre</small><b>{preserve}%</b><small>Menos mudanças</small></span></label>
            <label className="territory-simulation__radius">Raio máximo (km)<input aria-label="Raio máximo (km)" inputMode="decimal" placeholder="Padrão: pior distância atual" value={radius} onChange={e => { reset(); setRadius(e.target.value); }} /></label>
            <div className="territory-simulation__relocate"><label htmlFor="simulation-relocate">Permitir mudar a sede<small>Sugere outra agência da carteira como sede</small></label><Switch id="simulation-relocate" checked={relocate} onCheckedChange={value => { reset(); setRelocate(value); }} /></div>
            <button className="territory-simulation__run" type="button" disabled={busy || selected.length < 2 || !metrics.length || !input.available} onClick={run}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Play size={17} />}{busy ? 'Simulando…' : 'Simular'}</button>
            {busy && <button type="button" className="territory-simulation__cancel" onClick={reset}>Cancelar cálculo</button>}
          </>}
        </aside>}
        <section className="territory-simulation__results" aria-label="Resultado da simulação" aria-live="polite">
          {error && <p role="alert" className="territory-simulation__warning">{error}</p>}
          {!result && <div className="territory-simulation__empty">{busy ? <Loader2 size={34} className="animate-spin" /> : <Scale size={34} />}<strong>{busy ? 'Calculando uma distribuição…' : 'Configure os critérios e clique em Simular'}</strong><p>As distâncias são em linha reta, da sede às lojas. O raio máximo é respeitado e nenhum gerente fica sem agência.</p></div>}
          {result && input && <>
            {!focusedManager && <>
            <div className="territory-simulation__actions"><span>Atual → Simulado</span><button type="button" disabled={exporting} onClick={() => void exportResult()}>{exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}Exportar Excel</button><button type="button" onClick={() => { onPreview(output!.preview, input, result); onClose(); }}><Map size={15} />Visualizar no mapa</button></div>
            <div className="territory-simulation__summary">{[
              ['Índice de equilíbrio', `${number(result.balanceBefore, 1)} → ${number(result.balanceAfter, 1)}`],
              ['Distância média', `${km(result.averageBefore)} → ${km(result.averageAfter)}`],
              ['Distância máxima', `${km(result.maximumBefore)} → ${km(result.maximumAfter)}`],
              ['Mudanças', `${number(result.movedAgencies)} agências · ${number(result.movedSeats)} sedes`],
            ].map(([label, value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
            <nav aria-label="Visualização da simulação">{tabs.map(name => <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</nav>
            </>}
            {!focusedManager && tab === 'Resumo' && <div className="territory-simulation__notes"><h3>Uma proposta para comparar</h3><p>Foram consideradas {number(result.before.reduce((n, row) => n + row.agencies, 0))} agências dos {result.before.length} gerentes participantes. Agências e suas lojas permanecem juntas.</p><p>Limite de distância: <strong>{km(result.radiusKm)}</strong>. O índice de equilíbrio vai de 0 a 100; valores mais altos indicam carteiras mais parecidas nos critérios escolhidos.</p><p>A proposta busca melhorar o equilíbrio e a proximidade de acordo com os pesos configurados. Pode manter a distribuição atual quando não encontrar uma alternativa melhor dentro dos limites.</p><p>Use “Visualizar no mapa” para explorar a proposta no mapa da aplicação e “Voltar à carteira atual” para sair da prévia.</p>{result.warnings.map(warning => <p className="territory-simulation__warning" key={warning}>{warning}</p>)}</div>}
            {(tab === 'Gerentes' || focusedManager) && <TerritorySimulationManagement input={input} result={result} base={base} focusedKey={managerFocus}
              onFocus={key => { setManagerFocus(key); setTab('Gerentes'); }} onMap={key => { onPreview(output!.preview, input, result, key); onClose(); }} />}
            {!focusedManager && tab === 'Movimentações' && <div className="territory-simulation__notes"><h3>{moves.length} agências mudam de gerente</h3>{moves.length === 0 && <p>As agências permanecem com os gerentes atuais.</p>}{moves.map(agency => <div className="territory-simulation__move" key={agency.id}><strong>{agency.id} · {agency.name}</strong><p>{managerName(agency.owner)} → {managerName(result.assignments[agency.id])}</p><small>{agency.stores.length} lojas ativas acompanham a agência</small></div>)}<h3>Sedes sugeridas</h3>{Object.entries(result.seatAgencies).length === 0 ? <p>Sedes atuais mantidas.</p> : Object.entries(result.seatAgencies).map(([key, id]) => <p key={key}>{managerName(Number(key))}: sede atual → {id} · {input.agencies.find(a => a.id === id)?.name}</p>)}</div>}
            {!focusedManager && tab === 'Mapa' && <div className="territory-simulation__maps"><SimulationSketch input={input} result={result} base={base} simulated={false} /><SimulationSketch input={input} result={result} base={base} simulated /><p>Esquema geográfico: linhas ligam sedes às agências. Círculos maiores destacam as agências movidas. Para explorar contornos e lojas, use “Visualizar no mapa”.</p></div>}
          </>}
        </section>
      </div>
    </DialogContent>
  </Dialog>;
}

function SimulationSketch({ input, result, base, simulated }: { input: SimulationData; result: SimulationResult; base: TerritoryData; simulated: boolean }) {
  const agencies = input.agencies.filter(a => result.assignments[a.id] != null && a.position);
  const positions = [...agencies.map(a => a.position!), ...input.managers.filter(m => result.seats[m.key]).flatMap(m => [m.seat!, result.seats[m.key]])];
  if (!positions.length) return <p>Não há coordenadas para o esquema.</p>;
  const left = Math.min(...positions.map(p => p[0])), right = Math.max(...positions.map(p => p[0]));
  const bottom = Math.min(...positions.map(p => p[1])), top = Math.max(...positions.map(p => p[1]));
  const cos = Math.cos((top + bottom) / 2 * Math.PI / 180);
  const scale = Math.min(340 / Math.max(.01, (right - left) * cos), 220 / Math.max(.01, top - bottom));
  const xy = (p: [number, number]) => [30 + (p[0] - left) * cos * scale, 250 - (p[1] - bottom) * scale];
  return <figure><figcaption>{simulated ? 'Proposta simulada' : 'Carteira atual'}</figcaption><svg viewBox="0 0 400 280" role="img" aria-label={simulated ? 'Mapa esquemático simulado' : 'Mapa esquemático atual'}>{agencies.map(agency => {
    const key = simulated ? result.assignments[agency.id] : agency.owner;
    const seat = simulated ? result.seats[key] : input.managers.find(m => m.key === key)?.seat;
    if (!seat) return null;
    const [x, y] = xy(agency.position!), [sx, sy] = xy(seat);
    const color = base.items.find(item => item.chaveSupervisao === key)?.color ?? '#CC092F';
    const moved = agency.owner !== result.assignments[agency.id];
    return <g key={agency.id}><line x1={sx} y1={sy} x2={x} y2={y} stroke={color} opacity=".3" /><circle cx={x} cy={y} r={moved ? 4 : 2} fill={color}><title>{agency.name} · {input.managers.find(m => m.key === key)?.name}</title></circle></g>;
  })}{input.managers.filter(m => result.seats[m.key]).map(manager => { const [x, y] = xy(simulated ? result.seats[manager.key] : manager.seat!); return <rect key={manager.key} x={x - 4} y={y - 4} width="8" height="8" fill={base.items.find(i => i.chaveSupervisao === manager.key)?.color}><title>Sede · {manager.name}</title></rect>; })}</svg></figure>;
}
