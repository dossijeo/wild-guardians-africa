import {isActiveGateMechanism,isFixedGate} from '../world/gate-passages.js';
import {nativeRaidFlightWorker,nativeCropRouteSubject,nativeMovingHomeCenterRaid,nativeMovingHomeCropRaid,nativeShelteredCenterActor,nativeShelteredCropRaid,savedRaidStrike,shelteredGateStrikeSubject,shelteredGateApproachSubject,shelteredGateCenterApproachSubject,shelteredGateRetreatSubject} from '../simulation/raids.js';
import {expiredShieldStrikeSubject} from '../simulation/expired-shield-strike-checkpoint.js';
import {nativeEntityNumericId} from '../world/native-entity-id.js';
import {sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {nativeEncounterCheckpointActors} from '../simulation/native-encounter-checkpoint.js';
import {nativeRaidFlightCheckpointActors,nativeRaidFlightCheckpointLayout} from '../simulation/native-raid-flight-checkpoint.js';

// Wire the existing resource endpoint once, after native control is attached.
// The authority's existing handshake, not the transfer, certifies readiness.
export async function attachWebGpuNativeResources({client,runtime,isCurrent,initialSequence=null,restoredHome=null,restoredRetreat=null,signal=null,channelFactory=()=>new MessageChannel()}={}){
 if(typeof client?.attachNativeResourcePreparation!=='function'||typeof runtime?.attachNativeResourcePreparation!=='function'||typeof isCurrent!=='function'||typeof channelFactory!=='function')throw TypeError('Invalid native resource startup');
 if(!isCurrent())throw Error('World changed during native resource startup');
 if(initialSequence!==null){
  if(!Number.isSafeInteger(initialSequence)||initialSequence<1||typeof client.waitForCurrentFrame!=='function')throw TypeError('Invalid native startup publication');
  // A preparation request can start as soon as the source gains the port.
  // Draw the initial confirmed publication before starting that timeout.
  await client.waitForCurrentFrame({minSequence:initialSequence});
  if(!isCurrent())throw Error('World changed during native resource startup');
 }
 if(restoredHome||restoredRetreat){
  if(restoredHome&&restoredRetreat||restoredHome&&![5,6].includes(restoredHome.version)||typeof client.inspect!=='function')
   throw TypeError('Invalid restored Home startup');
  const source=restoredRetreat?
   {actorId:restoredRetreat.home.actorId,animalId:restoredRetreat.actorId,at:restoredRetreat.at,
    exitRemaining:restoredRetreat.home.exitRemaining,retreat:true}:
   {actorId:restoredHome.actorId,animalId:restoredHome.animalId,at:restoredHome.at,exitRemaining:restoredHome.homeRecovery.exitRemaining};
  // Keep cold rig admission outside the authority's timed request. The
  // prepared route and its first submission still have to prove both owners.
  await waitSavedStartup({isCurrent,signal},'Restored Home sources',async()=>{
   const inspection=await client.inspect({restoredHomeSource:source});
   return inspection.restoredHomeSourceReady===true;
  });
 }
 const channel=channelFactory();
 try{
  client.attachNativeResourcePreparation(channel.port2);
  const ready=await runtime.attachNativeResourcePreparation(channel.port1);
  if(!isCurrent())throw Error('World changed during native resource startup');
  return ready;
 }catch(error){
  // Close ends still owned here. The caller's existing startup failure path
  // disposes the authority and graphics owners of ends already transferred.
  for(const port of [channel.port1,channel.port2])try{port.close();}catch{}
  throw error;
 }
}

// Restored mixed motion owes both saved origins before the clock runs.
export function settledMixedFlightStartup(state){
 const cut=state.workerNativeAuthorityCheckpoint?.raidFlight;
 if(cut?.version===5||cut?.version===6||cut?.version===7)return nativeRaidFlightCheckpointActors(state,cut).marker;
 if([2,3].includes(cut?.version)&&nativeRaidFlightCheckpointLayout(state)?.directCenter)
  return nativeRaidFlightCheckpointActors(state,cut).marker;
 if(state.raid?.daytime!==false||cut?.version!==1||!cut.homePath?.length||
    cut.homePending||cut.homeOpening||cut.retreat||cut.farmStop)return null;
 if(cut.strike){
  const animal=state.raid.animals?.[0],worker=state.workers?.[0];
  if(state.biome!=='gran-canon'||cut.gate||cut.gates||!animal||!nativeMovingHomeCropRaid(state,animal,worker))return null;
  const saved=savedRaidStrike(animal),subject=nativeCropRouteSubject(state,animal,worker);
  return saved&&subject&&!subject.purpose&&subject.target.id===cut.animalPose?.targetId&&
   Object.keys(saved).every(key=>saved[key]===cut.strike[key])?cut:null;
 }
 if(state.biome==='manglares')return nativeMovingHomeCenterRaid(state)&&cut.gate?.id===state.structures[1].id&&
  cut.gate.opening===1&&cut.gate.reservedByHome===false?cut:null;
 if(state.biome!=='desierto')return null;
 if(cut.gate?.opening===1)return cut;
 if(cut.gate!==undefined||cut.gates!==undefined)return null;
 const structures=state.structures??[];
 if(structures.length===1&&structures[0].kind==='center'&&nativeMovingHomeCenterRaid(state))
  return nativeRaidFlightCheckpointActors(state,cut).marker;
 return structures.some(wall=>wall.status==='intact'&&isFixedGate(wall))&&
  !structures.some(isActiveGateMechanism)?cut:null;
}

export function shelteredCenterStrikeStartup(state){
 const checkpoint=state.workerNativeAuthorityCheckpoint,animal=state.raid?.animals[0];
 if(checkpoint?.workerLifecycle!==1||checkpoint.raidFlight||!animal)return null;
 const strike=savedRaidStrike(animal);
 if(!strike)return null;
 const gate=shelteredGateStrikeSubject(state,animal);
 const shield=animal.approachShieldId&&nativeShelteredCropRaid(state,animal)&&
  state.spells.find(spell=>spell.kind==='shield'&&spell.id===animal.approachShieldId&&spell.remaining>0&&
    checkpoint.shieldOwners?.some(owner=>owner.spellId===spell.id));
 const expired=checkpoint.expiredShieldStrike;
 const crop=shield?nativeCropRouteSubject(state,animal,null,null,shield):
  expired?expiredShieldStrikeSubject(state,animal,expired):null;
 const subject=gate??crop??(nativeShelteredCenterActor(state,animal)?nativeCropRouteSubject(state,animal):null);
 if(!subject)return null;
 return {at:state.elapsed,actorId:nativeEntityNumericId(animal.id),targetId:nativeEntityNumericId(subject.target.id),strike,
  ...(gate?{purpose:gate.purpose}:crop?{crop:true}:{})};
}

export function civilHomeStartup(state){
 const checkpoint=state.workerNativeAuthorityCheckpoint;
 if(checkpoint?.workerLifecycle!==1||checkpoint.raidFlight||checkpoint.encounter||state.raid||
    !state.workers?.length)return null;
 // An inactive peer has no animation to acquire. An outstanding Home on a
 // restored spatial world must acquire its own pose before the first tick.
 const worker=nativeRaidFlightWorker(state);
 const pending=worker?.nativeRouteAdmission==='pending-home-resources'&&checkpoint.spatialState;
 if(worker?.status!=='returning'||(!pending&&worker.nativeRouteAdmission!=='native-home')||worker.incapacitated||
    worker.taskId||worker.crateId||worker.raidReturn)return null;
 const village=state.villages.find(value=>value.id===worker.villageId),home=village?.entry??village;
 if(!home)return null;
 return {at:state.elapsed,actorId:nativeEntityNumericId(worker.id),
  home:{villageId:nativeEntityNumericId(village.id),x:home.x,z:home.z},
  pose:{x:worker.x,z:worker.z,yaw:worker.heading,runPhase:worker.runPhase,walkPhase:worker.walkPhase,
   carryPhase:worker.carryPhase,runRemaining:worker.runRemaining}};
}

export function pendingCivilFarmStartup(state){
 const checkpoint=state.workerNativeAuthorityCheckpoint;
 if(checkpoint?.workerLifecycle!==1||checkpoint.civilFarmGate||checkpoint.civilFarmReturn||
    checkpoint.raidFlight||checkpoint.encounter||state.raid||state.workers?.length!==1)return null;
 const [worker]=state.workers;
 if(worker.status!=='arriving'||worker.nativeRouteAdmission!=='pending-farm-arrival-resources'||
    worker.raidReturn||worker.incapacitated||worker.taskId||worker.crateId)return null;
 return {at:state.elapsed,actorId:nativeEntityNumericId(worker.id),centerId:nativeEntityNumericId(worker.centerId),
  x:worker.x,z:worker.z};
}

export function shelteredGateRouteStartup(state){
 const checkpoint=state.workerNativeAuthorityCheckpoint,animal=state.raid?.animals[0];
 if(checkpoint?.workerLifecycle!==1||checkpoint.raidFlight||!animal?.path?.length)return null;
 const approach=shelteredGateApproachSubject(state,animal)??shelteredGateCenterApproachSubject(state,animal,{allowCollapsing:true});
 const retreat=!approach&&shelteredGateRetreatSubject(state,animal);
 if(!approach&&!retreat)return null;
 return {at:state.elapsed,actorId:nativeEntityNumericId(animal.id),purpose:approach?.purpose??'retreat',
  targetId:approach?nativeEntityNumericId(approach.target.id):null,...(retreat?{exit:retreat.exit}:{}),
  pose:{x:animal.x,z:animal.z,yaw:animal.heading,phase:animal.motionPhase}};
}

export function encounterMotionStartup(state){
 const cut=state.workerNativeAuthorityCheckpoint?.encounter;
 if(!cut)return null;
 const {marker,worker,animal,home,target,savedStrike,exit}=nativeEncounterCheckpointActors(state,cut);
 if(animal)return {at:state.elapsed,actorId:marker.animalId,purpose:marker.retreat||marker.version<3?'retreat':'center',
  ...(savedStrike?{strike:savedStrike,targetId:nativeEntityNumericId(target.id)}:{}),
  ...(marker.retreat?{retreat:{endTime:marker.retreat.endTime,exit}}:{}),
  ...(marker.homeProgram?{home:{actorId:marker.workerId,hit:marker.hit,spawn:marker.spawn,
    endTime:marker.homeProgram.endTime,exitRemaining:marker.homeProgram.exitRemaining,
    pose:{x:worker.x,z:worker.z,yaw:worker.heading,runPhase:worker.runPhase,
      walkPhase:worker.walkPhase,carryPhase:worker.carryPhase,runRemaining:worker.runRemaining}}}:{}),
  pose:{x:animal.x,z:animal.z,yaw:animal.heading,phase:animal.motionPhase}};
 if(home)return {at:state.elapsed,actorId:marker.workerId,recoveryHit:marker.hit,exitRemaining:home.exitRemaining,
  pose:{x:worker.x,z:worker.z,yaw:worker.heading,runPhase:worker.runPhase,walkPhase:worker.walkPhase,
   carryPhase:worker.carryPhase,runRemaining:worker.runRemaining}};
 return null;
}

export function publishCivilFarmGateStartup(options={}){
 return publishSavedStartup(options,'Civil Farm gate',(bindings,clock,cut)=>{
  const actorId=nativeEntityNumericId(cut.workerId);
  const farm=bindings.find(binding=>{
   const route=binding.nativeFarmArrival;
   return route?.actorId===actorId&&route.sourceProgram?.startTime===cut.program.startTime&&
    route.endTime===cut.program.endTime&&route.worldBoundary.effectiveTime===cut.at&&
    Object.keys(cut.pose).every(key=>route.sourceRequest.pose[key]===cut.pose[key])&&
    isSavedOrigin(binding,route,clock,cut.at);
  });
  if(!farm)return null;
  const world=farm.nativeFarmArrival.worldBoundary;
  const motors=cut.program.motors.map(({gateId})=>bindings.find(binding=>{
   const gate=binding.nativeGate,boundary=gate?.worldBoundary;
   return gate?.gateId===gateId&&boundary?.authorityEpoch===world.authorityEpoch&&
    boundary.nativeSession===world.nativeSession&&boundary.ticket===world.ticket&&boundary.effectiveTime===cut.at;
  }));
  return motors.every(Boolean)?{farm,motors}:null;
 });
}

export function publishPendingCivilFarmStartup(options={}){
 return publishSavedStartup(options,'Pending civil Farm',(bindings,clock,cut)=>{
  const farm=bindings.find(binding=>{
   const route=binding.nativeFarmArrival,request=route?.sourceRequest;
   return route?.actorId===cut.actorId&&request?.centerId===cut.centerId&&request.requestedAt===cut.at&&
    request.pose?.x===cut.x&&request.pose?.z===cut.z&&route.worldBoundary.effectiveTime===cut.at&&
    isSavedOrigin(binding,route,clock,cut.at);
  });
  return farm?{farm}:null;
 });
}

async function publishSavedStartup({client,runtime,cut,isCurrent,signal=null},label,submitted){
 return waitSavedStartup({isCurrent,signal},label,async check=>{
  // A commit changes Game but its successor may need Surface to adopt that
  // change. Publish the real cut, not an advance or a synthetic receipt.
  const receipt=await runtime.submit({kind:'snapshot'});
  check();
  if(receipt.elapsed!==cut.at)throw Error(`${label} startup moved the saved clock`);
  const inspection=await client.inspect();
  check();
  const {consumer}=inspection.drawExecution??{};
  if(!consumer||consumer.failed)throw Error(`${label} startup lost its Draw owner`);
  const {nativeRouteFrame:frame,nativeCausalClock:clock}=consumer;
  if(clock?.committedThrough>cut.at||frame?.clockElapsed>cut.at)throw Error(`${label} Draw advanced before startup`);
  if(clock?.committedThrough!==cut.at||frame?.clockElapsed!==cut.at)return null;
  const bindings=submitted(frame.bindings,clock,cut);
  return bindings?{frame:frame.sequence,clock,...bindings}:null;
 });
}

async function waitSavedStartup({isCurrent,signal},label,poll){
 const deadline=AbortSignal.timeout(30000),lifetime=signal?AbortSignal.any([signal,deadline]):deadline;
 const check=()=>{lifetime.throwIfAborted();if(!isCurrent())throw Error(`World changed during ${label.toLowerCase()} startup`);};
 let abort;
 const cancelled=new Promise((_,reject)=>{
  abort=()=>reject(lifetime.reason);
  lifetime.addEventListener('abort',abort,{once:true});
 });
 try{
  return await Promise.race([cancelled,(async()=>{
   for(;;){
    check();
    const result=await poll(check);
    check();
    if(result)return result;
    // Bounded to cold startup; no scheduler or polling in simulation ticks.
    await new Promise(resolve=>setTimeout(resolve,125));
   }
  })()]);
 }finally{lifetime.removeEventListener('abort',abort);}
}

function isSavedOrigin(binding,reference,clock,at){
 return binding?.semantic==='relative'&&binding.executionEpoch===at&&binding.relativeTime===0&&
  reference.worldBoundary.authorityEpoch===clock.authorityEpoch&&reference.worldBoundary.nativeSession===clock.nativeSession;
}

function matchesSavedStrikeOrigin(binding,clock,at,strike,targetId,purpose){
 const q=binding.nativeAnimalCrop,restore=q?.restore;
 return q?.kind===27&&q.purpose===purpose&&q.targetId===targetId&&q.worldBoundary?.effectiveTime===at&&
  restore?.requestedAt===at&&restore.attackId===strike.attackId&&restore.clip===strike.clip&&
  restore.duration===strike.duration&&restore.remaining===strike.remaining&&isSavedOrigin(binding,q,clock,at);
}

export function publishSettledMixedFlightStartup(options={}){
 return publishSavedStartup(options,'Mixed flight',(bindings,clock,cut)=>{
  const exactPair=cut.homeRecovery||cut.gateCollapse||[2,3].includes(cut.version);
  const home=bindings.find(r=>r.nativeHome?.actorId===cut.actorId&&r.nativeHome.sourceRequest?.raidSpawnSequence===cut.spawnSequence&&
   isSavedOrigin(r,r.nativeHome,clock,cut.at)&&
   (!cut.strike&&!exactPair||Object.keys(cut.workerPose).every(key=>r.nativeHome.sourceRequest.pose[key]===cut.workerPose[key]))&&
   (!cut.homeRecovery||r.nativeHome.worldBoundary.effectiveTime===cut.at&&r.nativeHome.sourceRequest.flightRecoveryHit===cut.homeRecovery.firstImpact&&
    r.nativeHome.sourceRequest.recoveryExit===cut.homeRecovery.exitRemaining));
  const animal=bindings.find(r=>r.nativeAnimalCrop?.actorId===cut.animalId&&(cut.strike?
   matchesSavedStrikeOrigin(r,clock,cut.at,cut.strike,nativeEntityNumericId(cut.animalPose.targetId),undefined)&&
    ['x','z','yaw','phase'].every(key=>r.nativeAnimalCrop[key]===cut.animalPose[key]):
   r.nativeAnimalCrop.kind===26&&r.nativeAnimalCrop.purpose==='center'&&isSavedOrigin(r,r.nativeAnimalCrop,clock,cut.at)&&
   (!exactPair||r.nativeAnimalCrop.worldBoundary.effectiveTime===cut.at&&r.nativeAnimalCrop.targetId===nativeEntityNumericId(cut.animalPose.targetId)&&
    ['x','z','yaw','phase'].every(key=>r.nativeAnimalCrop[key]===cut.animalPose[key]))));
  if(!home||!animal||exactPair&&home.nativeHome.bodyId===animal.nativeAnimalCrop.bodyId)return null;
  const scheduled=cut.homeOpening?.motors.filter(motor=>motor.start>=cut.at)??[];
  if(scheduled.some(motor=>!bindings.some(row=>row.nativeGate?.gateId===motor.gateId&&
     row.epoch===cut.at&&row.elapsed===cut.at&&
     sameNativeWorldBoundary(row.nativeGate.worldBoundary,home.nativeHome.worldBoundary))))return null;
  return {home,animal};
 });
}

// A disk cut can contain both acquired and queued requests. The latter
// often need another body to move, so waiting for them here would deadlock.
export function savedWaveStartup(state){
 const wave=state.workerNativeAuthorityCheckpoint?.cropWave;
 if(!wave?.acquired?.length)return null;
 const roster=new Map(state.raid.animals.map(a=>[a.id,a]));
 const programs=wave.acquired.map(id=>{
  const animal=roster.get(id),actorId=nativeEntityNumericId(id);
  const pose={x:animal.x,z:animal.z,yaw:animal.heading,phase:animal.motionPhase};
  if(animal.status==='retreating')
   return {actorId,pose,targetId:null,purpose:'retreat',exit:animal.exit??animal.spawn};
  const subject=nativeCropRouteSubject(state,animal);
  if(!subject)throw Error('Missing saved wave destination');
  return {actorId,pose,targetId:nativeEntityNumericId(subject.target.id),purpose:subject.purpose,strike:savedRaidStrike(animal)};
 });
 return {at:wave.at,programs};
}

function submittedAnimal(binding,clock,at,program){
 const r=binding.nativeAnimalCrop;
 if(!r||r.actorId!==program.actorId||r.targetId!==program.targetId||r.purpose!==program.purpose||
    r.worldBoundary.effectiveTime!==at||program.pose&&Object.keys(program.pose).some(key=>r[key]!==program.pose[key]))return false;
 if(program.strike)return matchesSavedStrikeOrigin(binding,clock,at,program.strike,program.targetId,program.purpose);
 return r.kind===26&&(!program.exit||r.targetX===program.exit.x&&r.targetZ===program.exit.z)&&isSavedOrigin(binding,r,clock,at);
}

export function publishSavedWaveStartup(options={}){
 return publishSavedStartup(options,'Saved wave',(bindings,clock,cut)=>{
  const animals=cut.programs.map(p=>bindings.find(b=>submittedAnimal(b,clock,cut.at,p)));
  if(animals.some(b=>!b))return null;
  const bodies=animals.map(b=>b.nativeAnimalCrop.bodyId);
  if(new Set(bodies).size!==bodies.length)throw Error('Saved wave shares a submitted body');
  return {animals};
 });
}

export function publishShelteredCenterStrikeStartup(options={}){
 return publishSavedStartup(options,'Sheltered strike',(bindings,clock,cut)=>{
  const program={...cut,purpose:cut.crop?undefined:cut.purpose??'center'};
  const animal=bindings.find(b=>submittedAnimal(b,clock,cut.at,program));
  return animal?{animal}:null;
 });
}

export function publishShelteredGateRouteStartup(options={}){
 return publishSavedStartup(options,'Sheltered gate route',(bindings,clock,cut)=>{
  const animal=bindings.find(b=>submittedAnimal(b,clock,cut.at,cut));
  return animal?{animal}:null;
 });
}

export function publishCivilHomeStartup(options={}){
 return publishSavedStartup(options,'Civil Home',(bindings,clock,cut)=>{
  const home=bindings.find(binding=>{
   const route=binding.nativeHome,source=route?.sourceRequest;
   return route?.actorId===cut.actorId&&source&&!source.raidSpawnSequence&&
    !source.recoveryHit&&source.requestedAt===cut.at&&route.worldBoundary.effectiveTime===cut.at&&
    Object.keys(cut.home).every(key=>source.home?.[key]===cut.home[key])&&
    Object.keys(cut.pose).every(key=>source.pose?.[key]===cut.pose[key])&&isSavedOrigin(binding,route,clock,cut.at);
  });
  return home?{home}:null;
 });
}

export function publishEncounterMotionStartup(options={}){
 return publishSavedStartup(options,'Encounter recovery',(bindings,clock,cut)=>{
  if(cut.purpose){
   const animal=bindings.find(binding=>{
    const r=binding.nativeAnimalCrop;
    if(r?.actorId!==cut.actorId||!Object.keys(cut.pose).every(key=>r[key]===cut.pose[key]))return false;
    return cut.strike?matchesSavedStrikeOrigin(binding,clock,cut.at,cut.strike,cut.targetId,cut.purpose):
     r.kind===26&&r.purpose===cut.purpose&&r.worldBoundary.effectiveTime===cut.at&&isSavedOrigin(binding,r,clock,cut.at)&&
     (!cut.retreat||clock.paused===true&&r.endTime===cut.retreat.endTime&&r.targetX===cut.retreat.exit.x&&r.targetZ===cut.retreat.exit.z);
   });
   if(!animal)return null;
   if(!cut.home)return {animal};
   const home=bindings.find(binding=>{
    const r=binding.nativeHome,q=r?.sourceRequest;
    return r?.actorId===cut.home.actorId&&r.bodyId!==animal.nativeAnimalCrop.bodyId&&
     q?.flightRecoveryHit===cut.home.hit&&q.raidSpawnSequence===cut.home.spawn&&q.recoveryExit===cut.home.exitRemaining&&
     r.endTime===cut.home.endTime&&r.worldBoundary.effectiveTime===cut.at&&
     Object.keys(cut.home.pose).every(key=>q.pose[key]===cut.home.pose[key])&&
     isSavedOrigin(binding,r,clock,cut.at);
   });
   return home?{animal,home}:null;
  }
  const home=bindings.find(binding=>{
   const r=binding.nativeHome,q=r?.sourceRequest;
   return r?.actorId===cut.actorId&&q?.recoveryHit===cut.recoveryHit&&q.recoveryExit===cut.exitRemaining&&
    r.worldBoundary.effectiveTime===cut.at&&Object.keys(cut.pose).every(key=>q.pose[key]===cut.pose[key])&&
    isSavedOrigin(binding,r,clock,cut.at);
  });
  return home?{home}:null;
 });
}
