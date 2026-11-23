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
after(() => vite.close());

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
