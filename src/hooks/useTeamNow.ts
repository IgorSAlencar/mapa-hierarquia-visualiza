import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchTeamNow } from '@/lib/teamNowApi';
import { VISIT_AGENDA_CHANGED_EVENT } from '@/lib/apiClient';
import type { TeamNowResponse } from '@/lib/teamNow';

export function useTeamNow() {
  const [data, setData] = useState<TeamNowResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    let sequence = 0;
    let controller: AbortController | null = null;
    const refresh = async () => {
      const request = ++sequence;
      controller?.abort();
      controller = new AbortController();
      setLoading(true);
      try {
        const result = await fetchTeamNow(controller.signal);
        if (active && request === sequence) { setData(result); setError(null); }
      } catch (reason) {
        if (active && request === sequence && !controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Falha ao atualizar equipe.');
        }
      } finally {
        if (active && request === sequence) setLoading(false);
      }
    };
    const visibleRefresh = () => { if (document.visibilityState !== 'hidden') void refresh(); };
    reload.current = refresh;
    void refresh();
    const interval = window.setInterval(visibleRefresh, 60_000);
    window.addEventListener('focus', visibleRefresh);
    document.addEventListener('visibilitychange', visibleRefresh);
    window.addEventListener(VISIT_AGENDA_CHANGED_EVENT, visibleRefresh);
    return () => {
      active = false; controller?.abort(); window.clearInterval(interval); reload.current = () => {};
      window.removeEventListener('focus', visibleRefresh);
      document.removeEventListener('visibilitychange', visibleRefresh);
      window.removeEventListener(VISIT_AGENDA_CHANGED_EVENT, visibleRefresh);
    };
  }, []);
  return { data, error, loading, refresh: useCallback(() => reload.current(), []) };
}
