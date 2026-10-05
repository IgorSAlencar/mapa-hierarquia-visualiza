import React, { useId, useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronDown, Clock3 } from 'lucide-react';
import { ptBR } from 'date-fns/locale';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

interface RouteDateTimePickerProps {
  date: string;
  startTime: string;
  onDateChange: (value: string) => void;
  onStartTimeChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  accent?: 'violet' | 'blue';
}

const QUICK_TIMES = ['08:00', '09:00', '10:00', '13:00'];
const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));

const ACCENT_CLASSES = {
  violet: {
    trigger: 'hover:border-violet-200 focus-visible:ring-violet-400',
    open: 'border-violet-300 ring-violet-100',
    icon: 'bg-violet-50 text-violet-600',
    text: 'text-violet-600',
    day: 'hover:bg-violet-50 hover:text-violet-700',
    selected: 'bg-violet-600 hover:bg-violet-700 focus:bg-violet-600',
    today: 'border-violet-300 bg-violet-50 text-violet-700',
    timeTrigger: 'hover:border-violet-300 focus:border-violet-400 focus:ring-violet-100 data-[state=open]:border-violet-400 data-[state=open]:ring-violet-100',
    timeItem: 'focus:bg-violet-50 focus:text-violet-700 data-[state=checked]:bg-violet-100 data-[state=checked]:text-violet-700 [&>span:first-child]:text-violet-600',
    quickFocus: 'focus-visible:ring-violet-400',
    quickSelected: 'border-violet-200 bg-violet-100 text-violet-700',
    quickIdle: 'hover:border-violet-200 hover:text-violet-700',
    confirm: 'bg-slate-900 hover:bg-violet-700',
  },
  blue: {
    trigger: 'hover:border-blue-200 focus-visible:ring-blue-400',
    open: 'border-blue-300 ring-blue-100',
    icon: 'bg-blue-50 text-blue-600',
    text: 'text-blue-600',
    day: 'hover:bg-blue-50 hover:text-blue-700',
    selected: 'bg-blue-600 hover:bg-blue-700 focus:bg-blue-600',
    today: 'border-blue-300 bg-blue-50 text-blue-700',
    timeTrigger: 'hover:border-blue-300 focus:border-blue-400 focus:ring-blue-100 data-[state=open]:border-blue-400 data-[state=open]:ring-blue-100',
    timeItem: 'focus:bg-blue-50 focus:text-blue-700 data-[state=checked]:bg-blue-100 data-[state=checked]:text-blue-700 [&>span:first-child]:text-blue-600',
    quickFocus: 'focus-visible:ring-blue-400',
    quickSelected: 'border-blue-200 bg-blue-100 text-blue-700',
    quickIdle: 'hover:border-blue-200 hover:text-blue-700',
    confirm: 'bg-blue-600 hover:bg-blue-700',
  },
};

function parseLocalDate(value: string): Date | undefined {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day);
}

function toLocalIsoDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatRouteDate(value: string): string {
  const parsed = parseLocalDate(value);
  if (!parsed) return 'Escolha uma data';
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(parsed).replace('.', '');
}

