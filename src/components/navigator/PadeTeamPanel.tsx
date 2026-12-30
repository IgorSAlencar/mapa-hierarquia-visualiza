import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Building2, Check, ChevronDown, ChevronRight, Coins, Layers, Loader2, MapPin, Minus, Search, Store, Target, TrendingUp, UserRound, Users, X } from 'lucide-react';
import type { AuthUser } from '@/lib/authApi';
import { fetchPadePortfolio, fetchPadeTeam } from '@/lib/padeApi';
import { padeStoreMetric } from '../../../shared/padeStoreMetrics.js';
import { formatPadePercentage, formatPadePeriod, formatPadeValue, padeRingProgress, PADE_STATUS_DETAIL, PADE_STATUS_LABEL, type PadeProduct, type PadeView } from '@/lib/padePerformance';
import { calculatePadePace, canManagePadeTeam, canOpenPadePanel, formatPadeBalance, remainingPadeTarget, selectPadeTeamRows, type PadeBusinessCalendar, type PadeEntity, type PadePlaceSelection, type PadePortfolioMapState, type PadeSelection, type PadeTeamSort } from '@/lib/padeTeam';
import './PadeTeamPanel.css';
import { SelectField, type SelectFieldOption } from '@/components/ui/select-field';
import { filterPortfolioAgencies, formatPortfolioProduction, formatPortfolioPeriod, portfolioStatusLabel, portfolioStoreStatus, type PortfolioProductionFilter } from '@/lib/padePortfolioProduction';
import type { PadeProductionSummary } from '@/lib/padeTeam';
import { buildExpressinhoReport, type ExpressinhoReport } from '@/lib/expressinhoInsights';
import PortfolioInsightsDemo from './PortfolioInsightsDemo';
import PadeTerritoryPerformance from './PadeTerritoryPerformance';
import type { SharedTerritory, TerritoryFocus, TerritoryMapState } from '@/lib/territoryApi';

function PortfolioTotals({ summary, indicator }: { summary?: PadeProductionSummary; indicator: number }) {
  if (!summary) return null;
  return <span className="pade-team__production-totals"><strong>{formatPortfolioProduction(summary.value, indicator)}</strong><small>
    {summary.value === null ? `${summary.unavailable} lojas com dados indisponíveis` : <>{summary.producing} com produção<br />{summary.zero} sem produção</>}
  </small></span>;
}

interface Props {
  user: AuthUser; selection: PadeSelection; onSelectionChange: (selection: PadeSelection) => void;
  onClose: () => void; onExpandedChange: (expanded: boolean) => void;
  mapState: PadePortfolioMapState | null; onMapChange: Dispatch<SetStateAction<PadePortfolioMapState | null>>;
  mapError?: string | null;
  storesRequested?: boolean;
  onExpressinhoReport?: (report: ExpressinhoReport | null) => void;
  initialPath?: PadeEntity[];
  onTerritoryMapChange?: (state: TerritoryMapState | null) => void;
  territoryState?: TerritoryMapState | null;
  territoryFocus?: TerritoryFocus | null; territoryShared?: SharedTerritory | null;
  onTerritorySelect?: (key: number) => void; territoryMapError?: string | null;
}

function indicatorOptions(indicators: { indicator: number; label: string }[]): SelectFieldOption[] {
  const options: SelectFieldOption[] = [];
  let parent: SelectFieldOption | undefined;
  for (const item of indicators) {
    const prefix = `${parent?.label} · `;
    if (parent && item.label.startsWith(prefix)) {
      const child = { value: item.indicator, label: item.label.slice(prefix.length), indented: true };
      if (parent.value === 272 || parent.value === 400 || parent.value === 170) {
        parent.children = [...(parent.children ?? []), child];
      } else {
        options.push(child);
      }
    } else {
      parent = { value: item.indicator, label: item.label };
      options.push(parent);
    }
  }
  return options;
}

