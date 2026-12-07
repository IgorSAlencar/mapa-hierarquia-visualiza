import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpDown, BarChart3, Car, Check, ChevronRight, Download, Info, Loader2, MapPin, Search, TriangleAlert, UserMinus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SelectField } from '@/components/ui/select-field';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { buildRegionalImpact, impactIndicators, impactLevelLabels, impactStatusLabels, regionalImpactRows, regionalSeatDistance, regionalSeatDistanceMethod, sortRegionalSeatKeys,
  type ImpactIndicatorKind, type ImpactLevel, type ImpactRegion, type RegionalImpactSort, type RegionalSeatFilter, type RegionalSeatSort } from '@/lib/territoryRegionalImpact';
import { loadTerritorySeatRoutes, simulationSeatRouteCandidates } from '@/lib/territorySeatRoutes';
import './TerritoryRegionalImpactDialog.css';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const period = (value: number) => `${String(value % 100).padStart(2, '0')}/${Math.floor(value / 100)}`;
const format = (value: number | null, kind: ImpactIndicatorKind = 'count') => value == null ? '—' : kind === 'currency'
  ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 })
  : `${value.toLocaleString('pt-BR', { maximumFractionDigits: kind === 'count' ? 0 : 1 })}${kind === 'km' ? ' km' : ''}`;
function Comparison({ before, after, kind = 'count' }: { before: number | null; after: number | null; kind?: ImpactIndicatorKind }) {
  const delta = before == null || after == null ? null : after - before;
  return <span className="tri-comparison"><span><span>{format(before, kind)}</span><ArrowRight size={11} aria-hidden="true" /><strong>{format(after, kind)}</strong></span>
    <small className={delta != null && kind === 'km' ? delta < -.05 ? 'tri-better' : delta > .05 ? 'tri-attention' : '' : ''}>
      {delta == null ? 'Sem comparação' : Math.abs(delta) < .00001 ? 'Sem variação' : `${delta > 0 ? '+' : '−'}${format(Math.abs(delta), kind)}${kind === 'index' ? ' pontos' : ''}`}
    </small></span>;
}

