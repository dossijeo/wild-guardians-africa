import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {pendingGateDrawSample} from '../src/world/native-gate-motion-resources.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush,pair} from './helpers/remote-webgpu-fixture.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {sameNativeWorldBoundary} from '../src/world/native-world-boundary.js';

const raw=gunzipSync(readFileSync(new URL('./fixtures/desierto983-collapsing-center-two-closing-gates.json.gz',import.meta.url))).toString();
const state=JSON.parse(raw),saved=savedNativeAuthorityOptions(raw);
const cut=state.workerNativeAuthorityCheckpoint.refugeReturn;
const manifest={epoch:'desert-return-disk-gates',chunks:saved.chunkKeys.map(key=>{
 const [cx,cz]=key.split(',').map(Number);
 return {cx,cz,revision:1};
})};
const advances=()=>({kind:'advance',seconds:.05,steps:1,nightFastForward:false});

for(const committed of [false,true])for(const claimFirst of [true,false])test(`cold closing motors recover ${committed?'after GO':'with READY held'} when ${claimFirst?'the hold is requested first':'Draw retires first'}`,{timeout:25000},async()=>{
 let abandoned,retry,claim,result,replacement,releaseReady,motorGroups;
 const world=await nativeProductionAuthority(state,{...saved,qualifyFarmFlee:true,qualifyAnimalCrop:true,getTerrainManifest:()=>manifest,
  onPrepare(record){
   if(record.kind==='center-ruin')record.retainedGateGroups=motorGroups??retry.gateGroups;
  },
  onReady(record,{signal}){
   if(record.kind!=='gate-motion')return;
   if(abandoned){retry=record;return;}
   abandoned=record;
   return new Promise(resolve=>{releaseReady=resolve;signal.addEventListener('abort',resolve,{once:true});});
  }});
 const advance=()=>world.command(advances());
 const settle=async pending=>{
  let done=false;Promise.resolve(pending).finally(()=>{done=true;}).catch(()=>{});
  await untilProduction(world,()=>done,{publish:false});return pending;
 };
 try{
  assert(world.authority.verifyNativeBootstrap(saved.nativeBootstrap));
  const prefix=await settle(advance());
  assert.equal(prefix.elapsed,cut.at);
  assert.equal(prefix.centerMotionPublication.kind,26);
  const acquiredRoute=()=>world.records.find(record=>record.kind==='animal-crop-route'&&record.committed);
  await untilProduction(world,()=>!!acquiredRoute(),{publish:false});
  const source=acquiredRoute();
  await world.present();await source.packet.presented;
  const pending=advance();pending.catch(()=>{});
  await untilProduction(world,()=>!!abandoned,{publish:false});
  const sourceWorld=source.acquiredReference.worldBoundary;
  if(committed){
   releaseReady();
   for(let i=0;i<1500&&!abandoned.committed;i++){
    await new Promise(resolve=>setImmediate(resolve));await world.host.idle();
   }
   assert(abandoned.committed);
   await world.host.idle();
   assert.equal(world.host.inspect().nativeRouteFrame.worldBoundary.ticket,sourceWorld.ticket);
  }
  const heldWorld=committed?abandoned.resources.worldBoundary:sourceWorld;
  const hold=()=>world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  if(claimFirst){claim=hold();claim.catch(()=>{});}
  world.gpu.device.destroy();world.retireResourceEndpoint();
  if(!claimFirst){
   await untilProduction(world,()=>world.authority.nativeIntentControlStatus().current?.drained===true,{publish:false});
   claim=hold();claim.catch(()=>{});
  }
  const receipt=await claim;
  result=await pending;
  assert.equal(result.sequence,prefix.sequence+1);
  assert.equal(result.elapsed,cut.at);
  assert.equal(result.stepsExecuted,0);
  assert.deepEqual(result.gateMotionRecoveryCut,{version:1,holdId:30,worldBoundary:heldWorld,remainingSeconds:.05});
  assert.equal(result.events.length,0);
  assert.deepEqual(JSON.parse(result.snapshot).structures,state.structures);
  assert.deepEqual(JSON.parse(result.snapshot).raid.animals[0],state.raid.animals[0]);
  assert.throws(()=>world.authority.execute({...advances(),sequence:result.sequence+1}),/held for visual recovery/);
  assert.equal(abandoned.committed,committed);
  if(!committed)assert(abandoned.aborted);
  await assert.rejects(abandoned.packet.presented);
  const retirement=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(retirement.terminal&&retirement.callbacksSettled);
  const route=await world.authority.terminalWorkerRoute();
  const member={kind:26,actorId:source.acquiredReference.actorId};
  assert.deepEqual(route,committed?{version:2,gateMotion:true,members:[member]}:member);
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeAnimalCropVersion:1}},
   {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:q}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,receipt,route);
  const {execution}=committed?q.members[0]:q;
  const ref=execution.binding.reference;
  assert.deepEqual(ref,source.acquiredReference);
  assert.equal(execution.executedThrough,cut.at);
  replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,semantic:'relative',epoch:cut.at,
   nativeAnimalCrop:ref,resourceEnd:nativeClockResourceEnd(cut.at,ref.endTime)});
  const metadata={nativeWorldBoundary:heldWorld,
   clock:{version:1,epoch:0,elapsed:cut.at,safeUntil:cut.at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  assert.throws(()=>world.authority.resumeNativeIntentProduction(receipt),/Replacement has not submitted/);
  if(committed){
   assert(sameNativeWorldBoundary(q.gateMotion.worldBoundary,heldWorld));
   assert.deepEqual(q.gateMotion.gates.map(gate=>Array.from(gate.rows)),abandoned.resources.gates.map(gate=>Array.from(gate.rows)));
   const decoded=await readClientAssignment(q);
   assert.deepEqual(decoded.gateMotion,q.gateMotion);
   const offWorld=structuredClone(q);offWorld.gateMotion.worldBoundary.ticket++;
   await assert.rejects(readClientAssignment(offWorld),/Native gate proposal world mismatch/);
   const {client}=replacement;
   motorGroups=q.gateMotion.gates.map(gate=>{
    const buffer=client.device.createBuffer({size:16,usage:72});
    client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
    client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:gate.startTime,
     resourceEnd:nativeClockResourceEnd(gate.startTime,gate.endTime),nativeGate:{gateId:gate.gateId,worldBoundary:heldWorld}});
    return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   });
   for(const keep of motorGroups){
    const missing=assert.rejects(replacement.frame(0,metadata,[replacement.group,keep]),/bound worker clock/);
    await flush();await replacement.host.idle();replacement.host.present();await missing;
    await assert.rejects(world.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
   }
  }
  const shot=replacement.frame(0,metadata,[replacement.group,...(motorGroups??[])]);
  shot.catch(()=>{});await flush();await replacement.host.idle();
  await assert.rejects(world.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
  replacement.host.present();await shot;
  const proof=await world.authority.checkHeldDraw(30,receipt,route);
  assert.equal((committed?proof.members[0]:proof).relativeTime,0);
  if(committed){
   assert.deepEqual(proof.gateMotorSamples.map(row=>row.gateElapsed),[cut.at,cut.at]);
   const presented=async groups=>{
    const packet=replacement.frame(0,metadata,[replacement.group,...groups]);packet.catch(()=>{});
    await flush();await replacement.host.idle();replacement.host.present();return packet;
   };
   await presented(motorGroups.slice(0,1));
   await assert.rejects(world.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
   assert.throws(()=>world.authority.resumeNativeIntentProduction(receipt),/Replacement has not submitted/);
   await presented(motorGroups);
   const renewed=await world.authority.checkHeldDraw(30,receipt,route);
   assert.deepEqual(renewed.gateMotorSamples,proof.gateMotorSamples);
  }
  assert.throws(()=>world.authority.resumeNativeIntentProduction(receipt),/Replacement has not submitted/);
  await world.attachRecoveredResources(replacement,{cropGroups:[{ref,group:replacement.group}]});
  assert.equal(world.authority.resumeNativeIntentProduction(receipt),true);
  const resumed=await settle(advance());
  if(committed)assert.equal(retry,undefined);
  else assert(retry.committed&&retry.resources.worldBoundary.ticket>abandoned.resources.worldBoundary.ticket);
  assert.equal(resumed.elapsed,cut.at+.02+.02+.01);
  const replacementFrame=replacement.host.inspect().nativeRouteFrame;
  assert.equal(replacementFrame.clockElapsed,cut.at);
  assert.equal(replacementFrame.bindings.find(row=>row.nativeAnimalCrop).nativeAnimalCrop.bodyId,ref.bodyId);
  assert.deepEqual(replacementFrame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),cut.motors.map(row=>Number(row.id.split('-').at(-1))));
  const ruined=[];
  let next=resumed;
  for(let i=0;i<20&&JSON.parse(next.snapshot).structures.some(row=>row.gate&&row.gateOpen>0);i++){
   next=await settle(advance());await world.present();
   ruined.push(...next.events.filter(row=>row.type==='StructureRuined'));
  }
  assert.deepEqual(JSON.parse(next.snapshot).structures.filter(row=>row.gate).map(row=>row.gateOpen),[0,0]);
  assert.deepEqual(ruined.map(row=>row.targetId),['structure-1000002']);
  const ruin=world.records.find(row=>row.kind==='center-ruin'&&row.committed);
  assert.deepEqual(ruin.resources.nativeCenterRuin.retainedGateIds,cut.motors.map(row=>Number(row.id.split('-').at(-1))));
  assert.deepEqual(world.faults,[]);
 }finally{await world.close();if(replacement){replacement.client.dispose();await replacement.host.dispose();}}
});

