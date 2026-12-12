import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';

for(const expectedKinds of [[20,20],[21,20],[21,21]])test(`terminal replacement needs the acquired Idle ${expectedKinds.join('/')} clocks in one submit`,async()=>{
 const saved=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d1-two-paid-workers-before-home.json.gz',import.meta.url))).toString();
 const options=savedNativeAuthorityOptions(saved),bindings=new Map();
 const cycleCount=expectedKinds.filter(kind=>kind===21).length,holdReady=cycleCount<2;
 let ready,release,preparedCycles=0;
 const retained=new Promise(resolve=>release=resolve);
 const f=await nativeProductionAuthority(JSON.parse(saved),{...options,
  onCommit(_record,commit){
   const binding=commit.nativeIdleCycleBinding??commit.nativeInitialIdleBodyBinding;
   if(binding)bindings.set(binding.reference.actorId,binding);
  },
  onReady(record){
   if(holdReady&&!ready&&record.kind==='idle-cycle'&&preparedCycles++===cycleCount){
    ready=record;return retained;
   }
  }
 });
 const ports=new MessageChannel();
 let replacement,attached=false,state;
 try{
  f.command({kind:'setNavigationView',view:options.navigationView});
  if(holdReady){
   await untilProduction(f,()=>ready);
   const before=f.snapshot();
   assert(f.advance(.05).elapsed>before.elapsed);
  }else{
   for(let i=0;i<250;i++){
    await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:true});await f.present();
    if([...bindings.values()].filter(binding=>binding.cycleSequence).length===2)break;
   }
  }
  state=f.snapshot();
  assert.equal(bindings.size,2);
  assert.deepEqual(state.workers.map(w=>[w.nativeRouteAdmission,bindings.get(Number(w.id.slice(7)))?.cycleSequence?21:20]),
   expectedKinds.map(kind=>['native-idle',kind]));
  const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  f.retireResourceEndpoint();release();
  const hold=await holding;
  f.gpu.device.destroy();
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const retired=await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
  assert(retired.terminal&&retired.callbacksSettled);
  if(ready){assert.equal(ready.committed,false);await assert.rejects(ready.packet.presented);}
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route?.members,expectedKinds.map((kind,i)=>({kind,actorId:[6,8][i]})));
  replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const proofs={version:2,members:source.members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding})),
   idleCyclePhases:source.idleCyclePhases};
  const cut=source.worldBoundary,at=state.elapsed;
  assert.equal(copyNativeRecoveryGroup(proofs,cut).ordinaryWorkers,true);
  assert.throws(()=>copyNativeRecoveryGroup({...proofs,members:[proofs.members[0],proofs.members[0]]},cut),/two current assignments/);
  assert.throws(()=>copyNativeRecoveryGroup(proofs,{...cut,ticket:cut.ticket+1}),/one world cut/);
  assert.deepEqual(source.members.map(({execution})=>execution.bodyId),[1,2]);

  const {host,client,pipeline}=replacement;
  const groups=source.members.map(({execution,resources})=>{
   assert.equal(execution.executedThrough,at);
   assert.deepEqual(execution.binding,bindings.get(execution.actorId));
   const cycle=resources.kind===21;
   assert.deepEqual(resources[cycle?'nativeIdleCycleBinding':'nativeInitialIdleBodyBinding'],execution.binding);
   const ref=execution.binding.reference,epoch=ref.worldBoundary.effectiveTime;
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,[cycle?'nativeIdleCycle':'nativeInitialIdleBody']:ref});
   if(cycle)client.registerClockBinding(buffer,{byteOffset:4,semantic:'idle-offset',epoch,period:3.8,nativeIdleCycle:ref});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  });
  function frame(clockGroups){
   client.beginFrame({nativeWorldBoundary:cut,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);
   for(const group of clockGroups){pass.setBindGroup(0,group);pass.draw(3);}
   pass.end();client.device.queue.submit([encoder.finish()]);
   return client.endFrame();
  }
  for(const group of groups)await assert.rejects(frame([group]),/Replacement requires its bound worker clock/);
  const submitted=frame(groups);submitted.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await submitted;
  const result=await f.authority.checkHeldDraw(30,hold,route),pick=captureNativeRoutePickFrame(host.inspect());
  const ages=source.members.map(({execution,resources},i)=>{
   const ref=execution.binding.reference,age=floorFloat32(at-ref.worldBoundary.effectiveTime);
   assert.equal(result.members[i].relativeTime,age);
   const cycle=resources.kind===21;
   assert.deepEqual(result.members[i][cycle?'nativeIdleCycle':'nativeInitialIdleBody'],ref);
   assert.equal(cycle?pick.getIdleCycleElapsed(ref):pick.getInitialIdleBodyElapsed(ref),age);
   return age;
  });
  if(!holdReady)assert.notEqual(...ages);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  if(holdReady){
   await untilProduction(f,()=>f.records.filter(row=>row.kind==='idle-cycle'&&row.committed).length===2);
   const retried=f.records.find(row=>row!==ready&&row.committed&&row.kind==='idle-cycle'&&
     row.resources.nativeIdleCycle.actorId===ready.resources.nativeIdleCycle.actorId);
   assert(retried.resources.worldBoundary.ticket>ready.resources.worldBoundary.ticket);
   assert.deepEqual(retried.resources.nativeIdleCycle.sourceBody,ready.resources.nativeIdleCycle.sourceBody);
   assert.equal(f.records.filter(row=>row.kind==='initial-idle-body'&&row.committed).length,2);
  }
  const after=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert.equal(after.stepsExecuted,2);
  const later=JSON.parse(after.snapshot);
  for(const worker of later.workers){
   const before=state.workers.find(peer=>peer.id===worker.id);
   assert.equal(worker.nativeRouteAdmission,'native-idle');
   assert.equal(worker.x,before.x);assert.equal(worker.z,before.z);
   assert(worker.idleState.elapsed>before.idleState.elapsed);
  }
  assert.deepEqual(later.ledger,state.ledger);
  assert.deepEqual(f.faults,[]);
 }finally{
  release();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});
