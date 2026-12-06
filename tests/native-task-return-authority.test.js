import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {createPlant} from '../src/simulation/crops.js';
import {PROFILES} from '../src/simulation/workforce.js';
import {createNativeTaskGameFixture} from './helpers/native-task-game-execution.js';
import {tick} from '../src/simulation/game.js';
import {MessageChannel} from 'node:worker_threads';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {floorFloat32} from '../src/float32-time.js';
import {recoveredStoppedGateSamplesMatch,stopFields} from '../src/world/native-stop24-task-recovery.js';
import {copyTask25HomeResources} from '../src/world/native-task25-home-recovery.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {copyNativeStoppedClock} from '../src/rendering/native-stopped-clock.js';
import {nativeHomeRequestContinuesIdleCycle,nativeHomeRequestContinuesInitialIdle} from '../src/world/native-home-request-reference.js';
import {serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';

const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
async function movingTask(profile,onReady,nativeWorkerLifecycle=false,onCommit,gate=null){
 const source=nativeIdleCycleGameFixture({mode:'rest',remaining:5,profile:profile.id,peer:false});let f;
 try{
  const state=structuredClone(source.state),worker=state.workers[0];state.time=profile.end-(gate?.lead??.55);
  const entry=state.villages.find(v=>v.id===worker.villageId);
  let chunkKeys;
  if(gate){
   const center=state.structures.find(row=>row.id===worker.centerId);
   Object.assign(worker,{x:-14,z:5.7});
   Object.assign(center,{x:-14,z:2});
   Object.assign(state.plants.find(row=>row.id==='plant-900098'),{x:worker.x,z:worker.z});
   state.structures.push({id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,
    x:-14,z:8.2,yaw:0,hp:60,maxHp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0,gateOpen:0});
   state.nextId=1000001;
   if(gate.count===2){
    state.structures.push({...state.structures.at(-1),id:'structure-1000001',created:29208,z:11.1});
    state.nextId=1000002;
   }
   entry.entry={x:-14,z:4.6};
   chunkKeys=[...Array.from({length:9},(_,i)=>[i%3-1,Math.floor(i/3)-1].join(',')),'2,-1','2,0','2,1'];
  }else entry.entry=source.point(-9,0);
  const point=gate?{x:-14,z:gate.count===2?13.4:11.8}:source.point(-4,6),target=createPlant(`plant-${state.nextId++}`,'mijo',point.x,point.z,worker.centerId);
  target.growth=999999;for(const slot of target.water)slot.status='manual';state.plants.push(target);
  f=await nativeProductionAuthority(state,{onReady,nativeWorkerLifecycle,onCommit,...(chunkKeys?{chunkKeys}:{})});
  await untilProduction(f,()=>f.records.some(r=>r.kind==='initial-idle-body'&&r.committed));
  assert.equal(f.command({kind:'harvest',id:'harvest-before-shift-end',targetId:target.id}).value,true);
  for(let i=0;i<4&&!f.records.some(r=>r.kind==='task-start'&&r.committed);i++){f.advance();await f.present();}
  await untilProduction(f,()=>f.records.some(r=>r.kind==='task-start'&&r.committed));
  const start=f.records.find(r=>r.kind==='task-start'&&r.committed),before=f.snapshot();
  return {f,start,before,source,async close(){await f.close();source.close();}};
 }catch(error){await f?.close();source.close();throw error;}
}
const pose=w=>[w.x,w.z,w.heading,w.runPhase,w.walkPhase,w.carryPhase];

async function homeAcrossGates({secondGate=false,time=300,nativeWorkerLifecycle=true,onPrepare,onReady,onCommit}={}){
 const seed=nativeIdleCycleGameFixture({peer:false,remaining:5,profile:'olderFemale'});
 const state=structuredClone(seed.state);seed.close();
 const [worker]=state.workers,village=state.villages.find(row=>row.id===worker.villageId);
 Object.assign(state.structures.find(row=>row.id===worker.centerId),{x:-14,z:2});
 Object.assign(worker,{x:-14,z:11.5,status:'returning',nativeRouteAdmission:'pending-home-resources',taskId:null,
  path:null,running:false,gateWaiting:false,idleState:null,destinationId:null,taskApproach:null});
 Object.assign(state,{time,pauses:[],raid:null,dayPlan:{done:true},nightPlan:{done:true},tasks:[]});
 village.entry={x:-14,z:4.6};
 const gateId=state.nextId++;
 state.structures.push({id:`structure-${gateId}`,created:state.sequence,kind:'wall',material:'zarzas',gate:true,
  x:-14,z:8.2,yaw:0,hp:60,maxHp:60,status:'intact',villageId:village.id,cost:10,collapseRemaining:0,gateOpen:0});
 const nextGateId=secondGate?state.nextId++:null;
 if(nextGateId){
  state.structures.push({...state.structures.at(-1),id:`structure-${nextGateId}`,z:6});
 }
 const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle,onPrepare,onReady,onCommit});
 return {f,gateId,nextGateId,gate:(view,id=gateId)=>view.structures.find(row=>row.id===`structure-${id}`)};
}

