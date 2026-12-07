import { useMemo, useState } from 'react';
import { ArrowLeft, BarChart3 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { TerritoryData } from '@/lib/territoryApi';
import type { SimulationData, SimulationResult } from '@/lib/territorySimulation';
import { simulationSummaryDetail, simulationSummaryRows, type SummaryUnit } from '@/lib/territorySimulationSummary';
import type { SimulationStateView } from '@/lib/territorySimulationStates';
import { initialUnitPortfolioView } from '@/lib/territorySimulationUnitPortfolios';
import type { ExecutiveProposal } from '@/lib/territoryExecutivePortfolios';
import { initialExecutivePortfolioView } from '@/lib/territoryExecutiveView';
import { useTerritorySimulationManagementState } from '@/hooks/useTerritorySimulationManagementState';
import TerritorySimulationManagement from './TerritorySimulationManagement';
import TerritorySimulationStates from './TerritorySimulationStates';
import TerritoryExecutivePortfolios from './TerritoryExecutivePortfolios';
import TerritorySimulationSummaryUnits from './TerritorySimulationSummaryUnits';
import TerritoryBalanceHelp from './TerritoryBalanceHelp';
import './TerritorySimulationSummary.css';

const format = (value: number | null, unit: SummaryUnit) => value == null ? '—' : value.toLocaleString('pt-BR', unit === 'currency'
  ? { style: 'currency', currency: 'BRL' } : { maximumFractionDigits: unit === 'count' ? 0 : 1 });

export default function TerritorySimulationSummaryDetails({ open, label, input, result, base, view, onNavigate, onClose, onRestoreFocus, onMap, onExecutiveMap, onApply }: {
  open: boolean; label: string; input: SimulationData; result: SimulationResult; base: TerritoryData;
  view: SimulationStateView; onNavigate: (view: SimulationStateView) => void; onClose: () => void; onRestoreFocus: () => void;
  onMap: (key: number) => void; onExecutiveMap: (id: string) => void; onApply: (proposal?: ExecutiveProposal) => void;
}) {
  const detail = simulationSummaryDetail(label);
  const row = useMemo(() => simulationSummaryRows(input, result).find(row => row.label === label), [input, result, label]);
  const management = useTerritorySimulationManagementState(detail.type === 'managers' ? detail.filter : 'all', detail.type === 'managers' ? detail.sort : 'distance');
  const [focusedKey, setFocusedKey] = useState<number | null>(null);
  const [unitView, setUnitView] = useState(initialUnitPortfolioView);
  const [executiveView, setExecutiveView] = useState(initialExecutivePortfolioView);
  const openManager = (key: number) => { management.setAgencyId(null); management.setStoreId(null); setFocusedKey(key); };
  const back = () => { setFocusedKey(null); management.setAgencyId(null); management.setStoreId(null); };
  const stateDetail = detail.type === 'states';
  const compactTotals = stateDetail || detail.type === 'units' || focusedKey != null;
  const totals = row && <dl className={`territory-summary-dialog__totals${compactTotals ? ' territory-summary-dialog__totals--compact' : ''}`} aria-label="Totais do indicador na simulação"><div><dt>Atual</dt><dd>{format(row.before, row.unit)}{row.unit === 'km' ? ' km' : ''}</dd></div><div><dt>Proposta</dt><dd>{format(row.after, row.unit)}{row.unit === 'km' ? ' km' : ''}</dd></div></dl>;
  return <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <DialogContent className={`territory-summary-dialog${stateDetail ? ' territory-summary-dialog--states' : ''}${compactTotals ? ' territory-summary-dialog--compact' : ''}`} onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }}>
      <header className="territory-summary-dialog__header"><span><BarChart3 size={22} aria-hidden="true" /></span><div><DialogTitle>{label}</DialogTitle><DialogDescription>{stateDetail ? 'Explore os estados, suas gerências e a carteira proposta.' : 'Detalhamento dos participantes deste indicador · Carteira atual e proposta.'}</DialogDescription></div>{compactTotals && <div className="territory-summary-dialog__global"><span>Total na simulação</span>{totals}</div>}</header>
      {!compactTotals && totals}
      <div className={`territory-summary-dialog__body${focusedKey != null ? ' territory-summary-dialog__body--focused' : ''}`}>
        {focusedKey != null && <button type="button" className="territory-summary-back" onClick={back}><ArrowLeft size={14} aria-hidden="true" />Voltar ao indicador</button>}
        {label === 'Índice de equilíbrio' && focusedKey == null && <p className="territory-summary-dialog__context">Índice de 0 a 100: quanto maior, mais parecidas são as cargas nos critérios selecionados. Confira a distribuição por gerência abaixo. <TerritoryBalanceHelp before={result.balanceBefore} after={result.balanceAfter} consolidated={Boolean(result.options.reduceManagers && !result.options.allowCrossGestao)} /></p>}
        {label === 'Distância média ponderada pela produção (km)' && focusedKey == null && <p className="territory-summary-dialog__context">O indicador dá mais peso às lojas com maior produção nos critérios selecionados. A tabela apresenta também as distâncias simples por gerência para comparação.</p>}
        {label === 'Sedes alteradas' && focusedKey == null && <p className="territory-summary-dialog__context">Gerências com nova sede sugerida, com o mesmo filtro “Nova sede” da visão de gerentes. O deslocamento da sede aparece junto ao nome; as últimas colunas comparam a distância da sede às lojas.</p>}
        {focusedKey != null || detail.type === 'managers' ? <TerritorySimulationManagement state={management} input={input} result={result} base={base} focusedKey={focusedKey} onFocus={setFocusedKey} onMap={onMap} />
          : detail.type === 'states' ? <TerritorySimulationStates input={input} result={result} view={view ?? detail.view} onNavigate={next => { if (next) onNavigate(next); else onClose(); }} onManager={openManager} />
          : detail.type === 'units' ? <TerritorySimulationSummaryUnits input={input} result={result} unit={detail.unit} movedOnly={detail.movedOnly} view={unitView} onView={setUnitView} onOpen={(key, agency, store) => { management.setAgencyId(agency); management.setStoreId(store ?? null); setFocusedKey(key); }} />
          : <TerritoryExecutivePortfolios input={input} result={result} view={executiveView} onView={setExecutiveView} onApply={onApply} onManager={openManager} onMap={onExecutiveMap} />}
      </div>
    </DialogContent>
  </Dialog>;
}
