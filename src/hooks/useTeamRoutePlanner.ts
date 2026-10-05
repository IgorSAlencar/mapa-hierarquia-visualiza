import { useCallback, useEffect, useRef, useState } from 'react';
import type { VisitRouteOwner } from '@/data/visitRoutes';
import { fetchRouteStorePoints } from '@/lib/mapDataApi';
import { fetchRouteOwners, saveRouteVersion } from '@/lib/visitRoutesApi';
import { fetchDrivingRoute } from '@/lib/mapboxDirections';
import { drivingRouteCacheKey } from '@/lib/routePlannerModel';
import { randomUuid } from '@/lib/randomUuid';
import { calculateTeamRoute, generateTeamRoute, teamOwnerKey, validTeamRouteSettings, type TeamRouteEndpoint, type TeamRoutePlan, type TeamRoutePriority, type TeamRouteResult, type TeamRouteSettings } from '@/lib/teamRoutePlanning';

export interface TeamPlannerRow {
  owner: VisitRouteOwner;
  origin: TeamRouteEndpoint | null;
  destination: TeamRouteEndpoint | null;
  radiusKm: number | null;
  priority: TeamRoutePriority;
  status: 'draft' | 'queued' | 'generating' | 'ready' | 'empty' | 'error' | 'saving' | 'saved';
  result: TeamRouteResult | null;
  error: string;
  selected: boolean;
  revision: number;
  requestId: string;
  attempted: boolean;
  adjusted: boolean;
}
function complete(row: TeamPlannerRow) { return Boolean(row.origin && (row.destination || row.radiusKm)); }
function plan(row: TeamPlannerRow): TeamRoutePlan { return { origin: row.origin!, destination: row.destination, radiusKm: row.radiusKm, priority: row.priority }; }
function message(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.'; }

export function useTeamRoutePlanner() {
  const [rows, setRows] = useState<TeamPlannerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadRun, setLoadRun] = useState(0);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<TeamRouteSettings>(() => ({ date: new Intl.DateTimeFormat('en-CA').format(new Date()), startTime: '08:00' }));
  const alive = useRef(true);
  const revisions = useRef(new Map<string, number>());
  const running = useRef(new Map<string, number>());
  const saveLock = useRef(false);
  const [queueTick, setQueueTick] = useState(0);
  useEffect(() => { const versions = revisions.current; alive.current = true; return () => { alive.current = false; versions.clear(); }; }, []);
  useEffect(() => {
    let current = true;
    setLoading(true); setLoadError('');
    void fetchRouteOwners().then(owners => {
      if (!current) return;
      setRows([...new Map(owners.map(owner => [teamOwnerKey(owner), owner])).values()]
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(owner => {
          revisions.current.set(teamOwnerKey(owner), 0);
          return { owner, origin: null, destination: null, radiusKm: null, priority: 'inteligente', status: 'draft',
            result: null, error: '', selected: false, revision: 0, requestId: randomUuid(), attempted: false, adjusted: false };
        }));
    }).catch(error => { if (current) setLoadError(message(error)); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [loadRun]);
  const measure = useCallback((coordinates: [number, number][]) => fetchDrivingRoute(drivingRouteCacheKey(settings.date, coordinates), coordinates, { retryFailed: true }), [settings.date]);
  useEffect(() => {
    if (!validTeamRouteSettings(settings)) return;
    const timer = window.setTimeout(() => {
      for (const row of rows) {
        if (running.current.size >= 2) break;
        const key = teamOwnerKey(row.owner);
        if (row.status !== 'queued' || running.current.has(key)) continue;
        running.current.set(key, row.revision);
        const isCurrent = () => alive.current && revisions.current.get(key) === row.revision;
        setRows(current => current.map(item => teamOwnerKey(item.owner) === key && item.revision === row.revision ? { ...item, status: 'generating' } : item));
        void generateTeamRoute(plan(row), settings, {
          loadStores: query => fetchRouteStorePoints({ ...query, hierarchy: { chaveSupervisao: row.owner.chaveSupervisao }, segment: 'varejo', limit: 12000 }), measure,
        }, isCurrent).then(result => {
          if (isCurrent()) setRows(current => current.map(item => teamOwnerKey(item.owner) === key ? {
            ...item, result, status: result.route ? 'ready' : 'empty', selected: Boolean(result.route), error: '',
          } : item));
        }).catch(error => {
          if (isCurrent()) setRows(current => current.map(item => teamOwnerKey(item.owner) === key ? { ...item, status: 'error', error: message(error) } : item));
        }).finally(() => {
          running.current.delete(key);
          if (alive.current) setQueueTick(value => value + 1);
        });
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [rows, settings, measure, queueTick]);

  const invalidate = (row: TeamPlannerRow, patch: Partial<TeamPlannerRow> = {}) => {
    const key = teamOwnerKey(row.owner);
    const revision = (revisions.current.get(key) ?? row.revision) + 1;
    revisions.current.set(key, revision);
    const next = { ...row, ...patch, revision, result: null, error: '', requestId: randomUuid(), adjusted: false };
    return { ...next, status: complete(next) ? 'queued' as const : 'draft' as const };
  };
  const update = (key: string, patch: Partial<Pick<TeamPlannerRow, 'origin' | 'destination' | 'radiusKm' | 'priority'>>) => {
    if (saveLock.current) return;
    setRows(current => current.map(row => teamOwnerKey(row.owner) === key && !row.attempted ? invalidate(row, patch) : row));
  };
  const updateSettings = (patch: Partial<TeamRouteSettings>) => {
    if (saveLock.current || rows.some(row => row.attempted)) return;
    setSettings(current => ({ ...current, ...patch }));
    setRows(current => current.map(row => invalidate(row)));
  };
  const select = (keys: string[], selected: boolean) => setRows(current => current.map(row => keys.includes(teamOwnerKey(row.owner)) && row.status !== 'saved' && row.status !== 'saving' ? { ...row, selected } : row));
  const regenerate = (key: string) => update(key, {});
  const previewSelection = async (key: string, ids: string[]) => {
    const row = rows.find(item => teamOwnerKey(item.owner) === key);
    if (!row?.result || row.attempted || saveLock.current) throw new Error('Roteiro indisponível para edição.');
    const isCurrent = () => alive.current && revisions.current.get(key) === row.revision;
    const route = await calculateTeamRoute(plan(row), settings, row.result.candidates, ids, measure, isCurrent);
    if (!isCurrent()) throw new Error('O planejamento mudou. Abra a revisão novamente.');
    return route;
  };
  const applySelection = async (key: string, ids: string[]) => {
    const route = await previewSelection(key, ids);
    setRows(current => current.map(item => teamOwnerKey(item.owner) === key ? { ...item,
      result: { ...item.result!, route, selectedIds: ids }, status: 'ready', selected: true, error: '', adjusted: true, requestId: randomUuid(),
    } : item));
  };
  const saveSelected = async () => {
    if (saveLock.current) return;
    const selected = rows.filter(row => row.selected && row.status !== 'saved');
    if (!selected.length || selected.some(row => row.status !== 'ready' || !row.result?.route) || !validTeamRouteSettings(settings)) return;
    saveLock.current = true; setSaving(true);
    try {
      for (const row of selected) {
        if (!alive.current) break;
        const key = teamOwnerKey(row.owner);
        setRows(current => current.map(item => teamOwnerKey(item.owner) === key ? { ...item, status: 'saving', attempted: true, error: '' } : item));
        try {
          const route = await saveRouteVersion(row.result!.route!, row.owner, row.requestId);
          if (alive.current) setRows(current => current.map(item => teamOwnerKey(item.owner) === key ? {
            ...item, status: 'saved', selected: false, result: { ...item.result!, route },
          } : item));
        } catch (error) {
          if (alive.current) setRows(current => current.map(item => teamOwnerKey(item.owner) === key ? { ...item, status: 'ready', error: message(error) } : item));
        }
      }
    } finally { saveLock.current = false; if (alive.current) setSaving(false); }
  };
  return { rows, loading, loadError, retryLoad: () => setLoadRun(value => value + 1), settings, updateSettings,
    update, select, regenerate, previewSelection, applySelection, saveSelected, saving };
}
