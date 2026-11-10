import React, { useId, useState } from 'react';
import { ChevronDown, LoaderCircle, Minus, Sparkles } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { SUGGESTED_VISIT_MINUTES, SUGGESTION_MARGIN_MINUTES, type RouteSuggestionResult } from '@/lib/routeSuggestion';
import ExpressinhoDialogue from '@/components/mini-pet/ExpressinhoDialogue';

interface Props {
  result: RouteSuggestionResult | null;
  busy: boolean;
  adjusted: boolean;
  selectedCount: number;
  agendaMinutes: number;
  metricsLoading: boolean;
  metricsApproximate: boolean;
  exceedsLimit: boolean;
  focus: string;
  startTime: string;
  endTime: string;
  maxDetourMinutes: number;
  hasDestination: boolean;
  onEndTimeChange: (value: string) => void;
  onMaxDetourChange: (value: number) => void;
  onRegenerate: () => void;
  onViewStores: () => void;
  className?: string;
  compact?: boolean;
  emphasize?: boolean;
}

const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));
const duration = (value: number) => `${Math.floor(value / 60)}h${String(value % 60).padStart(2, '0')}`;

export default function RouteSuggestionCard({
  result, busy, adjusted, selectedCount, agendaMinutes, metricsLoading, metricsApproximate,
  exceedsLimit, focus, startTime, endTime, maxDetourMinutes, hasDestination,
  onEndTimeChange, onMaxDetourChange, onRegenerate, onViewStores, className, compact = false, emphasize = false,
}: Props) {
  const [collapsed, setCollapsed] = useState(compact);
  const [dialogueOpen, setDialogueOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [explanationOpen, setExplanationOpen] = useState(false);
  const fieldId = useId();
  const [hour, minute] = endTime.split(':');
  const ready = result?.status === 'ready';
  const pending = busy || (!result && !adjusted);
  const title = adjusted ? 'Roteiro ajustado' : 'Roteiro sugerido';
  const shownAgenda = adjusted ? agendaMinutes : result?.agendaMinutes ?? 0;
  const subtitle = busy ? 'Calculando visitas e percurso...' : adjusted ? 'Sua seleção foi preservada' : ready ? 'Você pode ajustar a seleção' : pending ? 'Aguardando as oportunidades...' : 'Revise os critérios da sugestão';
  const message = pending ? (busy ? 'Estou comparando oportunidades e conferindo o tempo do percurso.' : 'Vou sugerir as visitas assim que as oportunidades estiverem disponíveis.')
    : exceedsLimit ? 'Essa seleção passa do horário limite. Vamos ajustar as lojas ou o tempo disponível?'
    : adjusted && metricsLoading ? 'Mantive sua seleção. Estou conferindo o tempo da agenda com essas lojas.'
    : adjusted && metricsApproximate ? 'Sua seleção foi preservada. O tempo da agenda ainda é uma estimativa; revise o percurso antes de confirmar.'
    : adjusted ? `Combinado: ${selectedCount} loja${selectedCount === 1 ? '' : 's'} na sua seleção. Você pode revisar ou pedir outra sugestão.`
    : ready ? `Encontrei ${selectedCount} loja${selectedCount === 1 ? '' : 's'} para sua agenda até ${endTime}. Quer conferir as visitas?`
    : result?.message || 'Revise o percurso e os critérios para sugerirmos suas visitas.';
  const explanation = `Comparo o foco ${focus.toLocaleLowerCase('pt-BR')} com as oportunidades e o tempo por estrada. Reservo ${SUGGESTED_VISIT_MINUTES} min por visita e ${SUGGESTION_MARGIN_MINUTES} min de margem.${hasDestination ? ' Também considero o destino e o desvio permitido.' : ''}`;

  return (
    <section data-route-suggestion aria-label="Roteiro sugerido" className={cn('pointer-events-none relative font-sans text-slate-700', className)}>
      <ExpressinhoDialogue compact announce portraitSide="right" boxClassName={cn('pointer-events-auto', emphasize && 'expressinho-dialogue__box--emphasized')}
        open={dialogueOpen} onOpenChange={open => { setDialogueOpen(open); setSettingsOpen(false); }}
        context={<h3 className="flex items-center gap-1">{pending && <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />}{title}</h3>}
        message={collapsed ? ready && !busy ? `${selectedCount} loja${selectedCount === 1 ? '' : 's'} · até ${endTime}` : subtitle : explanationOpen ? `${explanation}${!ready || adjusted || pending ? ` ${message}` : ''}` : message}
        toolbar={<button type="button" aria-label={collapsed ? 'Expandir sugestão de roteiro' : 'Recolher sugestão de roteiro'} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
        </button>}>
        {!collapsed && <>
        <button type="button" className="expressinho-dialogue__response" aria-expanded={explanationOpen} onClick={() => setExplanationOpen(value => !value)}>{explanationOpen ? 'Voltar à sugestão' : ready && !pending && !adjusted ? 'Como você escolheu?' : 'Como funciona a sugestão?'}</button>
        <div className="w-full border-t border-slate-300/60 pt-2">
        <div>
          {ready || adjusted ? <>
            <p className="text-xs font-semibold text-slate-900">{selectedCount} loja{selectedCount === 1 ? '' : 's'} {adjusted ? 'selecionada' : 'pré-selecionada'}{selectedCount === 1 ? '' : 's'}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 tabular-nums">
              {busy || (adjusted && metricsLoading) ? 'Validando o tempo da agenda...' : <>
                {adjusted && metricsApproximate ? '≈ ' : ''}{duration(shownAgenda)} de agenda
                {!adjusted && ready && hasDestination && ` · +${result.detourMinutes} min de desvio`}
              </>}
            </p>
          </> : null}
          {adjusted && result && !ready && !pending && <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{result.message}</p>}
          {exceedsLimit && !busy && <p className="mt-1.5 text-[11px] text-amber-700">A seleção ultrapassa o horário limite. Ajuste as lojas ou a agenda.</p>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" disabled={selectedCount === 0} onClick={onViewStores} className="text-[11px] font-medium text-violet-700 hover:text-violet-900 disabled:text-slate-400">Ver lojas</button>
          <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
            <PopoverTrigger asChild>
              <button type="button" className="text-[11px] font-medium text-slate-500 hover:text-violet-700">Ajustar</button>
            </PopoverTrigger>
            <PopoverContent align="start" side="bottom" sideOffset={10} collisionPadding={12} className="w-[min(280px,calc(100vw-24px))] rounded-xl border-slate-200 bg-white p-3.5 shadow-xl">
              <p className="text-xs font-semibold text-slate-900">Tempo disponível</p>
              <div role="group" aria-label="Horário limite do roteiro" className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">Concluir até</span>
                <div className="grid grid-cols-[52px_auto_52px] items-center gap-1">
                  {[
                    { key: 'hour', label: 'Hora limite', value: hour, options: HOURS },
                    { key: 'minute', label: 'Minuto limite', value: minute, options: MINUTES },
                  ].map(({ key, label, value, options }, index) => <React.Fragment key={key}>
                    {index === 1 && <span aria-hidden="true" className="text-xs text-slate-400">:</span>}
                    <Select value={value} onValueChange={next => onEndTimeChange(index === 0 ? `${next}:${minute}` : `${hour}:${next}`)}>
                      <SelectTrigger id={`${fieldId}-${key}`} aria-label={label} className="h-7 gap-1 rounded-md px-1.5 py-0 text-[11px] font-medium tabular-nums shadow-none focus:ring-violet-100 [&>svg]:h-3 [&>svg]:w-3"><SelectValue /></SelectTrigger>
                      <SelectContent className="max-h-60 w-20 min-w-0" collisionPadding={12}>
                        {options.map(option => <SelectItem key={option} value={option} className="text-xs tabular-nums focus:bg-violet-50 focus:text-violet-700">{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </React.Fragment>)}
                </div>
              </div>
              {hasDestination && <div className="mt-3 flex items-center justify-between gap-2">
                <label htmlFor={`${fieldId}-detour`} className="text-[11px] text-slate-600">Desvio máximo</label>
                <Select value={String(maxDetourMinutes)} onValueChange={value => onMaxDetourChange(Number(value))}>
                  <SelectTrigger id={`${fieldId}-detour`} aria-label="Desvio máximo" className="h-7 w-28 px-2 text-[11px] shadow-none focus:ring-violet-100"><SelectValue /></SelectTrigger>
                  <SelectContent>{[15, 30, 45, 60, 90, 120].map(value => <SelectItem key={value} value={String(value)} className="text-xs">{value} minutos</SelectItem>)}</SelectContent>
                </Select>
              </div>}
              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">Saída às {startTime} · {SUGGESTED_VISIT_MINUTES} min por visita · {SUGGESTION_MARGIN_MINUTES} min de margem.</p>
              <button type="button" disabled={busy} onClick={() => { setSettingsOpen(false); onRegenerate(); }} className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50"><Sparkles className="h-3.5 w-3.5" />Aplicar e refazer</button>
            </PopoverContent>
          </Popover>
          <button type="button" disabled={pending} aria-label={result?.status === 'unavailable' ? 'Tentar novamente' : 'Refazer sugestão'} onClick={onRegenerate} className="text-[11px] font-medium text-violet-700 hover:text-violet-900 disabled:text-slate-400">{result?.status === 'unavailable' ? 'Tentar novamente' : 'Refazer'}</button>
        </div>
        </div>
      </>}
      </ExpressinhoDialogue>
    </section>
  );
}
