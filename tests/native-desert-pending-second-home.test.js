import assert from 'node:assert/strict';
import {MessageChannel} from 'node:worker_threads';
import {test} from 'node:test';
import {encounterMotionStartup,publishEncounterMotionStartup,publishSettledMixedFlightStartup,settledMixedFlightStartup} from '../src/app/webgpu-native-startup.js';
import {floorFloat32} from '../src/float32-time.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {LOCOMOTION} from '../src/simulation/locomotion-calibration.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {centerServicePoint} from '../src/world/centers.js';
import {copyRecoveredEncounterPose} from '../src/world/native-worker-route-recovery.js';
import {nativeFarmArrivalRouteFixture} from './helpers/native-farm-arrival-route.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';

async function present(draw,done){
 let settled=false;
 done.then(()=>{settled=true;},()=>{settled=true;});
 const deadline=Date.now()+2000;
 while(!settled&&Date.now()<deadline){
  await flush();await draw.host.idle();draw.host.present();await new Promise(resolve=>setImmediate(resolve));
 }
 assert(settled,'Expected the frame to be presented');
 return done;
}

async function proveReplacement(world,offer,hold,oldHome,elapsed){
 const {port1,port2}=new MessageChannel();
 let draw,pending;
 try{
  assert.equal(offer?.encounter,'pending-recovered-home');
  await assert.rejects(world.authority.terminalWorkerRoute({lossHoldId:31}),/Exact recovered Home loss hold/);
  assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  draw=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:replacement}=await world.authority.attachHeldWorkerRoute(port1,'production-control',30,hold,offer);
  const {encounter,worldBoundary,members:[animal]}=replacement;
  assert.deepEqual(encounter.home,oldHome.resources.sourceRequest);
  assert.equal(encounter.home.recoveryExit,.24);
  assert.equal(encounter.at,elapsed);
  const ref=animal.resources.nativeAnimalCropRouteBinding.reference;
  assert.equal(ref.bodyId,2);
  const {client}=draw;
  function bind(values){
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(values));
   const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   return {id:buffer.__remoteGpuId,group,buffer};
  }
  const pose=bind([0,0,1,0]),gate=bind([encounter.openingGates[0].opening,0,0,0]);
  const epoch=ref.worldBoundary.effectiveTime;
  client.registerClockBinding(draw.buffer,{semantic:'relative',byteOffset:0,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),nativeAnimalCrop:ref});
  const {at}=encounter,frame={nativeWorldBoundary:worldBoundary,clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]},
   recoveredEncounterFall:encounter,recoveryPoseWitness:{id:pose.id,phaseOffset:0,weightOffset:4},
   recoveredEncounterGateWitness:[{gateId:encounter.openingGates[0].gateId,id:gate.id,offset:0}]};
  pending=draw.frame(0,frame,[draw.group,pose.group]);pending.catch(()=>{});
  await present(draw,pending);
  await assert.rejects(world.authority.checkHeldDraw(30,hold,offer),/Missing submitted/);
  assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  pending=draw.frame(0,frame,[draw.group,pose.group,gate.group]);pending.catch(()=>{});
  await present(draw,pending);
  const proof=await world.authority.checkHeldDraw(30,hold,offer);
  assert.equal(proof.members[0].relativeTime,floorFloat32(at-epoch));
  assert.deepEqual(proof.encounterGateOpenings,[{gateId:encounter.openingGates[0].gateId,opening:1}]);
  await world.attachRecoveredResources(draw,{cropGroups:[{ref,group:draw.group}]});
  pending=draw.frame(0,frame,[draw.group,pose.group,gate.group]);pending.catch(()=>{});
  await present(draw,pending);
  const activationFrame=draw.host.inspect().nativeRouteFrame;
  const activationProof=await world.authority.checkHeldDraw(30,hold,offer);
  assert(activationFrame.sequence>proof.frameSequence);
  assert.equal(activationProof.frameSequence,proof.frameSequence);
  assert.deepEqual(activationProof.members,proof.members);
  assert.deepEqual(activationProof.encounterGateOpenings,proof.encounterGateOpenings);
  assert.equal(world.authority.resumeNativeIntentProduction(hold),true);
  const getRetry=()=>world.records.find(row=>row.kind==='home-route'&&row.resources.sourceRequest?.flightRecoveryHit===encounter.hit&&row!==oldHome);
  await untilProduction(world,()=>!!getRetry());
  const retry=getRetry();
  assert.deepEqual(retry.resources.sourceRequest,encounter.home);
  assert(retry.resources.worldBoundary.ticket>oldHome.resources.worldBoundary.ticket);
  const retryTicket=retry.resources.worldBoundary.ticket;
  await untilProduction(world,()=>retry.committed);
  let presented=false;
  retry.packet.presented.then(()=>{presented=true;},()=>{});
  await untilProduction(world,()=>presented);
  const firstHome=draw.host.inspect().nativeRouteFrame;
  const home=firstHome?.bindings.find(row=>row.nativeHome?.bodyId===encounter.workerBody);
  const approach=firstHome?.bindings.find(row=>row.nativeAnimalCrop?.bodyId===ref.bodyId);
  assert.equal(firstHome.clockElapsed,at);
  assert.equal(home?.relativeTime,0);
  assert.equal(home?.nativeHome.worldBoundary.ticket,retryTicket);
  assert.equal(approach?.relativeTime,proof.members[0].relativeTime);
  assert.equal(approach?.nativeAnimalCrop.generation,ref.generation);
  const next=await world.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
  assert(Math.abs(next.elapsed-at-.02)<1e-8);
  assert.equal(JSON.parse(next.snapshot).workers[0].hits,1);
  const arrival=()=>world.records.find(row=>row.kind==='home-arrival'&&row.committed&&
   row.resources.nativeHomeArrival.sourceHome.reference.sourceRequest.flightRecoveryHit===encounter.hit);
  let arrived;
  for(let step=0;step<160&&!arrived;step++){
   await world.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
   await world.present();
   arrived=arrival();
  }
  assert(arrived,'The recovered Home18 did not reach Home19');
  await present(draw,arrived.packet.presented);
  const refuge=world.snapshot(),refugeFrame=draw.host.inspect().nativeRouteFrame;
  assert.equal(refuge.workers[0].status,'home');
  assert.equal(refuge.workers[0].hits,1);
  assert(!refugeFrame.bindings.some(row=>row.nativeHome));
  assert(refugeFrame.bindings.some(row=>row.nativeAnimalCrop?.generation===ref.generation));
  assert.deepEqual([...world.faults,...draw.errors],[]);
 }finally{draw?.client.dispose();await draw?.host.dispose();port1.close();port2.close();}
}

