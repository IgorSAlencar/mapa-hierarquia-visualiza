import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { previousTerritoryPeriod } from '../domain/territory.js';

const queries = [];
const contacts = new Map([
  [92, { DDD_CEL: '(11)', CELULAR: '0000-0123', ENDERECO: 'Rua Exemplo, 101', BAIRRO: 'Centro',
    CIDADE: 'São Paulo', UF: 'sp', CEP: '01000001' }],
  [93, { DDD_CEL: '11', CELULAR: '00000123', CIDADE: 'São Paulo', UF: 'SP', BAIRRO: null }],
  [94, { DDD_CEL: null, CELULAR: null, CIDADE: null, CEP: null }],
  [95, { DDD_CEL: '11', CELULAR: '0000-0000', ENDERECO: 0, BAIRRO: ' ', CEP: '00000-000' }],
  [96, { DDD_CEL: '0', CELULAR: '00000123', UF: ' AM ', CEP: '69000-001' }],
  [97, { DDD_CEL: '92', CELULAR: 0 }],
]);
mock.module('../db/sqlServer.js', { namedExports: { pool: { request() {
  return { parameters: {}, input(name, value) { this.parameters[name] = { value }; return this; },
    async query(query) {
      queries.push(query);
      return { recordset: [{ entidadeChave: 92, chaveEntidade: 92, entidadeNome: 'SUPERVISAO 092',
        ...contacts.get(this.parameters.seatDetailKey?.value),
        admissionDate: '2015-04-23', departmentStartDate: '2022-08-01',
        qtdLojas: 215, qtdLojasAtivas: 94, COD_AG: 100, lon: -46, lat: -23, seatUf: ' sp ' }] };
    } };
} } } });
const { getCommercialSeatMapPoints, getCommercialSeatDetail } = await import('../services/mapDataService.js');
const admin = { role: 'admin', isAdmin: true, funcional: '1' };

test('all hierarchy scopes expose the headquarters agency UF without changing the supervision name', async () => {
  for (const hierarchy of [null, { chaveGerenciaArea: 1 }, { chaveCoordenacao: 2 }, { chaveSupervisao: 92 }]) {
    const points = await getCommercialSeatMapPoints({ hierarchy, user: admin });
    assert.equal(points[0].uf, 'SP');
    assert.equal(points[0].nome, 'SUPERVISAO 092');
    assert.match(queries.at(-1), /agency\.COD_AG\) = TRY_CONVERT\(bigint, seatPoints\.COD_AG\)/);
    assert.match(queries.at(-1), /COUNT\(DISTINCT UPPER/);
  }
  const detail = await getCommercialSeatDetail('supervisor', 92, admin);
  assert.equal(detail.seatUf, 'SP');
  assert.equal(detail.entidadeNome, 'SUPERVISAO 092');
  assert.match(queries.at(-1), /agency\.COD_AG\) = TRY_CONVERT\(bigint, person\.COD_AG\)/);
});

test('only the selected supervisor gets employment dates, matched by employee code', async () => {
  const detail = await getCommercialSeatDetail('supervisor', 92, admin);
  assert.equal(detail.admissionDate, '2015-04-23');
  assert.equal(detail.departmentStartDate, '2022-08-01');
  assert.match(queries.at(-1), /LEFT JOIN MESU\.\.FUNCIONARIOS AS employee ON employee\.COD_FUNC = person\.COD_FUNC/);
  for (const level of ['coordenador', 'gerente_area']) {
    const other = await getCommercialSeatDetail(level, 92, admin);
    assert.equal(other.admissionDate, undefined);
    assert.equal(other.departmentStartDate, undefined);
    assert.equal(other.mobilePhone, undefined);
    assert.equal(other.employeeAddress, undefined);
    assert.doesNotMatch(queries.at(-1), /FUNCIONARIOS/);
  }
});

test('supervisor contact formats phones and CEP, omits missing address parts and rejects zero values', async () => {
  for (const [key, phone, address] of [
    [92, '(11) 0000-0123', 'Rua Exemplo, 101 - Centro, São Paulo/SP - CEP 01000-001'],
    [93, '(11) 0000-0123', 'São Paulo/SP'],
    [94, null, null],
    [95, null, null],
    [96, null, 'AM - CEP 69000-001'],
    [97, null, null],
  ]) {
    const detail = await getCommercialSeatDetail('supervisor', key, admin);
    assert.equal(detail.mobilePhone, phone);
    assert.equal(detail.employeeAddress, address);
  }
});

test('only supervisors get the prior month active retail count alongside all stores', async () => {
  const detail = await getCommercialSeatDetail('supervisor', 92, admin);
  assert.equal(detail.storeCount, 215);
  assert.equal(detail.activeStoreCount, 94);
  assert.equal(detail.activeStorePeriod, previousTerritoryPeriod());
  const query = queries.at(-1);
  assert.match(query, /indicator\.PERIODO = @activeStorePeriod AND indicator\.QTD_ATIVOS > 0/);
  assert.match(query, /store\.TIPO_POSTO\)\) IN \(N'Tradicional', N'Ilha'\)/);
  assert.match(query, /COUNT\(DISTINCT CASE WHEN indicator\.CHAVE_LOJA IS NOT NULL/);
  for (const level of ['coordenador', 'gerente_area']) {
    const other = await getCommercialSeatDetail(level, 92, admin);
    assert.equal(other.activeStoreCount, undefined);
    assert.doesNotMatch(queries.at(-1), /TB_INDICADORES_BE/);
  }
});
