import assert from 'node:assert/strict';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rational} from '../src/simulation/money.js';
import {floorFloat32} from '../src/float32-time.js';
import {WALL_REPAIR_DURATION} from '../src/simulation/structure-presentation.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {deserialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {copyStop12Resources,stopFields} from '../src/world/native-stop24-task-recovery.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {overlappingRepairsState} from './helpers/native-overlapping-wall-repairs.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';

const cuts=[
 {endpointFirst:false},{endpointFirst:true},
 {repairWall:true,endpointFirst:false},{repairWall:true,endpointFirst:true},
 {repairWall:true,peer:true,endpointFirst:false},
 {stopPending:true,endpointFirst:false},
 {stopPending:true,repairWall:true,endpointFirst:false},
 {stopPending:true,repairWall:true,endpointFirst:true},
 {stopPending:true,repairWall:true,peer:true,endpointFirst:false}
];
for(const {repairWall=false,peer=false,stopPending=false,endpointFirst} of cuts)test(
 `terminal ${stopPending?'pending ':''}Stop12 recovers the Idle22 body${repairWall?' and the acquired wall':''}${peer?' with an Idle21 peer':''} before Task14 (${endpointFirst?'endpoint first':'hold first'})`,
 {timeout:30000},async()=>{
 const source=repairWall?overlappingRepairsState():nativeIdleCycleGameFixture({mode:'watch',remaining:.03,rng:0,peer:false});
 const state=structuredClone(source.state),[wallId,peerWall]=source.wallIds??[];
 if(repairWall){
  if(!peer)state.workers.pop();
  state.structures=state.structures.filter(item=>item.id!==peerWall);
 }
 const [initialWorker]=state.workers;
 const point=repairWall?{x:initialWorker.x-3,z:initialWorker.z+5}:source.point(-9,10);
 state.ledger.balance=rational(100000);
 let release,stop,repair,task,replacement,attached=false;
 const ready=new Promise(resolve=>release=resolve),ports=new MessageChannel();
 const heldKind=stopPending?'idle-stroll-stop':'task-start';
 const f=await nativeProductionAuthority(state,{nativeWorkerLifecycle:true,chunkKeys:source.chunkKeys,
  onReady(record){if(record.kind===heldKind&&!task&&(!repairWall||repair)){task=record;return ready;}},
  onCommit(_record,data){stop??=data.nativeIdleStrollStopBinding;repair??=data.nativeBarrierAdditionBinding;}});
 try{
  const step=async seconds=>{const result=f.advance(seconds);await f.present();return result;};
  await untilProduction(f,()=>f.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===state.workers.length);
  if(repairWall)assert.equal(f.command({kind:'requestRepair',id:'repair-before-stroll-stop',targetId:wallId}).value,true);
  const stroll=()=>f.records.find(r=>r.kind==='idle-stroll'&&r.committed);
  const strollReady=()=>(!repairWall||repair)&&stroll();
  const cutStep=repairWall ? .01 : undefined;
  for(let i=0;i<(repairWall?700:8)&&!strollReady();i++)await step(cutStep);
  await untilProduction(f,strollReady);
  const walk=stroll(),before=await step(cutStep);
  assert.equal(before.workers[0].nativeRouteAdmission,'native-idle-stroll');
  const commandId='single-ordinary-plant-stop12';
  assert.equal(f.command({kind:'plant',id:commandId,species:'mijo',x:point.x,z:point.z}).value,true);
  for(let i=0;i<(repairWall?14:10)&&!task;i++)await step(cutStep);
  const clockField=stopPending?'nativeStroll':'nativeStopped';
  await untilProduction(f,()=>task&&(stopPending?!stop:stop)&&f.host.inspect().nativeRouteFrame?.bindings.some(b=>b[clockField]));
  const old=f.host.inspect().nativeRouteFrame.bindings.find(b=>b[clockField]),cut=f.snapshot(),worker=cut.workers[0];
  assert.equal(worker.nativeRouteAdmission,stopPending?'native-idle-stroll':'pending-resources');
  const paid=cut.events.filter(event=>event.type==='RepairApplied');
  const collision=()=>f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers;
  const barriers=repairWall?collision():null;
  if(repairWall){
   assert(cut.elapsed-repair.reference.worldBoundary.effectiveTime<WALL_REPAIR_DURATION);
   assert.deepEqual(paid.map(event=>event.targetId),[wallId]);
  }
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();release();};
  if(endpointFirst){retire();await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().last?.status==='cancelled');}
  const held=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(!endpointFirst)retire();
  const hold=await held;
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const terminal=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(terminal.terminal&&terminal.callbacksSettled&&task.aborted&&!task.committed);
  const route=await f.authority.terminalWorkerRoute();
  const member={kind:stopPending?22:12,actorId:walk.resources.actorId};
  const peerRoute=peer?{kind:21,actorId:900012}:null;
  assert.deepEqual(route,repairWall?{version:2,members:peer?[member,peerRoute]:[member],repairedWall:true}:member);
  replacement=await fixture({capabilities:{nativeIdleStrollStopVersion:1,nativeIdleStrollStopClockVersion:1,
   nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeInitialIdleBodyVersion:1,
   nativeIdleCycleVersion:1,nativeIdleStrollVersion:1,nativeRestoredWallRepairVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,
   repairWall&&!stopPending?member:{...member,kind:24}),/Expected current native recovery assignments/);
  const {recoveredWorkerRoute:recovery}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  if(repairWall){
   assert.deepEqual((await readClientAssignment(recovery,{nativeWorkerLifecycle:true})).repairedWall,recovery.repairedWall);
   if(!stopPending)await assert.rejects(readClientAssignment({...recovery,repairedWall:undefined},{nativeWorkerLifecycle:true}),
     /Invalid replacement committed assignment/);
  }
  const {resources,execution}=repairWall?recovery.members[0]:recovery;
  const {client,host,pipeline}=replacement,proof=execution.binding,ref=proof.reference;
  if(stopPending){
   assert.deepEqual(proof.preparedReference,walk.resources.nativeIdleStroll);
   assert.equal(execution.executedThrough,cut.elapsed);
   assert.equal(execution.bodyId,walk.resources.bodyId);
   assert.equal(stop,undefined);
  }else{
   assert.deepEqual(proof.proof,stop);
   assert.deepEqual(resources.strollTemplate.rows,walk.resources.rows);
   assert.equal(ref.epoch,old.epoch);
   const invalid=structuredClone(resources);
   invalid.stoppedTaskBinding.stroll.assignmentSequence++;
   assert.throws(()=>copyStop12Resources(invalid),/Invalid suspended worker task recovery/);
  }
  const buffer=client.device.createBuffer({size:40,usage:72});
  client.device.queue.writeBuffer(buffer,0,new Float32Array(10));
  const wall=repairWall?client.device.createBuffer({size:16,usage:72}):null;
  const peerClock=peer?client.device.createBuffer({size:16,usage:72}):null;
  const peerReference=peer?recovery.members[1].execution.binding.reference:null;
  if(peer){
   assert.equal(peerReference.actorId,peerRoute.actorId);
   assert.equal(peerReference.sourceCycleSequence,0);
   client.device.queue.writeBuffer(peerClock,0,new Float32Array(4));
   client.registerClockBinding(peerClock,{nativeIdleCycle:peerReference,epoch:peerReference.worldBoundary.effectiveTime,byteOffset:0,semantic:'relative'});
  }
  if(repairWall){
   const {reference,barrier,repairAction}=recovery.repairedWall;
   assert.equal(reference.entityId,wallId);
   assert.deepEqual(barrier,repair);
   assert.equal(repairAction.reference.request.bodyId,ref.bodyId);
   client.device.queue.writeBuffer(wall,0,new Float32Array(4));
   client.registerClockBinding(wall,{nativeRestoredWallRepair:reference,epoch:reference.at,byteOffset:0,semantic:'relative'});
  }
  const epoch=stopPending?ref.worldBoundary.effectiveTime:ref.epoch;
  const clock=stopPending?{nativeStroll:ref,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)}:
   {nativeStopped:ref.selector,epoch,resourceEnd:Number.MAX_SAFE_INTEGER};
  function frame(withWall=true,withPeer=true){
   client.beginFrame({nativeWorldBoundary:ref.worldBoundary,clock:{...f.clock,elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   const buffers=[buffer];
   if(withWall&&wall)buffers.push(wall);
   if(withPeer&&peerClock)buffers.push(peerClock);
   const entries=buffers.map((buffer,binding)=>({binding,resource:{buffer}}));
   pass.setPipeline(pipeline);pass.setBindGroup(0,client.device.createBindGroup({entries}));pass.draw(3);pass.end();
   client.device.queue.submit([encoder.finish()]);
   return client.endFrame();
  }
  if(stopPending)await assert.rejects(frame(),/Replacement requires its bound worker clock/);
  client.registerClockBinding(buffer,{...clock,byteOffset:0,semantic:'relative'});
  if(!stopPending){
   await assert.rejects(frame(),/Replacement requires its bound worker clock/);
   for(const [i,stopField] of stopFields.entries())client.registerClockBinding(buffer,{...clock,byteOffset:(i+1)*4,semantic:'stop-value',stopField});
  }
  if(repairWall)await assert.rejects(frame(false),/Replacement requires its bound worker clock/);
  if(peer)await assert.rejects(frame(true,false),/Replacement requires its bound worker clock/);
  const drawing=frame();drawing.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const receipt=await f.authority.checkHeldDraw(30,hold,route),picker=captureNativeRoutePickFrame(host.inspect());
  const witness=repairWall?receipt.members[0]:receipt;
  if(stopPending){
   const age=floorFloat32(cut.elapsed-epoch);
   assert(age>0);
   assert.deepEqual(witness.nativeStroll,ref);
   assert.equal(witness.relativeTime,age);
   assert.equal(picker.getStrollElapsed(ref),age);
  }else{
   const pick=picker.getStoppedBody(ref.selector,ref.epoch);
   assert.deepEqual(witness.projection,old.projection);
   assert.equal(pick.x,Math.fround(worker.x));
   assert.equal(pick.walkPhase,Math.fround(worker.walkPhase));
  }
  if(repairWall){
   const {reference}=recovery.repairedWall,age=floorFloat32(cut.elapsed-reference.at);
   assert.equal(receipt.wallRepairSample.relativeTime,age);
   assert.equal(picker.getRestoredWallRepairElapsed(reference),age);
   if(peer){
    const peerAge=floorFloat32(cut.elapsed-peerReference.worldBoundary.effectiveTime);
    assert.equal(receipt.members[1].relativeTime,peerAge);
    assert.equal(picker.getIdleCycleElapsed(peerReference),peerAge);
   }
   const incomplete=frame(false);incomplete.catch(()=>{});await flush();await host.idle();host.present();await incomplete;
   await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
   const restored=frame();restored.catch(()=>{});await flush();await host.idle();host.present();await restored;
   await f.authority.checkHeldDraw(30,hold,route);
  }
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  const nextTask=()=>f.records.find(record=>record.kind==='task-start'&&record.committed&&
   record.resources.worldBoundary.ticket>task.resources.worldBoundary.ticket);
  if(stopPending){
   await untilProduction(f,()=>stop&&replacement.host.inspect().nativeRouteFrame?.worldBoundary.ticket===stop.reference.worldBoundary.ticket);
   f.command({kind:'advance',seconds:.01,nightFastForward:false});
   await f.present();
  }
  await untilProduction(f,nextTask);
  const acquired=nextTask();
  assert.equal(acquired.resources.bodyId,ref.bodyId);
  assert(acquired.resources.worldBoundary.ticket>task.resources.worldBoundary.ticket);
  if(stopPending){
   const stops=f.records.filter(record=>record.kind==='idle-stroll-stop'&&record.committed);
   assert.equal(stops.length,1);
   assert(stop.reference.worldBoundary.ticket>task.resources.worldBoundary.ticket);
   assert.equal(stop.reference.routes[0].bodyId,ref.bodyId);
  }
  let final=cut;
  for(let i=0;i<450&&!final.events.some(e=>e.type==='WaterSatisfied');i++)final=await step();
  const crop=final.events.find(event=>event.type==='CropPlaced'&&event.commandId===commandId)?.targetId;
  assert(crop);
  assert.equal(final.events.filter(e=>e.type==='WaterSatisfied'&&e.targetId===crop&&e.workerId===worker.id).length,1);
  assert.deepEqual(final.ledger,cut.ledger);
  if(repairWall){
   assert.deepEqual(final.events.filter(event=>event.type==='RepairApplied'),paid);
   assert.deepEqual(collision(),barriers);
  }
  assert.deepEqual(f.faults,[]);
 }finally{
  release();
  try{await f.close();}finally{
   source.close?.();
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

test('terminal Stop12 recovers the worker and the stopped enclosure gate before Task14',{timeout:45000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto712-enclosure-day2.json.gz',import.meta.url))).toString();
 const ports=new MessageChannel();
 let task,stop,releaseTask,replacement,attached=false;
 const taskReady=new Promise(resolve=>releaseTask=resolve);
 const f=await nativeProductionAuthority(deserialize(disk),{
  ...savedNativeAuthorityOptions(disk),emptyBeastPhysics:true,drawFarmGate:true,
  onReady(record){if(record.kind==='task-start'&&!task){task=record;return taskReady;}},
  onCommit(record,data){if(record.kind==='idle-stroll-stop')stop=data.nativeIdleStrollStopBinding;}
 });
 try{
  const step=async()=>{
   const packet=await f.command({kind:'advance',seconds:.05,steps:4,nightFastForward:false});
   await f.present();return packet;
  };
  const hired=f.command({kind:'hire',id:'second-enclosed-shift',selection:{youngMale:1}});
  assert.equal(JSON.parse(hired.snapshot).workers[0].id,'worker-29');
  for(let i=0;i<150&&!task;i++)await step();
  await untilProduction(f,()=>task&&stop&&f.host.inspect().nativeRouteFrame?.bindings.some(row=>row.nativeStopped?.kind==='native-idle-stroll-stopped-gate'));
  const cut=f.snapshot(),old=f.host.inspect().nativeRouteFrame;
  assert.equal(cut.workers[0].nativeRouteAdmission,'pending-resources');
  const [gate]=stop.reference.gates,oldMotor=old.bindings.find(row=>row.nativeStopped?.gateId===gate.gateId);
  assert.equal(gate.gateId,7);
  assert.equal(oldMotor.opening,Math.fround(stop.projection.gateEffects.rows[2]));

  const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  f.gpu.device.destroy();f.retireResourceEndpoint();releaseTask();
  const hold=await holding;
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const terminal=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(terminal.terminal&&terminal.callbacksSettled&&task.aborted&&!task.committed);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:12,actorId:29});
  replacement=await fixture({capabilities:{nativeIdleStrollStopVersion:1,nativeIdleStrollStopClockVersion:1,nativeIdleStrollStopGateVersion:1,
   nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleStrollVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:{resources,execution}}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {client,host,pipeline}=replacement,{reference:ref,proof}=execution.binding;
  assert.deepEqual(proof,stop);
  assert.deepEqual(resources.strollTemplate.gates.map(row=>row.gateId),[7]);
  assert.throws(()=>copyStop12Resources({...resources,strollTemplate:{...resources.strollTemplate,gates:[]}}),/lost its admitted Idle table/);

  const uniform=size=>{
   const buffer=client.device.createBuffer({size,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(size/4));
   return {buffer,group:client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]})};
  };
  const body=uniform(40),motor=uniform(16),clock={nativeStopped:ref.selector,epoch:ref.epoch,resourceEnd:Number.MAX_SAFE_INTEGER};
  client.registerClockBinding(body.buffer,{...clock,byteOffset:0,semantic:'relative'});
  stopFields.forEach((stopField,i)=>client.registerClockBinding(body.buffer,{...clock,byteOffset:(i+1)*4,semantic:'stop-value',stopField}));
  const gateSelector={kind:'native-idle-stroll-stopped-gate',version:1,stop:stop.preparedReference,...gate},gateEpoch=gateSelector.stop.worldBoundary.effectiveTime;
  client.registerClockBinding(motor.buffer,{byteOffset:0,semantic:'stop-value',epoch:gateEpoch,nativeStopped:gateSelector,stopField:'opening'});
  function draw(groups){
   client.beginFrame({nativeWorldBoundary:ref.worldBoundary,clock:{...f.clock,elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);for(const {group} of groups){pass.setBindGroup(0,group);pass.draw(3);}
   pass.end();client.device.queue.submit([encoder.finish()]);return client.endFrame();
  }
  await assert.rejects(draw([body]),/Replacement requires its bound worker clock/);
  const drawing=draw([body,motor]);drawing.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const recovered=await f.authority.checkHeldDraw(30,hold,route),pick=captureNativeRoutePickFrame(host.inspect());
  assert.deepEqual(recovered.stoppedGates,[oldMotor]);
  assert.equal(pick.getStoppedGate(gateSelector,gateEpoch).opening,oldMotor.opening);
  assert.equal(pick.getStoppedBody(ref.selector,ref.epoch).x,Math.fround(cut.workers[0].x));

  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  await untilProduction(f,()=>f.records.some(record=>record.kind==='task-start'&&record.committed));
  const acquired=f.records.find(record=>record.kind==='task-start'&&record.committed);
  assert.equal(acquired.resources.bodyId,ref.bodyId);
  assert(acquired.resources.worldBoundary.ticket>task.resources.worldBoundary.ticket);
  let watered;
  for(let i=0;i<150&&!watered;i++)watered=(await step()).events.find(event=>event.type==='WaterSatisfied'&&event.workerId==='worker-29'&&event.targetId==='plant-3');
  assert(watered);
  assert.deepEqual(f.snapshot().ledger,cut.ledger);
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseTask();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});
