// Read-only fixture capture for the two requested areas. *.local stays outside Git.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { getTerritorySimulationData } from '../server/services/territoryService.js';
try {
  await poolConnect;
  const found = await pool.request().query(`SELECT DISTINCT CHAVE_GERENCIA_AREA AS id, LTRIM(RTRIM(DESC_GERENCIA_AREA)) AS name
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES WHERE CHAVE_GERENCIA_AREA > 0`);
  const normalize = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toUpperCase();
  const requested = ['GERENCIADEAREA02', 'GERENCIADEAREA03'];
  const scope = found.recordset.filter(row => requested.includes(normalize(row.name)));
  assert.equal(scope.length, 2, 'Both requested area descriptions must exist; do not substitute another scope.');
  const input = await getTerritorySimulationData({ user: { isAdmin: true, role: 'admin', funcional: 'executive-portfolio-validation' },
    chaveGerenciaArea: scope.map(row => row.id).join(',') });
  assert.ok(input.managers.every(manager => scope.some(row => Number(row.id) === manager.areaManagerKey)));
  await writeFile('tmp/executive-input.local', JSON.stringify(input));
  console.log(JSON.stringify({ scope, period: input.period, managers: input.managers.length, agencies: input.agencies.length,
    stores: input.agencies.reduce((sum, agency) => sum + agency.stores.length, 0), productionAvailable: input.productionAvailable }));
} finally { await pool.close(); }
