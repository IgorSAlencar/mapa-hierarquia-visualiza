import { useEffect, useId, useState, type ReactNode } from 'react';
import { Settings } from 'lucide-react';
import MapLayerMenu from './MapLayerMenu';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeOnly: boolean;
  onActiveOnlyChange: (value: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
};

export default function StoreLayerMenu({ open, onOpenChange, activeOnly, onActiveOnlyChange, trigger, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  useEffect(() => {
    if (!open) setExpanded(false);
  }, [open]);

  return (
    <MapLayerMenu open={open} onOpenChange={onOpenChange} label="Tipos de lojas"
      hint={expanded ? 'Selecione pelo menos um tipo.' : activeOnly ? 'Somente lojas ativas da carteira.' : 'Modo geral, incluindo encerradas.'}
      trigger={trigger}
      headerAction={
        <button type="button" aria-label="Configurar exibição de lojas" title="Configurar exibição de lojas"
          aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 aria-expanded:border-slate-300 aria-expanded:bg-slate-100 aria-expanded:text-slate-900">
          <Settings className="h-3.5 w-3.5" aria-hidden />
        </button>
      }>
      <fieldset id={id} hidden={!expanded} className="mb-2 border-b border-slate-200 pb-2">
        <legend className="sr-only">Exibição de lojas</legend>
        {[true, false].map(active => (
          <label key={String(active)} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-800 hover:bg-slate-50">
            <input type="radio" name={id} checked={activeOnly === active} onChange={() => onActiveOnlyChange(active)}
              className="h-4 w-4 accent-slate-700" />
            {active ? 'Somente lojas ativas' : 'Todas as lojas (geral)'}
          </label>
        ))}
        <p className="px-2 pt-1 text-[11px] leading-4 text-slate-500">
          {activeOnly ? 'Lojas da carteira com atividade no mês atual ou nos três anteriores, sem encerramento efetivo.'
            : 'Inclui lojas sem atividade e lojas encerradas.'}
        </p>
      </fieldset>
      {children}
    </MapLayerMenu>
  );
}
