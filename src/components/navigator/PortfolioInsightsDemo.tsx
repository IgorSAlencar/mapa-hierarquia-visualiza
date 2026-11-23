import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Building2, ChevronDown, ChevronRight, CircleHelp, Lightbulb, Search, Store } from 'lucide-react';
import { SelectField } from '@/components/ui/select-field';
import { PORTFOLIO_INSIGHTS_DEMO as demo } from '@/data/portfolioInsightsMock';
import { analyzePortfolioStore, INSIGHT_STATUS, PORTFOLIO_INSIGHT_GROUPS, selectPortfolioInsights, summarizePortfolioInsights, type PortfolioInsightFilter, type PortfolioInsightSort, type PortfolioInsightStore } from '@/lib/portfolioInsights';
import './PortfolioInsights.css';

const number = (value: number | null) => value === null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const percent = (value: number) => `${value > 0 ? '+' : ''}${number(value)}%`;

function adviceFor(store: PortfolioInsightStore) {
  const insight = analyzePortfolioStore(store);
  if (insight.status === 'dormant') return 'Validar habilitação e abordagem para a primeira conta. Há movimento na loja, mas nenhuma conta nos meses observados.';
  if (insight.status === 'stopped') return 'Retomar o contato com a loja e investigar a interrupção. O histórico mostra que ela já produzia contas.';
  if (insight.status === 'slowing') return 'Revisar a abordagem e possíveis impedimentos com a loja. O volume está abaixo do mesmo recorte do mês anterior.';
  if (insight.status === 'new') return 'Acompanhar as primeiras aberturas e apoiar a continuidade da produção.';
  return 'Manter o acompanhamento e identificar práticas que possam ajudar outras lojas da carteira.';
}

function StoreInsight({ store, showAgency = false }: { store: PortfolioInsightStore; showAgency?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const insight = analyzePortfolioStore(store);
  const max = Math.max(store.current ?? 0, store.previousComparable ?? 0, 1);
  const difference = store.current !== null && store.previousComparable !== null ? store.current - store.previousComparable : null;
  const differenceLabel = difference === null ? 'Comparação indisponível'
    : difference === 0 ? (store.current === 0 ? 'Nenhuma conta nos dois períodos' : 'Mesmo volume nos dois períodos')
      : `${number(Math.abs(difference))} ${Math.abs(difference) === 1 ? 'conta' : 'contas'} a ${difference < 0 ? 'menos' : 'mais'}`;
  const note = insight.status === 'stopped' ? `Já tinha ${number(store.previousComparable)} contas neste ponto de outubro.`
    : insight.status === 'slowing' ? `${number(insight.gap)} contas abaixo do mesmo recorte de outubro.`
      : insight.status === 'dormant' ? 'Nenhuma conta em agosto, setembro, outubro e no mês atual.'
        : insight.status === 'new' ? 'Primeiras contas após 3 meses sem produção.'
          : insight.status === 'growing' ? 'Acima do ritmo de outubro. Vale conhecer a abordagem.'
            : 'Mantém o ritmo de produção do mês anterior.';
  return <article className="portfolio-insight-store" data-status={insight.status}>
    <button type="button" className="portfolio-insight-store__trigger" aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpanded(!expanded)}>
      <span className="portfolio-insight-store__identity"><strong>{store.name}</strong><small>Loja {store.id} · {store.municipality}</small>{showAgency && <small>Ag. {store.agencyId} · {store.agencyName}</small>}</span>
      <ChevronDown size={14} className={expanded ? 'portfolio-insight-chevron--open' : ''} aria-hidden="true" />
    </button>
    <div className="portfolio-insight-store__comparison" aria-label={`${number(store.current)} contas em novembro e ${number(store.previousComparable)} em outubro, nos mesmos ${demo.businessDays} dias úteis`}>
      <p className="portfolio-insight-store__comparison-caption">Contas · primeiros {demo.businessDays} dias úteis de cada mês</p>
      <div className="portfolio-insight-store__month" data-period="current">
        <span>Novembro</span><span className="portfolio-insight-store__track" aria-hidden="true"><i style={{ width: `${(store.current ?? 0) / max * 100}%` }} /></span><strong>{number(store.current)}</strong>
      </div>
      <div className="portfolio-insight-store__month" data-period="previous">
        <span>Outubro</span><span className="portfolio-insight-store__track" aria-hidden="true"><i style={{ width: `${(store.previousComparable ?? 0) / max * 100}%` }} /></span><strong>{number(store.previousComparable)}</strong>
      </div>
      <p className="portfolio-insight-delta" data-status={insight.status}>
        {difference !== null && difference !== 0 && (difference < 0 ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />)}
        {insight.delta !== null && difference !== 0 && <b>{percent(insight.delta)}</b>}<span>{differenceLabel}</span>
      </p>
    </div>
    <div className="portfolio-insight-store__signal"><span className="portfolio-insight-status" data-status={insight.status}><i />{INSIGHT_STATUS[insight.status].label}</span>
      {insight.opportunity && <span className="portfolio-insight-opportunity" title="Movimento na loja com poucas contas no mesmo recorte"><Lightbulb size={11} />{number(store.transactions)} transações</span>}
    </div>
    {expanded && <div id={detailId} className="portfolio-insight-store__details">
      <p>{note}</p>
      <div className="portfolio-insight-history"><span>Contas · meses completos</span><div>{store.previousMonths.map((value, index) => <span key={demo.historyLabels[index]}><i style={{ height: `${Math.max(2, (value ?? 0) / Math.max(...store.previousMonths.map((item) => item ?? 0), 1) * 30)}px` }} /><b>{number(value)}</b><small>{demo.historyLabels[index]}</small></span>)}</div></div>
      <dl className="portfolio-insight-store__metrics">
        <div><dt>Transações no recorte</dt><dd>{number(store.transactions)}<small>vs. {number(store.previousTransactions)} em out.</small></dd></div>
        <div><dt>Última conta</dt><dd>{store.businessDaysSinceAccount === null ? 'Sem registro' : store.businessDaysSinceAccount === 0 ? 'No último dia útil' : `Há ${store.businessDaysSinceAccount} dias úteis`}</dd></div>
      </dl>
      <p className="portfolio-insight-store__action"><Lightbulb size={14} /><span><strong>Próximo passo sugerido</strong>{adviceFor(store)}</span></p>
      <small className="portfolio-insight-store__agency">Agência {store.agencyId} · {store.agencyName}</small>
    </div>}
  </article>;
}

