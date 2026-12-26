import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlant} from '../src/simulation/crops.js';
import {rational} from '../src/simulation/money.js';
import {validateConfirmedMotion} from '../src/rendering/confirmed-motion-validation.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

function world(){
 const fixture=nativeIdleCycleGameFixture({peer:false,remaining:30});
 try{
  const state=structuredClone(fixture.state),[worker]=state.workers;
  const center=state.structures.find(row=>row.id===worker.centerId);
  Object.assign(worker,{x:-14,z:5.7});
  Object.assign(center,{x:-14,z:2});
  Object.assign(state.plants.find(row=>row.id==='plant-900098'),{x:worker.x,z:worker.z});
  state.ledger.balance=rational(100000);
  const crop=createPlant(`plant-${state.nextId++}`,'mijo',-14,11.8,center.id);
  crop.growth=999999;
  for(const slot of crop.water)slot.status='manual';
  state.plants.push(crop);
  return {state,workerId:worker.id,targetId:crop.id};
 }finally{fixture.close();}
}

const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
const wall={kind:'buildWallChain',id:'wall-crossing-leased-task14',material:'zarzas',
 points:[[-17,9.2],[-11,9.2]],options:{smooth:false,snap:false}};
const blockedServiceWall={...wall,id:'block-the-crop-service-point',
 points:[[[-16.5,11.13],[-11.5,11.13]],[[-16.5,12.47],[-11.5,12.47]]]};
const pose=worker=>['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>worker[key]);

async function drawUntilSettled(authority,promise){
 let settled=false;
 promise.then(()=>settled=true,()=>settled=true);
 await untilProduction(authority,()=>settled,{publish:false});
 return promise;
}

async function removeNativeWall(f,id,targetId){
 const command={kind:'removeWall',id,targetId};
 await drawUntilSettled(f,f.authority.prepareNativeStructureCommand(command));
 try{
  const result=await drawUntilSettled(f,f.structureCommand(command));
  if(result.value){
   const [removal]=result.nativeWorldResources;
   assert.equal(removal.nativeBarrierAdditionBinding.reference.version,7);
   assert.equal(removal.nativeBarrierAdditionBinding.reference.removal.entityId,targetId);
  }
  return result;
 }finally{
  await drawUntilSettled(f,f.authority.finishNativeStructureCommand(command));
 }
}

async function blockAssignedCrop(f,targetId){
 await untilProduction(f,()=>f.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
 assert(f.command({kind:'harvest',id:'harvest-before-blocked-save',targetId}).value);
 for(let i=0;i<100&&f.snapshot().workers[0].nativeRouteAdmission!=='native-task';i++){
  f.advance(.05);await f.present();
 }
 assert.equal(f.snapshot().workers[0].nativeRouteAdmission,'native-task');
 f.advance(.025);await f.present();
 const moving=f.snapshot().workers[0];
 await drawUntilSettled(f,f.authority.prepareNativeStructureCommand(blockedServiceWall));
 const purchase=await drawUntilSettled(f,f.structureCommand(blockedServiceWall));
 assert.equal(purchase.value,true);
 await f.authority.finishNativeStructureCommand(blockedServiceWall);
 assert.equal(f.records.filter(row=>row.kind==='task-route-stop'&&row.committed).length,1);
 return moving;
}

for(const cancel of [false,true])test(`a ${cancel?'cancelled':'paid'} wall preserves the acquired Task14 and delivers its crop once`,async()=>{
 const {state,workerId,targetId}=world();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,observeWorldMotion:true});
 const starts=()=>f.records.filter(row=>row.kind==='task-start'&&row.committed);
 const subject=()=>f.snapshot().workers.find(row=>row.id===workerId);
 const step=()=>f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert(f.command({kind:'harvest',id:'harvest-for-wall-test',targetId}).value);
  for(let i=0;i<100&&subject().nativeRouteAdmission!=='native-task';i++){
   await step();await f.present();
  }
  assert.equal(subject().nativeRouteAdmission,'native-task');
  if(!cancel)f.command({kind:'pause',reason:'tutorial-action'});
  const before=f.snapshot(),[moving]=before.workers;
  await drawUntilSettled(f,f.authority.prepareNativeStructureCommand(wall));
  const held=f.snapshot();
  assert.equal(f.records.filter(row=>row.kind==='task-route-stop'&&row.committed).length,1);
  assert.deepEqual(pose(held.workers[0]),pose(moving));
  assert.equal(held.workers[0].taskId,moving.taskId);
  assert.equal(held.ledger.entries[wall.id],undefined);

  const command=cancel?null:await drawUntilSettled(f,f.structureCommand(wall));
  const after=command?JSON.parse(command.snapshot):held;
  if(command){
   assert(command.value);
   assert.equal(after.structures.length,before.structures.length+3);
   assert(Object.hasOwn(after.ledger.entries,wall.id));
   assert.equal(after.workers[0].nativeRouteAdmission,'pending-resources');
  }
  await f.authority.finishNativeStructureCommand(wall);
  if(cancel){
   await untilProduction(f,()=>f.records.some(row=>row.kind==='barrier-addition'&&row.aborted),{publish:false});
   const first=await step(),current=JSON.parse(first.snapshot);
   validateConfirmedMotion(first,current,after.elapsed,after);
   assert.equal(current.structures.length,before.structures.length);
   assert.equal(current.ledger.entries[wall.id],undefined);
  }else{
   await untilProduction(f,()=>starts().length===2);
   const paused=f.snapshot();
   assert.equal(paused.elapsed,after.elapsed);
   assert.equal(paused.workers[0].nativeRouteAdmission,'native-task');
   const replacement=starts()[1].resources;
   assert.deepEqual(pose(paused.workers[0]),[moving.x,moving.z,replacement.rows[5],
    moving.runPhase,moving.walkPhase,moving.carryPhase,moving.runRemaining]);
   f.command({kind:'resume',reason:'tutorial-action'});
  }

  const deliveries=[];
  for(let i=0;i<400&&!deliveries.length;i++){
   const packet=await step(),snapshot=JSON.parse(packet.snapshot);
   if(snapshot.plants.find(row=>row.id===targetId)?.alive){
    assert.equal(snapshot.tasks.find(row=>row.id===moving.taskId)?.workerId,workerId);
   }
   deliveries.push(...packet.events.filter(event=>event.type==='CrateDelivered'));
   await f.present();
   assert.deepEqual(f.faults,[]);
  }
  assert.equal(deliveries.length,1);
  assert.equal(deliveries[0].workerId,workerId);
  assert.equal(starts().length,2);
  const [first,replacement]=starts().map(row=>row.resources);
  for(const key of ['actorId','taskId','targetId','bodyId'])assert.equal(replacement[key],first[key]);
  assert(replacement.ticket.ticket>first.ticket.ticket);
  assert.deepEqual([replacement.origin.x,replacement.origin.z],[moving.x,moving.z]);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{await f.close();}
});

