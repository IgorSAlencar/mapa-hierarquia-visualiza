// Read-only validation of the actual authorized SQL results and existing territory geometry.
import assert from 'node:assert/strict';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { findEligibleUser } from '../server/repositories/authRepository.js';
import { getPadeTeam } from '../server/repositories/padeTeamRepository.js';
import { getTerritoryData } from '../server/services/territoryService.js';
import { buildPadeTerritoryPerformance, padeTerritoryFilters } from '../src/lib/padeTerritories.ts';

try {
  await poolConnect;
  for (const [role, table] of [['gerente_area', 'TB_COORD_GA'], ['coordenador', 'TB_COORD_COORDENADOR']]) {
    const row = (await pool.request().query(`SELECT TOP (1) COD_FUNC FROM TESTE..${table} WHERE COD_FUNC > 0 ORDER BY COD_FUNC`)).recordset[0];
    assert.ok(row);
    const user = await findEligibleUser(String(row.COD_FUNC));
    assert.equal(user.role, role);
    const team = await getPadeTeam(user, { indicator: '272', level: 'commercial' });
    const territory = await getTerritoryData({ user });
    const expectedKeys = team.items.map(item => item.entityKey);
    for (const view of ['monthly', 'accumulated']) for (const metric of ['target', 'delivered', 'percentage']) {
      const result = buildPadeTerritoryPerformance(territory, team, view, metric);
      assert.deepEqual(result.state.selectedKeys, expectedKeys);
      assert.ok(result.state.data.areas.features.every(feature => expectedKeys.includes(feature.properties.chave_supervisao)));
      for (const resultRow of result.rows) {
        const source = team.items.find(item => item.entityKey === resultRow.entityKey).product[view];
        assert.equal(resultRow.value, metric === 'percentage' && source.status !== 'ok' ? null : source[metric]);
      }
    }
    const selected = team.items[0];
    if (selected) {
      const detail = await getPadeTeam(user, { indicator: '272', period: team.period, level: 'commercial', entityType: '3', entityKey: String(selected.entityKey) });
      assert.deepEqual(buildPadeTerritoryPerformance(territory, detail, 'accumulated', 'percentage').state.selectedKeys, [selected.entityKey]);
    }
    const coordination = team.coordinations[0];
    if (coordination) {
      const filters = padeTerritoryFilters(coordination);
      const [regionalTeam, regionalTerritory] = await Promise.all([
        getPadeTeam(user, { indicator: '272', period: team.period, level: 'commercial', entityType: '4', entityKey: String(coordination.entityKey) }),
        getTerritoryData({ user, chaveCoordenacao: Number(filters.coord) }),
      ]);
      const result = buildPadeTerritoryPerformance(regionalTerritory, regionalTeam, 'accumulated', 'percentage');
      assert.ok(result.rows.every(item => expectedKeys.includes(item.entityKey)));
    }
    console.log(JSON.stringify({ role, performancePeriod: team.period, territoryPeriod: territory.period,
      managers: expectedKeys.length, geometries: buildPadeTerritoryPerformance(territory, team, 'accumulated', 'percentage').state.data.areas.features.length, status: 'OK' }));
  }
} finally { await pool.close(); }
