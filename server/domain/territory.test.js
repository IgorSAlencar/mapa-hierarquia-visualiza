import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTerritoryData, canCompareTerritories, normalizeMunicipalityCode, partnerAreas, previousTerritoryPeriod, territoryCoverageLayers, territoryFilterKeys } from './territory.js';
import { assignTerritoryColors, TERRITORY_PALETTE, territoryColorDistance } from '../../shared/territoryColors.js';

const square = (x) => ({ type: 'Feature', properties: { codarea: '' }, geometry: {
  type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]],
} });
const mesh = new Map([['4101002', square(0)], ['4101200', square(1)], ['4101507', square(4)]]);
const row = (manager, agency) => ({ chaveSupervisao: manager, nomeSupervisao: `GC ${manager}`, codAg: agency,
  chaveGerenciaArea: 1, nomeGerenciaArea: 'Gestão', chaveCoordenacao: 10, nomeCoordenacao: 'GC III' });
const store = (manager, key, code) => ({ chaveSupervisao: manager, chaveLoja: key, cdMunic: code });

test('partner areas dissolve adjacent municipalities, preserve islands and skip missing links', () => {
  const areas = partnerAreas([
    { codMult: 17, cdMunic: '4101002' }, { codMult: 17, cdMunic: '4.101002e6' },
    { codMult: 17, cdMunic: 4101200 }, { codMult: 17, cdMunic: '4101507' },
    { codMult: 24, cdMunic: '4101200' }, { codMult: 24, cdMunic: null },
    { codMult: null, cdMunic: '4101002' }, { codMult: 31, cdMunic: '3509502' },
  ], mesh);
  assert.deepEqual(Object.keys(areas), ['17', '24']);
  assert.equal(areas[17].geometry.type, 'MultiPolygon');
  assert.equal(areas[17].geometry.coordinates.length, 2);
  assert.deepEqual(areas[17].geometry.coordinates[0][0], [[0,0],[2,0],[2,1],[0,1],[0,0]]);
  assert.deepEqual(areas[24].geometry.coordinates, [square(1).geometry.coordinates]);
});

test('territory filters accept one or multiple keys, deduplicate and normalize cache ordering', () => {
  assert.deepEqual(territoryFilterKeys(null), []);
  assert.deepEqual(territoryFilterKeys([]), []);
  assert.deepEqual(territoryFilterKeys(3), [3]);
  assert.deepEqual(territoryFilterKeys('3'), [3]);
  assert.deepEqual(territoryFilterKeys('3, 1,3'), [1, 3]);
  assert.deepEqual(territoryFilterKeys(['3', '1,2']), [1, 2, 3]);
});

test('territory filters reject invalid lists instead of silently widening their scope', () => {
  for (const value of ['', '1,', ',2', '1,abc', '0', '-1', '1.2', '1e2', '2147483648', {}, [[1]], ['1', null], Array(201).fill(1)]) {
    assert.throws(() => territoryFilterKeys(value), /Filtro de estrutura inválido/);
  }
});

test('previous month follows São Paulo calendar, including year rollover and UTC boundary', () => {
  assert.equal(previousTerritoryPeriod(new Date('2026-09-05T12:00:00Z')), 202608);
  assert.equal(previousTerritoryPeriod(new Date('2026-01-15T12:00:00Z')), 202512);
  assert.equal(previousTerritoryPeriod(new Date('2026-09-01T02:59:59Z')), 202607);
  assert.equal(previousTerritoryPeriod(new Date('2026-09-01T03:00:00Z')), 202608);
});

test('municipality codes accept numeric SQL formats without rounding or inventing codes', () => {
  for (const value of ['4101002', 4101002, '4101002.0', '4.101002e6', ' 4101002 ']) assert.equal(normalizeMunicipalityCode(value), '4101002');
  for (const value of [null, '', 0, 'NaN', 'foo', '4101002.8', '9912345', '0x3e938a', '41010020']) assert.equal(normalizeMunicipalityCode(value), null);
});

