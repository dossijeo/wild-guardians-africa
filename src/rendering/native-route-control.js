import {samePendingAnimalCrop,nativeBarrierRetarget,nativeRecoveryStrikeWindow} from '../world/native-animal-crop-resource.js';
import {nativeGateRemovalMatchesRoute} from '../world/native-barrier-addition.js';
import {copyNativeShieldCropStop,sameNativeShieldCropStop} from '../world/native-shield-world.js';
import {copyPendingAnimalCrop,copyPendingAnimalCropCohort,copyLiveAnimalWaveBirth,consistentWaveCenters,animalCropMatchesRequest,copyNativeAnimalCropReference,copyNativeAnimalCropAttestation,sameNativeAnimalCropReference,sameRestoredAnimalStrike} from '../world/native-animal-crop-resource.js';
import {sameGuardianPendingRequest} from '../world/native-guardian-fall-recovery.js';
import {copyRestoredWallRepairDeclaration,restoredWallRepairKey} from '../world/restored-wall-repair-reference.js';
import {copyRestoredRefugeReturn,sameRefugePose} from '../world/native-refuge-return.js';
import {WALL_REPAIR_DURATION} from '../simulation/structure-presentation.js';
import {copyNativeStoppedGateSelector} from './native-stopped-clock.js';
import {copyNativeIdleStrollReference,copyNativeIdleStrollAttestation,nativeIdleStrollContinuesNext,nativeIdleStrollArrivalSourceMatches,nativeIdleStrollAttestationCovers,sameNativeIdleStrollAttestation} from '../world/native-idle-stroll.js';
import {copyNativeIdleStrollRequestReference,sameNativeIdleStrollRequestReference} from '../world/native-idle-stroll-request-reference.js';
import {nativeFarmArrivalContinuesHeld,copyNativeFarmArrivalRouteReference,copyNativeFarmArrivalRouteAttestation,sameNativeFarmArrivalRouteAttestation,nativeFarmArrivalRouteAttestationCovers} from '../world/native-farm-arrival-route.js';
import {copyNativeFarmArrivalRequestReference,sameNativeFarmArrivalRequestReference} from '../world/native-farm-arrival-request-reference.js';
import {floorFloat32} from './float32-time.js';
import {isNativeIdleStrollArrivalSource,nativeIdleCycleBodyState,nativeSettledIdleSourceMatches} from '../world/native-idle-cycle-body-source.js';
import {copyNativeHomeArrivalReference,copyNativeHomeArrivalAttestation,sameNativeHomeArrivalAttestation,sameNativeHomeArrivalReference} from '../world/native-home-arrival.js';
import {copyNativeHomeRouteReference,copyNativeHomeRouteAttestation,nativeHomeRouteAttestationCovers,nativeHomeRequestContinuesMovingHome,sameNativeHomeRouteAttestation,sameNativeHomeRouteReference} from '../world/native-home-route.js';
import {sameNativeTaskSettlementAttestation as sameSettlementProof,sameNativeTaskSettlementReference} from '../world/native-task-settlement.js';
import {copyNativeHomeRequestReference,sameNativeHomeRequestReference,nativeHomeRequestContinuesIdle,nativeHomeRequestContinuesInitialIdle,nativeHomeRequestContinuesFarmRequest,nativeHomeRequestContinuesIdleCycle,nativeHomeRequestContinuesHeldWorker,nativeHomeRequestContinuesRepairAction} from '../world/native-home-request-reference.js';
import {copyNativeInitialIdleRequestReference,sameNativeInitialIdleRequestReference} from '../world/native-initial-idle-request-reference.js';
import {copyNativeInitialIdleBodyReference,copyNativeInitialIdleBodyAttestation,nativeInitialIdleBodyAttestationCovers,nativeInitialIdleActionSource,nativeTaskCancellationMatchesAction,nativeTaskCancellationMatchesPendingAction,nativeTaskCancellationMatchesTerminalRoute,nativeTaskCancellationMatchesHeldRoute} from '../world/native-initial-idle-body.js';
import {copyNativeIdleCycleReference,copyNativeIdleCycleAttestation,copyNativeIdleCycleNextRequest,sameNativeIdleCycleAttestation,nativeIdleCycleAttestationCovers,nativeIdleCycleWatchKnot} from '../world/native-idle-cycle.js';
import {copyNativeTaskRequestReference,nativeTaskRequestMatchesStart} from '../world/native-task-request-reference.js';
import {copyNativePendingTaskCancellation} from '../world/native-pending-task-cancellation.js';
import {copyNativeTaskStartReference} from '../world/native-task-start-reference.js';
import {copyNativeTaskStartAttestation,nativeTaskStartAttestationCovers} from '../world/native-task-start-attestation.js';
import {copyNativeResumeAttestation,nativeResumeAttestationCovers} from '../world/native-resume-attestation.js';
import {copyNativeResumeReference,sameNativeResumeReference} from '../world/native-resume-reference.js';
import {copyNativeSuspendedBodyReference,sameNativeSuspendedBodyReference} from '../world/native-suspended-body-reference.js';
import {nativeIdleStrollStopCodec,nativeFarmArrivalStopCodec,nativeTaskRouteStopCodec,NATIVE_STOP_POSE_FIELDS} from '../world/native-worker-route-stop-codec.js';
import {copyNativeWorldBoundary,sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {centerRuinApproachEndpoint,centerRuinHomeEndpoint,solidWallRuinHomeEndpoint,copyGatedRefugeOpenings,copyNativeIdleCycleRecoveryPhase,copyPendingGateApproachRecovery,copyRecoveredEncounterPose,matchesNativeOrdinaryRefugeContinuation,matchesNativeRefugeRecovery,matchesNativeStationaryRefuge,matchesNativeRuinedWallRefuge,nativeAnimalApproachEndpoint,nativeCenterApproachEndpoint,nativeDamagedGateFlightApproach,nativeIdleCycleRecoveryPhaseMatches,nativeNightHomeEndpoint,nativeRaidFlightApproachEndpoint,nativeRefugeApproachEndpoint,nativeRecoveryCovers,nativeWorkerRouteRecoveryProfile,recoveredCropWaveEndpoint,woundedHomeEndpoint} from '../world/native-worker-route-recovery.js';
import {copyNativeTaskActionReference,nativeTaskActionActor,nativeRecoverableCompletedTaskActionKind} from '../world/native-task-action-presentation.js';
import {copyNativeTaskActionRestoreReference,sameNativeTaskActionRestoreReference} from '../world/native-task-action-restore-reference.js';
import {copyNativeTaskActionAttestation,nativeTaskActionAttestationCovers,sameNativeTaskActionAttestation as sameActionProof} from '../world/native-task-action-attestation.js';
import {sameNativeTaskActionReference} from '../world/native-task-action-presentation.js';
import {copyNativeTaskConsequenceReference,copyNativeTaskConsequenceAttestation,nativeTaskConsequenceAttestationCovers,copyRestoredDeliveryRequest,sameRestoredDeliveryRequest} from '../world/native-task-consequence.js';
import {copyNativeTaskSettlementReference,copyNativeTaskSettlementAttestation,nativeTaskSettlementAttestationCovers} from '../world/native-task-settlement.js';

const strollStopFamily=Object.freeze({codec:nativeIdleStrollStopCodec,admitted:'strollAdmitted',issued:'issuedStroll',proof:'strollProof',name:'stroll',errorCode:'native-stroll-stop-admission-obsolete'});
const farmStopFamily=Object.freeze({codec:nativeFarmArrivalStopCodec,admitted:'farmArrivalAdmitted',issued:'issuedFarmArrival',proof:'farmArrivalProof',name:'farm arrival',errorCode:'native-farm-arrival-stop-admission-obsolete'});
const taskStopFamily=Object.freeze({codec:nativeTaskRouteStopCodec,name:'task route',errorCode:'native-task-route-stop-admission-obsolete'});
function stopSourceBody(family,record,reference){
  if(family!==taskStopFamily)return record?.[family.admitted]?record[family.issued]?.reference.bodyId:null;
  const flight=reference.carryFlight;
  if(!flight)return record?.taskStopBodyId;
  const carry=record?.issuedConsequence;
  return carry?.reference.crateId===flight.crateId&&carry.assignmentSequence===record.assignmentSequence?
    carry.reference.bodyId:null;
}

const eventTypes=new Set(['RouteAssigned','RouteInvalidated','RouteReplaced',
  'IntentChanged','RouteCompleted']);
const id=value=>Number.isSafeInteger(value)&&value>0;
function sameHandle(a,b){return a?.authorityEpoch===b?.authorityEpoch&&
  a?.session===b?.session&&a?.slot===b?.slot&&a?.generation===b?.generation;}
function validHandle(handle,epoch){return handle?.authorityEpoch===epoch&&
  id(handle.session)&&Number.isSafeInteger(handle.slot)&&handle.slot>=0&&
  id(handle.generation);}

// A permission mirror of the existing native intent log, not a navigation or
// movement model. It owns no independent body motion or collision simulation.
// Admission resolves a stable record once. Revocation updates that exact record
// even if preparation has not finished; drawing only reads its time limit.
export function createNativeRouteControl({authorityEpoch,initialSequence=0,initialTime=null,routes=[],pendingTaskRequests=[],pendingActionRequests=[],pendingHomeRequests=[],pendingInitialIdleRequests=[],pendingIdleStrollRequests=[],pendingFarmArrivalRequests=[],pendingDeliveryRestores=[],pendingAnimalCrop=null,pendingAnimalCropCohort=null,recoveredInitialIdleBodies=[],nativeIdleCycles=[],pendingIdleCycleRequests=[],restoredWallRepairs=[],restoredRefugeReturn=null,restoredFlight=null,recoveredFlightHome=null,recoveredPendingFlight=null,recoveredFlightFarm=null,initialNativeSession=null,recoveredAnimalId=null,recoveredCropWave=null,frozenTaskIdle=null}={}){
  if(typeof authorityEpoch!=='string'||!authorityEpoch||
     !Number.isSafeInteger(initialSequence)||initialSequence<0||
     initialTime!==null&&(!Number.isFinite(initialTime)||initialTime<0)||!Array.isArray(routes)||!Array.isArray(pendingTaskRequests)||!Array.isArray(pendingActionRequests)||!Array.isArray(pendingHomeRequests)||!Array.isArray(pendingInitialIdleRequests)||!Array.isArray(pendingIdleStrollRequests)||!Array.isArray(pendingFarmArrivalRequests)||!Array.isArray(pendingDeliveryRestores)||!Array.isArray(recoveredInitialIdleBodies)||!Array.isArray(nativeIdleCycles)||!Array.isArray(pendingIdleCycleRequests))
    throw TypeError('Invalid native route control identity');
  if(!Array.isArray(restoredWallRepairs))throw TypeError('Invalid restored wall Repair baseline');
  const restoredRepairs=new Map();
  for(const value of restoredWallRepairs){const declaration=copyRestoredWallRepairDeclaration(value),key=restoredWallRepairKey(declaration.reference);if(declaration.authorityEpoch!==authorityEpoch||initialTime===null||declaration.restoredAt>initialTime||restoredRepairs.has(key)||[...restoredRepairs.values()].some(d=>d.reference.entityId===declaration.reference.entityId))throw Error('Invalid restored wall Repair baseline owner');restoredRepairs.set(key,declaration);}
  const active=new Map(),actors=new Map();
  const actorContext=(actorId,register=true)=>{let value=actors.get(actorId);if(!value){value={closed:false,latestSequence:0,state:null,taskId:null,targetId:null,current:null,revoked:null,proof:null,resumeProof:null,startProof:null,consequenceProof:null,homeProof:null,strollProof:null,farmArrivalProof:null,settlementProof:null,settlementRecord:null,settlementSource:null,initialIdleBodyProof:null,initialIdleBodyRecord:null,initialIdleBodySource:null,idleCycleProof:null,idleCycleRecord:null,idleCycleSource:null,pendingIdleCycleRequest:null,pendingIdleStrollRequest:null,pendingFarmArrivalRequest:null,pendingTaskRequest:null,pendingActionRequest:null,pendingHomeRequest:null,pendingInitialIdleRequest:null,actionSourceRequest:null,actionProof:null,actionRecord:null};if(register)actors.set(actorId,value);}return value;};
  const matches=(record,reference)=>!!record&&record.actorId===reference.actorId&&record.assignmentSequence===reference.assignmentSequence&&sameHandle(record.handle,reference.routeHandle);
  const assignments=new Set();
  for(const route of routes){
    if(!id(route?.actorId)||active.has(route.actorId)||!validHandle(route.routeHandle,authorityEpoch)||
       !id(route.assignmentSequence)||route.assignmentSequence>initialSequence||
       assignments.has(route.assignmentSequence)||!Number.isFinite(route.startTime)||
       route.startTime<0||initialTime===null||route.startTime>initialTime)
      throw TypeError('Invalid native route control baseline');
    assignments.add(route.assignmentSequence);
    const actor=actorContext(route.actorId),record={actorId:route.actorId,handle:Object.freeze({...route.routeHandle}),
      assignmentSequence:route.assignmentSequence,startTime:route.startTime,
      safeUntil:Infinity,lastDrawTime:null,actor};active.set(route.actorId,record);
    actor.current=record;actor.state=1;actor.latestSequence=route.assignmentSequence;
  }
  for(const input of pendingTaskRequests){const request=copyNativeTaskRequestReference(input);
    if(actors.has(request.actorId)||request.requestHandle.authorityEpoch!==authorityEpoch||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending request baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;actor.pendingTaskRequest=request;actor.taskId=request.taskId;actor.targetId=request.targetId;assignments.add(request.requestSequence);
  }
  for(const input of pendingActionRequests){const request=copyNativeTaskActionRestoreReference(input);
    if(actors.has(request.actorId)||request.authorityEpoch!==authorityEpoch||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending action baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;actor.pendingActionRequest=request;actor.taskId=request.taskId;actor.targetId=request.targetId;assignments.add(request.requestSequence);
  }
  for(const input of pendingHomeRequests){const request=copyNativeHomeRequestReference(input);
    if(actors.has(request.actorId)||request.authorityEpoch!==authorityEpoch||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending Home baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;actor.pendingHomeRequest=request;assignments.add(request.requestSequence);
  }
  for(const input of pendingInitialIdleRequests){const request=copyNativeInitialIdleRequestReference(input);
    if(actors.has(request.actorId)||assignments.has(request.requestSequence)||request.authorityEpoch!==authorityEpoch||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending initial Idle baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;actor.pendingInitialIdleRequest=request;assignments.add(request.requestSequence);
  }
  const strollBodies=new Set();
  for(const input of pendingIdleStrollRequests){const request=copyNativeIdleStrollRequestReference(input);
    if(actors.has(request.actorId)||strollBodies.has(request.bodyId)||assignments.has(request.requestSequence)||request.authorityEpoch!==authorityEpoch||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending restored stroll baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;actor.pendingIdleStrollRequest=request;assignments.add(request.requestSequence);strollBodies.add(request.bodyId);
  }
  // Pending arrivals are metadata in the same actor slot, never route records.
  for(const input of pendingFarmArrivalRequests){const request=copyNativeFarmArrivalRequestReference(input);
    if(actors.has(request.actorId)||strollBodies.has(request.bodyId)||[...actors.values()].some(actor=>[actor.pendingHomeRequest,actor.pendingInitialIdleRequest].some(q=>q?.bodyId===request.bodyId))||assignments.has(request.requestSequence)||request.authorityEpoch!==authorityEpoch||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending farm arrival baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;actor.pendingFarmArrivalRequest=request;assignments.add(request.requestSequence);strollBodies.add(request.bodyId);
  }
  const cycleBodies=new Set(strollBodies);
  // The held baseline identifies the body. Its Draw lease is installed only with the replacement packet.
  for(const input of recoveredInitialIdleBodies){
    const binding=copyNativeInitialIdleBodyAttestation(input),r=binding.reference,at=r.worldBoundary.effectiveTime;
    if(actors.has(r.actorId)||cycleBodies.has(r.bodyId)||assignments.has(binding.bodySequence)||r.worldBoundary.authorityEpoch!==authorityEpoch||
       r.worldBoundary.nativeSession!==initialNativeSession||binding.bodySequence>initialSequence||r.sourceControlSequence!==binding.bodySequence-1||
       initialTime===null||at>initialTime)throw Error('Invalid recovered initial Idle baseline');
    const actor=actorContext(r.actorId);actor.state=7;actor.latestSequence=binding.bodySequence;
    actor.initialIdleBodySource={binding,bodySequence:binding.bodySequence,at,request:r.sourceRequest};
    cycleBodies.add(r.bodyId);assignments.add(binding.bodySequence);
  }
  for(const input of nativeIdleCycles){const binding=copyNativeIdleCycleAttestation(input),r=binding.reference;
    const previous=actors.get(r.actorId),request=previous?.pendingTaskRequest;
    const frozen=!!frozenTaskIdle&&frozenTaskIdle.bodyId===r.bodyId&&request?.actorId===r.actorId&&
      JSON.stringify(request)===JSON.stringify(frozenTaskIdle.request)&&previous.state===6&&request.requestSequence>binding.cycleSequence;
    if(previous&&!frozen||cycleBodies.has(r.bodyId)||assignments.has(binding.cycleSequence)||r.worldBoundary.authorityEpoch!==authorityEpoch||binding.cycleSequence>initialSequence||r.sourceControlSequence!==binding.cycleSequence-1||initialTime===null||r.worldBoundary.effectiveTime>initialTime)throw TypeError('Invalid native Idle cycle baseline');
    const actor=previous??actorContext(r.actorId);
    if(!frozen){actor.state=7;actor.latestSequence=binding.cycleSequence;}
    actor.idleCycleSource={binding,fromBaseline:true,phaseUntil:Infinity,...(frozen?{frozenRequest:request}:{})};
    cycleBodies.add(r.bodyId);assignments.add(binding.cycleSequence);
  }
  const restoredDeliveryBodies=new Set();
  for(const value of pendingDeliveryRestores){
    const request=copyRestoredDeliveryRequest(value);
    if(actors.has(request.actorId)||assignments.has(request.requestSequence)||restoredDeliveryBodies.has(request.bodyId)||
       [...actors.values()].some(actor=>[actor.pendingFarmArrivalRequest,actor.pendingHomeRequest,actor.pendingInitialIdleRequest,actor.pendingIdleStrollRequest].some(q=>q?.bodyId===request.bodyId))||
       request.authorityEpoch!==authorityEpoch||initialNativeSession!==null&&request.nativeSession!==initialNativeSession||
       request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid restored delivery baseline');
    const actor=actorContext(request.actorId);actor.state=6;actor.latestSequence=request.requestSequence;
    actor.targetId=request.centerId;actor.pendingDeliveryRestore=request;
    assignments.add(request.requestSequence);restoredDeliveryBodies.add(request.bodyId);
  }
  for(const input of pendingIdleCycleRequests){const request=copyNativeIdleCycleNextRequest(input),actor=actors.get(request.sourceCycle.reference.actorId);
    if(!actor||actor.pendingIdleCycleRequest||!sameNativeIdleCycleAttestation(actor.idleCycleSource?.binding,request.sourceCycle)||assignments.has(request.requestSequence)||request.requestSequence>initialSequence||initialTime===null||request.requestedAt>initialTime)throw TypeError('Invalid native pending Idle cycle baseline');
    actor.pendingIdleCycleRequest=request;actor.latestSequence=request.requestSequence;assignments.add(request.requestSequence);
  }
  if(restoredFlight!==null&&pendingAnimalCrop===null)throw Error('Restored flight lacks its crop request');
  // The pending approach survives Draw. Its acquired Home peer can be
  // installed from the recovery receipt before that request retries.
  const flightHome=recoveredFlightHome===null?null:copyNativeHomeRouteAttestation(recoveredFlightHome);

  const flightFarm=recoveredFlightFarm===null?null:copyNativeFarmArrivalRouteAttestation(recoveredFlightFarm);
  if(flightFarm&&restoredFlight?.version!==3)throw Error('Recovered flight Farm lacks its pending cohort');
  if(flightHome&&!restoredFlight)throw Error('Recovered flight Home lacks its pending cohort');
  if(pendingAnimalCrop!==null){
    const q=copyPendingAnimalCrop(pendingAnimalCrop);
    const peer=actors.get(restoredFlight?.workerActor),flightRef=flightHome?.reference;
    const home=flightRef?.sourceRequest??peer?.pendingHomeRequest;

    const coldRetreat=q.purpose==='retreat'&&!home?.homeFlightSourceSequence&&!q.restore;
    const farmBirthHit=restoredFlight?.farmBirthHit;
    const liveHome=flightRef&&!flightHome.gateIds.length&&flightRef.worldBoundary.effectiveTime===initialTime;
    const pendingRetreatRecovery=recoveredPendingFlight?.version===1&&!flightHome&&
      recoveredPendingFlight.at===initialTime&&recoveredPendingFlight.worldBoundary===undefined&&
      sameNativeHomeRequestReference(home,recoveredPendingFlight.home)&&samePendingAnimalCrop(q,recoveredPendingFlight.animal);
    if(farmBirthHit!==undefined&&(!coldRetreat||restoredFlight.version!==1||
       Object.keys(restoredFlight).length!==5||!id(farmBirthHit)||farmBirthHit!==restoredFlight.raidSpawnSequence+1||
       home?.flightRecoveryHit!==farmBirthHit||home.requestedAt!==initialTime||flightHome&&!liveHome||
       recoveredPendingFlight&&!pendingRetreatRecovery))
      throw Error('Invalid restored Farm birth retreat cohort');

    const gatedHome=restoredFlight?.version===4&&flightRef&&flightHome.gateIds.length>0&&recoveredPendingFlight===null&&
      flightRef.worldBoundary.authorityEpoch===authorityEpoch&&flightRef.worldBoundary.nativeSession===initialNativeSession&&
      home?.requestedAt<=flightRef.worldBoundary.effectiveTime&&flightRef.worldBoundary.effectiveTime<=initialTime&&initialTime<flightRef.endTime;
    const pendingHome=[2,3].includes(recoveredPendingFlight?.version)&&recoveredPendingFlight.at===initialTime&&
      sameNativeHomeRequestReference(home,recoveredPendingFlight.home)&&samePendingAnimalCrop(q,recoveredPendingFlight.animal)&&
      (recoveredPendingFlight.version===3?recoveredPendingFlight.worldBoundary?.effectiveTime===home.requestedAt:
        home.requestedAt===initialTime);
    const birth=(gatedHome||restoredFlight?.version===2&&(pendingHome||liveHome&&home?.requestedAt===initialTime))&&
     q.purpose==='center'&&!q.restore&&
     Object.keys(restoredFlight).length===4&&q.requestSequence<home.requestSequence;

    const farm=flightFarm?.reference,flightFarmBirth=restoredFlight?.version===3;
    if(flightFarmBirth&&(
       !farm||actors.size!==1||!peer?.current||!id(restoredFlight.raidSpawnSequence)||home||Object.keys(restoredFlight).length!==4||
       restoredRefugeReturn!==null||recoveredAnimalId!==null||recoveredPendingFlight!==null||
       farm.worldBoundary.authorityEpoch!==authorityEpoch||farm.worldBoundary.effectiveTime>initialTime||
       farm.worldBoundary.nativeSession!==initialNativeSession||q.restoredWorkerImpact||
       pendingAnimalCrop.previousStrike!==undefined||pendingAnimalCrop.previousShieldCrop!==undefined||
       q.actorId!==restoredFlight.animalActor||q.actorId===farm.actorId||q.bodyId===farm.bodyId||
       q.purpose!=='center'||q.restore||q.nativeSession!==farm.worldBoundary.nativeSession||
       q.requestSequence<=flightFarm.assignmentSequence||
       !matches(peer.current,{actorId:farm.actorId,assignmentSequence:flightFarm.assignmentSequence,routeHandle:farm.expectedRouteHandle})))
      throw Error('Invalid restored native Farm flight cohort');
    if(restoredFlight!==null&&!flightFarmBirth&&(restoredFlight.version!==1&&!birth||restoredRefugeReturn!==null||recoveredAnimalId!=null||
       actors.size!==1||!home||home.version!==2||!id(restoredFlight.raidSpawnSequence)||
       home.raidSpawnSequence!==restoredFlight.raidSpawnSequence||home.nativeSession!==initialNativeSession||
       q.nativeSession!==initialNativeSession||q.actorId!==restoredFlight.animalActor||q.actorId===home.actorId||
       q.bodyId===home.bodyId||!birth&&q.requestSequence<=home.requestSequence||q.purpose==='retreat'&&!coldRetreat||
       q.restore&&q.restore.requestedAt!==home.requestedAt||
       q.previousStrike||q.previousShieldCrop||q.restoredWorkerImpact||
       flightHome&&(q.requestSequence>=flightHome.assignmentSequence||!matches(peer?.current,{actorId:flightRef.actorId,
         assignmentSequence:flightHome.assignmentSequence,routeHandle:flightRef.expectedRouteHandle}))))
      throw Error('Invalid restored native flight cohort');
    if((actors.size&&restoredFlight===null)||q.authorityEpoch!==authorityEpoch||initialTime===null||q.requestSequence>initialSequence||
       q.restore?.requestedAt>initialTime||q.restoredWorkerImpact?.at>initialTime)
      throw Error('Crop request conflicts with its native cohort or baseline');
    const actor=actorContext(q.actorId);actor.state=6;actor.latestSequence=q.requestSequence;
    actor.targetId=q.targetId;actor.cropRequest=q;

    if(flightFarmBirth)actor.raidFlightBirth=Object.freeze({workerActor:farm.actorId,workerBody:farm.bodyId,
      sourceSequence:flightFarm.assignmentSequence,farmTicket:farm.worldBoundary.ticket,raidSpawnSequence:restoredFlight.raidSpawnSequence});
    else if(restoredFlight!==null)actor.raidFlightBirth=Object.freeze({workerActor:home.actorId,workerBody:home.bodyId,
      sourceSequence:home.requestSequence,farmTicket:null,raidSpawnSequence:home.raidSpawnSequence,restored:true});
    if(farmBirthHit!==undefined)peer.restoredFarmBirthRetreat=Object.freeze({home,animal:q.actorId,body:q.bodyId});
    if(q.restoredWorkerImpact){
      const impact=q.restoredWorkerImpact,worker=actorContext(impact.actorId);
      worker.state=0;worker.restoredWorkerImpact=impact;
      if(impact.version===3){
        const repeat=impact.confirmedCenterHits,window={fallEnd:impact.fallEnd,getUpEnd:impact.getUpEnd,repeat,
          restoredHomeAt:impact.restoredHomeAt};
        if(q.restore?!farmBirthStrikeWindow({at:initialTime,endTime:initialTime+q.restore.remaining,restore:q.restore},window):
           impact.fallEnd<=initialTime)throw Error('Restored Farm birth action is outside its recovery window');
        const home=Object.freeze({actorId:impact.actorId,bodyId:impact.bodyId,raidSpawnSequence:impact.spawn,
          profile:impact.nextHome.profile,home:impact.nextHome});
        const proof=Object.freeze({home,sequence:worker.latestSequence,hit:impact.hit,animal:q.actorId,animalBody:q.bodyId});
        worker.farmBirthContact=proof;worker.farmBirthFallEnd=impact.fallEnd;worker.farmBirthGetUpEnd=impact.getUpEnd;
        worker.farmBirthRepeat=repeat;
        actor.farmBirthApproach=Object.freeze({worker:impact.actorId,proof,...window});
      }
    }
  }
  const cropCohortBodies=new Map();
  const liveWaveWaiting=new Map();
  const liveWaveCenters=new Map();
  function validWaveDestination(request){
    return consistentWaveCenters([...liveWaveCenters.values(),request]);
  }
  let cropWaveBirth=null,lastCropWaveSpawn=0;
  // A completed strike is a source for another request, never a draw permit.
  const finishedCohortCrops=new Map();
  function installWaitingWave({centerId,centerX,centerZ,bodies,raidSpawnSequence}){
    const center={centerId,centerX,centerZ};
    lastCropWaveSpawn=raidSpawnSequence;
    for(const q of bodies){
      cropCohortBodies.set(q.actorId,q.bodyId);
      liveWaveWaiting.set(q.actorId,{...q,...center});
      liveWaveCenters.set(q.actorId,center);
    }
  }
  if(pendingAnimalCropCohort!==null){
    if(actors.size||pendingAnimalCrop||restoredFlight||restoredRefugeReturn||recoveredAnimalId!=null||
       restoredRepairs.size||initialTime===null)
      throw Error('Pending crop cohort conflicts with its native baseline');
    const {version,requests,waiting,raidSpawnSequence}=copyPendingAnimalCropCohort(pendingAnimalCropCohort,
      {authorityEpoch,nativeSession:initialNativeSession,sequence:initialSequence,effectiveTime:initialTime});
    for(const q of requests){
      const actor=actorContext(q.actorId);
      actor.state=6;actor.latestSequence=q.requestSequence;actor.targetId=q.targetId;actor.cropRequest=q;
      cropCohortBodies.set(q.actorId,q.bodyId);
      if(version===2&&q.purpose!=='retreat')liveWaveCenters.set(q.actorId,q);
    }
    if(waiting)installWaitingWave(waiting);
    else if(raidSpawnSequence)lastCropWaveSpawn=raidSpawnSequence;
  }
  let finishedCrop=null;
  if(recoveredCropWave){
    const {members,cropWave}=recoveredCropWave;
    const moving=members.filter(member=>member.kind===26);
    if(cropWave.at!==initialTime||actors.size!==active.size||active.size!==moving.length||
       cropCohortBodies.size||pendingAnimalCrop||restoredFlight||restoredRefugeReturn||restoredRepairs.size)
      throw Error('Held crop wave conflicts with the direct baseline');
    function recoverCohortOwner(ref){
      cropCohortBodies.set(ref.actorId,ref.bodyId);
      if(ref.purpose!=='retreat')liveWaveCenters.set(ref.actorId,ref);
    }
    for(const {kind,proof} of members){
      const ref=proof.reference;
      if(ref.worldBoundary.authorityEpoch!==authorityEpoch||ref.worldBoundary.nativeSession!==initialNativeSession||
         proof.assignmentSequence>initialSequence||actors.has(ref.actorId)!==(kind===26))
        throw Error('Held crop wave has another acquired assignment');
      recoverCohortOwner(ref);
    }
    for(const q of cropWave.pending){
      if(q.authorityEpoch!==authorityEpoch||q.nativeSession!==initialNativeSession||
         q.requestSequence>initialSequence||assignments.has(q.requestSequence)||actors.has(q.actorId))
        throw Error('Held crop wave has another pending assignment');
      const actor=actorContext(q.actorId);
      actor.state=6;actor.latestSequence=q.requestSequence;actor.targetId=q.targetId;actor.cropRequest=q;
      if(!cropWave.strikeSuccessor)recoverCohortOwner(q);
    }
    for(const {proof,at} of cropWave.finished){
      const ref=proof.reference;
      if(proof.assignmentSequence>=initialSequence||actors.has(ref.actorId))
        throw Error('Held crop wave has another retired assignment');
      if(cropWave.completedShield){
        if(finishedCrop||at!==initialTime||initialSequence!==cropWave.completedShield.prepared.intent+1)
          throw Error('Held Shield completion has another causal baseline');
        finishedCrop={...proof,retiredAt:at,retiredSequence:initialSequence};
        continue;
      }
      const actor=actorContext(ref.actorId);
      actor.state=5;actor.latestSequence=proof.assignmentSequence;
      recoverCohortOwner(ref);
      finishedCohortCrops.set(ref.actorId,{...proof,retiredAt:at});
    }
    if(cropWave.waiting)installWaitingWave(cropWave.waiting);
    else if(cropWave.raidSpawnSequence)lastCropWaveSpawn=cropWave.raidSpawnSequence;
  }
  let restoredRefuge=restoredRefugeReturn===null?null:copyRestoredRefugeReturn(restoredRefugeReturn);
  if(restoredRefuge&&(restoredRefuge.authorityEpoch!==authorityEpoch||restoredRefuge.nativeSession!==initialNativeSession||
    restoredRefuge.retiredSequence>initialSequence||initialTime===null||restoredRefuge.at>initialTime||actors.has(restoredRefuge.actorId)||
    restoredRefuge.animalId!==(pendingAnimalCrop?.actorId??recoveredAnimalId)))
    throw Error('Restored refuge return conflicts with its native baseline');

  let sequence=initialSequence,effectiveTime=initialTime??-Infinity,closed=false,clock=null;
  const counters={accepted:0,revoked:0,oldEpoch:0,admissions:0};
  const homeRequestCurrent=(request,actor)=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(request.actorId)===actor&&actor.state===6&&actor.current===null&&actor.latestSequence===request.requestSequence&&request.authorityEpoch===authorityEpoch&&request.nativeSession===clock.nativeSession&&request.requestSequence<=clock.intentSequence&&sameNativeHomeRequestReference(actor.pendingHomeRequest,request);
  const initialIdleRequestCurrent=(request,actor)=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(request.actorId)===actor&&actor.state===6&&actor.current===null&&actor.latestSequence===request.requestSequence&&request.authorityEpoch===authorityEpoch&&request.nativeSession===clock.nativeSession&&request.requestSequence<=clock.intentSequence&&actor.pendingInitialIdleRequest===request;
  const idleStrollRequestCurrent=(request,actor)=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(request.actorId)===actor&&actor.state===6&&actor.current===null&&actor.latestSequence===request.requestSequence&&request.authorityEpoch===authorityEpoch&&request.nativeSession===clock.nativeSession&&request.requestSequence<=clock.intentSequence&&actor.pendingIdleStrollRequest===request;
  const farmArrivalRequestCurrent=(request,actor)=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(request.actorId)===actor&&actor.state===6&&actor.current===null&&actor.latestSequence===request.requestSequence&&request.authorityEpoch===authorityEpoch&&request.nativeSession===clock.nativeSession&&request.requestSequence<=clock.intentSequence&&actor.pendingFarmArrivalRequest===request;
  const strollSelectedSourceMatches=(reference,next,request)=>reference.sourceRequest?sameNativeIdleStrollRequestReference(reference.sourceRequest,request):nativeIdleStrollContinuesNext(reference,next);
  const strollIssuedSourceMatches=(reference,record)=>reference.sourceSettlement?!!record.sourceSettledApproach&&JSON.stringify(reference.sourceSettlement)===JSON.stringify(record.sourceSettledApproach):reference.sourceFarm?!!record.sourceFarmApproach?.admitted&&completedFarmStrollSourceMatches(reference,{issuedFarmArrival:record.sourceFarmApproach.proof,assignmentSequence:record.sourceFarmApproach.proof.assignmentSequence}):reference.sourceRequest?sameNativeIdleStrollRequestReference(reference.sourceRequest,record.sourceStrollRequest):record.sourceIdleCycleAdmitted&&nativeIdleStrollContinuesNext(reference,record.sourceIdleCycleNext);
  function farmBirthStrikeCurrent(strike,actor){
    const approach=actor.farmBirthApproach;
    if(!approach)return true;
    const worker=actors.get(approach.worker);
    return worker?.farmBirthContact===approach.proof&&worker.state===0&&worker.latestSequence===approach.proof.sequence&&
      !worker.current&&!worker.pendingHomeRequest&&farmBirthStrikeWindow(strike,approach);
  }
  function farmBirthStrikeWindow(strike,{repeat,fallEnd,getUpEnd,restoredHomeAt}){
    const start=strike.restore?strike.endTime-strike.restore.duration:strike.worldBoundary?.effectiveTime??strike.at;
    if(restoredHomeAt!==undefined&&(!strike.restore||strike.restore.requestedAt<restoredHomeAt||
       strike.restore.requestedAt>=strike.endTime))return false;
    return nativeRecoveryStrikeWindow({start,end:strike.endTime},fallEnd,getUpEnd,repeat>0,restoredHomeAt!==undefined);
  }
  function validateCropChange(event,current){
    const issued=event.nativeAnimalCrop,actor=actors.get(event.actorId),q=actor?.cropRequest;
    if(!q||event.actorId!==issued.actorId||event.taskId||event.targetId!==q.targetId||
       issued.purpose!==q.purpose||issued.bodyId!==q.bodyId||issued.targetId!==q.targetId||event.revokedRouteHandle||
       [event.nativeFarmArrival,event.nativeIdleStroll,event.taskRequest,event.actionRequest,event.idleCycle].some(Boolean))
      throw Error('Animal crop change has a different owner');
    if(issued.kind===26){
      const o=issued.origin,t=issued.terminal,w=issued.worldBoundary;
      if(current||actor.state!==6||actor.latestSequence!==q.requestSequence||event.type!=='RouteAssigned'||event.state!==1||
         issued.requestSequence!==q.requestSequence||issued.assignmentSequence!==event.sequence||!sameHandle(event.routeHandle,issued.routeHandle)||
         w.authorityEpoch!==authorityEpoch||w.nativeSession!==q.nativeSession||w.effectiveTime!==event.effectiveTime||
         issued.centerId!==q.centerId||issued.center.x!==q.centerX||issued.center.z!==q.centerZ||issued.radius!==q.radius||
         q.purpose==='retreat'&&(t?.x!==Math.fround(q.targetX)||t?.z!==Math.fround(q.targetZ))||
         !['x','z','phase','yaw'].every(k=>o[k]===q[k])||![t?.x,t?.z,t?.phase,issued.endTime].every(Number.isFinite))
        throw Error('Crop assignment lost its request or end pose');
    }else{
      if(issued.restore){
        if(issued.kind!==27||current||actor.state!==6||actor.latestSequence!==q.requestSequence||!sameRestoredAnimalStrike(issued.restore,q.restore)||
           actor.raidFlightBirth&&!liveCenterFlightHome(actor.raidFlightBirth)||
           event.type!=='IntentChanged'||event.state!==2||event.routeHandle||issued.routeAssignment||issued.routeTicket||issued.generation||
           issued.at!==event.effectiveTime||issued.session!==q.nativeSession||issued.attackId!==q.restore.attackId||issued.clip!==q.restore.clip||
           issued.duration!==q.restore.duration||issued.endTime!==issued.at+q.restore.remaining||!farmBirthStrikeCurrent(issued,actor)||
           !['x','z','phase','yaw','targetX','targetZ'].every(k=>issued[k]===q[k]))
          throw Error('Restored crop strike differs from its saved action');
        return;
      }
      const route=current?.cropBinding,r=route?.reference,t=current?.issuedCrop?.terminal;
      if(issued.kind!==27||actor.state!==1||event.type!=='IntentChanged'||event.state!==2||event.routeHandle||
         !r||current.issuedCrop.kind!==26||event.effectiveTime<r.endTime||event.effectiveTime!==issued.at||
         issued.session!==q.nativeSession||r.worldBoundary.ticket!==issued.routeTicket||route.assignmentSequence!==issued.routeAssignment||
         issued.generation!==current.handle.generation||!['x','z','phase'].every(k=>issued[k]===t[k])||
         issued.targetX!==q.targetX||issued.targetZ!==q.targetZ||!id(issued.attackId)||!farmBirthStrikeCurrent(issued,actor))
        throw Error('Crop strike must acquire its installed terminal body');
    }
  }
  function sameCropSource(r,actor){
    if(!actor?.cropRequest)return false;
    if(r.restore)return animalCropMatchesRequest(r,actor.cropRequest)&&(!actor.raidFlightBirth||!!liveCenterFlightHome(actor.raidFlightBirth))&&
      farmBirthStrikeCurrent(r,actor);

    if(r.kind===26){
      if(r.purpose==='retreat'&&actor.encounterRetreatRequest===actor.cropRequest)
        return animalCropMatchesRequest(r,actor.cropRequest);
      const birth=actor.raidFlightBirth;
      if(birth){
        const peer=actors.get(birth.workerActor);
        let home=peer?.pendingHomeRequest;
        const moving=peer?.homeProof?.reference,arrived=retiredRefuge?.reference;
        if(r.purpose==='gate'){
          const live=liveCenterFlightHome(birth)?.reference;
          const retired=!peer&&arrived?.actorId===birth.workerActor&&arrived.bodyId===birth.workerBody&&
            retiredRefuge.retiredSequence<=clock.intentSequence?arrived:null;
          const source=live?.sourceRequest??retired?.sourceHome.reference.sourceRequest;
          return !!source?.homeFlightSourceSequence&&source.requestSequence===birth.sourceSequence&&
            source.raidSpawnSequence===birth.raidSpawnSequence&&
            nativeRecoveryCovers(r.worldBoundary,(live??retired).worldBoundary)&&animalCropMatchesRequest(r,actor.cropRequest);
        }
        if(birth.carryHome){
          if(!home||!homeRequestCurrent(home,peer))home=moving&&homeRecordCurrent(moving,peer)?moving.sourceRequest:
            !peer&&arrived?.actorId===birth.workerActor?arrived.sourceHome.reference.sourceRequest:null;
          return !!home&&sameNativeHomeRequestReference(home,birth.carryHome)&&animalCropMatchesRequest(r,actor.cropRequest);
        }
        // The pending approach can outlast the Home request or its route.
        // Use the Farm evacuation's current Home or its exact retirement.
        const acquiredFarmFlight=!r.purpose&&!!birth.farmTicket&&
          (moving&&homeRecordCurrent(moving,peer)||!peer&&arrived?.actorId===birth.workerActor&&
           retiredRefuge.retiredSequence<=clock.intentSequence&&
           nativeRecoveryCovers(r.worldBoundary,arrived.worldBoundary));
        const movingFlight=moving?.sourceRequest?.homeFlightSourceSequence||
          arrived?.actorId===birth.workerActor&&arrived.sourceHome.reference.sourceRequest?.homeFlightSourceSequence;
        if(r.purpose==='center'||r.purpose==='retreat'&&(birth.restored||actor.cropPredecessor?.purpose==='center')||
           (birth.restored||movingFlight||acquiredFarmFlight)&&(!home||!homeRequestCurrent(home,peer))){
          home=moving&&homeRecordCurrent(moving,peer)?moving.sourceRequest:
            !peer&&arrived?.actorId===birth.workerActor?arrived.sourceHome.reference.sourceRequest:null;
        }else if(!homeRequestCurrent(home,peer))return false;
        if(!home||home.raidSpawnSequence!==birth.raidSpawnSequence||
           home.bodyId!==birth.workerBody||home.requestSequence<birth.sourceSequence)return false;
      }
      return animalCropMatchesRequest(r,actor.cropRequest);
    }
    const rec=actor.current;
    return sameStrikeApproach(r,rec?.cropBinding,rec?.issuedCrop?.terminal)&&farmBirthStrikeCurrent(r,actor);
  }
  function sameStrikeApproach(r,b,t){
    const source=b?.reference;
    return source?.kind===26&&source.purpose===r.purpose&&b.assignmentSequence===r.routeAssignment&&source.worldBoundary.ticket===r.routeTicket&&
      source.endTime<=r.worldBoundary.effectiveTime&&t&&['x','z','phase'].every(k=>r[k]===t[k])&&
      ['bodyId','targetId','centerId','slot','generation','radius','requestSequence','targetX','targetZ','centerX','centerZ'].every(k=>r[k]===source[k]);
  }
  function liveCenterFlightHome(birth){
    const peer=actors.get(birth?.workerActor),proof=peer?.homeProof,r=proof?.reference,q=r?.sourceRequest;
    return q&&homeRecordCurrent(r,peer)&&r.bodyId===birth.workerBody&&q.raidSpawnSequence===birth.raidSpawnSequence&&
      q.requestSequence>=birth.sourceSequence?proof:null;
  }
  function installAnimalCrop(boundary,input){
    const proof=copyNativeAnimalCropAttestation(input,input?.reference?.kind),r=proof.reference,p=proof.preparedReference;
    const actor=actors.get(r.actorId),rec=actor?.current,e=rec?.issuedCrop;
    if(closed||!clock||clock.nativeSession!==r.worldBoundary.nativeSession||r.worldBoundary.authorityEpoch!==authorityEpoch||
       !sameNativeWorldBoundary(boundary,r.worldBoundary)||boundary.effectiveTime!==clock.committedThrough||
       proof.assignmentSequence!==actor?.latestSequence||proof.assignmentSequence!==r.sourceControlSequence+1||
       proof.assignmentSequence>clock.intentSequence||!rec||active.get(r.actorId)!==rec||e?.kind!==r.kind||
       (!r.restore&&(r.slot!==rec.handle?.slot||r.generation!==rec.handle?.generation))||rec.cropBinding?.reference.kind===r.kind)
      throw Error('Crop acquisition lacks its issued assignment');
    if(r.kind===26){
      if(actor.state!==1||!animalCropMatchesRequest(r,actor.cropRequest)||!sameNativeWorldBoundary(e.worldBoundary,boundary)||
         !sameNativeWorldBoundary(e.preparedWorldBoundary,p.worldBoundary)||e.endTime!==r.endTime||e.preparedEndTime!==p.endTime)
        throw Error('Crop route acquisition changed its prepared program');
    }else if(r.restore){
      if(actor.state!==2||rec.handle||!animalCropMatchesRequest(r,actor.cropRequest)||!sameRestoredAnimalStrike(e.restore,r.restore)||
         e.ticket!==boundary.ticket||e.preparedTicket!==p.worldBoundary.ticket||e.preparedAt!==p.worldBoundary.effectiveTime||
         e.attackId!==proof.attackId||e.endTime!==r.endTime)
        throw Error('Restored crop strike acquisition changed its saved action');
    }else{
      const route=rec.cropBinding,prev=route?.reference;
      if(actor.state!==2||prev?.kind!==26||route.assignmentSequence!==r.routeAssignment||prev.worldBoundary.ticket!==r.routeTicket||
         !['actorId','bodyId','targetId','clip','duration','generation','routeTicket','routeAssignment','phase','x','z','yaw','targetX','targetZ','endTime'].every(k=>e[k]===r[k])||
         !['slot','requestSequence','centerId','centerX','centerZ','radius'].every(k=>r[k]===prev[k])||
         e.ticket!==boundary.ticket||e.preparedTicket!==p.worldBoundary.ticket||e.preparedAt!==p.worldBoundary.effectiveTime||
         proof.attackId!==e.attackId||!farmBirthStrikeCurrent(r,actor))
        throw Error('Crop strike acquisition changed its prepared action');
    }
    rec.cropBinding=proof;
    return proof;
  }
  function shieldCropStopMatches(record,stop){
    const ref=record?.cropBinding?.reference;
    const terminal=record?.issuedCrop?.terminal;
    const terminalCut=stop.removal&&!stop.running&&terminal&&['x','z','phase'].every(key=>terminal[key]===stop[key]);
    return !!ref&&ref.kind===26&&!ref.purpose&&ref.bodyId===stop.bodyId&&ref.targetId===stop.targetId&&
      ref.slot===stop.slot&&ref.generation===stop.generation&&record.assignmentSequence===stop.assignmentSequence&&
      ref.worldBoundary.ticket===stop.routeTicket&&ref.worldBoundary.nativeSession===stop.worldBoundary.nativeSession&&
      ref.worldBoundary.authorityEpoch===stop.worldBoundary.authorityEpoch&&
      ref.worldBoundary.effectiveTime<=stop.worldBoundary.effectiveTime&&
      (stop.worldBoundary.effectiveTime<ref.endTime||terminalCut)&&stop.phase>=ref.phase;
  }
  function shieldCropStopCurrent(stop,{revoked=false}={}){
    const owner=actors.get(stop.actorId),record=revoked?owner?.revoked:active.get(stop.actorId);
    if(!shieldCropStopMatches(record,stop))return false;
    return revoked?sameNativeShieldCropStop(record.nativeShieldCropStop,stop)&&record.revokedState===0&&record.safeUntil===stop.worldBoundary.effectiveTime:
      owner.current===record&&owner.state===1&&record.revokedSequence===undefined;
  }
  function shieldCropStopAtBoundary(boundary){
    for(const owner of actors.values()){
      const stop=owner.revoked?.nativeShieldCropStop;
      if(stop&&sameNativeWorldBoundary(stop.worldBoundary,boundary))return stop;
    }
    return null;
  }
  function shieldCropExpirySource(proof){
    if(proof.version===2){
      const last=cancelledCrop,ref=proof.reference,boundary=proof.worldBoundary;
      const retired=()=>!closed&&cancelledCrop===last&&!actors.size&&!active.size&&clock?.intentSequence===proof.revocation;
      if(!last||!retired()||last.sequence!==proof.revocation||last.at!==proof.hitAt||
         !sameNativeAnimalCropReference(ref,last.reference)||boundary.authorityEpoch!==authorityEpoch||
         boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough)return null;
      return Object.freeze({matches:previous=>sameNativeAnimalCropReference(previous,last.preparedReference)||
        sameNativeAnimalCropReference(previous,last.reference),retired});
    }
    const actor=actors.get(proof.actorId),last=finishedCrop,ref=last?.reference,request=actor?.cropRequest;
    const preparedSequence=proof.requestSequence??proof.completionSequence;
    if(closed||!clock||active.size||!ref||ref.kind!==27||ref.purpose!==proof.purpose||
       !['actorId','bodyId','targetId'].every(k=>ref[k]===proof[k])||
       last.attackId!==proof.attackId||ref.worldBoundary.ticket!==proof.strikeTicket||
       clock.intentSequence!==preparedSequence||proof.worldBoundary.authorityEpoch!==authorityEpoch||
       clock.nativeSession!==proof.worldBoundary.nativeSession||proof.worldBoundary.effectiveTime!==clock.committedThrough||
       ref.endTime>clock.committedThrough)return null;
    const matches=previous=>sameNativeAnimalCropReference(previous,last.preparedReference);
    if(proof.completionSequence!==undefined){
      if(actors.size||last.retiredSequence!==proof.completionSequence||last.retiredAt!==proof.worldBoundary.effectiveTime||
         !['x','z','yaw','phase'].every(k=>ref[k]===proof[k]))return null;
      return Object.freeze({matches,retired:()=>!closed&&finishedCrop===last&&!active.has(proof.actorId)});
    }
    if(actors.size!==1||!actor||actor.closed||actor.state!==6||actor.cropPredecessor!==ref||!request||
       actor.latestSequence!==proof.requestSequence||request.requestSequence!==proof.requestSequence||
       !['actorId','bodyId','targetId'].every(k=>request[k]===proof[k]))return null;
    return Object.freeze({matches,
      retired:()=>!closed&&finishedCrop===last&&actor.closed&&actor.state===5&&
        actor.latestSequence===proof.requestSequence+1&&!active.has(proof.actorId)});
  }
  function cropClockMatches(record,reference){
    const proof=record.cropBinding;
    return sameNativeAnimalCropReference(proof?.preparedReference,reference)||
      record.recoveredCrop===true&&sameNativeAnimalCropReference(proof?.reference,reference);
  }


  function verifyEncounterRetreatGo(source,proof,hit){
    const r=proof.reference,actor=actors.get(r.actorId),previous=actor?.revoked,cut=previous?.nativeEncounterExhaustion;
    return !!cut&&previous.revokedSequence===source.intent+1&&previous.safeUntil===source.at&&
      cut.hit===hit&&cut.spawn===source.spawn&&cut.worker===source.worker&&cut.workerBody===source.workerBody&&
      cut.workerAssignment===source.workerAssignment&&cut.restoredHit===source.restoredHit&&
      cut.animalBody===r.bodyId&&cut.assignment===source.approach.assignmentSequence&&
      sameNativeAnimalCropReference(previous.cropBinding?.reference,source.approach.reference)&&
      actor.encounterRetreatRequest===actor.cropRequest&&animalCropMatchesRequest(r,actor.cropRequest)&&
      ['x','z','yaw','phase'].every(key=>cut.first[key]===r[key])&&sequence===source.intent+3&&
      clock?.intentSequence===sequence&&clock.clockSequence===source.initialClock+2&&clock.committedThrough===source.at;
  }
  function encounterWorkerCurrent(source,animal,from){
    const peer=actors.get(source?.worker);
    if(!source||peer?.state!==0||peer.closed||peer.current)return false;
    const recovered=animal?.recoveredWorkerImpact;
    if(recovered)return peer.recoveredWorkerImpact===recovered&&source.worker===recovered.workerId&&
      source.workerBody===recovered.workerBody&&source.spawn===recovered.spawn&&recovered.impactAt<=from&&
      source.workerAssignment===recovered.workerAssignment&&
      source.restoredHit===(recovered.workerAssignment===undefined?recovered.hit:undefined);
    const impact=animal?.cropRequest?.restoredWorkerImpact;
    if(impact)return peer.restoredWorkerImpact===impact&&source.restoredHit===impact.hit&&
      source.workerAssignment===undefined&&source.worker===impact.actorId&&source.workerBody===impact.bodyId&&
      source.spawn===impact.spawn&&impact.at<=from;
    const birth=animal?.raidFlightBirth,home=peer.revoked,access=home?.sourceHomeRequest;
    return source.restoredHit===undefined&&source.worker===birth?.workerActor&&source.workerBody===birth.workerBody&&
      source.spawn===birth.raidSpawnSequence&&home?.revokedState===0&&home.assignmentSequence===source.workerAssignment&&
      home.safeUntil<from&&access?.bodyId===source.workerBody&&access.raidSpawnSequence===source.spawn;
  }
  function heldEncounterCropDraft(input,r,actor){
    const draft=input,approach=actor?.current?.cropBinding;
    if(!draft||draft.version!==1||!r||r.kind!==26||r.purpose!=='retreat'||!approach||approach.reference.purpose!=='center'||
       !sameNativeAnimalCropReference(r,draft.reference)||
       !sameNativeAnimalCropReference(approach.reference,draft.approach?.reference)||
       !sameNativeAnimalCropReference(approach.preparedReference,draft.approach?.preparedReference)||
       approach.assignmentSequence!==draft.approach?.assignmentSequence||actor.state!==1||active.get(r.actorId)!==actor.current||
       r.bodyId!==approach.reference.bodyId||r.radius!==approach.reference.radius||r.actorId!==approach.reference.actorId||
       draft.intent!==sequence||r.requestSequence!==sequence+2||r.sourceControlSequence!==sequence+2||
       draft.initialClock!==clock?.clockSequence||r.worldBoundary.effectiveTime!==clock?.committedThrough||
       !(draft.at>r.worldBoundary.effectiveTime&&draft.at-r.worldBoundary.effectiveTime<=.020000001&&draft.at<approach.reference.endTime)||
       !encounterWorkerCurrent(draft,actor,r.worldBoundary.effectiveTime))return false;
    return true;
  }
  function admitAnimalCrop(input,{preparingWorldBoundary=null,encounterRetreatDraft=null}={}){
    const r=copyNativeAnimalCropReference(input,input?.kind),actor=actors.get(r.actorId);
    const live=()=>!closed&&!!clock&&actor&&!actor.closed&&actors.get(r.actorId)===actor&&clock.nativeSession===r.worldBoundary.nativeSession&&r.worldBoundary.authorityEpoch===authorityEpoch;
    const current=()=>!!(live()&&actor.current&&active.get(r.actorId)===actor.current&&actor.state===(r.kind===26?1:2)&&
      cropClockMatches(actor.current,r));
    const pending=()=>!!(live()&&sequence>=r.sourceControlSequence&&clock.committedThrough>=r.worldBoundary.effectiveTime&&
      sameNativeWorldBoundary(preparingWorldBoundary,r.worldBoundary)&&actor.state===(r.kind===26||r.restore?6:1)&&sameCropSource(r,actor));
    const draft=()=>!!(live()&&encounterRetreatDraft&&sameNativeWorldBoundary(preparingWorldBoundary,r.worldBoundary)&&heldEncounterCropDraft(encounterRetreatDraft,r,actor));
    if(!current()&&!pending()&&!draft()){
      const stopped=liveWaveWaiting.get(r.actorId),previous=stopped?.revokedWaveApproach;
      if(!closed&&previous&&r.kind===27&&!r.restore&&sameNativeWorldBoundary(preparingWorldBoundary,r.worldBoundary)&&
         r.worldBoundary.authorityEpoch===authorityEpoch&&r.worldBoundary.nativeSession===clock?.nativeSession&&
         r.worldBoundary.ticket>r.routeTicket&&r.worldBoundary.effectiveTime<=stopped.at&&
         r.sourceControlSequence>=r.routeAssignment&&r.sourceControlSequence<previous.sequence&&
         sameStrikeApproach(r,previous.binding,previous.terminal))
        throw Object.assign(Error('Wave target was lost before the prepared strike'),{code:'native-route-admission-obsolete'});
      throw Error('Animal crop preparation lacks its current native source');
    }
    const matchesCenterRuinProof=(record,proof)=>{
      const own=record.cropBinding;
      return own.attackId===proof.attackId&&own.assignmentSequence===proof.assignmentSequence&&
        (sameNativeAnimalCropReference(r,proof.preparedReference)||record.recoveredCrop&&sameNativeAnimalCropReference(r,proof.reference))&&
        sameNativeAnimalCropReference(own.reference,proof.reference)&&sameNativeAnimalCropReference(own.preparedReference,proof.preparedReference);
    };
    return Object.freeze({reference:r,isCurrent:current,isPrepared:()=>current()||pending()||draft(),
      matchesCenterRuinOwner:proof=>current()&&matchesCenterRuinProof(actor.current,proof),
      matchesCenterRuinRetirement(proof,at,sequence){
        return this.completedCohortRetreatAt(at)&&actor.revoked.revokedAt===at&&actor.revoked.revokedSequence>sequence&&
          matchesCenterRuinProof(actor.revoked,proof);
      },
      matchesCenterRuinStrikeCompletion(proof,at,sequence){
        const finished=finishedCohortCrops.get(r.actorId),revoked=actor.revoked;
        return r.kind===27&&(r.purpose==='center'||r.purpose===undefined)&&cropCohortBodies.get(r.actorId)===r.bodyId&&this.isRevoked()&&
          actor.closed&&!actors.has(r.actorId)&&revoked.revokedState===5&&revoked.revokedAt===at&&
          revoked.revokedSequence>sequence&&revoked.revokedSequence<=clock.intentSequence&&clock.committedThrough===at&&
          finished?.retiredSequence===revoked.revokedSequence&&finished.retiredAt===at&&
          matchesCenterRuinProof(revoked,proof);
      },
      relinquishedWaveApproach(ruin){
        if(r.kind!==26||r.purpose!=='center'||cropCohortBodies.get(r.actorId)!==r.bodyId||!this.isRevoked())return false;
        const record=actor.revoked,cut=ruin.boundary.effectiveTime;
        const stop=record.waveCollapseStop??record.cropReservationStop;
        if(!stop||stop.bodyId!==r.bodyId||stop.at!==record.safeUntil||record.safeUntil>cut||
           record.revokedSequence>ruin.intent||ruin.intent>clock.intentSequence||clock.committedThrough<cut)return false;
        if(liveWaveWaiting.get(r.actorId)===stop)
          return ruin.waiting?.bodies.some(row=>row.actorId===r.actorId&&row.bodyId===r.bodyId&&row.at===stop.poseAt);
        const next=actors.get(r.actorId),request=next?.cropRequest;
        return next?.state===6&&!next.current&&request?.bodyId===r.bodyId&&request.requestSequence===next.latestSequence&&
          request.requestSequence<=ruin.intent&&(record.cropReservationStop?request===stop.request:
            record.revokedSequence<request.requestSequence&&waveStopAllows(stop,request))&&
          ruin.pendingRoutes?.some(row=>row.actorId===r.actorId&&row.requestSequence===request.requestSequence);
      },
      matchesCenterRuinPriorStrike({proof,at}){
        const finished=finishedCohortCrops.get(r.actorId),revoked=actor.revoked;
        return r.kind===27&&this.isRevoked()&&actor.closed&&!actors.has(r.actorId)&&
          finished?.retiredSequence===revoked.revokedSequence&&finished.retiredAt===at&&matchesCenterRuinProof(revoked,proof);
      },
      isRevoked(){
        const record=actor?.revoked,proof=record?.cropBinding;
        if(closed||clock?.nativeSession!==r.worldBoundary.nativeSession||r.worldBoundary.authorityEpoch!==authorityEpoch||
           !proof||record.revokedSequence<=proof.assignmentSequence||!cropClockMatches(record,r))return false;
        const ref=proof.reference;
        return ref.kind===27||ref.kind===26&&ref.purpose!=='retreat'&&record.revokedState===5||
          ref.purpose==='retreat'&&record.safeUntil>=ref.endTime||
          !!(record.nativeEncounterExhaustion||record.nativeShieldCropStop||record.waveCollapseStop||record.cropReservationStop);
      },
      hasPendingCropSuccessor(at,requestSequence){
        if(!this.isRevoked())return false;
        const record=actor.revoked,old=record.cropBinding.reference,successor=actors.get(r.actorId),request=successor?.cropRequest;
        return old.kind===27&&record.safeUntil<=at&&successor?.state===6&&!successor.current&&
          successor.cropPredecessor===old&&request?.bodyId===old.bodyId&&request.requestSequence===successor.latestSequence&&
          (requestSequence===undefined||request.requestSequence===requestSequence&&record.revokedSequence<requestSequence)&&
          request.requestSequence<=clock.intentSequence;
      },
      canYieldToCropRoute(next,at){
        return next.kind===26&&next.actorId===r.actorId&&
          next.sourceControlSequence<=clock.intentSequence&&next.worldBoundary.effectiveTime<=clock.committedThrough&&
          this.hasPendingCropSuccessor(at,next.requestSequence)&&sameCropSource(next,actors.get(r.actorId));
      },
      canYieldToCropStrike(strike,at){
        return r.kind===26&&current()&&strike.kind===27&&!strike.restore&&
          strike.worldBoundary.authorityEpoch===r.worldBoundary.authorityEpoch&&
          strike.worldBoundary.nativeSession===r.worldBoundary.nativeSession&&
          actor.current.cropBinding.reference.endTime<=at&&at<=strike.worldBoundary.effectiveTime&&
          strike.worldBoundary.effectiveTime<=clock.committedThrough&&
          strike.sourceControlSequence<=clock.intentSequence&&sameCropSource(strike,actor);
      },
      canQuiesceForRefugeReturn(next){
        const request=next?.sourceRequest,peer=request&&actors.get(request.actorId),retired=actor?.revoked;
        return r.purpose==='retreat'&&this.isRevoked()&&retired.safeUntil>=r.endTime&&!active.has(r.actorId)&&!actors.has(r.actorId)&&
          request?.version===2&&request.refugeSequence<retired.revokedSequence&&retired.revokedSequence<request.requestSequence&&
          r.actorId!==request.actorId&&r.bodyId!==request.bodyId&&peer?.pendingFarmArrivalRequest&&farmArrivalRequestCurrent(peer.pendingFarmArrivalRequest,peer)&&
          sameNativeFarmArrivalRequestReference(request,peer.pendingFarmArrivalRequest);
      },
      canQuiesceForHomeArrival(next,at){
        const retired=actor?.revoked,completed=finishedCrop,flight=completed?.flight,home=next?.sourceHome;
        // A successor request is not an acquired clock. It may keep the
        // retired strike's body only if both programs name this exact Home.
        const owner=actors.get(r.actorId),request=owner?.cropRequest;
        const pending=request&&completed&&flight&&owner.state===6&&!owner.current&&owner.cropPredecessor===completed.reference&&
          owner.raidFlightBirth===flight?.birth&&request.actorId===r.actorId&&request.bodyId===r.bodyId&&
          request.requestSequence===owner.latestSequence&&request.requestSequence>completed.retiredSequence&&
          request.requestSequence<=next?.sourceControlSequence;
        return r.kind===27&&(!r.purpose||r.purpose==='gate')&&!!flight&&!!home&&this.isRevoked()&&
          (!owner||pending)&&!active.has(r.actorId)&&
          completed?.reference===retired.cropBinding.reference&&completed.retiredSequence===retired.revokedSequence&&
          retired.safeUntil>=completed.reference.endTime&&retired.safeUntil<=next?.worldBoundary.effectiveTime&&
          next.worldBoundary.effectiveTime<=at&&retired.revokedSequence<=next.sourceControlSequence&&
          next.sourceControlSequence<=clock.intentSequence&&flight.home===liveCenterFlightHome(flight.birth)&&
          home.assignmentSequence===flight.home.assignmentSequence&&
          sameNativeHomeRouteReference(home.reference,flight.home.reference)&&
          sameNativeHomeRouteReference(home.preparedReference,flight.home.preparedReference);
      },
      retiredCohortPeerAt(next){
        if(!next||next.actorId===r.actorId||next.bodyId===r.bodyId||
           cropCohortBodies.get(r.actorId)!==r.bodyId||cropCohortBodies.get(next.actorId)!==next.bodyId||!this.isRevoked())return null;
        const retired=actor.revoked,source=retired.cropBinding.reference;
        const stopped=retired.waveCollapseStop??retired.waveCropLossStop??retired.cropReservationStop;
        const ended=(source.kind===27||source.purpose==='retreat'&&retired.revokedState===5&&actor.closed)&&retired.safeUntil>=source.endTime;
        // The stop keeps a body at its cut, but the buffer for its old route
        // can leave the active packet once a peer's prepared packet omits it.
        return (ended||stopped?.bodyId===r.bodyId&&stopped.at===retired.safeUntil)&&
          next.worldBoundary.authorityEpoch===authorityEpoch&&next.worldBoundary.nativeSession===clock.nativeSession&&
          next.sourceControlSequence<=sequence&&
          sameCropSource(next,actors.get(next.actorId))?retired.safeUntil:null;
      },
      canQuiescePastCohortRetirement(next,at){
        const retiredAt=this.retiredCohortPeerAt(next);
        // The accepted revocation can reject a packet before its clock arrives.
        // Taking a hold still requires the clock to cover both owners.
        return retiredAt!==null&&retiredAt<at&&
          Math.max(actor.revoked.revokedSequence,next.sourceControlSequence)<=clock.intentSequence&&
          next.worldBoundary.effectiveTime>=retiredAt&&next.worldBoundary.effectiveTime<=at;
      },
      completedCohortRetreatAt(at){
        return r.purpose==='retreat'&&cropCohortBodies.get(r.actorId)===r.bodyId&&this.isRevoked()&&
          actor.closed&&!actors.has(r.actorId)&&actor.revoked.revokedState===5&&
          actor.revoked.safeUntil>=r.endTime&&actor.revoked.safeUntil<=at&&
          actor.revoked.revokedSequence<=clock.intentSequence&&clock.committedThrough>=at;
      },
      canQuiesceFor(next){
        const record=actor?.revoked,last=record?.cropBinding,successor=actors.get(r.actorId);
        const reservationStop=record?.cropReservationStop;
        if(reservationStop&&this.isRevoked())return next?.kind===26&&next.purpose===r.purpose&&
          successor?.state===6&&!successor.current&&successor.cropRequest===reservationStop.request&&
          record.revokedSequence===next.requestSequence&&next.sourceControlSequence<=clock.intentSequence&&
          reservationStop.at<=next.worldBoundary.effectiveTime&&next.worldBoundary.effectiveTime<=clock.committedThrough&&
          sameCropSource(next,successor);
        const stopped=record?.waveCollapseStop??record?.waveCropLossStop;
        if(stopped&&this.isRevoked())return stopped.bodyId===r.bodyId&&stopped.at===record.safeUntil&&
          next?.kind===26&&waveStopAllows(stopped,next)&&next.actorId===r.actorId&&next.bodyId===r.bodyId&&
          successor?.state===6&&!successor.current&&record.revokedSequence<successor.cropRequest?.requestSequence&&
          record.revokedSequence<=clock.intentSequence&&next.sourceControlSequence<=clock.intentSequence&&
          stopped.at<next.worldBoundary.effectiveTime&&next.worldBoundary.effectiveTime<=clock.committedThrough&&
          sameCropSource(next,successor);
        if(record?.nativeEncounterExhaustion&&last?.reference.purpose==='center')return cropClockMatches(record,r)&&successor?.state===6&&
          successor.encounterRetreatRequest===successor.cropRequest&&next?.kind===26&&next.purpose==='retreat'&&animalCropMatchesRequest(next,successor.cropRequest);
        return last?.reference.kind===27&&cropClockMatches(record,r)&&
          successor?.state===6&&successor.cropPredecessor===last.reference&&next?.kind===26&&
          animalCropMatchesRequest(next,successor.cropRequest);
      },
      get routeRecord(){return current()?(r.kind===26?actor.current:actor.current.cropStrikeRecord):null;},
      get executionEpoch(){return current()?actor.current.cropBinding.reference.worldBoundary.effectiveTime:null;},
      get executionEnd(){return current()?actor.current.cropBinding.reference.endTime:null;}});
  }

  let retiredRefuge=null,cancelledCrop=null,retiredFarmBirthRetreat=null;
  function waveStopAllows(stop,request){
    if(request.purpose==='retreat')return true;
    if(stop.retreatOnly)return false;
    // A collapsed site invalidates its lease, not the body's right to
    // approach another destination. The caller verifies the exact pose.
    return !stop.collapse||!!stop.lostCenter&&!request.restore&&
      request.targetId!==stop.lostCenter&&request.centerId!==stop.lostCenter&&
      (request.purpose==='center'||request.purpose===undefined);
  }
  function accept(event){
    if(closed)throw Error('Native route control is closed');
    if(event?.authorityEpoch!==authorityEpoch){counters.oldEpoch++;return false;}
    if(event.protocolVersion!==2||!eventTypes.has(event.type)||!id(event.actorId)||
       event.sequence!==sequence+1||!Number.isFinite(event.effectiveTime)||
       event.effectiveTime<effectiveTime)
      throw Error('Invalid native route control order or time');
    const assigned=['RouteAssigned','RouteReplaced'].includes(event.type),
      revoked=event.revokedRouteHandle??null,handle=event.routeHandle??null;
    if(revoked&&!validHandle(revoked,authorityEpoch)||
       handle&&!validHandle(handle,authorityEpoch)||assigned&&!handle||
       !assigned&&event.type!=='IntentChanged'&&handle||
        ['RouteInvalidated','RouteCompleted','RouteReplaced'].includes(event.type)&&!revoked||
        clock&&handle&&handle.session!==clock.nativeSession)
      throw Error('Invalid native route transition identity');
    const farmArrival=event.nativeFarmArrival===undefined?null:copyNativeFarmArrivalRouteAttestation(event.nativeFarmArrival);
    if(farmArrival&&(event.type!=='RouteAssigned'||event.state!==1||revoked||event.taskId||event.targetId||[event.taskRequest,event.actionRequest,event.homeRequest,event.initialIdleRequest,event.idleStrollRequest,event.farmArrivalRequest,event.idleCycle,event.idleCycleNext,event.nativeIdleStroll].some(v=>v!==undefined&&v!==null)||farmArrival.reference.actorId!==event.actorId||farmArrival.assignmentSequence!==event.sequence||farmArrival.reference.sourceControlSequence!==event.sequence-1||farmArrival.reference.worldBoundary.authorityEpoch!==authorityEpoch||farmArrival.reference.worldBoundary.effectiveTime!==event.effectiveTime||!sameHandle(farmArrival.reference.expectedRouteHandle,handle)))throw Error('Native farm arrival event conflicts with its issued assignment');
    const stroll=event.nativeIdleStroll?copyNativeIdleStrollAttestation(event.nativeIdleStroll):null;
    if(stroll&&(!assigned||event.state!==1||event.taskId||event.targetId||event.taskRequest||event.actionRequest||event.homeRequest||event.initialIdleRequest||event.idleStrollRequest||event.farmArrivalRequest||event.idleCycle||event.idleCycleNext||stroll.reference.actorId!==event.actorId||stroll.assignmentSequence!==event.sequence||stroll.reference.sourceControlSequence!==event.sequence-1||stroll.reference.worldBoundary.authorityEpoch!==authorityEpoch||stroll.reference.worldBoundary.effectiveTime!==event.effectiveTime||!sameHandle(stroll.reference.expectedRouteHandle,handle)))throw Error('Native Idle stroll event conflicts with its issued assignment');
    const taskRequest=event.state===6&&event.taskRequest?copyNativeTaskRequestReference(event.taskRequest):null;
    const actionRequest=event.state===6&&event.actionRequest?copyNativeTaskActionRestoreReference(event.actionRequest):null;
    const homeRequest=event.state===6&&event.homeRequest?copyNativeHomeRequestReference(event.homeRequest):null;
    const initialIdleRequest=event.state===6&&event.initialIdleRequest?copyNativeInitialIdleRequestReference(event.initialIdleRequest):null;
    const idleStrollRequest=event.state===6&&event.idleStrollRequest?copyNativeIdleStrollRequestReference(event.idleStrollRequest):null;
    const farmArrivalRequest=event.state===6&&event.farmArrivalRequest?copyNativeFarmArrivalRequestReference(event.farmArrivalRequest):null;
    if(event.farmArrivalRequest&&!farmArrivalRequest||farmArrivalRequest&&(event.type!=='IntentChanged'||handle||revoked||taskRequest||actionRequest||homeRequest||initialIdleRequest||idleStrollRequest||event.idleCycle||event.idleCycleNext||farmArrivalRequest.actorId!==event.actorId||event.taskId!==null&&event.taskId!==0||event.targetId!==null&&event.targetId!==0||farmArrivalRequest.requestSequence!==event.sequence||farmArrivalRequest.requestedAt!==event.effectiveTime||farmArrivalRequest.authorityEpoch!==authorityEpoch||clock&&farmArrivalRequest.nativeSession!==clock.nativeSession))throw Error('Native farm arrival request event identity mismatch');
    if(event.idleStrollRequest&&!idleStrollRequest||idleStrollRequest&&(event.type!=='IntentChanged'||handle||revoked||taskRequest||actionRequest||homeRequest||initialIdleRequest||event.idleCycle||event.idleCycleNext||idleStrollRequest.actorId!==event.actorId||event.taskId!==null&&event.taskId!==0||event.targetId!==null&&event.targetId!==0||idleStrollRequest.requestSequence!==event.sequence||idleStrollRequest.requestedAt!==event.effectiveTime||idleStrollRequest.authorityEpoch!==authorityEpoch||clock&&idleStrollRequest.nativeSession!==clock.nativeSession))throw Error('Native restored stroll request event identity mismatch');
    if(event.initialIdleRequest&&!initialIdleRequest||initialIdleRequest&&(event.type!=='IntentChanged'||handle||revoked||taskRequest||actionRequest||homeRequest||initialIdleRequest.actorId!==event.actorId||event.taskId!==null&&event.taskId!==0||event.targetId!==null&&event.targetId!==0||initialIdleRequest.requestSequence!==event.sequence||initialIdleRequest.requestedAt!==event.effectiveTime||initialIdleRequest.authorityEpoch!==authorityEpoch||clock&&initialIdleRequest.nativeSession!==clock.nativeSession))throw Error('Native initial Idle request event identity mismatch');
    if(event.homeRequest&&!homeRequest||homeRequest&&(taskRequest||actionRequest||homeRequest.actorId!==event.actorId||event.taskId!==null&&event.taskId!==0||event.targetId!==null&&event.targetId!==0||homeRequest.requestSequence!==event.sequence||homeRequest.requestedAt!==event.effectiveTime||homeRequest.authorityEpoch!==authorityEpoch||clock&&homeRequest.nativeSession!==clock.nativeSession))throw Error('Native Home request event identity mismatch');
    if(event.actionRequest&&!actionRequest||taskRequest&&actionRequest||actionRequest&&(actionRequest.actorId!==event.actorId||actionRequest.taskId!==event.taskId||actionRequest.targetId!==event.targetId||actionRequest.requestSequence!==event.sequence||actionRequest.requestedAt!==event.effectiveTime||actionRequest.authorityEpoch!==authorityEpoch||clock&&actionRequest.nativeSession!==clock.nativeSession))throw Error('Native action request event identity mismatch');
    if(taskRequest&&(taskRequest.actorId!==event.actorId||taskRequest.taskId!==event.taskId||taskRequest.targetId!==event.targetId||taskRequest.requestSequence!==event.sequence||taskRequest.requestedAt!==event.effectiveTime||taskRequest.requestHandle.authorityEpoch!==authorityEpoch||clock&&taskRequest.requestHandle.session!==clock.nativeSession))throw Error('Native request event identity mismatch');
    const idleCycle=event.idleCycle===undefined?null:copyNativeIdleCycleAttestation(event.idleCycle),idleCycleNext=event.idleCycleNext===undefined?null:copyNativeIdleCycleNextRequest(event.idleCycleNext);
    const cycleFromStroll=!!idleCycle&&idleCycle.reference.sourceCycleSequence===0&&isNativeIdleStrollArrivalSource(idleCycle.reference.sourceBody),cycleFromFarm=!!idleCycle&&idleCycle.reference.sourceCycleSequence===0&&idleCycle.reference.sourceBody.kind==='native-farm-arrival-idle-source',cycleFromRoute=cycleFromStroll||cycleFromFarm;
    if((idleCycle||idleCycleNext)&&(event.type!==(cycleFromRoute?'RouteCompleted':'IntentChanged')||event.state!==7||handle||(cycleFromRoute?!revoked:!!revoked)||event.taskId!==null&&event.taskId!==0||event.targetId!==null&&event.targetId!==0||event.taskRequest||event.actionRequest||event.homeRequest||event.initialIdleRequest||event.idleStrollRequest||event.farmArrivalRequest||idleCycle&&idleCycleNext))throw Error('Native Idle cycle event conflicts with another owner');
    if(idleCycle&&(idleCycle.reference.actorId!==event.actorId||idleCycle.cycleSequence!==event.sequence||idleCycle.reference.sourceControlSequence!==event.sequence-1||idleCycle.reference.worldBoundary.effectiveTime!==event.effectiveTime||idleCycle.reference.worldBoundary.authorityEpoch!==authorityEpoch||clock&&idleCycle.reference.worldBoundary.nativeSession!==clock.nativeSession))throw Error('Native Idle cycle acquisition identity mismatch');
    if(idleCycleNext&&(idleCycleNext.sourceCycle.reference.actorId!==event.actorId||idleCycleNext.requestSequence!==event.sequence||idleCycleNext.requestedAt!==event.effectiveTime||idleCycleNext.sourceCycle.reference.worldBoundary.authorityEpoch!==authorityEpoch||clock&&idleCycleNext.sourceCycle.reference.worldBoundary.nativeSession!==clock.nativeSession))throw Error('Native Idle cycle successor identity mismatch');
    const current=active.get(event.actorId);
    if(current&&revoked&&!sameHandle(current.handle,revoked))
      throw Error('Native route revocation does not match the active version');
    if(current&&assigned&&!revoked)
      throw Error('Native route assignment omitted the previous revocation');
    const shieldStop=event.nativeShieldCropStop===undefined?null:copyNativeShieldCropStop(event.nativeShieldCropStop);
    if((!!shieldStop)!==(event.nativeShieldCropPolygon!==undefined)||shieldStop&&(!id(event.nativeShieldCropPolygon)||
       event.actorId!==shieldStop.actorId||event.type!=='RouteInvalidated'||event.state!==0||
       !current||assigned||handle||!revoked||event.taskId||event.targetId!==shieldStop.targetId||
       event.effectiveTime!==shieldStop.worldBoundary.effectiveTime||!shieldCropStopCurrent(shieldStop)))
      throw Error('Native Shield stop lacks its current route or revocation');

    let collapsedApproach=null;
    if(event.waveApproachCut!==undefined){
      const cut=event.waveApproachCut,pending=cut?.requestSequence!==undefined;
      const owner=pending?actors.get(event.actorId):null;
      const prior=pending?owner?.cropRequest:current?.cropBinding?.reference;
      const exact=pending?
        event.type==='IntentChanged'&&!current&&!revoked&&owner?.state===6&&id(cut.requestSequence)&&
          owner.latestSequence===cut.requestSequence&&prior?.requestSequence===cut.requestSequence&&
          prior.nativeSession===clock?.nativeSession&&!cut.handle&&cut.assignmentSequence===undefined&&cut.poseAt===cut.from&&
          ['x','z','yaw','phase'].every(key=>cut[key]===prior[key]):
        event.type==='RouteInvalidated'&&!!revoked&&prior?.kind===26&&
          prior.worldBoundary.nativeSession===clock?.nativeSession&&current.assignmentSequence===cut?.assignmentSequence&&
          cut.handle&&sameHandle(revoked,cut.handle);
      const hit=cut&&finishedCohortCrops.get(cut.hitter),strike=hit?.reference;
      if(!cut||cut.version!==1||!exact||event.state!==5||event.taskId||
         cut.hitter===event.actorId||event.pendingAnimalCrop||event.nativeAnimalCrop||event.nativeEncounterExhaustion||shieldStop||handle||
         prior.purpose!=='center'||prior.actorId!==event.actorId||prior.bodyId!==cut.bodyId||event.targetId!==prior.targetId||
         cropCohortBodies.get(prior.actorId)!==prior.bodyId||cropCohortBodies.get(strike?.actorId)!==strike?.bodyId||
         strike?.kind!==27||strike.purpose!=='center'||strike.targetId!==prior.targetId||hit.attackId!==cut.attackId||
         hit.retiredAt!==event.effectiveTime||hit.retiredSequence>=event.sequence||strike.endTime<=cut.from||strike.endTime>cut.at||
         cut.from!==clock?.committedThrough||cut.at!==event.effectiveTime||!(cut.at>cut.from&&cut.at-cut.from<=.020000001)||
         cut.poseAt!==cut.at&&cut.poseAt!==cut.from||
         ![cut.x,cut.z,cut.yaw,cut.phase,cut.exitX,cut.exitZ].every(Number.isFinite)||cut.phase<prior.phase||
         liveWaveWaiting.has(prior.actorId))throw Error('Wave collapse wait did not continue an exact acquired approach');
      collapsedApproach={actorId:event.actorId,bodyId:prior.bodyId,radius:prior.radius,at:cut.at,poseAt:cut.poseAt,
        x:cut.x,z:cut.z,yaw:cut.yaw,phase:cut.phase,exitX:cut.exitX,exitZ:cut.exitZ,collapse:true,lostCenter:prior.targetId,
        ...(!pending?{revokedWaveApproach:{binding:current.cropBinding,terminal:current.issuedCrop.terminal,sequence:event.sequence}}:{})};
    }
    let cropLossWait=null;
    if(event.waveCropLoss!==undefined){
      const cut=event.waveCropLoss,pending=cut?.requestSequence!==undefined;
      const request=actors.get(event.actorId)?.cropRequest;
      const prior=pending?request:current?.cropBinding?.reference;
      const center=liveWaveCenters.get(event.actorId);
      const exact=pending?
        event.type==='IntentChanged'&&!current&&!revoked&&request?.requestSequence===cut.requestSequence&&
          actors.get(event.actorId).latestSequence===cut.requestSequence&&request.nativeSession===clock?.nativeSession&&
          !cut.handle&&cut.assignmentSequence===undefined&&['x','z','yaw','phase'].every(key=>cut[key]===request[key]):
        event.type==='RouteInvalidated'&&!!revoked&&prior?.kind===26&&
          prior.worldBoundary.nativeSession===clock?.nativeSession&&current.assignmentSequence===cut?.assignmentSequence&&
          cut.handle&&sameHandle(revoked,cut.handle)&&cut.phase>=prior.phase;
      if(!cut||cut.version!==1||!exact||!center||collapsedApproach||event.state!==5||event.taskId||handle||
         event.pendingAnimalCrop||event.nativeAnimalCrop||event.nativeEncounterExhaustion||shieldStop||
         prior.purpose||prior.shieldPolygon||prior.bodyId!==cut.bodyId||prior.actorId!==event.actorId||
         event.targetId!==prior.targetId||cut.actorId!==event.actorId||cropCohortBodies.get(cut.actorId)!==cut.bodyId||
         cut.event!==lastCropWaveSpawn||cut.radius!==prior.radius||cut.at!==event.effectiveTime||
         cut.at<clock?.committedThrough||liveWaveWaiting.has(cut.actorId)||
         ![cut.x,cut.z,cut.yaw,cut.phase,cut.exitX,cut.exitZ].every(Number.isFinite))
        throw Error('Crop loss did not continue the exact waiting body');
      // A prepared strike can arrive after a peer has destroyed its crop.
      // Keep the proof of that exact revoked approach until the body moves on.
      cropLossWait={...center,actorId:cut.actorId,bodyId:cut.bodyId,radius:cut.radius,at:cut.at,
        ...(!pending?{revokedWaveApproach:{binding:current.cropBinding,terminal:current.issuedCrop.terminal,sequence:event.sequence}}:{}),
        x:cut.x,z:cut.z,yaw:cut.yaw,phase:cut.phase,exitX:cut.exitX,exitZ:cut.exitZ};
    }
    if(event.waveRetreatCut!==undefined){
      const cut=event.waveRetreatCut,prior=current?.cropBinding?.reference,blocker=liveWaveWaiting.get(cut?.blocker);
      if(!cut||cut.version!==1||collapsedApproach||cropLossWait||event.type!=='RouteInvalidated'||event.state!==5||
         event.taskId||event.targetId||event.pendingAnimalCrop||event.nativeAnimalCrop||event.nativeEncounterExhaustion||shieldStop||
         !revoked||handle||prior?.kind!==26||prior.purpose!=='retreat'||prior.actorId!==event.actorId||
         prior.actorId!==cut.actorId||prior.bodyId!==cut.bodyId||prior.slot!==cut.slot||prior.generation!==cut.generation||
         current.assignmentSequence!==cut.assignmentSequence||!sameHandle(current.handle,revoked)||
         cropCohortBodies.get(event.actorId)!==prior.bodyId||cut.blocker===event.actorId||!blocker?.collapse||
         cropCohortBodies.get(cut.blocker)!==cut.blockerBody||blocker.bodyId!==cut.blockerBody||
         blocker.at!==event.effectiveTime||cut.at!==event.effectiveTime||cut.at>=prior.endTime||
         !clock||cut.at<clock.committedThrough||cut.contact<cut.at||cut.radius!==prior.radius||
         ![cut.x,cut.z,cut.yaw,cut.phase,cut.contact].every(Number.isFinite)||cut.phase<prior.phase||
         prior.targetX!==cut.exitX||prior.targetZ!==cut.exitZ||liveWaveWaiting.has(event.actorId))
        throw Error('Wave retreat stop does not match its acquired route and stationary blocker');
      collapsedApproach={actorId:prior.actorId,bodyId:prior.bodyId,radius:prior.radius,at:cut.at,
        x:cut.x,z:cut.z,yaw:cut.yaw,phase:cut.phase,exitX:cut.exitX,exitZ:cut.exitZ,collapse:true};
    }

    const exhaustion=event.nativeEncounterExhaustion;
    if(exhaustion!==undefined){
      const owner=actors.get(event.actorId),route=current?.cropBinding?.reference;
      if(!exhaustion||exhaustion.version!==1||event.type!=='RouteInvalidated'||event.state!==0||handle||assigned||!revoked||
         event.actorId!==exhaustion.animal||event.targetId!==route?.targetId||event.taskId||route?.kind!==26||route.purpose!=='center'||
         !sameHandle(revoked,exhaustion.handle)||exhaustion.assignment!==current.assignmentSequence||exhaustion.animalBody!==route.bodyId||
         !encounterWorkerCurrent(exhaustion,owner,exhaustion.from)||
         exhaustion.at!==event.effectiveTime||exhaustion.from!==clock?.committedThrough||
         !(exhaustion.from<exhaustion.at)||exhaustion.at-exhaustion.from>.021||!id(exhaustion.hit)||
         exhaustion.hit<=(owner?.recoveredWorkerImpact?.hit??exhaustion.restoredHit??exhaustion.spawn)||
         ![exhaustion.x,exhaustion.z,exhaustion.yaw,exhaustion.phase,exhaustion.exit?.x,exhaustion.exit?.z].every(Number.isFinite)||
         !exhaustion.first||!['x','z','yaw','phase','distance'].every(key=>Number.isFinite(exhaustion.first[key]))||
         exhaustion.first.distance<=0||Math.abs(exhaustion.first.distance-(exhaustion.at-exhaustion.from)*3.8)>1e-10||
         Math.hypot(exhaustion.first.x-exhaustion.x,exhaustion.first.z-exhaustion.z)>exhaustion.first.distance+1e-10||
         Math.abs(exhaustion.first.phase-exhaustion.phase-(exhaustion.at-exhaustion.from))>1e-10||
         exhaustion.phase<route.phase||exhaustion.at>=route.endTime||event.pendingAnimalCrop||event.nativeAnimalCrop)
        throw Error('Worker encounter exhaustion lacks its exact live approach and held worker');
    }
    const successor=event.pendingAnimalCrop==null?null:copyPendingAnimalCrop(event.pendingAnimalCrop);
    if(event.barrierTransition!==undefined&&
       (!['gate','wall','center'].includes(successor?.purpose)||!event.pendingAnimalCrop.previousStrike))
      throw Error('Barrier handoff requires a pending successor');
    const contact=event.farmBirthContact;
    const birthApproach=event.farmBirthApproach;
    let farmBirthContact=null,farmBirthRetiredStop=null;
    if(contact!==undefined){
      const owner=actors.get(event.actorId),home=owner?.pendingHomeRequest,stop=owner?.revoked?.stopProof;
      if(!contact||!home||!homeRequestCurrent(home,owner)||!sameNativeHomeRequestReference(contact.home,home)||home.version!==2||
         !stop||!sameNativeWorldBoundary(stop.reference.worldBoundary,contact.world)||contact.world.effectiveTime!==home.requestedAt||
         clock?.committedThrough!==contact.from||contact.from!==home.requestedAt||contact.at!==event.effectiveTime||
         !(contact.at>contact.from&&contact.at-contact.from<=.021)||event.sequence!==contact.sequence||event.sequence!==home.requestSequence+1||
         event.type!=='IntentChanged'||event.state!==0||current||handle||revoked||event.taskId||event.targetId||successor||event.homeRequest||
         birthApproach!==undefined||!id(contact.hit)||contact.hit<=home.raidSpawnSequence||!id(contact.animal)||!id(contact.animalBody)||
         contact.animalBody===home.bodyId||contact.animal===home.actorId||!Number.isFinite(contact.animalX)||!Number.isFinite(contact.animalZ)||
         contact.animalRadius!==1.1||Math.hypot(contact.animalX-home.pose.x,contact.animalZ-home.pose.z)>=home.pose.radius+contact.animalRadius)
        throw Error('Birth contact does not attest the current stopped Home and overlapping peer');
      farmBirthContact=Object.freeze({home:copyNativeHomeRequestReference(home),world:copyNativeWorldBoundary(contact.world),
        from:contact.from,at:contact.at,hit:contact.hit,sequence:contact.sequence,animal:contact.animal,animalBody:contact.animalBody,
        animalX:contact.animalX,animalZ:contact.animalZ,animalRadius:contact.animalRadius});
      farmBirthRetiredStop=stop;
    }
    if(successor?.restoredWorkerImpact)throw Error('Restored worker impact requires a fresh baseline');
    const cohortBody=cropCohortBodies.get(event.actorId);
    const previousCrop=cohortBody===undefined?finishedCrop:finishedCohortCrops.get(event.actorId);
    let continuedEncounter=false,continuedFlight=null,birthRepeatOwner=null;
    const birth=event.raidFlightBirth;
    let carryHomeBirth=null;
    const guardianRetreat=event.previousGuardianInterrupt!==undefined;
    const centerBirth=successor?.purpose==='center'&&!event.pendingAnimalCrop.previousStrike;
    const barrierBirth=(successor?.purpose==='gate'||successor?.purpose==='wall')&&!successor.restore&&!birth&&!event.pendingAnimalCrop.previousStrike;
    const cropBirth=successor&&!successor.purpose&&!successor.restore&&
      !event.pendingAnimalCrop.previousStrike&&!event.pendingAnimalCrop.previousShieldCrop;
    const waveTargetBirth=cropBirth||centerBirth||barrierBirth;
    const cropReservationStop=event.type==='RouteInvalidated'&&(cropBirth||
      (centerBirth||barrierBirth)&&!successor.restore&&!event.pendingAnimalCrop.previousShieldCrop||
      successor?.purpose==='retreat'&&!successor.restore&&!event.pendingAnimalCrop.previousStrike&&!event.pendingAnimalCrop.previousShieldCrop);
    let startingWaveBirth=null;
    if(event.cropWaveBirth!==undefined){
      const source=event.cropWaveBirth,last=event.sequence+Math.max((source?.requests?.length??0)-1,0);
      if(!clock||cropWaveBirth||actors.size||active.size||finishedCrop||liveWaveWaiting.size||
         !id(source?.raidSpawnSequence)||source.raidSpawnSequence<=lastCropWaveSpawn||
         source.at!==event.effectiveTime||source.at<clock.committedThrough)
        throw Error('Live crop wave requires a fresh causal cohort');
      const cohort=copyLiveAnimalWaveBirth(source,
        {authorityEpoch,nativeSession:clock.nativeSession,sequence:last,effectiveTime:source.at});
      if(cohort.requests.some((q,i)=>q.requestSequence!==event.sequence+i||cropCohortBodies.has(q.actorId))||
         cohort.waiting?.some(q=>cropCohortBodies.has(q.actorId)))
        throw Error('Live crop wave has another sequence or body owner');
      if(!cohort.requests.length){
        if(event.type!=='IntentChanged'||event.state!==0||event.taskId!==null||event.targetId!==null||handle||revoked||
           event.actorId!==Math.min(...cohort.waiting.map(row=>row.actorId))||
           Object.keys(event).some(key=>!['actorId','state','taskId','targetId','routeHandle','revokedRouteHandle',
             'topologyRevision','sequence','effectiveTime','type','protocolVersion','authorityEpoch','session','cropWaveBirth'].includes(key)))
          throw Error('Stationary crop birth cannot authorize an intent');
        for(const q of cohort.waiting){
          cropCohortBodies.set(q.actorId,q.bodyId);
          const center=cohort.waitingCenter;
          liveWaveWaiting.set(q.actorId,{...q,at:cohort.at,...(center??{retreatOnly:true})});
          if(center)liveWaveCenters.set(q.actorId,center);
        }
        lastCropWaveSpawn=cohort.raidSpawnSequence;
        sequence=event.sequence;effectiveTime=event.effectiveTime;counters.accepted++;
        return true;
      }
      startingWaveBirth={...cohort,index:0};
    }
    const bornWave=startingWaveBirth??cropWaveBirth;
    const waveBirth=bornWave?.requests[bornWave.index];
    const waitingBody=liveWaveWaiting.get(event.actorId);
    if(birthApproach!==undefined&&(waveBirth||waitingBody||guardianRetreat||birth!==undefined||cropReservationStop||
       event.previousWorkerEncounter!==undefined||event.nativeAnimalCrop||event.homeRequest))
      throw Error('Farm birth approach cannot declare another route owner');
    if(waveBirth){
      if(!waveTargetBirth||birth!==undefined||guardianRetreat||current||handle||revoked||event.taskId||
         event.type!=='IntentChanged'||event.state!==6||event.effectiveTime!==bornWave.at||
         event.sequence!==waveBirth.requestSequence||event.actorId!==waveBirth.actorId||
         event.targetId!==waveBirth.targetId||JSON.stringify(successor)!==JSON.stringify(waveBirth)||
         [event.nativeAnimalCrop,event.taskRequest,event.actionRequest,event.homeRequest,event.initialIdleRequest,event.idleStrollRequest,
          event.farmArrivalRequest,event.idleCycle,event.idleCycleNext,event.nativeFarmArrival,event.nativeIdleStroll].some(Boolean))
        throw Error('Live crop wave request differs from the born cohort');
    }else if(cropReservationStop){
      const prior=current?.cropBinding?.reference,terminal=current?.issuedCrop?.terminal;
      if(!prior||!terminal||prior.kind!==26||prior.purpose!==successor.purpose||prior.shieldPolygon||event.state!==6||!revoked||handle||event.taskId||
         event.nativeAnimalCrop||event.waveCropLoss||event.waveRetreatCut||event.waveApproachCut||shieldStop||birth!==undefined||
         cohortBody!==prior.bodyId||successor.bodyId!==prior.bodyId||successor.actorId!==event.actorId||
         event.targetId!==prior.targetId||successor.targetId!==prior.targetId||successor.radius!==prior.radius||
         successor.centerId!==prior.centerId||successor.centerX!==prior.centerX||successor.centerZ!==prior.centerZ||
         successor.targetX!==prior.targetX||successor.targetZ!==prior.targetZ||successor.authorityEpoch!==authorityEpoch||
         successor.nativeSession!==clock?.nativeSession||successor.requestSequence!==event.sequence||
         event.effectiveTime<current.startTime||event.effectiveTime>=prior.endTime||
         successor.phase<prior.phase||successor.phase>terminal.phase)
        throw Error('Wave reservation stop differs from its acquired route');
    }else if(waitingBody){
      const retreat=successor?.purpose==='retreat'&&!event.pendingAnimalCrop.previousStrike&&!event.pendingAnimalCrop.previousShieldCrop;
      if(!(waveTargetBirth||retreat)||!waveStopAllows(waitingBody,successor)||
         birth!==undefined||guardianRetreat||actors.has(event.actorId)||current||handle||revoked||event.taskId||
         event.type!=='IntentChanged'||event.state!==6||event.effectiveTime<=waitingBody.at||
         event.sequence!==successor.requestSequence||event.targetId!==successor.targetId||
         successor.authorityEpoch!==authorityEpoch||successor.nativeSession!==clock?.nativeSession||
         !['actorId','bodyId','x','z','radius','yaw','phase'].every(key=>successor[key]===waitingBody[key])||
         (retreat?successor.targetX!==waitingBody.exitX||successor.targetZ!==waitingBody.exitZ:
           !validWaveDestination(successor)||
           !centerBirth&&[...actors.values()].some(owner=>owner.targetId===successor.targetId))||
         [event.nativeAnimalCrop,event.taskRequest,event.actionRequest,event.homeRequest,event.initialIdleRequest,event.idleStrollRequest,
          event.farmArrivalRequest,event.idleCycle,event.idleCycleNext].some(Boolean))
        throw Error('Live crop request differs from its waiting body');
    }else if(guardianRetreat){
      const previous=cancelledCrop?.reference;
      if(!previous||!clock||birth!==undefined||event.previousWorkerEncounter!==undefined||finishedCrop||actors.size||active.size||
         cancelledCrop.retreat===false||event.previousGuardianInterrupt!==cancelledCrop.sequence||event.sequence!==cancelledCrop.sequence+1||
         event.type!=='IntentChanged'||event.state!==6||handle||revoked||event.taskId||event.targetId||
         !successor||successor.purpose!=='retreat'||successor.restore||successor.actorId!==event.actorId||
         successor.authorityEpoch!==authorityEpoch||successor.nativeSession!==clock.nativeSession||
         successor.requestSequence!==event.sequence||event.effectiveTime<=cancelledCrop.at||
         ['actorId','bodyId','radius'].some(key=>successor[key]!==previous[key])||
         (previous.kind===27?successor.phase!==previous.phase:
           successor.phase<previous.phase||successor.phase>cancelledCrop.terminalPhase)||
         [event.pendingAnimalCrop.previousStrike,event.pendingAnimalCrop.previousShieldCrop,event.nativeAnimalCrop,event.taskRequest,
          event.actionRequest,event.initialIdleRequest,event.idleStrollRequest,event.homeRequest,event.farmArrivalRequest,
          event.idleCycle,event.idleCycleNext,event.nativeFarmArrival,event.nativeIdleStroll].some(Boolean))
        throw Error('Guardian retreat request lacks its cancelled native animal');
    }else if(birth!==undefined){
      const peer=actors.get(birth?.workerActor),record=peer?.current,home=peer?.pendingHomeRequest;
      const prior=birth?.taskTicket!=null?record?.issuedStart:birth?.strollTicket!=null?record?.issuedStroll:record?.issuedFarmArrival;
      const ticket=birth?.taskTicket??birth?.strollTicket??birth?.farmTicket;
      const peerCurrent=ticket!=null?
        !!prior&&prior.assignmentSequence===birth.sourceSequence&&prior.reference.worldBoundary.ticket===ticket&&prior.reference.bodyId===birth.workerBody:
        home?.version===2&&home.requestSequence===birth?.sourceSequence&&home.raidSpawnSequence===birth.raidSpawnSequence&&home.bodyId===birth.workerBody;
      if(!birth||birth.taskTicket!=null&&(birth.strollTicket!=null||birth.farmTicket!=null||!centerBirth)||
         birth.strollTicket!=null&&(birth.farmTicket!=null||!centerBirth)||!id(birth.raidSpawnSequence)||!id(birth.sourceSequence)||!id(birth.workerBody)||!peer||peer.closed||
         peer.latestSequence!==birth.sourceSequence||!peerCurrent||actors.size!==1||actors.has(event.actorId)||!successor||
         successor.bodyId===birth.workerBody||successor.purpose&&successor.purpose!=='center'&&
           !(successor.purpose==='gate'&&ticket==null&&home?.homeFlightSourceSequence)||
         event.pendingAnimalCrop.previousStrike||successor.actorId!==event.actorId||
         successor.nativeSession!==clock?.nativeSession||successor.authorityEpoch!==authorityEpoch||successor.requestSequence!==event.sequence||
         event.targetId!==successor.targetId||event.taskId||event.type!=='IntentChanged'||event.state!==6||current||revoked||handle||
         [event.nativeAnimalCrop,event.taskRequest,event.actionRequest,event.initialIdleRequest,event.idleStrollRequest,event.homeRequest,
          event.farmArrivalRequest,event.idleCycle,event.idleCycleNext,event.nativeFarmArrival,event.nativeIdleStroll].some(Boolean))
        throw Error('Crop birth lacks its current raid flight peer');
      // Reuse the Home request already proved by the committed Carry stop.
      if(!successor.purpose&&peer.revoked?.stoppedHomeRequest===home&&
         peer.revoked.stopProof?.reference.carryFlight?.raidSpawnSequence===birth.raidSpawnSequence)carryHomeBirth=home;
    }else if(birthApproach!==undefined){
      const peer=actors.get(birthApproach?.worker),proof=peer?.farmBirthContact;
      const sample=birthApproach?.first;
      if(!proof||actors.size!==1||active.size||peer.state!==0||peer.latestSequence!==proof.sequence||peer.pendingHomeRequest||
         birthApproach.sequence!==proof.sequence||event.sequence!==proof.sequence+1||event.effectiveTime!==proof.at||
         !centerBirth||current||handle||revoked||event.taskId||successor.actorId!==event.actorId||successor.actorId!==proof.animal||
         successor.bodyId!==proof.animalBody||successor.radius!==proof.animalRadius||event.targetId!==successor.targetId||
         event.type!=='IntentChanged'||event.state!==6||successor.requestSequence!==event.sequence||
         successor.authorityEpoch!==authorityEpoch||successor.nativeSession!==clock?.nativeSession||
         !Number.isFinite(birthApproach.fallEnd)||birthApproach.fallEnd<proof.from+.5||
         birthApproach.fallEnd>proof.from+8||birthApproach.fallEnd<=proof.at||
         !Number.isFinite(birthApproach.getUpEnd)||birthApproach.getUpEnd<birthApproach.fallEnd+.5||
         birthApproach.getUpEnd>birthApproach.fallEnd+5||
         !sample||!['x','z','yaw','phase'].every(key=>Number.isFinite(sample[key])&&sample[key]===successor[key])||
         Math.abs(sample.phase-(proof.at-proof.from))>=1e-10||
         Math.abs(Math.hypot(sample.x-proof.animalX,sample.z-proof.animalZ)-3.8*sample.phase)>=1e-10||
         sample.yaw!==Math.atan2(sample.x-proof.animalX,sample.z-proof.animalZ))
        throw Error('Center approach does not follow its exact birth contact');
    }else if(centerBirth||cropBirth||barrierBirth){
      if(!clock||finishedCrop||actors.size||active.size||event.type!=='IntentChanged'||event.state!==6||
         revoked||handle||event.taskId||event.targetId!==successor.targetId||event.sequence!==successor.requestSequence||
         successor.actorId!==event.actorId||successor.authorityEpoch!==authorityEpoch||successor.nativeSession!==clock.nativeSession||
         [event.nativeAnimalCrop,event.taskRequest,event.actionRequest,event.homeRequest,event.initialIdleRequest,event.idleStrollRequest,
          event.farmArrivalRequest,event.idleCycle,event.idleCycleNext,event.nativeFarmArrival,event.nativeIdleStroll].some(Boolean))
        throw Error(barrierBirth?'Barrier birth requires an empty causal cohort':centerBirth?
          'Center birth requires an empty causal cohort':'Crop birth requires an empty causal cohort');

    }else if(event.previousWorkerEncounter!==undefined){
      const owner=actors.get(event.actorId),cut=owner?.revoked,prior=cut?.nativeEncounterExhaustion;
      if(!prior||!successor||event.previousWorkerEncounter!==prior.hit||successor.purpose!=='retreat'||
         prior.animal!==event.actorId||successor.actorId!==prior.animal||successor.bodyId!==prior.animalBody||
         successor.targetId||successor.centerId||event.taskId||event.targetId||current||handle||revoked||
         owner.state!==0||owner.latestSequence!==cut.revokedSequence||event.type!=='IntentChanged'||event.state!==6||
         event.sequence!==successor.requestSequence||successor.authorityEpoch!==authorityEpoch||successor.nativeSession!==clock?.nativeSession||
         cut.safeUntil!==prior.at||event.effectiveTime<prior.at||
         !['x','z','yaw','phase'].every(key=>successor[key]===prior.first[key])||successor.targetX!==prior.exit.x||successor.targetZ!==prior.exit.z)
        throw Error('Retreat request lacks its worker encounter exhaustion');
      continuedEncounter=true;
    }else if(event.pendingAnimalCrop?.previousShieldCrop){
      const previous=event.pendingAnimalCrop.previousShieldCrop,owner=actors.get(event.actorId),cut=owner?.revoked;
      const issued=cut?.issuedCrop,old=cut?.cropBinding?.reference,w=copyNativeWorldBoundary(previous.worldBoundary);
      const replaces=previous.replacesRequestSequence;
      const latest=replaces===undefined?cut?.revokedSequence:id(replaces)&&owner?.state===6&&
        owner.cropRequest?.requestSequence===replaces&&['actorId','bodyId','targetId','centerId','radius','x','z','yaw','phase']
          .every(k=>owner.cropRequest[k]===successor?.[k])?replaces:null;
      if(!successor||!old||!issued||!w||!sameNativeWorldBoundary(cut.nativeShieldCropStop?.worldBoundary,w)||
         !['x','z','yaw','phase'].every(key=>cut.nativeShieldCropStop[key]===successor[key])||
         w.authorityEpoch!==authorityEpoch||w.nativeSession!==clock?.nativeSession||
         w.ticket<=old.worldBoundary.ticket||w.effectiveTime!==cut.safeUntil||w.effectiveTime>event.effectiveTime||
         cut.nativeShieldCropPolygon!==previous.polygonId||cut.assignmentSequence!==previous.assignmentSequence||
         previous.routeTicket!==old.worldBoundary.ticket||!sameHandle(cut.handle,previous.routeHandle)||
         actors.size!==1||active.size||current||revoked||handle||cut.revokedState!==0||owner.latestSequence!==latest||
         event.type!=='IntentChanged'||event.state!==6||event.taskId||event.targetId!==old.targetId||
         successor.requestSequence!==event.sequence||successor.authorityEpoch!==authorityEpoch||successor.nativeSession!==w.nativeSession||
         ['actorId','bodyId','targetId','centerId','targetX','targetZ','centerX','centerZ','radius','purpose'].some(key=>old[key]!==successor[key])||
         ![successor.x,successor.z,successor.yaw,successor.phase].every(Number.isFinite)||successor.phase<old.phase)
        throw Error('Shield crop request lacks its revoked approach');
    }else if(successor){
      const flight=previousCrop?.flight;
      const previous=previousCrop?.reference;
      const heldWorker=actors.size===1&&!active.size&&actors.values().next().value;
      const contact=heldWorker?.farmBirthContact;
      const birthRepeat=contact?.animal===event.actorId&&heldWorker.state===0&&!heldWorker.current&&
        !heldWorker.pendingHomeRequest&&!heldWorker.encounterRecovery&&heldWorker.latestSequence===contact.sequence&&
        previous?.kind===27&&previous.purpose==='center'&&successor.purpose==='center'&&!successor.restore&&
        previous.bodyId===contact.animalBody&&
        event.effectiveTime<heldWorker.farmBirthGetUpEnd&&
        previousCrop.retiredAt===clock?.committedThrough&&event.effectiveTime>previousCrop.retiredAt&&
        event.effectiveTime-previousCrop.retiredAt<=.021&&
        ['targetId','centerId','targetX','targetZ','centerX','centerZ'].every(key=>previous[key]===successor[key]);
      if(birthRepeat)birthRepeatOwner=heldWorker;
      const pairedRetreat=successor.purpose==='retreat'&&!!previous?.purpose;
      const pairedCrop=!successor.purpose&&(flight?.birth.restored||flight?.home.reference.sourceRequest?.homeFlightSourceSequence);
      if((successor.purpose==='center'||successor.purpose==='gate'||pairedCrop||pairedRetreat)&&flight&&actors.size===1&&active.size===1&&liveCenterFlightHome(flight.birth)===flight.home)
        continuedFlight=flight.birth;
      const completedSharedCrop=flight&&!previousCrop.reference.purpose;
      const afterHome=completedSharedCrop&&retiredRefuge?.reference.sourceHome;
      const completedHome=afterHome&&afterHome.assignmentSequence===flight.home.assignmentSequence&&
        sameNativeHomeRouteReference(afterHome.reference,flight.home.reference)&&
        retiredRefuge.retiredSequence>previousCrop.retiredSequence&&retiredRefuge.retiredSequence<event.sequence;
      // A completed center strike owns the stationary body until the
      // next lease is available. The retained proof, not a one-tick
      // deadline, identifies that turn even across a Draw replacement.
      const heldCenter=previous?.purpose==='center'&&cohortBody===previous.bodyId&&
        previousCrop===finishedCohortCrops.get(event.actorId)&&previousCrop.retiredAt<=clock?.committedThrough&&
        (previousCrop.retiredSequence??initialSequence)<event.sequence;
      const handoff=event.barrierTransition;
      const changedBarrier=handoff?.version===1&&Object.keys(handoff).length===5&&nativeBarrierRetarget(previous,successor)&&
        handoff.actorId===event.actorId&&handoff.attackId===previousCrop.attackId&&
        handoff.from===previous.targetId&&handoff.to===successor.targetId&&
        event.effectiveTime>=previousCrop.retiredAt&&(heldCenter||event.effectiveTime-previousCrop.retiredAt<=.021)&&
        !successor.restore;
      if(handoff&&!changedBarrier)throw Error('Barrier request lacks its completed strike');
      const cohortCenter=liveWaveCenters.get(event.actorId);
      const cohort=cohortBody!==undefined&&cohortBody===successor.bodyId&&!successor.restore&&
        (successor.purpose==='retreat'||(successor.purpose==='center'?
          cohortCenter&&validWaveDestination(successor)&&
            (previous?.purpose!=='center'||successor.centerId===cohortCenter.centerId||changedBarrier):
          ![...actors].some(([id,owner])=>id!==event.actorId&&owner.targetId===successor.targetId)));
      if(!previousCrop||event.pendingAnimalCrop.previousStrike?.attackId!==previousCrop.attackId||
         event.pendingAnimalCrop.previousStrike?.ticket!==previousCrop.reference.worldBoundary.ticket||current||
         (successor.purpose==='gate'||successor.purpose==='wall')&&!changedBarrier&&(previousCrop.reference.purpose!==successor.purpose||
           ['targetId','centerId','targetX','targetZ','centerX','centerZ'].some(key=>successor[key]!==previousCrop.reference[key]))||
         (cohortBody===undefined?!continuedFlight&&!birthRepeat&&(active.size||actors.size||completedSharedCrop&&!completedHome):!cohort)||event.type!=='IntentChanged'||event.state!==6||
         revoked||handle||event.taskId||event.targetId!==successor.targetId||event.sequence!==successor.requestSequence||
         successor.actorId!==event.actorId||successor.authorityEpoch!==authorityEpoch||
         successor.nativeSession!==previousCrop.reference.worldBoundary.nativeSession||event.effectiveTime<previousCrop.reference.endTime||
         !['actorId','bodyId','radius','x','z','phase','yaw'].every(k=>successor[k]===previousCrop.reference[k])||
         [event.nativeAnimalCrop,event.taskRequest,event.actionRequest,event.initialIdleRequest,event.idleStrollRequest,
          event.homeRequest,event.farmArrivalRequest,event.idleCycle,event.idleCycleNext].some(Boolean))
        throw Error('Crop successor lacks the completed strike body');
    }
    const crop=event.nativeAnimalCrop;
    if(crop)validateCropChange(event,current);
    const restoredStrikeRetirement=current?.issuedCrop?.restore&&event.type==='IntentChanged'&&event.state===5&&
      !handle&&!revoked&&!crop&&!event.taskId&&event.targetId===current.issuedCrop.targetId&&
      current.cropBinding&&event.effectiveTime>=current.startTime;
    if(current&&!assigned&&!revoked&&crop?.kind!==27&&!restoredStrikeRetirement)
      throw Error('Native intent transition omitted the active route revocation');
    if(current?.cropStrikeRecord?.lastDrawTime!=null&&event.effectiveTime<current.cropStrikeRecord.lastDrawTime)
      throw Error('Native strike revocation arrived after its submitted time');
    if(current&&revoked&&current.lastDrawTime!==null&&
       event.effectiveTime<current.lastDrawTime){
      const error=Error('Native route revocation arrived after its presented time');
      error.code='native-route-revocation-late';throw error;
    }
    const actor=assigned||event.type==='IntentChanged'&&event.state===6?actorContext(event.actorId,false):actors.get(event.actorId);
    if(homeRequest?.recoveryHit){
      const recovery=actor?.encounterRecovery;
      if(current||revoked||handle||event.type!=='IntentChanged'||
         (recovery?actor.state!==0||recovery.hit!==homeRequest.recoveryHit||
           recovery.body!==homeRequest.bodyId||event.effectiveTime<=recovery.at:actor?.latestSequence!==0))
        throw Error('Recovered Home request differs from its encounter body');
    }
    const returning=event.farmBirthReturn;
    if(returning){
      const home=actor?.homeProof,h=home?.reference,retreat=retiredFarmBirthRetreat,r=retreat?.binding.reference;
      const restored=actor?.restoredFarmBirthRetreat;
      const owner=restored?.body===r?.bodyId&&restored?restored:
        actor?.farmBirthFlight&&{home:actor.farmBirthFlight.home,animal:actor.farmBirthContact?.animal};
      if(event.type!=='RouteInvalidated'||event.state!==5||!clock||!current||!revoked||handle||assigned||
         !h?.sourceRequest||!owner||!homeRecordCurrent(h,actor)||!sameHandle(current.handle,revoked)||
         !sameNativeHomeRouteAttestation(home,returning.home)||returning.sequence!==event.sequence||
         returning.at!==event.effectiveTime||clock.committedThrough!==returning.from||
         returning.at-returning.from<=0||returning.at-returning.from>.021||
         !r||r.actorId!==returning.retreat?.actorId||r.bodyId!==returning.retreat.bodyId||
         !sameNativeWorldBoundary(r.worldBoundary,returning.retreat.worldBoundary)||
         retreat.binding.assignmentSequence!==returning.retreat.assignmentSequence||retreat.at!==returning.at||
         retreat.sequence!==event.sequence-1||r.purpose!=='retreat'||r.endTime>returning.at||r.endTime<=returning.from||
         !sameHandle(retreat.handle,returning.retreat.routeHandle)||active.has(r.actorId)||active.size!==1||
         !sameNativeHomeRequestReference(owner.home,h.sourceRequest)||
         owner.animal!==r.actorId||!id(returning.raidEnd)||!id(returning.center)||
         ![returning.fromX,returning.fromZ,returning.pose?.x,returning.pose?.z,returning.pose?.yaw].every(Number.isFinite)||
         Math.hypot(returning.pose.x-returning.fromX,returning.pose.z-returning.fromZ)>.04)
        throw Error('Farm birth return lacks its exact retired Home and exhausted animal');
    }
    const homeReturn=farmArrivalRequest?.version===2&&actor?.farmBirthReturn;
    const retainedFarm=homeReturn&&actor.state===5&&actor.revoked?.revokedSequence===homeReturn.sequence&&
      actor.revoked.safeUntil===homeReturn.at&&event.effectiveTime===homeReturn.at&&
      farmArrivalRequest.refugeSequence===homeReturn.sequence&&farmArrivalRequest.requestSequence===homeReturn.sequence+1&&
      farmArrivalRequest.bodyId===homeReturn.home.reference.bodyId&&farmArrivalRequest.actorId===homeReturn.home.reference.actorId&&
      farmArrivalRequest.centerId===homeReturn.center&&farmArrivalRequest.requestedAt===homeReturn.at&&
      Object.keys(farmArrivalRequest.pose).every(key=>farmArrivalRequest.pose[key]===homeReturn.pose[key]);
    if(farmArrivalRequest?.version===2){
      const previous=retiredRefuge?.reference,goal=previous?.sourceHome.reference.sourceRequest?.home;
      const live=goal&&retiredRefuge.retiredSequence===farmArrivalRequest.refugeSequence&&
         previous.worldBoundary.authorityEpoch===farmArrivalRequest.authorityEpoch&&
         previous.worldBoundary.nativeSession===farmArrivalRequest.nativeSession&&previous.actorId===farmArrivalRequest.actorId&&
         previous.bodyId!==farmArrivalRequest.bodyId&&farmArrivalRequest.pose.x===goal.x&&farmArrivalRequest.pose.z===goal.z&&
         previous.worldBoundary.effectiveTime<=farmArrivalRequest.requestedAt&&
         ['yaw','runPhase','walkPhase','carryPhase','runRemaining'].every(k=>previous.pose[k]===farmArrivalRequest.pose[k]);
      const cold=restoredRefuge?.retiredSequence===farmArrivalRequest.refugeSequence&&
        restoredRefuge.authorityEpoch===farmArrivalRequest.authorityEpoch&&restoredRefuge.nativeSession===farmArrivalRequest.nativeSession&&
        restoredRefuge.actorId===farmArrivalRequest.actorId&&restoredRefuge.at<=farmArrivalRequest.requestedAt&&
        !actors.has(restoredRefuge.animalId)&&sameRefugePose(restoredRefuge.pose,farmArrivalRequest.pose);
      if(!live&&!cold&&!retainedFarm)
        throw Error('Civil Farm request lacks its acquired Home absence');
    }
    if(farmArrivalRequest&&(current||actor.closed||actor.taskId||actor.targetId||actor.state!==null&&actor.state!==6&&!retainedFarm||actor.pendingFarmArrivalRequest||actor.pendingIdleStrollRequest||actor.pendingInitialIdleRequest||actor.pendingTaskRequest||actor.pendingActionRequest||actor.pendingHomeRequest||actor.idleCycleSource||actor.strollProof||actor.revoked&&!retainedFarm||actor.initialIdleBodySource||actor.settlementSource||actor.actionProof))throw Error('Native farm arrival request cannot replace an existing owner');
    if(farmArrivalRequest&&[...actors.values()].some(other=>other!==actor&&[other.pendingFarmArrivalRequest,other.pendingInitialIdleRequest,other.pendingIdleStrollRequest,other.pendingHomeRequest,other.idleCycleSource?.binding.reference].some(q=>q?.bodyId===farmArrivalRequest.bodyId)))throw Error('Native farm arrival request aliases an existing body');
    // Route acquisition, Idle and Home from this source still require their
    // own prepared native/graphical handoff. A genuine pending Task may claim it.
    if(farmArrival&&(!actor||actor.closed||current||(farmArrival.reference.sourceHeld?!farmArrivalContinuationSourceMatches(farmArrival.reference,actor)||!farmArrivalContinuationSourceMatches(farmArrival.preparedReference,actor):actor.state!==6||actor.latestSequence!==actor.pendingFarmArrivalRequest?.requestSequence||!sameNativeFarmArrivalRequestReference(farmArrival.reference.sourceRequest,actor.pendingFarmArrivalRequest)||!sameNativeFarmArrivalRequestReference(farmArrival.preparedReference.sourceRequest,actor.pendingFarmArrivalRequest))))throw Error('Native farm arrival acquisition lacks its exact pending source');
    // The ordered native log can revoke a moving Farm into its held state.
    // This closes the old lease; only exact stop installation grants a held one.
    const heldFarmRevocation=current?.issuedFarmArrival&&event.type==='RouteInvalidated'&&event.state===4&&!assigned&&!handle&&!!revoked&&!event.taskId&&!event.targetId&&!taskRequest&&!actionRequest&&!homeRequest&&!initialIdleRequest&&!idleStrollRequest&&!farmArrivalRequest&&!idleCycle&&!idleCycleNext&&!stroll&&!farmArrival&&event.effectiveTime>=current.startTime&&event.effectiveTime<current.issuedFarmArrival.reference.endTime;
    const completedFarmTask=!!current?.issuedFarmArrival&&event.type==='RouteInvalidated'&&event.state===6&&!assigned&&!handle&&!!revoked&&!!taskRequest&&!actionRequest&&!homeRequest&&!initialIdleRequest&&!idleStrollRequest&&!farmArrivalRequest&&!idleCycle&&!idleCycleNext&&!stroll&&!farmArrival&&event.effectiveTime>=current.issuedFarmArrival.reference.endTime&&taskRequest.requestSequence>current.assignmentSequence;
    const completedFarmHome=!!current?.issuedFarmArrival&&event.type==='RouteInvalidated'&&event.state===6&&!assigned&&!handle&&!!revoked&&!!homeRequest&&!event.taskId&&!event.targetId&&!taskRequest&&!actionRequest&&!initialIdleRequest&&!idleStrollRequest&&!farmArrivalRequest&&!idleCycle&&!idleCycleNext&&!stroll&&!farmArrival&&event.effectiveTime>=current.issuedFarmArrival.reference.endTime&&completedFarmHomeRequestMatches(homeRequest,current);
    const completedTaskHome=!!current?.issuedStart&&event.type==='RouteInvalidated'&&event.state===6&&!assigned&&!handle&&!!revoked&&!!homeRequest&&!event.taskId&&!event.targetId&&!taskRequest&&!actionRequest&&!initialIdleRequest&&!idleStrollRequest&&!farmArrivalRequest&&!idleCycle&&!idleCycleNext&&!stroll&&!farmArrival&&event.effectiveTime>=current.issuedStart.reference.endTime&&completedTaskHomeRequestMatches(homeRequest,current);
    if(homeRequest&&current?.issuedStart&&!completedTaskHome)throw Error('Native Home differs from its completed Task body');
    const completedFarmGoal=completedFarmTask||completedFarmHome;
    const completedStrollHome=!!current?.issuedStroll&&event.type==='RouteInvalidated'&&event.state===6&&!assigned&&!handle&&!!revoked&&!!homeRequest&&!event.taskId&&!event.targetId&&!taskRequest&&!actionRequest&&!initialIdleRequest&&!idleStrollRequest&&!farmArrivalRequest&&!idleCycle&&!idleCycleNext&&!stroll&&!farmArrival&&event.effectiveTime>=current.issuedStroll.reference.endTime&&completedStrollHomeRequestMatches(homeRequest,current);
    if(homeRequest&&current?.issuedStroll&&!completedStrollHome)throw Error('Native Home differs from its completed stroll body');
    const completedFarmCycle=!!current?.issuedFarmArrival&&cycleFromFarm&&completedFarmCycleSourceMatches(idleCycle.reference,current);
    const settledStroll=!!stroll?.reference.sourceSettlement&&settledIdlePreparationSourceMatches(stroll.reference.sourceSettlement,actor)&&settledIdlePreparationSourceMatches(stroll.preparedReference.sourceSettlement,actor);
    const completedFarmStroll=event.type==='RouteReplaced'&&!!current?.issuedFarmArrival&&!!stroll?.reference.sourceFarm&&strollFarmPreparationSourceMatches(stroll.reference,actor)&&strollFarmPreparationSourceMatches(stroll.preparedReference,actor);
    const cancelledFarm=!!current?.issuedFarmArrival&&event.type==='RouteInvalidated'&&event.state===5&&!assigned&&!handle&&!!revoked&&!event.taskId&&!event.targetId&&!event.taskRequest&&!event.actionRequest&&!event.homeRequest&&!event.initialIdleRequest&&!event.idleStrollRequest&&!event.farmArrivalRequest&&!idleCycle&&!idleCycleNext&&!stroll&&!farmArrival;
    if(current?.issuedFarmArrival&&!heldFarmRevocation&&!completedFarmGoal&&!completedFarmCycle&&!completedFarmStroll&&!cancelledFarm)throw Error('Native farm arrival transition requires prepared lifecycle');
    const pendingFarmHome=!!homeRequest&&!!actor?.pendingFarmArrivalRequest&&!current&&!assigned&&!handle&&!revoked&&!taskRequest&&event.type==='IntentChanged'&&event.state===6&&actor.state===6&&actor.latestSequence===actor.pendingFarmArrivalRequest.requestSequence&&nativeHomeRequestContinuesFarmRequest(homeRequest,actor.pendingFarmArrivalRequest);
    if(actor?.pendingFarmArrivalRequest&&!farmArrival&&(assigned||handle||revoked||homeRequest&&!pendingFarmHome||initialIdleRequest||idleStrollRequest||actionRequest||idleCycle||idleCycleNext||event.state===2||event.state===7||taskRequest&&event.type!=='IntentChanged'))throw Error('Native farm arrival transition requires prepared admission');
    if(stroll&&(!actor||(stroll.reference.sourceSettlement?!settledStroll:stroll.reference.sourceFarm?!completedFarmStroll:current||(stroll.reference.sourceRequest?actor.state!==6||actor.latestSequence!==actor.pendingIdleStrollRequest?.requestSequence:actor.state!==7||!actor.idleCycleSource||actor.latestSequence!==actor.pendingIdleCycleRequest?.requestSequence)||!strollSelectedSourceMatches(stroll.reference,actor.pendingIdleCycleRequest,actor.pendingIdleStrollRequest)||!strollSelectedSourceMatches(stroll.preparedReference,actor.pendingIdleCycleRequest,actor.pendingIdleStrollRequest))))throw Error('Native Idle stroll acquisition lacks its exact selected cycle');
    if(assigned&&actor?.state===7&&actor.pendingIdleCycleRequest?.idleState.mode==='walk'&&!event.taskId&&!event.targetId&&!stroll)throw Error('Native Idle stroll acquisition omitted its typed source');
    if(assigned&&actor?.pendingIdleStrollRequest&&!event.taskId&&!event.targetId&&!stroll)throw Error('Native restored stroll acquisition omitted its typed source');
    if(idleStrollRequest&&(current||actor.closed||actor.taskId||actor.targetId||actor.state!==null&&actor.state!==6||actor.pendingIdleStrollRequest||actor.pendingInitialIdleRequest||actor.pendingFarmArrivalRequest||actor.pendingTaskRequest||actor.pendingActionRequest||actor.pendingHomeRequest||actor.idleCycleSource||actor.strollProof||actor.revoked||actor.initialIdleBodySource||actor.settlementSource||actor.actionProof))throw Error('Native restored stroll request cannot replace an existing owner');
    const pendingStroll=actor?.pendingIdleStrollRequest;
    if(homeRequest&&pendingStroll&&!nativeHomeRequestContinuesInitialIdle(homeRequest,pendingStroll))
      throw Error('Native Home differs from its pending restored stroll body');
    const pendingStrollFlight=homeRequest?.version===2&&pendingStroll&&event.type==='IntentChanged'&&!current&&!handle&&!revoked&&
      actor.state===6&&actor.latestSequence===pendingStroll.requestSequence&&event.strollFlightSequence===pendingStroll.requestSequence;
    if(event.strollFlightSequence!==undefined&&!pendingStrollFlight)throw Error('Native Home flight lacks its pending restored stroll source');
    if(current?.issuedStroll&&event.type==='RouteCompleted'&&event.state===7&&!idleCycle)throw Error('Native Idle stroll completion omitted its stationary source');
    if(idleCycle&&(!actor||!cyclePreparationSourceMatches(idleCycle.reference,actor)))throw Error('Native Idle cycle acquisition has no exact admitted body source');
    if(idleCycleNext&&(!actor||actor.state!==7||actor.pendingIdleCycleRequest||!sameNativeIdleCycleAttestation(actor.idleCycleSource?.binding,idleCycleNext.sourceCycle)||!stationarySequenceCurrent(actor,21,idleCycleNext.sourceCycle.cycleSequence)))throw Error('Native Idle cycle successor has no current native cycle');
    const pendingTaskCancellation=event.pendingTaskCancellation===undefined?null:copyNativePendingTaskCancellation(event.pendingTaskCancellation);
    if(pendingTaskCancellation){
      const {request,owner}=pendingTaskCancellation,stationary=owner.kind===21?actor?.idleCycleProof:actor?.initialIdleBodyProof,ref=stationary?.reference;
      if(event.type!=='IntentChanged'||event.state!==7||current||handle||revoked||event.taskId||event.targetId||taskRequest||actionRequest||homeRequest||initialIdleRequest||idleStrollRequest||farmArrivalRequest||idleCycle||idleCycleNext||
         actor?.state!==6||actor.latestSequence!==request.requestSequence||actor.taskId!==request.taskId||actor.targetId!==request.targetId||!actor.pendingTaskRequest||JSON.stringify(request)!==JSON.stringify(actor.pendingTaskRequest)||
         pendingTaskCancellation.sequence!==event.sequence||pendingTaskCancellation.effectiveTime!==event.effectiveTime||
         !ref||ref.bodyId!==owner.bodyId||ref.worldBoundary.ticket!==owner.ticket||ref.worldBoundary.nativeSession!==request.requestHandle.session||
         (owner.kind===21?owner.sequence!==stationary.cycleSequence||owner.endTime!==ref.worldBoundary.effectiveTime+ref.duration||!cycleRecordCurrent(ref,actor):
           !!actor.idleCycleSource||owner.sequence!==stationary.bodySequence||!initialBodyRecordCurrent(ref,actor)))throw Error('Native pending Task cancellation lacks its retained Idle owner');
    }
    if(actor?.idleCycleSource&&event.type==='IntentChanged'&&event.state===7&&!idleCycle&&!idleCycleNext&&pendingTaskCancellation?.owner.kind!==21)throw Error('Native Idle cycle event omitted its typed source');
    const stoppedRouteSourceRequired=!!actor?.stoppedProjection||!current&&actor?.revoked?.revokedState===4&&!!(actor.revoked.issuedStroll||actor.revoked.issuedFarmArrival||actor.revoked.taskStopBodyId||actor.revoked.issuedConsequence);
    const heldHomeSource=homeRequest&&actor?.stoppedProjection?stoppedHomeSource(actor):null;
    const heldTaskHome=homeRequest&&stoppedTaskHomeMatches(actor,homeRequest);
    if(homeRequest&&stoppedRouteSourceRequired&&!heldTaskHome&&(!heldHomeSource||!nativeHomeRequestContinuesHeldWorker(homeRequest,heldHomeSource)))throw Error('Native Home differs from its actual stopped worker body');
    const heldTaskSource=taskRequest&&(stoppedHomeSource(actor)||stoppedTaskReplanMatches(actor,taskRequest));
    if(taskRequest&&stoppedRouteSourceRequired&&!heldTaskSource)throw Error('Native task request lacks its actual stopped worker body');
    const keepStoppedBody=!!(heldHomeSource||heldTaskHome||heldTaskSource)&&!current&&event.type==='IntentChanged'&&event.state===6;
    const keepIdleCycle=!!actor?.idleCycleSource&&!current&&event.type==='IntentChanged'&&(pendingTaskCancellation?.owner.kind===21||!!idleCycleNext||event.state===6&&!!(taskRequest||homeRequest)&&[6,7].includes(actor.state));
    const phaseDelay=idleCycle?inheritedIdleCyclePhaseDelay(idleCycle,actor):0;
    if(keepIdleCycle&&homeRequest&&!cycleHomeMatches(homeRequest,actor.idleCycleSource.binding))throw Error('Native Home differs from its held Idle cycle body');
    const idleFlight=keepIdleCycle&&actor.state===7&&event.state===6&&!assigned&&!handle&&!revoked&&
      !actor.pendingHomeRequest&&cycleState(actor,actor.idleCycleSource.binding);
    const strollFlightSource=homeRequest?.version===2?
      (completedStrollHome?current.issuedStroll:heldHomeSource?.kind==='native-idle-stroll-held-execution'?actor.revoked.issuedStroll:null):null;
    const strollFlight=strollFlightSource&&[...actors.values()].some(peer=>{
      const birth=peer.raidFlightBirth;
      return birth?.workerActor===event.actorId&&birth.raidSpawnSequence===homeRequest.raidSpawnSequence&&
        birth.sourceSequence===strollFlightSource.assignmentSequence&&birth.strollTicket===strollFlightSource.reference.worldBoundary.ticket&&
        birth.workerBody===homeRequest.bodyId;
    });
    const taskFlightSource=homeRequest?.version===2?(completedTaskHome?current.issuedStart:heldTaskHome?actor.revoked.issuedStart:null):null;
    const taskFlight=taskFlightSource&&[...actors.values()].some(peer=>{
      const birth=peer.raidFlightBirth;
      return birth?.workerActor===event.actorId&&birth.raidSpawnSequence===homeRequest.raidSpawnSequence&&
        birth.sourceSequence===taskFlightSource.assignmentSequence&&birth.taskTicket===taskFlightSource.reference.worldBoundary.ticket&&
        birth.workerBody===homeRequest.bodyId;
    });
    const carryStop=heldTaskHome&&actor.revoked.stopProof.reference.carryFlight;
    const carryFlight=!!carryStop&&carryStop.raidSpawnSequence===homeRequest.raidSpawnSequence;
    if(actor?.idleCycleRecord?.lastDrawTime!=null&&event.effectiveTime<actor.idleCycleRecord.lastDrawTime){const error=Error('Native Idle cycle revocation arrived after its presented time');error.code='native-idle-cycle-revocation-late';throw error;}
    if(initialIdleRequest&&(current||actor.taskId||actor.targetId||actor.state!==null&&actor.state!==6||actor.pendingInitialIdleRequest||actor.pendingIdleStrollRequest||actor.pendingFarmArrivalRequest||actor.pendingTaskRequest||actor.pendingActionRequest||actor.pendingHomeRequest||actor.proof||actor.startProof||actor.actionProof||actor.consequenceProof||actor.settlementProof||actor.settlementSource||actor.homeProof||actor.initialIdleBodyProof||actor.initialIdleBodySource))throw Error('Native initial Idle request cannot replace an existing owner');
    const pendingInitialIdle=actor?.pendingInitialIdleRequest,initialBody=actor?.initialIdleBodySource;
    if(homeRequest&&pendingInitialIdle&&!nativeHomeRequestContinuesInitialIdle(homeRequest,pendingInitialIdle))throw Error('Native Home request differs from its pending initial Idle body');
    const initialBodyRequest=initialBody?.request;
    if(homeRequest&&initialBodyRequest&&!nativeHomeRequestContinuesInitialIdle(homeRequest,initialBodyRequest))throw Error('Native Home request differs from its held initial Idle body');
    const initialIdleFlight=homeRequest?.version===2&&event.type==='IntentChanged'&&!current&&!handle&&!revoked&&
      (pendingInitialIdle&&actor.state===6&&actor.latestSequence===pendingInitialIdle.requestSequence&&event.initialIdleFlightSequence===pendingInitialIdle.requestSequence||
       initialBody&&actor.state===7&&stationarySequenceCurrent(actor,20,initialBody.bodySequence)&&event.initialIdleFlightSequence===initialBody.bodySequence);
    if(event.initialIdleFlightSequence!==undefined&&!initialIdleFlight)throw Error('Native Home flight lacks its initial Idle source');
    const repair=actor?.actionProof;
    const repairFlight=event.repairFlightSequence!==undefined&&!!repair&&event.repairFlightSequence===repair.actionSequence&&
      event.type==='IntentChanged'&&event.state===6&&!handle&&!revoked&&!assigned&&!event.taskId&&!event.targetId&&
      !event.initialIdleFlightSequence&&!event.strollFlightSequence&&actionCurrent(repair.reference,actor)&&nativeHomeRequestContinuesRepairAction(homeRequest,repair);
    if(event.repairFlightSequence!==undefined&&!repairFlight)throw Error('Native Home flight lacks its acquired Repair action');
    const oldHome=actor?.homeProof;
    const movingHomeFlight=!!oldHome&&event.type==='RouteInvalidated'&&event.state===6&&!!revoked&&!handle&&
      !event.taskId&&!event.targetId&&homeRecordCurrent(oldHome.reference,actor)&&nativeHomeRequestContinuesMovingHome(homeRequest,oldHome);
    const birthFlight=event.farmBirthFlight;
    if(birthFlight!==undefined&&!homeRequest?.flightRecoveryHit)throw Error('Farm birth flight requires a recovered Home request');
    if(homeRequest?.flightRecoveryHit){
      const contact=actor?.farmBirthContact,animal=contact&&actors.get(contact.animal);
      const strike=animal?.current?.cropBinding,reference=strike?.reference,previous=contact?.home;
      const restoredBirth=actor?.restoredWorkerImpact?.restoredHomeAt;
      const root=birthFlight&&previous&&actor.latestSequence===contact.sequence&&
        sameNativeHomeRequestReference(homeRequest,birthFlight.home)&&homeRequest.flightRecoveryHit===contact.hit&&
        homeRequest.raidSpawnSequence===previous.raidSpawnSequence&&homeRequest.bodyId===previous.bodyId&&
        homeRequest.profile===previous.profile&&['villageId','x','z'].every(key=>homeRequest.home[key]===previous.home[key])&&
        actor.farmBirthRepeat>0&&animal?.farmBirthApproach?.proof===contact&&active.get(contact.animal)===animal.current&&
        reference?.kind===27&&reference.purpose==='center'&&reference.bodyId===contact.animalBody&&
        strike.attackId===birthFlight.attack&&reference.worldBoundary.ticket===birthFlight.ticket&&
        birthFlight.at===event.effectiveTime&&birthFlight.at===homeRequest.requestedAt&&
        (birthFlight.restored===true?restoredBirth!==undefined&&clock.paused&&birthFlight.at===clock.committedThrough&&
         reference.restore?.requestedAt===birthFlight.at&&reference.worldBoundary.effectiveTime===birthFlight.at:
        birthFlight.from===clock.committedThrough&&birthFlight.at>birthFlight.from&&birthFlight.at-birthFlight.from<=.021&&
        birthFlight.from<actor.farmBirthGetUpEnd&&birthFlight.at>=actor.farmBirthGetUpEnd&&
        birthFlight.at>reference.worldBoundary.effectiveTime&&
        homeRequest.pose.x===birthFlight.destination?.x&&homeRequest.pose.z===birthFlight.destination?.z&&
        homeRequest.pose.yaw===birthFlight.destination?.heading)&&birthFlight.at<reference.endTime;
      if(birthFlight!==undefined&&!root)throw Error('Farm birth Home lacks the exact GetUp exit and active strike');
      const prior=actor?.revoked,source=prior?.sourceHomeRequest;
      const restored=actor?.restoredWorkerImpact;
      const firstImpact=actor?.recoveredWorkerImpact;
      const restoredFall=!prior&&restored?.version===2;
      const home=homeRequest.home;
      const sameSource=firstImpact?firstImpact.hit===homeRequest.flightRecoveryHit&&firstImpact.spawn===homeRequest.raidSpawnSequence&&
        firstImpact.workerBody===homeRequest.bodyId&&firstImpact.nextHome.profile===homeRequest.profile&&homeRequest.requestedAt>firstImpact.at&&
        ['villageId','x','z'].every(key=>home[key]===firstImpact.nextHome[key]):
        restoredFall?restored.actorId===event.actorId&&restored.bodyId===homeRequest.bodyId&&
        restored.hit===homeRequest.flightRecoveryHit&&restored.spawn===homeRequest.raidSpawnSequence&&
        homeRequest.profile===restored.nextHome.profile&&['villageId','x','z'].every(key=>home[key]===restored.nextHome[key]):
        source&&!source.flightRecoveryHit&&actor.latestSequence===prior.revokedSequence&&prior.revokedState===0&&
        homeRequest.requestedAt>prior.revokedAt&&homeRequest.bodyId===source.bodyId&&
        homeRequest.raidSpawnSequence===source.raidSpawnSequence&&homeRequest.profile===source.profile&&
        ['villageId','x','z'].every(key=>home[key]===source.home[key]);
      const approach=[...actors.values()].some(peer=>{
        const birth=peer.raidFlightBirth,r=peer.current?.cropBinding?.reference;
        if(peer.state!==1||r?.kind!==26||r.purpose!=='center'||active.get(r.actorId)!==peer.current)return false;
        if(firstImpact)return r.actorId===firstImpact.animalId&&peer.recoveredWorkerImpact===firstImpact;
        if(restoredFall)return peer.cropRequest?.restoredWorkerImpact===restored&&
          peer.cropRequest.bodyId===r.bodyId&&peer.cropRequest.requestSequence===r.requestSequence&&
          homeRequest.requestedAt>r.worldBoundary.effectiveTime;
        return birth?.workerActor===event.actorId&&birth.raidSpawnSequence===homeRequest.raidSpawnSequence&&birth.workerBody===homeRequest.bodyId;
      });
      if(current||revoked||handle||assigned||event.type!=='IntentChanged'||event.state!==6||actor?.state!==0||
         !root&&(!sameSource||!approach))
        throw Error('Recovered flight Home lacks its impact source and live approach');
    }
    if(homeRequest?.homeFlightSourceSequence!==undefined&&!movingHomeFlight)throw Error('Native Home flight lacks its acquired Home source');
    if(homeRequest?.version===2&&!homeRequest.flightRecoveryHit&&!pendingFarmHome&&!completedFarmHome&&!idleFlight&&!strollFlight&&!pendingStrollFlight&&!initialIdleFlight&&!taskFlight&&!carryFlight&&!repairFlight&&!movingHomeFlight&&heldHomeSource?.kind!=='native-farm-arrival-held-execution')
      throw Error('Native raid flight requires its Farm, Idle, Task or Carry source');
    const keepInitialBody=!!initialBodyRequest&&!current&&event.type==='IntentChanged'&&(pendingTaskCancellation?.owner.kind===20||event.state===6&&!!(taskRequest||homeRequest)&&[6,7].includes(actor.state));
    if(actor?.pendingInitialIdleRequest&&event.state===7&&(event.type!=='IntentChanged'||current||handle||revoked||event.taskId||event.targetId||event.taskRequest||event.actionRequest||event.homeRequest||event.initialIdleRequest))throw Error('Native initial Idle body acquisition conflicts with its pending source');
    const completedInitialBody=actor?.pendingInitialIdleRequest&&!current&&event.type==='IntentChanged'&&event.state===7&&!handle&&!revoked&&!event.taskId&&!event.targetId?{request:actor.pendingInitialIdleRequest,bodySequence:event.sequence,at:event.effectiveTime}:null;
    const declaredAction=actor?.pendingActionRequest;
    const adoptedPendingAction=declaredAction&&actor.state===6&&actor.latestSequence===declaredAction.requestSequence&&
      event.type==='IntentChanged'&&event.state===7&&!current&&!handle&&!revoked&&!event.taskId&&!event.targetId?
      {pendingActionSource:declaredAction,bodySequence:event.sequence,at:event.effectiveTime}:null;
    const action=actor?.actionProof;
    const adoptsActionBody=action&&actionCurrent(action.reference,actor)&&event.type==='IntentChanged'&&event.state===7&&
      !handle&&!revoked&&!event.taskId&&!event.targetId;
    const completedAction=adoptsActionBody&&['initial','water','repair'].includes(action.reference.request.actionKind)&&event.effectiveTime>=action.reference.endTime;
    const adoptedAction=adoptsActionBody?{...(completedAction?{actionSource:action}:{}),cancelledActionSource:action,bodySequence:event.sequence,at:event.effectiveTime}:null;
    const taskRouteSource=event.state===7&&!handle&&!event.taskId&&!event.targetId&&actor?.taskId&&actor?.targetId&&
      (event.type==='RouteCompleted'&&revoked&&current?.issuedStart||event.type==='IntentChanged'&&!revoked&&!current&&actor.state===4)?currentTaskRouteCancellationOwner(actor):null;
    const adoptedTaskRoute=taskRouteSource?{taskRouteSource,bodySequence:event.sequence,at:event.effectiveTime}:null;
    if(actor?.initialIdleBodyRecord?.lastDrawTime!==null&&actor?.initialIdleBodyRecord?.lastDrawTime!==undefined&&event.effectiveTime<actor.initialIdleBodyRecord.lastDrawTime){const error=Error('Native initial Idle body revocation arrived after its presented time');error.code='native-initial-idle-body-revocation-late';throw error;}
    const retiringCarry=current&&actor?.consequenceProof&&consequenceCurrent(actor.consequenceProof.reference,actor)?actor.consequenceProof:null;
    if(homeRequest&&actor?.settlementProof&&!nativeHomeRequestContinuesIdle(homeRequest,actor.settlementProof))throw Error('Native Home request differs from its held Idle body');
    const keepSettlement=!!actor&&!actor.settlementProof?.reference.home&&!current&&event.type==='IntentChanged'&&event.state===6&&!!(taskRequest||homeRequest)&&[6,7].includes(actor.state)&&!!(actor.settlementProof||actor.settlementSource);
    if(actor?.settlementRecord?.lastDrawTime!==null&&actor?.settlementRecord?.lastDrawTime!==undefined&&event.effectiveTime<actor.settlementRecord.lastDrawTime){const error=Error('Native settlement revocation arrived after its presented time');error.code='native-settlement-revocation-late';throw error;}
    if(actor?.actionRecord&&actor.actionRecord.lastDrawTime!==null&&event.effectiveTime<actor.actionRecord.lastDrawTime){const error=Error('Native action revocation arrived after its presented time');error.code='native-action-revocation-late';throw error;}
    const sourceSuspension=assigned&&actor?.proof&&suspendedCurrent(actor.proof,actor.revoked,actor)?{reference:actor.proof,sequence:actor.latestSequence}:null;
    const sourceStoppedTaskBody=assigned&&actor?.proof&&stoppedTaskCurrent(actor,actor.revoked,actor.proof)?actor.proof:null;
    const sourceFarmArrivalHeld=assigned&&farmArrival?.reference.sourceHeld?farmArrival.reference.sourceHeld:null;
    const sourceCompletedFarm=assigned?(completedFarmGoalRecord(actor)?.issuedFarmArrival??null):null,sourceCompletedStroll=assigned?(completedStrollHomeRecord(actor)?.issuedStroll??null):null;
    const sourceCompletedTask=assigned?(completedTaskHomeRecord(actor)?.issuedStart??null):null;
    const sourceSettledApproach=settledStroll?stroll.reference.sourceSettlement:null;
    const sourceFarmApproach=completedFarmStroll?Object.freeze({proof:actor.farmArrivalProof,admitted:current.farmArrivalAdmitted===true}):null;
    if(current?.cropBinding && current.lastDrawTime!==null && event.effectiveTime<current.lastDrawTime)
      throw Error('Native crop owner changed after its submitted time');
    if(actor?.cropRequest&&assigned&&!crop)throw Error('Native crop assignment omitted its typed source');
    if(actor&&!actors.has(event.actorId))actors.set(event.actorId,actor);
    if(exhaustion){
      const worker=actors.get(exhaustion.worker);
      worker.encounterRecovery={hit:exhaustion.hit,body:exhaustion.workerBody,at:exhaustion.at};
    }
    if(homeRequest?.recoveryHit)delete actor.encounterRecovery;
    if(farmBirthContact){
      actor.farmBirthContact=farmBirthContact;
      actor.farmBirthRetiredStop=farmBirthRetiredStop;
      actor.revoked=null;actor.proof=null;actor.stoppedProjection=null;
    }
    if(birthFlight)actor.farmBirthFlight=birthFlight;
    if(successor){
      const peer=birthApproach?actors.get(birthApproach.worker):birthRepeatOwner;
      if(birthApproach){
        peer.farmBirthFallEnd=birthApproach.fallEnd;
        peer.farmBirthGetUpEnd=birthApproach.getUpEnd;
      }
      if(birthRepeatOwner)peer.farmBirthRepeat=(peer.farmBirthRepeat??0)+1;
      const proof=peer?.farmBirthContact;
      actor.farmBirthApproach=proof?Object.freeze({worker:proof.home.actorId,proof,fallEnd:peer.farmBirthFallEnd,
        getUpEnd:peer.farmBirthGetUpEnd,repeat:peer.farmBirthRepeat??0}):null;
    }
    if(successor){actor.cropRequest=successor;actor.encounterRetreatRequest=continuedEncounter?successor:null;actor.cropPredecessor=birth||centerBirth||cropBirth||barrierBirth||cropReservationStop||waitingBody||continuedEncounter||guardianRetreat||event.pendingAnimalCrop.previousShieldCrop?null:previousCrop.reference;if(birth)actor.raidFlightBirth=Object.freeze({...birth,carryHome:carryHomeBirth});else if(continuedFlight)actor.raidFlightBirth=continuedFlight;}
    if(waveBirth){
      cropCohortBodies.set(waveBirth.actorId,waveBirth.bodyId);
      const {centerId,centerX,centerZ}=waveBirth;
      const center={centerId,centerX,centerZ};
      liveWaveCenters.set(waveBirth.actorId,center);
      lastCropWaveSpawn=bornWave.raidSpawnSequence;
      cropWaveBirth=++bornWave.index===bornWave.requests.length?null:bornWave;
      if(!cropWaveBirth)for(const q of bornWave.waiting??[]){
        cropCohortBodies.set(q.actorId,q.bodyId);
        liveWaveWaiting.set(q.actorId,{...q,...center,at:bornWave.at});
        liveWaveCenters.set(q.actorId,center);
      }
    }
    if(!waveBirth&&cohortBody!==undefined&&successor&&successor.purpose!=='retreat'){
      const {centerId,centerX,centerZ}=successor;
      liveWaveCenters.set(event.actorId,{centerId,centerX,centerZ});
    }
    if(waitingBody)liveWaveWaiting.delete(event.actorId);
    if(collapsedApproach)liveWaveWaiting.set(event.actorId,collapsedApproach);
    if(cropLossWait)liveWaveWaiting.set(event.actorId,cropLossWait);
    const cancelledReference=current?.cropBinding?.reference;
    cancelledCrop=cancelledReference&&cancelledReference.purpose!=='retreat'&&event.state===5&&
      (restoredStrikeRetirement||revoked&&event.type==='RouteInvalidated')&&event.effectiveTime===clock?.committedThrough&&
      event.effectiveTime<cancelledReference.endTime?{reference:cancelledReference,sequence:event.sequence,
       at:event.effectiveTime,preparedReference:current.cropBinding.preparedReference,terminalPhase:current.issuedCrop.terminal?.phase}:null;
    if(current?.cropBinding?.reference.kind===27&&(restoredStrikeRetirement||revoked&&event.type==='RouteInvalidated')&&
        event.effectiveTime>=current.cropBinding.reference.endTime){
      let birth=current.actor.raidFlightBirth;
      if(!birth&&current.cropBinding.reference.purpose==='center'&&actors.size===2&&active.size===2){
        const source=current.actor.farmBirthApproach,worker=source&&actors.get(source.worker);
        const root=worker?.farmBirthFlight,home=worker?.homeProof?.reference,contact=worker?.farmBirthContact;
        if(root&&home&&contact===source.proof&&source.repeat>0&&homeRecordCurrent(home,worker)&&
           sameNativeHomeRequestReference(home.sourceRequest,root.home)&&home.worldBoundary.effectiveTime===root.at&&
           current.cropBinding.reference.worldBoundary.ticket===root.ticket&&current.cropBinding.attackId===root.attack){
          birth=Object.freeze({workerActor:home.actorId,workerBody:home.bodyId,sourceSequence:root.home.requestSequence,
            raidSpawnSequence:root.home.raidSpawnSequence});
        }
      }
      const peerHome=liveCenterFlightHome(birth);
      const home=peerHome&&(current.cropBinding.reference.purpose==='center'||birth?.restored||birth?.carryHome||
        peerHome.reference.sourceRequest?.homeFlightSourceSequence)?peerHome:null;
      const finished={...current.cropBinding,retiredSequence:event.sequence,retiredAt:event.effectiveTime,...(home?{flight:{birth,home}}:{})};
      if(cohortBody!==undefined)finishedCohortCrops.set(event.actorId,finished);
      else finishedCrop=finished;
    }else if(!successor&&(collapsedApproach||cropLossWait||!(event.type==='IntentChanged'&&actor?.cropRequest&&event.state===5))&&
      !(finishedCrop?.flight?.home&&(!finishedCrop.reference.purpose||finishedCrop.reference.purpose==='gate')&&actor?.homeProof===finishedCrop.flight.home&&
        event.type==='RouteInvalidated'&&event.state===5&&revoked&&current?.assignmentSequence===finishedCrop.flight.home.assignmentSequence)){
      if(cohortBody!==undefined)finishedCohortCrops.delete(event.actorId);
      else finishedCrop=null;
    }
    if(current&&(revoked||restoredStrikeRetirement)){
      if(movingHomeFlight)current.replacedCivilHome=oldHome;
      if(collapsedApproach)current.waveCollapseStop=Object.freeze(collapsedApproach);
      if(cropLossWait)current.waveCropLossStop=Object.freeze(cropLossWait);
      if(cropReservationStop)current.cropReservationStop=Object.freeze({at:event.effectiveTime,bodyId:successor.bodyId,request:successor});
      if(exhaustion)current.nativeEncounterExhaustion=Object.freeze({...exhaustion,first:Object.freeze({...exhaustion.first})});
      if(shieldStop){current.nativeShieldCropStop=shieldStop;current.nativeShieldCropPolygon=event.nativeShieldCropPolygon;}
      if(current.cropBinding?.reference.purpose==='retreat'&&current.cropBinding.reference.endTime<=event.effectiveTime&&
         [...actors.values()].some(peer=>peer.homeProof&&(
          peer.farmBirthContact?.animal===event.actorId&&peer.farmBirthFlight||
          peer.restoredFarmBirthRetreat?.animal===event.actorId&&peer.restoredFarmBirthRetreat.body===current.cropBinding.reference.bodyId)))
        retiredFarmBirthRetreat={at:event.effectiveTime,sequence:event.sequence,binding:current.cropBinding,handle:current.handle};
      if(returning)actor.farmBirthReturn=Object.freeze({...returning,pose:Object.freeze({...returning.pose})});
      current.revokedSequence=event.sequence;current.revokedAt=event.effectiveTime;current.revokedState=Number.isInteger(event.state)?event.state:null;
      if(actor){actor.revoked=current;actor.current=null;actor.proof=null;}
      current.safeUntil=Math.min(current.safeUntil,completedTaskHome?current.issuedStart.reference.endTime:completedStrollHome?current.issuedStroll.reference.endTime:completedFarmGoal||completedFarmCycle||completedFarmStroll?current.issuedFarmArrival.reference.endTime:event.effectiveTime,cancelledFarm?current.issuedFarmArrival.reference.endTime:Infinity);
      active.delete(event.actorId);counters.revoked++;
    }
    const sourceDeliveryRestore=assigned?actor?.pendingDeliveryRestore??null:null;
    if(sourceDeliveryRestore&&(event.taskId||event.targetId!==sourceDeliveryRestore.centerId||event.effectiveTime<sourceDeliveryRestore.requestedAt))throw Error('Native restored delivery assignment differs from its declared source');
    if(assigned&&actor)delete actor.pendingDeliveryRestore;
    const sourceHome=assigned&&actor?.settlementProof?.reference.home&&settlementCurrent(actor.settlementProof.reference,actor)?actor.settlementProof:null,sourceTaskRequest=assigned?actor?.pendingTaskRequest??null:null,sourceAction=assigned&&actor?.actionProof&&actionCurrent(actor.actionProof.reference,actor)?actor.actionProof:null;
    if(assigned){const record={actorId:event.actorId,handle:Object.freeze({...handle}),
      assignmentSequence:event.sequence,startTime:event.effectiveTime,
      safeUntil:Infinity,lastDrawTime:null,actor,sourceSuspension,sourceStoppedTaskBody,sourceCompletedTask,sourceCompletedFarm,sourceCompletedStroll,sourceFarmApproach,sourceSettledApproach,sourceTaskRequest,sourceAction,sourceDeliveryRestore,sourceHome,sourceHomeRequest:actor?.pendingHomeRequest??null,sourceInitialIdleBody:actor?.initialIdleBodySource?.request??null,sourceIdleCycle:actor?.idleCycleSource?.binding??null,sourceIdleCycleNext:actor?.pendingIdleCycleRequest??null,sourceStrollRequest:actor?.pendingIdleStrollRequest??null,sourceFarmArrivalRequest:actor?.pendingFarmArrivalRequest??(sourceFarmArrivalHeld?farmArrival.reference.sourceRequest:null),sourceFarmArrivalHeld,issuedFarmArrival:farmArrival,sourceIdleCycleAdmitted:!!actor?.idleCycleProof&&cycleRecordCurrent(actor.idleCycleProof.reference,actor),issuedStroll:stroll};active.set(event.actorId,record);actor.current=record;actor.proof=null;}
    if(crop){
      if(crop.restore){
        const record={actorId:event.actorId,handle:null,assignmentSequence:event.sequence,startTime:event.effectiveTime,
          safeUntil:Infinity,lastDrawTime:null,actor};
        actor.current=record;active.set(event.actorId,record);
      }
      actor.current.issuedCrop=Object.freeze({...crop,...(crop.restore?{restore:actor.cropRequest.restore}:{})});
      if(crop.kind===27)actor.current.cropStrikeRecord={startTime:event.effectiveTime,safeUntil:Infinity,lastDrawTime:null};
    }
    if(current?.cropStrikeRecord&&(revoked||restoredStrikeRetirement)){
      const strike=current.cropStrikeRecord;
      strike.safeUntil=Math.min(strike.safeUntil,event.effectiveTime);
    }
    if(actor){
      if(keepStoppedBody){actor.revoked.stoppedHomeRequest=homeRequest;actor.revoked.stoppedTaskRequest=taskRequest;}
      if(!keepIdleCycle){if(actor.idleCycleRecord)actor.idleCycleRecord.safeUntil=Math.min(actor.idleCycleRecord.safeUntil,event.effectiveTime);actor.idleCycleProof=null;actor.idleCycleRecord=null;actor.idleCycleSource=idleCycle?{binding:idleCycle,fromBaseline:false,phaseUntil:Infinity,phaseDelay}:null;actor.pendingIdleCycleRequest=null;}
      else if(event.state===6){
        if(taskRequest)actor.idleCycleSource.phaseBeforeTask=actor.idleCycleSource.phaseUntil;
        actor.idleCycleSource.phaseUntil=Math.min(actor.idleCycleSource.phaseUntil,event.effectiveTime);
        if(actor.idleCycleRecord)actor.idleCycleRecord.phaseUntil=Math.min(actor.idleCycleRecord.phaseUntil,event.effectiveTime);
      }else if(pendingTaskCancellation){
        const source=actor.idleCycleSource;
        source.phaseUntil=Math.min(source.phaseBeforeTask??source.phaseUntil,pendingTaskCancellation.owner.endTime);
        actor.idleCycleRecord.phaseUntil=source.phaseUntil;
        delete source.phaseBeforeTask;
      }
      if(idleCycleNext)actor.pendingIdleCycleRequest=idleCycleNext;
      if(!keepInitialBody){if(actor.initialIdleBodyRecord)actor.initialIdleBodyRecord.safeUntil=Math.min(actor.initialIdleBodyRecord.safeUntil,event.effectiveTime);actor.initialIdleBodyProof=null;actor.initialIdleBodyRecord=null;actor.initialIdleBodySource=completedInitialBody??adoptedAction??adoptedTaskRoute??adoptedPendingAction;}
      if(!keepSettlement){if(actor.settlementRecord)actor.settlementRecord.safeUntil=Math.min(actor.settlementRecord.safeUntil,event.effectiveTime);actor.settlementProof=null;actor.settlementRecord=null;actor.settlementSource=event.type==='RouteCompleted'&&event.state===7&&retiringCarry?{proof:retiringCarry,record:current}:null;}
      if(actor.actionRecord)actor.actionRecord.safeUntil=Math.min(actor.actionRecord.safeUntil,event.effectiveTime);actor.actionSourceRequest=event.state===2?actor.pendingActionRequest:null;actor.pendingActionRequest=actionRequest;actor.actionProof=null;actor.actionRecord=null;if(!completedTaskHome)actor.startProof=null;actor.consequenceProof=null;actor.homeProof=null;if(!completedStrollHome)actor.strollProof=null;if(!completedFarmGoal)actor.farmArrivalProof=null;actor.pendingTaskRequest=taskRequest;actor.resumeProof=null;if(!keepStoppedBody)actor.stoppedProjection=null;actor.latestSequence=event.sequence;actor.state=assigned?1:Number.isInteger(event.state)?event.state:null;
      // NeedsPlan retains its existing intent and revoked record, never a draw clock.
      if(!returning&&!actor.current&&actor.state!==0&&actor.state!==2&&actor.state!==4&&actor.state!==6&&actor.state!==7){actor.closed=true;actors.delete(event.actorId);}}
    if(retainedFarm){actor.revoked=null;delete actor.farmBirthReturn;delete actor.restoredFarmBirthRetreat;retiredFarmBirthRetreat=null;}
    if(farmArrivalRequest&&retiredRefuge?.reference.actorId===event.actorId)retiredRefuge=null;
    if(farmArrivalRequest?.version===2&&restoredRefuge?.actorId===event.actorId)restoredRefuge=null;
    if(actor){actor.pendingTaskCancellation=pendingTaskCancellation;actor.pendingHomeRequest=homeRequest;actor.pendingInitialIdleRequest=initialIdleRequest;actor.pendingIdleStrollRequest=idleStrollRequest;actor.pendingFarmArrivalRequest=farmArrivalRequest;actor.taskId=event.taskId??null;actor.targetId=event.targetId??null;}
    sequence=event.sequence;effectiveTime=event.effectiveTime;counters.accepted++;
    return true;
  }
  function suspendedCurrent(reference,record,actor){
    return !closed&&!!clock&&!actor.closed&&actors.get(reference.nativeRoute.actorId)===actor&&
      actor.current===null&&actor.state===4&&actor.revoked===record&&record.revokedState===4&&
      actor.latestSequence===record.revokedSequence&&record.safeUntil===reference.suspendedAt&&
      sameNativeSuspendedBodyReference(actor.proof,reference);
  }
  const stopBody=(reference,owner)=>copyNativeSuspendedBodyReference({kind:'native-suspended-body',version:1,nativeRoute:owner.nativeRoute,worldBoundary:reference.worldBoundary,bodyId:owner.bodyId,resumeGeneration:owner.resumeGeneration,suspendedAt:reference.worldBoundary.effectiveTime});
  function stoppedRecordCurrent(owner,boundary,actor,record){
    return !closed&&!!clock&&!!actor&&!!record&&!actor.closed&&actors.get(owner.nativeRoute.actorId)===actor&&actor.current===null&&actor.state===owner.state&&actor.revoked===record&&record.revokedState===owner.state&&actor.latestSequence===record.revokedSequence&&actor.latestSequence<=clock.intentSequence&&record.safeUntil===boundary.effectiveTime&&matches(record,owner.nativeRoute);
  }
  // A child request retains the installed allocation, including family and
  // generation. Each child links its own typed source and final native pose.
  function stoppedWorkerSource(actor,family){
    const record=actor?.revoked,proof=record?.stopProof,source=record?.[family.issued],body=actor?.proof;
    if(proof?.kind!==family.codec.attestationKind||!record?.[family.admitted]||!source||!body||actor.stoppedProjection?.proof!==proof||!matches(record,proof.reference.sourceRoute)||!matches(record,body.nativeRoute)||body.bodyId!==source.reference.bodyId||body.nativeRoute.assignmentSequence!==source.assignmentSequence)return null;
    const farm=family===farmStopFamily,radius=farm?source.reference.sourceRequest.pose.radius:source.reference.pose.radius;
    return {kind:farm?'native-farm-arrival-held-execution':'native-idle-stroll-held-execution',actorId:source.reference.actorId,bodyId:source.reference.bodyId,sourceReference:source.reference,assignmentSequence:source.assignmentSequence,resumeHandle:{...body.nativeRoute.routeHandle,generation:body.resumeGeneration},suspendedAt:body.suspendedAt,pose:actor.stoppedProjection.homePose(radius)};
  }
  function farmArrivalContinuationSourceMatches(reference,actor){
    return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.current===null&&actor.state===4&&!!actor.proof&&suspendedCurrent(actor.proof,actor.revoked,actor)&&nativeFarmArrivalContinuesHeld(reference,stoppedWorkerSource(actor,farmStopFamily));
  }
  function farmArrivalRecordSourceMatches(reference,record){
    return !!record&&sameNativeFarmArrivalRequestReference(reference.sourceRequest,record.sourceFarmArrivalRequest)&&JSON.stringify(reference.sourceHeld)===JSON.stringify(record.sourceFarmArrivalHeld??undefined);
  }
  function stoppedHomeSource(actor){return stoppedWorkerSource(actor,strollStopFamily)??stoppedWorkerSource(actor,farmStopFamily);}
  function stoppedTaskOwnerMatches(actor,record,body){
    const proof=record?.stopProof;
    if(proof?.kind!==taskStopFamily.codec.attestationKind||actor.stoppedProjection?.proof!==proof||!body||
       stopSourceBody(taskStopFamily,record,proof.reference)!==body.bodyId||!suspendedCurrent(body,record,actor))return false;
    const {reference}=proof;
    const owner=reference.routes.find(row=>row.nativeRoute.actorId===body.nativeRoute.actorId);
    return owner?.state===4&&matches(record,owner.nativeRoute)&&
      sameNativeSuspendedBodyReference(stopBody(reference,owner),body)&&
      (!reference.carryFlight||matches(record,reference.sourceRoute));
  }
  function stoppedTaskReplanMatches(actor,request){
    const record=actor?.revoked,body=actor?.proof;
    const r=record?.issuedStart?.reference,h=body?.nativeRoute.routeHandle,requestHandle=request.requestHandle;
    return !!r&&stoppedTaskOwnerMatches(actor,record,body)&&request.actorId===body.nativeRoute.actorId&&
      request.taskId===r.taskId&&request.targetId===r.targetId&&request.requestSequence>record.revokedSequence&&
      request.requestedAt>=body.suspendedAt&&requestHandle.authorityEpoch===h.authorityEpoch&&requestHandle.session===h.session&&
      requestHandle.slot===h.slot&&requestHandle.generation>body.resumeGeneration;
  }
  function stoppedTaskHomeMatches(actor,request){
    const record=actor?.revoked,projection=actor?.stoppedProjection,proof=record?.stopProof,body=actor?.proof;
    if(!stoppedTaskOwnerMatches(actor,record,body)||request.actorId!==body.nativeRoute.actorId||request.bodyId!==body.bodyId||
       request.authorityEpoch!==body.worldBoundary.authorityEpoch||request.nativeSession!==body.worldBoundary.nativeSession||
       request.requestSequence<=record.revokedSequence||request.requestedAt<body.suspendedAt)return false;
    const flight=proof.reference.carryFlight;
    if(flight&&(request.version!==2||request.raidSpawnSequence!==flight.raidSpawnSequence||request.requestedAt!==body.suspendedAt))return false;
    // WASM validates radius, profile and flags when issuing the request for
    // this exact retained body. The presentation receipt owns its pose.
    const pose=projection.homePose();
    return ['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>request.pose[key]===pose[key]);
  }
  function stoppedHomeCurrent(actor,record,body){
    const request=record?.stoppedHomeRequest;
    return !!request&&!closed&&!!clock&&!actor.closed&&actors.get(request.actorId)===actor&&actor.current===null&&actor.revoked===record&&actor.state===6&&record.revokedState===4&&record.safeUntil===body.suspendedAt&&actor.latestSequence===request.requestSequence&&request.requestSequence<=clock.intentSequence&&actor.pendingHomeRequest===request&&sameNativeSuspendedBodyReference(actor.proof,body);
  }
  function stoppedTaskCurrent(actor,record,body){
    const request=record?.stoppedTaskRequest,h=body?.nativeRoute.routeHandle;
    return !!request&&!closed&&!!clock&&!actor.closed&&actors.get(request.actorId)===actor&&actor.current===null&&actor.revoked===record&&actor.state===6&&record.revokedState===4&&record.safeUntil===body.suspendedAt&&actor.latestSequence===request.requestSequence&&request.requestSequence<=clock.intentSequence&&request.requestSequence>record.revokedSequence&&request.requestedAt>=body.suspendedAt&&request.requestHandle.authorityEpoch===h.authorityEpoch&&request.requestHandle.session===h.session&&actor.pendingTaskRequest===request&&sameNativeSuspendedBodyReference(actor.proof,body);
  }
  function resumeSourceMatches(reference,proof){
    const source=reference.sourceResumeHandle,old=proof?.nativeRoute;
    return !!old&&old.actorId===reference.actorId&&old.assignmentSequence===reference.sourceAssignmentSequence&&proof.bodyId===reference.bodyId&&proof.suspendedAt===reference.suspendedAt&&proof.resumeGeneration===source.generation&&old.routeHandle.authorityEpoch===source.authorityEpoch&&old.routeHandle.session===source.session&&old.routeHandle.slot===source.slot;
  }
  function resumeCurrent(reference,actor){
    const record=actor?.current,proof=actor?.resumeProof;
    return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===record&&!!record&&actor.latestSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&record.startTime===proof?.reference.worldBoundary.effectiveTime&&proof?.assignmentSequence===record.assignmentSequence&&nativeResumeAttestationCovers(proof,reference);
  }
  function startCurrent(reference,actor){
    const record=actor?.current,proof=actor?.startProof;
    return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===record&&!!record&&actor.latestSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&proof?.assignmentSequence===record.assignmentSequence&&record.startTime===proof.reference.worldBoundary.effectiveTime&&nativeTaskStartAttestationCovers(proof,reference)||completedTaskHomeCurrent(reference,actor);
  }
  function actionCurrent(reference,actor){
    return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(nativeTaskActionActor(reference.request))===actor&&actor.state===2&&actor.current===null&&actor.actionRecord?.actionSequence===actor.latestSequence&&actor.actionProof?.actionSequence===actor.latestSequence&&nativeTaskActionAttestationCovers(actor.actionProof,reference);
  }
  function currentTaskRouteCancellationOwner(actor){
    const current=actor?.current,record=current??actor?.revoked,start=record?.issuedStart;
    if(!start)return null;
    if(current)return startCurrent(start.reference,actor)?{start}:null;
    const body=actor.proof,projection=actor.stoppedProjection;
    return body&&projection&&record.stopProof===projection.proof&&suspendedCurrent(body,record,actor)?
      {start,body,projection}:null;
  }
  function taskRouteCancellationMatches(source,owner){
    if(source.phase===14)return nativeTaskCancellationMatchesTerminalRoute(source,owner?.start);
    const {start,body,projection}=owner??{};
    return !!body&&start.reference.taskId===source.taskId&&start.reference.targetId===source.targetId&&
      nativeTaskCancellationMatchesHeldRoute(source,{...body,pose:projection.homePose(source.pose.radius)},body.resumeGeneration);
  }
  function consequenceCurrent(reference,actor){
    const record=actor?.current,proof=actor?.consequenceProof;
    return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===record&&!!record&&actor.latestSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&record.startTime===proof?.reference.worldBoundary.effectiveTime&&proof?.assignmentSequence===record.assignmentSequence&&nativeTaskConsequenceAttestationCovers(proof,reference);
  }
  function strollRecordCurrent(reference,actor){const record=actor?.current,proof=actor?.strollProof;return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===record&&!!record&&actor.latestSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&record.startTime===proof?.reference.worldBoundary.effectiveTime&&proof?.assignmentSequence===record.assignmentSequence&&proof.assignmentSequence<=clock.intentSequence||completedStrollHomeCurrent(reference,actor);}
  function completedTaskHomeRequestMatches(request,record){
    const proof=record?.issuedStart,r=proof?.reference;
    // The final pose is declared by the native Home source. Retain only the
    // previously acquired Task data, at its finite endpoint, for this body.
    return !!r&&request.actorId===r.actorId&&request.bodyId===r.bodyId&&
      request.authorityEpoch===r.worldBoundary.authorityEpoch&&request.nativeSession===r.worldBoundary.nativeSession&&
      request.requestSequence>record.assignmentSequence&&request.requestedAt>=r.endTime;
  }
  function completedTaskHomeRecord(actor){
    const record=actor?.revoked,request=actor?.pendingHomeRequest,r=record?.issuedStart?.reference;
    return !closed&&!!r&&!!request&&!actor.pendingTaskRequest&&!actor.pendingActionRequest&&!actor.closed&&actors.get(r.actorId)===actor&&actor.current===null&&actor.state===6&&record.revokedState===6&&record.safeUntil===r.endTime&&actor.latestSequence===record.revokedSequence&&request.requestSequence===record.revokedSequence&&completedTaskHomeRequestMatches(request,record)?record:null;
  }
  function completedTaskHomeCurrent(reference,actor){
    const record=completedTaskHomeRecord(actor),proof=actor?.startProof,request=actor?.pendingHomeRequest;
    return !!record&&!!clock&&proof===record.issuedStart&&proof.assignmentSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&nativeTaskStartAttestationCovers(proof,reference)&&request.requestSequence<=clock.intentSequence&&request.requestedAt<=clock.committedThrough;
  }

  function completedFarmHomeRequestMatches(request,record){
    const r=record?.issuedFarmArrival?.reference,q=r?.sourceRequest;
    return !!q&&request.actorId===r.actorId&&request.bodyId===r.bodyId&&request.bodyFlags===q.bodyFlags&&request.profile===q.profile&&request.pose.radius===q.pose.radius&&request.pose.x===r.destination.x&&request.pose.z===r.destination.z&&request.authorityEpoch===r.worldBoundary.authorityEpoch&&request.nativeSession===r.worldBoundary.nativeSession&&request.requestSequence>record.assignmentSequence&&request.requestedAt>=r.endTime;
  }
  function completedStrollHomeRequestMatches(request,record){
    const r=record?.issuedStroll?.reference;
    return !!r&&request.actorId===r.actorId&&request.bodyId===r.bodyId&&request.bodyFlags===r.bodyFlags&&request.profile===r.profile&&request.pose.radius===r.pose.radius&&request.pose.x===Math.fround(r.destination.x)&&request.pose.z===Math.fround(r.destination.z)&&request.authorityEpoch===r.worldBoundary.authorityEpoch&&request.nativeSession===r.worldBoundary.nativeSession&&request.requestSequence>record.assignmentSequence&&request.requestedAt>=r.endTime;
  }
  function completedStrollHomeRecord(actor){
    const record=actor?.revoked,request=actor?.pendingHomeRequest,r=record?.issuedStroll?.reference;
    return !closed&&!!r&&!!request&&!actor.pendingTaskRequest&&!actor.closed&&actors.get(r.actorId)===actor&&actor.current===null&&actor.state===6&&record.revokedState===6&&record.safeUntil===r.endTime&&actor.latestSequence===record.revokedSequence&&request.requestSequence===record.revokedSequence&&completedStrollHomeRequestMatches(request,record)?record:null;
  }
  function completedStrollHomeCurrent(reference,actor){
    const record=completedStrollHomeRecord(actor),proof=actor?.strollProof,request=actor?.pendingHomeRequest;
    return !!record&&!!clock&&record.strollAdmitted===true&&!!proof&&proof.assignmentSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&request.requestSequence<=clock.intentSequence&&request.requestedAt<=clock.committedThrough;
  }
  // Correlate one provisional/issued21 with the real23 endpoint. Native21
  // supplies its pose/phases; installation still matches its full attestation.
  // No JS trajectory evaluation or retrospective parent GPU permission.
  function completedFarmCycleSourceMatches(reference,record){
    const r=record?.issuedFarmArrival?.reference,q=r?.sourceRequest,s=reference.sourceBody,p=s?.pose;
    return !!q&&reference.sourceCycleSequence===0&&s.kind==='native-farm-arrival-idle-source'&&s.actorId===r.actorId&&s.bodyId===r.bodyId&&s.profile===q.profile&&s.workerProfile===q.workerProfile&&s.centerId===q.centerId&&s.bodyFlags===q.bodyFlags&&s.authorityEpoch===r.worldBoundary.authorityEpoch&&s.nativeSession===r.worldBoundary.nativeSession&&s.sourceSequence===record.assignmentSequence&&s.sourceAt===r.endTime&&reference.worldBoundary.effectiveTime>=r.endTime&&p.radius===q.pose.radius&&p.x===r.destination.x&&p.z===r.destination.z;
  }
  // Approach22 borrows the same actual23 body proof as stationary21.
  // Only bounded source metadata survives in the new record, never an old
  // executable lease or a reconstructed native phase/trajectory.
  function completedFarmStrollSourceMatches(reference,record){
    return !!reference.sourceFarm&&reference.sourceCycleSequence===0&&completedFarmCycleSourceMatches({sourceCycleSequence:0,sourceBody:reference.sourceFarm,worldBoundary:reference.worldBoundary},record);
  }
  function strollFarmPreparationSourceMatches(reference,actor){
    const proof=actor?.farmArrivalProof;
    return !!proof&&actor.current?.farmArrivalAdmitted===true&&farmArrivalRecordCurrent(proof.reference,actor)&&completedFarmStrollSourceMatches(reference,actor.current);
  }
  // Reuse the revoked native record for one terminal body awaiting Task/Home.
  // Native ancestry bounds candidate body IDs even without old GPU admission;
  // only the previously installed proof may keep drawing the finite old data.
  function completedFarmGoalRecord(actor){
    const record=actor?.revoked,task=actor?.pendingTaskRequest,home=actor?.pendingHomeRequest,request=task??home,r=record?.issuedFarmArrival?.reference;
    return !closed&&!!r&&!!request&&!(task&&home)&&!actor.closed&&actors.get(r.actorId)===actor&&actor.current===null&&actor.state===6&&record.revokedState===6&&record.safeUntil===r.endTime&&actor.latestSequence===record.revokedSequence&&request.requestSequence===record.revokedSequence&&request.requestSequence>record.assignmentSequence&&request.requestedAt>=r.endTime&&request.actorId===r.actorId&&(task?request.requestHandle.authorityEpoch===r.worldBoundary.authorityEpoch&&request.requestHandle.session===r.worldBoundary.nativeSession:completedFarmHomeRequestMatches(home,record))?record:null;
  }
  function completedFarmGoalCurrent(reference,actor){
    const record=completedFarmGoalRecord(actor),proof=actor?.farmArrivalProof,request=actor?.pendingTaskRequest??actor?.pendingHomeRequest;
    return !!record&&!!clock&&record.farmArrivalAdmitted===true&&!!proof&&proof.assignmentSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&request.requestSequence<=clock.intentSequence&&request.requestedAt<=clock.committedThrough;
  }
  function farmArrivalRecordCurrent(reference,actor){const record=actor?.current,proof=actor?.farmArrivalProof;return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===record&&!!record&&actor.latestSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&record.startTime===proof?.reference.worldBoundary.effectiveTime&&proof?.assignmentSequence===record.assignmentSequence&&proof.assignmentSequence<=clock.intentSequence||completedFarmGoalCurrent(reference,actor);}
  function homeRecordCurrent(reference,actor){const record=actor?.current,proof=actor?.homeProof;return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===record&&!!record&&actor.latestSequence===record.assignmentSequence&&sameHandle(record.handle,reference.expectedRouteHandle)&&record.startTime===proof?.reference.worldBoundary.effectiveTime&&proof?.assignmentSequence===record.assignmentSequence;}
  function restoreFarmBirthRetreat(source,members){
    const [home,retreat]=members;
    const ref=home?.proof.reference,request=ref?.sourceRequest,animal=retreat?.proof.reference;
    const actor=actors.get(ref?.actorId);
    if(!source||Object.keys(source).length!==4||!id(source.farmBirthHit)||!id(source.raidSpawnSequence)||
       members.length!==2||home.kind!==18||retreat.kind!==26||home.proof.gateIds.length||animal.purpose!=='retreat'||
       source.workerActor!==ref.actorId||source.animalActor!==animal.actorId||source.raidSpawnSequence!==request?.raidSpawnSequence||
       source.farmBirthHit!==request.flightRecoveryHit||source.farmBirthHit!==source.raidSpawnSequence+1||!actor||actor.restoredFarmBirthRetreat)
      throw Error('Recovered Farm birth differs from its acquired pair');
    actor.restoredFarmBirthRetreat=Object.freeze({home:request,animal:animal.actorId,body:animal.bodyId});
  }
  function sameCarryProof(a,b){try{return JSON.stringify(copyNativeTaskConsequenceAttestation(a))===JSON.stringify(copyNativeTaskConsequenceAttestation(b));}catch{return false;}}
  // accept/install establish the immutable source match once; replay reads
  // the same installed proof and live request sequence without pose rescans.
  function settlementState(actor,proof){return actor.state===7&&actor.latestSequence===proof.settlementSequence||!proof.reference.home&&actor.state===6&&actor.latestSequence>proof.settlementSequence&&(actor.pendingTaskRequest?.requestSequence===actor.latestSequence||actor.pendingHomeRequest?.requestSequence===actor.latestSequence&&(actor.settlementProof===proof||nativeHomeRequestContinuesIdle(actor.pendingHomeRequest,proof)));}
  function settlementRecordCurrent(reference,actor){const proof=actor?.settlementProof,record=actor?.settlementRecord;return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.current===null&&!!proof&&!!record&&record.settlementSequence===proof.settlementSequence&&settlementState(actor,proof);}
  function settlementCurrent(reference,actor){return settlementRecordCurrent(reference,actor)&&nativeTaskSettlementAttestationCovers(actor.settlementProof,reference);}
  function stationarySequenceCurrent(actor,kind,ownerSequence){
    const cancelled=actor.pendingTaskCancellation;
    return actor.latestSequence===ownerSequence||cancelled?.sequence===actor.latestSequence&&cancelled.owner.kind===kind&&cancelled.owner.sequence===ownerSequence;
  }
  function initialBodyState(actor,proof){return actor.state===7&&stationarySequenceCurrent(actor,20,proof.bodySequence)||actor.state===6&&actor.latestSequence>proof.bodySequence&&(actor.pendingTaskRequest?.requestSequence===actor.latestSequence||actor.pendingHomeRequest?.requestSequence===actor.latestSequence);}
  function initialBodyRecordCurrent(reference,actor){const proof=actor?.initialIdleBodyProof,record=actor?.initialIdleBodyRecord;return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.current===null&&!!proof&&!!record&&record.bodySequence===proof.bodySequence&&proof.bodySequence<=clock.intentSequence&&initialBodyState(actor,proof);}
  function installInitialIdleBodyRecord(actor,value){
    const r=value.reference;
    actor.initialIdleBodySource.request=r.sourceRequest;actor.initialIdleBodyProof=value;
    actor.initialIdleBodyRecord={actorId:r.actorId,bodyId:r.bodyId,bodySequence:value.bodySequence,startTime:r.worldBoundary.effectiveTime,safeUntil:Infinity,lastDrawTime:null};
  }
  function cycleHomeMatches(request,proof){return nativeHomeRequestContinuesIdleCycle(request,proof);}
  function cycleState(actor,proof){return actor.state===7&&(stationarySequenceCurrent(actor,21,proof.cycleSequence)||actor.pendingIdleCycleRequest?.sourceCycle.cycleSequence===proof.cycleSequence&&actor.latestSequence===actor.pendingIdleCycleRequest.requestSequence)||actor.state===6&&actor.latestSequence>proof.cycleSequence&&(actor.pendingTaskRequest?.requestSequence===actor.latestSequence||actor.pendingHomeRequest?.requestSequence===actor.latestSequence);}
  function cycleRecordCurrent(reference,actor){const proof=actor?.idleCycleProof,record=actor?.idleCycleRecord;return !closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.current===null&&!!proof&&!!record&&actor.idleCycleSource?.binding===proof&&record.cycleSequence===proof.cycleSequence&&proof.cycleSequence<=clock.intentSequence&&cycleState(actor,proof);}
  function installIdleCycleRecord(actor,source){
    const value=source.binding,r=value.reference,startTime=r.worldBoundary.effectiveTime;
    actor.idleCycleProof=value;
    actor.idleCycleRecord={actorId:r.actorId,bodyId:r.bodyId,cycleSequence:value.cycleSequence,startTime,
      phaseDelay:source.phaseDelay,phaseUntil:Math.min(startTime+r.duration,source.phaseUntil),safeUntil:source.frozenRequest?.requestedAt??Infinity,lastDrawTime:null};
  }
  // Keep one cosmetic delay on the existing association, never old bindings.
  // Inherit only from an installed predecessor playing the same terminal clip.
  function inheritedIdleCyclePhaseDelay(binding,actor){
    const r=binding.reference,proof=actor?.idleCycleProof,previous=proof?.reference,record=actor?.idleCycleRecord;
    // Acquired17 uses a native origin-modulo Idle clock. Retain that phase
    // at the actual21 commit, not its prepared epoch or a Game wall clock.
    // The existing host drops phaseDelay at REST->WATCH's native knot.
    if(r.sourceCycleSequence===0&&r.sourceBody.kind==='native-settled-worker-idle-source'&&settledIdlePreparationSourceMatches(r.sourceBody,actor))return r.worldBoundary.effectiveTime;
    if(!r.sourceCycleSequence||proof?.cycleSequence!==r.sourceCycleSequence||!record||!cycleRecordCurrent(previous,actor))return 0;
    const terminal=previous.initialState.mode==='watch'||floorFloat32(previous.duration)>=nativeIdleCycleWatchKnot(previous)?'watch':'rest';
    if(r.initialState.mode!==terminal)return 0;
    const retained=r.initialState.mode===previous.initialState.mode?record.phaseDelay:0;
    return retained+Math.max(0,r.worldBoundary.effectiveTime-previous.worldBoundary.effectiveTime-previous.duration);
  }
  function settledIdlePreparationSourceMatches(value,actor){
    const proof=actor?.settlementProof;
    return !!proof&&!closed&&!!clock&&!actor.closed&&actors.get(value?.actorId)===actor&&actor.state===7&&actor.current===null&&actor.latestSequence===proof.settlementSequence&&proof.settlementSequence<=clock.intentSequence&&!actor.pendingTaskRequest&&!actor.pendingHomeRequest&&settlementRecordCurrent(proof.reference,actor)&&nativeSettledIdleSourceMatches(value,proof);
  }
  function cyclePreparationSourceMatches(reference,actor){
    if(!actor||actor.closed)return false;
    if(reference.sourceCycleSequence===0&&reference.sourceBody.kind==='native-settled-worker-idle-source')return settledIdlePreparationSourceMatches(reference.sourceBody,actor);
    if(reference.sourceCycleSequence===0&&reference.sourceBody.kind==='native-idle-stroll-failed-source'){
      const request=actor.pendingIdleStrollRequest;
      return !!request&&idleStrollRequestCurrent(request,actor)&&sameNativeIdleStrollRequestReference(reference.sourceBody.sourceRequest,request)&&reference.worldBoundary.effectiveTime>=request.requestedAt;
    }
    if(reference.sourceCycleSequence===0&&reference.sourceBody.kind==='native-farm-arrival-idle-source'){
      const proof=actor.farmArrivalProof;
      return !!proof&&farmArrivalRecordCurrent(proof.reference,actor)&&completedFarmCycleSourceMatches(reference,actor.current);
    }
    if(reference.sourceCycleSequence===0&&isNativeIdleStrollArrivalSource(reference.sourceBody)){
      const proof=actor.strollProof;return !!proof&&strollRecordCurrent(proof.reference,actor)&&nativeIdleStrollArrivalSourceMatches(reference.sourceBody,proof)&&reference.worldBoundary.effectiveTime>=reference.sourceBody.sourceAt;
    }
    if(actor.current||actor.state!==7)return false;
    if(reference.sourceCycleSequence===0){const proof=actor.initialIdleBodyProof;return !!proof&&initialBodyRecordCurrent(proof.reference,actor)&&JSON.stringify(proof)===JSON.stringify(reference.sourceBody);}
    const proof=actor.idleCycleProof,request=actor.pendingIdleCycleRequest;
    return !!proof&&!!request&&cycleRecordCurrent(proof.reference,actor)&&proof.cycleSequence===reference.sourceCycleSequence&&actor.latestSequence===request.requestSequence&&(request.idleState.mode==='rest'||reference.version===2&&request.idleState.mode==='watch')&&JSON.stringify(request.idleState)===JSON.stringify(reference.initialState)&&JSON.stringify(proof.reference.sourceBody)===JSON.stringify(reference.sourceBody);
  }
  // Immutable proof associations are checked once per installation. Every replay still
  // checks the live owner, sequence, state and route; revocation clears the proof.
  function proofLeaseCurrent(reference,actor,field,covers,recordCurrent){let observedProof=null,matchesProof=false;return ()=>{const proof=actor?.[field]??null;if(proof!==observedProof){observedProof=proof;matchesProof=!!proof&&covers(proof,reference);}return matchesProof&&recordCurrent(reference,actor);};}
  function stoppedProjection(proof,pose,gateProjection){
    return Object.freeze({proof,readGate(gateId,mechanism){const i=proof.reference.gates.findIndex(g=>g.gateId===gateId&&g.mechanism===mechanism);if(i<0||!gateProjection)throw Error('Native stopped motor has no final projection');return gateProjection[i*3+2];},read(field){if(!Object.hasOwn(NATIVE_STOP_POSE_FIELDS,field))throw TypeError('Invalid native stopped pose field');return pose[NATIVE_STOP_POSE_FIELDS[field]];},homePose(radius){return Object.freeze({x:pose[0],z:pose[1],yaw:pose[4],radius,runPhase:pose[9],walkPhase:pose[10],carryPhase:pose[11],runRemaining:pose[14]});}});
  }
  function installRouteStops(family,boundary,values=[],{bootstrap=false}={}){
    boundary=copyNativeWorldBoundary(boundary);
    if(closed||!clock||bootstrap!==false||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Invalid native moving stop attestation boundary');
    const staged=[],ids=new Set(),bodies=new Set();
    for(const input of values){const value=family.codec.copyAttestation(input),{projection,...metadata}=value,proof=Object.freeze(metadata),r=proof.reference,root=actors.get(r.sourceRoute.actorId),rootRecord=root?.revoked,sourceOwner=r.routes.find(owner=>owner.nativeRoute.actorId===r.sourceRoute.actorId);
      if(!sameNativeWorldBoundary(r.worldBoundary,boundary)||stopSourceBody(family,rootRecord,r)!==sourceOwner.bodyId||!matches(rootRecord,r.sourceRoute))throw Error(`Native moving stop lacks its admitted ${family.name} source`);
      if(family===taskStopFamily&&!projection)throw Error('Native task route stop requires its final projection');
      for(let i=0;i<r.routes.length;i++){const owner=r.routes[i],actor=actors.get(owner.nativeRoute.actorId),record=actor?.revoked;
        if(ids.has(owner.nativeRoute.actorId)||bodies.has(owner.bodyId)||!stoppedRecordCurrent(owner,boundary,actor,record)||record.stopProof||proof.preparedReference.worldBoundary.effectiveTime<record.startTime)throw Error('Native moving stop differs from its exact revocations');
        const reference=owner.state===4?stopBody(r,owner):null;
        if(actor.proof&&(reference===null||!sameNativeSuspendedBodyReference(actor.proof,reference)))throw Error('Native moving stop changed an installed body proof');
        ids.add(owner.nativeRoute.actorId);bodies.add(owner.bodyId);staged.push({actor,record,proof,reference,pose:projection?projection.routeEffects.rows.slice(i*26+8,(i+1)*26):null,gateProjection:projection?.gateEffects.rows??null});
      }
    }
    // All validation precedes every write, including a bad later proof.
    for(const {actor,record,proof,reference,pose,gateProjection} of staged){record.stopProof=proof;actor.proof=reference;actor.stoppedProjection=pose?stoppedProjection(proof,pose,gateProjection):null;}
    return staged.length;
  }
  function admitRouteStop(family,value,{preparingWorldBoundary=null}={}){
    const reference=family.codec.copyReference(value),boundary=copyNativeWorldBoundary(preparingWorldBoundary),root=actors.get(reference.sourceRoute.actorId),rootRecord=root?.current??root?.revoked,
      owners=reference.routes.map(owner=>{const actor=actors.get(owner.nativeRoute.actorId);return {owner,actor,record:actor?.current??actor?.revoked};});
    const sourceOwner=reference.routes.find(owner=>owner.nativeRoute.actorId===reference.sourceRoute.actorId);
    const sourceCurrent=()=>stopSourceBody(family,rootRecord,reference)===sourceOwner.bodyId&&(family===taskStopFamily||
      !!root?.[family.proof]&&(family===farmStopFamily?farmArrivalRecordCurrent:strollRecordCurrent)(root[family.proof].reference,root));
    const pending=()=>!closed&&!!clock&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&clock.committedThrough>=reference.worldBoundary.effectiveTime&&sourceCurrent()&&owners.every(({owner,actor,record})=>!!actor&&!actor.closed&&actors.get(owner.nativeRoute.actorId)===actor&&actor.current===record&&active.get(owner.nativeRoute.actorId)===record&&actor.state===1&&matches(record,owner.nativeRoute)&&record.startTime<=reference.worldBoundary.effectiveTime);
    let observed=null,covers=false,actualBodies=[];
    const current=()=>{const proof=rootRecord?.stopProof??null;if(proof!==observed){observed=proof;covers=!!proof&&family.codec.attestationCovers(proof,reference);actualBodies=covers?proof.reference.routes.map(owner=>owner.state===4?stopBody(proof.reference,owner):null):[];}
      return covers&&owners.every(({owner,actor,record},i)=>record?.stopProof===proof&&stoppedRecordCurrent(owner,proof.reference.worldBoundary,actor,record)&&(owner.state===4?suspendedCurrent(actualBodies[i],record,actor):actor.proof===null));};
    if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!matches(rootRecord,reference.sourceRoute)||!current()&&!pending()){const error=Error(`Native moving stop is obsolete or lacks its admitted ${family.name}`);error.code=family.errorCode;throw error;}
    counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get binding(){return current()?observed:null;}});
  }
  function admitRouteStoppedBody(family,value,{preparingWorldBoundary=null}={}){
    const reference=family.codec.copyStoppedBody(value),owner=reference.stop.routes.find(r=>r.nativeRoute.actorId===reference.actorId),actor=actors.get(reference.actorId),record=actor?.current??actor?.revoked;
    let observed=null,covers=false,body=null;
    const current=()=>{const proof=record?.stopProof??null;if(proof!==observed){observed=proof;covers=!!proof&&family.codec.attestationCovers(proof,reference.stop);body=covers?stopBody(proof.reference,owner):null;}
      return covers&&actor?.stoppedProjection?.proof===observed&&(stoppedRecordCurrent(owner,observed.reference.worldBoundary,actor,record)&&suspendedCurrent(body,record,actor)||stoppedHomeCurrent(actor,record,body)||stoppedTaskCurrent(actor,record,body));};
    const retiredByBirthContact=()=>family===farmStopFamily&&!!actor?.farmBirthRetiredStop&&
      family.codec.attestationCovers(actor.farmBirthRetiredStop,reference.stop);
    if(retiredByBirthContact()){
      const error=Error('Farm birth contact has retired its stopped body');
      error.code=family.errorCode;
      throw error;
    }
    const bundle=current()?null:admitRouteStop(family,reference.stop,{preparingWorldBoundary});
    const pending=()=>!!bundle&&bundle.isPrepared()&&actor?.current===record&&active.get(reference.actorId)===record&&actor.state===1&&matches(record,owner.nativeRoute);
    if(!current()&&!pending())throw Error('Native stopped body lacks its acquired final projection');
    return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),retiredByBirthContact,get bodyReference(){return current()?body:null;},value(field){if(!current())throw Error('Native stopped body projection is obsolete');return field==='age'?observed.reference.worldBoundary.effectiveTime-record.startTime:actor.stoppedProjection.read(field);}});
  }
  return {
    admitRestoredWallRepair(reference){
      const key=restoredWallRepairKey(reference),declaration=restoredRepairs.get(key);if(closed||!clock||!declaration)throw Error('Restored wall Repair has no current authority declaration');
      return Object.freeze({declaration,end:declaration.reference.at+WALL_REPAIR_DURATION,isCurrent:()=>!closed&&!!clock&&restoredRepairs.get(key)===declaration});
    },
    // Metadata only. It cannot authorize drawing, movement or installation of
    // an executable binding and expires with the existing actor/control record.
    pendingInitialIdleRequest(actorId){const actor=actors.get(actorId),request=actor?.pendingInitialIdleRequest;return request&&initialIdleRequestCurrent(request,actor)?request:null;},
    pendingFarmArrivalRequest(actorId){const actor=actors.get(actorId),request=actor?.pendingFarmArrivalRequest;return request&&farmArrivalRequestCurrent(request,actor)?request:null;},
    pendingIdleStrollRequest(actorId){const actor=actors.get(actorId),request=actor?.pendingIdleStrollRequest;return request&&idleStrollRequestCurrent(request,actor)?request:null;},
    pendingIdleCycleRequest(actorId){const actor=actors.get(actorId),request=actor?.pendingIdleCycleRequest;return !closed&&!!clock&&!!request&&!actor.closed&&actor.state===7&&actor.current===null&&actor.latestSequence===request.requestSequence&&request.requestSequence<=clock.intentSequence?request:null;},
    accept,admitAnimalCrop,installAnimalCrop,restoreFarmBirthRetreat,verifyEncounterRetreatGo,shieldCropStopCurrent,shieldCropStopAtBoundary,shieldCropExpirySource,
    installIdleCycles(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||bootstrap!==false||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Native Idle cycle requires prepared admission at its current boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeIdleCycleAttestation(input),r=value.reference,actor=actors.get(r.actorId),source=actor?.idleCycleSource;
        if(!sameNativeWorldBoundary(r.worldBoundary,boundary)||value.cycleSequence>sequence||value.cycleSequence>clock.intentSequence||ids.has(r.actorId)||bodies.has(r.bodyId)||!actor||actor.closed||actor.current||actor.actionProof||actor.settlementProof||actor.initialIdleBodyProof||actor.idleCycleProof||!source||source.fromBaseline||!sameNativeIdleCycleAttestation(value,source.binding)||actor.latestSequence>clock.intentSequence||!cycleState(actor,value))throw Error('Native Idle cycle differs from its issued program or current owner');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,source});
      }
      for(const {actor,source} of staged)installIdleCycleRecord(actor,source);return staged.length;
    },
    admitIdleCycle(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeIdleCycleReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary),fromFailed=reference.sourceCycleSequence===0&&reference.sourceBody.kind==='native-idle-stroll-failed-source',fromStroll=reference.sourceCycleSequence===0&&isNativeIdleStrollArrivalSource(reference.sourceBody),fromFarm=reference.sourceCycleSequence===0&&reference.sourceBody.kind==='native-farm-arrival-idle-source',fromSettlement=reference.sourceCycleSequence===0&&reference.sourceBody.kind==='native-settled-worker-idle-source',source=reference.sourceCycleSequence?actor?.idleCycleProof:fromFailed?actor?.pendingIdleStrollRequest:fromStroll?actor?.strollProof:fromFarm?actor?.farmArrivalProof:fromSettlement?actor?.settlementProof:actor?.initialIdleBodyProof,next=actor?.pendingIdleCycleRequest,sourceMatches=cyclePreparationSourceMatches(reference,actor),current=proofLeaseCurrent(reference,actor,'idleCycleProof',nativeIdleCycleAttestationCovers,cycleRecordCurrent);
      let observed=null,issuedMatches=false;
      const issued=()=>{const found=actor?.idleCycleSource??null;if(found!==observed){observed=found;issuedMatches=!!found&&!found.fromBaseline&&nativeIdleCycleAttestationCovers(found.binding,reference);}return issuedMatches&&!closed&&!!clock&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.current===null&&cycleState(actor,observed.binding);};
      const pending=()=>sourceMatches&&!closed&&!!clock&&!actor.closed&&actors.get(reference.actorId)===actor&&(fromSettlement?actor.settlementProof===source&&cyclePreparationSourceMatches(reference,actor):fromFailed?actor.pendingIdleStrollRequest===source&&cyclePreparationSourceMatches(reference,actor):fromStroll||fromFarm?(fromFarm?actor.farmArrivalProof:actor.strollProof)===source&&cyclePreparationSourceMatches(reference,actor):actor.current===null&&actor.state===7&&(reference.sourceCycleSequence?actor.idleCycleProof===source&&actor.pendingIdleCycleRequest===next&&cycleRecordCurrent(source.reference,actor):actor.initialIdleBodyProof===source&&initialBodyRecordCurrent(source.reference,actor)))&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&clock.intentSequence>=reference.sourceControlSequence&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime;
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()&&!issued()){const error=Error('Native Idle cycle is obsolete or lacks its admitted source');error.code='native-idle-cycle-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending()||issued(),get idleCycleRecord(){return current()?actor.idleCycleRecord:null;},get executionEpoch(){return current()?actor.idleCycleProof.reference.worldBoundary.effectiveTime:null;},get executionEnd(){return current()?actor.idleCycleRecord.phaseUntil:null;}});
    },
    installInitialIdleBodies(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||bootstrap!==false||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Native initial Idle body requires prepared admission at its current boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeInitialIdleBodyAttestation(input),r=value.reference,actor=actors.get(r.actorId),source=actor?.initialIdleBodySource;
        const action=nativeInitialIdleActionSource(r),cancellation=r.cancellationSource,
          sourceMatches=cancellation?cancellation.phase===6?nativeTaskCancellationMatchesPendingAction(cancellation,source?.pendingActionSource):cancellation.phase===15?nativeTaskCancellationMatchesAction(cancellation,source?.cancelledActionSource):taskRouteCancellationMatches(cancellation,source?.taskRouteSource):
            action?sameActionProof(source?.actionSource,action):sameNativeInitialIdleRequestReference(source?.request,r.sourceRequest);
        if(!sameNativeWorldBoundary(r.worldBoundary,boundary)||value.bodySequence>sequence||value.bodySequence>clock.intentSequence||r.sourceControlSequence!==value.bodySequence-1||ids.has(r.actorId)||bodies.has(r.bodyId)||!actor||actor.closed||actor.current||actor.actionProof||actor.settlementProof||actor.initialIdleBodyProof||!sourceMatches||source.bodySequence!==value.bodySequence||source.at!==boundary.effectiveTime||!initialBodyState(actor,value))throw Error('Native initial Idle body differs from its issued request or current owner');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,value});
      }
      for(const {actor,value} of staged){
        if(value.reference.cancellationSource?.phase===25){actor.revoked=null;actor.proof=null;actor.stoppedProjection=null;}
        installInitialIdleBodyRecord(actor,value);
      }return staged.length;
    },
    admitInitialIdleBody(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeInitialIdleBodyReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary),source=actor?.pendingInitialIdleRequest,action=nativeInitialIdleActionSource(reference),cancellation=reference.cancellationSource,
        sourceMatches=!!source&&sameNativeInitialIdleRequestReference(reference.sourceRequest,source),
        current=proofLeaseCurrent(reference,actor,'initialIdleBodyProof',nativeInitialIdleBodyAttestationCovers,initialBodyRecordCurrent),
        pending=()=>sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime&&
          (cancellation?cancellation.phase===6?actor?.state===6&&actor.latestSequence===actor.pendingActionRequest?.requestSequence&&
            actor.pendingActionRequest?.authorityEpoch===authorityEpoch&&nativeTaskCancellationMatchesPendingAction(cancellation,actor.pendingActionRequest):cancellation.phase===15?!!actor?.actionProof&&actionCurrent(actor.actionProof.reference,actor)&&nativeTaskCancellationMatchesAction(cancellation,actor.actionProof):
            taskRouteCancellationMatches(cancellation,currentTaskRouteCancellationOwner(actor)):
            action?actionCurrent(action.reference,actor)&&sameActionProof(actor.actionProof,action):sourceMatches&&actor.pendingInitialIdleRequest===source&&initialIdleRequestCurrent(source,actor));
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native initial Idle body is obsolete or lacks its direct pending source');error.code='native-initial-idle-body-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get initialIdleBodyRecord(){return current()?actor.initialIdleBodyRecord:null;},get executionEpoch(){return current()?actor.initialIdleBodyProof.reference.worldBoundary.effectiveTime:null;}});
    },
    installSettlements(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||typeof bootstrap!=='boolean'||!Array.isArray(values)||values.length>32768||!bootstrap&&(!boundary||boundary.effectiveTime!==clock.committedThrough)||boundary&&(boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession))throw Error('Invalid native settlement boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeTaskSettlementAttestation(input),r=value.reference,world=r.worldBoundary,actor=actors.get(r.actorId),source=actor?.settlementSource,old=source?.record;
        if(world.authorityEpoch!==authorityEpoch||world.nativeSession!==clock.nativeSession||world.effectiveTime>clock.committedThrough||value.settlementSequence>sequence||boundary&&(world.ticket>boundary.ticket||world.effectiveTime>boundary.effectiveTime)||ids.has(r.actorId)||bodies.has(r.bodyId)||actor?.closed||actor?.current||actor?.actionProof||actor?.proof||
          (bootstrap?actor&&!settlementState(actor,value):!sameNativeWorldBoundary(world,boundary)||!actor||!settlementState(actor,value)||actor.revoked!==old||old.revokedState!==7||old.revokedSequence!==value.settlementSequence||old.safeUntil!==world.effectiveTime||!sameHandle(old.handle,r.sourceCarry.reference.expectedRouteHandle)||old.assignmentSequence!==r.sourceCarry.assignmentSequence||!sameCarryProof(source.proof,r.sourceCarry)))throw Error('Native settlement differs from its issued body or source Carry');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push(value);
      }
      for(const value of staged){const r=value.reference,actor=actorContext(r.actorId);if(actor.state===null){actor.state=7;actor.latestSequence=value.settlementSequence;}actor.settlementProof=value;actor.settlementRecord={actorId:r.actorId,bodyId:r.bodyId,settlementSequence:value.settlementSequence,startTime:r.worldBoundary.effectiveTime,safeUntil:Infinity,lastDrawTime:null};}return staged.length;
    },
    admitSettlement(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeTaskSettlementReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary),current=proofLeaseCurrent(reference,actor,'settlementProof',nativeTaskSettlementAttestationCovers,settlementRecordCurrent),pending=()=>consequenceCurrent(reference.sourceCarry.reference,actor)&&sameCarryProof(actor.consequenceProof,reference.sourceCarry)&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime;
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native settlement is obsolete or lacks direct Carry/body proof');error.code='native-settlement-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get settlementRecord(){return current()?actor.settlementRecord:null;},get executionEpoch(){return current()?actor.settlementProof.reference.worldBoundary.effectiveTime:null;}});
    },
    workdayIdleCurrent(proof){
      const actor=actors.get(proof.reference.actorId);
      return !!actor?.idleCycleProof&&cycleState(actor,actor.idleCycleProof)&&
        actor.state===7&&actor.latestSequence===proof.cycleSequence&&sameNativeIdleCycleAttestation(actor.idleCycleProof,proof);
    },
    workdayHomeCurrent(home){return homeRequestCurrent(home,actors.get(home.actorId));},
    admitHomeArrival(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeHomeArrivalReference(value),boundary=copyNativeWorldBoundary(preparingWorldBoundary),actor=actors.get(reference.actorId),record=actor?.current,source=actor?.homeProof,w=reference.worldBoundary,home=reference.sourceHome;
      const sameSource=!!source&&source.assignmentSequence===home.assignmentSequence&&sameNativeHomeRouteReference(source.reference,home.reference)&&sameNativeHomeRouteReference(source.preparedReference,home.preparedReference)&&JSON.stringify(source.gateIds)===JSON.stringify(home.gateIds);
      const prepared=()=>sameSource&&!closed&&!!clock&&sameNativeWorldBoundary(boundary,w)&&w.authorityEpoch===authorityEpoch&&w.nativeSession===clock.nativeSession&&w.effectiveTime<=clock.committedThrough&&reference.sourceControlSequence<=sequence&&actor.homeProof===source&&actor.current===record&&homeRecordCurrent(home.reference,actor);
      if(!prepared()){const error=Error('Native Home absence lacks its exact current source and prepared boundary');error.code='native-home-arrival-admission-obsolete';throw error;}
      // The existing revoked record is updated by the direct ordered log. This
      // lease validates a single retirement at release, never movement/draw time.
      const validateCommitted=value=>{
        const proof=copyNativeHomeArrivalAttestation(value),r=proof.reference,at=r.worldBoundary.effectiveTime;
        if(closed||!clock||!sameNativeHomeArrivalReference(proof.preparedReference,reference)||proof.retiredSequence!==sequence||clock.intentSequence!==sequence||clock.committedThrough!==at||r.worldBoundary.nativeSession!==clock.nativeSession||actors.has(reference.actorId)||active.has(reference.actorId)||!actor.closed||actor.current!==null||actor.latestSequence!==proof.retiredSequence||actor.state!==5||actor.revoked!==record||record.revokedSequence!==proof.retiredSequence||record.revokedState!==5||record.safeUntil!==at||record.assignmentSequence!==home.assignmentSequence||!sameHandle(record.handle,home.reference.expectedRouteHandle))throw Error('Native Home absence lacks its issued retirement');
        if(home.reference.sourceRequest?.raidSpawnSequence)retiredRefuge=proof;
        return proof;
      };
      counters.admissions++;return Object.freeze({reference,isPrepared:prepared,validateCommitted});
    },

    centerRuinRefugeCurrent(proof){
      const actor=proof.reference.actorId;
      return !closed&&clock?.intentSequence===proof.retiredSequence&&sequence===proof.retiredSequence&&
        !actors.has(actor)&&!active.has(actor)&&sameNativeHomeArrivalAttestation(retiredRefuge,proof);
    },
    gateRuinActiveHomeCurrent({approach,home,sourceControlSequence}){
      const actor=actors.get(approach.reference.actorId);
      return !closed&&!!clock&&sourceControlSequence===clock.intentSequence&&
        sameNativeHomeRouteAttestation(liveCenterFlightHome(actor?.raidFlightBirth),home);
    },
    gateRuinRetiredHomeCurrent({approach,retiredHome,collapse,sourceControlSequence}){
      const arrival=retiredRefuge?.reference;
      const birth=actors.get(approach.reference.actorId)?.raidFlightBirth;
      if(liveCenterFlightHome(birth))return false;
      const request=arrival?.sourceHome.reference.sourceRequest;
      const paired=!!birth&&birth.workerActor===arrival?.actorId&&birth.workerBody===arrival.bodyId&&
        birth.raidSpawnSequence===request?.raidSpawnSequence&&birth.sourceSequence<=request.requestSequence&&
        sameNativeWorldBoundary(arrival.worldBoundary,collapse.previous);
      if(!paired)return !retiredHome;
      return !closed&&!!clock&&sameNativeHomeArrivalAttestation(retiredRefuge,retiredHome)&&
        !actors.has(arrival.actorId)&&!active.has(arrival.actorId)&&retiredHome.retiredSequence<=sourceControlSequence&&
        sourceControlSequence<=clock.intentSequence;
    },
    installRecoveredStationaryGateRuin(ref){
      const {proof,at}=ref.finishedStrike;
      if(closed||!clock||actors.size||active.size||finishedCrop||
         at>clock.committedThrough||clock.intentSequence!==ref.sourceControlSequence||sequence!==ref.sourceControlSequence)
        throw Error('Stationary gate ruin differs from its recovery baseline');
      finishedCrop={...proof,retiredSequence:ref.sourceControlSequence,retiredAt:at};
    },
    stationaryGateRuinCurrent(ref){
      const {proof,at}=ref.finishedStrike;
      const id=proof.reference.actorId,last=finishedCrop;
      return !closed&&!!clock&&!!last&&last.retiredAt===at&&last.retiredSequence===ref.sourceControlSequence&&
        last.retiredSequence<=clock.intentSequence&&!actors.has(id)&&!active.has(id)&&
        last.assignmentSequence===proof.assignmentSequence&&last.attackId===proof.attackId&&
        sameNativeAnimalCropReference(last.reference,proof.reference)&&
        sameNativeAnimalCropReference(last.preparedReference,proof.preparedReference);
    },
    centerRuinStationaryMembersCurrent(ruin){
      if(closed||!clock||liveWaveWaiting.size!==(ruin.waiting?.bodies.length??0))return false;
      if(ruin.waiting){
        if(ruin.waiting.raidSpawnSequence!==lastCropWaveSpawn)return false;
        for(const row of ruin.waiting.bodies){
          const id=row.actorId,pose=liveWaveWaiting.get(id);
          if(!pose||cropCohortBodies.get(id)!==row.bodyId||actors.has(id)||active.has(id)||
             row.at!==(pose.poseAt??pose.at)||row.since<pose.at||
             !['bodyId','x','z','yaw','phase','radius','exitX','exitZ'].every(key=>row[key]===pose[key]))return false;
        }
      }
      const expected=new Map((ruin.pendingRoutes??[]).map(request=>[request.actorId,request]));
      const finished=new Map((ruin.finishedStrikes??[]).map(row=>[row.proof.reference.actorId,row]));
      for(const [id,body] of cropCohortBodies){
        const actor=actors.get(id);
        const retired=finishedCohortCrops.get(id);
        // A typed request supersedes the stationary receipt in the census.
        if(retired?.retiredAt<=ruin.boundary.effectiveTime&&(!actor||actor.state===5&&retired.retiredSequence===undefined)){
          const row=finished.get(id),proof=row?.proof;
          if(!proof||actor?.current||actor?.cropRequest||active.has(id)||body!==proof.reference.bodyId||retired.retiredAt!==row.at||
             retired.retiredSequence>ruin.intent||retired.assignmentSequence!==proof.assignmentSequence||retired.attackId!==proof.attackId||
             !sameNativeAnimalCropReference(retired.reference,proof.reference)||
             !sameNativeAnimalCropReference(retired.preparedReference,proof.preparedReference))return false;
          finished.delete(id);
        }
        if(actor?.state!==6||actor.closed||!actor.cropRequest)continue;
        const request=expected.get(id);
        if(!request||actor.current||active.has(id)||request.bodyId!==body||
           actor.latestSequence!==request.requestSequence||JSON.stringify(request)!==JSON.stringify(copyPendingAnimalCrop(actor.cropRequest)))return false;
        expected.delete(id);
      }
      return expected.size===0&&finished.size===0;
    },
    installRecoveredRefuge(value,boundary,workerProof=null,refugeGates=undefined,retainedFixedGate=undefined){
      const proof=copyNativeHomeArrivalAttestation(value),r=proof.reference;
      const gated=refugeGates!==undefined;
      if(gated)copyGatedRefugeOpenings(refugeGates,boundary,proof);
      const stationary=!workerProof&&(gated||matchesNativeStationaryRefuge(boundary,proof)||
        matchesNativeRuinedWallRefuge(boundary,proof,retainedFixedGate));
      const ordinary=workerProof&&matchesNativeOrdinaryRefugeContinuation(boundary,proof,workerProof)&&
        actors.size===1&&actors.has(workerProof.reference.actorId);
      if(closed||!clock||retiredRefuge||workerProof&&(!ordinary||gated)||
         !ordinary&&!stationary&&!r.sourceHome.reference.sourceRequest?.raidSpawnSequence||
         !nativeRecoveryCovers(boundary,r.worldBoundary)||boundary.authorityEpoch!==authorityEpoch||
         boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime>clock.committedThrough||
         proof.retiredSequence>clock.intentSequence||stationary&&(proof.retiredSequence!==clock.intentSequence||actors.size||active.size)||
         actors.has(r.actorId)||active.has(r.actorId))
        throw Error('Recovered Home absence conflicts with the fresh control baseline');
      // Its body stays retired. The receipt is consumed by the same civil
      // Farm request as it would have been on the original Draw.
      if(!stationary&&!ordinary)retiredRefuge=proof;
    },
    installRecoveredGuardianInterruption(fall){
      const pending=fall.pending,actor=actors.get(fall.actor),current=pending?
        actors.size===1&&actor?.state===6&&sameGuardianPendingRequest(actor.cropRequest,pending):actors.size===0;
      if(closed||!current||active.size||clock?.committedThrough!==fall.at||sequence!==(pending?.requestSequence??fall.revocation)||
         clock.nativeSession!==fall.session||authorityEpoch!==fall.reference.worldBoundary.authorityEpoch)
        throw Error('Recovered Guardian pose conflicts with the fresh baseline');
      if(!pending)cancelledCrop={reference:fall.reference,sequence:fall.revocation,at:fall.hitAt,
        terminalPhase:fall.terminalPhase,retreat:fall.retreat};
    },
    installRecoveredEncounterPose(value){
      const pose=copyRecoveredEncounterPose(value);
      const pending=actors.get(pose.workerId);
      if(pose.version===5||pose.version===6){
        const retreat=pose.version===6;
        const peer=actors.get(pose.animalId),route=active.get(pose.animalId),ref=route?.cropBinding?.reference;
        if(closed||clock?.committedThrough!==pose.at||pending||actors.size!==1||active.size!==1||
           !route?.recoveredCrop||peer?.current!==route||ref.purpose!==(retreat?'retreat':'center')||ref.bodyId===pose.workerBody||
           retreat&&ref.worldBoundary.effectiveTime!==(pose.restoredAt??pose.impactAt))
          throw Error('Recovered encounter conflicts with the held animal route');
        const worker=actorContext(pose.workerId);
        worker.state=0;
        if(retreat)worker.encounterRecovery={hit:pose.hit,body:pose.workerBody,at:pose.impactAt};
        else worker.recoveredWorkerImpact=peer.recoveredWorkerImpact=pose;
        return;
      }
      if(pose.version===4){
        const peer=actors.get(pose.animalId),route=active.get(pose.animalId),ref=route?.cropBinding?.reference;
        if(closed||clock?.committedThrough!==pose.at||actors.size!==2||active.size!==1||
           pending?.state!==6||!sameNativeHomeRequestReference(pending.pendingHomeRequest,pose.home)||
           !peer||peer.current!==route||ref?.purpose!=='center'||ref.bodyId===pose.workerBody)
          throw Error('Recovered flight Home conflicts with the fresh baseline');
        peer.raidFlightBirth=Object.freeze({workerActor:pose.workerId,workerBody:pose.workerBody,
          sourceSequence:pose.home.requestSequence,raidSpawnSequence:pose.home.raidSpawnSequence});
        return;
      }
      if(closed||clock?.committedThrough!==pose.at||active.size||
         (pose.home?actors.size!==1||pending?.state!==6||!sameNativeHomeRequestReference(pending.pendingHomeRequest,pose.home):actors.size))
        throw Error('Recovered encounter pose conflicts with the fresh baseline');
      if(pose.home)return;
      const worker=actorContext(pose.workerId);
      worker.state=0;
      worker.encounterRecovery={hit:pose.hit,body:pose.workerBody,at:pose.impactAt};
    },
    prepareRecoveredWorkerRoute(kind,input,boundary,{cohortSize=1,movingCount=cohortSize,sharedCut=false,ruin=null,pendingRuin=null,retainedFixedGate=null,ordinaryWorkers=false,idleCyclePhase=null,strikeHome=null,approachHome=null,refuge=null,nightHomeAt=undefined,pendingGateApproach=null}={}) {
      const profile=nativeWorkerRouteRecoveryProfile(kind),proof=profile.copyAttestation(input),ref=proof.reference;
      const gateApproach=pendingGateApproach===null?null:copyPendingGateApproachRecovery(pendingGateApproach,boundary,proof);
      if(gateApproach&&(kind!==18||!sharedCut||cohortSize!==1||movingCount!==1||gateApproach.at!==clock?.committedThrough||
         gateApproach.pending.requestSequence>sequence||actors.has(gateApproach.pending.actorId)))
        throw Error('Pending gate approach differs from the direct control baseline');
      if(kind===15){
        const actor=actors.get(nativeTaskActionActor(ref.request)),record=actor?.actionRecord,at=clock?.committedThrough;
        const current=()=>!!clock&&clock.committedThrough===at&&clock.intentSequence===sequence&&
          actors.size===cohortSize&&active.size===movingCount&&actor?.actionRecord===record&&record?.lastDrawTime===null&&
          actionCurrent(ref,actor)&&sameActionProof(actor.actionProof,proof);
        const boundariesMatch=sharedCut?ordinaryWorkers&&nativeRecoveryCovers(boundary,ref.worldBoundary):
          cohortSize===1&&sameNativeWorldBoundary(boundary,ref.worldBoundary);
        if(!boundariesMatch||
           boundary.authorityEpoch!==authorityEpoch||clock?.nativeSession!==boundary.nativeSession||
           !(at>=ref.startTime&&(at<ref.endTime||nativeRecoverableCompletedTaskActionKind(ref.request.actionKind)))||!current())
          throw Error('Recovered action conflicts with the fresh control baseline');
        return ()=>{if(!current())throw Error('Recovered action was revoked before materialization');};
      }
      if(kind===17){
        const actor=actors.get(ref.actorId),record=actor?.settlementRecord,at=clock?.committedThrough;
        const current=()=>!!clock&&clock.committedThrough===at&&clock.intentSequence===sequence&&
          actors.size===cohortSize&&active.size===movingCount&&actor?.state===7&&actor.settlementRecord===record&&record?.lastDrawTime===null&&
          settlementCurrent(ref,actor)&&sameSettlementProof(actor.settlementProof,proof);
        const boundariesMatch=sharedCut?ordinaryWorkers&&nativeRecoveryCovers(boundary,ref.worldBoundary):
          cohortSize===1&&sameNativeWorldBoundary(boundary,ref.worldBoundary);
        if(ref.home||!boundariesMatch||
           boundary.authorityEpoch!==authorityEpoch||clock?.nativeSession!==boundary.nativeSession||
           !(at>=ref.worldBoundary.effectiveTime)||!current())
          throw Error('Recovered delivery settlement conflicts with the fresh control baseline');
        return ()=>{if(!current())throw Error('Recovered delivery settlement was revoked before materialization');};
      }
      if(kind===20){
        const actor=actors.get(ref.actorId),source=actor?.initialIdleBodySource,at=clock?.committedThrough;
        const current=()=>!closed&&!!clock&&clock.intentSequence===sequence&&clock.committedThrough===at&&
          !!actor&&!actor.closed&&actors.get(ref.actorId)===actor&&actor.initialIdleBodySource===source&&
          actor.current===null&&!actor.initialIdleBodyProof&&!actor.initialIdleBodyRecord&&initialBodyState(actor,proof);
        if(!ordinaryWorkers||!sharedCut||actors.size!==cohortSize||active.size!==movingCount||
           !profile.sameAttestation(source?.binding,proof)||!nativeRecoveryCovers(boundary,ref.worldBoundary)||
           clock?.nativeSession!==boundary.nativeSession||!(at>=ref.worldBoundary.effectiveTime)||!current())
          throw Error('Recovered initial Idle body conflicts with the fresh control baseline');
        return ()=>{
          if(!current())throw Error('Recovered initial Idle body was revoked before materialization');
          installInitialIdleBodyRecord(actor,proof);
        };
      }
      if(kind===21){
        const actor=actors.get(ref.actorId),source=actor?.idleCycleSource,at=clock?.committedThrough,start=ref.worldBoundary.effectiveTime;
        const next=actor?.pendingIdleCycleRequest,end=start+ref.duration,frozen=source?.frozenRequest;
        const current=()=>!closed&&!!clock&&clock.intentSequence===sequence&&clock.committedThrough===at&&
          !!actor&&actor.idleCycleSource===source&&!actor.idleCycleProof&&actor.pendingIdleCycleRequest===next&&cycleState(actor,proof)&&
          (!frozen||actor.pendingTaskRequest===frozen);
        if(!ordinaryWorkers||!sharedCut||Boolean(ref.sourceCycleSequence)!==!!idleCyclePhase||
           idleCyclePhase&&!nativeIdleCycleRecoveryPhaseMatches(idleCyclePhase,proof)||actors.size!==cohortSize||active.size!==movingCount||
           !source?.fromBaseline||!sameNativeIdleCycleAttestation(source.binding,proof)||!nativeRecoveryCovers(boundary,ref.worldBoundary)||
           clock?.nativeSession!==boundary.nativeSession||!(frozen?frozen.requestedAt>=start&&frozen.requestedAt<end&&frozen.requestedAt<=at&&!next:
             at>=start&&(at<end?!next:next?.requestedAt>=end))||!current())
          throw Error('Recovered Idle cycle conflicts with the fresh control baseline');
        return ()=>{
          if(!current())throw Error('Recovered Idle cycle was revoked before materialization');
          source.phaseDelay=idleCyclePhase?.phaseDelay??(ref.sourceBody.kind==='native-settled-worker-idle-source'?start:0);
          installIdleCycleRecord(actor,source);
        };
      }
      if(kind===12||kind===24||kind===25){
        const heldFarm=kind===24&&proof.held,heldTask=kind===25&&proof.cancellation,at=clock?.committedThrough;
        if(heldFarm||heldTask){
          const pending=heldTask&&proof.request,actor=actors.get(ref.actorId);
          const current=()=>!closed&&clock?.committedThrough===at&&clock.intentSequence===sequence&&!active.has(ref.actorId)&&
            (pending?actors.get(ref.actorId)===actor&&actor?.state===6&&actor.latestSequence===pending.requestSequence&&
              !actor.current&&!actor.revoked&&!actor.proof&&!actor.stoppedProjection&&
              JSON.stringify(actor.pendingTaskRequest)===JSON.stringify(pending):!actors.has(ref.actorId));
          if((heldFarm?(actors.size!==cohortSize||active.size!==movingCount||
               !(sharedCut?ordinaryWorkers&&nativeRecoveryCovers(boundary,ref.worldBoundary):sameNativeWorldBoundary(boundary,ref.worldBoundary))||
               at!==heldFarm.executedThrough):
              (sharedCut&&!ordinaryWorkers||actors.size!==(sharedCut?cohortSize:Number(!!pending))||active.size!==(sharedCut?movingCount:0)||!sameNativeWorldBoundary(boundary,ref.worldBoundary)||
                at<ref.worldBoundary.effectiveTime||pending&&pending.requestSequence>sequence))||
             boundary.authorityEpoch!==authorityEpoch||clock?.nativeSession!==boundary.nativeSession||
             proof.revokedSequence>sequence||!current())
            throw Error('Recovered worker stop differs from its held allocation');
          return ()=>{
            if(!current())throw Error('Recovered worker stop changed before materialization');
            const actor=actorContext(ref.actorId),{projection,...stop}=proof.proof;
            const index=stop.reference.routes.findIndex(owner=>owner.nativeRoute.actorId===ref.actorId);
            const source=stop.reference.routes[index].nativeRoute;
            if(!pending){actor.state=4;actor.latestSequence=proof.revokedSequence;}
            if(heldTask){actor.taskId=heldTask.taskId;actor.targetId=heldTask.targetId;}
            actor.revoked={actorId:ref.actorId,handle:source.routeHandle,assignmentSequence:source.assignmentSequence,
              startTime:(proof.farm??proof.task).reference.worldBoundary.effectiveTime,safeUntil:stop.reference.worldBoundary.effectiveTime,lastDrawTime:null,
              actor,revokedState:4,revokedSequence:proof.revokedSequence,stopProof:stop,
              ...(pending?{stoppedTaskRequest:actor.pendingTaskRequest}:{}),
              ...(heldTask?{issuedStart:proof.task,taskStopBodyId:ref.bodyId}:{issuedFarmArrival:proof.farm,farmArrivalAdmitted:true})};
            actor.proof=proof.bodyReference;
            actor.stoppedProjection=stoppedProjection(stop,projection.routeEffects.rows.slice(index*26+8,(index+1)*26),projection.gateEffects.rows);
          };
        }
        const home=kind===25,field=home?'pendingHomeRequest':'pendingTaskRequest',requestField=home?'stoppedHomeRequest':'stoppedTaskRequest';
        const actor=actors.get(ref.actorId),request=actor?.[field];
        const cohortCurrent=()=>sharedCut?kind===12&&ordinaryWorkers&&actors.size===cohortSize&&active.size===movingCount:
          cohortSize===1&&actors.size===1&&active.size===0;
        const current=()=>!closed&&!!clock&&clock.committedThrough===at&&clock.intentSequence===sequence&&
          cohortCurrent()&&actor?.state===6&&actors.get(ref.actorId)===actor&&actor[field]===request&&!actor.current&&!actor.revoked&&
          !actor.proof&&!actor.stoppedProjection&&actor.latestSequence===request?.requestSequence;
        if(!sameNativeWorldBoundary(boundary,ref.worldBoundary)||boundary.authorityEpoch!==authorityEpoch||
           clock?.nativeSession!==boundary.nativeSession||at<proof.request.requestedAt||
           !request||JSON.stringify(request)!==JSON.stringify(proof.request)||!current())
          throw Error('Recovered stopped worker differs from its pending request');
        return ()=>{
          if(!current())throw Error('Recovered stopped worker was revoked before materialization');
          const {projection,...stop}=proof.proof,p=stop.reference.sourceRoute,predecessor=proof.carry??proof.task??proof.farm??proof.stroll;
          actor.revoked={actorId:ref.actorId,handle:p.routeHandle,assignmentSequence:p.assignmentSequence,
            startTime:predecessor.reference.worldBoundary.effectiveTime,safeUntil:ref.worldBoundary.effectiveTime,lastDrawTime:null,actor,
            revokedState:4,revokedSequence:proof.revokedSequence,stopProof:stop,[requestField]:request,
            ...(home?{taskStopBodyId:ref.bodyId,...(proof.carry?{issuedConsequence:predecessor,consequenceAdmitted:true}:{})}:kind===12?{issuedStroll:predecessor,strollAdmitted:true}:
              {issuedFarmArrival:predecessor,farmArrivalAdmitted:true})};
          actor.proof=proof.bodyReference;
          actor.stoppedProjection=stoppedProjection(stop,projection.routeEffects.rows.slice(8,26),
            projection.gateEffects.rows);
        };
      }
      if(kind===27){
        const home=strikeHome?.reference,peer=home&&actors.get(home.actorId),peerRecord=peer?.current;
        const request=home?.sourceRequest;
        const restoredFlight=!!ref.restore&&ref.restore.requestedAt===request?.requestedAt;
        const movingHomeCrop=!ref.purpose&&(restoredFlight||!!request?.homeFlightSourceSequence&&
          request.requestSequence<ref.requestSequence&&strikeHome.assignmentSequence<ref.routeAssignment);
        const retiredHome=sharedCut&&cohortSize===1&&!home&&refuge?.retiredSequence===sequence&&
          matchesNativeRefugeRecovery(boundary,refuge,proof);
        const peerCurrent=()=>recoveredCropWave?sharedCut&&cropCohortBodies.get(ref.actorId)===ref.bodyId&&!actors.has(ref.actorId):
          !home?actors.size===0&&active.size===0:
          sharedCut&&cohortSize===2&&movingCount===1&&actors.size===1&&active.size===1&&
          !!peerRecord&&actors.get(home.actorId)===peer&&peer.current===peerRecord&&active.get(home.actorId)===peerRecord&&
          peer.latestSequence===strikeHome.assignmentSequence&&matches(peerRecord,{actorId:home.actorId,
            assignmentSequence:strikeHome.assignmentSequence,routeHandle:home.expectedRouteHandle})&&
          !!request?.raidSpawnSequence&&nativeRecoveryCovers(boundary,home.worldBoundary)&&
          home.actorId!==ref.actorId&&home.bodyId!==ref.bodyId&&(ref.purpose==='center'||movingHomeCrop)&&
          (!ref.restore||restoredFlight);
        const current=()=>!closed&&!!clock&&peerCurrent()&&
          (recoveredCropWave?proof.assignmentSequence<=sequence:proof.assignmentSequence===sequence||retiredHome)&&
          clock.intentSequence===sequence&&clock.nativeSession===boundary.nativeSession&&
          clock.committedThrough>=boundary.effectiveTime&&clock.committedThrough<ref.endTime;
        if(!(sharedCut?nativeRecoveryCovers(boundary,ref.worldBoundary):sameNativeWorldBoundary(boundary,ref.worldBoundary))||
           boundary.authorityEpoch!==authorityEpoch||!current())
          throw Error('Recovered strike conflicts with the fresh control baseline');
        const heldAt=clock.committedThrough;
        return ()=>{
          if(!current()||clock.committedThrough!==heldAt)throw Error('Recovered strike was revoked before materialization');
          const handle=ref.restore?null:Object.freeze({authorityEpoch,session:boundary.nativeSession,slot:ref.slot,generation:ref.generation});
          const actor=actorContext(ref.actorId),startTime=ref.worldBoundary.effectiveTime;
          const record={actorId:ref.actorId,handle,assignmentSequence:ref.routeAssignment??proof.assignmentSequence,startTime,
            safeUntil:Infinity,lastDrawTime:null,actor,recoveringWorkerRoute:true,recoveredCrop:true,cropBinding:proof,
            issuedCrop:Object.freeze({kind:27,session:boundary.nativeSession,targetId:ref.targetId,
              ...(ref.restore?{restore:ref.restore}:{})}),
            cropStrikeRecord:{startTime,safeUntil:Infinity,lastDrawTime:null,recoveredCrop:true}};
          actor.state=2;actor.latestSequence=proof.assignmentSequence;actor.targetId=ref.targetId;
          actor.cropRequest=copyPendingAnimalCrop({...ref,authorityEpoch,nativeSession:boundary.nativeSession});
          if(home){
            actor.raidFlightBirth=Object.freeze({workerActor:home.actorId,workerBody:home.bodyId,
              sourceSequence:request.requestSequence,raidSpawnSequence:request.raidSpawnSequence,
              ...(movingHomeCrop&&restoredFlight?{restored:true}:{})});
          }
          actor.current=record;active.set(ref.actorId,record);
        };
      }
      const actor=actors.get(ref.actorId),record=actor?.current;

      const pendingFlight=kind===18&&cohortSize===1&&!sharedCut&&profile.sameAttestation(flightHome,proof);
      const pendingFarm=kind===23&&cohortSize===1&&!sharedCut&&profile.sameAttestation(flightFarm,proof);
      const handle=kind===26?{authorityEpoch:ref.worldBoundary.authorityEpoch,session:ref.worldBoundary.nativeSession,
        slot:ref.slot,generation:ref.generation}:ref.expectedRouteHandle;
      const source=ref.worldBoundary;
      const nightHome=kind===18&&cohortSize===1&&!sharedCut&&nightHomeAt===clock?.committedThrough&&nativeNightHomeEndpoint(boundary,proof,nightHomeAt);
      if(nightHomeAt!==undefined&&!nightHome)throw Error('Night Home recovery differs from the direct control clock');
      const endpoint=kind===18&&(nightHome||cohortSize===1&&woundedHomeEndpoint(proof,clock?.committedThrough)||
        cohortSize===2&&centerRuinHomeEndpoint(ruin,boundary,proof,clock?.committedThrough,pendingRuin)||
        sharedCut&&ordinaryWorkers&&solidWallRuinHomeEndpoint(retainedFixedGate,boundary,proof,clock?.committedThrough));
      const peerHome=approachHome?.reference;
      const peerHomeCurrent=kind===26&&sharedCut&&cohortSize===2&&!ordinaryWorkers&&peerHome&&
        matches(active.get(peerHome.actorId),{actorId:peerHome.actorId,assignmentSequence:approachHome.assignmentSequence,
          routeHandle:peerHome.expectedRouteHandle});
      // The held paired assignment can restore the birth link before Home19
      // arrives in the direct log on this Draw.
      const damagedGateApproach=nativeDamagedGateFlightApproach(proof,approachHome);
      const flightApproach=peerHomeCurrent&&(ref.purpose==='center'||damagedGateApproach)&&!!peerHome.sourceRequest?.raidSpawnSequence&&
        peerHome.bodyId!==ref.bodyId&&peerHome.actorId!==ref.actorId&&
        approachHome.assignmentSequence<proof.assignmentSequence&&peerHome.sourceRequest.requestSequence<ref.requestSequence&&
        sameNativeWorldBoundary(boundary,source)&&nativeRecoveryCovers(source,peerHome.worldBoundary)&&
        !sameNativeWorldBoundary(source,peerHome.worldBoundary)&&clock?.committedThrough<peerHome.endTime;
      const flightEndpoint=peerHomeCurrent&&(!ref.purpose||damagedGateApproach)&&
        nativeRaidFlightApproachEndpoint(boundary,proof,clock?.committedThrough,approachHome);
      const approachEndpoint=kind===26&&(recoveredCropWave?recoveredCropWaveEndpoint(proof,clock?.committedThrough):
        !sharedCut?cohortSize===1&&nativeAnimalApproachEndpoint(boundary,proof,clock?.committedThrough):
        cohortSize===1||ruin||pendingRuin?centerRuinApproachEndpoint(ruin,boundary,proof,clock?.committedThrough,pendingRuin)||
          nativeRefugeApproachEndpoint(boundary,proof,clock?.committedThrough,refuge):
        flightEndpoint||cohortSize===2&&!ordinaryWorkers&&nativeCenterApproachEndpoint(boundary,proof,clock?.committedThrough));
      const cohortCurrent=recoveredCropWave?kind===26&&sharedCut&&cropCohortBodies.get(ref.actorId)===ref.bodyId:
        actors.size===cohortSize+Number(pendingFlight||pendingFarm)-Number(!!strikeHome)&&active.size===movingCount;
      if(closed||!clock||!cohortCurrent||proof.gateIds.length>profile.maxGates||
         !record||active.get(ref.actorId)!==record||record.lastDrawTime!==null||actor.strollProof||actor.farmArrivalProof||actor.homeProof||
         kind===14&&!profile.sameAttestation(actor.startProof,proof)||
         kind===16&&!profile.sameAttestation(actor.consequenceProof,proof)||
         kind===18&&Boolean(ref.sourceRequest?.raidSpawnSequence)!==(!!gateApproach||pendingFlight||cohortSize===2&&!ordinaryWorkers)||
         actor.latestSequence!==proof.assignmentSequence||!matches(record,{actorId:ref.actorId,assignmentSequence:proof.assignmentSequence,routeHandle:handle})||
         !(sharedCut?nativeRecoveryCovers(boundary,source):sameNativeWorldBoundary(boundary,source))||record.startTime!==source.effectiveTime||
         clock.nativeSession!==boundary.nativeSession||clock.intentSequence!==sequence||
         clock.committedThrough<record.startTime||clock.committedThrough>ref.endTime&&kind!==23&&!endpoint&&!approachEndpoint)
        throw Error('Recovered worker route conflicts with the fresh control baseline');
      // While this source is waiting, an ordinary route selector cannot use the slot.
      record.recoveringWorkerRoute=true;
      return ()=>{if(closed||actors.get(ref.actorId)!==actor||active.get(ref.actorId)!==record||
        actor.current!==record||actor.latestSequence!==proof.assignmentSequence||record.lastDrawTime!==null)
        throw Error('Recovered worker route was revoked before materialization');
        if(gateApproach&&(clock.committedThrough!==gateApproach.at||actors.size!==1||active.size!==1))
          throw Error('Pending gate approach changed before materialization');
        if(kind===26){
          actor.cropRequest=copyPendingAnimalCrop({...ref,authorityEpoch,nativeSession:boundary.nativeSession});
          actor.targetId=ref.targetId;
          record.issuedCrop=Object.freeze({kind:26,terminal:proof.terminal});
          record.cropBinding=proof;
          record.recoveredCrop=true;
          if(approachEndpoint)record.recoveredCropEndpoint=true;
          if(flightEndpoint||flightApproach){
            const request=peerHome.sourceRequest;
            actor.raidFlightBirth=Object.freeze({workerActor:peerHome.actorId,workerBody:peerHome.bodyId,
              sourceSequence:request.requestSequence,raidSpawnSequence:request.raidSpawnSequence,
              ...(!request.homeFlightSourceSequence?{restored:true}:{})});
          }
          return;
        }
        actor[profile.proofField]=proof;
        // A later encounter validates Retreat against the revoked Home assignment.
        if(kind===18&&ref.sourceRequest)record.sourceHomeRequest=ref.sourceRequest;
        if(endpoint)record.recoveredHomeEndpoint=true;
        if(profile.issuedField)record[profile.issuedField]=proof;
        if(profile.admittedField)record[profile.admittedField]=true;
        if(gateApproach){
          const {pending,finishedStrike}=gateApproach,request=ref.sourceRequest;
          const animal=actorContext(pending.actorId);
          animal.state=6;animal.latestSequence=pending.requestSequence;animal.targetId=pending.targetId;
          animal.cropRequest=pending;animal.cropPredecessor=finishedStrike.proof.reference;
          animal.raidFlightBirth=Object.freeze({workerActor:ref.actorId,workerBody:ref.bodyId,
            sourceSequence:request.requestSequence,raidSpawnSequence:request.raidSpawnSequence});
        }
      };
    },
    installStrolls(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||bootstrap!==false||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Native Idle stroll requires prepared admission at its current boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeIdleStrollAttestation(input),r=value.reference,actor=actors.get(r.actorId),record=actor?.current;
        if(!sameNativeWorldBoundary(r.worldBoundary,boundary)||value.assignmentSequence>sequence||value.assignmentSequence>clock.intentSequence||ids.has(r.actorId)||bodies.has(r.bodyId)||!actor||actor.closed||actor.state!==1||active.get(r.actorId)!==record||!record||actor.latestSequence!==record.assignmentSequence||actor.strollProof||actor.proof||actor.startProof||actor.homeProof||actor.actionProof||actor.settlementProof||actor.idleCycleProof||record.assignmentSequence!==value.assignmentSequence||record.startTime!==boundary.effectiveTime||!sameHandle(record.handle,r.expectedRouteHandle)||!sameNativeIdleStrollAttestation(value,record.issuedStroll)||!strollIssuedSourceMatches(r,record)||!strollIssuedSourceMatches(value.preparedReference,record))throw Error('Native Idle stroll differs from its issued program or selected source');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,value});
      }
      for(const {actor,value} of staged){actor.strollProof=value;actor.current.strollAdmitted=true;}return staged.length;
    },
    admitStroll(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeIdleStrollReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary),source=reference.sourceSettlement?actor?.settlementProof:reference.sourceFarm?actor?.farmArrivalProof:reference.sourceRequest?actor?.pendingIdleStrollRequest:actor?.pendingIdleCycleRequest,
        current=proofLeaseCurrent(reference,actor,'strollProof',nativeIdleStrollAttestationCovers,strollRecordCurrent),
        pending=()=>!!source&&(reference.sourceSettlement?actor.settlementProof===source&&settledIdlePreparationSourceMatches(reference.sourceSettlement,actor):reference.sourceFarm?actor.farmArrivalProof===source&&strollFarmPreparationSourceMatches(reference,actor)&&clock.intentSequence>=reference.sourceControlSequence:reference.sourceRequest?idleStrollRequestCurrent(source,actor)&&sameNativeIdleStrollRequestReference(reference.sourceRequest,source):actor.pendingIdleCycleRequest===source&&!!actor.idleCycleProof&&cycleRecordCurrent(actor.idleCycleProof.reference,actor)&&nativeIdleStrollContinuesNext(reference,source))&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime,
        issued=()=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===actor.current&&!!actor.current&&actor.latestSequence===actor.current.assignmentSequence&&actor.current.assignmentSequence>reference.sourceControlSequence&&sameHandle(actor.current.handle,reference.expectedRouteHandle)&&nativeIdleStrollAttestationCovers(actor.current.issuedStroll,reference)&&strollIssuedSourceMatches(reference,actor.current);
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()&&!issued()){const error=Error('Native Idle stroll is obsolete or lacks its direct selected source');error.code='native-idle-stroll-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending()||issued(),get routeRecord(){return current()?(actor.current??actor.revoked):null;},get executionEpoch(){return current()?(actor.current??actor.revoked).startTime:null;},get executionEnd(){return current()?actor.strollProof.reference.endTime:null;}});
    },
    installFarmArrivals(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||bootstrap!==false||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Native farm arrival requires prepared admission at its current boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeFarmArrivalRouteAttestation(input),r=value.reference,actor=actors.get(r.actorId),record=actor?.current;
        if(!sameNativeWorldBoundary(r.worldBoundary,boundary)||value.assignmentSequence>sequence||value.assignmentSequence>clock.intentSequence||ids.has(r.actorId)||bodies.has(r.bodyId)||!actor||actor.closed||actor.state!==1||active.get(r.actorId)!==record||!record||actor.latestSequence!==record.assignmentSequence||actor.farmArrivalProof||actor.strollProof||actor.proof||actor.startProof||actor.homeProof||actor.actionProof||actor.settlementProof||actor.idleCycleProof||record.assignmentSequence!==value.assignmentSequence||record.startTime!==boundary.effectiveTime||!sameHandle(record.handle,r.expectedRouteHandle)||!sameNativeFarmArrivalRouteAttestation(value,record.issuedFarmArrival)||!farmArrivalRecordSourceMatches(r,record)||!farmArrivalRecordSourceMatches(value.preparedReference,record))throw Error('Native farm arrival differs from its issued program or pending source');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,value});
      }
      for(const {actor,value} of staged){actor.farmArrivalProof=value;actor.current.farmArrivalAdmitted=true;}return staged.length;
    },
    admitFarmArrival(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeFarmArrivalRouteReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary),source=actor?.pendingFarmArrivalRequest,
        current=proofLeaseCurrent(reference,actor,'farmArrivalProof',nativeFarmArrivalRouteAttestationCovers,farmArrivalRecordCurrent),
        pending=()=>(reference.sourceHeld?farmArrivalContinuationSourceMatches(reference,actor):!!source&&farmArrivalRequestCurrent(source,actor)&&sameNativeFarmArrivalRequestReference(reference.sourceRequest,source))&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime,
        issued=()=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===1&&active.get(reference.actorId)===actor.current&&!!actor.current&&actor.latestSequence===actor.current.assignmentSequence&&nativeFarmArrivalRouteAttestationCovers(actor.current.issuedFarmArrival,reference)&&farmArrivalRecordSourceMatches(reference,actor.current);
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()&&!issued()){const error=Error('Native farm arrival is obsolete or lacks its direct pending source');error.code='native-farm-arrival-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending()||issued(),get routeRecord(){return current()?(actor.current??actor.revoked):null;},get executionEpoch(){return current()?(actor.current??actor.revoked).startTime:null;},get executionEnd(){return current()?actor.farmArrivalProof.reference.endTime:null;}});
    },
    installHomes(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||typeof bootstrap!=='boolean'||!Array.isArray(values)||values.length>32768||!bootstrap&&(!boundary||boundary.effectiveTime!==clock.committedThrough)||boundary&&(boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession))throw Error('Invalid native Home boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeHomeRouteAttestation(input),r=value.reference,actor=actors.get(r.actorId),record=actor?.current,w=r.worldBoundary;
        if(w.authorityEpoch!==authorityEpoch||w.nativeSession!==clock.nativeSession||w.effectiveTime>clock.committedThrough||boundary&&(w.ticket>boundary.ticket||w.effectiveTime>boundary.effectiveTime)||!bootstrap&&!sameNativeWorldBoundary(w,boundary)||ids.has(r.actorId)||bodies.has(r.bodyId)||!record||record.issuedFarmArrival||actor.closed||actor.state!==1||active.get(r.actorId)!==record||actor.latestSequence!==record.assignmentSequence||record.assignmentSequence!==value.assignmentSequence||!sameHandle(record.handle,r.expectedRouteHandle)||record.startTime!==w.effectiveTime||record.sourceCompletedTask&&(r.bodyId!==record.sourceCompletedTask.reference.bodyId||!sameNativeHomeRequestReference(record.sourceHomeRequest,r.sourceRequest))||record.sourceCompletedFarm&&(r.bodyId!==record.sourceCompletedFarm.reference.bodyId||!sameNativeHomeRequestReference(record.sourceHomeRequest,r.sourceRequest))||record.sourceCompletedStroll&&(r.bodyId!==record.sourceCompletedStroll.reference.bodyId||!sameNativeHomeRequestReference(record.sourceHomeRequest,r.sourceRequest))||!bootstrap&&!(r.sourceRequest?sameNativeHomeRequestReference(record.sourceHomeRequest,r.sourceRequest):sameSettlementProof(record.sourceHome,r.sourceSettlement)))throw Error('Native Home differs from its issued route or stationary body');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,value});
      }
      for(const {actor,value} of staged)actor.homeProof=value;return staged.length;
    },
    admitHome(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeHomeRouteReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary),current=proofLeaseCurrent(reference,actor,'homeProof',nativeHomeRouteAttestationCovers,homeRecordCurrent),pending=()=>(reference.sourceRequest?homeRequestCurrent(reference.sourceRequest,actor):settlementCurrent(reference.sourceSettlement.reference,actor)&&sameSettlementProof(actor.settlementProof,reference.sourceSettlement))&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime;
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native Home is obsolete or lacks direct stationary/assignment proof');error.code='native-home-admission-obsolete';throw error;}
      const admitted=current()?actor.current:null;
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),
        isRevoked:()=>!closed&&admitted!==null&&admitted.revokedSequence>admitted.assignmentSequence,
        flightCut(){
          const request=actor?.pendingHomeRequest,prior=admitted?.replacedCivilHome;
          if(!prior||actor.revoked!==admitted||!request||admitted.revokedSequence!==request.requestSequence||
             admitted.safeUntil!==request.requestedAt||request.requestedAt>clock?.committedThrough||
             admitted.lastDrawTime>request.requestedAt||!homeRequestCurrent(request,actor))return null;
          return {at:request.requestedAt,gateIds:prior.gateIds,source:prior,request};
        },
        canQuiesceForHomeFlight(next){
          const record=actor?.revoked,prior=record?.replacedCivilHome,request=next?.sourceRequest;
          return !!prior&&record.revokedSequence===request?.requestSequence&&
            nativeHomeRouteAttestationCovers(prior,reference)&&homeRequestCurrent(request,actor);
        },
        canQuiesceForEncounterRetreat(source){
          return !!source&&!!admitted&&actor.revoked===admitted&&reference.actorId===source.worker&&
            reference.bodyId===source.workerBody&&admitted.assignmentSequence===source.workerAssignment&&
            heldEncounterCropDraft(source,source.reference,actors.get(source.reference.actorId));
        },
        get routeRecord(){return current()?actor.current:null;},get executionEpoch(){return current()?actor.current.startTime:null;},get executionEnd(){return current()?actor.homeProof.reference.endTime:null;}});
    },
    retainRoutesAcrossGateRemoval(gateId,removal,bindings,{committing=false}={}){
      const families=[
        {name:'Carry',owners:removal.retainedDeliveries??[],field:'consequenceProof',issued:'issuedConsequence',binding:'nativeConsequence',
          current:consequenceCurrent,covers:nativeTaskConsequenceAttestationCovers,copy:copyNativeTaskConsequenceAttestation},
        {name:'Idle22',owners:removal.retainedStrolls??[],field:'strollProof',issued:'issuedStroll',binding:'nativeStroll',
          current:strollRecordCurrent,covers:nativeIdleStrollAttestationCovers,copy:copyNativeIdleStrollAttestation},
        {name:'Home18',owners:removal.retainedHomes??[],field:'homeProof',binding:'nativeHome',
          current:homeRecordCurrent,covers:nativeHomeRouteAttestationCovers,copy:copyNativeHomeRouteAttestation,requireSurvivingMotors:true},
      ];
      const staged=[];
      for(const family of families){
        const current=new Map(),drawn=new Set();
        for(const actor of actors.values()){
          const proof=actor[family.field];
          if(actor.current&&proof?.gateIds.includes(gateId)&&family.current(proof.reference,actor))current.set(proof.reference.actorId,{actor,proof});
        }
        if(current.size!==family.owners.length)throw Error(`Native gate removal differs from its retained ${family.name} owners`);
        for(const binding of bindings){
          const draw=binding[family.binding],proof=draw&&current.get(draw.actorId)?.proof;
          if(proof&&family.covers(proof,draw))drawn.add(draw.actorId);
        }
        for(const owner of family.owners){
          const {actor,proof}=current.get(owner.actorId)??{};
          if(!nativeGateRemovalMatchesRoute(owner,proof)||!drawn.has(owner.actorId))throw Error(`Native gate removal lacks its exact ${family.name} clock`);
          const gateIds=proof.gateIds.filter(id=>id!==gateId);
          if(family.requireSurvivingMotors&&!gateIds.every(id=>bindings.some(binding=>binding.nativeGate?.gateId===id&&
             sameNativeWorldBoundary(binding.nativeGate.worldBoundary,proof.preparedReference.worldBoundary))))
            throw Error(`Native gate removal lacks a surviving ${family.name} motor`);
          staged.push({actor,field:family.field,issued:family.issued,
            proof:family.copy({...proof,gateIds})});
        }
      }
      if(committing)for(const {actor,field,issued,proof} of staged){
        actor[field]=proof;
        if(issued)actor.current[issued]=proof;
      }
    },
    installConsequences(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||typeof bootstrap!=='boolean'||!Array.isArray(values)||values.length>32768||!bootstrap&&(!boundary||boundary.effectiveTime!==clock.committedThrough)||boundary&&(boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession))throw Error('Invalid native consequence boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeTaskConsequenceAttestation(input),r=value.reference,actor=actors.get(r.actorId),record=actor?.current,world=r.worldBoundary;
        if(world.authorityEpoch!==authorityEpoch||world.nativeSession!==clock.nativeSession||world.effectiveTime>clock.committedThrough||boundary&&(world.ticket>boundary.ticket||world.effectiveTime>boundary.effectiveTime)||!bootstrap&&!sameNativeWorldBoundary(world,boundary)||ids.has(r.actorId)||bodies.has(r.bodyId)||!record||record.issuedFarmArrival||actor.closed||actor.state!==1||active.get(r.actorId)!==record||actor.latestSequence!==record.assignmentSequence||record.assignmentSequence!==value.assignmentSequence||!sameHandle(record.handle,r.expectedRouteHandle)||record.startTime!==world.effectiveTime||!bootstrap&&!(r.sourceRestore?sameRestoredDeliveryRequest(record.sourceDeliveryRestore,r.sourceRestore):!record.sourceDeliveryRestore&&sameActionProof(record.sourceAction,r.sourceAction)))throw Error('Native consequence differs from its issued route or source');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,record,value});
      }
      for(const {actor,record,value} of staged){actor.consequenceProof=value;record.issuedConsequence=value;}return staged.length;
    },
    admitConsequence(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeTaskConsequenceReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary);
      const current=()=>consequenceCurrent(reference,actor),restored=reference.sourceRestore;
      const pendingOrigin=()=>restored?!closed&&!actor?.closed&&actor?.state===6&&!actor.current&&actor.latestSequence===restored.requestSequence&&
        restored.requestSequence<=clock.intentSequence&&sameRestoredDeliveryRequest(actor.pendingDeliveryRestore,restored):
        actionCurrent(reference.sourceAction.reference,actor)&&sameActionProof(actor.actionProof,reference.sourceAction)&&clock.committedThrough>=reference.sourceAction.reference.endTime;
      const pending=()=>sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&
        clock.committedThrough>=reference.worldBoundary.effectiveTime&&pendingOrigin();
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native consequence is obsolete or lacks direct action/assignment proof');error.code='native-consequence-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get routeRecord(){return current()?actor.current:null;},get executionEpoch(){return current()?actor.current.startTime:null;},get executionEnd(){return current()?actor.consequenceProof.reference.endTime:null;}});
    },
    installActions(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||typeof bootstrap!=='boolean'||!Array.isArray(values)||values.length>32768||!bootstrap&&(!boundary||boundary.effectiveTime!==clock.committedThrough)||boundary&&(boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession))throw Error('Invalid native action boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const proof=copyNativeTaskActionAttestation(input),r=proof.reference,q=r.request,actorId=nativeTaskActionActor(q),actor=actors.get(actorId),world=r.worldBoundary,revoked=actor?.revoked;
        if(world.authorityEpoch!==authorityEpoch||world.nativeSession!==clock.nativeSession||world.effectiveTime>clock.committedThrough||proof.actionSequence>sequence||boundary&&(world.ticket>boundary.ticket||world.effectiveTime>boundary.effectiveTime)||!bootstrap&&!sameNativeWorldBoundary(world,boundary)||ids.has(actorId)||bodies.has(q.bodyId)||
          (bootstrap?!!actor:!actor||actor.closed||actor.current!==null||actor.state!==2||actor.latestSequence!==proof.actionSequence||!!actor.actionRecord||(q.sourceRequest?!sameNativeTaskActionRestoreReference(actor.actionSourceRequest,q.sourceRequest):!revoked||revoked.revokedState!==2||revoked.revokedSequence!==proof.actionSequence||revoked.safeUntil!==world.effectiveTime||!matches(revoked,q.nativeRoute))))throw Error('Native action attestation differs from its issued transition');
        ids.add(actorId);bodies.add(q.bodyId);staged.push({actorId,actor,proof});
      }
      for(const item of staged){const actor=item.actor??actorContext(item.actorId);actor.state=2;actor.latestSequence=item.proof.actionSequence;actor.actionProof=item.proof;actor.actionRecord={actorId:item.actorId,actor,reference:item.proof.reference,actionSequence:item.proof.actionSequence,startTime:item.proof.reference.startTime,safeUntil:Infinity,lastDrawTime:null};}return staged.length;
    },
    admitAction(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeTaskActionReference(value),q=reference.request,actorId=nativeTaskActionActor(q),actor=actors.get(actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary);
      const current=()=>actionCurrent(reference,actor),pending=()=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(actorId)===actor&&(q.sourceRequest?actor.state===6&&actor.latestSequence===q.sourceRequest.requestSequence&&sameNativeTaskActionRestoreReference(actor.pendingActionRequest,q.sourceRequest):actor.state===1&&actor.latestSequence===actor.current?.assignmentSequence&&matches(actor.current,q.nativeRoute))&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.startTime;
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native action is obsolete or lacks direct authority proof');error.code='native-action-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get actionRecord(){return current()?actor.actionRecord:null;},get executionEpoch(){return current()?actor.actionProof.reference.startTime:null;},get executionEnd(){return current()?actor.actionProof.reference.endTime:null;}});
    },
    admitStoppedGate(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeStoppedGateSelector(value),actorId=reference.stop.sourceRoute.actorId,actor=actors.get(actorId);
      const family=reference.kind===nativeIdleStrollStopCodec.stoppedGateKind?strollStopFamily:
        reference.kind===nativeFarmArrivalStopCodec.stoppedGateKind?farmStopFamily:taskStopFamily;
      // Task or Home can request the same stopped body before its first draw.
      // The motor uses that exact projection until the GPU has submitted it.
      const lease=admitRouteStoppedBody(family,{kind:family.codec.stoppedBodyKind,version:1,
        stop:reference.stop,actorId},{preparingWorldBoundary});
      return Object.freeze({reference,isCurrent:lease.isCurrent,isPrepared:lease.isPrepared,
        get worldBoundary(){return lease.bodyReference?.worldBoundary??null;},
        value(field){if(field!=='opening'||!lease.isCurrent())throw Error('Native stopped motor projection is obsolete');return actor.stoppedProjection.readGate(reference.gateId,reference.mechanism);}});
    },
    startGateExecutionEpoch(gate){
      for(const actor of actors.values()){
        for(const [proof,current] of [[actor.startProof,startCurrent],[actor.consequenceProof,consequenceCurrent],[actor.homeProof,homeRecordCurrent],[actor.strollProof,strollRecordCurrent],[actor.farmArrivalProof,farmArrivalRecordCurrent]]){
          if(!proof||!current(proof.reference,actor)||!proof.gateIds.includes(gate.gateId)||
             !sameNativeWorldBoundary(proof.preparedReference.worldBoundary,gate.worldBoundary))continue;
          if(proof===actor.homeProof&&proof.projectionVersion===2)return gate.worldBoundary.effectiveTime;
          return (actor.current??actor.revoked).startTime;
        }
      }
      return null;
    },
    installStartedRoutes(boundary,values=[],{bootstrap=false}={}){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||typeof bootstrap!=='boolean'||!Array.isArray(values)||values.length>32768||!bootstrap&&(!boundary||boundary.effectiveTime!==clock.committedThrough)||boundary&&(boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession))throw Error('Invalid native started route boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeTaskStartAttestation(input),r=value.reference,actor=actors.get(r.actorId),record=actor?.current,world=r.worldBoundary;
        if(record?.sourceStoppedTaskBody&&r.bodyId!==record.sourceStoppedTaskBody.bodyId)throw Error('Native start differs from its stopped worker body');
        if(record?.sourceCompletedFarm&&r.bodyId!==record.sourceCompletedFarm.reference.bodyId)throw Error('Native start differs from its completed Farm body');
        if(record?.sourceInitialIdleBody&&r.bodyId!==record.sourceInitialIdleBody.bodyId)throw Error('Native start differs from its held initial Idle body');
        if(record?.sourceIdleCycle&&r.bodyId!==record.sourceIdleCycle.reference.bodyId)throw Error('Native start differs from its held Idle cycle body');
        if(world.authorityEpoch!==authorityEpoch||world.nativeSession!==clock.nativeSession||world.effectiveTime>clock.committedThrough||boundary&&(world.ticket>boundary.ticket||world.effectiveTime>boundary.effectiveTime)||!bootstrap&&!sameNativeWorldBoundary(world,boundary)||ids.has(r.actorId)||bodies.has(r.bodyId)||!record||record.issuedFarmArrival||actor.closed||actor.state!==1||active.get(r.actorId)!==record||actor.latestSequence!==record.assignmentSequence||record.assignmentSequence!==value.assignmentSequence||!sameHandle(record.handle,r.expectedRouteHandle)||record.startTime!==world.effectiveTime||!bootstrap&&!nativeTaskRequestMatchesStart(record.sourceTaskRequest,r))throw Error('Native start attestation differs from issued route or request');
        ids.add(r.actorId);bodies.add(r.bodyId);staged.push({actor,value});
      }
      for(const {actor,value} of staged){actor.startProof=value;actor.current.issuedStart=value;actor.current.taskStopBodyId=value.reference.bodyId;}return staged.length;
    },
    admitStart(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeTaskStartReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary);
      const current=()=>startCurrent(reference,actor),pending=()=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&actor.state===6&&actor.latestSequence===reference.requestSequence&&nativeTaskRequestMatchesStart(actor.pendingTaskRequest,reference)&&(!actor.initialIdleBodySource||reference.bodyId===actor.initialIdleBodySource.request.bodyId)&&(!actor.idleCycleSource||reference.bodyId===actor.idleCycleSource.binding.reference.bodyId)&&(!actor.stoppedProjection||reference.bodyId===actor.proof?.bodyId)&&(!completedFarmGoalRecord(actor)||reference.bodyId===actor.revoked.issuedFarmArrival.reference.bodyId)&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime;
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native start is obsolete or lacks direct request/assignment proof');error.code='native-start-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get routeRecord(){return current()?(actor.current??completedTaskHomeRecord(actor)):null;},get executionEpoch(){return current()?(actor.current??completedTaskHomeRecord(actor)).startTime:null;},get executionEnd(){return current()?actor.startProof.reference.endTime:null;}});
    },
    installResumedRoutes(boundary,values=[]){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Invalid native resumed route attestation boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const input of values){const value=copyNativeResumeAttestation(input),reference=value.reference,actor=actors.get(reference.actorId),record=actor?.current,source=record?.sourceSuspension;
        if(!sameNativeWorldBoundary(reference.worldBoundary,boundary)||ids.has(reference.actorId)||bodies.has(reference.bodyId)||!actor||actor.closed||actor.state!==1||active.get(reference.actorId)!==record||!record||actor.latestSequence!==record.assignmentSequence||value.assignmentSequence!==record.assignmentSequence||record.assignmentSequence<=reference.sourceControlSequence||!source||source.sequence>reference.sourceControlSequence||!resumeSourceMatches(reference,source.reference)||!sameHandle(record.handle,reference.expectedRouteHandle)||record.startTime!==boundary.effectiveTime)throw Error('Native resume attestation does not match its issued assignment and source body');
        ids.add(reference.actorId);bodies.add(reference.bodyId);staged.push({actor,proof:value});}
      for(const {actor,proof} of staged){
        actor.resumeProof=proof;
        const old=actor.revoked,r=proof.reference;
        if(old?.taskStopBodyId===r.bodyId&&old.assignmentSequence===r.sourceAssignmentSequence)
          actor.current.taskStopBodyId=r.bodyId;
      }
      return staged.length;
    },
    admitResume(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeResumeReference(value),actor=actors.get(reference.actorId),boundary=copyNativeWorldBoundary(preparingWorldBoundary);
      // Data may finish preparing after other actors advance. This is never a
      // draw grant: only the actual, exact direct assignment can make current().
      const current=()=>resumeCurrent(reference,actor),pending=()=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.actorId)===actor&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&sequence>=reference.sourceControlSequence&&clock.committedThrough>=reference.worldBoundary.effectiveTime&&!!actor.proof&&suspendedCurrent(actor.proof,actor.revoked,actor)&&resumeSourceMatches(reference,actor.proof);
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!current()&&!pending()){const error=Error('Native resume is obsolete or lacks direct assignment attestation');error.code='native-resume-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending(),get routeRecord(){return current()?actor.current:null;},get executionEpoch(){return current()?actor.current.startTime:null;},get executionEnd(){return current()?actor.resumeProof.reference.endTime:null;}});
    },
    // Called only with facts delivered on the direct authority connection at
    // physical release. Resource/preparation metadata cannot install a proof.
    installSuspendedBodies(boundary,values=[]){
      boundary=copyNativeWorldBoundary(boundary);
      if(closed||!clock||!boundary||boundary.authorityEpoch!==authorityEpoch||boundary.nativeSession!==clock.nativeSession||boundary.effectiveTime!==clock.committedThrough||!Array.isArray(values)||values.length>32768)throw Error('Invalid native suspension attestation boundary');
      const staged=[],ids=new Set(),bodies=new Set();
      for(const value of values){const reference=copyNativeSuspendedBodyReference(value),actor=actors.get(reference.nativeRoute.actorId),record=actor?.revoked;
        if(!sameNativeWorldBoundary(reference.worldBoundary,boundary)||ids.has(reference.nativeRoute.actorId)||bodies.has(reference.bodyId)||!actor||actor.closed||actor.current||actor.state!==4||actor.latestSequence!==record?.revokedSequence||record.revokedState!==4||!matches(record,reference.nativeRoute)||record.safeUntil!==reference.suspendedAt)throw Error('Native suspension attestation does not match its exact revocation');
        ids.add(reference.nativeRoute.actorId);bodies.add(reference.bodyId);staged.push({actor,reference});}
      for(const {actor,reference} of staged)actor.proof=reference;
      return staged.length;
    },
    // Whole-stop preparation is metadata, never a legacy suspended-body clock.
    // Installation belongs exclusively to the direct authority's release.
    installStrollStops(boundary,values,options){return installRouteStops(strollStopFamily,boundary,values,options);},
    installFarmArrivalStops(boundary,values,options){return installRouteStops(farmStopFamily,boundary,values,options);},
    installTaskRouteStops(boundary,values,options){return installRouteStops(taskStopFamily,boundary,values,options);},
    admitStrollStop(value,options){return admitRouteStop(strollStopFamily,value,options);},
    admitFarmArrivalStop(value,options){return admitRouteStop(farmStopFamily,value,options);},
    admitTaskRouteStop(value,options){return admitRouteStop(taskStopFamily,value,options);},
    admitStoppedBody(value,options){return admitRouteStoppedBody(strollStopFamily,value,options);},
    admitFarmArrivalStoppedBody(value,options){return admitRouteStoppedBody(farmStopFamily,value,options);},
    admitTaskRouteStoppedBody(value,options){return admitRouteStoppedBody(taskStopFamily,value,options);},
    admitSuspended(value,{preparingWorldBoundary=null}={}){
      const reference=copyNativeSuspendedBodyReference(value),actor=actors.get(reference.nativeRoute.actorId),record=actor?.current??actor?.revoked,boundary=copyNativeWorldBoundary(preparingWorldBoundary);
      const pending=()=>!closed&&!!clock&&!!actor&&!actor.closed&&actors.get(reference.nativeRoute.actorId)===actor&&actor.current===record&&active.get(reference.nativeRoute.actorId)===record&&actor.state===1&&sameNativeWorldBoundary(boundary,reference.worldBoundary)&&clock.committedThrough===reference.suspendedAt&&record.startTime<=reference.suspendedAt;
      const current=()=>!!actor&&!!record&&suspendedCurrent(reference,record,actor);
      if(reference.worldBoundary.authorityEpoch!==authorityEpoch||!clock||reference.worldBoundary.nativeSession!==clock.nativeSession||!matches(record,reference.nativeRoute)||!current()&&!pending()){
        const error=Error('Native suspended body is obsolete or lacks direct authority proof');error.code='native-suspended-admission-obsolete';throw error;}
      counters.admissions++;return Object.freeze({reference,isCurrent:current,isPrepared:()=>current()||pending()});
    },
    acceptClock(message,{baseline=false}={}){
      if(closed)throw Error('Native route control is closed');
      const policy=!clock||message?.rate!==clock.rate||message?.paused!==clock.paused;
      if(message?.protocolVersion!==2||message.clockVersion!==1||message.authorityEpoch!==authorityEpoch||
         !id(message.nativeSession)||!id(message.clockSequence)||!Number.isSafeInteger(message.intentSequence)||message.intentSequence!==sequence||
         !Number.isFinite(message.committedThrough)||message.committedThrough<effectiveTime||
         !Number.isFinite(message.rate)||message.rate<=0||message.rate>1000000||typeof message.paused!=='boolean'||
         typeof message.reanchor!=='boolean'||!Number.isFinite(message.anchorAbsoluteMs)||message.anchorAbsoluteMs<0||
         !Number.isFinite(message.anchorLogicalTime)||message.anchorLogicalTime<0||message.anchorLogicalTime>message.committedThrough||
         baseline&&clock||!baseline&&message.reanchor!==policy||
         clock&&(message.nativeSession!==clock.nativeSession||message.clockSequence!==clock.clockSequence+1||message.committedThrough<clock.committedThrough)||
         (baseline||policy)&&message.anchorLogicalTime!==message.committedThrough||
         clock&&!policy&&!baseline&&(message.anchorLogicalTime!==clock.anchorLogicalTime||message.anchorAbsoluteMs!==clock.anchorAbsoluteMs)||
         clock&&policy&&message.anchorAbsoluteMs<clock.anchorAbsoluteMs||
         message.paused&&message.anchorLogicalTime!==message.committedThrough)
        throw Error('Invalid native causal clock boundary');
       if(cropWaveBirth)throw Error('Native causal clock cannot publish a partial live crop wave');
       for(const actor of actors.values()){
         if(actor.cropRequest&&actor.cropRequest.nativeSession!==message.nativeSession)throw Error('Invalid crop session');
         if(actor.pendingTaskRequest&&actor.pendingTaskRequest.requestHandle.session!==message.nativeSession)throw Error('Invalid native pending request session');
         if(actor.pendingHomeRequest&&actor.pendingHomeRequest.nativeSession!==message.nativeSession)throw Error('Invalid native pending Home session');
         if(actor.pendingInitialIdleRequest&&actor.pendingInitialIdleRequest.nativeSession!==message.nativeSession)throw Error('Invalid native pending initial Idle session');
         if(actor.pendingFarmArrivalRequest&&actor.pendingFarmArrivalRequest.nativeSession!==message.nativeSession)throw Error('Invalid native pending farm arrival session');
         if(actor.pendingIdleStrollRequest&&actor.pendingIdleStrollRequest.nativeSession!==message.nativeSession)throw Error('Invalid native pending restored stroll session');
         if(actor.idleCycleSource&&(actor.idleCycleSource.binding.reference.worldBoundary.nativeSession!==message.nativeSession||actor.idleCycleSource.binding.cycleSequence>message.intentSequence||actor.idleCycleSource.binding.reference.worldBoundary.effectiveTime>message.committedThrough))throw Error('Invalid native Idle cycle clock session or acquisition');
       }
      for(const record of active.values()){
        if((record.handle?.session??record.issuedCrop?.session)!==message.nativeSession)throw Error('Invalid native causal clock session');
        if(record.lastDrawTime!==null&&record.lastDrawTime>message.committedThrough)
          throw Error('Native causal clock arrived after presented time');
      }
      for(const actor of actors.values()){
        if(actor.actionRecord&&(actor.actionProof.reference.worldBoundary.nativeSession!==message.nativeSession||actor.actionRecord.lastDrawTime!==null&&actor.actionRecord.lastDrawTime>message.committedThrough))throw Error('Invalid native action clock boundary');
        if(actor.settlementRecord&&(actor.settlementProof.reference.worldBoundary.nativeSession!==message.nativeSession||actor.settlementRecord.lastDrawTime!==null&&actor.settlementRecord.lastDrawTime>message.committedThrough))throw Error('Invalid native settlement clock boundary');
        if(actor.initialIdleBodyRecord&&(actor.initialIdleBodyProof.reference.worldBoundary.nativeSession!==message.nativeSession||actor.initialIdleBodyRecord.lastDrawTime!==null&&actor.initialIdleBodyRecord.lastDrawTime>message.committedThrough))throw Error('Invalid native initial Idle body clock boundary');
        if(actor.idleCycleRecord&&actor.idleCycleRecord.lastDrawTime!==null&&actor.idleCycleRecord.lastDrawTime>message.committedThrough)throw Error('Invalid native Idle cycle clock boundary');
      }
      clock=Object.freeze({...message});effectiveTime=message.committedThrough;return true;
    },
    clockLease(visualEpoch,resourceCeiling=Infinity){
      if(!clock)return null;
      const through=Math.min(clock.committedThrough,resourceCeiling),elapsed=Math.min(clock.anchorLogicalTime,through);
      if(!Number.isFinite(visualEpoch)||visualEpoch<0||elapsed<visualEpoch||!Number.isFinite(through))throw Error('Native causal clock epoch or resource ceiling mismatch');
      const span=through-elapsed;
      return {version:1,epoch:visualEpoch,elapsed,anchorAbsoluteMs:clock.anchorAbsoluteMs,
        safeUntil:through,paused:clock.paused,segments:!clock.paused&&span>0?
          [{start:elapsed,end:through,rate:clock.rate,realDuration:span/clock.rate}]:[]};
    },
    admit({actorId,routeHandle,assignmentSequence}={}){
      if(closed)throw Error('Native route control is closed');
      const record=active.get(actorId);
      if(record?.recoveringWorkerRoute)throw Error('Recovered worker route requires its typed resource');
      if(record?.issuedCrop)throw Error('Animal crop route requires its typed prepared admission');
      if(record?.issuedFarmArrival)throw Error('Native farm arrival requires its typed prepared admission');
      if(!record||!sameHandle(record.handle,routeHandle)||
         record.assignmentSequence!==assignmentSequence){
        const error=Error('Prepared native route is obsolete or unauthorized');
        error.code='native-route-admission-obsolete';throw error;
      }
      counters.admissions++;return record;
    },
    idleCycleRecoveryPhases(){
      const phases=[];
      for(const actor of actors.values()){
        const proof=actor.idleCycleProof,ref=proof?.reference;
        if(!ref?.sourceCycleSequence||!cycleRecordCurrent(ref,actor))continue;
        phases.push(copyNativeIdleCycleRecoveryPhase({version:1,actorId:ref.actorId,bodyId:ref.bodyId,
          cycleSequence:proof.cycleSequence,worldBoundary:ref.worldBoundary,phaseDelay:actor.idleCycleRecord.phaseDelay}));
      }
      return phases;
    },
    status:()=>({authorityEpoch,sequence,effectiveTime:Number.isFinite(effectiveTime)?
      effectiveTime:null,active:active.size,closed,...counters,...(clock?{clock}:{} )}),
    dispose(){if(closed)return;closed=true;for(const record of active.values())
      record.safeUntil=record.lastDrawTime??record.startTime;active.clear();for(const actor of actors.values()){if(actor.actionRecord)actor.actionRecord.safeUntil=actor.actionRecord.lastDrawTime??actor.actionRecord.startTime;if(actor.settlementRecord)actor.settlementRecord.safeUntil=actor.settlementRecord.lastDrawTime??actor.settlementRecord.startTime;if(actor.initialIdleBodyRecord)actor.initialIdleBodyRecord.safeUntil=actor.initialIdleBodyRecord.lastDrawTime??actor.initialIdleBodyRecord.startTime;if(actor.idleCycleRecord)actor.idleCycleRecord.safeUntil=actor.idleCycleRecord.lastDrawTime??actor.idleCycleRecord.startTime;actor.closed=true;}actors.clear();},
  };
}
