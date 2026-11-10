import type { AuthUser } from './authApi';

export type PadeView = 'monthly' | 'accumulated';
export type PadeUnit = 'currency_millions' | 'quantity_thousands';
export type PadeMetricStatus = 'ok' | 'no_target' | 'missing_data' | 'missing_previous' | 'incomplete_history';
export interface PadeMetric {
  target: number | null;
  delivered: number | null;
  percentage: number | null;
  gap: number | null;
  status: PadeMetricStatus;
}
export interface PadeProduct {
  indicator: number;
  color?: string;
  label: string;
  unit: PadeUnit;
  positionIndicator: boolean;
  monthly: PadeMetric;
  accumulated: PadeMetric;
}
export interface PadeProgram extends PadeProduct {
  id: string;
  title: string;
  color: string;
  items: PadeProduct[];
}
export interface PadePerformance {
  period: string | null;
  availablePeriods: string[];
  scope: { type: number; label: string; entities: { entityKey: number; label: string | null }[] };
  programs: PadeProgram[];
}

export function canViewPadePerformance(user: AuthUser | null): user is AuthUser {
  return Boolean(user && !user.isAdmin && ['gerente_area', 'coordenador', 'supervisor'].includes(user.role));
}

const percentageFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const valueFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const formatPadePercentage = (value: number | null) => value === null ? '—' : `${percentageFormat.format(value)}%`;
export const padeRingProgress = (value: number | null) => Math.max(0, Math.min(100, value ?? 0));
export function formatPadeValue(value: number | null, unit: PadeUnit) {
  if (value === null) return '—';
  return unit === 'currency_millions'
    ? `R$ ${valueFormat.format(value)}`
    : valueFormat.format(value);
}
export function formatPadePeriod(period: string) {
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${period}-01T12:00:00Z`));
}
export const PADE_STATUS_LABEL: Record<PadeMetricStatus, string> = {
  ok: '', no_target: 'Sem meta', missing_data: 'Sem dados',
  missing_previous: 'Sem base anterior', incomplete_history: 'Histórico incompleto',
};
export const PADE_STATUS_DETAIL: Record<PadeMetricStatus, string> = {
  ok: '', no_target: 'A meta deste período está zerada ou não permite calcular o percentual.',
  missing_data: 'Ainda não há dados completos deste indicador para o seu escopo.',
  missing_previous: 'Falta o mês anterior para calcular a visão mensal.',
  incomplete_history: 'Faltam meses no histórico para calcular o acumulado.',
};
