import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, LoaderCircle, RefreshCw, Users, UsersRound, X } from 'lucide-react';
import type { AuthUser } from '@/lib/authApi';
import { fetchPadeHierarchy } from '@/lib/padeApi';
import { canManagePadeTeam, type PadeEntity, type PadeHierarchyRow, type PadeSelection } from '@/lib/padeTeam';
import { padeHierarchyDisplayRows, padeHierarchyPath, type PadeHierarchyMode, type PadeHierarchySort } from '@/lib/padeHierarchy';
import { formatPadePercentage, formatPadePeriod, formatPadeValue, PADE_STATUS_DETAIL, PADE_STATUS_LABEL } from '@/lib/padePerformance';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SelectField } from '@/components/ui/select-field';
import PadeRing from './PadeRing';
import './PadeHierarchyDialog.css';

interface Props {
  user: AuthUser; selection: PadeSelection; referencePeriod?: string | null;
  onSelectionChange: (selection: PadeSelection) => void;
  onOpenPanel?: (selection: PadeSelection, path?: PadeEntity[]) => void;
}

export default function PadeHierarchyDialog(props: Props) {
  const [open, setOpen] = useState(false);
  const openingPanel = useRef(false);
  if (!canManagePadeTeam(props.user)) return null;
  return <Dialog open={open} onOpenChange={(value) => {
    if (value) openingPanel.current = false;
    if (value && !props.selection.period && props.referencePeriod) {
      props.onSelectionChange({ ...props.selection, period: props.referencePeriod });
    }
    setOpen(value);
  }}>
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <button type="button" className="programs-hud__hierarchy" aria-label="Desempenho da equipe">
              <Users size={17} aria-hidden="true" />
            </button>
          </DialogTrigger>
        </TooltipTrigger>
        <TooltipContent className="programs-hud__hierarchy-tooltip" side="top" align="end" sideOffset={16} collisionPadding={12}>
          Desempenho da equipe
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
    {open && <HierarchyContent key={`${props.user.role}:${props.user.funcional}`} {...props}
      onCloseAutoFocus={(event) => { if (openingPanel.current) event.preventDefault(); }}
      onOpenPanel={props.onOpenPanel ? (selection, path) => {
        openingPanel.current = true;
        setOpen(false);
        props.onOpenPanel?.(selection, path);
      } : undefined} />}
  </Dialog>;
}

