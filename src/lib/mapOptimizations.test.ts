import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type mapboxgl from 'mapbox-gl';
import type { FeatureCollection, Geometry } from 'geojson';

const vite = await createServer({
  configFile: false, appType: 'custom', logLevel: 'silent',
  resolve: { alias: { '@': fileURLToPath(new URL('..', import.meta.url)) } },
  server: { middlewareMode: true },
});
const runtime = await vite.ssrLoadModule('/src/lib/mapboxRuntime.ts') as typeof import('./mapboxRuntime');
const { addMapSource, setMapSourceData } = await vite.ssrLoadModule('/src/lib/mapSourceData.ts') as typeof import('./mapSourceData');
const diagnostics = await vite.ssrLoadModule('/src/lib/mapDiagnostics.ts') as typeof import('./mapDiagnostics');
const { spreadMarkers, hasDistinctMarkerKinds } = await vite.ssrLoadModule('/src/lib/markerSpread.ts') as typeof import('./markerSpread');
const { getPointCoordinates } = await vite.ssrLoadModule('/src/lib/mapCameraFocus.ts') as typeof import('./mapCameraFocus');
after(() => vite.close());

const markers = (kind: string, count = 1, x = 0): FeatureCollection => ({
  type: 'FeatureCollection',
  features: Array.from({ length: count }, (_, id) => ({
    type: 'Feature', properties: { kind, id }, geometry: { type: 'Point', coordinates: [x, 0] },
  })),
});
const project = ([x, y]: [number, number]) => ({ x, y });
const unproject = (point: [number, number]) => point;

test('overview leaves room for every category and preserves route coordinates', () => {
  const kinds = ['agencia', 'loja', 'multiplicador', 'consultor', 'funcionario'];
  const sources = new Map(kinds.map(kind => [kind, markers(kind, kind === 'loja' ? 20 : 1)]));
  const displayed = spreadMarkers(sources, 5, project, unproject);
  const positions = new Set<string>();
  for (const kind of kinds) {
    const { features } = displayed.get(kind)!;
    assert.equal(features.length, kind === 'loja' ? 20 : 1, kind);
    assert.equal(new Set(features.map(f => JSON.stringify(f.geometry))).size, 1);
    assert.deepEqual(getPointCoordinates(features[0]), [0, 0]);
    positions.add(JSON.stringify(features[0].geometry));
  }
  assert.equal(positions.size, kinds.length);
  assert.equal(spreadMarkers(sources, 9, project, unproject), sources);
  assert.deepEqual(sources.get('loja'), markers('loja', 20));
});

test('mixed groups keep one position per type across grid boundaries without dropping any records', () => {
  const sources = new Map([['agencias', markers('agencia', 15, 13)], ['lojas', markers('loja', 100, 15)],
    ['isolated', markers('supervisor', 1, 80)]]);
  const display = spreadMarkers(sources, 6, project, unproject);
  assert.deepEqual(display.get('isolated'), sources.get('isolated'));
  assert.equal(display.get('agencias'), sources.get('agencias'));
  const stores = display.get('lojas')!.features;
  assert.equal(stores.length, 100);
  for (const [id, store] of stores.entries()) {
    assert.equal(store.properties?.id, id);
    assert.deepEqual(store.geometry, stores[0].geometry);
    assert.deepEqual(getPointCoordinates(store), [15, 0]);
    assert.ok(store.geometry.type === 'Point');
    const [x, y] = store.geometry.coordinates;
    const gap = Math.hypot(x - 13, y);
    assert.ok(Math.abs(gap - 12) < 0.01, 'as bordas brancas da loja menor e da agência se tocam');
  }
});

test('same-type markers retain their original positions, even across sources', () => {
  for (const kind of ['loja', 'agencia', 'consultor', 'multiplicador', 'funcionario']) {
    const sources = new Map([['a', markers(kind, 100)], ['b', markers(kind, 20, 2)]]);
    assert.equal(hasDistinctMarkerKinds(sources), false);
    const display = spreadMarkers(sources, 6, project, unproject);
    assert.equal(display.get('a'), sources.get('a'));
    assert.equal(display.get('b'), sources.get('b'));
  }
});

test('nearby stores keep their relative positions when sharing a location with an agency', () => {
  const stores = markers('loja', 2, 1);
  stores.features[1].geometry = { type: 'Point', coordinates: [2, 1] };
  const sources = new Map([['agencias', markers('agencia')], ['lojas', stores]]);
  const display = spreadMarkers(sources, 6, project, unproject);
  const [first, second] = display.get('lojas')!.features;
  assert.deepEqual(first.geometry, { type: 'Point', coordinates: [12, 0] });
  assert.deepEqual(second.geometry, { type: 'Point', coordinates: [13, 1] });
  assert.deepEqual(getPointCoordinates(second), [2, 1]);
});

test('commercial managers remain above agencies while other markers spread around them', () => {
  for (const kind of ['supervisor', 'pessoa']) {
    const manager = markers(kind);
    manager.features[0].properties!.commercial_level = 'gerente_area';
    const sources = new Map([['gerentes', manager], ['agencias', markers('agencia')], ['lojas', markers('loja')]]);
    assert.equal(hasDistinctMarkerKinds(new Map([['gerentes', manager], ['agencias', markers('agencia')]])), false);
    assert.equal(hasDistinctMarkerKinds(sources), true);
    const display = spreadMarkers(sources, 6, project, unproject);
    assert.deepEqual(display.get('gerentes'), manager);
    assert.deepEqual(display.get('agencias'), sources.get('agencias'));
    assert.notDeepEqual(display.get('lojas')!.features[0].geometry, manager.features[0].geometry);
  }
});

