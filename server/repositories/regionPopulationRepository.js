import { pool } from '../db/sqlServer.js';

export async function fetchRegionPopulation(uf) {
  const request = pool.request();
  request.input('uf', uf);
  const result = await request.query(`
    SELECT
      CONVERT(varchar(7), COD_UN_REG) AS code,
      LTRIM(RTRIM(MUNICIPIO)) AS name,
      UPPER(LTRIM(RTRIM(UF))) AS uf,
      POPULACAO AS population
    FROM ibge.dbo.IBGE_POP
    WHERE UPPER(LTRIM(RTRIM(UF))) = @uf
      AND LEN(CONVERT(varchar(20), COD_UN_REG)) = 7
    ORDER BY COD_UN_REG;
  `);
  return {
    source: 'ibge.dbo.IBGE_POP',
    rows: result.recordset.map((row) => ({
      code: String(row.code), name: String(row.name ?? ''), uf: String(row.uf),
      population: row.population == null ? null : Number(row.population),
    })),
  };
}
