import { useId } from 'react';
import { Clock3, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));

interface TimePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  clearable?: boolean;
  compact?: boolean;
}

export function TimePicker({ label, value, onChange, disabled = false, clearable = false, compact = false }: TimePickerProps) {
  const labelId = useId();
  const [hour = '', minute = ''] = value.split(':');

  return (
    <div className="min-w-0">
      <span id={labelId} className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      <div role="group" aria-labelledby={labelId} className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 transition-colors focus-within:border-slate-300">
        {!compact && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <Clock3 className="h-3.5 w-3.5" aria-hidden />
        </span>}
        {[
          { key: 'hour', name: 'Hora', selected: hour, options: HOURS },
          { key: 'minute', name: 'Minuto', selected: minute, options: MINUTES },
        ].map(({ key, name, selected, options }, index) => (
          <div key={key} className="flex min-w-0 flex-1 items-center gap-2">
            {index === 1 && <span className="text-xs font-bold text-slate-400" aria-hidden>:</span>}
            <Select
              value={selected}
              disabled={disabled}
              onValueChange={(next) => onChange(index === 0 ? `${next}:${minute || '00'}` : `${hour || '00'}:${next}`)}
            >
              <SelectTrigger
                aria-label={`${label}: ${name.toLocaleLowerCase('pt-BR')}`}
                className="h-8 flex-1 gap-1 rounded-lg border-transparent bg-transparent px-1.5 py-0 text-xs font-bold tabular-nums text-slate-800 shadow-none hover:border-transparent hover:bg-slate-50 focus:border-transparent focus:ring-0 focus-visible:ring-1 focus-visible:ring-slate-300 data-[state=open]:border-transparent data-[state=open]:bg-slate-100 data-[state=open]:ring-0"
              >
                <SelectValue placeholder="--" />
              </SelectTrigger>
              <SelectContent align="start" sideOffset={4} collisionPadding={12} className="max-h-[min(15rem,var(--radix-select-content-available-height))] w-20 min-w-0 shadow-lg shadow-slate-900/10">
                {options.map((option) => (
                  <SelectItem key={option} value={option} className="font-semibold tabular-nums focus:bg-slate-50 focus:text-slate-900 data-[state=checked]:bg-slate-100 data-[state=checked]:text-slate-900 [&>span:first-child]:text-slate-500">
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
        {clearable && value && (
          <button
            type="button"
            disabled={disabled}
            aria-label={`Limpar ${label.toLocaleLowerCase('pt-BR')}`}
            onClick={() => onChange('')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-300 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