test('distinct summaries, agencies without active stores, zero-store managers and shared municipalities', () => {
  const data = buildTerritoryData({ period: 202608, available: true, mesh,
    structure: [row(100, 1), row(100, 1), row(100, 2), row(200, 3), row(300, 4)],
    stores: [store(100, 1, '4101002'), store(100, 1, '4101002'), store(100, 2, '4101200'), store(200, 3, '4101002')],
  });
  assert.deepEqual(data.summary, { managerCount: 3, municipalityCount: 2, storeCount: 3, agencyCount: 4, unmappedStoreCount: 0 });
  assert.equal(data.items[0].agencyCount, 2);
  assert.equal(data.items[0].chaveGerenciaArea, 1);
  assert.equal(data.items[0].chaveCoordenacao, 10);
  assert.equal(data.items[0].storeCount, 2);
  assert.equal(data.items[2].storeCount, 0);
  assert.equal(data.areas.features.length, 1, 'a shared city has only one fill');
  assert.equal(data.sharedMunicipalities.features[0].properties.leaderKey, 100);
  assert.equal(data.areas.features[0].geometry.coordinates.length, 2, 'adjacent municipalities dissolve and the island remains');
  assert.deepEqual(data.areas.features[0].geometry.coordinates[0][0], [[0,0],[2,0],[2,1],[0,1],[0,0]]);
  assert.deepEqual(data.sharedMunicipalities.features[0].properties.managerKeys, [100, 200]);
});

test('manager names and mapped points follow the counted territory rows', () => {
  const data = buildTerritoryData({ period: 202608, available: true, mesh,
    structure: [{ ...row(100, 1), nomeGerenteComercial: 'Maria Silva' }],
    stores: [store(100, 7, '4101002')],
    storePoints: [
      { chaveSupervisao: 100, chaveLoja: 7, nome: 'Loja 7', lng: -48, lat: -25 },
      { chaveSupervisao: 100, chaveLoja: 7, nome: 'Loja 7', lng: -48, lat: -25 },
      { chaveSupervisao: 200, chaveLoja: 8, nome: 'Outra', lng: -48, lat: -25 },
    ],
    agencyPoints: [{ chaveSupervisao: 100, codAg: 1, nome: 'Agência 1', lng: -48, lat: -25 }],
  });
  assert.equal(data.items[0].gerenteComercial, 'Maria Silva');
  assert.equal(data.storePoints.features.length, 1);
  assert.equal(data.agencyPoints.features.length, 1);
  assert.deepEqual(data.storePoints.features[0].geometry.coordinates, [-48, -25]);
});

test('seat-to-active-store radius uses straight-line distances, zero distances and distinct valid stores', () => {
  const data = buildTerritoryData({ period: 202608, available: true, mesh,
    structure: [{ ...row(100, 1), seatLng: -51, seatLat: 0 }, { ...row(100, 2), seatLng: -51, seatLat: 0 }],
    stores: [1, 2, 3, 4].map((id) => store(100, id, '4101002')),
    storePoints: [
      { chaveSupervisao: 100, chaveLoja: 1, lng: -51, lat: 0 },
      { chaveSupervisao: 100, chaveLoja: 2, lng: -50, lat: 0 },
      { chaveSupervisao: 100, chaveLoja: 2, lng: -50, lat: 0 },
      { chaveSupervisao: 100, chaveLoja: 3, lng: null, lat: 0 },
      { chaveSupervisao: 100, chaveLoja: 4, lng: 181, lat: 0 },
      { chaveSupervisao: 100, chaveLoja: 99, lng: -49, lat: 0 },
      { chaveSupervisao: 200, chaveLoja: 5, lng: -48, lat: 0 },
    ],
  });
  const radius = data.items[0].storeRadius;
  assert.equal(radius.calculatedStoreCount, 2);
  assert.equal(radius.minimumKm, 0);
  assert.ok(Math.abs(radius.maximumKm - 111.195) < 0.001);
  assert.ok(Math.abs(radius.averageKm - 55.5975) < 0.001);
});