const RouteDateTimePicker: React.FC<RouteDateTimePickerProps> = ({
  date,
  startTime,
  onDateChange,
  onStartTimeChange,
  className,
  disabled = false,
  accent = 'violet',
}) => {
  const [open, setOpen] = useState(false);
  const timeFieldId = useId();
  const [hour, minute] = startTime.split(':');
  const selectedDate = useMemo(() => parseLocalDate(date), [date]);
  const colors = ACCENT_CLASSES[accent];

  return (
    <Popover open={open && !disabled} onOpenChange={next => setOpen(next && !disabled)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          data-panel-drag-ignore
          aria-label={`Data do roteiro: ${formatRouteDate(date)}, início às ${startTime}`}
          className={cn(
            'group flex min-h-10 min-w-[170px] items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/90 px-2.5 text-left transition',
            'hover:bg-white hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
            colors.trigger,
            open && cn('bg-white ring-2', colors.open),
            className
          )}
        >
          <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', colors.icon)}>
            <CalendarDays className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0 flex-1 overflow-hidden">
            <span className="block text-[8px] font-bold uppercase tracking-[0.12em] text-slate-500">Data do roteiro</span>
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] font-bold capitalize text-slate-900">
              {formatRouteDate(date)}
              <span className="h-3 w-px bg-slate-300" aria-hidden="true" />
              <Clock3 className={cn('h-3 w-3', colors.text)} />
              {startTime}
            </span>
          </span>
          <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform', open && cn('rotate-180', colors.text))} />
        </button>
      </PopoverTrigger>

      <PopoverContent
        data-panel-drag-ignore
        align="start"
        alignOffset={-10}
        side="top"
        sideOffset={22}
        className="w-[min(300px,calc(100vw-24px))] overflow-hidden rounded-xl border-slate-200 bg-white p-0 shadow-xl shadow-slate-900/15"
      >
        <Calendar
          mode="single"
          locale={ptBR}
          selected={selectedDate}
          onSelect={(value) => {
            if (value) onDateChange(toLocalIsoDate(value));
          }}
          initialFocus
          className="p-2.5"
          classNames={{
            month: 'w-full space-y-2.5',
            table: 'w-full border-collapse',
            head_row: 'flex justify-between',
            head_cell: 'w-8 rounded-md text-center text-[9px] font-bold uppercase text-slate-400',
            row: 'mt-1 flex w-full justify-between',
            cell: 'relative h-8 w-8 p-0 text-center text-xs focus-within:relative focus-within:z-20',
            day: cn('h-8 w-8 rounded-lg p-0 text-[11px] font-semibold text-slate-700 transition', colors.day),
            day_selected: cn('text-white hover:text-white focus:text-white', colors.selected),
            day_today: cn('border', colors.today),
            day_outside: 'text-slate-300 opacity-60',
            caption_label: 'text-xs font-bold capitalize text-slate-800',
            nav_button: cn('inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white p-0 text-slate-500 opacity-100 [&>svg]:mx-auto [&>svg]:shrink-0', colors.day),
          }}
        />

        <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-2.5">
          <div role="group" aria-label="Horário de início" className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-500">
              <Clock3 className={cn('h-3.5 w-3.5 shrink-0', colors.text)} />
              Horário de início
            </span>
            <div className="grid shrink-0 grid-cols-[52px_auto_52px] items-center gap-1">
              {[
                { key: 'hour', label: 'Hora', value: hour, options: HOURS },
                { key: 'minute', label: 'Minuto', value: minute, options: MINUTES },
              ].map(({ key, label, value, options }, index) => (
                <React.Fragment key={key}>
                  {index === 1 && <span aria-hidden="true" className="text-xs text-slate-400">:</span>}
                  <div className="min-w-0">
                    <label htmlFor={`${timeFieldId}-${key}`} className="sr-only">{label}</label>
                    <Select
                      value={value}
                      onValueChange={(next) => onStartTimeChange(index === 0 ? `${next}:${minute}` : `${hour}:${next}`)}
                    >
                      <SelectTrigger
                        id={`${timeFieldId}-${key}`}
                        aria-label={`${label} de início`}
                        className={cn('h-7 gap-1 rounded-md px-1.5 py-0 text-[11px] font-medium tabular-nums text-slate-700 shadow-none [&>svg]:h-3 [&>svg]:w-3', colors.timeTrigger)}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent
                        align="start"
                        sideOffset={4}
                        collisionPadding={12}
                        className="max-h-[min(15rem,var(--radix-select-content-available-height))] w-20 min-w-0"
                      >
                        {options.map((option) => (
                          <SelectItem
                            key={option}
                            value={option}
                            className={cn('font-semibold tabular-nums', colors.timeItem)}
                          >
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
          <div className="mt-2.5 flex gap-1.5" aria-label="Sugestões de horário">
            {QUICK_TIMES.map((time) => (
              <button
                key={time}
                type="button"
                aria-pressed={startTime === time}
                onClick={() => onStartTimeChange(time)}
                className={cn(
                  'flex-1 rounded-lg border px-1.5 py-1 text-[9px] font-bold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
                  colors.quickFocus,
                  startTime === time
                    ? colors.quickSelected
                    : cn('border-slate-200 bg-white text-slate-500', colors.quickIdle)
                )}
              >
                {time}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn('mt-2.5 flex h-8 w-full items-center justify-center gap-2 rounded-lg text-[11px] font-bold text-white transition', colors.confirm)}
          >
            <Check className="h-3.5 w-3.5" />
            Confirmar data e horário
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default RouteDateTimePicker;
