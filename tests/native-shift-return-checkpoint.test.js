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