test('radius follows filtered agencies, rejects impossible or conflicting locations and flags distant mismatches without trimming', () => {
  const point = (id, lng, lat, codAg = 1) => ({ chaveSupervisao: 100, chaveLoja: id, codAg, lng, lat });
  const points = [point(1, -48, -25, '0001'), point(2, 0, 0), point(3, -25, -48), point(4, -70, -5),
    point(4, -48, -25), point(5, -66, -4, 2), point(6, -71, -4, 3), point(7, -72, -4)];
  const local = square(-48);
  local.geometry.coordinates[0].forEach(position => { position[1] -= 25; });
  const localMesh = new Map([['4101002', local]]);
  const snapshot = (agencies, storePoints) => buildTerritoryData({ period: 202608, available: true, mesh: localMesh,
    structure: agencies.map(id => ({ ...row(100, id), seatLng: -48, seatLat: -25 })),
    stores: [1, 2, 3, 4, 5, 6].map(id => ({ ...store(100, id, '4101002'), codAg: id === 5 ? 2 : 1 })),
    storePoints }).items[0].storeRadius;
  const radius = snapshot([1, 2], points);
  assert.equal(radius.calculatedStoreCount, 2);
  assert.equal(radius.maximumStoreId, '5');
  assert.equal(radius.checkMunicipality, true);
  assert.ok(radius.maximumKm > 2000);
  assert.deepEqual(snapshot([1, 2], [...points].reverse()), radius);
  const filtered = snapshot([1], points);
  assert.equal(filtered.calculatedStoreCount, 1);
  assert.equal(filtered.maximumKm, 0);
  assert.equal(filtered.checkMunicipality, false);
});

test('missing or conflicting seats, absent periods and stores without coordinates have no invented radius', () => {
  const emptyRadius = { averageKm: null, maximumKm: null, minimumKm: null, calculatedStoreCount: 0 };
  for (const structure of [
    [row(100, 1)],
    [{ ...row(100, 1), seatLng: 0, seatLat: 0 }],
    [{ ...row(100, 1), seatLng: '', seatLat: '' }],
    [{ ...row(100, 1), seatLng: -48, seatLat: -25 }, { ...row(100, 2), seatLng: -49, seatLat: -25 }],
  ]) {
    const data = buildTerritoryData({ period: 202608, available: true, mesh, structure,
      stores: [store(100, 1, '4101002')], storePoints: [{ chaveSupervisao: 100, chaveLoja: 1, lng: -48, lat: -25 }] });
    assert.deepEqual(data.items[0].storeRadius, { ...emptyRadius, invalidSeat: true });
  }
  for (const available of [true, false]) {
    const data = buildTerritoryData({ period: 202608, available, mesh,
      structure: [{ ...row(100, 1), seatLng: -48, seatLat: -25 }], stores: [store(100, 1, '4101002')] });
    assert.deepEqual(data.items[0].storeRadius, emptyRadius);
  }
});

test('disconnected polygons and holes survive the union', () => {
  const holed = { ...square(10), geometry: { type: 'Polygon', coordinates: [
    [[10, 0], [13, 0], [13, 3], [10, 3], [10, 0]],
    [[11, 1], [11, 2], [12, 2], [12, 1], [11, 1]],
  ] } };
  const data = buildTerritoryData({ period: 202608, available: true,
    mesh: new Map([...mesh, ['4101804', holed]]), structure: [row(100, 1)],
    stores: [store(100, 1, '4101002'), store(100, 2, '4101507'), store(100, 3, '4101804')],
  });
  assert.equal(data.areas.features[0].geometry.coordinates.length, 3);
  assert.ok(data.areas.features[0].geometry.coordinates.some((polygon) => polygon.length === 2));
});

test('invalid and missing geometry keep stores in totals with explicit diagnostics', () => {
  const data = buildTerritoryData({ period: 202608, available: true, mesh, structure: [row(100, 1)],
    stores: [store(100, 1, null), store(100, 2, '4101804'), store(100, 3, '4101002')],
  });
  assert.equal(data.summary.storeCount, 3);
  assert.equal(data.summary.municipalityCount, 2);
  assert.equal(data.summary.unmappedStoreCount, 2);
  assert.deepEqual(data.missingGeometryCodes, ['4101804']);
  assert.equal(data.items[0].unmappedStoreCount, 2);
});

test('missing period never borrows other data or builds old contours', () => {
  const data = buildTerritoryData({ period: 202608, available: false, mesh, structure: [row(100, 1)], stores: [store(100, 1, '4101002')] });
  assert.equal(data.available, false);
  assert.equal(data.summary.storeCount, 0);
  assert.equal(data.summary.agencyCount, 1);
  assert.deepEqual(data.areas.features, []);
});

test('only admin and superior roles can compare', () => {
  assert.equal(canCompareTerritories(null), false);
  assert.equal(canCompareTerritories({ role: 'supervisor', isAdmin: false }), false);
  for (const role of ['gerente_area', 'coordenador']) assert.equal(canCompareTerritories({ role }), true);
  assert.equal(canCompareTerritories({ isAdmin: true }), true);
});

