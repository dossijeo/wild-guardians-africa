import {skipCampaignCinematic} from './campaign-cinematic-input.mjs';
import {observeMemory} from './webgpu-campaign-memory.mjs';
import {preview} from 'vite';
import {createRequire} from 'node:module';
import {readFileSync,appendFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
const {chromium}=createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
// Usage: node tools/guardian/audit-webgpu-campaign.mjs <production webgpu-worker build>
if(!process.argv[2])throw Error('Provide the compiled WebGPU application directory');
const outDir=resolve(process.argv[2]);
const uncapped=process.argv.includes('--uncapped');
const sample=process.argv.includes('--normal-speed');
const saveDir=process.env.WG_CAPTURE_SAVES;
if(saveDir)mkdirSync(saveDir,{recursive:true});
if(process.env.WG_SEED&&!/^\d+$/.test(process.env.WG_SEED))throw Error('Invalid seed');
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:5380,strictPort:true}});
let browser;
function gpuObserver(memory){
 const g=self.framesSeen={submits:0,frames:0,errors:[]};
 const observe=(obj,key,cb)=>{const fn=obj[key];obj[key]=function(...args){const result=fn.apply(this,args);cb(result,this,args);return result}};
 memory?.(observe);
 observe(GPUAdapter.prototype,'requestDevice',(p,a)=>p.then(d=>{
   const i=a.info;g.info={vendor:i.vendor,device:i.device,architecture:i.architecture,description:i.description,fallback:i.isFallbackAdapter};
   d.addEventListener('uncapturederror',e=>{g.errors.push(e.error.message);console.error('GPU '+e.error.message)});d.lost.then(e=>{g.lost=e.reason;console.warn('lost '+e.reason)});
 }));
 let marks=[],last=0,created=0,uploads=0,pipelines=0,queueMs=null,check=0,active=false;
 let longest=0,job='',work=0,opportunities=0,writes=0,submissions=0;
 self.opportunity=()=>opportunities++;
 observe(GPUQueue.prototype,'writeBuffer',()=>writes++);
 self.profileResource=(kind,stage,ms)=>{
   if(stage==='dispatch')work+=ms;
   if(ms>longest){longest=ms;job=stage+'-'+kind;}
 };
 for(const method of ['createBuffer','createTexture'])observe(GPUDevice.prototype,method,()=>created++);
 for(const method of ['createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync'])observe(GPUDevice.prototype,method,()=>pipelines++);
 for(const method of ['writeTexture','copyExternalImageToTexture'])observe(GPUQueue.prototype,method,()=>uploads++);
 observe(GPUQueue.prototype,'submit',(_,q)=>{
   g.submits++;submissions++;
   const t=performance.now();
   if(!active&&t-check>=1000){check=t;active=true;q.onSubmittedWorkDone().then(()=>{active=false;queueMs=+(performance.now()-t).toFixed(2)},()=>active=false)}
 });
 const flush=()=>{if(marks.length){console.log('FRAMES '+JSON.stringify(marks));marks=[]}};
 self.markFrame=(seq,elapsed,fresh)=>{
   const end=performance.now(),dt=end-last;
   g.frames++;g.sequence=seq;g.elapsed=elapsed;
   marks.push([Math.round(performance.timeOrigin+end),+elapsed.toFixed(3),seq,last?+dt.toFixed(2):0,+(end-self.drawStart).toFixed(2),+fresh,created,uploads,pipelines,queueMs,+work.toFixed(2),+longest.toFixed(2),job,opportunities,writes,submissions]);
   longest=work=opportunities=writes=submissions=0;job='';
   if(marks.length>=60||dt>55)flush();
   last=end;created=uploads=pipelines=0;queueMs=null;
 };
 self.flushFrames=flush;
}
function drawHooks(source){
 const job=/function [\w$]+\(([\w$]+),([\w$]+),[\w$]+\)\{const [\w$]+=[\w$]+\(\);try\{return [\w$]+\(\)\}finally\{const ([\w$]+)=[\w$]+\(\)-[\w$]+;(?=[\w$]+>[\w$]+\.resourceJobMaxMs)/;
 if(!job.test(source))throw Error('Missing resource timing site');
 source=source.replace(job,(prefix,kind,stage,ms)=>prefix+'globalThis.profileResource('+kind+','+stage+','+ms+');');
 const start=/("awaiting-prepared-frame";try\{)/;
 const submit=/if\(([\w$]+)&&!([\w$]+)\.firstUseTracked\)/;
 const clock=source.match(/\.firstUseTracked=!0\}.{0,230}?clockElapsed:([\w$]+),/)?.[1];
 if(!clock||!start.test(source)||!submit.test(source))throw Error('Missing draw observation site');
 const memory=process.argv.includes('--memory')?observeMemory.toString():'';
 return '('+gpuObserver+')('+memory+');\n'+source.replace(start,'$1globalThis.opportunity();globalThis.drawStart=performance.now();').replace(submit,
  (s,submitted,frame)=>submitted+'&&globalThis.markFrame('+frame+'.sequence,'+clock+',!'+frame+'.firstUseTracked);'+s);
}
function observeGame(source){
 // The fresh-world Worker supplies Date.now for the new game's seed.
 if(!process.env.WG_SEED)return source;
 return source.replace(/seed:([\w$]+)=Date.now\(\),slotId:/,(_,v)=>'seed:'+v+'='+Number(process.env.WG_SEED)+',slotId:');
}
function instrument(code){
 const replace=(rx,fn)=>{if(!rx.test(code))throw Error('Missing hook '+rx);code=code.replace(rx,fn)};
 if(!sample)replace(/startupSuspended:[\w$]+=!1,now:[\w$]+=\(\)=>performance\.now\(\),schedule:/,s=>s.replace('performance.now()','(globalThis.testTime??performance.now())'));
 replace(/const ([\w$]+)=await ([\w$]+)\.start\(\);if\(([\w$]+)\)return;([^;]{0,120})\.message\(\{kind:"started"/,(s,r,rt)=>'globalThis.host='+rt+';'+s);
 replace(/if\(([\w$]+)\.session!==[\w$]+\|\|\1\.sequence!==[\w$]+\+1\)throw Error\("Host publication out of order"\);/,(s,m)=>s+'globalThis.onResult?.('+m+');');
 if(!sample)replace(/captureClockSegments:([\w$]+),client:([\w$]+),world:/,s=>'stepSeconds:.1,maxBatchSteps:64,'+s);
 replace(/function [\w$]+\(([\w$]+),\{lostWorker:.*?=\{\}\)\{/, (s,e)=>s+'console.error("HOSTFAIL "+'+e+'.stack);');
 return 'globalThis.onResult=r=>{if(r.snapshot)globalThis.observed=r.snapshot;};\n'+code;
}
try{
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu',...(uncapped?['--disable-frame-rate-limit','--disable-gpu-vsync']:[])]});
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 let host,draw;
 const log='.cache/frames-'+Date.now()+'.jsonl';
 console.log('TRACE',log);
 console.log('MODE',{uncapped,sample});
 page.on('response',r=>{if(/preview.glb|\.bin$|\.wasm/.test(r.url()))console.log('ASSET',Date.now(),r.status(),new URL(r.url()).pathname)});
 page.on('crash',()=>console.error('CRASH'));
 await page.addInitScript(()=>{
   const post=Worker.prototype.postMessage;
   const pending=new WeakSet();
   Worker.prototype.postMessage=function(){
     if(!pending.has(this)){pending.add(this);this.addEventListener('message',e=>{if(/failed|error|fault|lost/i.test(e.data?.kind)||e.data?.error||e.data?.message)console.warn('worker '+JSON.stringify(e.data).slice(0,600))})}
     return post.apply(this,arguments)
   };
 });
 page.on('worker',w=>{const name=new URL(w.url()).pathname;if(name.includes('worker-runtime-host-'))host=w;if(name.includes('webgpu-draw-worker-'))draw=w;console.log('worker',name.slice(0,82))});
 page.on('pageerror',e=>console.log('ERROR',e.stack?.slice(0,380)));
 page.on('console',m=>{if(m.text().startsWith('FRAMES ')){appendFileSync(log,m.text().slice(7)+'\n');return}if(['warning','error'].includes(m.type())||m.text().startsWith('PILOT'))console.log(m.type(),m.text().slice(0,1180))});
 await page.route(/\/assets\/(?:worker-runtime-host|webgpu-draw-worker|simulation-authority-worker|fresh-worker-bootstrap-worker)-[^/]+\.js$/,async route=>{
  const path=new URL(route.request().url()).pathname;
  const source=readFileSync(outDir+path,'utf8');
  await route.fulfill({response:await route.fetch(),contentType:'text/javascript',body:path.includes('runtime-host')?instrument(source):path.includes('webgpu-draw-worker')?drawHooks(source):observeGame(source)});
 });
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#native-menu,#wild-ui[data-screen="home"]',{timeout:60000});
 const menu=page.frameLocator('#native-menu'),wild=await page.locator('#wild-ui').count();
 const choose=async (screen,focus)=>{
  const canvas=page.locator('#wild-ui[data-screen="'+screen+'"]');
  await canvas.waitFor({timeout:40000});
  if(focus)await page.waitForFunction(id=>document.querySelector('#wild-ui')?.dataset.focus===id,focus,{timeout:40000});
  await canvas.press('Enter');
 };
 if(process.env.WG_CONTINUE){
  const text=readFileSync(process.env.WG_CONTINUE,'utf8');
  const {slotId,seed,elapsed,completedNights}=JSON.parse(text);
  console.log('CONTINUE',JSON.stringify({slotId,seed,elapsed,completedNights}));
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
  if(wild){
   await page.locator('#wild-ui').press('ArrowUp');
   await choose('home','continue');
   await choose('continue','load-'+slotId);
  }else{
   await menu.locator('#hot-continue').click({timeout:50000});
   await menu.locator('[data-production-save="'+slotId+'"]').click({timeout:40000});
  }
 }else if(wild){
  await choose('home','new');
  await choose('biome');
  await choose('culture');
 }else{
  await menu.locator('#hot-new').click({timeout:50000});
  const selector=menu.frameLocator('#panel iframe');
  await selector.locator('#confirmButton[aria-label]').waitFor({state:'visible',timeout:40000});
  await selector.locator('#confirmButton').press('Enter');
  await selector.locator('#app[data-step="culture"] #confirmButton').press('Enter',{timeout:20000});
 }
 console.log('accepted',Date.now());page.on('requestfailed',r=>console.log('FAILED',r.url().slice(-100),r.failure()));
 await page.waitForSelector('#stage[aria-busy="false"] canvas.qa-webgpu-world',{timeout:125000});
 console.log('READY',Date.now());
 const gpu=()=>draw.evaluate(()=>{self.flushFrames?.();return self.framesSeen}).catch(e=>({lost:e.message}));
 console.log('GPU',JSON.stringify(await gpu()));
 await page.evaluate(()=>{
   const link=self.crewChannel=new BroadcastChannel('hire');
   link.onmessage=({data})=>{
    const timer=setInterval(()=>{
      if(!document.getElementById('hireConfirm'))return;
      clearInterval(timer);
      document.querySelector('[data-hire="clear"]').click();
      const plus=Array.from(document.querySelectorAll('[data-crew-step][data-delta="1"]')).at(-1);
      for(let j=0;j<data;j++)plus.click();
      document.getElementById('hireConfirm').click();
    },40);
   };
 });
 const bundle=await build({stdin:{contents:readFileSync(new URL('./webgpu-campaign-player.mjs',import.meta.url),'utf8'),resolveDir:resolve('tools/guardian')},bundle:true,write:false,platform:'browser',format:'iife',define:{'import.meta.env.DEV':'false'}});
 await host.evaluate('globalThis.realTimeSample='+sample+';'+bundle.outputFiles[0].text+'\n;true;');
 let n=0,stuck=0,last,lastDay=0,memoryDay=0;
 while(true){
 await page.waitForTimeout(1800);
 await skipCampaignCinematic(page);
 const q=await host.evaluate(()=>{const s=JSON.parse(self.observed);return {day:s.day,elapsed:s.elapsed,completed:s.completedNights,pauses:s.pauses,tutorial:s.tutorial?.reading,issue:self.issue,done:self.done,result:s.result,status:self.host.status()}});
 if(q.elapsed===last)stuck++;else stuck=0;last=q.elapsed;
 const device=await gpu();
 if(process.argv.includes('--memory')&&(q.day>memoryDay||q.done||q.issue)){
   console.log('MEMORY',q.day,Date.now(),JSON.stringify(await draw.evaluate(()=>self.resourceCensus())));
   memoryDay=q.day;
 }
 if(n++%2===0||q.issue||q.done||stuck>2)console.log('AUDIT',JSON.stringify({at:Date.now(),...q,gpu:device}));
 if(q.done||q.issue||stuck===3)await page.screenshot({path:log+'.png'});
 if(saveDir&&q.day>lastDay){
   lastDay=q.day;
   // Read only the ordinary autosave from this isolated browser context.
   const snapshot=await page.evaluate(()=>new Promise(resolve=>{
     const open=indexedDB.open('wild-guardians-saves',1);
     open.onerror=()=>resolve(null);
     open.onsuccess=()=>{
       const db=open.result;
       if(!db.objectStoreNames.contains('slots')){db.close();resolve(null);return;}
       const request=db.transaction('slots','readonly').objectStore('slots').getAll();
       request.onsuccess=()=>resolve(request.result.at(-1)?.primary);
       request.onerror=()=>resolve(null);
       db.close();
     };
   }));
   if(typeof snapshot==='string')writeFileSync(resolve(saveDir,'day-'+q.day+'.json'),snapshot);
 }
 if(device.lost||device.errors?.length||device.info?.fallback||device.info?.vendor==='google')throw Error('Lost or invalid hardware Draw');
 if(sample&&q.elapsed>=70){console.log('SAMPLE',JSON.stringify(device));break}
 if(stuck===3)console.log('PAGE',await page.evaluate(()=>document.body.innerText.slice(0,480)));
 if(q.issue||q.done||stuck>16){
   // Per-run counters restart on Continue. The campaign count survives in the save.
   const total=await host.evaluate(()=>({...self.metrics,awakenings:JSON.parse(self.observed).awakenings?.total}));
   console.log('TOTAL',JSON.stringify(total));
   if(q.issue||!q.done||q.result!=='victory'||q.completed!==100||!device.frames||!device.info||
      !total.events.GuardianMagicHit||!(total.awakenings>0)||total.duplicates.length)throw Error('Pilot interrupted or incomplete');
   break;
 }
 }
}catch(e){console.error(e);process.exitCode=1;console.log('body',await browser.contexts()[0]?.pages()[0]?.evaluate(()=>document.body.innerText.slice(-700)).catch(()=>null))}finally{await browser?.close();server.httpServer.close();}
