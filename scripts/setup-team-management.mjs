// Default: inspect only. --apply installs the idempotent SQL artifact in TESTE.
import { readFile } from "node:fs/promises";
import { pool, poolConnect } from "../server/db/sqlServer.js";
try {
  await poolConnect;
  if (process.argv.includes("--apply")) {
    for (const file of [
      "10_gestao_equipe.sql",
      "11_gestao_equipe_periodo_indeterminado.sql",
    ]) {
      const source = await readFile(
        new URL(`../create_table/${file}`, import.meta.url),
        "utf8",
      );
      for (const batch of source.split(/^\s*GO\s*$/im).filter((s) => s.trim()))
        await pool.request().batch(batch);
      console.log(`${file} aplicado sem remoção de dados.`);
    }
  }
  const result = await pool.request().query(`SELECT
    (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_FUNCIONARIO) AS employees,
    (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_VINCULO WHERE FIM_EM_UTC IS NULL) AS currentAssignments,
    (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_VINCULO WHERE FIM_EM_UTC IS NOT NULL) AS pastAssignments,
    (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_SITUACAO) AS situations,
    (SELECT COUNT(*) FROM TESTE.dbo.TB_EQUIPE_CANCELAMENTO) AS cancellations;`);
  console.log(JSON.stringify(result.recordset[0]));
} finally {
  await pool.close();
}