const isSecondHome=record=>record.kind==='home-route'&&record.resources.sourceRequest.flightRecoveryHit;

async function recoverFirstImpact(world){
 const cut=world.snapshot(),worker=cut.workers[0],at=cut.elapsed;
 const old=world.records.findLast(row=>row.kind==='animal-crop-route'&&row.committed).cropBinding;
 const pending=world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
 world.retireResourceEndpoint();
 await world.host.dispose();
 const hold=await pending;
 const retired=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
 assert(retired.terminal&&retired.callbacksSettled);
 assert.equal(world.authority.nativeIntentControlStatus().current.drained,true);
 const offer=await world.authority.terminalWorkerRoute({lossHoldId:30});
 assert.equal(offer?.encounter,'approach');
 await assert.rejects(world.authority.terminalWorkerRoute({lossHoldId:31}),/Exact moving encounter loss hold/);
 assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held moving encounter/);
 const {port1,port2}=new MessageChannel();
 let draw;
 try{
  draw=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:replacement}=await world.authority.attachHeldWorkerRoute(port1,'production-control',30,hold,offer);
  const {encounter,worldBoundary,members:[animal]}=replacement;
  assert.equal(encounter.version,5);
  assert.equal(encounter.hit,29209);
  assert.equal(encounter.at,at);
  assert.deepEqual(encounter.getUp,worker.recovery??null);
  const fallDuration=LOCOMOTION.sources.find(source=>source.profile===worker.profile).fallSeconds;
  assert.equal(encounter.phase,Math.fround(worker.recovery?.elapsed??(fallDuration-worker.fallRemaining)));
  assert.equal(animal.execution.x,cut.raid.animals[0].x);
  assert.equal(animal.execution.phase,cut.raid.animals[0].motionPhase);
  const ref=animal.resources.nativeAnimalCropRouteBinding.reference;
  assert.deepEqual(ref,old.reference);
  const {client}=draw;
  function bind(value){
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array([value,0,0,0]));
   const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   return {id:buffer.__remoteGpuId,group};
  }
  const pose=bind(encounter.phase),wrong=bind(encounter.phase-.125),gate=bind(1);
  const epoch=ref.worldBoundary.effectiveTime;
  client.registerClockBinding(draw.buffer,{semantic:'relative',byteOffset:0,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),nativeAnimalCrop:ref});
  const frame={nativeWorldBoundary:worldBoundary,clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]},
   recoveredEncounterFall:encounter,recoveredEncounterGateWitness:[{gateId:encounter.openingGates[0].gateId,id:gate.id,offset:0}]};
  const send=(b,withGate=true)=>present(draw,draw.frame(0,{...frame,...(b?{recoveryPoseWitness:{id:b.id,phaseOffset:0,weightOffset:4}}:{})},
    [draw.group,...(b?[b.group]:[]),...(withGate?[gate.group]:[])]));
  if(worker.recovery)assert.throws(()=>copyRecoveredEncounterPose({...encounter,getUp:{...encounter.getUp,dx:0}}),/GetUp/);
  else assert.throws(()=>copyRecoveredEncounterPose({...encounter,remaining:encounter.remaining-.125}),/animation phase/);
  await send(null);
  await assert.rejects(world.authority.checkHeldDraw(30,hold,offer),/Missing submitted/);
  await send(wrong);
  await assert.rejects(world.authority.checkHeldDraw(30,hold,offer),/Missing submitted/);
  await send(pose,false);
  await assert.rejects(world.authority.checkHeldDraw(30,hold,offer),/Missing submitted/);
  assert.equal(world.snapshot().elapsed,at);
  await send(pose);
  const proof=await world.authority.checkHeldDraw(30,hold,offer);
  assert.equal(proof.members[0].relativeTime,floorFloat32(at-epoch));
  assert.deepEqual(proof.encounterGateOpenings,[{gateId:1000000,opening:1}]);
  assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held moving encounter/);
  await world.attachRecoveredResources(draw,{cropGroups:[{ref,group:draw.group}]});
  await send(pose);
  assert.equal((await world.authority.checkHeldDraw(30,hold,offer)).frameSequence,proof.frameSequence);
  assert.equal(world.authority.resumeNativeIntentProduction(hold),true);
  const advance=async()=>{
   const result=await world.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
   await world.present();return JSON.parse(result.snapshot);
  };
  const next=await advance();
  if(worker.recovery)assert.equal(next.workers[0].recovery.elapsed,worker.recovery.elapsed+.02);
  else assert(Math.abs(next.workers[0].fallRemaining-(worker.fallRemaining-.02))<1e-8);
  assert.deepEqual([next.workers[0].x,next.workers[0].z],[worker.x,worker.z]);
  let displacement=worker.recovery;
  for(let i=0;i<400&&!world.records.some(isSecondHome);i++){
   const state=await advance();
   displacement=state.workers[0].recovery??displacement;
  }
  const acquired=()=>world.records.find(row=>isSecondHome(row)&&row.committed);
  await untilProduction(world,acquired);
  await present(draw,acquired().packet.presented);
  const request=acquired().resources.sourceRequest;
  assert.equal(request.flightRecoveryHit,encounter.hit);
  assert.deepEqual([request.pose.x,request.pose.z],[worker.x+displacement.dx,worker.z+displacement.dz]);
  const bindings=draw.host.inspect().nativeRouteFrame.bindings;
  assert(bindings.some(row=>row.nativeAnimalCrop?.generation===ref.generation),JSON.stringify(bindings));
  const normalHold=await world.authority.quiesceNativeIntentProduction();
  assert.equal(world.authority.resumeNativeIntentProduction(normalHold),true);
  assert.deepEqual([...world.faults,...draw.errors],[]);
 }finally{draw?.client.dispose();await draw?.host.dispose();port1.close();port2.close();}
}

