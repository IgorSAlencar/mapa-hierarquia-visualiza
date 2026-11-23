import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePortfolioStore, selectPortfolioInsights, summarizePortfolioInsights, type PortfolioInsightStore } from './portfolioInsights.ts';

const store: PortfolioInsightStore = {
  id: '1', name: 'Sé', municipality: 'São Paulo/SP', agencyId: '705', agencyName: 'Colômbia',
  current: 18, previousComparable: 45, previousMonths: [58, 62, 65], transactions: 940,
  previousTransactions: 860, businessDaysSinceAccount: 4,
};

test('compares equivalent business-day cuts, not the full previous month', () => {
  const result = analyzePortfolioStore(store);
  assert.equal(result.delta, -60);
  assert.equal(result.gap, 27);
  assert.equal(result.status, 'slowing');
  assert.equal(analyzePortfolioStore({ ...store, current: 0 }).status, 'stopped');
});

test('zero and missing history have distinct classifications', () => {
  assert.equal(analyzePortfolioStore({ ...store, current: 0, previousComparable: 0, previousMonths: [0, 0, 0] }).status, 'dormant');
  assert.equal(analyzePortfolioStore({ ...store, current: 0, previousComparable: 0, previousMonths: [null, 0, 0] }).status, 'unknown');
  assert.equal(analyzePortfolioStore({ ...store, current: null }).status, 'unknown');
  assert.equal(analyzePortfolioStore({ ...store, current: 0, previousComparable: null, previousMonths: [0, 20, null] }).status, 'stopped');
  assert.equal(analyzePortfolioStore({ ...store, previousComparable: null }).delta, null);
});

test('first production avoids division by zero and stable stores avoid alerts', () => {
  assert.equal(analyzePortfolioStore({ ...store, previousComparable: 0 }).status, 'new');
  assert.equal(analyzePortfolioStore({ ...store, previousComparable: 0 }).delta, null);
  assert.equal(analyzePortfolioStore({ ...store, current: 46 }).status, 'healthy');
  assert.equal(analyzePortfolioStore({ ...store, current: 60 }).status, 'growing');
});

test('transaction opportunity requires known low accounts and enough transactions', () => {
  assert.equal(analyzePortfolioStore({ ...store, current: 0 }).opportunity, true);
  assert.equal(analyzePortfolioStore({ ...store, current: null }).opportunity, false);
  assert.equal(analyzePortfolioStore({ ...store, current: 2, transactions: null }).opportunity, false);
  assert.equal(analyzePortfolioStore({ ...store, current: 2, transactions: 299 }).opportunity, false);
  assert.equal(analyzePortfolioStore({ ...store, current: 2, transactions: 300 }).opportunity, true);
});

test('priority, filters and accent-insensitive search work without mutating input', () => {
  const list = [store, { ...store, id: '2', current: 0 }, { ...store, id: '3', current: 70 }];
  assert.deepEqual(selectPortfolioInsights(list, 'all', 'colombia', 'priority').map((item) => item.id), ['2', '1', '3']);
  assert.deepEqual(selectPortfolioInsights(list, 'healthy', 'sao paulo', 'priority').map((item) => item.id), ['3']);
  assert.deepEqual(selectPortfolioInsights(list, 'opportunity', '', 'production').map((item) => item.id), ['2']);
  assert.deepEqual(list.map((item) => item.id), ['1', '2', '3']);
});

test('orders production, decline and transactions with missing data last', () => {
  const list: PortfolioInsightStore[] = [
    { ...store, id: 'fall', current: 18, previousComparable: 45, transactions: 900 },
    { ...store, id: 'stop', current: 0, previousComparable: 30, transactions: 500 },
    { ...store, id: 'new', current: 12, previousComparable: 0, transactions: 1000 },
    { ...store, id: 'missing', current: null, transactions: null },
    { ...store, id: 'healthy', current: 60, previousComparable: 50, transactions: 600 },
  ];
  const ids = (sort: Parameters<typeof selectPortfolioInsights>[3]) => selectPortfolioInsights(list, 'all', '', sort).map((item) => item.id);
  assert.deepEqual(ids('production'), ['healthy', 'fall', 'new', 'stop', 'missing']);
  assert.deepEqual(ids('least_production'), ['stop', 'new', 'fall', 'healthy', 'missing']);
  assert.deepEqual(ids('transactions'), ['new', 'fall', 'healthy', 'stop', 'missing']);
  assert.deepEqual(ids('decline').slice(0, 3), ['stop', 'fall', 'healthy']);
  assert.ok(ids('decline').indexOf('new') > ids('decline').indexOf('healthy'));
  assert.deepEqual(ids('name'), ['fall', 'healthy', 'missing', 'new', 'stop']);
  assert.deepEqual(list.map((item) => item.id), ['fall', 'stop', 'new', 'missing', 'healthy']);
});

test('groups hundreds of stores into five exclusive, stable categories', () => {
  const patterns: PortfolioInsightStore[] = [
    store,
    { ...store, current: 0 },
    { ...store, current: 0, previousComparable: 0, previousMonths: [0, 0, 0] },
    { ...store, current: 45 },
    { ...store, current: 9, previousComparable: 0 },
    { ...store, current: null },
  ];
  const stores = Array.from({ length: 600 }, (_, index) => ({ ...patterns[index % patterns.length], id: String(index) }));
  const groups = summarizePortfolioInsights(stores);
  assert.equal(groups.length, 5);
  assert.equal(groups.reduce((total, group) => total + group.count, 0), 600);
  assert.deepEqual(groups.map(({ id, count }) => ({ id, count })), [
    { id: 'declining', count: 200 }, { id: 'dormant', count: 100 },
    { id: 'healthy', count: 100 }, { id: 'new', count: 100 }, { id: 'unknown', count: 100 },
  ]);
  assert.ok(summarizePortfolioInsights([]).every((group) => group.count === 0));
});
