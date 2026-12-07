// Full App + WebGL; SQL API and two-city mesh fixtures. Live SQL validation is separate.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const runtime = process.argv[2];
const { chromium } = runtime ? await import(pathToFileURL(runtime).href) : await import('playwright');
const directory = 'tmp/region-analysis-preview';
await mkdir(directory, { recursive: true });
const html = `${directory}/index.html`, app = `${directory}/app.tsx`;
const polygon = (id, name, x, y) => ({ type:'Feature', properties:{id,name}, geometry:{type:'Polygon',coordinates:[[[x,y],[x+.18,y],[x+.18,y+.18],[x,y+.18],[x,y]]]}});
const mesh = {type:'FeatureCollection',features:[polygon('2800308','Aracaju',-37.15,-11),polygon('2804805','Nossa Senhora do Socorro',-37.3,-10.86)]};
const metrics = {agencias:13,pas:3,pracasPresencas:61,lojas:475,lojasAtivas:303,produtos:[{id:'contas'}]};
const seats = [
  {id:'a',kind:'supervisor',commercialLevel:'supervisor',personName:'Ana',email:'ana@example.test',lngLat:[-37.08,-10.94]},
  {id:'duplicate',kind:'supervisor',commercialLevel:'coordenador',personName:'Ana',email:'ana@example.test',lngLat:[-37.08,-10.94]},
  {id:'b',kind:'supervisor',commercialLevel:'supervisor',personName:'Bruno',lngLat:[-37.22,-10.8]},
  {id:'vacant',kind:'supervisor',commercialLevel:'supervisor',lngLat:[-37.08,-10.94]},
  {id:'outside',kind:'supervisor',commercialLevel:'supervisor',personName:'Fora',lngLat:[-46.6,-23.5]},
];
const metric = {id:'qtdContas',label:'Contas',shortLabel:'Contas',group:'Negócios',unit:'quantity'};
const rows = mesh.features.map((f,i)=>({municipalityCode:f.properties.id,municipalityName:f.properties.name,uf:'SE',value:10+i*10,producingStores:2,storeCount:3}));
const population = {source:'ibge.dbo.IBGE_POP',rows:mesh.features.map((f,i)=>({code:f.properties.id,name:f.properties.name,uf:'SE',population:i===0?602757:192330}))};
let server, browser, page;
try {
  await writeFile(html,'<html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `import React from 'react'; import {createRoot} from 'react-dom/client';
    import mapboxgl from 'mapbox-gl'; import App from '../../src/App'; import '../../src/index.css';
    const OriginalMap=mapboxgl.Map;
    window.testStyle={version:8,glyphs:'https://example.test/fonts/{fontstack}/{range}.pbf',sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#bde4f2'}}]};
    mapboxgl.Map=class extends OriginalMap { constructor(options){super({...options,localFontFamily:'Arial',style:window.testStyle});window.testMap=this;} };
    history.replaceState(null,'','/');
    localStorage.setItem('mapa-comercial:tutorial-progress',JSON.stringify({schemaVersion:1,tutorials:{'first-steps':{tutorialId:'first-steps',version:3,currentStep:0,status:'skipped',updatedAt:new Date().toISOString()}}}));
    createRoot(document.getElementById('root')).render(<App/>);`);
  server=await createServer({server:{host:'127.0.0.1',port:0,open:false},logLevel:'error',define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify(''),'import.meta.env.VITE_FEATURE_NOTIFICATIONS':JSON.stringify('false')}});
  await server.listen();
  browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(25000);
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*', async route => {
    if (!route.request().url().startsWith('https:')) return route.fallback();
    if (route.request().url().startsWith('https://example.test/fonts/')) return route.fulfill({contentType:'application/x-protobuf',body:Buffer.alloc(0)});
    if (route.request().url().endsWith('brazil-states.geojson')) {
      const state=polygon('SE','Sergipe',-38,-12); state.geometry.coordinates=[[[-38,-12],[-36,-12],[-36,-9],[-38,-9],[-38,-12]]];
      state.properties.sigla='SE'; state.properties.code_hasc='BR.SE';
      return route.fulfill({json:{type:'FeatureCollection',features:[state]}});
    }
    if (route.request().url().includes('geojs-28-mun.json')) return route.fulfill({json:mesh});
    if (route.request().url().includes('-mun.json')) return route.fulfill({json:{type:'FeatureCollection',features:[]}});
    return route.abort();
  });
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()); let data={items:[],points:[],data:[]};
    if(url.pathname==='/api/auth/me') data={user:{role:'admin',funcional:'test',nome:'Teste',isAdmin:true,scope:{gerenciasArea:[],coordenacoes:[],supervisoes:[]}}};
    if(url.pathname==='/api/pade/desempenho') data={period:'2026-10',availablePeriods:['2026-10'],scope:{type:1,label:'Equipe',entities:[]},programs:[]};
    if(url.pathname==='/api/map/sedes') data={points:seats};
    if(url.pathname==='/api/expresso/state-metrics') data={metrics};
    if(url.pathname==='/api/expresso/population') data=population;
    if(url.pathname.includes('production-heatmap/options')) data={metrics:[metric],periods:[202610],currentPeriod:202610};
    if(url.pathname.endsWith('production-heatmap')) data={metric,period:202610,rows,summary:{value:30,producingStores:4,storeCount:6,municipalitiesWithData:2,municipalityCount:2,excludedStoresWithoutMunicipality:0}};
    return route.fulfill({json:data});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${html}`);
  await page.waitForFunction(()=>window.testMap?.getLayer('br-states-hit'));
  await page.getByRole('button',{name:'Mostrar malha de municípios no mapa',exact:true}).click();
  const search=page.getByPlaceholder('Estado, município, agência, INSS ou loja...');
  await search.fill('Sergipe');
  await page.getByRole('option',{name:/Sergipe.*Estado/}).click();
  const panel=page.getByRole('dialog',{name:'Sergipe',exact:true});
  await panel.waitFor();
  console.log('State panel opened');
  await page.waitForFunction(()=>/Municípios\s*2/.test(document.querySelector('[aria-label="Cobertura da região"]')?.textContent ?? ''));
  await page.waitForFunction(()=>document.querySelector('[aria-label="Cobertura da região"]')?.textContent.includes('2Com sede'));
  assert.equal(await panel.getByText('Desempenho por produto',{exact:true}).count(),0);
  assert.match(await panel.getByLabel('Cobertura da região').innerText(),/Municípios\s*2/);
  assert.equal(await page.evaluate(()=>Boolean(window.testMap.getLayer('region-population-fill')) && window.testMap.getLayoutProperty('region-population-fill','visibility')==='visible'),false);
  await panel.getByRole('button',{name:'Visualizar mapa populacional',exact:true}).click();
  await page.waitForFunction(()=>window.testMap?.getLayer('region-population-fill') && window.testMap.getLayoutProperty('region-population-fill','visibility')==='visible');
  console.log('Population layer painted');
  assert.match(await panel.innerText(),/795\.087/);
  const before=await page.evaluate(()=>window.testMap.getSource('region-population')._data.features.map(f=>f.properties.heatClass));
  assert.equal(before.length,2);
  await page.screenshot({path:'tmp/region-analysis-state.png'});
  // Municipality selection reuses the same panel and changes counts/heatmap scope.
  await search.fill('Aracaju');
  await page.getByRole('option',{name:/Aracaju.*Município/}).click();
  const city=page.getByRole('dialog',{name:'Aracaju',exact:true}); await city.waitFor();
  console.log('City selected');
  assert.match(await city.getByLabel('Cobertura da região').innerText(),/Municípios\s*1/);
  assert.match(await city.getByLabel('Cobertura da região').innerText(),/Gerentes\s*1/);
  await page.waitForFunction(()=>window.testMap.getLayoutProperty('region-population-fill','visibility')==='none');
  await city.getByRole('button',{name:'Visualizar mapa populacional',exact:true}).click();
  await page.waitForFunction(()=>window.testMap.getSource('region-population')._data.features.length===1);
  await city.getByText(/^602\.757\s*habitantes$/).waitFor();
  await city.getByRole('button',{name:'Ocultar mapa populacional',exact:true}).click();
  await page.waitForFunction(()=>window.testMap.getLayoutProperty('region-population-fill','visibility')==='none');
  await city.getByRole('button',{name:'Visualizar mapa populacional',exact:true}).click();
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:900});
    await page.waitForFunction(()=>{
      const rect=document.querySelector('[aria-labelledby="expresso-panel-title"]')?.getBoundingClientRect();
      return rect && rect.left>=0 && rect.right<=innerWidth+1 && rect.width<=innerWidth;
    });
    assert.ok(await city.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    await page.screenshot({path:`tmp/region-analysis-city-${width}.png`});
  }
  await page.setViewportSize({width:1440,height:900});
  await city.getByRole('button',{name:'Mapa de calor de produção',exact:true}).click();
  await page.getByText('Aracaju · SE',{exact:true}).waitFor();
  console.log('Production scope preserved');
  assert.equal(await page.getByLabel('Mapa de produção por município').count(),1);
  await page.waitForFunction(()=>window.testMap.getLayoutProperty('region-population-fill','visibility')==='none');
  // Scope remains selected before an indicator is chosen.
  const indicator=page.locator('#production-heatmap-metric');
  await indicator.click(); await page.getByRole('option',{name:'Contas',exact:true}).click();
  await page.waitForFunction(()=>window.testMap.getSource('municipalities-context')._data.features.some(f=>f.properties.heatValue===10));
  const values=await page.evaluate(()=>window.testMap.getSource('municipalities-context')._data.features.filter(f=>!f.properties.heatMissing).map(f=>f.properties.heatMunicipalityCode));
  assert.deepEqual(values,['2800308']);
  await page.getByRole('button',{name:'SE',exact:true}).click();
  await page.getByText('Sergipe',{exact:true}).waitFor();
  await page.waitForFunction(()=>window.testMap.getSource('municipalities-context')._data.features.filter(f=>!f.properties.heatMissing).length===2);
  assert.deepEqual(errors,[]);
  assert.equal(await page.getByText('Erro no mapa',{exact:true}).count(),0);
  console.log('PASS: SQL population API contract, state/city counts, occupied manager deduplication, responsive panel, production indicator with municipality preserved, return to state. API/mesh fixtures, real App + WebGL.');
} catch(error){console.error(error);if(page) await page.screenshot({path:'tmp/region-analysis-failure.png'}); throw error;}
finally {await browser?.close();await server?.close();await Promise.allSettled([unlink(html),unlink(app)]);}
