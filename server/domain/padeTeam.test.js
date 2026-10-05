import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPadePortfolio, padePaceReference, padeTeamScope, parseTeamQuery, selectTeamStructure, teamCoverage, teamEntities } from './padeTeam.js';
import { createPadeProductReader } from './padePerformance.js';

const structure = [
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 2, CHAVE_SUPERVISAO: 3, COD_AG: 10, supName: 'Maria' },
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 2, CHAVE_SUPERVISAO: 3, COD_AG: 11, supName: 'Maria' },
  { CHAVE_GERENCIA_AREA: 1, CHAVE_COORDENACAO: 4, CHAVE_SUPERVISAO: 5, COD_AG: 12 },
];
test('painel restrito aos tres perfis comerciais e parametros estritamente validados', () => {
  for (const user of [null, { role: 'admin', funcional: '1' }, { role: 'gerente_area', funcional: '1', isAdmin: true }]) assert.throws(() => padeTeamScope(user), { status: 403 });
  assert.equal(padeTeamScope({ role: 'supervisor', funcional: '1' }).type, 3);
  assert.equal(padeTeamScope({ role: 'coordenador', funcional: '1' }).type, 4);
  assert.equal(padeTeamScope({ role: 'gerente_area', funcional: '1' }).type, 5);
  for (const query of [{ indicator: '999' }, { indicator: ['272'] }, { indicator: '272', entityType: '3' }, { indicator: '272', entityType: '6', entityKey: '1' }, { indicator: '272', entityKey: '0', entityType: '3' }, { indicator: '272', level: 'admin' }]) assert.throws(() => parseTeamQuery(query));
});
test('referencia de ritmo usa fuso de Sao Paulo e limita producao a ontem', () => {
  assert.deepEqual(padePaceReference('2026-09', new Date('2026-09-27T12:00:00Z')),
    { periodStart: '2026-09-01', asOfDate: '2026-09-26' });
  assert.deepEqual(padePaceReference('2026-09', new Date('2026-10-01T02:30:00Z')),
    { periodStart: '2026-09-01', asOfDate: '2026-09-29' });
  assert.deepEqual(padePaceReference('2026-10', new Date('2026-10-01T12:00:00Z')),
    { periodStart: '2026-10-01', asOfDate: '2026-09-30' });
  assert.equal(padePaceReference('2026-08', new Date('2026-09-27T12:00:00Z')), null);
});
test('navegacao deduplica vinculos e nao permite subir nem sair do escopo', () => {
  assert.equal(teamEntities([...structure, ...structure], 3).length, 2);
  assert.deepEqual(teamEntities([{ CHAVE_COORDENACAO: 4, DESC_COORDENACAO: 'Região Sul', coordName: null }], 4)[0],
    { entityType: 4, entityKey: 4, label: 'Região Sul', name: '', roleLabel: 'Gerente Comercial III' });
  const scope = { type: 5 };
  assert.equal(selectTeamStructure(structure, [1], scope, { entityType: 4, entityKey: 2 }).length, 2);
  assert.throws(() => selectTeamStructure(structure, [1], scope, { entityType: 3, entityKey: 999 }), { code: 'PADE_ENTITY_NOT_FOUND' });
  assert.throws(() => selectTeamStructure(structure.slice(0, 2), [2], { type: 4 }, { entityType: 5, entityKey: 1 }), { code: 'PADE_ENTITY_NOT_FOUND' });
  assert.deepEqual(selectTeamStructure([], [1], scope, { entityType: 5, entityKey: 1 }), []);
});
test('cobertura preserva integrantes sem dados ou meta e usa metrica de cada visao', () => {
  const read = createPadeProductReader([
    { CHAVE: 3, IND: 272, DT_DATA: 20260101, META: 100, REALIZADO: 120, APURACAO: 'A' },
    { CHAVE: 5, IND: 272, DT_DATA: 20260101, META: 0, REALIZADO: 5, APURACAO: 'A' },
  ], '2026-01');
  const items = [3, 5, 7].map((key) => ({ product: read(272, [key]) }));
  assert.deepEqual(teamCoverage(items, 'monthly'), { total: 3, evaluable: 1, achieved: 1, unavailable: 2 });
  assert.equal(items[2].product.monthly.delivered, null);
});
test('carteira preserva agencias vazias e lojas sem coordenadas e deduplica pontos', () => {
  const agencies = [{ id: 10, name: 'Centro', lng: -46, lat: -23 }];
  const stores = [
    { id: '100', agencyId: 10, name: 'Loja sem localização', lng: null, lat: null },
    { id: '101', agencyId: 10, name: 'Loja repetida', lng: -46, lat: -23 },
    { id: '101', agencyId: 10, name: 'Loja repetida', lng: -46, lat: -23 },
    { id: '102', agencyId: 999, name: 'Fora do escopo', lng: -46, lat: -23 },
  ];
  const portfolio = buildPadePortfolio([...structure, ...structure], agencies, stores);
  assert.deepEqual(portfolio.summary, { agencyCount: 3, storeCount: 2, unmappedAgencyCount: 2, unmappedStoreCount: 1 });
  assert.equal(portfolio.agencies.find((item) => item.id === '10').managers.length, 1);
  assert.equal(portfolio.agencies.find((item) => item.id === '11').stores.length, 0);
});
import { attachPortfolioProduction, portfolioProductionWindow } from './padePortfolioProduction.js';