test('night speed changes keep the acquired Home18 corridor and the opening gate on the same clock',async()=>{
 const {f,gateId,gate}=await homeAcrossGates();
 async function step(nightFastForward){
  const packet=await f.command({kind:'advance',seconds:.02,steps:1,nightFastForward,captureClockSegments:true});
  await f.present();
  return {packet,state:JSON.parse(packet.snapshot),...f.host.inspect()};
 }
 function witness(draw){
  const {nativeRouteFrame:frame,nativeCausalClock:clock}=draw;
  const motor=frame.bindings.find(row=>row.nativeGate?.gateId===gateId&&row.semantic==='relative');
  const home=frame.bindings.find(row=>row.nativeHome&&row.semantic==='relative');
  assert(motor&&home);
  assert.deepEqual(motor.nativeGate.worldBoundary,home.nativeHome.worldBoundary);
  assert.equal(motor.elapsed,home.elapsed);
  assert(motor.elapsed<=clock.committedThrough);
  assert(clock.committedThrough-motor.elapsed<1e-6);
  assert.equal(clock.committedThrough,draw.state.elapsed);
  return {motor,home,clock};
 }
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='home-route'&&row.committed));
  let base;
  for(let i=0;i<60;i++){
   const draw=await step(false);
   if(gate(draw.state).gateOpen>0&&draw.state.workers[0].gateWaiting){base=draw;break;}
  }
  assert(base&&gate(base.state).gateOpen<1);
  const first=witness(base);
  assert.equal(first.clock.rate,1);
  let previous=base;
  for(const [speed,delta] of [[5,.1],[1,.02]]){
   const draw=await step(speed===5),sample=witness(draw);
   assert.equal(sample.clock.rate,speed);
   assert.equal(sample.clock.anchorLogicalTime,previous.state.elapsed);
   assert.deepEqual(sample.motor.nativeGate,first.motor.nativeGate);
   assert.deepEqual(sample.home.nativeHome,first.home.nativeHome);
   assert.deepEqual(draw.packet.clockSegments.segments.map(part=>part.rate),[speed]);
   assert(Math.abs(draw.state.elapsed-previous.state.elapsed-delta)<1e-9);
   assert(Math.abs(gate(draw.state).gateOpen-gate(previous.state).gateOpen-delta/.6)<1e-9);
   assert.deepEqual(pose(draw.state.workers[0]),pose(base.state.workers[0]));
   previous=draw;
  }
  for(let i=0;i<130&&!f.records.some(row=>row.kind==='home-arrival'&&row.committed);i++)await step(true);
  const arrivals=f.records.filter(row=>row.kind==='home-arrival'&&row.committed);
  assert.equal(arrivals.length,1);
  assert.equal(arrivals[0].resources.nativeHomeArrival.bodyId,first.home.nativeHome.bodyId);
  assert.equal(f.snapshot().workers[0].status,'home');
  assert.deepEqual([...f.faults,...f.host.inspect().errors],[]);
 }finally{await f.close();}
});

