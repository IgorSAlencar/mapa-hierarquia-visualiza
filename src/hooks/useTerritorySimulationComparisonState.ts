import { useState } from 'react';
import type { ComparisonMapMode } from '@/lib/territorySimulationComparison';

export function useTerritorySimulationComparisonState() {
  const [mode, setMode] = useState<ComparisonMapMode>('changes');
  const [managerKey, setManagerKey] = useState('all'), [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [showStores, setShowStores] = useState(false), [page, setPage] = useState(1);
  return { mode, setMode, managerKey, setManagerKey, search, setSearch, selectedId, setSelectedId, showStores, setShowStores, page, setPage,
    reset: () => { setMode('changes'); setManagerKey('all'); setSearch(''); setSelectedId(undefined); setShowStores(false); setPage(1); } };
}
