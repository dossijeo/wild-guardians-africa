import test from 'node:test';import assert from 'node:assert/strict';
import {MessageChannel} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {nativeFarmArrivalRouteFixture} from '../tests/helpers/native-farm-arrival-route.js';
import {nativeProductionAuthority,untilProduction} from '../tests/helpers/native-production-authority.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {NATIVE_STOP_POSE_FIELDS} from '../src/world/native-worker-route-stop-codec.js';
import {copyStop24Resources} from '../src/world/native-stop24-task-recovery.js';
import {centerServicePoint} from '../src/world/centers.js';
import {rational} from '../src/simulation/money.js';
import {awakeningState} from '../src/simulation/awakenings.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {cropSpec,hitStructure} from '../src/simulation/rules.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';
import {createWorkerGameRuntime} from '../src/simulation/worker-game-runtime.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {copyNativeBarrierAdditionAttestation} from '../src/world/native-barrier-addition.js';
import {nativeIdleCycleAttestationCovers} from '../src/world/native-idle-cycle.js';
import {nativeTaskActionAttestationCovers} from '../src/world/native-task-action-attestation.js';
import {nativeWorldBoundaryCovers} from '../src/world/native-world-boundary.js';
async function pump(f,promise){let done=false,value,error;promise.then(v=>{done=true;value=v;},e=>{done=true;error=e;});for(let i=0;i<2000&&!done;i++)await f.present();assert(done,'removal did not settle');if(error)throw error;return value;}
async function ordinary({solid=false,blessed=false,legacy=false,nativeWorkerLifecycle=false,removeFromPair,onReady,onCommit}={}){
 const source=nativeFarmArrivalRouteFixture({peer:false}),state=structuredClone(source.state),worker=state.workers[0],center=state.structures.find(s=>s.id===worker.centerId),goal=centerServicePoint(center,state,.8);
 center.x+=-14-goal.x;center.z+=3.2-goal.z;Object.assign(worker,{x:-14,z:11.8});state.villages.find(v=>v.id===worker.villageId).entry={x:-14,z:11.8};state.ledger.balance=rational(100000);
 if(legacy){state.workers=[];state.tasks=[];}
 const gate={id:`structure-${state.nextId++}`,created:29207,kind:'wall',material:'zarzas',gate:!solid,x:solid?-6:-14,z:8.2,yaw:0,maxHp:60,hp:60,status:'intact',villageId:'village-1',cost:10,collapseRemaining:0,...(!solid?{gateOpen:0}:{})};
 state.structures.push(gate);if(blessed){const a=awakeningState(state);a.total++;gate.blessing={version:1,ordinal:a.total,day:state.day,at:state.elapsed};}
 const nextGate=removeFromPair?{...gate,id:`structure-${state.nextId++}`,created:29208,z:5.3}:null;
 if(nextGate)state.structures.push(nextGate);
 source.close();const chunks=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
 const f=await nativeProductionAuthority(state,{chunkKeys:chunks,nativeWorkerLifecycle,drawFarmGate:nativeWorkerLifecycle,onReady,onCommit});
 if(!legacy){await untilProduction(f,()=>f.records.some(r=>r.kind==='farm-arrival'&&r.committed));if(!solid){let opening=0;for(let i=0;i<100&&!(opening>0&&opening<1);i++){const s=f.advance(.05);await f.present();opening=s.structures.find(e=>e.id===gate.id).gateOpen;}assert(opening>0&&opening<1,'must remove during a real native swing');}}
 const target=removeFromPair==='closed'?nextGate:gate,survivor=removeFromPair?(target===gate?nextGate:gate):null;
 return {f,gate:target,survivor,command:{kind:'removeWall',id:'remove-swing-gate',targetId:target.id}};
}
for(const preparerFirst of [false,true])test(`loss before the first Farm Stop24 preserves its gate (${preparerFirst?'preparer first':'hold first'})`,{timeout:30000},async t=>{
 let withheld,releaseReady,binding;
 const ready=new Promise(resolve=>releaseReady=resolve),ports=new MessageChannel();
 const {f,gate,command}=await ordinary({nativeWorkerLifecycle:true,onReady(record){
  if(record.kind==='farm-arrival-stop'){withheld=record;return ready;}
 },onCommit(record,receipt){if(record.kind==='farm-arrival')binding=receipt.nativeFarmArrivalBinding;}});
 let replacement,attached=false;
 try{
  const cut=f.snapshot(),at=cut.elapsed,ref=binding.reference,epoch=ref.worldBoundary.effectiveTime;
  const gateId=Number(gate.id.slice(10));
  assert.deepEqual(binding.gateIds,[gateId]);
  const cancelled=assert.rejects(f.authority.prepareNativeStructureCommand(command),/Native structure stop/);
  cancelled.catch(()=>{});
  await untilProduction(f,()=>withheld,{publish:false});
  const abandoned=assert.rejects(withheld.packet.presented);
  abandoned.catch(()=>{});
  assert.equal(withheld.resources.nativeStop.routes[0].bodyId,ref.bodyId);
  if(preparerFirst){f.retireResourceEndpoint();releaseReady();await cancelled;}
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  losing.catch(()=>{});
  f.gpu.device.destroy();if(!preparerFirst){f.retireResourceEndpoint();releaseReady();}
  const hold=await losing;
  await cancelled;await abandoned;
  assert.equal(withheld.committed,false);
  assert(!f.records.some(row=>row.kind==='barrier-addition'));
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:23,actorId:ref.actorId});
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  replacement=await drawFixture({capabilities:{nativeFarmArrivalVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1}},
    {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(source.execution.binding,binding);
  for(const key of ['x','z','runPhase','walkPhase','carryPhase'])assert.equal(source.execution[key],cut.workers[0][key]);
  const {host,client}=replacement,resourceEnd=nativeClockResourceEnd(epoch,ref.endTime);
  function group(descriptor){
   const buffer=client.device.createBuffer({size:4,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(1));
   client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,resourceEnd,...descriptor});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const farm=group({nativeFarmArrival:ref}),motor=group({nativeGate:{gateId,worldBoundary:ref.worldBoundary}});
  const frame=groups=>replacement.frame(0,{nativeWorldBoundary:ref.worldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  await assert.rejects(frame([farm]),/Replacement requires its bound worker clock/);
  const drawing=frame([farm,motor]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const proof=await f.authority.checkHeldDraw(30,hold,route),age=floorFloat32(at-epoch);
  assert.equal(proof.relativeTime,age);
  assert.equal(proof.nativeGate.gateId,gateId);
  const pick=captureNativeRoutePickFrame(host.inspect());
  assert.equal(pick.getFarmArrivalTime(ref,epoch),epoch+age);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  assert.deepEqual(f.snapshot().structures.find(row=>row.id===gate.id),cut.structures.find(row=>row.id===gate.id));
  let after;
  for(let i=0;i<150;i++){after=f.advance(.05);await f.present();if(after.workers[0].z<gate.z-.8)break;}
  assert(after.workers[0].z<gate.z-.8,'The original Farm must cross its gate');
  assert.equal(f.records.filter(row=>row.kind==='farm-arrival'&&row.committed).length,1);
  assert.deepEqual(after.ledger,cut.ledger);
  assert.deepEqual(f.faults,[]);assert.deepEqual(host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({preparerFirst,at,age,body:ref.bodyId,gate:gate.id,world:ref.worldBoundary.ticket,
    cancelled:withheld.resources.worldBoundary.ticket,crossedAt:after.elapsed,z:after.workers[0].z}));
 }finally{
  releaseReady();
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});
async function validateHeldFarmClient(source,nativeWorkerLifecycle,error){
 const session='held-farm-recovery',worker={postMessage(){},terminate(){}};
 const client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session,nativeWorkerLifecycle,workerFactory:()=>worker});
 const receive=data=>worker.onmessage({data:{session,...data}});
 try{
  receive({kind:'ready'});await client.ready;
  const snapshot=client.submit({kind:'snapshot'});receive({kind:'result',sequence:1});await snapshot.result;
  const attachment=client.attachNativeIntentControl({postMessage(){}},{recoveryHold:source.holdId});
  receive({kind:'nativeIntentControlAttached',authorityEpoch:source.resources.worldBoundary.authorityEpoch,sequence:30,
   recoveredWorkerRoute:{...source,publicationSequence:1}});
  if(error)await assert.rejects(attachment,error);
  else assert.deepEqual((await attachment).recoveredWorkerRoute.execution,source.execution);
 }finally{client.dispose();}
}
for(const {preparerFirst,cold,afterGo,removeFromPair,order} of [
 {preparerFirst:false},{preparerFirst:true},{preparerFirst:false,cold:true},
 {preparerFirst:false,afterGo:true,order:'before FIFO release'},{preparerFirst:true,afterGo:true,order:'after FIFO release'},
 {preparerFirst:false,afterGo:true,removeFromPair:'opening',order:'opening gate of two'},
 {preparerFirst:true,afterGo:true,removeFromPair:'closed',order:'closed gate of two'}
])test(`loss after Farm Stop24 ${afterGo?'preserves committed removal':'preserves its gate before removal GO'} (${order??(cold?'cold age zero':preparerFirst?'preparer first':'hold first')})`,{timeout:30000},async t=>{
 let withheld,releaseReady;
 const ready=new Promise(resolve=>releaseReady=resolve),ports=new MessageChannel();
 const onReady=record=>{
  if(record.kind==='barrier-addition'){withheld=record;return afterGo?undefined:ready;}
 };
 let {f,gate,survivor,command}=await ordinary({nativeWorkerLifecycle:true,removeFromPair,onReady});
 let replacement,attached=false;
 try{
  if(cold){
   const snapshot=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(snapshot,{slotId:f.snapshot().slotId,policy:{nativeAuthority:true},savedAt:0});
   assert(saved.saved);
   await f.close();
   f=await nativeProductionAuthority(saved.state,{...savedNativeAuthorityOptions(serialize(saved.state)),drawFarmGate:true,onReady});
   await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  }
  const preparing=f.authority.prepareNativeStructureCommand(command);
  const cancelled=afterGo?null:assert.rejects(preparing,/Native gate removal preparation/);
  cancelled?.catch(()=>{});
  await untilProduction(f,()=>withheld,{publish:false});
  const abandoned=assert.rejects(withheld.packet.presented);
  abandoned.catch(()=>{});
  const stopped=f.records.find(row=>row.kind==='farm-arrival-stop'&&row.committed),cut=f.snapshot(),at=cut.elapsed;
  const actorId=Number(cut.workers[0].id.slice(7)),gateId=Number(gate.id.slice(10));
  const survivingId=survivor?Number(survivor.id.slice(10)):null;
  assert(stopped);
  assert.equal(cut.workers[0].nativeRouteAdmission,'native-farm-arrival-held');
  const old=f.host.inspect().nativeRouteFrame;
  const body=old.bindings.find(row=>row.nativeStopped?.actorId===actorId&&row.semantic==='relative');
  const oldMotor=old.bindings.find(row=>row.nativeStopped?.gateId===gateId);
  const survivingMotor=survivor?old.bindings.find(row=>row.nativeStopped?.gateId===survivingId):null;
  assert(body?.projection);
  if(cold)assert.equal(body.projection.age,0);
  assert.equal(oldMotor.opening,Math.fround(cut.structures.find(row=>row.id===gate.id).gateOpen));
  if(survivor){
   const opening=cut.structures.find(row=>row.id===survivor.id).gateOpen;
   assert.equal(survivingMotor?.opening,Math.fround(opening));
   if(removeFromPair==='opening')assert(oldMotor.opening>0&&oldMotor.opening<1&&opening===0);
   else assert(oldMotor.opening===0&&opening>0&&opening<1);
  }
  let committed;
  if(afterGo){
   await preparing;
   const result=await f.structureCommand(command);
   assert.equal(result.value,true,result.rejection);
   assert.equal(result.events.filter(event=>event.type==='WallRemoved'&&event.targetId===gate.id).length,1);
   committed=result.nativeWorldResources.find(row=>row.nativeBarrierAdditionBinding).worldBoundary;
   assert(committed.ticket>old.worldBoundary.ticket);
   await flush();await f.host.idle();
   const draw=f.host.inspect();
   assert.equal(draw.nativeRouteFrame.sequence,old.sequence);
   assert.equal(draw.pendingSequence,withheld.packet.sequence);
   if(preparerFirst)await f.authority.finishNativeStructureCommand(command);
  }else if(preparerFirst){f.retireResourceEndpoint();releaseReady();await cancelled;}
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  losing.catch(()=>{});
  f.gpu.device.destroy();if(afterGo||!preparerFirst){f.retireResourceEndpoint();releaseReady();}
  const hold=await losing;
  if(afterGo&&!preparerFirst)await f.authority.finishNativeStructureCommand(command);
  await cancelled;await abandoned;
  if(!afterGo)assert.equal(withheld.committed,false);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:24,actorId});
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  replacement=await drawFixture({capabilities:{nativeFarmArrivalVersion:1,nativeFarmArrivalStopVersion:1,
   nativeFarmArrivalStopClockVersion:1,nativeFarmArrivalStopGateVersion:1,nativeIdleCycleVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {reference:ref,held}=source.execution.binding,{host,client}=replacement;
  if(cold)assert.equal(held.sourceReference.worldBoundary.effectiveTime,held.suspendedAt);
  assert.equal(ref.bodyId,stopped.resources.nativeStop.routes[0].bodyId);
  assert.deepEqual(ref.worldBoundary,committed??old.worldBoundary);
  assert.deepEqual(ref.selector.stop.worldBoundary,old.worldBoundary);
  assert.deepEqual(source.execution.pose,held.pose);
  for(const key of ['x','z','runPhase','walkPhase','carryPhase'])assert.equal(held.pose[key],cut.workers[0][key]);
  if(afterGo){
   const forged=structuredClone(source.resources),{removal}=forged.stoppedTaskBinding;
   removal.reference.removal.mechanismId++;
   removal.preparedReference.removal.mechanismId++;
   assert.throws(()=>copyStop24Resources(forged),/Invalid committed Stop24 gate removal/);
   await validateHeldFarmClient(source,true);
  }
  if(cold){
   const error=/Invalid replacement committed assignment/;
   await validateHeldFarmClient(source,false,error);
   const forged=structuredClone(source);forged.execution.pose.z+=.1;
   await validateHeldFarmClient(forged,true,error);
   await validateHeldFarmClient(source,true);
  }
  function group(bindings){
   const buffer=client.device.createBuffer({size:48,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(12));
   bindings.forEach((value,i)=>client.registerClockBinding(buffer,{...value,byteOffset:i*4}));
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const clock={nativeStopped:ref.selector,epoch:ref.epoch};
  const stoppedGroup=group([{...clock,semantic:'relative'},...['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)]
   .map(stopField=>({...clock,semantic:'stop-value',stopField}))]);
  const motorGroup=({epoch,nativeStopped})=>group([{semantic:'stop-value',stopField:'opening',epoch,nativeStopped}]);
  const motor=motorGroup(oldMotor),remaining=survivingMotor?[motorGroup(survivingMotor)]:[];
  const frame=(groups,nativeWorldBoundary=ref.worldBoundary)=>replacement.frame(0,{nativeWorldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  if(afterGo){
   await assert.rejects(frame([stoppedGroup],old.worldBoundary));
   if(survivor)await assert.rejects(frame([stoppedGroup]),/Replacement requires its bound worker clock/);
   await assert.rejects(frame([stoppedGroup,...remaining,motor]),/Replacement requires its bound worker clock/);
  }else await assert.rejects(frame([stoppedGroup]),/Replacement requires its bound worker clock/);
  const groups=afterGo?[stoppedGroup,...remaining]:[stoppedGroup,motor];
  async function submitBindings(groups){
   const drawing=frame(groups);drawing.catch(()=>{});
   await flush();await host.idle();host.present();await drawing;
  }
  const drawing=frame(groups);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const witness=await f.authority.checkHeldDraw(30,hold,route);
  assert.deepEqual(witness.projection,body.projection);
  const pick=captureNativeRoutePickFrame(host.inspect());
  assert.equal(pick.getStoppedBody(ref.selector,ref.epoch).z,Math.fround(held.pose.z));
  if(afterGo){
   assert.equal(witness.removedGateId,gateId);
   assert.deepEqual(witness.worldBoundary,committed);
   assert.throws(()=>pick.getStoppedGate(oldMotor.nativeStopped,oldMotor.epoch),/no submitted projection/);
   assert.equal((witness.stoppedGates??[]).length,remaining.length);
   if(survivor){
    assert.equal(witness.stoppedGates[0].nativeStopped.gateId,survivingId);
    assert.equal(pick.getStoppedGate(survivingMotor.nativeStopped,survivingMotor.epoch).opening,survivingMotor.opening);
    await submitBindings([stoppedGroup]);
    await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
    await submitBindings(groups);
    assert.deepEqual(await f.authority.checkHeldDraw(30,hold,route),witness);
   }
   await assert.rejects(frame([...groups,motor]),{code:'remote-frame-native-route-obsolete'});
  }else assert.equal(pick.getStoppedGate(oldMotor.nativeStopped,oldMotor.epoch).opening,oldMotor.opening);
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/restored its resources/);
  await f.attachRecoveredResources(replacement,{stoppedFarmGroups:[{selector:ref.selector,group:groups}]});attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  let after;
  for(let i=0;i<240;i++){
   after=f.advance(.05);await f.present();
   if(survivor?after.workers[0].nativeRouteAdmission==='native-idle':after.workers[0].z<gate.z-.8)break;
  }
  if(survivor){
   assert.equal(after.workers[0].nativeRouteAdmission,'native-idle');
   assert(after.workers[0].z<Math.min(gate.z,survivor.z));
   assert.equal(after.structures.find(row=>row.id===survivor.id).gateOpen,1);
  }else assert(after.workers[0].z<gate.z-.8,'The resumed Farm must cross the former gate position');
  const acquisitions=f.records.filter(row=>row.kind==='farm-arrival'&&row.committed);
  assert.equal(acquisitions.length,2);
  assert(acquisitions.every(row=>row.resources.bodyId===ref.bodyId));
  assert.equal(after.structures.some(row=>row.id===gate.id),!afterGo);
  if(afterGo){
   assert.deepEqual(after.ledger.entries,{...cut.ledger.entries,[command.id]:{n:'10',d:'1'}});
   assert.equal(after.events.filter(event=>event.type==='WallRemoved'&&event.targetId===gate.id).length,1);
   assert.deepEqual(acquisitions.at(-1).resources.gates.map(row=>row.gateId),survivor?[survivingId]:[]);
  }else assert.deepEqual(after.ledger,cut.ledger);
  assert.deepEqual(f.faults,[]);assert.deepEqual(host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({preparerFirst,cold:!!cold,at,age:witness.projection.age,body:ref.bodyId,world:ref.worldBoundary.ticket,
    removal:withheld.resources.worldBoundary.ticket,removedGate:afterGo?gateId:null,opening:oldMotor.opening,
    survivor:survivor?{gateId:survivingId,opening:survivingMotor.opening}:null,crossedAt:after.elapsed}));
 }finally{
  releaseReady();
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});
for(const mode of ['commit','cancel','stale','blessed'])test(`prepared ordinary removal during crossing: ${mode}`,async()=>{
 const {f,gate,command}=await ordinary({blessed:mode==='blessed'});try{
  const before=f.snapshot(),first=f.records.find(r=>r.kind==='farm-arrival').resources.nativeFarmArrival;
  await pump(f,f.authority.prepareNativeStructureCommand(command));
  const stop=f.records.find(r=>r.kind==='farm-arrival-stop'&&r.committed),pending=f.records.find(r=>r.kind==='barrier-addition');assert(stop);assert(pending);assert(pending.resources.nativeBarrierAddition.removal);assert.equal(pending.committed,false);
  const held=f.snapshot();assert.equal(held.workers[0].nativeRouteAdmission,'native-farm-arrival-held');assert(held.structures.some(s=>s.id===gate.id));assert.deepEqual(held.ledger,before.ledger);assert.equal(stop.resources.nativeStop.routes[0].bodyId,first.bodyId);
  if(mode==='commit'||mode==='blessed'){
   const result=await pump(f,f.structureCommand(command));assert.equal(result.value,true,result.rejection);assert.equal(result.events.filter(e=>e.type==='WallRemoved').length,1);assert.equal(result.events.filter(e=>e.type==='BlessingRemoved').length,mode==='blessed'?1:0);
   const after=JSON.parse(result.snapshot);assert(!after.structures.some(s=>s.id===gate.id));assert.deepEqual(after.ledger.entries[command.id],rational(10));if(mode==='blessed')assert.equal(after.awakenings.destroyed,before.awakenings.destroyed+1);
   assert.equal(f.command(command).value,false);assert.deepEqual(f.snapshot().ledger,after.ledger);
  }else if(mode==='stale'){f.command({kind:'pause',reason:'removal-stale'});const result=await pump(f,f.structureCommand(command));assert.equal(result.value,false);assert.equal(result.events.some(e=>e.type==='WallRemoved'),false);}
  await pump(f,f.authority.finishNativeStructureCommand(command));if(mode==='stale')f.command({kind:'resume',reason:'removal-stale'});
  if(mode==='cancel'||mode==='stale'){assert(pending.aborted);const after=f.snapshot();assert(after.structures.some(s=>s.id===gate.id));assert.deepEqual(after.ledger,before.ledger);}
  f.advance(.05);await untilProduction(f,()=>f.records.filter(r=>r.kind==='farm-arrival'&&r.committed).length===2);
  const successor=f.records.filter(r=>r.kind==='farm-arrival'&&r.committed)[1].resources;assert.equal(successor.nativeFarmArrival.bodyId,first.bodyId);assert.equal(successor.nativeFarmArrival.actorId,first.actorId);
  if(mode==='commit'||mode==='blessed')assert.equal(successor.gates.length,0,'successor must not reacquire the removed motor');
  else assert(successor.gates.some(owner=>owner.gateId===Number(gate.id.slice(10))),'successor must reacquire the retained motor');
  const position=f.snapshot().workers[0];
  let moved=position;
  // The retained gate can require an initial hold while the leaf moves.
  for(let i=0;i<30&&moved.x===position.x&&moved.z===position.z;i++){
   f.advance(.1);
   await f.present();
   moved=f.snapshot().workers[0];
  }
  assert.notDeepEqual([moved.x,moved.z],[position.x,position.z]);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});
for(const options of [{solid:true,legacy:true},{legacy:true}])test(`ordinary nonregistered removal preserves legacy semantics ${JSON.stringify(options)}`,async()=>{
 const {f,gate,command}=await ordinary(options);try{
  const n=f.records.length;await pump(f,f.authority.prepareNativeStructureCommand(command));const result=await pump(f,f.structureCommand(command));assert.equal(result.value,true,result.rejection);await pump(f,f.authority.finishNativeStructureCommand(command));const after=JSON.parse(result.snapshot);assert(!after.structures.some(s=>s.id===gate.id));assert.deepEqual(after.ledger.entries[command.id],rational(10));assert.equal(f.command(command).value,false);assert.equal(f.records.length,n);assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

test('removing a solid wall away from Farm retains its acquired route',async()=>{
 const {f,gate,command}=await ordinary({solid:true});
 try{
  const farm=f.records.find(row=>row.kind==='farm-arrival'&&row.committed),before=f.snapshot();
  await pump(f,f.authority.prepareNativeStructureCommand(command));
  const result=await pump(f,f.structureCommand(command));
  assert.equal(result.value,true,result.rejection);
  const after=JSON.parse(result.snapshot),binding=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
  assert.equal(binding.reference.removal.entityId,gate.id);
  assert.deepEqual(after.workers,before.workers);
  assert(!after.structures.some(row=>row.id===gate.id));
  assert.deepEqual(after.ledger.entries[command.id],rational(10));
  await pump(f,f.authority.finishNativeStructureCommand(command));
  assert.deepEqual(f.records.filter(row=>row.kind==='farm-arrival'&&row.committed),[farm]);
  assert(!f.records.some(row=>row.kind==='farm-arrival-stop'));
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

const desertSolidWallSave=()=>gunzipSync(readFileSync(new URL('./fixtures/desierto983-native-idle-solid-wall.json.gz',import.meta.url))).toString();
const wallRuinChunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];

function ripeWallRuinCrop(game){
 const crop=game.plants.find(row=>row.id==='plant-900098');
 crop.growth=999999;for(const slot of crop.water)slot.status='manual';
 return crop;
}

function blockRestoredLocalStroll(game,wall){
 // Cold-load a local stroll whose destination is occupied by a second wall.
 // The stroll's anchor and the wall about to collapse remain distinct.
 delete game.workerNativeAuthorityCheckpoint;
 const worker=game.workers[0],x=-18.7,z=2.2,destination={id:'idle-'+worker.id,x,z};
 game.structures.push({...wall,id:'structure-'+game.nextId++,x,z,yaw:0});
 worker.idleState={...worker.idleState,mode:'walk',remaining:0,elapsed:0,destination};
 Object.assign(worker,{destinationId:destination.id,nativeRouteAdmission:'native-idle-stroll'});
}

function assertFailedWalkOrigin(reference){
 const source=reference.sourceBody;
 assert.equal(source.kind,'native-idle-stroll-failed-source');
 assert.equal(source.sourceRequest.requestSequence,source.sourceSequence);
 assert.equal(source.sourceRequest.bodyId,reference.bodyId);
 assert.deepEqual(source.sourceRequest.destination,{x:-18.7,z:2.2});
}

test('a solid Zarzas collapse retains the acquired Task14 at its exact Draw boundary',{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave());
 const wall=game.structures.find(s=>s.id==='structure-749'),crop=ripeWallRuinCrop(game);
 hitStructure(wall,90,game.elapsed,game);
 const save=serialize(game);
 let ready,releaseReady;
 const hold=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),chunkKeys:wallRuinChunkKeys,observeWorldMotion:true,onReady(record){
  if(record.resources.nativeBarrierAddition?.collapse){ready=record;return hold;}
 }});
 const checkpoint=()=>f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='idle-cycle'&&r.committed));
  assert(checkpoint().nativeAuthorityCheckpoint.wallOwners.some(owner=>owner.entityId===wall.id));
  assert.equal(f.command({kind:'harvest',id:'harvest-through-solid-ruin',targetId:crop.id}).value,true);
  for(let i=0;i<30;i++){
   const before=f.snapshot(),pending=f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   let completed=false;
   Promise.resolve(pending).then(()=>{completed=true;},()=>{completed=true;});
   for(let tries=0;tries<2000&&!completed&&!ready;tries++)await f.present();
   if(!ready){
    const result=await pending;
    assert(!result.events.some(event=>event.type==='StructureRuined'),'Task14 ruin bypassed native preparation');
    await f.present();continue;
   }
   assert.equal(completed,false);
   assert.equal(before.workers[0].nativeRouteAdmission,'native-task');
   const start=f.records.find(row=>row.kind==='task-start'&&row.committed);
   const prepared=ready.resources.nativeBarrierAddition;
   const priorFrame=f.host.inspect().nativeRouteFrame;
   assert(start&&priorFrame);
   assert.equal(prepared.collapse.previous.ticket,priorFrame.worldBoundary.ticket);
   await f.present();
   assert.equal(completed,false);
   assert.equal(f.host.inspect().nativeRouteFrame.sequence,priorFrame.sequence);
   releaseReady();
   const result=await pump(f,pending);
   await pump(f,ready.packet.presented);
   const [event,...duplicates]=result.events.filter(event=>event.type==='StructureRuined');
   assert.equal(duplicates.length,0);
   assert.equal(event.targetId,wall.id);
   assert.equal(event.simulationTime,prepared.collapse.end);
   const [committed]=result.nativeWorldResources,binding=committed.nativeBarrierAdditionBinding;
   assert.deepEqual(binding.preparedReference,prepared);
   const frame=f.host.inspect().nativeRouteFrame;
   assert.equal(frame.sequence,ready.packet.sequence);
   assert.deepEqual(frame.worldBoundary,binding.reference.worldBoundary);
   assert.equal(frame.presentationElapsed,floorFloat32(event.simulationTime));
   const drawn=frame.bindings.find(row=>row.nativeStart);
   assert.equal(drawn?.nativeStart.bodyId,start.resources.bodyId);
   assert.deepEqual(drawn.nativeStart.expectedRouteHandle,start.resources.expectedRouteHandle);
   assert.equal(drawn.relativeTime,floorFloat32(event.simulationTime-drawn.executionEpoch));
   const after=await checkpoint(),state=JSON.parse(after.snapshot);
   assert.equal(state.structures.find(item=>item.id===wall.id).status,'ruined');
   assert(!after.nativeAuthorityCheckpoint.wallOwners.some(owner=>owner.entityId===wall.id));
   assert.equal(state.workers[0].nativeRouteAdmission,'native-task');
   assert.equal(state.workers[0].taskId,before.workers[0].taskId);
   assert.notDeepEqual([state.workers[0].x,state.workers[0].z],[before.workers[0].x,before.workers[0].z]);
   assert.deepEqual(state.ledger,before.ledger);
   assert.equal(f.records.filter(row=>row.kind==='task-start').length,1);
   const next=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   assert.equal(next.stepsExecuted,1);
   assert(!next.events.some(event=>event.type==='StructureRuined'));
   assert.notDeepEqual(JSON.parse(next.snapshot).workers.map(row=>[row.x,row.z]),state.workers.map(row=>[row.x,row.z]));
   assert.deepEqual(f.faults,[]);
   return;
  }
  assert.fail('Task14 never reached the Zarzas ruin');
 }finally{releaseReady();await f.close();}
});

async function wallShieldExpiryState(delay,wallDelay=delay,sheltered=false){
 const saved=desertSolidWallSave(),start=deserialize(saved);
 if(sheltered)start.time=249;
 const original=await nativeProductionAuthority(start,savedNativeAuthorityOptions(saved));
 const targetId='structure-749';
 let state,shield,polygonId;
 try{
  await untilProduction(original,()=>original.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  if(delay!==null){
   const command={kind:'castShield',id:'wall-and-shield',x:84,z:21};
   await pump(original,original.authority.prepareNativeStructureCommand(command));
   assert.equal((await pump(original,original.structureCommand(command))).value,true);
   await original.authority.finishNativeStructureCommand(command);
  }
  if(sheltered){
   for(let i=0;i<80;i++){
    const advanced=await pump(original,Promise.resolve(original.command({kind:'advance',seconds:.2,nightFastForward:false})));
    if(JSON.parse(advanced.snapshot).workers[0].status==='home')break;
   }
   assert(original.records.some(row=>row.kind==='home-arrival'&&row.committed));
  }
  const snapshot=await original.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
  state=deserialize(snapshot.snapshot);
  state.workerNativeAuthorityCheckpoint=snapshot.nativeAuthorityCheckpoint;
  state.workerRaidWaitBindings=snapshot.raidWaitBindings??[];
  if(wallDelay!==null){
   const wall=state.structures.find(row=>row.id===targetId);
   hitStructure(wall,90,state.elapsed,state);wall.collapseRemaining=wallDelay;
  }
  if(delay!==null){
   shield=state.spells.find(row=>row.kind==='shield');shield.remaining=delay;
   polygonId=snapshot.nativeAuthorityCheckpoint.shieldOwners.find(row=>row.spellId===shield.id).polygonId;
  }
 }finally{await original.close();}
 return {state,shield,polygonId};
}

test('a solid Zarzas collapse and a concurrent Shield expiry acquire both owners in one frame',{timeout:30000},async()=>{
 const targetId='structure-749';
 const {state,shield,polygonId}=await wallShieldExpiryState(.75);
 const save=serialize(state);
 let ready,releaseReady;
 const withheld=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),onReady(record){
  if(record.resources.nativeBarrierAddition?.shieldExpiry){ready=record;return withheld;}
 }});
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  let step;
  for(let i=0;i<20&&!ready;i++){
   let completed=false;
   step=Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false,captureClockSegments:true}));
   step.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||!!ready,{publish:false});
   if(!ready)await step;
  }
  assert(ready);
  const template=ready.resources.nativeBarrierAddition;
  const {at,end,previous}=template.collapse;
  assert.equal(ready.committed,false);
  assert.deepEqual(template.removals.map(owner=>owner.entityId),[targetId]);
  assert.deepEqual(template.shieldExpiry,{spell:{...shield,remaining:0},polygonId});
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,previous);
  releaseReady();
  const advanced=await step;
  const [resource,...other]=advanced.nativeWorldResources,binding=resource.nativeBarrierAdditionBinding;
  assert.deepEqual(other,[]);
  assert.equal(resource.kind,2);
  assert.equal(binding.reference.worldBoundary.effectiveTime,end);
  assert(end>at);
  assert.deepEqual(advanced.events.filter(event=>event.type==='StructureRuined').map(row=>[row.targetId,row.simulationTime]),[[targetId,end]]);
  assert.throws(()=>copyNativeBarrierAdditionAttestation({...binding,reference:{...binding.reference,
   shieldExpiry:{...binding.reference.shieldExpiry,polygonId:polygonId+1}}}),/differs from its preparation/);
  await pump(f,ready.packet.presented);
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,resource.worldBoundary);
  const checkpoint=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
  assert(!checkpoint.nativeAuthorityCheckpoint.wallOwners.some(row=>row.entityId===targetId));
  assert(!checkpoint.nativeAuthorityCheckpoint.spatialState.polygons.some(row=>row.id===polygonId));
  assert(!JSON.parse(checkpoint.snapshot).spells.some(row=>row.id===shield.id));
  assert.deepEqual(f.faults,[]);
 }finally{releaseReady();await f.close();}
});

