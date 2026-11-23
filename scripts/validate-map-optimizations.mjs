// WebGL real e geometrias do IBGE; sem dependência da API/basemap remotos.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const runtime = process.argv[2] ? path.resolve(process.argv[2]) : null;
const require = createRequire(runtime ?? import.meta.url);
const { chromium } = runtime ? await import(pathToFileURL(runtime).href) : await import('playwright');
const { PNG } = require('pngjs');
const directory = path.resolve('.map-optimizations.local');
await mkdir(directory, { recursive: true });
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.ts');
let server; let browser;
try {
  await writeFile(html, '<html><head><style>html,body,#map{margin:0;width:100%;height:100%}</style></head><body><div id="map"></div><script type="module" src="./app.ts"></script></body></html>');
  await writeFile(app, `
    import mapboxgl from 'mapbox-gl'; import 'mapbox-gl/dist/mapbox-gl.css';
    import {MAPBOX_CONFIG} from '../src/lib/mapbox-config';
    import {BRAZIL_CUTOUT_SOURCE_OPTIONS} from '../src/lib/mapGeometry';
    import {buildOutsideBrazilMaskFeature} from '../src/lib/brazilOutsideMask';
    import {addMapSource,setMapSourceData} from '../src/lib/mapSourceData';
    import {attachMapDiagnostics,markMapVisible} from '../src/lib/mapDiagnostics';
    mapboxgl.accessToken = MAPBOX_CONFIG.accessToken;
    window.pixelTolerance = BRAZIL_CUTOUT_SOURCE_OPTIONS.tolerance;
    const boundary = (await (await fetch('/geo/brasil-limite-ibge.geojson')).json()).features[0];
    const fallback = (await (await fetch('/geo/brasil-limite-ibge-fallback.geojson')).json()).features[0];
    const idle = m => new Promise(resolve => {m.once('idle',resolve); m.triggerRepaint();});
    window.runCase = async (tolerance, sourceKind) => {
      window.testMap?.remove();
      const m = new mapboxgl.Map({container:'map',center:[-54,-14],zoom:3.85,fadeDuration:0,attributionControl:false,renderWorldCopies:false,projection:'mercator',style:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#409eb5'}}]}});
      window.testMap = m; attachMapDiagnostics(m,'local-test');
      await new Promise(resolve=>m.once('load',resolve));
      if (sourceKind === 'boundary') {
        addMapSource(m,'boundary',{type:'geojson',data:boundary,tolerance});
        m.addLayer({id:'land',type:'fill',source:'boundary',paint:{'fill-color':'#c9dfbe','fill-antialias':false}});
        m.addLayer({id:'outline',type:'line',source:'boundary',paint:{'line-color':'#334155','line-width':1}});
      } else {
        addMapSource(m,'mask',{type:'geojson',data:buildOutsideBrazilMaskFeature(boundary),tolerance});
        addMapSource(m,'fallback',{type:'geojson',data:buildOutsideBrazilMaskFeature(fallback),maxzoom:0,tolerance:0,buffer:0});
        m.addLayer({id:'fallback-fill',type:'fill',source:'fallback',paint:{'fill-color':'#e5e7eb','fill-antialias':false}});
        m.addLayer({id:'clip',type:'clip',source:'mask',layout:{'clip-layer-types':['symbol','model']}});
        m.addLayer({id:'mask-fill',type:'fill',source:'mask',paint:{'fill-color':'#e5e7eb','fill-antialias':false}});
      }
      await idle(m); markMapVisible(m);
      return window.__MAP_DIAGNOSTICS__.snapshot();
    };
    window.changeCamera = async camera => { const m=window.testMap; m.jumpTo(camera); await idle(m); };
    window.verifyUpdates = async () => {
      const m=window.testMap;
      const fc = color => ({type:'FeatureCollection',features:[{type:'Feature',id:'city',geometry:boundary.geometry,properties:{color}}]});
      addMapSource(m,'heat',{type:'geojson',data:fc('#f00')});
      m.addLayer({id:'heat-fill',type:'fill',source:'heat',paint:{'fill-color':['get','color']}});
      const source=m.getSource('heat');
      for(let i=0;i<10;i++) setMapSourceData(source,fc('#f00'));
      setMapSourceData(source,fc('#0f0'));
      await idle(m);
      const hit=m.queryRenderedFeatures(m.project([-54,-14]),{layers:['heat-fill']})[0];
      if(hit?.properties.color!=='#0f0') throw Error('heat property update was lost');
      setMapSourceData(source,{type:'FeatureCollection',features:[]});
      await idle(m);
      if(m.queryRenderedFeatures({layers:['heat-fill']}).length) throw Error('clear was lost');
      return window.__MAP_DIAGNOSTICS__.snapshot();
    };
    window.ready = true;
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  const warnings = [];
  let currentCase = '';
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('Max vertices per segment')) warnings.push({ case: currentCase, message: message.text() });
  });
  await page.route('https://**', (route) => route.abort());
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.map-optimizations.local/index.html`);
  await page.waitForFunction(() => window.ready);
  const differences = [];
  for (const source of ['boundary', 'mask']) {
    const beforeImages = [];
    for (const mode of ['before', 'after']) {
      currentCase = `${source}-${mode}`;
      await page.evaluate(({ mode, source }) => window.runCase(mode === 'before' ? 0 : window.pixelTolerance, source), { mode, source });
      const cameras = [
        { name: 'national', center: [-54, -14], zoom: 3.85 },
        { name: 'santos', center: [-46.33, -23.96], zoom: 8 },
        { name: 'amazon', center: [-50, -1], zoom: 6.5 },
      ];
      for (let i = 0; i < cameras.length; i++) {
        const { name, ...camera } = cameras[i];
        await page.evaluate((camera) => window.changeCamera(camera), camera);
        const png = PNG.sync.read(await page.screenshot({ path: path.join(directory, `${currentCase}-${name}.png`) }));
        if (mode === 'before') beforeImages.push(png);
        else {
          const before = beforeImages[i];
          let changed = 0;
          for (let p = 0; p < png.data.length; p += 4) {
            if ([0, 1, 2].some((c) => Math.abs(png.data[p + c] - before.data[p + c]) > 10)) changed++;
          }
          const ratio = changed / (png.width * png.height);
          differences.push({ source, camera: name, changedPixelPercent: +(100 * ratio).toFixed(3) });
          assert.ok(ratio < 0.02, `${currentCase}-${name}: visual difference exceeded 2% (${ratio})`);
        }
      }
    }
  }
  await page.evaluate(() => window.changeCamera({ center: [-54, -14], zoom: 3.85 }));
  const snapshot = await page.evaluate(() => window.verifyUpdates());
  assert.equal(snapshot.sources.heat.skippedUpdates, 10);
  assert.equal(snapshot.sources.heat.updates, 3);
  assert.ok(snapshot.sessions.at(-1).visibleMs >= 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings.filter((item) => item.case.endsWith('-after')), []);
  await writeFile(path.join(directory, 'report.json'), JSON.stringify({ differences, warnings, snapshot }, null, 2));
  console.log(JSON.stringify({ differences, warnings, updates: snapshot.sources.heat, result: 'WebGL OK; isolated local sources, cameras, heat update and clearing verified' }, null, 2));
} finally {
  await browser?.close();
  await server?.close();
  await Promise.allSettled([unlink(html), unlink(app)]);
}