for(const mode of ['while opening','future closed gate','cancel READY','missing clock','missing motor','replace Draw after GO','replace Draw before first submit','advance before replacing Draw','reload after removing opening gate','reload after removing closed gate'])
test(`removing a gate during Home18 retains its crossing and the other motor (${mode})`,async()=>{
 const releaseReady=deferred(),reload=mode.startsWith('reload');
 let committedWorld,coldReady;
 let {f,gateId,nextGateId,gate}=await homeAcrossGates({secondGate:true,time:280,
  nativeWorkerLifecycle:!reload&&mode!=='advance before replacing Draw',
  onPrepare(record){if(record.kind==='barrier-addition'){
   record.omitHomeClock=mode==='missing clock';record.omitHomeMotor=mode==='missing motor';
  }},
  onReady(record){if(record.kind==='barrier-addition')return releaseReady.promise;},
  onCommit(record,receipt){if(record.kind==='barrier-addition')committedWorld=receipt.worldBoundary;}});
 let ports,replacement,attached=false;
 async function settle(promise){
  let done=false;
  promise.then(()=>done=true,()=>done=true);
  for(let i=0;i<2000&&!done;i++)await f.present();
  assert(done,'gate removal did not settle');
  return promise;
 }
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='home-route'&&row.committed));
  let cut;
  for(let i=0;i<100;i++){
   await f.command({kind:'advance',seconds:.02,steps:1,nightFastForward:false});
   await f.present();cut=f.snapshot();
   if(gate(cut).gateOpen>0&&cut.workers[0].gateWaiting)break;
  }
  assert(gate(cut).gateOpen>0&&gate(cut).gateOpen<1);
  assert.equal(gate(cut,nextGateId).gateOpen,0);
  const removedId=['future closed gate','reload after removing closed gate'].includes(mode)?nextGateId:gateId;
  const survivor=removedId===gateId?nextGateId:gateId;
  const command={kind:'removeWall',id:'remove-gate-on-home',targetId:`structure-${removedId}`};
  const oldFrame=f.host.inspect().nativeRouteFrame,oldHome=oldFrame.bindings.find(row=>row.nativeHome);
  const motorIds=frame=>frame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId);
  assert.deepEqual(motorIds(oldFrame),[gateId,nextGateId]);
  const preparation=f.authority.prepareNativeStructureCommand(command);
  if(mode==='missing clock'||mode==='missing motor'){
   await assert.rejects(settle(preparation),mode==='missing clock'?/lacks its exact Home18 clock/:/lacks a surviving Home18 motor/);
   const unchanged=f.snapshot();
   assert.deepEqual(unchanged.structures,cut.structures);
   assert.deepEqual(unchanged.workers,cut.workers);
   assert.deepEqual(unchanged.ledger,cut.ledger);
   return;
  }
  let barrier;
  for(let i=0;i<2000&&!barrier?.packet;i++){
   await f.present();barrier=f.records.find(row=>row.kind==='barrier-addition');
  }
  assert(barrier?.packet&&!barrier.committed);
  assert.deepEqual(barrier.resources.nativeBarrierAddition.removal.retainedHomes.map(owner=>owner.bodyId),[oldHome.nativeHome.bodyId]);
  const before=f.snapshot();
  assert.deepEqual(before.ledger,cut.ledger);
  assert.deepEqual(pose(before.workers[0]),pose(cut.workers[0]));
  assert.deepEqual(before.structures,cut.structures);
  assert.deepEqual(motorIds(f.host.inspect().nativeRouteFrame),[gateId,nextGateId]);
  releaseReady.resolve();
  await settle(preparation);
  const committed=mode!=='cancel READY',advanceWithoutDraw=mode==='advance before replacing Draw';
  const beforeFirstSubmit=mode==='replace Draw before first submit'||advanceWithoutDraw;
  if(committed){
   const result=beforeFirstSubmit?await f.structureCommand(command):await settle(f.structureCommand(command));
   assert.equal(result.value,true,result.rejection);
   assert.deepEqual(result.events.map(event=>event.type),['WallRemoved']);
   assert.deepEqual(JSON.parse(result.snapshot).ledger.entries[command.id],{n:'10',d:'1'});
  }
  const finish=f.authority.finishNativeStructureCommand(command);
  if(beforeFirstSubmit){
   await finish;
   for(let i=0;i<200&&!committedWorld;i++){
    await flush();await new Promise(resolve=>setImmediate(resolve));await f.host.idle();
   }
   assert(committedWorld,'removal commit did not reach Draw before loss');
   if(advanceWithoutDraw){
    const advance=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    assert.equal(advance.stepsExecuted,2);
    assert(advance.elapsed>committedWorld.effectiveTime);
   }
  }
  else{await settle(finish);await f.present();}
  assert.equal(!!gate(f.snapshot(),removedId),!committed);
  const newFrame=f.host.inspect().nativeRouteFrame,newHome=newFrame.bindings.find(row=>row.nativeHome);
  assert.deepEqual(motorIds(newFrame),committed&&!beforeFirstSubmit?[survivor]:[gateId,nextGateId]);
  assert.deepEqual(newHome.nativeHome,oldHome.nativeHome);
  assert.equal(newHome.executionEpoch,oldHome.executionEpoch);
  assert.equal(newHome.relativeTime,oldHome.relativeTime);
  if(beforeFirstSubmit){
   assert.equal(newFrame.sequence,oldFrame.sequence);
   assert.deepEqual(newFrame.worldBoundary,oldFrame.worldBoundary);
   assert(committedWorld.ticket>oldFrame.worldBoundary.ticket);
  }
  if(mode==='replace Draw after GO'||beforeFirstSubmit){
   const abandoned=beforeFirstSubmit?assert.rejects(barrier.packet.presented):null;
   const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
   f.gpu.device.destroy();f.retireResourceEndpoint();const hold=await holding;
   const terminal=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
   assert(terminal.terminal&&terminal.callbacksSettled);
   const route=await f.authority.terminalWorkerRoute();
   assert.deepEqual(route,{version:2,members:[{kind:18,actorId:oldHome.nativeHome.actorId}],retainedGateRemoval:true});
   ports=new MessageChannel();replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
    {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
   const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
   const [{execution,resources}]=source.members,{reference:ref}=execution.binding,epoch=ref.worldBoundary.effectiveTime;
   const worldBoundary=committedWorld;
   assert.deepEqual(source.worldBoundary,worldBoundary);
   assert.deepEqual(resources.presentation.gates.map(row=>row.gateId),[survivor]);
   assert.equal(ref.bodyId,oldHome.nativeHome.bodyId);
   const forged=structuredClone(source.retainedGateRemoval);
   for(const entry of [forged.binding.reference,forged.binding.preparedReference])entry.removal.retainedHomes[0].bodyId++;
   assert.throws(()=>copyNativeRecoveryGroup({version:2,members:[{kind:18,proof:execution.binding}],retainedGateRemoval:forged},worldBoundary),/differs from its retained routes/);
   const {client,buffer,host,group}=replacement;
   const resourceEnd=nativeClockResourceEnd(epoch,ref.endTime);
   client.registerClockBinding(buffer,{byteOffset:0,epoch,semantic:'relative',resourceEnd,nativeHome:ref});
   const gateBuffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(gateBuffer,0,new Float32Array(4));
   client.registerClockBinding(gateBuffer,{byteOffset:0,epoch,semantic:'relative',resourceEnd,
    nativeGate:{gateId:survivor,worldBoundary:ref.worldBoundary}});
   const motor=client.device.createBindGroup({entries:[{binding:0,resource:{buffer:gateBuffer}}]});
   const at=execution.executedThrough,metadata={nativeWorldBoundary:worldBoundary,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
   await assert.rejects(replacement.frame(0,metadata,[group]),/Replacement requires its bound worker clock/);
   const packet=replacement.frame(0,metadata,[group,motor]);
   await flush();await host.idle();host.present();await packet;
   const proof=await f.authority.checkHeldDraw(30,hold,route);
   assert.equal(proof.removedGateId,removedId);
   assert.equal(proof.members[0].relativeTime,advanceWithoutDraw?floorFloat32(at-epoch):newHome.relativeTime);
   assert.equal(proof.members[0].nativeGate.gateId,survivor);
   await f.attachRecoveredResources(replacement,{homeGateGroups:[null,motor]});attached=true;
   assert(f.authority.resumeNativeIntentProduction(hold));
   await abandoned;
  }
  if(reload){
   const snapshot=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(snapshot,{slotId:f.snapshot().slotId,policy:{nativeAuthority:true},savedAt:0});
   assert(saved.saved);
   const disk=JSON.parse(serialize(saved.state));
   assert.deepEqual(pose(disk.workers[0]),pose(f.snapshot().workers[0]));
   assert.equal(gate(disk,removedId),undefined);
   assert.equal(gate(disk,survivor).gateOpen,gate(f.snapshot(),survivor).gateOpen);
   if(removedId===nextGateId)assert(gate(disk,survivor).gateOpen>0&&gate(disk,survivor).gateOpen<1);
   else assert.equal(gate(disk,survivor).gateOpen,0);
   assert.deepEqual(disk.ledger.entries[command.id],{n:'10',d:'1'});
   coldReady=deferred();
   await f.close();
   f=await nativeProductionAuthority(saved.state,{...savedNativeAuthorityOptions(serialize(saved.state)),transportSession:'home-after-removal',
    onReady(record){if(record.kind==='home-route')return coldReady.promise;}});
   await untilProduction(f,()=>f.records.some(row=>row.kind==='home-route'&&row.packet),{publish:false});
   const pending=f.records.find(row=>row.kind==='home-route');
   assert(!pending.committed);
   assert.deepEqual(pose(f.snapshot().workers[0]),pose(disk.workers[0]));
   assert.equal(gate(f.snapshot(),survivor).gateOpen,gate(disk,survivor).gateOpen);
   assert.deepEqual(pending.resources.gates.map(row=>row.gateId),[survivor]);
   assert.notEqual(pending.resources.worldBoundary.authorityEpoch,committedWorld.authorityEpoch);
   coldReady.resolve();
   await untilProduction(f,()=>pending.committed);
   const restored=f.host.inspect().nativeRouteFrame;
   assert.equal(restored.clockElapsed,disk.elapsed);
   assert.equal(restored.bindings.find(row=>row.nativeHome&&row.semantic==='relative').relativeTime,0);
   assert.deepEqual(motorIds(restored),[survivor]);
  }
  for(let i=0;i<160&&!f.records.some(row=>row.kind==='home-arrival'&&row.committed);i++){
   await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true});
   await f.present();
  }
  const first=f.records.find(row=>row.kind==='home-route'&&row.committed),arrivals=f.records.filter(row=>row.kind==='home-arrival'&&row.committed);
  assert.equal(f.records.filter(row=>row.kind==='home-route'&&row.committed).length,1);
  assert.equal(arrivals.length,1);
  assert.equal(arrivals[0].resources.nativeHomeArrival.bodyId,first.resources.nativeHome.bodyId);
  assert.deepEqual(arrivals[0].resources.nativeHomeArrival.sourceHome.gateIds,committed?[survivor]:[gateId,nextGateId]);
  assert.equal(f.snapshot().workers[0].status,'home');
  if(reload)assert.deepEqual(f.snapshot().ledger.entries[command.id],{n:'10',d:'1'});
  assert.deepEqual([...f.faults,...(replacement?.host??f.host).inspect().errors],[]);
 }finally{
  releaseReady.resolve();coldReady?.resolve();await f.close();
  if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
  ports?.port1.close();ports?.port2.close();
 }
});