async function secondHomeFixture(onReady){
 const seed=nativeFarmArrivalRouteFixture({peer:false});
 const state=structuredClone(seed.state);
 seed.close();
 const [worker]=state.workers,center=state.structures.find(row=>row.id===worker.centerId);
 const village=state.villages.find(row=>row.id===worker.villageId),service=centerServicePoint(center,state,.8);
 Object.assign(worker,{x:-21.5,z:-7.2,runRemaining:40});
 village.entry={x:-25,z:-5};
 center.x+=-14-service.x;center.z+=9.5-service.z;
 state.structures.push({id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,x:-14,z:5.3,yaw:0,
  maxHp:60,hp:60,status:'intact',villageId:village.id,cost:10,collapseRemaining:0});
 state.nextId=1000001;state.rng=3;
 state.dayPlan={done:false,at:state.time+14,group:['warthog']};
 const keys=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
 const world=await nativeProductionAuthority(state,{chunkKeys:keys,navigationView:{bounds:[-48,-48,48,48],eye:{x:-16.9,z:-8},target:{x:-8.9,z:-8}},
  nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true,captureHistoricalEvents:true,recoverEncounterLoss:true,
  onPrepare(record){if(isSecondHome(record))record.homeOriginPhase=true;},
  onReady(record){if(isSecondHome(record))return onReady(record);},
 });
 return {state,world};
}

