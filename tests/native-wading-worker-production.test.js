import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

for(const biome of ['manglares','gran-canon'])test(`the paid ${biome} opening acquires Farm and admits Idle with the same worker`,async t=>{
 const opening=await createSpatialCampaignOpening({biome,seed:712,
  ...(biome==='manglares'?{mangroveNetwork:true,mangroveSettlementVersion:2}:{})});
 let original,reloaded,releaseOriginal,releaseReloaded;
 try{
  const {state,session}=opening;
  const keys=new Set(session.core.captureResidentChunks().keys);
  if(biome==='gran-canon')keys.add('-1,1');
  const firstReady=new Promise(resolve=>{releaseOriginal=resolve;});
  let acquisition,settledBinding;
  original=await nativeProductionAuthority(state,{chunkKeys:[...keys],nativeWorkerLifecycle:true,
   onReady(record){if(record.kind==='farm-arrival')return firstReady;},
   onCommit(record,commit){
    if(record.kind==='farm-arrival')acquisition=commit.nativeFarmArrivalBinding;
    if(record.kind==='idle-cycle')settledBinding=commit.nativeIdleCycleBinding;
   }});
  const openingState=original.snapshot();
  assert.equal(openingState.workers.length,0);
  assert.ok(openingState.structures.some(structure=>structure.kind==='center'&&structure.status==='intact'));
  await original.command({kind:'pause',reason:'hiring'});
  const hires=await original.command({kind:'hire',id:'wading-worker-hired',selection:{olderFemale:1}});
  assert.ok(hires.events.some(event=>event.type==='HiringConfirmed'),hires.rejection);
  await untilProduction(original,()=>original.records.some(record=>record.kind==='farm-arrival'&&record.packet));
  const pending=original.snapshot().workers[0],start=openingState.villages[0].entry;
  assert.equal(pending.nativeRouteAdmission,'pending-farm-arrival-resources');
  assert.deepEqual([pending.x,pending.z],[start.x,start.z]);
  assert.equal(acquisition,undefined);
  releaseOriginal();
  await untilProduction(original,()=>acquisition&&original.host.inspect().nativeRouteFrame?.bindings?.some(row=>row.nativeFarmArrival));
  assert.equal(acquisition.reference.bodyId,1);
  const first=original.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeFarmArrival);
  assert.equal(first.relativeTime,0);

  for(let i=0;i<8;i++){original.advance();await original.present();}
  const saved=await original.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const savedState=deserialize(saved.snapshot),cut=savedState.workers[0];
  assert.equal(cut.nativeRouteAdmission,'native-farm-arrival');
  assert.equal(cut.id,pending.id);
  assert.notDeepEqual([cut.x,cut.z],[pending.x,pending.z]);
  assert.equal(saved.nativeAuthorityCheckpoint?.workerLifecycle,1);
  savedState.workerNativeAuthorityCheckpoint=saved.nativeAuthorityCheckpoint;
  savedState.workerRaidWaitBindings=saved.raidWaitBindings;
  const options=savedNativeAuthorityOptions(serialize(savedState));
  const secondReady=new Promise(resolve=>{releaseReloaded=resolve;});
  let continuation,reloadedIdle;
  reloaded=await nativeProductionAuthority(savedState,{...options,
   onReady(record){if(record.kind==='farm-arrival')return secondReady;},
   onCommit(record,commit){
    if(record.kind==='farm-arrival')continuation=commit.nativeFarmArrivalBinding;
    if(record.kind==='idle-cycle')reloadedIdle=commit.nativeIdleCycleBinding;
   }});
  reloaded.authority.verifyNativeBootstrap(options.nativeBootstrap);
  await untilProduction(reloaded,()=>reloaded.records.some(record=>record.kind==='farm-arrival'&&record.packet));
  const restored=reloaded.snapshot().workers[0];
  assert.equal(restored.nativeRouteAdmission,'pending-farm-arrival-resources');
  for(const key of ['id','x','z','heading','walkPhase','runPhase','runRemaining'])assert.equal(restored[key],cut[key],key);
  releaseReloaded();
  await untilProduction(reloaded,()=>continuation);
  assert.equal(continuation.reference.actorId,acquisition.reference.actorId);
  assert.notEqual(continuation.reference.worldBoundary.authorityEpoch,acquisition.reference.worldBoundary.authorityEpoch);

  async function reachIdle(campaign){
   for(let i=0;i<240;i++){
    const worker=campaign.advance(.25).workers[0];
    await campaign.present();
    if(worker.nativeRouteAdmission==='native-idle')return worker;
   }
   assert.fail('Farm did not reach its admitted Idle');
  }
  const worker=await reachIdle(original),resumedWorker=await reachIdle(reloaded);
  assert.equal(worker.id,pending.id);
  assert.equal(settledBinding?.reference.bodyId,acquisition.reference.bodyId);
  assert.equal(reloadedIdle?.reference.bodyId,continuation.reference.bodyId);
  assert.deepEqual([resumedWorker.id,resumedWorker.centerId,resumedWorker.x,resumedWorker.z],
   [worker.id,worker.centerId,worker.x,worker.z]);
  for(const campaign of [original,reloaded]){
   assert.deepEqual(campaign.snapshot().ledger,savedState.ledger);
   assert.equal(campaign.records.filter(record=>record.kind==='farm-arrival'&&record.committed).length,1);
  }
  assert.deepEqual([...original.errors,...original.faults,...reloaded.errors,...reloaded.faults],[]);
  t.diagnostic(JSON.stringify({biome,worker:worker.id,body:acquisition.reference.bodyId,firstAge:first.relativeTime,
   saved:[cut.x,cut.z,cut.walkPhase],idle:[worker.x,worker.z],reloadedIdle:[resumedWorker.x,resumedWorker.z]}));
 }finally{
  releaseOriginal?.();releaseReloaded?.();
  try{await reloaded?.close();}
  finally{try{await original?.close();}finally{await opening.dispose();}}
 }
});
