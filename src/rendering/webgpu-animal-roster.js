import {int,uniform} from 'three/tsl';
import {copyNativeShieldCropStop,sameNativeShieldCropStop,copyNativeShieldCropExpiry,sameNativeShieldCropExpiry} from '../world/native-shield-world.js';
import {attachNativeSourcePresentation} from './native-source-presentation.js';
import {createRosterMotionView} from './scene-motion-view.js';
import {animalProgramClips,createAnimalProgramMotion} from './animal-program-motion.js';
import {createNativeStationaryGpuTransform} from './native-stationary-gpu-transform.js';
import {centerSurvivesStrikes,guardianRetreatWitness,nativeAnimalCropPublicationMatches,nativeFarmBirthRetreatAtOrigin,nativeRetreatBudgetAllowed,nativeCenterPresentationActor,nativeDamagedGatePresentation,nativePendingNightCenterMatches,nativeShelteredCropRaid,nativeShelteredPressureWave,nativeShelteredWaveCenter,nativeWaveApproachRetirement,nativeWaveCropLossRetirement,nativeWaveCropReservationRetirement,nativeWaveRetreatStop} from '../simulation/raids.js';
import {copyNativeAnimalCropReference,copyNativeAnimalCropProposal,copyNativeAnimalCropAttestation,sameNativeAnimalCropReference,nativeAnimalCropSuccessor} from '../world/native-animal-crop-resource.js';
import {centerRuinStrikeCompletions,verifiesCenter} from '../world/native-center-ruin-source.js';
import {centerRuinApproachEndpoint,matchesNativeAnimalEndpointPose,nativeAnimalApproachEndpoint,nativeRaidFlightApproachEndpoint,nativeRefugeApproachEndpoint,nativeWorkerRouteRecoveryProfile,recoveredCropWaveEndpoint} from '../world/native-worker-route-recovery.js';
import {createBakedWalkRetry} from './baked-walk-retry.js';
import {admitRosterActor,disposePendingRosterActor,releaseRosterActor,releaseRosterMotion} from './webgpu-roster-admission.js';
import {bindWebGpuActorMotion} from './webgpu-actor-motion-binding.js';
import {createConfirmedGpuMotion} from './confirmed-gpu-motion.js';
import {createConfirmedGpuMotionPool} from './confirmed-gpu-motion-pool.js';
import {createConfirmedGpuAnimationPhase} from './confirmed-gpu-animation-phase.js';
import {createConfirmedGpuPhasePool} from './confirmed-gpu-phase-pool.js';
import {confirmedWalkingSamples,confirmedAnimalRunningSamples,confirmedAnimalAttackSamples} from './confirmed-animation-samples.js';
import {confirmedMotionYaw} from './confirmed-motion-yaw.js';
import {confirmedHistoricalParticipant} from './confirmed-historical-participant.js';
import {createWebGpuConfirmedAnimal} from './webgpu-confirmed-animal.js';
import {ProvisionalBeastImpact} from './provisional-beast-impact.js';
import {attackTargetAvailable} from '../simulation/guardian-combat.js';
import {sameHistoricalPhysicsPose,discreteHistoricalPhysicsSample} from './confirmed-historical-physics.js';
import {Quaternion,Raycaster,Vector3} from 'three';

