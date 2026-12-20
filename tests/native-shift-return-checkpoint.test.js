import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {openCampaignWorker} from '../tools/guardian/campaign-worker.mjs';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';

const open=snapshot=>openCampaignWorker({...savedNativeAuthorityOptions(snapshot),authoredCenterTemplates:true});
const inspect={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
const pose=({id,x,z,heading,runPhase,walkPhase,carryPhase,runRemaining})=>({id,x,z,heading,runPhase,walkPhase,carryPhase,runRemaining});
async function advance(worker,steps){
 const r=await worker.submit({kind:'advance',seconds:.1,steps,nightFastForward:true});
 for(const key of r.residency.missing)await worker.submit({kind:'addChunk',key});
 return JSON.parse(r.snapshot);
}

for(const [name,count,animals] of [
 ['sabana712-delivery-return-birth',5,1],
 ['sabana712-return-wave',2,7],
 ['sabana712-return-wave-mixed',2,8]
])test('shift returns persist without Draw: '+name,async t=>{
 const snapshot=gunzipSync(readFileSync(new URL('./fixtures/'+name+'.json.gz',import.meta.url))).toString();
 let worker=await open(snapshot),state=JSON.parse(snapshot);
 t.after(()=>worker.dispose());
 for(let i=0;i<670&&!state.raid;i++)state=await advance(worker,state.time>=320?1:10);
 assert.equal(state.raid?.animals.length,animals);
 const cut=await worker.submit(inspect);
 assert.equal(cut.saveAvailable,true);
 const roster=cut.nativeAuthorityCheckpoint.shiftReturns;
 assert.equal(roster.workers.length,count);
 const live=state.workers.filter(w=>w.status==='fleeing');
 assert.deepEqual(roster.workers.map(pose),live.map(pose));
 if(animals===1){
  assert(live.some(w=>w.nativeRouteAdmission==='pending-raid-flight-resources'));
  assert(live.some(w=>w.nativeRouteAdmission==='native-home'));
 }
 const options={slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1};
 assert.throws(()=>prepareWorkerCheckpoint(cut,{...options,policy:{}}),/native checkpoint policy/);
 const saved=prepareWorkerCheckpoint(cut,options);
 assert(saved.saved);
 assert(saved.state.workers.every(w=>w.nativeRouteAdmission===undefined));
 const disk=JSON.stringify(saved.state);
 for(const corrupt of [
  c=>{c.workers[0].x+=.125;},c=>c.workers.pop(),c=>{c.workers[0].id=c.workers[1].id;},c=>{c.spawn++;}
 ]){
  const copy=JSON.parse(disk);
  corrupt(copy.workerNativeAuthorityCheckpoint.shiftReturns);
  assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(copy)),/Invalid interrupted Home roster/);
 }
 const conflict=JSON.parse(disk);
 conflict.workerNativeAuthorityCheckpoint.raidFlight={};
 assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(conflict)),/Invalid shift checkpoint/);
 worker.dispose();
 worker=await open(disk);
 const restored=await worker.submit(inspect);
 assert.equal(restored.elapsed,cut.elapsed);
 const current=JSON.parse(restored.snapshot);
 assert.deepEqual(current.workers.map(pose),state.workers.map(pose));
 assert.equal(current.raid.id,state.raid.id);
 assert.deepEqual(current.raid.animals.map(a=>a.id),state.raid.animals.map(a=>a.id));
 assert(prepareWorkerCheckpoint(restored,options).saved);
 for(let i=0;i<50&&state.workers.some(w=>w.status!=='home');i++)state=await advance(worker,10);
 assert(state.workers.every(w=>w.status==='home'&&!w.nativeRouteAdmission));
 assert.equal(state.events.filter(e=>e.type==='RaidSpawned'&&e.raidFacts?.id===current.raid.id).length,1);
});

// From day 51 of the campaign. Eight workers with one previous hit are
// positioned across a warthog's path. All subsequent contacts are simulated.
test('a wave can save during a fall and a rise without replaying the last attack',async t=>{
 const snapshot=gunzipSync(readFileSync(new URL('./fixtures/sabana-d51-worker-contact.json.gz',import.meta.url))).toString();
 let worker=await open(snapshot);
 t.after(()=>worker.dispose());
 const {slotId,raid}=JSON.parse(snapshot);
 const attacker=raid.animals.find(a=>a.id==='animal-8178');
 const victims=new Set();
 const step=async()=>{
  const result=await worker.submit({kind:'advance',seconds:.1,steps:10,nightFastForward:true});
  for(const event of result.events){
   if(event.animalId!==attacker.id||!['WorkerHit','WorkerIncapacitated'].includes(event.type))continue;
   assert.equal(event.type,'WorkerIncapacitated');
   assert(!victims.has(event.targetId));victims.add(event.targetId);
  }
  const state=JSON.parse(result.snapshot);
  const animal=state.raid.animals.find(a=>a.id===attacker.id);
  assert.equal(animal.hitsRemaining,0);
  assert(['retreating','gone'].includes(animal.status));
  const hurt=state.workers.filter(w=>victims.has(w.id));
  assert.equal(hurt.length,attacker.hitsRemaining);
  assert(hurt.every(w=>w.hits===2&&w.incapacitated));
  return hurt;
 };
 const reload=async()=>{
  const cut=await worker.submit(inspect);
  const saved=prepareWorkerCheckpoint(cut,{slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(saved.saved,saved.reason);
  worker.dispose();
  worker=await open(JSON.stringify(saved.state));
 };
 let hurt=await step();
 assert(hurt.some(w=>w.fallRemaining>0));
 await reload();
 for(let i=0;i<8&&!hurt.some(w=>w.recovery);i++)hurt=await step();
 assert(hurt.some(w=>w.recovery));
 await reload();
 for(let i=0;i<8&&hurt.some(w=>w.recovery);i++)hurt=await step();
 assert(hurt.every(w=>!w.recovery&&!w.fallRemaining));
});
