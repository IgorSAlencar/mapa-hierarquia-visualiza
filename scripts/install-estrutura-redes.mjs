// Executa somente a criacao/carga autorizada de PADE.dbo.ESTRUTURA_REDES.
// Uso: node scripts/install-estrutura-redes.mjs --apply
import { readFile } from 'node:fs/promises';

if (process.argv.length !== 3 || process.argv[2] !== '--apply') {
  console.error('Uso: node scripts/install-estrutura-redes.mjs --apply');
  process.exitCode = 1;
} else {
  const { pool, poolConnect } = await import('../server/db/sqlServer.js');
  try {
    const source = await readFile(new URL('../create_table/12_pade_estrutura_redes.sql', import.meta.url), 'utf8');
    await poolConnect;
    const result = await pool.request().batch(source);
    console.log(JSON.stringify({ status: 'applied-and-verified', results: result.recordsets }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ status: 'failed', code: error.code, message: error.message }));
    process.exitCode = 1;
  } finally {
    await pool.close();
  }
}
