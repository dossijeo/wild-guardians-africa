import {copyNativeHomeRequestReference,nativeHomeRequestContinuesHeldWorker} from './native-home-request-reference.js';
import {sameNativeRouteReference} from './native-route-reference.js';
import {copyNativeSuspendedBodyReference} from './native-suspended-body-reference.js';
import {copyNativeTaskStartAttestation} from './native-task-start-attestation.js';
import {copyNativeTaskStartProposal} from './native-task-start-presentation.js';
import {sameNativeTaskStartReference} from './native-task-start-reference.js';
import {copyNativeTaskConsequenceAttestation,copyNativeTaskConsequenceProposal,sameNativeTaskConsequenceReference} from './native-task-consequence.js';
import {nativeConsequencePlantId} from './native-task-consequence.js';
import {copyNativeWorldBoundary,sameNativeWorldBoundary} from './native-world-boundary.js';
import {nativeTaskRouteStopCodec as codec} from './native-worker-route-stop-codec.js';
import {copySettledStopGates,stoppedGateSourcesMatch,stoppedRecoveryProjectionMatches} from './native-stop24-task-recovery.js';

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

export const sameTask25HomeSource=(a,b)=>{try{return JSON.stringify(copyTask25HomeSource(a))===JSON.stringify(copyTask25HomeSource(b));}catch{return false;}};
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
   !!crate&&!crate.carrierId&&crate.delivered===false&&crate.sourcePlantId==='plant-'+nativeConsequencePlantId(carry.reference)&&
   !!drop&&crate.x===drop.presentation?.x&&crate.z===drop.presentation?.z;
}

export function copyTask25HomeResources(value){
 if(value?.kind!==25||value.version!==1||value.phase!=='committed'||
    Object.keys(value).some(key=>!['version','kind','phase','worldBoundary','stoppedHomeBinding','taskTemplate','carryTemplate'].includes(key)))
   throw Error('Invalid Task25 recovery resources');
 const stoppedHomeBinding=copyTask25HomeSource(value.stoppedHomeBinding),worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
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