const worldExpiryOrders={
 walls:{walls:[.7,.71],ruins:[.7,.72],kinds:[2,2]},
 joint:{shield:.705,walls:[.705,.718],ruins:[.705,.72],kinds:[2,2],tail:0},
 'shield-first':{shield:.705,walls:[.718,.738],ruins:[.72,.74],kinds:[4,2,2],tail:0},
 'wall-first':{shield:.725,walls:[.7],ruins:[.7],kinds:[2,4]},
 'shield-alone':{shield:.725,walls:[],ruins:[],kinds:[4]},
 'workday-home':{shield:.725,walls:[],ruins:[],kinds:[4],workdayHome:true},
 'workday-sheltered-shield':{shield:.725,walls:[],ruins:[],kinds:[4],sheltered:true},
 'workday-sheltered-wall-shield':{shield:.725,walls:[.725],ruins:[.725],kinds:[2],sheltered:true}
};
for(const [scenario,order] of Object.entries(worldExpiryOrders))test(`the Hosted clock publishes each world mutation in a single advance (${scenario})`,{timeout:30000},async()=>{
 const fixture=order.shield?await wallShieldExpiryState(order.shield,order.walls[0]??null,order.sheltered):null;
 const state=fixture?.state??deserialize(desertSolidWallSave());
 if(order.workdayHome||order.sheltered)state.time=250-order.shield;
 if(order.sheltered)assert.equal(state.workers[0].status,'home');
 const ids=['structure-749','structure-774'].slice(0,order.walls.length);
 for(const [index,id] of ids.entries()){
  if(fixture&&index===0)continue;
  const wall=state.structures.find(row=>row.id===id);
  hitStructure(wall,90,state.elapsed,state);
  wall.collapseRemaining=order.walls[index];
 }
 const save=serialize(state);
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),chunkKeys:wallRuinChunkKeys});
 const publications=[],cuts=[];
 let time=0,wake,sequence=0,elapsed=0;
 const runtime=createWorkerGameRuntime({
  client:{ready:Promise.resolve(),dispose(){},submit(command){
   return {accepted:true,result:Promise.resolve(f.command(command)).then(result=>{
    if(result.centerMotionPublication)cuts.push({...result.centerMotionPublication,requested:command.seconds});
    return result;
   })};
  }},
  world:{createConfirmedReceiver:()=>({
   accept(message){sequence=message.sequence;elapsed=message.elapsed;publications.push(message);return {accepted:true};},
   status(){return {sequence,lastElapsed:elapsed};}
  })},
  session:'ordered-wall-substeps',stepSeconds:.2,nightFastForward:false,
  now:()=>time,schedule:fn=>{wake=fn;return 1;},cancel(){}
 });
 try{
  if(!order.sheltered)await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  await runtime.start();
  const start=runtime.status().confirmedElapsed;
  for(let i=1;i<=5;i++){
   time=i*200;wake();
   await untilProduction(f,()=>runtime.status().fault||!runtime.status().busy&&!runtime.status().pendingSteps,{publish:false});
   assert.equal(runtime.status().fault,null);
  }
  const ruins=publications.filter(pub=>pub.events.some(event=>event.type==='StructureRuined'));
  assert.deepEqual(ruins.map(pub=>pub.nativeWorldResources.length),ids.map(()=>1));
  assert.deepEqual(ruins.flatMap(pub=>pub.events.filter(row=>row.type==='StructureRuined').map(row=>row.targetId)),ids);
  const resources=publications.flatMap(pub=>pub.nativeWorldResources??[]);
  assert.deepEqual(resources.map(resource=>resource.kind),order.kinds);
  assert.deepEqual(cuts.map(row=>row.kind),order.kinds);
  for(const [i,cut] of cuts.entries()){
   assert.deepEqual(cut.worldBoundary,resources[i].worldBoundary);
   if(i)assert(cut.worldBoundary.ticket>cuts[i-1].worldBoundary.ticket&&cut.requested<cuts[0].requested);
  }
  if(order.tail!==undefined){
   const cut=cuts[order.tail];
   assert(Math.abs(cut.substepTailSeconds-.015)<1e-8);
   assert(Math.abs(cuts[order.tail+1].requested-cut.substepTailSeconds)<1e-8);
  }
  for(const [i,pub] of ruins.entries())assert(Math.abs(pub.elapsed-start-order.ruins[i])<1e-8);
  const expiry=resources.find(resource=>resource.kind===4);
  if(order.sheltered){
   const [resource]=resources,binding=resource.nativeBarrierAdditionBinding;
   const retiredShield=resource.nativeShield??binding.reference.shieldExpiry;
   assert.deepEqual(retiredShield,{spell:{...fixture.shield,remaining:0},polygonId:fixture.polygonId});
   if(binding)assert.equal(binding.preparedReference.collapse.previous,null);
   assert(Math.abs(resource.worldBoundary.effectiveTime-start-order.shield)<1e-8);
   const record=f.records.find(row=>row.committed&&
     (binding?row.resources.nativeBarrierAddition?.shieldExpiry:row.kind==='shield'&&row.resources.kind===4));
   assert(record);
   const draw=await pump(f,record.packet.presented);
   const sample=f.host.inspect().samples.find(row=>row.sequence===draw.sequence&&!row.replay);
   assert.deepEqual(sample.nativeWorldBoundary,resource.worldBoundary);
   assert(!f.records.some(row=>row.kind==='home-route'));
   const checkpoint=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
   const savedState=JSON.parse(checkpoint.snapshot);
   assert.equal(savedState.workers[0].status,'home');
   assert(!savedState.spells.some(row=>row.id===fixture.shield.id));
   assert(!checkpoint.nativeAuthorityCheckpoint.shieldOwners.some(row=>row.polygonId===fixture.polygonId));
   for(const id of ids)assert(!checkpoint.nativeAuthorityCheckpoint.wallOwners.some(row=>row.entityId===id));
  }
  if(expiry){
   assert(Math.abs(expiry.worldBoundary.effectiveTime-start-order.shield)<1e-8);
   assert.deepEqual(expiry.nativeShield,{spell:{...fixture.shield,remaining:0},polygonId:fixture.polygonId});
  }
  assert(Math.abs(runtime.status().confirmedElapsed-start-1)<1e-8);
  if(order.workdayHome){
   const shield=f.records.find(row=>row.kind==='shield'&&row.resources.kind===4&&row.committed);
   assert(shield);
   const workdayDraw=await pump(f,shield.packet.presented);
   const first=f.host.inspect().samples.find(row=>row.sequence===workdayDraw.sequence&&!row.replay);
   assert.equal(first.clockElapsed,expiry.worldBoundary.effectiveTime);
   assert.deepEqual(first.nativeWorldBoundary,expiry.worldBoundary);
   for(let i=6;i<=90&&!f.records.some(row=>row.kind==='home-arrival'&&row.committed);i++){
    time=i*200;wake();
    await untilProduction(f,()=>runtime.status().fault||!runtime.status().busy&&!runtime.status().pendingSteps,{publish:false});
    assert.equal(runtime.status().fault,null);
   }
   const home=f.records.filter(row=>row.kind==='home-route'&&row.committed);
   const arrived=f.records.filter(row=>row.kind==='home-arrival'&&row.committed);
   assert.equal(home.length,1);
   assert.equal(arrived.length,1);
   const source=home[0].resources.sourceRequest;
   const idle=f.records.find(row=>row.kind==='idle-cycle'&&row.committed).resources.nativeIdleCycle;
   assert.equal(source.actorId,idle.actorId);
   assert.equal(source.bodyId,idle.bodyId);
   assert.equal(arrived[0].resources.nativeHomeArrival.bodyId,source.bodyId);
   assert.equal(source.requestedAt,expiry.worldBoundary.effectiveTime);
   assert(f.records.indexOf(shield)<f.records.indexOf(home[0]));
   await pump(f,arrived[0].packet.presented);
   const snapshot=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
   assert.deepEqual(snapshot.nativeAuthorityCheckpoint.shieldOwners,[]);
   assert.equal(JSON.parse(snapshot.snapshot).workers[0].status,'home');
  }
  assert.deepEqual(f.faults,[]);
 }finally{runtime.dispose();await f.close();}
});

