import { useState } from 'react';

/** Owned by the simulation session so map previews cannot erase drilldown/filter state. */
export function useTerritorySimulationManagementState(initialFilter = 'all', initialSort = 'distance') {
  const [search, setSearch] = useState(''), [filter, setFilter] = useState(initialFilter), [sort, setSort] = useState(initialSort);
  const [agencyId, setAgencyId] = useState<string | null>(null), [storeId, setStoreId] = useState<string | null>(null);
  const [agencySearch, setAgencySearch] = useState(''), [agencyFilter, setAgencyFilter] = useState('all');
  const [storeSearch, setStoreSearch] = useState(''), [onlyGood, setOnlyGood] = useState(false), [page, setPage] = useState(1);
  return { search, setSearch, filter, setFilter, sort, setSort, agencyId, setAgencyId, storeId, setStoreId,
    agencySearch, setAgencySearch, agencyFilter, setAgencyFilter, storeSearch, setStoreSearch, onlyGood, setOnlyGood, page, setPage,
    reset: () => { setSearch(''); setFilter('all'); setSort('distance'); setAgencyId(null); setStoreId(null); setAgencySearch(''); setAgencyFilter('all'); setStoreSearch(''); setOnlyGood(false); setPage(1); } };
}
