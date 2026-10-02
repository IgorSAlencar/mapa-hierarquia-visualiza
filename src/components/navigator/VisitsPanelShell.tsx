import React from 'react';
import { ArrowLeft, ChevronRight, Minus, Route, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface VisitsPanelShellProps {
  titleId: string;
  subtitle: string;
  activeTab: 'operational' | 'retroactive';
  minimized: boolean;
  onMinimizedChange: (minimized: boolean) => void;
  onBack: () => void;
  backLabel?: string;
  onClose: () => void;
  onOperational?: () => void;
  onRetroactive?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}

export default function VisitsPanelShell({
  titleId, subtitle, activeTab, minimized, onMinimizedChange, onBack,
  backLabel = 'Voltar para o menu Navegar', onClose, onOperational, onRetroactive,
  disabled = false, children,
}: VisitsPanelShellProps) {
  return <>
    {minimized && <button
      type="button"
      onClick={() => onMinimizedChange(false)}
      data-visits-sidebar-rail
      data-tutorial="visits-panel"
      className="pointer-events-auto absolute left-0 top-1/2 z-30 flex w-14 -translate-y-1/2 flex-col items-center gap-2 rounded-r-2xl border border-l-0 border-slate-200 bg-white px-2 py-3 text-slate-700 shadow-xl shadow-slate-900/10 transition-colors hover:bg-blue-50"
      aria-label="Reabrir gestão de visitas e roteiros"
      title="Reabrir visitas e roteiros"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm shadow-blue-200">
        <Route className="h-4 w-4" aria-hidden />
      </span>
      <span className="rotate-180 text-[10px] font-bold uppercase tracking-[0.12em] [writing-mode:vertical-rl]">Visitas</span>
      <ChevronRight className="h-4 w-4 text-blue-600" aria-hidden />
    </button>}
    <aside
      style={minimized ? { display: 'none' } : undefined}
      data-visits-sidebar
      data-tutorial="visits-panel"
      className="pointer-events-auto absolute inset-y-0 left-0 z-30 flex w-[min(94vw,410px)] flex-col overflow-hidden border-r border-slate-200 bg-white shadow-2xl shadow-slate-950/20"
      role="dialog"
      aria-labelledby={titleId}
    >
      <header className="shrink-0 border-b border-blue-100 bg-gradient-to-br from-white via-blue-50 to-sky-50 px-4 pb-4 pt-3.5 text-slate-950">
        <div className="flex items-start gap-3">
          <button type="button" onClick={onBack} disabled={disabled}
            className="mt-0.5 rounded-lg p-2 text-slate-500 transition-colors hover:bg-blue-100 hover:text-blue-700 disabled:opacity-50"
            aria-label={backLabel} title="Voltar">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-200">
            <Route className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id={titleId} className="truncate text-base font-bold">Visitas e roteiros</h2>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">{subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button type="button" onClick={() => onMinimizedChange(true)}
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-blue-100 hover:text-blue-700"
              aria-label="Minimizar gestão de visitas" title="Minimizar">
              <Minus className="h-4 w-4" />
            </button>
            <button type="button" onClick={onClose} disabled={disabled}
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
              aria-label="Fechar gestão de visitas" title="Fechar">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>
      <nav className="grid shrink-0 grid-cols-2 gap-1 border-b border-slate-200 p-2" aria-label="Tipo de registro">
        {([
          ['operational', 'Roteiros operacionais', onOperational],
          ['retroactive', 'Registros retroativos', onRetroactive],
        ] as const).map(([tab, label, onClick]) => <button key={tab} type="button"
          aria-pressed={activeTab === tab} disabled={disabled} onClick={onClick}
          className={cn('rounded-lg px-2 py-2 text-xs font-semibold transition-colors disabled:opacity-50',
            activeTab === tab ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100')}
        >{label}</button>)}
      </nav>
      {children}
    </aside>
  </>;
}
