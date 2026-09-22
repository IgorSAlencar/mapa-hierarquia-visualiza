import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type mapboxgl from 'mapbox-gl';

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  logLevel: 'silent',
  resolve: { alias: { '@': fileURLToPath(new URL('..', import.meta.url)) } },
  server: { middlewareMode: true },
});
const { runWhenMapStyleReady } = await vite.ssrLoadModule('/src/lib/mapboxRuntime.ts') as typeof import('./mapboxRuntime.ts');
after(() => vite.close());

function createMapMock() {
  const handlers = new Map<string, Set<() => void>>();
  const sources = new Set<string>();
  const layers = new Set<string>();
  let loaded = false;
  const map = {
    isStyleLoaded: () => loaded,
    getSource: (id: string) => sources.has(id) ? {} : undefined,
    getLayer: (id: string) => layers.has(id) ? {} : undefined,
    on(event: string, fn: () => void) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(fn);
    },
    off(event: string, fn: () => void) { handlers.get(event)?.delete(fn); },
    once(event: string, fn: () => void) {
      const once = () => { map.off(event, once); fn(); };
      map.on(event, once);
    },
  };
  return {
    map: map as unknown as mapboxgl.Map,
    sources,
    layers,
    setLoaded: (value: boolean) => { loaded = value; },
    fire: (event: string) => { for (const fn of [...(handlers.get(event) ?? [])]) fn(); },
    listeners: () => [...handlers.values()].reduce((count, set) => count + set.size, 0),
  };
}

test('does not lose an update when an earlier idle handler starts a source update', () => {
  const mock = createMapMock();
  let calls = 0;
  runWhenMapStyleReady(mock.map, () => mock.setLoaded(false));
  runWhenMapStyleReady(mock.map, () => { calls += 1; });
  mock.setLoaded(true);
  mock.fire('idle');
  assert.equal(calls, 0);
  mock.setLoaded(true);
  mock.fire('idle');
  assert.equal(calls, 1);
  assert.equal(mock.listeners(), 0);
});

test('select, deselect and select another region update existing layers during zoom', () => {
  const mock = createMapMock();
  mock.sources.add('points');
  mock.layers.add('markers');
  let visibleRegion: string | null = null;
  const requirements = { sources: ['points'], layers: ['markers'] };
  for (const region of ['A', null, 'B', null, 'A']) {
    runWhenMapStyleReady(mock.map, () => { visibleRegion = region; }, requirements);
    assert.equal(visibleRegion, region, 'updates must not depend on idle or tile downloads');
  }
  assert.equal(mock.listeners(), 0);
});

test('only the latest selection applies when sources are recreated', () => {
  const mock = createMapMock();
  const applied: string[] = [];
  const requirements = { sources: ['points'], layers: ['markers'] };
  const cancelA = runWhenMapStyleReady(mock.map, () => { applied.push('A'); }, requirements);
  cancelA();
  runWhenMapStyleReady(mock.map, () => { applied.push('B'); }, requirements);
  mock.sources.add('points');
  mock.fire('styledata');
  assert.deepEqual(applied, []);
  mock.layers.add('markers');
  mock.fire('styledata');
  assert.deepEqual(applied, ['B']);
  assert.equal(mock.listeners(), 0);
});

test('synchronous style events from setData do not reenter the same update', () => {
  const mock = createMapMock();
  mock.setLoaded(true);
  let calls = 0;
  runWhenMapStyleReady(mock.map, () => {
    calls += 1;
    mock.fire('styledata');
  });
  assert.equal(calls, 1);
  assert.equal(mock.listeners(), 0);
});