async function advanceToSecondHome(state,world,reached,onStep=()=>{}){
  await untilProduction(world,()=>world.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  let elapsed=state.elapsed,hits=0;
  for(let index=0;index<700&&!reached();index++){
   const fine=elapsed>=29&&hits<2;
   const next=world.command({kind:'advance',steps:fine?1:4,seconds:fine?.02:.037,nightFastForward:false});
   if(next?.then){
    let settled=false;
    next.then(()=>{settled=true;},()=>{settled=true;});
    await untilProduction(world,()=>settled,{publish:false});
   }
   const step=await next;
   elapsed=step.elapsed;
   if(step.events.some(row=>row.type==='WorkerHit')){
    hits+=step.events.filter(row=>row.type==='WorkerHit').length;
    const retained=world.records.findLast(row=>row.kind==='animal-crop-route'&&row.committed);
    const {client,pipeline}=world;
    const nativeWorldBoundary=client.requiredNativeWorldBoundary();
    client.beginFrame({nativeWorldBoundary});
    const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,retained.cropGroup);pass.draw(3);pass.end();
    client.device.queue.submit([encoder.finish()]);
    let presented=false,failed;
    client.endFrame({nativeWorldBoundary,clock:{...world.clock,elapsed,safeUntil:elapsed,paused:true,segments:[]}})
     .then(()=>{presented=true;},error=>{failed=error;presented=true;});
    await untilProduction(world,()=>presented,{publish:false});
    if(failed)throw failed;
   }
   await world.present();
   onStep(step);
  }
  assert(reached()&&hits===1,'The settled gate case must reach the second Home READY after one hit');
  return elapsed;
}

test('terminal Draw loss during a settled-gate GetUp exit reissues Home18 and preserves Approach26', {timeout:45000}, async()=>{
 let held,release;
 const {state,world}=await secondHomeFixture(record=>{
  if(held)return;
  held=record;
  return new Promise(resolve=>{release=resolve;});
 });
 try{
  const elapsed=await advanceToSecondHome(state,world,()=>held);
  const suspension=world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  suspension.catch(()=>{});
  world.retireResourceEndpoint();release();release=null;
  await world.host.dispose();
  const hold=await suspension;
  const retired=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(retired.terminal&&retired.callbacksSettled);
  await assert.rejects(held.packet.presented);
  assert.equal(world.authority.nativeIntentProductionStatus().last.status,'cancelled');
  const offer=await world.authority.terminalWorkerRoute({lossHoldId:30});
  await proveReplacement(world,offer,hold,held,elapsed);

 }finally{release?.();await world.close();}
});

