import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';
import {nativeProductionAuthority} from '../../tests/helpers/native-production-authority.js';

const save=gunzipSync(readFileSync(new URL('../../tests/fixtures/desierto712-d1-moving-night-home.json.gz',import.meta.url))).toString();
const digest=text=>createHash('sha256').update(text).digest('hex');
assert.equal(digest(save),'010c279da111253066d1f441f2ba12e8f3e4c34729ddd88958eed6d2cde522ab');
const switchAt=251.7,scheduledBirth=252.15;
async function replay(accelerate){
 const state=deserialize(save);
 state.time=state.nightPlan.at-(scheduledBirth-state.elapsed);
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(save),
   emptyBeastPhysics:true,drawFarmGate:true,drawCropCohort:true,captureHistoricalEvents:true});
 const events=[],steps=[],draws=[],permits=[];
 const post=run.controlPort.postMessage;
 run.controlPort.postMessage=message=>{if(message.type==='IntentClock')permits.push(message);post(message);};
 let current=state,lastFrame;
 try {
  for(let turn=0;turn<1800;turn++){
   const before=current.elapsed;
   let done=false;
   const pending=Promise.resolve(run.command({kind:'advance',seconds:.05,steps:1,
     nightFastForward:accelerate&&before>=switchAt-1e-8,captureClockSegments:true})).finally(()=>{done=true;});
   pending.catch(()=>{});
   await run.present();
   for(let i=0;i<2000&&!done;i++)await run.present();
   assert(done,'advance did not settle');
   const result=await pending;
   await run.present();
   current=JSON.parse(result.snapshot);
   const frame=run.host.inspect().nativeRouteFrame;
   if(frame&&(frame.sequence!==lastFrame||current.elapsed<252.23)){
    const roles=frame.bindings.filter(binding=>binding.nativeHome||binding.nativeGate||binding.nativeAnimalCrop);
    draws.push({sequence:frame.sequence,clockElapsed:frame.clockElapsed,roles});
    lastFrame=frame.sequence;
   }
   for(const key of result.residency?.missing??[]) await run.command({kind:'addChunk',key});
   steps.push({before,after:current.elapsed,rate:permits.at(-1)?.rate,segments:result.clockSegments?.segments});
   events.push(...result.events);
   if(events.some(event=>event.type==='RaidEnded')&&(!accelerate||permits.at(-1)?.rate===5))break;
  }
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  assert.equal(events.filter(e=>e.type==='RaidSpawned').length,1);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>e.structureHit.hp),[580,560]);
  assert.equal(current.raid,null);
  assert.equal(current.workers[0].status,'home');
  await run.client.whenFrameSettled();
  assert.equal((await run.client.disposeAsync()).disposed,true);
  return {events,steps,draws,ledger:current.ledger,worker:current.workers[0],snapshotSHA:digest(JSON.stringify(current)),
    records:run.records.map(({kind,resources,committed,aborted,packet})=>({kind,at:resources.worldBoundary.effectiveTime,committed,aborted,frame:packet?.sequence}))};
 }catch(error){
  console.error(JSON.stringify({latest:steps.at(-1),elapsed:current.elapsed,events:events.map(e=>e.type),draws:draws.length,
    admissions:run.records.map(r=>[r.kind,r.committed,r.aborted]),faults:run.faults,drawErrors:run.errors.map(String)}));
  throw error;
 }finally{await run.close();}
}

function withoutEpoch(key,value){return key==='authorityEpoch'?'replay':value;}
function eventMechanics(events){
 return events.map(({simulationTime,presentation,raidFacts,...event})=>({
  ...event,...(presentation&&{presentation:{...presentation,elapsed:0}}),...(raidFacts&&{raidFacts:{...raidFacts,elapsed:0}})
 }));
}

const results=[];
for(const accelerate of [true,true,false]){
 results.push(await replay(accelerate));
 const out=results.at(-1);
 console.log(JSON.stringify({accelerate,steps:out.steps.length,rates:out.steps.filter((step,i)=>step.rate!==out.steps[i-1]?.rate),
    events:out.events.map(e=>[e.type,e.simulationTime]),draws:out.draws.length,records:out.records,snapshotSHA:out.snapshotSHA}));
}

{
 const [first,repeat,normal]=results;
 assert.equal(JSON.stringify(first,withoutEpoch),JSON.stringify(repeat,withoutEpoch));
 assert.deepEqual(eventMechanics(first.events),eventMechanics(normal.events));
 assert.deepEqual(first.ledger,normal.ledger);
 for(const key of ['id','status','x','z','heading','runPhase','walkPhase','carryPhase','runRemaining']){
  assert.equal(first.worker[key],normal.worker[key],key);
 }
 const switched=first.steps.find(step=>step.rate===5);
 assert(Math.abs(switched.before-switchAt)<1e-8);
 assert(Math.abs(switched.after-switched.before-.25)<1e-8);
 const [slow,fast]=[switched.before,switched.after].map(elapsed=>first.draws.find(frame=>Math.abs(frame.clockElapsed-elapsed)<1e-8));
 assert(slow&&fast);
 assert.equal(slow.sequence,fast.sequence);
 assert.deepEqual(slow.roles.map(({nativeHome,nativeGate})=>({nativeHome,nativeGate})),
   fast.roles.map(({nativeHome,nativeGate})=>({nativeHome,nativeGate})));
 assert(slow.roles.some(binding=>binding.nativeHome?.bodyId===1));
 assert(slow.roles.some(binding=>binding.nativeGate?.gateId===7));
 const delta=first.events.map((event,i)=>event.simulationTime-normal.events[i].simulationTime);
 assert(Math.abs(delta[0])<1e-8);
 assert(delta.slice(1).every(value=>Math.abs(value-.01)<1e-8));
}