test('partial overlap alone does not displace markers', () => {
  const sources = new Map([['agencias', markers('agencia')], ['lojas', markers('loja', 1, 7)]]);
  assert.deepEqual(spreadMarkers(sources, 6, project, unproject), sources);
});

test('only the selected cacheable style is fetched; imports are left to GL JS', async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return new Response(JSON.stringify({ version: 8, sources: {}, layers: [] }));
  };
  try {
    await Promise.all([
      runtime.prefetchMapboxStyle('mapbox://styles/mapbox/dark-v11'),
      runtime.prefetchMapboxStyle('mapbox://styles/mapbox/dark-v11'),
    ]);
    const style = await runtime.resolveMapStyleForInit('mapbox://styles/mapbox/dark-v11');
    assert.equal(typeof style, 'object');
    for (const url of ['mapbox://styles/mapbox/standard', 'mapbox://styles/igralencar/cmoc8sp33003601s58ijjhro4']) {
      await runtime.prefetchMapboxStyle(url);
      assert.equal(await runtime.resolveMapStyleForInit(url), url);
    }
    assert.equal(requests.length, 1);
    assert.match(requests[0], /mapbox\/dark-v11/);
  } finally { globalThis.fetch = original; }
});

function sourceMock(id = 'optimization-test') {
  const writes: unknown[] = [];
  return { writes, source: { id, setData: (data: unknown) => { writes.push(data); } } as unknown as mapboxgl.GeoJSONSource };
}
const polygon: Geometry = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
const collection = (geometry: Geometry = polygon, heatClass = 1): FeatureCollection => ({
  type: 'FeatureCollection', features: [{ type: 'Feature', id: 'city', geometry, properties: { heatClass } }],
});

test('repeated heatmap paints preserve data updates, clearing and style recreation', () => {
  const { source, writes } = sourceMock();
  assert.equal(setMapSourceData(source, collection()), true);
  assert.equal(setMapSourceData(source, collection()), false);
  assert.equal(setMapSourceData(source, collection(polygon, 2)), true, 'changed production must apply');
  assert.equal(setMapSourceData(source, collection({ ...polygon })), true, 'new geometry must apply');
  assert.equal(setMapSourceData(source, { type: 'FeatureCollection', features: [] }), true);
  assert.equal(setMapSourceData(source, { type: 'FeatureCollection', features: [] }), false);
  assert.equal(writes.length, 4);
  const recreated = sourceMock();
  assert.equal(setMapSourceData(recreated.source, collection()), true);
  assert.equal(setMapSourceData(undefined, collection()), false);
});

test('point filters avoid duplicate uploads but preserve coordinate and property changes', () => {
  const { source, writes } = sourceMock('points-test');
  const point = () => collection({ type: 'Point', coordinates: [-45, -20] });
  setMapSourceData(source, point());
  assert.equal(setMapSourceData(source, point()), false);
  assert.equal(setMapSourceData(source, collection({ type: 'Point', coordinates: [-46, -20] })), true);
  const data = point();
  setMapSourceData(source, data);
  data.features[0].properties!.heatClass = 4;
  assert.equal(setMapSourceData(source, data), true, 'mutable property changes are detected');
  assert.equal(writes.length, 4);
});

test('failed source updates do not poison the deduplication cache', () => {
  let attempts = 0;
  const source = { id: 'failing-test', setData: () => { if (++attempts === 1) throw new Error('style swapping'); } } as unknown as mapboxgl.GeoJSONSource;
  assert.throws(() => setMapSourceData(source, collection()), /style swapping/);
  assert.equal(setMapSourceData(source, collection()), true);
  assert.equal(attempts, 2);
});

test('initial GeoJSON data is registered without a second setData', () => {
  const { source, writes } = sourceMock('initial-test');
  const map = { addSource() {}, getSource: () => source } as unknown as mapboxgl.Map;
  addMapSource(map, 'initial-test', { type: 'geojson', data: collection() });
  assert.equal(setMapSourceData(source, collection()), false);
  assert.equal(writes.length, 0);
});

test('diagnostics retain timings and failure frequency without URLs containing tokens', () => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const map = {
    on: (name: string, fn: (...args: unknown[]) => void) => handlers.set(name, fn),
    once: (name: string, fn: (...args: unknown[]) => void) => handlers.set(name, fn),
    off: (name: string) => handlers.delete(name),
  } as unknown as mapboxgl.Map;
  diagnostics.attachMapDiagnostics(map, 'https://example.test/style?access_token=secret');
  handlers.get('load')!();
  handlers.get('idle')!();
  diagnostics.markMapVisible(map);
  const event = { sourceId: 'composite', error: new Error('Failed to fetch https://api.mapbox.com/v4/tile?access_token=secret&sku=private') };
  handlers.get('error')!(event);
  handlers.get('error')!(event);
  const snapshot = diagnostics.getMapDiagnostics();
  const session = snapshot.sessions.at(-1);
  assert.ok(session.loadMs >= 0 && session.idleMs >= 0 && session.visibleMs >= 0);
  assert.equal(session.failures, 2);
  assert.equal(snapshot.errors.at(-1).count, 2);
  assert.equal(snapshot.errors.at(-1).sourceId, 'composite');
  assert.doesNotMatch(JSON.stringify(snapshot), /secret|private|access_token=/);
  for (let index = 0; index < 60; index++) handlers.get('error')!({ error: new Error(`error ${index}`) });
  assert.equal(diagnostics.getMapDiagnostics().errors.length, 50);
  handlers.get('remove')!();
  assert.equal(handlers.size, 0);
  assert.equal(diagnostics.getMapDiagnostics().sessions.at(-1).removed, true);
});
