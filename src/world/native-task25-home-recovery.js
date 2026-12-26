import {copyNativeHomeRequestReference,nativeHomeRequestContinuesHeldWorker} from './native-home-request-reference.js';
import {sameNativeRouteReference} from './native-route-reference.js';
import {copyNativeSuspendedBodyReference} from './native-suspended-body-reference.js';
import {copyNativeTaskStartAttestation} from './native-task-start-attestation.js';
import {copyNativeTaskStartProposal} from './native-task-start-presentation.js';
import {sameNativeTaskStartReference} from './native-task-start-reference.js';
import {copyNativeTaskConsequenceAttestation,copyNativeTaskConsequenceProposal,sameNativeTaskConsequenceReference} from './native-task-consequence.js';
import {nativeConsequenceCratePlantMatches} from './native-task-consequence.js';
import {copyNativeWorldBoundary,nativeWorldBoundaryCovers,sameNativeWorldBoundary} from './native-world-boundary.js';
import {nativeStoppedPoseRows,nativeTaskRouteStopCodec as codec} from './native-worker-route-stop-codec.js';
import {copySettledStopGates,stoppedGateSourcesMatch,stoppedRecoveryProjectionMatches} from './native-stop24-task-recovery.js';
import {copyNativeTaskCancellationSource,nativeTaskCancellationMatchesHeldRoute} from './native-initial-idle-body.js';
import {copyNativeBarrierAdditionAttestation} from './native-barrier-addition.js';
import {copyNativeTaskRequestReference} from './native-task-request-reference.js';

const removalKind='native-task25-gate-removal-recovery';

