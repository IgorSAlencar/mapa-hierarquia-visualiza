import { Eye, EyeOff } from 'lucide-react';

export default function SupervisionOutlineButton({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  const label = hidden ? 'Mostrar área de atuação' : 'Ocultar área de atuação';
  return <button type="button" onClick={onToggle} title={label} aria-label={label}
    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-[#a8072a]">
    {hidden ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
  </button>;
}