test('a public checkpoint keeps Task25 assigned when the restored service route is still blocked',async()=>{
 const {state,workerId,targetId}=world();
 const source=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 const subject=authority=>authority.snapshot().workers.find(row=>row.id===workerId);
 const starts=authority=>authority.records.filter(row=>row.kind==='task-start');
 const step=authority=>authority.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
 let restored;
 try{
  const moving=await blockAssignedCrop(source,targetId);
  for(let i=0;i<8;i++){
   await step(source);await source.present();
   assert.deepEqual(pose(subject(source)),pose(moving));
   assert.equal(starts(source).length,1);
  }
  const checkpoint=source.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(disk.saved,true);
  const saved=disk.state;
  assert(Object.hasOwn(saved.ledger.entries,blockedServiceWall.id));
  assert.equal(saved.structures.length,state.structures.length+6);
  const obstruction=saved.structures.find(row=>row.kind==='wall'&&row.x===-14&&row.z===11.13);
  assert(obstruction);
  restored=await nativeProductionAuthority(saved,savedNativeAuthorityOptions(serialize(saved)));
  for(let i=0;i<8;i++){
   const packet=await step(restored);await restored.present();
   const snapshot=JSON.parse(packet.snapshot),[worker]=snapshot.workers;
   assert.equal(worker.nativeRouteAdmission,'pending-resources');
   assert.equal(worker.taskId,moving.taskId);
   assert.equal(snapshot.tasks.find(row=>row.id===moving.taskId).workerId,workerId);
   assert.deepEqual(pose(worker),pose(moving));
   assert.equal(starts(restored).length,0);
  }
  const opening=await removeNativeWall(restored,'open-the-restored-service-point',obstruction.id);
  assert.equal(opening.value,true,opening.rejection);
  assert(!JSON.parse(opening.snapshot).structures.some(row=>row.id===obstruction.id));

  const deliveries=[];
  for(let i=0;i<320&&!deliveries.length;i++){
   const packet=await step(restored);await restored.present();
   deliveries.push(...packet.events.filter(event=>event.type==='CrateDelivered'));
  }
  assert.equal(deliveries.length,1);
  assert.equal(deliveries[0].workerId,workerId);
  assert.equal(starts(restored).length,1);
  const [first]=starts(source),[replacement]=starts(restored);
  assert(replacement.committed);
  for(const key of ['actorId','taskId','targetId'])assert.equal(replacement.resources[key],first.resources[key]);
  assert.deepEqual(replacement.resources.origin,{x:moving.x,z:moving.z});
  assert.notEqual(replacement.resources.worldBoundary.authorityEpoch,first.resources.worldBoundary.authorityEpoch);
  assert.deepEqual([...source.faults,...restored.faults,...restored.host.inspect().errors],[]);
 }finally{await restored?.close();await source.close();}
});