function HierarchyContent({ user, selection, onSelectionChange, onOpenPanel, onCloseAutoFocus }: Props & {
  onCloseAutoFocus: (event: Event) => void;
}) {
  const [mode, setMode] = useState<PadeHierarchyMode>('hierarchy');
  const [{ expanded, rootOrder }, setHierarchy] = useState<{ expanded: Set<number>; rootOrder: number[] | null }>(
    () => ({ expanded: new Set(), rootOrder: null }));
  const [sort, setSort] = useState<PadeHierarchySort | null>(null);
  const [focusedRow, setFocusedRow] = useState<string | null>(null);
  const periodsRef = useRef<string[]>([]);
  const query = useQuery({
    queryKey: ['pade-hierarchy', user.role, user.funcional, selection.period ?? 'latest'],
    queryFn: ({ signal }) => fetchPadeHierarchy(selection.period, signal),
    staleTime: 60_000, retry: false,
  });
  const data = query.isError || query.isFetching ? undefined : query.data;
  if (query.data && !query.isError) periodsRef.current = query.data.availablePeriods;
  const period = selection.period ?? data?.period ?? '';
  const rowKey = (row: PadeHierarchyRow) => `${row.entityType}:${row.entityKey}:${row.parentKey ?? 'root'}`;
  const focusedEntity = data?.rows.find((row) => rowKey(row) === focusedRow);
  const focusRow = (row: PadeHierarchyRow) => setFocusedRow((current) => current === rowKey(row) ? null : rowKey(row));
  const visibleRows = padeHierarchyDisplayRows(data?.rows ?? [], selection.view, sort, mode, expanded, rootOrder);
  const changeMode = (next: PadeHierarchyMode) => {
    setMode(next);
    setFocusedRow(null);
  };
  const changeSort = (column: PadeHierarchySort['column']) => setSort((current) => ({ column,
    direction: current?.column === column ? current.direction === 'asc' ? 'desc' : 'asc' : column === 'name' ? 'asc' : 'desc',
  }));
  const sortIcon = (column: PadeHierarchySort['column']) => sort?.column === column
    ? sort.direction === 'asc' ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />
    : <ArrowUpDown size={12} aria-hidden="true" />;
  const ariaSort = (column: PadeHierarchySort['column']) => sort?.column === column
    ? sort.direction === 'asc' ? 'ascending' as const : 'descending' as const : 'none' as const;
  const update = (patch: Partial<PadeSelection>) => onSelectionChange({ ...selection, ...patch });
  const toggle = (key: number) => {
    if (expanded.has(key) && focusedEntity?.parentKey === key) setFocusedRow(null);
    setHierarchy((current) => {
      const next = new Set(current.expanded);
      if (next.has(key)) next.delete(key); else next.add(key);
      // Freeze the current group order while drilling down, including when already sorted.
      return { expanded: next, rootOrder: next.size
        ? current.rootOrder ?? visibleRows.filter((row) => row.entityType === 4).map((row) => row.entityKey) : null };
    });
  };
  const viewLabel = selection.view === 'monthly' ? 'Mensal' : 'Acumulado';
  const renderRow = (row: PadeHierarchyRow, hasChildren = false) => <tr
    className={row.entityType === 4 ? 'pade-hierarchy__coordination' : 'pade-hierarchy__commercial'}
    key={rowKey(row)} data-focused={focusedRow === rowKey(row)} data-entity-type={row.entityType}
    data-entity-key={row.entityKey} data-parent-key={row.parentKey ?? ''}
    onClick={(event) => { if (!(event.target as HTMLElement).closest('button')) focusRow(row); }}>
    <th scope="row" className="pade-hierarchy__identity">
      <div className="pade-hierarchy__person">
        {row.entityType === 4 && hasChildren ? <button type="button" className="pade-hierarchy__expand"
          aria-label={`${expanded.has(row.entityKey) ? 'Recolher' : 'Expandir'} ${row.label}`}
          aria-expanded={expanded.has(row.entityKey)} onClick={() => toggle(row.entityKey)}>
          {expanded.has(row.entityKey) ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
        </button> : <span className="pade-hierarchy__indent" aria-hidden="true" />}
        <button type="button" className="pade-hierarchy__person-name" onClick={() => focusRow(row)}
          aria-label={`Destacar linha de ${row.name || row.label}`} aria-pressed={focusedRow === rowKey(row)}>
          <span className="pade-hierarchy__region">{row.label}</span>
          <strong>{row.name || `${row.roleLabel} ${row.entityKey}`}</strong>
          <small>{row.roleLabel}</small>
        </button>
      </div>
    </th>
    {data!.programs.map((program) => {
      const product = row.products.find((item) => item.indicator === program.indicator)!;
      const metric = product[selection.view];
      const result = metric.percentage === null ? PADE_STATUS_LABEL[metric.status] : formatPadePercentage(metric.percentage);
      return <td key={program.id}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="pade-hierarchy__metric" disabled={!onOpenPanel}
              onClick={() => onOpenPanel?.({ ...selection, indicator: program.indicator, period: data?.period ?? selection.period },
                padeHierarchyPath(data!.rows, row))}
              aria-label={`Ver equipe de ${row.name || row.label} · ${program.title}: ${result} · ${viewLabel}`}>
              <PadeRing percentage={metric.percentage} color={program.color} />
            </button>
          </TooltipTrigger>
          <TooltipContent className="pade-hierarchy__tooltip" side="top">
            <div className="pade-hierarchy__tooltip-heading">
              <i style={{ background: program.color }} aria-hidden="true" />
              <div><span>{viewLabel} · {period ? formatPadePeriod(period) : ''}</span><strong>{program.title}</strong></div>
            </div>
            <div className="pade-hierarchy__tooltip-result"><strong>{formatPadePercentage(metric.percentage)}</strong><span>da meta</span></div>
            <dl className="pade-hierarchy__tooltip-values">
              <div><dt>Meta</dt><dd>{formatPadeValue(metric.target, product.unit)}</dd></div>
              <div><dt>Realizado</dt><dd>{formatPadeValue(metric.delivered, product.unit)}</dd></div>
            </dl>
            {metric.status !== 'ok' && <p className="pade-hierarchy__tooltip-note">{PADE_STATUS_DETAIL[metric.status]}</p>}
            {product.positionIndicator && <p className="pade-hierarchy__tooltip-note">Indicador de posição: valor do período nas duas visões.</p>}
            {onOpenPanel && <div className="pade-hierarchy__tooltip-action"><Users size={13} aria-hidden="true" /><span>Ver equipe</span><ChevronRight size={13} aria-hidden="true" /></div>}
          </TooltipContent>
        </Tooltip>
      </td>;
    })}
  </tr>;

  return <DialogContent className="pade-hierarchy" onCloseAutoFocus={onCloseAutoFocus}>
    <header className="pade-hierarchy__header">
      <span className="pade-hierarchy__hero-icon"><UsersRound size={23} aria-hidden="true" /></span>
      <div className="pade-hierarchy__heading">
        <p className="pade-hierarchy__eyebrow">DESEMPENHO COMERCIAL</p>
        <DialogTitle>Desempenho da equipe</DialogTitle>
        <DialogDescription>{mode === 'commercial' ? 'Gerentes Comerciais de todas as coordenações, dentro da sua gestão.'
          : user.role === 'coordenador' ? 'Sua coordenação e os Gerentes Comerciais vinculados.'
          : 'Gerentes Comerciais III e suas equipes, dentro da sua gestão.'}</DialogDescription>
      </div>
      <DialogClose asChild>
        <button type="button" className="pade-hierarchy__header-close" aria-label="Fechar desempenho da equipe"><X size={20} aria-hidden="true" /></button>
      </DialogClose>
    </header>
    <div className="pade-hierarchy__controls">
      <div className="programs-hud__view" role="group" aria-label="Visão do desempenho da equipe">
        <button type="button" aria-pressed={selection.view === 'monthly'} onClick={() => update({ view: 'monthly' })}>Mensal</button>
        <button type="button" aria-pressed={selection.view === 'accumulated'} onClick={() => update({ view: 'accumulated' })}>Acumulado</button>
      </div>
      <SelectField aria-label="Mês de referência da equipe" value={period}
        disabled={!periodsRef.current.length} onValueChange={(period) => update({ period })}
        options={periodsRef.current.map((value) => ({ value, label: formatPadePeriod(value) }))}
        placeholder="Selecione o mês" />
      <div className="programs-hud__view pade-hierarchy__mode" role="group" aria-label="Organização da equipe">
        <button type="button" aria-pressed={mode === 'hierarchy'} onClick={() => changeMode('hierarchy')}>Por coordenação</button>
        <button type="button" aria-pressed={mode === 'commercial'} onClick={() => changeMode('commercial')}>Todos os gerentes comerciais</button>
      </div>
      {focusedEntity && <div className="pade-hierarchy__focus-control">
        <span>Em destaque: <strong>{focusedEntity.name || focusedEntity.label}</strong></span>
        <button type="button" onClick={() => setFocusedRow(null)}>Limpar destaque</button>
      </div>}
      {mode === 'hierarchy' && expanded.size > 0 && <p className="pade-hierarchy__sort-hint">
        A ordenação mantém as coordenações na posição atual e organiza os gerentes dentro de cada equipe.
      </p>}
    </div>
    <div className="pade-hierarchy__scroll" aria-busy={query.isFetching}>
      {query.isPending || query.isFetching ? <p className="pade-hierarchy__state" role="status">
        <LoaderCircle size={20} className="animate-spin" aria-hidden="true" /> Carregando desempenho da equipe…
      </p> : query.isError ? <div className="pade-hierarchy__state" role="alert">
        <p>{query.error.message}</p>
        <button type="button" onClick={() => void query.refetch()}><RefreshCw size={15} aria-hidden="true" /> Tentar novamente</button>
      </div> : !data?.period || !visibleRows.length ? <p className="pade-hierarchy__state" role="status">
        {!data?.period ? 'Ainda não há dados de desempenho para sua equipe.' : mode === 'commercial'
          ? 'Nenhum Gerente Comercial vinculado ao seu perfil.' : 'Nenhuma equipe vinculada ao seu perfil.'}
      </p> : <TooltipProvider delayDuration={200}>
        <table className="pade-hierarchy__table" data-mode={mode} data-has-focus={Boolean(focusedEntity)}
          aria-label={`Entrega da equipe · ${viewLabel} · ${formatPadePeriod(data.period)}`}>
          <thead><tr><th scope="col" className="pade-hierarchy__identity" aria-sort={ariaSort('name')}>
            <button type="button" className="pade-hierarchy__sort" onClick={() => changeSort('name')} aria-label="Ordenar por região / gerente">
              Região / gerente {sortIcon('name')}
            </button>
          </th>
            {data.programs.map((program) => <th scope="col" key={program.id} aria-sort={ariaSort(program.indicator)}>
              <button type="button" className="pade-hierarchy__sort" onClick={() => changeSort(program.indicator)} aria-label={`Ordenar por ${program.label}`}>
                <span><span className="pade-hierarchy__program-dot" style={{ background: program.color }} aria-hidden="true" />{program.label}</span>
                {sortIcon(program.indicator)}
              </button>
            </th>)}
          </tr></thead>
          <tbody>{visibleRows.map((row) => renderRow(row,
            row.entityType === 4 && data.rows.some((child) => child.entityType === 3 && child.parentKey === row.entityKey)))}</tbody>
        </table>
      </TooltipProvider>}
    </div>
  </DialogContent>;
}
