import { useRef, useState, type ComponentProps } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from './select';

export interface SelectFieldOption {
  value: string | number;
  label: string;
  disabled?: boolean;
  group?: string;
  indented?: boolean;
}

interface SelectFieldProps extends Pick<ComponentProps<typeof SelectTrigger>, 'id' | 'className' | 'aria-label' | 'aria-labelledby' | 'aria-describedby'> {
  value: string | number;
  onValueChange: (value: string) => void;
  options: readonly SelectFieldOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
}

const EMPTY = '__select_field_empty__';

export function SelectField({ value, onValueChange, options, placeholder = 'Selecione', disabled, required, ...triggerProps }: SelectFieldProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [invalid, setInvalid] = useState(false);
  const emptyOption = options.find((option) => option.value === '');
  const selected = String(value);
  const groups = new Map<string, SelectFieldOption[]>();
  for (const option of options) {
    if (required && option.value === '') continue;
    const group = option.group ?? '';
    groups.set(group, [...(groups.get(group) ?? []), option]);
  }
  const items = (entries: SelectFieldOption[]) => entries.map((option) => (
    <SelectItem key={option.value} value={String(option.value) || EMPTY} disabled={option.disabled} data-select-value={String(option.value)}
      className={option.indented ? "pl-8 before:absolute before:left-4 before:top-1/2 before:h-px before:w-2 before:bg-slate-300 before:content-['']" : undefined}>
      {option.label}
    </SelectItem>
  ));
  return <><Select value={selected || (!required && emptyOption ? EMPTY : '')}
    onValueChange={(next) => onValueChange(next === EMPTY ? '' : next)} disabled={disabled}>
    <SelectTrigger {...triggerProps} ref={triggerRef} data-select-value={selected} aria-required={required} aria-invalid={invalid && selected === '' ? true : undefined}>
      <SelectValue placeholder={emptyOption?.label ?? placeholder} />
    </SelectTrigger>
    <SelectContent align="start" sideOffset={4} collisionPadding={12} className="w-[var(--radix-select-trigger-width)]">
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
