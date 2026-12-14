import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {shelteredCenterStrikeStartup} from '../src/app/webgpu-native-startup.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

for(const {cut,restore=false} of [{cut:'before READY'},{cut:'before READY',restore:true},
 {cut:'before first submit'},{cut:'after first submit'},{cut:'before first submit',restore:true}]){
 const beforeReady=cut==='before READY';
 test(`Retained ${restore?'restored ':''}crop strike recovers ${cut} of Shield expiry`,{timeout:45000},async()=>{
  const save=gunzipSync(readFileSync(new URL('./fixtures/desierto712-d1-paid-gate-before-night.json.gz',import.meta.url))).toString();
  const options=savedNativeAuthorityOptions(save);
  const manifest={epoch:'desert-paid-gate-shield',chunks:options.chunkKeys.map(key=>{
   const [cx,cz]=key.split(',').map(Number);
   return {cx,cz,revision:1};
  })};
  let f,rig,stop,replacement,attached=false,previousDraw,lossRecovery,attempt;
  const loss={forLostDraw:true,lossHoldId:30};
  try{
   const open=blob=>nativeProductionAuthority(JSON.parse(blob),{...savedNativeAuthorityOptions(blob),nativeWorkerLifecycle:true,emptyBeastPhysics:true,
    getTerrainManifest:()=>manifest,
    async onPrepare(record,{signal}={}){
     if(record.resources.nativeShieldCropStop){
      stop=await rig.prepareStop(record.resources);
      return;
     }
     if(!record.kind.startsWith('animal-crop-'))return;
     const state=f.snapshot();
     rig??=await originalRig(state,manifest);
     rig.update(state);
     await rig.prepare(record.resources,signal);
    },
    onReady(record){
     if(record.resources.kind!==4)return;
     if(beforeReady&&!attempt){
      attempt=record;
      f.gpu.device.destroy();
      f.retireResourceEndpoint();
      lossRecovery=retireDraw();
      lossRecovery.catch(()=>{});
      return;
     }
     if(cut!=='before first submit')return;
     // Hold the canvas at its last submit while the native control release
     // still reaches the old Draw. Mutation-release can draw outside RAF.
     const port=f.controlPort,post=port.postMessage.bind(port);
     port.postMessage=(message,...transfer)=>{
      if(message.type==='IntentMutationRelease'&&message.committed){
       port.postMessage=post;
       const frame=f.host.inspect().nativeRouteFrame;
       previousDraw={sequence:frame.sequence,world:frame.worldBoundary,submits:f.gpu.canvasSubmissions.length};
       f.host.setVisibility(true);
      }
      return post(message,...transfer);
     };
    },
    onCommit(record,data){
     if(record.kind.startsWith('animal-crop-'))
      rig.commit(data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding,data);
     else if(record.resources.nativeShieldCropStop){stop.commit(data);stop=null;}
    }
   });
   async function retireDraw(){
    const hold=await f.authority.quiesceNativeIntentProduction(loss);
    const retirement=await f.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
    assert(retirement.terminal&&retirement.callbacksSettled);
    return hold;
   }
   f=await open(save);
   const settle=async operation=>{
    let done=false;
    const pending=Promise.resolve(operation).finally(()=>{done=true;});
    pending.catch(()=>{});
    await untilProduction(f,()=>done);
    return pending;
   };
   const tick=async(seconds=.05,steps=2)=>{
    await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().phase==='idle');
    const value=await settle(f.command({kind:'advance',seconds,steps,nightFastForward:true}));
    for(const key of value.residency?.missing??[])f.command({kind:'addChunk',key});
    rig?.update(JSON.parse(value.snapshot));
    await f.present();
    return value;
   };
   f.command({kind:'setNavigationView',view:options.navigationView});
   const approach=()=>f.records.find(row=>row.kind==='animal-crop-route'&&row.committed);
   let at;
   for(let i=0;i<950&&!approach();i++)at=(await tick()).elapsed;
   assert(approach());
   await settle(approach().packet.presented);
   while(at+.100001<403)at=(await tick()).elapsed;
   if(at<403)await tick(403-at,1);
   const before=f.snapshot(),target=before.plants.find(row=>row.id===before.raid.animals[0].targetId);
   assert.equal(target.id,'plant-3');
   const cast={kind:'castShield',id:'protected-crop-loss',x:target.x,z:target.z};
   await settle(f.authority.prepareNativeStructureCommand(cast));
   assert.equal((await settle(f.structureCommand(cast))).value,true);
   await settle(f.authority.finishNativeStructureCommand(cast));
   if(restore){
    for(let i=0;i<210;i++){
     const a=f.snapshot().raid.animals[0];
     if(a.status==='attacking'&&a.attackRemaining<a.attackDuration-.15)break;
     await tick();
    }
    const cut=f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const {saved,state}=prepareWorkerCheckpoint(cut,{slotId:before.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert(saved);
    assert.equal(state.raid.animals[0].status,'attacking');
    assert.equal(state.spells.length,1);
    const startup=shelteredCenterStrikeStartup(state);
    assert.deepEqual([startup.crop,startup.at,startup.targetId],[true,state.elapsed,3]);
    const noOwner=structuredClone(state);
    noOwner.workerNativeAuthorityCheckpoint.shieldOwners=[];
    assert.equal(shelteredCenterStrikeStartup(noOwner),null);
    await f.close();
    rig?.close();rig=null;
    f=await open(serialize(state));
    await untilProduction(f,()=>f.records.some(r=>r.kind==='animal-crop-strike'&&r.committed));
   }

   const expires=()=>f.records.find(row=>row.resources.kind===4&&row.committed);
   let pending;
   for(let i=0;i<230&&!expires()&&!lossRecovery;i++)pending=await tick();
   const expiry=beforeReady?attempt:expires(),strike=f.records.findLast(row=>row.kind==='animal-crop-strike'&&row.committed);
   assert(expiry&&strike&&expiry.resources.retainsNativeAssignments);
   assert.equal(expiry.resources.routeEffects.rows.length,0);
   const reservation=expiry.resources.preparedWorkdayShield;
   assert.equal(reservation.version,3);
   let hold,held,interrupted;
   if(beforeReady){
    assert(lossRecovery);
    hold=await lossRecovery;
    interrupted=pending.pendingRuinRecoveryCut;
    held=JSON.parse(pending.snapshot);
    assert(interrupted);
    assert.equal(interrupted.holdId,loss.lossHoldId);
    assert.deepEqual(interrupted.worldBoundary,reservation.previous);
    assert.equal(held.elapsed,reservation.boundary.effectiveTime);
    assert(held.spells[0].remaining>0);
    assert.equal(expiry.committed,false);
    assert(expiry.aborted);
    assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Interrupted advance still owns native production/);
   }else{
    if(cut==='before first submit'){
     const frame=f.host.inspect().nativeRouteFrame;
     assert.equal(frame.sequence,previousDraw.sequence);
     assert.deepEqual(frame.worldBoundary,previousDraw.world);
     assert.notEqual(frame.worldBoundary.ticket,expiry.resources.ticket);
     assert.equal(f.gpu.canvasSubmissions.length,previousDraw.submits);
    }else{
     await settle(expiry.packet.presented);
     assert.equal(f.host.inspect().nativeRouteFrame.worldBoundary.ticket,expiry.resources.ticket);
    }
    const snapshot=f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    held=JSON.parse(snapshot.snapshot);
    const expired=prepareWorkerCheckpoint(snapshot,{slotId:before.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert(expired.saved);
    const startup=shelteredCenterStrikeStartup(expired.state);
    assert.deepEqual([startup.crop,startup.at,startup.targetId],[true,held.elapsed,3]);
    assert.equal(expired.state.workerNativeAuthorityCheckpoint.expiredShieldStrike.polygonId,expiry.resources.nativeShield.polygonId);
    assert.deepEqual(held.spells,[]);
    f.gpu.device.destroy();
    f.retireResourceEndpoint();
    hold=await retireDraw();
    assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held Shield strike/);
    await assert.rejects(f.authority.terminalWorkerRoute({...loss,lossHoldId:31}),/Exact retained Shield strike loss hold/);
   }
   const animal=held.raid.animals[0],member={kind:27,actorId:strike.acquiredReference.actorId};
   assert.equal(animal.status,'attacking');
   const route=await f.authority.terminalWorkerRoute(loss);
   assert.deepEqual(route,beforeReady?member:{version:2,retainedShieldStrike:true,members:[member]});
   const {port1,port2}=new MessageChannel();
   replacement=await fixture({capabilities:{nativeAnimalCropVersion:1}},
    {intentControl:{port:port2,session:'production-control',recoveryHold:loss.lossHoldId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
   await assert.rejects(f.authority.attachHeldWorkerRoute(port1,'production-control',loss.lossHoldId,hold,
    beforeReady?{...route,actorId:999}:{...route,members:[{kind:27,actorId:999}]}),/Expected current native recovery assignments/);
   const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(port1,'production-control',loss.lossHoldId,hold,route);
   const received=beforeReady?null:await readClientAssignment(source,{nativeWorkerLifecycle:true});
   const {resources,execution}=beforeReady?source:received.members[0];
   const ref=execution.binding.reference,epoch=ref.worldBoundary.effectiveTime;
   assert.deepEqual(ref,strike.acquiredReference);

   const world=beforeReady?ref.worldBoundary:source.worldBoundary;
   if(beforeReady)assert.deepEqual(world,reservation.previous);
   else{
    assert.equal(world.ticket,expiry.resources.ticket);
    assert.equal(received.retainedShieldStrike.shield.polygonId,expiry.resources.nativeShield.polygonId);
    assert.equal(received.retainedShieldStrike.previous.ticket,ref.worldBoundary.ticket);
    const forged=structuredClone(source);
    forged.retainedShieldStrike.strike.reference.bodyId++;
    await assert.rejects(readClientAssignment(forged,{nativeWorkerLifecycle:true}),/Native crop acquisition|Retained Shield strike/);
   }
   assert.equal(execution.bodyId,1);
   assert.equal(execution.attackRemaining,animal.attackRemaining);
   assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);

   rig.close();
   rig=await originalRig(structuredClone(held),manifest);
   assert((await rig.recover({resources,execution,terrainManifest:source.terrainManifest,recoveryCut:beforeReady?null:world})).some(n=>n>0));
   replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch,semantic:'relative',
    nativeAnimalCrop:ref,resourceEnd:ref.endTime});
   await assert.rejects(f.authority.checkHeldDraw(loss.lossHoldId,hold,route),/Missing submitted/);
   const submitted=replacement.frame(0,{nativeWorldBoundary:world,
    clock:{...f.clock,elapsed:held.elapsed,safeUntil:held.elapsed,paused:true,segments:[]}});
   submitted.catch(()=>{});
   await flush();await replacement.host.idle();replacement.host.present();await submitted;
   const witness=await f.authority.checkHeldDraw(loss.lossHoldId,hold,route);

   if(!beforeReady)assert.deepEqual(witness.worldBoundary,world);
   const age=beforeReady?witness.relativeTime:witness.members[0].relativeTime;
   assert.equal(age,floorFloat32(held.elapsed-epoch));
   const pick=captureNativeRoutePickFrame(replacement.host.inspect());
   assert.equal(pick.getAnimalCropAge(ref),age);
   rig.presented(pick.getAnimalCropAge(ref));
   await f.attachRecoveredResources(replacement,{cropGroups:[{ref,group:replacement.group}]});
   attached=true;

   if(!beforeReady){
    await assert.rejects(f.authority.checkHeldDraw(loss.lossHoldId+1,hold,route),/Missing submitted/);
    assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held Shield strike/);
    await f.authority.checkHeldDraw(loss.lossHoldId,hold,route);
   }
   assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
   if(beforeReady){
    const value=await tick(interrupted.substepRemainingSeconds??interrupted.remainingSeconds,1);
    const retry=expires();
    assert(retry);
    assert.notEqual(retry.resources.ticket,expiry.resources.ticket);
    assert.equal(retry.resources.preparedWorkdayShield.end,reservation.end);
    assert.equal(value.centerMotionPublication.worldBoundary.effectiveTime,reservation.end);
    await settle(retry.packet.presented);
    const frame=replacement.host.inspect().nativeRouteFrame;
    assert.equal(frame.worldBoundary.ticket,retry.resources.ticket);
    assert.equal(frame.bindings.find(row=>row.nativeAnimalCrop?.kind===27).nativeAnimalCrop.bodyId,ref.bodyId);
    assert.deepEqual(JSON.parse(value.snapshot).spells,[]);
   }
   const events=[];
   for(let i=0;i<100&&!events.some(e=>e.attackId===animal.attackId);i++)events.push(...(await tick()).events);
   const outcomes=events.filter(e=>e.attackId===animal.attackId);
   assert.equal(outcomes.length,1);
   assert.equal(outcomes[0].type,'AnimalLogicalMiss');
   assert.equal(outcomes[0].reason,'shield-expired');
   const gate=state=>state.structures.find(s=>s.id==='structure-7');
   assert.deepEqual(gate(f.snapshot()),gate(before));
   assert.equal(f.snapshot().plants.find(p=>p.id===target.id).attackHits,target.attackHits);
   assert.deepEqual(f.faults,[]);
  }finally{
   stop?.abort();
   rig?.close();
   await f?.close();
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
  }
 });
}
