import { productionAccessScopeExistsForEntity } from '../auth/scopeSql.js';

// Both views follow the same agency assignments. Only the current hierarchy
// grants access, never the simulated senior, leader or commercial keys.
export function preview2027SourceSql(request, user) {
  const scope = productionAccessScopeExistsForEntity(request, user,
    'TRY_CONVERT(bigint, h.COD_AG) = TRY_CONVERT(bigint, p.Cod_ag)', 'h');
  return `
    FROM TESTE.dbo.TB_Hierarquia_2027 p
    LEFT JOIN (
      SELECT s.*, ROW_NUMBER() OVER (PARTITION BY CHAVE_SUPERVISAO ORDER BY COD_FUNC, NOME_FUNC) AS rn
      FROM TESTE.dbo.TB_COORD_SUP s
      WHERE NULLIF(LTRIM(RTRIM(NOME_FUNC)), N'') IS NOT NULL
    ) sup ON sup.CHAVE_SUPERVISAO = p.CHAVE_GERENCIA_COMERCIAL AND sup.rn = 1
    WHERE TRY_CONVERT(bigint, p.Cod_ag) > 0 ${scope}`;
}
