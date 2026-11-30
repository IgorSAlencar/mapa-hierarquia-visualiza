import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { cn } from '@/lib/utils';

interface Props {
  id?: string;
  'aria-label': string;
  className?: string;
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  options: readonly { value: string | number; label: string }[];
  selectionLabel: string;
}

/** An empty selection means all options; checking items keeps the menu open. */
export function MultiSelectField({ value, onValueChange, options, selectionLabel, className, ...triggerProps }: Props) {
  const label = value.length === 0 ? 'Todos' : value.length === 1
    ? options.find(option => String(option.value) === value[0])?.label ?? value[0]
    : `${value.length} ${selectionLabel}`;
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger {...triggerProps} type="button" title={label}
      className={cn('flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-sm outline-none transition focus-visible:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-100 data-[state=open]:border-sky-500 data-[state=open]:ring-2 data-[state=open]:ring-sky-100', className)}>
      <span className="truncate">{label}</span>
      <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform [[data-state=open]>&]:rotate-180" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" collisionPadding={12} aria-label={triggerProps['aria-label']}
      className="max-h-[min(320px,var(--radix-dropdown-menu-content-available-height))] w-[var(--radix-dropdown-menu-trigger-width)] min-w-[200px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border-slate-200 bg-white p-1.5 shadow-xl">
      <DropdownMenuCheckboxItem checked={value.length === 0} onCheckedChange={() => onValueChange([])}
        onSelect={event => event.preventDefault()}
        className="cursor-pointer rounded-lg py-2.5 pl-3 pr-9 text-xs text-slate-600 focus:bg-sky-50 focus:text-sky-800 [&>span:first-child]:left-auto [&>span:first-child]:right-3">
        Todos
      </DropdownMenuCheckboxItem>
      {options.map(option => {
        const key = String(option.value);
        const checked = value.includes(key);
        return <DropdownMenuCheckboxItem key={key} checked={checked} onSelect={event => event.preventDefault()}
          onCheckedChange={() => onValueChange((checked ? value.filter(item => item !== key) : [...value, key]).sort((a, b) => Number(a) - Number(b)))}
          className="cursor-pointer rounded-lg py-2.5 pl-3 pr-9 text-xs text-slate-600 focus:bg-sky-100 focus:text-sky-800 data-[state=checked]:bg-sky-50 data-[state=checked]:font-semibold data-[state=checked]:text-sky-700 [&>span:first-child]:left-auto [&>span:first-child]:right-3">
          {option.label}
        </DropdownMenuCheckboxItem>;
      })}
    </DropdownMenuContent>
  </DropdownMenu>;
}
