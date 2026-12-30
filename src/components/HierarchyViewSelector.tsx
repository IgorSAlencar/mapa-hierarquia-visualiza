import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  preview: boolean;
  onChange: (preview: boolean) => void;
  compact?: boolean;
};

export function HierarchyViewSelector({ preview, onChange, compact }: Props) {
  return (
    <div role="group" aria-label="Visão da hierarquia" className={cn(
      'grid grid-cols-2 border border-slate-200',
      compact
        ? 'w-[202px] gap-1 rounded-full bg-white p-1 shadow-sm'
        : 'relative mx-auto w-60 max-w-full gap-4 rounded-lg bg-slate-100 p-1 after:absolute after:left-1/2 after:top-1/2 after:h-5 after:w-px after:-translate-y-1/2 after:bg-slate-300',
    )}>
      {['Visão atual', 'Prévia 2027'].map((label, index) => {
        const isPreview = index === 1;
        const selected = preview === isPreview;
        return (
          <button key={label} type="button" aria-pressed={selected}
            onClick={() => { if (!selected) onChange(isPreview); }}
            className={cn(
              'inline-flex items-center justify-center gap-1 whitespace-nowrap text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-slate-800 focus-visible:ring-offset-1',
              compact ? 'h-9 rounded-full px-1' : 'h-8 rounded-md px-1 text-[11px] sm:h-7',
              selected ? 'cursor-default bg-[#900F15] text-white shadow-sm' : 'text-slate-600 hover:bg-red-50 hover:text-[#900F15]',
            )}>
            {selected && <Check aria-hidden="true" className={compact ? 'h-4 w-4' : 'h-3.5 w-3.5'} strokeWidth={2.5} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}
