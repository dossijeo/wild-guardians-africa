import assert from 'node:assert/strict';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {nativeFarmArrivalRouteFixture} from '../tests/helpers/native-farm-arrival-route.js';
import {nativeProductionAuthority,untilProduction} from '../tests/helpers/native-production-authority.js';
import {rational} from '../src/simulation/money.js';
import {createPlant} from '../src/simulation/crops.js';
import {centerServicePoint} from '../src/world/centers.js';
import {copyStop24Source,stop24ProjectionMatches,stopFields} from '../src/world/native-stop24-task-recovery.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {recoveredWallRepairSampleMatches} from '../src/world/restored-wall-repair-reference.js';
import {copyNativeRecoveryGroup,nativeWorkerRouteRecoveryProfile} from '../src/world/native-worker-route-recovery.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {floorFloat32} from '../src/float32-time.js';

async function setup(options={}){const source=nativeFarmArrivalRouteFixture({peer:false});let f;try{
 const state=structuredClone(source.state),[repairer]=state.workers;
 const farmer={...structuredClone(repairer),id:'worker-900012',profile:'youngFemale'};state.workers.push(farmer);
 const center=state.structures.find(row=>row.id===repairer.centerId),service=centerServicePoint(center,state,.8);
 center.x+=-14-service.x;center.z+=3.2-service.z;
 state.villages.find(row=>row.id===repairer.villageId).entry={x:-14,z:14.5};
 const wall=state.structures.find(row=>row.kind==='wall'&&row.status==='intact'&&row.material==='zarzas'&&!row.gate);
 Object.assign(wall,{x:-14,z:8.2},{hp:0,status:'ruined',collapseRemaining:0,yaw:0});
 state.tasks=[];
 for(const worker of state.workers)Object.assign(worker,{taskId:null,destinationId:null,nativeRouteAdmission:undefined,path:null,taskApproach:null,nativeTaskAction:undefined,actionRemaining:0});
 Object.assign(repairer,{x:-11.8,z:8.2},{status:'idle',nativeRouteAdmission:'pending-idle-resources',idleState:{anchorId:'farm-plant-900098',mode:'rest',elapsed:0,remaining:12,rng:1656692718,approachRetry:0}});
 Object.assign(farmer,{x:-14,z:11.8},{status:'arriving',nativeRouteAdmission:'pending-farm-arrival-resources',idleState:null});
 const anchor=createPlant('plant-900098','mijo',repairer.x,repairer.z,repairer.centerId);
 for(const slot of anchor.water)slot.status='manual';
 state.plants=[anchor];state.ledger.balance=rational(100000);
 const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
 f=await nativeProductionAuthority(state,{chunkKeys,...options});
 const acquired=kind=>f.records.find(row=>row.kind===kind&&row.committed);
 await untilProduction(f,()=>acquired('farm-arrival')&&acquired('initial-idle-body'));

 assert.equal(f.command({kind:'requestRepair',id:'active-farm-ruin',targetId:wall.id}).value,true);return {f,wall,repairer,farmer,async close(){await f.close();source.close();}};}catch(e){await f?.close();source.close();throw e;}}
const acquired=(f,kind)=>f.records.filter(r=>r.kind===kind&&r.committed);
async function advanceUntil(f,done){for(let i=0;i<350&&!done();i++){f.advance(.02);await f.present();}assert(done(),JSON.stringify(f.authority.nativeIntentProductionStatus()));}

