import type { useTerritorySimulationManagementState } from '@/hooks/useTerritorySimulationManagementState';
import { useSimulationSeatDistances } from '@/hooks/useSimulationSeatDistances';
import { useEffect, useId, useMemo, useRef } from 'react';
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Building2, ChevronRight, Compass, MapPin, Search, Store, Users } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import type { TerritoryData } from '@/lib/territoryApi';
import { simulationMetricLabels, type SimulationData, type SimulationResult, type SimulationMetric } from '@/lib/territorySimulation';
import { agencyComparison, goodStoreMetrics, managerAgencies, managerSeatMovement, storeDistance, type AgencyMovement } from '@/lib/territorySimulationManagement';
import './TerritorySimulationManagement.css';

interface Props {
  state: ReturnType<typeof useTerritorySimulationManagementState>; input: SimulationData; result: SimulationResult; base: TerritoryData; focusedKey: number | null;
  onFocus: (key: number | null) => void; onMap: (key: number) => void;
  onReturnToStates?: () => void;
  onReturnToExecutive?: () => void;
}
const format = (value: number, decimals = 0) => value.toLocaleString('pt-BR', { maximumFractionDigits: decimals });
const valueText = (value: number | null, kind = '') => value == null ? '—' : kind === 'currency' || kind === 'currencyFull'
  ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: kind === 'currency' ? 'compact' : 'standard', maximumFractionDigits: kind === 'currency' ? 1 : 2 })
  : `${format(value, kind === 'km' || kind === 'quantity' ? 1 : 0)}${kind === 'km' ? ' km' : ''}`;
const movementLabels: Record<AgencyMovement, string> = { received: 'Recebida', ceded: 'Cedida', maintained: 'Mantida' };
const periodText = (period: number) => `${String(period % 100).padStart(2, '0')}/${Math.floor(period / 100)}`;
const initials = (name: string) => name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('');

export function ComparisonValue({ before, after, kind = '', label, tabular = false }: { before: number | null; after: number | null; kind?: string; label?: string; tabular?: boolean }) {
  const delta = before == null || after == null ? null : after - before;
  const changed = delta != null && Math.abs(delta) > .00001;
  const trend = !changed ? 'neutral' : kind === 'km' ? delta! < 0 ? 'better' : 'attention' : 'change';
  const deltaText = delta == null ? 'Sem distância calculada' : !changed ? 'Sem variação' : `${delta! > 0 ? '+' : '−'}${valueText(Math.abs(delta!), kind)}`;
  if (tabular) return <div className="tm-comparison tm-comparison--tabular" data-trend={trend}>
    {label && <span className="tm-comparison__label">{label}</span>}
    <dl className="tm-tabular-rows">
      <div><dt>Atual</dt><dd className="tm-tabular-current" title={before == null ? 'Sem dados' : String(before)}>{valueText(before, kind)}</dd></div>
      <div><dt>Simulado</dt><dd className="tm-tabular-proposed" title={after == null ? 'Sem dados' : String(after)}>{valueText(after, kind)}</dd></div>
      <div><dt>Variação</dt><dd><small className="tm-comparison__delta" title={deltaText}>{delta == null ? '—' : deltaText}</small></dd></div>
    </dl>
  </div>;
  return <div className="tm-comparison" data-trend={trend}>
    {label && <span className="tm-comparison__label">{label}</span>}
    <div className="tm-comparison__values"><span title={before == null ? 'Sem dados' : String(before)}>{valueText(before, kind)}</span><ArrowRight size={12} aria-hidden="true" /><strong title={after == null ? 'Sem dados' : String(after)}>{valueText(after, kind)}</strong></div>
    <small className="tm-comparison__delta">{deltaText}</small>
  </div>;
}