function AgencyInsight({ stores, onOpen }: { stores: PortfolioInsightStore[]; onOpen: (id: string) => void }) {
  const groups = summarizePortfolioInsights(stores);
  const attention = groups.filter((group) => group.id === 'declining' || group.id === 'dormant').reduce((sum, group) => sum + group.count, 0);
  const unknown = groups.find((group) => group.id === 'unknown')!.count;
  const current = stores.reduce((sum, store) => sum + (store.current ?? 0), 0);
  const previous = stores.reduce((sum, store) => sum + (store.previousComparable ?? 0), 0);
  const delta = previous > 0 ? (current / previous - 1) * 100 : null;
  return <article className="portfolio-insight-agency">
    <button type="button" data-agency-id={stores[0].agencyId} onClick={() => onOpen(stores[0].agencyId)} aria-label={`Ver lojas da agência ${stores[0].agencyName}`}>
      <Building2 size={17} /><span><strong>{stores[0].agencyName}</strong><small>Ag. {stores[0].agencyId} · {stores.length} lojas</small></span>
      <span className="portfolio-insight-agency__result"><strong>{number(current)} <small>contas</small></strong><small>{delta === null ? 'Sem base anterior' : `${percent(delta)} no ritmo`}</small></span>
      <ChevronRight size={14} />
    </button>
    <div className="portfolio-insight-agency__signals"><span data-attention={attention > 0}>{attention > 0 ? `${attention} ${attention === 1 ? 'loja pede' : 'lojas pedem'} atenção` : unknown > 0 ? `${unknown} sem comparação` : 'Lojas em bom ritmo'}</span>
      <span className="portfolio-insight-agency__mix" role="group" aria-label="Quantidade de lojas por situação">{groups.filter((group) => group.count > 0).map((group) => <span key={group.id} data-group={group.id} title={`${group.label}: ${group.count} ${group.count === 1 ? 'loja' : 'lojas'}`}><i className="portfolio-insights__color" data-group={group.id} aria-hidden="true" /><b>{number(group.count)}</b><span className="sr-only"> {group.count === 1 ? 'loja' : 'lojas'} · {group.label}</span></span>)}</span>
    </div>
  </article>;
}