for(const phase of ['Fall','GetUp'])test(`terminal Draw restores the first gated ${phase} and its active Approach26 before and after Continue`, {timeout:65000}, async()=>{
 let checkpoint,cold;
 const {state,world}=await secondHomeFixture(()=>{});
 try{
  await advanceToSecondHome(state,world,()=>!!checkpoint,step=>{
   if(phase==='Fall'?step.events.some(event=>event.type==='WorkerHit'):JSON.parse(step.snapshot).workers[0].recovery?.elapsed>=1.6)
    checkpoint=world.command({kind:'snapshot',nativeAuthorityCheckpoint:true,visualTerrain:true});
  });
  const disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert(disk.saved);
  await recoverFirstImpact(world);
  const serialized=serialize(disk.state),saved=deserialize(serialized);
  cold=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(serialized),attach:false,emptyBeastPhysics:true,drawFarmGate:true,
   onPrepare(record){if(isSecondHome(record))record.homeOriginPhase=true;}});
  await cold.command({kind:'pause',reason:'loading-reveal'});
  await cold.attach();
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='animal-crop-route'&&row.committed));
  await publishEncounterMotionStartup({cut:encounterMotionStartup(saved),isCurrent:()=>true,
   client:{inspect:async()=>({drawExecution:{consumer:cold.host.inspect()}})},
   runtime:{submit:async command=>{await cold.present();return cold.command(command);}}});
  await cold.command({kind:'resume',reason:'loading-reveal'});
  await recoverFirstImpact(cold);
 }finally{await cold?.close();await world.close();}
});

test('Continue reacquires the saved GetUp exit and Approach26 before advancing the restored clock', {timeout:45000}, async()=>{
 let ready;
 const {state,world}=await secondHomeFixture(record=>{ready=record;});
 let cold;
 try{
  await advanceToSecondHome(state,world,()=>ready);
  await untilProduction(world,()=>ready.committed);
  await present(world,ready.packet.presented);
  for(let i=0;i<5;i++)await world.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
  const checkpoint=world.command({kind:'snapshot',nativeAuthorityCheckpoint:true,visualTerrain:true});
  const policy={nativeAuthority:true};
  const disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy,savedAt:0});
  assert(disk.saved);
  const serialized=serialize(disk.state),saved=deserialize(serialized),cut=settledMixedFlightStartup(saved);
  assert.equal(cut.version,5);
  assert(Math.abs(cut.homeRecovery.exitRemaining-.14)<1e-10);
  assert.equal(cut.homeRecovery.firstImpact,ready.resources.sourceRequest.flightRecoveryHit);
  assert.deepEqual(cut.gate,{id:'structure-1000000',opening:1,reservedByHome:false});
  assert.equal(saved.workers[0].nativeRouteAdmission,undefined);
  for(const [key,value] of [['firstImpact',cut.homeRecovery.firstImpact+1],['exitRemaining',.24]]){
   const forged=structuredClone(saved);
   forged.workerNativeAuthorityCheckpoint.raidFlight.homeRecovery[key]=value;
   assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(forged)),/native raid flight checkpoint/i);
  }
  cold=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(serialized),attach:false,emptyBeastPhysics:true,drawFarmGate:true});
  await cold.command({kind:'pause',reason:'loading-reveal'});
  const pending=cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  assert.equal(pending.saveAvailable,false);
  assert.equal(pending.nativeAuthorityCheckpoint,undefined);
  await cold.attach();
  const both=()=>cold.records.some(row=>row.kind==='home-route'&&row.committed)&&cold.records.some(row=>row.kind==='animal-crop-route'&&row.committed);
  await untilProduction(cold,both);
  const proof=await publishSettledMixedFlightStartup({cut,isCurrent:()=>true,
   client:{inspect:async()=>({drawExecution:{consumer:cold.host.inspect()}})},
   runtime:{submit:async command=>{await cold.present();return cold.command(command);}}});
  assert.equal(proof.home.relativeTime,0);
  assert.equal(proof.animal.relativeTime,0);
  assert.notEqual(proof.home.nativeHome.bodyId,proof.animal.nativeAnimalCrop.bodyId);
  assert.notEqual(proof.home.nativeHome.worldBoundary.authorityEpoch,ready.resources.worldBoundary.authorityEpoch);
  assert.equal(cold.snapshot().elapsed,saved.elapsed);
  assert.equal(cold.snapshot().workers[0].recoveryExitRemaining,cut.homeRecovery.exitRemaining);
  await cold.command({kind:'resume',reason:'loading-reveal'});
  const advance=async()=>{
   const reply=await cold.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
   assert(!reply.events.some(event=>['WorkerHit','WorkerIncapacitated','RaidSpawned'].includes(event.type)));
   await cold.present();
   return reply;
  };
  const first=await advance();
  assert.equal(first.elapsed,saved.elapsed+.02);
  assert(Math.abs(JSON.parse(first.snapshot).workers[0].recoveryExitRemaining-.12)<1e-10);
  const resaved=prepareWorkerCheckpoint(cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),{
   slotId:saved.slotId,policy,savedAt:1,
  });
  assert(resaved.saved);
  assert.equal(resaved.state.workerNativeAuthorityCheckpoint.raidFlight.homeRecovery.startedAt,cut.homeRecovery.startedAt);
  const arrival=()=>cold.records.find(row=>row.kind==='home-arrival'&&row.committed);
  for(let i=0;i<180&&!cold.records.some(row=>row.kind==='home-arrival');i++)await advance();
  await untilProduction(cold,arrival);
  await present(cold,arrival().packet.presented);
  const frame=cold.host.inspect().nativeRouteFrame;
  assert(!frame.bindings.some(row=>row.nativeHome));
  assert(frame.bindings.some(row=>row.nativeAnimalCrop?.bodyId===proof.animal.nativeAnimalCrop.bodyId));
  assert.equal(cold.snapshot().workers[0].status,'home');
  assert.equal(cold.snapshot().workers[0].hits,1);
  const events=[];
  for(let i=0;i<600&&!events.some(e=>e.type==='RaidEnded');i++)events.push(...(await advance()).events);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>e.targetId),[cut.animalPose.targetId]);
  assert.deepEqual([...world.faults,...cold.faults],[]);
 }finally{await cold?.close();await world.close();}
});

