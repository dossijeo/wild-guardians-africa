import {createConfirmedTimelinePump} from '../src/rendering/confirmed-timeline-pump.js';
import {createConfirmedHistoricalMotionGroup} from '../src/rendering/confirmed-historical-motion-group.js';
import {createConfirmedPresentationClock} from '../src/rendering/confirmed-presentation-clock.js';
import {createConfirmedPresentationStream} from '../src/rendering/confirmed-presentation-stream.js';
import {normalizeConfirmedAnimalPose,validateConfirmedAnimalPose} from '../src/rendering/confirmed-animal-pose.js';
import {createWebGpuAnimalRoster} from '../src/rendering/webgpu-animal-roster.js';
import {BeastCombatPhysics} from '../src/rendering/beast-combat-physics.js';
import {prepareAnimalClips} from '../src/rendering/animal-actions.js';
import {ANIMAL_ACTIONS} from '../src/simulation/animal-actions-data.js';
import {createPresentationRecoveryJournal} from '../src/simulation/presentation-recovery-journal.js';
import {copyNativeAnimalCropProposal,sameNativeAnimalCropReference} from '../src/world/native-animal-crop-resource.js';
import {sameNativeWorldBoundary} from '../src/world/native-world-boundary.js';
import {Scene} from 'three';

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {confirmedAnimalPoses} from '../src/rendering/confirmed-animal-poses.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {loadAuthoredCenterTemplates} from '../src/simulation/authored-center-templates.js';
import {copyRecoveredGuardianFall,sameGuardianPendingRequest} from '../src/world/native-guardian-fall-recovery.js';
import {actorAsset} from './helpers/actor-geometry.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

