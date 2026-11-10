import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory=path.resolve('.expressinho-surfaces.local');await mkdir(directory,{recursive:true});
const html=path.join(directory,'index.html'),entry=path.join(directory,'app.tsx');let vite,browser,page;
try {
  await writeFile(html,'<html><body style="margin:0"><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(entry,`
    import React from 'react';import {createRoot} from 'react-dom/client';import MiniPet from '../src/components/mini-pet/MiniPet';import {collectExpressinhoObstacles} from '../src/lib/expressinhoObstacles';import '../src/index.css';
    const params=new URLSearchParams(location.search);const mode=params.get('mode')||'route',crowded=params.has('crowded'),edge=params.has('edge');
    const width=mode==='route'?900:650;
    function App(){return <><header style={{height:80,padding:24}}>Expressinho · superfícies completas</header><main data-map-workspace style={{height:'calc(100vh - 80px)',position:'relative',overflow:'hidden',background:'#e7f0f2'}}>
      <nav data-transparent-wrapper style={{position:'absolute',left:0,right:0,bottom:0,height:200,pointerEvents:'none'}} />
      <div id="surface" data-expressinho-platform={mode==='generic'?undefined:''} data-route-planner-summary-dock={mode==='route'?'':undefined} className={mode==='performance'?'programs-hud':''} style={{position:'absolute',width,left:edge?65:'50%',transform:edge?'none':'translateX(-50%)',bottom:16,height:mode==='performance'?140:64,background:'white',border:'1px solid #cbd5e1',borderRadius:16,padding:10,zIndex:20}}>
        {mode==='performance'?<><div className="programs-hud__toolbar" style={{display:'flex',gap:10,height:40}}><button>Mensal</button><button>Acumulado</button><div style={{flex:1}}>setembro de 2026</div><span>Meu desempenho</span></div><div className="programs-hud__dock" style={{display:'flex',gap:12,height:64,marginTop:12}}>{['Crédito concedido','Ativos P.E.','Adquirência','IAP'].map(name=><div key={name} data-plain-metric style={{flex:1,textAlign:'center',paddingTop:12}}><strong>101,4%</strong><p style={{fontSize:10}}>{name}</p></div>)}</div></>
        :<div style={{display:'flex',height:44,gap:8}}>{mode==='generic'?<div style={{width:160,background:'#f1f5f9',borderRadius:10}}>Data do roteiro</div>:<button style={{width:160,background:'#f1f5f9',borderRadius:10}}>Data do roteiro</button>}{['Selecionadas','Distância','Deslocamento','Visitas estim.'].map(name=><div key={name} data-plain-metric style={{flex:1,background:'#f8fafc',textAlign:'center',padding:8,borderRadius:10,fontSize:10}}><strong>0</strong><p>{name}</p></div>)}{mode==='generic'?<div style={{width:170,background:'#c4b5fd',borderRadius:10}}>Resumo</div>:<button style={{width:170,background:'#c4b5fd',borderRadius:10}}>Otimizar a ordem</button>}</div>}
      </div>
      {crowded?<><aside style={{position:'absolute',left:0,bottom:0,width:'calc((100% - '+width+'px) / 2 - 1px)',height:150,background:'#f1f5f9'}}/><aside style={{position:'absolute',right:0,bottom:0,width:'calc((100% - '+width+'px) / 2 - 1px)',height:150,background:'#f1f5f9'}}/></>:<><nav style={{position:'absolute',left:0,bottom:16,width:100,height:44,background:'white'}}>Navegar</nav><div data-map-bottom-controls style={{position:'absolute',right:16,bottom:16,width:58,height:150,background:'white'}}><button>2D</button></div></>}
      <MiniPet />
    </main></>;}createRoot(document.getElementById('root')).render(<App/>);
    window.collectSolid=()=>collectExpressinhoObstacles(document.querySelector('main'),document.querySelector('.mini-pet'));
  `);
  vite=await createServer({server:{host:'127.0.0.1',port:0,open:false,hmr:false,watch:null}});await vite.listen();browser=await chromium.launch({headless:true});
  const url=`http://127.0.0.1:${vite.httpServer.address().port}/.expressinho-surfaces.local/index.html`;
  const errors=[];
  const cases=['route','performance','generic'].flatMap(mode=>[false,true].map(crowded=>({mode,crowded,edge:false})));
  cases.push({mode:'performance',crowded:false,edge:true});
  const selectedCase=process.argv.find(value=>value.startsWith('--case='))?.slice(7);
  for(const {mode,crowded,edge} of cases){
    if(selectedCase&&selectedCase!==mode+(crowded?'-crowded':'')+(edge?'-edge':''))continue;
    page=await browser.newPage({viewport:{width:edge?1253:1440,height:900}});page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>{Math.random=()=>0;});
    const time=new Date();await page.clock.install({time});await page.clock.pauseAt(new Date(+time+1000));
    await page.goto(url+'?mode='+mode+(crowded?'&crowded=1':'')+(edge?'&edge=1':''));await page.locator('.mini-pet[data-ready="true"]').waitFor();
    const measured=await page.evaluate(()=>{const r=document.querySelector('#surface').getBoundingClientRect(),w=document.querySelector('main').getBoundingClientRect();return {bar:{left:r.left-w.left,right:r.right-w.left,top:r.top-w.top,bottom:r.bottom-w.top},rectangles:window.collectSolid()};});
    assert.ok(measured.rectangles.some(r=>Math.abs(r.left-measured.bar.left)<.1&&Math.abs(r.right-measured.bar.right)<.1&&Math.abs(r.top-measured.bar.top)<.1),'full painted div is detected');
    assert.equal(measured.rectangles.filter(r=>r.left>=measured.bar.left&&r.right<=measured.bar.right&&r.top>=measured.bar.top&&r.bottom<=measured.bar.bottom).length,1,'nested buttons do not split the bar');
    assert.ok(!measured.rectangles.some(r=>r.left===0&&r.right===(edge?1253:1440)&&r.top===620),'transparent layout wrappers never become imaginary platforms');
    const supported=[],trace=[];let captured=false;let normalSupported=0;let climbed=false;let descended=false;let quiet=0;let previous=null;
    for(let step=0;step<1200;step++){
      if(step%80===0)await page.mouse.move(10+step%3,20);
      await page.clock.runFor(500);
      const s=await page.evaluate(()=>{const n=document.querySelector('.mini-pet__mover'),r=n.getBoundingClientRect(),w=document.querySelector('main').getBoundingClientRect(),root=n.parentElement;return {x:r.left-w.left,y:r.top-w.top,walking:n.dataset.pose==='walking',phase:n.dataset.crossing,crossing:root.dataset.traversing==='true',supported:n.dataset.supported==='true',top:Number(n.dataset.supportTop),center:r.left-w.left+36,offset:parseFloat(n.style.getPropertyValue('--pet-ground-offset'))};});
      trace.push({time:step*500,...s});
      if(s.phase==='pull')climbed=true;
      if(previous&&Math.hypot(s.x-previous.x,s.y-previous.y)<.1&&!s.crossing)quiet++;
      if(step<58)assert.ok(!s.walking&&!s.crossing,'first 29 seconds are quiet');
      previous=s;
      if(climbed&&supported.length>20&&!s.crossing&&s.y===712&&s.x>=measured.bar.right+10)descended=true;
      if(s.walking&&s.supported&&Math.abs(s.top-measured.bar.top)<.5){supported.push(s);if(!s.crossing)normalSupported++;assert.ok(s.center>=measured.bar.left-1&&s.center<=measured.bar.right+1);assert.equal(s.offset,15);if(!captured&&Math.abs(s.center-(measured.bar.left+measured.bar.right)/2)<32){captured=true;await page.screenshot({path:path.join(directory,mode+(crowded?'-supported':'-climbing')+'.png')});}}
      if(crowded&&!s.crossing&&s.y<712)assert.ok(s.supported,'elevated walks always have a real supporting div');
    }
    await writeFile(path.join(directory,mode+(crowded?'-crowded':'')+'-trace.json'),JSON.stringify(trace));
    if(supported.length<=20)console.log({mode,crowded,measured,supported:supported.length,final:await page.locator('.mini-pet__mover').evaluate(node=>({data:{...node.dataset},transform:node.style.transform}))});
    assert.ok(supported.length>20,`actor walks on the ${mode} div top (crowded=${crowded})`);
    assert.ok(Math.max(...supported.map(s=>s.center))-Math.min(...supported.map(s=>s.center))> (measured.bar.right-measured.bar.left)*.75,'walking covers the whole white bar, including blank metrics');
    assert.ok(captured);await page.close();page=null;
    assert.ok(quiet/1200>.65,'Expressinho stays still for at least 65% of ten minutes');
    if(edge)assert.ok(climbed&&descended,'left-aligned bar is climbed, explored and left autonomously despite no room for a far-side landing');
    if(crowded)assert.ok(normalSupported>20,'ordinary elevated walks stay on the chosen complete bar');
  }
  assert.deepEqual(errors,[]);console.log('Expressinho: divs inteiras de 900/650px, trechos sem botões, superfícies genéricas pintadas, subida automática, caminhada apoiada sem flutuar fora dos painéis.');
}catch(error){if(page)await page.screenshot({path:path.join(directory,'failure.png')});throw error;}
finally{await browser?.close();await vite?.close();await Promise.allSettled([unlink(html),unlink(entry)]);}
