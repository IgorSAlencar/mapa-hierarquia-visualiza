import React from 'react';
import type { CSSProperties } from 'react';
import {
  BarChart3,
  ChevronRight,
  ClipboardList,
  Layers,
  Map,
  Minus,
  Route,
  Ruler,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import type { PanelHeaderDragProps } from '@/hooks/usePanelDrag';
import { mergeHeaderDrag } from '@/components/navigator/mergeHeaderDrag';
import { useAuth } from '@/context/AuthContext';
import { canViewTerritories } from '@/lib/territoryApi';

export type NavigatorSection = 'visitas' | 'planejar' | 'comparar' | 'distancia' | 'heatmap' | 'pade-equipe' | 'planejar-equipe';

interface ProductItem {
  id: string;
  label: string;
  icon: React.ElementType;
  accent: string;
  section?: NavigatorSection;
}

const ProductionMapIcon: React.FC<React.HTMLAttributes<HTMLSpanElement>> = ({
  className,
  ...props
}) => (
  <span
    className={cn('relative inline-flex items-center justify-center', className)}
    {...props}
  >
    <Map className="h-full w-full" strokeWidth={1.8} />
    <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-sky-600 text-white ring-2 ring-sky-50">
      <BarChart3 className="h-2 w-2" strokeWidth={2.4} />
    </span>
  </span>
);

const PRODUCTS: ProductItem[] = [
  { id: 'heatmap', label: 'Mapa de produção', icon: ProductionMapIcon, accent: 'text-sky-700 bg-sky-50/90 border-sky-200', section: 'heatmap' },
];

interface SubjectItem {
  id: string;
  label: string;
  icon: React.ElementType;
  accent: string;
  section?: NavigatorSection;
}

const SUBJECTS: SubjectItem[] = [
  { id: 'comparar', label: 'Território de Atuação', icon: Layers, accent: 'text-[#CC092F]', section: 'comparar' },
  { id: 'visitas', label: 'Visitas e Roteiros', icon: Route, accent: 'text-violet-600', section: 'visitas' },
  { id: 'planejar', label: 'Montar meu roteiro', icon: ClipboardList, accent: 'text-blue-600', section: 'planejar' },
  { id: 'distancia', label: 'Análise de Distância', icon: Ruler, accent: 'text-sky-600', section: 'distancia' },
];

interface NavigatorPanelProps {
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  activeSection: NavigatorSection | null;
  onSelectSection: (section: NavigatorSection | null) => void;
  shellStyle?: CSSProperties;
  headerDragProps?: PanelHeaderDragProps;
}

const NavigatorPanel: React.FC<NavigatorPanelProps> = ({
  minimized,
  onMinimize,
  onRestore,
  activeSection,
  onSelectSection,
  shellStyle,
  headerDragProps,
}) => {
  const { user } = useAuth();
  const teamManagementLabel = user?.role === 'supervisor' && !user.isAdmin
    ? 'Minha Situação'
    : 'Gestão de Equipe';
  const subjects = SUBJECTS.filter(
    (subject) => subject.id !== 'comparar' || canViewTerritories(user)
  );

  if (minimized) {
    return (
      <button
        type="button"
        onClick={onRestore}
        data-tutorial="main-navigation"
        className="pointer-events-auto absolute bottom-4 left-0 z-20 flex items-center gap-2 rounded-r-xl border border-l-0 border-slate-200 bg-white py-3 pl-2.5 pr-3 text-slate-700 shadow-lg shadow-slate-900/10 transition-colors hover:bg-slate-50"
        aria-label="Reabrir painel Navegar"
        title="Reabrir painel Navegar"
      >
        <ChevronRight className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
        <span className="text-sm font-semibold leading-tight text-slate-900">Navegar</span>
      </button>
    );
  }

  const header = mergeHeaderDrag(
    'flex shrink-0 items-center justify-between border-b border-slate-200 px-3 py-2',
    headerDragProps
  );

  return (
    <div
      style={shellStyle}
      data-tutorial="main-navigation"
      className="pointer-events-auto flex max-h-full w-[288px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg shadow-slate-900/8"
    >
      <header
        className={header.className}
        style={header.dragStyle}
        {...header.dragHandlers}
        title="Arraste para mover o painel"
      >
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-900">Navegar</h2>
        <button
          type="button"
          data-panel-drag-ignore
          onClick={onMinimize}
          className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
          aria-label="Minimizar painel Navegar"
          title="Minimizar"
        >
          <Minus className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Produtos</p>
        <div className="grid grid-cols-1 gap-2">
          {PRODUCTS.map((product) => (
            (() => {
              const isClickable = Boolean(product.section);
              const isActive = isClickable && activeSection === product.section;
              return (
                <button
                  key={product.id}
                  type="button"
                  data-tutorial={product.section === 'heatmap' ? 'navigation-production' : undefined}
                  onClick={isClickable ? () => onSelectSection(isActive ? null : product.section!) : undefined}
                  aria-pressed={isClickable ? isActive : undefined}
                  className={cn(
                    'flex h-[72px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-lg border p-1.5 text-center transition-all',
                    product.accent,
                    isActive && 'border-sky-400 bg-sky-100 ring-2 ring-sky-200 shadow-sm',
                    isClickable ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-sm' : 'cursor-default'
                  )}
                  title={isClickable ? product.label : `${product.label} (em breve)`}
                >
                  <product.icon
                    className={cn('shrink-0', product.id === 'heatmap' ? 'h-5 w-5' : 'h-4 w-4')}
                    aria-hidden
                  />
                  <span className="line-clamp-2 min-h-[2em] w-full px-0.5 text-[9px] font-medium leading-snug text-slate-700">
                    {product.label}
                  </span>
                </button>
              );
            })()
          ))}
        </div>

        <p className="mb-2 mt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Assuntos</p>
        <div className="space-y-1.5">
          {subjects.map((subject) => {
            const isClickable = Boolean(subject.section);
            const isActive = isClickable && activeSection === subject.section;
            return (
              <button
                key={subject.id}
                type="button"
                data-tutorial={
                  subject.section === 'planejar'
                    ? 'navigation-route-builder'
                    : subject.section === 'visitas'
                      ? 'navigation-visits'
                      : subject.section === 'distancia'
                        ? 'navigation-distance'
                        : undefined
                }
                onClick={
                  isClickable
                    ? () => onSelectSection(isActive ? null : subject.section!)
                    : undefined
                }
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors',
                  isActive
                    ? subject.section === 'planejar'
                      ? 'border-blue-300 bg-blue-50 text-slate-900'
                      : subject.section === 'distancia'
                        ? 'border-sky-300 bg-sky-50 text-slate-900'
                        : subject.section === 'comparar'
                          ? 'border-red-200 bg-red-50 text-slate-900'
                          : 'border-violet-200 bg-violet-50 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700',
                  isClickable ? 'hover:border-slate-300 hover:bg-slate-50' : 'cursor-default opacity-80'
                )}
                title={isClickable ? subject.label : `${subject.label} (em breve)`}
              >
                <subject.icon className={cn('h-4 w-4 shrink-0', subject.accent)} aria-hidden />
                <span className="flex-1 truncate text-sm font-medium">{subject.label}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              </button>
            );
          })}
          {user && (
            <Link
              to="/equipe"
              className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              title={teamManagementLabel}
            >
              <Users className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
              <span className="flex-1 truncate text-sm font-medium">{teamManagementLabel}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

export default NavigatorPanel;