function AgencyColorLegend() {
  return <div className="portfolio-insights__legend" aria-label="Legenda das cores das lojas">
    <div className="portfolio-insights__legend-keys">{PORTFOLIO_INSIGHT_GROUPS.map((group) => <span key={group.id}><i className="portfolio-insights__color" data-group={group.id} aria-hidden="true" />{group.label}</span>)}</div>
    <details><summary><CircleHelp size={12} />Cores e quantidades<ChevronDown size={11} /></summary><div><p>O número ao lado de cada cor é a quantidade de lojas naquela situação. Cada loja entra em um único grupo, mesmo em agências com muitas lojas.</p><dl>{PORTFOLIO_INSIGHT_GROUPS.map((group) => <div key={group.id}><dt><i className="portfolio-insights__color" data-group={group.id} aria-hidden="true" />{group.label}</dt><dd>{group.description}</dd></div>)}</dl><p>“Pedem atenção” soma as lojas em queda/paradas e as zeradas há meses. As cores representam a situação das lojas, não a quantidade de contas.</p></div></details>
  </div>;
}

function AgencyStoresView({ stores, onBack }: {
  stores: PortfolioInsightStore[]; onBack: () => void;
}) {
  const navigationRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const container = navigationRef.current?.closest<HTMLElement>('.pade-team__body');
    if (container) container.scrollTop = 0;
    backRef.current?.focus({ preventScroll: true });
  }, []);
  const visible = selectPortfolioInsights(stores, 'all', '', 'priority');
  return <>
    <div ref={navigationRef} className="portfolio-insights__agency-nav">
      <button ref={backRef} type="button" onClick={onBack}><ArrowLeft size={14} />Voltar às agências</button>
    </div>
    <div className="portfolio-insights__agency-context">
      <div><h4>{stores[0].agencyName}</h4><small>Ag. {stores[0].agencyId} · {stores.length} lojas · nov/2026</small></div>
    </div>
    <div className="portfolio-insights__list" aria-label={`Lojas da agência ${stores[0].agencyName}`}>
      {visible.map((store) => <StoreInsight key={store.id} store={store} />)}
    </div>
  </>;
}

