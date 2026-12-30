import assert from 'node:assert/strict';
import express from 'express';
import mapRoutes from '../server/routes/mapRoutes.js';
import { pool, poolConnect } from '../server/db/sqlServer.js';
import { requireAuth } from '../server/auth/authMiddleware.js';
import { createSession } from '../server/auth/sessionStore.js';
import { getTerritoryData } from '../server/services/territoryService.js';
import { buildTerritoryData, previousTerritoryPeriod } from '../server/domain/territory.js';
import { fetchTerritorySnapshot } from '../server/repositories/territoryRepository.js';

// Read-only integration validation against the configured SQL environment.
let server;
try {
  await poolConnect;
  const admin = { isAdmin: true, role: 'admin', funcional: 'territory-validation' };
  // Exercise the actual repository query with connection-local table variables.
  // No business table is modified, including for zero/null/negative activity cases.
  function fixtureRequest() {
    const request = pool.request();
    return {
      input: (...args) => request.input(...args),
      query: (query) => request.query(`
        DECLARE @FixtureStructure TABLE(CHAVE_SUPERVISAO int, DESC_SUPERVISAO varchar(30), CHAVE_COORDENACAO int, DESC_COORDENACAO varchar(30), CHAVE_GERENCIA_AREA int, DESC_GERENCIA_AREA varchar(30), COD_AG bigint);
        INSERT @FixtureStructure VALUES(100,'GC A',10,'Coord',1,'Gestão',1),(100,'GC A',10,'Coord',1,'Gestão',1),(200,'GC B',10,'Coord',1,'Gestão',2),(300,'GC C',20,'Coord 2',2,'Gestão 2',3);
        DECLARE @FixtureIndicators TABLE(PERIODO bigint, CHAVE_LOJA bigint, QTD_ATIVOS bigint);
        INSERT @FixtureIndicators VALUES(202608,1,1),(202608,1,1),(202608,2,0),(202608,3,NULL),(202608,4,-1),(202609,5,1),(202607,6,1),(202608,7,2),(202608,8,0),(202608,8,1),
          (202605,2,1),(202610,3,1),(202606,4,1),(202609,15,1),
          (202608,9,1),(202608,10,1),(202608,11,1),(202608,12,1),(202608,13,1);
        DECLARE @FixtureStores TABLE(CHAVE_LOJA bigint, COD_AG_LOJA bigint, CD_MUNIC varchar(20), NOME_LOJA nvarchar(40), TIPO_POSTO nvarchar(40),
          BE_INAUGURADO bit, DT_ENCERRAMENTO_BACEN date, DATA_RETIRADA_EQPTO date, COD_BLOQUEIO int, DATA_BLOQUEIO varchar(10),
          MUNICIPIO nvarchar(50), UF char(2));
        INSERT @FixtureStores (CHAVE_LOJA,COD_AG_LOJA,CD_MUNIC,NOME_LOJA,TIPO_POSTO) VALUES(1,1,'4101002','Loja 1','Tradicional'),(1,1,'4101002','Loja 1','Tradicional'),
          (2,1,'4101002','Loja 2','Tradicional'),(3,1,'4101002','Loja 3','Ilha'),(4,1,'4101002','Loja 4','Tradicional'),
          (5,1,'4101002','Loja 5','Tradicional'),(6,1,'4101002','Loja 6','Tradicional'),(7,1,NULL,'Loja 7','Ilha'),(8,2,'4101002','Loja 8',' Tradicional '),
          (9,1,'4101200','Rede','Gerenciada'),(10,1,'4101200','Exclusiva','Exclusivo'),(11,1,'4101200','Mesa',N'Mesa de Negócios'),
          (12,1,'4101200','Sem tipo',NULL),(13,1,'4101200','Tipo vazio','');
        INSERT @FixtureStores (CHAVE_LOJA,COD_AG_LOJA,CD_MUNIC,NOME_LOJA,TIPO_POSTO,BE_INAUGURADO,DT_ENCERRAMENTO_BACEN,DATA_RETIRADA_EQPTO,COD_BLOQUEIO,DATA_BLOQUEIO) VALUES
          (14,1,'4101200','Inaugurada',NULL,1,'20260831',NULL,3,'2026-08-10'),
          (15,1,'4101200','Encerrada',NULL,0,'20260831',NULL,NULL,NULL),
          (16,1,'4101200','Retirada',NULL,0,NULL,'20260831',NULL,NULL),
          (17,1,'4101200','Bloqueio',NULL,0,NULL,NULL,131,'2026-08-31'),
          (18,1,'4101200','Futura',NULL,0,'20260901','20260901',3,'2026-09-01'),
          (19,1,'4101200','Outro código',NULL,0,NULL,NULL,99,'2026-08-31'),
          (20,99,'4101200','Sem vínculo',NULL,1,NULL,NULL,NULL,NULL);
        DECLARE @FixtureSupervisors TABLE(CHAVE_SUPERVISAO int, NOME_FUNC nvarchar(40), LON float, LAT float, COD_FUNC int, COD_AG bigint);
        INSERT @FixtureSupervisors VALUES(100,'Gerente A',-49,-25,11,1),(200,'Gerente B',-48,-25,12,2),(300,'Gerente C',NULL,NULL,13,3);
        DECLARE @FixturePreview TABLE(Cod_ag bigint, Nome_ag nvarchar(40), CHAVE_GERENCIA_COMERCIAL int, DESC_GERENCIA_COMERCIAL nvarchar(40),
          CHAVE_GERENCIA_LIDER int, DESC_GERENCIA_LIDER nvarchar(40), NOME_GERENTE_LIDER nvarchar(40),
          CHAVE_GERENCIA_SENIOR int, DESC_GERENCIA_SENIOR nvarchar(40), NOME_GERENTE_SENIOR nvarchar(40));
        INSERT @FixturePreview VALUES (1,'Ag 1',200,'Nova B',71,'L1','Ana',81,'S1','Paulo'),(2,'Ag 2',100,'Nova A',72,'L2','Bia',82,'S2','Pedro');
        DECLARE @FixtureStoreCoords TABLE(CHAVE_LOJA bigint, LONGITUDE float, LATITUDE float);
        INSERT @FixtureStoreCoords SELECT DISTINCT CHAVE_LOJA,-48,-25 FROM @FixtureStores;
        DECLARE @FixtureAgencies TABLE(COD_AG bigint, NOME_AG nvarchar(40), LONGITUDE float, LATITUDE float, UF char(2));
        INSERT @FixtureAgencies VALUES(1,'Agência 1',-48,-25,'PR'),(2,'Agência 2',-48,-25,'PR'),(3,'Agência 3',-48,-25,'PR');
        ${query.replaceAll('MESU..CONS_DISTRIBUICAO_ENTIDADES', '@FixtureStructure')
          .replaceAll('DATAWAREHOUSE..TB_INDICADORES_BE', '@FixtureIndicators')
          .replaceAll('DATALAKE..DL_BRADESCO_EXPRESSO', '@FixtureStores')
          .replaceAll('TESTE..TB_COORD_SUP', '@FixtureSupervisors')
          .replaceAll('TESTE.dbo.TB_COORD_SUP', '@FixtureSupervisors')
          .replaceAll('TESTE.dbo.TB_Hierarquia_2027', '@FixturePreview')
          .replaceAll('TESTE..TB_COORD_BE_IGOR', '@FixtureStoreCoords')
          .replaceAll('TESTE..TB_COORD_AG_IGOR', '@FixtureAgencies')}
      `),
    };
  }
  const fixture = await fetchTerritorySnapshot({ user: admin, period: 202608 }, fixtureRequest());
  assert.equal(fixture.available, true);
  assert.deepEqual(fixture.coverageVotes.filter(row => row.cdMunic === '4101200').map(row => row.historyCount), [4]);
  assert.equal(fixture.coverageVotes.find(row => row.cdMunic === '4101002' && row.chaveSupervisao === 100).activeCount, 1);
  assert.deepEqual(fixture.stores.map((row) => Number(row.chaveLoja)).sort((a, b) => a - b), [1, 7, 8]);
  assert.equal(fixture.structure.length, 3, 'duplicate structure rows do not multiply counts');
  assert.deepEqual(fixture.storePoints.map((point) => Number(point.chaveLoja)).sort((a, b) => a - b), [1, 7, 8]);
  const fixtureData = buildTerritoryData({ ...fixture, period: 202608,
    mesh: new Map([['4101002', { type: 'Feature', properties: {}, geometry: {
      type: 'Polygon', coordinates: [[[-49,-26],[-48,-26],[-48,-25],[-49,-25],[-49,-26]]],
    } }]]) });
  assert.equal(fixtureData.summary.storeCount, 3, 'overview includes only active Tradicional and Ilha stores');
  assert.deepEqual(fixtureData.items.map((item) => item.storeCount), [2, 1, 0], 'cards use the same store universe');
  assert.equal(fixtureData.summary.municipalityCount, 1, 'other store types cannot add municipalities');
  assert.equal(fixtureData.storePoints.features.length, 3, 'map markers use the same store universe');
  assert.equal(fixtureData.items[0].storeRadius.calculatedStoreCount, 2);
  assert.ok(fixtureData.items[0].storeRadius.averageKm > 100);
  assert.equal(fixtureData.items[1].storeRadius.minimumKm, 0);
  assert.equal(fixtureData.items[2].storeRadius.averageKm, null);
  const revised = await fetchTerritorySnapshot({ user: admin, period: 202608, preview2027: true,
    chaveGerenciaArea: [81], chaveCoordenacao: [71] }, fixtureRequest());
  assert.equal(revised.structure.length, 1);
  assert.equal(revised.structure[0].nomeGerenteComercial, 'Gerente B');
  assert.equal(revised.agencyPoints[0].nome, 'Ag 1');
  assert.equal(revised.stores.length, 2);
  assert.ok([...revised.stores, ...revised.storePoints, ...revised.agencyPoints].every(row => row.chaveSupervisao === 200));
  for (const filters of [{ chaveGerenciaArea: [1, 2] }, { chaveCoordenacao: [10, 20] }]) {
    const multiple = await fetchTerritorySnapshot({ user: admin, period: 202608, ...filters }, fixtureRequest());
    assert.deepEqual(multiple.structure.map(row => row.chaveSupervisao), [100, 200, 300]);
    assert.deepEqual(multiple.stores, fixture.stores);
  }
  const intersection = await fetchTerritorySnapshot({ user: admin, period: 202608,
    chaveGerenciaArea: [2], chaveCoordenacao: [10, 20] }, fixtureRequest());
  assert.deepEqual(intersection.structure.map(row => row.chaveSupervisao), [300]);
  const emptyIntersection = await fetchTerritorySnapshot({ user: admin, period: 202608,
    chaveGerenciaArea: [1], chaveCoordenacao: [20] }, fixtureRequest());
  assert.equal(emptyIntersection.structure.length, 0);
  assert.equal(emptyIntersection.storePoints.length, 0);
  for (const preview2027 of [false, true]) {
    const map = await fetchTerritorySnapshot({ user: admin, period: 202608, preview2027,
      mapMarkersAt: new Date('2026-09-16T12:00:00Z') }, fixtureRequest());
    const markers = new Map(map.storePoints.map(row => [Number(row.chaveLoja), row]));
    assert.deepEqual(map.stores.map(row => Number(row.chaveLoja)).sort(), [1, 7, 8], 'cards keep August retail totals');
    assert.equal(markers.get(1).chaveSupervisao, preview2027 ? 200 : 100);
    assert.equal(markers.get(2).hasPortfolioActivity, false, 'M-4 does not qualify');
    assert.equal(markers.get(3).hasPortfolioActivity, false, 'future activity does not qualify');
    assert.ok([4, 5, 6, 7].every(id => markers.get(id).hasPortfolioActivity), 'any month from M0 to M-3 qualifies');
    assert.equal(markers.get(15).dataEncerramentoBacen, '2026-08-31');
    assert.equal(markers.get(15).hasPortfolioActivity, true, 'closed stores retain the indicator for the general mode');
    assert.deepEqual([9, 10, 11].map(id => markers.get(id).tipoPosto), ['Grandes Redes', 'Exclusivo', 'Casas Bahia']);
    assert.ok(!markers.has(20), 'unassigned agencies have no markers');
  }
  const absent = await fetchTerritorySnapshot({ user: admin, period: 202604 }, fixtureRequest());
  assert.equal(absent.available, false);
  assert.deepEqual(absent.stores, []);
  console.log('Repository SQL: positive/zero/null/negative activity, duplicates, future/absent periods OK');
  const period = previousTerritoryPeriod();
  const started = Date.now();
  const data = await getTerritoryData({ user: admin });
  function verifyCoverage(snapshot) {
    const codes = snapshot.areas.features.flatMap(f => f.properties.municipios);
    assert.equal(codes.length, 5570);
    assert.equal(new Set(codes).size, codes.length);
    assert.ok(snapshot.areas.features.every(f => f.properties.labelPoint?.every(Number.isFinite)));
    console.log('Cobertura', snapshot.coverageSummary);
  }
  verifyCoverage(data);
  const independent = await pool.request().input('period', period).query(`
    SELECT COUNT(DISTINCT s.CHAVE_LOJA) AS stores,
      COUNT(DISTINCT CASE WHEN LEN(LTRIM(RTRIM(s.CD_MUNIC))) = 7 THEN s.CD_MUNIC END) AS municipalities
    FROM DATALAKE..DL_BRADESCO_EXPRESSO s
    WHERE s.CHAVE_LOJA IN (SELECT CHAVE_LOJA FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @period AND QTD_ATIVOS > 0)
      AND LTRIM(RTRIM(s.TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
      AND s.COD_AG_LOJA IN (SELECT COD_AG FROM MESU..CONS_DISTRIBUICAO_ENTIDADES WHERE CHAVE_SUPERVISAO > 0);
    SELECT COUNT(DISTINCT COD_AG) AS agencies FROM MESU..CONS_DISTRIBUICAO_ENTIDADES WHERE CHAVE_SUPERVISAO > 0;
    SELECT ent.CHAVE_SUPERVISAO AS managerKey, COUNT(DISTINCT s.CHAVE_LOJA) AS stores
    FROM MESU..CONS_DISTRIBUICAO_ENTIDADES ent
    LEFT JOIN (
      SELECT CHAVE_LOJA, COD_AG_LOJA FROM DATALAKE..DL_BRADESCO_EXPRESSO
      WHERE LTRIM(RTRIM(TIPO_POSTO)) IN (N'Tradicional', N'Ilha')
        AND CHAVE_LOJA IN (SELECT CHAVE_LOJA FROM DATAWAREHOUSE..TB_INDICADORES_BE WHERE PERIODO = @period AND QTD_ATIVOS > 0)
    ) s ON s.COD_AG_LOJA = ent.COD_AG
    WHERE ent.CHAVE_SUPERVISAO > 0
    GROUP BY ent.CHAVE_SUPERVISAO;
  `);
  assert.equal(data.summary.storeCount, independent.recordsets[0][0].stores);
  assert.equal(data.summary.municipalityCount, independent.recordsets[0][0].municipalities);
  assert.equal(data.summary.agencyCount, independent.recordsets[1][0].agencies);
  const countsByManager = new Map(independent.recordsets[2].map((row) => [Number(row.managerKey), row.stores]));
  for (const item of data.items) assert.equal(item.storeCount, countsByManager.get(item.chaveSupervisao), `card ${item.chaveSupervisao}`);
  console.log(JSON.stringify({ role: 'admin', period, ms: Date.now() - started, ...data.summary }));
  const users = [];
  for (const [role, table, column] of [
    ['gerente_area', 'TB_COORD_GA', 'CHAVE_GERENCIA_AREA'],
    ['coordenador', 'TB_COORD_COORDENADOR', 'CHAVE_COORDENACAO'],
    ['supervisor', 'TB_COORD_SUP', 'CHAVE_SUPERVISAO'],
  ]) {
    const result = await pool.request().query(`SELECT TOP (1) a.COD_FUNC AS funcional FROM TESTE..${table} a
      WHERE a.COD_FUNC > 0 AND EXISTS (SELECT 1 FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e WHERE e.${column} = a.${column})`);
    assert.ok(result.recordset[0], `No user available for ${role}`);
    const user = { ...result.recordset[0], role, isAdmin: false };
    const scoped = await getTerritoryData({ user });
    const allowed = await pool.request().input('funcional', Number(user.funcional)).query(`SELECT DISTINCT e.CHAVE_SUPERVISAO AS chave
      FROM MESU..CONS_DISTRIBUICAO_ENTIDADES e WHERE EXISTS (SELECT 1 FROM TESTE..${table} a WHERE a.COD_FUNC = @funcional AND a.${column} = e.${column})`);
    const allowedKeys = new Set(allowed.recordset.map((row) => Number(row.chave)));
    assert.ok(scoped.items.length > 0);
    assert.ok(scoped.items.every((item) => allowedKeys.has(item.chaveSupervisao)));
    assert.ok(scoped.areas.features.every((f) => allowedKeys.has(f.properties.chave_supervisao)));
    for (const feature of scoped.areas.features) {
      assert.deepEqual(feature.properties.municipios, data.areas.features.find(f => f.id === feature.id)?.properties.municipios);
    }
    const outsideGa = data.options.gerencias.find((item) => !scoped.options.gerencias.some((allowed) => allowed.chave === item.chave));
    if (outsideGa) {
      const outside = await getTerritoryData({ user, chaveGerenciaArea: outsideGa.chave });
      assert.equal(outside.items.length, 0);
      assert.equal(outside.areas.features.length, 0);
      const ownGa = scoped.options.gerencias[0].chave;
      const own = await getTerritoryData({ user, chaveGerenciaArea: ownGa });
      const mixed = await getTerritoryData({ user, chaveGerenciaArea: [ownGa, outsideGa.chave] });
      assert.deepEqual(mixed.summary, own.summary, 'multiple regions cannot widen the authenticated access scope');
      assert.deepEqual(mixed.items, own.items);
    }
    users.push(user);
    console.log(JSON.stringify({ role, ...scoped.summary }));
  }
  const app = express();
  app.use('/api/map', requireAuth, mapRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/map`;
  assert.equal((await fetch(`${base}/territorios-atuacao`)).status, 401);
  for (const user of [admin, ...users]) {
    const headers = { cookie: `map_session=${createSession(user)}` };
    const response = await fetch(`${base}/territorios-atuacao`, { headers });
    assert.equal(response.status, user.role === 'supervisor' ? 403 : 200);
    assert.equal((await fetch(`${base}/areas-supervisao`, { headers })).status, 200);
    if (user.role !== 'supervisor') assert.equal((await fetch(`${base}/territorios-atuacao?chaveCoordenacao=abc`, { headers })).status, 400);
  }
  const adminHeaders = { cookie: `map_session=${createSession(admin)}` };
  const previewUrl = `${base}/territorios-atuacao?previa=2027`;
  const preview = await (await fetch(previewUrl, { headers: adminHeaders })).json();
  assert.equal(preview.preview2027, true);
  verifyCoverage(preview);
  assert.ok(preview.items.length && preview.previewSeats.length);
  assert.equal(data.preview2027, undefined);
  const areaKeys = new Set(preview.areas.features.map(f => f.properties.chave_supervisao));
  console.log('Preview 2027', preview.summary, 'seats', preview.previewSeats.length, 'areas', areaKeys.size,
    'stores per manager without geometry', preview.items.filter(item => !areaKeys.has(item.chaveSupervisao)).map(item => item.storeCount));
  const leader = preview.options.coordenacoes[0];
  const selectedPreview = await (await fetch(`${previewUrl}&chaveGerenciaArea=${leader.chaveGerenciaArea}&chaveCoordenacao=${leader.chave}`, { headers: adminHeaders })).json();
  assert.ok(selectedPreview.items.length && selectedPreview.items.length < preview.items.length);
  assert.ok(selectedPreview.previewSeats.every(seat => seat.chaveCoordenacao === leader.chave && seat.chaveGerenciaArea === leader.chaveGerenciaArea));
  for (const user of users) {
    const response = await fetch(previewUrl, { headers: { cookie: `map_session=${createSession(user)}` } });
    if (user.role === 'supervisor') { assert.equal(response.status, 403); continue; }
    const allowed = await getTerritoryData({ user });
    const agencies = new Set(allowed.agencyPoints.features.map(f => f.properties.id));
    const scoped = await response.json();
    assert.ok(scoped.items.length > 0);
    assert.ok(scoped.agencyPoints.features.every(f => agencies.has(f.properties.id)));
  }
  const gaKeys = data.options.gerencias.slice(0, 2).map(item => item.chave);
  assert.equal(gaKeys.length, 2);
  const combined = await fetch(`${base}/territorios-atuacao?chaveGerenciaArea=${gaKeys.join(',')}`, { headers: adminHeaders });
  assert.equal(combined.status, 200);
  const combinedData = await combined.json();
  const expected = await getTerritoryData({ user: admin, chaveGerenciaArea: gaKeys });
  assert.deepEqual(combinedData, expected);
  const repeated = await fetch(`${base}/territorios-atuacao?chaveGerenciaArea=${gaKeys[1]}&chaveGerenciaArea=${gaKeys[0]}`, { headers: adminHeaders });
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), combinedData, 'same multi-selection uses a canonical cached snapshot');
  for (const invalid of ['1,abc', '1,', '0,1', '2147483648']) {
    assert.equal((await fetch(`${base}/territorios-atuacao?chaveGerenciaArea=${invalid}`, { headers: adminHeaders })).status, 400);
  }
  console.log('SQL totals, scoped filters, own-area compatibility, HTTP authorization: OK');
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.close();
}