const shelteredExpiryCases=[
 {label:'wall and Shield',time:250-.725,wall:true,delay:.725},
 {label:'wall and Shield at ×5',time:310,wall:true,delay:.775,fast:true},
 {label:'wall and Shield at dawn at ×5',time:600-.775,wall:true,delay:.775,fast:true,dawn:true},
 {label:'wall alone at dawn at ×5',time:600-.775,wall:true,delay:.775,fast:true,dawn:true,noShield:true},
 {label:'Shield alone at dawn at ×5',time:600-.775,delay:.775,fast:true,dawn:true},
 {label:'wall alone at dawn at ×1',time:600-.725,wall:true,delay:.725,dawn:true,noShield:true},
 {label:'Shield alone at dawn at ×1',time:600-.725,delay:.725,dawn:true},
 {label:'wall and Shield after Multiplicar at ×5',time:310,wall:true,delay:.775,fast:true,earlierSpell:true},
 {label:'two walls and Shield at ×5',time:310,wall:true,secondWall:true,delay:.775,fast:true},
 {label:'wall after Shield at ×5',time:310,wall:true,delay:.775,fast:true,shieldFirst:true},
 {label:'two walls after Shield at ×5',time:310,wall:true,secondWall:true,delay:.775,fast:true,shieldFirst:true},
 {label:'wall without Shield at ×5',time:310,wall:true,delay:.775,fast:true,noShield:true},
 {label:'Shield at workday end',time:250-.725,delay:.725},
 {label:'Shield in the evening with crop maturity',time:275,delay:.725,maturity:true},
 {label:'Shield within the tolerance of another spell',time:275,delay:.725,maturity:true,adjacent:true},
 {label:'Shield at ×5',time:310,delay:.775,fast:true}
];
for(const {label,time,wall,secondWall=false,delay,maturity=false,adjacent=false,fast=false,shieldFirst=false,noShield=false,earlierSpell=false,dawn=false} of shelteredExpiryCases)for(const phase of ['READY','GO'])
test(`terminal Draw loss during cold sheltered ${label} expiry at ${phase}`,{timeout:30000},async()=>{
 const continueShift=dawn&&wall&&noShield&&fast;
 const shieldDelay=noShield?null:shieldFirst ? .7 : delay;
 const {state}=await wallShieldExpiryState(shieldDelay,wall?delay:null,true);
 state.time=time;
 const expectedWalls=wall?['structure-749']:[];
 if(secondWall){
   const peer=state.structures.find(row=>row.id==='structure-774');
   hitStructure(peer,90,state.elapsed,state);
   peer.collapseRemaining=delay;
   expectedWalls.push(peer.id);
 }
 const crop=state.plants[0];
 if(maturity){
   crop.growth=cropSpec(crop.species).growth_seconds-delay+.002;
   crop.water.forEach(w=>{w.status='manual';w.wait=0;});
 }
 if(maturity||earlierSpell){
   state.spells.push({id:'spell-'+state.nextId++,kind:'multiply',targetPlantId:crop.id,exposureApplied:true,
     x:crop.x,z:crop.z,radius:1,remaining:delay-(adjacent?5e-10:.003)});
 }
 const save=serialize(state),holdId=52,ports=new MessageChannel();
 let ready,releaseReady,replacement,attached=false;
 const withheld=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),chunkKeys:wallRuinChunkKeys,
   onReady(record){if(!ready&&(wall?record.resources.nativeBarrierAddition?.collapse:record.resources.preparedWorkdayShield?.version===2)){ready=record;return withheld;}}
 });
 try{
  let command;
  const priorEvents=[],priorWorld=[];
  for(let i=0;i<20&&!ready;i++){
   let completed=false;
   command=Promise.resolve(f.command({kind:'advance',seconds:.05,nightFastForward:fast}));
   command.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||ready,{publish:false});
   if(!ready){
    const result=await command;
    priorEvents.push(...result.events);
    for(const resource of result.nativeWorldResources??[]){
     priorWorld.push(resource);
     if(resource.kind===4)await pump(f,f.records.findLast(record=>record.kind==='shield').packet.presented);
    }
   }
  }
  assert(ready);
  const prepared=wall?ready.resources.nativeBarrierAddition:ready.resources.preparedWorkdayShield;
  const preparedBoundary=ready.resources.worldBoundary;
  const cut=wall?prepared.collapse:prepared;
  assert.equal(cut.rate??1,fast?5:1);
  if(earlierSpell)assert(Math.abs(cut.end-preparedBoundary.effectiveTime-.003)<1e-8);
  else if(fast)assert(cut.end-preparedBoundary.effectiveTime>.02);
  assert.deepEqual(priorWorld.map(row=>row.kind),shieldFirst?[4]:[]);
  assert.deepEqual(cut.previous,shieldFirst?priorWorld[0].worldBoundary:null);
  let committed;
  if(phase==='GO'){
   releaseReady();
   committed=await command;
   assert.equal(committed.nativeWorldResources.length,1);
   assert.equal(f.host.inspect().samples.some(row=>row.nativeWorldBoundary?.ticket===preparedBoundary.ticket),false);
  }
  f.gpu.device.destroy();f.retireResourceEndpoint();
  const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  const retired=f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  releaseReady();
  const result=await command;
  if(phase==='READY'){
   assert.deepEqual(result.nativeWorldResources??[],[]);
   assert.deepEqual(result.pendingRuinRecoveryCut.worldBoundary,cut.previous);
   if(earlierSpell)assert(Math.abs(result.pendingRuinRecoveryCut.substepRemainingSeconds-.0156)<1e-8);
   assert(!result.events.some(row=>row.type==='CropMatured'));
   assert(!ready.committed);
  }
  const ack=await retired;
  assert(ack.terminal&&ack.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert.deepEqual(route,{version:2,pendingWorkers:true,members:[]});
  replacement=await drawFixture({capabilities:{nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1,
    ...(continueShift?{nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
      nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1}:{})}}, {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
  const attachedRoute=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route)
    .catch(error=>{throw new Error(replacement.host.inspect().errors.join(' / ')||error.message,{cause:error});});
  const proof=attachedRoute.recoveredWorkerRoute,at=result.elapsed;
  const previous=phase==='READY'?cut.previous:committed.nativeWorldResources[0].worldBoundary;
  assert.deepEqual(proof.worldBoundary,previous);
  if(wall)assert.deepEqual(proof.pendingWorkers.wall,phase==='READY'?prepared:committed.nativeWorldResources[0].nativeBarrierAdditionBinding.reference);
  else assert.deepEqual(proof.pendingWorkers.shield,{prepared,acquired:previous});
  const frame=(pending=proof.pendingWorkers)=>replacement.frame(0,{nativeWorldBoundary:previous,recoveredPendingWorkers:pending,
    clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},[]);
  const expectedDawn={day:state.day+1,completedNights:state.completedNights+1,result:null};
  assert.deepEqual(proof.pendingWorkers.dawn,dawn&&phase==='GO'?expectedDawn:undefined);
  const [oldWorker]=proof.pendingWorkers.workers;
  const wrongEvidence=oldWorker?{workers:[{...oldWorker,actorId:oldWorker.actorId+1}]}:
    {dawn:{...expectedDawn,day:expectedDawn.day+1}};
  const bad=assert.rejects(frame({...proof.pendingWorkers,...wrongEvidence}),/Replacement requires/);
  await flush();await replacement.host.idle();await bad;
  const first=frame();first.catch(()=>{});
  await flush();await replacement.host.idle();
  await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
  if(!wall&&phase==='GO')assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/held sheltered Shield world/);
  replacement.host.present();await first;
  const submitted=await f.authority.checkHeldDraw(holdId,hold,route);
  assert.deepEqual(submitted.worldBoundary,previous);assert.equal(submitted.elapsed,at);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  const published=phase==='READY'?await f.command({kind:'advance',
    seconds:result.pendingRuinRecoveryCut.substepRemainingSeconds??result.pendingRuinRecoveryCut.remainingSeconds,nightFastForward:fast}):committed;
  const [resource]=published.nativeWorldResources,binding=resource.nativeBarrierAdditionBinding;
  assert.equal(resource.worldBoundary.ticket,preparedBoundary.ticket+(phase==='READY'?1:0));
  assert.equal(resource.worldBoundary.effectiveTime,cut.end);
  const expectedSpan=noShield&&!dawn ? .85 : shieldFirst ? .8 : delay;
  assert(Math.abs(resource.worldBoundary.effectiveTime-state.elapsed-expectedSpan)<1e-8);
  if(wall){
   assert.deepEqual((prepared.removals??[prepared.removal]).map(row=>row.entityId),expectedWalls);
   assert.deepEqual(binding.reference.shieldExpiry,prepared.shieldExpiry);
  }
  else assert.deepEqual(resource.nativeShield,{...prepared.shield,spell:{...prepared.shield.spell,remaining:0}});
  assert.deepEqual(published.events.filter(row=>row.type==='StructureRuined').map(row=>row.targetId),expectedWalls);
  if(maturity||earlierSpell){
   const ended=[...priorEvents,...(phase==='READY'?result.events:[]),...published.events].filter(row=>row.type==='AgriculturalSpellEnded');
   assert.equal(ended.length,1);
   assert.equal(ended[0].simulationTime,adjacent?prepared.end:preparedBoundary.effectiveTime);
  }
  if(earlierSpell)assert(Math.abs(published.centerMotionPublication.substepTailSeconds-.015)<1e-8);
  if(maturity){
   for(const kind of ['CropMatured','HarvestRequested'])
    assert.deepEqual(published.events.filter(row=>row.type===kind).map(row=>row.targetId),[crop.id]);
   assert.deepEqual(JSON.parse(published.snapshot).tasks.filter(row=>row.targetId===crop.id).map(row=>[row.kind,row.workerId]),[['harvest',null]]);
  }
  if(phase==='READY'){
   const packet=f.records.findLast(record=>record.kind===(wall?'barrier-addition':'shield')).packet;
   await pump(f,packet.presented);
  }
  const checkpoint=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
  const snapshot=JSON.parse(checkpoint.snapshot);
  if(dawn){
   assert.deepEqual(snapshot.workers,[]);
   assert.equal(snapshot.elapsed,cut.end);
   assert.equal(snapshot.time,0);
   assert.equal(snapshot.day,expectedDawn.day);
   assert.equal(snapshot.completedNights,expectedDawn.completedNights);
   assert(snapshot.pauses.includes('hiring'));
   assert.deepEqual(published.events.filter(row=>['StructureRuined','Dawn'].includes(row.type))
     .map(row=>[row.type,row.simulationTime]),[...(wall?[['StructureRuined',cut.end]]:[]),['Dawn',cut.end]]);
   assert.deepEqual(checkpoint.nativeAuthorityCheckpoint.wallOwners.map(row=>row.entityId)
     .filter(id=>id==='structure-749'||id==='structure-774').sort(),wall?['structure-774']:['structure-749','structure-774']);
   if(phase==='GO'&&wall&&!noShield){
    const first=await f.command({kind:'cinematicStart',act:1});
    const retry=await f.command({kind:'cinematicStart',act:1});
    assert.equal(first.value,true);
    assert.equal(retry.value,true);
    assert.deepEqual(JSON.parse(retry.snapshot).pauses,['hiring','campaign-cinematic']);
    const ended=await f.command({kind:'cinematicFinish',act:1});
    assert.equal(ended.value,true);
    assert.deepEqual(JSON.parse(ended.snapshot).pauses,['hiring']);
   }
  }else assert.equal(snapshot.workers[0].status,'home');
  assert.equal(checkpoint.nativeAuthorityCheckpoint.shieldOwners.length,0);
  assert(!checkpoint.nativeAuthorityCheckpoint.wallOwners.some(row=>expectedWalls.includes(row.entityId)));
  if(continueShift){
   const hire=await f.command({kind:'hire',id:'next-day-after-wall-recovery',selection:{olderFemale:1}});
   assert.equal(hire.rejection,undefined);
   assert.deepEqual(hire.events.filter(event=>event.type==='HiringConfirmed')
     .map(event=>[event.count,event.cost,event.simulationTime]),[[1,30,cut.end]]);
   const [worker]=JSON.parse(hire.snapshot).workers;
   assert.equal(worker.contractDay,snapshot.day);
   assert(!state.workers.some(row=>row.id===worker.id));
   const watered=[];
   let route,action;
   for(let i=0;i<260&&!watered.length;i++){
    const progress=await pump(f,Promise.resolve(f.command({kind:'advance',seconds:.2,nightFastForward:false})));
    assert(!progress.events.some(event=>['StructureRuined','Dawn','HiringConfirmed'].includes(event.type)));
    watered.push(...progress.events.filter(event=>event.type==='WaterSatisfied'));
    const frame=replacement.host.inspect().nativeRouteFrame;
    const startDrawn=frame?.bindings.find(row=>row.nativeStart)?.nativeStart;
    const actionDrawn=frame?.bindings.find(row=>row.nativeAction)?.nativeAction;
    if(startDrawn||actionDrawn)assert(nativeWorldBoundaryCovers(frame.worldBoundary,resource.worldBoundary));
    route??=startDrawn;
    action??=actionDrawn;
   }
   assert.deepEqual(watered.map(event=>[event.workerId,event.targetId]),[[worker.id,crop.id]]);
   assert(route&&action);
   assert.equal('worker-'+route.actorId,worker.id);
   assert.equal(action.request.nativeRoute.actorId,route.actorId);
   assert.equal(action.request.bodyId,route.bodyId);
   assert.equal(action.request.taskId,route.taskId);
   assert.equal('plant-'+action.request.targetId,crop.id);
   assert.equal(action.request.actionKind,'water');
  }
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();ports.port1.close();ports.port2.close();await f.close();
  if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
 }
});