test('a watering action acquired before shift end settles to the same native body and goes home',async()=>{
 const profile=PROFILES.find(p=>p.id==='youngMale');
 const source=nativeIdleCycleGameFixture({mode:'rest',remaining:5,profile:profile.id,peer:false});
 const holdHome=deferred();
 let f,home,idle,action;
 try{
  const state=structuredClone(source.state),worker=state.workers[0];
  state.time=profile.end-3;
  state.villages.find(v=>v.id===worker.villageId).entry=source.point(-9,0);
  const crop=state.plants[0],position=source.point(-3,0);
  Object.assign(crop,position);
  crop.water[0].status='due';
  f=await nativeProductionAuthority(state,{nativeWorkerLifecycle:true,onCommit(record,data){
   if(record.kind==='task-action')action=data.nativeTaskActionBinding;
   if(record.resources.nativeInitialIdleBody?.wateringSource)idle=data.nativeInitialIdleBodyBinding;
  },onReady(record){
   if(record.kind==='home-route'){home=record;return holdHome.promise;}
  }});
  const advance=async()=>{
   f.advance(.05);
   await f.present();await flush();
  };
  const completedWatering=()=>f.records.find(record=>record.kind==='initial-idle-body'&&record.resources.nativeInitialIdleBody.wateringSource);
  for(let i=0;i<180&&!completedWatering();i++)await advance();
  await untilProduction(f,()=>completedWatering()?.committed);
  assert(action&&idle);
  assert(state.time+action.reference.worldBoundary.effectiveTime-state.elapsed<profile.end);
  const published=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),stationary=JSON.parse(published.snapshot);
  assert(stationary.time>=profile.end);
  assert.equal(stationary.workers[0].nativeRouteAdmission,'native-idle');
  assert.equal(published.saveAvailable,false);
  assert.throws(()=>serialize(stationary),/Invalid native initial Idle declaration/);
  assert.equal(stationary.events.filter(e=>e.type==='WaterSatisfied'&&e.targetId===crop.id).length,1);
  assert.equal(idle.reference.bodyId,action.reference.request.bodyId);
  const currentPose=pose(stationary.workers[0]);
  await untilProduction(f,()=>f.host.inspect().nativeRouteFrame?.worldBoundary?.ticket===idle.reference.worldBoundary.ticket);
  assert(f.host.inspect().nativeRouteFrame.bindings.some(binding=>binding.nativeInitialIdleBody?.bodyId===idle.reference.bodyId));
  await advance();
  await untilProduction(f,()=>home?.packet);
  const current=f.snapshot();
  assert.equal(current.workers[0].nativeRouteAdmission,'pending-home-resources');
  assert.deepEqual(pose(current.workers[0]),currentPose);
  assert.equal(home.resources.bodyId,idle.reference.bodyId);
  assert(nativeHomeRequestContinuesInitialIdle(home.resources.sourceRequest,idle.reference.sourceRequest));
  assert(!f.records.slice(f.records.indexOf(completedWatering())+1).some(record=>record.kind==='idle-cycle'));
  holdHome.resolve();
  await untilProduction(f,()=>home.committed);
  const arrival=()=>f.records.find(record=>record.kind==='home-arrival');
  for(let i=0;i<180&&!arrival();i++)await advance();
  await untilProduction(f,()=>arrival()?.committed);
  await untilProduction(f,()=>f.host.inspect().nativeRouteFrame?.worldBoundary?.ticket>home.resources.worldBoundary.ticket&&!f.host.inspect().nativeRouteFrame.bindings.length);
  assert.equal(f.snapshot().workers[0].status,'home');
  assert.equal(f.snapshot().events.filter(e=>e.type==='WaterSatisfied'&&e.targetId===crop.id).length,1);
  assert.deepEqual(f.faults,[]);
 }finally{holdHome.resolve();await f?.close();source.close();}
});

