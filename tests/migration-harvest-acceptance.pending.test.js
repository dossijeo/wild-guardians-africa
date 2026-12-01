import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlant} from '../src/simulation/crops.js';
import {cropSpec} from '../src/simulation/rules.js';
import {centerDeliveryPoint,centerServicePoint} from '../src/world/centers.js';
import {nativeActionSave} from './helpers/native-task-action-restoration.js';
import {nativeFarmArrivalRouteFixture} from './helpers/native-farm-arrival-route.js';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';

test('a parked worker yields the authored Carry16 delivery point at the first WATCH boundary',async t=>{
 const {saved}=nativeActionSave({progress:3});
 const [carrier,peer]=saved.workers;
 const task=saved.tasks.find(row=>row.id===carrier.taskId);
 const crop=saved.plants.find(row=>row.id===task.targetId);
 const center=saved.structures.find(row=>row.id===carrier.centerId);
 center.x=crop.x-6;
 center.z=crop.z;
 const destination=centerDeliveryPoint(center,crop,saved);
 saved.tasks=saved.tasks.filter(row=>row.id!==peer.taskId&&row.workerId!==peer.id);
 Object.assign(peer,{x:Math.fround(destination.x),z:Math.fround(destination.z),status:'idle',taskId:null,crateId:null,path:null,
  gateWaiting:false,running:false,contractDay:saved.day,nativeRouteAdmission:'native-idle',
  idleState:{anchorId:'farm-'+crop.id,mode:'watch',elapsed:0,remaining:1.6,rng:0x12345678,approachRetry:0}});
 const originalLedger=structuredClone(saved.ledger),commits=new Map();
 let ready,holdAt,firstWatchEnd,released=false,waitingPose,delivery,final;
 const f=await nativeProductionAuthority(saved,{nativeWorkerLifecycle:true,onCommit(record,receipt){
  commits.set(record.kind,receipt);
  if(record.kind==='idle-cycle'&&firstWatchEnd===undefined)
   firstWatchEnd=receipt.nativeIdleCycleBinding.reference.worldBoundary.effectiveTime+peer.idleState.remaining;
 }});
 const receive=f.resourcePort.onmessage;
 f.resourcePort.onmessage=event=>{
  if(!ready&&event.data.kind==='nativeGateResourcesResult'&&event.data.result?.preparedIdleStrollTemplate?.actorId===Number(peer.id.slice(7))){
   ready=event;
   return;
  }
  receive(event);
 };
 try{
  const pose=worker=>[worker.x,worker.z,worker.heading,worker.walkPhase,worker.runPhase,worker.carryPhase,worker.runRemaining];
  for(let i=0;i<260&&!delivery;i++){
   final=f.advance(.05);
   await f.present();
   assert.deepEqual(f.faults,[]);
   const [waiting,parked]=final.workers;
   const last=f.authority.nativeIntentProductionStatus().last;
   if(last?.kind==='task-consequence'&&last.status==='blocked')waitingPose??=pose(waiting);
   if(waitingPose&&!commits.has('task-consequence')){
    assert.deepEqual(pose(waiting),waitingPose);
    assert.deepEqual(final.ledger,originalLedger);
    assert.equal(waiting.taskId,task.id);
    assert.equal(final.plants.find(row=>row.id===crop.id).alive,true);
    assert.equal(final.crates.length,0);
   }
   if(firstWatchEnd!==undefined&&!ready)
    assert(final.elapsed<firstWatchEnd+.65,'The stationary delivery owner must yield at its first WATCH boundary');
   if(ready&&!released){
    holdAt??=final.elapsed;
    assert.deepEqual(pose(parked),pose(peer));
    assert.equal(parked.nativeRouteAdmission,'native-idle');
    assert.equal(waiting.nativeRouteAdmission,'native-action');
    assert(!commits.has('task-consequence'));
    if(final.elapsed-holdAt>=.3){released=true;receive(ready);}
   }
   delivery=final.events.find(event=>event.type==='CrateDelivered');
  }
  assert(waitingPose&&ready&&released&&delivery);
  const stroll=commits.get('idle-stroll').nativeIdleStrollBinding.reference;
  const action=commits.get('task-action').nativeTaskActionBinding;
  const carry=commits.get('task-consequence').nativeTaskConsequenceBinding.reference;
  const settlement=commits.get('task-settlement').nativeTaskSettlementBinding.reference;
  assert.equal(stroll.actorId,Number(peer.id.slice(7)));
  assert(stroll.worldBoundary.effectiveTime>=holdAt+.3);
  assert(carry.worldBoundary.effectiveTime>=stroll.worldBoundary.effectiveTime);
  assert.equal(carry.sourceAction.actionSequence,action.actionSequence);
  assert.deepEqual([carry.bodyId,settlement.bodyId],[action.reference.request.bodyId,action.reference.request.bodyId]);
  assert.deepEqual([final.workers[0].x,final.workers[0].z],[Math.fround(destination.x),Math.fround(destination.z)]);
  assert.equal(delivery.workerId,carrier.id);
  assert.equal(settlement.crateId,Number(delivery.targetId.slice(6)));
  assert.deepEqual(Object.keys(final.ledger.entries).filter(key=>!Object.hasOwn(originalLedger.entries,key)),['deliver:'+delivery.targetId]);
  assert.equal(final.events.filter(event=>event.type==='CropPicked'&&event.targetId===crop.id).length,1);
  assert.equal(final.events.filter(event=>event.type==='CrateDelivered').length,1);
  t.diagnostic(JSON.stringify({firstWatchEnd,holdAt,destination,action:action.actionSequence,
   strollAt:stroll.worldBoundary.effectiveTime,carryAt:carry.worldBoundary.effectiveTime,deliveryAt:delivery.simulationTime,body:carry.bodyId}));
 }finally{await f.close();}
});

