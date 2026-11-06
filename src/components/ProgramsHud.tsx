import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Eye, EyeOff, LoaderCircle, RefreshCw, UserRound, Users, X } from 'lucide-react';
import type { AuthUser } from '@/lib/authApi';
import { fetchPadePerformance } from '@/lib/padeApi';
import {
  canViewPadePerformance, formatPadePercentage, formatPadePeriod, formatPadeValue,
  padeRingProgress, PADE_STATUS_DETAIL, PADE_STATUS_LABEL,
} from '@/lib/padePerformance';
import { canOpenPadePanel, type PadeEntity, type PadeSelection } from '@/lib/padeTeam';
import './ProgramsHud.css';
import { SelectField } from '@/components/ui/select-field';
import PadeRing from './PadeRing';
import PadeHierarchyDialog from './PadeHierarchyDialog';

const HUD_HIDDEN_STORAGE_KEY = 'mapa-programas-hud-oculto';

interface ProgramsHudProps {
  user: AuthUser;
  selection?: PadeSelection;
  onSelectionChange?: (selection: PadeSelection) => void;
  onOpenPanel?: (selection: PadeSelection, path?: PadeEntity[]) => void;
}
export function ProgramsHud(props: ProgramsHudProps) {
  const { user } = props;
  if (!canViewPadePerformance(user)) return null;
  return <ProgramsHudContent key={user.role + ':' + user.funcional} {...props} />;
}

