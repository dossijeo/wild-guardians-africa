import {WORKER_SPATIAL_PROFILE} from '../world/wild-engine/spatial-movement-profiles.js';
import {stationaryWorkerProgram} from '../world/native-worker-stationary-program.js';
import {urgentWork} from './locomotion.js';
import {contractExpired,PROFILES} from './workforce.js';
import {isIntactRepairTarget,isRuinedSolidRepairTarget} from './rules.js';
import {solidWallRuinHomeEndpoint,woundedHomeExecutionAtEndpoint} from '../world/native-worker-route-recovery.js';
import {returningFromShift} from './raids.js';
import {sameNativeHomeRouteAttestation} from '../world/native-home-route.js';
import {NATIVE_RESOURCE_PREPARATION_TIMEOUT} from './native-resource-preparation-client.js';
import {nativeMovingHomeCropRaid} from './raids.js';
import {isActiveGateMechanism} from '../world/gate-passages.js';
const profileEnd=new Map(PROFILES.map(p=>[p.id,p.end]));
const flightStopMarkers=new Set(['pending-farm-flight-stop','pending-idle-flight-stop','pending-task-flight-stop']);

// Dispatch existing native requests at authority boundaries. Like DetourCrowd's
// updateMoveRequest, requests stay on their agents and results revalidate their
// source. There is no copied request queue, movement clock or retry timer here.
export function createNativeIntentProduction({state,planner,presentation='draw',terrainReady=()=>true,bodyId,getPublication,getResources,publicationSequence,terrainManifest=()=>null,stationaryTaskNavigation=null,restoreRuinedWall=null,ruinedWallWakeKey=null,recoverableCivilSuccessorSource=()=>null,recoverableTaskStartSource=()=>null,recoverableDeliveryRestoreSource=()=>null,recoverableStoppedHomeSource=()=>null,recoverablePendingCivilHomeSource=()=>null,recoverableEncounterFlightSource=()=>null,recoverableNightHomeArrivalSource=()=>null,recoverableGuardianExitSource=()=>null,recoverableShelteredClosedGateApproachSource=()=>null,recoverableCropWaveRequest=()=>null,recoverCropWaveSubmission=null,canPrepareAnimal=()=>true,beforeDispatch=null,onError=()=>{}}){
 if(!state||!planner||[bodyId,getPublication,getResources,publicationSequence,terrainManifest,onError].some(f=>typeof f!=='function')||beforeDispatch!==null&&typeof beforeDispatch!=='function')throw TypeError('Invalid native intent production');
 let closed=false,fault=null,active=null,last=null,lastAnimalMotion=null,lastHomeArrival=null,quiescence=null;
 let retiredEncounterFlight=null;
 let interruptedRepair=null;
 // These tables are immutable snapshots already produced by the native
 // commit. Retaining them on the worker gives a late visitor the whole
 // remaining corridor (including gate curves) without a second plan.
 const programs=presentation==='none'?new WeakMap():null;
 function workerProgram(worker,body,at){
  if(!programs)return null;
  const marker=worker.nativeRouteAdmission;
  let program=programs.get(worker);
  // Inspect a stationary binding only on demand. A simulation without a
  // subscriber never constructs it for Draw. This includes restored bodies.
  if(!program){
   const binding=marker==='native-action'?planner.nativeTaskActionBinding(worker.id):
    marker==='native-idle'?planner.nativeIdleCycleBinding(worker.id):null;
   if(!binding)return null;
   program=stationaryWorkerProgram(binding);
   programs.set(worker,program);
  }
  const {reference:r,route}=program;
  if(r.bodyId!==body||at<r.worldBoundary.effectiveTime||at>=r.endTime||
     (route?!planner.nativeRouteExecution(route.nativeRoute.routeHandle):
      marker!==(r.kind==='worker-cycle'?'native-idle':'native-action'))){
   programs.delete(worker);
   return null;
  }
  return program;
 }
 const rejectedRuins=new Map();
 const retriedPreparation=new WeakMap();
 // Physical contention can last several seconds. Bound replanning per
 // waiting worker in simulation time, without delaying other actions.
 const retryArrivalAt=new WeakMap();
 const blockedApproach=new WeakMap();
 const blockedCropActors=new Set();
 let blockedCropBoundary=-1,restoredTurn=null;
 function animalStart(animals){
  const first=restoredTurn===null?-1:animals.findIndex(a=>a.id===restoredTurn);
  return first>=0?first:(animals.findIndex(a=>a.id===last?.actorId)+1)%animals.length;
 }
 function nextAnimal(onlyActor,blocked){
  // Rotate the existing roster after the last attempt. A blocked native source
  // must not starve another ready agent; no duplicate request queue is retained.
  if(state.raid?.animals.length&&(!state.pauses.length||state.pauses.includes('loading-reveal'))){
   const {animals}=state.raid;
   const start=onlyActor===null?animalStart(animals):0;
   for(let i=0;i<animals.length;i++){
    const animal=animals[(start+i)%animals.length],actorId=animal.id;
    if(onlyActor!==null&&onlyActor!==actorId)continue;
    if(!canPrepareAnimal(actorId))continue;
    if(blocked?.has(actorId))continue;
    if(state.pauses.length&&!planner.nativeLoadingAnimalMotion?.(state,animal))continue;
    const r=planner.nativeAnimalCropState?.(actorId);
    const flight=planner.nativeRaidFlightMember?.(state,animal);
    const sharedFlight=r&&flight&&(r.purpose==='center'||r.purpose==='gate'||nativeMovingHomeCropRaid(state,animal,flight));
    const gatedFarmFlight=r&&!r.purpose&&flight&&state.biome==='sabana'&&state.raid.daytime&&state.structures.some(isActiveGateMechanism);
    // Let Home acquire the gate corridor against the stationary animal. The
    // approach can then acquire only with native clearance against Home.
    // A strike still needs the worker to have retired into the refuge.
    if(gatedFarmFlight&&(flight.nativeRouteAdmission==='pending-raid-flight-resources'||r.mode===2&&r.arrived))continue;
    // An arrived worker still owns its endpoint until Home19 retires it.
    // The waiting animal must leave that preparation its turn.
    const strikeReady=r?.mode===2&&!r.retreat&&r.arrived;
    const arrivedHome=(r?.mode===1||strikeReady&&sharedFlight)&&flight?.nativeRouteAdmission==='native-home'&&planner.nativeHomeRouteExecution(flight.id)?.arrived;
    const waitingForHome=arrivedHome||flightStopMarkers.has(flight?.nativeRouteAdmission)||
      r?.retreat&&flight?.nativeRouteAdmission==='pending-raid-flight-resources'||
      sharedFlight&&(flight.nativeRouteAdmission==='pending-raid-flight-resources'||
        r.mode===1&&planner.nativeCenterFlightAnimalReady?.(state,animal,r.requestSequence)===false);
    if(r?.mode===1&&!waitingForHome){
     const retry=blockedApproach.get(animal);
     if(retry&&retry.request===r.requestSequence&&state.elapsed<retry.at)continue;
     return {actorId,kind:'animal-crop-route',operation:'acquireNativeAnimalRoute',prepare:'prepareNativeAnimalCropRouteResources',requestSequence:r.requestSequence};
    }
    if(r?.mode===5&&!waitingForHome||strikeReady&&(!sharedFlight||!arrivedHome&&planner.nativeCenterFlightStrikeReady?.(state,animal,r.requestSequence)))
      return {actorId,kind:'animal-crop-strike',operation:'acquireNativeAnimalStrike',prepare:'prepareNativeAnimalCropStrikeResources',requestSequence:r.requestSequence};
   }
  }
  return null;
 }
 function next(onlyActor=null,attempted=null){
  for(const actorId of rejectedRuins.keys())if(!state.workers.some(w=>w.id===actorId&&w.nativeRouteAdmission==='native-action'))rejectedRuins.delete(actorId);
  const blocked=attempted??(onlyActor===null?blockedCropActors:null);
  return nextAnimal(onlyActor,blocked)??nextWorker(onlyActor,attempted);
 }
 function nextWorker(onlyActor,attempted=null){
  const workers=state.workers,start=onlyActor===null?(workers.findIndex(w=>w.id===last?.actorId)+1)%Math.max(1,workers.length):0;
  for(let i=0;i<workers.length;i++){
   const worker=workers[(start+i)%workers.length];
   const actorId=worker.id,marker=worker.nativeRouteAdmission;
   if(onlyActor!==null&&actorId!==onlyActor||attempted?.has(actorId))continue;
   if(marker==='pending-farm-flight-restore'&&planner.nativeFarmArrivalRequestReference(actorId))return {actorId,kind:'farm-arrival',operation:'startNativeFarmArrivalAfterGpuQuiescence',prepare:'prepareNativeFarmArrivalResources'};
   if(marker==='pending-farm-arrival-resources'&&state.elapsed<(retryArrivalAt.get(worker)??0))continue;
   if(marker==='pending-farm-arrival-resources'&&planner.nativeFarmArrivalRequestReference?.(actorId))return {actorId,kind:'farm-arrival',operation:'startNativeFarmArrivalAfterGpuQuiescence',prepare:'prepareNativeFarmArrivalResources',urgent:!worker.raidReturn&&urgentWork(state,worker)};
   if(flightStopMarkers.has(marker)){
    const stopRequest=planner.nativeRaidFlightStopRequest(actorId);
    if(stopRequest)return {actorId,kind:stopRequest.task?'task-route-stop':stopRequest.stroll?'idle-stroll-stop':'farm-arrival-stop',operation:'stopForRaidFlight',prepare:'prepareNativeGateResources',stopRequest};
   }
   if(marker==='native-farm-arrival'){
    const stopRequest=planner.nativeFarmArrivalStopRequest?.(actorId);
    if(stopRequest)return {actorId,kind:'farm-arrival-stop',operation:'stopNativeFarmArrivalAfterGpuQuiescence',prepare:'prepareNativeGateResources',stopRequest};
   }
   const terminalIdleSource=marker==='native-farm-arrival'?planner.nativeFarmArrivalIdleSource?.(actorId):
     marker===undefined&&worker.status==='idle'?planner.nativeSettlementIdleSource?.(actorId):null;
   if(terminalIdleSource){
    const stroll=terminalIdleSource.approach;
    return {actorId,kind:stroll?'idle-stroll':'idle-cycle',operation:stroll?'startNativeIdleStrollAfterGpuQuiescence':'startNativeIdleCycleAfterGpuQuiescence',
     prepare:stroll?'prepareNativeIdleStrollResources':'prepareNativeIdleCycleResources',terminalIdleSource};
   }
   if(marker==='native-farm-arrival-held'&&planner.nativeFarmArrivalContinuationSource?.(actorId))return {actorId,kind:'farm-arrival-continuation',operation:'continueNativeFarmArrivalAfterGpuQuiescence',prepare:'prepareNativeFarmArrivalResources'};
   if(marker==='native-idle-stroll'){
    const stopRequest=planner.nativeIdleStrollStopRequest?.(actorId);
    if(stopRequest)return {actorId,kind:'idle-stroll-stop',operation:'stopNativeIdleStrollAfterGpuQuiescence',prepare:'prepareNativeGateResources',stopRequest};
   }
   if(marker==='pending-idle-resources'&&planner.nativeInitialIdleRequestReference(actorId))return {actorId,kind:'initial-idle-body',operation:'startNativeInitialIdleBodyAfterGpuQuiescence',prepare:'prepareNativeInitialIdleBodyResources'};
   if(marker==='pending-stroll-resources'&&planner.nativeIdleStrollRequestReference(actorId)){
    const failedStroll=planner.nativeIdleStrollFailedRestReference?.(actorId);
    if(failedStroll)return {actorId,kind:'idle-cycle',operation:'startNativeIdleCycleAfterGpuQuiescence',prepare:'prepareNativeIdleCycleResources',failedStroll};
    return {actorId,kind:'idle-stroll',operation:'startNativeIdleStrollAfterGpuQuiescence',prepare:'prepareNativeIdleStrollResources'};
   }
   if((marker==='pending-home-resources'||marker==='pending-raid-flight-resources'&&!worker.fallRemaining&&!worker.recovery&&
       (returningFromShift(state,worker)||planner.nativeRaidFlightMember?.(state,state.raid?.animals[0])===worker))&&planner.nativeHomeRequestReference(actorId)||
      !marker&&worker.status==='returning'&&planner.nativeTaskSettlementBinding(actorId)?.reference.home)
    return {actorId,kind:'home-route',operation:'startNativeHomeRouteAfterGpuQuiescence',prepare:'prepareNativeHomeRouteResources'};
   if(marker==='native-home'&&!worker.recoveryExitRemaining&&planner.nativeHomeRouteExecution(actorId)?.arrived)return {actorId,kind:'home-arrival',operation:'startNativeHomeArrivalAfterGpuQuiescence',prepare:'prepareNativeHomeArrivalResources'};
   if(marker==='native-idle'&&!contractExpired(worker,state)&&state.time<profileEnd.get(worker.profile)){
    const cycle=planner.nativeIdleCycleExecution(actorId),request=cycle&&planner.nativeIdleCycleNextRequest(actorId);
    if(!cycle&&planner.nativeInitialIdleBodyState(actorId)||request){const stroll=request?.idleState.mode==='walk';return {actorId,kind:stroll?'idle-stroll':'idle-cycle',operation:stroll?'startNativeIdleStrollAfterGpuQuiescence':'startNativeIdleCycleAfterGpuQuiescence',prepare:stroll?'prepareNativeIdleStrollResources':'prepareNativeIdleCycleResources'};}
   }
   if(marker==='native-idle-stroll'&&!contractExpired(worker,state)&&state.time<profileEnd.get(worker.profile)&&planner.nativeIdleStrollExecution(actorId)?.arrived)return {actorId,kind:'idle-cycle',operation:'startNativeIdleCycleAfterGpuQuiescence',prepare:'prepareNativeIdleCycleResources'};
   if(marker==='native-task'){
    const stopRequest=planner.nativeTaskRouteStopRequest?.(actorId);
    if(stopRequest)return {actorId,kind:'task-route-stop',operation:'stopNativeTaskForHomeAfterGpuQuiescence',prepare:'prepareNativeGateResources',stopRequest};
    const stopped=planner.nativeTaskCancellationSource?.(actorId);
    if(stopped?.phase===25&&!planner.nativeTaskReplanWaiting?.(actorId))return {actorId,kind:'stopped-task-idle',operation:'startNativeInitialIdleBodyAfterGpuQuiescence',prepare:'prepareNativeInitialIdleBodyResources',returnStoppedTaskToIdle:true,stopped};
    // A completed expired Task waits for its native Home request; never start
    // a newly prepared action after the ordinary shift has ended.
    if(contractExpired(worker,state)||state.time>=profileEnd.get(worker.profile))return null;
   }
   if(marker==='pending-resources'){
    if((contractExpired(worker,state)||state.time>=profileEnd.get(worker.profile))&&planner.nativePendingTaskHomeSource?.(state,worker)?.waitingHome)continue;
    const id=bodyId(actorId);
    if(id===undefined||onlyActor===null&&planner.nativeTaskStartEndpointWaiting?.(actorId,id))continue;
    const request=planner.pendingTaskRoute(actorId);
    if(request)return {actorId,kind:'task-start',operation:'startNativeTaskRouteAfterGpuQuiescence',prepare:'prepareNativeTaskStartResources',request,policy:{bodyId:id,radius:WORKER_SPATIAL_PROFILE.radius,urgent:urgentWork(state,worker),runRemaining:worker.runRemaining,runPhase:worker.runPhase??0,walkPhase:worker.walkPhase??0,carryPhase:worker.carryPhase??0}};
   }
   if((marker==='native-task'||marker==='pending-action-resources')&&!planner.nativeTaskActionBinding(actorId)){
    const request=planner.nativeTaskActionRequest(actorId);if(request)return {actorId,kind:'task-action',operation:'startNativeTaskActionAfterGpuQuiescence',prepare:'prepareNativeTaskActionResources',request};
   }
   // The acquired pose is publishable while paused. Its automatic successor
   // changes gameplay and waits for the authority to resume.
   if(marker==='native-action'&&!state.pauses?.length){
    const action=planner.nativeTaskActionExecution(actorId);
    if(action?.completed){
     const {actionKind:kind,targetId}=action.binding.reference.request;
     if(kind==='harvest'||kind==='crate')return {actorId,kind:'task-consequence',operation:'startNativeTaskConsequenceAfterGpuQuiescence',prepare:'prepareNativeTaskConsequenceResources'};
     if(restoreRuinedWall&&kind==='repair'&&state.structures.some(target=>target.id===`structure-${targetId}`&&isRuinedSolidRepairTarget(target))){const wakeKey=ruinedWallWakeKey?.(actorId);if(onlyActor===null&&wakeKey!==undefined&&rejectedRuins.get(actorId)===wakeKey)continue;return {actorId,kind:'ruined-wall-repair',prepare:'prepareNativeBarrierAdditionResources'};}
     const intactRepair=kind==='repair'&&state.structures.some(target=>target.id===`structure-${targetId}`&&isIntactRepairTarget(target));
     if(stationaryTaskNavigation&&(intactRepair||['initial','water'].includes(kind)))return {actorId,kind:'stationary-task',operation:'startNativeInitialIdleBodyAfterGpuQuiescence',prepare:'prepareNativeInitialIdleBodyResources',stationaryTaskNavigation};
    }
   }
   if(marker==='pending-delivery-resources'&&planner.restoredDeliveryRequestReference(actorId))return {actorId,kind:'restore-delivery',operation:'startNativeTaskConsequenceAfterGpuQuiescence',prepare:'prepareNativeTaskConsequenceResources'};
   if(marker==='native-delivery'&&planner.nativeDeliveryExecution(actorId)?.arrived)return {actorId,kind:'task-settlement',operation:'startNativeTaskSettlementAfterGpuQuiescence',prepare:'prepareNativeTaskSettlementResources'};
  }
  return null;
 }
 function sourceIdentity(request){
  const actor=request.actorId;
  switch(request.kind){
   case 'animal-crop-route':case 'animal-crop-strike':return request.requestSequence;
   case 'farm-arrival':return JSON.stringify([planner.nativeFarmArrivalRequestReference(actor),request.urgent]);
   case 'farm-arrival-continuation':{const source=planner.nativeFarmArrivalContinuationSource(actor);return source&&JSON.stringify({...source,executedThrough:0});}
   case 'task-route-stop':
   case 'farm-arrival-stop':return JSON.stringify(request.stopRequest);
   case 'idle-stroll-stop':return JSON.stringify(request.stopRequest);
   case 'initial-idle-body':return JSON.stringify(planner.nativeInitialIdleRequestReference(actor));
   case 'idle-stroll':return JSON.stringify(request.terminalIdleSource??planner.nativeIdleStrollRequestReference(actor)??planner.nativeIdleCycleBinding(actor));
   case 'idle-cycle':return JSON.stringify(request.failedStroll?.sourceRequest??request.terminalIdleSource??planner.nativeIdleCycleBinding(actor)??planner.nativeInitialIdleBodyBinding(actor)??planner.nativeIdleStrollBinding(actor));
   case 'home-route':return JSON.stringify(planner.nativeHomeRequestReference(actor)??planner.nativeTaskSettlementBinding(actor));
   case 'home-arrival':return JSON.stringify(planner.nativeHomeRouteBinding(actor));
   case 'task-start':return JSON.stringify([request.request.requestHandle,request.request.requestSequence,request.policy]);
   case 'task-action':{const {executedThrough,...source}=request.request;return JSON.stringify(source);}
   case 'ruined-wall-repair':case 'stationary-task':case 'task-consequence':return JSON.stringify(planner.nativeTaskActionBinding(actor));
   case 'stopped-task-idle':return JSON.stringify(request.stopped);
   case 'restore-delivery':return JSON.stringify(planner.restoredDeliveryRequestReference(actor));
   case 'task-settlement':return JSON.stringify(planner.nativeTaskConsequenceBinding(actor));
  }
 }
 function reportError(error){fault=String(error?.message??error);try{onError(error);}catch{}}
 function wake(retryActor=null){try{return dispatch(retryActor);}catch(error){if(!closed)reportError(error);return Promise.resolve(null);}}
 function dispatch(retryActor,selected=null){
  if(closed||fault)return Promise.resolve(null);
  if(active){
   if(active.awaitingPresentation)return active.promise;
   const current=next(active.actorId);
   if(!current||current.kind!==active.kind||sourceIdentity(current)!==active.source){active.obsolete=true;active.controller.abort();}
   return active.promise;
  }
  if(quiescence)return Promise.resolve(null);
  const detached=presentation==='none',publication=detached?null:getPublication(),resources=detached?null:getResources();
  if(!detached&&(!publication?.status().coherent||publication.status().closed||resources?.status().phase!=='running'||resources.status().pending||resources.status().retained))return Promise.resolve(null);
  // Geometry revisions come from the existing terrain publisher. A source
  // without that owner yet waits for a real boundary, not a fabricated stamp.
  if(!terrainReady())return Promise.resolve(null);
  const manifest=detached?null:terrainManifest();if(!detached&&!manifest)return Promise.resolve(null);
  const minSequence=publicationSequence();
  const boundary=detached?state.elapsed:minSequence;
  if(blockedCropBoundary!==boundary){blockedCropBoundary=boundary;blockedCropActors.clear();}
  const request=selected??next(retryActor)??(retryActor===null?null:next());
  if(!request)return Promise.resolve(null);
  beforeDispatch?.();
  if(request.kind==='animal-crop-route'||request.kind==='animal-crop-strike')restoredTurn=null;
  const wakeKey=request.kind==='ruined-wall-repair'?ruinedWallWakeKey?.(request.actorId):undefined;
  const transaction={controller:new AbortController(),actorId:request.actorId,kind:request.kind,requestSequence:request.requestSequence,source:sourceIdentity(request),obsolete:false,promise:null,minSequence};active=transaction;
  retiredEncounterFlight=null;
  const recoverableSource=()=>protectedHomeSource(request.kind,request.actorId)??protectedAnimalPreparationSource(request.kind,request.actorId)??
    protectedCivilSuccessorSource(request.kind,request.actorId)??protectedTaskStartSource(request.kind,request.actorId)??
    protectedDeliveryRestoreSource(request.kind,request.actorId)??
    protectedStoppedHomeSource(request.kind,request.actorId)??recoverableEncounterFlightSource(request.kind,request.actorId)??recoverableCropWaveRequest(request.kind,request.actorId)??
    (request.kind==='animal-crop-route'?recoverableGuardianExitSource(request.actorId):null);
  const protectsSource=!detached&&recoverableSource()===transaction.source;
  const cropWaveRoute=!detached&&request.kind==='animal-crop-route'&&Number.isSafeInteger(request.requestSequence)&&
    recoverableCropWaveRequest(request.kind,request.actorId)===transaction.source;
  const farmFlightStop=request.kind==='farm-arrival-stop'&&request.operation==='stopForRaidFlight';
  const canRetryPreparation=cropWaveRoute||farmFlightStop;
  let retiredBeforeReady=false,tryCropPeer=false,timedOutBeforeReady=false,retryPreparation=false;
  if(['task-start','task-action','stationary-task','task-consequence','ruined-wall-repair'].includes(request.kind))transaction.taskId=state.workers.find(worker=>worker.id===request.actorId)?.taskId;
  transaction.promise=(async()=>{
   try{
    const {operation,prepare,...options}=request,result=await (request.kind==='ruined-wall-repair'?restoreRuinedWall:planner[operation])({...options,getPublication:detached?null:getPublication,signal:transaction.controller.signal,
     prepareResources:detached?null:({resources:proposal,signal,deferredStart,nativeBarrierWallEntities,confirmCropMotion})=>{
      const permit=publication.pendingClock?.(proposal.worldBoundary?.effectiveTime,signal);
      const send=()=>resources[prepare](proposal,{signal,...(nativeBarrierWallEntities?{nativeBarrierWallEntities}:{}),...(prepare==='prepareNativeGateResources'?{}:{deferredStart}),...(confirmCropMotion?{confirmCropMotion}:{}),minSequence:transaction.minSequence,terrainManifest:manifest});
      let preparing=permit?permit.then(()=>{
       if(signal?.aborted||publication!==getPublication()||resources!==getResources())
        throw new DOMException('Native resource proposal cancelled','AbortError');
       return send();
      }):send();
      if(confirmCropMotion)preparing=preparing.then(handle=>{
       if(typeof handle.commitAndWaitForSubmission!=='function')throw Error('Missing native motion submission confirmation');
       return Object.assign(Object.create(handle),{commitAndWaitForSubmission(data){
        transaction.awaitingPresentation=true;
        transaction.cropSubmission=data;
        return handle.commitAndWaitForSubmission(data).catch(error=>{
         transaction.cropSubmissionError=error;
         throw error;
        });
       }});
      });
      return protectsSource||canRetryPreparation?preparing.catch(error=>{
       // Only an explicit retirement before READY can dispose this unacquired ticket.
       // The held request or acquired endpoint still owns the body and pose.
       retiredBeforeReady=protectsSource&&resources.retirementObserved()&&recoverableSource()===transaction.source;
       timedOutBeforeReady=canRetryPreparation&&error.code===NATIVE_RESOURCE_PREPARATION_TIMEOUT;
       throw error;
      }):preparing;
     }});
    if(closed)return null;
    // A pause may revoke a preparation before the next advance sees its
    // settlement. Only the same live request on the same pair of ports
    // can retry without a Draw replacement. A loss still needs its hold.
    const livePorts=()=>!quiescence&&getPublication()===publication&&getResources()===resources&&
      !publication.status().closed&&resources.status().phase==='running';
    const retry=()=>{
     retryPreparation=true;
     last={actorId:request.actorId,kind:request.kind,status:'retrying-preparation'};
     lastAnimalMotion=null;
     return {status:'retrying-preparation'};
    };
    if((transaction.obsolete||retiredBeforeReady)&&result.status==='control-failed'){
     if(transaction.obsolete&&!retiredBeforeReady&&Number.isSafeInteger(transaction.source)&&
        recoverableCropWaveRequest(request.kind,request.actorId)===transaction.source&&livePorts()&&
        !resources.retirementObserved())return retry();
     last={actorId:request.actorId,kind:request.kind,status:'cancelled'};
     const {actorId,kind,source}=transaction;
     // Recovery can claim the loss after this slot has already settled.
     if(retiredBeforeReady&&recoverableEncounterFlightSource(kind,actorId)===source)
      retiredEncounterFlight={actorId,kind,source,resources};
     if(request.kind==='ruined-wall-repair')interruptedRepair={last,source:transaction.source};
     return {...result,status:'cancelled'};
    }
    if(timedOutBeforeReady&&result.status==='control-failed'&&livePorts()){
     const current=farmFlightStop?JSON.stringify(planner.nativeRaidFlightStopRequest(request.actorId)):
       recoverableCropWaveRequest(request.kind,request.actorId);
     const actor=(farmFlightStop?state.workers:state.raid?.animals)?.find(actor=>actor.id===request.actorId);
     if(current===transaction.source&&actor&&retriedPreparation.get(actor)!==transaction.source){
      // The timed-out preparation was aborted, releasing the publication it
      // held. Use a fresh ticket for the same live request and prove READY again.
      retriedPreparation.set(actor,transaction.source);
      return retry();
     }
    }
    if(result.status==='committed-control-failed'&&transaction.cropSubmissionError&&recoverCropWaveSubmission&&
       await recoverCropWaveSubmission(transaction.cropSubmission,transaction.cropSubmissionError,publication,resources)){
     last={actorId:request.actorId,kind:request.kind,status:'awaiting-replacement'};
     lastAnimalMotion=null;
     return {status:'awaiting-replacement'};
    }
    // A stationary peer can block the first restored Retreat before the
    // clock has resumed. Try each other owner once at this publication.
    if(!detached&&request.kind==='animal-crop-route'&&result.status==='blocked'&&state.raid?.animals.length>1){
     blockedCropActors.add(request.actorId);tryCropPeer=true;
    }
    if(wakeKey!==undefined&&['unsupported','blocked'].includes(result.status))rejectedRuins.set(request.actorId,wakeKey);else rejectedRuins.delete(request.actorId);
    last={actorId:request.actorId,kind:request.kind,status:result.status,...(result.status==='committed'?{publicationSequence:publicationSequence()}:{}),...(result.error?{error:String(result.error)}:{})};
    // Retry a transient obstruction quickly, then allow traffic a second to move.
    // A changed target or a new route can be processed immediately.
    if(detached&&request.kind==='animal-crop-route'&&result.status==='blocked'){
     const animal=state.raid?.animals.find(a=>a.id===request.actorId);
     if(animal){
      const same=blockedApproach.get(animal)?.request===request.requestSequence;
      blockedApproach.set(animal,{request:request.requestSequence,at:state.elapsed+(same?1:.25)});
     }
    }
    if(detached&&request.kind==='farm-arrival'&&result.status==='blocked'){
     const worker=state.workers.find(w=>w.id===request.actorId);
     if(worker?.nativeRouteAdmission==='pending-farm-arrival-resources')retryArrivalAt.set(worker,state.elapsed+.25);
    }
    if(programs&&result.status==='committed'&&typeof request.actorId==='string'&&request.actorId.startsWith('worker-')){
     const worker=state.workers.find(w=>w.id===request.actorId);
     const route=result.resources?.presentation;
     if(worker&&route?.motionMode==='worker'){
      const reference=Object.freeze({kind:'worker-route',actorId:route.nativeRoute.actorId,bodyId:bodyId(worker.id),
       worldBoundary:route.worldBoundary,endTime:route.endTime});
      programs.set(worker,Object.freeze({reference,worldBoundary:route.worldBoundary,route}));
     }else if(worker)programs.delete(worker);
    }
    lastAnimalMotion=result.status==='committed'?(result.nativeAnimalCropRouteBinding??result.nativeAnimalCropStrikeBinding??null):null;
    lastHomeArrival=result.status==='committed'?(result.nativeHomeArrivalBinding??null):null;
    if(result.status==='committed-control-failed')throw Error('Native '+request.kind+' committed but control finalization failed: '+result.error);
    if(result.status==='control-failed')throw Error(result.error??'Native production control failed');
    return result;
   }catch(error){if(!closed)reportError(error);return null;}
   finally{if(active===transaction)active=null;}
  })();
  // A commit changes Game semantics. Its next transition waits for a real
  // publication of those values (e.g. pending20 -> acquired20 before21).
  // An invalidating command already published its replacement source, so its
  // coalesced wake can run as soon as the cancelled slot is released.
  transaction.promise.then(()=>{if(!closed&&(transaction.obsolete||tryCropPeer||retryPreparation))wake(retryPreparation?request.actorId:null);});
  return transaction.promise;
 }
 function protectedHomeSource(kind,actorId){
  if(kind==='home-route'){
   const home=planner.nativeStationaryEncounterRecovery?.()?.home??planner.nativeRestoredPendingFlight?.()?.home??recoverablePendingCivilHomeSource(actorId);
   return home&&actorId==='worker-'+home.actorId?JSON.stringify(home):null;
  }
  if(kind==='home-arrival'){
   const worker=state.workers.find(row=>row.id===actorId);
   if(!worker)return null;
   const execution=planner.nativeHomeRouteExecution(actorId);
   if(!execution?.arrived)return null;
   const wall=planner.nativeRetainedFixedGate?.();
   if(wall&&solidWallRuinHomeEndpoint(wall,wall.binding.reference.worldBoundary,execution.binding,state.elapsed))
    return JSON.stringify(execution.binding);
   if(state.workers.length!==1)return null;
   if(recoverableNightHomeArrivalSource(worker,execution))return JSON.stringify(execution.binding);
   if(woundedHomeExecutionAtEndpoint(state,worker,execution))return JSON.stringify(execution.binding);
   const ruin=planner.nativeCenterRuinRouteRecovery?.();
   if(ruin?.home&&sameNativeHomeRouteAttestation(ruin.home.binding,execution.binding))return JSON.stringify(execution.binding);
  }
  return null;
 }
 function protectedAnimalPreparationSource(kind,actorId){
  if(kind==='animal-crop-route'){
   const sheltered=recoverableShelteredClosedGateApproachSource(actorId);
   if(sheltered!==null)return sheltered;
   const successor=planner.nativePendingStrikeSuccessor?.()?.pending[0];
   if(successor&&actorId==='animal-'+successor.actorId)return successor.requestSequence;
   const night=planner.nativeRefugeClosingGateRecovery?.({retainedNight:true})?.gateMotion.pendingApproach;
   if(night&&actorId==='animal-'+night.actorId)return night.requestSequence;
   const gate=planner.nativePendingGateCenterSuccessor?.()?.pending;
   if(gate&&actorId==='animal-'+gate.actorId)return gate.requestSequence;
   const pending=planner.nativeRestoredFlightMotion?.()?.pending;
   return pending&&actorId==='animal-'+pending.actor?pending.requestSequence:null;
  }
  if(kind!=='animal-crop-strike')return null;
  const pending=planner.nativeRestoredFlightMotion?.()?.pending;
  if(pending?.mode===5&&actorId==='animal-'+pending.actor)return pending.requestSequence;
  const execution=planner.nativeCenterRuinRouteRecovery?.()?.execution??
    planner.nativeRaidFlightRecoveryExecutions?.()?.[1]??
    planner.nativeRefugeCropRecovery?.(26)?.execution??
    planner.nativeAnimalCropRouteExecution?.(actorId,{allowArrivedApproach:true});
  return execution?.arrived&&actorId==='animal-'+execution.actorId?execution.binding.reference.requestSequence:null;
 }
 function protectedCivilSuccessorSource(kind,actorId){
  return ['initial-idle-body','idle-cycle','idle-stroll','idle-stroll-stop','stationary-task','task-consequence','ruined-wall-repair','farm-arrival-continuation'].includes(kind)?
   recoverableCivilSuccessorSource(actorId,kind):null;
 }
 function protectedTaskStartSource(kind,actorId){
  if(kind!=='task-start')return null;
  const proof=recoverableTaskStartSource(actorId),request=proof&&next(actorId);
  return request?.kind===kind&&proof.request.requestSequence===request.request.requestSequence&&
    JSON.stringify(proof.request.requestHandle)===JSON.stringify(request.request.requestHandle)?sourceIdentity(request):null;
 }
 function protectedDeliveryRestoreSource(kind,actorId){
  return kind==='restore-delivery'?recoverableDeliveryRestoreSource(actorId):null;
 }
 function protectedStoppedHomeSource(kind,actorId){
  if(kind!=='home-route')return null;
  const proof=recoverableStoppedHomeSource(actorId);
  return proof?JSON.stringify(proof.request):null;
 }
 function quiesce({cancelEncounterFlightPreparation=false,cancelTaskStartPreparation=false,cancelDeliveryRestorePreparation=false,cancelStoppedHome=false,cancelTask=null,cancelCrop=null,cancelHomeArrival=null,cancelHomePreparation=false,cancelAnimalPreparation=false,cancelCivilSuccessor=false}={}){
  if(closed||fault)return Promise.reject(Error(fault?'Native intent production failed: '+fault:'Native intent production closed'));
  if(quiescence)return quiescence.promise;
  if(active&&!active.promise)return Promise.reject(Error('Native intent production operation is not ready'));
  // Holding dispatch is not completion. Only the existing operation's actual
  // settlement can certify a stable source; its errors remain terminal.
  const hold={receipt:Object.freeze({}),settled:false,promise:null,cancelCivilSuccessor};quiescence=hold;
  if(!active?.awaitingPresentation&&(cancelTask&&active?.actorId===cancelTask.actorId&&active.taskId&&active.taskId===cancelTask.taskId||
     cancelCrop&&active?.kind===cancelCrop.kind&&active.actorId===cancelCrop.actorId&&active.requestSequence===cancelCrop.requestSequence||
     cancelHomeArrival&&active?.kind==='home-arrival'&&active.actorId===cancelHomeArrival&&
       active.source===sourceIdentity({kind:'home-arrival',actorId:cancelHomeArrival})||
     cancelEncounterFlightPreparation&&active?.source&&recoverableEncounterFlightSource(active.kind,active.actorId)===active.source||
     cancelHomePreparation&&active?.source&&protectedHomeSource(active.kind,active.actorId)===active.source||
     cancelAnimalPreparation&&active?.source&&protectedAnimalPreparationSource(active.kind,active.actorId)===active.source||
     cancelCivilSuccessor&&active?.source&&protectedCivilSuccessorSource(active.kind,active.actorId)===active.source||
     cancelStoppedHome&&active?.source&&protectedStoppedHomeSource(active.kind,active.actorId)===active.source||
     cancelDeliveryRestorePreparation&&active?.source&&protectedDeliveryRestoreSource(active.kind,active.actorId)===active.source||
     cancelTaskStartPreparation&&active?.source&&protectedTaskStartSource(active.kind,active.actorId)===active.source)){
   active.obsolete=true;active.controller.abort();
  }
  hold.promise=Promise.resolve(active?.promise).then(()=>{
   if(closed||fault)throw Error(fault?'Native intent production failed: '+fault:'Native intent production closed');
   if(quiescence!==hold)throw Error('Native production quiescence became obsolete');
   hold.settled=true;return hold.receipt;
  });
  return hold.promise;
 }
 function resume(receipt,{deferWake=false}={}){
  if(closed||fault)throw Error(fault?'Native intent production failed: '+fault:'Native intent production closed');
  if(!quiescence?.settled||receipt!==quiescence.receipt)throw Error('Invalid native production quiescence receipt');
  const interrupted=quiescence.cancelCivilSuccessor&&interruptedRepair?.last===last?interruptedRepair:null;
  quiescence=null;
  // Finish the interrupted world action before an affected held Farm starts
  // another route through its still-ruined wall.
  const actorId=interrupted?.last.actorId;
  if(interrupted)interruptedRepair=null;
  if(!deferWake)wake(actorId&&protectedCivilSuccessorSource('ruined-wall-repair',actorId)===interrupted.source?actorId:null);
  return true;
 }
 // Service the native requests at this clock before consuming the next
 // logical step. A blocked actor cannot keep its peers from advancing.
 function settleStep(){
  if(presentation!=='none'||quiescence||!terrainReady())return;
  if(closed||fault)throw Error(fault??'Native production closed');
  if(active)return active.promise.then(settleStep);
  const first=next();
  if(!first)return;
  return (async()=>{
   const attempted=new Set();
   for(let request=first;request;request=next(null,attempted)){
    attempted.add(request.actorId);
    await dispatch(null,request);
    if(closed||fault)throw Error(fault??'Native production closed');
   }
  })();
 }
 return {workerProgram,wake,settleStep,quiesce,resume,isQuiesced:receipt=>!closed&&!fault&&quiescence?.settled===true&&quiescence.receipt===receipt,
 // Reacquiring the saved leases changes 'last' without spending a live
 // turn. Keep the pending cursor separate from the publication receipt.
 restoreAnimalTurn(id){restoredTurn=id??null;},
 pendingAnimalTurn(pending){
  if(pending.has(active?.actorId))return active.actorId;
  const {animals}=state.raid,start=animalStart(animals);
  for(let i=0;i<animals.length;i++){
   const id=animals[(start+i)%animals.length].id;
   if(pending.has(id))return id;
  }
 },
 retiredEncounterFlightPreparation:()=>retiredEncounterFlight?.resources===getResources()?retiredEncounterFlight:null,
 // A new step invalidates spatial rejections from the last publication.
 // Inspect the same priority order without staging a ticket or rotating it.
 motionDemand(){
  if(active||quiescence||closed||fault)return null;
  const request=nextAnimal(null,null);
  if(!request)return null;
  return {actorId:request.actorId,requestSequence:request.requestSequence,at:state.elapsed};
 },
 pendingAnimalAdmission(){
  if(active?.kind!=='animal-crop-route'&&active?.kind!=='animal-crop-strike')return null;
  const {promise,actorId,kind,requestSequence}=active;
  return {promise,actorId,kind,requestSequence};
 },
 pendingCropSubmission:()=>active?.cropSubmission??null,
 awaitingPresentation:()=>active?.awaitingPresentation?active.promise:null,unpublishedAnimalMotion:(actor,sequence)=>
  last?.status==='committed'&&last.actorId===actor&&last.publicationSequence===sequence?lastAnimalMotion:null,
 unpublishedHomeArrival:(actor,sequence)=>last?.status==='committed'&&last.kind==='home-arrival'&&
  last.actorId===actor&&last.publicationSequence===sequence?lastHomeArrival:null,
 status:()=>({phase:closed?'closed':fault?'failed':quiescence?quiescence.settled?'suspended':'quiescing':active?'preparing':'idle',fault,
  active:active?{actorId:active.actorId,kind:active.kind,...(active.requestSequence!==undefined?{requestSequence:active.requestSequence}:{})}:null,last:last&&{...last}}),
  dispose(){if(closed)return;closed=true;active?.controller.abort();}};
}
