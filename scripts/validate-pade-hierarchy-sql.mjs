// Somente leitura: valida a hierarquia e seus indicadores contra o SQL configurado.
import assert from 'node:assert/strict';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { getPadeHierarchy } from '../server/repositories/padeTeamRepository.js';
import { PADE_PROGRAMS, buildPadePrograms, periodToSnapshot } from '../server/domain/padePerformance.js';

try {
  await poolConnect;
  for (const [role, table, key] of [
    ['gerente_area', 'TB_COORD_GA', 'CHAVE_GERENCIA_AREA'],
    ['coordenador', 'TB_COORD_COORDENADOR', 'CHAVE_COORDENACAO'],
  ]) {
    const assigned = (await pool.request().query(`
      SELECT TOP (1) n.COD_FUNC FROM TESTE..${table} n
      WHERE n.COD_FUNC IS NOT NULL AND EXISTS (
        SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h WHERE h.${key} = n.${key}
      ) ORDER BY n.COD_FUNC;
    `)).recordset[0];
    assert.ok(assigned, `Nenhum perfil ${role} com equipe disponível para validar.`);
    const user = { role, funcional: String(assigned.COD_FUNC), isAdmin: false, scope: null };
    const result = await getPadeHierarchy(user, {});
    assert.ok(result.period && result.rows.length, `Sem desempenho disponível para ${role}.`);
    assert.deepEqual(result.programs.map((program) => program.indicator), PADE_PROGRAMS.map((program) => program.indicator));
    const structure = (await pool.request().input('funcional', sql.Int, Number(user.funcional)).query(`
      SELECT DISTINCT h.CHAVE_COORDENACAO, h.CHAVE_SUPERVISAO
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES h
      WHERE EXISTS (SELECT 1 FROM TESTE..${table} assigned
        WHERE assigned.COD_FUNC = @funcional AND assigned.${key} = h.${key});
      SELECT DISTINCT ${key} AS ownKey FROM TESTE..${table} WHERE COD_FUNC = @funcional;
    `)).recordsets;
    const expectedRoots = new Set(structure[0].map((row) => Number(row.CHAVE_COORDENACAO)).filter((key) => Number.isSafeInteger(key) && key > 0));
    if (role === 'coordenador') structure[1].forEach((row) => expectedRoots.add(Number(row.ownKey)));
    assert.deepEqual(result.rows.filter((row) => row.entityType === 4).map((row) => row.entityKey).sort((a, b) => a - b), [...expectedRoots].sort((a, b) => a - b));
    const expectedChildren = [...new Set(structure[0].filter((row) => Number(row.CHAVE_SUPERVISAO) > 0 && expectedRoots.has(Number(row.CHAVE_COORDENACAO)))
      .map((row) => `${Number(row.CHAVE_COORDENACAO)}:${Number(row.CHAVE_SUPERVISAO)}`))].sort();
    assert.deepEqual(result.rows.filter((row) => row.entityType === 3).map((row) => `${row.parentKey}:${row.entityKey}`).sort(), expectedChildren);
    assert.equal(new Set(result.rows.map((row) => `${row.entityType}:${row.entityKey}:${row.parentKey}`)).size, result.rows.length);
    for (const row of [result.rows.find((row) => row.entityType === 4), result.rows.find((row) => row.entityType === 3)].filter(Boolean)) {
      const source = (await pool.request().input('type', sql.Int, row.entityType).input('key', sql.Int, row.entityKey)
        .input('snapshot', sql.Int, periodToSnapshot(result.period)).query(`
          SELECT CHAVE, IND, DT_DATA, APURACAO, META, REALIZADO FROM PADE..TB_SUPERA_2026
          WHERE TIPO_ENTIDADE = @type AND CHAVE = @key AND DT_DATA BETWEEN 20260101 AND @snapshot AND DT_DATA % 100 = 1;
        `)).recordset;
      const expected = buildPadePrograms(source, result.period, [row.entityKey]);
      for (const product of row.products) {
        const reference = expected.find((program) => program.indicator === product.indicator);
        assert.deepEqual(product.monthly, reference.monthly);
        assert.deepEqual(product.accumulated, reference.accumulated);
      }
    }
    const tampered = await getPadeHierarchy(user, { period: result.period, entityType: '4', entityKey: '999999' });
    assert.deepEqual(tampered, result, 'Seleções externas não mudam a árvore autorizada.');
    console.log(`${role}: vínculos, nove indicadores e mensal/acumulado conferidos no SQL (${result.rows.length} linhas, ${result.period}).`);
  }
  console.log('Hierarquia SQL OK. Nenhum dado alterado.');
} finally {
  await pool.close();
}
