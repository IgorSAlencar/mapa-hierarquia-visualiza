import { useRef, useState, type ComponentProps } from 'react';
import { ChevronRight } from 'lucide-react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from './select';

export interface SelectFieldOption {
  value: string | number;
  label: string;
  disabled?: boolean;
  group?: string;
  indented?: boolean;
  children?: readonly SelectFieldOption[];
}

interface SelectFieldProps extends Pick<ComponentProps<typeof SelectTrigger>, 'id' | 'className' | 'aria-label' | 'aria-labelledby' | 'aria-describedby'> {
  value: string | number;
  onValueChange: (value: string) => void;
  options: readonly SelectFieldOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  accent?: 'default' | 'brand';
}

const EMPTY = '__select_field_empty__';

export function SelectField({ value, onValueChange, options, placeholder = 'Selecione', disabled, required, accent = 'default', ...triggerProps }: SelectFieldProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [invalid, setInvalid] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const emptyOption = options.find((option) => option.value === '');
  const selected = String(value);
  const selectedOption = options.flatMap((option) => [option, ...(option.children ?? [])])
    .find((option) => String(option.value) === selected);
  const setOptionExpanded = (value: string, open: boolean) => setExpanded((current) => {
    const next = new Set(current);
    if (open) next.add(value); else next.delete(value);
    return next;
  });
  const groups = new Map<string, SelectFieldOption[]>();
  for (const option of options) {
    if (required && option.value === '') continue;
    const group = option.group ?? '';
    groups.set(group, [...(groups.get(group) ?? []), option]);
  }
  const item = (option: SelectFieldOption, expandable = false) => <SelectItem
    key={option.value} value={String(option.value) || EMPTY} disabled={option.disabled} data-select-value={String(option.value)}
    aria-expanded={expandable ? expanded.has(String(option.value)) : undefined}
    onKeyDown={expandable ? (event) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault(); event.stopPropagation();
        setOptionExpanded(String(option.value), event.key === 'ArrowRight');
      }
    } : undefined}
    className={option.indented ? "pl-8 before:absolute before:left-4 before:top-1/2 before:h-px before:w-2 before:bg-slate-300 before:content-['']" : 'min-w-0 flex-1'}>
    {option.label}
  </SelectItem>;
  const items = (entries: SelectFieldOption[]) => entries.map((option) => {
    if (!option.children?.length) return item(option);
    const open = expanded.has(String(option.value));
    return <div key={option.value}>
      <div className="flex items-center gap-0.5">
        {item(option, true)}
        <button type="button" disabled={option.disabled} aria-expanded={open}
          aria-label={`${open ? 'Recolher' : 'Expandir'} ${option.label}`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-map-primary/5 focus:outline-none focus:ring-2 focus:ring-map-primary/20 disabled:opacity-40"
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); }}
          onClick={(event) => { event.stopPropagation(); setOptionExpanded(String(option.value), !open); }}>
          <ChevronRight className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && option.children.map((child) => item(child))}
    </div>;
  });
  return <><Select value={selected || (!required && emptyOption ? EMPTY : '')}
    onValueChange={(next) => onValueChange(next === EMPTY ? '' : next)} disabled={disabled}>
    <SelectTrigger {...triggerProps} ref={triggerRef} data-select-accent={accent} data-select-value={selected} aria-required={required} aria-invalid={invalid && selected === '' ? true : undefined}>
      <SelectValue placeholder={emptyOption?.label ?? placeholder}>{selectedOption?.label}</SelectValue>
    </SelectTrigger>
    <SelectContent data-select-accent={accent} align="start" sideOffset={4} collisionPadding={12} className="w-[var(--radix-select-trigger-width)]">
      {[...groups].map(([group, entries]) => group
        ? <SelectGroup key={group}><SelectLabel>{group}</SelectLabel>{items(entries)}</SelectGroup>
        : <SelectGroup key="ungrouped">{items(entries)}</SelectGroup>)}
    </SelectContent>
  </Select>
    {/* A versão atual do Radix escolhe a primeira opção no select interno quando o valor obrigatório está vazio. */}
    {required && <input className="sr-only" tabIndex={-1} aria-hidden="true" required disabled={disabled} value={selected}
      onChange={(event) => onValueChange(event.target.value)} onInvalid={(event) => {
        event.preventDefault(); setInvalid(true); triggerRef.current?.focus();
      }} />}
  </>;
}