test('unsupported return checks the same rounded clock edge before moving native bodies',()=>{
 const f=createNativeTaskGameFixture();try{
  const end=Math.min(...f.state.workers.map(w=>PROFILES.find(p=>p.id===w.profile).end));
  f.state.time=end-.05-4.5e-12;const elapsed=f.state.elapsed,at=f.state.time,bodies=[f.body(1),f.body(3)],tasks=f.state.workers.map(w=>w.taskId);
  assert(at+.05<end);assert(Math.abs(at+.05-end)<1e-9);
  f.nav.intentTaskPlanner={...f.planner,nativeTaskReturnSource:()=>null};
  assert.throws(()=>tick(f.state,.05,f.nav),/unsupported return boundary/);
  assert.equal(f.state.time,at);assert.equal(f.state.elapsed,elapsed);assert.deepEqual([f.body(1),f.body(3)],bodies);assert.deepEqual(f.state.workers.map(w=>w.taskId),tasks);
 }finally{f.close();}
});

for(const kind of ['initial-idle-body','idle-cycle'])test(`shift end cancels a retained Task14 READY and returns from the stationary ${kind} owner`,async()=>{
 const profile=PROFILES.find(p=>p.id==='youngMale');
 const source=nativeIdleCycleGameFixture({mode:'rest',remaining:5,profile:profile.id,peer:false});
 const taskReady=deferred(),homeReady=deferred();
 let f,pending,home,initial,cycle;
 try{
  const state=structuredClone(source.state),worker=state.workers[0];
  state.time=profile.end-.45;
  state.villages.find(v=>v.id===worker.villageId).entry=source.point(-9,0);
  const point=source.point(-4,6),target=createPlant(`plant-${state.nextId++}`,'mijo',point.x,point.z,worker.centerId);
  target.growth=999999;
  for(const water of target.water)water.status='manual';
  state.plants.push(target);
  f=await nativeProductionAuthority(state,{onCommit:(_record,data)=>{
   initial??=data.nativeInitialIdleBodyBinding;
   cycle??=data.nativeIdleCycleBinding;
  },onReady:async record=>{
   if(record.kind==='task-start'){pending=record;await taskReady.promise;}
   if(record.kind==='home-route'&&!home){home=record;await homeReady.promise;}
  }});
  await untilProduction(f,()=>f.records.some(r=>r.kind===kind&&r.committed));
  assert.equal(f.command({kind:'harvest',id:'harvest-with-late-task-ready',targetId:target.id}).value,true);
  for(let i=0;i<5&&!pending;i++){f.advance(.025);await f.present();}
  await untilProduction(f,()=>pending);
  const before=f.snapshot(),assigned=before.workers[0],taskId=assigned.taskId;
  assert(before.time<profile.end);
  assert.equal(assigned.nativeRouteAdmission,'pending-resources');
  assert.equal(before.tasks.find(row=>row.id===taskId)?.workerId,worker.id);
  assert.equal(pending.committed,false);
  for(let i=0;i<20&&f.snapshot().time<profile.end;i++){
   const current=f.snapshot();
   f.command({kind:'advance',seconds:Math.min(.025,profile.end-current.time),steps:1,nightFastForward:false});
   await f.present();
  }
  const expired=f.snapshot(),held=expired.workers[0];
  assert.equal(expired.time,profile.end);
  assert.equal(held.nativeRouteAdmission,'pending-home-resources');
  assert.deepEqual(pose(held),pose(assigned));
  assert.equal(held.runRemaining,assigned.runRemaining);
  assert.equal(held.taskId,null);
  assert.equal(expired.tasks.find(row=>row.id===taskId)?.workerId,null);
  assert.deepEqual(expired.ledger,before.ledger);
  const cancelled=assert.rejects(pending.packet.presented);
  taskReady.resolve();
  await cancelled;
  await untilProduction(f,()=>home);
  assert.equal(pending.aborted,true);
  assert.equal(home.resources.bodyId,pending.resources.bodyId);
  if(kind==='idle-cycle')assert(nativeHomeRequestContinuesIdleCycle(home.resources.sourceRequest,cycle));
  else{
   assert.equal(cycle,undefined);
   assert(nativeHomeRequestContinuesInitialIdle(home.resources.sourceRequest,initial.reference.sourceRequest));
  }
  f.advance(.05);
  assert.deepEqual(pose(f.snapshot().workers[0]),pose(assigned));
  homeReady.resolve();
  await untilProduction(f,()=>home.committed);
  for(let i=0;i<120&&!f.records.some(r=>r.kind==='home-arrival');i++){f.advance(.15);await f.present();}
  await untilProduction(f,()=>f.records.some(r=>r.kind==='home-arrival'&&r.committed));
  assert.equal(f.snapshot().workers[0].status,'home');
  assert(f.records.every(r=>!r.committed||!['task-start','task-action','task-route-stop'].includes(r.kind)));
  assert.deepEqual(f.faults,[]);
  assert.deepEqual(f.errors,[]);
 }finally{taskReady.resolve();homeReady.resolve();await f?.close();source.close();}
});

