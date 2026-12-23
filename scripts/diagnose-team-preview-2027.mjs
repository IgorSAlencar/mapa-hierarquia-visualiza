import { pool, poolConnect } from "../server/db/sqlServer.js";
import { getTeamPreview2027 } from "../server/repositories/teamNetworkRepository.js";

process.env.DEBUG_PREVIEW_2027 = "1";
const start = Date.now();
try {
  await poolConnect;
  console.log("Conexão SQL (ms)", Date.now() - start);
  const { recordset } = await pool.request().query(`
    WITH codes AS (
      SELECT TRY_CONVERT(bigint, Cod_ag) AS code FROM TESTE.dbo.TB_Hierarquia_2027
    )
    SELECT COUNT(*) AS linhas, COUNT(*) - COUNT(CASE WHEN code > 0 THEN code END) AS invalidas,
      COUNT(CASE WHEN code > 0 THEN code END) - COUNT(DISTINCT CASE WHEN code > 0 THEN code END) AS duplicadas
    FROM codes`);
  console.log("Hierarquia", recordset[0]);
  const funcional = process.argv[2];
  if (funcional && !/^\d{1,10}$/.test(funcional)) throw new Error("Informe apenas números para a funcional.");
  console.log(funcional ? "Com filtro de acesso" : "Sem filtro de acesso (administrador)");
  const result = await getTeamPreview2027({ isAdmin: !funcional, funcional });
  console.log("Agências na prévia", result.items.length);
} catch (error) {
  console.error(error.code, error.number, error.message);
  process.exitCode = 1;
} finally {
  await pool.close();
}