// Reconciles only confirmed roster changes; model preparation never mutates
// simulation state. A pending creation cancelled by a later publication cannot
// reappear when its resources finally finish loading.
export function createWebGpuAnimalRoster({scene,residency,state,renderer,assetBank,motionFeed=null,pipelineAdmission=null,resourceRegistry=null,bakedWalk=null,bakedWalkBank=null,bakedRunBank=null,bakedAttackBank=null,bakedWalkSpecies=null,confirmedClock=null,experimentalHistoricalMotion=null,experimentalProvisionalFall=false,provisionalBakedFall=false,loadProvisionalFalls=()=>import('./baked-beast-fallbacks.js').then(m=>m.loadBakedFalls()),onlyActorId=null,walkRetryDelay=5000,historicalDiagnostics=import.meta.env?.DEV===true,onError=()=>{},onBakedWalkError=()=>{},onReady=()=>{},onSelectableChange=()=>{},onNativeCropStrikeRetired=()=>{},onNativeCropInterrupted=()=>{},createAnimal=createWebGpuConfirmedAnimal}={}){
 if(!Number.isFinite(walkRetryDelay)||walkRetryDelay<0||typeof historicalDiagnostics!=='boolean'||typeof provisionalBakedFall!=='boolean'||typeof loadProvisionalFalls!=='function'||resourceRegistry!==null&&typeof resourceRegistry?.adopt!=='function'||!scene||!residency||!state||!assetBank||pipelineAdmission!==null&&typeof pipelineAdmission.prepare!=='function'||bakedWalkBank!==null&&(typeof bakedWalkBank.get!=='function'||!pipelineAdmission)||bakedRunBank!==null&&(typeof bakedRunBank.get!=='function'||!pipelineAdmission)||bakedAttackBank!==null&&(typeof bakedAttackBank.get!=='function'||!pipelineAdmission)||bakedWalkSpecies!==null&&(typeof bakedWalkSpecies!=='string'||!bakedWalkSpecies)||experimentalHistoricalMotion!==null&&(!experimentalHistoricalMotion||!experimentalHistoricalMotion.clock?.motionNode?.isNode||!pipelineAdmission||!bakedWalkBank)||typeof createAnimal!=='function'||typeof onError!=='function'||typeof onBakedWalkError!=='function'||typeof onReady!=='function')throw TypeError('Invalid animal roster');
 if(motionFeed&&(!motionFeed.port||typeof motionFeed.prepareTerrain!=='function'||!bakedWalkBank||!bakedRunBank||!bakedAttackBank||
   experimentalHistoricalMotion||onlyActorId!==null||confirmedClock||bakedWalk||bakedWalkSpecies!==null))
   throw TypeError('Invalid animal motion feed');
 const observed=motionFeed?{elapsed:state.elapsed,animals:[]}:null;
 const selectedIds=[...(experimentalHistoricalMotion?.actorIds??(experimentalHistoricalMotion?[experimentalHistoricalMotion.actorId]:[]))];if(selectedIds.some(id=>typeof id!=='string'||!id)||new Set(selectedIds).size!==selectedIds.length)throw TypeError('Invalid historical actor selection');
 const motionPool=experimentalHistoricalMotion&&import.meta.env?.VITE_WEBGPU_SHARED_MOTION_POOL==='true'?createConfirmedGpuMotionPool({renderer,clock:experimentalHistoricalMotion.clock}):null,phasePool=experimentalHistoricalMotion&&import.meta.env?.VITE_WEBGPU_SHARED_PHASE_POOL==='true'?createConfirmedGpuPhasePool({renderer,clock:experimentalHistoricalMotion.clock}):null;
 const selectedSet=new Set(selectedIds),entries=new Map(),reconciling=new Set(),initialCropRigRequests=new Map(),provisional=new ProvisionalBeastImpact(),ray=new Raycaster(),origin=new Vector3(),down=new Vector3(0,-1,0);let closed=false,poses=new Map(),falls=null,loadingFalls=null,fallLoadError=null,historyRun=null,pendingHandoff=null,historicalPhysicalStarts=0,historicalPhysicalSamples=0,historicalPhysicalFinishes=0;
 const walkRetries=createBakedWalkRetry({delay:walkRetryDelay,retry(id,entry){if(entries.get(id)!==entry||!entry.bakeFailed||entry.bakeInstalled)return;entry.bakeFailed=false;requestBakedWalk(id,entry);}});
 const runRetries=createBakedWalkRetry({delay:walkRetryDelay,retry(id,entry){if(entries.get(id)!==entry||!entry.runFailed||entry.runInstalled)return;entry.runFailed=false;requestBakedRun(id,entry);}});
 function requestFalls(){if(!loadingFalls)loadingFalls=Promise.resolve().then(loadProvisionalFalls).then(value=>{if(!closed){if(!(value instanceof Map))throw TypeError('Invalid provisional fall bank');falls=value;fallLoadError=null;}}).catch(error=>{if(!closed){fallLoadError=String(error?.message??error);loadingFalls=null;}});}
 function ground(x,z){const mesh=(residency.getVisible??residency.get).call(residency,Math.floor((x+24)/48),Math.floor((z+24)/48));if(!mesh)return 0;mesh.updateWorldMatrix(true,false);ray.set(origin.set(x,1000,z),down);return ray.intersectObject(mesh,false)[0]?.point.y??0;}
 function finishTarget(id){const item=provisional.byTarget.get(id);if(item){provisional.end(item.id);onSelectableChange();}}
 function activeBakedAction(actor,kind){return actor?.isBakedRunning?.()===true||kind==='stationary'&&actor?.isBakedAttacking?.()===true;}
 function deferredInCurrentEpoch(entry,kind,key){return entry[kind+'Deferred']&&entry[kind+'DeferredKey']===key&&entry[kind+'DeferredEpoch']===(entry.admissionEpoch??0);}
 function deferAction(entry,kind,key,epoch){entry[kind+'Deferred']=true;entry[kind+'DeferredKey']=key;entry[kind+'DeferredEpoch']=epoch;}
 function requestBakedWalk(id,entry){if(observed||entry.cropOwner||entry.cropStopOwner)return;
  if(entry.bakeFailed&&entry.bakeFailedStatus===entry.lastStatus||deferredInCurrentEpoch(entry,'bake',entry.lastStatus)||!bakedWalkBank||bakedWalkSpecies!==null&&entry.species!==bakedWalkSpecies||entry.bakeInstalled||entry.bakePending||entry.bakeLoading)return;
  const current=()=>!closed&&entries.get(id)===entry&&!entry.controller.signal.aborted&&!!entry.actor;
  if(!entry.bakeResource){entry.bakeLoading=true;entry.bakeFailed=false;entry.bakeDeferred=false;const attemptStatus=entry.lastStatus,admissionEpoch=entry.admissionEpoch??0;entry.walkLoad=Promise.resolve().then(()=>bakedWalkBank.get(entry.species)).then(bake=>{if(current()){entry.bakeResource=bake;walkRetries.reset(id,entry);}}).catch(error=>{if(current()){if(error?.name==='AbortError')deferAction(entry,'bake',attemptStatus,admissionEpoch);else{entry.bakeFailed=true;entry.bakeFailedStatus=attemptStatus;walkRetries.enqueue(id,entry);onBakedWalkError(entry.species,error);}}}).finally(()=>{entry.bakeLoading=false;if(!current())return;if(entry.bakeResource||entry.bakeFailed&&entry.lastStatus!==attemptStatus)requestBakedWalk(id,entry);});return;}
  if(entry.runPending||entry.attackPending||historyRun?.entries.has(id))return;
  entry.bakePending=true;entry.bakeFailed=false;entry.bakeDeferred=false;const attemptStatus=entry.lastStatus,admissionEpoch=entry.admissionEpoch??0,bake=entry.bakeResource;
  entry.walkReady=Promise.resolve().then(async()=>{if(!current())return;if(typeof entry.actor.installBakedWalk!=='function')throw Error('Animal cannot install baked walking');const binding=entry.motionBinding??null;const safe=()=>current()&&!historyRun&&(entry.motionBinding??null)===binding&&!poses.has(id)&&!provisional.byTarget.has(id)&&!entry.actor?.isPhysical?.()&&!entry.actor?.isReconciling?.()&&!entry.actor?.isProvisionalFalling?.();if(!safe())throw new DOMException('Baked walking deferred','AbortError');if(await entry.actor.installBakedWalk(bake,{pipelineAdmission,signal:entry.controller.signal,motionBinding:binding,isCurrent:safe})!==true)throw new DOMException('Baked candidate was not published','AbortError');if(current()){entry.bakeInstalled=true;entry.bakeResource=null;onSelectableChange();}}).catch(error=>{if(current()){if(error?.name==='AbortError')deferAction(entry,'bake',attemptStatus,admissionEpoch);else{entry.bakeFailed=true;entry.bakeFailedStatus=attemptStatus;entry.bakeResource=null;onBakedWalkError(entry.species,error);}}}).finally(()=>{entry.bakePending=false;if(current()&&entry.bakeFailed&&entry.lastStatus!==attemptStatus)requestBakedWalk(id,entry);if(current()){requestBakedRun(id,entry);requestBakedAttack(id,entry);if(entry.bakeDeferred&&(entry.admissionEpoch??0)>admissionEpoch)retryDeferredActions(id,entry);}prepareLateHistoricalMotion(id,entry);});
 }
 function retryDeferredActions(id,entry){const blocked=!!historyRun||poses.has(id)||provisional.byTarget.has(id)||!!entry.actor?.isPhysical?.()||!!entry.actor?.isReconciling?.()||!!entry.actor?.isProvisionalFalling?.();if(entry.admissionBlocked===true&&!blocked)entry.admissionEpoch=(entry.admissionEpoch??0)+1;entry.admissionBlocked=blocked;if(!blocked){if(entry.bakeDeferred)requestBakedWalk(id,entry);if(entry.runDeferred)requestBakedRun(id,entry);if(entry.attackDeferred)requestBakedAttack(id,entry);}}
 function requestBakedRun(id,entry,preparingCrop=null){if(observed||entry.cropOwner||entry.cropStopOwner||entry.cropPending&&entry.cropPending!==preparingCrop)return;
  const statusAllowsRun=()=>['entering','retreating'].includes(entry.entity?.status)||preparingCrop!==null&&entry.cropPending===preparingCrop;
  if(entry.runFailed&&entry.runFailedStatus===entry.lastStatus||deferredInCurrentEpoch(entry,'run',entry.lastStatus)||!bakedRunBank||bakedWalkSpecies!==null&&entry.species!==bakedWalkSpecies||entry.runInstalled||entry.runPending||entry.bakePending||entry.attackPending||!statusAllowsRun()||historyRun?.entries.has(id))return;if(entry.runDeferred&&(historyRun||poses.has(id)||provisional.byTarget.has(id)||entry.actor?.isPhysical?.()||entry.actor?.isReconciling?.()||entry.actor?.isProvisionalFalling?.()))return;entry.runPending=true;entry.runFailed=false;entry.runDeferred=false;const attemptStatus=entry.lastStatus,admissionEpoch=entry.admissionEpoch??0,current=()=>!closed&&entries.get(id)===entry&&!entry.controller.signal.aborted&&(!preparingCrop||entry.cropPending===preparingCrop)&&!!entry.actor;let downloaded=!!entry.runResource;entry.runReady=Promise.resolve().then(()=>entry.runResource??bakedRunBank.get(entry.species)).then(async bake=>{if(!current())return;downloaded=true;runRetries.reset(id,entry);entry.runResource=bake;if(typeof entry.actor.installBakedRun!=='function')throw Error('Animal cannot install baked running');const binding=entry.motionBinding??null;const safe=()=>current()&&!historyRun&&entry.lastStatus===attemptStatus&&statusAllowsRun()&&(entry.motionBinding??null)===binding&&!poses.has(id)&&!provisional.byTarget.has(id)&&!entry.actor?.isPhysical?.()&&!entry.actor?.isReconciling?.()&&!entry.actor?.isProvisionalFalling?.();if(!safe())throw new DOMException('Baked running deferred','AbortError');if(await entry.actor.installBakedRun(bake,{pipelineAdmission,signal:entry.controller.signal,motionBinding:binding,isCurrent:safe})!==true)throw new DOMException('Baked candidate was not published','AbortError');if(current()){entry.runInstalled=true;entry.runResource=null;onSelectableChange();}}).catch(error=>{if(current()){if(error?.name==='AbortError')deferAction(entry,'run',attemptStatus,admissionEpoch);else{entry.runFailed=true;entry.runFailedStatus=attemptStatus;entry.runResource=null;if(!downloaded)runRetries.enqueue(id,entry);onBakedWalkError(entry.species,error);}}}).finally(()=>{entry.runPending=false;if(current()&&(entry.runFailed||entry.runDeferred)&&entry.lastStatus!==attemptStatus)requestBakedRun(id,entry);if(current()){requestBakedAttack(id,entry);if(entry.bakeResource)requestBakedWalk(id,entry);if(entry.runDeferred&&(entry.admissionEpoch??0)>admissionEpoch)retryDeferredActions(id,entry);}prepareLateHistoricalMotion(id,entry);});}
 // Admission prepares the reusable clip for this rig. Its lifetime is the
 // actor/binding lifetime, not the strike which first demanded it. The actor's
 // update selects the current confirmed action and phase when admission ends.
 function requestBakedAttack(id,entry){if(observed||entry.cropOwner||entry.cropStopOwner||entry.cropPending)return;
  const entity=entry.entity,name=entity?.animation,attackId=entity?.attackId;if(deferredInCurrentEpoch(entry,'attack',attackId)||!bakedAttackBank||bakedWalkSpecies!==null&&entry.species!==bakedWalkSpecies||entity?.status!=='attacking'||typeof attackId!=='string'||!attackId||typeof name!=='string'||entry.attacksInstalled?.has(name)||entry.attackPending||entry.bakePending||entry.runPending||entry.motionPreparing||historyRun||entry.lastAttackAttempt===attackId&&!entry.attackDeferred)return;
  if(entry.attackDeferred&&(poses.has(id)||provisional.byTarget.has(id)||entry.actor?.isPhysical?.()||entry.actor?.isReconciling?.()||entry.actor?.isProvisionalFalling?.()))return;
  entry.attackPending=true;entry.attackDeferred=false;entry.lastAttackAttempt=attackId;const admissionEpoch=entry.admissionEpoch??0,current=()=>!closed&&entries.get(id)===entry&&!entry.controller.signal.aborted&&!!entry.actor;
  entry.attackReady=Promise.resolve().then(()=>bakedAttackBank.get(entry.species,name)).then(async bake=>{if(!current())return;const binding=entry.motionBinding??null,safe=()=>current()&&!historyRun&&(entry.motionBinding??null)===binding&&!poses.has(id)&&!provisional.byTarget.has(id)&&!entry.actor?.isPhysical?.()&&!entry.actor?.isReconciling?.()&&!entry.actor?.isProvisionalFalling?.();if(!safe())throw new DOMException('Baked attack deferred','AbortError');if(await entry.actor.installBakedAttack(bake,{pipelineAdmission,signal:entry.controller.signal,motionBinding:binding,isCurrent:safe})!==true)throw new DOMException('Baked candidate was not published','AbortError');if(current()){(entry.attacksInstalled??=new Set()).add(name);onSelectableChange();}}).catch(error=>{if(current()){if(error?.name==='AbortError')deferAction(entry,'attack',attackId,admissionEpoch);else onBakedWalkError(entry.species,error);}}).finally(()=>{entry.attackPending=false;if(current()){requestBakedWalk(id,entry);requestBakedRun(id,entry);if(entry.entity?.attackId!==attackId)requestBakedAttack(id,entry);else if(entry.attackDeferred&&(entry.admissionEpoch??0)>admissionEpoch)retryDeferredActions(id,entry);}prepareLateHistoricalMotion(id,entry);});
 }
 // Prepare the alternate materials on the existing rig. Its mixer, bones and
 // expressions remain owned by the published actor throughout the wait.
 function prepareLateHistoricalMotion(id,entry,requestedByTrace=false){
  if((entry.historyNeedsTrace&&!requestedByTrace)||!experimentalHistoricalMotion||!pipelineAdmission?.prepareAndPublish||closed||historyRun||entry.cropPending||entry.cropOwner||!selectedSet.has(id)||entries.get(id)!==entry||!entry.actor||!entry.actor.root?.visible||entry.motion||entry.bakePending||entry.bakeLoading||entry.runPending||entry.attackPending||entry.motionPreparing||poses.has(id)||provisional.byTarget.has(id)||entry.actor.isPhysical?.()||entry.actor.isReconciling?.()||entry.actor.isProvisionalFalling?.())return;
  const actor=entry.actor,controller=new AbortController(),pending={controller};entry.motionPreparing=pending;
  const current=()=>!closed&&!historyRun&&selectedSet.has(id)&&entries.get(id)===entry&&entry.actor===actor&&entry.motionPreparing===pending&&!controller.signal.aborted&&!poses.has(id)&&!provisional.byTarget.has(id)&&!actor.isPhysical?.()&&!actor.isReconciling?.()&&!actor.isProvisionalFalling?.();
  let motion=null,binding=null,adopted=false;
  try{actor.root.updateWorldMatrix(true,true);const point=actor.root.getWorldPosition(new Vector3());motion=createConfirmedGpuMotion({actorId:id,clock:experimentalHistoricalMotion.clock,resourceRegistry,pool:motionPool});motion.bootstrap({at:experimentalHistoricalMotion.clock.elapsed,x:point.x,y:point.y,z:point.z});binding=bindWebGpuActorMotion({root:actor.root,renderer,motion,actorId:id,getPickTime:()=>experimentalHistoricalMotion.clock.elapsed,staged:true,resourceRegistry});motion.reset();}
  catch(error){binding?.dispose();motion?.dispose();entry.motionPreparing=null;onBakedWalkError(entry.species,error);return;}
  Promise.resolve().then(()=>pipelineAdmission.prepareAndPublish(actor.root,{signal:controller.signal,include:actor.admissionObjects?.()??[],materialAlternatives:binding.materialAlternatives()},()=>{if(!current())return;binding.activate();entry.motion=motion;entry.motionBinding=binding;entry.motionPreparing=null;adopted=true;})).then(()=>{if(adopted)onSelectableChange();}).catch(error=>{if(current())onBakedWalkError(entry.species,error);}).finally(()=>{if(entry.motionPreparing===pending)entry.motionPreparing=null;if(!adopted){const release=()=>{binding.dispose();motion.dispose();};if(typeof pipelineAdmission.deferRelease==='function')pipelineAdmission.deferRelease(actor.root,release);else release();}});
 }
 // Only the single admitted raid body owns a crop program. Pending and
 // speculative preparations have no clock coverage.
 // Rapier owns the parked actor until its Guardian Retreat is ready. There
 // is no draw lease here, but historical playback must leave the rig alone.
 function hasNativeCropOwner(){
  for(const entry of entries.values()){
   if(entry.cropOwner||entry.cropStopOwner||entry.guardianInterruption?.retreat)return true;
  }
  return false;
 }
 function nativeCropReference(actorId=null,{prepared=false}={}){
  if(actorId!==null){
   const proof=entries.get('animal-'+actorId)?.cropOwner?.proof;
   return (prepared?proof?.preparedReference:proof?.reference)??null;
  }
  // Single-actor consumers must not mistake another animal's grant for theirs.
  let reference=null;
  for(const {cropOwner} of entries.values()){
   if(!cropOwner)continue;
   if(reference)return null;
   reference=cropOwner.proof.reference;
  }
  return reference;
 }
 function prioritizeCropDependency(entry,actor=entry.actor??entry.pendingActor){
  if(!actor?.root?.isObject3D)return;
  const pending=entry.cropPending;
  if(pending&&!pending.releasePriority)
   pending.releasePriority=pipelineAdmission?.prioritizeNativeDependency?.(actor.root,pending.signal);
  const rig=entry.centerRouteRigWait;
  if(rig&&!rig.releasePriority&&!rig.signal.aborted)
   rig.releasePriority=pipelineAdmission?.prioritizeNativeDependency?.(actor.root,rig.signal);
  const id=entry.entity?.id,initial=initialCropRigRequests.get(id);
  if(initial&&!initial.releasePriority&&matchesInitialCropRig(id,entry))
   initial.releasePriority=pipelineAdmission?.prioritizeNativeDependency?.(actor.root,AbortSignal.any([initial.signal,entry.controller.signal]));
 }
 async function waitInitialCenterRouteRig(reference,signal){
  const id='animal-'+reference.actorId,entry=entries.get(id);
  const matches=()=>state.biome==='desierto'&&reference.kind===26&&reference.purpose==='center'&&
   entry?.entity?.species==='warthog'&&nativeShelteredCropRaid(state,entry.entity)&&nativePendingNightCenterMatches(state,reference);
  if(!matches())return null;
  const waitSignal=AbortSignal.any([signal,entry.controller.signal]);
  const current=()=>!closed&&!waitSignal.aborted&&entries.get(id)===entry&&matches()&&
   !entry.cropPending&&!entry.cropOwner&&!entry.cropStopOwner&&!historyRun&&!poses.has(id)&&!provisional.byTarget.has(id);
  const check=()=>{if(!current())throw new DOMException('Animal center rig source changed','AbortError');};
  check();
  if(entry.centerRouteRigWait)throw Error('Animal center rig already awaited');
  const wait={signal:waitSignal};entry.centerRouteRigWait=wait;
  let abort;
  try{
   const cancelled=new Promise((_,reject)=>{abort=()=>reject(new DOMException('Animal center rig wait cancelled','AbortError'));
    waitSignal.addEventListener('abort',abort,{once:true});});
   prioritizeCropDependency(entry);
   await Promise.race([cancelled,(async()=>{
    await entry.ready;check();
    await prepareCropLocomotion(id,entry,check);
    requestBakedRun(id,entry);await entry.runReady;check();
   })()]);
   check();
   const actor=entry.actor;
   // Carry no pose, binding or ticket from this wait into capture.
   return ()=>{check();if(!actor?.root?.visible||entry.actor!==actor||!entry.bakeInstalled||!entry.runInstalled)
    throw Error('Animal center rig not admitted');};
  }finally{waitSignal.removeEventListener('abort',abort);entry.centerRouteRigWait=null;wait.releasePriority?.();}
 }
 function matchesInitialCropRig(id,entry){
  const request=initialCropRigRequests.get(id);
  if(!request||request.signal.aborted||entries.get(id)!==entry)return false;
  const {reference}=request,{entity}=entry,center=state.structures?.find(s=>s.id==='structure-'+reference.centerId);
  if(entity?.status!=='entering'||entity.x!==reference.x||entity.z!==reference.z||
     (entity.motionPhase??0)!==reference.phase)return false;
  if(reference.purpose==='center')return center?.id==='structure-'+reference.targetId&&entity.targetId===center.id&&
   center.x===reference.targetX&&center.z===reference.targetZ&&nativeShelteredWaveCenter(state,center);
  return reference.purpose===undefined&&center?.id==='structure-'+reference.centerId&&
   center.x===reference.centerX&&center.z===reference.centerZ&&entity.targetId==='plant-'+reference.targetId&&
   nativeShelteredPressureWave(state)&&state.plants.some(plant=>
    plant.id===entity.targetId&&plant.alive&&plant.x===reference.targetX&&plant.z===reference.targetZ);
 }
 function initialCropRouteRig(reference,signal){
  if(closed||state.biome!=='sabana'&&!nativeShelteredPressureWave(state)||reference.kind!==26||
     reference.purpose!==undefined&&reference.purpose!=='center'||signal.aborted)return null;
  const id='animal-'+reference.actorId,entry=entries.get(id);
  if(initialCropRigRequests.has(id)||entry?.actor||entry?.pendingActor)return null;
  // This selects the ordinary clip meshes for the original rig ticket. The
  // requested publication and the separate route ticket still own admission.
  const request={reference,signal};initialCropRigRequests.set(id,request);
  return ()=>{
   if(initialCropRigRequests.get(id)===request)initialCropRigRequests.delete(id);
   request.releasePriority?.();
  };
 }
 function loadInitialCropRigBakes(id,entry,walking,running){
  if(!matchesInitialCropRig(id,entry))return null;
  const request=initialCropRigRequests.get(id);
  const signal=AbortSignal.any([request.signal,entry.controller.signal]);
  return new Promise(resolve=>{
   const finish=value=>{signal.removeEventListener('abort',cancel);resolve(value);};
   const cancel=()=>finish(null);
   signal.addEventListener('abort',cancel,{once:true});
   if(signal.aborted){cancel();return;}
   Promise.all([walking,running]).then(([walk,run])=>finish(
    initialCropRigRequests.get(id)===request&&matchesInitialCropRig(id,entry)&&walk&&run?{walk,run}:null));
  });
 }
 function restoreGuardianInterruption(fall){
  const {pose,reference:route,assignmentSequence,hitAt:at,retreat}=fall,entry=entries.get(pose.actorId);
  if(closed||!entry||entry.cropOwner||entry.cropPending||entry.guardianInterruption||
     [...entries.values()].some(item=>item.cropOwner||item.cropStopOwner)||
     entry.entity?.magicImpact?.at!==at||!entry.actor?.recoveredGuardianPoseCurrent(pose))
   throw Error('Guardian interruption lost its recovered actor');
  entry.guardianInterruption={route,assignmentSequence,at,retreat};
 }
 function currentGuardianInterruption({reference,hitAt}){
  const entry=entries.get('animal-'+reference.actorId),interruption=entry?.guardianInterruption;
  return !closed&&!!interruption&&interruption.at===hitAt&&entry.entity?.magicImpact?.at===hitAt&&
   !entry.cropOwner&&!entry.cropPending&&entry.actor?.root.visible===true&&
   sameNativeAnimalCropReference(interruption.route,reference);
 }
 function guardianRecoveryExitPending(reference){
  if(reference.kind!==26)return false;
  const id='animal-'+reference.actorId,entry=entries.get(id),record=entry?.guardianInterruption;
  if(!record||entry.entity?.magicImpact?.at!==record.at||poses.get(id)?.visualTransition!=='recovery-exit')return false;
  const old=record.route,next=reference.worldBoundary,previous=old.worldBoundary,entity=entry.entity;
  const retreat=reference.purpose==='retreat',exit=entity.exit??entity.spawn;
  if(retreat!==record.retreat||(retreat?(!guardianRetreatWitness(state,entity)||exit?.x!==reference.targetX||exit?.z!==reference.targetZ):
    entity.targetId!==(['center','gate'].includes(reference.purpose)?'structure-':'plant-')+reference.targetId))return false;
  return reference.bodyId===old.bodyId&&next.nativeSession===previous.nativeSession&&next.authorityEpoch===previous.authorityEpoch&&
   next.ticket>previous.ticket&&next.effectiveTime>=record.at&&reference.requestSequence>record.assignmentSequence&&
   (reference.slot!==old.slot||reference.generation!==old.generation)&&
   entity.x===reference.x&&entity.z===reference.z&&(entity.motionPhase??0)===reference.phase&&
   (entity.heading??0)===reference.yaw;
 }
 function nativeCropLease(){
  let lease=null;
  for(const {cropOwner} of entries.values()){
   if(!cropOwner)continue;
   const {worldBoundary,endTime}=cropOwner.proof.reference;
   if(lease){
    lease.start=Math.max(lease.start,worldBoundary.effectiveTime);
    lease.end=Math.max(lease.end,endTime);
   }else lease={start:worldBoundary.effectiveTime,end:endTime};
  }
  return lease;
 }
 function retireCrop(owner){
  const release=()=>{owner.binding.dispose();owner.variant.dispose();owner.motion.dispose();};
  if(pipelineAdmission?.deferRelease)pipelineAdmission.deferRelease(owner.actor.root,release);else release();
 }
 function releaseCropOwner(entry){
  const owner=entry.cropOwner;if(!owner)return;
  owner.binding.detach();owner.variant.deactivate();entry.historyNeedsTrace=true;entry.cropOwner=null;entry.motion=null;entry.motionBinding=null;retireCrop(owner);
 }
 function prepareCropTerrainRetention(view){
  const parts=[];
  for(const [id,entry] of entries){
   if(entry.cropPending)throw Error('Animal crop preparation still owns its terrain');
   const owner=entry.cropOwner??entry.cropStopOwner;if(!owner)continue;let live=true;
   const valid=()=>live&&!closed&&entries.get(id)===entry&&(entry.cropOwner??entry.cropStopOwner)===owner&&!entry.cropPending&&
     owner.variant.current()&&owner.support.valid()&&owner.support.unchangedBy(view);
   const check=()=>{if(!valid())throw Error('Terrain changes an admitted animal crop program');};check();
   parts.push({object:owner.actor.root,signal:entry.controller.signal,valid,eventRoots:()=>[owner.actor.root],
     presentation:()=>({show:[],hide:[]}),activate(){check();return true;},attach:check,rollback(){},
     finalize(){check();return {retire(){live=false;},notify(){}};},rollbackFinalized(){},cancel(){live=false;}});
  }
  return parts;
 }
 async function prepareShieldCropStop(input,support,{signal}){
  const completed=input.completionSequence!==undefined;
  const copy=completed?copyNativeShieldCropExpiry:copyNativeShieldCropStop,same=completed?sameNativeShieldCropExpiry:sameNativeShieldCropStop;
  const stop=copy(input);
  const id='animal-'+stop.actorId,entry=entries.get(id),previous=entry?.cropOwner;
  const ref=previous?.proof.reference;
  const at=stop.worldBoundary.effectiveTime;
  if(!ref||ref.kind!==(completed?27:26)||ref.purpose!==(completed?stop.purpose:undefined)||ref.bodyId!==stop.bodyId||ref.targetId!==stop.targetId||
     ref.worldBoundary.ticket!==(completed?stop.strikeTicket:stop.routeTicket)||!support?.valid()||signal.aborted||
     (completed?previous.proof.attackId!==stop.attackId||ref.endTime>at||!['x','z','yaw','phase'].every(k=>ref[k]===stop[k]):
       ref.slot!==stop.slot||ref.generation!==stop.generation||previous.proof.assignmentSequence!==stop.assignmentSequence))
    throw Error('Shield stop lacks its admitted animal crop');
  const actor=previous.actor,entity=entry.entity;
  const stoppedPose=()=>state.elapsed===at&&entity.x===stop.x&&entity.z===stop.z&&
    entity.heading===stop.yaw&&entity.motionPhase===stop.phase;
  // Expiry is inside an advance. Its prepared frame owns the cut pose while
  // the last visible publication still owns the earlier pose of this route.
  const retainedPose=()=>state.elapsed>=ref.worldBoundary.effectiveTime&&state.elapsed<at&&
    (completed?entity.status==='attacking'&&entity.attackId==='attack-'+stop.attackId:stop.removal&&entity.motionPhase<=stop.phase);
  const current=()=>!closed&&!signal.aborted&&entries.get(id)===entry&&entry.entity===entity&&
   entry.cropOwner===previous&&!entry.cropPending&&(stoppedPose()||retainedPose())&&
   entity.targetId===(stop.purpose==='center'?'structure-':'plant-')+stop.targetId&&!historyRun&&!poses.has(id)&&support.valid();
  const clip=!completed&&(stop.removal?stop.running:entity.status==='entering')?'Running':'Walking';
  return prepareStationaryCrop({entry,previous,stop,support,clip,signal,stillCurrent:current,
   accepts:proof=>same(copy(proof),stop),label:'shield crop stop'});
 }
 async function prepareCenterRuinStrike(source,owner,{signal}){
  const {reference:ref,attackId}=owner,id='animal-'+ref.actorId;
  const entry=entries.get(id),previous=entry?.cropOwner,held=previous?.proof;
  const support=previous?.support,entity=entry?.entity;
  if(!centerRuinStrikeCompletions(source).includes(owner)||!held||held.attackId!==attackId||
     held.assignmentSequence!==owner.assignmentSequence||!sameNativeAnimalCropReference(held.reference,ref)||
     !sameNativeAnimalCropReference(held.preparedReference,owner.preparedReference)||!support?.valid())
    throw Error('Center ruin lacks its finishing strike rig');
  const stillCurrent=()=>!closed&&!signal.aborted&&entry.cropOwner===previous&&entries.get(id)===entry&&
   entry.entity===entity&&!entry.cropPending&&!historyRun&&!poses.has(id)&&support.valid()&&
   previous.cropWaveId===state.raid?.id&&state.elapsed>=ref.worldBoundary.effectiveTime&&
   state.elapsed<=source.boundary.effectiveTime&&nativeAnimalCropPublicationMatches(state,held);
  const stop={...ref,worldBoundary:{...source.boundary,effectiveTime:source.end}};
  return prepareStationaryCrop({entry,previous,stop,support,clip:'Walking',signal,stillCurrent,
   accepts:proof=>verifiesCenter(source,stop.worldBoundary,proof),label:'center ruin strike'});
 }
 async function prepareStationaryCrop({entry,previous,stop,support,clip,signal,stillCurrent,accepts,label}){
  const {actor}=previous,id=entry.entity.id;
  const check=()=>{if(!stillCurrent())throw Error(`${label} pose changed before capture`);};
  check();
  const bank=clip==='Running'?bakedRunBank:bakedWalkBank;
  const bake=await bank.get(entry.species);check();
  const anchor=actor.root.getWorldPosition(new Vector3()),q=actor.root.getWorldQuaternion(new Quaternion());
  const yaw=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y));
  const transform=createNativeStationaryGpuTransform({origin:stop,height:support.point.height,heading:stop.yaw,
   anchorPosition:anchor,anchorYaw:yaw,heightOffset:0,label});
  const motion={...transform,actorId:id,status:()=>({installed:{start:transform.bindingAnchor}})};
  const phase=uniform(stop.phase);
  const phases={clipNames:[clip],clipNode:int(0),resolve:()=>phase,sampleClip:()=>clip,sampleForClip:()=>stop.phase};
  let variant,binding;
  try{
   // Stay on the same admitted baked meshes during the capture.
   variant=actor.prepareNativeMotionVariant(phases,{clipBakes:[bake],clip:'Walking'});
   binding=previous.binding.prepareReplacement({motion,getPickTime:()=>stop.worldBoundary.effectiveTime,
    meshes:variant.materialAlternatives.map(item=>item.mesh),materialAlternatives:variant.materialAlternatives,
    replicaSources:variant.replicaSources});
  }catch(error){variant?.dispose();motion.dispose();throw error;}
  const candidate={actor,motion,binding,variant,support,stop},alternatives=binding.materialAlternatives();
  let phaseState='prepared',approved=false,capturing=false;
  const valid=()=>phaseState!=='retired'&&stillCurrent()&&(phaseState==='attached'?
   binding.current()&&variant.current():variant.valid()&&(capturing||binding.canActivate()));
  const rollback=()=>{
   if(phaseState!=='attached')return;
   binding.rollbackActivation();variant.rollbackActivation();
   entry.motionBinding=previous.binding;entry.motion=previous.motion;
   phaseState='prepared';
  };
  return {object:actor.root,signal,include:alternatives.map(item=>item.mesh),materialAlternatives:alternatives,
   eventRoots:()=>[actor.root],presentation:()=>({show:[],hide:[]}),valid,
   capturePresentation(record){capturing=true;try{return binding.capturePresentation(record);}finally{capturing=false;}},
   accept(proof){check();if(!accepts(proof))throw Error(`${label} proof changed`);approved=true;},
   activate(){return approved&&valid();},
   attach(){
    if(!approved||!valid())throw Error(`${label} became stale`);
    variant.activate();try{binding.activate();}catch(error){variant.rollbackActivation();throw error;}
    entry.motion=motion;entry.motionBinding=binding;phaseState='attached';
   },
   rollback,
   finalize(){
    if(!approved||!valid()||phaseState!=='attached')throw Error(`${label} was not attached`);
    return {retire(){
     entry.cropOwner=null;entry.cropStopOwner=candidate;
     phaseState='retired';retireCrop(previous);
    },notify:onSelectableChange};
   },
   rollbackFinalized(){},
   cancel(){if(phaseState==='retired')return false;rollback();phaseState='retired';binding.dispose();variant.dispose();motion.dispose();return true;}
  };
 }
 async function prepareRecoveredCrop(source,terrain,{signal,isCurrent,getPickAge}){
  const profile=nativeWorkerRouteRecoveryProfile(source.resources.kind),resources=profile.copyResources(source.resources,source.recoveryCut);
  const proof=resources[profile.bindingField],ref=proof.reference,execution=source.execution;
  const endpoint=execution?.arrived===true&&(source.recoveryCut?
    source.cropWaveId&&recoveredCropWaveEndpoint(proof,execution.executedThrough)||
      centerRuinApproachEndpoint(source.ruin,source.recoveryCut,proof,execution.executedThrough,source.pendingRuin)||
      nativeRefugeApproachEndpoint(source.recoveryCut,proof,execution.executedThrough,source.refuge)||
      nativeRaidFlightApproachEndpoint(source.recoveryCut,proof,execution.executedThrough,source.flightHome):
    nativeAnimalApproachEndpoint(resources.worldBoundary,proof,execution.executedThrough))&&
    matchesNativeAnimalEndpointPose(execution,resources.presentation);
  if(execution?.kind!==profile.executionKind||execution.arrived!==false&&!endpoint||execution.actorId!==ref.actorId||
     execution.bodyId!==ref.bodyId||!profile.sameAttestation(proof,execution.binding)||
     execution.executedThrough<ref.worldBoundary.effectiveTime||execution.executedThrough>=ref.endTime&&!endpoint||
     !isCurrent()||typeof pipelineAdmission?.prepareAndPublish!=='function')throw Error('Invalid recovered crop source');
  const proposal=copyNativeAnimalCropProposal({...resources.presentation,
    version:1,kind:ref.kind===26?'native-animal-crop-route-proposal':'native-animal-crop-strike-proposal',
    reference:ref,worldBoundary:ref.worldBoundary,authorizedAutonomy:false},ref.kind);
  const support=terrain.prepareAnimalCrop(proposal,{terrainManifest:source.terrainManifest});
  let part,adopted=false;
  try{
   part=await prepareAnimalCrop(proposal,support,{signal,getPickAge,recovery:{execution,isCurrent,attackId:proof.attackId,cropWaveId:source.cropWaveId}});
   const {object,options}=part.request;
   const publish=()=>{
    if(!part.valid())throw Error('Recovered crop rig changed during admission');
    part.activate();part.finalize(resources);adopted=true;
   };
   if(part.requests)await pipelineAdmission.prepareManyAndPublish(part.requests,publish);
   else await pipelineAdmission.prepareAndPublish(object,options,publish);
   if(!adopted)throw Error('Recovered crop rig was not admitted');
  }finally{if(!adopted)part?.cancel();}
 }
 // Replay can change an attacking actor to retreating while admission of
 // its last attack still owns the rig. Wait for that owner before taking
 // the promises for the next locomotion clips.
 async function prepareCropLocomotion(id,entry,check){
  await Promise.all([entry.runReady,entry.attackReady]);check();
  requestBakedWalk(id,entry);await entry.walkLoad;await entry.walkReady;check();
 }
 async function prepareRecoveredStationaryCrop(ref,{signal,isCurrent,waiting=false,pending=false}){
  const id='animal-'+ref.actorId,entry=entries.get(id);
  if(!entry)throw Error('Recovered stationary animal has no roster entry');
  await entry.ready;
  await prepareCropLocomotion(id,entry,()=>{signal?.throwIfAborted();if(closed||entries.get(id)!==entry||!isCurrent())throw Error('Recovered stationary animal changed during admission');});
  const actor=entry.actor,status=entry.entity?.status,retreat=ref.purpose==='retreat';
  const pendingStatus=retreat?status==='retreating':['entering','walking'].includes(status);
  const running=pending&&pendingStatus&&status!=='walking';
  if(running){requestBakedRun(id,entry);await entry.runReady;}
  const current=()=>!closed&&!signal?.aborted&&isCurrent()&&entries.get(id)===entry&&
   entry.actor===actor&&actor?.root.visible&&(running?actor.isBakedRunning():actor.isBakedWalking())&&!entry.cropOwner&&!entry.cropPending&&
   (!waiting||entry.entity?.status==='waiting'&&!entry.entity.path)&&
   (!pending||pendingStatus&&entry.entity?.status===status&&!entry.entity.path)&&
   actor.root.position.x===ref.x&&actor.root.position.z===ref.z&&actor.root.rotation.y===ref.yaw;
  if(!current())throw Error('Recovered animal is missing its stationary rig');
  return {root:actor.root,current};
 }
 // Keep one rig per live body. A new program supersedes the old material
 // locally, even while the asset bank is still loading that same rig.
 async function prepareObserved(packet,signal){
  const ref=packet.reference,id='animal-'+ref.actorId,entry=entries.get(id);
  const check=()=>{
   if(signal.aborted||closed||entries.get(id)!==entry||entry.entity?.bodyId!==ref.bodyId)
    throw new DOMException('Animal no longer observed','AbortError');
  };
  check();
  await entry.ready;check();
  if(!entry.actor||!entry.bakeInstalled)throw Error('Observed animal lacks its original rig');
  const clips=await programClips(entry.species,ref);
  check();
  const support=await motionFeed.prepareTerrain(packet,signal);
  check();
  if(!support)throw Error('Observed animal lacks terrain support');
  if(!support.valid())return {valid:()=>false};
  entry.actor.update();
  // Pose packets and motion programs arrive on independent ports. A new
  // locomotion program can precede the end of a physical fall on Surface.
  // Keep the latest ticket without retrying its pipeline on every frame.
  const available=()=>entry.actor.nativeVariantSourceSafe?.()!==false;
  const deferred={valid:()=>false,readyToRetry:available};
  if(!available())return deferred;
  const staged=stageProgram(entry.actor,ref,support,clips);
  const {actor,binding,variant,meshes,clockNode}=staged;
  let active=false,retired=false;
  const valid=()=>!retired&&active&&binding.current()&&variant.current()&&support.valid()&&available();
  function dispose(){
   if(retired)return;
   retired=true;
   signal.removeEventListener('abort',dispose);
   if(active){binding.detach();variant.deactivate();}
   retireCrop(staged);
  }
  try{
   check();
   signal.addEventListener('abort',dispose,{once:true});
   await pipelineAdmission.prepareAndPublish(actor.root,{signal,include:meshes,materialAlternatives:binding.materialAlternatives()},()=>{
    check();
    if(!support.valid()||!available())return;
    if(!binding.canActivate()||!variant.valid())throw Error('Observed animal rig changed');
    variant.activate();
    try{binding.activate();}catch(error){variant.rollbackActivation();throw error;}
    active=true;
    onSelectableChange();
   });
   check();
   if(!support.valid()){dispose();return {valid:()=>false};}
   if(!available()){dispose();return deferred;}
   if(!valid())throw Error('Observed program was not installed');
   return {clockNode,valid,dispose};
  }catch(error){dispose();throw error;}
 }
 function sampleObserved(now){
  view.tickAttachments(now);
  for(const [id,entry] of entries){
   if(!entry.actor)continue;
   const sample=view.sample(id,now);
   if(sample?.resource)sample.resource.clockNode.value=sample.age;
   else if(view.refresh(id))entry.actor.update();
  }
 }
 // One shader, authored clip selection and picking transform for both delivery
 // protocols. The observer never grants or validates a gameplay action.
 function programClips(species,ref){
  return ref.kind===26?Promise.all([bakedWalkBank.get(species),bakedRunBank.get(species)]):
   Promise.all([bakedAttackBank.get(species,animalProgramClips(ref)[0])]);
 }
 function stageProgram(actor,ref,support,clips,oldBinding=null,getPickAge){
  const id='animal-'+ref.actorId,travel=ref.kind===26,names=animalProgramClips(ref);
  let variant,binding,motion;
  try{
   const anchor=actor.root.getWorldPosition(new Vector3()),q=actor.root.getWorldQuaternion(new Quaternion()),yaw=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.y*q.y+q.z*q.z));
   if(!travel&&(clips[0]?.meta.clip!==names[0]||Math.fround(clips[0].meta.duration)!==Math.fround(ref.duration)))throw Error('Animal strike changed its original clip');
   const program=createAnimalProgramMotion(ref,support,{anchorPosition:anchor,anchorYaw:yaw,resourceRegistry,getPickAge,observed:!!observed});
   const {phaseSource,sampleAt}=program;
   motion=program.motion;
   variant=actor.prepareNativeMotionVariant(phaseSource,{clipBakes:clips,clip:'Walking'});
   const meshes=variant.materialAlternatives.map(v=>v.mesh),options={motion,getPickTime:sampleAt,meshes,materialAlternatives:variant.materialAlternatives,replicaSources:variant.replicaSources};
   binding=oldBinding?oldBinding.prepareReplacement(options):bindWebGpuActorMotion({root:actor.root,renderer,actorId:id,resourceRegistry,staged:true,...options});
   return {actor,variant,motion,binding,meshes,clockNode:program.clockNode};
  }catch(error){binding?.dispose();variant?.dispose();motion?.dispose();throw error;}
 }
 async function prepareAnimalCrop(packet,support,{signal,getPickAge,recovery=null,encounterRetreat=null}){
  const ref=packet.reference,id='animal-'+ref.actorId,entry=entries.get(id),previous=entry?.cropOwner,travel=ref.kind===26;
  const center=ref.purpose==='center',gate=ref.purpose==='gate',wall=ref.purpose==='wall',targetId=(center||gate||wall?'structure-':'plant-')+ref.targetId;
  if(observed)throw Error('Observed animals do not accept preparation requests');
  const names=animalProgramClips(ref),key=travel?'nativeAnimalCropRouteBinding':'nativeAnimalCropStrikeBinding';
  const heldApproach=encounterRetreat?.approach;
  const recoveredWaveStrike=()=>center&&!travel&&recovery?.cropWaveId&&recovery.cropWaveId===state.raid?.id&&
    nativeAnimalCropPublicationMatches(state,{reference:ref,attackId:recovery.attackId});
  const shelteredWave=()=>!encounterRetreat&&nativeShelteredPressureWave(state)&&
    (!center||nativeShelteredWaveCenter(state,state.structures.find(s=>s.id===targetId))||recoveredWaveStrike())&&
    (!recovery||recovery.cropWaveId===state.raid.id);
  const isEncounterRetreat=()=>!!heldApproach&&travel&&ref.purpose==='retreat'&&!recovery&&
    encounterRetreat.version===1&&sameNativeAnimalCropReference(encounterRetreat.reference,ref)&&
    sameNativeAnimalCropReference(heldApproach.reference,previous?.proof?.reference)&&
    sameNativeAnimalCropReference(heldApproach.preparedReference,previous?.proof?.preparedReference)&&
    heldApproach.assignmentSequence===previous.proof.assignmentSequence&&entry.cropOwner===previous&&
    heldApproach.reference.purpose==='center'&&heldApproach.reference.bodyId===ref.bodyId&&
    state.elapsed===ref.worldBoundary.effectiveTime&&encounterRetreat.at>state.elapsed&&encounterRetreat.at-state.elapsed<=.020000001&&
    entry.entity.targetId==='structure-'+heldApproach.reference.targetId&&['walking','entering'].includes(entry.entity.status)&&
    entry.entity.hitsRemaining===1&&(entry.entity.exit??entry.entity.spawn)?.x===ref.targetX&&
    (entry.entity.exit??entry.entity.spawn)?.z===ref.targetZ;
  const source=()=>entry?.entity?.id===id&&(entry.entity.species==='warthog'||gate&&nativeDamagedGatePresentation(state,entry.entity,ref)||shelteredWave()||
    !center&&nativeShelteredCropRaid(state,entry.entity)||
    (center||ref.purpose==='retreat')&&
      !encounterRetreat&&nativeCenterPresentationActor(state,entry.entity))&&
    (encounterRetreat?isEncounterRetreat():ref.purpose==='retreat'?
    (entry.entity.status==='retreating'||nativeFarmBirthRetreatAtOrigin(state,entry.entity,ref))&&
    nativeRetreatBudgetAllowed(state,entry.entity)&&!entry.entity.targetId&&
    (entry.entity.exit??entry.entity.spawn)?.x===ref.targetX&&(entry.entity.exit??entry.entity.spawn)?.z===ref.targetZ:
    entry.entity.targetId===targetId&&(!(center||gate||wall)||recoveredWaveStrike()||state.structures.some(target=>target.id===targetId&&
      (gate||wall?target.kind==='wall'&&Boolean(target.gate)===gate:target.kind==='center')&&target.status==='intact'&&target.x===ref.targetX&&target.z===ref.targetZ)))&&
    !entry.entity.magicDown&&!poses.has(id)&&!provisional.byTarget.has(id)&&!historyRun&&
    (recovery?!previous&&recovery.isCurrent()&&state.elapsed===recovery.execution.executedThrough&&
      nativeAnimalCropPublicationMatches(state,{reference:ref,attackId:recovery.attackId})&&entry.entity.heading===recovery.execution.yaw&&
      entry.entity.motionPhase===recovery.execution.phase&&['x','z'].every(k=>entry.entity[k]===recovery.execution[k])&&
      (travel||entry.entity.animation===names[0]&&entry.entity.attackDuration===ref.duration&&
       entry.entity.attackRemaining===recovery.execution.attackRemaining&&entry.entity.hitApplied===false):
      travel?(encounterRetreat?isEncounterRetreat():!previous):
      ref.restore?!previous&&entry.entity.status==='attacking'&&entry.entity.attackId==='attack-'+ref.restore.attackId&&
      entry.entity.animation===names[0]&&entry.entity.attackDuration===ref.duration&&entry.entity.attackRemaining===ref.restore.remaining&&
      entry.entity.hitApplied===false&&entry.entity.x===ref.x&&entry.entity.z===ref.z&&entry.entity.heading===ref.yaw&&entry.entity.motionPhase===ref.phase:
      previous?.proof?.assignmentSequence===ref.routeAssignment&&previous.proof.reference.worldBoundary.ticket===ref.routeTicket&&
      previous.proof.reference.bodyId===ref.bodyId&&previous.proof.reference.purpose===ref.purpose);
  if(!source()||entry.cropPending||!support?.valid()||signal?.aborted||!pipelineAdmission||!bakedWalkBank||!bakedRunBank||!travel&&!bakedAttackBank)
    throw Error('Animal crop source or original clip bank unavailable');
  // The original rig can already be resident while a route or strike still
  // needs its own pipeline tickets. Keep that same root's claim through READY.
  const pending={signal};let oldBinding,oldMotion;
  let activated=false,finished=false,owner=null,variant=null,binding=null,motion=null;
  entry.cropPending=pending;
  const current=()=>!closed&&!finished&&!signal.aborted&&entries.get(id)===entry&&entry.cropPending===pending&&source()&&support.valid();
  const check=()=>{if(!current())throw new DOMException('Animal crop source changed','AbortError');};
  function restore(){
   if(!activated)return;
   if(oldBinding)binding.rollbackActivation();else binding.detach();variant.rollbackActivation();
   entry.motion=oldMotion;entry.motionBinding=oldBinding;activated=false;
  }
  function cancel(){
   if(finished)return false;restore();finished=true;signal.removeEventListener('abort',cancel);pending.releasePriority?.();if(entry.cropPending===pending)entry.cropPending=null;
   if(owner)retireCrop(owner);else{binding?.dispose();variant?.dispose();motion?.dispose();}
   queueMicrotask(()=>{
    if(closed||entries.get(id)!==entry||entry.cropPending||entry.cropOwner||entry.controller.signal.aborted)return;
    requestBakedRun(id,entry);requestBakedAttack(id,entry);prepareLateHistoricalMotion(id,entry);
   });
   return true;
  }
  pending.cancel=cancel;signal.addEventListener('abort',cancel,{once:true});
  // A speculative historical binding has no published ownership yet. Its
  // admission still owns its compile and fence-based disposal after abort.
  const speculative=entry.motionPreparing;
  if(speculative){entry.motionPreparing=null;speculative.controller.abort();}
  try{
   prioritizeCropDependency(entry);
   await entry.ready;check();
   if(travel||ref.restore||recovery){
    // Let already-issued admissions publish or retire on this same actor. Its
    // crop request now owns further clip selection through GPU acquisition.
    await prepareCropLocomotion(id,entry,check);
    // A cold restore can start at a stationary strike with no prior Running
    // admission. Its later terminal hit can publish Retreat before another GO.
    if(nativeFarmBirthRetreatAtOrigin(state,entry.entity,ref)||shelteredWave()||nativeShelteredCropRaid(state,entry.entity)||
       travel&&center&&entry.entity.status==='entering'&&nativeCenterPresentationActor(state,entry.entity)){
     requestBakedRun(id,entry,pending);await entry.runReady;check();
     if(!entry.runInstalled)throw Error('Native raid lacks its original running rig');
    }
   }
   oldBinding=entry.motionBinding;oldMotion=entry.motion;
   const actor=entry.actor;if(!actor?.root?.visible||!entry.bakeInstalled||entry.runPending||entry.bakePending||entry.motionPreparing)
     throw Error('Animal crop has no stable original walking rig');
   const clips=await programClips(entry.species,ref);check();
   const staged=stageProgram(actor,ref,support,clips,oldBinding,getPickAge);
   ({variant,binding,motion}=staged);
   const {meshes}=staged;
   const cropWaveId=shelteredWave()?state.raid.id??null:null;
   owner={actor,binding,motion,variant,support,proof:null,cropWaveId};
   const valid=()=>current()&&(activated?binding.current()&&variant.current():variant.valid()&&binding.canActivate());
   const part={request:{object:actor.root,options:{signal,include:meshes,materialAlternatives:binding.materialAlternatives()}},cropWaveId,valid,cancel,
    rollback(){check();restore();},activate(){if(!valid()||activated)throw Error('Animal crop activation changed');variant.activate();
      try{binding.activate();}catch(error){variant.rollbackActivation();throw error;}activated=true;entry.motion=motion;entry.motionBinding=binding;},
    validateCommit(data){const proof=copyNativeAnimalCropAttestation(data[key],ref.kind);
      if(!activated||!valid()||!sameNativeAnimalCropReference(recovery?proof.reference:proof.preparedReference,ref)||
         encounterRetreat&&(proof.reference.worldBoundary.effectiveTime!==encounterRetreat.at||proof.assignmentSequence!==encounterRetreat.intent+3))
        throw Error('Animal crop lost its acquired rig');return proof;},
    finalize(data){owner.proof=part.validateCommit(data);entry.cropOwner=owner;entry.cropPending=null;entry.guardianInterruption=null;finished=true;signal.removeEventListener('abort',cancel);pending.releasePriority?.();
      if(previous)retireCrop(previous);else if(entry.cropStopOwner){const held=entry.cropStopOwner;entry.cropStopOwner=null;retireCrop(held);}
      else if(oldBinding||oldMotion){const release=()=>{oldBinding?.dispose();oldMotion?.dispose();};pipelineAdmission.deferRelease(actor.root,release);}
      onSelectableChange();}};
   if(center&&!travel){
    // Detaching the strike reinstalls the materials from its staged binding.
    // Admit that exact return on the live meshes before the strike can start.
    const materialAlternatives=binding.restorationMaterialAlternatives();
    // A last or collapsing hit may publish Retreat before the route GO.
    const target=state.structures.find(target=>target.id===targetId);
    const mayRetreat=entry.entity.hitsRemaining===1||!centerSurvivesStrikes(target,entry.entity,1);
    const include=mayRetreat?[...meshes,...actor.bakedRunningMeshes()]:meshes;
    part.requests=[{object:actor.root,options:{signal,include,materialAlternatives}},part.request];
   }
   return attachNativeSourcePresentation(part,()=>activated);
  }catch(error){cancel();throw error;}
 }

 function remove(id,entry){entry.cropPending?.cancel?.();releaseCropOwner(entry);if(entry.cropStopOwner){retireCrop(entry.cropStopOwner);entry.cropStopOwner=null;entry.motion=null;entry.motionBinding=null;}walkRetries.cancel(id);runRetries.cancel(id);reconciling.delete(entry);entry.motionPreparing?.controller.abort();if(historyRun?.entries.has(id))historyRun.invalid=true;finishTarget(id);onSelectableChange();entries.delete(id);entry.entity=null;entry.controller.abort();releaseRosterMotion(entry,pipelineAdmission);releaseRosterActor(entry.actor,pipelineAdmission);disposePendingRosterActor(entry,pipelineAdmission);}
 function sync(){
  if(closed)return;const desired=new Map();for(const entity of observed?.animals??state.raid?.animals??[]){if(entity.status==='gone'||onlyActorId!==null&&entity.id!==onlyActorId)continue;if(typeof entity.id!=='string'||!entity.id||desired.has(entity.id))throw Error('Invalid confirmed animal roster');desired.set(entity.id,entity);}
  for(const [id,entry] of entries){const entity=desired.get(id);if(!entity||entity.species!==entry.species||observed&&entry.entity.bodyId!==entity.bodyId){
    const owner=entry.cropOwner,reference=owner?.proof?.reference;remove(id,entry);
    if(!entity&&reference?.purpose==='retreat'&&state.elapsed>=reference.endTime)onNativeCropStrikeRetired(reference,owner.cropWaveId);
  }}
  for(const [id,entity] of desired){let entry=entries.get(id);if(entry){const sameProgram=observed&&entity.reference&&entity.reference===entry.entity.reference;const statusChanged=entry.lastStatus!==entity.status;entry.lastStatus=entity.status;entry.entity=entity;
    if(observed){
     if(!sameProgram||view.refresh(id,true)||poses.has(id)||entry.actor?.isPhysical?.())entry.actor?.update();
     continue;
    }
    const proof=entry.cropOwner?.proof,route=proof?.reference,impact=entity.magicImpact;
    if(route?.kind===26&&(!route.purpose||route.purpose==='retreat')&&entry.cropOwner.cropWaveId===state.raid.id){
     const stop=nativeWaveCropReservationRetirement(state,entity,route)??nativeWaveCropLossRetirement(state,entity,route);
     if(stop){
      const {cropWaveId}=entry.cropOwner;
      releaseCropOwner(entry);
      onNativeCropStrikeRetired(route,cropWaveId,stop);
     }
    }
    if(entry.cropOwner&&route?.kind===26&&(entity.status==='retreating'||route.purpose==='center')&&entry.cropOwner.cropWaveId===state.raid.id){
     const approach=route.purpose==='center';
     const stop=approach?nativeWaveApproachRetirement(state,entity):
       nativeWaveRetreatStop(state,entity,route,proof.assignmentSequence);
     if(stop?.bodyId===route.bodyId&&stop.assignmentSequence===proof.assignmentSequence&&
        (!approach||stop.center==='structure-'+route.targetId)&&stop.at>=route.worldBoundary.effectiveTime&&
        (stop.at<=route.endTime||approach&&matchesNativeAnimalEndpointPose(stop,entry.cropOwner.support.presentation))&&
        entity.x===stop.x&&entity.z===stop.z&&entity.heading===stop.yaw&&entity.motionPhase===stop.phase){
      const {cropWaveId}=entry.cropOwner;
      releaseCropOwner(entry);
      onNativeCropStrikeRetired(route,cropWaveId,approach?stop:null);
     }
    }
    const retreat=!!route&&entity.magicHealth===0&&guardianRetreatWitness(state,entity);
    const interruptible=route?.kind===26?!['retreat','gate','wall'].includes(route.purpose):
      route?.kind===27&&!['gate','wall'].includes(route.purpose)&&entity.attackId==='attack-'+proof.attackId&&(entity.status==='walking'||retreat)&&entity.hitApplied===true;
    if(entry.cropOwner&&interruptible&&impact&&(entity.magicHealth>0||retreat)&&
       !entity.targetId&&!entity.reservation&&nativeShelteredCropRaid(state,entity)&&
       impact.at>=route.worldBoundary.effectiveTime&&impact.at<route.endTime&&
       state.events.some(event=>event.type==='GuardianMagicHit'&&event.targetId===id&&event.species===entity.species&&
         event.simulationTime===impact.at&&event.health===impact.health&&event.presentation?.cueAt===impact.impactAt&&
         ['x','y','z'].every(key=>event.presentation[key]===impact.point[key]))){
     entry.guardianInterruption={route,assignmentSequence:proof.assignmentSequence,at:impact.at,retreat};
     releaseCropOwner(entry);
     onNativeCropInterrupted(route);
    }
    if(entry.cropOwner?.proof?.reference.kind===27&&(entity.attackId!==('attack-'+entry.cropOwner.proof.attackId)||entity.status!=='attacking'&&entity.hitApplied===true)&&
       state.elapsed>=entry.cropOwner.proof.reference.endTime){
      const {proof:{reference},cropWaveId}=entry.cropOwner;
      releaseCropOwner(entry);
      onNativeCropStrikeRetired(reference,cropWaveId);
    }
    entry.admissionEpoch=(entry.admissionEpoch??0)+1;if(statusChanged){walkRetries.reset(id,entry);runRetries.reset(id,entry);entry.bakeFailed=false;entry.runFailed=false;}if(!historyRun?.entries.has(id))entry.actor?.update();if(entry.actor)retryDeferredActions(id,entry);if(statusChanged&&entry.actor)requestBakedWalk(id,entry);if(entry.actor){requestBakedRun(id,entry);requestBakedAttack(id,entry);prepareLateHistoricalMotion(id,entry);}continue;}entry={species:entity.species,entity,lastStatus:entity.status,controller:new AbortController(),actor:null};entries.set(id,entry);
   entry.ready=Promise.resolve().then(async()=>{const selectedBake=bakedWalk,selected=selectedSet.has(id);if(experimentalHistoricalMotion)entry.phase=createConfirmedGpuAnimationPhase({clock:experimentalHistoricalMotion.clock,resourceRegistry,pool:phasePool});if(closed||entries.get(id)!==entry||entry.controller.signal.aborted)throw new DOMException('Actor preparation cancelled','AbortError');
    // A requested route at birth can share the first rig ticket with both
    // clip meshes. Unrequested crop actors keep the late admission path.
    const center=state.structures?.find(s=>s.id===entry.entity.targetId&&s.kind==='center');
    const nocturnalLocomotion=!observed&&!selectedBake&&bakedWalkBank&&(bakedWalkSpecies===null||entry.species===bakedWalkSpecies)&&
     entry.entity.status==='entering'&&state.raid?.daytime===false;
    const prepareWalking=nocturnalLocomotion&&nativeCenterPresentationActor(state,entry.entity);
    const prepareWaveLocomotion=nocturnalLocomotion&&bakedRunBank&&(
     center?.id===entry.entity.targetId&&nativeShelteredWaveCenter(state,center)||matchesInitialCropRig(id,entry));
    let preparedWalk=null;
    const walking=prepareWalking||prepareWaveLocomotion?Promise.resolve().then(()=>bakedWalkBank.get(entry.species)).catch(()=>null):null;
    if(prepareWalking)void walking.then(bake=>{preparedWalk=bake;});
    const running=prepareWaveLocomotion?Promise.resolve().then(()=>bakedRunBank.get(entry.species)).catch(()=>null):null;
    const loadInitialBakedLocomotion=observed?async()=>({walk:await bakedWalkBank.get(entry.species)}):prepareWaveLocomotion?()=>loadInitialCropRigBakes(id,entry,walking,running):null;
    const actor=await createAnimal({scene,residency,state:observed??state,renderer,actorId:id,assetBank,bakedWalk:selectedBake,readInitialBakedWalk:prepareWalking?()=>preparedWalk:null,loadInitialBakedLocomotion,confirmedClock:experimentalHistoricalMotion?.clock??confirmedClock,phaseSource:entry.phase??null,resourceRegistry,experimentalPoseReconciliation:experimentalProvisionalFall,reconcileImpactPose:experimentalProvisionalFall||provisionalBakedFall,getEntity:()=>entry.entity,getPose:()=>poses.get(id)??null,getProvisional:(animal,elapsed)=>provisional.sample(animal,elapsed,{holdUntilPhysical:true}),getFalls:()=>falls,onPhysical:()=>finishTarget(id),signal:entry.controller.signal});
    if((observed||prepareWalking||prepareWaveLocomotion)&&actor.hasBakedWalking?.()===true)entry.bakeInstalled=true;
    if(prepareWaveLocomotion&&actor.bakedRunningMeshes?.().length)entry.runInstalled=true;
    // At a stationary center-route birth, admit the authored Walking material.
    // A confirmed moving trace can still request the historical transform later.
    if(selected&&prepareWalking&&state.biome==='desierto'&&entry.entity?.status==='entering'&&!entry.entity.path&&
       entry.entity.targetId===center?.id&&nativeCenterPresentationActor(state,entry.entity))entry.historyNeedsTrace=true;
    if(selected&&!entry.historyNeedsTrace&&actor.root?.visible===true&&!closed&&entries.get(id)===entry&&!entry.controller.signal.aborted)try{actor.root.updateWorldMatrix(true,true);const point=actor.root.getWorldPosition(new Vector3()),motion=createConfirmedGpuMotion({actorId:id,clock:experimentalHistoricalMotion.clock,resourceRegistry,pool:motionPool});motion.bootstrap({at:experimentalHistoricalMotion.clock.elapsed,x:point.x,y:point.y,z:point.z});try{entry.motionBinding=bindWebGpuActorMotion({root:actor.root,renderer,motion,actorId:id,getPickTime:()=>experimentalHistoricalMotion.clock.elapsed,resourceRegistry,replicaSources:actor.bakedWalkingReplicaSources?.()??null});entry.motion=motion;motion.reset();}catch(error){motion.dispose();throw error;}}catch(error){onBakedWalkError(entry.species,error);}return actor;}).then(actor=>{const update=actor.update;actor.update=function(...args){try{return update.apply(this,args);}finally{if(!closed&&entries.get(id)===entry&&entry.actor===actor){if(actor.isReconciling?.())reconciling.add(entry);else reconciling.delete(entry);retryDeferredActions(id,entry);}else reconciling.delete(entry);}};prioritizeCropDependency(entry,actor);return admitRosterActor({actor,entry,isCurrent:()=>!closed&&entries.get(id)===entry,pipelineAdmission,onReady:()=>{if(actor.isReconciling?.())reconciling.add(entry);retryDeferredActions(id,entry);onSelectableChange();onReady(id);requestBakedWalk(id,entry);requestBakedRun(id,entry);requestBakedAttack(id,entry);prepareLateHistoricalMotion(id,entry);}});}).catch(error=>{if(closed||entries.get(id)!==entry||entry.controller.signal.aborted)return;entries.delete(id);entry.entity=null;releaseRosterMotion(entry,pipelineAdmission);onError(error);});
  }
 }
 if(experimentalProvisionalFall)requestFalls();
 const preparedTokens=new WeakMap();let lastHistoricalRejection=null,lastHistoricalEventRejection=null,lastHistoricalStartRejection=null;
 function rejectHistoricalReady(preview,id,detail){if(historicalDiagnostics){lastHistoricalRejection={preview,id,detail};if(preview.historicalEventSlice===true)lastHistoricalEventRejection=lastHistoricalRejection;}return {ok:false,reason:historicalDiagnostics?'animal-'+detail:'animal-not-ready',actorId:id};}
 function prepareHistoricalMotion(preview,support){
  const paths=preview?.trace?.actors,grounds=support?.actors;
  if(closed||historyRun||pendingHandoff)return {ok:false,reason:'roster-busy'};
  if(preview?.sequence!==support?.sequence||typeof support?.valid!=='function'||!support.valid()||!Array.isArray(paths)||!Array.isArray(grounds))return {ok:false,reason:'support-unavailable'};
  const prepared=[];
  for(const id of selectedIds){const entry=entries.get(id),entity=state.raid?.animals?.find(value=>value.id===id),matches=paths.filter(value=>value.actorId===id),heights=grounds.filter(value=>value.actorId===id),path=matches[0],ground=heights[0],kind=confirmedHistoricalParticipant(preview,id,entity,'animal');
   if((preview.certificates?.physicalActorIds??[preview.certificates?.physicalActorId]).includes(id)){const samples=preview.trace.physicsPoseSamples?.samples?.map(frame=>({...frame,poses:frame.poses.filter(pose=>pose.actorId===id)})),current=poses.get(id),actor=entry?.actor;if(matches.length!==1||heights.length!==1||ground?.physical!==true||!actor?.root?.visible||entry.entity!==entity||entry.bakePending||entry.runPending||entry.attackPending||entry.motionPreparing||!actor.isPhysical?.()||actor.isReconciling?.()||actor.isProvisionalFalling?.()||provisional.byTarget.has(id)||typeof actor.setHistoricalPose!=='function'||typeof actor.clearHistoricalPose!=='function'||!Array.isArray(samples)||samples.length<2||!sameHistoricalPhysicsPose(samples[0].poses[0],current))return {ok:false,reason:'animal-physical-not-ready',actorId:id};try{for(const sample of samples)actor.validatePose(sample.poses[0]);}catch{return {ok:false,reason:'animal-physical-rig',actorId:id};}prepared.push({id,entry,entity,kind:'physical',samples,current,index:0});continue;}
   if(kind==='hidden'){if(entry)return {ok:false,reason:'animal-hidden-visible',actorId:id};prepared.push({id,entity,kind});continue;}
   const missing=!kind?'participant':matches.length!==1?'path-count':heights.length!==1?'terrain-count':!entry?.actor?'actor-missing':entry.bakePending?'bake-pending':entry.bakeLoading&&!activeBakedAction(entry.actor,kind)?'bake-loading':entry.runPending?'run-pending':entry.attackPending?'attack-pending':entry.motionPreparing?'motion-preparing':entry.entity!==entity?'entity-mismatch':entry.actor.root?.visible!==true?'actor-hidden':entry.actor.isPhysical?.()?'physical':entry.actor.isReconciling?.()?'reconciling':entry.actor.isProvisionalFalling?.()?'provisional-fall':poses.has(id)?'pose-active':provisional.byTarget.has(id)?'provisional-impact':!Array.isArray(ground?.segments)||!ground.segments.length?'terrain-segments':null;if(missing)return rejectHistoricalReady(preview,id,missing);if(entity.status==='waiting'&&entity.path?.length&&(entry.actor.isBakedWalking?.()||entry.actor.isBakedRunning?.()||entry.actor.isBakedAttacking?.()))return rejectHistoricalReady(preview,id,'waiting-baked');
   const root=entry.actor.root.getWorldPosition(new Vector3());if(root.x!==path.start.x||root.z!==path.start.z||Math.abs(root.y-ground.startHeight)>1e-6)return {ok:false,reason:'animal-anchor',actorId:id};
   if(kind==='stationary'){let phaseSamples=null;const attacking=entry.actor.isBakedAttacking?.()===true,running=entry.actor.isBakedRunning?.()===true,baked=entry.actor.isBakedWalking?.()===true||running||attacking;if(entity.status==='attacking'){phaseSamples=confirmedAnimalAttackSamples(preview,id,entity);if(!attacking||entry.actor.bakedAttackClip?.()!==entity.animation||!entry.phase||!phaseSamples)return {ok:false,reason:'animal-attack-animation',actorId:id};}else if(baked){const phase=entity.status==='waiting'&&!entity.path?0:entity.motionPhase,record=preview.trace.actorTickStates.actors.find(value=>value.actorId===id);if(!entry.phase||!Number.isFinite(phase)||phase<0||!record)return {ok:false,reason:'animal-animation',actorId:id};phaseSamples=record.samples.map(sample=>({at:sample.at,phase}));}prepared.push({id,entry,entity,kind,baked,running,attacking,phaseSamples,position:root.toArray(),orientation:entry.actor.root.getWorldQuaternion(new Quaternion()).toArray(),scale:entry.actor.root.getWorldScale(new Vector3()).toArray()});continue;}
   if(!entry.motion&&!entry.historyNeedsTrace)return rejectHistoricalReady(preview,id,'motion-missing');
   const yawSamples=confirmedMotionYaw(preview,id,entry.actor.root),running=entry.actor.isBakedRunning?.()===true,baked=entry.actor.isBakedWalking?.()===true||running,starting=kind==='starting',phaseSamples=baked?(starting?[{at:preview.start,phase:0},{at:preview.end,phase:0}]:running?confirmedAnimalRunningSamples(preview,id,entry.entity):confirmedWalkingSamples(preview,id,'animal',entry.entity)):null;if(starting&&(running||entry.actor.isBakedAttacking?.()===true)||!yawSamples||baked&&(!phaseSamples||!entry.phase))return {ok:false,reason:'animal-animation',actorId:id};
   if(!entry.motion){
    // Stationary observations use the authored rig at birth and after a strike.
    // A confirmed moving interval can demand a historical transform.
    prepareLateHistoricalMotion(id,entry,true);
    return rejectHistoricalReady(preview,id,'motion-missing');
   }
   prepared.push({id,entry,entity:entry.entity,kind,baked,running,phaseSamples,trace:{actorId:id,continuous:true,timed:true,start:{...path.start,y:ground.startHeight},end:{...path.end,y:ground.endHeight},segments:ground.segments,yawSamples}});
  }
  const token={};preparedTokens.set(token,{preview,support,prepared,ids:[...selectedIds],trace:JSON.stringify(preview.trace),grounds:JSON.stringify(support.actors)});return {ok:true,token,remoteAutonomous:prepared.every(value=>value.kind==='hidden'||value.kind!=='physical'&&value.baked===true&&Array.isArray(value.phaseSamples)&&value.phaseSamples.length>0)};
 }
 function validHistoricalParticipant(value,preview){const entity=state.raid?.animals?.find(item=>item.id===value.id),entry=entries.get(value.id);if(entity!==value.entity)return false;if(value.kind==='hidden')return !entry&&confirmedHistoricalParticipant(preview,value.id,entity,'animal')==='hidden';if(value.kind==='physical')return entry===value.entry&&entry.entity===entity&&entry.actor?.root?.visible===true&&entry.actor.isPhysical?.()===true&&!entry.actor.isReconciling?.()&&!entry.actor.isProvisionalFalling?.()&&!provisional.byTarget.has(value.id)&&sameHistoricalPhysicsPose(value.current,poses.get(value.id));const root=entry?.actor?.root;if(entry!==value.entry||entry.bakePending||entry.bakeLoading&&!activeBakedAction(entry.actor,value.kind)||entry.runPending||entry.attackPending||entry.motionPreparing||entry.entity!==entity||!root?.visible||(entry.actor.isPhysical?.()||entry.actor.isReconciling?.()||entry.actor.isProvisionalFalling?.()||poses.has(value.id))||provisional.byTarget.has(value.id))return false;const position=root.getWorldPosition(new Vector3());if(value.kind==='stationary')return confirmedHistoricalParticipant(preview,value.id,entity,'animal')==='stationary'&&((entry.actor.isBakedWalking?.()===true||entry.actor.isBakedRunning?.()===true||entry.actor.isBakedAttacking?.()===true)===value.baked)&&((entry.actor.isBakedRunning?.()===true)===(value.running===true))&&((entry.actor.isBakedAttacking?.()===true)===(value.attacking===true))&&(value.attacking!==true||entry.actor.bakedAttackClip?.()===entity.animation&&!!confirmedAnimalAttackSamples(preview,value.id,entity))&&position.toArray().every((n,i)=>n===value.position[i])&&root.getWorldQuaternion(new Quaternion()).toArray().every((n,i)=>n===value.orientation[i])&&root.getWorldScale(new Vector3()).toArray().every((n,i)=>n===value.scale[i]);return confirmedHistoricalParticipant(preview,value.id,entity,'animal')===value.kind&&['moving','starting'].includes(value.kind)&&((entry.actor.isBakedWalking?.()===true||entry.actor.isBakedRunning?.()===true)===value.baked)&&((entry.actor.isBakedRunning?.()===true)===(value.running===true))&&position.x===value.trace.start.x&&Math.abs(position.y-value.trace.start.y)<=1e-6&&position.z===value.trace.start.z&&!!confirmedMotionYaw(preview,value.id,root);}
 function startHistoricalMotion(preview,support,token=null){
  const proof=preview?.certificates;if(preview?.safeForAutonomousPlayback!==true||!proof||proof.sequence!==preview.sequence||proof.animationSynchronized!==true||proof.otherActorsSynchronized!==true||proof.effectsSynchronized!==true||proof.continuousCollision!==true||proof.inputSynchronized!==true)return false;
  const permitted=Array.isArray(proof.actorIds)?selectedIds.every(id=>proof.actorIds.includes(id)):selectedIds.length===1&&proof.actorId===selectedIds[0];if(!permitted)return false;
  const checked=token===null?prepareHistoricalMotion(preview,support):{ok:true,token};if(!checked.ok)return false;const pending=preparedTokens.get(checked.token);preparedTokens.delete(checked.token);
  if(!pending||pending.preview!==preview||pending.support!==support||closed||historyRun||support.valid()!==true||pending.trace!==JSON.stringify(preview.trace)||pending.grounds!==JSON.stringify(support.actors)||selectedIds.length!==pending.ids.length||selectedIds.some((id,index)=>id!==pending.ids[index])||pending.prepared.some(value=>!validHistoricalParticipant(value,preview))){if(historicalDiagnostics)lastHistoricalStartRejection={sequence:preview?.sequence,reason:'participant-or-prepared-proof',actorId:pending?.prepared.find(value=>!validHistoricalParticipant(value,preview))?.id??null};return false;}
  const prepared=pending.prepared;
  const installed=[],physical=prepared.filter(value=>value.kind==='physical');try{for(const value of prepared){if(!['moving','starting'].includes(value.kind)&&!value.phaseSamples)continue;installed.push(value);if(value.phaseSamples)value.entry.phase.install(value.phaseSamples,preview);if(['moving','starting'].includes(value.kind))value.entry.motion.install(value.trace,preview.sequence);}for(const value of physical)value.entry.actor.setHistoricalPose(value.samples[0].poses[0]);}catch(error){if(historicalDiagnostics)lastHistoricalStartRejection={sequence:preview?.sequence,reason:String(error?.message??error),actorId:installed.at(-1)?.id??null,...(error?.motionDiagnostic?{motion:error.motionDiagnostic}:{})};for(const value of physical)value.entry.actor.clearHistoricalPose();for(const value of installed){if(value.phaseSamples)value.entry.phase.reset();if(['moving','starting'].includes(value.kind))value.entry.motion.cancelAtStart();}return false;}
  historicalPhysicalStarts+=physical.length;historicalPhysicalSamples+=physical.length;historyRun={sequence:preview.sequence,entries:new Map(prepared.filter(value=>value.entry).map(value=>[value.id,value.entry])),participants:prepared,installed,moving:installed.filter(value=>['moving','starting'].includes(value.kind)),physical,support,invalid:false};return true;
 }
 function historicalMotionCurrent(preview){if(!historyRun||historyRun.invalid||historyRun.sequence!==preview?.sequence||closed||historyRun.support.valid()!==true)return false;return historyRun.participants.every(value=>validHistoricalParticipant(value,preview));}
 function stationaryContinuation(value,preview){return {start:preview.start,end:preview.end,x:value.position[0],y:value.position[1],z:value.position[2]};}
 function canFinishHistoricalMotion(preview,{continuation=false}={}){if(!historicalMotionCurrent(preview))return false;return !continuation||historyRun.participants.every(value=>['moving','starting'].includes(value.kind)?value.entry.motion.canFinishSegment():value.kind!=='stationary'||!value.entry.motion||value.entry.motion.canExtendStationary(stationaryContinuation(value,preview),preview.sequence));}
 function finishHistoricalMotion(preview,{continuation=false,deferHandoff=false}={}){if(!historicalMotionCurrent(preview))throw Error('Historical actor motion is no longer current');for(const value of historyRun.physical){value.entry.actor.setHistoricalPose(value.samples.at(-1).poses[0]);value.entry.actor.clearHistoricalPose();historicalPhysicalSamples++;historicalPhysicalFinishes++;}for(const value of historyRun.installed){if(['moving','starting'].includes(value.kind)){if(continuation)value.entry.motion.finishSegment();else value.entry.motion.reset();}if(value.phaseSamples&&!deferHandoff)value.entry.phase.reset();}if(deferHandoff)pendingHandoff={preview,continuation,entries:historyRun.installed.filter(value=>value.phaseSamples).map(value=>({id:value.id,entry:value.entry,phase:value.entry.phase}))};for(const value of historyRun.participants)if(value.kind==='stationary'&&value.entry.motion){if(continuation)value.entry.motion.extendStationary(stationaryContinuation(value,preview),preview.sequence);else value.entry.motion.reset();}const completed=historyRun;historyRun=null;for(const [id,entry] of completed.entries){entry.admissionEpoch=(entry.admissionEpoch??0)+1;if(entry.bakeResource)requestBakedWalk(id,entry);retryDeferredActions(id,entry);}}
 function historicalBoundaryCommitted(preview,{continuation=false}={}){const handoff=pendingHandoff;if(!handoff||handoff.preview!==preview||handoff.continuation!==continuation)throw Error('Historical animal handoff mismatch');pendingHandoff=null;for(const {id,entry,phase} of handoff.entries)if(entries.get(id)===entry&&entry.phase===phase&&!phase.status().closed)phase.reset();}
 function abortHistoricalMotion(){if(!historyRun)return;if(!experimentalHistoricalMotion.clock.status().active){cancelHistoricalMotion();return;}const run=historyRun;run.invalid=true;for(const value of run.installed)if(value.phaseSamples)try{value.entry.phase.hold();}catch{}for(const {entry} of run.moving)try{entry.motion.hold(experimentalHistoricalMotion.clock.elapsed);}catch{}}
 function cancelHistoricalMotion(){if(!historyRun)return;for(const value of historyRun.physical)if(entries.get(value.id)===value.entry&&value.entry.actor){const index=discreteHistoricalPhysicsSample(value.samples,experimentalHistoricalMotion.clock.elapsed);value.entry.actor.setHistoricalPose(value.samples[index].poses[0]);value.entry.actor.clearHistoricalPose();}for(const value of historyRun.installed){if(['moving','starting'].includes(value.kind))value.entry.motion.cancelAtStart();if(value.phaseSamples)value.entry.phase.reset();}const cancelled=historyRun;historyRun=null;for(const [id,entry] of cancelled.entries){entry.admissionEpoch=(entry.admissionEpoch??0)+1;if(entry.bakeResource)requestBakedWalk(id,entry);retryDeferredActions(id,entry);}}
 function setHistoricalActors(next){if(closed||historyRun)throw Error('Historical selection is busy');if(!Array.isArray(next)||next.some(id=>typeof id!=='string'||!id)||new Set(next).size!==next.length)throw TypeError('Invalid historical actor selection');selectedIds.splice(0,selectedIds.length,...next);selectedSet.clear();for(const id of next)selectedSet.add(id);for(const [id,entry] of entries){if(!selectedSet.has(id))entry.motionPreparing?.controller.abort();else prepareLateHistoricalMotion(id,entry);}}
 function canBeginImpact(command){if(closed||command?.kind!=='castAttack'||typeof command.id!=='string'||!command.id||typeof command.targetId!=='string'||!command.targetId||provisional.byCommand.has(command.id))return false;const animal=state.raid?.animals.find(a=>a.id===command.targetId),pose=poses.get(animal?.id);return !!entries.get(animal?.id)?.actor&&attackTargetAvailable(state,animal)&&!(pose&&pose.visualTransition!=='recovery-exit')&&!provisional.byTarget.has(animal.id);}
 const view=observed?createRosterMotionView(motionFeed,{prepare:prepareObserved,onError,
  onRoster(poses,elapsed){
   observed.elapsed=elapsed;
   observed.animals=poses.map(p=>({...p,heading:p.yaw,motionPhase:p.phase}));
   sync();
  }
 }):null;
 return {...(view?{observedClock:view.clock,observedMotion:id=>view.sample(id)?.reference??null}:{}),waitInitialCenterRouteRig,sync,nativeCropLease,nativeCropReference,hasNativeCropOwner,initialCropRouteRig,guardianRecoveryExitPending,restoreGuardianInterruption,currentGuardianInterruption,prepareAnimalCrop,prepareRecoveredCrop,prepareRecoveredStationaryCrop,prepareShieldCropStop,prepareCenterRuinStrike,prepareCropTerrainRetention,canBeginImpact,prepareProvisionalFalls(){if(closed||!provisionalBakedFall)return false;requestFalls();return true;},...(experimentalHistoricalMotion?{setHistoricalActors,historicalActorIds:()=>[...selectedIds],prepareHistoricalMotion,startHistoricalMotion,historicalMotionCurrent,canFinishHistoricalMotion,finishHistoricalMotion,historicalBoundaryCommitted,abortHistoricalMotion,cancelHistoricalMotion}:{}),...(import.meta.env?.DEV?{bindMotion(actorId,motion,renderer,getPickTime){const entry=entries.get(actorId);if(closed||!entry?.actor||entry.motionBinding)throw Error('Actor motion binding unavailable');const binding=bindWebGpuActorMotion({root:entry.actor.root,renderer,motion,actorId,getPickTime});entry.motionBinding=binding;return {dispose(){if((entry.motionBinding??null)===binding)entry.motionBinding=null;binding.dispose();}};}}:{}),beginImpact(command,{startedAt}={}){if(closed||historyRun)return false;const animal=state.raid?.animals.find(a=>a.id===command?.targetId),pose=poses.get(animal?.id);if(!entries.get(animal?.id)?.actor||!attackTargetAvailable(state,animal)||pose&&pose.visualTransition!=='recovery-exit')return false;const started=provisional.begin(command,state,ground,null,{startedAt});if(started){onSelectableChange();if(experimentalProvisionalFall||provisionalBakedFall)requestFalls();}return started;},resolveImpact(id,accepted){if(closed||accepted)return;const item=provisional.byCommand.get(id);if(!item)return;provisional.end(id);onSelectableChange();entries.get(item.targetId)?.actor?.update();},validatePoses(next){for(const [id,pose] of next)entries.get(id)?.actor?.validatePose(pose);},setPoses(next){if(closed)throw Error('Animal roster disposed');poses=next;},...(historicalDiagnostics?{auditHistoricalRejection(){const copy=value=>value?{actorId:value.id,detail:value.detail,preview:structuredClone(value.preview)}:null;return {latest:copy(lastHistoricalRejection),event:copy(lastHistoricalEventRejection)};}}:{}),...(import.meta.env?.DEV?{auditPoseForQa(id){return entries.get(id)?.actor?.auditPoseForQa?.()??null;}}:{}),get(id){return entries.get(id)?.actor??null;},first(){for(const entry of entries.values())if(entry.actor)return entry.actor;return null;},tick(now){if(closed)return;if(observed)sampleObserved(performance.timeOrigin+now);if(historyRun&&!historyRun.invalid)for(const value of historyRun.physical){const index=discreteHistoricalPhysicsSample(value.samples,experimentalHistoricalMotion.clock.elapsed);if(index!==value.index){value.entry.actor.setHistoricalPose(value.samples[index].poses[0]);historicalPhysicalSamples++;value.index=index;}}assetBank.tick(now);const visited=reconciling.size&&provisional.byCommand.size?new Set():null;for(const entry of reconciling){visited?.add(entry);entry.actor?.update();}for(const item of provisional.byCommand.values()){const entry=entries.get(item.targetId);if(entry&&!visited?.has(entry))entry.actor?.update();}},status(){let ready=0,visible=0,physicalApplied=0,bakedWalking=0,provisionalFalling=0,physical=0;for(const pose of poses.values())if(pose.visualTransition!=='recovery-exit')physical++;for(const entry of entries.values())if(entry.actor){ready++;if(entry.actor.root?.visible)visible++;if(entry.actor.isPhysical?.())physicalApplied++;if(entry.actor.isBakedWalking?.())bakedWalking++;if(entry.actor.isProvisionalFalling?.())provisionalFalling++;}return {closed,...(historicalDiagnostics?{lastHistoricalStartRejection}:{}),motionPool:motionPool?.status()??null,phasePool:phasePool?.status()??null,count:entries.size,ready,visible,pending:entries.size-ready,...(view?{observation:view.status(),programs:[...entries.keys()].filter(id=>view.sample(id)?.reference).length}:{}),physical,physicalApplied,bakedWalking,provisionalFalling,fallsReady:!!falls,fallLoadError,provisionalImpacts:provisional.byCommand.size,historicalPhysical:{starts:historicalPhysicalStarts,samples:historicalPhysicalSamples,finishes:historicalPhysicalFinishes,active:historyRun?.physical.length??0}};},dispose(){if(closed)return;closed=true;view?.close();walkRetries.dispose();runRetries.dispose();poses.clear();provisional.clear();reconciling.clear();for(const [id,entry] of entries)remove(id,entry);motionPool?.dispose();phasePool?.dispose();assetBank.dispose();}};
}