export default function TerritorySimulationManagement({ state, input, result, base, focusedKey, onFocus, onMap, onReturnToStates, onReturnToExecutive }: Props) {
  const { search, setSearch, filter, setFilter, sort, setSort, agencyId, setAgencyId, storeId, setStoreId, agencySearch, setAgencySearch, agencyFilter, setAgencyFilter, storeSearch, setStoreSearch, onlyGood, setOnlyGood, page, setPage } = state;
  const mainRef = useRef<HTMLDivElement>(null);
  const seatMovementId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasFocused = useRef(false);
  useEffect(() => {
    if (focusedKey != null || wasFocused.current) headingRef.current?.focus({ preventScroll: true });
    if (focusedKey != null) mainRef.current?.scrollTo({ top: 0 });
    wasFocused.current = focusedKey != null;
  }, [focusedKey, agencyId, storeId]);
  const agencyRows = useMemo(() => input.agencies.filter(agency => result.assignments[agency.id] != null).map(agency => agencyComparison(agency, input, result)), [input, result]);
  const seatRoutes = useSimulationSeatDistances(input, result, focusedKey == null);
  const managerRows = useMemo(() => result.after.map(after => {
    const before = result.before.find(row => row.key === after.key)!;
    const manager = input.managers.find(row => row.key === after.key)!;
    const agencies = managerAgencies(agencyRows, manager.key);
    return { manager, before, after, agencies, received: agencies.filter(row => row.movement === 'received').length,
      ceded: agencies.filter(row => row.movement === 'ceded').length, seatChanged: result.seatAgencies[manager.key] != null,
      seatMovement: managerSeatMovement(manager, result, seatRoutes.distances.get(manager.key)),
      seatDistancePending: seatRoutes.candidateKeys.has(manager.key) && !seatRoutes.completed.has(manager.key),
      seatDistanceSource: seatRoutes.sources.get(manager.key) === 'driving' ? 'driving' : 'fallback' };
  }), [input, result, agencyRows, seatRoutes.distances, seatRoutes.sources, seatRoutes.candidateKeys, seatRoutes.completed]);
  const name = (key: number) => input.managers.find(manager => manager.key === key)?.name ?? String(key);
  const hasBreakEven = result.before.some(row => row.breakEven != null);
  const productionMetrics: ('credit' | 'business' | 'accounting' | 'breakEven')[] = ['credit', 'business', 'accounting', ...(hasBreakEven ? ['breakEven' as const] : [])];
  const color = (key: number) => base.items.find(item => item.chaveSupervisao === key)?.color ?? '#cc092f';
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const filtered = managerRows.filter(row => normalize(`${row.manager.name} ${row.manager.person}`).includes(normalize(search))
    && (filter === 'all' || filter === 'changed' && (row.received + row.ceded > 0 || row.seatChanged)
      || filter === 'received' && row.received > 0 || filter === 'ceded' && row.ceded > 0 || filter === 'seat' && row.seatChanged
      || filter === 'absorbed' && result.removedManagerKeys.includes(row.manager.key)))
    .sort((a, b) => (sort === 'stores' ? b.after.stores - a.after.stores : sort === 'credit' ? b.after.credit - a.after.credit
      : sort === 'moves' ? b.received + b.ceded - a.received - a.ceded : sort === 'distance'
        ? ((b.before.averageKm ?? 0) - (b.after.averageKm ?? 0)) - ((a.before.averageKm ?? 0) - (a.after.averageKm ?? 0)) : 0)
      || a.manager.name.localeCompare(b.manager.name, 'pt-BR'));
  const focused = managerRows.find(row => row.manager.key === focusedKey);
  const agency = focused?.agencies.find(row => row.agency.id === agencyId);
  const store = agency?.agency.stores.find(row => row.id === storeId);
  const focusTop = () => { mainRef.current?.scrollTo({ top: 0 }); };
  const openManager = (key: number | null) => { setAgencyId(null); setStoreId(null); setAgencySearch(''); setStoreSearch(''); setAgencyFilter('all'); setOnlyGood(false); setPage(1); onFocus(key); focusTop(); };
  const openAgency = (id: string | null) => { setAgencyId(id); setStoreId(null); setStoreSearch(''); setOnlyGood(false); setPage(1); focusTop(); };
  const openStore = (id: string | null) => { setStoreId(id); focusTop(); };
  const basis = <>Média mensal de {input.productionPeriods.map(periodText).join(' e ')} · Tradicional e Ilha ativas</>;

  if (!focused) return <div className="territory-management" aria-label="Gestão das gerências">
    <div className="tm-heading"><div><span className="tm-eyebrow">VISÃO DE GESTÃO</span><h3 ref={headingRef} tabIndex={-1}>Impacto por gerência</h3><p>Abra uma gerência para explorar suas agências e lojas.</p></div><span className="tm-count"><Users size={14} />{filtered.length} de {managerRows.length} gerências</span></div>
    <div className="tm-toolbar"><label className="tm-search"><Search size={15} /><input aria-label="Buscar gerência na simulação" placeholder="Buscar gerência ou gerente…" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <SelectField aria-label="Ordenar comparação de gerências" value={sort} onValueChange={setSort} options={[{ value: 'distance', label: 'Maior redução de distância' }, { value: 'moves', label: 'Mais movimentações' }, { value: 'stores', label: 'Mais lojas na proposta' }, { value: 'credit', label: 'Maior crédito na proposta' }, { value: 'name', label: 'Nome A–Z' }]} /></div>
    <div className="tm-filters" role="group" aria-label="Filtrar impacto por gerência">{[['all', 'Todas'], ['changed', 'Com mudanças'], ['received', 'Recebem agências'], ['ceded', 'Cedem agências'], ['seat', 'Nova sede'], ...(result.options.reduceManagers ? [['absorbed', 'Absorvidas']] : [])].map(([value, label]) => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>
    <div className="tm-table-wrap"><table className="tm-table tm-manager-table"><thead><tr><th rowSpan={2} className="tm-identity-cell">Gerência e responsável</th><th colSpan={2}>Carteira</th><th colSpan={productionMetrics.length}>Produção média mensal</th><th colSpan={2}>Distância sede → lojas</th></tr><tr><th>Agências</th><th>Lojas ativas</th><th>Crédito</th><th>Trx. negócios</th><th>Trx. contábeis</th>{hasBreakEven && <th>Ativos no equilíbrio</th>}<th>Média</th><th>Máxima</th></tr></thead>
      <tbody>{filtered.map(row => <tr key={row.manager.key}>
        <th scope="row" className="tm-identity-cell"><button type="button" className="tm-manager-button" aria-label={`Focar gerência ${row.manager.name}`} aria-describedby={`${seatMovementId}-${row.manager.key}`} onClick={() => openManager(row.manager.key)}><span className="tm-avatar" style={{ background: color(row.manager.key) }}>{initials(row.manager.name)}</span><span><strong>{row.manager.name}</strong><small>{row.manager.person || 'Responsável não informado'}</small><span className="tm-movement-line">{result.removedManagerKeys.includes(row.manager.key) ? 'Absorvida na proposta · ' : ''}+{row.received} recebidas · −{row.ceded} cedidas</span>
          <span id={`${seatMovementId}-${row.manager.key}`} className="tm-seat-movement" data-seat-movement={row.seatMovement.status}
            data-distance-source={row.seatDistancePending ? 'loading' : row.seatDistanceSource}
            title={row.seatMovement.status === 'absorbed' ? 'Gerência absorvida, sem sede proposta.' : row.seatDistancePending ? 'Calculando a distância entre a sede atual e a proposta.' : row.seatMovement.distanceKm == null ? 'Coordenadas das sedes insuficientes para calcular o deslocamento.' : 'Deslocamento entre a sede atual e a proposta.'}>
            <MapPin size={12} aria-hidden="true" /><span>{row.seatMovement.status === 'absorbed' ? 'Sem sede na proposta' : row.seatMovement.status === 'maintained' ? 'Sede mantida' : row.seatMovement.status === 'unknown' ? 'Deslocamento indisponível' : <>
              Nova sede · <b>{row.seatDistancePending ? 'Calculando…' : row.seatMovement.distanceKm == null ? 'km indisponível' : row.seatMovement.distanceKm > 0 && row.seatMovement.distanceKm < .1 ? '< 0,1 km' : valueText(row.seatMovement.distanceKm, 'km')}</b>{!row.seatDistancePending && row.seatMovement.distanceKm != null && <span> · {row.seatDistanceSource === 'driving' ? 'de carro' : 'linha reta'}</span>}
            </>}</span>
          </span>
        </span><ChevronRight size={15} /></button></th>
        <td><ComparisonValue tabular label="Agências" before={row.before.agencies} after={row.after.agencies} /></td><td><ComparisonValue tabular label="Lojas ativas" before={row.before.stores} after={row.after.stores} /></td>
        {productionMetrics.map(metric => <td key={metric} className={metric === 'credit' ? 'tm-column-group-start' : undefined}><ComparisonValue tabular label={simulationMetricLabels[metric]} before={row.before[metric]} after={row.after[metric]} kind={metric === 'credit' ? 'currency' : 'quantity'} />{result.thresholds[metric] != null && <span className="tm-good"><span>Lojas boas</span><span>{row.before.good[metric]} <ArrowRight size={10} aria-hidden="true" /> <b>{row.after.good[metric]}</b></span></span>}</td>)}
        <td className="tm-column-group-start"><ComparisonValue tabular label="Km médio" before={row.before.averageKm} after={row.after.averageKm} kind="km" /></td><td><ComparisonValue tabular label="Km máximo" before={row.before.maximumKm} after={row.after.maximumKm} kind="km" /></td>
      </tr>)}</tbody></table></div>
    {filtered.length === 0 && <p className="tm-empty">Nenhuma gerência encontrada para esses filtros.</p>}
    <p className="tm-footnote">{basis}. Lojas boas: produção positiva igual ou superior ao P75 de cada critério selecionado.</p>
  </div>;

  const portfolio = focused.agencies.filter(row => (agencyFilter === 'all' || row.movement === agencyFilter)
    && normalize(`${row.agency.id} ${row.agency.name} ${name(row.agency.owner)} ${name(row.nextOwner)}`).includes(normalize(agencySearch)));
  const shops = agency?.agency.stores.filter(row => normalize(`${row.id} ${row.name} ${row.municipalityCode}`).includes(normalize(storeSearch))
    && (!onlyGood || goodStoreMetrics(row, result).length > 0)) ?? [];
  const pageCount = Math.max(1, Math.ceil(shops.length / 25));
  const pageIndex = Math.min(page, pageCount);
  const seatAgencyId = result.seatAgencies[focused.manager.key];
  const seatAgency = input.agencies.find(row => row.id === seatAgencyId);
  const absorbed = result.removedManagerKeys.includes(focused.manager.key);
  const limit = result.capacity.find(row => row.key === focused.manager.key);
  return <div className="territory-management territory-management--focused">
    <aside className="tm-focus-rail" aria-label="Navegação das gerências">
      <div className="tm-rail-navigation">
        {onReturnToStates && <button type="button" className="tm-return-states" onClick={onReturnToStates}><ArrowLeft size={14} aria-hidden="true" /><span>Voltar à distribuição por estado</span></button>}
        {onReturnToExecutive && <button type="button" className="tm-return-states" onClick={onReturnToExecutive}><ArrowLeft size={14} aria-hidden="true" /><span>Voltar à carteira executiva</span></button>}
        <button type="button" className="tm-back" onClick={() => openManager(null)}><ArrowLeft size={15} />Todas as gerências</button>
      </div>
      <span className="tm-eyebrow">GERÊNCIAS PARTICIPANTES</span>
      {managerRows.map(row => <button type="button" key={row.manager.key} aria-pressed={row.manager.key === focusedKey} className="tm-rail-manager" onClick={() => openManager(row.manager.key)}><i style={{ background: color(row.manager.key) }} /><span><strong>{row.manager.name}</strong><small>{row.after.agencies} agências · {row.after.stores} lojas na proposta</small></span><ChevronRight size={13} /></button>)}
      <p>Explore a proposta em três níveis:<br /><b>Gerência → Agência → Loja</b></p>
    </aside>
    <div className="tm-focus-main" ref={mainRef}>
      <nav className="tm-breadcrumb" aria-label="Navegação da gerência"><button type="button" onClick={() => openManager(null)}>Gerências</button><ChevronRight size={12} />
        {agency ? <button type="button" onClick={() => openAgency(null)}>{focused.manager.name}</button> : <span aria-current="page">{focused.manager.name}</span>}
        {agency && <><ChevronRight size={12} />{store ? <button type="button" onClick={() => openStore(null)}>Agência {agency.agency.id}</button> : <span aria-current="page">Agência {agency.agency.id}</span>}</>}
        {store && <><ChevronRight size={12} /><span aria-current="page">Loja {store.id}</span></>}
      </nav>
      <div className="tm-focus-heading"><div><span className="tm-eyebrow">{store ? 'DETALHAMENTO DA LOJA' : agency ? 'CARTEIRA DA AGÊNCIA' : 'GERÊNCIA EM FOCO'}</span><h3 ref={headingRef} tabIndex={-1}>{store ? store.name : agency ? `${agency.agency.id} · ${agency.agency.name}` : focused.manager.name}</h3><p>{store ? `Loja ${store.id} · Município ${store.municipalityCode || 'não informado'}` : agency ? `${name(agency.agency.owner)} → ${name(agency.nextOwner)}` : focused.manager.person || 'Gerente comercial'}</p></div>
        <button type="button" className="tm-map-button" onClick={() => onMap(focused.manager.key)}><MapPin size={15} />Ver gerência no mapa</button>
      </div>
      <p className="tm-basis">{basis}</p>
      {absorbed && <p className="tm-data-note"><strong>Gerência absorvida na proposta.</strong> Todas as agências foram redistribuídas; o cadastro real permanece igual.</p>}
      {limit && <p className="tm-basis">Referência da Ger. Gestão: {format(limit.targetStores, 1)} lojas por gerência · limite com tolerância: {limit.maximumStores} lojas.</p>}
      {result.coordinateOutliers.some(row => row.managerKey === focused.manager.key) && <p className="tm-data-note">{result.coordinateOutliers.filter(row => row.managerKey === focused.manager.key).length} coordenadas suspeitas na carteira atual. {result.options.ignoreCoordinateOutliers ? 'Esses pontos ficaram fora das distâncias antes e depois, mantendo lojas e produção.' : 'Os pontos continuam incluídos nas distâncias.'}</p>}
      {!agency && <>
        <div className="tm-kpis"><div><Building2 size={17} /><ComparisonValue label="Agências na carteira" before={focused.before.agencies} after={focused.after.agencies} /></div><div><Store size={17} /><ComparisonValue label="Lojas ativas" before={focused.before.stores} after={focused.after.stores} /></div><div><Compass size={17} /><ComparisonValue label="Distância média" before={focused.before.averageKm} after={focused.after.averageKm} kind="km" /></div><div><MapPin size={17} /><ComparisonValue label="Distância máxima" before={focused.before.maximumKm} after={focused.after.maximumKm} kind="km" /></div></div>
        <div className="tm-production-cards">{productionMetrics.map(metric => <div key={metric}><ComparisonValue label={simulationMetricLabels[metric]} before={focused.before[metric]} after={focused.after[metric]} kind={metric === 'credit' ? 'currency' : 'quantity'} />{result.thresholds[metric] != null && <span className="tm-good">Lojas boas: {focused.before.good[metric]} → <b>{focused.after.good[metric]}</b></span>}</div>)}</div>
        {!absorbed && <div className="tm-seat-card"><span><Building2 size={18} /></span><div><strong>{seatAgency ? 'Nova sede sugerida' : 'Sede atual mantida'}</strong><p>{seatAgency ? `${seatAgency.id} - ${seatAgency.name}` : focused.manager.seatAgencyId ? [focused.manager.seatAgencyId, focused.manager.seatAgencyName].filter(Boolean).join(' - ') : 'Agência sede não informada'}</p><small>{seatAgency ? 'Sugestão da simulação, sem alteração cadastral.' : 'A proposta mantém o local de atuação do gerente.'}</small></div><span className="tm-seat-status">{seatAgency ? 'Proposta' : 'Mantida'}</span></div>}
        <div className="tm-section-heading"><div><h4>Agências desta gerência</h4><p>Inclui agências recebidas, cedidas e mantidas na proposta.</p></div><div className="tm-transfer-counts"><span><ArrowDownLeft size={13} />{focused.received} recebidas</span><span><ArrowUpRight size={13} />{focused.ceded} cedidas</span></div></div>
        <label className="tm-search"><Search size={15} /><input aria-label="Buscar agência da gerência" placeholder="Buscar agência, código ou gerente…" value={agencySearch} onChange={e => setAgencySearch(e.target.value)} /></label>
        <div className="tm-filters" role="group" aria-label="Filtrar agências da gerência">{[['all', 'Todas'], ['received', 'Recebidas'], ['ceded', 'Cedidas'], ['maintained', 'Mantidas']].map(([value, label]) => <button type="button" key={value} aria-pressed={agencyFilter === value} onClick={() => setAgencyFilter(value)}>{label}</button>)}</div>
        <div className="tm-agency-list">{portfolio.map(row => <button type="button" className="tm-agency-card" key={row.agency.id} aria-label={`Detalhar agência ${row.agency.id}`} onClick={() => openAgency(row.agency.id)}>
          <div className="tm-agency-card__identity"><span className="tm-agency-icon"><Building2 size={18} /></span><span><strong>{row.agency.name}</strong><small>Agência {row.agency.id} · {row.agency.stores.length} lojas ativas</small></span><span className="tm-status" data-movement={row.movement}>{movementLabels[row.movement]}</span><ChevronRight size={15} /></div>
          <div className="tm-agency-card__metrics"><div><small>Crédito médio mensal</small><strong>{valueText(row.credit, 'currency')}</strong></div><ComparisonValue label="Distância média" before={row.before.averageKm} after={row.after.averageKm} kind="km" /><div className="tm-agency-route"><small>Responsável</small><span>{name(row.agency.owner)}<ArrowRight size={11} />{name(row.nextOwner)}</span></div></div>
        </button>)}</div>{!portfolio.length && <p className="tm-empty">Nenhuma agência encontrada para esse filtro.</p>}
      </>}
      {agency && !store && <>
        <div className="tm-focus-status"><span className="tm-status" data-movement={agency.movement}>{movementLabels[agency.movement]}</span><span>As lojas acompanham a agência na proposta.</span></div>
        <div className="tm-focus-metrics">
        <div className="tm-kpis tm-kpis--agency"><div><Store size={17} /><span className="tm-stat-label">Lojas ativas</span><strong className="tm-stat-value">{agency.agency.stores.length}</strong><small>{agency.after.mapped} com coordenadas</small></div><div><Compass size={17} /><ComparisonValue label="Distância média" before={agency.before.averageKm} after={agency.after.averageKm} kind="km" /></div><div><MapPin size={17} /><ComparisonValue label="Distância máxima" before={agency.before.maximumKm} after={agency.after.maximumKm} kind="km" /></div></div>
        <div className="tm-production-cards">{productionMetrics.map(metric => <div key={metric}><span className="tm-stat-label">{simulationMetricLabels[metric]} · média mensal</span><strong className="tm-stat-value">{valueText(agency[metric], metric === 'credit' ? 'currency' : 'quantity')}</strong>{result.thresholds[metric] != null && <span className="tm-good">{agency.good[metric]} lojas boas</span>}</div>)}</div>
        </div>
        <div className="tm-section-heading"><div><h4>Lojas desta agência</h4><p>Abra uma loja para consultar produção, distância e classificação.</p></div><span className="tm-count">{shops.length} lojas</span></div>
        <div className="tm-toolbar"><label className="tm-search"><Search size={15} /><input aria-label="Buscar loja da agência" placeholder="Buscar loja, código ou município…" value={storeSearch} onChange={e => { setStoreSearch(e.target.value); setPage(1); }} /></label><button type="button" className="tm-filter-good" disabled={!Object.keys(result.thresholds).length} aria-pressed={onlyGood} onClick={() => { setOnlyGood(!onlyGood); setPage(1); }}>Lojas boas nos critérios</button></div>
        <div className="tm-store-list">{shops.slice((pageIndex - 1) * 25, pageIndex * 25).map(shop => <button type="button" className="tm-store-card" key={shop.id} aria-label={`Detalhar loja ${shop.id}`} onClick={() => openStore(shop.id)}>
          <div className="tm-store-card__title"><Store size={16} /><span><strong>{shop.name}</strong><small>Loja {shop.id} · Município {shop.municipalityCode || 'não informado'}</small></span><ChevronRight size={14} /></div>
          <div className="tm-store-card__metrics"><div><small>Crédito</small><strong>{valueText(shop.credit, 'currency')}</strong></div><div><small>Trx. negócios</small><strong>{valueText(shop.business, 'quantity')}</strong></div><ComparisonValue label="Sede → loja" before={storeDistance(shop, agency.beforeSeat)} after={storeDistance(shop, agency.afterSeat)} kind="km" /></div>
          {goodStoreMetrics(shop, result).length > 0 && <span className="tm-store-good">Loja boa em {goodStoreMetrics(shop, result).map(metric => simulationMetricLabels[metric as SimulationMetric]).join(', ')}</span>}
        </button>)}</div>
        {!shops.length && <p className="tm-empty">Nenhuma loja encontrada para esses filtros.</p>}
        {pageCount > 1 && <div className="tm-pagination"><button type="button" disabled={pageIndex <= 1} onClick={() => { setPage(pageIndex - 1); }}>Anterior</button><span>Página {pageIndex} de {pageCount}</span><button type="button" disabled={pageIndex >= pageCount} onClick={() => { setPage(pageIndex + 1); }}>Próxima</button></div>}
      </>}
      {agency && store && <>
        <div className="tm-store-context"><span><Building2 size={16} />Agência {agency.agency.id} · {agency.agency.name}</span><span className="tm-status" data-movement={agency.movement}>{movementLabels[agency.movement]}</span></div>
        <div className="tm-store-distance"><span className="tm-eyebrow">DISTÂNCIA DA SEDE RESPONSÁVEL</span><ComparisonValue before={storeDistance(store, agency.beforeSeat)} after={storeDistance(store, agency.afterSeat)} kind="km" /><p>{name(agency.agency.owner)} → {name(agency.nextOwner)}</p>{!store.position && <small>Loja sem coordenadas válidas para calcular distância.</small>}{result.coordinateOutliers.some(row => row.storeId === store.id) && <small>Coordenada suspeita para revisão. Distância observada exibida acima; {result.excludedDistanceStoreIds.includes(store.id) ? 'não entra nos raios nem nos limites da simulação.' : 'continua incluída nos cálculos.'}</small>}</div>
        <div className="tm-production-cards">{(['credit', 'business', 'accounting'] as const).map(metric => <div key={metric}><span className="tm-stat-label">{simulationMetricLabels[metric]} · média mensal</span><strong className="tm-stat-value">{valueText(store[metric], metric === 'credit' ? 'currencyFull' : 'quantity')}</strong></div>)}</div>
        <div className="tm-section-heading"><div><h4>Classificação de produção</h4><p>Comparação com o P75 das lojas participantes com produção positiva.</p></div></div>
        <div className="tm-classifications">{Object.entries(result.thresholds).map(([metric, threshold]) => { const good = goodStoreMetrics(store, result).includes(metric); return <div key={metric}><span><strong>{simulationMetricLabels[metric as SimulationMetric]}</strong><small>P75: {Number.isFinite(threshold) ? valueText(threshold, metric === 'credit' ? 'currencyFull' : 'quantity') : 'Sem produção positiva no escopo'}</small></span><span className="tm-quality" data-good={good}>{good ? 'Loja boa' : Number.isFinite(threshold) ? 'Abaixo do P75' : 'Sem classificação'}</span></div>; })}</div>
        {typeof store.breakEven === 'number' && <p className="tm-data-note">Ponto de equilíbrio atingido em {Math.round(store.breakEven * 2)} dos 2 meses analisados. A regra é mensal e não usa a classificação P75.</p>}
        {!Object.keys(result.thresholds).length && <p className="tm-empty">Os critérios selecionados não utilizam classificação P75 de produção.</p>}
        {store.months < 2 && <p className="tm-data-note">Produção retornada em {store.months} dos 2 meses. O mês ausente foi considerado zero na média.</p>}
      </>}
    </div>
  </div>;
}
