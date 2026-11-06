// Real React components, fixture route states, no authentication or database writes.
import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.expressinho-dialogue.local');
const html = path.join(directory, 'index.html'), entry = path.join(directory, 'app.tsx');
let vite, browser, page;
await mkdir(directory, { recursive: true });
try {
  await writeFile(html, '<html lang="pt-BR"><body style="margin:0"><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(entry, `
    import React,{useEffect,useState} from 'react';import {createRoot} from 'react-dom/client';
    import MiniPet from '../src/components/mini-pet/MiniPet';
    import RoutePlanningJourney from '../src/components/navigator/RoutePlanningJourney';
    import RouteSuggestionCard from '../src/components/navigator/RouteSuggestionCard';import '../src/index.css';
    const agencies=[{id:'a',codAg:'1234',nome:'Paulista',kind:'agencia',lngLat:[-46.65,-23.55]},{id:'b',codAg:'5678',nome:'Pinheiros',kind:'agencia',lngLat:[-46.69,-23.56]}];
    const result={status:'ready',ids:['1','2','3'],reasons:{},travelMinutes:42,detourMinutes:12,agendaMinutes:182,message:'Sugestão validada por estrada.'};
    function App(){const [mode,setMode]=useState('journey');const [state,setState]=useState({result,busy:false,adjusted:false,selectedCount:3,agendaMinutes:180,metricsLoading:false,metricsApproximate:false,exceedsLimit:false,focus:'Sugestão inteligente'});
      useEffect(()=>{window.dialogueHarness={setMode,setState};},[]);
      return <><header style={{height:80,padding:24,borderBottom:'1px solid #cbd5e1'}}>Expressinho · parceiro de roteiro</header>
      <main data-map-workspace style={{height:'calc(100vh - 80px)',position:'relative',background:'#e7f0f2',overflow:'hidden'}}>
        {mode==='journey'&&<div style={{position:'absolute',top:16,left:24}}><RoutePlanningJourney agencies={agencies} originId="" destination="" onBack={()=>{}} onClose={()=>{}} onComplete={data=>{window.lastJourney=data;setState(s=>({...s,focus:data.priority==='converter_cielo'?'Converter Cielo':'Sugestão inteligente'}));setMode('suggestion');}} /></div>}
        {mode==='suggestion'&&<div style={{position:'absolute',top:16,left:24,width:340}}><RouteSuggestionCard {...state} startTime="08:00" endTime="18:00" maxDetourMinutes={45} hasDestination onEndTimeChange={()=>{}} onMaxDetourChange={()=>{}} onRegenerate={()=>{window.regenerations=(window.regenerations||0)+1;setState(s=>({...s,busy:true}));}} onViewStores={()=>{window.reviews=(window.reviews||0)+1;}} /></div>}
        <MiniPet />
      </main></>;
    }createRoot(document.getElementById('root')).render(<App />);
  `);
  vite = await createServer({server:{host:'127.0.0.1',port:0,open:false}});await vite.listen();
  browser = await chromium.launch({headless:true});
  page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/.expressinho-dialogue.local/index.html`);
  await page.locator('.mini-pet[data-ready="true"]').waitFor();
  const character = page.getByRole('button',{name:'Conversar com Expressinho',exact:true});
  await character.click();
  const conversation = page.getByRole('dialog',{name:'Expressinho',exact:true});
  assert.equal(await conversation.locator('.expressinho-portrait').count(),0,'active character speaks directly, without an extra portrait');
  const tail=await conversation.evaluate(node=>{const css=getComputedStyle(node,'::after');const box=node.getBoundingClientRect();const actor=document.querySelector('.mini-pet__character').getBoundingClientRect();return {content:css.content,x:box.left+parseFloat(css.left)+7,bodyX:actor.left+actor.width/2};});
  assert.notEqual(tail.content,'none');assert.ok(Math.abs(tail.x-tail.bodyX)<2,'the balloon tail points at the active character');
  await page.screenshot({path:path.join(directory,'active-body-dialogue.png')});
  await page.getByRole('button',{name:'Minimizar Expressinho',exact:true}).click();
  const face=page.getByRole('button',{name:'Mostrar Expressinho',exact:true});await face.waitFor();
  assert.equal((await face.textContent()).trim(),'','minimized companion has a face, with no old text pill');
  const appearance=await face.evaluate(node=>({background:getComputedStyle(node).backgroundColor,border:getComputedStyle(node).borderWidth,pixelated:getComputedStyle(node.querySelector('img')).imageRendering,src:node.querySelector('img').src}));
  assert.equal(appearance.background,'rgba(0, 0, 0, 0)');assert.equal(appearance.border,'0px');assert.equal(appearance.pixelated,'pixelated');assert.match(appearance.src,/expressinho-portrait-v2.png/);
  await face.screenshot({path:path.join(directory,'minimized-face.png')});
  await page.reload();await page.locator('.mini-pet[data-ready="true"]').waitFor();await face.waitFor();
  await face.focus();await page.keyboard.press('Enter');await character.waitFor();
  const assertCleanJourney=async()=>assert.equal(await page.locator('.route-planning-journey [data-expressinho-dialogue],.route-planning-journey .expressinho-portrait').count(),0,'no character portrait or RPG dialogue in route setup');
  await assertCleanJourney();
  for(const viewport of [{width:1440,height:900},{width:1366,height:768},{width:1024,height:768}]){
    await page.setViewportSize(viewport);await page.waitForTimeout(150);
    const shell=await page.locator('.route-planning-journey').boundingBox();assert.ok(shell.y+shell.height<=viewport.height);
    await page.locator('.route-planning-journey').screenshot({path:path.join(directory,`welcome-${viewport.width}.png`)});
  }
  await page.getByRole('button',{name:'Começar',exact:true}).click();
  await assertCleanJourney();
  await page.getByRole('button',{name:/Prospectar novas lojas/}).click();
  await page.getByRole('button',{name:'Continuar',exact:true}).click();await assertCleanJourney();
  await page.locator('.route-planning-journey').screenshot({path:path.join(directory,'origin-without-character.png')});
  await page.getByPlaceholder('Buscar agência por código ou nome...').fill('1234');await page.getByRole('option',{name:'1234 - Paulista',exact:true}).click();
  await assertCleanJourney();
  await page.getByPlaceholder('Buscar agência de destino...').fill('5678');await page.getByRole('option',{name:'5678 - Pinheiros',exact:true}).click();
  await assertCleanJourney();
  await page.getByRole('button',{name:/Converter Cielo/}).click();
  await page.locator('.route-planning-journey').screenshot({path:path.join(directory,'priority-dialogue.png')});
  await page.getByRole('button',{name:'Gerar oportunidades',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.lastJourney.priority),'converter_cielo');assert.equal(await page.evaluate(()=>window.lastJourney.intention),'prospectar');
  const card=page.getByRole('region',{name:'Roteiro sugerido',exact:true});const speech=card.getByRole('status');
  const outerStyle=await card.evaluate(node=>{const css=getComputedStyle(node);return {background:css.backgroundColor,border:css.borderWidth,shadow:css.boxShadow};});
  assert.equal(outerStyle.background,'rgba(0, 0, 0, 0)');assert.equal(outerStyle.border,'0px');assert.equal(outerStyle.shadow,'none','only the portrait frame and dialogue have visible surfaces');
  assert.equal(await card.getByRole('button',{name:'Ver lojas',exact:true}).evaluate(node=>!!node.closest('.expressinho-dialogue__box')),true);
  assert.equal(await card.getByRole('button',{name:'Ajustar',exact:true}).evaluate(node=>!!node.closest('.expressinho-dialogue__box')),true);
  assert.equal(await card.getByRole('button',{name:'Refazer sugestão',exact:true}).evaluate(node=>!!node.closest('.expressinho-dialogue__box')),true);
  assert.ok(await card.evaluate(node=>node.querySelector('.expressinho-dialogue__box').getBoundingClientRect().right<node.querySelector('.expressinho-dialogue__portrait').getBoundingClientRect().left),'dialogue is on the left and the portrait on the right');
  assert.doesNotMatch(await card.textContent(),/Foco:/,'no redundant focus label below the speech');
  assert.match(await speech.textContent(),/Encontrei 3 lojas/);
  await card.getByRole('button',{name:'Como você escolheu?'}).click();assert.match(await speech.textContent(),/40 min por visita e 20 min de margem/);
  await card.getByRole('button',{name:'Voltar à sugestão'}).click();await card.getByRole('button',{name:'Ver lojas',exact:true}).click();assert.equal(await page.evaluate(()=>window.reviews),1);
  await card.getByRole('button',{name:'Ajustar',exact:true}).click();
  await page.getByRole('group',{name:'Horário limite do roteiro',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Aplicar e refazer',exact:true}).isVisible(),true);
  await page.keyboard.press('Escape');
  const freeMap=await card.evaluate(node=>{const portrait=node.querySelector('.expressinho-dialogue__portrait').getBoundingClientRect();const box=node.getBoundingClientRect();return !node.contains(document.elementFromPoint(portrait.left+portrait.width/2,box.bottom-4));});
  assert.ok(freeMap,'transparent space under the portrait does not intercept map clicks');
  await card.screenshot({path:path.join(directory,'suggestion-dialogue.png')});
  const emptyMessage='Nenhuma visita cabe no horário e no limite de desvio escolhidos.';
  await page.evaluate(message=>window.dialogueHarness.setState(s=>({...s,result:{...s.result,status:'empty',ids:[],message},selectedCount:0})),emptyMessage);
  assert.equal((await card.textContent()).split(emptyMessage).length-1,1,'an empty recommendation explains the result exactly once');
  await card.screenshot({path:path.join(directory,'empty-dialogue.png')});
  await page.evaluate(()=>window.dialogueHarness.setState(s=>({...s,adjusted:true,selectedCount:2,metricsApproximate:true})));assert.match(await speech.textContent(),/estimativa/);
  await page.evaluate(()=>window.dialogueHarness.setState(s=>({...s,metricsApproximate:false,exceedsLimit:true})));assert.match(await speech.textContent(),/passa do horário limite/);
  await page.evaluate(()=>window.dialogueHarness.setState(s=>({...s,exceedsLimit:false,adjusted:false,result:{...s.result,status:'unavailable',ids:[],message:'Não foi possível validar o percurso por estrada.'}})));
  assert.match(await speech.textContent(),/Não foi possível validar/);assert.doesNotMatch(await speech.textContent(),/Encontrei/);
  assert.equal((await card.textContent()).split('Não foi possível validar o percurso por estrada.').length-1,1,'a route validation error is not repeated below the dialogue');
  assert.equal(await card.getByRole('button',{name:'Tentar novamente',exact:true}).evaluate(node=>!!node.closest('.expressinho-dialogue__box')),true);
  await card.getByRole('button',{name:'Tentar novamente',exact:true}).click();assert.equal(await page.evaluate(()=>window.regenerations),1);assert.match(await speech.textContent(),/conferindo o tempo/);
  assert.deepEqual(errors,[]);
  console.log('Expressinho: personagem ativo com balão ligado ao corpo; rosto frontal minimizado persistente/restaurável; etapas de montagem sem personagem; retrato e RPG apenas no cartão de recomendação, revisão/refazer e estados honestos; desktop 1440/1366/1024px.');
}catch(error){if(page)await page.screenshot({path:path.join(directory,'failure.png')});throw error;}
finally{await browser?.close();await vite?.close();await Promise.allSettled([unlink(html),unlink(entry)]);}