export function copyTask25RemovalSource(input){
 const proof=codec.copyAttestation(input?.proof),task=copyNativeTaskStartAttestation(input?.task);
 const cancellation=copyNativeTaskCancellationSource(input?.cancellation);
 const r=proof.reference,worldBoundary=r.worldBoundary,source=task.reference,{profile,revokedSequence}=input;
 const owner=r.routes.find(row=>row.nativeRoute.actorId===source.actorId);
 if(input.kind!==removalKind||input.version!==1||input.carry!==undefined||
    (input.removal===undefined)!==(input.request===undefined)||
    r.carryFlight||!proof.projection||owner?.state!==4||owner.bodyId!==source.bodyId||
    !sameNativeRouteReference(owner.nativeRoute,{actorId:source.actorId,assignmentSequence:task.assignmentSequence,routeHandle:source.expectedRouteHandle})||
    !Number.isSafeInteger(profile)||profile<0||!Number.isSafeInteger(revokedSequence)||revokedSequence<=task.assignmentSequence||
    source.worldBoundary.ticket>=worldBoundary.ticket||source.worldBoundary.effectiveTime>worldBoundary.effectiveTime||worldBoundary.effectiveTime>=source.endTime||
    cancellation.taskId!==source.taskId||cancellation.targetId!==source.targetId)
   throw Error('Invalid Stop25 gate removal recovery source');
 const p=nativeStoppedPoseRows(proof,source.actorId),pose=Object.freeze({x:p[0],z:p[1],yaw:p[4],radius:cancellation.pose.radius,
   runPhase:p[9],walkPhase:p[10],carryPhase:p[11],runRemaining:p[14]});
 const held=Object.freeze({kind:'native-task-route-held-execution',nativeRoute:owner.nativeRoute,bodyId:owner.bodyId,profile,
   actorId:source.actorId,taskId:source.taskId,targetId:source.targetId,assignmentSequence:task.assignmentSequence,
   resumeHandle:Object.freeze({...source.expectedRouteHandle,generation:owner.resumeGeneration}),suspendedAt:worldBoundary.effectiveTime,pose});
 if(!nativeTaskCancellationMatchesHeldRoute(cancellation,held,owner.resumeGeneration))
   throw Error('Gate removal recovery differs from the native Stop25 pose');
 const selector=codec.copyStoppedBody({kind:codec.stoppedBodyKind,version:1,actorId:source.actorId,stop:r});
 const bodyReference=copyNativeSuspendedBodyReference({kind:'native-suspended-body',version:1,nativeRoute:owner.nativeRoute,
   worldBoundary,bodyId:owner.bodyId,resumeGeneration:owner.resumeGeneration,suspendedAt:worldBoundary.effectiveTime});
 const settledGates=copySettledStopGates(input.settledGates,proof,task);
 const gateCut=input.settledGateCut;
 let stoppedWorld=worldBoundary,settledGateCut;
 if(gateCut!==undefined){
   const gate=settledGates.find(gate=>gate.gateId===gateCut?.gateId);
   stoppedWorld=copyNativeWorldBoundary(gateCut?.worldBoundary);
   if(Object.keys(gateCut).some(key=>key!=='gateId'&&key!=='worldBoundary')||
      r.routes.length!==1||r.gates.length||gate?.opening!==1||
      !nativeWorldBoundaryCovers(stoppedWorld,worldBoundary)||stoppedWorld.effectiveTime!==worldBoundary.effectiveTime)
     throw Error('Invalid Stop25 cut for an open gate');
   settledGateCut=Object.freeze({gateId:gate.gateId,worldBoundary:stoppedWorld});
 }
 const removal=input.removal===undefined?null:copyNativeBarrierAdditionAttestation(input.removal);
 const request=removal&&copyNativeTaskRequestReference(input.request),current=removal?.reference.worldBoundary??stoppedWorld;
 if(removal){
   const gate=removal.reference.removal,h=request.requestHandle;
   if(!gate||!task.gateIds.includes(Number(gate.entityId.slice(10)))||settledGateCut&&gate.entityId!=='structure-'+settledGateCut.gateId||
      !nativeWorldBoundaryCovers(current,stoppedWorld)||current.ticket<=stoppedWorld.ticket||
      request.actorId!==source.actorId||request.taskId!==source.taskId||request.targetId!==source.targetId||
      request.requestedAt!==current.effectiveTime||request.requestSequence<=revokedSequence||
      h.authorityEpoch!==held.resumeHandle.authorityEpoch||h.session!==held.resumeHandle.session||
      h.slot!==held.resumeHandle.slot||h.generation<=held.resumeHandle.generation)
     throw Error('Invalid committed Stop25 gate removal and Task request');
 }
 const reference=Object.freeze({actorId:source.actorId,bodyId:owner.bodyId,worldBoundary:current,selector,epoch:task.preparedReference.worldBoundary.effectiveTime});
 return Object.freeze({kind:removalKind,version:1,proof,task,cancellation,profile,revokedSequence,reference,bodyReference,held,
   ...(settledGates.length?{settledGates}:{}),...(settledGateCut?{settledGateCut}:{}),...(removal?{removal,request}:{})});
}

