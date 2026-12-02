import type { ExecutiveLevel } from './territoryExecutivePortfolios';
import type { ExecutiveStateBasis } from './territoryExecutiveStates';
export interface ExecutivePortfolioView { level: ExecutiveLevel; count: string; maximumSpan: string; focused: string | null; search: string; stateUf: string; page: number }
export const initialExecutivePortfolioView: ExecutivePortfolioView = { level: 'area', count: '4', maximumSpan: '', focused: null, search: '', stateUf: 'all', page: 1 };
export interface ExecutiveMapNavigation { type: 'states' | 'executive'; uf?: string; basis?: ExecutiveStateBasis; groupId?: string }