for(const [phase,holdFirst,shieldLoss,desert,queuedTutorial,shieldAtExit,waitForRoute,shieldAtContact] of [
 ['before-impact',false],['falling',false],['rolling',false],['recovering',false],['recovery-exit',false],['recovery-exit',true],
 ['falling',false,'in READY'],['falling',false,'after GO'],['falling',false,'after submit'],
 ...['before-impact','falling','rolling','recovering','recovery-exit'].map(phase=>[phase,false,null,true]),
 ...['before-impact','falling','rolling','recovering'].flatMap(phase=>
  ['in READY','after GO','after submit'].map(cut=>[phase,false,cut,true])),
 ['falling',false,'after GO',true,false,false,false,true],
 ['recovering',false,'after GO',true,true],
 ['recovering',false,'in READY',true,false,true],
 ['recovery-exit',false,'after GO',true,false,true],
 ['recovery-exit',false,'after submit',true,false,true],
 ['recovery-exit',false,'after GO',true,false,true,true]
])
test(`the held Guardian fall in ${phase} in ${desert?'Desert':'Savanna'} replays and resumes after the skinned submit (${shieldLoss?`Shield ${shieldLoss}`:holdFirst?'hold first':'retirement first'}${queuedTutorial?', tutorial in flight':''}${shieldAtExit?', expiry at exit':''}${waitForRoute?', route unavailable':''}${shieldAtContact?', expiry at contact':''})`,{timeout:20000},async()=>{
 const fixture=desert?(shieldLoss?'desierto712-d1-guardian-shield-acquired-strike':'desierto712-d1-guardian-crop-acquired-strike'):
  'sabana714-d2-before-hyena-paid-crop-raid';
 const file=gunzipSync(readFileSync(new URL(`./fixtures/${fixture}.json.gz`,import.meta.url))).toString();
 const initial=deserialize(file);
 // Let the real clock expire this Shield in each phase of the restored actor's fall.
 if(desert&&shieldLoss){
  const duration={'before-impact':.15,falling:shieldAtContact ? .25 : .85,rolling:6.1,recovering:9}[phase];
  initial.spells[0].remaining=shieldAtExit?12.05:duration;
 }
 const source=desert&&shieldLoss?serialize(initial):file;
 const beforeImpact=phase==='before-impact',exiting=phase==='recovery-exit';
 let state=deserialize(source),active,journal,roster,stream,clock,draw,ports,initialPrepared=false,retiredAttempt;
 let awaitingSuccessor=false,successor,releaseSuccessor,rig,shieldDue,oldDrawBoundary,heldShield,shieldHold,interrupted;
 let restorePlanner,waitedAt;
 const ordinaryPhysicsStep=BeastCombatPhysics.prototype.step;
 const loss={forLostDraw:true,lossHoldId:60};
 const options=savedNativeAuthorityOptions(source);
 if(shieldAtExit)options.chunkKeys=[...new Set([...options.chunkKeys,...Array.from({length:6},(_,cx)=>`${cx},-2`)])];
 const shieldAuthority=shieldLoss?{
  nativeWorkerLifecycle:true,drawCropCohort:true,
  getTerrainManifest:()=>manifest,
  onCommit(record,data){
   if(record.kind.startsWith('animal-crop-'))rig.commit(data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding,data);
  },
  async onReady(record){
   if(shieldLoss!=='in READY'||record.resources.kind!==4||heldShield)return;
   heldShield=record;
   shieldHold=(async()=>{
    f.gpu.device.destroy();
    f.retireResourceEndpoint();
    const hold=await f.authority.quiesceNativeIntentProduction(loss);
    await f.host.dispose();
    const retired=await f.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
    assert(retired.terminal&&retired.callbacksSettled);
    return hold;
   })();
   shieldHold.catch(()=>{});
  }
 }:{};
 const manifest={epoch:'guardian-shield-expiry',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);
  return {cx,cz,revision:1};
 })};
 const f=await nativeProductionAuthority(state,{...options,...shieldAuthority,async onPrepare(record,{signal}={}){
  if(exiting&&initialPrepared&&!awaitingSuccessor&&record.kind==='animal-crop-route'){
   retiredAttempt=record;
   if(!signal.aborted)return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  }
  if(shieldLoss&&record.kind.startsWith('animal-crop-')){
   const snapshot=shieldAtExit&&!interrupted&&!waitForRoute?state:f.snapshot();
   rig??=await originalRig(snapshot,manifest);
   rig.update(snapshot);
   await rig.prepare(record.resources,signal);
  }
  initialPrepared=true;
  if(!awaitingSuccessor||successor||record.kind!=='animal-crop-route')return;
  successor=record;return new Promise(resolve=>{releaseSuccessor=resolve;});
 }});
 const session='guardian-fall-replay',publication=result=>({...result,kind:'result',session});
 async function advance(){
  const result=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  state=JSON.parse(result.snapshot);
  journal?.append(publication(result),true);
  if(shieldLoss){
   for(const key of result.residency?.missing??[])f.command({kind:'addChunk',key});
   rig?.update(state);
   await f.present();
  }else assert.deepEqual(result.residency?.missing??[],[]);
  await f.present();
  return result;
 }
 async function settle(op){
  let settled=false;
  op.finally(()=>settled=true).catch(()=>{});
  for(let i=0;i<500&&!settled;i++)await f.present();
  assert(settled);
  return op;
 }
 const fetchBefore=globalThis.fetch;
 const fetchAsset=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
 try{
  if(waitForRoute)BeastCombatPhysics.prototype.step=function(game,dt){
   const actor=game.raid?.animals[0],recovering=actor&&this.entries.get(actor.id)?.recovery;
   ordinaryPhysicsStep.call(this,game,dt);
   if(recovering&&!this.entries.has(actor.id)&&!restorePlanner){
    const planner=this.world.nav.intentTaskPlanner,original=planner.planAttackCrop;
    planner.planAttackCrop=(state,animal)=>{
     assert.equal(animal,actor);
     assert.deepEqual(state.spells,[]);
     waitedAt=state.elapsed;
     return {status:'occupied'};
    };
    restorePlanner=()=>{planner.planAttackCrop=original;};
   }
  };
  globalThis.fetch=fetchAsset;
  try{await f.authority.enableBeastPhysics(undefined,{allowEmpty:true,structureTemplates:await loadAuthoredCenterTemplates(state)});}
  finally{globalThis.fetch=fetchBefore;}
  if(desert){
   await untilProduction(f,()=>f.records[0]?.committed&&f.host.inspect().nativeRouteFrame?.bindings[0]?.nativeAnimalCrop?.restore);
   state=JSON.parse(f.command({kind:'snapshot'}).snapshot);
  }else{
   for(let step=0;step<400&&!(state.raid?.animals[0]?.status==='walking'&&f.records[0]?.committed);step++)await advance();
  }
  if(desert&&shieldLoss)shieldDue=state.elapsed+state.spells[0].remaining;
  else if(shieldLoss){
   while(state.elapsed<981.8-1e-8)await advance();
   const crop=state.plants.find(plant=>plant.id===state.raid.animals[0].targetId);
   const shield={kind:'castShield',id:'guardian-shield-replay',x:crop.x+12,z:crop.z};
   await settle(f.authority.prepareNativeStructureCommand(shield));
   const cast=await settle(f.structureCommand(shield));
   assert.equal(cast.value,true,cast.rejection);
   await settle(f.authority.finishNativeStructureCommand(shield));
   shieldDue=cast.elapsed+20;
   while(state.elapsed+.1<shieldDue-.75)await advance();
  }
  const animal=state.raid.animals[0],base=f.command({kind:'snapshot'});
  assert.equal(animal.status,shieldLoss||desert?'attacking':'walking');
  journal=createPresentationRecoveryJournal({strictBoundaries:true,incrementalSnapshots:true});
  journal.begin(base.sequence,publication(base));journal.confirm(base.sequence);
  const command={kind:'castAttack',id:'guardian-fall-replay',targetId:animal.id,x:animal.x,z:animal.z};
  globalThis.fetch=fetchAsset;
  try{await f.authority.prepareBeastAttack({...command,sequence:base.sequence+1});}
  finally{globalThis.fetch=fetchBefore;}
  const hit=f.command(command);
  assert.equal(hit.value,true,hit.rejection);
  journal.append(publication(hit),false);
  state=JSON.parse(hit.snapshot);
  const impactAt=state.raid.animals[0].magicImpact.impactAt;
  if(shieldLoss==='after GO'){
   const port=f.controlPort,post=port.postMessage.bind(port);
   port.postMessage=(message,...transfer)=>{
    if(message.type==='IntentMutationRelease'&&message.committed){
     port.postMessage=post;
     oldDrawBoundary=f.host.inspect().nativeRouteFrame.worldBoundary;
     f.host.setVisibility(true);
    }
    return post(message,...transfer);
   };
  }
  for(let step=0;(!beforeImpact||shieldLoss)&&step<150&&!active&&!interrupted;step++){
   const result=await advance(),pose=confirmedAnimalPoses(result,state).get(animal.id);
   if(result.pendingRuinRecoveryCut)interrupted=result;
   if(beforeImpact&&shieldLoss&&(!state.spells.length||interrupted))break;
   if((!shieldLoss||!state.spells.length||interrupted)&&pose&&(pose.visualTransition??state.raid.animals[0].magicDown?.phase)===phase)active=pose;
  }
  if(beforeImpact){
   assert(state.elapsed<impactAt);
   assert.equal(confirmedAnimalPoses(hit,state).has(animal.id),false);
  }else{
   assert(active);
   assert.equal(active.visualTransition??state.raid.animals[0].magicDown?.phase,phase);
  }
  if(exiting&&!shieldAtExit)assert(retiredAttempt&&!retiredAttempt.committed);
  let shieldRemoval;
  if(interrupted){
   const cut=interrupted.pendingRuinRecoveryCut,prepared=heldShield.resources.preparedWorkdayShield;
   assert.equal(cut.holdId,loss.lossHoldId);
   assert.deepEqual(cut.worldBoundary,prepared.previous);
   assert.equal(state.elapsed,prepared.boundary.effectiveTime);
   assert.deepEqual(state.spells,[prepared.shield.spell]);
   assert.equal(heldShield.committed,false);
  }else if(shieldLoss){
   shieldRemoval=f.records.find(record=>record.resources.kind===4&&record.committed);
   assert(shieldRemoval);
   assert.equal((shieldRemoval.resources.preparedWorkdayShield?.guardian??shieldRemoval.resources.nativeShieldCropExpiry).version,2);
   assert(Math.abs(shieldRemoval.commit.worldBoundary.effectiveTime-shieldDue)<1e-8);
   if(shieldAtContact){
    const prepared=shieldRemoval.resources.preparedWorkdayShield;
    assert(prepared.boundary.effectiveTime<impactAt&&impactAt<=prepared.end);
    assert.equal(state.elapsed,prepared.end);
   }
   if(shieldLoss==='after submit'){
    await settle(shieldRemoval.packet.presented);
    assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,shieldRemoval.commit.worldBoundary);
   }else{
    assert(oldDrawBoundary.ticket<shieldRemoval.resources.worldBoundary.ticket);
    assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,oldDrawBoundary);
   }
  }
  const at=state.elapsed;
  let queuedCommand;
  if(shieldLoss==='after GO'){
   let advanced=false;
   queuedCommand=Promise.resolve(f.command(queuedTutorial?{kind:'tutorialCommand',action:'update',narrating:'mechanic.first-raid'}:
    {kind:'advance',seconds:.05,steps:1,nightFastForward:false}));
   queuedCommand.then(()=>advanced=true,()=>advanced=true);
   await f.present();
   assert.equal(advanced,false);
  }
  const earlyHold=holdFirst?await f.authority.quiesceNativeIntentProduction({forLostDraw:true}):null;
  if(!interrupted){f.gpu.device.destroy();f.retireResourceEndpoint();await f.host.dispose();}
  const hold=interrupted?await shieldHold:earlyHold??await f.authority.quiesceNativeIntentProduction(shieldRemoval?loss:{forLostDraw:true});
  assert(hold);
  if(interrupted)assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Interrupted advance still owns native production/);
  else{
   const retirement=await f.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
   assert(retirement.terminal&&retirement.callbacksSettled);
  }
  if(queuedCommand||f.authority.needsCropWaveLossPublication(hold)){
   const held=queuedCommand?await queuedCommand:f.command({kind:'snapshot',nativeCropLossHold:loss.lossHoldId});
   assert.deepEqual(held.cropWaveRecoveryCut,{version:1,holdId:loss.lossHoldId,worldBoundary:shieldRemoval.commit.worldBoundary,
    remainingSeconds:queuedCommand&&!queuedTutorial ? .05 : 0,...(queuedTutorial?{retryCommand:true}:{})});
   assert.equal(held.elapsed,at);
   assert.deepEqual(confirmedAnimalPoses(held,JSON.parse(held.snapshot)).get(animal.id),active);
   journal.append(publication(held),false);
  }
  for(let i=0;!interrupted&&i<2;i++){
   const held=f.command({kind:'snapshot'}),snapshot=JSON.parse(held.snapshot);
   assert.equal(held.elapsed,at);
   assert.deepEqual(confirmedAnimalPoses(held,snapshot).get(animal.id),active);
   assert.equal(snapshot.raid.animals[0].hitsRemaining,animal.hitsRemaining);
   journal.append(publication(held),false);
  }
  assert.equal(f.authority.nativeIntentProductionStatus().phase,'suspended');
  const visible=deserialize(base.snapshot),scene=new Scene(),events=[],failures=[];
  let poses=new Map();
  clock=createConfirmedPresentationClock(visible.elapsed);
  stream=createConfirmedPresentationStream({port:{postMessage(){},start(){},close(){}},session,state:visible,
   initialSequence:base.sequence,presentationClock:clock,terrain:{ready:()=>true,confirm(){}},
   timeline:{replay:true,manualBoundaries:true,maxPublications:4,maxBytes:64*1024*1024},
   onPhysics(next){poses=next;},onConfirmed(message){events.push(...message.events);},onError:error=>failures.push(error.message)});
  const retained=journal.snapshot();
  for(const entry of retained.entries){stream.queueReplayBoundary(entry.publication);assert(stream.advanceNextTimelineBoundary());}
  stream.finishTimelineReplay();
  assert.equal(stream.status().sequence,retained.through);
  assert.equal(clock.elapsed,at);
  assert.deepEqual(events.filter(event=>event.type==='GuardianMagicHit'),hit.events.filter(event=>event.type==='GuardianMagicHit'));
  assert.deepEqual(poses.get(animal.id),active);
  const asset=await actorAsset('public'+ANIMAL_ACTIONS.animals[animal.species].url);
  roster=createWebGpuAnimalRoster({scene,state:visible,residency:{get:()=>null},confirmedClock:clock,
   assetBank:{async acquire(){return {model:asset.scene,clips:prepareAnimalClips(asset.animations),release(){}};},tick(){},dispose(){}},
   pipelineAdmission:{async prepare(){},async prepareTicket(){return {valid:()=>true};}},onError:error=>failures.push(error.message)});
  roster.setPoses(poses);roster.sync();
  let actor;
  for(let i=0;i<100&&!actor;i++){await new Promise(resolve=>setImmediate(resolve));actor=roster.get(animal.id);}
  assert.deepEqual(failures,[]);

  const route=await f.authority.terminalWorkerRoute(interrupted||shieldRemoval?loss:undefined);
  assert.deepEqual(route,{version:2,guardianFall:true,actorId:Number(animal.id.slice(7)),members:[]});
  ports=new MessageChannel();
  draw=await drawFixture({capabilities:{width:20,height:10,format:'rgba8unorm',nativeAnimalCropVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:60}});
  const {recoveredWorkerRoute:replacement}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',60,hold,route);
  const {guardianFall,worldBoundary}=replacement;
  if(shieldRemoval){
   assert.deepEqual(worldBoundary,shieldRemoval.commit.worldBoundary);
   assert.deepEqual(visible.spells,[]);
  }
  if(interrupted){
   assert.deepEqual(worldBoundary,interrupted.pendingRuinRecoveryCut.worldBoundary);
   assert.equal(visible.spells[0].id,heldShield.resources.nativeShield.spell.id);
  }
  if(beforeImpact){
   assert.equal(guardianFall.pose.active,false);
   assert.equal(guardianFall.impactAt,impactAt);
   assert.equal(guardianFall.pose.root[0],visible.raid.animals[0].x);
   assert.equal(guardianFall.pose.root[2],visible.raid.animals[0].z);
   assert.throws(()=>copyRecoveredGuardianFall({...guardianFall,at:impactAt},worldBoundary),/Invalid held Guardian fall/);
   assert.throws(()=>copyRecoveredGuardianFall({...guardianFall,pose:{...guardianFall.pose,active:true}},worldBoundary),/Invalid held Guardian fall/);
   assert.throws(()=>actor.restoreGuardianPrelude(guardianFall.pose,at+.05),/Invalid recovered Guardian pre-impact rig/);
   actor.restoreGuardianPrelude(guardianFall.pose,at);
   active=guardianFall.pose;
   assert.equal(actor.isPhysical(),false);
  }
  assert.deepEqual(guardianFall.pose,active);
  assert(actor?.root.visible&&actor.recoveredGuardianPoseCurrent(active));
  const expected=normalizeConfirmedAnimalPose(asset.scene,{...active,active:true}),bones=validateConfirmedAnimalPose(asset.scene,expected);
  const transform=node=>[...node.position.toArray(),...node.quaternion.toArray(),...node.scale.toArray()];
  assert.deepEqual(transform(actor.root),expected.root);
  assert.deepEqual(transform(asset.scene),expected.model);
  assert.equal(bones.length,21);
  assert.deepEqual(bones.map(transform),expected.bones.map(bone=>bone.transform));
  const meshes=[];actor.root.traverse(node=>{if(node.isSkinnedMesh&&node.visible)meshes.push(node);});
  assert.equal(meshes.length,4);
  for(const mesh of meshes){mesh.skeleton.update();assert(mesh.skeleton.boneMatrices.every(Number.isFinite));}
  assert.equal(guardianFall.phase,phase);
  assert.equal(guardianFall.body,f.records[0].acquiredReference.bodyId);
  assert.equal(guardianFall.quota,animal.hitsRemaining);
  assert.equal(replacement.publicationSequence,retained.through);
  if(exiting){
   if(waitForRoute){
    assert.equal(waitedAt,worldBoundary.effectiveTime);
    assert.equal(visible.raid.animals[0].targetId,null);
    assert.equal(guardianFall.pending,undefined);
    assert.equal(guardianFall.awaitingRoute,true);
    assert.throws(()=>copyRecoveredGuardianFall({...guardianFall,awaitingRoute:undefined},worldBoundary),/Invalid held Guardian fall/);
    assert.throws(()=>copyRecoveredGuardianFall({...guardianFall,at:guardianFall.at+.05},worldBoundary),/Invalid held Guardian fall/);
   }else if(shieldAtExit){
    assert.equal(guardianFall.pending.targetId,3);
    assert.equal(guardianFall.pending.bodyId,guardianFall.body);
    assert.equal(guardianFall.pending.requestSequence,guardianFall.revocation+1);
    assert.equal(guardianFall.at,worldBoundary.effectiveTime);
   }else assert(sameGuardianPendingRequest(guardianFall.pending,{
    ...retiredAttempt.resources.reference,authorityEpoch:worldBoundary.authorityEpoch,nativeSession:worldBoundary.nativeSession}));
   if(guardianFall.pending){
    assert.throws(()=>copyRecoveredGuardianFall({...guardianFall,pending:{...guardianFall.pending,bodyId:guardianFall.body+1}},worldBoundary),/Invalid held Guardian fall/);
    assert.throws(()=>copyRecoveredGuardianFall({...guardianFall,pending:undefined},worldBoundary),/Invalid held Guardian fall/);
   }
  }
  const altered=structuredClone(guardianFall);altered.pose.root[0]+=1;
  assert.throws(()=>roster.restoreGuardianInterruption(altered),/lost its recovered actor/);
  roster.restoreGuardianInterruption(guardianFall);
  const {client,host,pipeline}=draw,device=client.device;
  const skins=meshes.map(mesh=>{
   const values=mesh.skeleton.boneMatrices.slice(),buffer=device.createBuffer({size:values.byteLength,usage:72});
   return {values,buffer,group:device.createBindGroup({entries:[{binding:0,resource:{buffer}}]})};
  });
  const guardianPoseWitness=skins.map(({buffer,values})=>({id:buffer.__remoteGpuId,values}));
  const metadata={nativeWorldBoundary:worldBoundary,recoveredGuardianFall:guardianFall,guardianPoseWitness,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
  async function stage({badBytes=false,drawAll=true}={}){
   client.beginFrame(metadata);
   skins.forEach(({buffer,values},i)=>{
    const bytes=values.slice();if(badBytes&&i===0)bytes[0]+=1;
    device.queue.writeBuffer(buffer,0,bytes);
   });
   const encoder=device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[
    {view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);
   for(const {group} of (drawAll?skins:skins.slice(1))){pass.setBindGroup(0,group);pass.draw(3);}
   pass.end();device.queue.submit([encoder.finish()]);
   const pending=client.endFrame();pending.catch(()=>{});
   for(let i=0;i<100&&host.inspect().pendingSequence===null;i++){
    await new Promise(resolve=>setImmediate(resolve));await flush();await host.idle();
   }
   assert.notEqual(host.inspect().pendingSequence,null);
   return {pending};
  }
  for(const invalid of [{badBytes:true},{drawAll:false}]){
   const {pending}=await stage(invalid);host.present();await pending;
   await assert.rejects(f.authority.checkHeldDraw(60,hold,route),/Missing submitted/);
  }
  const {pending}=await stage();
  await assert.rejects(f.authority.checkHeldDraw(60,hold,route),/Missing submitted/);
  host.present();await pending;
  assert.deepEqual((await f.authority.checkHeldDraw(60,hold,route)).guardianFall,guardianFall);
  await f.attachRecoveredResources(draw);
  assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
  let continuedAt=at;
  if(waitForRoute){
   const waiting=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   const current=JSON.parse(waiting.snapshot);
   assert(Math.abs(waiting.elapsed-(at+.05))<1e-10);
   assert.equal(current.raid.animals[0].targetId,null);
   assert.equal(current.raid.animals[0].hitsRemaining,guardianFall.quota);
   assert.equal(waiting.events.some(event=>event.type==='GuardianMagicHit'),false);
   assert.equal(confirmedAnimalPoses(waiting,current).get(animal.id)?.visualTransition,'recovery-exit');
   continuedAt=waiting.elapsed;
   restorePlanner();
  }
  if(interrupted){
   const cut=interrupted.pendingRuinRecoveryCut;
   if(shieldAtExit)awaitingSuccessor=true;
   const retried=await settle(Promise.resolve(f.command({kind:'advance',
    seconds:cut.substepRemainingSeconds??cut.remainingSeconds,steps:1,nightFastForward:false})));
   await untilProduction(f,()=>f.records.some(record=>record.resources.kind===4&&record.committed));
   const removal=f.records.find(record=>record.resources.kind===4&&record.committed);
   assert.notEqual(removal.resources.ticket,heldShield.resources.ticket);
   assert.equal(removal.commit.worldBoundary.effectiveTime,heldShield.resources.preparedWorkdayShield.end);
   assert.deepEqual(JSON.parse(retried.snapshot).spells,[]);
   if(shieldAtExit){
    state=JSON.parse(retried.snapshot);
    assert.equal(state.raid.animals[0].targetId,'plant-3');
    assert.equal(confirmedAnimalPoses(retried,state).get(animal.id)?.visualTransition,'recovery-exit');
   }
   await settle(removal.packet.presented);
   assert.deepEqual(draw.host.inspect().nativeRouteFrame.worldBoundary,removal.commit.worldBoundary);
   continuedAt=retried.elapsed;
  }
  awaitingSuccessor=true;
  const resumed=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
  // The Desert save resumes through the fixed-size subticks at this clock.
  if(desert)assert(Math.abs(resumed.elapsed-(continuedAt+.05))<1e-10);
  else assert.equal(resumed.elapsed,continuedAt+.05);
  assert.equal(resumed.events.some(event=>event.type==='GuardianMagicHit'),false);
  assert.notDeepEqual(confirmedAnimalPoses(resumed,JSON.parse(resumed.snapshot)).get(animal.id),active);
  if(beforeImpact){
   assert(resumed.elapsed<impactAt);
   Object.assign(visible,JSON.parse(resumed.snapshot));clock.commit(visible.elapsed);
   const early=confirmedAnimalPoses(resumed,visible);
   assert.equal(early.has(animal.id),false);
   roster.setPoses(early);roster.sync();
   assert.equal(actor.recoveredGuardianPoseCurrent(active),false);
  }
  let published=resumed;
  let firstPhysicsAt=null;
  for(let i=0;i<150&&!successor;i++){
   published=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   if(beforeImpact){
    assert.equal(published.events.some(event=>event.type==='GuardianMagicHit'),false);
    if(firstPhysicsAt===null&&confirmedAnimalPoses(published,JSON.parse(published.snapshot)).get(animal.id)?.active)firstPhysicsAt=published.elapsed;
   }
   await f.present();
  }
  if(beforeImpact)assert(firstPhysicsAt>=impactAt&&firstPhysicsAt<=impactAt+.10);
  const ref=successor?.resources.reference;
  assert.equal(ref?.bodyId,guardianFall.body);
  const exit=confirmedAnimalPoses(published,JSON.parse(published.snapshot));
  assert.equal(exit.get(animal.id)?.visualTransition,'recovery-exit');
  Object.assign(visible,JSON.parse(published.snapshot));clock.commit(visible.elapsed);
  roster.setPoses(exit);roster.sync();
  assert(roster.guardianRecoveryExitPending(ref));
  assert.equal(roster.guardianRecoveryExitPending({...ref,bodyId:ref.bodyId+1}),false);
  for(let i=0;i<20&&roster.guardianRecoveryExitPending(ref);i++){
   const released=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   Object.assign(visible,JSON.parse(released.snapshot));clock.commit(visible.elapsed);
   roster.setPoses(confirmedAnimalPoses(released,visible));roster.sync();
  }
  assert.equal(roster.guardianRecoveryExitPending(ref),false);
  if(exiting||shieldAtExit){
   if(exiting)assert.equal(ref.requestSequence,guardianFall.revocation+1);
   if(retiredAttempt)assert.notEqual(ref.worldBoundary.ticket,retiredAttempt.resources.reference.worldBoundary.ticket);
   if(shieldAtExit)assert(ref.worldBoundary.ticket>worldBoundary.ticket);
   releaseSuccessor();
   await untilProduction(f,()=>successor.committed);
   assert.equal(successor.acquiredReference.requestSequence,ref.requestSequence);
   assert.equal(successor.acquiredReference.bodyId,guardianFall.body);
   if(retiredAttempt)assert.equal(retiredAttempt.committed,false);
  }
  assert.deepEqual([...draw.errors,...f.faults],[]);
 }finally{
  BeastCombatPhysics.prototype.step=ordinaryPhysicsStep;
  restorePlanner?.();
  releaseSuccessor?.();
  roster?.dispose();stream?.dispose();clock?.dispose();journal?.dispose();await f.close();rig?.close();
  draw?.client.dispose();await draw?.host.dispose();ports?.port1.close();ports?.port2.close();
 }
});