export function stoppedTaskRemovalPublicationMatches(state,binding){
 const {cancellation,held,reference}=binding??{};
 if(binding?.kind!==removalKind||!state||state.raid||!Array.isArray(state.workers))return false;
 const worker=state.workers.find(row=>row.id==='worker-'+reference.actorId);
 const task=state.tasks.find(row=>row.id==='task-'+cancellation.taskId),pose=held.pose;
 const removed=binding.removal?.reference.removal.entityId;
 const phase=removed?worker?.status==='waiting-task'&&worker.nativeRouteAdmission==='pending-resources'&&worker.path===null&&
   !state.structures.some(row=>row.id===removed):worker?.status==='walking'&&worker.nativeRouteAdmission==='native-task'&&
   Array.isArray(worker.path)&&worker.path.length===0;
 return phase&&task?.workerId===worker.id&&worker.taskId===task.id&&
   task.targetId?.endsWith('-'+cancellation.targetId)&&!worker.crateId&&!worker.incapacitated&&!worker.recovery&&!worker.raidReturn&&
   !worker.recoveryExitRemaining&&!worker.fallRemaining&&
   worker.running===false&&worker.gateWaiting===false&&worker.heading===pose.yaw&&
   ['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(field=>worker[field]===pose[field]);
}

export function copyTask25HomeSource(input){
 const proof=codec.copyAttestation(input?.proof),flight=proof.reference.carryFlight;
 if(flight?input.task!==undefined:input.carry!==undefined)throw Error('Invalid Stop25 predecessor family');
 const predecessor=flight?copyNativeTaskConsequenceAttestation(input.carry):copyNativeTaskStartAttestation(input.task),
  request=copyNativeHomeRequestReference(input.request),revokedSequence=input.revokedSequence;
 const r=proof.reference,worldBoundary=r.worldBoundary,source=predecessor.reference,[owner]=r.routes;
 if(!proof.projection||r.routes.length!==1||owner.state!==4||
    !sameNativeRouteReference(r.sourceRoute,{actorId:source.actorId,assignmentSequence:predecessor.assignmentSequence,routeHandle:source.expectedRouteHandle})||
    owner.bodyId!==source.bodyId||
    (flight?source.crateId!==flight.crateId||request.version!==2||request.raidSpawnSequence!==flight.raidSpawnSequence||
      request.homeFlightSourceSequence!==undefined:request.version!==1)||request.authorityEpoch!==worldBoundary.authorityEpoch||
    request.nativeSession!==worldBoundary.nativeSession||!Number.isSafeInteger(revokedSequence)||
    revokedSequence<=predecessor.assignmentSequence||request.requestSequence<=revokedSequence||request.requestedAt!==worldBoundary.effectiveTime||
    source.worldBoundary.ticket>=worldBoundary.ticket||source.worldBoundary.effectiveTime>=worldBoundary.effectiveTime||worldBoundary.effectiveTime>=source.endTime)
   throw Error('Invalid stopped Task Home recovery source');
 const p=proof.projection.routeEffects.rows.slice(8,26),pose=Object.freeze({x:p[0],z:p[1],yaw:p[4],radius:request.pose.radius,
   runPhase:p[9],walkPhase:p[10],carryPhase:p[11],runRemaining:p[14]});
 const held=Object.freeze({kind:'native-task-route-held-execution',nativeRoute:owner.nativeRoute,bodyId:owner.bodyId,
   profile:request.profile,suspendedAt:worldBoundary.effectiveTime,pose,...(flight?{carryFlight:flight}:{})});
 if(!nativeHomeRequestContinuesHeldWorker(request,held))throw Error('Recovered Task25 differs from the pending Home pose');
 const selector=codec.copyStoppedBody({kind:codec.stoppedBodyKind,version:1,actorId:source.actorId,stop:r});
 const bodyReference=copyNativeSuspendedBodyReference({kind:'native-suspended-body',version:1,nativeRoute:owner.nativeRoute,
   worldBoundary,bodyId:owner.bodyId,resumeGeneration:owner.resumeGeneration,suspendedAt:worldBoundary.effectiveTime});
 const reference=Object.freeze({actorId:source.actorId,bodyId:owner.bodyId,worldBoundary,selector,epoch:predecessor.preparedReference.worldBoundary.effectiveTime});
 const settledGates=copySettledStopGates(input.settledGates,proof,predecessor);
 return Object.freeze({kind:'native-task25-home-recovery',version:1,proof,...(flight?{carry:predecessor}:{task:predecessor}),request,revokedSequence,reference,bodyReference,held,
   ...(settledGates.length?{settledGates}:{})});
}

export const copyTask25RecoverySource=input=>input?.kind===removalKind?copyTask25RemovalSource(input):copyTask25HomeSource(input);
export const sameTask25RecoverySource=(a,b)=>{try{return JSON.stringify(copyTask25RecoverySource(a))===JSON.stringify(copyTask25RecoverySource(b));}catch{return false;}};
export const sameTask25HomeClock=(selector,ref)=>codec.sameStoppedBody(selector?.selector??selector,ref?.selector??ref);
export const task25ProjectionMatches=(row,proof)=>stoppedRecoveryProjectionMatches(row,proof,(proof.task??proof.carry).reference.worldBoundary.effectiveTime);

export function stoppedCarryPublicationMatches(state,binding){
 const {carry,request,held,reference}=binding??{};
 if(!carry||state?.biome!=='desierto'||state.elapsed!==reference.worldBoundary.effectiveTime||
    state.workers.length!==1||state.raid?.animals.length!==1)return false;
 const [worker]=state.workers,crateId='crate-'+carry.reference.crateId,[animal]=state.raid.animals;
 const village=state.villages.find(value=>value.id===worker.villageId),goal=village?.entry??village;
 const spawn=state.events.find(event=>event.id==='event-'+request.raidSpawnSequence);
 const drop=state.events.find(event=>event.type==='CrateDropped'&&event.targetId===crateId&&event.simulationTime===state.elapsed);
 const crate=state.crates.find(value=>value.id===crateId);
 return worker.id==='worker-'+reference.actorId&&worker.status==='fleeing'&&worker.nativeRouteAdmission==='pending-raid-flight-resources'&&
   !worker.taskId&&!worker.crateId&&!worker.incapacitated&&!worker.recovery&&!worker.raidReturn&&!worker.recoveryExitRemaining&&!worker.fallRemaining&&
   worker.path===null&&worker.running===false&&worker.gateWaiting===false&&worker.heading===held.pose.yaw&&
   ['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(field=>worker[field]===held.pose[field])&&
   village?.id==='village-'+request.home.villageId&&goal.x===request.home.x&&goal.z===request.home.z&&
   spawn?.type==='RaidSpawned'&&spawn.simulationTime===state.elapsed&&spawn.raidFacts?.id===state.raid.id&&
   spawn.raidFacts.actors?.[0]?.id===animal.id&&animal.status==='entering'&&animal.x===animal.spawn.x&&animal.z===animal.spawn.z&&
   !!crate&&!crate.carrierId&&crate.delivered===false&&nativeConsequenceCratePlantMatches(carry.reference,crate)&&
   !!drop&&crate.x===drop.presentation?.x&&crate.z===drop.presentation?.z;
}

function copyTask25Resources(value,copySource){
 if(value?.kind!==25||value.version!==1||value.phase!=='committed'||
    Object.keys(value).some(key=>!['version','kind','phase','worldBoundary','stoppedHomeBinding','taskTemplate','carryTemplate'].includes(key)))
   throw Error('Invalid Task25 recovery resources');
 const stoppedHomeBinding=copySource(value.stoppedHomeBinding),worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
 const {carry,task,held,proof,settledGates}=stoppedHomeBinding;
 if(carry?value.taskTemplate!==undefined:value.carryTemplate!==undefined)throw Error('Invalid Stop25 recovery template family');
 const template=carry?copyNativeTaskConsequenceProposal(value.carryTemplate):copyNativeTaskStartProposal(value.taskTemplate);
 if(!sameNativeWorldBoundary(worldBoundary,stoppedHomeBinding.reference.worldBoundary)||
    !stoppedGateSourcesMatch(template.gates,proof,carry??task,settledGates)||
    (carry?!sameNativeTaskConsequenceReference(template.nativeConsequence,carry.preparedReference):
      !sameNativeTaskStartReference(template.nativeStart,task.preparedReference)||!!(template.motionFlags&8))||
    template.profile!==held.profile||template.radius!==held.pose.radius)
   throw Error('Task25 recovery lost its admitted Task table');
 return Object.freeze({kind:25,version:1,phase:'committed',worldBoundary,stoppedHomeBinding,
   ...(carry?{carryTemplate:template}:{taskTemplate:template})});
}
export const copyTask25HomeResources=value=>copyTask25Resources(value,copyTask25HomeSource);
export const copyTask25RecoveryResources=value=>copyTask25Resources(value,copyTask25RecoverySource);
