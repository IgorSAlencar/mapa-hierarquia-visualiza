import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessToday, historicalFilters, normalizeHistoricalRecord } from './historicalRecords.js';
import { createHistoricalRecordsService } from '../services/historicalRecordsService.js';
import { historicalRecordsScope } from '../auth/historicalRecordsScope.js';

const user = { role: 'supervisor', funcional: '1234567', nome: 'Gerente', scope: { supervisoes: [1] } };
const now = new Date('2026-09-21T01:00:00Z'); // Still September 20 in São Paulo.
const stop = { storeKey: '1', status: 'REALIZADA', notes: 'Apresentei os produtos ao responsável.' };
const body = { type: 'VISITA', date: '2020-02-29', stops: [stop] };
const normalize = (value) => normalizeHistoricalRecord(value, user, now);

test('read access constrains GCs to self and superiors to their role and session hierarchy', () => {
  const request = () => ({ parameters: {}, input(name, value) { this.parameters[name] = value; } });
  const gcRequest = request();
  assert.match(historicalRecordsScope(gcRequest, user), /r.COD_FUNC_RESPONSAVEL = @scopeOwner/);
  assert.equal(gcRequest.parameters.scopeOwner, 1234567);
  for (const [role, table] of [['coordenador', 'TB_COORD_COORDENADOR'], ['gerente_area', 'TB_COORD_GA']]) {
    const req = request();
    const predicate = historicalRecordsScope(req, { ...user, role });
    assert.match(predicate, new RegExp(table));
    assert.match(predicate, /sup.COD_FUNC = r.COD_FUNC_RESPONSAVEL/);
    assert.match(predicate, /OPENJSON\(@scopeKeys\)/);
    assert.equal(req.parameters.scopeKeys, '[1]');
  }
  assert.equal(historicalRecordsScope(request(), { ...user, role: 'coordenador', scope: { supervisoes: [] } }), 'AND 1 = 0');
  assert.equal(historicalRecordsScope(request(), null), 'AND 1 = 0');
  assert.equal(historicalRecordsScope(request(), { role: 'unknown' }), 'AND 1 = 0');
  assert.equal(historicalRecordsScope(request(), { role: 'admin', isAdmin: true }), '');
});

test('civil dates use São Paulo, including the UTC boundary and old dates', () => {
  assert.equal(businessToday(now), '2026-09-20');
  assert.equal(normalize(body).date, '2020-02-29');
  for (const date of ['2026-09-20', '2026-09-21', '2026-02-30', '2025-02-29', 'invalid']) {
    assert.throws(() => normalize({ ...body, date }));
  }
  assert.equal(normalize({ ...body, date: '1990-01-01' }).date, '1990-01-01');
});

test('one visit or a complete ordered route; optional hours/products remain unknown', () => {
  const visit = normalize(body);
  assert.equal(visit.stops[0].startedAt, null);
  assert.equal(visit.stops[0].commercialResult, null);
  assert.deepEqual(visit.stops[0].products, []);
  const route = normalize({ type: 'ROTEIRO', name: 'Interior', date: body.date,
    stops: [stop, { storeKey: '2', status: 'NAO_REALIZADA', reason: 'OUTRO', justification: 'Alagamento' }] });
  assert.deepEqual(route.stops.map((item) => item.order), [1, 2]);
  assert.equal(route.stops[1].justification, 'Alagamento');
  assert.throws(() => normalize({ ...body, stops: [stop, stop] }));
  assert.throws(() => normalize({ ...body, type: 'ROTEIRO', name: '' }));
  assert.throws(() => normalize({ ...body, stops: [] }));
  assert.throws(() => normalize({ ...body, type: 'ROTEIRO', name: 'Grande', stops: Array(51).fill(stop) }));
  assert.throws(() => normalize({ ...body, stops: [null] }));
});

test('outcomes, reasons and times cannot be fabricated or left incomplete', () => {
  for (const patch of [
    { status: 'PENDENTE' }, { notes: '  ' }, { notes: 'x'.repeat(2001) },
    { startedAt: '25:00' }, { startedAt: '10:00', endedAt: '09:00' },
    { status: 'NAO_REALIZADA' }, { status: 'NAO_REALIZADA', reason: 'OUTRO' },
    { commercialResult: 'INVALIDO' }, { products: ['INVALIDO'] },
  ]) assert.throws(() => normalize({ ...body, stops: [{ ...stop, ...patch }] }));
  const cancelled = normalize({ ...body, stops: [{ ...stop, status: 'NAO_REALIZADA', reason: 'RESPONSAVEL_AUSENTE', startedAt: '10:00', products: ['CREDITO'] }] });
  assert.equal(cancelled.stops[0].startedAt, null);
  assert.deepEqual(cancelled.stops[0].products, []);
});

test('writers must be supervisors and cannot supply owner/audit fields', () => {
  for (const role of ['admin', 'coordenador', 'gerente_area']) {
    assert.throws(() => normalizeHistoricalRecord(body, { ...user, role, isAdmin: true }, now), { code: 'HISTORICAL_WRITE_FORBIDDEN' });
  }
  for (const field of ['owner', 'ownerCode', 'ownerFuncional', 'createdBy', 'createdAt', 'updatedAt']) {
    assert.throws(() => normalize({ ...body, [field]: 'other' }), { code: 'HISTORICAL_IMMUTABLE_FIELD' });
  }
});