test('terminal Draw loss with workday Shield READY retained publishes the uncommitted Idle cut',{timeout:30000},async()=>{
     const {state,polygonId}=await wallShieldExpiryState(.725,null);
     state.time=250-.725;
     const save=serialize(state),holdId=49,ports=new MessageChannel();
     let ready,releaseReady,replacement,attached=false;
     const withheld=new Promise(resolve=>{releaseReady=resolve;});
     const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),chunkKeys:wallRuinChunkKeys,
      onReady(record){if(!ready&&record.kind==='shield'&&record.resources.kind===4){ready=record;return withheld;}}
     });
     try{
      await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-cycle'&&row.committed));
      let command;
      for(let i=0;i<20&&!ready;i++){
       let completed=false;
       command=Promise.resolve(f.command({kind:'advance',seconds:.05,nightFastForward:false}));
       command.then(()=>{completed=true;},()=>{completed=true;});
       await untilProduction(f,()=>completed||!!ready,{publish:false});
       if(!ready)await command;
      }
      assert(ready);const {preparedWorkdayShield:source}=ready.resources;
      f.gpu.device.destroy();
      f.retireResourceEndpoint();
      const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
      const retired=f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
      releaseReady();
      const result=await command;
      assert.deepEqual(result.nativeWorldResources??[],[]);
      assert.equal(result.elapsed,source.boundary.effectiveTime);
      assert.equal(result.pendingRuinRecoveryCut.holdId,holdId);
      assert.deepEqual(result.pendingRuinRecoveryCut.worldBoundary,source.previous);
      const ack=await retired;assert(ack.terminal&&ack.callbacksSettled);
      assert(!ready.committed);
      assert(!f.records.some(row=>row.kind==='home-route'));
      const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
      assert.deepEqual(route.members,[{kind:21,actorId:source.home.actorId}]);
      replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
        {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
      const {recoveredWorkerRoute:recovered}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route)
        .catch(error=>{throw new Error(replacement.host.inspect().errors.join(' / ')||error.message,{cause:error});});
      const [{execution}]=recovered.members,ref=execution.binding.reference;
      assert.deepEqual(recovered.worldBoundary,source.previous);assert.equal(ref.bodyId,source.home.bodyId);
      const {client,host}=replacement,buffer=client.device.createBuffer({size:16,usage:72}),epoch=ref.worldBoundary.effectiveTime;
      client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
      client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,nativeIdleCycle:ref});
      client.registerClockBinding(buffer,{semantic:'idle-offset',byteOffset:4,epoch,period:ref.durations.rest,nativeIdleCycle:ref});
      const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
      const at=execution.executedThrough;
      const drawing=replacement.frame(0,{nativeWorldBoundary:recovered.worldBoundary,
         clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},[group]);
      drawing.catch(()=>{});
      await flush();await host.idle();
      await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
      host.present();await drawing;
      const submitted=await f.authority.checkHeldDraw(holdId,hold,route);
      assert.equal(submitted.elapsed,at);assert.deepEqual(host.inspect().nativeRouteFrame.worldBoundary,source.previous);
      await f.attachRecoveredResources(replacement);attached=true;
      assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
      const retried=await f.command({kind:'advance',seconds:result.pendingRuinRecoveryCut.remainingSeconds,nightFastForward:false});
      const [expiry]=retried.nativeWorldResources;
      assert.equal(expiry.kind,4);assert.equal(expiry.nativeShield.polygonId,polygonId);
      assert.equal(expiry.worldBoundary.effectiveTime,source.home.requestedAt);
      assert(expiry.worldBoundary.ticket>source.boundary.ticket);
      await untilProduction(f,()=>f.records.some(row=>row.kind==='home-route'&&row.committed),{publish:false});
      const homes=f.records.filter(row=>row.kind==='home-route'&&row.committed);
      assert.equal(homes.length,1);assert.deepEqual(homes[0].resources.sourceRequest,source.home);
      assert.deepEqual(f.faults,[]);
     }finally{releaseReady();ports.port1.close();ports.port2.close();await f.close();if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}}

   });
   test('terminal Draw loss after workday Shield GO retains the original pending Home request',{timeout:30000},async()=>{
 const {state,polygonId}=await wallShieldExpiryState(.725,null);
 state.time=250-.725;
 const save=serialize(state),ports=new MessageChannel(),holdId=40;
 let ready,releaseReady,replacement,homeBeforeLoss,attached=false;
 const withheld=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),chunkKeys:wallRuinChunkKeys,
  onPrepare(record,{signal}={}){
   if(record.kind!=='home-route'||replacement)return;
   homeBeforeLoss=record.resources.sourceRequest;
   return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  },
  onReady(record){if(record.kind==='shield'&&record.resources.kind===4){ready=record;return withheld;}}
 });
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  let command;
  for(let i=0;i<20&&!ready;i++){
   let completed=false;
   command=Promise.resolve(f.command({kind:'advance',seconds:.05,nightFastForward:false}));
   command.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||!!ready,{publish:false});
   if(!ready)await command;
  }
  assert(ready);
  releaseReady();
  const committed=await command;
  const [expiry]=committed.nativeWorldResources,boundary=expiry.worldBoundary,at=boundary.effectiveTime;
  assert.equal(expiry.kind,4);
  assert.equal(expiry.nativeShield.polygonId,polygonId);
  await untilProduction(f,()=>!!homeBeforeLoss,{publish:false});
  assert.equal(homeBeforeLoss.requestedAt,at);
  f.gpu.device.destroy();
  f.retireResourceEndpoint();
  const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  const settled=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  assert(settled.terminal&&settled.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert.deepEqual(route,{version:2,pendingWorkers:true,members:[]});
  replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route)
   .catch(error=>{throw new Error(replacement.host.inspect().errors.join('\n')||error.message,{cause:error});});
  const {pendingWorkers}=source;
  assert.deepEqual(pendingWorkers.home,homeBeforeLoss);
  assert.deepEqual(pendingWorkers.shield,expiry.nativeShield);
  assert.deepEqual(source.worldBoundary,boundary);
  assert.throws(()=>copyNativeRecoveryGroup({...source,pendingWorkers:{...pendingWorkers,home:{...homeBeforeLoss,bodyId:homeBeforeLoss.bodyId+1}}},boundary),
   /Invalid Home request after Shield recovery/);
  assert.throws(()=>copyNativeRecoveryGroup(source,{...boundary,ticket:boundary.ticket-1}),
   /Pending Home differs from the committed Shield expiry/);
  await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
  const submitted=replacement.frame(0,{nativeWorldBoundary:boundary,recoveredPendingWorkers:pendingWorkers,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},[]);
  submitted.catch(()=>{});
  await flush();await replacement.host.idle();replacement.host.present();await submitted;
  assert.deepEqual((await f.authority.checkHeldDraw(holdId,hold,route)).worldBoundary,boundary);
  await f.attachRecoveredResources(replacement);
  attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  await untilProduction(f,()=>f.records.some(row=>row.kind==='home-route'&&row.committed),{publish:false});
  const [home,...duplicates]=f.records.filter(row=>row.kind==='home-route'&&row.committed);
  assert.deepEqual(duplicates,[]);
  assert.deepEqual(home.resources.sourceRequest,homeBeforeLoss);
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();ports.port1.close();ports.port2.close();
  await f.close();
  if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
 }
});