for(const profile of PROFILES)test(`${profile.id}: ordinary shift end retains Task through delayed READY25, then Home18 and absence19`,async()=>{
 const stop=deferred(),home=deferred();let stopReady=false,homeReady=false;
 const t=await movingTask(profile,async record=>{
  if(record.kind==='task-route-stop'){stopReady=true;await stop.promise;}
  if(record.kind==='home-route'){homeReady=true;await home.promise;}
 });const {f,start,before}=t,taskId=before.workers[0].taskId,actor=before.workers[0].id;
 try{
  for(let i=0;i<16&&!stopReady;i++){f.advance();await f.present();}
  await untilProduction(f,()=>stopReady);
  const waiting=f.snapshot(),stopRecord=f.records.find(r=>r.kind==='task-route-stop');
  assert(waiting.time>=profile.end);assert.equal(stopRecord.committed,false);
  assert.equal(waiting.workers[0].status,'walking');assert.equal(waiting.workers[0].nativeRouteAdmission,'native-task');
  assert.equal(waiting.workers[0].taskId,taskId);assert.equal(waiting.tasks.find(t=>t.id===taskId).workerId,actor);
  const stoppedOwner=stopRecord.resources.nativeStop.routes.find(r=>r.nativeRoute.actorId===start.resources.actorId);
  assert.equal(stoppedOwner.bodyId,start.resources.bodyId);
  f.command({kind:'pause',reason:'task-stop-proof'});const paused=f.snapshot();f.advance();assert.deepEqual(pose(f.snapshot().workers[0]),pose(paused.workers[0]));
  assert.equal(f.snapshot().elapsed,paused.elapsed);f.command({kind:'resume',reason:'task-stop-proof'});
  for(let i=0;i<3;i++){f.advance();await f.present();}
  const later=f.snapshot();assert.notDeepEqual(pose(later.workers[0]),pose(waiting.workers[0]));
  assert.equal(later.workers[0].taskId,taskId);assert.equal(later.tasks.find(t=>t.id===taskId).workerId,actor);
  assert.equal(f.records.filter(r=>r.kind==='home-route').length,0);
  stop.resolve();await untilProduction(f,()=>homeReady);
  assert.equal(stopRecord.committed,true);const held=f.snapshot(),worker=held.workers[0];
  assert.equal(worker.status,'returning');assert.equal(worker.nativeRouteAdmission,'pending-home-resources');
  assert.equal(worker.taskId,null);assert.equal(held.tasks.find(t=>t.id===taskId).workerId,null);
  const homeRecord=f.records.find(r=>r.kind==='home-route');assert.equal(homeRecord.resources.bodyId,start.resources.bodyId);
  for(let i=0;i<3;i++){f.advance();await f.present();}
  assert.deepEqual(pose(f.snapshot().workers[0]),pose(worker));
  home.resolve();await untilProduction(f,()=>homeRecord.committed);
  for(let i=0;i<250&&!f.records.some(r=>r.kind==='home-arrival');i++){f.advance();await f.present();}
  await untilProduction(f,()=>f.records.some(r=>r.kind==='home-arrival'&&r.committed));
  assert.equal(f.snapshot().workers[0].status,'home');
  assert.deepEqual(f.records.filter(r=>r.committed).map(r=>r.kind),['initial-idle-body','task-start','task-route-stop','home-route','home-arrival']);
  assert.equal(f.host.inspect().failed,false);assert.deepEqual(f.faults,[]);assert.deepEqual(f.errors,[]);
 }finally{stop.resolve();home.resolve();await t.close();}
});

