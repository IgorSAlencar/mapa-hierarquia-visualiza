import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  getProductionHeatmapMetric,
  normalizeProductionHeatmapPeriods,
  productionCacheMetricSql,
  productionHeatmapPeriodWindow,
  productionMetricSql,
  PRODUCTION_HEATMAP_METRICS,
} from './productionMetrics.js';

test('catálogo público contém as 20 métricas permitidas', () => {
  assert.equal(PRODUCTION_HEATMAP_METRICS.length, 20);
  assert.equal(getProductionHeatmapMetric('segTotal')?.unit, 'quantity');
  assert.equal(getProductionHeatmapMetric('vlrCred')?.unit, 'currency');
  assert.equal(getProductionHeatmapMetric('vlrConsig')?.unit, 'currency');
  assert.equal(getProductionHeatmapMetric('vlrLime')?.unit, 'currency');
  assert.equal(getProductionHeatmapMetric('vlrCreditoParcelado')?.unit, 'currency');
  assert.equal(getProductionHeatmapMetric('qtdFgts')?.unit, 'quantity');
  assert.equal(getProductionHeatmapMetric('DROP TABLE'), null);
  assert.equal(productionMetricSql('DROP TABLE'), null);
});

test('expressões SQL são escolhidas somente pela whitelist', () => {
  assert.match(productionMetricSql('qtdContas', 'A', 'E'), /QTD_CONTAS_TABLET_POS/);
  assert.match(productionMetricSql('qtdTrxNegocio', 'A', 'E'), /202606/);
  assert.match(productionMetricSql('qtdTrxNegocio', 'A', 'E'), /E\.REALIZADO/);
  assert.match(productionMetricSql('qtdConsig', 'A', 'E'), /QTD_CRED_CONSIG_PUB_AVERB/);
  assert.match(productionMetricSql('qtdConsig', 'A', 'E'), /QTD_CRED_CONSIG_PRIV_AVERB/);
  assert.match(productionMetricSql('vlrConsig', 'A', 'E'), /VLR_CONSIG_CONTRATO_AVERBADO/);
  assert.match(
    productionMetricSql('vlrConsig', 'A', 'E'),
    /VLR_EMPRESTIMO_CRED_CONSIG_PUB_AVERB/
  );
  assert.match(
    productionMetricSql('vlrConsig', 'A', 'E'),
    /VLR_EMPRESTIMO_CRED_CONSIG_PRIV_AVERB/
  );
  assert.match(productionMetricSql('vlrLime', 'A', 'E'), /VLR_LIME_DTLHES_EMPRESTIMO/);
  assert.match(
    productionMetricSql('vlrCreditoParcelado', 'A', 'E'),
    /VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO/
  );
});

test('as 20 métricas possuem colunas seguras na base materializada', () => {
  for (const metric of PRODUCTION_HEATMAP_METRICS) {
    const columns = productionCacheMetricSql(metric.id, 'cache');
    assert.match(columns?.value ?? '', /^cache\.\[[A-Z0-9_]+\]$/);
    assert.match(columns?.producedLast4Months ?? '', /^cache\.\[PRODUZIU_4M_[A-Z0-9_]+\]$/);
  }
  assert.equal(productionCacheMetricSql('DROP TABLE'), null);
});

function evaluateQuantitySql(expression, row) {
  return expression.split('+').reduce((total, term) => {
    const match = term.trim().match(/^ISNULL\([A-Za-z][A-Za-z0-9_]*\.([A-Z0-9_]+), 0\)$/);
    assert.ok(match, `Expressão de quantidade inesperada: ${term}`);
    return total + Number(row[match[1]] ?? 0);
  }, 0);
}

test('seguros de conta-salário entram uma vez nos individuais e no total, inclusive no cache', () => {
  const cacheSql = readFileSync(new URL('../../create_table/07_mapa_producao_loja.sql', import.meta.url), 'utf8');
  const metrics = ['qtdSuper', 'qtdSegDebito', 'segTotal'];
  const examples = [
    { row: {}, expected: [0, 0, 0] },
    {
      row: {
        QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO: null,
        QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO: null,
      },
      expected: [0, 0, 0],
    },
    { row: { QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO: 11 }, expected: [11, 0, 11] },
    { row: { QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO: 37 }, expected: [0, 37, 37] },
    {
      row: {
        QTD_MICROSSEGUROS: 2,
        QTD_MICRO_VIVAVIDA: 3,
        QTD_SUPER_PROTEGIDO: 5,
        QTD_SUPERPROTEGIDO_PLATAFORMA: 7,
        QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO: 11,
        QTD_SEG_RESIDENCIAL: 13,
        QTD_TITULO_EXP_SORTE: 17,
        QTD_PLANO_ODONTO: 19,
        QTD_DEPENDENTES_ODONTO: 23,
        QTD_SEG_CARTAO_DEB_CTA: 29,
        QTD_SEG_CARTAO_DEB_DESBL: 31,
        QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO: 37,
      },
      expected: [23, 97, 197],
    },
  ];

  for (const [index, metric] of metrics.entries()) {
    const cacheColumn = productionCacheMetricSql(metric).value.match(/\[([A-Z0-9_]+)\]/)[1];
    const cacheExpression = cacheSql.match(new RegExp(`CAST\\(([^\\r\\n]+) AS float\\) AS ${cacheColumn}(?:,|\\r?\\n)`))?.[1];
    assert.ok(cacheExpression, `Cálculo materializado ausente: ${cacheColumn}`);
    for (const { row, expected } of examples) {
      assert.equal(evaluateQuantitySql(productionMetricSql(metric, 'indicator'), row), expected[index], metric);
      assert.equal(evaluateQuantitySql(cacheExpression, row), expected[index], cacheColumn);
    }
  }
});

test('períodos são válidos, ordenados, limitados e não futuros', () => {
  const rows = [
    { periodo: 202508 },
    { periodo: 202607 },
    { periodo: 202608 },
    { periodo: 202607 },
    { periodo: 202613 },
    { periodo: 'inválido' },
  ];
  assert.deepEqual(
    normalizeProductionHeatmapPeriods(rows, new Date(2026, 6, 22)),
    [202508, 202607]
  );
});

test('schema compatibility omits only missing optional insurance columns and retains available values', () => {
  const superColumn = 'QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO';
  const debitColumn = 'QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO';
  for (const columns of [[], [superColumn], [debitColumn], [superColumn, debitColumn]]) {
    const expression = productionMetricSql('segTotal', 'historySource', 'E', new Set(columns));
    assert.match(expression, /historySource\.QTD_MICROSSEGUROS/);
    assert.match(expression, /historySource\.QTD_SUPER_PROTEGIDO/);
    assert.equal(expression.includes(`historySource.${superColumn}`), columns.includes(superColumn));
    assert.equal(expression.includes(`historySource.${debitColumn}`), columns.includes(debitColumn));
  }
  assert.equal(productionMetricSql('vlrCred', 'A', 'E', new Set()), productionMetricSql('vlrCred'));
});

test('janela da exportação atravessa a virada do ano', () => {
  assert.deepEqual(productionHeatmapPeriodWindow(202601, 4), [
    202601,
    202512,
    202511,
    202510,
  ]);
  assert.deepEqual(productionHeatmapPeriodWindow(202613, 4), []);
});
