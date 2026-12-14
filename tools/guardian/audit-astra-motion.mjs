import {createServer} from 'vite';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const {chromium}=createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_CORE??'.cache/microevent-qa/node_modules/playwright-core'));
const civil=process.argv.includes('--civil'),hosted=process.argv.includes('--hosted');
const barriers=process.argv.includes('--slope')?'slope':process.argv.includes('--barriers');
const workerRoute=process.argv.includes('--worker-route');
const task=process.argv.includes('--water-world')?'water':process.argv.includes('--harvest-world')?'harvest':null;
const carry=process.argv.includes('--carry-raid');
const contact=process.argv.includes('--contact')||process.argv.includes('--contact-gate');
const workerWorld=contact||carry||!!task||process.argv.includes('--worker-world');
const singleRaid=process.argv.includes('--two-gates')?'gates':process.argv.includes('--estuary-crop')?'estuary':false,shield=process.argv.includes('--divert-shield')?'divert':process.argv.includes('--wave-shield')?'wave':process.argv.includes('--civil-shield')?'civil':process.argv.includes('--shield');
const campaign=process.argv.includes('--after-shift')?'shift':process.argv.includes('--evacuation')?'evacuation':process.argv.includes('--campaign');
const fixture=singleRaid==='gates'?'gran-rio712-two-gates-before-first-night':barriers==='slope'?'sabana714-d1-two-paid-workers-before-home':carry?'desierto-carry-moving-gate':campaign==='shift'?'sabana712-after-shift':campaign==='evacuation'?'sabana712-cargo-evacuation':campaign?'sabana712-wave-awakening':civil||shield==='civil'?'sabana714-d3-before-paid-harvest':shield===true?'sabana714-d2-before-hyena-paid-crop-raid':singleRaid?'manglares712-estuary-crop-gate':task==='water'?'manglares712-mid-water':task==='harvest'?'sabana714-mid-harvest':workerWorld||workerRoute?'manglares712-civil-farm-palisade':barriers?'desierto712-two-crops-prehire':'gran-rio712-pressure-center-strike';
let snapshot=gunzipSync(readFileSync('tests/fixtures/'+fixture+'.json.gz')).toString();
if(singleRaid==='gates'&&process.argv.includes('--damaged')){
 const {hitStructure}=await import('../../src/simulation/rules.js');
 const {deserialize,serialize}=await import('../../src/persistence/snapshots.js');
 const game=deserialize(snapshot),gate=game.structures.find(s=>s.gate);
 if(process.argv.includes('--wave')){
  const {planNight}=await import('../../src/simulation/raids.js');
  while(game.day<6){game.day++;game.nightPlan=null;planNight(game);}
 }
 if(!hitStructure(gate,gate.hp-40,game.elapsed,game))throw Error('Missing gate damage');
 if(process.argv.includes('--damaged-walls')){
  for(const w of game.structures)if(w.kind==='wall'&&!w.gate&&w.material==='empalizada')
   if(!hitStructure(w,w.hp-45,game.elapsed,game))throw Error('Missing wall damage');
 }
 snapshot=serialize(game);
 if(process.argv.includes('--reload-collapse')){
  const {openCampaignWorker}=await import('./campaign-worker.mjs');
  const {savedNativeAuthorityOptions}=await import('../../src/simulation/native-authority-checkpoint.js');
  const {prepareWorkerCheckpoint}=await import('../../src/persistence/prepare-worker-checkpoint.js');
  const {submit,client}=await openCampaignWorker(savedNativeAuthorityOptions(snapshot));
  try{
   for(let i=0;i<200;i++){
    const out=await submit({kind:'advance',seconds:.1,steps:10,nightFastForward:false});
    for(const key of out.residency?.missing??[])await submit({kind:'addChunk',key});
    if(!JSON.parse(out.snapshot).structures.some(s=>s.id===gate.id&&s.status==='collapsing'))continue;
    const cut=await submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const save=prepareWorkerCheckpoint(cut,{slotId:game.slotId,policy:{nativeAuthority:true},savedAt:1});
    if(!save.saved)throw Error('Collapse checkpoint rejected: '+save.reason);
    snapshot=JSON.stringify(save.state);
    break;
   }
   if(!JSON.parse(snapshot).structures.some(s=>s.id===gate.id&&s.status==='collapsing'))throw Error('No collapse');
  }finally{client.dispose();}
 }
}
if(process.argv.includes('--grounded')){
 const {openCampaignWorker}=await import('./campaign-worker.mjs');
 const {savedNativeAuthorityOptions}=await import('../../src/simulation/native-authority-checkpoint.js');
 const {prepareWorkerCheckpoint}=await import('../../src/persistence/prepare-worker-checkpoint.js');
 const raw=campaign==='shift'?snapshot:gunzipSync(readFileSync('tests/fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz')).toString();
 const {submit,client}=await openCampaignWorker(savedNativeAuthorityOptions(raw));
 try{
  let animal;
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  const {chooseGuardianAttack}=await import('./campaign-actions.mjs');
  for(let i=0;i<1200&&!animal;i++){
   const state=JSON.parse((await submit(campaign==='shift'?{...step,seconds:.1,steps:10,nightFastForward:true}:step)).snapshot);
   const target=campaign==='shift'?chooseGuardianAttack(state,'ground')?.targetId:null;
   animal=state.raid?.animals.find(a=>campaign==='shift'?a.id===target:a.status==='walking');
  }
  if(!animal||!(await submit({kind:'castAttack',id:'ground',targetId:animal.id,x:animal.x,z:animal.z})).value)throw Error('Missing attack');
  for(let i=0;i<70&&!animal.magicDown;i++)animal=JSON.parse((await submit(step)).snapshot).raid.animals.find(a=>a.id===animal.id);
  if(animal.magicDown?.phase!=='falling')throw Error('Missing fall');
  const cut=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
  if(campaign==='shift'&&!cut.nativeAuthorityCheckpoint?.shiftReturns?.workers.length)throw Error('Missing returning workers');
  snapshot=JSON.stringify(prepareWorkerCheckpoint(cut,{slotId:JSON.parse(raw).slotId,policy:{nativeAuthority:true,physics:true},savedAt:1}).state);
 }finally{client.dispose();}
}
if(carry){
 const initial=JSON.parse(snapshot);
 initial.dayPlan={at:initial.time+.65,done:false,group:['warthog']};
 snapshot=JSON.stringify(initial);
}
if(contact){
 const {openCampaignWorker}=await import('./campaign-worker.mjs');
 const {prepareWorkerCheckpoint}=await import('../../src/persistence/prepare-worker-checkpoint.js');
 const {serialize}=await import('../../src/persistence/snapshots.js');
 const {nativeFarmArrivalRouteFixture,addOffRouteGate}=await import('../../tests/helpers/native-farm-arrival-route.js');
 const fixture=nativeFarmArrivalRouteFixture({peer:false}),state=structuredClone(fixture.state);
 fixture.close();
 const species='lion';
 if(process.argv.includes('--contact-gate'))addOffRouteGate(state);
 state.rng=811107;
 state.dayPlan={done:false,at:state.time+.8,group:[species],actors:[{species,hits:4}]};
 const chunkKeys=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
 const {submit,client}=await openCampaignWorker({snapshot:serialize(state),chunkKeys,nativeWorkerLifecycle:true});
 try{
  await submit({kind:'setNavigationView',view:{bounds:[-48,-48,48,48],eye:{x:-16,z:1.4},target:{x:-10,z:0}}});
  let hit;
  for(let i=0;i<30&&!hit;i++){
   const r=await submit({kind:'advance',seconds:.02,steps:5,nightFastForward:false});
   hit=r.events.find(e=>e.type==='WorkerHit');
  }
  if(!hit?.collision)throw Error('Missing contact');
  const cut=await submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
  const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});
  if(!saved.saved)throw Error(saved.reason);
  snapshot=JSON.stringify(saved.state);
 }finally{client.dispose();}
}
const server=await createServer({cacheDir:'.cache/astra-vite-motion',optimizeDeps:{noDiscovery:true,include:['three','three/webgpu','three/tsl','three/src/math/Matrix4.js','three/src/math/Vector3.js','three/src/constants.js','three/src/math/Frustum.js','three/src/nodes/core/NodeUtils.js','three/src/math/Quaternion.js','three/addons/libs/ktx-parse.module.js']},server:{host:'127.0.0.1',port:5374,hmr:false},
 plugins:[{name:'audit',configureServer(s){s.middlewares.use('/probe.html',(_,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><link rel="icon" href="data:,"><title>Animal motion</title>');});}}]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({channel:'msedge',headless:true,args:[civil||hosted?'--disable-gpu':'--enable-unsafe-webgpu']});
 const page=await browser.newPage();
 page.on('pageerror',e=>console.error(e.message));
 page.on('console',e=>{if(e.type()==='error')console.error(e.text().slice(0,600));});
 await page.goto(server.resolvedUrls.local[0]+'probe.html');
 const result=campaign||shield||singleRaid||workerWorld||barriers||process.argv.includes('--grounded')||process.argv.includes('--world')?await page.evaluate(async ({snapshot,carry,campaign,barriers,workerWorld,contact,task,rejoin,stallWorld,singleRaid,shield})=>{
  const {auditObservedWorld}=await import('/tests/browser/observed-world.js');
  return Promise.race([auditObservedWorld(snapshot,{carry,campaign,barriers,workerWorld,contact,task,rejoin,stallWorld,singleRaid,shield}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Observed world timeout')),typeof campaign==='string'?480000:campaign?240000:150000))]);
 },{snapshot,carry,campaign,barriers,workerWorld,contact,task,singleRaid,shield,rejoin:process.argv.includes('--rejoin'),stallWorld:process.argv.includes('--stall-world')}):hosted?await page.evaluate(async ({snapshot,stallWorld})=>{
  const {auditHostedMotion}=await import('/tests/browser/hosted-animal-motion.js');
  return auditHostedMotion(snapshot,{stallWorld});
 },{snapshot,stallWorld:process.argv.includes('--stall-world')}):civil?await page.evaluate(async snapshot=>{
  const {createSimulationAuthorityClient}=await import('/src/simulation/simulation-authority-client.js');
  const {savedNativeAuthorityOptions}=await import('/src/simulation/native-authority-checkpoint.js');
  const results=[];
  for(const steps of [64,1]){
   const options=savedNativeAuthorityOptions(snapshot);
   const client=createSimulationAuthorityClient({...options,session:'civil',snapshot,presentation:'none',dynamicPhysics:true});
   const submit=command=>client.submit(command).result;
   try{
    await client.ready;
    await submit({kind:'setNavigationView',view:options.navigationView});
    const r=await submit({kind:'hire',id:'third-paid-turn',selection:{youngMale:1}});
    const timings=[],events=[...r.events];let state;
    for(let i=0;i<512/steps;i++){
     const at=performance.now();
     const q=await submit({kind:'advance',steps,seconds:.1,nightFastForward:false});
     timings.push(performance.now()-at);
     if(q.stepsExecuted!==steps||q.centerMotionPublication||q.motionDemand)throw Error('Incomplete step');
     events.push(...q.events);state=JSON.parse(q.snapshot);
    }
    const picks=events.filter(e=>e.type==='CropPicked'),deliveries=events.filter(e=>e.type==='CrateDelivered');
    const credit=state.ledger.entries['deliver:'+picks[0]?.crateId];
    if(picks.length!==1||deliveries.length!==1||deliveries[0].targetId!==picks[0].crateId||credit?.n!=='321'||credit.d!=='1')throw Error('Unexpected outcome '+JSON.stringify(events));
    timings.sort((a,b)=>a-b);
    results.push({steps,commands:timings.length,end:state.elapsed,picked:picks[0],delivered:deliveries[0],credit,final:state.workers[0].nativeRouteAdmission,
     totalMs:timings.reduce((a,b)=>a+b),p95Ms:timings[Math.floor(timings.length*.95)],maxMs:timings.at(-1)});
   }finally{client.dispose();}
  }
  return results;
 },snapshot):await page.evaluate(async data=>Promise.race([
  new Promise((resolve,reject)=>{
   const worker=new Worker('/tests/browser/animal-motion-webgpu.js',{type:'module'});
   worker.onmessage=({data})=>{worker.terminate();if(data.error)reject(Error(data.error));else resolve(data.result);};
   worker.onerror=event=>reject(Error(event.message));
   if(data.rig==='remote'){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    document.body.appendChild(canvas);
    const copy=new OffscreenCanvas(256,256).getContext('2d',{willReadFrequently:true});
    const result=worker.onmessage;
    worker.onmessage=event=>{
     if(!event.data.capture)return result(event);
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
      copy.clearRect(0,0,256,256);
      copy.drawImage(canvas,0,0);
      const pixels=copy.getImageData(0,0,256,256).data;
      worker.postMessage({pixels},[pixels.buffer]);
     }));
    };
    const draw=new Worker('/src/rendering/webgpu-draw-worker.js',{type:'module'});
    draw.onerror=event=>reject(Error(event.message));
    const {port1,port2}=new MessageChannel(),surface=canvas.transferControlToOffscreen();
    draw.postMessage({type:'init',canvas:surface,port:port1},[surface,port1]);
    data.port=port2;
   }
   worker.postMessage(data,data.port?[data.port]:[]);
  }),
  new Promise((_,reject)=>setTimeout(()=>reject(Error('Motion audit timed out')),90000))
 ]),{snapshot,rig:workerRoute?'worker':process.argv.includes('--remote-rig')?'remote':process.argv.includes('--cold-rig')?'cold':process.argv.includes('--rig')});
 console.log(JSON.stringify(result,null,2));
}finally{await browser?.close();await server.close();}
