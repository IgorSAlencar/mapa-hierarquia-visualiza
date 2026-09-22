import { apiFetch } from '@/lib/apiClient';
import type { HistoricalDraft, HistoricalDuplicate, HistoricalRecord } from './historicalRecords';

const base = `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/registros-historicos`;
export class HistoricalApiError extends Error {
  constructor(message: string, public code: string, public duplicates: HistoricalDuplicate[] = []) { super(message); }
}
async function readResponse<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) throw new HistoricalApiError(body.detail ?? body.message ?? 'Não foi possível acessar o histórico.', body.code ?? 'UNKNOWN', body.errors ?? []);
  return body as T;
}

export interface HistoricalList {
  items: HistoricalRecord[];
  metrics: { records: number; completed: number; notCompleted: number };
  nextOffset: number | null;
}
export function fetchHistoricalRecords(filters: { from: string; to: string; status?: string; ownerCode?: string; offset?: number }, signal?: AbortSignal) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => { if (value !== undefined && value !== '') params.set(key, String(value)); });
  return apiFetch(`${base}?${params}`, { cache: 'no-store', signal }).then(readResponse<HistoricalList>);
}
export async function fetchHistoricalRecord(id: string) {
  return (await readResponse<{ record: HistoricalRecord }>(await apiFetch(`${base}/${encodeURIComponent(id)}`, { cache: 'no-store' }))).record;
}
export async function saveHistoricalRecord(draft: HistoricalDraft, options: { key: string; id?: string; version?: number; confirmedDuplicates?: boolean }) {
  return (await readResponse<{ record: HistoricalRecord }>(await apiFetch(options.id ? `${base}/${encodeURIComponent(options.id)}` : base, {
    method: options.id ? 'PUT' : 'POST',
    headers: {
      'Content-Type': 'application/json', 'Idempotency-Key': options.key,
      ...(options.id ? { 'If-Match': `"${options.version}"` } : {}),
    },
    body: JSON.stringify({ ...draft, confirmedDuplicates: options.confirmedDuplicates === true }),
  }))).record;
}
