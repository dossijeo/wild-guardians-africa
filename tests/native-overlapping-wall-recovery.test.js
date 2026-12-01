import assert from 'node:assert/strict';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {floorFloat32} from '../src/float32-time.js';
import {WALL_REPAIR_DURATION} from '../src/simulation/structure-presentation.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {overlappingRepairsState} from './helpers/native-overlapping-wall-repairs.js';

const cases=[
 ['both committed walls with preparer first',true],
 ['both committed walls with hold first',false],
 ['only the live clock after the earlier wall settles',true,{earlierSettled:true}],
 ['two committed walls after a repairer starts strolling with preparer first',true,{strolling:true}],
 ['two committed walls after a repairer starts strolling with hold first',false,{strolling:true}],
 ['a sole repairer and wall during an acquired stroll',true,{strolling:true,solo:true}]
];
for(const [name,retireFirst,{earlierSettled=false,strolling=false,solo=false}={}] of cases)test('recovery requires '+name,async()=>{
 const {state,wallIds,chunkKeys}=overlappingRepairsState(),barriers=[];
 if(solo){
  state.workers.pop();
  state.structures=state.structures.filter(item=>item.id!==wallIds[1]);
 }
 const targetIds=solo?wallIds.slice(0,1):wallIds;
 let f,replacement,release,pending,attached=false;
 const ports=new MessageChannel(),ready=new Promise(resolve=>{release=resolve;});
 const retain=record=>{
  if(!strolling&&barriers.length===targetIds.length&&record.kind==='initial-idle-body'&&!pending){
   pending=record;
   return ready;
  }
 };
 try{
  f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
   ...(retireFirst?{onPrepare:retain}:{onReady:retain}),
   onCommit(_record,data){if(data.nativeBarrierAdditionBinding)barriers.push(data.nativeBarrierAdditionBinding);}});
  await untilProduction(f,()=>f.records.filter(row=>row.kind==='initial-idle-body'&&row.committed).length===state.workers.length);
  for(const id of targetIds)assert.equal(f.command({kind:'requestRepair',id:'overlap-'+id,targetId:id}).value,true);
  const reached=()=>strolling?barriers.length===targetIds.length&&f.snapshot().workers.some(row=>row.nativeRouteAdmission==='native-idle-stroll'):!!pending;
  for(let i=0;i<700&&!reached();i++){f.advance(.01);await f.present();}
  assert(reached());
  const firstEnd=barriers[0].reference.worldBoundary.effectiveTime+WALL_REPAIR_DURATION;
  for(let i=0;earlierSettled&&i<50&&f.snapshot().elapsed<firstEnd;i++){f.advance(.01);await f.present();}
  const cut=f.snapshot(),paid=cut.events.filter(event=>event.type==='RepairApplied');
  const collision=()=>f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers;
  const polygons=collision();
  assert.deepEqual(paid.map(event=>event.targetId).sort(),[...targetIds].sort());
  for(const id of targetIds){
   const wall=cut.structures.find(item=>item.id===id);
   assert.equal(wall.hp,100);
  }
  const live=barriers.filter(row=>cut.elapsed<row.reference.worldBoundary.effectiveTime+WALL_REPAIR_DURATION);
  const multiple=!earlierSettled&&!solo;
  assert.equal(live.length,multiple?2:1);
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();release();};
  if(retireFirst){
   retire();await untilProduction(f,()=>!f.authority.nativeIntentProductionStatus().active,{publish:false});
  }
  const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(!retireFirst){retire();if(pending)await assert.rejects(pending.packet.presented);}
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  assert((await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true})).terminal);
  const route=await f.authority.terminalWorkerRoute();
  assert.equal(route?.repairedWall,true);
  assert.equal(route.members.length,state.workers.length);
  if(strolling)assert(route.members.some(row=>row.kind===22));
  replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleStrollVersion:1,
   nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeRestoredWallRepairVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {repairedWall,worldBoundary}=source;
  assert.equal(Array.isArray(repairedWall),multiple,'a compound cut must describe both wall repairs');
  const repairs=multiple?repairedWall:[repairedWall];
  assert.deepEqual(repairs.map(row=>row.barrier),live);
  const members=source.members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding}));
  if(multiple){
   const [first,second]=repairs;
   for(const invalid of [[first,first],[second,first],[first,{...second,at:second.at+.01}]])
    assert.throws(()=>copyNativeRecoveryGroup({version:2,members,repairedWall:invalid},worldBoundary),/Invalid acquired Repair set/);
  }
  if(strolling){
   const retain=repairs.find(row=>row.repairAction);
   assert(retain,'an acquired stroll carries the paid repair action');
   const replaceProof=update=>{
    const changed=repairs.map(repair=>repair===retain?update(repair):repair);
    return multiple?changed:changed[0];
   };
   assert.throws(()=>copyNativeRecoveryGroup({version:2,members,repairedWall:replaceProof(repair=>({...repair,repairAction:undefined}))},worldBoundary),/completed action/);
   const foreign=(repair,key,value)=>({...repair,repairAction:{
    ...repair.repairAction,reference:{...repair.repairAction.reference,request:{...repair.repairAction.reference.request,[key]:value}},
    preparedReference:{...repair.repairAction.preparedReference,request:{...repair.repairAction.preparedReference.request,[key]:value}}
   }});
   assert.throws(()=>copyNativeRecoveryGroup({version:2,members,repairedWall:replaceProof(repair=>foreign(repair,'bodyId',100))},worldBoundary),/completed action/);
   assert.throws(()=>copyNativeRecoveryGroup({version:2,members,repairedWall:replaceProof(repair=>foreign(repair,'targetId',123))},worldBoundary),/Repair/);
  }
  assert.deepEqual((await readClientAssignment(source,{nativeWorkerLifecycle:true})).repairedWall,repairedWall);
  const {client,host,pipeline}=replacement;
  const uniform=(key,ref,epoch,extra={})=>{
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{[key]:ref,byteOffset:0,semantic:'relative',epoch,...extra});
   if(key==='nativeIdleCycle'&&ref.sourceCycleSequence)
    client.registerClockBinding(buffer,{[key]:ref,byteOffset:4,semantic:'idle-offset',epoch,period:3.1});
   return buffer;
  };
  const actors=members.map(({kind,proof:{reference}})=>{
   if(kind===15)return uniform('nativeAction',reference,reference.startTime);
   if(kind===22){
    const epoch=reference.worldBoundary.effectiveTime;
    return uniform('nativeStroll',reference,epoch,{resourceEnd:nativeClockResourceEnd(epoch,reference.endTime)});
   }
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
  const strollIndex=members.findIndex(({kind})=>kind===22);
  if(strolling)omissions.push([...actors.filter((_,i)=>i!==strollIndex),...walls]);
  for(const buffers of omissions)await assert.rejects(draw(buffers),/Replacement requires its bound worker clock/);
  await present([...actors,...walls]);
  const receipt=await f.authority.checkHeldDraw(30,hold,route);
  const pick=captureNativeRoutePickFrame(host.inspect());
  for(const [index,{reference}] of repairs.entries()){
   const age=floorFloat32(cut.elapsed-reference.at);
   const sample=multiple?receipt.wallRepairSample[index]:receipt.wallRepairSample;
   assert.equal(sample.relativeTime,age);
   assert.equal(pick.getRestoredWallRepairElapsed(reference),age);
  }
  if(strolling){
   const stroll=receipt.members.find(row=>row.kind===22);
   const {reference}=members[strollIndex].proof;
   assert.deepEqual(stroll.nativeStroll,reference);
   const age=floorFloat32(cut.elapsed-reference.worldBoundary.effectiveTime);
   assert.equal(stroll.relativeTime,age);
   assert.equal(pick.getStrollElapsed(reference),age);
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
  if(pending)assert.equal(pending.committed,false);
  assert.deepEqual(f.faults,[]);assert.deepEqual(f.errors,[]);
 }finally{
  release();
  try{await f?.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();}
 }
});
