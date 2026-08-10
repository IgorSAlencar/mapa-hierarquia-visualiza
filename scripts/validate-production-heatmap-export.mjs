import assert from 'node:assert/strict';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { PRODUCTION_HEATMAP_METRICS } from '../server/domain/productionMetrics.js';
import {
  getProductionHeatmapStores,
  getProductionHeatmapStoresExport,
} from '../server/services/mapDataService.js';

await poolConnect;

try {
  const targetResult = await pool.request().query(`
    SELECT TOP (1)
      PERIODO AS period,
      COD_MUNICIPIO AS municipalityCode,
      COUNT(*) AS storeCount
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA
    WHERE PERIODO <= YEAR(GETDATE()) * 100 + MONTH(GETDATE())
      AND MUNICIPIO_INFORMADO = 1
    GROUP BY PERIODO, COD_MUNICIPIO
    HAVING COUNT(*) BETWEEN 5 AND 30
    ORDER BY PERIODO DESC, COUNT(*) DESC;
  `);
  const target = targetResult.recordset?.[0];
  assert.ok(target, 'Nenhum município de amostra disponível no cache.');

  const user = { isAdmin: true, funcional: 'VALIDACAO' };
  const results = [];
  for (const metric of PRODUCTION_HEATMAP_METRICS) {
    const scope = { municipalityCode: String(target.municipalityCode) };
    const [panel, exported] = await Promise.all([
      getProductionHeatmapStores({
        metricId: metric.id,
        period: Number(target.period),
        ...scope,
        user,
      }),
      getProductionHeatmapStoresExport({
        metricId: metric.id,
        period: Number(target.period),
        ...scope,
        user,
      }),
    ]);

    assert.equal(exported.metric.id, metric.id);
    assert.equal(exported.periods.length, 4);
    assert.equal(new Set(exported.stores.map((store) => store.chaveLoja)).size, exported.stores.length);
    const panelByStore = new Map(panel.stores.map((store) => [store.chaveLoja, store.value]));
    for (const store of exported.stores) {
      assert.equal(store.valueM0, panelByStore.get(store.chaveLoja) ?? 0, `${metric.id}/${store.chaveLoja}`);
      assert.ok(['produziu', 'producao_anterior', 'sem_producao_4_meses'].includes(store.status));
    }

    results.push({
      indicador: metric.id,
      unidade: metric.unit,
      lojas: exported.stores.length,
      produzindo: exported.stores.filter((store) => store.status === 'produziu').length,
      anterior: exported.stores.filter((store) => store.status === 'producao_anterior').length,
      sem4meses: exported.stores.filter((store) => store.status === 'sem_producao_4_meses').length,
    });
  }

  console.log(JSON.stringify({ target, indicators: results }, null, 2));
} finally {
  await pool.close();
}
