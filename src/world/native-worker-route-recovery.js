import {copyStop12Source,copyStop12Resources,sameStop12Source,sameStop12Clock,stop12ProjectionMatches,
 copyStop24Source,copyStop24Resources,sameStop24Source,sameStop24Clock,stop24ProjectionMatches,recoveredStoppedGates} from './native-stop24-task-recovery.js';
import {copyTask25RecoverySource,copyTask25RecoveryResources,sameTask25RecoverySource,sameTask25HomeClock,task25ProjectionMatches} from './native-task25-home-recovery.js';
import {copyNativeFarmArrivalRouteAttestation,copyNativeFarmArrivalRouteResources,sameNativeFarmArrivalRouteAttestation,sameNativeFarmArrivalRouteReference} from './native-farm-arrival-route.js';
import {copyNativeIdleStrollAttestation,copyNativeIdleStrollResources,sameNativeIdleStrollAttestation,sameNativeIdleStrollReference} from './native-idle-stroll.js';
import {copyNativeIdleCycleAttestation,copyNativeIdleCycleResources,sameNativeIdleCycleAttestation,sameNativeIdleCycleReference} from './native-idle-cycle.js';
import {nativeIdleCycleBodyState} from './native-idle-cycle-body-source.js';
import {copyNativeInitialIdleBodyAttestation,copyNativeInitialIdleBodyResources,sameNativeInitialIdleBodyAttestation,sameNativeInitialIdleBodyReference} from './native-initial-idle-body.js';
import {copyNativeHomeRouteAttestation,copyNativeHomeRouteResources,nativeHomeRouteSource,sameNativeHomeRouteAttestation,sameNativeHomeRouteReference} from './native-home-route.js';
import {nativeDesertRefugeLayout} from './native-refuge-return.js';
import {copyNativeHomeArrivalAttestation} from './native-home-arrival.js';
import {copyRecoveredGuardianFall} from './native-guardian-fall-recovery.js';
import {nativeBarrierRetarget,consistentWaveCenters,copyAnimalWaveWaiting,copyNativeAnimalCropAttestation,copyPendingAnimalCrop,sameNativeAnimalCropReference} from './native-animal-crop-resource.js';
import {copyNativeRoutePresentation,NATIVE_ROUTE_PRESENTATION_FIELDS,NATIVE_ROUTE_PRESENTATION_WIDTH} from './native-route-presentation.js';
import {copyNativeWorldBoundary,nativeWorldBoundaryCovers,sameNativeWorldBoundary} from './native-world-boundary.js';
import {barrierRuinAnimalMotion,copyNativeBarrierAdditionAttestation,copyNativeBarrierAdditionReference,nativeBarrierAdditionOwners,nativeBarrierRemovalOwners,nativeGateRemovalMatchesRoute} from './native-barrier-addition.js';
import {copyRetainedShieldStrike} from './native-shield-world.js';
import {workdaySource,verifiesWorkday} from './native-shield-workday.js';
import {centerSource,verifiesCenter} from './native-center-ruin-source.js';
import {copyNativeGateMotionResources,copyPendingGateMotion} from './native-gate-motion-resources.js';
import {nativeClockResourceEnd} from '../rendering/native-clock-resource-end.js';
import {floorFloat32} from '../rendering/float32-time.js';
import {LOCOMOTION} from '../simulation/locomotion-calibration.js';
import {RECOVERY_EXIT_SECONDS,WORKER_RECOVERY,workerGetUpMatchesProfile,woundedHomeSourceCurrent} from '../simulation/worker-recovery.js';
import {copyNativeHomeRequestReference,sameNativeHomeRequestReference} from './native-home-request-reference.js';
import {copyNativeTaskStartAttestation} from './native-task-start-attestation.js';
import {copyNativeTaskActionAttestation,copyNativeTaskActionResources,sameNativeTaskActionAttestation} from './native-task-action-attestation.js';
import {nativeTaskActionActor,sameNativeTaskActionReference} from './native-task-action-presentation.js';
import {copyNativeTaskConsequenceAttestation,sameNativeTaskConsequenceReference} from './native-task-consequence.js';
import {copyNativeTaskSettlementAttestation,copyNativeTaskSettlementResources,sameNativeTaskSettlementAttestation,sameNativeTaskSettlementReference} from './native-task-settlement.js';
import {sameNativeTaskStartReference} from './native-task-start-reference.js';
import {copyNativeRouteReference,sameNativeRouteReference} from './native-route-reference.js';
import {shelteredWorkerWorld,copyPendingWorkerRecovery} from './native-pending-worker-recovery.js';
import {copyRecoveredWallRepairSet,recoveredWallRepairs,wallRepairActionMatchesAcquisition} from './restored-wall-repair-reference.js';

export function woundedHomeEndpoint(binding,at){
 const {reference,gateIds}=binding??{},request=reference?.sourceRequest;
 return !!request?.recoveryHit&&!request.raidSpawnSequence&&gateIds?.length===0&&at>=reference.endTime;
}

export function nativeNightHomeEndpoint(world,binding,at){
 const ref=binding?.reference,request=ref?.sourceRequest;
 return !!ref&&!request?.recoveryHit&&!request?.raidSpawnSequence&&Number.isFinite(at)&&at>=ref.endTime&&
   sameNativeWorldBoundary(world,ref.worldBoundary);
}