export default function TerritoryRegionalImpactDialog({ open = true, input, result, onClose, onMap, onExecutive }: { open?: boolean; input: SimulationData; result: SimulationResult; onClose: () => void; onMap: (managerKey: number) => void; onExecutive?: () => void }) {
  const report = useMemo(() => buildRegionalImpact(input, result), [input, result]);
  const indicators = useMemo(() => impactIndicators(report), [report]);
  const candidates = useMemo(() => simulationSeatRouteCandidates(input, result), [input, result]);
  const [routes, setRoutes] = useState<GeoJSON.FeatureCollection>(EMPTY), [routeLoading, setRouteLoading] = useState(candidates.length > 0);
  const [routeCompleted, setRouteCompleted] = useState(0), [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false), [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<ImpactLevel>('area'), [area, setArea] = useState('all'), [search, setSearch] = useState('');
  const [status, setStatus] = useState('all'), [sort, setSort] = useState<RegionalImpactSort>('attention'), [page, setPage] = useState(1);
  const [seatFilter, setSeatFilter] = useState<RegionalSeatFilter>('all');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [seatSort, setSeatSort] = useState<RegionalSeatSort>('distance-desc');
  const content = useRef<HTMLDivElement>(null), focusHeading = useRef<HTMLHeadingElement>(null);
  const byId = useMemo(() => new Map(report.regions.map(region => [region.id, region])), [report]);
  const areas = useMemo(() => report.regions.filter(region => region.level === 'area'), [report]);
  const focused = focusedId === 'all' ? report.overall : focusedId ? byId.get(focusedId) : null;
  const sortedSeatKeys = useMemo(() => sortRegionalSeatKeys(focused?.seatKeys ?? [], input, routes, seatSort), [focused, input, routes, seatSort]);
  const overallRoads = regionalSeatDistance(report.overall, routes);
  useEffect(() => {
    if (!candidates.length) { setRouteLoading(false); return; }
    const controller = new AbortController(); setRouteLoading(true); setRouteCompleted(0); setRoutes(EMPTY);
    void import('@/lib/mapboxDirections').then(({ fetchDrivingRoute }) => loadTerritorySeatRoutes(candidates,
      (key, coordinates) => fetchDrivingRoute(key, coordinates, { retryFailed: true }), {
        signal: controller.signal, onProgress: progress => { if (!controller.signal.aborted) { setRoutes(progress.data); setRouteCompleted(progress.completed); } },
      })).catch(() => { if (!controller.signal.aborted) setError('Não foi possível consultar as rotas de sede. Os indicadores regionais continuam disponíveis.'); })
      .finally(() => { if (!controller.signal.aborted) setRouteLoading(false); });
    return () => controller.abort();
  }, [candidates, attempt]);
  useEffect(() => { content.current?.scrollTo({ top: 0 }); if (focusedId) focusHeading.current?.focus({ preventScroll: true }); }, [focusedId]);
  const { rows: visible, counts: seatCounts, roads: regionalRoads } = useMemo(() => regionalImpactRows(report.regions, routes,
    { level, area, status, search, sort, seats: seatFilter }), [report, routes, level, area, status, search, sort, seatFilter]);
  const pages = Math.max(1, Math.ceil(visible.length / 25)), currentPage = Math.min(page, pages);
  const exportReport = async () => {
    setExporting(true); setError(null);
    try { const { downloadRegionalImpact } = await import('@/lib/territoryRegionalImpactExport'); await downloadRegionalImpact(input, result, routes); }
    catch { setError('Não foi possível exportar o relatório regional. Tente novamente.'); }
    finally { setExporting(false); }
  };
  const routeSummary = (node: ImpactRegion) => {
    const roads = regionalSeatDistance(node, routes);
    return <div className="tri-road-summary"><Car size={18} aria-hidden="true" /><div><strong>{roads.total ? `${roads.total} troca(s) de sede` : 'Sem troca de sede neste recorte'}</strong>
      {roads.total > 0 && <p>{roads.km == null ? 'Aguardando distâncias das sedes' : `${format(roads.km, 'km')} · ${regionalSeatDistanceMethod(node, routes)}`} · {roads.calculated} de {roads.total} distâncias calculadas</p>}
      {routeLoading && <p role="status">Consultando rotas de carro: {routeCompleted} de {candidates.length}…</p>}</div>
      {!routeLoading && (roads.calculated < roads.total || regionalSeatDistanceMethod(node, routes) !== 'de carro') && <button type="button" onClick={() => { setError(null); setRouteLoading(true); setAttempt(value => value + 1); }}>Tentar rotas novamente</button>}</div>;
  };
  const openNode = (id: string) => setFocusedId(id);
  return <Dialog open={open} onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="territory-regional-impact">
    <header className="tri-header"><span className="tri-header-icon"><BarChart3 size={23} /></span><div><DialogTitle>Análise de impacto regional</DialogTitle><DialogDescription>A mesma proposta, consolidada por região. Competência {period(report.period)}.</DialogDescription></div>
      <button type="button" className="tri-export" disabled={exporting || routeLoading} onClick={() => void exportReport()}>{exporting ? <span className="tri-spinner"><Loader2 size={15} /></span> : <Download size={15} />}{exporting ? 'Exportando…' : 'Exportar relatório'}</button></header>
    <div className="tri-content" ref={content}>
      {result.executiveProposal && <div className="tri-scope"><Info size={16} /><p>Esta análise usa as regiões da estrutura atual como referência. A organização executiva da proposta contém <strong>{result.executiveProposal.groups.length} carteiras de {result.executiveProposal.options.level === 'area' ? 'Ger. Gestão' : 'Ger. Comercial III'}</strong>. O outro nível não foi redesenhado.{onExecutive && <button type="button" className="ml-2 font-semibold text-red-800 underline" onClick={onExecutive}>Ver carteiras propostas</button>}</p></div>}
      {error && <p role="alert" className="tri-warning">{error}</p>}
      <div className="tri-scope"><Info size={16} aria-hidden="true" /><p><strong>{report.overall.before.managers} de {report.overall.universeCount} gerências do escopo carregado participam.</strong> Os indicadores consideram as agências participantes; as demais carteiras ficam fora desta comparação.{report.excludedSharedAgencies > 0 && ` ${report.excludedSharedAgencies} agência(s) com vínculo compartilhado ficaram fora da redistribuição.`}</p></div>
      {(report.overall.hierarchyIncomplete || report.missingManagerRows > 0) && <p className="tri-warning">A base contém informações de hierarquia ou resultados incompletos. Grupos sem identificação aparecem como não informados.</p>}
      {focused ? <>
        <div className="tri-detail-heading"><button type="button" onClick={() => setFocusedId(null)}><ArrowLeft size={14} />Voltar às regiões</button><small>{focused.level === 'all' ? 'CONSOLIDADO' : impactLevelLabels[focused.level]}</small><h3 ref={focusHeading} tabIndex={-1}>{focused.name}</h3><p>{focused.person || [focused.area, focused.coordination].filter(value => value && value !== focused.name).join(' · ')}</p>
          <span className="tri-status" data-impact={focused.status}>{impactStatusLabels[focused.status]}</span><p>{focused.before.managers} de {focused.universeCount} gerências participam · {focused.after.managers} participantes permanecem na proposta{focused.partial ? ' · participação parcial' : ''}.</p></div>
        <div className="tri-detail-grid"><div className="tri-comparison-table" tabIndex={0} aria-label="Indicadores do recorte regional"><table><thead><tr><th>Indicador</th><th>Atual</th><th>Proposta</th><th>Variação</th></tr></thead><tbody>
          {indicators.filter(indicator => focused.level !== 'manager' || indicator.key !== 'balance').map(indicator => {
            const before = indicator.value(focused.before), after = indicator.value(focused.after), delta = before == null || after == null ? null : after - before;
            return <tr key={indicator.key}><th scope="row">{indicator.label}{indicator.kind === 'km' && <small>Linha reta</small>}</th><td>{format(before, indicator.kind)}</td><td><strong>{format(after, indicator.kind)}</strong></td><td>{delta == null ? '—' : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${format(Math.abs(delta), indicator.kind)}${indicator.kind === 'index' ? ' pontos' : ''}`}</td></tr>;
          })}
        </tbody></table></div><aside className="tri-detail-notes" aria-label="Leitura do impacto regional"><h4>O que mudou neste recorte</h4><ul>
          <li>{focused.movedAgencies} agência(s) mudam de responsável; {focused.received} recebidas de fora e {focused.ceded} cedidas para fora.</li>
          <li>{focused.absorbed} gerência(s) participantes absorvidas.</li><li>{focused.improvedManagers} gerência(s) com média de distância menor; {focused.worsenedManagers} com média maior.</li>
          <li>{focused.overCapacity == null ? 'Limite de capacidade por carteira não aplicado neste recorte.' : `${focused.overCapacity} carteira(s) acima do limite de lojas configurado na proposta, incluindo os vínculos fixos.`}</li>
          <li>{focused.flaggedCoordinates} coordenada(s) suspeitas na carteira atual; {focused.excludedCoordinates} fora dos cálculos de distância.</li>
          {focused.reasons.map(reason => <li key={reason}>{reason}.</li>)}
        </ul>{focused.after.managers === 1 && <p className="tri-warning">Com uma única gerência, o índice não demonstra distribuição de carga entre gerentes nem capacidade de atendimento.</p>}</aside></div>
        {routeSummary(focused)}
        {focused.seatKeys.length > 0 && <section aria-label="Trocas de sede do recorte"><div className="tri-seat-heading"><div><h4>Trocas de sede</h4><p>Clique em uma linha para comparar a gerência no mapa.</p></div>
          <SelectField aria-label="Ordenar trocas de sede" value={seatSort} onValueChange={value => setSeatSort(value as RegionalSeatSort)} options={[{ value: 'distance-desc', label: 'Maior distância' }, { value: 'distance-asc', label: 'Menor distância' }, { value: 'name', label: 'Nome A–Z' }]} /></div>
          <div className="tri-seat-list">{sortedSeatKeys.map(key => {
          const manager = input.managers.find(row => row.key === key)!, agency = input.agencies.find(row => row.id === result.seatAgencies[key]);
          const road = regionalSeatDistance({ ...focused, seatKeys: [key] }, routes);
          return <button type="button" key={key} aria-label={`Ver ${manager.name} no mapa`} onClick={() => onMap(key)}><strong>{manager.name}</strong><span>{[manager.seatAgencyId, manager.seatAgencyName].filter(Boolean).join(' - ') || 'Sede atual não informada'} <ArrowRight size={12} />{[result.seatAgencies[key], agency?.name].filter(Boolean).join(' - ')}</span><b>{road.km == null ? 'Sem coordenadas válidas' : `${format(road.km, 'km')} · ${regionalSeatDistanceMethod({ seatKeys: [key] }, routes)}`}<MapPin size={13} aria-hidden="true" /></b></button>;
        })}</div></section>}
        {report.regions.some(region => region.parentId === focused.id || focused.id === 'all' && region.level === 'area') && <section className="tri-children"><h4>Detalhar o próximo nível</h4>{report.regions.filter(region => region.parentId === focused.id || focused.id === 'all' && region.level === 'area').map(child => <button type="button" key={child.id} onClick={() => openNode(child.id)}><span><strong>{child.name}</strong><small>{child.before.managers} participantes · {child.after.stores} lojas na proposta</small></span><ChevronRight size={15} /></button>)}</section>}
      </> : <>
        <div className="tri-kpis">
          <article><small>Índice geral do simulador</small><Comparison kind="index" before={report.overall.before.balance} after={report.overall.after.balance} /></article>
          <article><small>Distância média · linha reta</small><Comparison kind="km" before={report.overall.before.averageKm} after={report.overall.after.averageKm} /></article>
          <article><small>Gerências participantes</small><Comparison before={report.overall.before.managers} after={report.overall.after.managers} /></article>
          <article><small>Esforço de reorganização</small><strong>{report.overall.movedAgencies} agências · {report.overall.seatKeys.length} sedes</strong><span>{report.overall.absorbed} gerências absorvidas</span></article>
        </div>
        <div className="tri-highlights"><span>{report.overall.improvedManagers} gerências com distância média menor</span><span className={report.overall.worsenedManagers ? 'tri-attention' : ''}><TriangleAlert size={13} />{report.overall.worsenedManagers} com média maior</span><button type="button" onClick={() => openNode('all')}>Ver consolidado completo <ChevronRight size={13} /></button></div>
        <div className="tri-toolbar"><div role="group" aria-label="Nível da análise regional">{(['area', 'coordination', 'manager'] as const).map(value => <button type="button" key={value} aria-pressed={level === value} onClick={() => { setLevel(value); setPage(1); }}>{impactLevelLabels[value]}</button>)}</div>
          <label className="tri-search"><Search size={15} /><input aria-label="Buscar região na análise" placeholder="Buscar região ou responsável…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
          <SelectField aria-label="Filtrar Gestão na análise" value={area} onValueChange={value => { setArea(value); setPage(1); }} options={[{ value: 'all', label: 'Todas as Gestões' }, ...areas.map(node => ({ value: node.id, label: node.name }))]} />
          <SelectField aria-label="Filtrar impacto regional" value={status} onValueChange={value => { setStatus(value); setPage(1); }} options={[{ value: 'all', label: 'Todos os impactos' }, ...Object.entries(impactStatusLabels).map(([value, label]) => ({ value, label }))]} />
          <SelectField aria-label="Ordenar impacto regional" value={sort} onValueChange={value => { setSort(value as RegionalImpactSort); setPage(1); }} options={[{ value: 'attention', label: 'Atenção primeiro' }, { value: 'seat-changes', label: 'Mais trocas de sede' }, { value: 'road-desc', label: 'Maior distância · sedes' }, { value: 'road-asc', label: 'Menor distância · sedes' }, { value: 'name', label: 'Nome A–Z' }, { value: 'distance', label: 'Maior média proposta' }, { value: 'stores', label: 'Mais lojas na proposta' }]} /></div>
        <div className="tri-seat-filters"><span>Sedes na proposta</span><div role="group" aria-label="Filtrar alterações de sede">{([
          ['all', 'Todas', null], ['changed', 'Com troca de sede', MapPin], ['maintained', 'Sem troca de sede', Check], ['absorbed', level === 'manager' ? 'Gerências absorvidas' : 'Com gerências absorvidas', UserMinus],
        ] as const).map(([value, label, Icon]) => <button type="button" key={value} aria-pressed={seatFilter === value} data-seat-filter={value} onClick={() => { setSeatFilter(value); setPage(1); }}>{Icon && <Icon size={12} aria-hidden="true" />}{label}<b>{seatCounts[value]}</b></button>)}</div></div>
        {(sort === 'road-desc' || sort === 'road-asc') && <p className="tri-sort-note">Distância entre a sede atual e a proposta: de carro ou, quando indisponível, em linha reta. Nos grupos, soma das trocas; distâncias incompletas ficam no final.</p>}
        <div className="tri-list-heading"><h3>Antes e depois por região</h3><span>{visible.length} resultados · Atual → Proposta</span></div>
        <div className="tri-regions-table" tabIndex={0} aria-label="Comparação do impacto regional"><table><thead><tr><th>Região e abrangência</th><th>Leitura</th><th aria-sort={sort === 'road-desc' ? 'descending' : sort === 'road-asc' ? 'ascending' : undefined}><button type="button" className="tri-sort-heading" aria-label="Ordenar sedes por distância" onClick={() => { setSort(sort === 'road-desc' ? 'road-asc' : 'road-desc'); setPage(1); }}>Sede · km<ArrowUpDown size={12} aria-hidden="true" /></button></th><th>Gerências</th><th>Lojas</th><th>Média · km</th><th>Máxima · km</th>{level !== 'manager' && <th>Equilíbrio</th>}<th>Mudanças</th></tr></thead><tbody>
          {visible.slice((currentPage - 1) * 25, currentPage * 25).map(node => {
            const roads = regionalRoads.get(node.id)!, changed = node.seatKeys.length > 0, absorbed = node.after.managers === 0;
            return <tr key={node.id} data-seat-change={changed}><th scope="row"><button type="button" aria-label={`Detalhar impacto de ${node.name}`} onClick={() => openNode(node.id)}><strong>{changed && <MapPin size={12} aria-hidden="true" />}{node.name}</strong><span>{node.level === 'manager' ? node.person : node.area !== node.name ? node.area : 'Ger. Gestão'}</span><small>{node.before.managers} de {node.universeCount} gerências · {node.partial ? 'parcial' : 'escopo completo'}</small></button></th>
            <td><span className="tri-status" data-impact={node.status}>{impactStatusLabels[node.status]}</span></td><td className="tri-regional-seat">{changed ? <>
              <button type="button" className="tri-seat-badge" data-seat-status="changed" aria-label={node.level === 'manager' ? `Comparar troca de sede de ${node.name} no mapa` : `Detalhar trocas de sede de ${node.name}`} onClick={() => node.level === 'manager' ? onMap(node.keys[0]) : openNode(node.id)}><MapPin size={12} aria-hidden="true" />{node.level === 'manager' ? 'Sede trocada' : `${roads.total} ${roads.total === 1 ? 'sede trocada' : 'sedes trocadas'}`}<ChevronRight size={11} aria-hidden="true" /></button>
              <strong>{roads.km == null ? routeLoading ? 'Calculando rota…' : 'Sem coordenadas válidas' : `${format(roads.km, 'km')}${roads.calculated < roads.total ? ' · parcial' : ''}`}</strong><small>{roads.km != null && `${regionalSeatDistanceMethod(node, routes)} · ${roads.calculated < roads.total ? `${roads.calculated} de ${roads.total} distâncias calculadas` : node.level === 'manager' ? 'Entre a sede atual e a proposta' : 'Soma das trocas de sede'}`}</small>
            </> : <span className="tri-seat-badge" data-seat-status={absorbed ? 'absorbed' : 'maintained'}>{absorbed ? <UserMinus size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}{absorbed ? node.level === 'manager' ? 'Gerência absorvida' : 'Gerências absorvidas' : node.level === 'manager' ? 'Sede mantida' : 'Sem troca de sede'}</span>}</td>
            <td><Comparison before={node.before.managers} after={node.after.managers} /></td><td><Comparison before={node.before.stores} after={node.after.stores} /></td><td><Comparison kind="km" before={node.before.averageKm} after={node.after.averageKm} /></td><td><Comparison kind="km" before={node.before.maximumKm} after={node.after.maximumKm} /></td>
            {level !== 'manager' && <td><Comparison kind="index" before={node.before.balance} after={node.after.balance} /></td>}<td><span>{node.movedAgencies} agências</span><small className="tri-cell-note">{node.absorbed} gerências absorvidas</small></td></tr>;
          })}
        </tbody></table></div>
        {!visible.length && <p className="tri-empty">Nenhuma região corresponde aos filtros.</p>}
        <div className="tri-pagination"><button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>{currentPage} de {pages}</span><button type="button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></div>
        {routeSummary(report.overall)}
        {overallRoads.total > 0 && <button type="button" className="tri-text-button" onClick={() => openNode('all')}>Ver trocas de sede por gerência</button>}
      </>}
      <footer className="tri-footnotes"><p>Produção: média de {report.productionPeriods.map(period).join(' e ')}. Valores redistribuídos não representam produção nova. Lojas boas usam o P75 da simulação.</p><p>O índice regional compara as gerências do recorte; não é somável entre regiões. A situação resume os indicadores comparáveis e não comprova o modelo ideal ou a capacidade operacional.</p><p>O total geral de transferências é único; uma agência pode aparecer na origem e no destino ao comparar regiões. Relatório somente de análise: a proposta e a carteira real permanecem iguais.</p></footer>
    </div>
  </DialogContent></Dialog>;
}
