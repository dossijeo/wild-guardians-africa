// Exercise the compiled WebGPU Worker application as shipped. Only the
// optional stored slot is seeded. The game and its Workers are unmodified.
import {preview} from 'vite';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
const [dir,fixture,...flags]=process.argv.slice(2);
const mixed=flags.includes('--next-shift');
const holdWalk=flags.includes('--hold-walk'),holdBeast=flags.includes('--hold-beast');
const dawn=mixed||holdBeast||flags.includes('--hire')||holdWalk;
if(dawn&&!fixture)throw Error('Provide a pre-raid save for the next-shift audit');
if(flags.some(f=>!['--next-shift','--hire','--hold-walk','--hold-beast','--tag-legacy'].includes(f)))throw Error('Unknown package audit option');
if(!dir)throw Error('Pass an existing Vite build directory and optionally the save fixture name');
const outDir=resolve(dir);
readFileSync(resolve(outDir,'index.html'));
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:5377,strictPort:true}});
let browser,page,releaseWalk;
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
 page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 const errors=[],workers=new Set(),waiting=new Set();
 if(holdWalk||holdBeast){
  const barrier=new Promise(resolve=>{releaseWalk=resolve;});
  await page.context().route(holdBeast?/\/baked-animations\/warthog\.bin(?:\?|$)/:/\/baked-animations\/(?:young|older)(?:Female|Male)\.bin(?:\?|$)/,async route=>{
   const request=route.request();
   waiting.add(request);
   console.log('holding animation',new URL(request.url()).pathname);
   await barrier;
   await route.continue().catch(()=>{});
  });
  page.context().on('requestfailed',request=>waiting.delete(request));
 }
 page.on('worker',worker=>workers.add(new URL(worker.url()).pathname));
 page.on('pageerror',error=>{errors.push(error.message.slice(0,320));console.log('pageerror',errors.at(-1));});
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))console.log('response',r.status(),r.url());});
 page.on('console',m=>{if(m.type()==='error'&&!m.location().url.endsWith('favicon.ico'))console.log('console',m.text().slice(0,320));});
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded'});
 let seed;
 const menu=page.frameLocator('#native-menu');
 if(fixture){
  let text=gunzipSync(readFileSync('tests/fixtures/'+fixture+'.json.gz')).toString();
  if(holdBeast){
   const {damagedRaidSnapshot}=await import('./audit-damaged-raid.mjs');
   text=await damagedRaidSnapshot(text,{wave:true,reload:true});
  }
  seed=JSON.parse(text);
  const {slotId}=seed;
  if(flags.includes('--tag-legacy')){
   // Imported QA fixtures can predate the version tag. Never change a
   // versioned save or silently repair an ordinary negative test.
   assert.equal(seed.wildEngineWorldVersion,undefined);
   seed.wildEngineWorldVersion=1;
   text=JSON.stringify(seed);
  }
  await page.evaluate(({slotId,text})=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('wild-guardians-saves',1);
   open.onupgradeneeded=()=>open.result.createObjectStore('slots',{keyPath:'slotId'});
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('slots','readwrite');
    tx.objectStore('slots').put({slotId,primary:text});
    tx.onabort=()=>reject(tx.error);
    tx.oncomplete=()=>{db.close();resolve();};
   };
  }),{slotId,text});
  await menu.locator('#hot-continue').click({timeout:50000});
  await menu.locator('[data-production-save="'+slotId+'"]').click({timeout:40000});
 }else{
  await menu.locator('#hot-new').click({timeout:50000});
  const selector=menu.frameLocator('#panel iframe');
  await selector.locator('#confirmButton[aria-label]').waitFor({state:'visible',timeout:40000});
  const readStep=()=>selector.locator('#app').evaluate(el=>({step:el.dataset.step,ready:!!el.ownerDocument.defaultView.WildGuardiansNewGameMenu}));
  console.log('biome',await readStep());
  await selector.locator('#confirmButton').press('Enter');
  console.log('culture',await readStep());
  await selector.locator('#app[data-step="culture"] #confirmButton').press('Enter',{timeout:20000});
 }
 console.log('menu accepted');
 const end=Date.now()+150000;
 let prior='';
 for(;;){
  const progress=await page.evaluate(()=>({
   busy:document.querySelector('#stage')?.getAttribute('aria-busy'),menu:!!document.querySelector('#native-menu'),
   canvas:document.querySelectorAll('canvas.qa-webgpu-world').length,
   text:document.body.innerText.trim().slice(0,120)
  }));
  const key=JSON.stringify(progress);
  if(key!==prior){console.log('progress',key);prior=key;}
  if(progress.canvas===1&&progress.busy==='false')break;
  if(errors.length||Date.now()>end||progress.menu&&Date.now()>end-135000)throw Error('World did not open. Workers '+[...workers].join(','));
  await page.waitForTimeout(1000);
 }
 const canvasCount=await page.locator('canvas.qa-webgpu-world').count();
 assert.equal(canvasCount,1);
 console.log('ready',JSON.stringify({fixture,canvasCount,errors,workers:[...workers].filter(w=>w.startsWith('/assets/'))}));
 for(const prefix of ['simulation-authority-worker','webgpu-draw-worker','webgpu-world-worker'])assert.ok([...workers].some(w=>w.startsWith('/assets/'+prefix+'-')),prefix);
 if(dawn){
  await page.locator('#hireConfirm').waitFor({state:'visible',timeout:145000});
  if(!await page.locator('#hireConfirm').isEnabled())await page.locator('[data-crew-step][data-delta="1"]').first().click();
  await page.locator('#hireConfirm').click();
  await page.locator('#hireConfirm').waitFor({state:'hidden',timeout:20000});
  if(holdWalk){
   const deadline=Date.now()+15000;
   while(!waiting.size&&Date.now()<deadline)await page.waitForTimeout(50);
   assert(waiting.size,'No pending walking download before exit');
  }
  await page.waitForTimeout(1000);
 }
 await page.locator('#menuButton').click({timeout:20000});
 if(holdWalk||holdBeast)assert(waiting.size,'Animation must still be pending at the exit command');
 // Time public milestones only. menu() awaits the slot write before mounting the iframe.
 const exitTiming=await page.evaluateHandle(()=>({measure:new Promise(resolve=>{
  document.querySelector('#modal #exit').addEventListener('click',()=>{
   const at=performance.now();
   const observer=new MutationObserver(()=>{
    if(!document.querySelector('#native-menu'))return;
    observer.disconnect();resolve({at,mounted:performance.now()-at});
   });
   observer.observe(document.body,{childList:true,subtree:true});
  },{once:true,capture:true});
 })}));
 if(holdBeast){
  assert(waiting.size,'Download must still be held at save and exit');
  console.log('pending at exit',waiting.size);
 }
 await page.locator('#modal #exit').click({timeout:12000});
 await menu.locator('#hot-continue').waitFor({state:'visible',timeout:55000});
 const timing=await exitTiming.evaluate(async obj=>{
  const {at,mounted}=await obj.measure;
  return {mounted,continueVisible:performance.now()-at};
 });
 await exitTiming.dispose();
 await menu.locator('#hot-continue').click({timeout:55000});
 console.log('menu after exit (ms)',JSON.stringify(timing),'downloads still held',waiting.size);
 const slot=await menu.locator('[data-production-save]').first().getAttribute('data-production-save',{timeout:15000});
 const saved=await page.evaluate(({slot,dawn})=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('wild-guardians-saves',1);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('slots'),req=tx.objectStore('slots').get(slot);
   req.onsuccess=()=>{
    const state=JSON.parse(req.result.primary);
    resolve({...(dawn?{day:state.day,raid:!!state.raid,hired:state.events.findLast(e=>e.type==='HiringConfirmed')?.count,paid:state.hiringPaidDay,
     workers:state.workers.map(w=>[w.id,w.status,w.nativeRouteAdmission,w.contractDay]),
     events:state.events.map(e=>[e.id,e.type,e.targetId]),hp:state.structures.map(s=>[s.id,s.hp])}:{}),biome:state.biome,elapsed:state.elapsed,world:state.wildEngineWorldVersion,checkpoint:state.workerNativeAuthorityCheckpoint?.version});
   };
   tx.onabort=()=>reject(tx.error);
   tx.oncomplete=()=>db.close();
  };
 }),{slot,dawn});
 if(seed){assert.equal(slot,seed.slotId);assert.equal(saved.biome,seed.biome);assert.ok(saved.elapsed>seed.elapsed);}
 if(dawn){
  assert.equal(saved.day,seed.day+1);
  assert(!saved.raid);
  const before=new Set(seed.events.map(e=>e.id));
  const recent=saved.events.filter(([id])=>!before.has(id)).map(([,kind])=>kind);
  assert.equal(recent.filter(kind=>kind==='RaidEnded').length,1);
  assert(recent.indexOf('Dawn')>recent.indexOf('RaidEnded'));
  if(holdBeast){
   const budget=seed.raid.animals.reduce((sum,a)=>sum+a.hitsRemaining,0);
   assert(budget>0);
   assert.equal(recent.filter(kind=>kind==='AnimalLogicalHit').length,budget);
   assert.equal(recent.filter(kind=>kind==='StructureRuined').length,1);
   const broken=seed.structures.find(s=>s.gate&&s.status==='collapsing');
   assert.equal(saved.hp.find(([id])=>id===broken.id)[1],0);
   assert(!saved.events.some(([id,kind,target])=>!before.has(id)&&target===broken.id&&kind==='StructureHit'));
  }
  assert(recent.indexOf('HiringConfirmed')>recent.indexOf('Dawn'));
  assert.equal(recent.filter(kind=>kind==='HiringConfirmed').length,1);
  assert.equal(saved.paid,saved.day);
  assert(saved.hired>0);
  assert.equal(saved.workers.filter(([,,,day])=>day===saved.day).length,saved.hired);
  // Only the mixed-crew audit needs a pending order alongside an acquired one.
  if(mixed)assert(saved.workers.some(([,status,owner])=>status!=='home'&&owner?.startsWith('pending-')));
  assert(saved.workers.some(([,status,owner])=>status!=='home'&&owner?.startsWith('native-')));
  assert.equal(new Set(saved.events.map(([id])=>id)).size,saved.events.length);
 }
 assert.equal(saved.world,1);
 assert.ok(saved.checkpoint);
 assert.deepEqual(errors,[]);
 assert.equal(await page.locator('canvas.qa-webgpu-world').count(),0);
 console.log('passed',JSON.stringify({fixture:fixture??'new',saved,errors}));
}catch(error){
 if(page)console.log('state',await page.evaluate(()=>({text:document.body.innerText.slice(0,420),buttons:[...document.querySelectorAll('button')].map(b=>b.id).slice(0,18),frames:[...document.querySelectorAll('iframe')].map(f=>f.src)})).catch(()=>null));
 throw error;
}finally{releaseWalk?.();await browser?.close();await server.close();}