for(const mode of ['live','restored','reopened before READY'])test(`blocked Task25 returns home when its shift ends (${mode})`,async()=>{
 const cold=mode!=='live',retainTask=mode==='reopened before READY';
 const {state,workerId,targetId}=world();
 state.time=248;
 const source=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 let f=source;
 let releaseReady,taskReady;
 const ready=retainTask?new Promise(resolve=>releaseReady=resolve):null;
 try{
  const moving=await blockAssignedCrop(source,targetId);
  const stopped=source.records.find(row=>row.kind==='task-route-stop'&&row.committed).resources;
  if(cold){
   const checkpoint=source.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   assert.equal(disk.saved,true);
   f=await nativeProductionAuthority(disk.state,{...savedNativeAuthorityOptions(serialize(disk.state)),
    onReady(record){if(retainTask&&record.kind==='task-start'){taskReady=record;return ready;}}});
  }
  if(retainTask){
   const obstruction=f.snapshot().structures.find(row=>row.kind==='wall'&&row.x===-14&&row.z===11.13);
   assert(obstruction);
   const opening=await removeNativeWall(f,'reopen-before-early-home',obstruction.id);
   assert.equal(opening.value,true,opening.rejection);
   await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   await untilProduction(f,()=>taskReady);
   assert.equal(taskReady.committed,false);
  }
  let expiry,deferredTask=false;
  for(let i=0;i<360&&!f.records.some(row=>row.kind==='home-arrival'&&row.committed);i++){
   const packet=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   const snapshot=JSON.parse(packet.snapshot),[worker]=snapshot.workers;
   assert(!packet.events.some(event=>event.type==='CropHarvested'||event.type==='CrateDelivered'));
   if(snapshot.time>=250&&retainTask)releaseReady();
   if(snapshot.time<250){
    assert.equal(worker.taskId,moving.taskId);
    assert.deepEqual(pose(worker),pose(moving));
    assert.equal(worker.nativeRouteAdmission,cold?'pending-resources':'native-task');
    if(!cold)assert.equal(worker.pathVersion,moving.pathVersion);
    assert.equal(snapshot.tasks.find(row=>row.id===moving.taskId).workerId,workerId);
   }else if(!expiry&&retainTask&&worker.nativeRouteAdmission==='pending-resources'){
    assert.equal(worker.taskId,moving.taskId);
    assert.deepEqual(pose(worker),pose(moving));
    assert.equal(taskReady.committed,false);
    deferredTask=true;
   }else if(!expiry){
    assert.equal(worker.nativeRouteAdmission,'pending-home-resources');
    assert.equal(worker.taskId,null);
    assert.equal(snapshot.tasks.find(row=>row.id===moving.taskId).workerId,null);
    assert.deepEqual(pose(worker),pose(moving));
    expiry=snapshot.elapsed-(snapshot.time-250);
   }
   await f.present();
   assert.deepEqual(f.faults,[]);
  }
  const [home,arrival]=['home-route','home-arrival'].map(kind=>{
   const records=f.records.filter(row=>row.kind===kind&&row.committed);
   assert.equal(records.length,1,kind);
   return records[0].resources;
  });
  assert.equal(arrival.nativeHomeArrival.bodyId,home.bodyId);
  assert.deepEqual(home.origin,{x:moving.x,z:moving.z});
  if(retainTask){
   assert(deferredTask);
   assert(home.sourceRequest.requestedAt>=expiry);
   assert.equal(taskReady.committed,false);
   assert.equal(taskReady.aborted,true);
  }else assert(Math.abs(home.sourceRequest.requestedAt-expiry)<1e-9);
  const prior=cold? (retainTask?['barrier-addition']:[]):['initial-idle-body','task-start','task-route-stop','barrier-addition'];
  assert.deepEqual(f.records.filter(row=>row.committed).map(row=>row.kind),[...prior,'home-route','home-arrival']);
  if(cold)assert.notEqual(home.worldBoundary.authorityEpoch,stopped.worldBoundary.authorityEpoch);
  else{
   assert.equal(home.bodyId,source.records.find(row=>row.kind==='task-start'&&row.committed).resources.bodyId);
   assert(home.worldBoundary.ticket>stopped.worldBoundary.ticket);
  }
  const finished=f.snapshot();
  assert.equal(finished.workers[0].status,'home');
  assert(finished.plants.find(row=>row.id===targetId).alive);
  assert.equal(finished.structures.length,state.structures.length+(retainTask?5:6));
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{releaseReady?.();if(f!==source)await f.close();await source.close();}
});