test('filters allow all past periods and reject reversed dates or malformed pagination', () => {
  assert.equal(historicalFilters({ from: '2000-01-01', to: '2026-09-01' }).from, '2000-01-01');
  for (const query of [{ from: '2026-09-02', to: '2026-09-01' }, { status: 'CANCELADA' }, { offset: -1 }, { offset: 'abc' }, { ownerCode: 'abc' }]) {
    assert.throws(() => historicalFilters(query, now));
  }
});

// A serial transactional in-memory store exercises real service behavior and rolls back on errors.
function fixture() {
  let state = { records: [], audit: [], requests: [], operational: [] };
  let queue = Promise.resolve();
  let fail = null;
  const repository = {
    transaction(handler) {
      const run = queue.then(async () => {
        const next = structuredClone(state);
        const result = await handler({
          findRequest: async (actor, key) => next.requests.find((item) => item.owner === actor.funcional && item.key === key),
          getForUpdate: async (id, actor) => next.records.find((item) => item.id === id && item.owner.code === actor.funcional),
          authorizedStores: async () => [{ key: '1', name: 'Loja canônica' }, { key: '2', name: 'Outra loja' }],
          findDuplicates: async (actor, values, excludeId) => next.records.filter((record) => record.id !== excludeId && record.date === values.date && record.owner.code === actor.funcional)
            .flatMap((record) => record.stops.filter((item) => values.stops.some((value) => value.storeKey === item.storeKey)).map((item) => ({ kind: 'historical', id: record.id, name: record.name, storeKey: item.storeKey }))),
          write: async ({ id, user: actor, values }) => {
            const previous = next.records.find((record) => record.id === id);
            const record = { ...values, id: id ?? String(next.records.length + 1), owner: { code: actor.funcional, name: actor.nome }, version: (previous?.version ?? 0) + 1 };
            next.records = next.records.filter((item) => item.id !== record.id).concat(record);
            if (fail === 'stops') throw new Error('Falha ao gravar paradas');
            return record;
          },
          audit: async (entry) => { if (fail === 'audit') throw new Error('Falha na auditoria'); next.audit.push(structuredClone(entry)); },
          rememberRequest: async (entry) => { if (fail === 'request') throw new Error('Falha na chave'); next.requests.push({ ...entry, owner: user.funcional }); },
        });
        state = next;
        return result;
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };
  const service = createHistoricalRecordsService(repository);
  return { save: (args = {}) => service.save({ user, body, key: 'request-1', now, ...args }), state: () => state, fail: (value) => { fail = value; } };
}

test('create retries replay the same committed result, even after corrections', async () => {
  const f = fixture();
  const first = await f.save();
  assert.equal(first.record.stops[0].storeName, 'Loja canônica');
  const correction = await f.save({ id: first.record.id, version: '"1"', body: { ...body, stops: [{ ...stop, notes: 'Relato corrigido' }] } });
  assert.equal(correction.record.version, 2);
  const replay = await f.save();
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.record, first.record);
  assert.equal(f.state().records.length, 1);
  assert.equal(f.state().audit.length, 2);
  assert.equal(f.state().audit[1].previous.stops[0].notes, stop.notes);
  assert.equal(f.state().audit[1].record.stops[0].notes, 'Relato corrigido');
  assert.deepEqual(f.state().operational, []);
});

test('concurrent identical creates produce exactly one record and audit entry', async () => {
  const f = fixture();
  const results = await Promise.all([f.save(), f.save()]);
  assert.equal(f.state().records.length, 1);
  assert.equal(f.state().audit.length, 1);
  assert.deepEqual(results.map((item) => item.replayed), [false, true]);
  await assert.rejects(f.save({ body: { ...body, date: '2020-03-01' } }), { code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' });
});

test('lost updates, unauthorized stores and another owner are rejected', async () => {
  const f = fixture();
  await assert.rejects(f.save({ body: { ...body, stops: [{ ...stop, storeKey: 'outside' }] } }), { code: 'HISTORICAL_STORE_FORBIDDEN' });
  const created = await f.save();
  await assert.rejects(f.save({ id: created.record.id }), { code: 'HISTORICAL_VERSION_REQUIRED' });
  const results = await Promise.allSettled([f.save({ id: created.record.id, version: '1' }), f.save({ id: created.record.id, version: '1' })]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].reason.code, 'HISTORICAL_VERSION_CONFLICT');
  await assert.rejects(f.save({ id: created.record.id, version: '2', user: { ...user, funcional: '7654321' } }), { code: 'HISTORICAL_NOT_FOUND' });
});

test('existing and repeated draft visits require explicit duplicate acknowledgment', async () => {
  const f = fixture();
  await f.save();
  await assert.rejects(f.save({ key: 'request-2' }), (error) => error.code === 'HISTORICAL_DUPLICATES' && error.errors[0].id === '1');
  const second = await f.save({ key: 'request-2', body: { ...body, confirmedDuplicates: true } });
  assert.equal(second.record.id, '2');
  assert.equal(f.state().audit[1].confirmedDuplicates, true);
  const g = fixture();
  await assert.rejects(g.save({ body: { ...body, type: 'ROTEIRO', name: 'Repetida', stops: [stop, stop] } }), { code: 'HISTORICAL_DUPLICATES' });
});

test('failure during any write rolls back header, stops, audit and idempotency, allowing retry', async () => {
  for (const stage of ['stops', 'audit', 'request']) {
    const f = fixture(); f.fail(stage);
    await assert.rejects(f.save());
    assert.deepEqual(f.state(), { records: [], audit: [], requests: [], operational: [] });
    f.fail(null);
    assert.equal((await f.save()).replayed, false);
  }
});
