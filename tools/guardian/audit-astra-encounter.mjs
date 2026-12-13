import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createServer} from 'vite';

import {gunzipSync,brotliDecompressSync} from 'node:zlib';
import {copyNativeEncounterCheckpoint} from '../../src/simulation/native-encounter-checkpoint.js';
const gate=process.env.QA_GATE==='1';
const gateStrike=process.env.QA_WAVE_GATE_STRIKE==='1';
const riverCenter=process.env.QA_RIVER_CENTER==='1';
const centers=riverCenter||process.env.QA_WAVE_CENTERS==='1';
const collapse=process.env.QA_WAVE_COLLAPSE;
const savedPhase=process.env.QA_CENTER_PHASE;
if(riverCenter&&(savedPhase||collapse!==undefined))throw Error('Use one center fixture');
if(savedPhase&&(!centers||collapse!==undefined||!['collapsing','ruined'].includes(savedPhase)))
  throw Error('Choose a saved phase of the wave after a center fell');
if(collapse!==undefined&&(!centers||!['0','1','both'].includes(collapse)))throw Error('Choose a center index for the saved wave');
const restoredWave=centers||gateStrike||process.env.QA_RESTORE_WAVE==='1';
const enclosure=!!restoredWave||process.env.QA_ENCLOSURE==='1';
if(gate&&enclosure)throw Error('Choose a single fixture');
const liveEnclosure=enclosure&&!restoredWave;
const cancelRig=process.env.QA_CANCEL_RIG==='1';
if(cancelRig&&!enclosure)throw Error('Use an enclosure fixture to test retirement');
const mixed=process.env.QA_WAVE_MIXED==='1';
const requestCut=process.env.QA_LOSE_WAVE_REQUEST;
if(requestCut&&(!['opening','retarget'].includes(requestCut)||mixed||cancelRig))throw Error('Use one wave request cut');
const retarget=requestCut==='retarget';
const waiting=!!requestCut||mixed||process.env.QA_WAVE_WAIT==='1';
const menuCamera=waiting&&process.env.QA_FREE_CAMERA==='1';
const nearCamera=!!requestCut||waiting&&process.env.QA_NEAR_CAMERA==='1';
if(nearCamera&&menuCamera)throw Error('Use either a fixed or a live camera');
if(waiting&&(gate||enclosure))throw Error('Choose a single wave fixture');
const wave=gate||enclosure||waiting||process.env.QA_WAVE==='1';
const fixture=JSON.parse(brotliDecompressSync(readFileSync('tests/fixtures/desert-farm-birth-v7-v11.json.br')));
const threads = Number(process.env.QA_RETREAT_THREADS ?? 0);
const expected=wave?JSON.parse(gunzipSync(readFileSync(waiting?'tests/fixtures/savanna-pressure-wait.json.gz':riverCenter?'tests/fixtures/gran-rio712-pressure-center-strike.json.gz':centers?'tests/fixtures/savanna712-pressure-'+(savedPhase||'centers')+'.json.gz':gateStrike?'tests/fixtures/gran-rio712-pressure-gate-strike.json.gz':restoredWave?'tests/fixtures/desert-pressure-wall-strike.json.gz':gate?'tests/fixtures/gran-rio712-returning-peer.json.gz':
 enclosure?'tests/fixtures/desert-pressure-enclosure.json.gz':'tests/fixtures/desert-pressure-purchased.json.gz'))):fixture.at(-1);
// The regression buys the second center and applies pre-existing damage before birth.
// The regression checks full snapshot equality with this input, including the native checkpoint.
// Same checkpoint with the distant plant still alive during the purchase.
if(retarget)for(const p of expected.plants.filter(p=>Math.hypot(p.x-8,p.z+4)>5)
 .sort((a,b)=>b.x-a.x||b.z-a.z).slice(0,3))p.alive=true;
if(mixed){
 const crop=expected.plants.find(p=>p.id==='plant-61');
 assert(crop&&!crop.alive);
 crop.alive=true;
}
if(collapse==='both'){for(const center of expected.structures)center.hp=140;}
else if(collapse!==undefined)expected.structures[Number(collapse)].hp=140;
const authority=expected.workerNativeAuthorityCheckpoint;
if(!wave&&!process.env.QA_HISTORICAL)authority.encounter=copyNativeEncounterCheckpoint(authority.encounter);
const output=process.env.QA_OUTPUT;
if(!output)throw Error('Set QA_OUTPUT to a new receipt path');


