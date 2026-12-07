import { useId, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import type { SimulationData, SimulationManager, SimulationResult } from '@/lib/territorySimulation';
import { initialUnitPortfolioView, simulationUnitPortfolio, simulationUnitPortfolioRows, unitPortfolioDetailManager,
  type UnitPortfolioMovement, type UnitPortfolioView } from '@/lib/territorySimulationUnitPortfolios';

const movementLabels: Record<UnitPortfolioMovement, string> = { received: 'Recebida', ceded: 'Cedida', maintained: 'Mantida', changed: 'Muda de gerência' };
const number = (value: number, currency = false, compact = false) => value.toLocaleString('pt-BR', currency
  ? { style: 'currency', currency: 'BRL', notation: compact ? 'compact' : 'standard', maximumFractionDigits: compact ? 1 : 2 }
  : { maximumFractionDigits: 1 });

function ManagerFilter({ managers, value, onChange }: { managers: SimulationManager[]; value: number | null; onChange: (value: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const selected = managers.find(manager => manager.key === value);
  const select = (key: number | null) => { onChange(key); setOpen(false); };
  return <Popover open={open} onOpenChange={setOpen} modal>
    <PopoverTrigger asChild><button type="button" className="territory-unit-manager-filter" role="combobox" aria-label="Filtrar gerência comercial" aria-expanded={open} aria-controls={listId} aria-haspopup="listbox">
      <span><strong>{selected?.name ?? 'Todas as gerências'}</strong><small>{selected?.person || (selected ? 'Responsável não informado' : 'Participantes da simulação')}</small></span><ChevronDown size={15} aria-hidden="true" />
    </button></PopoverTrigger>
    <PopoverContent className="territory-unit-manager-popover w-[var(--radix-popover-trigger-width)] p-0" align="start" collisionPadding={12}>
      <Command label="Buscar gerência comercial"><CommandInput aria-label="Buscar gerência comercial" placeholder="Buscar região ou gerente…" /><CommandList id={listId}><CommandEmpty>Nenhuma gerência encontrada.</CommandEmpty><CommandGroup>
        <CommandItem value="Todas as gerências" onSelect={() => select(null)}><span>Todas as gerências</span>{value == null && <Check size={14} aria-hidden="true" />}</CommandItem>
        {managers.map(manager => <CommandItem key={manager.key} value={`${manager.key} ${manager.name} ${manager.person}`} onSelect={() => select(manager.key)}><span><strong>{manager.name}</strong><small>{manager.person || 'Responsável não informado'}</small></span>{manager.key === value && <Check size={14} aria-hidden="true" />}</CommandItem>)}
      </CommandGroup></CommandList></Command>
    </PopoverContent>
  </Popover>;
}

export default function TerritorySimulationSummaryUnits({ input, result, unit, movedOnly, view, onView, onOpen }: {
  input: SimulationData; result: SimulationResult; unit: 'agencies' | 'stores'; movedOnly?: boolean;
  view: UnitPortfolioView; onView: (view: UnitPortfolioView) => void;
  onOpen: (manager: number, agency: string, store?: string) => void;
}) {
  const rows = useMemo(() => simulationUnitPortfolioRows(input, result, unit, movedOnly), [input, result, unit, movedOnly]);
  const portfolio = useMemo(() => simulationUnitPortfolio(rows, view), [rows, view]);
  const managers = useMemo(() => {
    const keys = new Set(result.before.map(manager => manager.key));
    return input.managers.filter(manager => keys.has(manager.key)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [input, result]);
  const change = (patch: Partial<UnitPortfolioView>) => onView({ ...view, ...patch, page: patch.page ?? 1 });
  const pages = Math.max(1, Math.ceil(portfolio.rows.length / 25)), page = Math.min(view.page, pages);
  const comparing = view.mode === 'compare', selected = view.managerKey != null;
  const unitLabel = unit === 'stores' ? 'lojas' : 'agências';
  const unitName = (count: number) => unit === 'stores' ? count === 1 ? 'loja' : 'lojas' : count === 1 ? 'agência' : 'agências';
  const delta = portfolio.proposed.units - portfolio.current.units;
  const openRow = (row: (typeof portfolio.rows)[number]) => onOpen(unitPortfolioDetailManager(row, view), row.agency, row.store);
  return <section className="territory-summary-units" aria-label={unit === 'stores' ? 'Lojas participantes' : movedOnly ? 'Agências movidas' : 'Agências participantes'}>
    <div className="territory-unit-toolbar">
      <div className="territory-unit-manager-field"><span>Gerência comercial</span><ManagerFilter managers={managers} value={view.managerKey} onChange={managerKey => change({ managerKey, movement: 'all' })} /></div>
      <div className="territory-unit-mode" role="group" aria-label="Carteira da gerência">{([['current', 'Atual'], ['proposed', 'Proposta'], ['compare', 'Comparar']] as const).map(([mode, label]) => <button type="button" key={mode} aria-pressed={view.mode === mode} onClick={() => change({ mode, movement: 'all' })}>{label}</button>)}</div>
      {(selected || view.search || view.movement !== 'all') && <button type="button" className="territory-unit-clear" onClick={() => onView({ ...initialUnitPortfolioView })}>Limpar filtros</button>}
    </div>
    {movedOnly && <p className="territory-unit-scope">Recorte: apenas agências que mudam de gerência.</p>}
    {comparing && selected && <div className="territory-unit-insights" role="region" aria-label="Comparação da carteira selecionada">
      <div className="territory-unit-insights__cards">
        <button type="button" aria-label="Exibir carteira completa" aria-pressed={view.movement === 'all'} onClick={() => change({ movement: 'all' })}><span>Carteira · {unitLabel}</span><strong>{number(portfolio.current.units)}<ArrowRight size={14} aria-hidden="true" />{number(portfolio.proposed.units)}</strong><small>{delta === 0 ? 'Sem variação na quantidade' : `Saldo: ${delta > 0 ? '+' : '−'}${number(Math.abs(delta))} ${unitName(Math.abs(delta))}`}</small></button>
        {([{ key: 'received', label: 'Recebe', icon: ArrowDownLeft }, { key: 'ceded', label: 'Cede', icon: ArrowUpRight }, { key: 'maintained', label: 'Mantém', icon: Check }] as const).map(({ key, label, icon: Icon }) => <button type="button" key={key} data-movement={key} aria-label={`Filtrar unidades ${key === 'received' ? 'recebidas' : key === 'ceded' ? 'cedidas' : 'mantidas'}`} aria-pressed={view.movement === key} onClick={() => change({ movement: view.movement === key ? 'all' : key })}>
          <span><Icon size={13} aria-hidden="true" />{label}</span><strong>{number(portfolio[key].units)}<em>{unitName(portfolio[key].units)}</em></strong><small>{unit === 'agencies' ? `${number(portfolio[key].stores)} ${portfolio[key].stores === 1 ? 'loja acompanha' : 'lojas acompanham'}` : `${number(portfolio[key].agencies)} ${portfolio[key].agencies === 1 ? 'agência' : 'agências'}`}</small>
        </button>)}
      </div>
      {input.productionAvailable && <div className="territory-unit-insights__production" aria-label="Produção média mensal da carteira">{([['credit', 'Crédito médio mensal'], ['business', 'Trx. negócios'], ['accounting', 'Trx. contábeis']] as const).map(([key, label]) => {
        const before = portfolio.current[key], after = portfolio.proposed[key], diff = after - before;
        return <div key={key}><span>{label}</span><strong title={`${number(before, key === 'credit')} → ${number(after, key === 'credit')}`}>{number(before, key === 'credit', true)}<ArrowRight size={12} aria-hidden="true" />{number(after, key === 'credit', true)}</strong><small>{diff === 0 ? 'Sem variação' : `${diff > 0 ? '+' : '−'}${number(Math.abs(diff), key === 'credit', true)}`}</small></div>;
      })}</div>}
      <p>Totais da carteira completa. A busca e os filtros de movimentação afetam apenas a lista abaixo.</p>
    </div>}
    {comparing && !selected && <p className="territory-unit-scope">Selecione uma gerência para comparar o que ela recebe, cede e mantém, junto à variação de produção.</p>}
    <label className="territory-state-search"><Search size={15} aria-hidden="true" /><input aria-label="Buscar unidades do indicador" placeholder="Buscar código, nome, agência ou gerente…" value={view.search} onChange={event => change({ search: event.target.value })} /></label>
    <p className="territory-simulation-summary__note">{number(portfolio.rows.length)} de {number(portfolio.total)} {unitName(portfolio.total)} · {view.mode === 'current' ? 'Carteira atual' : view.mode === 'proposed' ? 'Carteira proposta' : 'Carteira atual e proposta'} · Clique na linha para detalhar. Produção média mensal.</p>
    <div className="territory-summary-units__table" tabIndex={0} role="region" aria-label="Unidades e gerências responsáveis"><table><thead><tr><th>{unit === 'stores' ? 'Loja' : 'Agência'}</th>{unit === 'stores' && <th>Agência</th>}<th>Gerência atual</th><th>Gerência proposta</th>{comparing && <th>Movimentação</th>}{unit === 'agencies' && <th data-numeric>Lojas ativas</th>}{input.productionAvailable && <><th data-numeric>Crédito</th><th data-numeric>Trx. negócios</th><th data-numeric>Trx. contábeis</th></>}</tr></thead>
      <tbody>{portfolio.rows.slice((page - 1) * 25, page * 25).map(row => <tr key={`${row.agency}-${row.id}`} onClick={() => openRow(row)}>
        <th scope="row"><button type="button" onClick={event => { event.stopPropagation(); openRow(row); }}>{row.id} · {row.name}<ChevronRight size={14} aria-hidden="true" /></button></th>
        {unit === 'stores' && <td>{row.agency} · {row.agencyName}</td>}{[row.before, row.after].map((manager, index) => <td key={index} className="territory-summary-unit-manager"><strong>{manager.region}</strong><small>{manager.person}</small></td>)}{comparing && <td><span className="territory-unit-movement" data-movement={row.movement}>{movementLabels[row.movement]}</span></td>}{unit === 'agencies' && <td data-numeric>{number(row.stores)}</td>}
        {input.productionAvailable && <><td data-numeric>{number(row.credit, true)}</td><td data-numeric>{number(row.business)}</td><td data-numeric>{number(row.accounting)}</td></>}
      </tr>)}</tbody>
    </table></div>
    {!portfolio.rows.length && <p className="territory-unit-empty">Nenhuma unidade neste recorte. Ajuste a gerência, a visão da carteira ou a busca.</p>}
    <div className="territory-state-pagination"><button type="button" disabled={page <= 1} onClick={() => change({ page: page - 1 })}>Anterior</button><span>{page} de {pages}</span><button type="button" disabled={page >= pages} onClick={() => change({ page: page + 1 })}>Próxima</button></div>
  </section>;
}