for(const simultaneous of [false,true])test(`overlapping solid Zarzas collapses acquire ${simultaneous?'one ordered ticket in the same substep':'separate tickets in different substeps'}`,{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave());
 const ids=['structure-749','structure-774'];
 for(const [index,id] of ids.entries()){
  const wall=game.structures.find(row=>row.id===id);
  hitStructure(wall,90,game.elapsed,game);
  wall.collapseRemaining=index===0||simultaneous?.75:1.55;
 }
 const save=serialize(game);
 const f=await nativeProductionAuthority(deserialize(save),savedNativeAuthorityOptions(save));
 const cuts=[];
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  for(let i=0;i<40;i++){
   const advanced=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   const events=advanced.events.filter(row=>row.type==='StructureRuined');
   if(events.length){
    const [resource,...other]=advanced.nativeWorldResources;
    const {reference}=resource.nativeBarrierAdditionBinding;
    assert.deepEqual(other,[]);
    const owners=reference.removals??[reference.removal];
    assert.deepEqual(owners.map(row=>row.entityId),events.map(event=>event.targetId));
    assert(events.every(event=>event.simulationTime===reference.collapse.end));
    if(simultaneous){
     const binding=resource.nativeBarrierAdditionBinding;
     assert.throws(()=>copyNativeBarrierAdditionAttestation({...binding,nativeIds:[...binding.nativeIds].reverse()}),/proxy IDs/);
     assert.throws(()=>copyNativeBarrierAdditionAttestation({...binding,nativeIds:[...binding.nativeIds].reverse(),
      reference:{...reference,removals:[...owners].reverse()}}),/differs from its preparation/);
     assert.throws(()=>copyNativeBarrierAdditionAttestation({...binding,reference:{...reference,removals:[owners[0],owners[0]]}}),/Repeated/);
    }
    const ruin=f.records.findLast(row=>row.resources.nativeBarrierAddition?.collapse);
    await pump(f,ruin.packet.presented);
    assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,resource.worldBoundary);
    const checkpoint=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
    const saved=JSON.parse(checkpoint.snapshot);
    for(const event of events){
     assert.equal(saved.structures.find(row=>row.id===event.targetId).status,'ruined');
     assert(!checkpoint.nativeAuthorityCheckpoint.wallOwners.some(row=>row.entityId===event.targetId));
     cuts.push({id:event.targetId,at:event.simulationTime,ticket:resource.worldBoundary.ticket});
    }
    if(!simultaneous&&events[0].targetId===ids[0]){
     assert.equal(saved.structures.find(row=>row.id===ids[1]).status,'collapsing');
     assert(checkpoint.nativeAuthorityCheckpoint.wallOwners.some(row=>row.entityId===ids[1]));
    }
   }
   await f.present();
  }
  assert.deepEqual(cuts.map(row=>row.id),ids);
  if(simultaneous)assert.equal(cuts[1].ticket,cuts[0].ticket);
  else assert(cuts[1].ticket>cuts[0].ticket);
  assert(Math.abs(cuts[1].at-cuts[0].at-(simultaneous?0:.8))<1e-9);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

test('a solid Zarzas collapse presents the Home18 endpoint before Home19 retires it',{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave()),wall=game.structures.find(row=>row.id==='structure-749');
 game.time=249;hitStructure(wall,90,game.elapsed,game);wall.collapseRemaining=10.07;
 const save=serialize(game);
 let home,ruin,releaseArrival;
 const arrivalPermit=new Promise(resolve=>{releaseArrival=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),
  chunkKeys:wallRuinChunkKeys,observeWorldMotion:true,
  onPrepare(record){if(record.kind==='home-arrival')return arrivalPermit;},
  onCommit(record,receipt){
   if(record.kind==='home-route')home=receipt.nativeHomeRouteBinding;
   if(record.resources.nativeBarrierAddition?.collapse)ruin=receipt.nativeBarrierAdditionBinding;
  }});
 const events=[];
 let presented;
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  for(let i=0;i<230&&!f.records.some(row=>row.kind==='home-arrival'&&row.committed);i++){
   const result=await pump(f,Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false})));
   events.push(...result.events);
   if(ruin&&!presented){
    const world=ruin.reference.worldBoundary;
    await untilProduction(f,()=>f.host.inspect().nativeRouteFrame?.worldBoundary.ticket===world.ticket,{publish:false});
    presented=f.host.inspect().nativeRouteFrame;
    assert.deepEqual(presented.worldBoundary,world);
    assert(home.reference.endTime>ruin.reference.collapse.at&&home.reference.endTime<=world.effectiveTime);
    const row=presented.bindings.find(value=>value.nativeHome);
    assert(row);
    assert.equal(row.nativeHome.bodyId,home.reference.bodyId);
    assert.deepEqual(row.nativeHome.expectedRouteHandle,home.reference.expectedRouteHandle);
    releaseArrival();
   }
  }
  assert(ruin&&presented,'The same substep must produce the authenticated ruin before Home19');
  assert.deepEqual(events.filter(event=>event.type==='StructureRuined').map(event=>[event.targetId,event.simulationTime]),
   [[wall.id,ruin.reference.collapse.end]]);
  const [arrival,...duplicates]=f.records.filter(row=>row.kind==='home-arrival'&&row.committed);
  assert.equal(duplicates.length,0);
  assert.equal(arrival.resources.nativeHomeArrival.bodyId,home.reference.bodyId);
  assert.equal(f.snapshot().workers[0].status,'home');
  assert.deepEqual(f.faults,[]);
 }finally{releaseArrival();await f.close();}
});

for(const heldAt of ['prepare','READY'])test(`a solid Zarzas collapse keeps the pending Task14 when its ${heldAt} is held`,{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave()),wall=game.structures.find(s=>s.id==='structure-749'),crop=ripeWallRuinCrop(game);
 hitStructure(wall,90,game.elapsed,game);
 const save=serialize(game);
 let firstTask,aborted=false,ready,releaseReady,started;
 const hold=new Promise(resolve=>{releaseReady=resolve;});
 const holdTask=(record,{signal})=>{
  if(firstTask||record.kind!=='task-start')return;
  firstTask=record;
  return new Promise((_,reject)=>{
   const cancel=()=>{aborted=true;reject(new DOMException('Task preparation cancelled','AbortError'));};
   if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});
  });
 };
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),chunkKeys:wallRuinChunkKeys,
  observeWorldMotion:true,onPrepare(record,options){
   if(heldAt==='prepare')return holdTask(record,options);
   if(!firstTask&&record.kind==='task-start')record.retainPriorWorkerClock=true;
  },onReady(record,options){
   if(record.resources.nativeBarrierAddition?.collapse){ready=record;return hold;}
   if(heldAt==='READY')return holdTask(record,options);
  },onCommit(record,receipt){if(record.kind==='task-start')started=receipt.nativeTaskStartBinding;}});
 try{
  await untilProduction(f,()=>f.records.some(record=>record.kind==='idle-cycle'&&record.committed));
  assert.equal(f.command({kind:'harvest',id:'harvest-while-zarzas-collapses',targetId:crop.id}).value,true);
  await pump(f,Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false})));
  await untilProduction(f,()=>!!firstTask,{publish:false});
  const worker=f.snapshot().workers[0],prior=f.host.inspect().nativeRouteFrame;
  let pending,completed=false;
  for(let i=0;i<32&&!ready;i++){
   pending=Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false,captureClockSegments:true}));
   completed=false;pending.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||!!ready,{publish:false});
   if(!ready)await pending;
  }
  assert(ready&&aborted&&!firstTask.committed&&!completed);
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,prior.worldBoundary);
  releaseReady();
  const crossing=await pump(f,pending),state=JSON.parse(crossing.snapshot),route=state.workers[0];
  const [resource]=crossing.nativeWorldResources,proof=resource.nativeBarrierAdditionBinding.reference;
  assert.equal(state.structures.find(row=>row.id===wall.id).status,'ruined');
  assert.equal(proof.collapse.end,crossing.elapsed);
  const poses=['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining','taskId','nativeRouteAdmission'];
  assert.deepEqual(poses.map(key=>route[key]),poses.map(key=>worker[key]));
  assert.equal(route.nativeRouteAdmission,'pending-resources');
  const ruins=crossing.events.filter(event=>event.type==='StructureRuined');
  assert.deepEqual(ruins.map(event=>[event.targetId,event.simulationTime]),[[wall.id,proof.collapse.end]]);
  await pump(f,ready.packet.presented);
  const presented=f.host.inspect().nativeRouteFrame;
  assert.deepEqual(presented.worldBoundary,proof.worldBoundary);
  const idle=presented.bindings.find(row=>row.nativeIdleCycle&&row.semantic==='relative');
  assert.equal(idle.nativeIdleCycle.bodyId,firstTask.resources.bodyId);
  assert.equal(idle.relativeTime,floorFloat32(firstTask.resources.requestedAt-idle.executionEpoch));
  await untilProduction(f,()=>!!started,{publish:false});
  assert.equal(started.reference.taskId,firstTask.resources.taskId);
  assert.equal(started.reference.bodyId,firstTask.resources.bodyId);
  assert.equal(started.reference.requestSequence,firstTask.resources.requestSequence);
  assert.deepEqual(started.reference.sourceRequestHandle,firstTask.resources.sourceRequestHandle);
  const next=await pump(f,Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false})));
  assert.equal(JSON.parse(next.snapshot).workers[0].nativeRouteAdmission,'native-task');
  assert(!next.events.some(event=>event.type==='StructureRuined'));
  const latest=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
  assert(!latest.nativeAuthorityCheckpoint.wallOwners.some(row=>row.entityId===wall.id));
  assert.deepEqual(f.faults,[]);
 }finally{releaseReady();await f.close();}
});