test('Idle yields the occupied crop at the first WATCH boundary and Carry delivers through a native gate',async()=>{
 const opening=nativeFarmArrivalRouteFixture({peer:false});
 const state=structuredClone(opening.state);
 opening.close();
 state.time=40;
 const [blocker]=state.workers;
 Object.assign(blocker,{profile:'youngFemale',x:-14,z:11.8});
 state.people.find(person=>person.id===blocker.personId).profile=blocker.profile;
 const person={id:'person-991001',profile:'youngMale',recoveryUntil:0};
 const worker={...structuredClone(blocker),id:'worker-900012',personId:person.id,profile:person.profile,z:13.4};
 state.people.push(person);
 state.workers.push(worker);

 const center=state.structures.find(row=>row.id===worker.centerId);
 const service=centerServicePoint(center,state,.8);
 center.x+=-14-service.x;
 center.z+=3.2-service.z;
 state.villages.find(village=>village.id===worker.villageId).entry={x:-14,z:14.5};
 const gate={id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,
  x:-14,z:8.2,yaw:0,maxHp:60,hp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0};
 state.structures.push(gate);
 state.nextId=Math.max(state.nextId,1000001);
 const crop=createPlant('plant-'+state.nextId++,'mijo',-10.6,11.3,center.id);
 crop.growth=cropSpec(crop.species).growth_seconds-9;
 for(const need of crop.water)need.status='manual';
 state.plants.push(crop);
 const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
 const commits=new Map();
 let occupied,ready,holdAt,parked,released=false,yielded;
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,
  onCommit(record,receipt){
   commits.set(record.kind,receipt);
   if(record.kind==='idle-stroll'&&ready)yielded??=receipt.nativeIdleStrollBinding;
  }});
 const receive=f.resourcePort.onmessage;
 f.resourcePort.onmessage=event=>{
  if(occupied!==undefined&&!ready&&event.data.kind==='nativeGateResourcesResult'&&
     event.data.result?.preparedIdleStrollTemplate?.actorId===900011){ready=event;return;}
  receive(event);
 };
 try{
  const pose=w=>[w.x,w.z,w.heading,w.walkPhase,w.runPhase,w.carryPhase,w.runRemaining];
  let final,delivery,waiting,watchEnd,departed,carryDrawn=false;
  for(let i=0;i<1100&&!delivery;i++){
   final=f.advance(.05);
   await f.present();
   assert.deepEqual(f.faults,[]);
   const [idle,harvester]=final.workers;
   if(occupied!==undefined&&watchEnd===undefined&&idle.idleState?.mode==='watch'&&idle.idleState.remaining>0)
    watchEnd=final.elapsed+idle.idleState.remaining;
   if(ready&&!released){
    holdAt??=final.elapsed;
    parked??=pose(idle);
    assert.deepEqual(pose(idle),parked);
    assert.deepEqual(pose(harvester),waiting.pose);
    assert.equal(idle.nativeRouteAdmission,'native-idle');
    assert.equal(harvester.nativeRouteAdmission,'pending-resources');
    assert.equal(final.plants.find(plant=>plant.id===crop.id).alive,true);
    assert.equal(final.crates.length,0);
    assert.equal(yielded,undefined);
    if(final.elapsed-holdAt>=.3){released=true;receive(ready);}
   }
   if(watchEnd!==undefined&&!ready)
    assert(final.elapsed<watchEnd+1,'The pending harvest must obtain a yield on the first WATCH boundary');
   const last=f.authority.nativeIntentProductionStatus().last;
   const start=commits.get('task-start');
   if(!start&&last?.actorId===worker.id&&last.kind==='task-start'&&last.status==='blocked')
    waiting??={at:final.elapsed,pose:pose(harvester),taskId:harvester.taskId};
   if(!start&&waiting){
    assert.equal(harvester.nativeRouteAdmission,'pending-resources');
    assert.deepEqual(pose(harvester),waiting.pose);
    assert.equal(final.tasks.find(task=>task.id===waiting.taskId)?.workerId,worker.id);
    assert.equal(final.plants.find(plant=>plant.id===crop.id).alive,true);
    assert.equal(final.crates.length,0);
    if(idle.nativeRouteAdmission==='native-idle'&&Math.hypot(idle.x-crop.x,idle.z-crop.z)<1e-5)occupied??=final.elapsed;
    if(occupied!==undefined&&idle.nativeRouteAdmission==='native-idle-stroll'&&Math.hypot(idle.x-crop.x,idle.z-crop.z)>.1)departed??=final.elapsed;
   }
   const carry=commits.get('task-consequence')?.nativeTaskConsequenceBinding;
   if(carry&&!carryDrawn){
    const frame=f.host.inspect().nativeRouteFrame;
    carryDrawn=frame?.worldBoundary?.ticket===carry.reference.worldBoundary.ticket&&
     frame.bindings.some(binding=>binding.nativeGate?.gateId===1000000);
   }
   delivery=final.events.find(event=>event.type==='CrateDelivered');
  }
  assert(delivery,'The assigned worker must deliver after the ordinary Idle stroll clears the crop');
  assert(waiting&&occupied>waiting.at&&departed>occupied);
  assert(released&&yielded);
  assert(yielded.reference.worldBoundary.effectiveTime>=holdAt+.3);
  assert.equal(yielded.reference.bodyId,1);
  const start=commits.get('task-start').nativeTaskStartBinding.reference;
  const action=commits.get('task-action').nativeTaskActionBinding.reference;
  const carry=commits.get('task-consequence').nativeTaskConsequenceBinding;
  const settlement=commits.get('task-settlement').nativeTaskSettlementBinding.reference;
  assert(start.worldBoundary.effectiveTime>departed);
  assert.equal(action.request.actionKind,'harvest');
  assert.equal(action.request.taskId,Number(waiting.taskId.slice(5)));
  assert.deepEqual([start.bodyId,action.request.bodyId,carry.reference.bodyId,settlement.bodyId],[2,2,2,2]);
  assert.deepEqual(carry.gateIds,[1000000]);
  assert(carryDrawn,'The admitted Carry packet must submit with the native gate clock');
  assert.equal(delivery.workerId,worker.id);
  assert.equal(settlement.crateId,Number(delivery.targetId.slice(6)));
  assert.equal(settlement.worldBoundary.effectiveTime,delivery.simulationTime);
  assert.equal(final.events.filter(event=>event.type==='CropPicked'&&event.targetId===crop.id).length,1);
  assert.equal(final.events.filter(event=>event.type==='CrateDelivered').length,1);
  assert(Object.hasOwn(final.ledger.entries,'deliver:'+delivery.targetId));
  assert.equal(final.workers[0].contractDay,final.day);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{await f.close();}
});

// The harvest lab invokes the ordinary two-delivery audit. Its recorded run
// verifies both ledger entries and the original body through the second action.
test.todo('Harvest ordinary route: continue the same native worker through doors and traffic to arrival and action');
test.todo('Harvest complete recovery: save/load, worker replacement and device loss across arrival/action/consequence, fresh epoch and no duplicated effect');
