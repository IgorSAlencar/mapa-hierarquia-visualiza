import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historicalDraftIssues, historicalToday, previousHistoricalDay, recordToDraft, type HistoricalDraft, type HistoricalRecord } from './historicalRecords.ts';

const now = new Date('2026-09-21T01:00:00Z');
const draft: HistoricalDraft = { type: 'VISITA', date: '2010-01-01', name: '', stops: [{ storeKey: '1', storeName: 'Loja', status: 'REALIZADA', notes: 'Conversa com responsável.', reason: null, justification: null, startedAt: null, endedAt: null, commercialResult: null, products: [] }] };
test('form accepts old dates and unknown optional information, with Brasília dates', () => {
  assert.equal(historicalToday(now), '2026-09-20');
  assert.equal(previousHistoricalDay(now), '2026-09-19');
  assert.deepEqual(historicalDraftIssues(draft, now), []);
  assert.ok(historicalDraftIssues({ ...draft, date: '2026-09-20' }, now).length);
  assert.ok(historicalDraftIssues({ ...draft, date: '2026-02-30' }, now).length);
});
test('review prevents unclassified stops, missing explanations and reversed times', () => {
  for (const patch of [{ status: '' as const }, { notes: ' ' }, { startedAt: '12:00', endedAt: '09:00' }, { status: 'NAO_REALIZADA' as const, reason: 'OUTRO' }]) {
    assert.ok(historicalDraftIssues({ ...draft, stops: [{ ...draft.stops[0], ...patch }] }, now).length);
  }
});
test('correction creates an independent draft without author, audit or version fields', () => {
  const record = { ...structuredClone(draft), id: '1', owner: { code: '1234567', name: 'GC' }, createdAt: now.toISOString(), updatedAt: now.toISOString(), version: 2 } satisfies HistoricalRecord;
  const copy = recordToDraft(record);
  copy.stops[0].notes = 'Corrigida';
  copy.stops[0].products.push('CREDITO');
  assert.equal(record.stops[0].notes, draft.stops[0].notes);
  assert.deepEqual(record.stops[0].products, []);
  assert.deepEqual(Object.keys(copy).sort(), ['date', 'name', 'stops', 'type']);
});