test('Save preserves the second Home request while READY is still pending', {timeout:65000}, async()=>{
 let held,release;
 let cold,coldReady,deliverColdReady;
 const {state,world}=await secondHomeFixture(record=>{
  if(held)return;
  held=record;
  return new Promise(resolve=>{release=resolve;});
 });
 try{
  const elapsed=await advanceToSecondHome(state,world,()=>held);
  const checkpoint=world.command({kind:'snapshot',nativeAuthorityCheckpoint:true,visualTerrain:true});
  const disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(held.committed,false);
  assert.equal(checkpoint.saveAvailable,true);
  assert(disk.saved);
  const serialized=serialize(disk.state),saved=deserialize(serialized),cut=settledMixedFlightStartup(saved);
  assert.equal(cut.version,6);
  assert.equal(cut.at,elapsed);
  assert.equal(cut.homePending,true);
  assert.equal(cut.homePath,undefined);
  assert.deepEqual(cut.homeRecovery,{firstImpact:held.resources.sourceRequest.flightRecoveryHit,startedAt:elapsed,exitRemaining:.24});
  assert.deepEqual(cut.gate,{id:'structure-1000000',opening:1,reservedByHome:false});
  for(const forgedCut of [
   {...cut,homePending:false},
   {...cut,homePath:[{x:0,z:0}]},
   {...cut,gate:{...cut.gate,opening:.5}},
   {...cut,homeRecovery:{...cut.homeRecovery,exitRemaining:.23}},
   {...cut,homeRecovery:{...cut.homeRecovery,firstImpact:cut.homeRecovery.firstImpact+1}},
  ]){
   const forged=structuredClone(saved);
   forged.workerNativeAuthorityCheckpoint.raidFlight=forgedCut;
   assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(forged)),/native raid flight checkpoint/i);
  }
  cold=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(serialized),attach:false,emptyBeastPhysics:true,drawFarmGate:true,
   onReady(record){if(isSecondHome(record)){coldReady=record;return new Promise(resolve=>{deliverColdReady=resolve;});}},
  });
  await cold.command({kind:'pause',reason:'loading-reveal'});
  assert.equal(cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).saveAvailable,false);
  await cold.attach();
  await untilProduction(cold,()=>coldReady);
  assert.equal(coldReady.resources.sourceRequest.flightRecoveryHit,cut.homeRecovery.firstImpact);
  assert.equal(coldReady.resources.worldBoundary.effectiveTime,elapsed);
  assert.notEqual(coldReady.resources.worldBoundary.authorityEpoch,held.resources.worldBoundary.authorityEpoch);
  assert.equal(cold.snapshot().elapsed,elapsed);
  assert.equal(cold.snapshot().workers[0].recoveryExitRemaining,.24);
  assert(!cold.records.some(row=>row.kind==='home-route'&&row.committed));
  deliverColdReady();deliverColdReady=null;
  await untilProduction(cold,()=>coldReady.committed&&cold.records.some(row=>row.kind==='animal-crop-route'&&row.committed));
  const proof=await publishSettledMixedFlightStartup({cut,isCurrent:()=>true,
   client:{inspect:async()=>({drawExecution:{consumer:cold.host.inspect()}})},
   runtime:{submit:async command=>{await cold.present();return cold.command(command);}}});
  assert.equal(proof.home.relativeTime,0);
  assert.equal(proof.animal.relativeTime,0);
  assert.notEqual(proof.home.nativeHome.bodyId,proof.animal.nativeAnimalCrop.bodyId);
  await cold.command({kind:'resume',reason:'loading-reveal'});
  const advance=async()=>{
   const reply=await cold.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
   assert(!reply.events.some(event=>['WorkerHit','WorkerIncapacitated','RaidSpawned'].includes(event.type)));
   await cold.present();
   return reply;
  };
  const first=await advance();
  assert.equal(first.elapsed,elapsed+.02);
  assert(Math.abs(JSON.parse(first.snapshot).workers[0].recoveryExitRemaining-.22)<1e-10);
  const acquired=cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.raidFlight;
  assert.equal(acquired.version,5);
  assert.equal(acquired.homeRecovery.startedAt,cut.at);
  for(let i=0;i<180&&!cold.records.some(row=>row.kind==='home-arrival');i++)await advance();
  const arrival=()=>cold.records.find(row=>row.kind==='home-arrival'&&row.committed);
  await untilProduction(cold,arrival);
  await present(cold,arrival().packet.presented);
  assert.equal(cold.snapshot().workers[0].hits,1);
 }finally{deliverColdReady?.();release?.();if(cold)await cold.close();await world.close();}
});

