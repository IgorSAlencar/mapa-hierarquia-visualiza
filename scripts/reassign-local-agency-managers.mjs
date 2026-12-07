// Rebuild simulated portfolios around existing commercial-manager seats.
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { pool, poolConnect, sql } from '../server/db/sqlServer.js';
import { hierarchyFields, planAgencyManagers } from './lib/agencyManagerProximity.mjs';

const apply = process.argv.includes('--apply');
if (process.argv.slice(2).some(arg => arg !== '--apply')) throw new Error('Uso: node scripts/reassign-local-agency-managers.mjs [--apply]');
const timestamp = new Date().toISOString().replace(/[^0-9]/g, '');
const backupSql = `TESTE.dbo.[SIM_AGENCIAS_GERENTES_${timestamp}]`;
const output = path.resolve('tmp', `agency-manager-proximity-${timestamp}.local`);
const rollbackFile = `${output}.rollback.sql.local`;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
let transaction;

async function load(request, locked = false) {
  const shared = locked ? 'WITH (TABLOCK, HOLDLOCK)' : '';
  const result = await request.query(`
    SELECT * FROM MESU..CONS_DISTRIBUICAO_ENTIDADES ${locked ? 'WITH (TABLOCKX, HOLDLOCK)' : ''} ORDER BY COD_AG;
    SELECT * FROM TESTE..TB_COORD_SUP ${shared} ORDER BY CHAVE_SUPERVISAO;
    SELECT * FROM TESTE..TB_COORD_AG_IGOR ${shared} ORDER BY COD_AG;
    SELECT * FROM TESTE..TB_COORD_COORDENADOR ${shared} ORDER BY CHAVE_COORDENACAO;
    SELECT * FROM TESTE..TB_COORD_GA ${shared} ORDER BY CHAVE_GERENCIA_AREA;
    SELECT * FROM DATALAKE..DL_BRADESCO_EXPRESSO ${shared} ORDER BY CHAVE_LOJA;
    SELECT * FROM TESTE..TB_COORD_BE_IGOR ${shared} ORDER BY CHAVE_LOJA;
  `);
  const [structure, managers, agencies, coordinators, areas, stores, storeCoordinates] = result.recordsets;
  return { structure, managers, agencies, coordinators, areas, stores, storeCoordinates };
}

function protectedHashes(data) {
  return Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, hash(name === 'structure'
    ? rows.map(row => Object.fromEntries(Object.entries(row).filter(([field]) => !hierarchyFields.includes(field)))) : rows)]));
}