test('a rejected Task25 preparation never publishes Task25 or Home and fails closed',async()=>{
 const ready=deferred();let stopReady=false;
 const t=await movingTask(PROFILES.find(p=>p.id==='youngMale'),async r=>{if(r.kind==='task-route-stop'){stopReady=true;await ready.promise;throw Error('deliberate Task25 READY rejection');}});
 try{
  for(let i=0;i<16&&!stopReady;i++){t.f.advance();await t.f.present();}await untilProduction(t.f,()=>stopReady);
  const state=t.f.snapshot();assert.equal(state.workers[0].taskId,t.before.workers[0].taskId);
  assert.equal(state.workers[0].nativeRouteAdmission,'native-task');assert.equal(state.tasks.find(t=>t.id===state.workers[0].taskId).workerId,state.workers[0].id);
  ready.resolve();
  for(let i=0;i<200&&t.f.authority.nativeIntentProductionStatus().phase!=='failed';i++)await t.f.present();
  assert.equal(t.f.authority.nativeIntentProductionStatus().phase,'failed');
  assert.equal(t.f.records.filter(r=>r.kind==='task-route-stop'&&r.committed).length,0);assert.equal(t.f.records.filter(r=>r.kind==='home-route').length,0);
  assert.throws(()=>t.f.snapshot(),/deliberate Task25 READY rejection/);
 }finally{ready.resolve();await t.close();}
});

