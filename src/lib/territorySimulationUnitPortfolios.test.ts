import test from 'node:test';
import assert from 'node:assert/strict';
import { initialUnitPortfolioView, simulationUnitPortfolio, simulationUnitPortfolioRows, unitPortfolioDetailManager } from './territorySimulationUnitPortfolios.ts';
import type { SimulationAgency } from './territorySimulation';

const agency = (id: string, owner: number, credit: number[]): SimulationAgency => ({ id, name: `Agência ${id}`, owner, locked: false, position: null,
  stores: credit.map((value, index) => ({ id: `${id}-${index}`, name: `Loja ${id}-${index}`, agencyId: id, municipalityCode: '', position: null,
    credit: value, business: value * 2, accounting: value * 3, months: 2 })) });
const input = {
  managers: [{ key: 0, name: 'São Paulo', person: 'Ágata', seat: null }, { key: 1, name: 'Sul', person: 'Bruno', seat: null }, { key: 2, name: 'Norte', person: 'Carla', seat: null }],
  agencies: [agency('a', 0, [100, -20]), agency('b', 0, [50]), agency('c', 2, [200, 100, 0]), agency('d', 1, [10]), agency('excluded', 2, [999]), agency('empty', 0, [])],
};
const result = { assignments: { a: 0, b: 1, c: 0, d: 1, empty: 0 } };
const selected = { ...initialUnitPortfolioView, managerKey: 0 };

test('current and proposed agency portfolios follow their own responsible manager, including key zero', () => {
  const rows = simulationUnitPortfolioRows(input, result, 'agencies');
  assert.deepEqual(simulationUnitPortfolio(rows, { ...selected, mode: 'current' }).rows.map(row => row.id), ['a', 'b', 'empty']);
  assert.deepEqual(simulationUnitPortfolio(rows, selected).rows.map(row => row.id), ['a', 'c', 'empty']);
  const comparison = simulationUnitPortfolio(rows, { ...selected, mode: 'compare' });
  assert.deepEqual(comparison.rows.map(row => [row.id, row.movement]), [['a', 'maintained'], ['b', 'ceded'], ['c', 'received'], ['empty', 'maintained']]);
  assert.equal(comparison.current.units, comparison.maintained.units + comparison.ceded.units);
  assert.equal(comparison.proposed.units, comparison.maintained.units + comparison.received.units);
  assert.equal(comparison.current.stores, 3); assert.equal(comparison.proposed.stores, 5);
  assert.equal(comparison.current.credit, 130); assert.equal(comparison.proposed.credit, 380);
  assert.equal(comparison.proposed.credit - comparison.current.credit, comparison.received.credit - comparison.ceded.credit);
});

test('store portfolios reconcile with whole-agency transfers and preserve signed production', () => {
  const rows = simulationUnitPortfolioRows(input, result, 'stores');
  const comparison = simulationUnitPortfolio(rows, { ...selected, mode: 'compare' });
  assert.equal(comparison.current.units, 3); assert.equal(comparison.proposed.units, 5);
  assert.equal(comparison.rows.length, 6); assert.equal(comparison.received.units, 3); assert.equal(comparison.ceded.units, 1); assert.equal(comparison.maintained.units, 2);
  assert.equal(comparison.current.agencies, 2); assert.equal(comparison.proposed.agencies, 2);
  assert.equal(comparison.current.credit, 130); assert.equal(comparison.proposed.credit, 380);
  assert.equal(comparison.current.business, 260); assert.equal(comparison.proposed.accounting, 1140);
});

test('search and movement filters narrow the list without changing complete-portfolio insights', () => {
  const rows = simulationUnitPortfolioRows(input, result, 'agencies');
  const full = simulationUnitPortfolio(rows, { ...selected, mode: 'compare' });
  const empty = simulationUnitPortfolio(rows, { ...selected, mode: 'compare', search: 'sem resultado', movement: 'received' });
  assert.equal(empty.rows.length, 0); assert.deepEqual(empty.current, full.current); assert.deepEqual(empty.proposed, full.proposed); assert.deepEqual(empty.received, full.received);
  assert.deepEqual(simulationUnitPortfolio(rows, { ...selected, mode: 'compare', movement: 'received', search: 'agata' }).rows.map(row => row.id), ['c']);
  assert.deepEqual(simulationUnitPortfolio(rows, { ...selected, mode: 'current', movement: 'received' }).rows.map(row => row.id), ['a', 'b', 'empty'], 'movement filters apply only in comparison');
});

test('all managers conserve totals without duplicating transferred units; absorbed managers have an empty proposed portfolio', () => {
  const rows = simulationUnitPortfolioRows(input, result, 'agencies');
  const all = simulationUnitPortfolio(rows, { ...initialUnitPortfolioView, mode: 'compare' });
  assert.equal(all.rows.length, 5); assert.deepEqual(all.current, all.proposed); assert.equal(all.current.credit, 440);
  assert.equal(all.rows.filter(row => row.movement === 'changed').length, 2);
  assert.equal(all.received.units, 0); assert.equal(all.ceded.units, 0);
  const absorbed = simulationUnitPortfolio(rows, { ...selected, managerKey: 2 });
  assert.equal(absorbed.rows.length, 0); assert.equal(absorbed.current.units, 1); assert.equal(absorbed.proposed.units, 0); assert.equal(absorbed.ceded.units, 1);
});

test('moved-agency scope and drilldown preserve the appropriate current or proposed owner', () => {
  const rows = simulationUnitPortfolioRows(input, result, 'agencies', true);
  assert.deepEqual(rows.map(row => row.id), ['b', 'c']);
  const before = JSON.stringify({ input, result });
  assert.equal(unitPortfolioDetailManager(rows[0], { ...selected, mode: 'current' }), 0);
  assert.equal(unitPortfolioDetailManager(rows[0], { ...selected, mode: 'proposed' }), 1);
  assert.equal(unitPortfolioDetailManager(rows[0], { ...selected, mode: 'compare' }), 0);
  assert.equal(unitPortfolioDetailManager(rows[0], { ...initialUnitPortfolioView, mode: 'compare' }), 1);
  simulationUnitPortfolio(rows, { ...selected, mode: 'compare' });
  assert.equal(JSON.stringify({ input, result }), before, 'inspection leaves the simulation snapshot untouched');
});
