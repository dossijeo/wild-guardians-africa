import test from 'node:test';import assert from 'node:assert/strict';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {rational} from '../src/simulation/money.js';
import {MessageChannel} from 'node:worker_threads';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
const resident=Array.from({length:12},(_,i)=>`${i%4-1},${Math.floor(i/4)-1}`);
async function setup(options={}){
 const fixture=nativeIdleCycleGameFixture({mode:'rest',remaining:5,peer:false});
 const state=structuredClone(fixture.state),wall=state.structures.find(item=>item.kind==='wall'&&item.status==='intact'&&!item.gate&&item.material==='zarzas');
 Object.assign(wall,fixture.point(1,4),{hp:0,status:'ruined',collapseRemaining:0});state.ledger.balance=rational(100000);
 let f;try{f=await nativeProductionAuthority(state,{chunkKeys:resident,...options});await untilProduction(f,()=>f.records.some(r=>r.kind==='initial-idle-body'&&r.committed));assert.equal(f.command({kind:'requestRepair',id:'ruin-repair',targetId:wall.id}).value,true);return {f,wall,async close(){await f.close();fixture.close();}};}catch(e){await f?.close();fixture.close();throw e;}
}
async function advanceUntil(f,condition){for(let i=0;i<350&&!condition();i++){f.advance();await f.present();}assert(condition(),JSON.stringify(f.authority.nativeIntentProductionStatus()));}
const checkpoint=f=>f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState;
test('ordinary solid Repair holds READY, acquires exact collision once, then retains its body for Idle',async()=>{
 let release,f;const held=new Promise(r=>{release=r;});let receipt;
 const x=await setup({onReady(record){if(record.kind==='barrier-addition')return held;},onCommit(record,data){if(record.kind==='barrier-addition')receipt=data.nativeBarrierAdditionBinding;}});f=x.f;
 try{
  const before=checkpoint(f);
  await advanceUntil(f,()=>f.records.some(r=>r.kind==='barrier-addition'&&r.packet));
  const addition=f.records.find(r=>r.kind==='barrier-addition'),action=f.records.find(r=>r.kind==='task-action'),taskId=f.snapshot().workers[0].taskId;
  for(let i=0;i<6;i++){f.advance();await f.present();}
  assert.equal(f.snapshot().structures.find(w=>w.id===x.wall.id).hp,0);assert.equal(f.snapshot().ledger.entries[`repair:${taskId}`],undefined);
  assert.equal(f.snapshot().events.some(e=>e.type==='RepairApplied'),false);assert.deepEqual(checkpoint(f).barriers,before.barriers);
  release();await untilProduction(f,()=>addition.committed);await advanceUntil(f,()=>f.snapshot().workers[0].nativeRouteAdmission==='native-idle');
  const after=f.snapshot(),body=f.records.findLast(r=>r.kind==='initial-idle-body').resources.nativeInitialIdleBody;
  assert.equal(body.bodyId,action.resources.request.bodyId);assert.equal(after.structures.find(w=>w.id===x.wall.id).hp,x.wall.maxHp);
  assert.equal(after.events.filter(e=>e.type==='RepairApplied').length,1);assert(after.ledger.entries[`repair:${taskId}`]);
  assert.equal(checkpoint(f).barriers.length,before.barriers.length+1);assert.equal(receipt.nativeIds.length,1);
  assert.equal(after.events.find(e=>e.type==='RepairApplied').repair.paidCoins,x.wall.cost);
  assert(receipt.reference.worldBoundary.effectiveTime>receipt.preparedReference.worldBoundary.effectiveTime);
  assert.equal(f.records.filter(r=>r.kind==='barrier-addition'&&r.committed).length,1);
  for(let i=0;i<6;i++){f.advance();await f.present();}assert.equal(f.snapshot().events.filter(e=>e.type==='RepairApplied').length,1);
  assert.deepEqual(f.faults,[]);assert.deepEqual(f.errors,[]);
 }finally{release();await x.close();}
});
test('authority disposal cancels a READY ruin without a late collision, effect or payment',async()=>{
 let release;const held=new Promise(r=>{release=r;}),x=await setup({onReady:r=>r.kind==='barrier-addition'?held:undefined}),{f}=x;
 try{await advanceUntil(f,()=>f.records.some(r=>r.kind==='barrier-addition'&&r.packet));const r=f.records.find(r=>r.kind==='barrier-addition');f.authority.dispose();release();await f.present();await f.present();assert.equal(r.committed,false);assert.equal(f.authority.nativeIntentProductionStatus().phase,'closed');assert.deepEqual(f.faults,[]);}finally{release();await x.close();}
});

