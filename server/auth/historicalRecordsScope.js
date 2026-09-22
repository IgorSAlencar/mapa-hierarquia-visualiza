import { productionAccessScopeExistsForEntity } from './scopeSql.js';

/** Read access follows the current commercial hierarchy; GCs always read only their own records. */
export function historicalRecordsScope(request, user) {
  if (!user) return 'AND 1 = 0';
  if (user.role === 'supervisor') {
    request.input('scopeOwner', Number(user.funcional));
    return 'AND r.COD_FUNC_RESPONSAVEL = @scopeOwner';
  }
  if (user.isAdmin) return '';
  if (!['coordenador', 'gerente_area'].includes(user.role)) return 'AND 1 = 0';
  const authorized = productionAccessScopeExistsForEntity(request, user, 'ent.CHAVE_SUPERVISAO = sup.CHAVE_SUPERVISAO', 'ent', 'historicalAuth');
  const keys = user.scope?.supervisoes;
  let sessionScope = '';
  if (Array.isArray(keys)) {
    if (!keys.length) return 'AND 1 = 0';
    request.input('scopeKeys', JSON.stringify(keys.map(Number)));
    sessionScope = 'AND sup.CHAVE_SUPERVISAO IN (SELECT TRY_CAST(value AS INT) FROM OPENJSON(@scopeKeys))';
  }
  return `AND EXISTS (SELECT 1 FROM TESTE..TB_COORD_SUP sup
    WHERE sup.COD_FUNC = r.COD_FUNC_RESPONSAVEL ${sessionScope} ${authorized})`;
}
