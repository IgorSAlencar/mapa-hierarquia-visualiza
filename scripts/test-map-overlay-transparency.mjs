// Real App + WebGL canvas. Compare transparent overlay corners with the map
// underneath after camera changes, hover, opening menus and sidebar changes.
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
const directory = path.resolve('.map-overlay-transparency.local');
await mkdir(directory, { recursive: true });
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.tsx');
let server; let browser; let page;
try {
  await writeFile(html, '<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../src/App'; import '../src/index.css';
    const OriginalMap = mapboxgl.Map;
    window.overlayTestStyle = {version:8,glyphs:'https://example.test/fonts/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#409eb5'}}]};
    mapboxgl.Map = class extends OriginalMap {
      constructor(options) {
        super({...options,localFontFamily:'Arial',style:window.overlayTestStyle});
        window.overlayTestMap = this;
      }
    };
    history.replaceState(null,'','/');
    localStorage.setItem('mapa-comercial:tutorial-progress',JSON.stringify({schemaVersion:1,tutorials:{'first-steps':{tutorialId:'first-steps',version:3,currentStep:0,status:'skipped',updatedAt:new Date().toISOString()}}}));
    createRoot(document.getElementById('root')).render(<App/>);
  `);
  server = await createServer({server:{host:'127.0.0.1',port:0,open:false},define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify(''),'import.meta.env.VITE_FEATURE_NOTIFICATIONS':JSON.stringify('false')}});
  await server.listen();
  browser = await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('.pbf')) return route.fulfill({ body: Buffer.alloc(0) });
    if (url.pathname.endsWith('.geojson')) return route.fulfill({ json: { type: 'FeatureCollection', features: [] } });
    if (url.hostname === 'api.mapbox.com' && url.pathname.startsWith('/v4/')) {
      return route.fulfill({ json: { tilejson: '2.2.0', minzoom: 0, maxzoom: 22,
        tiles: ['https://example.test/tiles/{z}/{x}/{y}.pbf'], vector_layers: [{ id: 'place_label', fields: {} }] } });
    }
    return route.abort();
  });
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let data = {items:[],points:[],data:[]};
    if (url.pathname === '/api/auth/me') data = {user:{role:'admin',funcional:'overlay-test',nome:'Teste',isAdmin:true,scope:{gerenciasArea:[],coordenacoes:[],supervisoes:[]}}};
    if (url.pathname === '/api/pade/desempenho') data = {period:'2026-10',availablePeriods:['2026-10'],scope:{type:1,label:'Equipe',entities:[]},programs:[]};
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.map-overlay-transparency.local/index.html`);
  await page.locator('.mini-pet[data-ready="true"]').waitFor();
  await page.getByText('Carregando visual do mapa...').waitFor({ state: 'hidden' });
  const idle = () => page.waitForFunction(() => window.overlayTestMap?.loaded() && !window.overlayTestMap.isMoving());
  await idle();
  const pet = page.getByRole('button',{name:'Conversar com Expressinho'});
  const search = page.locator('[data-tutorial="map-search"]');
  const searchWrapper = search.locator('../..');
  const pixel = (png,x,y) => [...png.data.subarray((Math.floor(y)*png.width+Math.floor(x))*4,(Math.floor(y)*png.width+Math.floor(x))*4+3)];
  async function checkTransparentCorners(name) {
    await idle();
    const controls = await searchWrapper.boundingBox();
    const character = await pet.boundingBox();
    const points = [
      {x:controls.x+controls.width-3,y:controls.y+controls.height-3,label:'busca e filtros'},
      {x:character.x+2,y:character.y+4,label:'Expressinho'},
    ];
    const visible = PNG.sync.read(await page.screenshot({path:path.join(directory,`${name}.png`)}));
    await searchWrapper.evaluate(node => {node.style.visibility='hidden';});
    await page.locator('.mini-pet').evaluate(node => {node.style.visibility='hidden';});
    const map = PNG.sync.read(await page.screenshot());
    await searchWrapper.evaluate(node => {node.style.removeProperty('visibility');});
    await page.locator('.mini-pet').evaluate(node => {node.style.visibility='visible';});
    for (const point of points) {
      const actual=pixel(visible,point.x,point.y), expected=pixel(map,point.x,point.y);
      assert.ok(actual.every((value,i)=>Math.abs(value-expected[i])<=2),`${name}: ${point.label} deve mostrar o mapa, observado ${actual}, esperado ${expected}`);
    }
  }
  await checkTransparentCorners('initial');
  await pet.click();
  await page.getByRole('dialog',{name:'Expressinho',exact:true}).waitFor();
  await checkTransparentCorners('pet-menu');
  await page.keyboard.press('Escape');
  for (let i=0;i<3;i++) {
    await page.evaluate(i=>window.overlayTestMap.easeTo({center:[-45-i,-10-i],zoom:4+i*0.25,duration:200}),i);
    await search.hover();
    await checkTransparentCorners(`camera-${i}`);
  }
  await page.evaluate(() => window.overlayTestMap.setStyle(window.overlayTestStyle));
  await checkTransparentCorners('style-reload');
  // Opening and minimizing the actual visits sidebar moves the search controls.
  await page.getByRole('button',{name:'Reabrir painel Navegar',exact:true}).click();
  await page.getByRole('button',{name:'Visitas e Roteiros',exact:true}).click();
  await page.getByRole('button',{name:'Minimizar gestão de visitas',exact:true}).waitFor();
  await page.waitForTimeout(350);
  await checkTransparentCorners('visits-open');
  await pet.click();
  await page.getByRole('dialog',{name:'Expressinho',exact:true}).waitFor();
  for (let i=0;i<2;i++) {
    await page.evaluate(i=>window.overlayTestMap.easeTo({center:[-47-i,-12-i],zoom:4.5+i*0.25,duration:200}),i);
    await checkTransparentCorners(`visits-open-camera-${i}`);
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Minimizar gestão de visitas',exact:true}).click();
  await page.waitForTimeout(350);
  await checkTransparentCorners('visits-minimized');
  await page.getByRole('button',{name:'Reabrir gestão de visitas e roteiros',exact:true}).click();
  await page.waitForTimeout(350);
  await checkTransparentCorners('visits-reopened');
  assert.equal(await page.locator('.mini-pet__mover').evaluate(node=>getComputedStyle(node).willChange),'auto');
  assert.deepEqual(errors,[]);
  console.log('Transparência dos overlays OK: WebGL real, câmera/zoom, hover, menu do Expressinho, troca de estilo e abertura/minimização de Visitas. APIs e basemap simulados.');
} catch(error) {
  if(page) await page.screenshot({path:path.join(directory,'failure.png')});
  throw error;
} finally {
  await browser?.close(); await server?.close();
  await Promise.allSettled([unlink(html),unlink(app)]);
}
