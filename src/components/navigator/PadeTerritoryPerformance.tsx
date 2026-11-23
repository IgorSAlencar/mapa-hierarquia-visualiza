import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layers, Loader2, X } from 'lucide-react';
import type { AuthUser } from '@/lib/authApi';
import { fetchPadeTeam } from '@/lib/padeApi';
import { fetchTerritories, territoryCalendarKey, type SharedTerritory, type TerritoryFocus, type TerritoryMapState } from '@/lib/territoryApi';
import { formatPadePercentage, formatPadePeriod, formatPadeValue } from '@/lib/padePerformance';
import type { PadeEntity, PadeSelection } from '@/lib/padeTeam';
import { buildPadeTerritoryPerformance, padeTerritoryFilters, PADE_TERRITORY_METRICS, TERRITORY_NO_DATA_COLOR, type PadeTerritoryMetric } from '@/lib/padeTerritories';
import './PadeTerritoryPerformance.css';

interface Props {
  user: AuthUser; entity: PadeEntity | null; selection: PadeSelection;
  onMapChange: (state: TerritoryMapState | null) => void;
  focus: TerritoryFocus | null; shared: SharedTerritory | null; onSelect: (key: number) => void;
  onClose: () => void; mapError?: string | null;
  sidebarExpanded?: boolean; onShowMap?: () => void;
}
const EMPTY_PERFORMANCE_MAP: TerritoryMapState = { presentation: 'performance', data: null, selectedKeys: [] };
const bandNumber = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const regionCount = (count: number) => `${count} ${count === 1 ? 'região' : 'regiões'}`;