export default function PortfolioInsightsDemo() {
  const [view, setView] = useState<'agencies' | 'stores'>('agencies');
  const [search, setSearch] = useState('');
  const [storeSearch, setStoreSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState<PortfolioInsightFilter>('all');
  const [storeSort, setStoreSort] = useState<PortfolioInsightSort>('priority');
  const [selectedAgencyId, setSelectedAgencyId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const returnScroll = useRef<{ container: HTMLElement | null; top: number }>({ container: null, top: 0 });
  const stores = demo.stores;
  const visible = selectPortfolioInsights(stores, 'all', search, 'priority');
  const visibleStores = selectPortfolioInsights(stores, storeFilter, storeSearch, storeSort);
  const agencyIds = [...new Set(visible.map((store) => store.agencyId))];
  const entryRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const container = rootRef.current?.closest<HTMLElement>('.pade-team__body');
    if (container) container.scrollTop = 0;
    entryRef.current?.focus({ preventScroll: true });
  }, []);
  const openAgency = (id: string) => {
    const container = rootRef.current?.closest<HTMLElement>('.pade-team__body') ?? null;
    returnScroll.current = { container, top: container?.scrollTop ?? 0 };
    setSelectedAgencyId(id);
  };
  const backToAgencies = () => {
    const id = selectedAgencyId;
    setSelectedAgencyId(null);
    requestAnimationFrame(() => {
      const button = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[data-agency-id]') ?? [])
        .find((item) => item.dataset.agencyId === id);
      button?.focus({ preventScroll: true });
      const { container, top } = returnScroll.current;
      if (container?.isConnected) container.scrollTop = top;
    });
  };
  const selectedStores = stores.filter((store) => store.agencyId === selectedAgencyId);
  if (selectedStores.length) return <div ref={rootRef} className="portfolio-insights" aria-label="Modelo de análise da carteira">
    <AgencyStoresView stores={selectedStores} onBack={backToAgencies} />
  </div>;
  return <div ref={rootRef} className="portfolio-insights" aria-label="Modelo de análise da carteira">
    <div className="portfolio-insights__entry"><h3 ref={entryRef} tabIndex={-1}>{view === 'agencies' ? 'Agências' : 'Todas as lojas'}</h3><span>{new Set(stores.map((store) => store.agencyId)).size} agências · {stores.length} lojas</span></div>
    <p className="portfolio-insights__reference">{demo.period} · até {demo.reference.slice(0, 5)}</p>
    <div className="portfolio-insights__views" role="group" aria-label="Visão do modelo">
      <button type="button" aria-pressed={view === 'agencies'} onClick={() => setView('agencies')}><Building2 size={13} />Agências</button>
      <button type="button" aria-pressed={view === 'stores'} onClick={() => setView('stores')}><Store size={13} />Todas as lojas</button>
    </div>
    <label className="portfolio-insights__search"><Search size={14} /><input aria-label="Buscar na carteira simulada" placeholder={view === 'agencies' ? 'Buscar agência ou município' : 'Loja, agência ou município'} value={view === 'agencies' ? search : storeSearch} onChange={(event) => view === 'agencies' ? setSearch(event.target.value) : setStoreSearch(event.target.value)} />{(view === 'agencies' ? search : storeSearch) && <button type="button" onClick={() => view === 'agencies' ? setSearch('') : setStoreSearch('')} aria-label="Limpar busca da simulação">×</button>}</label>
    {view === 'stores' && <div className="portfolio-insights__store-controls">
      <label>Situação<SelectField aria-label="Filtrar lojas do modelo" value={storeFilter} onValueChange={(value) => setStoreFilter(value as PortfolioInsightFilter)} options={[
        { value: 'all', label: 'Todas' }, { value: 'attention', label: 'Pedem atenção' }, { value: 'opportunity', label: 'Oportunidades' },
        { value: 'dormant', label: 'Zeradas há meses' }, { value: 'healthy', label: 'Bom ritmo' },
      ]} /></label>
      <label>Ordenar por<SelectField aria-label="Ordenar lojas do modelo" value={storeSort} onValueChange={(value) => setStoreSort(value as PortfolioInsightSort)} options={[
        { value: 'priority', label: 'Prioridade' }, { value: 'production', label: 'Mais contas' }, { value: 'least_production', label: 'Menos contas' },
        { value: 'decline', label: 'Maior queda' }, { value: 'transactions', label: 'Mais transações' }, { value: 'name', label: 'Nome da loja' },
      ]} /></label>
    </div>}
    {view === 'agencies' ? <>
    <AgencyColorLegend />
    <div className="portfolio-insights__list-heading"><span aria-live="polite">{agencyIds.length} agências</span><span>Selecione para ver as lojas</span></div>
    <div className="portfolio-insights__list">{agencyIds.map((id) => <AgencyInsight key={id} stores={stores.filter((store) => store.agencyId === id)} onOpen={openAgency} />)}
      {visible.length === 0 && <p className="portfolio-insights__empty">Nenhuma agência encontrada.<button type="button" onClick={() => setSearch('')}>Limpar busca</button></p>}
    </div>
    </> : <>
      <div className="portfolio-insights__list-heading"><span aria-live="polite">{visibleStores.length} de {stores.length} lojas</span><span>Toda a carteira</span></div>
      <div className="portfolio-insights__list" aria-label="Todas as lojas da carteira simulada">
        {visibleStores.map((store) => <StoreInsight key={store.id} store={store} showAgency />)}
        {!visibleStores.length && <p className="portfolio-insights__empty">Nenhuma loja neste filtro.<button type="button" onClick={() => { setStoreSearch(''); setStoreFilter('all'); }}>Limpar filtros</button></p>}
      </div>
    </>}
    <details className="portfolio-insights__method"><summary><CircleHelp size={13} />Como ler os sinais<ChevronDown size={12} /></summary><div><p><b>Ritmo:</b> contas nos primeiros {demo.businessDays} dias úteis de cada mês. Queda maior que 15% gera atenção; alta a partir de 15% sinaliza crescimento. A comparação é de ritmo, não de meta.</p><p><b>Zeradas há meses:</b> nenhuma conta no mês e nos 3 meses anteriores. Isso não significa que a loja nunca produziu.</p><p><b>Oportunidade:</b> ao menos 300 transações e até 2 contas no recorte. Transações não representam clientes únicos ou uma taxa de conversão.</p><p>Datas, calendário, lojas e valores são fictícios, apenas para demonstrar o modelo visual.</p></div></details>
  </div>;
}
