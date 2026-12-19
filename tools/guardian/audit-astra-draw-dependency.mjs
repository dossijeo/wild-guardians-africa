// Run from the repository root with Node 20. No browser, GPU or renderer.
// Only the two controls attach the production Host with a deterministic queue.
// Report the current coupling without making it a required regression outcome.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {setTimeout as delay} from 'node:timers/promises';
import {createSimulationAuthority} from '../../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';
import {executeWithDrawClock} from '../../src/simulation/advance-draw-clock-boundary.js';

const wasm=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm'));
const disk=name=>gunzipSync(readFileSync('tests/fixtures/'+name+'.json.gz')).toString();
const birth=disk('savanna-pressure-wait');
const saved=disk('gran-rio712-pressure-center-strike');
const step={kind:'advance',seconds:.1,steps:1,nightFastForward:false};
const sample=result=>{
 const state=JSON.parse(result.snapshot);
 const actors=state.raid.animals.map(({id,status,x,z,targetId})=>({id,status,x,z,targetId}));
 return {elapsed:result.elapsed,actors,events:result.events.map(e=>e.type)};
};
async function disconnected(snapshot,count){
 const {chunkKeys,...options}=savedNativeAuthorityOptions(snapshot);
 assert.equal(options.nativeWorkerLifecycle,true);
 const owner=createSimulationAuthority(wasm,snapshot,chunkKeys,{...options,
   getTerrainManifest:()=>({epoch:'deterministic-host-test',chunks:[]})});
 const original=globalThis.fetch;
 const samples=[];
 try{
  globalThis.fetch=async path=>new Response(readFileSync('public'+path));
  try{await owner.enableBeastPhysics(undefined,{allowEmpty:true});}finally{globalThis.fetch=original;}
  owner.execute({kind:'snapshot',sequence:1});
  for(let i=0;i<count;i++){
   const controller=new AbortController();
   try{
    const result=await Promise.race([
     executeWithDrawClock(owner,{...step,sequence:i+2}),
     delay(5000,null,{signal:controller.signal})
    ]);
    if(!result)return {samples,unsettledAfterMs:5000};
    if(i<2||i===count-1)samples.push(sample(result));
   }catch(error){
    if(error.message!=='Saved wave requires its acquired programs before advancing')throw error;
    return {samples,rejected:error.message};
   }finally{controller.abort();}
  }
  return {samples,producer:owner.nativeIntentProductionStatus()};
 }finally{owner.dispose();}
}
const bare=await disconnected(birth,20);
const cold=await disconnected(saved,1);

const {nativeProductionAuthority,untilProduction}=await import('../../tests/helpers/native-production-authority.js');
async function connectedRestore(){
 const state=JSON.parse(saved);
 const required=state.workerNativeAuthorityCheckpoint.cropWave.acquired;
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(saved),drawCropCohort:true,emptyBeastPhysics:true});
 try{
  const grants=()=>run.records.filter(r=>r.committed&&r.cropBinding);
  await untilProduction(run,()=>grants().length===required.length);
  const owners=grants().map(r=>'animal-'+r.cropBinding.reference.actorId);
  assert.deepEqual(owners,required);
  const advances=[];
  for(let i=0;i<required.length+1;i++){
   let settled=false;
   const next=Promise.resolve(run.dispatch(step));
   next.then(()=>{settled=true;},()=>{settled=true;});
   await untilProduction(run,()=>settled,{publish:false});
   const result=await next;
   advances.push({elapsed:result.elapsed,stepsExecuted:result.stepsExecuted});
   await run.present();
   if(result.stepsExecuted)break;
  }
  assert(advances.at(-1).elapsed>state.elapsed);
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  return {owners,advances};
 }finally{await run.close();}
}
const restored=await connectedRestore();
async function connected(holdMs){
 let release;
 const run=await nativeProductionAuthority(JSON.parse(birth),{...savedNativeAuthorityOptions(birth),
  drawCropCohort:true,emptyBeastPhysics:true,
  onReady:record=>record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
 try{
  const first=sample(await run.dispatch(step));
  await untilProduction(run,()=>release,{publish:false});
  const record=run.records[0];
  let settled=false;
  const next=Promise.resolve(run.dispatch(step));
  next.then(()=>{settled=true;},()=>{settled=true;});
  if(holdMs)await delay(holdMs);
  const observation={holdMs,settled,committed:record.committed,kind:record.kind};
  release();
  await untilProduction(run,()=>settled,{publish:false});
  const second=sample(await next);
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  return {observation,first,second,grantedAt:record.acquiredReference.worldBoundary.effectiveTime};
 }finally{release?.();await run.close();}
}
const immediate=await connected(0),held=await connected(650);
assert.deepEqual(held.first,immediate.first);
assert.deepEqual(held.second,immediate.second);
assert.equal(held.grantedAt,immediate.grantedAt);
function short({elapsed,actors,events}){
 return {elapsed,count:actors.length,first:actors[0],events};
}
console.log(JSON.stringify({
 birth:'savanna-pressure-wait',cold:'gran-rio712-pressure-center-strike',savedAt:JSON.parse(saved).elapsed,
 disconnected:{...bare,samples:bare.samples.map(short)},restoration:{...cold,samples:cold.samples.map(short)},
 sameAtFirst:JSON.stringify(bare.samples[0])===JSON.stringify(immediate.first),
 sameAtSecond:JSON.stringify(bare.samples[1])===JSON.stringify(immediate.second),
 connected:{restored,samples:[immediate.first,immediate.second].map(short),grantedAt:held.grantedAt,
  observations:[immediate.observation,held.observation],equalSamplesAfterRelease:true}
},null,2));