for(const loss of ['preparer first','hold first'])test(`terminal Draw recovers completed solid Repair before addition (${loss})`,async()=>{
 let release,abandoned,action,repaired;
 const retained=new Promise(resolve=>{release=resolve;});
 const holdAddition=record=>{
  if(record.kind!=='barrier-addition'||abandoned)return;
  abandoned=record;
  return retained;
 };
 const scenario=await setup({nativeWorkerLifecycle:true,
  ...(loss==='preparer first'?{onPrepare:holdAddition}:{onReady:holdAddition}),
  onCommit(_record,data){action??=data.nativeTaskActionBinding;repaired??=data.nativeBarrierAdditionBinding;}});
 const {f,wall}=scenario,ports=new MessageChannel();
 let replacement,attached=false;
 try{
  await advanceUntil(f,()=>!!abandoned);
  const cut=f.snapshot(),worker=cut.workers[0],paymentId=`repair:${worker.taskId}`;
  const barriers=checkpoint(f).barriers;
  const assertUncommitted=()=>{
   const snapshot=f.snapshot(),target=snapshot.structures.find(item=>item.id===wall.id);
   assert.equal(target.hp,0);
   assert.equal(target.status,'ruined');
   assert.deepEqual(snapshot.ledger,cut.ledger);
   assert.equal(snapshot.ledger.entries[paymentId],undefined);
   assert(!snapshot.events.some(event=>event.type==='RepairApplied'));
   assert.deepEqual(checkpoint(f).barriers,barriers);
  };
  assertUncommitted();
  const suspend=()=>f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();release();};
  let hold;
  if(loss==='preparer first'){
   retire();
   await untilProduction(f,()=>!f.authority.nativeIntentProductionStatus().active,{publish:false});
   hold=await suspend();
  }else{
   hold=await suspend();retire();
   await assert.rejects(abandoned.packet.presented);
  }
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const retired=await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
  assert(retired.terminal&&retired.callbacksSettled);
  assertUncommitted();
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:15,actorId:Number(worker.id.slice(7))});
  replacement=await drawFixture({capabilities:{nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
   nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1,nativeInitialIdleBodyVersion:1,
   nativeIdleCycleVersion:1,nativeIdleStrollVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:{execution,resources}}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(resources.nativeTaskActionBinding,action);
  assert.deepEqual(execution.binding,action);
  assert.equal(execution.executedThrough,cut.elapsed);
  assert.equal(execution.completed,true);
  assert.equal(execution.elapsed,0);
  const ref=action.reference,{host,client,pipeline}=replacement;
  const buffer=client.device.createBuffer({size:16,usage:72});
  client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
  client.registerClockBinding(buffer,{nativeAction:ref,epoch:ref.startTime,semantic:'relative',byteOffset:0});
  const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  function draw(bindClock){
   client.beginFrame({nativeWorldBoundary:ref.worldBoundary,clock:{...f.clock,
    elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);if(bindClock)pass.setBindGroup(0,group);
   pass.draw(3);pass.end();client.device.queue.submit([encoder.finish()]);return client.endFrame();
  }
  await assert.rejects(draw(false),/Replacement requires its bound worker clock/);
  const pending=draw(true);pending.catch(()=>{});
  await client.pendingFramePost();await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await pending;
  const witness=await f.authority.checkHeldDraw(30,hold,route);
  assert.equal(witness.relativeTime,0);
  assert.deepEqual(witness.nativeAction,ref);
  assert.equal(captureNativeRoutePickFrame(host.inspect()).getActionElapsed(ref),0);
  assertUncommitted();
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  await untilProduction(f,()=>!!repaired);
  const retry=f.records.find(record=>record.kind==='barrier-addition'&&record.committed);
  assert(retry&&retry!==abandoned&&repaired.reference.worldBoundary.ticket>abandoned.resources.worldBoundary.ticket);
  assert.equal(abandoned.committed,false);
  await f.present();await retry.packet.presented;
  await advanceUntil(f,()=>f.snapshot().workers[0].nativeRouteAdmission==='native-idle');
  const after=f.snapshot(),target=after.structures.find(item=>item.id===wall.id),body=f.records.findLast(record=>record.kind==='initial-idle-body');
  assert.equal(target.status,'intact');
  assert.equal(target.hp,wall.maxHp);
  assert.deepEqual(checkpoint(f).barriers.slice(0,barriers.length),barriers);
  assert.equal(checkpoint(f).barriers.length,barriers.length+1);
  assert.equal(repaired.nativeIds.length,1);
  assert.equal(body.resources.nativeInitialIdleBody.bodyId,ref.request.bodyId);
  assert.deepEqual(after.ledger.entries,{...cut.ledger.entries,[paymentId]:rational(-wall.cost)});
  assert.deepEqual(after.events.filter(event=>event.type==='RepairApplied').map(event=>event.targetId),[wall.id]);
  assert.deepEqual(f.faults,[]);
  assert.deepEqual(f.errors,[]);
 }finally{
  release();
  try{await scenario.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();}
 }
});
test('native Host retimes the prepared Repair scalar before its first draw, without a new ordinary packet',async()=>{
 let release,f,receipt;const held=new Promise(r=>{release=r;});
 const x=await setup({onPrepare(r){if(r.kind==='barrier-addition')for(const byteOffset of [4,8])f.client.registerClockBinding(f.buffer,{byteOffset,semantic:'relative',epoch:r.resources.worldBoundary.effectiveTime,nativeBarrierAddition:r.resources.nativeBarrierAddition});},onReady:r=>r.kind==='barrier-addition'?held:undefined,onCommit(r,data){if(r.kind==='barrier-addition')receipt=data.nativeBarrierAdditionBinding;}});f=x.f;
 try{
  await advanceUntil(f,()=>f.records.some(r=>r.kind==='barrier-addition'&&r.packet));const r=f.records.find(r=>r.kind==='barrier-addition');
  for(let i=0;i<6;i++){f.advance();await f.present();}release();await untilProduction(f,()=>r.committed);await f.present();
  const origin=receipt.reference.worldBoundary.effectiveTime;assert(origin-receipt.preparedReference.worldBoundary.effectiveTime>.5);
  const live=f.gpu.buffers.filter(b=>!b.destroyed&&b.data.length===16);assert(live.length);
  const scalar=()=>new Float32Array(live.at(-1).data.buffer)[1];assert(Math.abs(scalar())<1e-5,`first acquired age ${scalar()}`);assert.equal(new Float32Array(live.at(-1).data.buffer)[2],scalar());
  const advanced=f.advance(.05);await f.present();assert(Math.abs(scalar()-(advanced.elapsed-origin))<2e-5,`age after native advance ${scalar()}`);
  assert.deepEqual(f.faults,[]);assert.deepEqual(f.errors,[]);
 }finally{release();await x.close();}
});
test('Host rejects a Repair uniform whose owner differs from the retained kind2 template',async()=>{
 let f;const x=await setup({onPrepare(r){if(r.kind==='barrier-addition'){const ref=structuredClone(r.resources.nativeBarrierAddition);ref.additions[0].entityId='structure-999999';f.client.registerClockBinding(f.buffer,{byteOffset:4,semantic:'relative',epoch:ref.worldBoundary.effectiveTime,nativeBarrierAddition:ref});}}});f=x.f;
 try{await advanceUntil(f,()=>f.records.some(r=>r.kind==='barrier-addition'));for(let i=0;i<100&&f.authority.nativeIntentProductionStatus().phase!=='failed';i++)await f.present();assert.equal(f.authority.nativeIntentProductionStatus().phase,'failed');assert.equal(f.records.some(r=>r.kind==='barrier-addition'&&r.committed),false);assert.match([...f.errors,...f.faults,f.authority.nativeIntentProductionStatus().fault].join('\n'),/acquired origin|native solid/i);}finally{await x.close();}
});