function ProgramsHudContent({ user, selection: controlled, onSelectionChange, onOpenPanel }: ProgramsHudProps) {
  const [localSelection, setLocalSelection] = useState<PadeSelection>({ indicator: null, view: 'accumulated' });
  const selection = controlled ?? localSelection;
  const { view, period } = selection;
  const updateSelection = (patch: Partial<PadeSelection>) => {
    const next = { ...selection, ...patch };
    setLocalSelection(next); onSelectionChange?.(next);
  };
  const [detailAnchor, setDetailAnchor] = useState<{ left: number; pointerLeft: number } | null>(null);
  const [hidden, setHidden] = useState(() => {
    try { return window.localStorage.getItem(HUD_HIDDEN_STORAGE_KEY) !== '0'; }
    catch { return true; }
  });
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['pade-performance', user.role, user.funcional, period ?? 'latest'],
    queryFn: ({ signal }) => fetchPadePerformance(period, signal),
    enabled: !hidden,
    staleTime: 60_000,
    retry: false,
  });
  const hudRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const programRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const programs = isError ? [] : data?.programs ?? [];
  const selected = programs.find((program) => program.indicator === selection.indicator || program.items.some((item) => item.indicator === selection.indicator));
  const selectedProduct = selected?.items.find((item) => item.indicator === selection.indicator) ?? selected;
  const selectedTitle = selectedProduct === selected ? selected?.title : selectedProduct?.label;
  const selectedMetric = selectedProduct?.[view];
  const viewLabel = view === 'monthly' ? 'Mensal' : 'Acumulado';
  const scopeLabel = data?.scope.entities.length === 1
    ? data.scope.entities[0].label ?? data.scope.label + ' ' + data.scope.entities[0].entityKey
    : data ? data.scope.entities.length + ' entidades · ' + data.scope.label : '';

  useLayoutEffect(() => {
    if (hidden || !selected) return;
    const updateDetailAnchor = () => {
      const hud = hudRef.current;
      const detail = detailRef.current;
      const scroller = scrollerRef.current;
      const program = programRefs.current[selected.id];
      if (!hud || !detail || !scroller || !program) return;
      const hudRect = hud.getBoundingClientRect();
      const programRect = program.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      const center = programRect.left + programRect.width / 2;
      if (center < scrollerRect.left || center > scrollerRect.right) {
        setDetailAnchor(null);
        return;
      }
      const pointerLeft = Math.round(center - hudRect.left);
      const left = Math.round(Math.max(0, Math.min(pointerLeft - detail.offsetWidth / 2, hudRect.width - detail.offsetWidth)));
      setDetailAnchor((current) => current?.left === left && current.pointerLeft === pointerLeft ? current : { left, pointerLeft });
    };
    updateDetailAnchor();
    const scroller = scrollerRef.current;
    scroller?.addEventListener('scroll', updateDetailAnchor, { passive: true });
    window.addEventListener('resize', updateDetailAnchor);
    const observer = new ResizeObserver(updateDetailAnchor);
    if (hudRef.current) observer.observe(hudRef.current);
    if (detailRef.current) observer.observe(detailRef.current);
    return () => {
      scroller?.removeEventListener('scroll', updateDetailAnchor);
      window.removeEventListener('resize', updateDetailAnchor);
      observer.disconnect();
    };
  }, [hidden, selected, view]);

  const setHudHidden = (value: boolean) => {
    setHidden(value);
    if (value) { updateSelection({ indicator: null }); setDetailAnchor(null); }
    try { window.localStorage.setItem(HUD_HIDDEN_STORAGE_KEY, value ? '1' : '0'); }
    catch { /* A preferencia continua valida nesta sessao. */ }
  };
  const scrollPrograms = (direction: -1 | 1) => scrollerRef.current?.scrollBy({ left: direction * 260, behavior: 'smooth' });

  return (
    <aside data-expressinho-platform className="programs-hud" ref={hudRef} aria-label="Painel de desempenho dos programas">
      {hidden ? (
        <button className="programs-hud__restore" type="button" onClick={() => setHudHidden(false)}>
          <Eye size={16} aria-hidden="true" /> Mostrar desempenho
        </button>
      ) : (
        <>
          {selected && selectedMetric && (
            <section className="programs-hud__detail" ref={detailRef}
              style={{ left: detailAnchor?.left ?? 0, visibility: detailAnchor ? 'visible' : 'hidden' }}
              aria-label={'Desempenho de ' + selectedTitle}>
              <div className="programs-hud__detail-header">
                <span className="programs-hud__detail-icon" style={{ backgroundColor: selected.color }} aria-hidden="true">
                  {selected.unit === 'currency_millions' ? 'R$' : '★'}
                </span>
                <div className="programs-hud__detail-heading">
                  <span className="programs-hud__eyebrow">Seu desempenho · {viewLabel}</span>
                  <h2>{selectedTitle}</h2>
                </div>
                <button className="programs-hud__close" type="button" onClick={() => updateSelection({ indicator: null })} aria-label="Fechar detalhes do programa">
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="programs-hud__summary">
                <strong>{formatPadePercentage(selectedMetric.percentage)}</strong>
                <div className="programs-hud__track" role="progressbar"
                  aria-valuenow={selectedMetric.percentage === null ? undefined : padeRingProgress(selectedMetric.percentage)}
                  aria-valuetext={selectedMetric.percentage === null ? PADE_STATUS_LABEL[selectedMetric.status] : formatPadePercentage(selectedMetric.percentage)}
                  aria-valuemin={0} aria-valuemax={100} aria-label={'Progresso de ' + selectedTitle}>
                  <span style={{ width: padeRingProgress(selectedMetric.percentage) + '%', backgroundColor: selected.color }} />
                </div>
              </div>
              <p className="programs-hud__numbers">
                <strong>{formatPadeValue(selectedMetric.delivered, selectedProduct!.unit)}</strong> entregues{' '}
                <span>de {formatPadeValue(selectedMetric.target, selectedProduct!.unit)} de meta</span>
              </p>
              {selectedMetric.status !== 'ok' && <p className="programs-hud__notice">{PADE_STATUS_DETAIL[selectedMetric.status]}</p>}
              {selected.items.length > 0 && (
                <div className="programs-hud__items">
                  {selected.items.map((item) => {
                    const metric = item[view];
                    return (
                      <div className="programs-hud__item" key={item.indicator}>
                        <span className="programs-hud__item-copy">
                          <span className="programs-hud__item-name">
                            <i style={{ backgroundColor: metric.percentage === null ? '#a8b8ce' : selected.color }} aria-hidden="true" />
                            {item.label}
                          </span>
                          <span className="programs-hud__item-values">
                            {formatPadeValue(metric.delivered, item.unit)} de {formatPadeValue(metric.target, item.unit)}
                          </span>
                        </span>
                        <span className="programs-hud__item-result" title={PADE_STATUS_DETAIL[metric.status]}>
                          {metric.percentage === null ? PADE_STATUS_LABEL[metric.status] : formatPadePercentage(metric.percentage)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {selectedProduct!.positionIndicator && <div className="programs-hud__footnote">
                <span>Indicador de posição: utiliza o valor do período nas duas visões.</span>
              </div>}
              {canOpenPadePanel(user) && onOpenPanel && <button type="button" className="programs-hud__team"
                onClick={() => onOpenPanel({ ...selection, period: data?.period ?? period })}>
                {user.role === 'supervisor' ? <UserRound size={15} aria-hidden="true" /> : <Users size={15} aria-hidden="true" />}
                {user.role === 'supervisor' ? 'Meu desempenho' : 'Ver equipe'} <ChevronRight size={15} aria-hidden="true" />
              </button>}
            </section>
          )}
          {selected && detailAnchor && <span className="programs-hud__pointer" style={{ left: detailAnchor.pointerLeft }} aria-hidden="true" />}

          <div className="programs-hud__toolbar">
            <div className="programs-hud__view" role="group" aria-label="Visão do desempenho">
              <button type="button" aria-pressed={view === 'monthly'} onClick={() => updateSelection({ view: 'monthly' })}>Mensal</button>
              <button type="button" aria-pressed={view === 'accumulated'} onClick={() => updateSelection({ view: 'accumulated' })}>Acumulado</button>
            </div>
            {data?.period && (
              <SelectField aria-label="Mês de referência do desempenho" value={data.period} onValueChange={(period) => updateSelection({ period })}
                options={data.availablePeriods.map((value) => ({ value, label: formatPadePeriod(value) }))} />
            )}
            <span className="programs-hud__scope" title={scopeLabel}>{scopeLabel}</span>
            <PadeHierarchyDialog user={user} selection={selection} referencePeriod={data?.period}
              onSelectionChange={(next) => updateSelection(next)} onOpenPanel={onOpenPanel} />
          </div>
          <div className="programs-hud__dock" aria-busy={isFetching}>
            {isPending || isError || !programs.length ? (
              <div className="programs-hud__state" role={isError ? 'alert' : 'status'}>
                {isPending ? <><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Carregando desempenho…</>
                  : isError ? <><span>{error.message}</span><button type="button" onClick={() => void refetch()}><RefreshCw size={14} aria-hidden="true" /> Tentar novamente</button></>
                    : 'Ainda não há dados de desempenho para suas entidades.'}
              </div>
            ) : (
              <>
                <button className="programs-hud__arrow" type="button" onClick={() => scrollPrograms(-1)} aria-label="Ver programas anteriores">
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <div className="programs-hud__scroller" ref={scrollerRef}>
                  {programs.map((program) => {
                    const metric = program[view];
                    const result = metric.percentage === null ? PADE_STATUS_LABEL[metric.status] : formatPadePercentage(metric.percentage) + ' da meta';
                    return (
                      <button className={'programs-hud__program' + (selected?.id === program.id ? ' programs-hud__program--active' : '')}
                        type="button" key={program.id} ref={(element) => { programRefs.current[program.id] = element; }}
                        onClick={() => updateSelection({ indicator: program.indicator })} aria-pressed={selected?.id === program.id}
                        aria-label={program.title + ': ' + result + ' · ' + viewLabel}>
                        <PadeRing className="programs-hud__ring" percentage={metric.percentage} color={program.color} />
                        <span className="programs-hud__label">{program.label}</span>
                      </button>
                    );
                  })}
                </div>
                <button className="programs-hud__arrow" type="button" onClick={() => scrollPrograms(1)} aria-label="Ver próximos programas">
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </>
            )}
            <button className="programs-hud__hide" type="button" onClick={() => setHudHidden(true)} title="Ocultar desempenho" aria-label="Ocultar desempenho">
              <EyeOff size={17} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