// QA only. Time actual pass boundaries on the Draw device, without waiting
// for readback on the presentation path. Drop a sample if all slots are busy.
function makeFrameSampler(device,metrics){
 const slots=[];
 const timing=metrics.astra={samples:[],dropped:0,skippedPasses:0,errors:[],supported:device.features.has('timestamp-query')};
 let active;
 function allocate(){
  const slot={querySet:device.createQuerySet({type:'timestamp',count:128}),
   scratch:device.createBuffer({size:1024,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),
   read:device.createBuffer({size:1024,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})};
  slots.push(slot);
  return slot;
 }
 return {
  begin(time){
   active=null;
   if(!timing.supported||!Number.isFinite(time)||time<21.06-1e-6)return;
   active=slots.find(slot=>!slot.busy)??(slots.length<4?allocate():null);
   if(active)active.used=0;
   else timing.dropped++;
  },
  pass(descriptor){
   if(!active)return;
   if(descriptor.timestampWrites||active.used>=128){timing.skippedPasses++;return;}
   descriptor.timestampWrites={querySet:active.querySet,beginningOfPassWriteIndex:active.used++,endOfPassWriteIndex:active.used++};
  },
  end(time,frame){
   const slot=active;active=null;
   if(!slot?.used)return;
   const {querySet,scratch,read,used}=slot;
   const encoder=device.createCommandEncoder();
   encoder.resolveQuerySet(querySet,0,used,scratch,0);
   encoder.copyBufferToBuffer(scratch,0,read,0,used*8);
   device.queue.submit([encoder.finish()]);
   slot.busy=true;
   read.mapAsync(GPUMapMode.READ).then(()=>{
    const stamps=new BigUint64Array(read.getMappedRange(),0,used);
    let work=0;
    for(let i=0;i<used;i+=2){
     if(!stamps[i]||stamps[i+1]<stamps[i])throw Error('Invalid timestamp sample');
     work+=Number(stamps[i+1]-stamps[i])/1e6;
    }
    timing.samples.push({time,frame,passes:used/2,work,span:Number(stamps[used-1]-stamps[0])/1e6});
   }).catch(error=>timing.errors.push(String(error))).finally(()=>{read.unmap();slot.busy=false;});
  }
 };
}
function instrumentHost(source){
 const change=(from,to)=>{
  assert.equal(source.split(from).length,2,from);
  source=source.replace(from,()=>to);
 };
 change('  function encodeCommandBuffer(buffer, replay = false) {',
  '  const sampler=('+makeFrameSampler.toString()+')(device,metrics);\n  function encodeCommandBuffer(buffer, replay = false) {');
 change('        const pass = encoder[command.method](descriptor);',
  '        sampler.pass(descriptor);\n        const pass = encoder[command.method](descriptor);');
 change('      const gateDrawn=gateUniforms?new Set():null;',
  '      const gateDrawn=gateUniforms?new Set():null;\n      sampler.begin(clockElapsed);');
 change('      // Publish input witnesses only after',
  '      sampler.end(clockElapsed,metrics.nativeFrames+1);\n      // Publish input witnesses only after');
 return source;
}

const path = 'src/app/main.js';
process.env.VITE_PRESENTATION_BACKEND = 'webgpu-worker';
process.env.VITE_WEBGPU_REMOTE_DRAW = 'true';
process.env.VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE = 'true';
let js = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
function replace(source, replacement) {
  assert.equal(js.split(source).length, 2, source);
  js = js.replace(source, () => replacement);
}
replace('const onConfirmedEvents=(events,settlements=[])=>{', `const onConfirmedEvents=(events,settlements=[])=>{
  if(owner===world&&ownerState===state) for(const event of events)
    if(['RaidSpawned','StructureHit','StructureRuined','WorkerHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(event.type)||${waiting}&&event.type==='AnimalLogicalMiss'||${gateStrike}&&event.type==='TutorialMessageStarted') window.qaRetreatRecord('event',event);
`);
const startup='if(startup)await publishEncounterMotionStartup({...startup,client:gpuClient,isCurrent});';
const forceLoss=process.env.QA_LOSE_DRAW==='1';
const loseDepartures=process.env.QA_LOSE_DEPARTURES==='1';
if(loseDepartures&&(!riverCenter||forceLoss||cancelRig))throw Error('Use the regional wave alone for loss before departure');
if(wave&&forceLoss&&!restoredWave)throw Error('Wave loss requires a saved wave');
if(wave&&process.env.QA_TIMESTAMPS)throw Error('Timing probes require the encounter fixture');
const loseOnSubmit=`
 if(!autoRecovery)throw Error('Missing auto-recovery');
 gpuClient.loseDeviceForQa();
 const until=performance.now()+15000;
 while(!autoRecovery.pendingRecovery()&&performance.now()<until&&owner.webGpuWorld?.client===gpuClient)
  await new Promise(resolve=>setTimeout(resolve,10));
 await autoRecovery.pendingRecovery();
 const replacement=owner.webGpuWorld?.client;
 if(!replacement||replacement===gpuClient)throw Error('Original Draw was not replaced');
 const first=(await replacement.inspect()).drawExecution.consumer.qaFirstFrame;
 await window.qaRetreatRecord('replacement',first);
`;
replace(startup, "if(startup){const submitted=await publishEncounterMotionStartup({...startup,client:gpuClient,isCurrent});await window.qaRetreatRecord('startup',submitted);"+(forceLoss?loseOnSubmit:'')+"}");
const loseRequest=loseDepartures||!!requestCut;
if(loseRequest)js+=`
 window.qaLoseDepartures=async()=>{
  const owner=world,gpuClient=owner.webGpuWorld.client,autoRecovery=owner.autoGpuRecovery;
  const {wave,gpuErrors}= (await gpuClient.inspect()).drawExecution.consumer;
  await window.qaRetreatRecord("beforeDeparture",{wave,gpuErrors});
  ${loseOnSubmit}
 };`;
if(restoredWave&&forceLoss){
 const installed='installVisualRecovery();\n     return runtime;';
 replace(installed,'installVisualRecovery();if(waveCut){await window.qaRetreatRecord("original",(await gpuClient.inspect()).drawExecution.consumer.nativeRouteFrame);'+loseOnSubmit+'}return runtime;');
}
if(restoredWave)replace("onSky:()=>{stage.classList.add('world-revealing');","onSky:()=>{void owner.webGpuWorld.client.inspect().then(s=>window.qaRetreatRecord('reveal',s.drawExecution.consumer.nativeRouteFrame));stage.classList.add('world-revealing');");
js += `
window.qaRetreat = {
 state(){return {screen, elapsed:world?.workerRuntime?.status().confirmedElapsed??state?.elapsed,
  authority:world?.workerRuntime?.status(), client:world?.webGpuWorld?.client.status(),
  errors:document.querySelector('.error-banner')?.textContent};},
 backend(){return world?.webGpuWorld?.client.inspect().then(s=>({backend:s.backend,device:s.device}));},
 terminal(){return world?.webGpuWorld?.client.inspect().then(s=>s.drawExecution?.consumer?.nativeRouteFrame);},
 async finish({observeOnly=false}={}){
  // At RaidEnded the returning worker may already be preparing civil work.
  // Read Host counters without interrupting an unrelated live admission.
  if(!observeOnly)await world.workerRuntime.quiesceNativeIntentProduction();
  const status=await world.webGpuWorld.client.inspect(),d=status.drawExecution.consumer;
  // Match the same simulation interval, excluding startup replays and terminal inspection.
  const playing=time=>time>21.060001&&time<=26.000001;
  const rows=d.samples.filter(s=>d.wave||playing(s.clockElapsed));
  const stats=(key,values=rows)=>{
    const a=values.map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b);
    return {n:a.length,p50:a[Math.floor(a.length*.50)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)};
  };
  const timing=d.astra,frames=timing?.samples.filter(s=>playing(s.time));
  return {wave:d.wave,gpu:timing&&{...timing,workMs:stats('work',frames),spanMs:stats('span',frames)},
    resourceJobMaxMs:d.resourceJobMaxMs,drawMs:stats('drawMs'),intervalMs:stats('intervalMs'),gpuErrors:d.gpuErrors,nativeFrames:d.nativeFrames,
    packets:d.packets,queueWrites:d.queueWrites,replayFrames:d.replayFrames};
 }
};
`;
const server = await createServer({
  cacheDir: '.cache/astra-vite-v12',
  server: {host:'127.0.0.1',port:5314,strictPort:true,hmr:false},
  optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js',
   'three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},
  plugins:[{name:'retreat-continue-qa',enforce:'pre',transform(_code,id) {
    const pathname=id.replaceAll('\\','/').split('?')[0];
    if(pathname.endsWith('/'+path))return js;
    if(liveEnclosure&&pathname.endsWith('/src/world/wild-engine/spatial-intent-bridge.js')){
      const phase="if(status!==1||!raidFlight||state.raid!==raidFlight.raid)return status;";
      assert(_code.includes(phase));
      return 'const qaBlocks=new Map();\n'+_code.replace(phase,`
        if(initial&&peers.length&&status===0){
          const conflict=Array.from(new Float64Array(wasm.memory.buffer,wasm.nav_intent_route_reservation_result_ptr(),6));
          const key=conflict.slice(0,3).join();
          if(qaBlocks.get(actor)!==key){
            qaBlocks.set(actor,key);
            console.info('qa-block '+JSON.stringify({actor,body:initial.body,x:initial.x,z:initial.z,at:state.elapsed,conflict}));
          }
        }
      `+phase);
    }
    if(loseRequest&&pathname.endsWith('/src/rendering/webgpu-world-surface.js')){
      const rig='if(crop){const support=terrainSupport.prepareAnimalCrop(';
      assert.equal(_code.split(rig).length,2);
      return _code.replace(rig,`
        if(recoveryHold===null&&crop===26&&!globalThis.qaLossRequested&&(${retarget?
          "resources.reference.purpose==='center'&&state.structures.some(s=>s.kind==='center'&&s.status==='collapsing')":
          requestCut?"resources.reference.worldBoundary.ticket>1&&resources.reference.purpose==='center'":
          "resources.reference.purpose==='retreat'"})){
          globalThis.qaLossRequested=true;
          console.info('qa-pending '+JSON.stringify({...resources.reference,live:state.raid.animals.filter(a=>a.status!=='gone').map(a=>a.id)}));
          // Allow the interrupted job to unwind even when disposal waits on it.
          await new Promise(resolve=>{
            const timeout=setTimeout(resolve,2400);
            controller.signal.addEventListener('abort',()=>{clearTimeout(timeout);resolve();},{once:true});
          });
          controller.signal.throwIfAborted();
        }
      `+rig);
    }
    if((cancelRig||liveEnclosure||waiting)&&pathname.endsWith('/src/rendering/webgpu-world-surface.js')){
      // Observe visible meshes during recording. Correlate with submitted
      // sequences below, since recording alone need not reach the device.
      let source=_code;
      if(liveEnclosure||waiting){
        const render='try{renderer.render(scene,camera);}finally{crops?.endMainDraw();}';
        assert(_code.includes(render));
        source='const qaRosters=new Set();\n'+_code.replace(render,`
      try{
        const actors=state.raid?.animals??[],sequence=remoteGpu?.recordingSequence;
        const watch=actors.length===${waiting?11:4}&&sequence&&qaRosters.size<128;
        const rows=[],restore=[];
        if(watch)for(const {id,x,z} of actors){
          const root=roster?.get(id)?.root;
          const row={id,x,z,visible:!!root?.visible,drawn:0};rows.push(row);
          root?.traverseVisible(obj=>{if(obj.isMesh){
            const fn=obj.onBeforeRender;
            obj.onBeforeRender=function(...args){if(args[2]===camera)row.drawn++;return fn.apply(this,args);};
            restore.push(()=>{obj.onBeforeRender=fn;});
          }});
        }
        try{renderer.render(scene,camera);}finally{for(const undo of restore)undo();}
        if(watch){
          const key=Math.floor(state.elapsed)+":"+rows.map(r=>Number(r.visible)+'-'+r.drawn).join();
          if(!qaRosters.has(key)){qaRosters.add(key);console.info('qa-roster '+JSON.stringify({sequence,at:state.elapsed,rows}));}
        }
      }finally{crops?.endMainDraw();}
      `);
      }
      if(!cancelRig)return source;
      // Stall one real preparation, leaving the client's deadline and retry
      // policy untouched. Keep its stream held until the retry reaches Surface.
      const claim='const resources=copyNativeAnimalCropProposal(input,kind);';
      const rig='if(crop){const support=terrainSupport.prepareAnimalCrop(';
      assert(_code.includes(claim)&&_code.includes(rig));
      return 'let qaRetiring=null;\n'+source.replace(claim,`
        if(kind===26&&qaRetiring&&qaRetiring.resume&&nativeGateProposal?.controller?.signal.aborted){
          const {actorId,worldBoundary:b}=input.reference;const minSequence=options.minSequence,applied=stream.status().sequence;
          if(actorId!==qaRetiring.id||b.effectiveTime!==qaRetiring.at||!stream.status().holding)
           throw Error('Retry lost the held source');
          console.info('qa-retry '+JSON.stringify({actorId,ticket:b.ticket,at:b.effectiveTime,minSequence,applied}));
          qaRetiring.resume();
        }
        `+claim).replace(rig,`
        if(crop===26&&!qaRetiring){
          const {actorId,worldBoundary:b}=resources.reference;
          console.info('qa-stall '+JSON.stringify({actorId,ticket:b.ticket,at:b.effectiveTime,minSequence}));
          await new Promise((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(Error('No retry observed in Surface')),18000);
            qaRetiring={id:actorId,at:b.effectiveTime,resume:()=>{clearTimeout(timeout);qaRetiring.resume=null;resolve();}};
          });
          controller.signal.throwIfAborted();
        }
        `+rig);
    }
    if((gate||waiting&&!menuCamera)&&pathname.endsWith('/src/app/early-worker-world-services.js')){
      // Same navigation input as the CPU run, sent via the ordinary camera channel.
      // Rendering still uses the saved camera.
      const point='eye:{...nav.raidView.eye},target:{...nav.raidView.target}';
      assert.equal(_code.split(point).length,2);
      return _code.replace(point,retarget?'eye:{x:19*Math.cos(7*Math.PI/8),z:19*Math.sin(7*Math.PI/8)},target:{x:0,z:0}':nearCamera?'eye:{x:4/7,z:76/7},target:{x:0,z:0}':waiting?'eye:{x:1,z:19},target:{x:0,z:0}':'eye:{x:83+20*Math.cos(85*Math.PI/180),z:20*Math.sin(85*Math.PI/180)},target:{x:83,z:0}');
    }
    if(pathname.endsWith('/src/rendering/remote-webgpu-host.js')){
      let source=process.env.QA_TIMESTAMPS?instrumentHost(_code):_code;
      if(forceLoss||wave){
        const point='      metrics.nativeFrames++;';
        assert.equal(source.split(point).length,2);
        source=source.replace(point,point+(wave?`
        if(submitted){
          if(${forceLoss||loseRequest}&&!metrics.qaFirstFrame)metrics.qaFirstFrame={frame:metrics.nativeFrames,held:active.metadata.recoveredStationaryCropWave,...nativeRouteFrame};
          const refs=nativeRouteFrame.bindings.filter(b=>b.nativeAnimalCrop&&b.semantic==="relative");
          metrics.wave??={seen:{},peak:0};
          const home=nativeRouteFrame.bindings.find(b=>b.nativeHome&&b.semantic==="relative");
          if(home){
            const h=home.nativeHome;
            const row={frame:metrics.nativeFrames,actor:h.actorId,body:h.bodyId,age:home.relativeTime,time:nativeRouteFrame.clockElapsed};
            metrics.wave.home??=row;
            if(refs.length)metrics.wave.shared??={...row,animalBody:refs[0].nativeAnimalCrop.bodyId};
          }
          if(${liveEnclosure}&&refs.length===3||${waiting}&&refs.length){
            metrics.wave.submitted??={};
            metrics.wave.submitted[active.sequence]??=refs.map(b=>b.nativeAnimalCrop.actorId);
          }
          metrics.wave.peak=Math.max(metrics.wave.peak,refs.length);
          for(const b of refs){
            const r=b.nativeAnimalCrop;
            metrics.wave.seen[r.worldBoundary.ticket]??={frame:metrics.nativeFrames,actor:r.actorId,
              body:r.bodyId,kind:r.kind,purpose:r.purpose,age:b.relativeTime,time:nativeRouteFrame.clockElapsed};
          }
        }`:'\n      if(submitted&&!metrics.qaFirstFrame)metrics.qaFirstFrame={frame:metrics.nativeFrames,...nativeRouteFrame};'));
      }
      return source;
    }
  }}]
});
const {chromium} = createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
const receipt = {gate,wave,enclosure,version:wave?authority.version:authority.encounter.version,threads,expected:expected.elapsed,stage:'start',observations:[],errors:[],http:[],console:[]};
let browser,page;
try {
  server.middlewares.use((req,res,next)=>{res.on('finish',()=>{if(res.statusCode>=400)receipt.http.push([res.statusCode,req.url]);});next();});
  await server.listen();
  browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-webgpu']});
  const cdp = await browser.newBrowserCDPSession();
  const system = await cdp.send('SystemInfo.getInfo');
  receipt.gpu = system.gpu.devices;
  assert(receipt.gpu.some(d=>d.vendorId===0x10de), JSON.stringify(receipt.gpu));
  page = await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1,reducedMotion:'reduce'});
  page.on('pageerror',error=>receipt.errors.push(String(error.stack??error)));
  page.on('console',message=>{
    const row=/^qa-(stall|retry|block|roster) (.+)$/.exec(message.text());
    if(row){receipt.observations.push({kind:row[1],details:JSON.parse(row[2]),at:Date.now()});}
  });
  page.on('console',message=>{if(['warning','error'].includes(message.type())&&receipt.console.length<50) receipt.console.push([message.location(),message.text()]);});
  page.on('response',response=>{if(response.status()>=400) receipt.http.push([response.status(),response.url()]);});
  await page.exposeFunction('qaRetreatRecord',(kind,details)=>{receipt.observations.push({kind,details,at:Date.now()});console.log(kind,details.frame??details.type);});
  if(loseRequest)page.on('console',message=>{
    if(receipt.pending||!message.text().startsWith('qa-pending '))return;
    receipt.pending=JSON.parse(message.text().slice(11));
    page.evaluate(()=>window.qaLoseDepartures()).catch(error=>receipt.errors.push(error.message));
  });
  receipt.stage='seed';
  await page.goto('http://127.0.0.1:5314/?wildEngineThreads='+threads+'&qa-worker-game&qa-worker-diagnostics&qa-webgpu-world&qa-webgpu-picking&qa-webgpu-causal-input&qa-water-view',{waitUntil:'domcontentloaded'});
  const slot = await page.evaluate(async fixture=>{
    const {BrowserSaveRepository}=await import('/src/persistence/browser-saves.js');
    const {deserialize}=await import('/src/persistence/snapshots.js');
    const {WILD_ENGINE_WORLD_VERSION}=await import('/src/world/wild-engine/world-version.js');
    const state=deserialize(JSON.stringify(fixture));
    state.wildEngineWorldVersion??=WILD_ENGINE_WORLD_VERSION;
    await new BrowserSaveRepository(localStorage).save(state);
    return state.slotId;
  },expected);
  const menu = page.frameLocator('#native-menu');
  await menu.locator('#hot-continue').click({timeout:40000});
  await menu.locator('[data-production-save="'+slot+'"]').click({timeout:40000});
  receipt.stage='Continue';
  console.log('Continue',receipt.version,threads,expected.elapsed);
  const start = Date.now();receipt.clicked=start;
  function startupFrame(){return receipt.observations.find(row=>row.kind==='startup')?.details;}
  for(;;) {
    receipt.last = await page.evaluate(()=>window.qaRetreat?.state());
    if(receipt.last?.authority?.fault||receipt.errors.length||receipt.last?.errors) {
      throw Error(receipt.last?.authority?.fault??receipt.errors[0]??receipt.last.errors);
    }
    if(requestCut&&receipt.observations.some(row=>row.kind==='replacement')&&
       receipt.last.elapsed>receipt.pending.worldBoundary.effectiveTime+.1)break;
    const pair = startupFrame();
    if(!requestCut&&receipt.last.screen==='game'&&(wave?receipt.observations.some(o=>o.details.type==='RaidEnded'):pair&&receipt.last.elapsed>=26)) break;
    assert(Date.now()-start<(waiting?580000:wave?260000:130000), JSON.stringify(receipt.last).slice(0,512));
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  receipt.stage='validate';
  receipt.backend=await page.evaluate(()=>window.qaRetreat.backend());
  assert.equal(receipt.backend.backend,'WebGPU');
  assert.equal(receipt.backend.device.adapter.vendor,'nvidia');
  if(requestCut) {
    // This probe ends after the recovered group resumes. Other probes
    // verify the full raid and retirement, without forcing a loss here.
    const first=receipt.observations.find(row=>row.kind==='replacement')?.details;
    assert.equal(first?.frame,1);
    assert.equal(first.clockElapsed,receipt.pending.worldBoundary.effectiveTime);
    assert.equal(first.held.at,first.clockElapsed);
    const req=first.held.pending.find(q=>q.actorId===receipt.pending.actorId);
    for(const k of ['bodyId','requestSequence','x','z','yaw','phase','targetX','targetZ'])assert.equal(req[k],receipt.pending[k],k);
    const active=new Set(first.bindings.flatMap(b=>b.nativeAnimalCrop?[b.nativeAnimalCrop.actorId]:[]));
    assert(active.size>0);
    const ids=[...active,...first.held.pending.map(q=>q.actorId),...(first.held.waiting?.bodies??[]).map(q=>q.actorId),
      ...first.held.finished.map(q=>q.proof.reference.actorId)];
    const born=receipt.observations.find(row=>row.details.type==='RaidSpawned').details.raidFacts.actors.map(a=>a.id);
    assert.equal(new Set(ids).size,ids.length);
    assert.deepEqual(ids.map(id=>'animal-'+id).sort(),[...receipt.pending.live].sort());
    assert(receipt.pending.live.every(id=>born.includes(id)));
    if(!retarget)assert.equal(ids.length,born.length);
    receipt.terminal=await page.evaluate(()=>window.qaRetreat.terminal());
    assert(receipt.terminal.clockElapsed>first.clockElapsed);
  } else if(wave) {
    await validateWave();
  } else {
    await validateEncounter();
  }
  receipt.stage='passed';
  console.log('Passed',receipt.terminal.sequence,receipt.last.elapsed);
  async function validateWave(){
    if(cancelRig){
      const rows=receipt.observations.filter(o=>['stall','retry'].includes(o.kind));
      assert.deepEqual(rows.map(o=>o.kind),['stall','retry']);
      assert.equal(rows[0].details.actorId,rows[1].details.actorId);
      assert(rows[1].details.ticket>rows[0].details.ticket);
      assert.equal(rows[0].details.at,rows[1].details.at);
    }
    const events=receipt.observations.map(o=>o.details);
    const born=events.filter(e=>e.type==='RaidSpawned');
    const hits=events.filter(e=>e.type==='AnimalLogicalHit'||waiting&&e.type==='AnimalLogicalMiss');
    assert.equal(born.length,restoredWave?0:1);
    const actors=restoredWave?expected.raid.animals:born[0].raidFacts.actors;
    assert.equal(actors.length,waiting?11:gate?1:centers?3:4);
    const spent=a=>a.hitsRemaining-(waiting||collapse==='both'?events.find(e=>e.type==='AnimalRetreating'&&e.targetId===a.id).hitsRemaining:0);
    const budget=actors.reduce((sum,a)=>sum+spent(a),0);
    if(collapse==='both')assert.equal(budget,2);
    assert.equal(hits.length,budget);
    assert.equal(new Set(hits.map(e=>e.attackId)).size,budget);
    if(gate){
      assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
        [['structure-5',100],['structure-5',80]]);
    }else if(enclosure){
      const damage=events.filter(e=>e.type==='StructureHit');
      assert.equal(damage.length,budget);
      if(centers){
        assert.deepEqual(new Set(damage.map(e=>e.targetId)),new Set(expected.structures.filter(s=>s.kind==='center'&&s.status==='intact').map(s=>s.id)));
        assert(damage.every(e=>e.structureHit.kind==='center'));
        const lost=expected.structures[Number(collapse)]?.id;
        const collapsing=expected.structures.filter(s=>s.status==='collapsing').map(s=>s.id);
        assert.deepEqual(events.filter(e=>e.type==='StructureRuined').map(e=>e.targetId),collapse==='both'?expected.structures.map(s=>s.id):lost?[lost]:collapsing);
        if(lost)assert.equal(damage.filter(e=>e.targetId===lost).length,1);
        for(const actor of actors){
          const targets=damage.filter(e=>e.animalId===actor.id).map(e=>e.targetId);
          if(collapse==='both'){
            assert.equal(targets.length,spent(actor));
            assert.deepEqual(targets,actor.id==='animal-64'?['structure-2']:actor.id==='animal-66'?['structure-63']:[]);
            continue;
          }
          const survivor=expected.structures.find(s=>s.id!==lost);
          const expectedHits=Array(actor.hitsRemaining).fill(actor.targetId===lost?survivor.id:actor.targetId);
          if(lost&&actor.targetId===lost&&damage.find(e=>e.targetId===lost).animalId===actor.id)expectedHits[0]=lost;
          assert.deepEqual(targets,expectedHits);
        }
      }else assert(damage.some(e=>e.structureHit.kind==='wall'));
      const hp=new Map(expected.structures.map(s=>[s.id,s.hp]));
      for(const event of damage){
        assert.equal(event.structureHit.previousHp,hp.get(event.targetId));
        assert(event.structureHit.hp<event.structureHit.previousHp);
        hp.set(event.targetId,event.structureHit.hp);
      }
    }else if(waiting){
      assert.deepEqual(events.filter(e=>e.type==='StructureRuined').map(e=>e.targetId),expected.structures.map(s=>s.id));
      if(mixed)assert(hits.some(e=>e.type==='AnimalLogicalHit'&&e.targetId===expected.plants.find(p=>p.alive).id));
      else assert(hits.some(e=>e.type==='AnimalLogicalMiss'&&e.targetId===expected.structures[0].id));
    }else assert.equal(new Set(hits.map(e=>e.targetId)).size,budget);
    assert.deepEqual(events.filter(e=>e.type==='AnimalRetreating').map(e=>e.targetId).sort(),
      actors.filter(a=>a.status!=='retreating').map(a=>a.id).sort());
    assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
    for(let i=0;i<24;i++){
      receipt.terminal=await page.evaluate(()=>window.qaRetreat.terminal());
      if(receipt.terminal&&!receipt.terminal.bindings.some(row=>row.nativeAnimalCrop))break;
      await page.waitForTimeout(125);
    }
    assert(!receipt.terminal.bindings.some(row=>row.nativeAnimalCrop));
    receipt.metrics=await page.evaluate(observeOnly=>window.qaRetreat.finish({observeOnly}),gate);
    assert.equal(receipt.metrics.gpuErrors,0);
    const {peak,seen,home,shared}=receipt.metrics.wave;
    if(gate){
      assert.equal(home.actor,20);
      assert.equal(home.age,0);
      assert.equal(shared.actor,home.actor);
      assert.equal(shared.body,home.body);
      assert.notEqual(shared.body,shared.animalBody);
      assert(!receipt.terminal.bindings.some(row=>row.nativeHome));
    }
    const submitOrder=(a,b)=>Number(!!a.replacement)-Number(!!b.replacement)||a.frame-b.frame;
    let rows=Object.values(seen);
    if(loseDepartures){
      const before=receipt.observations.find(row=>row.kind==='beforeDeparture').details;
      const frame=receipt.observations.find(row=>row.kind==='replacement').details;
      assert.equal(before.gpuErrors,0);
      assert.equal(frame.frame,1);
      assert.equal(frame.clockElapsed,receipt.pending.worldBoundary.effectiveTime);
      assert(frame.worldBoundary.ticket<receipt.pending.worldBoundary.ticket);
      assert.equal(frame.held.at,frame.clockElapsed);
      assert.equal(frame.held.stationary,true);
      assert.equal(frame.bindings.length,0);
      assert.deepEqual(frame.held.pending.map(req=>'animal-'+req.actorId).sort(),actors.map(a=>a.id).sort());
      assert.equal(rows.length,actors.length);
      assert(Object.keys(seen).every(ticket=>Number(ticket)>receipt.pending.worldBoundary.ticket));
      for(const req of frame.held.pending){
        const body=rows.find(row=>row.actor===req.actorId);
        assert.equal(req.purpose,'retreat');
        assert.equal(body.body,req.bodyId);
        assert.equal(body.purpose,req.purpose);
        if(req.actorId===receipt.pending.actorId){
          for(const k of ['bodyId','requestSequence','x','z','yaw','phase','targetX','targetZ'])
            assert.equal(req[k],receipt.pending[k]);
          assert.equal(body.time,frame.clockElapsed);
        }
      }
      // Frame numbers restart on the new device. Compare order within
      // each device and never credit the old owner with a later submit.
      rows=[...Object.values(before.wave.seen),...rows.map(r=>({...r,replacement:true}))];
    }
    // In this live enclosure, three approaches can coexist. A fourth would
    // collide. Require all four meshes on one submitted frame during that wait.
    if(liveEnclosure){
      assert.equal(peak,actors.length-1);
      const blocks=receipt.observations.filter(o=>o.kind==='block').map(o=>o.details);
      const wait=blocks.find(b=>b.conflict[0]===2&&b.conflict[3]>=b.at);
      assert(wait,'Missing native trajectory conflict');
      const [,,peer]=wait.conflict;
      const first=actor=>rows.filter(r=>r.actor===actor).sort(submitOrder)[0];
      assert.equal(first(peer).body,wait.conflict[1]);
      assert.equal(first(wait.actor).body,wait.body);
      const frame=receipt.observations.filter(o=>o.kind==='roster').map(o=>o.details).find(f=>{
        const active=receipt.metrics.wave.submitted?.[f.sequence];
        const waiting=f.rows.find(s=>s.id==='animal-'+wait.actor);
        return f.at>=wait.at&&f.at<first(wait.actor).time&&active?.includes(peer)&&!active.includes(wait.actor)&&
          waiting?.x===wait.x&&waiting.z===wait.z&&actors.every(a=>f.rows.some(s=>s.id===a.id&&s.visible&&s.drawn>0));
      });
      assert(frame,'No submitted frame of the stationary peer alongside all active owners');
      receipt.waiting={frame,wait,active:receipt.metrics.wave.submitted[frame.sequence]};
      delete receipt.metrics.wave.submitted;
    }else if(waiting){
      // A stationary actor need not own an active route. Check the meshes
      // actually submitted alongside the moving actors, and below verify
      // each body's entire budget, first ages and departure.
      const submitted=receipt.metrics.wave.submitted;
      assert.equal(peak,Math.max(...Object.values(submitted).map(ids=>ids.length)));
      assert(peak>1&&peak<=actors.length);
      const frame=receipt.observations.filter(o=>o.kind==='roster').map(o=>o.details).find(f=>
        submitted[f.sequence]?.length>1&&actors.every(a=>f.rows.some(s=>s.id===a.id&&s.visible&&s.drawn>0)));
      assert(frame,'No submitted frame with all wave bodies');
      receipt.waiting={frame,active:submitted[frame.sequence]};
      if(nearCamera){
        assert(Math.abs(actors[0].spawn.x-.734360954109139)<1e-8);
        const miss=hits.find(e=>e.type==='AnimalLogicalMiss'&&e.targetId===expected.structures[0].id);
        assert(rows.some(r=>'animal-'+r.actor===miss.animalId&&r.kind===26&&r.purpose==='center'&&r.time>miss.simulationTime+.021));
      }
      delete receipt.metrics.wave.submitted;
    }else assert.equal(peak,actors.length);
    if(gateStrike)assert.equal(rows.filter(r=>r.purpose==='gate'&&r.kind===27).length,3);
    if(restoredWave){
      const cut=authority.cropWave;
      assert.equal(cut.version,4);
      const reveal=receipt.observations.find(row=>row.kind==='reveal').details;
      assert.equal(reveal.clockElapsed,cut.at);
      if(forceLoss){
        const original=receipt.observations.find(row=>row.kind==='original').details;
        const replacement=receipt.observations.find(row=>row.kind==='replacement').details;
        assert.equal(replacement.frame,1);
        for(const frame of [original,replacement])assert.equal(frame.clockElapsed,cut.at);
        for(const id of cut.acquired){
          const binding=frame=>frame.bindings.find(b=>'animal-'+b.nativeAnimalCrop?.actorId===id&&b.semantic==='relative');
          const old=binding(original),next=binding(replacement);
          assert.equal(old.relativeTime,0);
          assert.equal(next.relativeTime,0);
          for(const k of ['bodyId','kind','targetId','purpose','endTime'])assert.equal(next.nativeAnimalCrop[k],old.nativeAnimalCrop[k]);
        }
      }
      const recorded=reveal.bindings.filter(b=>b.nativeAnimalCrop&&b.semantic==='relative'&&b.relativeTime===0);
      for(const id of cut.acquired){
        const owner=recorded.find(b=>'animal-'+b.nativeAnimalCrop.actorId===id);
        assert(owner,id);
        if(centers)assert.equal('structure-'+owner.nativeAnimalCrop.targetId,actors.find(a=>a.id===id).targetId);
      }
      const first=rows.slice().sort(submitOrder).slice(0,cut.acquired.length);
      const observed=first.map(r=>'animal-'+r.actor);
      if(forceLoss)assert.deepEqual(observed.sort(),[...cut.acquired].sort());
      else assert.deepEqual(observed,cut.acquired);
      for(const row of first){
        assert.equal(row.time,cut.at);
        const actor=actors.find(a=>a.id==='animal-'+row.actor);
        assert.equal(row.kind,actor.status==='attacking'?27:26);
        if(row.kind===27){
          const hit=hits.find(e=>e.attackId===actor.attackId);
          assert.equal(hit.targetId,actor.targetId);
          const delta=hit.simulationTime-cut.at-actor.attackRemaining;
          assert(delta>=-1e-8&&delta<=.05,JSON.stringify({delta,hit}));
        }
      }
    }
    assert.equal(new Set(rows.map(r=>r.body)).size,actors.length);
    for(const actor of actors){
      const samples=rows.filter(r=>'animal-'+r.actor===actor.id).sort(submitOrder);
      assert.equal(new Set(samples.map(r=>r.body)).size,1);
      assert(samples.every(r=>r.age===0));
      assert.equal(samples.filter(r=>r.kind===27).length,spent(actor));
      assert.equal(samples.at(-1).purpose,'retreat');
      if(enclosure)assert.deepEqual(samples.filter(row=>row.kind===27).map(row=>row.purpose),
        events.filter(e=>e.type==='StructureHit'&&e.animalId===actor.id).map(e=>
          expected.structures.find(s=>s.id===e.targetId)?.gate?'gate':e.structureHit.kind));
      if(gate){
        assert.equal(samples[0].body,shared.animalBody);
        assert.deepEqual(samples.map(s=>s.purpose),['gate','gate','gate','gate','retreat']);
      }
    }
  }
  async function validateEncounter(){
    const submitted = startupFrame();
    assert.equal(submitted.clock.committedThrough,expected.elapsed);
    assert.equal(submitted.clock.paused,true);
    assert.equal(submitted.home.relativeTime,0);
    assert.equal(submitted.animal.relativeTime,0);
    assert.notEqual(submitted.home.nativeHome.bodyId,submitted.animal.nativeAnimalCrop.bodyId);
    assert.equal(submitted.animal.nativeAnimalCrop.kind,26);
    if(forceLoss){
      const first=receipt.observations.find(row=>row.kind==='replacement')?.details;
      assert.equal(first?.frame,1);
      assert.equal(first.clockElapsed,expected.elapsed);
      for(const field of ['nativeHome','nativeAnimalCrop']){
        const previous=(field==='nativeHome'?submitted.home:submitted.animal)[field];
        const next=first.bindings.find(row=>row.semantic==='relative'&&row[field]?.actorId===previous.actorId);
        assert.equal(next?.relativeTime,0);
        assert.equal(next[field].bodyId,previous.bodyId);
        assert(next[field].worldBoundary.ticket>previous.worldBoundary.ticket);
        assert.equal(next[field].endTime,previous.endTime);
      }
    }
    const events = receipt.observations.filter(row=>row.kind==='event').map(row=>row.details);
    assert.deepEqual(events.map(event=>event.type),[...(!authority.encounter.retreat.departure?['AnimalRetreating']:[]),'RaidEnded']);
    const end = submitted.animal.nativeAnimalCrop.endTime;
    assert(events.at(-1).simulationTime >= end && events.at(-1).simulationTime <= end+.020000001);
    for(let tries=0; tries<24; tries++) {
      receipt.terminal = await page.evaluate(()=>window.qaRetreat.terminal());
      if(receipt.terminal?.bindings.some(row=>row.nativeIdleCycle) && !receipt.terminal.bindings.some(row=>row.nativeHome||row.nativeAnimalCrop)) break;
      await new Promise(resolve=>setTimeout(resolve,125));
    }
    assert(receipt.terminal.bindings.some(row=>row.nativeIdleCycle));
    assert(!receipt.terminal.bindings.some(row=>row.nativeHome||row.nativeAnimalCrop));
    receipt.metrics = await page.evaluate(()=>window.qaRetreat.finish());
    assert.equal(receipt.metrics.gpuErrors,0);
    if(process.env.QA_TIMESTAMPS){
      const gpu=receipt.metrics.gpu;
      assert(gpu?.supported&&gpu.workMs.n>0&&receipt.metrics.drawMs.n>0,'Expected timestamp-query samples from the Draw worker');
      assert.deepEqual(gpu.errors,[]);
      assert.equal(gpu.skippedPasses,0);
    }
  }
} catch(error) {
  receipt.failure = String(error.stack??error);
  console.error(receipt.stage, receipt.failure);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  writeFileSync(output, JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
}
