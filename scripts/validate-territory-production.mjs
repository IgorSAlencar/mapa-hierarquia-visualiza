import assert from 'node:assert/strict';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { getTerritorySimulationData } from '../server/services/territoryService.js';
import { getProductionHeatmapStores } from '../server/services/mapDataService.js';
import { fetchTerritorySimulationProduction } from '../server/repositories/territoryRepository.js';
import { SIMULATION_PRODUCTION_METRICS, previousSimulationPeriod } from '../server/domain/territorySimulation.js';
import { ACCOUNTING_BREAK_EVEN_TARGET, BUSINESS_BREAK_EVEN_TARGET } from '../shared/storeBreakEven.js';

// Read-only checks against the same monthly values exposed to the production map.
try {
  await poolConnect;
  const user = { isAdmin: true, role: 'admin', funcional: 'territory-production-validation' };
  const input = await getTerritorySimulationData({ user, ...(process.argv[2] ? { now: new Date(process.argv[2]) } : {}) });
  const shops = input.agencies.flatMap(agency => agency.stores);
  const code = shops.find(store => /^\d{7}$/.test(store.municipalityCode))?.municipalityCode;
  assert.ok(code);
  const sample = shops.filter(store => store.municipalityCode === code);
  for (const [metric, metricId] of Object.entries(SIMULATION_PRODUCTION_METRICS)) {
    const months = await Promise.all(input.productionPeriods.map(period => getProductionHeatmapStores({ user, metricId, period, municipalityCode: code })));
    for (const shop of sample) {
      const monthly = months.map(month => [...new Set(month.stores.filter(store => store.chaveLoja === shop.id).map(store => store.value))].reduce((sum, value) => sum + value, 0));
      const expected = monthly.reduce((a, b) => a + b, 0) / 2;
      assert.ok(Math.abs(shop[metric] - expected) <= Math.max(1, Math.abs(expected)) * 1e-10, `heatmap and simulation differ for ${metric}`);
    }
  }
  console.log(`PASS: ${sample.length} active stores match the heatmap service for all three indicators, averaged over ${input.productionPeriods.join(' / ')}.`);

  const periods = (await pool.request().query('SELECT DISTINCT PERIODO AS period FROM TESTE..TB_MAPA_PRODUCAO_LOJA ORDER BY PERIODO DESC')).recordset.map(row => Number(row.period));
  const latest = periods.find(period => periods.includes(previousSimulationPeriod(period)));
  assert.ok(latest, 'cache must have two consecutive months for this validation');
  const previous = previousSimulationPeriod(latest);
  const records = await pool.request().input('latest', latest).input('previous', previous)
    .input('accountingTarget', ACCOUNTING_BREAK_EVEN_TARGET).input('businessTarget', BUSINESS_BREAK_EVEN_TARGET).query(`
    SELECT TOP (8) cache.CHAVE_LOJA AS id,
      SUM(CAST(ISNULL(cache.VLR_CRED, 0) AS float)) / 2.0 AS credit,
      SUM(CAST(ISNULL(cache.QTD_TRX_NEGOCIO, 0) AS float)) / 2.0 AS business,
      SUM(CAST(ISNULL(cache.QTD_TRX_CONTABIL, 0) AS float)) / 2.0 AS accounting,
      SUM(CASE WHEN ISNULL(cache.QTD_TRX_CONTABIL, 0) >= @accountingTarget OR ISNULL(cache.QTD_TRX_NEGOCIO, 0) >= @businessTarget THEN 1.0 ELSE 0.0 END) / 2.0 AS breakEven
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA cache
    WHERE cache.PERIODO IN (@latest, @previous)
      AND EXISTS (SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e WHERE TRY_CONVERT(bigint, e.COD_AG) = cache.COD_AG)
    GROUP BY cache.CHAVE_LOJA HAVING COUNT(DISTINCT cache.PERIODO) = 2 ORDER BY cache.CHAVE_LOJA;
  `);
  assert.ok(records.recordset.length > 0);
  const materialized = await fetchTerritorySimulationProduction({ user, period: latest, previousPeriod: previous,
    storeKeys: records.recordset.map(row => String(row.id)), agencyKeys: [] });
  for (const row of records.recordset) {
    const actual = materialized.production.find(store => store.id === String(row.id));
    assert.ok(actual);
    assert.equal(actual.breakEven, Number(row.breakEven), 'monthly break-even classification must match the production source');
    for (const metric of Object.keys(SIMULATION_PRODUCTION_METRICS)) {
      assert.ok(Math.abs(actual[metric] - row[metric]) <= Math.max(1, Math.abs(row[metric])) * 1e-10, `materialized heatmap values differ for ${metric}`);
    }
  }
  console.log(`PASS: materialized heatmap production for ${records.recordset.length} stores matches the simulator in ${previous} / ${latest}. No data written.`);
} finally { await pool.close(); }
