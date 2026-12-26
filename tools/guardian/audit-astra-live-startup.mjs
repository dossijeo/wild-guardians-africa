// Run from the repository root with Edge and PLAYWRIGHT_CORE installed.
// Hold only the Surface module download. The application starts via the menu.
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
const fixture=process.argv[2]??'manglares712-mid-water';
const snapshot=gunzipSync(readFileSync('tests/fixtures/'+fixture+'.json.gz')).toString();
const initial=JSON.parse(snapshot);
assert.equal(initial.wildEngineWorldVersion,1);
const live=!process.argv.includes('--historical'),cancel=process.argv.includes('--cancel');
assert(live||!cancel);
Object.assign(process.env,{VITE_PRESENTATION_BACKEND:'webgpu-worker',VITE_WEBGPU_REMOTE_DRAW:'true',VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE:'true',
 ...(!live?{VITE_HISTORICAL_PRESENTATION_RECOVERY:'true',VITE_HISTORICAL_EVENT_BOUNDARIES:'true'}:{})});
if(live){
 assert.equal(process.env.VITE_HISTORICAL_PRESENTATION_RECOVERY,undefined);
 assert.equal(process.env.VITE_HISTORICAL_EVENT_BOUNDARIES,undefined);
}
let release,blocked=false;
const gate=new Promise(r=>release=r);
const server=await createServer({
 cacheDir:'.cache/astra-vite-live',server:{host:'127.0.0.1',port:5376,strictPort:true,hmr:false},
 optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js','three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},
 plugins:[{name:'observe-startup',enforce:'pre',configureServer(s){s.middlewares.use((req,res,next)=>{
  if(live&&req.url.split('?')[0]==='/src/rendering/webgpu-world-worker.js'){blocked=true;gate.then(next);}
  else next();
 });},transform(code,id){
  if(id.replaceAll('\\','/').split('?')[0].endsWith('/src/rendering/webgpu-world-surface.js'))
   return code.replace('get waterReflectionStatus(){return {','get waterReflectionStatus(){const visible={regions:0,recipes:0,mud:0,masks:0,missing:0};residency?.forEachVisibleGround(({userData:d})=>{visible.regions++;if(d.checkpointMud)visible.recipes++;if(d.mudSurface)visible.mud++;if(d.riverGrassMask)visible.masks++;if(d.unrecordedMudInputs)visible.missing++;});return {visible,');
  if(id.replaceAll('\\','/').split('?')[0].endsWith('/src/app/main.js'))return code.replace('function cancelLoading(failure=null){',"function cancelLoading(failure=null){if(failure)console.error('Load failure '+failure.stack);").replace('function error(message,{silent=false,loadingFailure=false}={}){',"function error(message,{silent=false,loadingFailure=false}={}){console.error('App '+message);")+`
   let opened;
   window.cancelStatus=()=>({screen,closed:opened?.status().closed,canvases:document.querySelectorAll('canvas.qa-webgpu-world').length});
   window.startupStatus=()=>{
    const runtime=world?.workerRuntime??world?.earlyNativeRuntime?.runtime;
    if(runtime)opened=runtime;
    const r=runtime?.status(),client=world?.webGpuWorld?.client;
    return {screen,phase:r?.phase,elapsed:r?.confirmedElapsed,sequence:r?.confirmedSequence,fault:r?.fault,
      busy:r?.busy,queued:r?.queued,steps:r?.pendingSteps,paused:r?.pausedQuiescent,hidden:document.hidden,
      pauses:world?.actorAudio?.pauses,live:world?.liveWorkerScene,viewer:client?.status()?.phase,
      text:document.querySelector('#stage')?.getAttribute('aria-busy')};
   };
   window.loseViewer=async()=>{
    const source=world.webGpuWorld.client,runtime=world.workerRuntime;
    const before=window.startupStatus();
    source.loseDeviceForQa();
    while(world?.webGpuWorld?.client===source)await new Promise(r=>setTimeout(r,25));
    const detached=window.startupStatus();
    await world.autoGpuRecovery.pendingRecovery();
    return {before,detached,after:window.startupStatus(),sameRuntime:runtime===world.workerRuntime,
      blocked:runtime.status().visualDispatchBlocked,canvases:document.querySelectorAll('canvas.qa-webgpu-world').length};
   };
   window.readViewer=async()=>{const started=performance.now(),readStart=window.startupStatus().elapsed,p=await world.webGpuWorld.client.inspect(),d=p.drawExecution?.consumer,readEnd=window.startupStatus().elapsed;
    return {readStart,readEnd,readMs:performance.now()-started,status:window.startupStatus(),ground:p.waterReflection?.visible,vendor:d?.adapterInfo?.vendor,gpuErrors:d?.gpuErrors,observed:d?.observedTime,bindings:d?.observedBindings,
      stationary:p.workers?.stationary,actors:p.actors?.observation,workerReady:p.workers?.ready,frame:d?.frameTime};};
  `;
 }}]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'}),errors=[];
 page.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url());});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,480))});
 page.on('console',m=>{if(m.type()==='error')console.error(m.location().url,m.text().slice(0,650));});
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'domcontentloaded'});
 const slot=await page.evaluate(async snapshot=>{
  const {BrowserSaveRepository}=await import('/src/persistence/browser-saves.js');
  const {deserialize}=await import('/src/persistence/snapshots.js');
  const save=deserialize(snapshot);await new BrowserSaveRepository(localStorage).save(save);return save.slotId;
 },snapshot);
 const menu=page.frameLocator('#native-menu');
 await menu.locator('#hot-continue').click({timeout:40000});
 await menu.locator('[data-production-save="'+slot+'"]').click({timeout:40000});
 const deadline=Date.now()+155000;
 let advanced,last,viewer;
 for(;;){
  const s=await page.evaluate(()=>window.startupStatus?.());
  if(last?.screen==='loading'&&s?.screen==='menu'||!s||s.fault||errors.length||Date.now()>deadline)throw Error('Startup failed '+JSON.stringify({s,blocked,viewer,errors}));
  if(!last||last.screen!==s.screen||last.phase!==s.phase||last.viewer!==s.viewer)console.log('startup',JSON.stringify(s),blocked);
  last=s;
  if(live&&!advanced&&s.elapsed>=initial.elapsed+3){
   assert(blocked);assert.equal(s.viewer,undefined);assert.equal(s.screen,'loading');
   advanced=s;console.log('before Surface',JSON.stringify(advanced));
   if(cancel){
    await page.locator('#loading-cancel').click({timeout:5000});
    await page.waitForFunction(()=>{const s=window.cancelStatus();return s.screen==='menu'&&s.closed&&s.canvases===0;},null,{timeout:5000});
    const cancelled=await page.evaluate(()=>window.cancelStatus());
    release();
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(()=>window.cancelStatus()),cancelled);
    assert.deepEqual(errors,[]);
    console.log('cancelled',JSON.stringify({fixture,initial:initial.elapsed,advanced,cancelled,errors}));
    break;
   }
   release();
  }
  if(s.screen==='game'){
   viewer=await page.evaluate(()=>window.readViewer());
   if(viewer.frame&&(!live||viewer.observed&&viewer.bindings>0))break;
  }
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 if(!cancel){
 assert.deepEqual(errors,[]);assert.equal(viewer.vendor,'nvidia');assert.equal(viewer.gpuErrors,0);
 if(live){assert(last.live&&advanced);assert(viewer.observed.elapsed>=advanced.elapsed);}
 if(live){
  assert(viewer.ground.regions>0);assert.equal(viewer.ground.missing,0);
  if(initial.biome==='manglares'&&process.env.VITE_WEBGPU_MUD_PRESENTATION!=='false'){
   assert.equal(viewer.ground.recipes,viewer.ground.regions);assert(viewer.ground.mud>0);
  }
  if(initial.biome==='gran-rio')assert(viewer.ground.masks>0);
 }
 let loss;
 if(process.argv.includes('--lose')){
  const replaced=await page.evaluate(()=>Promise.race([window.loseViewer(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Live viewer timeout '+JSON.stringify(window.startupStatus()))),125000))]));
  console.log('replacement',JSON.stringify(replaced));
  assert.equal(replaced.after.viewer,'running');
  assert.equal(replaced.after.screen,'game');assert(replaced.sameRuntime);assert(!replaced.blocked);
  assert.equal(replaced.canvases,1);assert(replaced.after.elapsed>replaced.before.elapsed);
  const end=Date.now()+65000;
  let observed;
  do{
   observed=await page.evaluate(()=>window.readViewer());
   if(observed.ground?.regions&&observed.observed?.elapsed>=replaced.detached.elapsed&&observed.bindings>0)break;
   if(Date.now()>end)throw Error('Missing replacement '+JSON.stringify(observed));
   await page.waitForTimeout(100);
  }while(true);
  assert.equal(observed.gpuErrors,0);assert.equal(observed.vendor,'nvidia');assert.deepEqual(errors,[]);
  const samples=[];
  for(let i=0;i<8;i++){
   await page.waitForTimeout(600);
   const p=await page.evaluate(()=>window.readViewer());
   samples.push({from:p.readStart,to:p.readEnd,scene:p.frame?.elapsed,actor:p.observed?.elapsed,
    source:p.actors?.elapsed,bindings:p.bindings,regions:p.ground?.regions,readMs:p.readMs,status:p.status});
   assert.equal(p.gpuErrors,0);
  }
  loss={...replaced,observed,samples};
  console.log('samples',JSON.stringify(samples));
  assert(samples.every(p=>!p.status.fault));
  // Once a pause has propagated to the replacement, the actor clock must
  // stop on the same boundary, including pauses initiated by guidance.
  const tail=samples.slice(-3);
  if(tail.every(p=>p.status.pauses?.length&&p.from===tail[0].from&&p.to===p.from)){
   assert.equal(tail.at(-1).scene,tail[0].from);
   assert.equal(tail.at(-1).actor,tail[0].from);
  }
 }
 console.log('passed',JSON.stringify({fixture,initial:initial.elapsed,advanced,last,viewer,loss,errors}));
 }
}finally{release();await browser?.close();await server.close();}