export function nativeNightHomeExecutionAtEndpoint(state,worker,execution){
 if(!state||!worker||state.time<300||state.raid||state.result||state.postgame||state.workers.length!==1||
    state.workers[0]!==worker||!state.nightPlan?.group?.length||state.nightPlan.done||
    state.dayPlan&&!state.dayPlan.done||worker.status!=='returning'||worker.nativeRouteAdmission!=='native-home'||
    worker.taskId||worker.crateId||worker.incapacitated||worker.recovery||worker.recoveryExitRemaining||worker.fallRemaining||
    worker.raidReturn||worker.path?.length||worker.running!==false||worker.gateWaiting!==false||
    execution?.arrived!==true||execution.running!==false||execution.currentSpeed!==0||execution.executedThrough!==state.elapsed||
    !nativeDesertRefugeLayout(state)?.gates.length)return false;
 const {binding,actorId,bodyId}=execution,{reference}=binding;
 const home=nativeHomeRouteSource(reference).home;
 const village=state.villages.find(row=>row.id===worker.villageId),entry=village?.entry??village;
 return nativeNightHomeEndpoint(reference.worldBoundary,binding,state.elapsed)&&
   actorId===reference.actorId&&bodyId===reference.bodyId&&worker.id==='worker-'+actorId&&
   village?.id==='village-'+home.villageId&&entry?.x===home.x&&entry.z===home.z&&
   worker.heading===execution.yaw&&['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>worker[key]===execution[key]);
}

export function centerRuinHomeEndpoint(ruin,world,binding,at,pendingRuin=null){
 const source=ruin?.prepared??pendingRuin,home=source?.home;
 return home?.gateIds?.length===0&&Number.isFinite(at)&&at>=binding?.reference?.endTime&&
   sameNativeHomeRouteAttestation(home,binding)&&
   (ruin?at>=world?.effectiveTime&&verifiesCenter(source,world,ruin):
     sameNativeWorldBoundary(world,source.previous)&&at===source.boundary.effectiveTime);
}

export function solidWallRuinHomeEndpoint(wall,world,home,at){
 const ruin=wall?.binding?.reference,collapse=ruin?.collapse,route=home?.reference;
 return [8,9,10].includes(ruin?.version)&&!!collapse&&route?.kind==='native-home-route-reference'&&home.gateIds?.length===0&&
   Number.isFinite(at)&&at>=collapse.end&&route.endTime<=collapse.end&&
   collapse.at>=route.worldBoundary?.effectiveTime&&home.assignmentSequence<=ruin.sourceControlSequence&&
   sameNativeWorldBoundary(wall.previous,collapse.previous)&&
   world?.effectiveTime===collapse.end&&sameNativeWorldBoundary(world,ruin.worldBoundary)&&
   nativeWorldBoundaryCovers(wall.previous,route.worldBoundary);
}

export function centerRuinApproachEndpoint(ruin,world,binding,at,pendingRuin=null){
 const source=ruin?.prepared??pendingRuin,approach=source?.approach,ref=binding?.reference;
 return !!approach&&ref?.kind===26&&Number.isFinite(at)&&at>=ref.endTime&&
   at>=world?.effectiveTime&&(ruin?verifiesCenter(source,world,ruin):
     !!(source.retainedGateIds||source.home)&&sameNativeWorldBoundary(world,source.previous)&&at===source.boundary.effectiveTime)&&
   approach.assignmentSequence===binding.assignmentSequence&&
   sameNativeAnimalCropReference(approach.reference,ref)&&
   sameNativeAnimalCropReference(approach.preparedReference,binding.preparedReference);
}

export function nativeCenterApproachEndpoint(world,binding,at){
 return binding?.reference?.purpose==='center'&&nativeAnimalApproachEndpoint(world,binding,at);
}

export function nativeAnimalApproachEndpoint(world,binding,at){
 const ref=binding?.reference;
 return ref?.kind===26&&(ref.purpose===undefined||ref.purpose==='center')&&Number.isFinite(at)&&at>=ref.endTime&&
   sameNativeWorldBoundary(world,ref.worldBoundary);
}

export function nativeDamagedGateFlightApproach(binding,home){
 const ref=binding?.reference,peer=home?.reference;
 return ref?.kind===26&&ref.purpose==='gate'&&!!peer?.sourceRequest?.homeFlightSourceSequence&&
   Array.isArray(home.gateIds)&&home.gateIds.length>0&&!home.gateIds.includes(ref.targetId);
}

export function nativeRaidFlightApproachEndpoint(world,binding,at,home){
 const peer=home?.reference,ref=binding?.reference;
 const gateEndpoint=nativeDamagedGateFlightApproach(binding,home)&&Number.isFinite(at)&&at>=ref.endTime&&
   sameNativeWorldBoundary(world,ref.worldBoundary);
 return (gateEndpoint||nativeAnimalApproachEndpoint(world,binding,at))&&!!peer?.sourceRequest?.raidSpawnSequence&&
   (ref.purpose==='center'||home.assignmentSequence<binding.assignmentSequence&&peer.sourceRequest.requestSequence<ref.requestSequence)&&
   peer.actorId!==ref.actorId&&peer.bodyId!==ref.bodyId&&at<peer.endTime&&
   nativeRecoveryCovers(world,peer.worldBoundary)&&!sameNativeWorldBoundary(world,peer.worldBoundary);
}

export function nativeRefugeApproachEndpoint(world,binding,at,refuge){
 const ref=binding?.reference,departure=refuge?.reference?.sourceHome;
 if(!departure||!nativeAnimalApproachEndpoint(ref?.worldBoundary,binding,at)||
    !(at>=world?.effectiveTime)||!matchesNativeRefugeRecovery(world,refuge,binding))return false;
 return sameNativeWorldBoundary(world,ref.worldBoundary)||
   departure.assignmentSequence<binding.assignmentSequence&&
   nativeRecoveryCovers(ref.worldBoundary,departure.reference.worldBoundary)&&
   (ref.purpose==='center'||departure.reference.sourceRequest.requestSequence<ref.requestSequence);
}

const animalEndpointPose=['x','z','phase','yaw'].map(field=>[field,NATIVE_ROUTE_PRESENTATION_FIELDS.indexOf(field)-NATIVE_ROUTE_PRESENTATION_WIDTH]);
export function matchesNativeAnimalEndpointPose(execution,presentation){
 return animalEndpointPose.every(([field,offset])=>execution[field]===presentation.rows.at(offset));
}

const workerEndpointPose=['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'].map(field=>
 [field,NATIVE_ROUTE_PRESENTATION_FIELDS.indexOf(field)-NATIVE_ROUTE_PRESENTATION_WIDTH]);
export function matchesNativeWorkerEndpointPose(execution,presentation){
 return execution.running===false&&execution.currentSpeed===0&&
   workerEndpointPose.every(([field,offset])=>execution[field]===presentation.rows.at(offset));
}

export function nativeFarmRecoveryAtEndpoint(execution,at,ref=execution?.binding?.reference){
 return execution?.arrived===true&&execution.executedThrough===at&&at>=ref?.endTime&&
   execution.running===false&&execution.currentSpeed===0&&execution.x===ref.destination.x&&execution.z===ref.destination.z;
}

export function matchesNativeWoundedRefuge(world,refuge){
 const arrival=refuge?.reference;
 return !!world&&!!arrival&&sameNativeWorldBoundary(world,arrival.worldBoundary)&&
   woundedHomeEndpoint(arrival.sourceHome,world.effectiveTime);
}

export function matchesNativeOrdinaryRefuge(world,refuge){
 const arrival=refuge?.reference,home=arrival?.sourceHome;
 return sameNativeWorldBoundary(world,arrival?.worldBoundary)&&!!home&&home.gateIds.length===0&&
   !home.reference.sourceRequest?.raidSpawnSequence&&!home.reference.sourceRequest?.recoveryHit;
}

export function matchesNativeStationaryRefuge(world,refuge){
 return matchesNativeWoundedRefuge(world,refuge)||matchesNativeOrdinaryRefuge(world,refuge);
}

export function matchesNativeRuinedWallRefuge(world,refuge,wall){
 const ruin=wall?.binding?.reference,arrival=refuge?.reference;
 return [8,9,10].includes(ruin?.version)&&!!ruin.collapse&&!!arrival&&
   matchesNativeOrdinaryRefuge(arrival.worldBoundary,refuge)&&
   sameNativeWorldBoundary(world,ruin.worldBoundary)&&
   sameNativeWorldBoundary(wall.previous,ruin.collapse.previous)&&
   nativeWorldBoundaryCovers(wall.previous,arrival.worldBoundary)&&
   refuge.retiredSequence<=ruin.sourceControlSequence;
}

export function copyGatedRefugeOpenings(gates,world,refuge){
 const arrival=refuge?.reference,home=arrival?.sourceHome;
 if(!sameNativeWorldBoundary(world,arrival?.worldBoundary)||!home||home.reference.sourceRequest?.raidSpawnSequence||
    home.reference.sourceRequest?.recoveryHit||!Array.isArray(gates)||!gates.length||gates.length>1024||
    new Set(gates.map(gate=>gate?.gateId)).size!==gates.length||!gates.some(gate=>gate?.opening>0)||
    !home.gateIds.every(id=>gates.some(gate=>gate?.gateId===id)))throw Error('Invalid gated refuge openings');
 return Object.freeze(gates.map(gate=>{
  const {gateId,mechanism,modelId,opening,rootMatrix,openingDirection,openingDegrees}=gate??{};
  if(![gateId,mechanism].every(id=>Number.isSafeInteger(id)&&id>0)||![1,2,3].includes(modelId)||
     !Number.isFinite(opening)||opening<0||opening>1||!Array.isArray(rootMatrix)||rootMatrix.length!==16||
     !rootMatrix.every(Number.isFinite)||openingDirection!==undefined&&openingDirection!==-1||
     openingDegrees!==undefined&&(!Number.isInteger(openingDegrees)||openingDegrees<1||openingDegrees>=90))
    throw Error('Invalid gated refuge leaf');
  return Object.freeze({gateId,mechanism,modelId,opening,rootMatrix:Object.freeze(rootMatrix.slice()),
   ...(openingDirection===undefined?{}:{openingDirection}),...(openingDegrees===undefined?{}:{openingDegrees})});
 }));
}

export function woundedHomeExecutionAtEndpoint(state,worker,execution){
 if(execution?.arrived!==true||execution.executedThrough!==state.elapsed||
    !woundedHomeEndpoint(execution.binding,state.elapsed))return false;
 const {reference}=execution.binding;
 return worker?.id==='worker-'+reference.actorId&&worker.nativeRouteAdmission==='native-home'&&
   execution.actorId===reference.actorId&&execution.bodyId===reference.bodyId&&
   woundedHomeSourceCurrent(state,worker,reference.sourceRequest,state.elapsed-reference.worldBoundary.effectiveTime)&&
   !worker.taskId&&!worker.crateId&&!worker.raidReturn&&worker.path===null&&
   worker.running===false&&worker.gateWaiting===false&&worker.heading===execution.yaw&&
   ['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>worker[key]===execution[key]);
}

// Recovery carries the acquired program independently of the original Draw.
// The terminal sample is also needed for the next strike's source validation.
function copyCropAttestation(value){
 const binding=copyNativeAnimalCropAttestation(value,26);
 if(value?.gateIds?.length!==0||!Array.isArray(value.gateIds)||
    !['x','z','phase'].every(key=>Number.isFinite(value.terminal?.[key]))||
    value.terminal.phase<binding.reference.phase)throw TypeError('Invalid recovered crop source');
 const {x,z,phase}=value.terminal;
 const r=binding.reference;
 if(r.purpose==='retreat'&&(x!==Math.fround(r.targetX)||z!==Math.fround(r.targetZ)))
   throw TypeError('Recovered Retreat has another exit');
 return Object.freeze({...binding,gateIds:Object.freeze([]),terminal:Object.freeze({x,z,phase})});
}
function sameCropAttestation(a,b){
 return !!a&&!!b&&a.assignmentSequence===b.assignmentSequence&&a.gateIds?.length===0&&b.gateIds?.length===0&&
   !!a.terminal&&!!b.terminal&&['x','z','phase'].every(key=>a.terminal[key]===b.terminal[key])&&
   sameNativeAnimalCropReference(a.reference,b.reference)&&sameNativeAnimalCropReference(a.preparedReference,b.preparedReference);
}
export function matchesNativeGateRuinRoute(gate,world,proof){
 const ruin=gate?.binding?.reference,route=barrierRuinAnimalMotion(ruin);
 return !!route&&sameNativeWorldBoundary(world,ruin.worldBoundary)&&
   world.effectiveTime===ruin.collapse.end&&sameNativeWorldBoundary(gate.previous,ruin.collapse.previous)&&
   proof?.assignmentSequence===route.assignmentSequence&&
   (route.reference.kind!==27||route.attackId===proof.attackId)&&
   sameNativeAnimalCropReference(proof.reference,route.reference)&&
   sameNativeAnimalCropReference(proof.preparedReference,route.preparedReference);
}
function copyCropResources(value,cut=null){
 const worldBoundary=copyNativeWorldBoundary(value?.worldBoundary);
 const binding=copyCropAttestation(value?.nativeAnimalCropRouteBinding),r=binding.reference;
 const presentation=copyNativeRoutePresentation(value.presentation),nativeRoute=presentation.nativeRoute;
 const h=nativeRoute.routeHandle,p=value.nativeRoute,k=p?.routeHandle;
 if(value.version!==1||value.kind!==26||value.phase!=='committed'||!sameNativeWorldBoundary(worldBoundary,r.worldBoundary)||
    !sameNativeWorldBoundary(presentation.worldBoundary,cut??worldBoundary)||
    nativeRoute.assignmentSequence!==binding.assignmentSequence||nativeRoute.actorId!==r.actorId||
    h.session!==worldBoundary.nativeSession||h.authorityEpoch!==worldBoundary.authorityEpoch||h.slot!==r.slot||h.generation!==r.generation||
    p?.actorId!==nativeRoute.actorId||p.assignmentSequence!==nativeRoute.assignmentSequence||
    !['session','authorityEpoch','slot','generation'].every(name=>k?.[name]===h[name])||
    presentation.motionMode!=='animal'||presentation.gates.length||presentation.radius!==r.radius||
    presentation.startTime!==worldBoundary.effectiveTime||presentation.endTime!==r.endTime||
    presentation.rows[1]!==r.x||presentation.rows[2]!==r.z||presentation.rows[4]!==r.phase||
    presentation.rows.at(-15)!==binding.terminal.x||presentation.rows.at(-14)!==binding.terminal.z||
    presentation.rows.at(-12)!==binding.terminal.phase||presentation.rows.at(-9)!==1)
   throw TypeError('Recovered crop program differs from the acquired route');
 return Object.freeze({version:1,kind:26,phase:'committed',worldBoundary,nativeRoute,presentation,nativeAnimalCropRouteBinding:binding});
}
function copyStrikeAttestation(value){
 const binding=copyNativeAnimalCropAttestation(value,27);
 if(binding.assignmentSequence!==binding.reference.sourceControlSequence+1||
    !Array.isArray(value.gateIds)||value.gateIds.length)throw TypeError('Invalid recovered crop strike');
 return Object.freeze({...binding,gateIds:Object.freeze([])});
}
function sameStrikeAttestation(a,b){
 return !!a&&!!b&&a.attackId===b.attackId&&a.assignmentSequence===b.assignmentSequence&&
   a.gateIds?.length===0&&b.gateIds?.length===0&&sameNativeAnimalCropReference(a.reference,b.reference)&&
   sameNativeAnimalCropReference(a.preparedReference,b.preparedReference);
}
function copyStrikeResources(value){
 const binding=copyStrikeAttestation(value?.nativeAnimalCropStrikeBinding);
 const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
 if(value.version!==1||value.kind!==27||value.phase!=='committed'||value.nativeRoute!==undefined||
    value.presentation!==undefined||!sameNativeWorldBoundary(worldBoundary,binding.reference.worldBoundary))
   throw TypeError('Recovered strike is not the acquired stationary action');
 return Object.freeze({version:1,kind:27,phase:'committed',worldBoundary,nativeAnimalCropStrikeBinding:binding});
}

function sameTaskRouteAttestation(a,b,sameReference){
 return !!a&&!!b&&a.assignmentSequence===b.assignmentSequence&&a.projectionVersion===b.projectionVersion&&
   sameReference(a.reference,b.reference)&&sameReference(a.preparedReference,b.preparedReference)&&
   Array.isArray(a.gateIds)&&a.gateIds.length===b.gateIds?.length&&a.gateIds.every((id,i)=>id===b.gateIds[i]);
}

function copyTaskRouteResources(value,cut,kind,bindingField,copyAttestation){
 const b=copyAttestation(value?.[bindingField]),r=b.reference;
 const worldBoundary=copyNativeWorldBoundary(value.worldBoundary),presentation=copyNativeRoutePresentation(value.presentation);
 const nativeRoute=copyNativeRouteReference(value.nativeRoute);
 if(value.version!==1||value.kind!==kind||value.phase!=='committed'||!sameNativeWorldBoundary(worldBoundary,r.worldBoundary)||
    !sameNativeWorldBoundary(presentation.worldBoundary,cut??worldBoundary)||presentation.motionMode!=='worker'||
    kind===16&&presentation.motionFlags!==8||
    presentation.startTime!==worldBoundary.effectiveTime||presentation.endTime!==r.endTime||
    !sameNativeRouteReference(nativeRoute,presentation.nativeRoute)||!sameNativeRouteReference(nativeRoute,{actorId:r.actorId,assignmentSequence:b.assignmentSequence,routeHandle:r.expectedRouteHandle})||
    presentation.gates.length!==b.gateIds.length||b.gateIds.some(id=>!presentation.gates.some(gate=>gate.gateId===id)))
   throw TypeError(`Recovered ${kind===14?'Task14':'Carry16'} program differs from the acquired route`);
 return Object.freeze({version:1,kind,phase:'committed',worldBoundary,nativeRoute,presentation,[bindingField]:b});
}

const profiles=new Map([
 [12,Object.freeze({
  kind:12,admission:'pending-resources',executionKind:'native-stopped-task-execution',maxGates:0,
  bindingField:'stoppedTaskBinding',clockField:'nativeStopped',obsoleteCode:'native-stroll-stop-admission-obsolete',
  stopProjectionMatches:stop12ProjectionMatches,
  copyResources:copyStop12Resources,copyAttestation:copyStop12Source,sameAttestation:sameStop12Source,sameReference:sameStop12Clock
 })],
 [14,Object.freeze({
  kind:14,admission:'native-task',executionKind:'native-task-execution',maxGates:1024,
  bindingField:'nativeTaskStartBinding',clockField:'nativeStart',proofField:'startProof',issuedField:'issuedStart',
  obsoleteCode:'native-start-admission-obsolete',
  copyResources:(value,cut)=>copyTaskRouteResources(value,cut,14,'nativeTaskStartBinding',copyNativeTaskStartAttestation),
  copyAttestation:copyNativeTaskStartAttestation,
  sameAttestation:(a,b)=>sameTaskRouteAttestation(a,b,sameNativeTaskStartReference),sameReference:sameNativeTaskStartReference
 })],
 [15,Object.freeze({
  kind:15,admission:'native-action',executionKind:'native-task-action-execution',maxGates:0,
  bindingField:'nativeTaskActionBinding',clockField:'nativeAction',
  obsoleteCode:'native-action-admission-obsolete',copyResources:copyNativeTaskActionResources,copyAttestation:copyNativeTaskActionAttestation,
  sameAttestation:sameNativeTaskActionAttestation,sameReference:sameNativeTaskActionReference
 })],
 [16,Object.freeze({
  kind:16,admission:'native-delivery',executionKind:'native-delivery-execution',maxGates:1024,
  bindingField:'nativeTaskConsequenceBinding',clockField:'nativeConsequence',proofField:'consequenceProof',
  obsoleteCode:'native-consequence-admission-obsolete',
  copyResources:(value,cut)=>copyTaskRouteResources(value,cut,16,'nativeTaskConsequenceBinding',copyNativeTaskConsequenceAttestation),
  copyAttestation:copyNativeTaskConsequenceAttestation,
  sameAttestation:(a,b)=>sameTaskRouteAttestation(a,b,sameNativeTaskConsequenceReference),sameReference:sameNativeTaskConsequenceReference
 })],
 [17,Object.freeze({
  kind:17,admission:undefined,executionKind:'native-settled-worker-execution',maxGates:0,
  bindingField:'nativeTaskSettlementBinding',clockField:'nativeSettlement',
  obsoleteCode:'native-settlement-admission-obsolete',copyResources:copyNativeTaskSettlementResources,copyAttestation:copyNativeTaskSettlementAttestation,
  sameAttestation:sameNativeTaskSettlementAttestation,sameReference:sameNativeTaskSettlementReference
 })],
 [18,Object.freeze({
  kind:18,admission:'native-home',executionKind:'native-home-route-execution',maxGates:1024,
  bindingField:'nativeHomeRouteBinding',clockField:'nativeHome',proofField:'homeProof',
  obsoleteCode:'native-home-admission-obsolete',
  copyResources:copyNativeHomeRouteResources,copyAttestation:copyNativeHomeRouteAttestation,
  sameAttestation:sameNativeHomeRouteAttestation,sameReference:sameNativeHomeRouteReference
 })],
 [20,Object.freeze({
  kind:20,admission:'native-idle',executionKind:'native-initial-idle-body-execution',maxGates:0,
  bindingField:'nativeInitialIdleBodyBinding',clockField:'nativeInitialIdleBody',
  obsoleteCode:'native-initial-idle-body-admission-obsolete',
  copyResources:copyNativeInitialIdleBodyResources,copyAttestation:copyNativeInitialIdleBodyAttestation,
  sameAttestation:sameNativeInitialIdleBodyAttestation,sameReference:sameNativeInitialIdleBodyReference
 })],
 [21,Object.freeze({
  kind:21,admission:'native-idle',executionKind:'native-idle-cycle-execution',maxGates:0,
  bindingField:'nativeIdleCycleBinding',clockField:'nativeIdleCycle',
  obsoleteCode:'native-idle-cycle-admission-obsolete',
  copyResources:copyNativeIdleCycleResources,copyAttestation:copyNativeIdleCycleAttestation,
  sameAttestation:sameNativeIdleCycleAttestation,sameReference:sameNativeIdleCycleReference
 })],
 [22,Object.freeze({
  kind:22,admission:'native-idle-stroll',executionKind:'native-idle-stroll-execution',maxGates:1024,
  bindingField:'nativeIdleStrollBinding',clockField:'nativeStroll',issuedField:'issuedStroll',
  proofField:'strollProof',admittedField:'strollAdmitted',
  obsoleteCode:'native-idle-stroll-admission-obsolete',
  copyResources:copyNativeIdleStrollResources,copyAttestation:copyNativeIdleStrollAttestation,
  sameAttestation:sameNativeIdleStrollAttestation,sameReference:sameNativeIdleStrollReference
 })],
 [23,Object.freeze({
  kind:23,admission:'native-farm-arrival',executionKind:'native-farm-arrival-route-execution',maxGates:1024,
  bindingField:'nativeFarmArrivalBinding',clockField:'nativeFarmArrival',issuedField:'issuedFarmArrival',
  proofField:'farmArrivalProof',admittedField:'farmArrivalAdmitted',
  obsoleteCode:'native-farm-arrival-admission-obsolete',
  copyResources:copyNativeFarmArrivalRouteResources,copyAttestation:copyNativeFarmArrivalRouteAttestation,
  sameAttestation:sameNativeFarmArrivalRouteAttestation,sameReference:sameNativeFarmArrivalRouteReference
 })],
 [24,Object.freeze({
  kind:24,admission:'pending-resources',executionKind:'native-stopped-task-execution',maxGates:0,
  bindingField:'stoppedTaskBinding',clockField:'nativeStopped',obsoleteCode:'native-farm-arrival-stop-admission-obsolete',
  stopProjectionMatches:stop24ProjectionMatches,
  copyResources:copyStop24Resources,copyAttestation:copyStop24Source,sameAttestation:sameStop24Source,sameReference:sameStop24Clock
 })],
 [25,Object.freeze({
  kind:25,admission:'pending-home-resources',executionKind:'native-stopped-home-execution',maxGates:0,
  bindingField:'stoppedHomeBinding',clockField:'nativeStopped',obsoleteCode:'native-route-admission-obsolete',
  stopProjectionMatches:task25ProjectionMatches,
  copyResources:copyTask25RecoveryResources,copyAttestation:copyTask25RecoverySource,sameAttestation:sameTask25RecoverySource,sameReference:sameTask25HomeClock
 })],
 [26,Object.freeze({
  kind:26,executionKind:'native-animal-crop-route-execution',maxGates:0,
  bindingField:'nativeAnimalCropRouteBinding',clockField:'nativeAnimalCrop',
  obsoleteCode:'native-crop-recovery-obsolete',
  copyResources:copyCropResources,copyAttestation:copyCropAttestation,
  sameAttestation:sameCropAttestation,sameReference:sameNativeAnimalCropReference
 })],
 [27,Object.freeze({
  kind:27,executionKind:'native-animal-crop-strike-execution',maxGates:0,
  bindingField:'nativeAnimalCropStrikeBinding',clockField:'nativeAnimalCrop',
  obsoleteCode:'native-crop-recovery-obsolete',
  copyResources:copyStrikeResources,copyAttestation:copyStrikeAttestation,
  sameAttestation:sameStrikeAttestation,sameReference:sameNativeAnimalCropReference
 })]
]);

export function nativeWorkerRouteRecoveryProfile(kind){
 const profile=profiles.get(kind);
 if(!profile)throw TypeError('Unsupported worker route recovery kind');
 return profile;
}

export function recoveredNativeGateSamples(row){
 if(row.nativeGates!==undefined)return row.nativeGates;
 return row.nativeGate===undefined?[]:[{nativeGate:row.nativeGate,gateElapsed:row.gateElapsed}];
}

export function matchesRecoveredRuinMotorSamples(samples,motors,at){
 if(!motors)return samples===undefined;
 return Array.isArray(samples)&&samples.length===motors.gates.length&&motors.gates.every((gate,i)=>{
  const sample=samples[i],epoch=gate.startTime,end=nativeClockResourceEnd(epoch,gate.endTime);
  return sample?.nativeGate?.gateId===gate.gateId&&sameNativeWorldBoundary(sample.nativeGate.worldBoundary,motors.worldBoundary)&&
   sample.gateElapsed===epoch+floorFloat32(Math.min(at,end)-epoch);
 });
}

export function copyNativeRuinMotors(value,prepared){
 if((value!==undefined)!==!!prepared?.retainedGateIds)throw Error('Center ruin recovery needs its retained motor programs');
 if(value===undefined)return null;
 const motors=copyNativeGateMotionResources(value);
 if(motors.phase!=='committed'||!sameNativeWorldBoundary(motors.worldBoundary,prepared.previous)||
    motors.gates.length!==prepared.retainedGateIds.length||motors.gates.some((gate,i)=>gate.gateId!==prepared.retainedGateIds[i]))
  throw Error('Recovered motors differ from the acquired center ruin');
 return motors;
}

function copyNativeRecoveredGateMotion(value,world,proof){
 const motors=copyNativeGateMotionResources(value),ref=proof?.reference;
 const heldAt=value.heldAt;
 if(value.pendingApproach!==undefined){
  const pendingApproach=copyPendingAnimalCrop(value.pendingApproach);
  const previous=copyNativeWorldBoundary(value.previousWorldBoundary),pendingAt=value.pendingAt;
  if(proof||motors.phase!=='committed'||!sameNativeWorldBoundary(world,motors.worldBoundary)||
     !world||!Number.isFinite(heldAt)||heldAt<world.effectiveTime||pendingApproach.purpose!=='center'||
     pendingApproach.restore||pendingApproach.restoredWorkerImpact||pendingApproach.authorityEpoch!==world.authorityEpoch||
     pendingApproach.nativeSession!==world.nativeSession||value.previousWorldBoundary===undefined||
     previous&&(!nativeRecoveryCovers(world,previous)||previous.ticket>=world.ticket)||
     !Number.isFinite(pendingAt)||pendingAt>heldAt||
     !motors.gates.some(gate=>gate.startTime<=pendingAt&&pendingAt<gate.endTime)||motors.gates.some(gate=>gate.rows.at(-1)!==0))
    throw Error('Closing motors differ from their pending night approach');
  return {...motors,heldAt,pendingAt,pendingApproach,previousWorldBoundary:previous};
 }
 // The retained night motor keeps its acquired origin when the draw clock stops later.
 if(ref&&heldAt!==undefined){
  const gateWorld=motors.worldBoundary,routeWorld=ref?.worldBoundary;
  if(motors.phase!=='committed'||ref?.kind!==26||ref.purpose!=='center'||value.previousWorldBoundary!==undefined||
     !world||!Number.isFinite(heldAt)||heldAt<world.effectiveTime||
     !nativeRecoveryCovers(world,gateWorld)||!nativeRecoveryCovers(world,routeWorld)||gateWorld.ticket===routeWorld.ticket||
     !(sameNativeWorldBoundary(world,gateWorld)||sameNativeWorldBoundary(world,routeWorld))||
     !motors.gates.some(gate=>gate.endTime>heldAt)||motors.gates.some(gate=>gate.rows.at(-1)!==0))
    throw Error('Retained closing motors differ from their held approach');
  return {...motors,heldAt};
 }
 if(motors.phase!=='committed'||!sameNativeWorldBoundary(motors.worldBoundary,world)||
    proof&&(ref.kind!==26||ref.purpose!=='center'||!nativeRecoveryCovers(world,ref.worldBoundary)||
      world.ticket<=ref.worldBoundary.ticket||world.effectiveTime!==ref.worldBoundary.effectiveTime)||
    !motors.gates.some(gate=>gate.endTime>world.effectiveTime)||motors.gates.some(gate=>gate.rows.at(-1)!==0))
  throw Error('Recovered closing motors differ from their acquired world');
 if(proof){
  if(value.previousWorldBoundary!==undefined)throw Error('Approach motors already have a source world');
  return motors;
 }
 const previous=copyNativeWorldBoundary(value.previousWorldBoundary);
 if(value.previousWorldBoundary===undefined||previous&&(!nativeRecoveryCovers(world,previous)||previous.ticket>=world.ticket)||
    heldAt!==undefined&&(!Number.isFinite(heldAt)||heldAt<=world.effectiveTime))
  throw Error('Unattended motors require their exact predecessor world');
 return {...motors,previousWorldBoundary:previous,...(heldAt===undefined?{}:{heldAt})};
}

export const nativeRecoverySequence=proof=>proof.bodySequence??proof.cycleSequence??proof.actionSequence??proof.settlementSequence??proof.revokedSequence??proof.assignmentSequence;
export const nativeRecoveryGates=proof=>proof.gateIds??[];
export function recoveredSharedWorkerGate(members,world,retainedFixedGate){
 if(members.length!==2||members.some(({kind,proof})=>![14,18].includes(kind)||nativeRecoveryGates(proof).length!==1))return null;
 const [a,b]=members.map(({proof})=>proof),gateId=a.gateIds[0];
 if(b.gateIds[0]!==gateId||a.assignmentSequence===b.assignmentSequence)return null;
 // The newest acquisition owns the motor while both route clocks remain active.
 const owner=a.assignmentSequence>b.assignmentSequence?a:b;
 const worldBoundary=owner.reference.worldBoundary;
 const keptByFixedGate=retainedFixedGate&&sameNativeWorldBoundary(world,retainedFixedGate.binding.reference.worldBoundary)&&
   nativeWorldBoundaryCovers(retainedFixedGate.previous,worldBoundary);
 if(!sameNativeWorldBoundary(worldBoundary,world)&&!keptByFixedGate)return null;
 return {gateId,actorId:owner.reference.actorId,worldBoundary};
}
export function recoveredWorkerGateIds(proof,sharedWorkerGate){
 const gates=nativeRecoveryGates(proof);
 return sharedWorkerGate&&proof.reference.actorId!==sharedWorkerGate.actorId?
   gates.filter(id=>id!==sharedWorkerGate.gateId):gates;
}
export const MAX_RECOVERED_WORKERS=32768;
export function nativeOrdinaryRecoveryKinds(kinds,withRefuge=false,withRepair=false,withGateRemoval=false,retainedFixedGate=null){
 const [first]=kinds;
 if([8,9,10].includes(retainedFixedGate?.binding?.reference?.version))
  return !withRefuge&&!withRepair&&!withGateRemoval&&kinds.length>0&&kinds.length<=MAX_RECOVERED_WORKERS&&
    kinds.every(kind=>[14,15,16,18,20,21,22,23].includes(kind));
 if(withRefuge)return kinds.length===1&&[18,21,22].includes(first);
 if(withGateRemoval&&kinds.length===1)return first===16||first===18||first===22;
 if(kinds.length===1&&!withRepair)return first===20||first===21;
 if(!kinds.length||kinds.length>MAX_RECOVERED_WORKERS)return false;
 for(const kind of kinds)if(![14,15,16,17,18,20,21,22,23,24,25].includes(kind)&&!(kind===12&&withRepair))return false;
 if(kinds.includes(25)&&(kinds.length===1||withRepair||withRefuge||withGateRemoval))return false;
 return true;
}

function copyRecoveredGateRemoval(value,world,members){
 const previous=copyNativeWorldBoundary(value?.previous);
 const binding=copyNativeBarrierAdditionAttestation(value?.binding);
 const {reference}=binding,removal=reference.removal;
 if(Object.keys(value).some(key=>key!=='previous'&&key!=='binding')||!removal||!previous||
    !sameNativeWorldBoundary(world,reference.worldBoundary)||!nativeWorldBoundaryCovers(world,previous)||
    world.ticket===previous.ticket)throw Error('Recovered gate removal differs from the committed world');
 const removedGateId=Number(removal.entityId.slice('structure-'.length));
 const owners=[[16,removal.retainedDeliveries??[]],[22,removal.retainedStrolls??[]],[18,removal.retainedHomes??[]]];
 const active=new Map(members.map(member=>[member.proof.reference.actorId,member]));
 if(!owners.some(([,rows])=>rows.length)||!members.every(({proof})=>nativeWorldBoundaryCovers(previous,proof.reference.worldBoundary)&&
      !nativeRecoveryGates(proof).includes(removedGateId))||owners.some(([kind,rows])=>rows.some(owner=>{
      const member=active.get(owner.actorId);
      return owner.assignmentSequence>reference.sourceControlSequence||member?.kind!==kind||!nativeGateRemovalMatchesRoute(owner,member.proof);
    })))
   throw Error('Recovered gate removal differs from its retained routes');
 return Object.freeze({previous,binding});
}

function copyRecoveredFixedGate(value,world,members){
 const previous=copyNativeWorldBoundary(value?.previous);
 const binding=copyNativeBarrierAdditionAttestation(value?.binding);
 const {reference}=binding;
 const movingGates=new Set(members.flatMap(({proof})=>nativeRecoveryGates(proof).map(id=>'structure-'+id)));
 // Every worker acquisition must predate the static mutation that retained it.
 if(Object.keys(value).some(key=>key!=='previous'&&key!=='binding')||![5,6,7,8,9,10].includes(reference.version)||
    reference.version===5&&!reference.additions.some(owner=>owner.proxies)||!previous||
    !sameNativeWorldBoundary(world,reference.worldBoundary)||!nativeWorldBoundaryCovers(world,previous)||
    world.ticket===previous.ticket||reference.version<7&&
      (members.length!==2||!members.some(({kind})=>kind===14)||!members.some(({kind})=>kind===18))||
    reference.collapse&&(!sameNativeWorldBoundary(previous,reference.collapse.previous)||
      members.some(({kind,proof})=>kind===15&&nativeBarrierRemovalOwners(reference).some(owner=>owner.entityId==='structure-'+proof.reference.request.targetId))||
      members.some(({kind,proof})=>kind!==20&&kind!==21&&
        (nativeRecoveryGates(proof).length>0||kind!==15&&proof.reference.endTime<=reference.collapse.end&&
          !(kind===18&&solidWallRuinHomeEndpoint({previous,binding},world,proof,reference.collapse.end)))))||
    nativeBarrierAdditionOwners(reference).some(owner=>movingGates.has(owner.entityId))||
    !members.every(({proof})=>nativeRecoverySequence(proof)<=reference.sourceControlSequence&&
      nativeWorldBoundaryCovers(previous,proof.reference.worldBoundary)))
   throw Error('Recovered static wall change differs from the committed world or its retained workers');
 return Object.freeze({previous,binding});
}

export function copyNativeIdleCycleRecoveryPhase(value){
 const {version,actorId,bodyId,cycleSequence,phaseDelay}=value??{};
 const worldBoundary=copyNativeWorldBoundary(value?.worldBoundary);
 if(version!==1||![actorId,bodyId,cycleSequence].every(n=>Number.isSafeInteger(n)&&n>0)||!worldBoundary||
    !Number.isFinite(phaseDelay)||phaseDelay<0||phaseDelay>worldBoundary.effectiveTime)
   throw TypeError('Invalid retired Idle cycle phase');
 return Object.freeze({version,actorId,bodyId,cycleSequence,worldBoundary,phaseDelay});
}

export function nativeIdleCycleRecoveryPhaseMatches(phase,proof){
 const ref=proof?.reference;
 return !!phase&&!!ref&&phase.actorId===ref.actorId&&phase.bodyId===ref.bodyId&&phase.cycleSequence===proof.cycleSequence&&
   sameNativeWorldBoundary(phase.worldBoundary,ref.worldBoundary);
}

const nativeRecoveryCovers=nativeWorldBoundaryCovers;
export {nativeRecoveryCovers};

export function recoveredRepairWorkerAction(repair,kind,proof){
 const worker=proof.reference,barrier=repair.barrier.reference;
 if(repair.repairAction){
  const {request}=repair.repairAction.reference;
  const actorId=kind===15?nativeTaskActionActor(worker.request):worker.actorId;
  const bodyId=kind===15?worker.request.bodyId:worker.bodyId;
  // The wall keeps its completed action after the worker acquires a new program.
  return actorId===nativeTaskActionActor(request)&&bodyId===request.bodyId&&
   nativeWorldBoundaryCovers(worker.worldBoundary,barrier.worldBoundary)&&
   worker.worldBoundary.ticket>barrier.worldBoundary.ticket&&nativeRecoverySequence(proof)>barrier.sourceControlSequence?
   repair.repairAction:null;
 }
 const action=kind===15?proof:kind===20?worker.wallRepairSource:kind===21?worker.sourceBody.reference?.wallRepairSource:null;
 if(!action||!wallRepairActionMatchesAcquisition(repair,action))return null;
 if(kind!==15&&(!nativeWorldBoundaryCovers(worker.worldBoundary,barrier.worldBoundary)||
    worker.worldBoundary.ticket<=barrier.worldBoundary.ticket))return null;
 return action;
}

function recoveredRepairFarmStop(repair,proof){
 const {held}=proof;
 const barrier=repair.barrier.reference;
 return held.suspendedAt<=barrier.worldBoundary.effectiveTime&&held.executedThrough===repair.at&&
   proof.revokedSequence<=barrier.sourceControlSequence;
}

export function matchesNativeOrdinaryRefugeContinuation(world,refuge,proof){
 const home=refuge?.reference,worker=proof?.reference;
 if(!home||!worker||!matchesNativeOrdinaryRefuge(home.worldBoundary,refuge)||
    !nativeRecoveryCovers(world,home.worldBoundary)||!nativeRecoveryCovers(world,worker.worldBoundary)||
    home.actorId===worker.actorId||home.bodyId===worker.bodyId)return false;
 const sequence=nativeRecoverySequence(proof);
 return sameNativeWorldBoundary(world,home.worldBoundary)&&sequence<refuge.retiredSequence||
   sameNativeWorldBoundary(world,worker.worldBoundary)&&sequence>refuge.retiredSequence;
}

export function matchesNativeRefugeRecovery(world,{reference:home,retiredSequence},{reference:animal,assignmentSequence}){
 const departure=home.sourceHome,request=departure.reference.sourceRequest;
 if(!request?.raidSpawnSequence||animal.actorId===home.actorId||animal.bodyId===home.bodyId)return false;
 if(sameNativeWorldBoundary(world,animal.worldBoundary)){
   return nativeRecoveryCovers(world,home.worldBoundary)&&world.ticket>home.worldBoundary.ticket&&
     !animal.restore&&assignmentSequence>retiredSequence;
 }
 if(!sameNativeWorldBoundary(world,home.worldBoundary)||!nativeRecoveryCovers(world,animal.worldBoundary)||
    assignmentSequence>=retiredSequence)return false;
 if(animal.kind===26)return animal.purpose!=='retreat';
 // The last operation can retire Home while the independently acquired
 // strike still owns its body and clock.
 return animal.kind===27&&departure.assignmentSequence<assignmentSequence&&
   animal.worldBoundary.ticket>departure.reference.worldBoundary.ticket&&
   nativeRecoveryCovers(animal.worldBoundary,departure.reference.worldBoundary)&&world.effectiveTime<animal.endTime&&
   (animal.restore?animal.restore.requestedAt===request.requestedAt:
     animal.purpose==='center'||!!request.homeFlightSourceSequence&&request.requestSequence<animal.requestSequence&&
       departure.assignmentSequence<animal.routeAssignment);
}

export function sameRecoveredEncounter(a,b){
 if(a?.version===6||b?.version===6){
  try{return JSON.stringify(copyRecoveredRetreatPose(a))===JSON.stringify(copyRecoveredRetreatPose(b));}catch{return false;}
 }
 if(a?.version===5||b?.version===5){
  try{return JSON.stringify(copyRecoveredApproachPose(a))===JSON.stringify(copyRecoveredApproachPose(b));}catch{return false;}
 }
 if(a?.version===4||b?.version===4){
  try{return JSON.stringify(copyPendingRecoveredHome(a))===JSON.stringify(copyPendingRecoveredHome(b));}catch{return false;}
 }
 if(a?.version===3||b?.version===3)return a?.version===3&&b?.version===3&&
  ['workerId','workerBody','animalId','profile','hit','impactAt','raidEnded','endedAt','at','x','z','heading','remaining','phase']
   .every(key=>a[key]===b[key])&&(a.home===undefined?b.home===undefined:sameNativeHomeRequestReference(a.home,b.home))&&
   (a.getUp===null?b.getUp===null:!!a.getUp&&!!b.getUp&&
    ['duration','elapsed','heading','dx','dz','fraction','travelLimit'].every(key=>a.getUp[key]===b.getUp[key]));
 return false;
}

function copyPendingRecoveredHome(value){
 const {version,workerId,workerBody,animalId,profile,hit,impactAt,at,x,z,heading,remaining,getUp}=value??{};
 const home=copyNativeHomeRequestReference(value?.home),gates=value?.openingGates;
 if(version!==4||!Number.isSafeInteger(animalId)||animalId<1||animalId===workerId||!WORKER_RECOVERY[profile]||
    !Number.isFinite(impactAt)||impactAt<0||!Number.isFinite(at)||at<home.requestedAt||home.requestedAt<impactAt||
    home.version!==2||home.flightRecoveryHit!==hit||home.actorId!==workerId||home.bodyId!==workerBody||
    home.recoveryExit!==RECOVERY_EXIT_SECONDS||home.pose.x!==x||home.pose.z!==z||home.pose.yaw!==heading||
    remaining!==0||getUp!==null||value.phase!==undefined&&value.phase!==0||!Array.isArray(gates)||!gates.length||
    gates.length>1024||new Set(gates.map(gate=>gate?.gateId)).size!==gates.length)
  throw Error('Invalid pending recovered flight Home');
 return Object.freeze({version,workerId,workerBody,animalId,profile,hit,impactAt,at,x,z,heading,remaining,getUp,phase:0,home,
   openingGates:copyEncounterGateOpenings(gates)});
}

function copyEncounterGateOpenings(gates){
 return Object.freeze(gates.map(gate=>{
  const {gateId,mechanism,modelId,opening,rootMatrix,openingDirection,openingDegrees}=gate??{};
  if(![gateId,mechanism].every(id=>Number.isSafeInteger(id)&&id>0)||![1,2,3].includes(modelId)||
     !Number.isFinite(opening)||opening<0||opening>1||!Array.isArray(rootMatrix)||rootMatrix.length!==16||
     !rootMatrix.every(Number.isFinite)||openingDirection!==undefined&&openingDirection!==-1||
     openingDegrees!==undefined&&(!Number.isInteger(openingDegrees)||openingDegrees<1||openingDegrees>=90))
   throw Error('Invalid recovered flight Home opening');
  return Object.freeze({gateId,mechanism,modelId,opening,rootMatrix:Object.freeze(rootMatrix.slice()),
   ...(openingDirection===undefined?{}:{openingDirection}),...(openingDegrees===undefined?{}:{openingDegrees})});
 }));
}

function copyMovingEncounterPhase(value,startedAt){
 const {profile,remaining,getUp:recovery,heading,at}=value;
 const fall=LOCOMOTION.sources.find(source=>source.profile===profile)?.fallSeconds;
 const phase=Math.fround(recovery?.elapsed??(fall-remaining));
 const lead=fall+(recovery?.elapsed??-remaining)-(at-startedAt);
 if(!Number.isFinite(remaining)||!(lead>=-1e-8&&lead<=.02+1e-8)||value.phase!==undefined&&value.phase!==phase)
  throw Error('Invalid recovered encounter animation phase');
 if(recovery===null){
  if(!(remaining>0&&remaining<=fall))throw Error('Invalid recovered encounter Fall phase');
  return {getUp:null,phase};
 }
 const {duration,elapsed,heading:yaw,dx,dz,fraction,travelLimit}=recovery??{};
 if(remaining!==0||![duration,elapsed,yaw,dx,dz,fraction].every(Number.isFinite)||yaw!==heading||
    elapsed<0||elapsed>=duration||fraction<0||fraction>1||
    travelLimit!==undefined&&(!Number.isFinite(travelLimit)||travelLimit<0||travelLimit>1)||
    !workerGetUpMatchesProfile({profile,downHeading:heading},recovery))throw Error('Invalid recovered encounter GetUp phase');
 return {getUp:Object.freeze({duration,elapsed,heading:yaw,dx,dz,fraction,...(travelLimit===undefined?{}:{travelLimit})}),phase};
}

function copyRecoveredApproachPose(value){
 const {version,workerId,workerBody,animalId,profile,hit,spawn,impactAt,at,x,z,heading,remaining,workerAssignment}=value??{};
 const {getUp:recovery,openingGates:gates}=value??{};
 const {villageId,x:homeX,z:homeZ,profile:homeProfile}=value?.nextHome??{};
 const ids=[workerId,workerBody,animalId,hit,spawn,villageId,...(workerAssignment===undefined?[]:[workerAssignment])];
 if(version!==5||!ids.every(id=>Number.isSafeInteger(id)&&id>0)||!Number.isInteger(homeProfile)||homeProfile<0||homeProfile>31||
    animalId===workerId||hit<=spawn||![x,z,heading,at,impactAt,homeX,homeZ].every(Number.isFinite)||impactAt<0||at<impactAt||
    recovery!==null&&!gates||
    gates!==undefined&&(!Array.isArray(gates)||gates.length!==1||gates[0]?.opening!==1||gates[0]?.modelId!==1))
  throw Error('Invalid recovered first impact pose');
 const {getUp,phase}=copyMovingEncounterPhase(value,impactAt);
 return Object.freeze({version,workerId,workerBody,animalId,profile,hit,spawn,impactAt,at,x,z,heading,remaining,getUp,phase,
   nextHome:Object.freeze({villageId,x:homeX,z:homeZ,profile:homeProfile}),...(gates?{openingGates:copyEncounterGateOpenings(gates)}:{}),
   ...(workerAssignment===undefined?{}:{workerAssignment})});
}

function copyRecoveredRetreatPose(value){
 const {version,workerId,workerBody,animalId,profile,firstHit,firstAt,hit,impactAt,at,x,z,heading,remaining,restoredAt}=value??{};
 if(version!==6||![workerId,workerBody,animalId,firstHit,hit].every(id=>Number.isSafeInteger(id)&&id>0)||
    animalId===workerId||hit<=firstHit||![firstAt,impactAt,at,x,z,heading].every(Number.isFinite)||
    firstAt<0||impactAt<=firstAt||at<impactAt||restoredAt!==undefined&&
    (!Number.isFinite(restoredAt)||restoredAt<impactAt||restoredAt>at))throw Error('Invalid recovered retreat impact pose');
 const {getUp,phase}=copyMovingEncounterPhase(value,firstAt);
 return Object.freeze({version,workerId,workerBody,animalId,profile,firstHit,firstAt,hit,impactAt,at,x,z,heading,remaining,getUp,phase,
   ...(restoredAt===undefined?{}:{restoredAt})});
}

export function copyRecoveredEncounterPose(value){
 if(value?.version===4)return copyPendingRecoveredHome(value);
 if(value?.version===5)return copyRecoveredApproachPose(value);
 if(value?.version===6)return copyRecoveredRetreatPose(value);
 const {version,workerId,workerBody,animalId,profile,hit,impactAt,raidEnded,endedAt,at,x,z,heading,remaining,getUp}=value??{};
 const duration=LOCOMOTION.sources.find(source=>source.profile===profile)?.fallSeconds;
 if(version!==3||![workerId,workerBody,animalId,hit,raidEnded].every(id=>Number.isSafeInteger(id)&&id>0)||
    animalId===workerId||raidEnded<=hit+1||![impactAt,endedAt,at,x,z,heading,remaining,duration].every(Number.isFinite)||
    impactAt<0||endedAt<impactAt||at<endedAt||remaining<0||remaining>duration)
  throw Error('Invalid stationary encounter source');
 const home=value.home===undefined?null:copyNativeHomeRequestReference(value.home);
 let recovery=null;
 if(home){
  if(remaining!==0||getUp!==null||home.version!==3||home.recoveryHit!==hit||home.bodyId!==workerBody||
     home.actorId!==workerId||home.requestedAt<endedAt||home.requestedAt>at||(home.recoveryExit??RECOVERY_EXIT_SECONDS)!==RECOVERY_EXIT_SECONDS||
     home.pose.x!==x||home.pose.z!==z||home.pose.yaw!==heading)throw Error('Invalid pending wounded Home source');
 }else if(remaining===0){
  const {duration,elapsed,heading:yaw,dx,dz,fraction,travelLimit}=getUp??{};
  if(duration!==WORKER_RECOVERY[profile]?.duration||![duration,elapsed,yaw,dx,dz,fraction].every(Number.isFinite)||
     elapsed<0||elapsed>=duration||yaw!==heading||fraction<0||fraction>1||
     travelLimit!==undefined&&(!Number.isFinite(travelLimit)||travelLimit<0||travelLimit>1))
   throw Error('Invalid stationary GetUp source');
  recovery=Object.freeze({duration,elapsed,heading:yaw,dx,dz,fraction,...(travelLimit===undefined?{}:{travelLimit})});
 }else if(getUp!==null)throw Error('Recovered Fall overlaps GetUp');
 const phase=home?0:Math.fround(recovery?.elapsed??duration-remaining);
 if(value.phase!==undefined&&value.phase!==phase)throw Error('Invalid stationary encounter phase');
 return Object.freeze({version,workerId,workerBody,animalId,profile,hit,impactAt,raidEnded,endedAt,at,x,z,heading,remaining,getUp:recovery,phase,...(home?{home}:{})});
}

export function copyPendingFlightRecovery(value){
 const home=copyNativeHomeRequestReference(value?.home),animal=copyPendingAnimalCrop(value?.animal);

 const at=value.at,world=value.worldBoundary===undefined?null:copyNativeWorldBoundary(value.worldBoundary);
 // The stopped gate is sampled at the loss clock. Its world still belongs to
 // Stop24, when the unchanged Home request was issued.
 const stopped=value.version===3,live=value.version===2||stopped;
 if(live&&(!world||home.requestedAt!==world.effectiveTime||home.homeFlightSourceSequence||
     animal.purpose!=='center'||animal.restore||(stopped?value.openingGates===undefined:
       value.openingGates!==undefined||at!==home.requestedAt)))
   throw Error('Invalid live pending encounter flight');
 const coldRetreat=animal.purpose==='retreat'&&value.worldBoundary===undefined&&!home.homeFlightSourceSequence&&!animal.restore;
 const gates=value.openingGates;
 if(!live&&value.version!==1||Object.keys(value).some(key=>!['version','at','home','animal','worldBoundary','openingGates'].includes(key))||
    !Number.isFinite(at)||at<home.requestedAt||home.version!==2||animal.purpose==='retreat'&&!coldRetreat||
    animal.authorityEpoch!==home.authorityEpoch||animal.nativeSession!==home.nativeSession||
    animal.actorId===home.actorId||animal.bodyId===home.bodyId||(live?animal.requestSequence>=home.requestSequence:animal.requestSequence<=home.requestSequence)||
    animal.restore&&(animal.restore.requestedAt!==at||animal.restore.requestedAt!==home.requestedAt)||
    animal.restoredWorkerImpact||value.animal.previousStrike||value.animal.previousShieldCrop||
    value.worldBoundary!==undefined&&(!world||!live&&!home.homeFlightSourceSequence||animal.restore||
      world.authorityEpoch!==home.authorityEpoch||world.nativeSession!==home.nativeSession||world.effectiveTime>home.requestedAt)||
    gates!==undefined&&(animal.purpose!=='center'||animal.restore||!Array.isArray(gates)||!gates.length||gates.length>1024||
      new Set(gates.map(gate=>gate?.gateId)).size!==gates.length))
   throw Error('Invalid pending flight recovery');
 const openingGates=gates?.map(gate=>{
  const {gateId,mechanism,modelId,opening,rootMatrix,openingDirection,openingDegrees}=gate??{};
  if(![gateId,mechanism].every(id=>Number.isSafeInteger(id)&&id>0)||![1,2,3].includes(modelId)||
     !(stopped?opening>=0&&opening<=1:opening>0&&opening<1)||!Number.isFinite(opening)||
     !Array.isArray(rootMatrix)||rootMatrix.length!==16||!rootMatrix.every(Number.isFinite)||
     openingDirection!==undefined&&openingDirection!==-1||
     openingDegrees!==undefined&&(!Number.isInteger(openingDegrees)||openingDegrees<1||openingDegrees>=90))
    throw Error('Invalid pending flight gate');
  return Object.freeze({gateId,mechanism,modelId,opening,rootMatrix:Object.freeze(rootMatrix.slice()),
    ...(openingDirection===undefined?{}:{openingDirection}),...(openingDegrees===undefined?{}:{openingDegrees})});
 });
 return Object.freeze({version:value.version,at,home,animal,...(world?{worldBoundary:world}:{}),
   ...(openingGates?{openingGates:Object.freeze(openingGates)}:{})});
}

export function samePendingFlightRecovery(a,b){
 try{return JSON.stringify(copyPendingFlightRecovery(a))===JSON.stringify(copyPendingFlightRecovery(b));}catch{return false;}
}

export function matchesRecoveredFlightGateOpenings(samples,flight){
 return matchesRecoveredGateOpenings(samples,flight?.openingGates);
}

export function matchesRecoveredGateOpenings(samples,gates){
 return gates===undefined||Array.isArray(samples)&&samples.length===gates.length&&gates.every((gate,i)=>
   samples[i]?.gateId===gate.gateId&&samples[i].opening===Math.fround(gate.opening));
}

export function recoveredCropWaveEndpoint(proof,at){
 const ref=proof?.reference;
 return ref?.kind===26&&ref.purpose!=='retreat'&&Number.isFinite(at)&&at>=ref.endTime;
}

function copyCropWaveRecovery(value,world,posesOnly=false){
 const {cropWave,members}=value;
 if(cropWave?.completedShield!==undefined){
   const {version,raidId,at,pending,finished,completedShield}=cropWave;
   const cut=workdaySource(completedShield.prepared);
   if(value.version!==2||version!==1||typeof raidId!=='string'||!raidId||!world||at!==cut.end||cut.version!==4||
      !verifiesWorkday(cut,world,completedShield)||!Array.isArray(members)||members.length||
      !Array.isArray(pending)||pending.length||!Array.isArray(finished)||finished.length!==1||
      Object.keys(value).some(key=>!['version','members','cropWave','holdId','consumerToken','publicationSequence','worldBoundary','terrainManifest'].includes(key))||
      Object.keys(cropWave).length!==6||finished[0]?.at!==at||
      JSON.stringify(copyNativeAnimalCropAttestation(finished[0].proof,27))!==JSON.stringify(cut.strike))
     throw Error('Held Shield expiry differs from its completed crop strike');
   return {members:Object.freeze([]),cropWave:Object.freeze({version:1,raidId,at,pending:Object.freeze([]),
     finished:Object.freeze([Object.freeze({proof:cut.strike,at})]),completedShield:Object.freeze({version:1,prepared:cut,
       acquired:world,home:null,shield:Object.freeze({...cut.shield,spell:Object.freeze({...cut.shield.spell,remaining:0})})})})};
 }
 if(cropWave?.strikeSuccessor!==undefined){
   // The finished strike and the pending route attest one stationary body.
   // Keep the strike as provenance instead of registering a second owner.
   const {version,raidId,at,pending,finished}=cropWave;
   const completion=cropWave.strikeSuccessor;
   if(value.version!==2||version!==1||typeof raidId!=='string'||!raidId||!Number.isFinite(at)||!world||
      !Array.isArray(members)||members.length||!Array.isArray(pending)||pending.length!==1||
      !Array.isArray(finished)||finished.length||Object.keys(cropWave).length!==6||
      ['ruin','pendingRuin','ruinMotors','encounter','refuge','refugeGates','idleCyclePhases','pendingFlight','guardianFall',
       'pendingWorkers','retainedGateRemoval','retainedFixedGate','pendingGateRuin','pendingGateApproach','gateMotion',
       'pendingGateMotion','repairedWall','nightHomeAt'].some(key=>value[key]!==undefined)||
      Object.keys(completion??{}).length!==2)
     throw Error('Invalid held strike successor');
   const input=pending[0],request=copyPendingAnimalCrop(input),previous=input.previousStrike;
   const proof=copyNativeAnimalCropAttestation(completion.proof,27),ref=proof.reference;
   const barrier=ref.purpose==='gate'||ref.purpose==='wall';
   const destination=barrier?nativeBarrierRetarget(ref,request):
     ref.purpose==='center'&&ref.targetId===ref.centerId&&['center','retreat'].includes(request.purpose);
   if(!sameNativeWorldBoundary(world,ref.worldBoundary)||!destination||
      proof.assignmentSequence!==ref.sourceControlSequence+1||
      request.restore||input.previousShieldCrop||request.restoredWorkerImpact||
      request.authorityEpoch!==world.authorityEpoch||request.nativeSession!==world.nativeSession||
      request.requestSequence<=proof.assignmentSequence||previous?.attackId!==proof.attackId||previous.ticket!==world.ticket||
      !['actorId','bodyId','x','z','yaw','phase','radius'].every(key=>request[key]===ref[key])||
      request.purpose==='center'&&!['targetId','centerId','targetX','targetZ','centerX','centerZ'].every(key=>request[key]===ref[key])||
      !Number.isFinite(completion.at)||(barrier?completion.at<ref.worldBoundary.effectiveTime:completion.at<ref.endTime)||
      completion.at>=at||ref.endTime>at)
     throw Error('Held strike successor differs from its finished strike');
   const successor=Object.freeze({...request,previousStrike:Object.freeze({attackId:proof.attackId,ticket:world.ticket})});
   return {members:Object.freeze([]),cropWave:Object.freeze({version:1,raidId,at,
     pending:Object.freeze([successor]),finished:Object.freeze([]),
     strikeSuccessor:Object.freeze({proof,at:completion.at})})};
 }
 const {at,raidId,pending,finished,waiting,unacquired,stationary,waitingBirthAt,pendingBirthAt,raidSpawnSequence,intermission}=cropWave??{};
 const departingBirthWaiters=pendingBirthAt!==undefined&&Array.isArray(pending)&&
   pending.length>0&&pending.every(ref=>ref?.purpose==='retreat');
 if(value.version!==2||cropWave?.version!==1||typeof raidId!=='string'||!raidId||
    !Number.isFinite(at)||at<0||!Array.isArray(members)||
    raidSpawnSequence!==undefined&&(!Number.isSafeInteger(raidSpawnSequence)||raidSpawnSequence<=0||waiting!==undefined)||
    !Array.isArray(pending)||!Array.isArray(finished)||members.length+pending.length+finished.length>64||
    stationary!==undefined&&(stationary!==true||unacquired!==undefined||!world||members.length!==0)||
    pendingBirthAt!==undefined&&(unacquired!==true||!world||!Number.isFinite(pendingBirthAt)||pendingBirthAt<0||
      !departingBirthWaiters&&pendingBirthAt<world.effectiveTime||world.effectiveTime>at||pendingBirthAt>at||!raidSpawnSequence&&!waiting)||
    (waitingBirthAt!==undefined?
      !Number.isFinite(waitingBirthAt)||waitingBirthAt<0||waitingBirthAt>at||
        !waiting||members.length||pending.length||finished.length||unacquired!==undefined||stationary!==undefined||
        intermission!==undefined||world!==null&&(!world||world.effectiveTime>at):
    intermission!==undefined?
      !intermission||typeof intermission!=='object'||Object.keys(intermission).length!==2||
        !Number.isSafeInteger(intermission.nextWaveIndex)||intermission.nextWaveIndex<1||
        typeof intermission.lastActorId!=='string'||!/^animal-[1-9]\d*$/.test(intermission.lastActorId)||
        !Number.isSafeInteger(Number(intermission.lastActorId.slice(7)))||
        members.length||pending.length||finished.length||waiting!==undefined||raidSpawnSequence!==undefined||
        unacquired!==undefined||stationary!==undefined||world!==null&&(!world||world.effectiveTime>at):
      unacquired===true?pendingBirthAt===undefined&&world!==null||members.length||!pending.length||finished.length:
        unacquired!==undefined||!world||at<world.effectiveTime||!members.length&&!(posesOnly&&(waiting||pending.length))&&
          stationary!==true&&(waiting!==undefined||pending.length+finished.length===0||pending.some(ref=>ref?.purpose!=='retreat')||
           finished.some(row=>row?.proof?.reference?.purpose!=='center')))||
    ['ruin','pendingRuin','ruinMotors','encounter','refuge','idleCyclePhases','pendingFlight','guardianFall'].some(key=>value[key]!==undefined))
   throw Error('Invalid held crop wave');
 const actors=new Set(),bodies=new Set(),targets=new Set(),sequences=new Set(),attacks=new Set();
 const claimed=[];
 function claim(ref,sequence,attack,{finished=false}={}){
   const cropTarget=!ref.purpose&&!finished;
   if(actors.has(ref.actorId)||bodies.has(ref.bodyId)||cropTarget&&targets.has(ref.targetId)||
      sequences.has(sequence)||attack!==undefined&&attacks.has(attack))throw Error('Duplicate held crop wave owner');
   claimed.push(ref);
   actors.add(ref.actorId);bodies.add(ref.bodyId);sequences.add(sequence);
   if(cropTarget)targets.add(ref.targetId);
   if(attack!==undefined)attacks.add(attack);
 }
 const acquired=members.map(({kind,proof})=>{
   if(kind!==26&&kind!==27)throw Error('Held crop wave requires animal programs');
   const binding=nativeWorkerRouteRecoveryProfile(kind).copyAttestation(proof),ref=binding.reference;
   if(!nativeRecoveryCovers(world,ref.worldBoundary)||
      (kind===27||ref.purpose==='retreat')&&at>=ref.endTime)
     throw Error('Held crop wave program differs from the committed world');
   claim(ref,binding.assignmentSequence,binding.attackId);
   return Object.freeze({kind,proof:binding});
 });
 const session=unacquired&&!world?copyPendingAnimalCrop(pending[0]):world;
 const requests=pending.map(input=>{
   const ref=copyPendingAnimalCrop(input),previous=input.previousStrike;
   if(ref.authorityEpoch!==session.authorityEpoch||ref.nativeSession!==session.nativeSession||
      ref.restoredWorkerImpact||input.previousShieldCrop||ref.restore?.requestedAt>at||
      unacquired&&(ref.restore||previous!==undefined||ref.purpose==='retreat'&&!departingBirthWaiters)||
      pendingBirthAt!==undefined&&ref.phase!==0||
      (previous!==undefined&&(ref.restore||!Number.isSafeInteger(previous?.attackId)||previous.attackId<=0||
        !Number.isSafeInteger(previous.ticket)||previous.ticket<=0||previous.ticket>world.ticket)))
     throw Error('Held crop wave request differs from the committed world');
   claim(ref,ref.requestSequence,ref.restore?.attackId??previous?.attackId);
   return previous?Object.freeze({...ref,previousStrike:Object.freeze({attackId:previous.attackId,ticket:previous.ticket})}):ref;
 });
 const completed=finished.map(({proof,at:finishedAt})=>{
   const binding=copyStrikeAttestation(proof),ref=binding.reference;
   if(!nativeRecoveryCovers(world,ref.worldBoundary)||!Number.isFinite(finishedAt)||
      finishedAt<ref.endTime||finishedAt>at)throw Error('Invalid held crop wave retirement');
   claim(ref,binding.assignmentSequence,binding.attackId,{finished:true});
   return Object.freeze({proof:binding,at:finishedAt});
 });
 if(!waiting&&!consistentWaveCenters(claimed))throw Error('Held wave has another center at the same site or a conflicting identity');
 const standing=waiting===undefined?undefined:copyAnimalWaveWaiting(waiting,claimed,at,{recovery:true});
 if(stationary&&!standing?.bodies.some(row=>row.loss)&&!stationaryDepartures({waiting:standing,pending:requests,finished:completed}))throw Error('Stationary crop wave requires a confirmed crop loss or only pending departures');
 if(waitingBirthAt!==undefined&&standing.bodies.some(row=>row.loss||row.at<waitingBirthAt))
   throw Error('Waiting crop wave requires its original birth poses');
 if(pendingBirthAt!==undefined&&standing?.bodies.some(row=>row.loss||row.at<pendingBirthAt))
   throw Error('Pending crop wave requires its original waiting poses');
 return {members:Object.freeze(acquired),cropWave:Object.freeze({version:1,raidId,at,pending:Object.freeze(requests),
   finished:Object.freeze(completed),...(standing?{waiting:standing}:{}),...(raidSpawnSequence?{raidSpawnSequence}:{}),
   ...(unacquired?{unacquired:true}:{}),...(stationary?{stationary:true}:{}),
   ...(waitingBirthAt!==undefined?{waitingBirthAt}:{}),
   ...(pendingBirthAt!==undefined?{pendingBirthAt}:{}),
   ...(intermission?{intermission:Object.freeze({nextWaveIndex:intermission.nextWaveIndex,lastActorId:intermission.lastActorId})}:{})})};
}

export function stationaryDepartures(wave){
 return !wave.waiting&&!wave.finished.length&&wave.pending.length>0&&
   wave.pending.every(req=>req.purpose==='retreat'&&!req.restore);
}

export function requiresStationaryCropWaveProof(wave){
 // A wave can contain both acquired clocks and unbound bodies. Neither
 // group proves the other group's poses at the replacement cut.
 return !!(wave?.pending?.length||wave?.waiting||wave?.unacquired||wave?.stationary||wave?.intermission||wave?.strikeSuccessor||wave?.completedShield||wave?.waitingBirthAt!==undefined);
}

export function matchesStationaryCropWaveRecovery(a,b,world){
 if(!requiresStationaryCropWaveProof(b))return a===undefined;
 try{
   // Group admission has checked uniqueness across all owners. This
   // projection accompanies the clocks, which are checked independently.
   const copy=cropWave=>copyCropWaveRecovery({version:2,members:[],cropWave},world,true).cropWave;
   return JSON.stringify(copy(a))===JSON.stringify(copy(b));
 }catch{return false;}
}

export function recoveredCropWaveFinishedBodies(wave,gate){
 const rows=gate?.finishedStrike?[gate.finishedStrike]:wave?.finished;
 if(!rows?.length)return undefined;
 return rows.map(({proof:{reference,attackId},at})=>{
   const {actorId,bodyId,x,z,yaw,phase}=reference;
   return {actorId,bodyId,x,z,yaw,phase,attackId,at};
 });
}

export function matchesRecoveredCropWaveFinishedBodies(rows,expected){
 if(!expected)return rows===undefined;
 return Array.isArray(rows)&&rows.length===expected.length&&expected.every((row,i)=>
   Object.keys(row).every(key=>rows[i]?.[key]===row[key]));
}

export function copyPendingGateApproachRecovery(value,world,homeProof){
 const {version,at,pending:request,finishedStrike}=value??{};
 const boundary=copyNativeWorldBoundary(world),home=copyNativeHomeRouteAttestation(homeProof);
 const pending=copyPendingAnimalCrop(request),strike=copyNativeAnimalCropAttestation(finishedStrike?.proof,27);
 const source=strike.reference,route=home.reference,prior=request.previousStrike;
 if(version!==1||Object.keys(value).length!==4||Object.keys(finishedStrike).length!==2||
    !boundary||!Number.isFinite(at)||at<boundary.effectiveTime||at>=route.endTime||
    !nativeRecoveryCovers(boundary,route.worldBoundary)||!route.sourceRequest?.raidSpawnSequence||
    !home.gateIds.length||home.gateIds.includes(source.targetId)||
    !sameNativeWorldBoundary(source.worldBoundary,boundary)||source.purpose!=='gate'||
    !Number.isFinite(finishedStrike.at)||finishedStrike.at<source.endTime||finishedStrike.at>at||
    pending.purpose!=='center'||pending.targetId!==source.centerId||pending.centerId!==source.centerId||
    pending.targetX!==source.centerX||pending.targetZ!==source.centerZ||
    pending.centerX!==source.centerX||pending.centerZ!==source.centerZ||
    pending.authorityEpoch!==boundary.authorityEpoch||pending.nativeSession!==boundary.nativeSession||
    pending.actorId!==source.actorId||pending.actorId===route.actorId||
    pending.bodyId!==source.bodyId||pending.bodyId===route.bodyId||
    pending.requestSequence<=strike.assignmentSequence||pending.requestSequence<=home.assignmentSequence||
    pending.restore||pending.restoredWorkerImpact||request.previousShieldCrop!==undefined||
    prior?.attackId!==strike.attackId||prior.ticket!==boundary.ticket||Object.keys(prior).length!==2||
    !['x','z','yaw','phase','radius'].every(key=>pending[key]===source[key]))
   throw Error('Pending gate approach differs from its held Home or finished strike');
 return Object.freeze({version:1,at,
   pending:Object.freeze({...pending,previousStrike:Object.freeze({attackId:prior.attackId,ticket:prior.ticket})}),
   finishedStrike:Object.freeze({proof:strike,at:finishedStrike.at})});
}

export function recoveredGateRemovalReference(source,members=source?.members){
 const stop=members?.find(({kind,proof})=>(kind===24||kind===25)&&proof.removal)?.proof;
 return source?.retainedGateRemoval?.binding.reference??stop?.removal?.reference;
}

function taskStopsShareGateRemoval(taskStops){
 const [first]=taskStops,cut=first.settledGateCut;
 const removal=JSON.stringify(first.removal),gateCut=JSON.stringify(cut);
 if(taskStops.some(row=>JSON.stringify(row.removal)!==removal||JSON.stringify(row.settledGateCut)!==gateCut))return false;
 if(cut){
   // Each copy already proved the stationary opening. The newest acquired
   // stop must be present in the group that certifies the common world.
   const tickets=new Set(taskStops.map(row=>row.proof.reference.worldBoundary.ticket));
   const {mechanism}=first.settledGates.find(gate=>gate.gateId===cut.gateId);
   return taskStops.length>1&&tickets.size===taskStops.length&&tickets.has(cut.worldBoundary.ticket)&&
     taskStops.every(row=>row.settledGates.some(gate=>gate.gateId===cut.gateId&&gate.mechanism===mechanism));
 }
 const {routes,gates}=first.proof.reference,actors=new Set(taskStops.map(row=>row.reference.actorId));
 const stop=JSON.stringify(first.proof);
 return routes.length===taskStops.length&&actors.size===routes.length&&routes.every(owner=>actors.has(owner.nativeRoute.actorId))&&
   taskStops.every(row=>JSON.stringify(row.proof)===stop)&&gates.every(gate=>taskStops.some(row=>row.task.gateIds.includes(gate.gateId)));
}

// An unattended closing motor may retain one stationary civil cycle.
function copyClosingGateIdle(value,world,retainedIdleCycle,awaitingIdleCyclePhase){
 const [member]=value.members;
 if(value.members.length!==1||member?.kind!==21)throw Error('Closing motor requires its stationary Idle cycle');
 const proof=copyNativeIdleCycleAttestation(member.proof),ref=proof.reference;
 if(!nativeRecoveryCovers(world,ref.worldBoundary)||!sameNativeIdleCycleAttestation(proof,retainedIdleCycle))
   throw Error('Closing motor differs from its stationary Idle cycle');
 const phases=value.idleCyclePhases??[];
 const inherited=ref.sourceCycleSequence!==0;
 if(!Array.isArray(phases)||phases.length!==(inherited&&!awaitingIdleCyclePhase?1:0)&&
    !(inherited&&awaitingIdleCyclePhase&&phases.length===1))throw Error('Closing motor lost the retired Idle cycle phase');
 const idleCyclePhase=phases.length?copyNativeIdleCycleRecoveryPhase(phases[0]):null;
 if(idleCyclePhase&&!nativeIdleCycleRecoveryPhaseMatches(idleCyclePhase,proof))
   throw Error('Closing motor differs from the retired Idle cycle phase');
 return {members:[{kind:21,proof,...(idleCyclePhase?{idleCyclePhase}:{})}],ordinaryWorkers:true,
   ...(idleCyclePhase?{idleCyclePhases:[idleCyclePhase]}:{})};
}

// The current world can include an exact later mutation that retained the
// moving actor's acquisition. Each surviving clock keeps its origin.
export function copyNativeRecoveryGroup(value,world,{awaitingIdleCyclePhase=false}={}){
 if(value.retainedShieldStrike!==undefined){
   if(value.version!==2||!Array.isArray(value.members)||value.members.length!==1||value.members[0]?.kind!==27||
      Object.keys(value).some(key=>!['version','members','retainedShieldStrike','holdId','consumerToken','publicationSequence','worldBoundary','terrainManifest'].includes(key)))
     throw Error('Shield expiry recovery requires its sole strike');
   const proof=copyStrikeAttestation(value.members[0].proof);
   return {members:[{kind:27,proof}],retainedShieldStrike:copyRetainedShieldStrike(value.retainedShieldStrike,world,proof)};
 }
 if(value.pendingGateApproach!==undefined){
   if(value.version!==2||['refuge','refugeGates','nightHomeAt','repairedWall','gateMotion','pendingGateMotion',
      'pendingWorkers','pendingFlight','ruin','pendingRuin','ruinMotors','pendingGateRuin','encounter','guardianFall','cropWave',
      'retainedGateRemoval','retainedFixedGate','idleCyclePhases'].some(key=>value[key]!==undefined)||
      !Array.isArray(value.members)||value.members.length!==1||value.members[0]?.kind!==18)
     throw Error('Pending gate approach requires its sole Home');
   const proof=copyNativeHomeRouteAttestation(value.members[0].proof);
   return {members:[{kind:18,proof}],pendingGateApproach:copyPendingGateApproachRecovery(value.pendingGateApproach,world,proof)};
 }
 if(value.pendingGateRuin!==undefined){
   if(value.version!==2||['refuge','refugeGates','nightHomeAt','repairedWall','gateMotion','pendingGateMotion',
      'pendingWorkers','pendingFlight','ruin','pendingRuin','ruinMotors','encounter','guardianFall','cropWave',
      'retainedGateRemoval','retainedFixedGate','idleCyclePhases'].some(key=>value[key]!==undefined)||
      !Array.isArray(value.members))
     throw Error('Pending gate ruin requires its exact cohort');
   const gate=copyNativeBarrierAdditionReference(value.pendingGateRuin);
   if(gate.version===13){
     if(value.members.length||gate.worldBoundary.effectiveTime!==gate.collapse.at||
        !sameNativeWorldBoundary(gate.collapse.previous,world))
       throw Error('Pending stationary gate ruin differs from its held world');
     return {members:[],pendingGateRuin:gate};
   }
   if(value.members.length!==1||value.members[0]?.kind!==26)throw Error('Pending gate ruin requires its sole approach');
   const proof=copyCropAttestation(value.members[0].proof);
   if(gate.version!==12||gate.worldBoundary.effectiveTime!==gate.collapse.at||
      !sameNativeWorldBoundary(gate.collapse.previous,world)||proof.assignmentSequence!==gate.approach.assignmentSequence||
      !sameNativeAnimalCropReference(proof.reference,gate.approach.reference)||
      !sameNativeAnimalCropReference(proof.preparedReference,gate.approach.preparedReference))
     throw Error('Pending gate ruin differs from its held approach');
   return {members:[{kind:26,proof}],pendingGateRuin:gate};
 }
 if(value.retainedGateRemoval!==undefined&&(value.version!==2||
    ['refuge','refugeGates','nightHomeAt','repairedWall','gateMotion','pendingGateMotion','pendingWorkers','pendingFlight',
      'ruin','pendingRuin','ruinMotors','encounter','guardianFall','cropWave'].some(key=>value[key]!==undefined)))
   throw Error('Recovered gate removal requires its civil cohort');
 if(value.retainedFixedGate!==undefined&&(value.version!==2||
    ['refugeGates','nightHomeAt','repairedWall','gateMotion','pendingGateMotion','pendingFlight',
      'ruin','pendingRuin','ruinMotors','encounter','guardianFall','cropWave','retainedGateRemoval'].some(key=>value[key]!==undefined)))
   throw Error('Recovered fixed gate requires its civil cohort');
 if(value.retainedFixedGate?.binding?.reference?.version===13){
   const gate=value.retainedFixedGate;
   if(value.refuge!==undefined||value.pendingWorkers!==undefined||value.idleCyclePhases!==undefined||
      !Array.isArray(value.members)||value.members.length||Object.keys(gate).some(key=>key!=='previous'&&key!=='binding'))
     throw Error('Recovered stationary gate requires its exact cohort');
   const binding=copyNativeBarrierAdditionAttestation(gate.binding),previous=copyNativeWorldBoundary(gate.previous);
   if(!sameNativeWorldBoundary(previous,binding.reference.collapse.previous)||
      !sameNativeWorldBoundary(world,binding.reference.worldBoundary)||world.effectiveTime!==binding.reference.collapse.end)
     throw Error('Recovered stationary gate differs from its committed world');
   return {members:[],retainedFixedGate:Object.freeze({previous,binding})};
 }
 if(barrierRuinAnimalMotion(value.retainedFixedGate?.binding?.reference)){
   const gate=value.retainedFixedGate;
   if(Object.keys(gate).some(key=>key!=='previous'&&key!=='binding'))throw Error('Invalid recovered gate ruin');
   const retainedFixedGate=Object.freeze({previous:copyNativeWorldBoundary(gate.previous),
     binding:copyNativeBarrierAdditionAttestation(gate.binding)});
   const home=retainedFixedGate.binding.reference.home;
   const kind=barrierRuinAnimalMotion(retainedFixedGate.binding.reference).reference.kind;
   if(value.refuge!==undefined||value.pendingWorkers!==undefined||value.idleCyclePhases!==undefined||
      !Array.isArray(value.members)||value.members.length!==(home?2:1)||value.members.at(-1)?.kind!==kind||
      home&&(value.members[0].kind!==18||!sameNativeHomeRouteAttestation(home,copyNativeHomeRouteAttestation(value.members[0].proof))))
     throw Error('Recovered gate ruin requires its exact route owners');
   const proof=nativeWorkerRouteRecoveryProfile(kind).copyAttestation(value.members.at(-1).proof);
   if(!matchesNativeGateRuinRoute(retainedFixedGate,world,proof))
     throw Error('Recovered animal route differs from the committed gate ruin');
   return {members:[...(home?[{kind:18,proof:home}]:[]),{kind,proof}],retainedFixedGate};
 }
 if(value.retainedFixedGate!==undefined&&value.refuge!==undefined){
   if(!Array.isArray(value.members)||value.members.length||value.pendingWorkers!==undefined||value.idleCyclePhases!==undefined)
     throw Error('Recovered solid wall refuge requires an empty cohort');
   const refuge=copyNativeHomeArrivalAttestation(value.refuge),retainedFixedGate=copyRecoveredFixedGate(value.retainedFixedGate,world,[]);
   if(!matchesNativeRuinedWallRefuge(world,refuge,retainedFixedGate))throw Error('Recovered refuge differs from the solid wall ruin');
   return {members:[],refuge,retainedFixedGate};
 }
 if(value.refugeGates!==undefined){
   if(value.version!==2||!Array.isArray(value.members)||value.members.length||
      Object.keys(value).some(key=>!['version','holdId','consumerToken','members','refuge','refugeGates','publicationSequence','worldBoundary','terrainManifest'].includes(key)))
     throw Error('Gated refuge recovery needs its stationary world');
   const refuge=copyNativeHomeArrivalAttestation(value.refuge);
   return {members:[],refuge,refugeGates:copyGatedRefugeOpenings(value.refugeGates,world,refuge)};
 }
 if(value.nightHomeAt!==undefined){
   const {kind,nightHomeAt}=value;
   if(kind!==18||Object.keys(value).some(key=>!['kind','proof','holdId','consumerToken','nightHomeAt'].includes(key)))
     throw Error('Night Home recovery requires one acquired route');
   const proof=copyNativeHomeRouteAttestation(value.proof);
   if(!nativeNightHomeEndpoint(world,proof,nightHomeAt))throw Error('Night Home recovery differs from the native endpoint');
   return {members:[{kind,proof}],nightHomeAt};
 }
 if(value.pendingGateMotion!==undefined){
   if(value.version!==2||!Array.isArray(value.members)||
      Object.keys(value).some(key=>!['version','holdId','consumerToken','members','pendingGateMotion','publicationSequence','worldBoundary','terrainManifest','idleCyclePhases'].includes(key)))
     throw Error('Pending closing gates require their own stationary world');
   const pendingGateMotion=copyPendingGateMotion(value.pendingGateMotion,world);
   const group=value.members.length?copyClosingGateIdle(value,world,pendingGateMotion.proposal.retainedIdleCycle,
     awaitingIdleCyclePhase):{members:[]};
   if(!value.members.length&&(value.idleCyclePhases!==undefined||pendingGateMotion.proposal.retainedIdleCycle))
     throw Error('Pending closing gate lost its retained Idle cycle');
   return {...group,pendingGateMotion};
 }
 if(value.repairedWall!==undefined&&['pendingWorkers','gateMotion','cropWave','guardianFall','pendingFlight','ruin','pendingRuin','encounter','refuge']
   .some(key=>value[key]!==undefined))throw Error('Acquired Repair recovery requires its civil cohort');
 if(value.pendingWorkers!==undefined){
   if(value.version!==2||!Array.isArray(value.members)||
      Object.keys(value).some(key=>!['version','holdId','consumerToken','members','pendingWorkers','publicationSequence','worldBoundary','terrainManifest',
        ...(value.pendingWorkers?.version===5?['idleCyclePhases','retainedFixedGate']:[])].includes(key)))
     throw Error('Invalid pending worker group');
   const pendingWorkers=copyPendingWorkerRecovery(value.pendingWorkers);
   if(pendingWorkers.version===6){
     if(value.members.length||!sameNativeWorldBoundary(world,pendingWorkers.worldBoundary))
       throw Error('Pending Home differs from the committed Shield expiry');
     return {members:[],pendingWorkers};
   }
   if(pendingWorkers.version===5){
     const [member]=value.members;
     if(value.members.length!==1||member?.kind!==21)throw Error('Pending Task requires its acquired Idle cycle');
     const proof=copyNativeIdleCycleAttestation(member.proof),ref=proof.reference,start=ref.worldBoundary.effectiveTime;
     const {request,bodyId,pose}=pendingWorkers.task,q=nativeIdleCycleBodyState(ref.sourceBody);
     const retained=value.retainedFixedGate===undefined?null:copyRecoveredFixedGate(value.retainedFixedGate,world,[{kind:21,proof}]);
     const collapse=retained?.binding.reference.collapse;
     if((retained?!collapse||request.requestedAt>collapse.at||request.requestSequence>retained.binding.reference.sourceControlSequence||
        nativeBarrierRemovalOwners(retained.binding.reference).some(owner=>owner.entityId==='structure-'+request.targetId)||pendingWorkers.at<collapse.end:
        !sameNativeWorldBoundary(world,ref.worldBoundary))||
        request.requestHandle.authorityEpoch!==world.authorityEpoch||
        request.requestHandle.session!==world.nativeSession||request.actorId!==ref.actorId||bodyId!==ref.bodyId||
        request.requestSequence<=proof.cycleSequence||request.requestedAt<start||request.requestedAt>=start+ref.duration||
        Object.keys(pose).some(key=>pose[key]!==q.pose[key]))throw Error('Pending Task differs from the frozen Idle cut');
     const phases=value.idleCyclePhases??[],inherited=ref.sourceCycleSequence!==0;
     if(!Array.isArray(phases)||phases.length>Number(inherited)||inherited&&!awaitingIdleCyclePhase&&phases.length!==1)
       throw Error('Pending Task lost the retired Idle cycle phase');
     const idleCyclePhase=phases.length?copyNativeIdleCycleRecoveryPhase(phases[0]):null;
     if(idleCyclePhase&&!nativeIdleCycleRecoveryPhaseMatches(idleCyclePhase,proof))throw Error('Pending Task differs from the retired Idle cycle phase');
     return {members:[{kind:21,proof,...(idleCyclePhase?{idleCyclePhase}:{})}],ordinaryWorkers:true,pendingWorkers,
       ...(retained?{retainedFixedGate:retained}:{}),
       ...(idleCyclePhase?{idleCyclePhases:[idleCyclePhase]}:{})};
   }
   if(pendingWorkers.version===7){
     if(value.members.length||!sameNativeWorldBoundary(world,shelteredWorkerWorld(pendingWorkers)))
       throw Error('Cold refuge differs from the held wall boundary');
     return {members:[],pendingWorkers};
   }
   if(pendingWorkers.version===1||pendingWorkers.version===4){
     if(world!==null||value.members.length)throw Error('Pending workers require an unacquired world');
     return {members:[],pendingWorkers};
   }
   const [member]=value.members;
   if(value.members.length!==1||!(pendingWorkers.home?[14]:[14,16]).includes(member?.kind))
     throw Error('Pending worker requires its acquired peer route');
   const {kind}=member,proof=nativeWorkerRouteRecoveryProfile(kind).copyAttestation(member.proof),ref=proof.reference;
   const {home,idle,at,gates}=pendingWorkers,peer=home??idle;
   if(!world||!sameNativeWorldBoundary(world,ref.worldBoundary)||peer.authorityEpoch!==world.authorityEpoch||
      peer.nativeSession!==world.nativeSession||at<world.effectiveTime||at>=ref.endTime||kind===16&&!ref.sourceRestore||
      home&&(world.effectiveTime!==at||ref.restoredOriginYaw===undefined)||
      ref.actorId===peer.actorId||ref.bodyId===peer.bodyId||!proof.gateIds.length||
      !proof.gateIds.every(id=>gates.some(gate=>gate.gateId===id)))throw Error('Pending worker differs from the acquired peer cut');
   return {members:[{kind,proof}],pendingWorkers};
 }
 if(value.gateMotion!==undefined){
   if(value.members?.[0]?.kind===21){
     if(value.version!==2||!Array.isArray(value.members)||value.gateMotion.pendingApproach!==undefined||
        Object.keys(value).some(key=>!['version','holdId','consumerToken','members','gateMotion','publicationSequence','worldBoundary','terrainManifest','idleCyclePhases'].includes(key)))
       throw Error('Invalid stationary closing motor group');
     const gateMotion=copyNativeRecoveredGateMotion(value.gateMotion,world,null);
     return {...copyClosingGateIdle(value,gateMotion.previousWorldBoundary,gateMotion.retainedIdleCycle,
       awaitingIdleCyclePhase),gateMotion};
   }
   if(value.gateMotion.retainedIdleCycle!==undefined)throw Error('Closing motor lost its retained Idle cycle');
   if(value.version!==2||!Array.isArray(value.members)||value.members.length>1||value.members.length===1&&value.members[0]?.kind!==26||
      ['ruin','pendingRuin','ruinMotors','encounter','refuge','idleCyclePhases','pendingFlight','guardianFall','cropWave'].some(key=>value[key]!==undefined))
     throw Error('Closing motor recovery requires its own acquired approach');
   const proof=value.members.length?copyCropAttestation(value.members[0].proof):null;
   return {members:proof?[{kind:26,proof}]:[],gateMotion:copyNativeRecoveredGateMotion(value.gateMotion,world,proof)};
 }
 if(value.cropWave!==undefined){
   // A cancelled preparation may share the birth instant with the
   // committed world. Equal timestamps do not transfer its ticket.
   if(value.worldBoundary!==undefined&&!sameNativeWorldBoundary(value.worldBoundary,world))
     throw Error('Invalid held crop wave world boundary');
   return copyCropWaveRecovery(value,world);
 }
 if(value.guardianFall!==undefined){
   if(value.version!==2||!Array.isArray(value.members)||value.members.length||
      ['ruin','pendingRuin','ruinMotors','encounter','refuge','idleCyclePhases','pendingFlight'].some(key=>value[key]!==undefined))
     throw Error('Guardian fall recovery cannot include another owner');
   return {members:[],guardianFall:copyRecoveredGuardianFall(value.guardianFall,world)};
 }
 if(value.pendingFlight!==undefined){
   const pendingFlight=copyPendingFlightRecovery(value.pendingFlight);
   if(value.version!==2||!sameNativeWorldBoundary(world,pendingFlight.worldBoundary??null)||!Array.isArray(value.members)||value.members.length||
      ['ruin','pendingRuin','ruinMotors','encounter','refuge','idleCyclePhases'].some(key=>value[key]!==undefined))
     throw Error('Pending flight recovery requires an unacquired world');
   return {members:[],pendingFlight};
 }
 if(value.ruinMotors!==undefined&&value.ruin===undefined&&value.pendingRuin===undefined)throw Error('Recovered motors require their center ruin');
 if(value.pendingRuin!==undefined&&(value.ruin!==undefined||value.encounter!==undefined||value.refuge!==undefined))
   throw Error('Pending center ruin recovery needs its own cut');
 const ordinaryWorkers=value.version===2&&Array.isArray(value.members)&&value.ruin===undefined&&
   value.pendingRuin===undefined&&value.encounter===undefined&&nativeOrdinaryRecoveryKinds(value.members.map(member=>member?.kind),
     value.refuge!==undefined,value.repairedWall!==undefined,value.retainedGateRemoval!==undefined,value.retainedFixedGate);
 if(value.retainedGateRemoval!==undefined&&!ordinaryWorkers)throw Error('Recovered gate removal requires its retained workers');
 if(value.retainedFixedGate!==undefined&&!ordinaryWorkers)throw Error('Recovered fixed gate requires its retained workers');
 if(value.idleCyclePhases!==undefined&&!ordinaryWorkers)throw Error('Idle cycle phases require their recovered cycles');
 if(value.version===undefined&&value.members===undefined&&value.refuge===undefined&&value.ruin===undefined&&value.pendingRuin===undefined&&value.encounter===undefined){
   if(value.repairedWall!==undefined)throw Error('Acquired Repair recovery requires its held membership');
   if(value.kind===20)throw Error('Initial Idle recovery requires its held membership');
   return {members:[{kind:value.kind,proof:nativeWorkerRouteRecoveryProfile(value.kind).copyAttestation(value.proof)}]};
 }
 if(value.version!==2||!Array.isArray(value.members))throw Error('Invalid recovery membership');
 if(value.encounter!==undefined){
   if(value.encounter?.version===3){
     const encounter=copyRecoveredEncounterPose(value.encounter);
     if(value.refuge!==undefined||value.ruin!==undefined||value.members.length||
        !world||world.effectiveTime>encounter.at||encounter.home&&(encounter.home.authorityEpoch!==world.authorityEpoch||
          encounter.home.nativeSession!==world.nativeSession))throw Error('Stationary encounter recovery cannot supply a moving route');
     return {members:[],encounter};
   }
   if(value.refuge!==undefined||value.ruin!==undefined||value.members.length!==1||value.members[0]?.kind!==26)
     throw Error('Encounter recovery requires its route and Fall');
   const proof=copyCropAttestation(value.members[0].proof),ref=proof.reference;
   if(value.encounter.version===5){
     const encounter=copyRecoveredEncounterPose(value.encounter);
     if(ref.purpose!=='center'||ref.actorId!==encounter.animalId||ref.bodyId===encounter.workerBody||
        !sameNativeWorldBoundary(ref.worldBoundary,world)||encounter.at<world.effectiveTime||encounter.at>=ref.endTime||
        encounter.workerAssignment!==undefined&&(encounter.workerAssignment>=proof.assignmentSequence||encounter.impactAt<world.effectiveTime))
       throw Error('Recovered first impact lost its acquired approach');
     return {members:[{kind:26,proof}],encounter};
   }
   if(value.encounter.version===4){
     const encounter=copyRecoveredEncounterPose(value.encounter),{home}=encounter;
     if(ref.purpose!=='center'||ref.actorId!==encounter.animalId||ref.bodyId===home.bodyId||
        !sameNativeWorldBoundary(ref.worldBoundary,world)||home.authorityEpoch!==world.authorityEpoch||
        home.nativeSession!==world.nativeSession||encounter.impactAt<world.effectiveTime||
        encounter.at>=ref.endTime||proof.assignmentSequence>=home.requestSequence)
       throw Error('Pending recovered Home lost its acquired approach');
     return {members:[{kind:26,proof}],encounter};
   }
   const encounter=copyRecoveredRetreatPose(value.encounter);
   if(ref.purpose!=='retreat'||ref.actorId!==encounter.animalId||ref.bodyId===encounter.workerBody||
      !sameNativeWorldBoundary(ref.worldBoundary,world)||(encounter.restoredAt??encounter.impactAt)!==world.effectiveTime||encounter.at>=ref.endTime)
     throw Error('Recovered retreat pose belongs to another acquisition');
   return {members:[{kind:26,proof}],encounter};
 }
 if(value.ruin!==undefined||value.pendingRuin!==undefined){
   const prepared=centerSource(value.ruin?.prepared??value.pendingRuin),kind=prepared.strike?27:26;
   const home=prepared.home,member=value.members[home?1:0];
   if(value.refuge!==undefined||value.members.length!==(home?2:1)||member?.kind!==kind)
     throw Error('Center ruin recovery requires its surviving animal program');
   if(home&&(!(prepared.approach||prepared.retreat)||value.members[0].kind!==18||
      !sameNativeHomeRouteAttestation(home,copyNativeHomeRouteAttestation(value.members[0].proof))))
     throw Error('Recovered Home route differs from the center ruin');
   const proof=kind===27?copyStrikeAttestation(member.proof):copyCropAttestation(member.proof);
   const retained=prepared.retreat??prepared.approach??prepared.strike;
   const cutMatches=value.pendingRuin===undefined?verifiesCenter(prepared,world,value.ruin):
     !!(prepared.retainedGateIds||home||prepared.refuge)&&sameNativeWorldBoundary(prepared.previous,world);
   if(!cutMatches||retained.assignmentSequence!==proof.assignmentSequence||retained.attackId!==proof.attackId||
      !sameNativeAnimalCropReference(retained.reference,proof.reference)||
      !sameNativeAnimalCropReference(retained.preparedReference,proof.preparedReference))
     throw Error('Recovered animal route differs from the acquired center ruin');
   const motors=copyNativeRuinMotors(value.ruinMotors,prepared);
   const members=home?[{kind:18,proof:home},{kind,proof}]:[{kind,proof}];
   if(value.pendingRuin!==undefined)return {members,pendingRuin:prepared,...(motors?{ruinMotors:motors}:{})};
   const ruin=Object.freeze({prepared,acquired:copyNativeWorldBoundary(world),center:prepared.center,
     polygon:prepared.polygon,status:'ruined',revisions:Object.freeze([...value.ruin.revisions])});
   return {members,ruin,...(motors?{ruinMotors:motors}:{})};
 }
 if(value.refuge!==undefined&&!ordinaryWorkers){
   const refuge=copyNativeHomeArrivalAttestation(value.refuge);
   if(value.members.length===0&&matchesNativeStationaryRefuge(world,refuge))return {members:[],refuge};
   const member=value.members[0],kind=member?.kind;
   if(value.members.length!==1||(kind!==26&&kind!==27))throw Error('Refuge recovery requires the surviving animal');
   const proof=nativeWorkerRouteRecoveryProfile(kind).copyAttestation(member.proof);
   if(!matchesNativeRefugeRecovery(world,refuge,proof))
     throw Error('Crop recovery differs from the acquired refuge cut');
   return {members:[{kind,proof}],refuge};
 }
 if(!ordinaryWorkers&&(value.members.length!==2||value.members[0]?.kind!==18||![26,27].includes(value.members[1]?.kind)))
   throw Error('Invalid mixed recovery membership');
 const members=value.members.map(({kind,proof})=>({kind,proof:nativeWorkerRouteRecoveryProfile(kind).copyAttestation(proof)}));
 const retainedGateRemoval=value.retainedGateRemoval===undefined?null:copyRecoveredGateRemoval(value.retainedGateRemoval,world,members);
 const retainedFixedGate=value.retainedFixedGate===undefined?null:copyRecoveredFixedGate(value.retainedFixedGate,world,members);
 const repairedWall=value.repairedWall===undefined?null:copyRecoveredWallRepairSet(value.repairedWall,world);
 const repairs=recoveredWallRepairs(repairedWall);
 const refuge=value.refuge===undefined?null:copyNativeHomeArrivalAttestation(value.refuge);
 if(refuge&&!matchesNativeOrdinaryRefugeContinuation(world,refuge,members[0].proof))
   throw Error('Civil recovery differs from the acquired refuge cut');
 let idleCyclePhases=[];
 const taskStops=ordinaryWorkers?members.filter(({kind})=>kind===25).map(({proof})=>proof):[];
 if(ordinaryWorkers){
   const stops=members.filter(({kind})=>kind===24);
   if(stops.some(({proof})=>!proof.held))throw Error('Grouped Stop24 requires a held Farm arrival');
   if(taskStops.some(proof=>!proof.cancellation||!sameNativeWorldBoundary(world,proof.reference.worldBoundary)))
     throw Error('Grouped Stop25 requires its gate removal source');
   if(taskStops.length&&!taskStopsShareGateRemoval(taskStops))
     throw Error('Grouped Stop25 requires every stopped owner and the same gate removal');
   if(members.some(({kind,proof})=>kind===17&&proof.reference.home))
     throw Error('Grouped settlement requires its settled Idle body');
   if(members.some(({kind,proof})=>kind===12&&!sameNativeWorldBoundary(world,proof.reference.worldBoundary)))
     throw Error('Grouped Stop12 requires its acquired world cut');
   if(repairs.length&&(stops.length&&!stops.some(({proof})=>repairs.some(row=>recoveredRepairFarmStop(row,proof)))||
     repairs.some(row=>!members.some(({kind,proof})=>recoveredRepairWorkerAction(row,kind,proof)))))
     throw Error('Acquired Repair recovery lost its completed action or held Farm');
   const inherited=members.filter(({kind,proof})=>kind===21&&proof.reference.sourceCycleSequence!==0);
   if(value.idleCyclePhases!==undefined){
     if(!Array.isArray(value.idleCyclePhases)||value.idleCyclePhases.length!==inherited.length)
       throw Error('Each inherited Idle cycle requires its retired phase');
     idleCyclePhases=Object.freeze(value.idleCyclePhases.map(copyNativeIdleCycleRecoveryPhase));
     for(const [i,member] of inherited.entries()){
       const phase=idleCyclePhases[i];
       if(!nativeIdleCycleRecoveryPhaseMatches(phase,member.proof))throw Error('Retired phase differs from its recovered Idle cycle');
       member.idleCyclePhase=phase;
     }
   }else if(inherited.length&&!awaitingIdleCyclePhase)throw Error('Each inherited Idle cycle requires its retired phase');
   if(!refuge&&!repairedWall&&!retainedGateRemoval&&!retainedFixedGate&&members.length===1&&!sameNativeWorldBoundary(world,members[0].proof.reference.worldBoundary))
     throw Error('Single Idle recovery needs its acquired world cut');
 }
 const refs=members.map(member=>member.proof.reference);
 const wallOwnsCut=repairs.some(row=>sameNativeWorldBoundary(world,row.barrier.reference.worldBoundary));
 const strike=!ordinaryWorkers&&members[1].kind===27;
 const retreat=!ordinaryWorkers&&refs[1].purpose==='retreat';
 // A single Stop25 installs the shared motor once for all its stopped bodies.
 // Independent motions still need distinct motors at their acquired boundaries.
 const stoppedMotors=new Set(taskStops.flatMap(proof=>recoveredStoppedGates(proof).map(gate=>gate.gateId)));
 const civilianMotors=ordinaryWorkers?[...stoppedMotors,...members.filter(({kind})=>kind!==25).flatMap(({proof})=>
   proof.held?.kind==='native-farm-arrival-held-execution'?proof.farm.gateIds:proof.stroll?.gateIds??nativeRecoveryGates(proof))]:[];
 const sharedWorkerGate=ordinaryWorkers&&recoveredSharedWorkerGate(members,world,retainedFixedGate);
 if((ordinaryWorkers?new Set(civilianMotors).size!==civilianMotors.length&&!sharedWorkerGate||
    members.some(({kind,proof})=>(nativeRecoveryGates(proof).length&&(![14,16,18,22,23].includes(kind)||!!refuge))||kind===18&&
    (proof.reference.sourceRequest?.raidSpawnSequence||proof.reference.sourceRequest?.recoveryHit)):
    !refs[0].sourceRequest?.raidSpawnSequence)||
    strike&&refs[1].restore&&refs[1].restore.requestedAt!==refs[0].sourceRequest?.requestedAt||
    retreat&&refs[0].sourceRequest.recoveryHit||
    (strike||retreat)&&(!sameNativeWorldBoundary(world,refs[1].worldBoundary)||
      members[0].proof.assignmentSequence>=members[1].proof.assignmentSequence)||
    new Set(refs.map((ref,i)=>members[i].kind===15?nativeTaskActionActor(ref.request):ref.actorId)).size!==members.length||
    new Set(refs.map((ref,i)=>members[i].kind===15?ref.request.bodyId:ref.bodyId)).size!==members.length||
    new Set(members.map(({proof})=>nativeRecoverySequence(proof))).size!==members.length||
    !members.every(({proof})=>nativeRecoveryCovers(world,proof.reference.worldBoundary))||
    !refuge&&members.filter(({proof})=>sameNativeWorldBoundary(world,proof.reference.worldBoundary)).length!==
      (wallOwnsCut||retainedGateRemoval||retainedFixedGate?0:taskStops.length||1)||
    repairedWall&&!ordinaryWorkers)
   throw Error(members.length===2?'Mixed recovery requires two current assignments at one world cut':
     'Recovery requires distinct current assignments at one world cut');
 return ordinaryWorkers?{members,ordinaryWorkers:true,...(refuge?{refuge}:{}),...(repairedWall?{repairedWall}:{}),
   ...(retainedGateRemoval?{retainedGateRemoval}:{}),
   ...(retainedFixedGate?{retainedFixedGate}:{}),
   ...(idleCyclePhases.length?{idleCyclePhases}:{})}:{members};
}