test('a solid Zarzas collapse adopts its own substep with a retained Idle body',{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave()),wall=game.structures.find(s=>s.id==='structure-749');
 hitStructure(wall,90,game.elapsed,game);
 const save=serialize(game);
 let ready,releaseReady;
 const hold=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),onReady(record){
  if(record.resources.nativeBarrierAddition?.collapse){ready=record;return hold;}
 }});
 const checkpoint=()=>f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='idle-cycle'&&r.committed));
  const initial=await checkpoint(),initialFrame=f.host.inspect().nativeRouteFrame;
  assert(initial.nativeAuthorityCheckpoint.wallOwners.some(owner=>owner.entityId===wall.id));
  for(let i=0;i<60&&!ready;i++){
   const pending=f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   let completed=false;
   Promise.resolve(pending).then(()=>{completed=true;},()=>{completed=true;});
   for(let tries=0;tries<2000&&!completed&&!ready;tries++)await f.present();
   if(!ready){await pending;await f.present();continue;}
   assert.equal(completed,false);
   const {nativeBarrierAddition:prepared}=ready.resources;
   assert.equal(prepared.version,8);
   assert.deepEqual(prepared.removal.nativeIds,[1]);
   assert.equal(prepared.worldBoundary.effectiveTime,prepared.collapse.at);
   assert.equal(f.host.inspect().nativeRouteFrame.worldBoundary.ticket,initialFrame.worldBoundary.ticket);
   releaseReady();
   const result=await pump(f,pending);
   await pump(f,ready.packet.presented);
   const [event]=result.events.filter(event=>event.type==='StructureRuined');
   assert.equal(event.targetId,wall.id);
   assert.equal(event.simulationTime,prepared.collapse.end);
   const [native]=result.nativeWorldResources,binding=native.nativeBarrierAdditionBinding;
   assert.deepEqual(binding.preparedReference,prepared);
   assert.equal(binding.reference.worldBoundary.ticket,prepared.worldBoundary.ticket);
   assert.equal(binding.reference.worldBoundary.effectiveTime,event.simulationTime);
   assert.throws(()=>copyNativeBarrierAdditionAttestation({...binding,reference:prepared}),/differs/);
   const acquired=binding.reference.worldBoundary;
   assert.throws(()=>copyNativeBarrierAdditionAttestation({...binding,
    reference:{...binding.reference,worldBoundary:{...acquired,ticket:acquired.ticket+1}}}),/differs/);
   const frame=f.host.inspect().nativeRouteFrame;
   assert.equal(frame.sequence,ready.packet.sequence);
   assert.deepEqual(frame.worldBoundary,binding.reference.worldBoundary);
   assert.equal(frame.presentationElapsed,floorFloat32(event.simulationTime));
   const initialIdle=initialFrame.bindings.find(row=>row.nativeIdleCycle)?.nativeIdleCycle;
   const ruinIdle=frame.bindings.find(row=>row.nativeIdleCycle)?.nativeIdleCycle;
   assert(initialIdle&&ruinIdle);
   assert.equal(ruinIdle.actorId,initialIdle.actorId);
   assert.equal(ruinIdle.bodyId,initialIdle.bodyId);
   const after=await checkpoint(),state=JSON.parse(after.snapshot);
   assert.equal(state.structures.find(item=>item.id===wall.id).status,'ruined');
   assert.equal(state.workers[0].nativeRouteAdmission,'native-idle');
   assert.deepEqual(state.ledger,JSON.parse(initial.snapshot).ledger);
   assert(!after.nativeAuthorityCheckpoint.wallOwners.some(owner=>owner.entityId===wall.id));
   const next=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   assert.equal(next.stepsExecuted,1);
   assert(Math.abs(next.elapsed-after.elapsed-.05)<1e-10);
   assert(!next.events.some(event=>event.type==='StructureRuined'));
   assert.deepEqual(f.faults,[]);
  }
  assert(ready,'the automatic ruin must prepare a native frame');
 }finally{releaseReady();await f.close();}
});

