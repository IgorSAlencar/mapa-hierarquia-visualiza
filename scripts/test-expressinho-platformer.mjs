import assert from 'node:assert/strict';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2])).href : 'playwright');
const directory = path.resolve('.expressinho-platformer.local');
const html = path.join(directory, 'index.html');
const app = path.join(directory, 'app.tsx');
let browser; let server; let page;
await mkdir(directory, { recursive: true });
try {
  await writeFile(html, '<html lang="pt-BR"><body style="margin:0"><div id="root"></div><script type="module" src="./app.tsx"></script></body></html>');
  await writeFile(app, `
    import React, { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client';
    import MiniPet from '../src/components/mini-pet/MiniPet';
    import { drawExpressinhoClimb } from '../src/lib/expressinhoClimbFrames';
    function App() {
      const [hud, setHud] = useState(true); const [wall, setWall] = useState(false);
      useEffect(() => { window.platformHarness = { setHud, setWall }; }, []);
      return <><style>{\`
        * { box-sizing: border-box; } body { font: 14px system-ui; color:#334155; }
        header {height:80px;padding:20px 32px;background:white;border-bottom:1px solid #cbd5e1;}
        main {position:relative;height:calc(100vh - 80px);overflow:hidden;background:#edf3f3;background-image:linear-gradient(34deg,transparent 49%,#fff 50%,transparent 51%);}
        .programs-hud {position:absolute;left:500px;bottom:30px;width:300px;height:130px;padding:22px;border:1px solid #b8cccf;border-radius:16px;background:white;z-index:25;box-shadow:0 8px 24px #33415512;}
        .programs-hud strong {display:block;margin-bottom:12px;}.programs-hud span {font-size:12px;color:#64748b;}
        #map-control {position:absolute;left:1000px;bottom:32px;width:48px;height:48px;border:1px solid #b8cccf;border-radius:12px;background:white;font-size:24px;z-index:30;}
        aside {position:absolute;inset:0 auto 0 500px;width:300px;background:#fff;border:1px solid #cbd5e1;}
        .filmstrip {position:absolute;left:32px;top:24px;display:grid;grid-template-columns:repeat(8,92px);gap:12px;pointer-events:none;}
        .filmstrip canvas {width:92px;height:122.66px;border-bottom:1px solid #cbd5e1;background:#fff8;}
      \`}</style><header><strong>Expressinho · escalada automática</strong><div>Caminhada horizontal, mãos na borda e aterrissagem.</div></header>
      <main data-map-workspace>
        <div className="filmstrip">{Array.from({length:16}, (_,i)=><canvas key={i} width="216" height="288" ref={node=>{if(node){const image=new Image();image.onload=()=>drawExpressinhoClimb(node,image,i);image.src='/mini-pet/expressinho-climb-v1.png';}}} />)}</div>
        {hud && <div className="programs-hud"><strong>Desempenho no mapa</strong><span>O Expressinho alcança a borda, apoia o joelho e continua seu passeio.</span></div>}
        <button id="map-control" aria-label="Ampliar mapa" onClick={()=>window.controlClicks=(window.controlClicks||0)+1}>+</button>
        {wall && <aside aria-label="Painel alto" />}
        <MiniPet />
      </main></>;
    } createRoot(document.getElementById('root')).render(<App />);
  `);
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } }); await server.listen();
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { Math.random = () => 0; });
  const instant = new Date('2026-10-05T15:00:00Z'); await page.clock.install({ time: instant }); await page.clock.pauseAt(new Date(+instant + 1000));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/.expressinho-platformer.local/index.html`);
  await page.locator('.mini-pet[data-ready="true"]').waitFor();
  const sample = () => page.evaluate(() => {
    const root = document.querySelector('.mini-pet'); const mover = root.querySelector('.mini-pet__mover');
    const rect = mover.getBoundingClientRect(); const workspace = root.parentElement.getBoundingClientRect();
    const canvas = root.querySelector('canvas'); const button = root.querySelector('.mini-pet__character');
    const pixels = canvas.getContext('2d').getImageData(0,0,216,288).data;
    let opaque = 0; for(let i=3;i<pixels.length;i+=4) if(pixels[i]>128) opaque++;
    let capturesControl = false;
    for(const obstacle of document.querySelectorAll('.programs-hud,#map-control')) {
      const box=obstacle.getBoundingClientRect();const left=Math.max(rect.left,box.left),right=Math.min(rect.right,box.right),top=Math.max(rect.top,box.top),bottom=Math.min(rect.bottom,box.bottom);
      if(left<right&&top<bottom)capturesControl ||= root.contains(document.elementFromPoint((left+right)/2,(top+bottom)/2));
    }
    return { x:rect.x,y:rect.y,floorY:Number(root.dataset.floorY)+workspace.y,state:root.dataset.state,phase:mover.dataset.crossing,frame:Number(mover.dataset.climbFrame),direction:mover.dataset.direction,walkingFrame:mover.dataset.walkFrame,traversing:root.dataset.traversing==='true',opaque,display:getComputedStyle(canvas).display,pointer:getComputedStyle(button).pointerEvents,capturesControl,inside:rect.x>=workspace.x&&rect.right<=workspace.right&&rect.y>=workspace.y&&rect.bottom<=workspace.bottom };
  });
  const samples = []; const phases = new Set(); const poses = new Set(); const directions = new Set();
  let paused = false; let leftLanded = false; let previous; const saved = new Set();
  for(let step=0;step<2400;step++) {
    await page.clock.runFor(50); const s = await sample(); samples.push(s);
    assert.ok(s.inside,'entire character stays within the desktop workspace');
    if(!s.traversing) assert.equal(s.y,s.floorY,'ordinary motion is horizontal');
    if(s.traversing) {
      phases.add(s.phase); directions.add(s.direction);
      assert.equal(s.pointer,'none','obstacle controls remain clickable while crossing');
      assert.equal(s.capturesControl,false,'browser hit testing reaches controls underneath the hands');
      if(s.state==='climbing') {
        poses.add(s.frame); assert.equal(s.display,'block'); assert.ok(s.opaque>1000,'the actual canvas renders visible hand/body artwork');
        const name=(s.x>900?'button-':'hud-')+s.phase+'-'+s.direction;
        if(!saved.has(name)){saved.add(name);await page.screenshot({path:path.join(directory,name+'.png')});}
      }
      if(s.phase==='pull'&&!paused) {
        paused=true; await page.emulateMedia({reducedMotion:'reduce'}); await page.clock.runFor(100);
        await page.locator('.mini-pet[data-motion-paused="true"]').waitFor();
        await page.clock.runFor(100);
        const frozen=await sample(); await page.clock.runFor(3000); const after=await sample();
        assert.equal(after.x,frozen.x);assert.equal(after.y,frozen.y);assert.equal(after.frame,frozen.frame,'reduced motion freezes the exact climbing pose');
        await page.emulateMedia({reducedMotion:'no-preference'});await page.clock.runFor(100);
        await page.locator('.mini-pet[data-motion-paused="false"]').waitFor();
        const resumed=await sample();assert.ok(Math.hypot(resumed.x-after.x,resumed.y-after.y)<40,'resume continues the climb without resetting to the floor');
      }
    }
    if(previous?.phase==='land'&&!s.traversing&&s.direction==='left'&&s.x<500&&!leftLanded) {
      leftLanded=true;
      // Deterministic random choices exercise the reverse route too, without
      // invoking a movement/jump command on the character.
      await page.evaluate(()=>{Math.random=()=>1;});
    }
    previous=s;
    if(leftLanded&&directions.size===2&&poses.size===16&&s.phase==='land'&&s.direction==='right') break;
  }
  assert.ok(paused&&leftLanded,'automatic vault lands and pause/resume is tested mid-climb');
  assert.equal(directions.size,2,'obstacles are crossed in both directions without commands');
  assert.equal(poses.size,16,'all sixteen detailed poses appear during actual automatic travel');
  assert.deepEqual(phases,new Set(['prepare','reach','pull','cross','descend','land']));
  assert.ok(Math.max(...samples.map(s=>s.y))-Math.min(...samples.map(s=>s.y))>150,'HUD climb gains real vertical clearance');
  await page.locator('.filmstrip').screenshot({path:path.join(directory,'climb-poses.png')});
  // A platform can disappear while the hands are on it. Rehome to the original
  // lane, and treat a full-height panel as a wall rather than walking through it.
  for(let step=0;step<1800;step++){await page.clock.runFor(50);const s=await sample();if(s.phase==='pull'&&s.x<900)break;}
  await page.evaluate(()=>window.platformHarness.setHud(false)); await page.clock.runFor(1100);
  const relocated=await sample();assert.equal(relocated.traversing,false);assert.equal(relocated.y,relocated.floorY);
  await page.evaluate(()=>{window.platformHarness.setWall(true);window.platformHarness.setHud(false);}); await page.clock.runFor(1100);
  for(let i=0;i<100;i++){await page.clock.runFor(100);const s=await sample();if(!s.traversing)assert.equal(s.y,s.floorY);assert.ok(s.x+72<=500||s.x>=800,'full-height panels are not crossed');}
  await page.getByRole('button',{name:'Ampliar mapa'}).click();assert.equal(await page.evaluate(()=>window.controlClicks),1);
  assert.deepEqual(errors,[],'no browser runtime errors');
  await writeFile(path.join(directory,'samples.json'),JSON.stringify({phases:[...phases],poses:[...poses],directions:[...directions],samples},null,2));
  console.log('Expressinho: caminhada horizontal, salto de botão e escalada do HUD em ambos os sentidos, 16 poses com mãos/joelho, aterrissagem, pausa/retomada, mudança de layout, painéis altos e controles livres.');
} catch(error){if(page)await page.screenshot({path:path.join(directory,'failure.png')});throw error;}
finally{await browser?.close();await server?.close();await Promise.allSettled([unlink(html),unlink(app)]);}