try {
  await poolConnect;
  const identity = (await pool.request().query("SELECT CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) AS machine,DB_NAME() AS db;")).recordset[0];
  if (identity.machine.toLowerCase() !== os.hostname().toLowerCase() || identity.db !== 'TESTE') throw new Error('Use somente o banco TESTE do computador local.');
  if (apply) {
    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  }
  const request = () => transaction ? new sql.Request(transaction) : pool.request();
  const before = await load(request(), apply);
  const protectedBefore = protectedHashes(before);
  const plan = planAgencyManagers(before);
  for (const assignment of plan.assignments) {
    assert.ok(before.coordinators.some(c => c.CHAVE_COORDENACAO === assignment.CHAVE_COORDENACAO), 'Coordenação não cadastrada.');
    assert.ok(before.areas.some(a => a.CHAVE_GERENCIA_AREA === assignment.CHAVE_GERENCIA_AREA), 'Gerência de área não cadastrada.');
  }
  const changedAgencyKeys = new Set(plan.assignments.filter(a => a.previousManagerKey !== a.CHAVE_SUPERVISAO).map(a => a.agencyKey));
  plan.summary.storesFollowingNewManager = before.stores.filter(s => changedAgencyKeys.has(String(s.COD_AG_LOJA))).length;
  const audit = { mode: apply ? 'planned-apply' : 'preview', timestamp, backupTable: apply ? backupSql : null,
    protectedBefore, ...plan };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(audit, null, 2), { flag: 'wx' });
  if (!apply) console.log(JSON.stringify({ mode: 'preview', auditFile: output, ...plan.summary }, null, 2));
  else {
    const update = request();
    update.input('assignments', sql.NVarChar(sql.MAX), JSON.stringify(plan.assignments));
    const result = await update.query(`
      SET XACT_ABORT ON;
      SELECT * INTO ${backupSql} FROM MESU..CONS_DISTRIBUICAO_ENTIDADES;
      SELECT * INTO #Assignments FROM OPENJSON(@assignments) WITH (
        agencyKey bigint, CHAVE_SUPERVISAO int, DESC_SUPERVISAO varchar(100),
        CHAVE_COORDENACAO int, DESC_COORDENACAO varchar(100),
        CHAVE_GERENCIA_AREA int, DESC_GERENCIA_AREA varchar(100));
      CREATE UNIQUE CLUSTERED INDEX IX_Assignments ON #Assignments(agencyKey);
      UPDATE e SET ${hierarchyFields.map(field => `${field}=p.${field}`).join(',')}
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e JOIN #Assignments p ON TRY_CONVERT(bigint,e.COD_AG)=p.agencyKey
      WHERE ${hierarchyFields.map(field => `e.${field} IS NULL OR e.${field}<>p.${field}`).join(' OR ')};
      SELECT @@ROWCOUNT AS updatedRows;
      IF EXISTS (SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e JOIN #Assignments p ON TRY_CONVERT(bigint,e.COD_AG)=p.agencyKey
        WHERE ${hierarchyFields.map(field => `e.${field} IS NULL OR e.${field}<>p.${field}`).join(' OR ')})
        THROW 51000,'A hierarquia gravada não corresponde ao plano.',1;
      IF (SELECT COUNT_BIG(*) FROM MESU..CONS_DISTRIBUICAO_ENTIDADES)<>(SELECT COUNT_BIG(*) FROM ${backupSql})
        THROW 51000,'A contagem de agências mudou.',1;
    `);
    const after = await load(request());
    assert.deepEqual(protectedHashes(after), protectedBefore, 'Algum campo protegido foi alterado.');
    const verification = planAgencyManagers(after);
    assert.equal(verification.summary.changedManagers, 0, 'Existe agência fora da sede de gerente mais próxima.');
    await writeFile(rollbackFile, `-- Restaura os seis campos de hierarquia; substitui alterações posteriores nesses campos.\nSET XACT_ABORT ON;\nBEGIN TRAN;\nUPDATE e SET ${hierarchyFields.map(field => `${field}=b.${field}`).join(',')}\nFROM MESU..CONS_DISTRIBUICAO_ENTIDADES e JOIN ${backupSql} b ON b.COD_AG=e.COD_AG;\nCOMMIT;\n`, { flag: 'wx' });
    Object.assign(audit, { mode: 'verified-before-commit', rollbackFile,
      updatedRows: result.recordset[0].updatedRows, verification: verification.summary, protectedAfter: protectedHashes(after) });
    await writeFile(output, JSON.stringify(audit, null, 2));
    await transaction.commit();
    transaction = null;
    // Recheck committed rows independently of the transaction.
    const committed = await load(pool.request());
    assert.deepEqual(protectedHashes(committed), protectedBefore);
    assert.deepEqual(committed.structure, after.structure);
    audit.mode = 'applied-and-verified';
    await writeFile(output, JSON.stringify(audit, null, 2));
    console.log(JSON.stringify({ mode: audit.mode, backupTable: backupSql, auditFile: output, rollbackFile,
      updatedRows: audit.updatedRows, protectedDataUnchanged: true, ...plan.summary }, null, 2));
  }
} catch (error) {
  if (transaction) await transaction.rollback().catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally { await pool.close(); }