for(const [atFence,admission,simultaneous=false] of [[false,'Idle'],[true,'Idle'],[false,'Task14'],[true,'Task14'],[false,'pending Task14'],[true,'pending Task14'],[false,'pending Task14 from failed WALK'],[false,'Idle',true],[true,'Task14',true]])test(`automatic Zarzas can replay only its unconsumed substep after Draw loss at ${atFence?'the mutation fence':'READY'} with ${admission}${simultaneous?' and simultaneous ruins':''}`,{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave()),wall=game.structures.find(s=>s.id==='structure-749');
 const moving=admission==='Task14',frozen=admission.startsWith('pending Task14'),failedWalk=admission.endsWith('failed WALK');
 const kind=moving?14:21,clockField=moving?'nativeStart':'nativeIdleCycle';
 const crop=moving||frozen?ripeWallRuinCrop(game):null;
 if(failedWalk)blockRestoredLocalStroll(game,wall);
 hitStructure(wall,90,game.elapsed,game);
 const second=simultaneous?game.structures.find(s=>s.id==='structure-774'):null;
 if(second)hitStructure(second,90,game.elapsed,game);
 const ruinsAt=at=>(second?[wall,second]:[wall]).map(owner=>[owner.id,at]);
 const save=serialize(game),ports=new MessageChannel(),holdId=30;
 let abandoned,releaseReady,finishFence,fenceRelease,replacement,oldTask,taskCancelled=false,replaced=false;
 const ready=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...(failedWalk?{nativeWorkerLifecycle:true}:savedNativeAuthorityOptions(save)),
  chunkKeys:crop?wallRuinChunkKeys:undefined,observeWorldMotion:!!crop,onPrepare(record,{signal}){
   if(frozen&&!oldTask&&record.kind==='task-start'){
    oldTask=record;
    return new Promise(resolve=>signal.addEventListener('abort',()=>{taskCancelled=true;resolve();},{once:true}));
   }
   if(frozen&&record.kind==='task-start')record.retainPriorWorkerClock=true;
  },onReady(record){
  if(record.resources.nativeBarrierAddition?.collapse&&!abandoned){abandoned=record;if(!atFence)return ready;}
 }});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='idle-cycle'&&r.committed));
  if(crop)assert.equal(f.command({kind:'harvest',id:'harvest-before-ruin-loss',targetId:crop.id}).value,true);
  const interruptedPreparation=()=>atFence?!!finishFence:!!abandoned;
  if(atFence){
   const send=f.controlPort.postMessage;
   f.controlPort.postMessage=message=>{
    if(message.type==='IntentMutationQuiesce'&&message.preparedBarrierAdditionTemplate?.collapse&&!finishFence){
     const queue=f.gpu.device.queue,wait=queue.onSubmittedWorkDone;
     queue.onSubmittedWorkDone=()=>{
      queue.onSubmittedWorkDone=wait;
      return new Promise(resolve=>{finishFence=resolve;});
     };
    }
    if(message.type==='IntentMutationRelease'&&finishFence&&!fenceRelease)fenceRelease=message;
    send(message);
   };
  }
  let pending;
  for(let i=0;i<60&&!interruptedPreparation();i++){
   pending=Promise.resolve(f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false,captureClockSegments:true}));
   let completed=false;
   pending.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||interruptedPreparation(),{publish:false});
   if(!interruptedPreparation())await pending;
  }
  assert(abandoned&&interruptedPreparation());
  const template=abandoned.resources.nativeBarrierAddition;
  const discarded=assert.rejects(abandoned.packet.presented);
  discarded.catch(()=>{});
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  losing.catch(()=>{});
  if(atFence){
   finishFence();
   await untilProduction(f,()=>!!fenceRelease,{publish:false});
   assert.equal(fenceRelease.committed,false);
   assert.equal(abandoned.committed,false);
  }
  f.gpu.device.destroy();f.retireResourceEndpoint();releaseReady();
  const hold=await losing;
  const terminal=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  assert(terminal.terminal&&terminal.callbacksSettled);
  await discarded;
  assert(!abandoned.committed);
  const interrupted=await pending,cut=interrupted.pendingRuinRecoveryCut;
  assert.equal(cut.holdId,holdId);
  assert.equal(interrupted.elapsed,template.collapse.at);
  assert.equal(interrupted.stepsExecuted,crop?1:0);
  assert(Math.abs(cut.remainingSeconds-.01)<1e-10);
  const confirmedPrefix=interrupted.clockSegments.segments.reduce((seconds,segment)=>seconds+segment.realDuration,0);
  assert(Math.abs(confirmedPrefix+cut.remainingSeconds-.05*(interrupted.stepsExecuted+1))<1e-10);
  assert.deepEqual(interrupted.nativeWorldResources??[],[]);
  assert(!interrupted.events.some(event=>event.type==='StructureRuined'));
  const snapshot=JSON.parse(interrupted.snapshot);
  assert.equal(snapshot.structures.find(row=>row.id===wall.id).status,'collapsing');
 if(second)assert.equal(snapshot.structures.find(row=>row.id===second.id).status,'collapsing');
  if(moving)assert.equal(snapshot.workers[0].nativeRouteAdmission,'native-task');
  if(frozen){assert.equal(snapshot.workers[0].nativeRouteAdmission,'pending-resources');assert(taskCancelled&&!oldTask.committed);}
  assert.deepEqual(snapshot.ledger,game.ledger);
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/still owns native production/);
  const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert.deepEqual(route.members??[route],[{kind,actorId:900011}]);
  replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,
   nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1,nativeTaskStartVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route);
  const [{execution}]=source.members??[source],ref=execution.binding.reference;
  if(failedWalk){
   assertFailedWalkOrigin(ref);
   assert(nativeIdleCycleAttestationCovers(execution.binding,f.records.find(row=>row.kind==='idle-cycle').resources.nativeIdleCycle));
  }
  if(frozen){
   assert.equal(source.pendingWorkers.version,5);
   assert.equal(source.pendingWorkers.task.request.requestSequence,oldTask.resources.requestSequence);
   assert.deepEqual(source.pendingWorkers.task.request.requestHandle,oldTask.resources.sourceRequestHandle);
   assert.throws(()=>copyNativeRecoveryGroup({...source,members:[{kind,proof:execution.binding}],
    pendingWorkers:{...source.pendingWorkers,task:{...source.pendingWorkers.task,bodyId:ref.bodyId+1}}},cut.worldBoundary),/frozen Idle cut/);
  }
  assert.deepEqual(source.worldBoundary??ref.worldBoundary,cut.worldBoundary);
  assert.equal(execution.executedThrough,interrupted.elapsed);
  const {client,host,buffer}=replacement,epoch=ref.worldBoundary.effectiveTime;
  client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
  client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,[clockField]:ref,
   ...(moving?{resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)}:{})});
  if(!moving)client.registerClockBinding(buffer,{semantic:'idle-offset',byteOffset:4,epoch,period:ref.durations.rest,nativeIdleCycle:ref});
  const at=interrupted.elapsed;
  const metadata={nativeWorldBoundary:cut.worldBoundary,
   ...(frozen?{recoveredPendingWorkers:source.pendingWorkers}:{}),
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
  if(frozen){
   const missingPhase=assert.rejects(replacement.frame(0,metadata),/Replacement requires its bound worker clock/);
   missingPhase.catch(()=>{});
   await flush();await host.idle();host.present();await missingPhase;
   assert.equal(host.inspect().nativeRouteFrame,null);
   client.registerClockBinding(buffer,{semantic:'idle-offset',byteOffset:8,epoch,period:ref.durations.watch,nativeIdleCycle:ref});
  }
  const drawing=replacement.frame(0,metadata);
  drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
  host.present();await drawing;
  const proof=await f.authority.checkHeldDraw(holdId,hold,route);
  assert.equal(proof.elapsed,interrupted.elapsed);
  if(frozen){
   const age=floorFloat32(oldTask.resources.requestedAt-epoch);
   const samples=host.inspect().nativeRouteFrame.bindings;
   assert.deepEqual(samples.map(row=>row.relativeTime),[age,age,age]);
   assert.deepEqual(samples.filter(row=>row.semantic==='idle-offset').map(row=>row.phaseTime),Array(2).fill(oldTask.resources.requestedAt));
  }
  assert.deepEqual(host.inspect().nativeRouteFrame.worldBoundary,cut.worldBoundary);
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/still owns native production/);
  await f.attachRecoveredResources(replacement);replaced=true;
  assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
  const replay=await pump(f,f.command({kind:'advance',seconds:cut.remainingSeconds,steps:1,nightFastForward:false}));
  const ruins=replay.events.filter(event=>event.type==='StructureRuined');
 assert.deepEqual(ruins.map(event=>[event.targetId,event.simulationTime]),ruinsAt(template.collapse.end));
  const [event]=ruins;
  assert.equal(replay.elapsed,template.collapse.end);
  assert.equal(replay.nativeWorldResources.length,1);
  const [mutation]=replay.nativeWorldResources;
  assert(mutation.worldBoundary.ticket>template.worldBoundary.ticket);
  const retry=f.records.findLast(record=>record.resources.nativeBarrierAddition?.collapse);
  await pump(f,retry.packet.presented);
  const submitted=host.inspect().nativeRouteFrame;
  assert.deepEqual(submitted.worldBoundary,mutation.worldBoundary);
  const retained=submitted.bindings.find(row=>row[clockField]?.bodyId===ref.bodyId);
  assert.deepEqual(retained?.[clockField],ref);
  if(moving)assert.equal(retained.relativeTime,floorFloat32(event.simulationTime-epoch));
  if(frozen){
   assert.equal(retained.relativeTime,floorFloat32(oldTask.resources.requestedAt-epoch));
   await untilProduction(f,()=>f.records.some(row=>row.kind==='task-start'&&row.committed));
   const [successor]=f.records.filter(row=>row.kind==='task-start'&&row.committed);
   assert.equal(successor.resources.requestSequence,oldTask.resources.requestSequence);
   assert.equal(successor.resources.bodyId,ref.bodyId);
  }
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();
  finishFence?.();
  try{await f.close();}finally{
   if(replacement&&!replaced){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

for(const admission of ['Idle','Task14','pending Task14','pending Task14 from failed WALK','Home18 endpoint','Home18 endpoint with simultaneous ruins','Home19 refuge','Home19 refuge with simultaneous ruins'])test(`terminal Draw loss after automatic Zarzas GO retains the acquired ruin and ${admission}`,{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave()),wall=game.structures.find(s=>s.id==='structure-749');
 const moving=admission==='Task14',frozen=admission.startsWith('pending Task14'),failedWalk=admission.endsWith('failed WALK');
 const home=admission.startsWith('Home18 endpoint'),kind=home?18:moving?14:21;
 const sheltered=admission.startsWith('Home19 refuge'),simultaneous=admission.endsWith('simultaneous ruins');
 const clockField=home?'nativeHome':moving?'nativeStart':'nativeIdleCycle';
 const crop=moving||frozen?ripeWallRuinCrop(game):null;
 if(failedWalk)blockRestoredLocalStroll(game,wall);
 if(home||sheltered)game.time=249;
 hitStructure(wall,90,game.elapsed,game);
 if(home)wall.collapseRemaining=10.07;
 if(sheltered)wall.collapseRemaining=10.4;
 const second=simultaneous?game.structures.find(s=>s.id==='structure-774'):null;
 if(second){hitStructure(second,90,game.elapsed,game);second.collapseRemaining=wall.collapseRemaining;}
 const save=serialize(game),ports=new MessageChannel(),holdId=30;
 let ready,releaseReady,replacement,originalTask,postGoTask,attached=false;
 const paused=new Promise(resolve=>{releaseReady=resolve;});
 const chunkKeys=crop||home||sheltered?wallRuinChunkKeys:undefined;
 const f=await nativeProductionAuthority(deserialize(save),{...(failedWalk?{nativeWorkerLifecycle:true}:savedNativeAuthorityOptions(save)),chunkKeys,observeWorldMotion:!!crop||home||sheltered,onPrepare(record,{signal}){
  if(sheltered&&record.resources.nativeBarrierAddition?.collapse)record.emptyWallRuinCohort=true;
  if(home&&!attached&&record.kind==='home-arrival'){postGoTask=record;return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));}
  if(!frozen||record.kind!=='task-start')return;
  if(attached){record.retainPriorWorkerClock=true;return;}
  if(originalTask)postGoTask=record;else originalTask=record;
  return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
 },onReady(record){
  if(record.resources.nativeBarrierAddition?.collapse){ready=record;return paused;}
 }});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='idle-cycle'&&r.committed));
  if(crop)assert.equal(f.command({kind:'harvest',id:'harvest-through-ruin-loss',targetId:crop.id}).value,true);
  let pending;
  for(let i=0;i<(home||sheltered?230:60)&&!ready;i++){
   pending=Promise.resolve(f.command({kind:'advance',seconds:.05,steps:home||sheltered?1:2,nightFastForward:false,captureClockSegments:true}));
   let completed=false;
   pending.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||!!ready,{publish:false});
   if(!ready)await pending;
  }
  assert(ready);
  if(sheltered)assert(f.records.some(row=>row.kind==='home-arrival'&&row.committed));
  const retiringFrame=f.host.inspect().nativeRouteFrame;
  const discarded=assert.rejects(ready.packet.presented);
  discarded.catch(()=>{});
  releaseReady();
  const committed=await pending;
  for(let i=0;i<100&&!ready.committed&&!f.faults.length;i++)await new Promise(resolve=>setImmediate(resolve));
  await flush();await f.host.idle();
  assert(ready.committed);
  assert.equal(f.host.inspect().nativeRouteFrame.sequence,retiringFrame.sequence);
  const [resource]=committed.nativeWorldResources,binding=resource.nativeBarrierAdditionBinding;
  const acquired=binding.reference.worldBoundary;
  assert.equal(binding.reference.collapse.end,acquired.effectiveTime);
  const ruins=committed.events.filter(event=>event.type==='StructureRuined');
  assert.deepEqual(ruins.map(event=>[event.targetId,event.simulationTime]),
   (second?[wall,second]:[wall]).map(owner=>[owner.id,acquired.effectiveTime]));
  if(frozen||home){
   // The old resource endpoint can close before Hosted asks for the Draw hold.
   for(let i=0;i<100&&!postGoTask;i++)await new Promise(resolve=>setImmediate(resolve));
   assert(postGoTask,'the successor must enter preparation after GO');
   f.gpu.device.destroy();f.retireResourceEndpoint();
   await untilProduction(f,()=>{
    const status=f.authority.nativeIntentProductionStatus();
    return status.phase==='idle'&&status.last?.status==='cancelled';
   },{publish:false});
   assert(!postGoTask.committed);
  }
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  losing.catch(()=>{});
  if(!frozen&&!home){f.gpu.device.destroy();f.retireResourceEndpoint();}
  const hold=await losing;
  const settled=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  assert(settled.terminal&&settled.callbacksSettled);
  await discarded;
  const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert(route?.retainedFixedGate,'the acquired automatic ruin must be recoverable');
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,nativeTaskStartVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route);
  assert.deepEqual(source.worldBoundary,acquired);
  assert.deepEqual(source.retainedFixedGate.binding,binding);
  const execution=source.members[0]?.execution,ref=execution?.binding.reference;
  if(failedWalk)assertFailedWalkOrigin(ref);
  const proof={...source,members:sheltered?[]:[{kind,proof:execution.binding}]};
  if(sheltered){
   assert.deepEqual(source.members,[]);
   assert(source.refuge);
   assert.throws(()=>copyNativeRecoveryGroup({...proof,retainedFixedGate:undefined},acquired),/refuge/i);
   assert.throws(()=>copyNativeRecoveryGroup({...proof,refuge:{...proof.refuge,retiredSequence:proof.refuge.retiredSequence+1}},acquired),/refuge/i);
  }else{
   assert.throws(()=>copyNativeRecoveryGroup({...proof,retainedFixedGate:undefined},acquired),
    moving||home?/Invalid mixed recovery membership/:frozen?/frozen Idle cut/:/acquired world cut/);
  }
  if(moving)assert.throws(()=>copyNativeRecoveryGroup({...proof,members:[{kind,proof:{...execution.binding,gateIds:[999]}}]},acquired),
   /committed world or its retained workers/);
  assert.throws(()=>copyNativeRecoveryGroup({...proof,retainedFixedGate:{binding,
   previous:{...source.retainedFixedGate.previous,ticket:source.retainedFixedGate.previous.ticket-1}}},acquired),/committed world/);
  const {client,host,buffer}=replacement,epoch=ref?.worldBoundary.effectiveTime,at=execution?.executedThrough??acquired.effectiveTime;
  assert.equal(at,committed.elapsed);
  if(!sheltered){
   const prior=retiringFrame.bindings.find(row=>row[clockField]);
   assert.equal(ref.bodyId,prior[clockField].bodyId);
   if(failedWalk)assert(nativeIdleCycleAttestationCovers(execution.binding,prior.nativeIdleCycle));
   if(moving||home)assert.deepEqual(ref.expectedRouteHandle,prior[clockField].expectedRouteHandle);
   if(home){
    assert(execution.arrived&&ref.endTime>binding.reference.collapse.at&&ref.endTime<=acquired.effectiveTime);
    assert.throws(()=>copyNativeRecoveryGroup({...proof,members:[{kind,proof:{...execution.binding,gateIds:[999]}}]},acquired),
     /committed world or its retained workers/);
   }
  }
  const frame=(boundary,groups)=>replacement.frame(0,{nativeWorldBoundary:boundary,
   ...(frozen?{recoveredPendingWorkers:source.pendingWorkers}:{}),
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  if(!sheltered){
   const missingClock=assert.rejects(frame(acquired,[]),/Replacement requires its bound worker clock/);
   missingClock.catch(()=>{});
   await flush();await host.idle();host.present();await missingClock;
   client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,[clockField]:ref,
    ...(moving||home?{resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)}:{})});
   if(!moving&&!home)client.registerClockBinding(buffer,{semantic:'idle-offset',byteOffset:4,epoch,period:ref.durations.rest,nativeIdleCycle:ref});
   if(frozen)client.registerClockBinding(buffer,{semantic:'idle-offset',byteOffset:8,epoch,period:ref.durations.watch,nativeIdleCycle:ref});
  }
  const staleWorld=assert.rejects(frame(binding.reference.collapse.previous),/Native mutation invalidated the prepared frame/);
  staleWorld.catch(()=>{});
  await flush();await host.idle();host.present();await staleWorld;
  assert.equal(host.inspect().nativeRouteFrame,null);
  const drawing=frame(acquired,sheltered?[]:undefined);
  drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
  host.present();await drawing;
  const proved=await f.authority.checkHeldDraw(holdId,hold,route);
  assert.deepEqual(proved.worldBoundary,acquired);
  if(sheltered)assert.deepEqual(host.inspect().nativeRouteFrame.bindings,[]);
  if(moving){
   const rebuilt=host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeStart);
   assert.deepEqual(rebuilt.nativeStart,ref);
   assert.equal(rebuilt.relativeTime,floorFloat32(at-epoch));
  }
  if(home){
   const rebuilt=host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeHome);
   assert.deepEqual(rebuilt.nativeHome,ref);
   assert.equal(rebuilt.relativeTime,floorFloat32(nativeClockResourceEnd(epoch,ref.endTime)-epoch));
  }
  if(frozen){
   assert.equal(source.pendingWorkers.task.request.requestSequence,originalTask.resources.requestSequence);
   assert.deepEqual(host.inspect().nativeRouteFrame.bindings.map(row=>row.relativeTime),
    Array(3).fill(floorFloat32(originalTask.resources.requestedAt-epoch)));
  }
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  const next=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
  assert(Math.abs(next.elapsed-at-.05)<1e-10);
  assert(!next.events.some(event=>event.type==='StructureRuined'));
  assert.equal(f.records.filter(row=>row.resources.nativeBarrierAddition?.collapse).length,1);
  const checkpoint=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
  const saved=JSON.parse(checkpoint.snapshot);
  assert.equal(saved.structures.find(row=>row.id===wall.id).status,'ruined');
  if(second)assert.equal(saved.structures.find(row=>row.id===second.id).status,'ruined');
  if(sheltered)assert.equal(saved.workers[0].status,'home');
  if(home){
   await untilProduction(f,()=>f.records.some(row=>row.kind==='home-arrival'&&row.committed));
   const [arrival,...duplicates]=f.records.filter(row=>row.kind==='home-arrival'&&row.committed);
   assert.equal(duplicates.length,0);
   assert.equal(arrival.resources.nativeHomeArrival.bodyId,ref.bodyId);
   assert.equal(f.snapshot().workers[0].status,'home');
  }
  if(moving){
   assert.equal(saved.workers[0].nativeRouteAdmission,'native-task');
   assert.equal(saved.workers[0].taskId,'task-'+ref.taskId);
  }
  if(frozen){
   await untilProduction(f,()=>f.records.some(row=>row.kind==='task-start'&&row.committed));
   const [successor]=f.records.filter(row=>row.kind==='task-start'&&row.committed);
   assert.equal(successor.resources.requestSequence,originalTask.resources.requestSequence);
   assert.equal(successor.resources.bodyId,ref.bodyId);
  }
  assert.deepEqual(checkpoint.terrainCheckpoint.nativeWorldBoundary,acquired);
  assert(!checkpoint.nativeAuthorityCheckpoint.wallOwners.some(row=>row.entityId===wall.id));
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

