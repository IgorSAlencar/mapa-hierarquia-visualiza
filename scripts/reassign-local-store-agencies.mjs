// Local simulated SQL Server data only. Preview by default; --apply saves a full backup.
import os from 'node:os';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { planStoreAgencies } from './lib/storeAgencyProximity.mjs';

const apply = process.argv.includes('--apply');
if (process.argv.slice(2).some(arg => arg !== '--apply')) throw new Error('Uso: node scripts/reassign-local-store-agencies.mjs [--apply]');
const timestamp = new Date().toISOString().replace(/[^0-9]/g, '');
const backupTable = `SIM_LOJAS_AGENCIAS_${timestamp}`;
const backupSql = `TESTE.dbo.[${backupTable}]`;
const output = path.resolve('tmp', `store-agency-proximity-${timestamp}.local`);
let transaction;

async function load(request, locked = false) {
  const result = await request.query(`
    SELECT CONVERT(varchar(30), s.CHAVE_LOJA) AS storeKey,
      CONVERT(varchar(30), s.COD_AG_LOJA) AS agencyKey, s.NOME_AG AS agencyName,
      TRY_CONVERT(float,c.LATITUDE) AS lat, TRY_CONVERT(float,c.LONGITUDE) AS lng
    FROM DATALAKE..DL_BRADESCO_EXPRESSO s ${locked ? 'WITH (TABLOCKX, HOLDLOCK)' : ''}
    LEFT JOIN TESTE..TB_COORD_BE_IGOR c ${locked ? 'WITH (TABLOCK, HOLDLOCK)' : ''} ON c.CHAVE_LOJA=s.CHAVE_LOJA;
    SELECT CONVERT(varchar(30),TRY_CONVERT(bigint,a.COD_AG)) AS agencyKey, a.NOME_AG AS agencyName,
      TRY_CONVERT(float,a.LATITUDE) AS lat, TRY_CONVERT(float,a.LONGITUDE) AS lng
    FROM TESTE..TB_COORD_AG_IGOR a ${locked ? 'WITH (TABLOCK, HOLDLOCK)' : ''};
  `);
  return { stores: result.recordsets[0], agencies: result.recordsets[1] };
}

try {
  await poolConnect;
  const identity = (await pool.request().query('SELECT CONVERT(nvarchar(128), SERVERPROPERTY(\'MachineName\')) AS machine, DB_NAME() AS db;')).recordset[0];
  if (identity.machine.toLowerCase() !== os.hostname().toLowerCase() || identity.db !== 'TESTE') {
    throw new Error('Este script só pode usar o banco TESTE no computador local.');
  }
  if (apply) {
    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  }
  const request = () => transaction ? new sql.Request(transaction) : pool.request();
  const { stores, agencies } = await load(request(), apply);
  const plan = planStoreAgencies(stores, agencies);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ mode: apply ? 'planned-apply' : 'preview', timestamp,
    backupTable: apply ? backupSql : null, ...plan }, null, 2), { flag: 'wx' });

  if (apply) {
    const update = request();
    update.input('assignments', sql.NVarChar(sql.MAX), JSON.stringify(plan.assignments));
    const result = await update.query(`
      SET XACT_ABORT ON;
      SELECT * INTO ${backupSql} FROM DATALAKE..DL_BRADESCO_EXPRESSO;
      SELECT * INTO #Assignments FROM OPENJSON(@assignments) WITH (
        storeKey bigint, agencyKey bigint, agencyName varchar(200));
      CREATE UNIQUE CLUSTERED INDEX IX_Assignments ON #Assignments(storeKey);
      UPDATE s SET COD_AG_LOJA=p.agencyKey, NOME_AG=p.agencyName
      FROM DATALAKE..DL_BRADESCO_EXPRESSO s JOIN #Assignments p ON p.storeKey=s.CHAVE_LOJA
      WHERE s.COD_AG_LOJA IS NULL OR s.COD_AG_LOJA<>p.agencyKey
        OR s.NOME_AG<>p.agencyName OR (s.NOME_AG IS NULL AND p.agencyName IS NOT NULL)
        OR (s.NOME_AG IS NOT NULL AND p.agencyName IS NULL);
      SELECT @@ROWCOUNT AS updatedRows;
      IF EXISTS (SELECT 1 FROM DATALAKE..DL_BRADESCO_EXPRESSO s JOIN #Assignments p ON p.storeKey=s.CHAVE_LOJA
        WHERE s.COD_AG_LOJA<>p.agencyKey OR s.COD_AG_LOJA IS NULL
          OR ISNULL(s.NOME_AG,'')<>ISNULL(p.agencyName,''))
        THROW 51000, 'Os vínculos gravados não correspondem ao plano.', 1;
      IF (SELECT COUNT_BIG(*) FROM DATALAKE..DL_BRADESCO_EXPRESSO)<>(SELECT COUNT_BIG(*) FROM ${backupSql})
        THROW 51000, 'A contagem de lojas mudou.', 1;
    `);
    // Recompute every nearest agency against the rows just written, before commit.
    const after = await load(request());
    const verification = planStoreAgencies(after.stores, after.agencies);
    if (verification.summary.changedAgencies !== 0) throw new Error('Existem lojas fora da agência mais próxima.');
    const rollbackFile = `${output}.rollback.sql.local`;
    await writeFile(rollbackFile, `-- Restaura somente os dois campos alterados. Backup completo: ${backupSql}\nSET XACT_ABORT ON;\nBEGIN TRAN;\nUPDATE s SET COD_AG_LOJA=b.COD_AG_LOJA,NOME_AG=b.NOME_AG\nFROM DATALAKE..DL_BRADESCO_EXPRESSO s JOIN ${backupSql} b ON b.CHAVE_LOJA=s.CHAVE_LOJA;\nCOMMIT;\n`, { flag: 'wx' });
    // Save the recoverable audit before committing; a failed commit leaves the planned audit.
    await writeFile(output, JSON.stringify({ mode: 'verified-before-commit', timestamp, backupTable: backupSql,
      updatedRows: result.recordset[0].updatedRows, rollbackFile, ...plan }, null, 2));
    await transaction.commit();
    transaction = null;
    console.log(JSON.stringify({ mode: 'applied', backupTable: backupSql, updatedRows: result.recordset[0].updatedRows,
      auditFile: output, rollbackFile, verification: verification.summary, ...plan.summary }, null, 2));
  } else console.log(JSON.stringify({ mode: 'preview', auditFile: output, ...plan.summary }, null, 2));
} catch (error) {
  if (transaction) await transaction.rollback().catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally { await pool.close(); }
