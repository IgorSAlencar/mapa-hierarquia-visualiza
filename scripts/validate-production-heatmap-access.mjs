import assert from 'node:assert/strict';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import {
  getProductionHeatmap,
  getProductionHeatmapStores,
  getProductionHeatmapStoresExport,
} from '../server/services/mapDataService.js';
import { hasStoreAccess } from '../server/repositories/mapDataRepository.js';

const roles = [
  {
    role: 'gerente_area',
    userSql: `SELECT TOP (1) COD_FUNC FROM TESTE..TB_COORD_GA ORDER BY COD_FUNC`,
    table: 'TESTE..TB_COORD_GA',
    key: 'CHAVE_GERENCIA_AREA',
  },
  {
    role: 'coordenador',
    userSql: `
      SELECT TOP (1) c.COD_FUNC
      FROM TESTE..TB_COORD_COORDENADOR AS c
      WHERE NOT EXISTS (SELECT 1 FROM TESTE..TB_COORD_GA AS g WHERE g.COD_FUNC = c.COD_FUNC)
      ORDER BY c.COD_FUNC`,
    table: 'TESTE..TB_COORD_COORDENADOR',
    key: 'CHAVE_COORDENACAO',
  },
  {
    role: 'supervisor',
    userSql: `
      SELECT TOP (1) s.COD_FUNC
      FROM TESTE..TB_COORD_SUP AS s
      WHERE NOT EXISTS (SELECT 1 FROM TESTE..TB_COORD_GA AS g WHERE g.COD_FUNC = s.COD_FUNC)
        AND NOT EXISTS (
          SELECT 1 FROM TESTE..TB_COORD_COORDENADOR AS c WHERE c.COD_FUNC = s.COD_FUNC
        )
      ORDER BY s.COD_FUNC`,
    table: 'TESTE..TB_COORD_SUP',
    key: 'CHAVE_SUPERVISAO',
  },
];

await poolConnect;

try {
  const periodResult = await pool.request().query(`
    SELECT MAX(PERIODO) AS period
    FROM TESTE..TB_MAPA_PRODUCAO_LOJA
    WHERE PERIODO <= YEAR(GETDATE()) * 100 + MONTH(GETDATE());
  `);
  const period = Number(periodResult.recordset?.[0]?.period);
  assert.ok(period, 'Cache do mapa de produção sem período válido.');

  const results = [];
  for (const config of roles) {
    const userResult = await pool.request().query(config.userSql);
    const funcional = String(userResult.recordset?.[0]?.COD_FUNC ?? '');
    assert.ok(funcional, `Nenhum usuário de amostra para ${config.role}.`);
    const user = { funcional, role: config.role, isAdmin: false };

    const expectedRequest = pool.request();
    expectedRequest.input('period', period);
    expectedRequest.input('funcional', Number(funcional));
    const expectedResult = await expectedRequest.query(`
      SELECT DISTINCT CONVERT(nvarchar(100), cache.CHAVE_LOJA) AS chaveLoja, cache.COD_MUNICIPIO AS municipalityCode
      FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache
      WHERE cache.PERIODO = @period
        AND cache.MUNICIPIO_INFORMADO = 1
        AND EXISTS (
          SELECT 1
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE TRY_CONVERT(bigint, ent.COD_AG) = cache.COD_AG
            AND EXISTS (
              SELECT 1
              FROM ${config.table} AS auth_level
              WHERE auth_level.COD_FUNC = @funcional
                AND auth_level.${config.key} = ent.${config.key}
            )
        );
    `);
    const expected = new Set(expectedResult.recordset.map((row) => String(row.chaveLoja)));

    const heatmap = await getProductionHeatmap({
      metricId: 'qtdTrxContabil',
      period,
      user,
    });
    const expectedCodes = new Set(expectedResult.recordset.map(row => String(row.municipalityCode).trim()));
    assert.deepEqual(new Set(heatmap.municipalityCodes), expectedCodes, `Municípios incorretos para ${config.role}.`);
    const authorizedUfs = heatmap.universeByUf
      .filter((row) => Number(row.storeCount) > 0)
      .map((row) => row.uf);
    if (process.argv.includes('--municipalities-only')) {
      results.push({ role: config.role, municipalities: expectedCodes.size, ufs: authorizedUfs.length });
      continue;
    }
    const actual = new Set();
    for (const uf of authorizedUfs) {
      const stores = await getProductionHeatmapStores({
        metricId: 'qtdTrxContabil',
        period,
        uf,
        user,
      });
      stores.stores.forEach((store) => actual.add(store.chaveLoja));
    }

    assert.deepEqual([...actual].sort(), [...expected].sort(), `Vazamento no nível ${config.role}.`);
    const allowedKey = expected.values().next().value;
    if (allowedKey) assert.equal(await hasStoreAccess(allowedKey, user), true);
    const deniedRequest = pool.request();
    deniedRequest.input('period', period);
    deniedRequest.input('funcional', Number(funcional));
    const deniedResult = await deniedRequest.query(`
      SELECT TOP (1) CONVERT(nvarchar(100), cache.CHAVE_LOJA) AS chaveLoja
      FROM TESTE..TB_MAPA_PRODUCAO_LOJA AS cache
      WHERE cache.PERIODO = @period
        AND NOT EXISTS (
          SELECT 1
          FROM MESU..CONS_DISTRIBUICAO_ENTIDADES AS ent
          WHERE TRY_CONVERT(bigint, ent.COD_AG) = cache.COD_AG
            AND EXISTS (
              SELECT 1
              FROM ${config.table} AS auth_level
              WHERE auth_level.COD_FUNC = @funcional
                AND auth_level.${config.key} = ent.${config.key}
            )
        );
    `);
    const deniedKey = deniedResult.recordset?.[0]?.chaveLoja;
    if (deniedKey) assert.equal(await hasStoreAccess(deniedKey, user), false);
    const sampleUf = authorizedUfs[0];
    if (sampleUf) {
      const exported = await getProductionHeatmapStoresExport({
        metricId: 'qtdTrxContabil',
        period,
        uf: sampleUf,
        user,
      });
      for (const store of exported.stores) {
        assert.ok(expected.has(store.chaveLoja), `Exportação fora do escopo: ${store.chaveLoja}`);
      }
    }

    results.push({ role: config.role, funcional, stores: actual.size, ufs: authorizedUfs.length });
  }

  const denied = await getProductionHeatmap({
    metricId: 'qtdTrxContabil',
    period,
    user: { funcional: '9999999', role: 'desconhecido', isAdmin: false },
  });
  assert.equal(denied.summary.storeCount, 0);
  assert.equal(denied.rows.length, 0);
  assert.deepEqual(denied.municipalityCodes, []);

  console.log(JSON.stringify({ period, levels: results, unknownRoleStores: 0 }, null, 2));
} finally {
  await pool.close();
}