for(const phase of ['Fall','GetUp'])test(`Continue resumes the first gated ${phase} with the saved Approach26 still in motion`, {timeout:65000}, async()=>{
 let checkpoint,cold,ready,release;
 const {state,world}=await secondHomeFixture(()=>{});
 try{
  await advanceToSecondHome(state,world,()=>!!checkpoint,step=>{
   const reached=phase==='Fall'?step.events.some(event=>event.type==='WorkerHit'):
     JSON.parse(step.snapshot).workers[0].recovery?.elapsed>=1.6;
   if(reached)checkpoint=world.command({kind:'snapshot',nativeAuthorityCheckpoint:true,visualTerrain:true});
  });
  const disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert(disk.saved);
  const serialized=serialize(disk.state),saved=deserialize(serialized),source=saved.workerNativeAuthorityCheckpoint.encounter;
  assert.equal(source.version,phase==='Fall'?4:5);
  assert.deepEqual(source.gate,{id:'structure-1000000',opening:1});
  assert.equal(source.hit,29209);
  const savedWorker=saved.workers[0];
  if(phase==='Fall')assert(savedWorker.fallRemaining>0);
  else assert.deepEqual(source.getUp,savedWorker.recovery);
  assert.equal(saved.raid.animals[0].hitsRemaining,1);
  for(const forge of [
   state=>{state.workerNativeAuthorityCheckpoint.encounter.gate.id='structure-9';},
   state=>{state.structures.find(s=>s.gate).gateOpen=.8;},
   state=>{state.structures.find(s=>s.gate).hp-=1;},
   state=>{state.events.find(event=>event.id==='event-'+source.hit).nativeHomeImpact.home.gateIds=[9];},
   state=>{state.workerNativeAuthorityCheckpoint.encounter.approachPath=[{x:1,z:1}];},
  ]){
   const copy=structuredClone(saved);forge(copy);
   assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(copy)),/encounter|impact/i);
  }
  if(source.getUp)for(const forge of [
   copy=>{copy.workers[0].recovery.elapsed+=.1;},
   copy=>{copy.workers[0].recovery.elapsed+=.1;copy.workerNativeAuthorityCheckpoint.encounter.getUp.elapsed+=.1;},
   copy=>{copy.workers[0].recovery.dx+=.1;copy.workerNativeAuthorityCheckpoint.encounter.getUp.dx+=.1;},
   copy=>{copy.workers[0].recovery.travelLimit=.1;copy.workerNativeAuthorityCheckpoint.encounter.getUp.travelLimit=.1;},
  ]){
   const copy=structuredClone(saved);forge(copy);
   assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(copy)),/encounter|GetUp/i);
  }
  cold=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(serialized),attach:false,emptyBeastPhysics:true,drawFarmGate:true,
   onReady(record){if(!ready&&record.kind==='animal-crop-route'){ready=record;return new Promise(resolve=>{release=resolve;});}},
  });
  await cold.command({kind:'pause',reason:'loading-reveal'});
  await cold.attach();
  await untilProduction(cold,()=>ready);
  assert.equal(ready.committed,false);
  assert.equal(cold.snapshot().elapsed,saved.elapsed);
  assert.equal(cold.snapshot().workers[0].fallRemaining,savedWorker.fallRemaining);
  assert.deepEqual(cold.snapshot().workers[0].recovery,savedWorker.recovery);
  assert.equal(cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).saveAvailable,false);
  release();release=null;
  await untilProduction(cold,()=>ready.committed);
  const first=await publishEncounterMotionStartup({cut:encounterMotionStartup(saved),isCurrent:()=>true,
   client:{inspect:async()=>({drawExecution:{consumer:cold.host.inspect()}})},
   runtime:{submit:async command=>{await cold.present();return cold.command(command);}}});
  assert.equal(first.animal.relativeTime,0);
  assert.equal(first.clock.committedThrough,saved.elapsed);
  const resaved=cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  assert.equal(resaved.nativeAuthorityCheckpoint.encounter.hit,source.hit);
  assert.deepEqual(resaved.nativeAuthorityCheckpoint.encounter.getUp,source.getUp);
  await cold.command({kind:'resume',reason:'loading-reveal'});
  let latest;
  const events=[];
  const advance=async()=>{
   const reply=await cold.command({kind:'advance',steps:1,seconds:.02,nightFastForward:false});
   events.push(...reply.events);
   await cold.present();
   latest=reply;
  };
  if(source.getUp){
   await advance();
   const worker=JSON.parse(latest.snapshot).workers[0];
   assert.equal(worker.recovery.elapsed,source.getUp.elapsed+.02);
   assert.equal(worker.x,savedWorker.x);
   assert.equal(worker.z,savedWorker.z);
  }
  const home=()=>cold.records.find(row=>isSecondHome(row)&&row.committed);
  for(let i=0;i<450&&!cold.records.some(row=>isSecondHome(row));i++)await advance();
  await untilProduction(cold,home);
  await present(cold,home().packet.presented);
  assert.equal(home().resources.sourceRequest.flightRecoveryHit,source.hit);
  assert.equal(home().resources.sourceRequest.recoveryExit,.24);
  assert.notEqual(home().resources.sourceRequest.bodyId,first.animal.nativeAnimalCrop.bodyId);
  if(source.getUp){
   assert.equal(home().resources.sourceRequest.pose.x,savedWorker.x+source.getUp.dx);
   assert.equal(home().resources.sourceRequest.pose.z,savedWorker.z+source.getUp.dz);
  }
  const arrival=()=>cold.records.find(row=>row.kind==='home-arrival'&&row.committed);
  for(let i=0;i<180&&!cold.records.some(row=>row.kind==='home-arrival');i++)await advance();
  await untilProduction(cold,arrival);
  await present(cold,arrival().packet.presented);
  const frame=cold.host.inspect().nativeRouteFrame;
  assert(!frame.bindings.some(row=>row.nativeHome));
  assert(frame.bindings.some(row=>row.nativeAnimalCrop?.bodyId===first.animal.nativeAnimalCrop.bodyId));
  assert.equal(cold.snapshot().workers[0].status,'home');
  assert.equal(cold.snapshot().workers[0].hits,1);
  for(let i=0;i<600&&!events.some(e=>e.type==='RaidEnded');i++)await advance();
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>e.targetId),[saved.raid.animals[0].targetId]);
  assert(!events.some(e=>['RaidSpawned','WorkerHit','WorkerIncapacitated'].includes(e.type)));
  assert.deepEqual(JSON.parse(latest.snapshot).events.filter(e=>e.type==='WorkerHit').map(e=>e.id),['event-'+source.hit]);
  assert.deepEqual([...world.faults,...cold.faults],[]);
 }finally{release?.();await cold?.close();await world.close();}
});
