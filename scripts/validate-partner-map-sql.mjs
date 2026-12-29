// Somente leitura. Requer a base sintética dos scripts 20 e 21.
import assert from 'node:assert/strict';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { getPartnerMapPoints } from '../server/services/mapDataService.js';
import { previousTerritoryPeriod } from '../server/domain/territory.js';

const admin = { isAdmin: true };
const read = (user, hierarchy = null) => getPartnerMapPoints({ user, hierarchy });
try {
  await poolConnect;
  const all = await read(admin);
  const count = kind => all.points.filter(p => p.kind === kind).length;
  assert.deepEqual(['multiplicador', 'funcionario', 'consultor'].map(count), [22, 171, 167]);
  assert.equal(all.links.reduce((sum, l) => sum + l.storeCount, 0), 44);
  assert.equal(Object.keys(all.areas).length, 22);
  assert.equal(all.areas[199], undefined);
  assert.ok(all.links.every(l => !('chaveLoja' in l)));
  assert.ok(all.points.every(p => p.lngLat.every(Number.isFinite)));
  assert.ok(all.points.some(p => p.codMult === 199));
  assert.ok(all.points.filter(p => p.kind === 'consultor').every(p => p.codMult == null));
  const period = previousTerritoryPeriod();
  const { recordset } = await pool.request().input('period', period).query(`
    SELECT b.COD_MULT AS code, b.COD_AG_LOJA AS agency, b.CHAVE_LOJA AS store,
           CASE WHEN NOT EXISTS (SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO=@period) THEN NULL
                WHEN TRIM(b.TIPO_POSTO) IN ('Tradicional','Ilha') AND b.COD_AG_LOJA>0 AND EXISTS (
                  SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE i
                  WHERE i.PERIODO=@period AND i.CHAVE_LOJA=b.CHAVE_LOJA AND i.QTD_ATIVOS>0
                ) THEN 1 ELSE 0 END AS active,
           e.CHAVE_GERENCIA_AREA AS area, e.CHAVE_COORDENACAO AS coord,
           e.CHAVE_SUPERVISAO AS sup, s.COD_FUNC AS supervisor
    FROM DATALAKE.dbo.DL_BRADESCO_EXPRESSO b
    JOIN MESU.dbo.CONS_DISTRIBUICAO_ENTIDADES e ON e.COD_AG=b.COD_AG_LOJA
    JOIN TESTE.dbo.TB_COORD_SUP s ON s.CHAVE_SUPERVISAO=e.CHAVE_SUPERVISAO
    WHERE b.COD_MULT IS NOT NULL ORDER BY b.COD_MULT, b.CHAVE_LOJA
  `);
  const shared = recordset.find(a => recordset.some(b => a.code === b.code && a.sup !== b.sup));
  assert.ok(shared, 'A amostra precisa de um multiplicador ligado a duas supervisões');
  function verifyCounts(result, allowed) {
    assert.deepEqual(Object.keys(result.networks), Object.keys(result.areas));
    for (const [code, network] of Object.entries(result.networks)) {
      const rows = allowed.filter(r => r.code === Number(code));
      assert.deepEqual(network.agencies.map(p => p.codAg).sort(), [...new Set(rows.map(r => String(r.agency)))].sort());
      assert.deepEqual(network.stores.map(p => [p.codAg, p.chaveLoja]).sort(),
        rows.map(r => [String(r.agency), String(r.store)]).sort());
      assert.ok([...network.agencies, ...network.stores].every(p => p.lngLat.every(Number.isFinite)));
    }
    assert.deepEqual(Object.keys(result.areas).map(Number), [...new Set(allowed.map(r => r.code))].sort((a, b) => a - b));
    const groups = Object.groupBy(allowed, r => r.code + '/' + r.agency);
    assert.equal(result.links.length, Object.keys(groups).length);
    for (const link of result.links) {
      const group = groups[link.codMult + '/' + link.codAg];
      assert.equal(link.storeCount, new Set(group.map(r => r.store)).size);
      assert.equal(link.activeStorePeriod, period);
      assert.equal(link.activeStoreCount, group[0].active == null ? null :
        new Set(group.filter(r => r.active).map(r => r.store)).size);
    }
  }
  function verify(result, allowed) {
    verifyCounts(result, allowed);
    const codes = new Set(allowed.map(r => r.code));
    assert.deepEqual(result.points.map(p => [p.kind, p.nome, p.codMult]).sort(),
      all.points.filter(p => codes.has(p.codMult)).map(p => [p.kind, p.nome, p.codMult]).sort());
  }
  verifyCounts(all, recordset);
  for (const [param, key] of [['codAg','agency'], ['chaveSupervisao','sup'],
    ['chaveCoordenacao','coord'], ['chaveGerenciaArea','area']]) {
    verify(await read(admin, { [param]: Number(shared[key]) }), recordset.filter(row => row[key] === shared[key]));
  }
  const supervisor = { isAdmin: false, role: 'supervisor', funcional: shared.supervisor };
  verify(await read(supervisor), recordset.filter(row => row.supervisor === shared.supervisor));
  const outside = recordset.find(row => row.code === shared.code && row.sup !== shared.sup);
  verify(await read(supervisor, { codAg: Number(outside.agency) }), []);
  await assert.rejects(read(null), /Sessão inválida/);
  console.log('OK: marcadores de lojas e agências, totais e ativas, quatro filtros hierárquicos e isolamento entre supervisões.');
} finally {
  await pool.close();
}