for(const [phase,loss] of [['pending wall','preparer first'],['pending wall','hold first'],
 ['pending Farm','preparer first'],['pending Farm','hold first'],['settled wall','preparer first'],
 ['acquired Farm','preparer first'],['acquired Farm','hold first'],
 ['acquired Idle20','preparer first'],['acquired Idle20','hold first'],
 ['acquired Idle21','preparer first'],['acquired Idle21','hold first']])test(`terminal Draw recovers Repair with ${phase} (${loss})`,async()=>{
 const afterRepair=phase!=='pending wall',morphFinished=phase==='settled wall';
 const repairKind=phase==='acquired Idle21'?21:phase==='acquired Idle20'?20:15;
 const farmAcquired=phase==='acquired Farm'||repairKind!==15;
 let abandoned,release,action,acquiredStop,wallBinding,acquiredFarm,repairIdle,repairCycle;
 const ready=new Promise(resolve=>{release=resolve;});
 const retain=record=>{
  if(abandoned)return;
  const isBoundary=repairKind===21?false:repairKind===20?record.kind==='idle-cycle'&&repairIdle&&record.resources.nativeIdleCycle.actorId===900011:
   farmAcquired?record.kind==='initial-idle-body'&&acquiredFarm&&record.resources.nativeInitialIdleBody.actorId===900011:
   afterRepair?record.kind==='farm-arrival'&&record.resources.nativeFarmArrival.sourceHeld:record.kind==='barrier-addition';
  if(!isBoundary)return;
  abandoned=record;
  return ready;
 };
 const {f,wall,repairer,farmer,close}=await setup({nativeWorkerLifecycle:true,
  ...(loss==='preparer first'?{onPrepare:retain}:{onReady:retain}),
  onCommit(_record,data){action??=data.nativeTaskActionBinding;acquiredStop??=data.nativeFarmArrivalStopBinding;
   wallBinding??=data.nativeBarrierAdditionBinding;
   if(data.nativeInitialIdleBodyBinding?.reference.wallRepairSource)repairIdle=data.nativeInitialIdleBodyBinding;
   if(data.nativeIdleCycleBinding?.reference.sourceBody.reference?.wallRepairSource)repairCycle=data.nativeIdleCycleBinding;
   if(data.nativeFarmArrivalBinding?.reference.sourceHeld)acquiredFarm=data.nativeFarmArrivalBinding;}});
 const ports=new MessageChannel();let replacement,attached=false;
 try{
  await advanceUntil(f,()=>!!(repairKind===21?repairCycle:abandoned));
  if(morphFinished)for(let i=0;i<6;i++){f.advance(.05);await f.present();}
  const cut=f.snapshot(),worker=cut.workers.find(row=>row.id===farmer.id);
  const barriers=()=>f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers;
  const before=barriers(),payment=`repair:task-${action.reference.request.taskId}`;
  const unchanged=()=>{
   const state=f.snapshot();
   assert.equal(state.structures.find(s=>s.id===wall.id).hp,afterRepair?wall.maxHp:0);
   assert.deepEqual(state.ledger,cut.ledger);
   assert.deepEqual(barriers(),before);
   assert.deepEqual(state.ledger.entries[payment],afterRepair?rational(-wall.cost):undefined);
   assert.deepEqual(state.workers.find(row=>row.id===farmer.id),worker);
  };
  assert.equal(worker.nativeRouteAdmission,farmAcquired?'native-farm-arrival':'native-farm-arrival-held');
  unchanged();
  const retiredStop=acquired(f,'farm-arrival-stop')[0];
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();release();};
  const suspend=()=>f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(loss==='preparer first'){
   retire();await untilProduction(f,()=>!f.authority.nativeIntentProductionStatus().active,{publish:false});
  }
  const hold=await suspend();
  if(loss==='hold first'){retire();if(abandoned)await assert.rejects(abandoned.packet.presented);}
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  assert((await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true})).terminal);
  const route=await f.authority.terminalWorkerRoute();
  const repairMember={kind:repairKind,actorId:900011},farmMember={kind:farmAcquired?23:24,actorId:900012};
  const members=repairKind===15?[repairMember,farmMember]:[farmMember,repairMember];
  assert.deepEqual(route,{version:2,members,
   ...(afterRepair?{repairedWall:true}:{})});
  replacement=await drawFixture({capabilities:{nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeFarmArrivalVersion:1,
   nativeFarmArrivalStopVersion:1,nativeFarmArrivalStopClockVersion:1,nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1,nativeRestoredWallRepairVersion:1,
   nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleStrollVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  if(farmAcquired)await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,
   {...route,repairedWall:false}),/Expected current native recovery assignments/);
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const repairIndex=members.indexOf(repairMember),farmIndex=members.indexOf(farmMember);
  const repair=source.members[repairIndex],farm=source.members[farmIndex];
  const proof=farmAcquired?farm.resources.nativeFarmArrivalBinding:farm.resources.stoppedTaskBinding,ref=proof.reference;
  const repairProof=repair.execution.binding,repairRef=repairProof.reference;
  assert.deepEqual(repairProof,repairKind===21?repairCycle:repairKind===20?repairIdle:action);
  if(repairKind===15)assert.equal(repair.execution.completed,true);
  else{
   assert.deepEqual((repairKind===21?repairRef.sourceBody.reference:repairRef).wallRepairSource,action);
   const unrelated=structuredClone(repairProof);
   for(const idle of [unrelated.reference,unrelated.preparedReference]){
    const sources=repairKind===21?[idle.sourceBody.reference,idle.sourceBody.preparedReference]:[idle];
    for(const {wallRepairSource} of sources){
     wallRepairSource.reference.request.targetId=action.reference.request.targetId+1;
     wallRepairSource.preparedReference.request.targetId=action.reference.request.targetId+1;
    }
   }
   const otherRepair=nativeWorkerRouteRecoveryProfile(repairKind).copyAttestation(unrelated);
   assert.throws(()=>copyNativeRecoveryGroup({version:2,repairedWall:source.repairedWall,members:[
    {kind:23,proof},{kind:repairKind,proof:otherRepair}
   ]},source.worldBoundary),/Acquired Repair recovery lost its completed action/);
  }
  if(farmAcquired){
   assert.deepEqual(proof,acquiredFarm);
   assert.equal(farm.execution.executedThrough,cut.elapsed);
   assert.equal(ref.bodyId,acquired(f,'farm-arrival')[0].resources.nativeFarmArrival.bodyId);
  }else{
   assert.deepEqual(proof.proof,acquiredStop);
   assert.equal(proof.proof.preparedReference.worldBoundary.ticket,retiredStop.resources.worldBoundary.ticket);
   assert.equal(proof.held.executedThrough,cut.elapsed);
   assert.equal(proof.held.bodyId,acquired(f,'farm-arrival')[0].resources.nativeFarmArrival.bodyId);
   assert.throws(()=>copyStop24Source({...proof,held:{...proof.held,pose:{...proof.held.pose,walkPhase:proof.held.pose.walkPhase+1}}}),
    /Held Farm differs from its acquired Stop24 projection/);
  }
  const clientOptions={nativeWorkerLifecycle:true};
  assert.deepEqual((await readClientAssignment(source,clientOptions)).members,source.members);
  if(!farmAcquired){
   const moved={...farm,execution:{...farm.execution,pose:{...farm.execution.pose,z:farm.execution.pose.z+1}}};
   await assert.rejects(readClientAssignment({...source,members:[repair,moved]},clientOptions),/Invalid replacement committed assignment/);
  }
  const {host,client,pipeline}=replacement;
  const uniform=(size,clock)=>{
   const buffer=client.device.createBuffer({size,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(size/4));
   client.registerClockBinding(buffer,{...clock,byteOffset:0,semantic:'relative'});
   return buffer;
  };
  const repairEpoch=repairKind===15?repairRef.startTime:repairRef.worldBoundary.effectiveTime;
  const repairField=repairKind===21?'nativeIdleCycle':repairKind===20?'nativeInitialIdleBody':'nativeAction';
  const repairClock=uniform(16,{[repairField]:repairRef,epoch:repairEpoch});
  let wallClock;
  if(afterRepair){
   assert.deepEqual(source.repairedWall.barrier,wallBinding);
   if(farmAcquired){
    assert.deepEqual(source.worldBoundary,repairKind===15?ref.worldBoundary:repairRef.worldBoundary);
    assert(source.worldBoundary.ticket>source.repairedWall.barrier.reference.worldBoundary.ticket);
    await assert.rejects(readClientAssignment({...source,repairedWall:{...source.repairedWall,at:source.repairedWall.reference.at}},clientOptions),
     /acquired Repair boundary/);
   }else await assert.rejects(readClientAssignment({...source,repairedWall:undefined},clientOptions),/assignments at one world cut/);
   assert.equal(source.repairedWall.at,cut.elapsed);
   const reference=source.repairedWall.reference;
   if(!morphFinished)wallClock=uniform(16,{nativeRestoredWallRepair:reference,epoch:reference.at});
  }
  let farmClock;
  if(farmAcquired){
   const epoch=ref.worldBoundary.effectiveTime;
   farmClock=uniform(16,{nativeFarmArrival:ref,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
  }else{
   const stoppedClock={nativeStopped:ref.selector,epoch:ref.epoch,resourceEnd:Number.MAX_SAFE_INTEGER};
   farmClock=uniform(48,stoppedClock);
   for(const [i,stopField] of stopFields.entries()){
    client.registerClockBinding(farmClock,{...stoppedClock,byteOffset:(i+1)*4,semantic:'stop-value',stopField});
   }
  }
  const draw=buffers=>{
   const group=client.device.createBindGroup({entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))});
   client.beginFrame({nativeWorldBoundary:source.worldBoundary,clock:{...f.clock,elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();client.device.queue.submit([encoder.finish()]);
   return client.endFrame();
  };
  const workers=[repairClock,farmClock],bindings=wallClock?[...workers,wallClock]:workers;
  for(const buffer of workers)await assert.rejects(draw(wallClock?[buffer,wallClock]:[buffer]),/Replacement requires its bound worker clock/);
  if(wallClock)await assert.rejects(draw(workers),/Replacement requires its bound worker clock/);
  const frame=draw(bindings);frame.catch(()=>{});
  await client.pendingFramePost();await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await frame;
  const witness=await f.authority.checkHeldDraw(30,hold,route),pick=captureNativeRoutePickFrame(host.inspect());
  const repairAge=repairKind===15?0:floorFloat32(cut.elapsed-repairEpoch);
  assert.equal(witness.members[repairIndex].relativeTime,repairAge);
  const pickRepair=repairKind===21?pick.getIdleCycleElapsed:repairKind===20?pick.getInitialIdleBodyElapsed:pick.getActionElapsed;
  assert.equal(pickRepair(repairRef),repairAge);
  if(farmAcquired){
   const age=floorFloat32(cut.elapsed-ref.worldBoundary.effectiveTime);
   assert.equal(witness.members[farmIndex].relativeTime,age);
   assert.equal(pick.getFarmArrivalElapsed(ref),age);
  }else{
   assert(stop24ProjectionMatches(witness.members[farmIndex],proof));
   assert.equal(pick.getStoppedBody(ref.selector,ref.epoch).z,Math.fround(worker.z));
  }
  if(morphFinished){
   assert.equal(witness.wallRepairSample,undefined);
   assert(recoveredWallRepairSampleMatches(undefined,source.repairedWall));
  }
  if(wallClock){
   assert(recoveredWallRepairSampleMatches(witness.wallRepairSample,source.repairedWall));
   assert.equal(pick.getRestoredWallRepairElapsed(source.repairedWall.reference),witness.wallRepairSample.relativeTime);
   const present=async groups=>{const frame=draw(groups);frame.catch(()=>{});
    await client.pendingFramePost();await flush();await host.idle();host.present();await frame;};
   await present(workers);
   await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
   await present(bindings);
   assert(recoveredWallRepairSampleMatches((await f.authority.checkHeldDraw(30,hold,route)).wallRepairSample,source.repairedWall));
  }
  unchanged();
  const firstReplacementPreparation=f.records.length;
  const stoppedFarmGroups=farmAcquired?[]:[{selector:ref.selector,group:client.device.createBindGroup({entries:[{binding:0,resource:{buffer:farmClock}}]})}];
  await f.attachRecoveredResources(replacement,{stoppedFarmGroups});attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  await untilProduction(f,()=>acquired(f,'barrier-addition').length===1);
  const farmSuccessor=()=>acquired(f,'farm-arrival').find(row=>row.resources.nativeFarmArrival.sourceHeld);
  const repairSuccessor=()=>f.records.slice(firstReplacementPreparation).find(row=>row.committed&&
   (repairKind===20?row.kind==='idle-cycle'&&row.resources.nativeIdleCycle.bodyId===repairRef.bodyId:
    row.kind==='initial-idle-body'&&row.resources.nativeInitialIdleBody.bodyId===action.reference.request.bodyId));
  if(repairKind===21){f.advance(.05);await f.present();assert(f.snapshot().elapsed>cut.elapsed);}
  else await advanceUntil(f,()=>farmSuccessor()&&repairSuccessor());
  const result=f.snapshot(),addition=acquired(f,'barrier-addition')[0],continuation=farmSuccessor();
  if(abandoned){
   assert((farmAcquired?repairSuccessor():afterRepair?continuation:addition).resources.worldBoundary.ticket>abandoned.resources.worldBoundary.ticket);
   assert.equal(abandoned.committed,false);
  }
  assert.equal(acquired(f,'farm-arrival-stop').length,1);
  assert.equal(continuation.resources.nativeFarmArrival.bodyId,ref.bodyId);
  assert.deepEqual(continuation.resources.nativeFarmArrival.sourceHeld.pose,(farmAcquired?ref.sourceHeld:proof.held).pose);
  assert.equal(acquired(f,'farm-arrival').length,2);
  assert.equal(result.structures.find(row=>row.id===wall.id).hp,wall.maxHp);
  assert.deepEqual(result.events.filter(row=>row.type==='RepairApplied').map(row=>row.targetId),[wall.id]);
  assert.deepEqual(result.ledger.entries,{...cut.ledger.entries,[payment]:rational(-wall.cost)});
  assert.deepEqual(barriers().slice(0,before.length),before);
  assert.equal(barriers().length,before.length+Number(!afterRepair));
  assert.deepEqual(f.faults,[]);assert.deepEqual(f.errors,[]);
 }finally{
  release();
  try{await close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();}
 }
});

test('Repair stops affected Farm once, retains both bodies through READY and replans around the acquired wall',async()=>{
 let ready,stopReady,continueReady,receipt,count=0;const held=new Promise(r=>{ready=r;}),stopHeld=new Promise(r=>{stopReady=r;}),continuation=new Promise(r=>{continueReady=r;});
 const x=await setup({onReady:r=>r.kind==='barrier-addition'?held:r.kind==='farm-arrival-stop'?stopHeld:undefined,onPrepare:r=>r.kind==='farm-arrival'&&++count===2?continuation:undefined,onCommit:(r,data)=>{if(r.kind==='barrier-addition')receipt=data.nativeBarrierAdditionBinding;}}),{f,wall,repairer,farmer}=x;
 try{
  const barriers=()=>f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers;
  const originalBarriers=barriers();
  const original=acquired(f,'farm-arrival')[0].resources.nativeFarmArrival;
  await advanceUntil(f,()=>f.records.some(r=>r.kind==='farm-arrival-stop'&&r.packet));
  const movingBefore=f.snapshot().workers.find(w=>w.id===farmer.id);
  for(let i=0;i<3;i++){f.advance(.05);await f.present();}
  const movingAfter=f.snapshot().workers.find(w=>w.id===farmer.id);
  assert.equal(acquired(f,'farm-arrival-stop').length,0);assert.equal(movingAfter.nativeRouteAdmission,'native-farm-arrival');
  assert.notDeepEqual([movingBefore.x,movingBefore.z],[movingAfter.x,movingAfter.z]);
  assert.equal(f.records.some(r=>r.kind==='barrier-addition'),false);stopReady();
  await advanceUntil(f,()=>f.records.some(r=>r.kind==='barrier-addition'&&r.packet));
  assert.equal(acquired(f,'farm-arrival-stop').length,1);const stopped=f.snapshot(),worker=()=>f.snapshot().workers.find(w=>w.id===farmer.id),pose=w=>[w.x,w.z,w.heading];
  assert.equal(worker().nativeRouteAdmission,'native-farm-arrival-held');const location=pose(worker());
  for(let i=0;i<6;i++){f.advance(.05);await f.present();assert.deepEqual(pose(worker()),location);}
  assert.equal(f.snapshot().structures.find(s=>s.id===wall.id).hp,0);assert.deepEqual(f.snapshot().ledger.balance,rational(100000));
  assert.deepEqual(barriers(),originalBarriers);
  ready();await untilProduction(f,()=>acquired(f,'barrier-addition').length===1);await advanceUntil(f,()=>count===2);
  await f.present();await acquired(f,'barrier-addition')[0].packet.presented;
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,receipt.reference.worldBoundary);
  assert.equal(barriers().length,originalBarriers.length+1);assert.equal(receipt.nativeIds.length,1);
  for(let i=0;i<5;i++){f.advance(.05);await f.present();assert.deepEqual(pose(worker()),location);assert.equal(worker().nativeRouteAdmission,'native-farm-arrival-held');}
  continueReady();await advanceUntil(f,()=>acquired(f,'farm-arrival').length===2&&f.snapshot().workers.find(w=>w.id===repairer.id).nativeRouteAdmission==='native-idle');
  const replacement=acquired(f,'farm-arrival')[1].resources.nativeFarmArrival;assert.equal(replacement.bodyId,original.bodyId);assert.deepEqual([replacement.sourceHeld.pose.x,replacement.sourceHeld.pose.z],location.slice(0,2));
  for(let i=0;i<8;i++){f.advance(.05);await f.present();}assert.notDeepEqual(pose(worker()).slice(0,2),location.slice(0,2));
  const state=f.snapshot();assert.equal(state.structures.find(s=>s.id===wall.id).hp,wall.maxHp);assert.equal(state.events.filter(e=>e.type==='RepairApplied').length,1);assert.deepEqual(state.ledger.balance,rational(100000-wall.cost));assert.equal(acquired(f,'farm-arrival-stop').length,1);assert.deepEqual(f.errors,[]);assert.deepEqual(f.faults,[]);
  const action=acquired(f,'task-action')[0].resources.request;
  const idle=acquired(f,'initial-idle-body').findLast(r=>r.resources.nativeInitialIdleBody.bodyId===action.bodyId);
  assert(idle&&idle!==acquired(f,'initial-idle-body')[0]);
 }finally{ready();stopReady();continueReady();await x.close();}
});

test('a competing structure owner invalidates Repair after Stop24; cancellation keeps the held body and ordinary continuation',async()=>{
 let release,releaseContinuation,count=0;
 const held=new Promise(r=>{release=r;}),continuation=new Promise(r=>{releaseContinuation=r;});
 const x=await setup({onReady:r=>r.kind==='barrier-addition'?held:undefined,onPrepare:r=>r.kind==='farm-arrival'&&++count===2?continuation:undefined}),{f,wall,farmer}=x;
 const command={kind:'buildWallChain',id:'competing-empty-build',material:'zarzas',points:[],options:{smooth:false,snap:false}};
 let prepared=false;
 try{
  await advanceUntil(f,()=>f.records.some(r=>r.kind==='barrier-addition'&&r.packet));
  const old=f.records.find(r=>r.kind==='barrier-addition'),original=acquired(f,'farm-arrival')[0].resources.nativeFarmArrival;
  const worker=()=>f.snapshot().workers.find(w=>w.id===farmer.id),pose=w=>[w.x,w.z,w.heading],position=pose(worker());
  assert.equal(acquired(f,'farm-arrival-stop').length,1);assert.equal(worker().nativeRouteAdmission,'native-farm-arrival-held');
  let completed=false,error;
  const pending=f.authority.prepareNativeStructureCommand(command).then(()=>{completed=true;prepared=true;},e=>{completed=true;error=e;});
  release();await untilProduction(f,()=>completed);await pending;if(error)throw error;
  assert.equal(f.authority.nativeIntentProductionStatus().phase,'suspended');
  assert.equal(old.committed,false);assert.equal(old.aborted,true);
  assert.equal(f.snapshot().structures.find(s=>s.id===wall.id).hp,0);assert.deepEqual(f.snapshot().ledger.balance,rational(100000));
  assert.equal(f.snapshot().events.some(e=>e.type==='RepairApplied'),false);
  for(let i=0;i<4;i++){f.advance(.05);await f.present();assert.deepEqual(pose(worker()),position);}
  await f.authority.finishNativeStructureCommand(command);prepared=false;
  await untilProduction(f,()=>count===2);assert.deepEqual(pose(worker()),position);
  const replacement=f.records.findLast(r=>r.kind==='farm-arrival').resources.nativeFarmArrival;
  assert.equal(replacement.bodyId,original.bodyId);assert.deepEqual([replacement.sourceHeld.pose.x,replacement.sourceHeld.pose.z],position.slice(0,2));
  releaseContinuation();await untilProduction(f,()=>acquired(f,'farm-arrival').length===2);
  assert.equal(acquired(f,'farm-arrival-stop').length,1);assert.equal(old.committed,false);
  assert.deepEqual(f.errors,[]);assert.deepEqual(f.faults,[]);
 }finally{release();releaseContinuation();if(prepared)await f.authority.finishNativeStructureCommand(command);await x.close();}
});

for(const boundary of ['farm-arrival-stop','barrier-addition'])test(`disposal during ${boundary} READY cannot publish Repair or resurrect the retired route`,async()=>{
 let release;const held=new Promise(r=>{release=r;}),x=await setup({onReady:r=>r.kind===boundary?held:undefined}),{f,wall,farmer}=x;
 try{
  await advanceUntil(f,()=>f.records.some(r=>r.kind===boundary&&r.packet));
  const pending=f.records.find(r=>r.kind===boundary),before=f.snapshot();
  assert.equal(before.structures.find(s=>s.id===wall.id).hp,0);assert.deepEqual(before.ledger.balance,rational(100000));
  assert.equal(acquired(f,'farm-arrival-stop').length,boundary==='barrier-addition'?1:0);
  assert.equal(before.workers.find(w=>w.id===farmer.id).nativeRouteAdmission,boundary==='barrier-addition'?'native-farm-arrival-held':'native-farm-arrival');
  f.authority.dispose();release();for(let i=0;i<8;i++)await f.present();
  assert.equal(pending.committed,false);assert.equal(acquired(f,'barrier-addition').length,0);assert.equal(acquired(f,'farm-arrival').length,1);
  assert.equal(f.authority.nativeIntentProductionStatus().phase,'closed');assert.deepEqual(f.faults,[]);
 }finally{release();await x.close();}
});