for(const [collapseRemaining,phase] of [[4.2,'during the action'],[5.95,'at action completion'],[5.96,'after action completion']])for(const afterGo of [false,true])test(`automatic Zarzas recovers a harvesting Action15 ${afterGo?'after GO':'with READY held'} ${phase}`,{timeout:30000},async()=>{
 const game=deserialize(desertSolidWallSave()),wall=game.structures.find(s=>s.id==='structure-749'),crop=ripeWallRuinCrop(game);
 // Use a harvest with a clear delivery route to the same center.
 Object.assign(crop,{x:81,z:10});
 Object.assign(game.workers[0],{x:83.4,z:9.5});
 hitStructure(wall,90,game.elapsed,game);
 wall.collapseRemaining=collapseRemaining;
 const save=serialize(game),ports=new MessageChannel(),holdId=30;
 let ruin,action,releaseReady,replacement,attached=false;
 const holdReady=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),
  chunkKeys:wallRuinChunkKeys,observeWorldMotion:true,onPrepare(record){
   if(phase==='after action completion'&&record.kind==='task-consequence')record.retainPriorWorkerClock=true;
  },onReady(record){
   if(record.resources.nativeBarrierAddition?.collapse&&!ruin){ruin=record;return holdReady;}
  },onCommit(record,receipt){if(record.kind==='task-action')action=receipt.nativeTaskActionBinding;}});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='idle-cycle'&&r.committed));
  assert.equal(f.command({kind:'harvest',id:'harvest-across-solid-ruin',targetId:crop.id}).value,true);
  let pending;
  for(let i=0;i<130&&!ruin;i++){
   pending=Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false}));
   let completed=false;
   pending.then(()=>{completed=true;},()=>{completed=true;});
   await untilProduction(f,()=>completed||!!ruin,{publish:false});
   if(!ruin)await pending;
  }
  assert(ruin&&action);
  const {reference:ref}=action,template=ruin.resources.nativeBarrierAddition,{at,end,previous}=template.collapse;
  assert(ref.startTime<at);
  assert.equal(at>=ref.endTime,phase==='after action completion');
  assert.equal(end>=ref.endTime,phase!=='during the action');
  if(phase==='at action completion')assert(end-ref.endTime<1e-9);
  assert.equal(ref.request.actionKind,'harvest');
  const retiring=f.host.inspect().nativeRouteFrame;
  assert(nativeTaskActionAttestationCovers(action,retiring.bindings.find(row=>row.nativeAction)?.nativeAction));
  if(phase==='after action completion')assert(f.records.some(row=>row.kind==='task-consequence'&&row.aborted));
  const dropped=assert.rejects(ruin.packet.presented);
  dropped.catch(()=>{});
  let result;
  if(afterGo){
   releaseReady();
   result=await pending;
   for(let i=0;i<100&&!ruin.committed&&!f.faults.length;i++)await new Promise(resolve=>setImmediate(resolve));
   await flush();await f.host.idle();
   assert(ruin.committed);
   assert.equal(f.host.inspect().nativeRouteFrame.sequence,retiring.sequence);
  }
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  losing.catch(()=>{});
  f.gpu.device.destroy();f.retireResourceEndpoint();releaseReady();
  const receipt=await losing;
  const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  assert(retired.terminal&&retired.callbacksSettled);
  await dropped;
  result??=await pending;
  assert.equal(ruin.committed,afterGo);
  const boundary=afterGo?result.nativeWorldResources[0].worldBoundary:result.pendingRuinRecoveryCut.worldBoundary;
  if(afterGo){
   assert.equal(boundary.effectiveTime,end);
   assert(result.elapsed>=end&&result.elapsed-end<.05);
  }else assert.equal(result.elapsed,at);
  if(!afterGo)assert.deepEqual(boundary,previous);
  const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert.deepEqual(route.members??[route],[{kind:15,actorId:900011}]);
  assert.equal(!!route.retainedFixedGate,afterGo);
  replacement=await drawFixture({capabilities:{nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
   nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1,nativeTaskConsequenceVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,receipt,route);
  const [{execution}]=source.members??[source];
  assert.deepEqual(execution.binding,action);
  assert.equal(execution.executedThrough,result.elapsed);
  assert.equal(execution.completed,result.elapsed>=ref.endTime);
  if(afterGo){
   const wallTarget=Number(wall.id.slice('structure-'.length));
   const retarget=reference=>({...reference,request:{...reference.request,targetId:wallTarget}});
   const unrelated={...action,reference:retarget(action.reference),preparedReference:retarget(action.preparedReference)};
   assert.throws(()=>copyNativeRecoveryGroup({...source,members:[{kind:15,proof:unrelated}]},boundary),/retained workers/);
  }
  const {client,host,buffer}=replacement;
  client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch:ref.startTime,nativeAction:ref});
  const drawing=replacement.frame(0,{nativeWorldBoundary:boundary,
   clock:{...f.clock,elapsed:result.elapsed,safeUntil:result.elapsed,paused:true,segments:[]}});
  drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(holdId,receipt,route),/Missing submitted/);
  host.present();await drawing;
  const witness=await f.authority.checkHeldDraw(holdId,receipt,route);
  assert.equal(witness.elapsed,result.elapsed);
  const sample=host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAction);
  assert.deepEqual(sample.nativeAction,ref);
  assert.equal(sample.relativeTime,floorFloat32(Math.min(ref.request.duration,result.elapsed-ref.startTime)));
  assert.equal(captureNativeRoutePickFrame(host.inspect()).getActionElapsed(ref),sample.relativeTime);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(receipt));
  const outcome=afterGo?result:await pump(f,f.command({kind:'advance',seconds:result.pendingRuinRecoveryCut.remainingSeconds,steps:1,nightFastForward:false}));
  assert.deepEqual(outcome.events.filter(row=>row.type==='StructureRuined').map(row=>[row.targetId,row.simulationTime]),[[wall.id,end]]);
  if(!afterGo){
   assert(outcome.nativeWorldResources[0].worldBoundary.ticket>template.worldBoundary.ticket);
   const replay=f.records.findLast(row=>row.resources.nativeBarrierAddition?.collapse);
   await pump(f,replay.packet.presented);
   const frame=host.inspect().nativeRouteFrame;
   assert.deepEqual(frame.worldBoundary,outcome.nativeWorldResources[0].worldBoundary);
   assert.equal(captureNativeRoutePickFrame(host.inspect()).getActionElapsed(ref),floorFloat32(Math.min(ref.request.duration,end-ref.startTime)));
  }
  assert.equal(JSON.parse(outcome.snapshot).plants.find(row=>row.id===crop.id).alive,true);
  for(let i=0;i<65&&f.snapshot().plants.find(row=>row.id===crop.id).alive;i++)
   await pump(f,Promise.resolve(f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false})));
  const state=f.snapshot();
  assert.equal(state.structures.find(row=>row.id===wall.id).status,'ruined');
  assert.equal(state.plants.find(row=>row.id===crop.id).alive,false,
   JSON.stringify({elapsed:state.elapsed,worker:state.workers[0].nativeRouteAdmission,producer:f.authority.nativeIntentProductionStatus(),faults:f.faults}));
  assert.equal(state.events.filter(row=>row.type==='CropPicked'&&row.targetId===crop.id).length,1);
  assert.equal(state.crates.filter(row=>row.sourcePlantId===crop.id).length,1);
  assert.equal(f.records.filter(row=>row.kind==='task-action'&&row.committed).length,1);
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

test('terminal Draw loss during solid Zarzas READY keeps the wall and ledger intact',async()=>{
 const save=desertSolidWallSave(),game=deserialize(save),targetId='structure-749';
 let ready,releaseReady;
 const readyGate=new Promise(resolve=>releaseReady=resolve);
 const f=await nativeProductionAuthority(game,{...savedNativeAuthorityOptions(save),onReady(record){
  if(record.kind==='barrier-addition'){ready=record;return readyGate;}
 }});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='initial-idle-body'&&r.committed));
  const command={kind:'removeWall',id:'lose-ready-solid-zarzas',targetId};
  const cancelled=assert.rejects(f.authority.prepareNativeStructureCommand(command),/Native wall removal preparation/);
  cancelled.catch(()=>{});
  await untilProduction(f,()=>ready,{publish:false});
  const before=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true}),abandoned=assert.rejects(ready.packet.presented);
  abandoned.catch(()=>{});
  const loss=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  f.gpu.device.destroy();f.retireResourceEndpoint();releaseReady();
  await loss;await cancelled;await abandoned;
  const after=await f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true}),state=JSON.parse(after.snapshot);
  assert(state.structures.some(row=>row.id===targetId));
  assert.deepEqual(state.ledger,JSON.parse(before.snapshot).ledger);
  assert.deepEqual(after.terrainCheckpoint.nativeWorldBoundary,before.terrainCheckpoint.nativeWorldBoundary);
  assert.equal(ready.committed,false);
  const route=await f.authority.terminalWorkerRoute({lossHoldId:30});
  assert(route.members.some(member=>[20,21].includes(member.kind)));
  assert.deepEqual(f.faults,[]);
 }finally{releaseReady();await f.close();}
});

for(const loseDraw of [false,true])test(`paid solid Zarzas commits with its retained Idle (${loseDraw?'lose Draw after GO':'submit normally'})`,{timeout:30000},async()=>{
 const save=desertSolidWallSave();
 const game=deserialize(save),target=game.structures.find(s=>s.id==='structure-749'),ports=new MessageChannel();
 assert.equal(target.gate,false);
 let ready,releaseReady,replacement,attached=false;
 const readyGate=new Promise(resolve=>releaseReady=resolve);
 const f=await nativeProductionAuthority(game,{...savedNativeAuthorityOptions(save),onReady(record){
  if(record.kind==='barrier-addition'&&!ready){ready=record;return readyGate;}
 }});
 const checkpoint=()=>f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true,nativeAuthorityCheckpoint:true});
 const command={kind:'removeWall',id:'remove-solid-zarzas',targetId:target.id};
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='initial-idle-body'&&r.committed));
  assert.equal((await f.command(command)).value,false,'Removal without a prepared packet must preserve topology');
  const preparation=f.authority.prepareNativeStructureCommand(command);
  preparation.catch(()=>{});
  await untilProduction(f,()=>ready,{publish:false});
  const blocked=await checkpoint(),before=JSON.parse(blocked.snapshot),at=before.elapsed;
  assert(before.structures.some(row=>row.id===target.id));
  assert(!Object.hasOwn(before.ledger.entries,command.id));
  assert.equal(at,game.elapsed);
  assert.equal(ready.committed,false);
  const template=ready.resources.nativeBarrierAddition;
  assert.equal(template.version,7);
  assert.equal(template.removal.entityId,target.id);
  assert.deepEqual(template.removal.nativeIds,[1]);
  releaseReady();
  await pump(f,preparation);
  const cancelled=assert.rejects(ready.packet.presented);
  await pump(f,f.authority.finishNativeStructureCommand(command));
  await cancelled;
  assert(ready.aborted);
  const afterCancel=await checkpoint(),retained=JSON.parse(afterCancel.snapshot);
  assert(retained.structures.some(row=>row.id===target.id));
  assert.deepEqual(retained.ledger,before.ledger);

  await pump(f,f.authority.prepareNativeStructureCommand(command));
  const oldFrame=f.host.inspect().nativeRouteFrame.sequence;
  const result=await f.structureCommand(command);
  assert.equal(result.value,true,result.rejection);
  const binding=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
  const committed=JSON.parse(result.snapshot);
  assert.deepEqual(binding.nativeIds,template.removal.nativeIds);
  assert.deepEqual(committed.workers,before.workers);
  assert.equal(committed.elapsed,at);
  assert(!committed.structures.some(row=>row.id===target.id));
  assert.deepEqual(committed.ledger.entries[command.id],rational(10));
  assert.equal(committed.events.filter(event=>event.type==='WallRemoved'&&event.targetId===target.id).length,1);
  const after=await checkpoint();
  assert.deepEqual(after.terrainCheckpoint.nativeWorldBoundary,binding.reference.worldBoundary);
  const topology=after.nativeAuthorityCheckpoint;
  assert(topology.wallOwners.every(owner=>owner.entityId!==target.id));
  assert(topology.spatialState.barriers.every(barrier=>!binding.nativeIds.includes(barrier.id)));
  const packet=f.records.findLast(row=>row.kind==='barrier-addition').packet;
  if(!loseDraw){
   await pump(f,packet.presented);
   assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,binding.reference.worldBoundary);
   await pump(f,f.authority.finishNativeStructureCommand(command));
  }else{
   await flush();await f.host.idle();
   assert.equal(f.host.inspect().nativeRouteFrame.sequence,oldFrame);
   const retiredPacket=assert.rejects(packet.presented);
   const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
   f.gpu.device.destroy();f.retireResourceEndpoint();
   const hold=await losing;
   await f.authority.finishNativeStructureCommand(command);
   await retiredPacket;
   assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
   const route=await f.authority.terminalWorkerRoute({lossHoldId:30});
   assert(route.retainedFixedGate);
   replacement=await drawFixture({capabilities:{nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1}},
    {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
   const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
   assert.deepEqual(source.retainedFixedGate.binding,binding);
   assert.deepEqual(source.worldBoundary,binding.reference.worldBoundary);
   const [{execution,resources}]=source.members,kind=resources.kind,ref=execution.binding.reference;
   assert.equal(execution.executedThrough,at);
   assert([20,21].includes(kind));
   const field=kind===20?'nativeInitialIdleBody':'nativeIdleCycle';
   const {client,host}=replacement,buffer=client.device.createBuffer({size:16,usage:72}),epoch=ref.worldBoundary.effectiveTime;
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,[field]:ref});
   if(kind===21)client.registerClockBinding(buffer,{semantic:'idle-offset',byteOffset:4,epoch,period:3.799999952316284,[field]:ref});
   const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   const proof={...source,members:[{kind,proof:execution.binding}]};
   assert.throws(()=>copyNativeRecoveryGroup({...proof,retainedFixedGate:undefined},source.worldBoundary),/acquired world cut/);
   const frame=groups=>replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
    clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
   await assert.rejects(frame([]),/Replacement requires its bound worker clock/);
   const drawing=frame([group]);drawing.catch(()=>{});
   await flush();await host.idle();
   await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
   host.present();await drawing;
   const submitted=await f.authority.checkHeldDraw(30,hold,route);
   assert.equal(submitted.elapsed,at);
   assert.deepEqual(submitted.worldBoundary,source.worldBoundary);
   await f.attachRecoveredResources(replacement);attached=true;
   assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
  }
  assert.equal((await f.command(command)).value,false);
  const next=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert(next.stepsExecuted>0&&next.elapsed>at);
  assert.deepEqual(JSON.parse(next.snapshot).ledger,committed.ledger);
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

test('the motor reaches its target during READY and retains its prepared Stop24 projection', async () => {
 let prepared, acquired;
 const {f,gate,command}=await ordinary({
  async onReady(record){
   if(record.kind!=='farm-arrival-stop')return;
   prepared=record.resources;
   const opening=f.snapshot().structures.find(row=>row.id===gate.id).gateOpen;
   assert(opening>0&&opening<1);
   for(let i=0;i<15;i++){
    f.advance(.05);
    await f.present();
   }
   assert.equal(f.snapshot().structures.find(row=>row.id===gate.id).gateOpen,1);
  },
  onCommit(record,data){
   if(record.kind==='farm-arrival-stop')acquired=data.nativeFarmArrivalStopBinding;
  },
 });
 try {
  await pump(f,f.authority.prepareNativeStructureCommand(command));
  assert.equal(f.records.filter(record=>record.kind==='farm-arrival-stop').length,1);
  assert.equal(prepared.nativeStop.gates.length,1);
  assert.deepEqual(acquired.reference.gates,prepared.nativeStop.gates);
  assert.equal(acquired.projection.gateEffects.rows[2],1);
  assert(acquired.reference.worldBoundary.ticket>prepared.worldBoundary.ticket);
  await f.present();
  const gateId=Number(gate.id.slice(10));
  const motor=f.host.inspect().nativeRouteFrame.bindings.find(binding=>binding.nativeStopped?.gateId===gateId);
  assert.equal(motor.opening,1);
  assert(f.snapshot().structures.some(row=>row.id===gate.id));
  const result=await pump(f,f.structureCommand(command));
  assert.equal(result.value,true,result.rejection);
  await pump(f,f.authority.finishNativeStructureCommand(command));
  assert(!f.snapshot().structures.some(row=>row.id===gate.id));
  assert.deepEqual(f.faults,[]);
 } finally {
  await f.close();
 }
});