test('produção da carteira soma lojas deduplicadas inclusive sem coordenadas e mantém as duas visões', () => {
  const portfolio = buildPadePortfolio([{ COD_AG: 1 }], [], [
    { id: '10', agencyId: 1 }, { id: '10', agencyId: 1 }, { id: '20', agencyId: 1 },
  ]);
  const result = attachPortfolioProduction(portfolio, '2026-02', [
    { storeId: '10', period: 202601, value: 3 }, { storeId: '10', period: 202602, value: 4 },
    { storeId: '10', period: 202602, value: 2 },
    { storeId: '999', period: 202602, value: 500 },
  ], [202511, 202512, 202601, 202602]);
  assert.equal(result.summary.storeCount, 2);
  assert.equal(result.summary.unmappedStoreCount, 2);
  assert.deepEqual(result.production.monthly, { value: 6, producing: 1, zero: 1, unavailable: 0 });
  assert.equal(result.production.accumulated.value, 9);
  assert.equal(result.agencies[0].production.monthly.value, 6);
  assert.deepEqual(result.agencies[0].stores[1].production, { monthly: 0, accumulated: 0, recentProduction: false, months: [{ period: 202601, value: 0 }, { period: 202602, value: 0 }] });
  assert.deepEqual(result.agencies[0].stores[0].production.months, [{ period: 202601, value: 3 }, { period: 202602, value: 6 }]);
});

test('janeiro não soma dezembro mas considera histórico do ano anterior nos badges', () => {
  const portfolio = buildPadePortfolio([{ COD_AG: 1 }], [], [{ id: '10', agencyId: 1 }]);
  assert.deepEqual(portfolioProductionWindow('2026-01').history, [202601, 202512, 202511, 202510]);
  const result = attachPortfolioProduction(portfolio, '2026-01', [{ storeId: '10', period: 202512, value: 9 }], [202510, 202511, 202512, 202601]);
  assert.deepEqual(result.agencies[0].stores[0].production, { monthly: 0, accumulated: 0, recentProduction: true, months: [{ period: 202601, value: 0 }] });
});

test('mês ausente, histórico incompleto e falha não fabricam produção zero ou acumulado parcial', () => {
  const portfolio = buildPadePortfolio([{ COD_AG: 1 }], [], [{ id: '10', agencyId: 1 }]);
  const rows = [{ storeId: '10', period: 202602, value: 4 }];
  const partial = attachPortfolioProduction(portfolio, '2026-02', rows, [202602]);
  assert.deepEqual(partial.agencies[0].stores[0].production, { monthly: 4, accumulated: null, recentProduction: null, months: [{ period: 202601, value: null }, { period: 202602, value: 4 }] });
  assert.equal(partial.production.accumulated.value, null);
  assert.equal(partial.production.accumulated.unavailable, 1);
  const missing = attachPortfolioProduction(portfolio, '2026-02', [], [202601]);
  assert.equal(missing.production.monthly.value, null);
  const failed = attachPortfolioProduction(portfolio, '2026-02', rows, [202601, 202602], true);
  assert.equal(failed.production.failed, true);
  assert.equal(failed.production.monthly.value, null);
  assert.ok(failed.agencies[0].stores[0].production.months.every((month) => month.value === null));
  assert.equal(failed.agencies.length, 1);
});
