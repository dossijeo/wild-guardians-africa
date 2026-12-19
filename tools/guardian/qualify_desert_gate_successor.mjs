import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MessageChannel} from 'node:worker_threads';
import {fixture,flush} from '../../tests/helpers/remote-webgpu-fixture.js';
import {nativeClockResourceEnd} from '../../src/rendering/native-clock-resource-end.js';
import {captureNativeRoutePickFrame} from '../../src/rendering/native-route-pick-frame.js';
import {copyNativeRecoveryGroup} from '../../src/world/native-worker-route-recovery.js';
import {deserialize} from '../../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../../src/persistence/prepare-worker-checkpoint.js';
import {prepareSavedWorkerCheckpoint} from '../../src/simulation/repair-saved-village.js';
import {publishShelteredCenterStrikeStartup,publishShelteredGateRouteStartup,shelteredCenterStrikeStartup,shelteredGateRouteStartup} from '../../src/app/webgpu-native-startup.js';
import {nativeProductionAuthority} from '../../tests/helpers/native-production-authority.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('../../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const catalog=JSON.parse(readFileSync(new URL('../../public/content/villages.json',import.meta.url)));
const twoGates=process.argv.includes('--two-gates');
const fixtureName=twoGates?'desierto709-two-gates-first-strike':'desierto709-gate-strike-two-hits';
const altered=JSON.parse(gunzipSync(readFileSync(new URL('../../tests/fixtures/'+fixtureName+'.json.gz',import.meta.url))));
const peer=twoGates?altered.structures.find(s=>s.id==='structure-10'):null;
if(process.argv.includes('--open-peer')){
 assert(peer);
 peer.gateOpen=1;
}
const lossPhase=process.argv[2]??'ordinary';
assert(['ordinary','READY','fence','committed','disk','disk-collapsing'].includes(lossPhase));
altered.structures.find(s=>s.id==='structure-5').hp=20;
const twoWorkers=process.argv.includes('--two-workers');
if(twoWorkers){
 // Keep an actual Home19 worker and bind its contract to this fixture's refuge.
 const donor=JSON.parse(gunzipSync(readFileSync(new URL('../../tests/fixtures/desierto712-d1-two-workers-refuge-before-night.json.gz',import.meta.url))));
 const worker=donor.workers[1],home=altered.workers[0];
 assert.equal(worker.status,'home');
 const person={...donor.people.find(row=>row.id===worker.personId),id:'person-'+altered.nextId++};
 altered.people.push(person);
 altered.workers.push({...worker,id:'worker-'+altered.nextId++,personId:person.id,contractDay:home.contractDay,
   centerId:home.centerId,villageId:home.villageId,x:home.x,z:home.z});
}
const {initial}=prepareSavedWorkerCheckpoint(JSON.stringify(altered),catalog,{module:wasm,normalizeForStart:true});
const state=deserialize(initial.snapshot),cut=shelteredCenterStrikeStartup(state);
assert(cut,'Expected the lethal gate strike with one hit to follow');
if(twoWorkers){
 const activePeer=structuredClone(state);
 activePeer.workers[1].status='returning';
 assert(!shelteredCenterStrikeStartup(activePeer),'A worker still returning cannot join the sheltered gate strike');
}
const woundedGate=structuredClone(state);
woundedGate.structures.find(s=>s.id==='structure-5').hp=21;
assert(!shelteredCenterStrikeStartup(woundedGate),'Unsupported partial-HP collapse must stay outside this admission');
const cropSuccessor=structuredClone(state);
delete cropSuccessor.raid.introCropLimit;
assert(!shelteredCenterStrikeStartup(cropSuccessor),'An eligible crop can change the next target');
state.pauses.push('loading-reveal');
let prelude,terrainCut=null,releaseRuin,heldRuin,finishFence,fenceRelease;
const streamedKey='5,1';
assert(!initial.chunkKeys.includes(streamedKey));
async function prepareTerrain({resources,proposedWorldBoundary,signal}){
 const {client,clock,pipeline,host}=restored;
 const previous=host.inspect().nativeRouteFrame;
 const program=restored.records.findLast(record=>record.kind==='animal-crop-route'&&record.cropBinding?.reference.purpose==='center');
 assert.equal(resources.kind,6);
 assert.equal(resources.retainsNativeAssignments,true);
 assert.equal(resources.routeEffects.rows.length,0);
 assert(program?.committed);
 const metadata={nativeWorldBoundary:proposedWorldBoundary,
  clock:{...clock,elapsed:proposedWorldBoundary.effectiveTime,safeUntil:proposedWorldBoundary.effectiveTime,paused:true,segments:[]}};
 client.beginFrame({nativeWorldBoundary:proposedWorldBoundary});
 const encoder=client.device.createCommandEncoder();
 const pass=encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
 pass.setPipeline(pipeline);pass.setBindGroup(0,program.cropGroup);pass.draw(3);pass.end();
 client.device.queue.submit([encoder.finish()]);
 const packet=await client.prepareNativeWorldFrame(metadata,{signal});
 packet.presented.catch(()=>{});
 terrainCut={previous,prepared:proposedWorldBoundary,kind:resources.kind,key:streamedKey};
 return {preparedWorldBoundary:packet.preparedWorldBoundary,valid:packet.valid,presented:packet.presented,abort:packet.abort,
  commit(data){terrainCut.committed=data.worldBoundary;return packet.commit(data.worldBoundary);}};
}
let restored=await nativeProductionAuthority(state,{...initial,emptyBeastPhysics:true,prepareNativeTerrainResources:prepareTerrain,
  onReady(record){
    if(['READY','fence'].includes(lossPhase)&&record.resources.nativeBarrierAddition?.version===12&&!heldRuin){
      heldRuin=record;
      if(lossPhase==='READY')return new Promise(resolve=>{releaseRuin=resolve;});
    }
  }
});
const ports=new MessageChannel();
let replacement,recoveryCut,deniedDiskCut;
const diskPolicy={slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0};
async function reloadCenterApproach(frozen){
 const result=await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 const disk=prepareWorkerCheckpoint(result,diskPolicy);
 assert(disk.saved);
 const gate=frozen.structures.find(wall=>wall.id==='structure-5');
 assert.deepEqual(disk.state.structures.find(wall=>wall.id===gate.id),gate);
 if(peer)assert.deepEqual(disk.state.structures.find(wall=>wall.id===peer.id),peer);
 const cut=shelteredGateRouteStartup(disk.state);
 const animal=frozen.raid.animals[0];
 assert.deepEqual(cut,{at:frozen.elapsed,actorId:9,purpose:'center',targetId:2,
   pose:{x:animal.x,z:animal.z,yaw:animal.heading,phase:animal.motionPhase}});
 assert.equal(disk.state.raid.animals[0].attackId,animal.attackId);
 assert.equal(disk.state.raid.animals[0].hitsRemaining,1);
 const withoutWitness=structuredClone(disk.state);
 const witness=gate.status==='ruined'?'StructureRuined':'StructureHit';
 withoutWitness.events=withoutWitness.events.filter(row=>row.type!==witness||row.targetId!==gate.id);
 assert.equal(shelteredGateRouteStartup(withoutWitness),null);
 if(peer){
  const withMovingPeer=structuredClone(disk.state);
  withMovingPeer.structures.find(wall=>wall.id===peer.id).gateOpen=.5;
  assert.equal(shelteredGateRouteStartup(withMovingPeer),null);
 }
 const {initial:boot}=prepareSavedWorkerCheckpoint(JSON.stringify(disk.state),catalog,{module:wasm,normalizeForStart:true});
 const saved=deserialize(boot.snapshot);
 saved.pauses.push('loading-reveal');
 await restored.close();
 restored=await nativeProductionAuthority(saved,{...boot,emptyBeastPhysics:true});
 const {animal:drawn}=await publishShelteredGateRouteStartup({cut,isCurrent:()=>true,
   runtime:{async submit(command){const reply=await restored.command(command);await restored.present();return reply;}},
   client:{async inspect(){await restored.present();return {drawExecution:{consumer:restored.host.inspect()}};}}});
 assert.equal(drawn.relativeTime,0);
 assert.equal(drawn.nativeAnimalCrop.bodyId,1);
 assert.deepEqual(restored.snapshot().structures.find(wall=>wall.id===gate.id),gate);
 if(peer)assert.deepEqual(restored.snapshot().structures.find(wall=>wall.id===peer.id),peer);
 await restored.command({kind:'resume',reason:'loading-reveal'});
 return {at:cut.at,pose:cut.pose,pathPoints:disk.state.raid.animals[0].path.length,firstDraw:drawn,
  gateStatus:gate.status,collapseRemaining:gate.collapseRemaining,deniedDiskCut};
}
if(lossPhase==='fence'){
 const send=restored.controlPort.postMessage;
 restored.controlPort.postMessage=message=>{
  if(message.type==='IntentMutationQuiesce'&&message.preparedBarrierAdditionTemplate?.version===12&&!finishFence){
   const queue=restored.gpu.device.queue,wait=queue.onSubmittedWorkDone;
   queue.onSubmittedWorkDone=()=>{queue.onSubmittedWorkDone=wait;return new Promise(resolve=>{finishFence=resolve;});};
  }
  if(message.type==='IntentMutationRelease'&&finishFence&&!fenceRelease)fenceRelease=message;
  send(message);
 };
}
const lossReady=()=>lossPhase==='fence'?!!finishFence:!!heldRuin;
async function recoverPendingRuin(advance){
 const last=restored.host.inspect().nativeRouteFrame,holdId=30,loss={forLostDraw:true,lossHoldId:holdId};
 const template=heldRuin.resources.nativeBarrierAddition,ref=template.approach.reference;
 const losing=restored.authority.quiesceNativeIntentProduction(loss);
 losing.catch(()=>{});
 if(lossPhase==='fence'){
  finishFence();
  for(let i=0;i<2000&&!fenceRelease;i++)await restored.present();
  assert.equal(fenceRelease.committed,false);
 }
 restored.gpu.device.destroy();
 restored.retireResourceEndpoint();
 releaseRuin?.();
 const hold=await losing;
 const retired=await restored.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
 assert(retired.terminal&&retired.callbacksSettled);
 const interrupted=await advance,cut=interrupted.pendingRuinRecoveryCut;
 assert(cut&&!heldRuin.committed);
 assert(!interrupted.events.some(row=>row.type==='StructureRuined'));
 assert.deepEqual(cut.worldBoundary,template.collapse.previous);
 const route=await restored.authority.terminalWorkerRoute(loss);
 assert(route,'No held approach at '+JSON.stringify(cut));
 replacement=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 const {recoveredWorkerRoute:recovery}=await restored.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route)
   .catch(error=>{throw new Error(replacement.host.inspect().errors.join('\n')||error.message,{cause:error});});
 const source=recovery.members?.[0]??recovery,proof=source.resources.nativeAnimalCropRouteBinding,epoch=ref.worldBoundary.effectiveTime;
 const evidence={...recovery,members:[{kind:26,proof}]};
 assert.throws(()=>copyNativeRecoveryGroup(evidence,ref.worldBoundary),/differs from its held approach/);
 assert.throws(()=>copyNativeRecoveryGroup({...evidence,members:[{kind:26,proof:{...proof,assignmentSequence:proof.assignmentSequence+1}}]},cut.worldBoundary),
   /differs from its held approach/);
 const frozen=JSON.parse(interrupted.snapshot).raid.animals[0],{x,z,yaw,phase}=source.execution;
 assert.deepEqual([x,z,yaw,phase],[frozen.x,frozen.z,frozen.heading,frozen.motionPhase]);
 assert.deepEqual(proof.reference,ref);
 assert.equal(source.execution.executedThrough,interrupted.elapsed);
 replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch,semantic:'relative',
   nativeAnimalCrop:ref,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
 const frame=replacement.frame(0,{nativeWorldBoundary:cut.worldBoundary,
   clock:{...restored.clock,elapsed:interrupted.elapsed,safeUntil:interrupted.elapsed,paused:true,segments:[]}});
 frame.catch(()=>{});
 await flush();await replacement.host.idle();replacement.host.present();await frame;
 const draw=await restored.authority.checkHeldDraw(holdId,hold,route);
 const age=captureNativeRoutePickFrame(replacement.host.inspect()).getAnimalCropAge(ref);
 assert.equal(age,(draw.members?.[0]??draw).relativeTime);
 assert(age>0);
 assert.throws(()=>restored.authority.resumeNativeIntentProduction(hold),/still owns native production/);
 await restored.attachRecoveredResources(replacement,{cropGroups:[{ref,group:replacement.group}]});
 assert(restored.authority.resumeNativeIntentProduction(hold));
 let done=false;
 const retry=Promise.resolve(restored.command({kind:'advance',seconds:cut.remainingSeconds,steps:1,nightFastForward:false})).finally(()=>{done=true;});
 retry.catch(()=>{});
 for(let i=0;i<2000&&!done;i++)await restored.present();
 assert(done);
 const result=await retry;
 assert.equal(result.elapsed,template.collapse.end);
 assert.deepEqual(result.events.filter(event=>['StructureHit','AnimalLogicalHit','StructureRuined'].includes(event.type))
   .map(event=>[event.type,event.targetId]),[['StructureRuined','structure-5']]);
 const later=restored.records.findLast(record=>record.resources.nativeBarrierAddition?.version===12);
 assert(later.resources.worldBoundary.ticket>heldRuin.resources.worldBoundary.ticket);
 assert.deepEqual(later.resources.nativeBarrierAddition.approach,template.approach);
 recoveryCut={route,ref,lastFrame:last.sequence,age,world:cut.worldBoundary,discarded:heldRuin.resources.worldBoundary.ticket,
   acquired:later.resources.worldBoundary.ticket,elapsed:interrupted.elapsed};
 return result;
}
async function recoverRuin(frozen){
 const last=restored.host.inspect().nativeRouteFrame,holdId=30,loss={forLostDraw:true,lossHoldId:holdId};
 const row=last.bindings.find(item=>item.nativeAnimalCrop);
 const member={kind:26,actorId:row.nativeAnimalCrop.actorId};
 restored.gpu.device.destroy();
 restored.retireResourceEndpoint();
 const hold=await restored.authority.quiesceNativeIntentProduction(loss);
 const retired=await restored.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
 assert(retired.terminal&&retired.callbacksSettled);
 const route=await restored.authority.terminalWorkerRoute(loss);
 assert.deepEqual(route,{version:2,retainedFixedGate:true,members:[member]});
 replacement=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 const {recoveredWorkerRoute:recovery}=await restored.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route)
   .catch(error=>{throw new Error(replacement.host.inspect().errors.join('\n')||error.message,{cause:error});});
 const {resources,execution}=recovery.members[0],proof=resources.nativeAnimalCropRouteBinding,ref=proof.reference;
 assert.deepEqual(proof.preparedReference,row.nativeAnimalCrop);
 assert.deepEqual(recovery.worldBoundary,last.worldBoundary);
 const evidence={...recovery,members:[{kind:26,proof}]};
 assert.throws(()=>copyNativeRecoveryGroup(evidence,ref.worldBoundary),/differs from the committed gate ruin/);
 assert.throws(()=>copyNativeRecoveryGroup({...evidence,members:[{kind:26,proof:{...proof,assignmentSequence:proof.assignmentSequence+1}}]},recovery.worldBoundary),
   /differs from the committed gate ruin/);
 const animal=frozen.raid.animals[0],{x,z,yaw,phase}=execution,epoch=ref.worldBoundary.effectiveTime;
 assert.deepEqual([execution.executedThrough,x,z,yaw,phase],[frozen.elapsed,animal.x,animal.z,animal.heading,animal.motionPhase]);
 replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch,semantic:'relative',
   nativeAnimalCrop:ref,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
 await assert.rejects(restored.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
 const frame=replacement.frame(0,{nativeWorldBoundary:recovery.worldBoundary,
   clock:{...restored.clock,elapsed:frozen.elapsed,safeUntil:frozen.elapsed,paused:true,segments:[]}});
 frame.catch(()=>{});
 await flush();await replacement.host.idle();replacement.host.present();await frame;
 const draw=await restored.authority.checkHeldDraw(holdId,hold,route);
 assert.equal(draw.removedGateId,5);
 assert.deepEqual(draw.members[0].nativeAnimalCrop,ref);
 const age=captureNativeRoutePickFrame(replacement.host.inspect()).getAnimalCropAge(ref);
 assert.equal(age,draw.members[0].relativeTime);
 assert.equal(age,row.relativeTime);
 assert.throws(()=>restored.authority.resumeNativeIntentProduction(hold),/held fixed gate world/);
 await restored.attachRecoveredResources(replacement,{cropGroups:[{ref,group:replacement.group}]});
 assert(restored.authority.resumeNativeIntentProduction(hold));
 return {route,ref,execution,age,world:draw.worldBoundary,removedGateId:draw.removedGateId};
}
try{
 await publishShelteredCenterStrikeStartup({cut,isCurrent:()=>true,
  runtime:{async submit(command){const result=await restored.command(command);await restored.present();return result;}},
  client:{async inspect(){await restored.present();return {drawExecution:{consumer:restored.host.inspect()}};}}});
 await restored.command({kind:'resume',reason:'loading-reveal'});
 for(let i=0;i<10;i++){
  await restored.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
  await restored.present();
 }
 const trace=[];
 let previous='intact',caught=null,prior=null,remaining,firstDraw=null,absence=null;

 for(let i=0;i<3200;i++){
  try{
   await restored.present();
   const pre=restored.snapshot(),wall=pre.structures.find(s=>s.id==='structure-5');
   if(peer)assert.deepEqual(pre.structures.find(s=>s.id===peer.id),peer);
   prior={at:pre.elapsed,animal:pre.raid?.animals[0],gate:wall};
   if(streamedKey&&!terrainCut&&wall.status==='collapsing'&&restored.records.some(record=>record.committed&&record.cropBinding?.reference.purpose==='center')){
    let finished=false;
    const demand=Promise.resolve(restored.command({kind:'addChunk',key:streamedKey})).finally(()=>{finished=true;});
    demand.catch(()=>{});
    for(let i=0;i<2000&&!finished;i++)await restored.present();
    assert(finished);
    const publication=await demand;
    assert.equal(publication.value,true);
    for(let i=0;i<30&&restored.host.inspect().nativeRouteFrame.sequence===terrainCut.previous.sequence;i++)await restored.present();
    terrainCut.firstDraw=restored.host.inspect().nativeRouteFrame;
    assert.deepEqual(terrainCut.firstDraw.worldBoundary,terrainCut.committed);
    assert.deepEqual(terrainCut.firstDraw.bindings,terrainCut.previous.bindings);
   }
   if(['disk','disk-collapsing'].includes(lossPhase)&&!deniedDiskCut&&terrainCut&&wall.status==='collapsing'&&wall.collapseRemaining<1){
    const result=await restored.command({kind:'snapshot'});
    assert.equal(result.saveAvailable,false);
    assert.equal(prepareWorkerCheckpoint(result,diskPolicy).saved,false);
    deniedDiskCut=result.elapsed;
    if(lossPhase==='disk-collapsing')recoveryCut=await reloadCenterApproach(pre);
   }
   if(wall.status==='ruined'&&!firstDraw){
    const record=restored.records.findLast(row=>row.kind==='barrier-addition'&&row.resources.nativeBarrierAddition.version===12);
    if(!record)throw Error('Missing gate ruin preparation');
    for(let i=0;i<25&&!record.committed;i++){await flush();await restored.present();}
    await record.packet.presented;
    const frame=(replacement??restored).host.inspect().nativeRouteFrame,proof=record.resources.nativeBarrierAddition;
    const actor=frame.bindings.find(row=>row.nativeAnimalCrop?.purpose==='center');
    assert(actor);
    assert.deepEqual(frame.worldBoundary,{...proof.worldBoundary,effectiveTime:proof.collapse.end});
    assert.equal(frame.clockElapsed,proof.collapse.end);
    assert.equal(actor.nativeAnimalCrop.bodyId,proof.approach.reference.bodyId);
    assert(!frame.bindings.some(row=>row.nativeGate?.gateId===5));
    firstDraw={frame,clock:(replacement??restored).host.inspect().nativeCausalClock,proof};
    if(lossPhase==='committed')recoveryCut=await recoverRuin(pre);
   }
   if(lossPhase==='disk'&&!recoveryCut&&firstDraw&&pre.elapsed>=firstDraw.proof.collapse.end+.4){
    assert(deniedDiskCut);
    recoveryCut=await reloadCenterApproach(pre);
   }
   if(!pre.raid){
    const {client,host}=replacement??restored,{clock}=restored,previous=host.inspect().nativeRouteFrame;
    assert(previous.bindings.some(row=>row.nativeAnimalCrop?.purpose==='retreat'));
    const nativeWorldBoundary=client.requiredNativeWorldBoundary();
    client.beginFrame({nativeWorldBoundary});
    const encoder=client.device.createCommandEncoder();
    encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]}).end();
    client.device.queue.submit([encoder.finish()]);
    let settled=false;
    const submitted=client.endFrame({nativeWorldBoundary,clock:{...clock,elapsed:pre.elapsed,safeUntil:pre.elapsed,segments:[],paused:true}}).finally(()=>{settled=true;});
    submitted.catch(()=>{});
    for(let i=0;i<2000&&!settled;i++)await restored.present();
    if(!settled){const status=host.inspect();throw Error(JSON.stringify({
      errors:status.errors,frame:status.nativeRouteFrame,clock:status.nativeCausalClock,
      diagnosis:Object.fromEntries(Object.entries(status).filter(([key,value])=>
        value===null||typeof value==='number'||typeof value==='boolean'))}));}
    await submitted;
    absence=host.inspect().nativeRouteFrame;
    assert(absence.sequence>previous.sequence&&absence.clockElapsed===pre.elapsed);
    assert(absence.bindings.every(row=>!row.nativeAnimalCrop));
    break;
   }
   const pending=restored.command({kind:'advance',seconds:remaining??.025,steps:1,nightFastForward:false});
   let step;
   if(['READY','fence'].includes(lossPhase)&&!recoveryCut){
    let done=false;
    Promise.resolve(pending).then(()=>{done=true;},()=>{done=true;});
    for(let i=0;i<2000&&!done&&!lossReady();i++)await restored.present();
    assert(done||lossReady());
    step=lossReady()?await recoverPendingRuin(pending):await pending;
   }else step=await pending;
   if(step.centerMotionPublication?.kind===26){
    assert.equal(prelude,undefined);
    assert.equal(step.elapsed,pre.elapsed);
    prelude=step.centerMotionPublication;
   }
   remaining=step.centerMotionPublication?.remainingSeconds||undefined;

   const next=restored.snapshot(),after=next.structures.find(s=>s.id==='structure-5');
   if(after.status!==previous||step.events.length){
    trace.push({elapsed:next.elapsed,gate:{hp:after.hp,status:after.status,collapseRemaining:after.collapseRemaining},events:step.events,animal:next.raid?.animals[0]?.status});
    previous=after.status;
   }
  }catch(error){caught=error.stack;break;}
 }
 const observed=trace.flatMap(step=>step.events),damage=observed.filter(row=>row.type==='StructureHit');
 caught??=(()=>{
  try{
   assert(firstDraw&&absence&&terrainCut,'Expected a streamed terrain hop, a submitted ruin and final absence');
   assert(lossPhase==='ordinary'||recoveryCut,'Expected a replacement submission');
   assert.deepEqual(damage.map(row=>[row.targetId,row.structureHit.hp]),[['structure-5',0],['structure-2',580]]);
   assert.equal(observed.filter(row=>row.type==='StructureRuined'&&row.targetId==='structure-5').length,1);
   assert.equal(observed.filter(row=>row.type==='RaidEnded').length,1);
   const hits=observed.filter(row=>row.type==='AnimalLogicalHit').map(row=>row.attackId);
   assert.equal(hits.length,2);
   assert.equal(new Set(hits).size,hits.length);
   if(twoWorkers){
    const final=restored.snapshot();
    assert.deepEqual(final.workers,state.workers);
    assert.deepEqual(final.ledger,state.ledger);
   }
   assert.deepEqual([...restored.faults,...restored.errors],[]);
   return null;
  }catch(error){return error.stack;}
 })();
 console.log(JSON.stringify({lossPhase,trace,prelude,terrainCut,recoveryCut,caught,prior,firstDraw,absence,faults:restored.faults,errors:restored.errors,
  programs:restored.records.map(row=>[row.kind,row.committed])},null,2));
 if(caught)process.exitCode=1;
}finally{releaseRuin?.();ports.port1.close();ports.port2.close();await restored.close();}