test('territory colors distinguish managers and stay consistent between map, list and filters', () => {
  // These keys all received the same color in the former five-red palette.
  const keys = [100, 200, 300, 400, 500];
  const structure = keys.map((key, index) => row(key, index + 1));
  const cities = new Map(keys.map((key, index) => [String(4100000 + key), square(index)]));
  const stores = keys.map((key) => store(key, key, String(4100000 + key)));
  const build = (rows) => buildTerritoryData({ period: 202608, available: true,
    structure: rows, optionsStructure: structure, stores, mesh: cities });
  const data = build(structure);
  assert.equal(new Set(data.items.map((item) => item.color)).size, keys.length);
  for (const item of data.items) {
    assert.match(item.color, /^#[0-9A-F]{6}$/);
    assert.equal(data.areas.features.find((feature) => feature.id === item.chaveSupervisao).properties.compare_color, item.color);
    assert.equal(build(structure.filter((entry) => entry.chaveSupervisao === item.chaveSupervisao)).items[0].color, item.color);
  }
  assert.deepEqual(build([...structure].reverse()).items, data.items);
});

test('palette avoids former modulo collisions and assigns unique colors before any reuse', () => {
  const entries = Array.from({ length: 20 }, (_, index) => ({ key: 100 + index * 13 }));
  const colors = assignTerritoryColors(entries);
  assert.equal(new Set(colors.values()).size, entries.length);
  const first = [...assignTerritoryColors(entries.slice(0, 6)).values()];
  for (let i = 0; i < first.length; i++) for (let j = i + 1; j < first.length; j++) {
    assert.ok(territoryColorDistance(first[i], first[j]) > .15, `distinguishable small-scope palette: ${first[i]} / ${first[j]}`);
  }
  assert.deepEqual(assignTerritoryColors([...entries].reverse()), colors);
});

for (const count of [20, 80]) test(`${count} territories separate nearby seat colors and keep the same colors across filters`, () => {
  const structure = Array.from({ length: count }, (_, index) => ({ ...row(100 + index * 13, index + 1),
    seatLng: -48 + index % 10 * .1, seatLat: -23 + Math.floor(index / 10) * .1 }));
  const build = rows => buildTerritoryData({ period: 202608, available: true, mesh, structure: rows,
    optionsStructure: structure, stores: [] });
  const data = build(structure), byKey = new Map(data.items.map(item => [item.chaveSupervisao, item.color]));
  assert.equal(new Set(byKey.values()).size, Math.min(count, TERRITORY_PALETTE.length));
  for (const entry of structure) {
    const nearest = structure.filter(other => other !== entry).sort((a, b) =>
      Math.hypot(a.seatLng - entry.seatLng, a.seatLat - entry.seatLat) - Math.hypot(b.seatLng - entry.seatLng, b.seatLat - entry.seatLat)).slice(0, 4);
    for (const other of nearest) assert.ok(territoryColorDistance(byKey.get(entry.chaveSupervisao), byKey.get(other.chaveSupervisao)) > .10);
  }
  const filtered = build(structure.filter((_, index) => index % 3 === 0));
  for (const item of filtered.items) assert.equal(item.color, byKey.get(item.chaveSupervisao));
  assert.deepEqual(build([...structure].reverse()).items, data.items);
  assert.deepEqual(assignTerritoryColors([]), new Map());
  assert.equal(assignTerritoryColors([{ key: 0 }, { key: NaN }]).size, 0);
});

test('malformed geometries fail visibly instead of using a historical territory', () => {
  assert.throws(() => buildTerritoryData({ period: 202608, available: true,
    mesh: new Map([['4101002', { geometry: { type: 'Point', coordinates: [0, 0] } }]]),
    structure: [row(100, 1)], stores: [store(100, 1, '4101002')],
  }), /Geometria municipal inválida/);
});

test('active majority precedes history, historical ties use the lower key and filters never reassign land', () => {
  const structure = [row(10, 1), row(2, 2)];
  const vote = (cdMunic, chaveSupervisao, activeCount, historyCount) =>
    ({ cdMunic, chaveSupervisao, codAg: chaveSupervisao === 10 ? 1 : 2, activeCount, historyCount });
  const coverageVotes = [vote('4101002', 2, 1, 50), vote('4101002', 10, 2, 0),
    vote('4101200', 10, 0, 4), vote('4101200', 2, 0, 4)];
  const stores = [store(10, 1, '4101002'), store(10, 2, '4101002'), store(2, 3, '4101002')];
  const coverageMethods = new Map();
  const input = { period: 202611, available: true, stores, structure, mesh, coverageVotes, coverageMethods };
  const data = buildTerritoryData(input);
  assert.deepEqual(data.coverageSummary, { active: 1, history: 1, boundary: 0, island: 1 });
  assert.equal(data.summary.municipalityCount, 1);
  assert.equal(data.summary.storeCount, 3);
  assert.deepEqual(data.areas.features.map(f => f.properties.municipios), [['4101200', '4101507'], ['4101002']]);
  assert.deepEqual(data.sharedMunicipalities.features.map(f => f.properties.leaderKey), [10]);
  const layers = keys => territoryCoverageLayers(coverageMethods, keys, mesh).features.map(f => f.properties);
  assert.deepEqual(layers([10, 2, 2]), [
    { method: 'active', count: 1, islands: 0 }, { method: 'history', count: 1, islands: 0 }, { method: 'neighbor', count: 1, islands: 1 },
  ]);
  assert.deepEqual(layers([2]).map(p => p.method), ['history', 'neighbor']);
  const scoped = new Map();
  const filtered = buildTerritoryData({ ...input, coverageMethods: scoped, structure: [structure[1]], coverageVotes: [...coverageVotes].reverse() });
  assert.deepEqual(territoryCoverageLayers(scoped, [10], mesh).features, []);
  assert.deepEqual(filtered.areas.features[0].properties.municipios, ['4101200', '4101507']);
  assert.deepEqual(filtered.sharedMunicipalities.features, []);
  assert.deepEqual(buildTerritoryData({ ...input, available: false }).areas.features, []);
});

test('unassigned cities follow the longest land boundary in waves, independent of mesh order', () => {
  const tall = square(1);
  tall.geometry.coordinates[0] = [[1,0],[2,0],[2,2],[1,2],[1,1],[1,0]];
  const right = square(2);
  right.geometry.coordinates[0] = [[2,0],[3,0],[3,2],[2,2],[2,0]];
  const top = square(1);
  top.geometry.coordinates[0].forEach(p => { p[1] += 2; });
  const cities = [['4101002', square(0)], ['4101200', tall], ['4101507', right], ['4101804', top]];
  for (const entries of [cities, [...cities].reverse()]) {
    const result = buildTerritoryData({ period: 202611, available: true, mesh: new Map(entries),
      structure: [row(1, 1), row(2, 2)], stores: [store(1, 1, '4101002'), store(2, 2, '4101507')] });
    assert.equal(result.coverageSummary.boundary, 2);
    assert.deepEqual(result.areas.features[1].properties.municipios, ['4101200', '4101507', '4101804']);
    assert.equal(result.areas.features[1].geometry.coordinates.length, 1);
  }
});

test('detached rings are recovered, while a label stays inside the largest part and out of the hole', () => {
  const geometry = { type: 'Polygon', coordinates: [
    [[0,0],[4,0],[4,4],[0,4],[0,0]], [[1,1],[3,1],[3,3],[1,3],[1,1]], square(8).geometry.coordinates[0],
  ] };
  const data = buildTerritoryData({ period: 202611, available: true, mesh: new Map([['4101002', { geometry }]]),
    structure: [row(1, 1)], stores: [store(1, 1, '4101002')] });
  const [feature] = data.areas.features;
  assert.deepEqual(feature.geometry.coordinates.map(p => p.length), [2, 1]);
  const [x, y] = feature.properties.labelPoint;
  assert.ok(x > 0 && x < 4 && y > 0 && y < 4 && (x < 1 || y < 1 || x > 3 || y > 3));
});

test('partner coverage fills only completely enclosed unclaimed municipalities', () => {
  const cities = new Map();
  const links = [];
  for (let i = 0; i < 9; i++) {
    const cdMunic = String(4100000 + i), feature = square(i % 3);
    feature.geometry.coordinates[0].forEach(p => { p[1] += Math.floor(i / 3); });
    cities.set(cdMunic, feature);
    if (i !== 4) links.push({ cdMunic, codMult: 1 });
  }
  assert.equal(partnerAreas(links, cities)[1].geometry.coordinates[0].length, 1);
  assert.equal(partnerAreas([...links, { cdMunic: '4100004', codMult: 2 }], cities)[1].geometry.coordinates[0].length, 2);
});