export default function PadeTerritoryPerformance({ user, entity, selection, onMapChange, focus, shared, onSelect, onClose, mapError, sidebarExpanded, onShowMap }: Props) {
  const [metric, setMetric] = useState<PadeTerritoryMetric>('percentage');
  const filters = padeTerritoryFilters(entity);
  const entityKey = entity ? `${entity.entityType}:${entity.entityKey}` : 'own';
  const filterContext = `${entityKey}:${selection.indicator}:${selection.period}:${selection.view}:${metric}`;
  const [bandFilter, setBandFilter] = useState<{ context: string; ids: number[] } | null>(null);
  const selectedBands = bandFilter?.context === filterContext ? bandFilter.ids : null;
  useEffect(() => { setBandFilter(null); }, [filterContext]);
  const toggleBand = (id: number) => setBandFilter((current) => {
    const ids = current?.context === filterContext ? current.ids : [];
    const next = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
    return next.length ? { context: filterContext, ids: next } : null;
  });
  const territories = useQuery({
    queryKey: ['pade-territories', user.funcional, user.role, filters.ga, filters.coord, territoryCalendarKey()],
    queryFn: ({ signal }) => fetchTerritories({ ...filters, signal }), staleTime: 5 * 60_000, retry: false,
  });
  const team = useQuery({
    queryKey: ['pade-team', user.role, user.funcional, selection.period ?? 'latest', selection.indicator, entityKey, 'commercial'],
    queryFn: ({ signal }) => fetchPadeTeam({ ...selection, indicator: selection.indicator!, entity, level: 'commercial', signal }),
    enabled: selection.indicator !== null, staleTime: 60_000, retry: false,
  });
  const performance = useMemo(() => territories.data && team.data && !territories.isError && !team.isError
    ? buildPadeTerritoryPerformance(territories.data, team.data, selection.view, metric, selectedBands) : null,
  [territories.data, team.data, territories.isError, team.isError, selection.view, metric, selectedBands]);
  useEffect(() => { onMapChange(performance?.state ?? EMPTY_PERFORMANCE_MAP); }, [performance, onMapChange]);
  useEffect(() => () => onMapChange(null), [onMapChange]);
  const selected = performance?.rows.find((row) => row.entityKey === focus?.key);
  const sharedRows = shared ? performance?.rows.filter((row) => shared.managerKeys.includes(row.entityKey)) ?? [] : [];
  const error = territories.error ?? team.error;
  const loading = territories.isPending || team.isPending;
  const unit = team.data?.product?.unit ?? performance?.rows[0]?.product.unit ?? 'quantity_thousands';
  const format = (value: number | null) => metric === 'percentage' ? formatPadePercentage(value) : formatPadeValue(value, unit);
  const formatRange = (value: number) => `${unit === 'currency_millions' ? 'R$ ' : ''}${bandNumber.format(value)}`;
  const period = team.data?.period;
  const reference = territories.data?.period;
  const geographyPeriod = reference ? `${String(reference).slice(0, 4)}-${String(reference).slice(4, 6)}` : null;
  return <section className={`pade-territories${sidebarExpanded && focus ? ' pade-territories--sidebar-open' : ''}`} aria-label="Desempenho por território" aria-busy={loading}>
    <div className="pade-territories__heading">
    <header><Layers size={17} /><h3>Desempenho por território</h3><button type="button" onClick={onClose} aria-label="Fechar desempenho por território"><X size={16} /></button></header>
    <p className="pade-territories__context">{team.data?.product?.label ?? 'Indicador selecionado'} · {selection.view === 'monthly' ? 'Mensal' : 'Acumulado'}{period && ` · ${formatPadePeriod(period)}`}</p>
    {sidebarExpanded && focus && onShowMap && <button type="button" className="pade-territories__show-map" onClick={onShowMap}>Ver mapa e filtros</button>}
    </div>
    <div className="pade-territories__body">
    <div className="pade-territories__metrics" role="group" aria-label="Colorir territórios por">
      {(Object.keys(PADE_TERRITORY_METRICS) as PadeTerritoryMetric[]).map((key) => <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>{PADE_TERRITORY_METRICS[key]}</button>)}
    </div>
    {loading && <p role="status"><Loader2 size={14} className="animate-spin" />Carregando territórios e resultados…</p>}
    {error && <div role="alert"><p>{error.message}</p><button type="button" onClick={() => { void territories.refetch(); void team.refetch(); }}>Tentar novamente</button></div>}
    {mapError && <p role="alert">{mapError}</p>}
    {performance && <>
      <div className="pade-territories__legend" aria-label="Legenda do desempenho">
        <p className="pade-territories__legend-hint">Clique nas cores para filtrar as regiões.</p>
        {metric !== 'percentage' && <>
          <div className="pade-territories__gradient">{performance.bands.map((band) => <button key={band.id} type="button" style={{ background: band.color }}
            aria-label={`Filtrar faixa ${band.id + 1} de ${PADE_TERRITORY_METRICS[metric].toLowerCase()}`}
            aria-pressed={selectedBands?.includes(band.id) ?? false} onClick={() => toggleBand(band.id)} />)}</div>
          <div className="pade-territories__range"><span>{format(performance.min)}</span><span>{format(performance.max)}</span></div>
        </>}
        <ul>{performance.bands.map((band) => {
          const label = band.label ?? (performance.min === performance.max ? formatRange(performance.min)
            : band.id === 0 ? `Abaixo de ${formatRange(band.to)}` : band.id === 4 ? `${formatRange(band.from)} ou mais`
              : `${formatRange(band.from)} a <${formatRange(band.to)}`);
          return <li key={band.id}><button type="button" aria-pressed={selectedBands?.includes(band.id) ?? false} onClick={() => toggleBand(band.id)}>
            <i style={{ background: band.color }} /><span>{label}</span><b>{band.count}</b>
          </button></li>;
        })}</ul>
        <button type="button" className="pade-territories__no-data" aria-pressed={selectedBands?.includes(-1) ?? false} onClick={() => toggleBand(-1)}>
          <i style={{ background: TERRITORY_NO_DATA_COLOR }} /><span>Sem dados válidos{metric === 'percentage' && ' ou sem meta'}</span><b>{performance.unavailable}</b>
        </button>
      </div>
      {selectedBands && <div className="pade-territories__filter-status"><span role="status">Exibindo {performance.rows.length} de {regionCount(performance.allRows.length)}</span><button type="button" onClick={() => setBandFilter(null)}>Limpar filtro</button></div>}
      <details className="pade-territories__regions" open={Boolean(selected) || Boolean(selectedBands) || undefined}>
        <summary>{selected ? <><strong>{selected.regionName}</strong><small>{selected.managerName}</small></> : `Ver regiões · ${regionCount(performance.rows.length)}`}</summary>
        <div className="pade-territories__rows">{performance.rows.map((row) => <button key={row.entityKey} type="button" aria-pressed={focus?.key === row.entityKey} onClick={() => onSelect(row.entityKey)}>
          <i style={{ background: row.color }} /><span><strong>{row.regionName}</strong><small>{row.managerName}{!row.mapped && ' · Sem território mapeado'}</small></span><b>{format(row.value)}</b>
        </button>)}</div>
      </details>
      {sharedRows.length > 1 && <div className="pade-territories__shared"><p>Município compartilhado. Consulte cada região:</p>{sharedRows.map((row) => <button type="button" key={row.entityKey} onClick={() => onSelect(row.entityKey)}><strong>{row.regionName}</strong><small>{row.managerName}</small></button>)}</div>}
      {!performance.rows.length && <p role="status">{selectedBands ? 'Nenhuma região nas faixas selecionadas.' : 'Nenhum gerente comercial encontrado neste recorte.'}</p>}
      {territories.data?.available === false && <p role="status">Base de territórios indisponível para esta referência.</p>}
      {performance.unmapped > 0 && <p role="status">{performance.unmapped} região(ões) sem geometria disponível. Os resultados continuam na lista.</p>}
      <p className="pade-territories__note">Territórios da base atual{geographyPeriod && ` · referência ${formatPadePeriod(geographyPeriod)}`}. Resultado de cada gerente, sem rateio por município. Hachuras indicam municípios compartilhados.</p>
    </>}
    </div>
  </section>;
}