function SummaryValue({ value }: { value: string }) {
  const containerRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const container = containerRef.current;
    const text = container?.firstElementChild as HTMLSpanElement | null;
    if (!container || !text) return;
    const fit = () => {
      const width = text.getBoundingClientRect().width;
      const fontSize = parseFloat(getComputedStyle(text).fontSize);
      if (width > 0 && container.clientWidth > 0) {
        text.style.fontSize = `${Math.min(14, fontSize * Math.max(0, container.clientWidth - 8) / width)}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    let active = true;
    void document.fonts.ready.then(() => { if (active) fit(); });
    return () => { active = false; observer.disconnect(); };
  }, [value]);
  return <span ref={containerRef} className="pade-team__fitted-value"><span>{value}</span></span>;
}

function ProductSummary({ product, view, personal }: { product: PadeProduct; view: PadeView; personal: boolean }) {
  const metric = product[view];
  const remaining = remainingPadeTarget(metric);
  const percentage = formatPadePercentage(metric.percentage);
  return <section className="pade-team__summary" aria-label={personal ? 'Seu resultado' : 'Resultado da entidade'}>
    <div className="pade-team__summary-grid" style={{ '--pade-summary-color': product.color ?? '#64748b' } as CSSProperties}>
      <div className="pade-team__result pade-team__result--ring">
        <svg viewBox="0 0 112 112" aria-hidden="true" style={{ color: product.color ?? '#a8b8ce' }}>
          <circle className="pade-team__ring-track" cx="56" cy="56" r="49" />
          <circle className="pade-team__ring-progress" cx="56" cy="56" r="49" pathLength="100"
            strokeDasharray={`${padeRingProgress(metric.percentage)} 100`} transform="rotate(-90 56 56)" />
        </svg>
        <div className="pade-team__ring-label"><strong style={{ fontSize: `${Math.min(25, 130 / percentage.length)}px` }}>
          {metric.percentage === null ? percentage : <>{percentage.slice(0, -1)}<span className="pade-team__percent-symbol">%</span></>}
        </strong><span>da meta</span></div>
      </div>
      <dl className="pade-team__totals pade-team__totals--stacked">
        <div><dt><Target size={19} aria-hidden="true" />Meta</dt><dd><SummaryValue value={formatPadeValue(metric.target, product.unit)} /></dd></div>
        <div><dt><Coins size={19} aria-hidden="true" />Realizado</dt><dd><SummaryValue value={formatPadeValue(metric.delivered, product.unit)} /></dd></div>
      </dl>
      <div className="pade-team__remaining pade-team__remaining--card" data-unavailable={remaining === null || undefined} data-achieved={remaining === 0 || undefined}>
        {remaining === null ? <p>{PADE_STATUS_LABEL[metric.status]}</p>
          : remaining === 0 ? <><Check size={19} aria-hidden="true" /><strong>Meta atingida</strong></>
            : <><p><TrendingUp size={18} aria-hidden="true" />Faltam</p><strong><SummaryValue value={formatPadeBalance(remaining, product.unit)} /></strong><span>para {personal ? 'sua meta' : 'a meta'}</span></>}
      </div>
    </div>
    {metric.status !== 'ok' && <p className="pade-team__muted">{PADE_STATUS_DETAIL[metric.status]}</p>}
    {product.positionIndicator && <p className="pade-team__muted">Indicador de posição: valor do período nas duas visões.</p>}
  </section>;
}

function PaceSummary({ product, view, calendar, personal }: { product: PadeProduct; view: PadeView; calendar: PadeBusinessCalendar | null; personal: boolean }) {
  if (product.positionIndicator) return null;
  const pace = calendar ? calculatePadePace(product.monthly, calendar) : null;
  const reference = calendar && new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
    .format(new Date(`${calendar.asOfDate}T12:00:00Z`));
  const advice = pace?.status === 'achieved' ? (personal ? 'Você atingiu sua meta mensal.' : 'Meta mensal atingida.')
    : pace?.status === 'on_track' ? (personal ? 'Mantendo esse ritmo, sua meta mensal está ao alcance.' : 'Mantido o ritmo atual, a meta mensal está ao alcance.')
      : pace?.status === 'accelerate' ? (personal ? 'Para atingir sua meta mensal, você precisa acelerar.' : 'É preciso acelerar para atingir a meta mensal.')
        : pace?.status === 'no_days_left' ? 'Não restam dias úteis para recuperar o saldo da meta mensal.'
          : 'A média realizada estará disponível após o primeiro dia útil do mês.';
  return <section className="pade-team__pace" aria-label="Ritmo do mês">
    <div className="pade-team__pace-heading"><h3>Ritmo do mês</h3>{calendar && <span>{calendar.elapsedBusinessDays} de {calendar.totalBusinessDays} dias úteis até {reference} · {calendar.remainingBusinessDays} restantes</span>}</div>
    {!calendar ? <p className="pade-team__muted">Ritmo indisponível: não foi possível obter os dias úteis deste mês.</p>
      : !pace ? <p className="pade-team__muted">Ritmo indisponível para a meta mensal deste indicador.</p>
        : <>
          <div className="pade-team__pace-values">
            <div><span>{personal ? 'Seu ritmo atual' : 'Ritmo atual'}</span><strong>{pace.currentDaily === null ? '—' : formatPadeValue(pace.currentDaily, product.unit)}</strong><small>por dia útil decorrido</small></div>
            <div><span>{personal ? 'Para atingir sua meta' : 'Para entregar a meta'}</span><strong>{pace.requiredDaily === null ? '—' : formatPadeValue(Math.ceil(pace.requiredDaily), product.unit)}</strong><small>por dia útil restante</small></div>
          </div>
          <p className="pade-team__pace-advice" data-status={pace.status}>{advice}</p>
        </>}
    {view === 'accumulated' && <p className="pade-team__muted">Cálculo sobre o resultado mensal, mesmo na visão acumulada.</p>}
    {pace && <p className="pade-team__pace-note">Estimativa com produção considerada até ontem; a data real de atualização ainda não está disponível.</p>}
  </section>;
}

export default function PadeTeamPanel(props: Props) {
  if (!canOpenPadePanel(props.user)) return null;
  return <PadeTeamContent key={`${props.user.role}:${props.user.funcional}:${props.initialPath?.map((node) => `${node.entityType}:${node.entityKey}`).join('/') ?? ''}`} {...props} />;
}

function PadeTeamContent({ user, selection, onSelectionChange, onClose, onExpandedChange, mapState, onMapChange, mapError, storesRequested, onExpressinhoReport, initialPath, onTerritoryMapChange, territoryState, territoryFocus, territoryShared, onTerritorySelect, territoryMapError }: Props) {
  const personal = user.role === 'supervisor';
  const [minimized, setMinimized] = useState(false);
  const [territoriesOpen, setTerritoriesOpen] = useState(false);
  const [path, setPath] = useState<PadeEntity[]>(() => initialPath ?? []);
  const [territoryPath, setTerritoryPath] = useState<PadeEntity[]>([]);
  const [territoryPeriod, setTerritoryPeriod] = useState<string | undefined>();
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!initialPath?.length) return;
    const frame = requestAnimationFrame(() => panelRef.current?.querySelector<HTMLButtonElement>('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [initialPath]);
  const [level, setLevel] = useState<'direct' | 'commercial'>('direct');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<PadeTeamSort>('gap');
  const [portfolioRequested, setPortfolioRequested] = useState<string | null>(null);
  const [agencySearch, setAgencySearch] = useState('');
  const [expandedAgency, setExpandedAgency] = useState<string | null>(null);
  const [productionFilter, setProductionFilter] = useState<PortfolioProductionFilter>('all');
  const [insightsPreview, setInsightsPreview] = useState(false);
  const insightsReturnScroll = useRef(0);
  const [filterContext, setFilterContext] = useState('');
  const placeRefs = useRef(new Map<string, HTMLElement>());
  const rootCoordinations = useRef<PadeEntity[]>([]);
  const controls = useRef<{ periods: string[]; indicators: { indicator: number; label: string }[] }>({ periods: [], indicators: [] });
  const entity = path.at(-1) ?? null;
  const entityKey = entity ? `${entity.entityType}:${entity.entityKey}` : 'own';
  const currentEntityRef = useRef(entityKey);
  currentEntityRef.current = entityKey;
  const query = useQuery({
    queryKey: ['pade-team', user.role, user.funcional, selection.period ?? 'latest', selection.indicator, entityKey, level],
    queryFn: ({ signal }) => fetchPadeTeam({ indicator: selection.indicator!, period: selection.period, entity, level, signal }),
    enabled: selection.indicator !== null, staleTime: 60_000, retry: false,
  });
  const data = query.isError ? undefined : query.data;
  const expressinhoReport = useMemo(() => personal && !entity
    ? buildExpressinhoReport(data, selection.view, user.funcional) : null, [personal, entity, data, selection.view, user.funcional]);
  useEffect(() => { onExpressinhoReport?.(expressinhoReport); }, [expressinhoReport, onExpressinhoReport]);
  useEffect(() => () => onExpressinhoReport?.(null), [onExpressinhoReport]);
  if (data) {
    controls.current = { periods: data.availablePeriods, indicators: data.indicators };
    if (!entity) rootCoordinations.current = data.coordinations;
  }
  const portfolioEnabled = personal || entity?.entityType === 3 || portfolioRequested === entityKey;
  const period = data?.period ?? selection.period;
  const accounts = selection.indicator === 270;
  const portfolioCards = personal || accounts;
  const storeIndicator = portfolioCards && padeStoreMetric(selection.indicator) ? selection.indicator : null;
  const productionView = storeIndicator ? selection.view : undefined;
  const productionContext = `${entityKey}:${selection.indicator}:${period}:${selection.view}`;
  const effectiveFilter = filterContext === productionContext && storeIndicator ? productionFilter : 'all';
  const requestContext = `${productionContext}:${effectiveFilter}:${agencySearch}`;
  const requestContextRef = useRef(requestContext);
  requestContextRef.current = requestContext;
  const portfolioQuery = useQuery({
    queryKey: ['pade-portfolio', user.role, user.funcional, entityKey, storeIndicator, storeIndicator ? period : null],
    queryFn: ({ signal }) => fetchPadePortfolio(entity, signal, storeIndicator && period ? { indicator: storeIndicator, period } : undefined),
    enabled: portfolioEnabled && (!storeIndicator || Boolean(period) || !query.isPending), staleTime: 60_000, retry: false,
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[3] === entityKey && previous ? {
      ...previous, production: undefined, agencies: previous.agencies.map((agency) => ({ ...agency, production: undefined,
        stores: agency.stores.map((store) => ({ ...store, production: undefined })) })),
    } : undefined,
  });
  const portfolio = portfolioEnabled && !portfolioQuery.isError ? portfolioQuery.data : undefined;
  const rows = useMemo(() => selectPadeTeamRows(data?.items ?? [], selection.view, sort, search), [data?.items, selection.view, sort, search]);
  const coverage = data?.coverage[selection.view];
  const mapFocus = mapState?.focus;
  const mapFocusRef = useRef(mapFocus);
  mapFocusRef.current = mapFocus;
  const locateGeneration = useRef(0);
  const currentPortfolioRef = useRef({ portfolio, storeIndicator });
  currentPortfolioRef.current = { portfolio, storeIndicator };
  const focusedTerritory = territoriesOpen && territoryFocus
    ? territoryState?.data?.items.find((item) => item.chaveSupervisao === territoryFocus.key) : undefined;
  useEffect(() => {
    if (!territoriesOpen) return;
    const nextPath: PadeEntity[] = focusedTerritory ? [
      ...territoryPath.filter((node) => node.entityType > 3),
      { entityType: 3, entityKey: focusedTerritory.chaveSupervisao, label: focusedTerritory.nome,
        name: focusedTerritory.gerenteComercial, roleLabel: 'Gerente Comercial' },
    ] : territoryPath;
    setPath((current) => current.length === nextPath.length && current.every((node, index) =>
      node.entityType === nextPath[index].entityType && node.entityKey === nextPath[index].entityKey) ? current : nextPath);
    locateGeneration.current += 1;
    setSearch(''); setAgencySearch(''); setExpandedAgency(null); setInsightsPreview(false);
    if (focusedTerritory) setMinimized(false);
    const frame = requestAnimationFrame(() => {
      const body = panelRef.current?.querySelector('.pade-team__body');
      if (body) body.scrollTop = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [territoriesOpen, territoryPath, focusedTerritory, territoryFocus?.tick]);

  useEffect(() => { setProductionFilter('all'); setFilterContext(productionContext); }, [productionContext]);

  useEffect(() => { onExpandedChange(!minimized); }, [minimized, onExpandedChange]);
  useEffect(() => {
    const { portfolio, storeIndicator } = currentPortfolioRef.current;
    if (!mapFocus || !portfolio) return;
    const agency = portfolio.agencies.find((item) => mapFocus.kind === 'agencia' ? item.id === mapFocus.id : item.stores.some((store) => store.id === mapFocus.id));
    if (!agency) return;
    if (!storeIndicator) setAgencySearch('');
    setInsightsPreview(false); setMinimized(window.innerWidth < 1024); setExpandedAgency(agency.id);
    const frame = requestAnimationFrame(() => placeRefs.current.get(`${mapFocus.kind}:${mapFocus.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return () => cancelAnimationFrame(frame);
  }, [mapFocus]);

  const navigate = (nextPath: PadeEntity[]) => {
    setTerritoriesOpen(false);
    currentEntityRef.current = nextPath.at(-1) ? `${nextPath.at(-1)!.entityType}:${nextPath.at(-1)!.entityKey}` : 'own';
    setPath(nextPath); setSearch(''); setAgencySearch(''); setExpandedAgency(null); setInsightsPreview(false); setPortfolioRequested(null); onMapChange(null);
  };
  const locate = async (focus: PadePlaceSelection | null = null) => {
    setTerritoriesOpen(false);
    const startedFor = entityKey;
    const startedContext = requestContext;
    const startedFocus = mapFocusRef.current;
    const generation = ++locateGeneration.current;
    setPortfolioRequested(entityKey);
    const result = await portfolioQuery.refetch();
    if (!result.data || result.isError || currentEntityRef.current !== startedFor || requestContextRef.current !== startedContext
      || mapFocusRef.current !== startedFocus || locateGeneration.current !== generation) return;
    if (window.innerWidth < 1024) setMinimized(true);
    onMapChange({ portfolio: storeIndicator ? { ...result.data, agencies: filterPortfolioAgencies(result.data, selection.view, effectiveFilter, agencySearch) } : result.data,
      productionView,
      entity: data?.entity ?? entity, label: data?.entity.label ?? entity?.label ?? 'Minha carteira', focus, tick: Date.now() });
  };
  useEffect(() => () => { currentEntityRef.current = 'unmounted'; }, []);
  const close = () => { setTerritoriesOpen(false); onMapChange(null); onClose(); };
  const currentEntity = data?.entity ?? entity;
  const currentTitle = currentEntity?.name || (currentEntity?.entityKey != null ? 'Gerente não informado' : currentEntity?.label) || 'Minha equipe';
  const filterTerm = agencySearch.trim().toLocaleLowerCase('pt-BR');
  const agencies = useMemo(() => filterPortfolioAgencies(portfolio, selection.view, effectiveFilter, agencySearch), [portfolio, selection.view, effectiveFilter, agencySearch]);
  const visiblePortfolio = useMemo(() => portfolio ? storeIndicator ? { ...portfolio, agencies } : portfolio : null, [portfolio, agencies, storeIndicator]);
  const mapActive = mapState !== null;
  useEffect(() => {
    if (!personal || !storesRequested || mapActive || !visiblePortfolio || portfolioQuery.isPlaceholderData) return;
    onMapChange({ portfolio: visiblePortfolio, productionView, storesOnly: true, focus: null,
      entity: data?.entity ?? null, label: data?.entity.label ?? 'Minha carteira', tick: Date.now() });
  }, [personal, storesRequested, mapActive, visiblePortfolio, portfolioQuery.isPlaceholderData, productionView, data?.entity, onMapChange]);
  useEffect(() => {
    if (!mapActive) return;
    if (!visiblePortfolio) {
      if (portfolioQuery.isError) onMapChange(null);
      return;
    }
    // Refetch completion and explicit location can share a render. Preserve the
    // latest focus/tick rather than overwriting them with an effect's old props.
    onMapChange((current) => {
      if (!current || (current.portfolio === visiblePortfolio && current.productionView === productionView)) return current;
      const focus = current.focus;
      const stillVisible = !focus || visiblePortfolio.agencies.some((agency) => focus.kind === 'agencia' ? agency.id === focus.id : agency.stores.some((store) => store.id === focus.id));
      return { ...current, portfolio: visiblePortfolio, productionView, focus: stillVisible ? focus : null };
    });
  }, [mapActive, visiblePortfolio, productionView, portfolioQuery.isError, onMapChange]);
  const selected = (kind: PadePlaceSelection['kind'], id: string) => mapFocus?.kind === kind && mapFocus.id === id;
  const capturePlace = (key: string, element: HTMLElement | null) => { if (element) placeRefs.current.set(key, element); else placeRefs.current.delete(key); };
  const previewActive = accounts && insightsPreview;
  const openInsights = () => {
    insightsReturnScroll.current = panelRef.current?.querySelector('.pade-team__body')?.scrollTop ?? 0;
    setInsightsPreview(true);
  };
  const closeInsights = () => {
    setInsightsPreview(false);
    requestAnimationFrame(() => {
      const body = panelRef.current?.querySelector('.pade-team__body');
      if (body) body.scrollTop = insightsReturnScroll.current;
      panelRef.current?.querySelector<HTMLButtonElement>('[data-open-portfolio-insights]')?.focus({ preventScroll: true });
    });
  };

  const territoryOverlay = territoriesOpen && canManagePadeTeam(user) && onTerritoryMapChange && onTerritorySelect
    ? <PadeTerritoryPerformance user={user} entity={territoryPath.at(-1) ?? null} selection={{ ...selection, period: selection.period ?? territoryPeriod }}
      onMapChange={onTerritoryMapChange} focus={territoryFocus ?? null} shared={territoryShared ?? null}
      onSelect={onTerritorySelect} mapError={territoryMapError} onClose={() => setTerritoriesOpen(false)}
      sidebarExpanded={!minimized} onShowMap={() => setMinimized(true)} /> : null;

  if (minimized) return <><button className={`pade-team__restore${territoriesOpen ? ' pade-team__restore--territories' : ''}`} type="button" onClick={() => setMinimized(false)} aria-label={personal ? 'Reabrir meu desempenho' : 'Reabrir desempenho da equipe'}>
    {personal ? <UserRound size={18} /> : <Users size={18} />}<span>{personal ? 'Meu desempenho' : 'Equipe'}</span><ChevronRight size={16} />
  </button>{territoryOverlay}</>;

  return <><aside ref={panelRef} data-expressinho-platform className={`pade-team${previewActive ? ' pade-team--insights' : ''}`} aria-labelledby="pade-team-title">
    <header className="pade-team__header">
      <button type="button" className={previewActive ? 'pade-team__insights-back' : 'pade-team__icon-button'} onClick={() => previewActive ? closeInsights() : path.length ? navigate(path.slice(0, -1)) : close()} aria-label={previewActive ? 'Voltar à carteira atual' : path.length ? 'Voltar ao nível anterior' : 'Voltar ao desempenho'}><ArrowLeft size={17} />{previewActive && <span>Carteira</span>}</button>
      {!previewActive && <span className="pade-team__icon">{personal ? <UserRound size={20} /> : <Users size={20} />}</span>}
      <div className="pade-team__heading"><h2 id="pade-team-title">{previewActive ? 'Modelo de insights' : personal ? 'Meu desempenho' : 'Desempenho da equipe'}</h2><p>{previewActive ? 'Abertura de Contas · Dados fictícios' : personal ? 'Sua meta e sua carteira' : 'Prioridades para atingir a meta'}</p></div>
      <button type="button" className="pade-team__icon-button" onClick={() => setMinimized(true)} aria-label={personal ? 'Minimizar meu desempenho' : 'Minimizar desempenho da equipe'}><Minus size={16} /></button>
      <button type="button" className="pade-team__icon-button" onClick={close} aria-label={personal ? 'Fechar meu desempenho' : 'Fechar desempenho da equipe'}><X size={16} /></button>
    </header>
    {!previewActive && <div className="pade-team__controls">
      <label>Indicador<SelectField aria-label={personal ? 'Meu indicador' : 'Indicador da equipe'} value={selection.indicator ?? ''} onValueChange={(value) => onSelectionChange({ ...selection, indicator: Number(value) })}
        options={controls.current.indicators.length ? indicatorOptions(controls.current.indicators) : [{ value: selection.indicator ?? '', label: 'Carregando indicador…' }]} /></label>
      <div className="pade-team__period-row">
        <div className="pade-team__views" role="group" aria-label={personal ? 'Visão do meu desempenho' : 'Visão da equipe'}>
          {(['monthly', 'accumulated'] as const).map((view) => <button key={view} type="button" aria-pressed={selection.view === view} onClick={() => onSelectionChange({ ...selection, view })}>{view === 'monthly' ? 'Mensal' : 'Acumulado'}</button>)}
        </div>
        <SelectField aria-label={personal ? 'Mês do meu desempenho' : 'Mês da equipe'} value={period ?? ''} onValueChange={(value) => onSelectionChange({ ...selection, period: value })}
          options={controls.current.periods.length ? controls.current.periods.map((value) => ({ value, label: formatPadePeriod(value) })) : [{ value: period ?? '', label: period ? formatPadePeriod(period) : 'Sem período' }]} />
      </div>
    </div>}
    <div className="pade-team__body" aria-busy={query.isFetching}>
      {previewActive ? <section className="pade-team__insights-view"><PortfolioInsightsDemo /></section> : <>
      {!personal && <nav className="pade-team__breadcrumbs" aria-label="Caminho da equipe">
        <button type="button" onClick={() => navigate([])}>Minha equipe</button>
        {path.map((node, index) => <span key={`${node.entityType}:${node.entityKey}`}><ChevronRight size={12} /><button type="button" onClick={() => navigate(path.slice(0, index + 1))} aria-current={index === path.length - 1 ? 'page' : undefined}>{node.name || node.label}</button></span>)}
      </nav>}
      {query.isPending && <p role="status" className="pade-team__message"><Loader2 size={16} className="animate-spin" />{personal ? 'Carregando seu desempenho…' : 'Carregando equipe…'}</p>}
      {query.isError && <div role="alert" className="pade-team__message pade-team__error"><p>{query.error.message}</p><button type="button" onClick={() => void query.refetch()}>Tentar novamente</button></div>}
      {data && <>
        <section className="pade-team__context"><span>{data.entity.roleLabel}</span><h3>{data.entity.entityType === 3 ? data.entity.label : currentTitle}</h3>{data.entity.entityKey !== null && <p>{data.entity.entityType === 3 ? data.entity.name || 'Gerente não informado' : data.entity.label}</p>}</section>
        {data.product ? <ProductSummary product={data.product} view={selection.view} personal={personal} /> : <p className="pade-team__message">Ainda não há dados de desempenho para este período.</p>}
        {data.product && data.paceApplicable && <PaceSummary product={data.product} view={selection.view} calendar={data.paceCalendar} personal={personal} />}
        <div className={`pade-team__locate${canManagePadeTeam(user) && onTerritoryMapChange ? ' pade-team__locate--split' : ''}`}>
          <button type="button" onClick={() => void locate()} disabled={portfolioQuery.isFetching}><MapPin size={15} />{portfolioQuery.isFetching ? 'Carregando carteira…' : 'Localizar carteira no mapa'}</button>
          {canManagePadeTeam(user) && onTerritoryMapChange && <button type="button" aria-pressed={territoriesOpen} onClick={() => {
            locateGeneration.current += 1; onMapChange(null);
            if (!territoriesOpen) { setTerritoryPath(path); setTerritoryPeriod(period); }
            setTerritoriesOpen(!territoriesOpen);
            if (!territoriesOpen && window.innerWidth < 1024) setMinimized(true);
          }}><Layers size={15} />Desempenho por território</button>}
        </div>
        {canManagePadeTeam(user) && data.entity.entityType > 3 && <section className="pade-team__list" aria-label="Integrantes da equipe">
          <div className="pade-team__section-title"><h3>{data.entity.entityType === 5 && level === 'direct' ? 'Gerentes Comerciais III' : 'Gerentes Comerciais'}</h3><span>{coverage?.total} integrantes</span></div>
          {user.role === 'gerente_area' && !path.length && <label className="pade-team__field">Comparar
            <SelectField aria-label="Nível de comparação da equipe" value={level} onValueChange={(value) => { setLevel(value as typeof level); setSearch(''); }}
              options={[{ value: 'direct', label: 'Ger. Comercial III' }, { value: 'commercial', label: 'Todos os Gerentes Comerciais' }]} /></label>}
          {user.role === 'gerente_area' && level === 'commercial' && data.entity.entityType > 3 && <label className="pade-team__field">Gerente Comercial III
            <SelectField aria-label="Filtrar equipe por Gerente Comercial III" value={entity?.entityType === 4 ? entity.entityKey! : ''} onValueChange={(value) => {
              const node = rootCoordinations.current.find((item) => item.entityKey === Number(value)); navigate(node ? [node] : []);
            }} options={[{ value: '', label: 'Todos os Gerentes Comerciais III' }, ...rootCoordinations.current.map((item) => ({ value: item.entityKey!, label: item.label }))]} />
          </label>}
          {coverage && <p className="pade-team__coverage"><strong>{coverage.achieved}</strong> de {coverage.evaluable} com base válida atingiram a meta{coverage.unavailable > 0 && <span> · {coverage.unavailable} sem base válida</span>}</p>}
          <div className="pade-team__filters">
            <label className="pade-team__search"><Search size={14} /><input aria-label="Buscar integrante da equipe" placeholder="Nome ou chave…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            <SelectField aria-label="Ordenar equipe" value={sort} onValueChange={(value) => setSort(value as PadeTeamSort)}
              options={[{ value: 'gap', label: 'Maior saldo para meta' }, { value: 'percentage', label: 'Menor atingimento' }, { value: 'near', label: 'Próximos da meta' }, { value: 'name', label: 'Nome' }]} />
          </div>
          {!rows.length && <p className="pade-team__message">Nenhum integrante encontrado neste filtro.</p>}
          <div className="pade-team__rows">{rows.map((item) => {
            const metric = item.product[selection.view]; const remaining = remainingPadeTarget(metric);
            const percentage = formatPadePercentage(metric.percentage);
            const pace = data.paceCalendar && !item.product.positionIndicator ? calculatePadePace(item.product.monthly, data.paceCalendar) : null;
            return <button className="pade-team__row" type="button" key={`${item.entityType}:${item.entityKey}`} onClick={() => navigate([...path, item])} aria-label={`Ver ${item.roleLabel}: ${item.name || `gerente não informado, ${item.label}`}`}
              style={{ '--pade-row-color': remaining === 0 ? '#16804a' : item.product.color ?? '#64748b' } as CSSProperties}>
              <span className="pade-team__row-head"><span><strong>{item.name || 'Gerente não informado'}</strong><small>{item.label} · {item.entityKey}</small></span>
                <span className="pade-team__row-result">
                  {metric.percentage === null ? <span className="pade-team__row-status">{PADE_STATUS_LABEL[metric.status]}</span>
                    : <span className="pade-team__row-ring" aria-label={`${percentage} da meta`}>
                      <svg viewBox="0 0 40 40" aria-hidden="true">
                        <circle className="pade-team__ring-track" cx="20" cy="20" r="17" />
                        <circle className="pade-team__ring-progress" cx="20" cy="20" r="17" pathLength="100"
                          strokeDasharray={`${padeRingProgress(metric.percentage)} 100`} transform="rotate(-90 20 20)" />
                      </svg>
                      <span style={{ fontSize: `${Math.min(10, 49 / percentage.length)}px` }}>{percentage}</span>
                    </span>}
                  <ChevronRight size={13} aria-hidden="true" />
                </span>
              </span>
              <span className="pade-team__row-values">
                <span><small><Target size={13} aria-hidden="true" />Meta</small><b>{formatPadeValue(metric.target, item.product.unit)}</b></span>
                <span><small><Coins size={13} aria-hidden="true" />Realizado</small><b>{formatPadeValue(metric.delivered, item.product.unit)}</b></span>
              </span>
              <span className="pade-team__row-gap" data-achieved={remaining === 0 || undefined}>
                {remaining === null ? PADE_STATUS_DETAIL[metric.status] : remaining === 0 ? <><Check size={11} aria-hidden="true" />Meta atingida</>
                  : <><TrendingUp size={13} aria-hidden="true" />Faltam <strong>{formatPadeBalance(remaining, item.product.unit)}</strong></>}
              </span>
              {pace?.status === 'accelerate' && <span className="pade-team__row-pace">
                <strong>Precisa acelerar no mês</strong>
                <span>Ritmo atual: <b>{formatPadeValue(pace.currentDaily!, item.product.unit)}</b> por dia útil decorrido</span>
                <span>Para atingir a meta: <b>{formatPadeValue(Math.ceil(pace.requiredDaily!), item.product.unit)}</b> por dia útil restante</span>
              </span>}
              {pace?.status === 'no_days_left' && <span className="pade-team__row-pace">Sem dias úteis restantes para a meta mensal</span>}
            </button>;
          })}</div>
        </section>}
      </>}
      {portfolioEnabled && <section className={`pade-team__portfolio${portfolioCards ? ' pade-team__portfolio--cards' : ''}`} aria-label={personal ? 'Minha carteira' : 'Carteira atual'}>
        <div className="pade-team__section-title"><h3>{personal ? 'Minha carteira' : 'Carteira atual'}</h3><span>Varejo</span></div>
        <p className="pade-team__muted">{accounts ? 'Produção das lojas e sinais para orientar sua atuação.' : personal ? 'Suas agências e lojas vinculadas hoje. A carteira é atual mesmo quando você consulta outro mês.' : 'Vínculos atuais, inclusive ao consultar desempenho histórico. Lojas Tradicional e Ilha não encerradas, com ou sem produção.'}</p>
        {accounts && <div className="pade-team__portfolio-modes" aria-label="Visão da carteira">
          <button type="button" aria-pressed={!insightsPreview} onClick={() => setInsightsPreview(false)}>Carteira atual</button>
          <button type="button" data-open-portfolio-insights aria-pressed={insightsPreview} onClick={openInsights}>Modelo de insights <small>Simulação</small></button>
        </div>}
        {portfolioQuery.isPending && <p role="status" className="pade-team__message">Carregando lojas e agências…</p>}
        {portfolioQuery.isError && <div role="alert" className="pade-team__message pade-team__error"><p>{portfolioQuery.error.message}</p><button type="button" onClick={() => void portfolioQuery.refetch()}>Tentar carregar carteira novamente</button></div>}
        {portfolio && <>
          <p className="pade-team__coverage">{portfolio.summary.agencyCount} agências · {portfolio.summary.storeCount} lojas{portfolioCards && ' · vínculos atuais'}</p>
          {personal && !storeIndicator && <p className="pade-team__muted" role="status">Produção por loja indisponível para este indicador.</p>}
          {personal && portfolio.production?.monthlyReady && <p className="pade-team__muted">
            No mapa, as cores mostram a produção de {formatPortfolioPeriod(portfolio.production.period, 'monthly')} e dos três meses anteriores.
            {!portfolio.production.historyReady && ' Lojas sem histórico suficiente ficam sem cor.'}
          </p>}
          {storeIndicator && <div className="pade-team__production" aria-label="Produção das lojas da carteira atual">
            <h4>Produção das lojas da carteira atual</h4>
            <p className="pade-team__muted">{period ? formatPortfolioPeriod(period, selection.view) : 'Sem período disponível'}</p>
            {portfolioQuery.isFetching && <p role="status">Atualizando produção…</p>}
            <PortfolioTotals summary={portfolio.production?.[selection.view]} indicator={storeIndicator} />
            {portfolio.production && (!portfolio.production[selection.view === 'monthly' ? 'monthlyReady' : 'accumulatedReady'] || (selection.view === 'monthly' && !portfolio.production.historyReady)) && <div role="status" className="pade-team__muted">
              {portfolio.production.failed ? 'Não foi possível carregar a produção.' : 'Há meses indisponíveis na base. Valores e situações que dependem deles não são classificados.'}
              <button type="button" disabled={portfolioQuery.isFetching} onClick={() => void portfolioQuery.refetch()}>Tentar carregar produção novamente</button>
            </div>}
            <label className="pade-team__field">Situação das lojas<SelectField aria-label="Filtrar produção das lojas" value={effectiveFilter}
              onValueChange={(value) => { setFilterContext(productionContext); setProductionFilter(value as PortfolioProductionFilter); }}
              options={[{ value: 'all', label: 'Todas' }, { value: 'produced', label: 'Com produção' }, { value: 'without', label: 'Sem produção' },
                ...(selection.view === 'monthly' ? [{ value: 'recent', label: 'Zeradas no mês · produção recente' }, { value: 'zero', label: 'Sem produção nos 4 meses' }] : [])]} /></label>
          </div>}
          {portfolio.summary.unmappedAgencyCount + portfolio.summary.unmappedStoreCount > 0 && <p className="pade-team__muted">Sem localização no mapa: {portfolio.summary.unmappedAgencyCount} agências e {portfolio.summary.unmappedStoreCount} lojas. Todos os itens permanecem na lista.</p>}
          <label className="pade-team__search"><Search size={14} /><input aria-label="Buscar na carteira" placeholder="Agência, loja ou município…" value={agencySearch} onChange={(event) => setAgencySearch(event.target.value)} /></label>
          {portfolioCards && <p className="pade-team__muted" aria-live="polite">Exibindo {agencies.reduce((sum, agency) => sum + agency.stores.length, 0)} de {portfolio.summary.storeCount} lojas</p>}
          {!agencies.length && <p className="pade-team__message">Nenhuma agência ou loja encontrada.</p>}
          <div className="pade-team__agencies">{agencies.map((agency) => {
            const expanded = expandedAgency === agency.id || Boolean(filterTerm) || effectiveFilter !== 'all';
            const stores = agency.stores;
            const totalStores = portfolio.agencies.find((item) => item.id === agency.id)?.stores.length ?? 0;
            return <article key={agency.id} className={selected('agencia', agency.id) ? 'pade-team__place--selected' : ''} ref={(element) => capturePlace(`agencia:${agency.id}`, element)}>
              <div className="pade-team__agency-head">
                <button type="button" aria-expanded={expanded} onClick={() => setExpandedAgency(expanded ? null : agency.id)} aria-label={`Lojas da agência ${agency.id}`}>
                  <Building2 size={16} />
                  <span>
                    <strong>{portfolioCards ? agency.name : `${agency.id} - ${agency.name}`}</strong>
                    <small>{portfolioCards ? `Ag. ${agency.id}` : [agency.municipality, agency.uf].filter(Boolean).join('/')} · {totalStores} {totalStores === 1 ? 'loja' : 'lojas'}</small>
                    {storeIndicator && <PortfolioTotals summary={agency.production?.[selection.view]} indicator={storeIndicator} />}
                  </span>
                  {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                </button>
                <button type="button" className="pade-team__icon-button" disabled={!agency.coordinates} onClick={() => void locate({ kind: 'agencia', id: agency.id })} aria-label={`Localizar agência ${agency.id}`} title={agency.coordinates ? 'Localizar agência' : 'Agência sem coordenadas'}><MapPin size={16} /></button>
              </div>
              {expanded && <div className="pade-team__stores">{!personal && <p className="pade-team__muted">Responsável: {agency.managers.map((manager) => manager.name).filter(Boolean).join(', ') || 'Não informado'}</p>}
                {!stores.length && <p className="pade-team__muted">Nenhuma loja de varejo não encerrada vinculada.</p>}
                {stores.map((store) => <div key={store.id} className={'pade-team__store' + (selected('loja', store.id) ? ' pade-team__place--selected' : '')} ref={(element) => capturePlace(`loja:${store.id}`, element)}>
                  <Store size={14} />
                  <span>
                    <strong>{store.name}</strong>
                    <small>{!(portfolioCards && store.name.replace(/\s+/g, '').toLocaleLowerCase('pt-BR') === `loja${store.id.toLocaleLowerCase('pt-BR')}`) && `${store.id} · `}{[store.municipality, store.uf].filter(Boolean).join('/')}</small>
                    {storeIndicator && <span className="pade-team__store-production" data-status={portfolioStoreStatus(store, selection.view)}>
                      <b>{formatPortfolioProduction(store.production?.[selection.view], storeIndicator)}</b>
                      <small>{portfolioStatusLabel(store, selection.view)}</small>
                    </span>}
                    {!store.coordinates && <small>Sem coordenadas</small>}
                  </span>
                  <button type="button" className="pade-team__icon-button" disabled={!store.coordinates} aria-label={`Localizar loja ${store.id}`} onClick={() => void locate({ kind: 'loja', id: store.id })}><MapPin size={15} /></button>
                </div>)}
              </div>}
            </article>;
          })}</div>
        </>}
      </section>}
      {mapError && <p role="alert" className="pade-team__message pade-team__error">{mapError}</p>}
      </>}
    </div>
    <footer className="pade-team__footer">{previewActive ? 'Simulação · novembro de 2026' : <>PADE · {period ? formatPadePeriod(period) : 'Sem período disponível'}{!personal && <span>Prioridade da equipe pelo saldo da meta.</span>}</>}</footer>
  </aside>{territoryOverlay}</>;
}