for(const committed of [false,true])test(`an unattended enclosure recovers ${committed?'after GO before the first draw':'with READY held before GO'}`, {timeout:30000}, async()=>{
 const input=gunzipSync(readFileSync(new URL('./fixtures/desierto712-enclosure-before-home.json.gz',import.meta.url))).toString();
 const initial=await nativeProductionAuthority(deserialize(input),{...savedNativeAuthorityOptions(input),emptyBeastPhysics:true,drawFarmGate:true});
 const opening=state=>state.structures.find(gate=>gate.id==='structure-7').gateOpen;
 async function settle(world,pending){
  let done=false;Promise.resolve(pending).finally(()=>{done=true;}).catch(()=>{});
  await untilProduction(world,()=>done,{publish:false});
  return pending;
 }
 let disk;
 try{
  for(let i=0;i<180;i++){
   const result=await settle(initial,initial.command({...advances(),steps:4}));
   const state=JSON.parse(result.snapshot);
   if(state.workers[0].status!=='home'||!(opening(state)>0&&opening(state)<1))continue;
   disk=prepareWorkerCheckpoint(initial.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),
    {slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   break;
  }
  assert(disk?.saved);
 }finally{await initial.close();}

 const restored=serialize(disk.state),options=savedNativeAuthorityOptions(restored),previous=deserialize(restored);
 const terrainManifest={epoch:'desert-enclosure-closing',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);
  return {cx,cz,revision:1};
 })};
 let motor,releaseReady,replacement,retry;
 const world=await nativeProductionAuthority(previous,{...options,emptyBeastPhysics:true,drawFarmGate:true,getTerrainManifest:()=>terrainManifest,
  onReady(record,{signal}){
   if(record.kind!=='gate-motion')return;
   if(motor){retry=record;return;}
   motor=record;
   return new Promise(resolve=>{releaseReady=resolve;signal.addEventListener('abort',resolve,{once:true});});
  }});
 try{
  assert(world.authority.verifyNativeBootstrap(options.nativeBootstrap));
  const pending=world.command(advances());pending.catch(()=>{});
  await untilProduction(world,()=>!!motor,{publish:false});
  if(committed){
   releaseReady();
   for(let i=0;i<1500&&!motor.committed;i++){
    await new Promise(resolve=>setImmediate(resolve));await world.host.idle();
   }
  }
  assert.equal(motor.committed,committed);
  assert.equal(world.host.inspect().nativeRouteFrame,null);
  const held=committed?motor.resources.worldBoundary:null;
  const claim=()=>world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  const hold=committed?claim():null;hold?.catch(()=>{});
  world.gpu.device.destroy();world.retireResourceEndpoint();
  if(!committed)await untilProduction(world,()=>world.authority.nativeIntentControlStatus().current?.drained===true,{publish:false});
  const receipt=await (hold??claim()),result=await pending;
  assert.deepEqual(result.gateMotionRecoveryCut,{version:1,holdId:30,worldBoundary:held,remainingSeconds:.05,
   ...(committed?{}:{pendingAt:previous.elapsed})});
  assert.equal(result.elapsed,previous.elapsed);
  assert.equal(result.stepsExecuted,0);
  assert.deepEqual(result.events,[]);
  assert.equal(opening(JSON.parse(result.snapshot)),opening(previous));
  if(!committed)assert(motor.aborted);
  await assert.rejects(motor.packet.presented);
  const retirement=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(retirement.terminal&&retirement.callbacksSettled);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,[committed?'gateMotion':'pendingGateMotion']:true,members:[]});
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({}, {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,receipt,route);
  const decoded=await readClientAssignment(source,{nativeWorkerLifecycle:true});
  const foreign=structuredClone(source);
  if(committed){
   assert.deepEqual(decoded.gateMotion,source.gateMotion);
   assert.equal(source.gateMotion.previousWorldBoundary,null);
   foreign.gateMotion.previousWorldBoundary={...held,authorityEpoch:'other'};
   await assert.rejects(readClientAssignment(foreign),/exact predecessor world/);
  }else{
   assert.deepEqual(decoded.pendingGateMotion,source.pendingGateMotion);
   assert.deepEqual(source.pendingGateMotion.proposal,motor.resources);
   foreign.pendingGateMotion.proposal.phase='committed';
   await assert.rejects(readClientAssignment(foreign,{nativeWorkerLifecycle:true}),/differ from their predecessor/);
  }
  const at=previous.elapsed,metadata={nativeWorldBoundary:held,clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  const frame=async(groups,sample)=>{
   const sent=replacement.frame(0,{...metadata,...(sample?{recoveredPendingGateMotion:sample}:{})},groups);
   sent.catch(()=>{});await flush();await replacement.host.idle();replacement.host.present();return sent;
  };
  await assert.rejects(frame([replacement.group]),/bound worker clock/);
  await assert.rejects(world.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
  const groups=source.gateMotion?.gates.map(gate=>{
   const {client}=replacement,buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:gate.startTime,
    resourceEnd:nativeClockResourceEnd(gate.startTime,gate.endTime),nativeGate:{gateId:gate.gateId,worldBoundary:held}});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  })??[replacement.group];
  const sample=source.pendingGateMotion?pendingGateDrawSample(source.pendingGateMotion):null;
  if(sample){
   const wrong=structuredClone(sample);wrong.gates[0].opening=0;
   await assert.rejects(frame(groups,wrong),/bound worker clock/);
   await assert.rejects(world.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
  }
  await frame(groups,sample);
  const proof=await world.authority.checkHeldDraw(30,receipt,route);
  assert.deepEqual(proof.members,[]);
  if(committed)assert.deepEqual(proof.gateMotorSamples.map(row=>[row.nativeGate.gateId,row.gateElapsed]),[[7,at]]);
  else assert.deepEqual(proof.pendingGateMotion,sample);
  assert.throws(()=>world.authority.resumeNativeIntentProduction(receipt),/Replacement has not submitted/);
  await world.attachRecoveredResources(replacement);
  assert.equal(world.authority.resumeNativeIntentProduction(receipt),true);
  const resumed=await settle(world,world.command(advances()));
  if(committed)assert.equal(retry,undefined);
  else assert(retry.committed&&retry.resources.worldBoundary.ticket>motor.resources.worldBoundary.ticket);
  assert.equal(resumed.elapsed,at+.02+.02+.01);
  assert.equal(resumed.stepsExecuted,1);
  assert(opening(JSON.parse(resumed.snapshot))<opening(previous));
  assert.deepEqual(world.faults,[]);
 }finally{await world.close();if(replacement){replacement.client.dispose();await replacement.host.dispose();}}
});