for(const {name,endpointFirst=false,gate} of [
 {name:'hold first'},{name:'endpoint first',endpointFirst:true},
 {name:'opening gate',gate:{lead:.4,count:1,opening:true}},
 {name:'settled gate',endpointFirst:true,gate:{lead:2,count:1,opening:false}},
 {name:'opening and future gates',gate:{lead:.4,count:2,opening:true}},
 {name:'settled and future gates',endpointFirst:true,gate:{lead:2,count:2,opening:false}}
])
test(`terminal Task25 presents the stopped body before resuming Home18 (${name})`,{timeout:30000},async()=>{
 const ready=deferred(),stopReady=deferred();let pending,proposedStop,stop,replacement,attached=false;
 const ports=new MessageChannel();
 const t=await movingTask(PROFILES.find(p=>p.id==='youngMale'),record=>{
  if(record.kind==='home-route'&&!pending){pending=record;return ready.promise;}
  if(gate&&record.kind==='task-route-stop'){proposedStop=record;return stopReady.promise;}
 },true,(_record,data)=>{stop??=data.nativeTaskRouteStopBinding;},gate);
 const {f}=t;
 try{
  if(gate){
   assert.deepEqual(t.start.resources.gates.map(row=>row.gateId),gate.count===2?[1000000,1000001]:[1000000]);
   for(let i=0;i<45&&!proposedStop;i++){f.advance(.025);await f.present();}
   await untilProduction(f,()=>proposedStop);
   const waiting=f.snapshot(),opening=waiting.structures.find(row=>row.id==='structure-1000000').gateOpen;
   assert.equal(waiting.workers[0].nativeRouteAdmission,'native-task');
   assert.equal(proposedStop.committed,false);
   const expectedIds=[...(gate.opening?[1000000]:[]),...(gate.count===2?[1000001]:[])];
   assert.deepEqual(proposedStop.resources.nativeStop.gates.map(row=>row.gateId),expectedIds);
   assert(gate.opening?opening>0&&opening<1:opening===1);
   f.advance(.025);await f.present();
   stopReady.resolve();
  }
  for(let i=0;i<18&&!pending;i++){f.advance(.025);await f.present();}
  await untilProduction(f,()=>pending&&f.host.inspect().nativeRouteFrame?.bindings.some(row=>
   row.nativeStopped?.kind==='native-task-route-stopped-body'));
  const cut=f.snapshot(),worker=cut.workers[0],bindings=f.host.inspect().nativeRouteFrame.bindings;
  const old=bindings.find(row=>row.nativeStopped?.kind==='native-task-route-stopped-body');
  const oldMotors=bindings.filter(row=>row.nativeStopped?.kind==='native-task-route-stopped-gate');
  if(gate){
   assert.deepEqual(oldMotors.map(row=>row.nativeStopped.gateId),stop.reference.gates.map(row=>row.gateId));
   const opening=cut.structures.find(row=>row.id==='structure-1000000').gateOpen;
   if(gate.opening)assert(opening>0&&opening<1);
   else{
    assert.equal(opening,1);
    assert(bindings.some(row=>row.nativeGate?.gateId===1000000));
   }
   if(gate.count===2)assert.equal(cut.structures.find(row=>row.id==='structure-1000001').gateOpen,0);
   for(const motor of oldMotors){
    const wall=cut.structures.find(row=>row.id===`structure-${motor.nativeStopped.gateId}`);
    assert.equal(motor.opening,Math.fround(wall.gateOpen));
    assert.deepEqual(motor.worldBoundary,stop.reference.worldBoundary);
   }
  }
  assert.equal(worker.nativeRouteAdmission,'pending-home-resources');
  assert.equal(pending.committed,false);
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();ready.resolve();};
  if(endpointFirst){retire();await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().last?.status==='cancelled');}
  const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(!endpointFirst)retire();
  const hold=await holding;
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const terminal=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(terminal.terminal&&terminal.callbacksSettled&&pending.aborted&&!pending.committed);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:25,actorId:pending.resources.nativeHome.actorId});
  replacement=await fixture({capabilities:{nativeTaskRouteStopVersion:1,nativeTaskRouteStopClockVersion:1,nativeTaskRouteStopGateVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,{...route,actorId:199}),
   /Expected current native recovery assignments/);
  const {recoveredWorkerRoute:{resources,execution}}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {client,host,pipeline}=replacement,proof=execution.binding,ref=proof.reference;
  assert.deepEqual(resources.stoppedHomeBinding.proof,stop);
  assert.deepEqual(proof.request,pending.resources.nativeHome.sourceRequest);
  assert.deepEqual(resources.taskTemplate.rows,t.start.resources.rows);
  assert.deepEqual(resources.taskTemplate.gates,t.start.resources.gates);
  if(gate&&!gate.opening){
   assert.deepEqual(proof.settledGates,[{gateId:1000000,mechanism:t.start.resources.gates[0].mechanism,opening:1}]);
   const changed=structuredClone(resources);
   changed.stoppedHomeBinding.settledGates[0].opening=.5;
   assert.throws(()=>copyTask25HomeResources(changed),/lost its admitted Task table/);
  }
  assert.equal(ref.bodyId,old.bodyReference.bodyId);
  assert.equal(ref.epoch,old.epoch);
  const wrongHome=structuredClone(resources);
  wrongHome.stoppedHomeBinding.request.pose.x+=.01;
  assert.throws(()=>copyTask25HomeResources(wrongHome),/pending Home pose/);
  const wrongTable=structuredClone(resources);
  wrongTable.taskTemplate.nativeStart=structuredClone({...wrongTable.taskTemplate.nativeStart,bodyId:2});
  assert.throws(()=>copyTask25HomeResources(wrongTable),/task start presentation/);

  const buffer=client.device.createBuffer({size:40,usage:72});
  client.device.queue.writeBuffer(buffer,0,new Float32Array(10));
  const motorBuffers=oldMotors.map(({nativeStopped,semantic,epoch,stopField})=>{
   const motorBuffer=client.device.createBuffer({size:4,usage:72});
   const binding={nativeStopped,semantic,epoch,stopField,byteOffset:0};
   client.device.queue.writeBuffer(motorBuffer,0,new Float32Array([0]));
   assert.throws(()=>copyNativeStoppedClock({...binding,nativeStopped:{...nativeStopped,kind:'native-farm-arrival-stopped-gate'}}),/Invalid native stopped gate/);
   assert.throws(()=>copyNativeStoppedClock({...binding,nativeStopped:{...nativeStopped,mechanism:42}}),/Invalid native stopped gate/);
   client.registerClockBinding(motorBuffer,binding);
   return {id:nativeStopped.gateId,buffer:motorBuffer};
  });
  const group=omittedGate=>client.device.createBindGroup({entries:[buffer,...motorBuffers.filter(motor=>motor.id!==omittedGate).map(motor=>motor.buffer)]
   .map((buffer,binding)=>({binding,resource:{buffer}}))});
  const clock={nativeStopped:ref.selector,epoch:ref.epoch,resourceEnd:Number.MAX_SAFE_INTEGER};
  client.registerClockBinding(buffer,{...clock,byteOffset:0,semantic:'relative'});
  function frame(omittedGate=null){
   client.beginFrame({nativeWorldBoundary:ref.worldBoundary,
    clock:{...f.clock,elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);pass.setBindGroup(0,group(omittedGate));pass.draw(3);pass.end();client.device.queue.submit([encoder.finish()]);
   return client.endFrame();
  }
  await assert.rejects(frame(),/Replacement requires its bound worker clock/);
  for(const [i,stopField] of stopFields.entries())client.registerClockBinding(buffer,{...clock,byteOffset:(i+1)*4,semantic:'stop-value',stopField});
  for(const {id} of motorBuffers)await assert.rejects(frame(id),/Replacement requires its bound worker clock/);
  const drawing=frame();drawing.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const witness=await f.authority.checkHeldDraw(30,hold,route);
  assert.deepEqual(witness.projection,old.projection);
  assert.equal(witness.relativeTime,floorFloat32(cut.elapsed-ref.epoch));
  const pick=captureNativeRoutePickFrame(host.inspect()).getStoppedBody(ref.selector,ref.epoch);
  assert.equal(pick.x,Math.fround(worker.x));
  assert.equal(pick.walkPhase,Math.fround(worker.walkPhase));
  assert(recoveredStoppedGateSamplesMatch(witness.stoppedGates??[],proof));
  const pickFrame=captureNativeRoutePickFrame(host.inspect());
  for(const motor of oldMotors){
   assert.equal(pickFrame.getStoppedGate(motor.nativeStopped,motor.epoch).opening,motor.opening);
   const next=frame(motor.nativeStopped.gateId);next.catch(()=>{});await flush();await host.idle();host.present();await next;
   await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
   const complete=frame();complete.catch(()=>{});await flush();await host.idle();host.present();await complete;
   assert(recoveredStoppedGateSamplesMatch((await f.authority.checkHeldDraw(30,hold,route)).stoppedGates,proof));
  }

  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  await untilProduction(f,()=>f.records.some(record=>record.kind==='home-route'&&record.committed));
  const home=f.records.find(record=>record.kind==='home-route'&&record.committed);
  assert(home.resources.worldBoundary.ticket>pending.resources.worldBoundary.ticket);
  assert.equal(home.resources.bodyId,ref.bodyId);
  assert.deepEqual(home.resources.nativeHome.sourceRequest,proof.request);
  for(let i=0;i<250&&!f.records.some(record=>record.kind==='home-arrival');i++){f.advance();await f.present();}
  await untilProduction(f,()=>f.records.some(record=>record.kind==='home-arrival'&&record.committed));
  const final=f.snapshot(),matches=final.workers.filter(item=>item.id===worker.id);
  assert.equal(matches.length,1);assert.equal(matches[0].status,'home');
  assert.deepEqual(final.ledger,cut.ledger);
  assert.deepEqual(f.faults,[]);
 }finally{
  ready.resolve();stopReady.resolve();
  try{await t.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});
