import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';

const saved=()=>JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desert-farm-return.json.gz',import.meta.url))));
const pose=({x,z,heading,runPhase,walkPhase,carryPhase,runRemaining})=>({x,z,heading,runPhase,walkPhase,carryPhase,runRemaining});
const advance=world=>world.command({kind:'advance',seconds:.02,steps:1,nightFastForward:false});
const elapsedAtArrival=25.819999999999663;

async function restore(state,{hold=false}={}){
 const options=savedNativeAuthorityOptions(serialize(state));
 let ready,release;
 const pending=new Promise(resolve=>{release=resolve;});
 const world=await nativeProductionAuthority(state,{...options,emptyBeastPhysics:true,
  async onReady(record){if(hold&&record.kind==='farm-arrival'){ready=record;await pending;}}});
 try{
  if(hold){
   await untilProduction(world,()=>!!ready);
   assert.equal(ready.committed,false);
   const waiting=await advance(world);
   assert.equal(waiting.stepsExecuted,0);
   assert.equal(waiting.elapsed,state.elapsed);
   assert.deepEqual(pose(world.snapshot().workers[0]),pose(state.workers[0]));
   const checkpoint=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   assert.equal(checkpoint.saveAvailable,false);
   release();
  }
  await untilProduction(world,()=>world.records.some(r=>r.kind==='farm-arrival'&&r.committed));
  const record=world.records.find(r=>r.kind==='farm-arrival'&&r.committed);
  await world.present();
  await record.packet.presented;
  const frame=world.host.inspect().nativeRouteFrame;
  const farm=frame.bindings.find(row=>row.nativeFarmArrival);
  assert.equal(farm.relativeTime,0);
  assert.equal(frame.worldBoundary.effectiveTime,state.elapsed);
  assert.equal(farm.nativeFarmArrival.endTime,state.workerNativeAuthorityCheckpoint.civilFarmReturn.program.endTime);
  assert.deepEqual(pose(world.snapshot().workers[0]),pose(state.workers[0]));
  return world;
 }catch(error){
  release();
  await world.close();
  throw error;
 }
}

test('a saved Desert Farm return restores its route at READY and preserves every subsequent pose',async()=>{
 const origin=saved();
 let uninterrupted,reloaded;
 try{
  uninterrupted=await restore(origin,{hold:true});
  for(let i=0;i<35;i++)await advance(uninterrupted);
  const checkpoint=await uninterrupted.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
  assert.equal(stored.saved,true);
  const startProgram=origin.workerNativeAuthorityCheckpoint.civilFarmReturn.program;
  const newCut=stored.state.workerNativeAuthorityCheckpoint.civilFarmReturn;
  assert(newCut.at>startProgram.startTime);
  assert.deepEqual(newCut.program,startProgram);
  reloaded=await restore(stored.state,{hold:true});
  const newFarm=reloaded.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeFarmArrival).nativeFarmArrival;
  assert.equal(newFarm.sourceProgram.startTime,startProgram.startTime);
  const oldEpoch=uninterrupted.host.inspect().nativeRouteFrame.worldBoundary.authorityEpoch;
  assert.notEqual(newFarm.worldBoundary.authorityEpoch,oldEpoch);
  for(let i=0;i<200;i++){
   const [oldStep,newStep]=await Promise.all([advance(uninterrupted),advance(reloaded)]);
   const oldState=JSON.parse(oldStep.snapshot),newState=JSON.parse(newStep.snapshot);
   assert.equal(newState.elapsed,oldState.elapsed);
   assert.deepEqual(pose(newState.workers[0]),pose(oldState.workers[0]));
   assert.equal(newState.workers[0].hits,1);
   assert.equal(newState.structures[0].hp,540);
   assert.deepEqual(newStep.events,oldStep.events);
   if(newState.elapsed===elapsedAtArrival)break;
  }
  for(const world of [uninterrupted,reloaded]){
   assert.equal(world.snapshot().elapsed,elapsedAtArrival);
   await untilProduction(world,()=>world.records.some(r=>r.kind==='idle-cycle'&&r.committed));
   const idle=world.records.find(r=>r.kind==='idle-cycle'&&r.committed);
   await world.present();await idle.packet.presented;
   assert.equal(world.snapshot().workers[0].status,'idle');
   assert.deepEqual(world.faults,[]);
  }
 }finally{
  await reloaded?.close();
  await uninterrupted?.close();
 }
});

test('the civil return checkpoint rejects a different pose and a changed native corridor',async()=>{
 const invalidPose=saved();
 invalidPose.workerNativeAuthorityCheckpoint.civilFarmReturn.pose.x+=.125;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(invalidPose)),/differs from the saved pose/);
 const invalidRoute=saved(),cut=invalidRoute.workerNativeAuthorityCheckpoint.civilFarmReturn;
 cut.program.endTime+=.02;
 const world=await nativeProductionAuthority(invalidRoute,{...savedNativeAuthorityOptions(serialize(invalidRoute)),emptyBeastPhysics:true});
 try{
  await assert.rejects(untilProduction(world,()=>world.records.some(record=>record.kind==='farm-arrival'&&record.committed)),
   /differs from its reconstructed corridor/);
  assert(!world.records.some(record=>record.kind==='farm-arrival'&&record.committed));
  assert.throws(()=>world.snapshot(),/Native intent production failed/);
 }finally{await world.close();}
});
