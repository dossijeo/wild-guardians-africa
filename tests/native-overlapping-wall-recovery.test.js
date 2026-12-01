import assert from 'node:assert/strict';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {floorFloat32} from '../src/float32-time.js';
import {WALL_REPAIR_DURATION} from '../src/simulation/structure-presentation.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {overlappingRepairsState} from './helpers/native-overlapping-wall-repairs.js';

for(const [retireFirst,earlierSettled] of [[true,false],[false,false],[true,true]])test(
 earlierSettled?'recovery requires only the live clock after the earlier wall settles':
  'recovery requires both committed walls with '+(retireFirst?'preparer':'hold')+' first',async()=>{
 const {state,wallIds,chunkKeys}=overlappingRepairsState(),barriers=[];
 let f,replacement,release,pending,attached=false;
 const ports=new MessageChannel(),ready=new Promise(resolve=>{release=resolve;});
 const retain=record=>{
  if(barriers.length===wallIds.length&&record.kind==='initial-idle-body'&&!pending){
   pending=record;
   return ready;
  }
 };
 try{
  f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
   ...(retireFirst?{onPrepare:retain}:{onReady:retain}),
   onCommit(_record,data){if(data.nativeBarrierAdditionBinding)barriers.push(data.nativeBarrierAdditionBinding);}});
  await untilProduction(f,()=>f.records.filter(row=>row.kind==='initial-idle-body'&&row.committed).length===2);
  for(const id of wallIds)assert.equal(f.command({kind:'requestRepair',id:'overlap-'+id,targetId:id}).value,true);
  for(let i=0;i<600&&!pending;i++){f.advance(.01);await f.present();}
  assert(pending);
  const firstEnd=barriers[0].reference.worldBoundary.effectiveTime+WALL_REPAIR_DURATION;
  for(let i=0;earlierSettled&&i<50&&f.snapshot().elapsed<firstEnd;i++){f.advance(.01);await f.present();}
  const cut=f.snapshot(),paid=cut.events.filter(event=>event.type==='RepairApplied');
  const collision=()=>f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers;
  const polygons=collision();
  assert.deepEqual(paid.map(event=>event.targetId).sort(),[...wallIds].sort());
  for(const id of wallIds){
   const wall=cut.structures.find(item=>item.id===id);
   assert.equal(wall.hp,100);
  }
  const live=barriers.filter(row=>cut.elapsed<row.reference.worldBoundary.effectiveTime+WALL_REPAIR_DURATION);
  assert.equal(live.length,earlierSettled?1:2);
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();release();};
  if(retireFirst){
   retire();await untilProduction(f,()=>!f.authority.nativeIntentProductionStatus().active,{publish:false});
  }
  const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(!retireFirst){retire();await assert.rejects(pending.packet.presented);}
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  assert((await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true})).terminal);
  const route=await f.authority.terminalWorkerRoute();
  assert.equal(route?.repairedWall,true);
  assert.equal(route.members.length,2);
  replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleStrollVersion:1,
   nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeRestoredWallRepairVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {repairedWall,worldBoundary}=source;
  assert.equal(Array.isArray(repairedWall),!earlierSettled,'a compound cut must describe both wall repairs');
  const repairs=earlierSettled?[repairedWall]:repairedWall;
  assert.deepEqual(repairs.map(row=>row.barrier),live);
  const members=source.members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding}));
  if(!earlierSettled){
   const [first,second]=repairs;
   for(const invalid of [[first,first],[second,first],[first,{...second,at:second.at+.01}]])
    assert.throws(()=>copyNativeRecoveryGroup({version:2,members,repairedWall:invalid},worldBoundary),/Invalid acquired Repair set/);
  }
  assert.deepEqual((await readClientAssignment(source,{nativeWorkerLifecycle:true})).repairedWall,repairedWall);
  const {client,host,pipeline}=replacement;
  const uniform=(key,ref,epoch)=>{
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{[key]:ref,byteOffset:0,semantic:'relative',epoch});
   return buffer;
  };
  const actors=members.map(({kind,proof:{reference}})=>{
   if(kind===15)return uniform('nativeAction',reference,reference.startTime);
   assert([20,21].includes(kind));
   return uniform(kind===20?'nativeInitialIdleBody':'nativeIdleCycle',reference,reference.worldBoundary.effectiveTime);
  });
  const walls=repairs.map(({reference})=>uniform('nativeRestoredWallRepair',reference,reference.at));
  const draw=buffers=>{
   client.beginFrame({nativeWorldBoundary:worldBoundary,clock:{...f.clock,elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder();
   const pass=encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   const entries=buffers.map((buffer,binding)=>({binding,resource:{buffer}}));
   pass.setPipeline(pipeline);pass.setBindGroup(0,client.device.createBindGroup({entries}));pass.draw(3);pass.end();
   client.device.queue.submit([encoder.finish()]);
   return client.endFrame();
  };
  const present=async buffers=>{
   const packet=draw(buffers);packet.catch(()=>{});
   await client.pendingFramePost();await flush();await host.idle();host.present();await packet;
  };
  const omissions=walls.map((_,i)=>[...actors,...walls.filter((_,index)=>i!==index)]);
  for(const buffers of omissions)await assert.rejects(draw(buffers),/Replacement requires its bound worker clock/);
  await present([...actors,...walls]);
  const receipt=await f.authority.checkHeldDraw(30,hold,route);
  const pick=captureNativeRoutePickFrame(host.inspect());
  for(const [index,{reference}] of repairs.entries()){
   const age=floorFloat32(cut.elapsed-reference.at);
   const sample=earlierSettled?receipt.wallRepairSample:receipt.wallRepairSample[index];
   assert.equal(sample.relativeTime,age);
   assert.equal(pick.getRestoredWallRepairElapsed(reference),age);
  }
  for(const buffers of omissions){
   await present(buffers);
   await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  }
  await present([...actors,...walls]);
  await f.authority.checkHeldDraw(30,hold,route);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  f.advance(.05);await f.present();
  const after=f.snapshot();
  assert(after.elapsed>cut.elapsed);
  assert.deepEqual(after.ledger,cut.ledger);
  assert.deepEqual(after.events.filter(event=>event.type==='RepairApplied'),paid);
  assert.deepEqual(collision(),polygons);
  assert.equal(pending.committed,false);
  assert.deepEqual(f.faults,[]);assert.deepEqual(f.errors,[]);
 }finally{
  release();
  try{await f?.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();}
 }
});
