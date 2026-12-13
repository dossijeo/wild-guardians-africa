import {isWorkerIncapacitatedPresentation,isWorkerWaitingWoundedHome,isWorkerWaitingRecoveredFlightHome} from './worker-incapacitated-presentation.js';
import * as THREE from 'three';
import {RECOVERY_EXIT_SECONDS,WORKER_RECOVERY} from '../simulation/worker-recovery.js';
import {WORKER_TOOL_NAMES} from './worker-tool-visibility.js';
import {applyWorkerPose,workerPose} from './worker-actions.js';
import {isWorkerWaterPhase} from './worker-plant-phase.js';
import {isWorkerGateIdle,isWorkerGateCarry} from './worker-gate-idle.js';
import {isWorkerFleeIdle} from './worker-flee-idle.js';
import {createBakedWalkPresentation} from './webgpu-baked-walk.js';
import {applyActorExpression} from './actor-expression.js';
import {createActorTerrainSampler,hasResidentActorTerrain} from './webgpu-actor-terrain.js';
import {captureRemoteRecoveryPose} from './remote-recovery-pose.js';
import {sameRecoveredEncounter} from '../world/native-worker-route-recovery.js';

// Consumes confirmed state only. Actor motion, interactions and collision
// authority remain in Wild Engine; this is a Worker-owned visual rig.
export async function createWebGpuConfirmedWorker({scene,residency,state,actorId,assetBank,signal,renderer=null,presentationWorkerHeadings=null,confirmedClock=null,phaseSource=null,resourceRegistry=null,readInitialBakedWalk=null,onInitialBakedWalkError=()=>{},getEntity=()=>state.workers.find(item=>item.id===actorId),getTask=id=>state.tasks.find(item=>item.id===id)}={}){
 if(!scene?.isScene||!residency||!state||!assetBank||typeof actorId!=='string'||!actorId||typeof getEntity!=='function'||typeof getTask!=='function'||presentationWorkerHeadings!==null&&!(presentationWorkerHeadings instanceof Map)||confirmedClock!==null&&(!confirmedClock.node?.isNode||!Number.isFinite(confirmedClock.elapsed)))throw TypeError('Invalid confirmed worker');
 const worker=getEntity(),profile=worker?.id===actorId?worker.profile:null;if(!profile)throw Error('Confirmed worker unavailable');
 if(signal?.aborted)throw new DOMException('Worker presentation cancelled','AbortError');
 const shared=await assetBank.acquire(profile),model=shared.model,root=new THREE.Group(),sampleTerrain=createActorTerrainSampler(residency,{workerBiome:state.biome}),mixer=new THREE.AnimationMixer(model),data={model,mixer,clips:shared.clips,action:null,name:null};let closed=false,baked=null,bakedRun=null,bakedHarvest=null,bakedIdle=null,bakedAlert=null,bakedWater=null,bakedPlant=null,bakedCarry=null,bakedFall=null,bakedGetUp=null,pendingBaked=null,pendingRun=null,pendingHarvest=null,pendingIdle=null,pendingAlert=null,pendingWater=null,pendingPlant=null,pendingCarry=null,pendingFall=null,pendingGetUp=null,bakedMotion=null,runMotion=null,harvestMotion=null,idleMotion=null,alertMotion=null,waterMotion=null,plantMotion=null,carryMotion=null,fallMotion=null,getUpMotion=null,nativePickVariant=null,pendingBakedMotion=null,pendingRunMotion=null,pendingHarvestMotion=null,pendingIdleMotion=null,pendingAlertMotion=null,pendingWaterMotion=null,pendingPlantMotion=null,pendingCarryMotion=null,pendingFallMotion=null,pendingGetUpMotion=null;
 if(signal?.aborted){shared.release();throw new DOMException('Worker presentation cancelled','AbortError');}
 const recoveryMatrix=new THREE.Matrix4(),recoveryDelta=new THREE.Vector4(),recoveryVector=new THREE.Vector3(),rest=[],meshRest=[],originalMaterials=new WeakMap();model.traverse(o=>{if(o===model||o.isBone)rest.push({node:o,position:o.position.clone(),quaternion:o.quaternion.clone(),scale:o.scale.clone()});if(o.isMesh){originalMaterials.set(o,o.material);o.castShadow=o.receiveShadow=true;o.frustumCulled=false;}if(o.isSkinnedMesh)meshRest.push({node:o,visible:o.visible});});root.add(model);scene.add(root);
 // A new task may reveal the original tool while its baked variant is
 // compiling. Include the hidden source meshes in the initial ticket too.
 const tools=new Set();
 for(const name of WORKER_TOOL_NAMES)model.getObjectByName(name)?.traverse(node=>{
  if(node.isMesh&&!node.isSkinnedMesh)tools.add(node);
 });
 function update(){if(closed)return;const entity=getEntity();if(!entity||entity.status==='home'){root.visible=false;return;}if(entity.id!==actorId||entity.profile!==profile)throw Error('Confirmed worker identity or profile changed');root.visible=true;if(nativePickVariant?.current())return;
  const height=hasResidentActorTerrain(residency,entity.x,entity.z)?sampleTerrain(entity.x,entity.z):null;root.visible=height!==null;
  if(height!==null)root.position.set(entity.x,height+.025,entity.z);else root.position.set(entity.x,root.position.y,entity.z);root.rotation.y=presentationWorkerHeadings?.get(actorId)??(entity.downHeading!==undefined&&(entity.fallRemaining>0||entity.recovery)?entity.downHeading:entity.path?.length?Math.atan2(entity.path[0].x-entity.x,entity.path[0].z-entity.z):entity.heading??0);
  const elapsed=confirmedClock?.elapsed??state.elapsed,task=getTask(entity.taskId),pose=workerPose(entity,task,elapsed,shared.library);
  const woundedHome=bakedIdle&&(isWorkerWaitingWoundedHome(entity)||isWorkerWaitingRecoveredFlightHome(entity));
  const exit=THREE.MathUtils.clamp((entity.recoveryExitRemaining??0)/RECOVERY_EXIT_SECONDS,0,1),exitIdle=exit>0&&!entity.recovery&&!entity.fallRemaining&&bakedIdle&&pose.name==='Idle'&&['idle','waiting'].includes(entity.status)&&!entity.incapacitated&&!entity.gateWaiting;const exitWalk=exit>0&&!entity.recovery&&!entity.fallRemaining&&baked?.supportsExitBlend()&&pose.name==='Walk_Skip'&&['walking','arriving','returning'].includes(entity.status)&&!entity.running&&!entity.incapacitated&&!entity.gateWaiting,exitRun=exit>0&&!entity.recovery&&!entity.fallRemaining&&bakedRun?.supportsExitBlend()&&pose.name==='Run'&&['walking','arriving','returning','fleeing'].includes(entity.status)&&!entity.incapacitated&&!entity.gateWaiting;const getUp=bakedGetUp&&pose.name==='Worker_GetUp'&&Number.isFinite(entity.recovery?.fraction)&&entity.recovery.fraction>=0&&entity.recovery.fraction<=1&&!entity.fallRemaining&&!entity.recoveryExitRemaining;const fall=bakedFall&&pose.name==='Fall'&&entity.fallRemaining>0&&!entity.recovery&&!entity.recoveryExitRemaining;const safe=!entity.recovery&&!entity.fallRemaining&&!entity.recoveryExitRemaining&&!entity.incapacitated&&!entity.gateWaiting,walk=safe&&baked&&pose.name==='Walk_Skip'&&(['walking','arriving','returning'].includes(entity.status)||['idle','waiting'].includes(entity.status)&&entity.idleState?.mode==='walk')&&!entity.running,run=bakedRun&&pose.name==='Run'&&(safe&&['walking','arriving','returning','fleeing'].includes(entity.status)||isWorkerIncapacitatedPresentation(entity)&&entity.running===true),harvest=safe&&bakedHarvest&&pose.name==='Harvest'&&entity.status==='acting'&&['harvest','crate'].includes(task?.kind),idle=bakedIdle&&pose.name==='Idle'&&(safe&&['idle','waiting'].includes(entity.status)||isWorkerGateIdle(entity)||isWorkerFleeIdle(entity)||isWorkerIncapacitatedPresentation(entity)&&entity.running===false),alert=safe&&bakedAlert&&pose.name==='Alert'&&['idle','waiting'].includes(entity.status),water=safe&&bakedWater&&pose.name==='Water'&&isWorkerWaterPhase(entity,task),plant=safe&&bakedPlant&&pose.name==='Plant'&&entity.status==='acting'&&task?.kind==='initial',carry=(safe||isWorkerGateCarry(entity))&&bakedCarry&&pose.name==='Carry_Crate'&&entity.status==='carrying'&&typeof entity.crateId==='string'&&state.crates?.some(crate=>crate.id===entity.crateId&&crate.carrierId===entity.id&&!crate.delivered),active=woundedHome||exitIdle?bakedIdle:exitWalk?baked:exitRun?bakedRun:getUp?bakedGetUp:fall?bakedFall:harvest?bakedHarvest:run?bakedRun:walk?baked:idle?bakedIdle:alert?bakedAlert:water?bakedWater:plant?bakedPlant:carry?bakedCarry:null;
  for(const item of [baked,bakedRun,bakedHarvest,bakedIdle,bakedAlert,bakedWater,bakedPlant,bakedCarry,bakedFall,bakedGetUp])if(item&&item!==active&&item.isEnabled()){item.disable();data.name=null;}
  if(active){if(!active.isEnabled())applyWorkerPose(data,entity,task,elapsed,shared.library);let recoveryOffset=null;if(getUp){const carrier=model.getObjectByName('Quata_Character'),offset=WORKER_RECOVERY[profile]?.finalOffset;if(!carrier?.parent||!offset)throw Error('Worker recovery carrier unavailable');root.updateWorldMatrix(true,true);recoveryMatrix.copy(root.matrixWorld).invert().multiply(carrier.parent.matrixWorld);recoveryDelta.set(-offset[0]*(1-entity.recovery.fraction),0,-offset[2]*(1-entity.recovery.fraction),0).applyMatrix4(recoveryMatrix);recoveryOffset=recoveryVector.set(recoveryDelta.x,recoveryDelta.y,recoveryDelta.z);}const idleWeight=exit*exit*(3-2*exit),phase=woundedHome?0:exitIdle?pose.time*(1-idleWeight):pose.time;active.set(phase,{advance:!woundedHome&&!isWorkerIncapacitatedPresentation(entity)&&!exitIdle&&!exitWalk&&!exitRun&&!getUp&&!fall&&!harvest&&!idle&&!alert&&!water&&!plant&&!(carry&&entity.gateWaiting),recoveryOffset,exitBlend:exitWalk||exitRun?exit:0});}
  else applyWorkerPose(data,entity,task,elapsed,shared.library);
  applyActorExpression(data,entity,'worker',elapsed);
 }
 try{
  const initialWalk=readInitialBakedWalk?.();
  if(initialWalk?.meta?.species===profile&&initialWalk.meta.clip==='Walk_Skip'){
   try{baked=createBakedWalkPresentation({model,root,renderer,bake:initialWalk,confirmedClock,phaseSource,resourceRegistry});}
   catch(error){onInitialBakedWalkError(error);}
  }
  update();
 }catch(error){baked?.dispose();scene.remove(root);mixer.stopAllAction();mixer.uncacheRoot(model);shared.release();throw error;}
 async function installBaked(bake,kind,{pipelineAdmission,signal:admissionSignal,motionBinding=null,isCurrent=()=>true}={}){
  const recovering=kind==='Worker_GetUp',falling=kind==='Fall',running=kind==='Run',harvesting=kind==='Harvest',idling=kind==='Idle',alerting=kind==='Alert',watering=kind==='Water',planting=kind==='Plant',carrying=kind==='Carry_Crate';if(closed||(recovering?bakedGetUp||pendingGetUp:falling?bakedFall||pendingFall:alerting?bakedAlert||pendingAlert:carrying?bakedCarry||pendingCarry:planting?bakedPlant||pendingPlant:watering?bakedWater||pendingWater:idling?bakedIdle||pendingIdle:harvesting?bakedHarvest||pendingHarvest:running?bakedRun||pendingRun:baked||pendingBaked))return false;
  if(typeof isCurrent!=='function'||motionBinding!==null&&(typeof motionBinding.originalMaterial!=='function'||typeof motionBinding.extend!=='function'||typeof pipelineAdmission?.prepareAndPublish!=='function'))throw TypeError('Invalid baked motion admission');
  // Cached clips under a scoped native owner need the asset bank's source
  // materials. The live rig can still carry a previous presentation replica.
  let sourceMaterial=motionBinding?mesh=>motionBinding.originalMaterial(mesh):null;
  if(motionBinding?.isScoped){
   if(!nativePickVariant?.current())throw Error('Scoped motion has no active native variant');
   sourceMaterial=mesh=>{const material=originalMaterials.get(mesh);if(!material)throw Error('Worker bake source is outside the authored rig');return material;};
   motionBinding=null;
  }
  if(bake?.meta?.species!==profile||bake.meta.clip!==kind||typeof pipelineAdmission?.prepare!=='function')throw TypeError('Invalid baked worker admission');
  if(admissionSignal?.aborted)throw new DOMException('Baked walking cancelled','AbortError');
  const live=rest.map(item=>({node:item.node,position:item.node.position.clone(),quaternion:item.node.quaternion.clone(),scale:item.node.scale.clone()})),visibility=meshRest.map(item=>({node:item.node,visible:item.node.visible}));let candidate;
  try{for(const item of rest){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of meshRest)item.node.visible=item.visible;root.updateWorldMatrix(true,true);candidate=createBakedWalkPresentation({model,root,renderer,bake,confirmedClock,phaseSource,resourceRegistry,sourceMaterial});}
  finally{for(const item of live){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of visibility)item.node.visible=item.visible;root.updateWorldMatrix(true,true);}
  if(recovering)pendingGetUp=candidate;else if(falling)pendingFall=candidate;else if(alerting)pendingAlert=candidate;else if(carrying)pendingCarry=candidate;else if(planting)pendingPlant=candidate;else if(watering)pendingWater=candidate;else if(idling)pendingIdle=candidate;else if(harvesting)pendingHarvest=candidate;else if(running)pendingRun=candidate;else pendingBaked=candidate;
  try{
   const binding=motionBinding?motionBinding.extend(candidate.motionMeshes(),candidate.motionReplicaSources()):null;if(recovering)pendingGetUpMotion=binding;else if(falling)pendingFallMotion=binding;else if(alerting)pendingAlertMotion=binding;else if(carrying)pendingCarryMotion=binding;else if(planting)pendingPlantMotion=binding;else if(watering)pendingWaterMotion=binding;else if(idling)pendingIdleMotion=binding;else if(harvesting)pendingHarvestMotion=binding;else if(running)pendingRunMotion=binding;else pendingBakedMotion=binding;
   const set=value=>{if(recovering)bakedGetUp=value;else if(falling)bakedFall=value;else if(alerting)bakedAlert=value;else if(carrying)bakedCarry=value;else if(planting)bakedPlant=value;else if(watering)bakedWater=value;else if(idling)bakedIdle=value;else if(harvesting)bakedHarvest=value;else if(running)bakedRun=value;else baked=value;},clearPending=()=>{if(recovering){getUpMotion=pendingGetUpMotion;pendingGetUpMotion=null;pendingGetUp=null;}else if(falling){fallMotion=pendingFallMotion;pendingFallMotion=null;pendingFall=null;}else if(alerting){alertMotion=pendingAlertMotion;pendingAlertMotion=null;pendingAlert=null;}else if(carrying){carryMotion=pendingCarryMotion;pendingCarryMotion=null;pendingCarry=null;}else if(planting){plantMotion=pendingPlantMotion;pendingPlantMotion=null;pendingPlant=null;}else if(watering){waterMotion=pendingWaterMotion;pendingWaterMotion=null;pendingWater=null;}else if(idling){idleMotion=pendingIdleMotion;pendingIdleMotion=null;pendingIdle=null;}else if(harvesting){harvestMotion=pendingHarvestMotion;pendingHarvestMotion=null;pendingHarvest=null;}else if(running){runMotion=pendingRunMotion;pendingRunMotion=null;pendingRun=null;}else{bakedMotion=pendingBakedMotion;pendingBakedMotion=null;pendingBaked=null;}};
   const publish=()=>{if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked walking cancelled','AbortError');binding?.activate();set(candidate);try{update();}catch(error){set(null);candidate.disable();binding?.dispose();throw error;}clearPending();};
   const options={signal:admissionSignal,include:candidate.admissionObjects(),...(binding?{materialAlternatives:binding.materialAlternatives()}:{})};
   if(binding)await pipelineAdmission.prepareAndPublish(root,options,publish);
   else if(typeof pipelineAdmission.prepareTicket==='function')for(;;){const ticket=await pipelineAdmission.prepareTicket(root,options);if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked walking cancelled','AbortError');set(candidate);try{update();if(ticket.valid()){clearPending();break;}}catch(error){set(null);candidate.disable();throw error;}set(null);candidate.disable();data.name=null;update();}
   else if(typeof pipelineAdmission.prepareAndPublish==='function')await pipelineAdmission.prepareAndPublish(root,options,publish);
   else{await pipelineAdmission.prepare(root,options);publish();}
   return true;
  }finally{if((recovering?pendingGetUp:falling?pendingFall:alerting?pendingAlert:carrying?pendingCarry:planting?pendingPlant:watering?pendingWater:idling?pendingIdle:harvesting?pendingHarvest:running?pendingRun:pendingBaked)===candidate){const binding=recovering?pendingGetUpMotion:falling?pendingFallMotion:alerting?pendingAlertMotion:carrying?pendingCarryMotion:planting?pendingPlantMotion:watering?pendingWaterMotion:idling?pendingIdleMotion:harvesting?pendingHarvestMotion:running?pendingRunMotion:pendingBakedMotion;if(recovering){pendingGetUp=null;pendingGetUpMotion=null;}else if(falling){pendingFall=null;pendingFallMotion=null;}else if(alerting){pendingAlert=null;pendingAlertMotion=null;}else if(carrying){pendingCarry=null;pendingCarryMotion=null;}else if(planting){pendingPlant=null;pendingPlantMotion=null;}else if(watering){pendingWater=null;pendingWaterMotion=null;}else if(idling){pendingIdle=null;pendingIdleMotion=null;}else if(harvesting){pendingHarvest=null;pendingHarvestMotion=null;}else if(running){pendingRun=null;pendingRunMotion=null;}else{pendingBaked=null;pendingBakedMotion=null;}const release=()=>{binding?.dispose();candidate.dispose();};if(typeof pipelineAdmission.deferRelease==='function')pipelineAdmission.deferRelease(root,release);else release();}}
 }
 function prepareNativeMotionVariant(nextPhaseSource,{clipBakes=[],clip=null,replaceConfirmedAction=false}={}){
  if(clip!==null&&!['Walk_Skip','Run','Carry_Crate','Idle','Alert'].includes(clip))throw Error('Unsupported native locomotion clip');
  const selected=clip==='Alert'?bakedAlert:clip==='Idle'?bakedIdle:clip==='Carry_Crate'?bakedCarry:clip==='Walk_Skip'?baked:clip==='Run'?bakedRun:baked?.isEnabled()?baked:bakedRun?.isEnabled()?bakedRun:null,
   presentations=[baked,bakedRun,bakedCarry,bakedGetUp,bakedFall,bakedIdle,bakedAlert,bakedWater,bakedPlant,bakedHarvest].filter(Boolean),
   visibility=presentations.map(value=>({value,enabled:value.isEnabled()}));
  if(closed||!selected||[bakedGetUp,bakedFall].some(value=>value?.isEnabled())||
     !replaceConfirmedAction&&[bakedWater,bakedPlant,bakedHarvest].some(value=>value?.isEnabled()))throw Error('Native locomotion variant unavailable');
  let previous=nativePickVariant;const prepared=selected.prepareMaterialVariant(nextPhaseSource,{clipBakes,allowDisabled:clip!==null}),sourceVisibility=[];model.traverse(node=>{if(node.isMesh)sourceVisibility.push({node,visible:node.visible});});let released=false,active=false;
  const unchanged=()=>visibility.every(item=>item.value.isEnabled()===item.enabled)&&sourceVisibility.every(item=>item.node.visible===item.visible),ownsSelected=()=>[baked,bakedRun,bakedCarry,bakedIdle,bakedAlert].includes(selected),
   current=()=>!released&&!closed&&ownsSelected()&&selected.isEnabled()&&nativePickVariant===token;
  const token={materialAlternatives:prepared.materialAlternatives,replicaSources:prepared.replicaSources,valid:()=>!released&&!active&&!closed&&nativePickVariant===previous&&ownsSelected()&&unchanged()&&prepared.valid(),
   activate(){
    if(released||active||closed||nativePickVariant!==previous||!ownsSelected()||!unchanged()||!prepared.valid())throw Error('Native motion variant changed');
    prepared.activate();previous?.hideExtraMeshes();
    for(const value of presentations)if(value!==selected)value.disable();
    if(!selected.isEnabled())selected.set(0,{advance:false});for(const value of presentations)value.hideSources();active=true;nativePickVariant=token;
   },current,
    canReuse:()=>!released&&!closed&&prepared.reusable&&ownsSelected()&&selected.isEnabled(),prepareReuse(){if(released||closed||active||!prepared.reusable||!ownsSelected()||!selected.isEnabled()||nativePickVariant===token)throw Error('Retired native variant unavailable');prepared.prepareReuse();previous=nativePickVariant;for(const item of visibility)item.enabled=item.value.isEnabled();for(const item of sourceVisibility)item.visible=item.node.visible;return true;},
    suspend(){if(released||closed||!active||nativePickVariant===token||!prepared.reusable)throw Error('Native variant is not retired');prepared.rollbackActivation();active=false;previous=null;},
   rollbackActivation(){
    if(released||!active||nativePickVariant!==token||presentations.some(value=>value.isEnabled()!==(value===selected)))throw Error('Native motion activation cannot be rolled back');
    prepared.rollbackActivation();
    for(const item of visibility)if(item.enabled)item.value.restoreVisibility();else item.value.disable();
    previous?.restoreExtraMeshes();for(const item of sourceVisibility)item.node.visible=item.visible;
    if(!unchanged())throw Error('Native motion source changed');nativePickVariant=previous;active=false;
   },hideExtraMeshes:()=>prepared.hideExtraMeshes(),restoreExtraMeshes:()=>prepared.restoreExtraMeshes(),
   deactivate(){if(nativePickVariant===token){prepared.deactivate();nativePickVariant=null;}},
   preparePick:()=>{if(!current())throw Error('Native motion pick unavailable');return prepared.preparePick();},
   dispose(){if(released)return;released=true;if(nativePickVariant===token){prepared.deactivate();nativePickVariant=null;}previous=null;prepared.dispose();}};
  return token;
 }

 let capturingFall=false;
 function recoveredFallCurrent(sample){
  const entity=getEntity(),
   selected=sample.home?bakedIdle:sample.getUp?bakedGetUp:bakedFall,bake=selected?.status(),
   incapacitated=sample.version===3||sample.version===6;
  if(closed||!root.visible||nativePickVariant?.current()||!bake?.enabled||bake.clockWeight!==0||
     actorId!=='worker-'+sample.workerId||!entity||!!entity.incapacitated!==incapacitated||
     entity.status!==(incapacitated?'incapacitated':'fleeing')||entity.hits!==(incapacitated?2:1)||
     (entity.fallRemaining??0)!==sample.remaining||entity.x!==sample.x||entity.z!==sample.z||
     (sample.home?entity.heading:entity.downHeading)!==sample.heading||root.position.x!==sample.x||root.position.z!==sample.z||
     root.rotation.y!==sample.heading)return false;
  const pose=workerPose(entity,getTask(entity.taskId),state.elapsed,shared.library);
  if(sample.home)return state.elapsed===sample.at&&(sample.version===4?
    isWorkerWaitingRecoveredFlightHome(entity)&&state.events.some(event=>event.id==='event-'+sample.hit&&event.type==='WorkerHit'&&
      event.targetId===entity.id&&event.animalId==='animal-'+sample.animalId&&event.simulationTime===sample.impactAt):
    isWorkerWaitingWoundedHome(entity))&&entity.profile===sample.profile&&
    !phaseSource?.status().installed&&sample.phase===0&&bake.phaseOffset===0&&
    ['runPhase','walkPhase','carryPhase','runRemaining'].every(key=>entity[key]===sample.home.pose[key]);
  return state.elapsed===sample.at&&!entity.nativeRouteAdmission&&!entity.recoveryExitRemaining&&
    !phaseSource?.status().installed&&sameRecoveredEncounter(sample,{...sample,profile:entity.profile,getUp:entity.recovery??null})&&
    pose.name===selected.clip&&bake.phaseOffset===pose.time&&Math.fround(pose.time)===sample.phase;
 }
 function captureRecoveredPose(sample,camera,draw){
  if(!recoveredFallCurrent(sample))throw Error('Recovered encounter pose changed before capture');
  const presentation=sample.home?bakedIdle:sample.getUp?bakedGetUp:bakedFall;
  return captureRemoteRecoveryPose(renderer.backend,presentation.recoveryPoseMeshes(),camera,draw);
 }
 function withPreparedFall(sample,record){
  const entity=getEntity(),bake=bakedFall,previous=bake?.status();
  if(closed||capturingFall||typeof record!=='function'||!root.visible||nativePickVariant?.current()||
     !previous?.enabled||previous.clockWeight!==0||phaseSource?.status().installed||
     sample.id!==actorId||entity?.id!==actorId||entity.profile!==profile||entity.recovery||
     entity.recoveryExitRemaining||state.elapsed!==sample.fromTime||entity.fallRemaining!==sample.from||
     entity.x!==sample.x||entity.z!==sample.z||entity.downHeading!==sample.heading||
     !(sample.span>0&&sample.span<=.02&&sample.fromTime+sample.span===sample.at)||
     !(sample.remaining>0)||sample.remaining!==sample.from-sample.span)
    throw Error('Prepared worker Fall source changed');
  const phase=workerPose({...entity,fallRemaining:sample.remaining},getTask(entity.taskId),sample.at,shared.library);
  if(phase.name!=='Fall')throw Error('Prepared worker Fall unavailable');
  capturingFall=true;
  try{
   bake.set(phase.time,{advance:false});
   const result=record();
   if(result&&typeof result.then==='function')throw Error('Prepared worker Fall capture must be synchronous');
   return result;
  }finally{
   capturingFall=false;
   if(!closed)bake.set(previous.phaseOffset,{advance:false});
  }
 }
 return {root,update,bakedWalkingReplicaSources:()=>baked?.motionReplicaSources()??null,prepareNativeMotionVariant,withPreparedFall,recoveredFallCurrent,captureRecoveredPose,installBakedGetUp:(bake,options)=>installBaked(bake,'Worker_GetUp',options),installBakedFall:(bake,options)=>installBaked(bake,'Fall',options),installBakedWalk:(bake,options)=>installBaked(bake,'Walk_Skip',options),installBakedRun:(bake,options)=>installBaked(bake,'Run',options),installBakedHarvest:(bake,options)=>installBaked(bake,'Harvest',options),installBakedIdle:(bake,options)=>installBaked(bake,'Idle',options),installBakedAlert:(bake,options)=>installBaked(bake,'Alert',options),installBakedWater:(bake,options)=>installBaked(bake,'Water',options),installBakedPlant:(bake,options)=>installBaked(bake,'Plant',options),installBakedCarry:(bake,options)=>installBaked(bake,'Carry_Crate',options),preparePick(){if(nativePickVariant?.current())return nativePickVariant.preparePick();return bakedGetUp?.isEnabled()?bakedGetUp.preparePick():bakedFall?.isEnabled()?bakedFall.preparePick():bakedAlert?.isEnabled()?bakedAlert.preparePick():bakedCarry?.isEnabled()?bakedCarry.preparePick():bakedPlant?.isEnabled()?bakedPlant.preparePick():bakedWater?.isEnabled()?bakedWater.preparePick():bakedIdle?.isEnabled()?bakedIdle.preparePick():bakedHarvest?.isEnabled()?bakedHarvest.preparePick():bakedRun?.isEnabled()?bakedRun.preparePick():baked?.isEnabled()?baked.preparePick():()=>{};},admissionObjects:()=>[...tools,...(baked?.admissionObjects()??[]),...(bakedRun?.admissionObjects()??[]),...(bakedHarvest?.admissionObjects()??[]),...(bakedIdle?.admissionObjects()??[]),...(bakedAlert?.admissionObjects()??[]),...(bakedWater?.admissionObjects()??[]),...(bakedPlant?.admissionObjects()??[]),...(bakedCarry?.admissionObjects()??[]),...(bakedFall?.admissionObjects()??[]),...(bakedGetUp?.admissionObjects()??[])],isBakedRecovering:()=>bakedGetUp?.isEnabled()??false,getUpPhase(sample){const entity=getEntity(),r=entity?.recovery;if(!r||!Number.isFinite(r.fraction)||r.fraction<0||r.fraction>1||sample.recoveryFraction!==r.fraction||sample.recoveryTravelLimit!==(r.travelLimit??null)||sample.recoveryDuration!==r.duration||sample.recoveryHeading!==r.heading||!Number.isFinite(sample.recoveryElapsed)||sample.recoveryElapsed<0||sample.recoveryElapsed>=r.duration)return null;return sample.recoveryElapsed;},isBakedFalling:()=>bakedFall?.isEnabled()??false,fallPhase(sample){const entity=getEntity();if(!entity||!(entity.fallRemaining>0)||entity.recovery||!Number.isFinite(sample.fallRemaining)||sample.fallRemaining<=0)return null;const pose=workerPose({...entity,fallRemaining:sample.fallRemaining},getTask(entity.taskId),sample.at,shared.library);return pose.name==='Fall'?pose.time:null;},hasBakedCarrying:()=>!!bakedCarry,isBakedCarrying:()=>bakedCarry?.isEnabled()??false,isBakedPlanting:()=>bakedPlant?.isEnabled()??false,plantPhase(sample){const entity=getEntity(),task=getTask(entity?.taskId);if(!entity||entity.status!=='acting'||task?.kind!=='initial'||sample.taskId!==entity.taskId||!Number.isFinite(sample.actionRemaining))return null;const pose=workerPose({...entity,actionRemaining:sample.actionRemaining},task,sample.at,shared.library);return pose.name==='Plant'?pose.time:null;},isBakedWatering:()=>bakedWater?.isEnabled()??false,waterPhase(sample){const entity=getEntity(),task=getTask(entity?.taskId);if(!entity||!isWorkerWaterPhase(entity,task)||!isWorkerWaterPhase({...entity,actionRemaining:sample.actionRemaining},task)||sample.taskId!==entity.taskId||!Number.isFinite(sample.actionRemaining))return null;const pose=workerPose({...entity,actionRemaining:sample.actionRemaining},task,sample.at,shared.library);return pose.name==='Water'?pose.time:null;},isBakedAlert:()=>bakedAlert?.isEnabled()??false,alertPhase(sample){const entity=getEntity();if(!entity||!['idle','waiting'].includes(entity.status)||entity.idleState?.mode!=='watch'||sample.idleMode!=='watch')return null;return sample.idleElapsed;},hasBakedIdle:()=>!!bakedIdle,isBakedIdle:()=>bakedIdle?.isEnabled()??false,idlePhase(sample){const entity=getEntity();if(isWorkerGateIdle(entity))return sample.gateWaiting===true&&sample.status===entity.status&&!sample.running?sample.at:null;if(isWorkerFleeIdle(entity)||isWorkerIncapacitatedPresentation(entity)&&entity.running===false)return sample.status===entity.status&&!sample.running&&!sample.gateWaiting&&sample.incapacitated===!!entity.incapacitated&&!sample.recovery&&!sample.falling&&!sample.recoveryExiting?sample.at:null;if(!entity||!['idle','waiting'].includes(entity.status)||entity.idleState&&entity.idleState.mode!=='rest'||sample.idleMode!==(entity.idleState?.mode??null))return null;return entity.idleState?sample.idleElapsed:sample.at;},hasBakedWalking:()=>!!baked,isBakedWalking:()=>baked?.isEnabled()??false,isBakedRunning:()=>bakedRun?.isEnabled()??false,isBakedHarvesting:()=>bakedHarvest?.isEnabled()??false,harvestPhase(sample){const entity=getEntity(),task=getTask(entity?.taskId);if(!entity||entity.status!=='acting'||!['harvest','crate'].includes(task?.kind)||sample.taskId!==entity.taskId||!Number.isFinite(sample.actionRemaining))return null;const pose=workerPose({...entity,actionRemaining:sample.actionRemaining},task,sample.at,shared.library);return pose.name==='Harvest'?pose.time:null;},dispose(){if(closed)return;closed=true;nativePickVariant?.dispose();pendingGetUpMotion?.dispose();pendingFallMotion?.dispose();pendingBakedMotion?.dispose();pendingRunMotion?.dispose();pendingHarvestMotion?.dispose();pendingIdleMotion?.dispose();pendingAlertMotion?.dispose();pendingWaterMotion?.dispose();pendingCarryMotion?.dispose();pendingPlantMotion?.dispose();pendingGetUp?.dispose();pendingFall?.dispose();pendingIdle?.dispose();pendingAlert?.dispose();pendingWater?.dispose();pendingPlant?.dispose();pendingCarry?.dispose();pendingBaked?.dispose();pendingRun?.dispose();pendingHarvest?.dispose();getUpMotion?.dispose();fallMotion?.dispose();bakedMotion?.dispose();runMotion?.dispose();harvestMotion?.dispose();idleMotion?.dispose();alertMotion?.dispose();waterMotion?.dispose();plantMotion?.dispose();carryMotion?.dispose();bakedGetUp?.dispose();bakedFall?.dispose();bakedCarry?.dispose();bakedWater?.dispose();bakedPlant?.dispose();bakedIdle?.dispose();bakedAlert?.dispose();baked?.dispose();bakedRun?.dispose();bakedHarvest?.dispose();scene.remove(root);mixer.stopAllAction();mixer.uncacheRoot(model);shared.release();}};
}
