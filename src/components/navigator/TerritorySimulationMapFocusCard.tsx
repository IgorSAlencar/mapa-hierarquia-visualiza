import { useState } from 'react';
import { ArrowLeftRight, ArrowRightLeft, ChartNoAxesColumnIncreasing, Coins, Car, Landmark, Loader2, MapPin, Minus, PanelTopOpen, Route, Scale, Store, X, type LucideIcon } from 'lucide-react';
import type { SimulationMapManagerSummary } from '@/lib/territorySimulationManagement';
import { mapIndicatorLabels, type MapIndicator, type MapIndicatorSelection } from '@/lib/territorySimulationMapIndicators';
import './TerritorySimulationMapFocusCard.css';

type Kind = 'number' | 'currency' | 'km';
const format = (value: number | null, kind: Kind) => value == null ? '—' : kind === 'currency'
  ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 })
  : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${kind === 'km' ? ' km' : ''}`;

export default function TerritorySimulationMapFocusCard({ summary, onClear, seatDistanceKm, seatDistanceSource = 'driving', seatDistanceLoading, seatDistanceFailed, onRetrySeatDistance, activeIndicator, onIndicator }: {
  summary: SimulationMapManagerSummary; onClear: () => void; seatDistanceKm: number | null; seatDistanceLoading: boolean;
  seatDistanceFailed: boolean; onRetrySeatDistance: () => void;
  seatDistanceSource?: 'driving' | 'straight-line';
  activeIndicator: MapIndicatorSelection | null; onIndicator: (selection: MapIndicatorSelection | null) => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const { manager, before, after } = summary;
  const sameSeat = summary.currentSeat === summary.proposedSeat;
  const indicators: { key: MapIndicator; label: string; kind: Kind; icon: LucideIcon }[] = [
    { key: 'agencies', label: 'Agências', kind: 'number', icon: Landmark },
    { key: 'stores', label: 'Lojas ativas', kind: 'number', icon: Store },
    { key: 'averageKm', label: 'Distância média', kind: 'km', icon: Route },
    { key: 'maximumKm', label: 'Distância máxima', kind: 'km', icon: MapPin },
    ...(summary.productionAvailable ? [
      { key: 'credit' as const, label: 'Crédito', kind: 'currency' as const, icon: Coins },
      { key: 'business' as const, label: 'Trx. negócios', kind: 'number' as const, icon: ArrowRightLeft },
      { key: 'accounting' as const, label: 'Trx. contábeis', kind: 'number' as const, icon: ChartNoAxesColumnIncreasing },
      ...(before.breakEven != null ? [{ key: 'breakEven' as const, label: 'Ativos no equilíbrio', kind: 'number' as const, icon: Scale }] : []),
    ] : []),
  ];
  const isActive = (metric: MapIndicator, view: 'current' | 'proposed', goodOnly = false) => activeIndicator?.metric === metric
    && activeIndicator.view === view && !!activeIndicator.goodOnly === goodOnly;

  if (minimized) return <section aria-label="Gerência em foco no mapa" className="tm-map-focus tm-map-focus-minimized" data-minimized="true">
    <button type="button" className="tm-map-focus-restore" aria-label="Expandir painel da gerência" aria-expanded={false} onClick={() => setMinimized(false)}>
      <PanelTopOpen size={18} aria-hidden="true" /><span><small>Gerência em foco</small><strong>{manager.name}</strong></span>
    </button>
    <button type="button" onClick={onClear} aria-label="Limpar foco da gerência" className="tm-map-focus-close"><X size={14} aria-hidden="true" /></button>
  </section>;

  return <section aria-label="Gerência em foco no mapa" tabIndex={0} onWheel={event => event.stopPropagation()} className="tm-map-focus">
    <div className="tm-map-focus-grid">
      <header className="tm-map-focus-identity">
        <div className="tm-map-focus-person">
          <p className="tm-map-focus-eyebrow">Gerência em foco</p>
          <h4>{manager.name}</h4>
          <p className="tm-map-focus-manager">{manager.person || 'Responsável não informado'}</p>
        </div>
        <div className="tm-map-focus-actions">
          <button type="button" onClick={() => setMinimized(true)} aria-label="Minimizar painel da gerência" aria-expanded={true} title="Minimizar painel" className="tm-map-focus-minimize"><Minus size={14} aria-hidden="true" /></button>
          <button type="button" onClick={onClear} aria-label="Limpar foco da gerência" className="tm-map-focus-close"><X size={14} aria-hidden="true" /></button>
        </div>
        <div className="tm-map-focus-movements">
          <span><ArrowLeftRight size={17} aria-hidden="true" />{summary.received} {summary.received === 1 ? 'recebida' : 'recebidas'}</span>
          <span><ArrowRightLeft size={17} aria-hidden="true" />{summary.ceded} {summary.ceded === 1 ? 'cedida' : 'cedidas'}</span>
        </div>
        {summary.absorbed && <p className="tm-map-focus-absorbed">Gerência absorvida na proposta.</p>}
      </header>

      <div className="tm-map-focus-indicators" role="group" aria-label={`Antes e depois de ${manager.name}`}>
        {indicators.map(({ key, label, kind, icon: Icon }) => {
          const current = before[key] as number | null, proposed = after[key] as number | null;
          const delta = current == null || proposed == null ? null : proposed - current;
          const good = summary.thresholds[key] != null;
          return <div key={key} className="tm-map-focus-metric" data-kind={kind} role="group" aria-label={label}>
            <h5><Icon size={19} aria-hidden="true" /><span>{label}</span></h5>
            <dl className="tm-map-focus-values">
              <div><dt>Atual</dt><dd><button type="button" className="tm-map-focus-value-button" disabled={current == null} aria-label={`Ver ${label} · Atual no mapa`} aria-pressed={isActive(key, 'current')}
                onClick={() => onIndicator({ metric: key, view: 'current' })} title={current == null ? 'Sem dados' : `Ver ${label.toLowerCase()} da carteira atual no mapa`}>{format(current, kind)}</button></dd>
                {good && <small><button type="button" className="tm-map-focus-value-button" aria-label={`Ver lojas boas de ${label} · Atual no mapa`} aria-pressed={isActive(key, 'current', true)} onClick={() => onIndicator({ metric: key, view: 'current', goodOnly: true })}>{before.good[key]} lojas boas</button></small>}</div>
              <div className="tm-map-focus-proposed"><dt>Proposta</dt><dd title={delta == null ? 'Sem dados para comparar' : `Variação: ${delta > 0 ? '+' : ''}${format(delta, kind)}`}><button type="button" className="tm-map-focus-value-button" disabled={proposed == null} aria-label={`Ver ${label} · Proposta no mapa`} aria-pressed={isActive(key, 'proposed')}
                onClick={() => onIndicator({ metric: key, view: 'proposed' })} title={proposed == null ? 'Sem dados' : `Ver ${label.toLowerCase()} da carteira proposta no mapa`}>{format(proposed, kind)}</button></dd>
                {good && <small><button type="button" className="tm-map-focus-value-button" aria-label={`Ver lojas boas de ${label} · Proposta no mapa`} aria-pressed={isActive(key, 'proposed', true)} onClick={() => onIndicator({ metric: key, view: 'proposed', goodOnly: true })}>{after.good[key]} lojas boas</button></small>}</div>
            </dl>
          </div>;
        })}
      </div>

      <div className={`tm-map-focus-seats${sameSeat ? ' tm-map-focus-seats-single' : ''}`}>
        <div className="tm-map-focus-seat"><h5><MapPin size={19} aria-hidden="true" />Sede atual</h5><p>{summary.currentSeat}</p></div>
        {!sameSeat && <div className="tm-map-focus-seat tm-map-focus-seat-proposed">
          <h5><MapPin size={19} aria-hidden="true" />{summary.seatChanged ? 'Sede proposta' : 'Na proposta'}</h5><p>{summary.proposedSeat}</p>
          {summary.seatChanged && !summary.absorbed && <div role="group" aria-label="Distância da troca de sede" className="tm-map-focus-transfer">
            <p><Car size={15} aria-hidden="true" /><span>Troca de sede</span></p>
            <div role="status">
              {seatDistanceLoading ? <span className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" aria-hidden="true" />Calculando trajeto de carro…</span>
                : seatDistanceKm != null ? <strong>{seatDistanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</strong>
                  : <span>Distância indisponível</span>}
            </div>
            <span>{seatDistanceSource === 'straight-line' ? 'linha reta' : 'de carro'}</span>
            {!seatDistanceLoading && seatDistanceFailed && <button type="button" onClick={onRetrySeatDistance}>Tentar rota de carro</button>}
          </div>}
        </div>}
      </div>
    </div>
    {activeIndicator && <div className="tm-map-focus-active-filter" role="status"><span>No mapa: {mapIndicatorLabels[activeIndicator.metric]}{activeIndicator.goodOnly ? ' · lojas boas' : ''} · {activeIndicator.view === 'current' ? 'Atual' : 'Proposta'}</span><button type="button" onClick={() => onIndicator(null)}>Limpar filtro</button></div>}
    {summary.ignoredCoordinates > 0 && <footer className="tm-map-focus-note"><p>{summary.ignoredCoordinates} lojas fora dos cálculos de distância.</p></footer>}
  </section>;
}
