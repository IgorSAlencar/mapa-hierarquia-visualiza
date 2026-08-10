import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyProductionAccessScope,
  productionAccessScopeExistsForEntity,
  productionAccessScopePredicate,
} from './scopeSql.js';

function requestMock() {
  return {
    parameters: {},
    input(name, value) {
      this.parameters[name] = { value };
      return this;
    },
  };
}

test('mapa de produção consulta somente a tabela do nível autenticado', () => {
  const cases = [
    ['gerente_area', 'TB_COORD_GA', 'CHAVE_GERENCIA_AREA'],
    ['coordenador', 'TB_COORD_COORDENADOR', 'CHAVE_COORDENACAO'],
    ['supervisor', 'TB_COORD_SUP', 'CHAVE_SUPERVISAO'],
  ];
  for (const [role, table, key] of cases) {
    const sql = productionAccessScopePredicate({ role }, 'esc', 'funcional');
    assert.match(sql, new RegExp(table));
    assert.match(sql, new RegExp(key));
    for (const [otherRole, otherTable] of cases) {
      if (otherRole !== role) assert.doesNotMatch(sql, new RegExp(otherTable));
    }
  }
});

test('escopo do mapa vincula a funcional e falha fechado para sessão inválida', () => {
  const request = requestMock();
  const sql = applyProductionAccessScope(
    request,
    { funcional: '1234567', role: 'supervisor', isAdmin: false },
    'esc',
    'heatmapUser'
  );
  assert.match(sql, /TB_COORD_SUP/);
  assert.equal(request.parameters.heatmapUser.value, 1234567);

  assert.equal(applyProductionAccessScope(requestMock(), null), ' AND 1 = 0');
  assert.equal(
    applyProductionAccessScope(
      requestMock(),
      { funcional: '1234567', role: 'papel_desconhecido', isAdmin: false }
    ),
    ' AND 1 = 0'
  );
  assert.equal(
    applyProductionAccessScope(
      requestMock(),
      { funcional: 'inválida', role: 'supervisor', isAdmin: false }
    ),
    ' AND 1 = 0'
  );
});

test('administrador mantém acesso integral explícito', () => {
  assert.equal(
    applyProductionAccessScope(
      requestMock(),
      { funcional: '1234567', role: 'admin', isAdmin: true }
    ),
    ''
  );
});

test('detalhe de produção da chave loja usa o mesmo nível da sessão', () => {
  const request = requestMock();
  const sql = productionAccessScopeExistsForEntity(
    request,
    { funcional: '1234567', role: 'coordenador', isAdmin: false },
    'ent.COD_AG = store.COD_AG',
    'ent',
    'detailUser'
  );
  assert.match(sql, /CONS_DISTRIBUICAO_ENTIDADES/);
  assert.match(sql, /TB_COORD_COORDENADOR/);
  assert.doesNotMatch(sql, /TB_COORD_GA/);
  assert.doesNotMatch(sql, /TB_COORD_SUP/);
  assert.equal(request.parameters.detailUser.value, 1234567);
  assert.match(productionAccessScopeExistsForEntity(requestMock(), null, '1 = 1'), /AND 1 = 0/);
});