for(const [posture,desert,river=false] of [['entering',false],['walking',false],['attacking',false],['attacking',true],['walking',false,true],['attacking',false,true]])test(
 `Guardian impact hands the acquired ${posture} ${river?'River warthog':desert?'Desert warthog':'Savanna hyena'} through Rapier and back to the same native body`,async()=>{
 const file=river?'gran-rio712-shield-before-night':desert?'desierto712-d1-paid-gate-before-night':'sabana714-d2-before-hyena-paid-crop-raid';
 const source=gunzipSync(readFileSync(new URL(`./fixtures/${file}.json.gz`,import.meta.url))).toString();
 const options=savedNativeAuthorityOptions(source);
 // Include the northern edge of this raid fixture before the first route can acquire it.
 const fringe=desert?Array.from({length:6},(_,cx)=>`${cx},-2`):[];
 const manifest={epoch:'sheltered-guardian-impact',chunks:[...new Set([...options.chunkKeys,...fringe])].map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 const events=new Map(),requests=new Map(),acquired=[];
 let state=deserialize(source),rig,replacementRequested=false,poses=new Map(),sequence=-1;
 const surface=surfaceControl({
  getRig:()=>rig,getBoundary:()=>f.host.inspect().nativeRouteFrame.worldBoundary,
  async prepare(resources){
   const request=requests.get(resources.worldBoundary.ticket);
   request.prepared={at:state.elapsed,sequence,poses};
   rig??=await originalRig(state,manifest,{contention:'post-strike',onNativeCropInterrupted:surface.interrupt});
   await rig.prepare(resources);
  },
  readiness(){replacementRequested=true;}
 });
 const f=await nativeProductionAuthority(state,{...options,...(desert||river?{nativeWorkerLifecycle:true}:{}),getTerrainManifest:()=>manifest,
  onPrepare(record,opts){
   requests.set(record.resources.worldBoundary.ticket,{at:state.elapsed,poses,minSequence:record.minSequence,reference:record.resources.reference});
   return surface.prepare(record.resources,record.resources.reference.kind,opts);
  },
  onCommit(_record,data){
   const proof=data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding;
   rig.commit(proof,data);
   acquired.push(proof);
  }
 });
 function publish(reply){
  state=JSON.parse(reply.snapshot);
  sequence=reply.sequence;
  for(const event of reply.events)events.set(event.id,event);
  poses=confirmedAnimalPoses(reply,state);
  rig?.setPoses(poses);
  rig?.update(structuredClone(state));
  surface.publish(sequence);
 }
 async function advance(){
  const attack=state.raid?.animals[0]?.status==='attacking';
  const reply=await f.command({kind:'advance',seconds:desert&&!attack ? .05 : .025,steps:2,nightFastForward:desert&&!state.raid});
  for(const key of reply.residency?.missing??[])f.command({kind:'addChunk',key});
  publish(reply);
  await f.present();
  return reply;
 }
 const clock=()=>({...f.clock,elapsed:state.elapsed,safeUntil:state.elapsed,paused:true,segments:[]});
 const fetchAsset=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
 let outstanding;
 try{
  if(desert){
   f.command({kind:'setNavigationView',view:options.navigationView});
   for(const key of fringe)await f.command({kind:'addChunk',key});
  }
  const fetchBefore=globalThis.fetch;
  try{
   globalThis.fetch=fetchAsset;
   await f.authority.enableBeastPhysics(undefined,{allowEmpty:true,structureTemplates:await loadAuthoredCenterTemplates(state)});
  }finally{globalThis.fetch=fetchBefore;}
  const interruptStrike=posture==='attacking';
  const minimumAge=interruptStrike ? .15 : .35;
  for(let step=0;step<(interruptStrike?1600:500);step++){
   await advance();
   if(f.host.inspect().nativeRouteFrame?.bindings[0]?.relativeTime>minimumAge&&
      state.raid?.animals[0].status===posture)break;
  }
  const previousCount=acquired.length;
  assert.equal(previousCount,interruptStrike?2:1);
  const first=acquired.at(-1),animal=state.raid.animals[0],record=f.records.find(entry=>entry.acquiredReference?.worldBoundary.ticket===first.reference.worldBoundary.ticket),
   {worldBoundary}=first.reference,budget=animal.hitsRemaining;
  const balance=structuredClone(state.ledger.balance);
  assert.equal(first.reference.kind,interruptStrike?27:26);assert.equal(animal.species,desert||river?'warthog':'hyena');
  assert.equal(animal.status,posture);
  assert.equal(animal.targetId,desert||river?'plant-3':'plant-14');
  const gate=desert?state.structures.find(item=>item.gate===true):null;
  if(desert){assert(gate);assert.equal(gate.gateOpen,0);assert.equal(first.reference.purpose,undefined);}
  surface.adopting(first.reference);
  outstanding=f.frame(0,{nativeWorldBoundary:worldBoundary,clock:clock()},[record.cropGroup]);
  const obsolete=assert.rejects(outstanding,{code:'remote-frame-native-route-obsolete'});
  obsolete.catch(()=>{});
  for(let tick=0;tick<100&&f.host.inspect().pendingSequence===null;tick++)await new Promise(resolve=>setImmediate(resolve));
  assert.notEqual(f.host.inspect().pendingSequence,null);
  const command={kind:'castAttack',id:'paid-native-guardian',x:animal.x,z:animal.z,targetId:animal.id};
  const checkpoint=f.command({kind:'snapshot'}),previousFetch=globalThis.fetch;
  try{
   globalThis.fetch=fetchAsset;
   await f.authority.prepareBeastAttack({...command,sequence:checkpoint.sequence+1});
  }finally{globalThis.fetch=previousFetch;}
  const hit=f.command(command);publish(hit);
  assert.equal(hit.value,true);
  assert.equal(hit.saveAvailable,false);
  assert.deepEqual(hit.events.map(event=>event.type),['GuardianMagicHit','SpellActivated']);
  assert.equal(state.raid.animals[0].targetId,null);
  assert.equal(state.raid.animals[0].hitsRemaining,budget);
  assert.equal(state.raid.animals[0].magicHealth,desert||river?56:28);
  assert.deepEqual(state.ledger.balance,balance);
  if(gate)assert.deepEqual(state.structures.find(item=>item.id===gate.id),gate);
  assert.equal(rig.nativeCropLease(),null);
  assert.equal(surface.revision(),2);
  assert.equal(surface.adoptionWasInterrupted(),true);
  assert.equal(replacementRequested,true);
  await f.present();await obsolete;await f.client.whenFrameSettled();
  assert.equal(f.host.inspect().pendingSequence,null);
  const next=f.frame(0,{nativeWorldBoundary:worldBoundary,clock:clock()});
  await f.present();await next;
  assert.deepEqual(f.host.inspect().nativeRouteFrame.bindings,[]);
  const repeated=f.command(command);publish(repeated);
  assert.equal(repeated.value,false);assert.deepEqual(repeated.events,[]);
  assert.equal(state.commandIds.filter(id=>id===command.id).length,1);
  let ragdoll=false,checkedPending=false;
  for(let step=0;step<2200&&state.raid;step++){
   await advance();
   if(poses.get(animal.id)?.active&&poses.get(animal.id).visualTransition!=='recovery-exit')ragdoll=true;
   if(surface.waiting()){
    assert.equal(poses.get(animal.id)?.visualTransition,'recovery-exit');
    if(!checkedPending){
     const {reference}=Array.from(requests.values()).at(-1);
     assert.equal(rig.guardianRecoveryExitPending(reference),true);
     assert.equal(rig.guardianRecoveryExitPending({...reference,bodyId:reference.bodyId+1}),false);
     assert.equal(rig.guardianRecoveryExitPending({...reference,targetId:reference.targetId+1}),false);
     assert.equal(rig.guardianRecoveryExitPending({...reference,yaw:reference.yaw+.1}),false);
     checkedPending=true;
    }
   }
  }
  assert.equal(ragdoll,true);
  assert.equal(checkedPending,true);
  const successor=acquired[previousCount].reference,request=requests.get(acquired[previousCount].preparedReference.worldBoundary.ticket);
  assert.equal(successor.bodyId,first.reference.bodyId);
  assert.equal(successor.actorId,first.reference.actorId);
  assert.notEqual(successor.generation,first.reference.generation);
  const program=f.records.find(entry=>entry.resources.reference===request.reference).resources;
  assert.equal(program.rows[14],posture==='entering'?1:0);
  if(posture!=='entering')for(let i=14;i<program.rows.length;i+=16)assert.equal(program.rows[i],0);
  assert.equal(request.poses.get(animal.id).visualTransition,'recovery-exit');
  assert.equal(request.prepared.poses.has(animal.id),false);
  assert(request.prepared.at>request.at);
  assert(request.prepared.sequence>=request.minSequence);
  assert.equal(state.raid,null);
  if(gate)assert.deepEqual(state.structures.find(item=>item.id===gate.id),gate);
  assert.deepEqual(acquired.map(proof=>proof.reference.kind),
   [26,...(interruptStrike?[27]:[]),...Array.from({length:budget},()=>[26,27]).flat(),26]);
  assert(acquired.every(proof=>proof.reference.bodyId===first.reference.bodyId));
  const types=[...events.values()].map(event=>event.type);
  assert.equal(types.filter(type=>type==='GuardianMagicHit').length,1);
  assert.equal(types.filter(type=>type==='AnimalLogicalHit').length,budget);
  if(interruptStrike)assert(![...events.values()].some(event=>event.attackId===animal.attackId));
  assert.equal(types.filter(type=>type==='RaidEnded').length,1);
  assert.deepEqual(f.faults,[]);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{outstanding?.catch(()=>{});surface.close();rig?.close();await f.close();}
});

test('Guardian exhaustion leaves through the native Retreat without spending the remaining attack budget',async()=>{
 const source=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz',import.meta.url))).toString();
 const options=savedNativeAuthorityOptions(source),events=new Map(),acquired=[];
 const manifest={epoch:'sheltered-guardian-exhaustion',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 let state=deserialize(source),rig,poses=new Map(),retreatReady,releaseReady;
 const surface=surfaceControl({getRig:()=>rig,getBoundary:()=>f.host.inspect().nativeRouteFrame.worldBoundary,
  async prepare(resources){
   assert(!poses.has('animal-'+resources.reference.actorId));
   rig??=await originalRig(state,manifest,{onNativeCropInterrupted:surface.interrupt});
   await rig.prepare(resources);
  },readiness(){}
 });
 const f=await nativeProductionAuthority(state,{...options,getTerrainManifest:()=>manifest,
  onPrepare(record,opts){return surface.prepare(record.resources,26,opts);},
  onReady(record){if(record.resources.reference.purpose==='retreat'){
   retreatReady=record;
   return new Promise(resolve=>{releaseReady=resolve;});
  }},
  onCommit(_record,data){
   const proof=data.nativeAnimalCropRouteBinding;
   rig.commit(proof,data);acquired.push(proof);
  }
 });
 function publish(reply){
  state=JSON.parse(reply.snapshot);
  for(const event of reply.events)events.set(event.id,event);
  poses=confirmedAnimalPoses(reply,state);rig?.setPoses(poses);rig?.update(structuredClone(state));
  surface.publish(reply.sequence);
 }
 async function advance(){
  const reply=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  for(const key of reply.residency?.missing??[])f.command({kind:'addChunk',key});
  publish(reply);await f.present();
 }
 const fetchAsset=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
 async function withLocalAssets(action){
  const original=globalThis.fetch;
  try{globalThis.fetch=fetchAsset;return await action();}finally{globalThis.fetch=original;}
 }
 async function cast(id){
  const animal=state.raid.animals[0],current=f.command({kind:'snapshot'});
  const command={kind:'castAttack',id,targetId:animal.id,x:animal.x,z:animal.z};
  await withLocalAssets(()=>f.authority.prepareBeastAttack({...command,sequence:current.sequence+1}));
  const reply=f.command(command);assert.equal(reply.value,true,reply.rejection);publish(reply);
  return reply;
 }
 async function drawWithoutAnimal(worldBoundary){
  await f.present();
  const at=state.elapsed,sent=f.frame(0,{nativeWorldBoundary:worldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}});
  await f.present();await sent;assert.deepEqual(f.host.inspect().nativeRouteFrame.bindings,[]);
 }
 try{
  await withLocalAssets(async()=>f.authority.enableBeastPhysics(undefined,{allowEmpty:true,structureTemplates:await loadAuthoredCenterTemplates(state)}));
  for(let step=0;step<500&&!(acquired.length&&state.raid?.animals[0].status==='walking');step++)await advance();
  const animal=state.raid.animals[0],budget=animal.hitsRemaining;
  assert.equal(animal.status,'walking');assert.equal(budget,3);assert.equal(acquired.length,1);
  await cast('guardian-first-real-dose');
  assert.equal(state.raid.animals[0].magicHealth,28);
  await drawWithoutAnimal(acquired[0].reference.worldBoundary);
  for(let step=0;step<500&&!(acquired[1]&&state.elapsed>acquired[1].reference.worldBoundary.effectiveTime+.15);step++)await advance();
  const before=state.raid.animals[0],prior=acquired[1].reference;
  assert.equal(before.status,'walking');assert.equal(before.hitsRemaining,budget);
  const hit=await cast('guardian-exhausts-resistance'),after=state.raid.animals[0];
  assert.equal(hit.saveAvailable,false);
  assert.deepEqual(hit.events.map(event=>event.type),['GuardianMagicHit','AnimalRetreating','SpellActivated']);
  assert.equal(hit.events[1].reason,'magic-resilience-exhausted');
  assert.equal(after.magicHealth,0);assert.equal(after.hitsRemaining,budget);
  assert.equal(after.status,'retreating');assert.equal(after.targetId,null);
  assert.equal(rig.nativeCropLease(),null);
  const historical=createConfirmedHistoricalMotionGroup({animals:rig,getSupport:()=>null,diagnostics:true});
  assert.equal(historical.hasNativeCropOwner(),true);
  assert.equal(historical.certify(null,null),null);
  assert.equal(historical.lastRejection().reason,'animal-native-crop-owner');
  await drawWithoutAnimal(prior.worldBoundary);
  let ragdoll=false,checkedPending=false;
  for(let step=0;step<500&&!retreatReady;step++){
   await advance();
   if(poses.get(animal.id)?.active&&poses.get(animal.id).visualTransition!=='recovery-exit')ragdoll=true;
   const reference=f.records.at(-1)?.resources.reference;
   if(surface.waiting()&&reference?.purpose==='retreat'&&rig.guardianRecoveryExitPending(reference)){
    assert.equal(poses.get(animal.id).visualTransition,'recovery-exit');
    assert.equal(rig.guardianRecoveryExitPending({...reference,targetX:reference.targetX+1}),false);
    assert.equal(rig.guardianRecoveryExitPending({...reference,generation:prior.generation}),false);
    checkedPending=true;
   }
  }
  assert.equal(ragdoll,true);assert.equal(checkedPending,true);assert(retreatReady);
  const {reference,rows}=retreatReady.resources;
  assert.equal(reference.purpose,'retreat');assert.equal(reference.kind,26);
  assert.equal(reference.bodyId,prior.bodyId);assert.equal(reference.actorId,prior.actorId);
  assert.notEqual(reference.generation,prior.generation);
  assert.deepEqual([reference.targetX,reference.targetZ],[after.exit.x,after.exit.z]);
  const origin=[reference.x,reference.z,reference.yaw,reference.phase];
  assert.deepEqual([rows[1],rows[2],rows[4]],[reference.x,reference.z,reference.phase]);
  for(let step=0;step<3;step++)await advance();
  const held=state.raid.animals[0];
  assert.deepEqual([held.x,held.z,held.heading,held.motionPhase],origin);
  assert.equal(held.motionPhase,after.motionPhase);
  assert.equal(held.hitsRemaining,budget);assert.equal(acquired.length,2);
  releaseReady();
  await untilProduction(f,()=>retreatReady.committed&&f.host.inspect().nativeRouteFrame?.bindings.some(binding=>
   binding.nativeAnimalCrop?.purpose==='retreat'));
  const first=f.host.inspect().nativeRouteFrame.bindings.filter(binding=>binding.nativeAnimalCrop?.purpose==='retreat');
  assert(first.length>0);assert(first.every(binding=>binding.relativeTime===0));
  for(let step=0;step<1400&&state.raid;step++)await advance();
  assert.equal(state.raid,null);
  await drawWithoutAnimal(acquired[2].reference.worldBoundary);
  assert.equal(historical.hasNativeCropOwner(),false);
  assert.deepEqual(acquired.map(item=>item.reference.purpose),[undefined,undefined,'retreat']);
  const types=[...events.values()].map(event=>event.type);
  assert.equal(types.filter(type=>type==='AnimalRetreating').length,1);
  assert.equal(types.filter(type=>type==='RaidEnded').length,1);
  assert.equal(types.filter(type=>type==='GuardianMagicHit').length,2);
  assert(!types.some(type=>type==='AnimalLogicalHit'||type==='AnimalLogicalMiss'));
  assert.deepEqual(f.faults,[]);assert.deepEqual(f.host.inspect().errors,[]);
 }finally{releaseReady?.();surface.close();rig?.close();await f.close();}
});

for(const [target,fixture,shieldRemains] of [
 ['Savanna center','sabana714-d5-center-acquired-strike'],
 ['Desert crop','desierto712-d1-guardian-crop-acquired-strike'],
 ['Desert crop with active Shield','desierto712-d1-guardian-shield-acquired-strike',true]
])test(`Guardian cancels a disk-restored ${target} strike without issuing its completed-strike receipt`,async()=>{
 const file=gunzipSync(readFileSync(new URL(`./fixtures/${fixture}.json.gz`,import.meta.url))).toString();
 const initial=deserialize(file),animal=initial.raid.animals[0];
 if(shieldRemains)initial.spells[0].remaining=19;
 const options=savedNativeAuthorityOptions(shieldRemains?serialize(initial):file);
 if(shieldRemains)options.chunkKeys=[...new Set([...options.chunkKeys,...Array.from({length:6},(_,cx)=>`${cx},-2`)])];
 let held,release;
 const f=await nativeProductionAuthority(initial,{...options,onReady(record){
  if(record.kind!=='animal-crop-strike'||held)return;
  held=record;
  return new Promise(resolve=>{release=resolve;});
 }});
 const fetchAsset=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
 const events=[];
 async function advance(){
  const result=await f.command({kind:'advance',seconds:shieldRemains ? .05 : .02,steps:2,nightFastForward:false});
  events.push(...result.events);
  for(const key of result.residency?.missing??[])f.command({kind:'addChunk',key});
  await f.present();
 }
 try{
  const fetchBefore=globalThis.fetch;
  try{
   globalThis.fetch=fetchAsset;
   await f.authority.enableBeastPhysics(undefined,{allowEmpty:true,structureTemplates:await loadAuthoredCenterTemplates(initial)});
  }finally{globalThis.fetch=fetchBefore;}
  const command={kind:'castAttack',id:'guardian-restored-strike',targetId:animal.id,x:animal.x,z:animal.z};
  await untilProduction(f,()=>held);
  assert.equal(held.committed,false);
  const pending=f.command({kind:'snapshot'}),pendingState=JSON.parse(pending.snapshot);
  globalThis.fetch=fetchAsset;
  try{assert.equal(await f.authority.prepareBeastAttack({...command,sequence:pending.sequence+1}),false);}
  finally{globalThis.fetch=fetchBefore;}
  const early=f.command(command),unchanged=JSON.parse(early.snapshot);
  assert.equal(early.value,false);
  assert.deepEqual(early.events,[]);
  assert.deepEqual(unchanged.raid,pendingState.raid);
  assert.deepEqual(unchanged.ledger,pendingState.ledger);
  assert(!unchanged.commandIds.includes(command.id));

  release();
  await untilProduction(f,()=>f.records[0]?.committed&&f.host.inspect().nativeRouteFrame?.bindings[0]?.nativeAnimalCrop?.restore);
  const [restored]=f.records;
  assert.equal(restored.acquiredReference.restore.attackId,Number(animal.attackId.slice(7)));
  const worldBoundary=restored.acquiredReference.worldBoundary;
  const at=f.command({kind:'snapshot'});
  const originalFetch=globalThis.fetch;
  try{
   globalThis.fetch=fetchAsset;
   await f.authority.prepareBeastAttack({...command,sequence:at.sequence+1});
  }finally{globalThis.fetch=originalFetch;}
  const hit=f.command(command);
  assert.equal(hit.value,true);
  assert.equal(hit.saveAvailable,false);
  assert.equal(JSON.parse(hit.snapshot).raid.animals[0].hitsRemaining,animal.hitsRemaining);
  await f.present();
  const clear=f.frame(0,{nativeWorldBoundary:worldBoundary,
   clock:{...f.clock,elapsed:hit.elapsed,safeUntil:hit.elapsed,paused:true,segments:[]}});
  await f.present();await clear;
  assert.deepEqual(f.host.inspect().nativeRouteFrame.bindings,[]);
  for(let i=0;i<800&&!f.records[1]?.committed;i++)await advance();
  assert.equal(f.records[1].kind,'animal-crop-route');
  assert.equal(f.records[1].acquiredReference.bodyId,restored.acquiredReference.bodyId);
  if(shieldRemains){
   const snapshot=f.snapshot(),selected=snapshot.raid.animals[0];
   assert(snapshot.spells[0].remaining>0);
   assert.notEqual(selected.targetId,animal.targetId);
   assert.equal(selected.approachShieldId,null);
   assert.equal(selected.hitsRemaining,animal.hitsRemaining);
  }
  assert(!events.some(event=>event.attackId===animal.attackId));
  assert.deepEqual(f.faults,[]);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{release?.();await f.close();}
});

test('Surface recaptures a crop proposal only after the exact retired peer leaves its confirmed roster',async()=>{
 const boundary={version:1,authorityEpoch:'crop-wave',nativeSession:1,ticket:10,effectiveTime:14};
 const reference={version:1,kind:27,worldBoundary:boundary,actorId:12,bodyId:2,slot:1,generation:3,
  sourceControlSequence:8,requestSequence:4,routeTicket:9,routeAssignment:6,endTime:15.5,clip:0,duration:1.5,
  radius:1.1,x:91,z:8,yaw:0,phase:2,targetId:21,centerId:1,targetX:92,targetZ:8,centerX:83,centerZ:0};
 const proposal={version:1,kind:'native-animal-crop-strike-proposal',worldBoundary:boundary,reference,authorizedAutonomy:false};
 const peer={...reference,actorId:11,bodyId:1,targetId:20,slot:0,routeTicket:1,endTime:13.5,
  worldBoundary:{...boundary,ticket:3,effectiveTime:12}};
 const rejection=Object.assign(Error('retired peer'),{retiredCropPeer:peer});
 const options={confirmCropMotion:true,minSequence:7};
 let livePeer=peer,attempts=0,failCapture=true,lastTicket;
 const surface=surfaceControl({getRig:()=>({nativeCropReference:(actor,options)=>actor===peer.actorId&&options?.prepared?livePeer:null}),
  async prepare(resources){
   attempts++;
   lastTicket=resources.worldBoundary.ticket;
   if(failCapture)throw rejection;
   return 'ready';
  }});
 try{
  surface.publish(7);
  const retained=surface.prepare(proposal,27,options);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(surface.waiting(),1);
  surface.publish(8);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(attempts,1);
  livePeer=null;
  failCapture=false;
  surface.publish(9);
  assert.equal(await retained,'ready');
  assert.equal(attempts,2);
  assert.equal(lastTicket,boundary.ticket);
  failCapture=true;
  await assert.rejects(surface.prepare(proposal,27,options),error=>error===rejection);
  assert.equal(attempts,4,'a repeated rejection for the same peer must stop the recapture');
  await assert.rejects(surface.prepare(proposal,27,{minSequence:7}),error=>error===rejection);
  assert.equal(attempts,5);
  livePeer=peer;
  surface.publish(10);
  const controller=new AbortController(),cancelled=surface.prepare(proposal,27,{...options,signal:controller.signal});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(surface.waiting(),1);
  controller.abort();
  await assert.rejects(cancelled,{name:'AbortError'});
  assert.equal(attempts,6);
  assert.equal(surface.waiting(),0);
 }finally{surface.close();}
});

function surfaceControl({getRig,getBoundary,prepare,readiness}){
 const source=readFileSync(new URL('../src/rendering/webgpu-world-surface.js',import.meta.url),'utf8');
 const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
 let sequence=-1;
 const stream={status:()=>({sequence}),nextTimelineBoundary(){},advanceNextTimelineBoundary(){},
  lastConfirmedClockSegments(){},timelineStatus(){}};
 const timelinePump=createConfirmedTimelinePump({stream});
 const control=new Function('stream','timelinePump','getRig','getBoundary','copyNativeAnimalCropProposal',
  'sameNativeWorldBoundary','sameNativeAnimalCropReference','prepareNativeResources','onPresentationReady',`
   let closed=false,observedTerrain=null,nativeRouteResourceRevision=1,nativeRouteRejected=false;
   let roster=null,preparedNativeWorldBoundary=null,nativeGateProposal=null;
   ${slice('const nativePublicationWaiters=', 'const nativeFrameState=')}
   ${slice('function onNativeCropInterrupted(', 'function retainRejectedNativeFrame(')}
   ${slice('async function prepareAnimalCropResources(', 'const prepareNativeAnimalCropRouteResources=')}
   return {
    interrupt(reference){preparedNativeWorldBoundary=getBoundary();onNativeCropInterrupted(reference);},
    adopting(reference){nativeGateProposal={descriptor:{phase:'adopting'},adoptedCropReference:reference};},
    adoptionWasInterrupted(){return nativeGateProposal?.cropInterrupted===true;},
    publish(){roster=getRig();wakeNativePublications();},
    prepare:prepareAnimalCropResources,
    revision:()=>nativeRouteResourceRevision,
    waiting:()=>nativePublicationWaiters.size,
    close(){closed=true;wakeNativePublications(new Error('Surface closed'));}
   };
  `)(stream,timelinePump,getRig,getBoundary,copyNativeAnimalCropProposal,sameNativeWorldBoundary,sameNativeAnimalCropReference,prepare,readiness);
 return {...control,publish(newSequence){
  if(!Number.isSafeInteger(newSequence)||newSequence<sequence)throw Error('Invalid applied publication sequence '+newSequence);
  sequence=newSequence;control.publish();
 }};
}
