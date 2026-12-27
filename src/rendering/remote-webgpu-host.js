import {barrierRuinAnimalMotion} from '../world/native-barrier-addition.js';
import {workdaySource,sameWorkday,verifiesWorkday,workdayShieldEnd,workdayShieldIntentDelta,workdayShieldRate,workdayShieldCompletedStrike,shieldExpiryRequiresSubmission} from '../world/native-shield-workday.js';
import {sameNativeHomeRequestReference} from '../world/native-home-request-reference.js';
import {recoveredStoppedGates,recoveredStoppedGateSamplesMatch,stopFields} from "../world/native-stop24-task-recovery.js";
import {carryStopSubmission,nativeStoppedGateClockMatches} from '../world/native-worker-route-stop-codec.js';
import {centerRuinAnimalOwners,centerRuinClockRevocations,centerSource,sameCenter,verifiesCenter} from '../world/native-center-ruin-source.js';
import {copyNativeRecoveryGroup,matchesRecoveredCropWaveFinishedBodies,matchesRecoveredFlightGateOpenings,matchesRecoveredGateOpenings,matchesRecoveredRuinMotorSamples,nativeRecoverySequence,nativeWorkerRouteRecoveryProfile,recoveredCropWaveFinishedBodies,recoveredGateRemovalReference,recoveredNativeGateSamples,recoveredSharedWorkerGate,recoveredWorkerGateIds,samePendingFlightRecovery,sameRecoveredEncounter,matchesStationaryCropWaveRecovery,requiresStationaryCropWaveProof} from '../world/native-worker-route-recovery.js';
import {matchesPendingGateDraw,pendingGateDrawSample} from '../world/native-gate-motion-resources.js';
import {samePendingWorkerRecovery} from '../world/native-pending-worker-recovery.js';
import {recoveredGateOpeningUniforms,recoveredGuardianPoseUniforms,submittedGateOpening,submittedGuardianPose,submittedRecoveryPose} from './remote-recovery-pose.js';
import {sameGuardianPendingRequest,sameRecoveredGuardianFall} from '../world/native-guardian-fall-recovery.js';
import {copyNativeAnimalCropReference,copyNativeAnimalCropAttestation,sameNativeAnimalCropReference,samePendingAnimalCrop} from '../world/native-animal-crop-resource.js';
import {copyAnimalCropClock} from './remote-clock-bindings.js';
import {copyRestoredWallRepairClock,recoveredWallRepairDeclaration,recoveredWallRepairs,recoveredWallRepairSampleMatches,restoredWallRepairKey} from '../world/restored-wall-repair-reference.js';
import {WALL_REPAIR_DURATION} from '../simulation/structure-presentation.js';
import {copyNativeBarrierClock} from './remote-clock-bindings.js';
import {copyNativeBarrierAdditionReference,sameNativeBarrierAdditionReference,copyNativeBarrierAdditionAttestation,matchesRecoveredGateRuinRetry} from '../world/native-barrier-addition.js';
import {nativeFarmIdlePhaseOffset,nativeIdleCyclePhaseOffset} from './native-farm-idle-phase.js';
import {nativeClockResourceEnd} from './native-clock-resource-end.js';
import {copyNativeTaskRouteStopReference,copyNativeTaskRouteStopAttestation,sameNativeTaskRouteStopReference} from '../world/native-task-route-stop.js';
import {copyNativeFarmArrivalStopReference,sameNativeFarmArrivalStopReference,copyNativeFarmArrivalStopAttestation} from '../world/native-farm-arrival-stop.js';
import {copyNativeStoppedClock,isNativeStoppedGate,nativeStoppedClockKey} from './native-stopped-clock.js';
import {copyNativeIdleStrollStopReference,sameNativeIdleStrollStopReference,copyNativeIdleStrollStopAttestation} from '../world/native-idle-stroll-stop.js';
import {copyNativeIdleStrollReference,sameNativeIdleStrollReference,copyNativeIdleStrollAttestation,nativeIdleStrollReferenceCovered} from '../world/native-idle-stroll.js';
import {copyNativeIdleCycleReference,sameNativeIdleCycleReference,nativeIdleCycleReferenceCovered,copyNativeIdleCycleAttestation,nativeIdleCycleAttestationCovers,nativeIdleCycleWatchKnot} from '../world/native-idle-cycle.js';
import {copyNativeHomeArrivalReference,copyNativeHomeArrivalAttestation,sameNativeHomeArrivalReference} from '../world/native-home-arrival.js';
import {copyNativeTaskSettlementReference,sameNativeTaskSettlementReference,nativeTaskSettlementReferenceCovered,copyNativeTaskSettlementAttestation,sameNativeTaskSettlementAttestation} from '../world/native-task-settlement.js';
import {copyNativeInitialIdleBodyReference,sameNativeInitialIdleBodyReference,nativeInitialIdleBodyReferenceCovered,copyNativeInitialIdleBodyAttestation} from '../world/native-initial-idle-body.js';
import {copyNativeFarmArrivalRouteReference,sameNativeFarmArrivalRouteReference,copyNativeFarmArrivalRouteAttestation,nativeFarmArrivalRouteReferenceCovered} from '../world/native-farm-arrival-route.js';
import {copyNativeHomeRouteReference,sameNativeHomeRouteReference,copyNativeHomeRouteAttestation,nativeHomeRouteReferenceCovered,nativeHomeRouteAttestationCovers} from '../world/native-home-route.js';
import {copyNativeTaskConsequenceReference,sameNativeTaskConsequenceReference,nativeTaskConsequenceReferenceCovered,copyNativeTaskConsequenceAttestation} from '../world/native-task-consequence.js';
import {copyNativeTaskStartReference,sameNativeTaskStartReference,nativeTaskStartReferenceCovered} from '../world/native-task-start-reference.js';
import {copyNativeTaskStartAttestation} from '../world/native-task-start-attestation.js';
import {nativeTaskActionRemainingDuration,copyNativeTaskActionReference,sameNativeTaskActionReference,nativeTaskActionReferenceCovered} from '../world/native-task-action-presentation.js';
import {copyNativeTaskActionAttestation} from '../world/native-task-action-attestation.js';
import {copyNativeResumeAttestation} from '../world/native-resume-attestation.js';
import {sameNativeResumeReference} from '../world/native-resume-reference.js';
import {copyNativeResumeReference,nativeResumeReferenceCovered} from '../world/native-resume-reference.js';
import {copyNativeSuspendedBodyReference,nativeSuspendedBodyReferenceCovered} from '../world/native-suspended-body-reference.js';
import { floorFloat32 } from './float32-time.js';
import {copyNativeRouteReference} from '../world/native-route-reference.js';
import {copyNativeGateReference,nativeGateReferenceCovered} from '../world/native-gate-reference.js';
import { remoteCameraWithinEnvelope } from './remote-camera-envelope.js';
import { createRemoteFrameTimeGuard } from './remote-frame-time-guard.js';
import { scheduleRemoteFrame } from './remote-frame-scheduler.js';
import { evaluateRemoteClock } from './remote-presentation-clock.js';
import {copyNativeShieldCropStop,copyNativeShieldCropExpiry,sameNativeShieldCropExpiry} from '../world/native-shield-world.js';
import { createNativeRouteControl } from './native-route-control.js';
import {copyNativeWorldBoundary,nativeWorldBoundaryCovers,sameNativeWorldBoundary} from '../world/native-world-boundary.js';

import {validRemoteTexturePreparation} from './remote-texture-preparation.js';
import {externalImageUploadRegions} from './remote-resource-uploads.js';
import {rejectedFramePreparations,closePreparationImages} from './remote-frame-preparations.js';
import {remoteDrawPipelineEntries,prepareRemoteFirstUse} from './remote-prepared-first-use.js';
import {isRemoteResourceBatchItem,remoteResourceBatchLimit} from './remote-resource-batch.js';
const REF = '__remoteGpuId';
const CURRENT = '@canvas';
const NATIVE_ADMISSION_OBSOLETE=new Set(['native-route-admission-obsolete','native-idle-cycle-admission-obsolete','native-initial-idle-body-admission-obsolete','native-settlement-admission-obsolete','native-home-arrival-admission-obsolete','native-idle-stroll-admission-obsolete','native-home-admission-obsolete','native-consequence-admission-obsolete','native-action-admission-obsolete','native-start-admission-obsolete','native-resume-admission-obsolete','native-stroll-stop-admission-obsolete','native-farm-arrival-stop-admission-obsolete','native-farm-arrival-admission-obsolete','native-suspended-admission-obsolete']);
const CREATION = new Set(['createBuffer','createTexture','createSampler','createBindGroup','createBindGroupLayout','createPipelineLayout','createShaderModule','createQuerySet','createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync']);
const QUEUE = new Set(['writeBuffer','writeTexture','copyExternalImageToTexture','submit']);
const COMMANDS = new Set(['copyBufferToBuffer','copyBufferToTexture','copyTextureToBuffer','copyTextureToTexture','clearBuffer','resolveQuerySet','insertDebugMarker','pushDebugGroup','popDebugGroup']);
const PASS = new Set(['setPipeline','setBindGroup','setVertexBuffer','setIndexBuffer','draw','drawIndexed','drawIndirect','drawIndexedIndirect','dispatchWorkgroups','dispatchWorkgroupsIndirect','setViewport','setScissorRect','setStencilReference','setBlendConstant','beginOcclusionQuery','endOcclusionQuery','executeBundles','insertDebugMarker','pushDebugGroup','popDebugGroup']);

export function createRemoteWebGpuHost({ device, context, canvas, port, intentControl = null, requestFrame = callback => requestAnimationFrame(callback), cancelFrame = handle => cancelAnimationFrame(handle), absoluteNow = () => performance.timeOrigin + performance.now(), cameraState = null, adapterInfo = null, hidden: initiallyHidden = false, maxFrameOperations = 100000, maxFrameBytes = 64 * 1024 * 1024, resourceSliceMs = 2, yieldResourceTask = () => globalThis.scheduler?.postTask ? globalThis.scheduler.postTask(() => {}, { priority: 'background' }) : new Promise(resolve => setTimeout(resolve, 0)) }) {
  if(intentControl!==null&&(!intentControl.port||typeof intentControl.port.postMessage!=='function'))throw TypeError('Invalid native intent control port');
  if(intentControl&&!intentControl.authorityEpoch&&
     (typeof intentControl.session!=='string'||!intentControl.session))throw TypeError('Missing native intent control session');
  let routeControl=intentControl?.authorityEpoch?createNativeRouteControl(intentControl):null;
  let lastNativeGpuFence=0;const nativeGpuFences=new Set();
  let lastNativeMutationFence=0,nativeMutationHold=null,nativeMutationFloor=null;
  let nativeMutationEpoch=0;
  let nativeMutationOpportunity=null,lastNativeMutationOpportunity=0,nativeMutationOpportunityEnabled=false;
  function publishNativeMutationOpportunity(accepted=true,reason=null){
    const request=nativeMutationOpportunity;if(!request)return;nativeMutationOpportunity=null;
    // Scheduling notification only. No clock, GPU drain, physical hold or
    // permission survives this callback; Quiesce still validates everything.
    intentControl.port.postMessage({type:'intent-mutation-opportunity',protocolVersion:2,opportunityVersion:1,
      session:request.session,authorityEpoch:request.authorityEpoch,consumerToken:nativeConsumerToken,
      opportunityId:request.opportunityId,accepted,...(reason?{reason}:{})});
  }
  let recovered=null,recoveredSubmission=null;
  let recoveredGateRuin=null;
  const submittedWallRepair=(frame,repair)=>{
    const samples=recoveredWallRepairs(repair).map(row=>frame?.bindings.find(binding=>
      binding.nativeRestoredWallRepair?.entityId===row.reference.entityId));
    return Array.isArray(repair)?samples:samples[0];
  };
  function recoveryBindingMatches(binding,profile,reference){
    return binding.semantic==='relative'&&!!binding[profile.clockField]&&profile.sameReference(binding[profile.clockField],reference);
  }
  function recoveredIdleOffsetMatches(binding,reference){
    return binding.semantic==='idle-offset'&&!!binding.nativeIdleCycle&&sameNativeIdleCycleReference(binding.nativeIdleCycle,reference);
  }
  function submittedFrozenIdleMatches(frame,pending,ref){
    if(!frame||!ref||frame.clockElapsed!==pending.at)return false;
    const at=pending.task.request.requestedAt,epoch=ref.worldBoundary.effectiveTime,age=floorFloat32(at-epoch);
    return frame.bindings.some(row=>row.semantic==='relative'&&row.executionEpoch===epoch&&row.relativeTime===age&&
      sameNativeIdleCycleReference(row.nativeIdleCycle,ref))&&[ref.durations.rest,ref.durations.watch].every(period=>
      frame.bindings.some(row=>recoveredIdleOffsetMatches(row,ref)&&row.period===period&&row.executionEpoch===epoch&&
        row.relativeTime===age&&row.phaseTime===at));
  }
  function includesRecoveredWorkerClock(bindings,actorId){
    return bindings.some(b=>[b.nativeHome,b.nativeRoute,b.nativeStroll,b.nativeIdleCycle,b.nativeFarmArrival,b.nativeInitialIdleBody,
      b.nativeResume,b.nativeSuspended,b.nativeStart,b.nativeAction,b.nativeConsequence,b.nativeSettlement,b.nativeStopped]
      .some(ref=>ref?.actorId===actorId));
  }
  function recoveryGateMatches(binding,gateId,boundary){
    return binding.semantic==='relative'&&binding.nativeGate?.gateId===gateId&&
      binding.epoch===boundary.effectiveTime&&sameNativeWorldBoundary(binding.nativeGate.worldBoundary,boundary);
  }
  function retainAcquiredCropClock(packet,reference){
    for(const binding of packet.admittedClockBindings){
      const registered=clockBindings.get(`${binding.id}:${binding.byteOffset}`);
      if(registered&&sameNativeAnimalCropReference(registered.nativeAnimalCrop,reference)&&
         sameNativeAnimalCropReference(binding.nativeAnimalCrop,reference)&&binding.motionRecord?.isCurrent())
        registered.acquiredCropLease=binding.motionRecord;
    }
  }
  let nativeWorldBoundary=null,worldBoundaryRequired=false;
  // Game never reuses a removed structure ID within this authority epoch.
  const removedGateClocks=new Set();
  const gateClockId=binding=>binding.nativeGate?.gateId??(isNativeStoppedGate(binding.nativeStopped)?binding.nativeStopped.gateId:null);
  const gateClockRemoved=binding=>removedGateClocks.has(gateClockId(binding));
  const frameBoundary=packet=>packet.admittedWorldBoundary??packet.metadata?.nativeWorldBoundary??null;
  const frameWorldCurrent=packet=>!worldBoundaryRequired||sameNativeWorldBoundary(frameBoundary(packet),nativeWorldBoundary);
  // The acquired receipt anchors a retained Repair curve of finite duration.
  // Its ceiling is admitted with the actual bindings, including replacements;
  // direct causal time, pauses and native body revocations still bound drawing.
  const baseFrameClock=packet=>packet?.admittedBarrierAdditionBinding?{...packet.metadata.clock,safeUntil:Math.max(packet.metadata.clock.safeUntil,packet.admittedBarrierAdditionBinding.reference.worldBoundary.effectiveTime)}:packet?.admittedClockBindings?.some(b=>b.semantic==='idle-offset'&&b.motionRecord.isCurrent())?{...packet.metadata.clock,safeUntil:Number.MAX_SAFE_INTEGER}:packet?.admittedMotionBinding?{...packet.metadata.clock,safeUntil:packet.admittedClockCoverageEnd??Math.max(packet.metadata.clock.safeUntil,(packet.admittedMotionBinding.reference.endTime??packet.metadata.clock.safeUntil))}:packet?.metadata?.clock;
  const frameClock=packet=>{
    const clock=baseFrameClock(packet),end=Math.max(packet?.admittedBarrierClockCoverageEnd??0,packet?.admittedRestoredRepairCoverageEnd??0);
    if(!clock)return clock;
    if(packet.replacementClockCeiling!==undefined)return {...clock,safeUntil:packet.replacementClockCeiling};
    return end?{...clock,safeUntil:Math.max(clock.safeUntil,end)}:clock;
  };
  const drawCommandsCurrent=(op,boundary)=>op.method!=='submit'||op.args[0].every(buffer=>{
    if(buffer.texturePreparation)return validRemoteTexturePreparation(buffer,key=>resolutionResources?.get(key)||resources.get(key));
    return !worldBoundaryRequired||!buffer.__remoteCommands.some(command=>command.method==='beginRenderPass')||sameNativeWorldBoundary(buffer.nativeWorldBoundary??null,boundary);
  });
  function publishWorldBoundary(){port.postMessage({type:'native-world-boundary',worldBoundary:nativeWorldBoundary});}
  function invalidatePendingNativeWorld(reason){
    publishNativeMutationOpportunity(false,'prepared-frame-unavailable');
    admittingFrame?.cancel();
    if(!pending)return;const stale=pending;pending=null;
    if(stale.preparedWorldBoundary&&frameWorldCurrent(stale)){
      stale.admittedClockBindings=admitClockBindings(stale);
      if(stale.admittedMotionBinding){let end=Math.max(stale.metadata.clock.safeUntil,(stale.admittedMotionBinding.reference.endTime??stale.metadata.clock.safeUntil));for(const binding of stale.admittedClockBindings){if(binding.nativeResume||binding.nativeStart||binding.nativeConsequence||binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll||binding.nativeAction||binding.nativeSettlement||binding.nativeInitialIdleBody||binding.nativeIdleCycle)end=Math.max(end,binding.semantic==='idle-offset'?Number.MAX_SAFE_INTEGER:0,binding.motionRecord.executionEnd??0,binding.resourceEnd===undefined?0:binding.motionRecord.executionEpoch+(binding.resourceEnd-binding.epoch));else if((binding.nativeRoute||binding.nativeGate||binding.nativeSuspended)&&binding.resourceEnd!==undefined)end=Math.max(end,binding.executionEpoch===undefined?binding.resourceEnd:binding.executionEpoch+(binding.resourceEnd-binding.epoch));}stale.admittedClockCoverageEnd=end;}
      stale.nativeMutationEpoch=nativeMutationEpoch;pending=stale;return;
    }
    if(stale.initializedPreparation)port.postMessage({type:'frame-obsolete',sequence:stale.sequence,reason,resourcePreparationsRetained:true});
    else rejectPreparedFrame(stale,reason,true);
    releaseSnapshot(stale.resourceSnapshot);
  }
  const cancelledWorldFrames=new Set();
  function cancelPreparedWorldFrame(sequence){
    if(!Number.isSafeInteger(sequence)||sequence<1)throw Error('Invalid prepared world frame cancellation');
    if(nativeMutationHold?.preparedFrameSequence===sequence)return; // Retained by the current receipt until release.
    if(sequence>lastReceivedFrameSequence){if(cancelledWorldFrames.size>=64)throw Error('Too many prepared frame cancellations');cancelledWorldFrames.add(sequence);}
    if(admittingFrame?.prepared&&admittingFrame.packet.sequence===sequence)admittingFrame.cancel();
    if(nativeMutationOpportunity?.preparedFrameSequence===sequence)publishNativeMutationOpportunity(false,'prepared-frame-unavailable');
    if(!pending?.preparedWorldBoundary||pending.sequence!==sequence||frameWorldCurrent(pending))return;
    const packet=pending;pending=null;releaseSnapshot(packet.resourceSnapshot);
    port.postMessage({type:'frame-obsolete',sequence,reason:'Prepared world frame cancelled',resourcePreparationsRetained:true});
  }
  let nativeConsumerRetirement=null;
  let nativeConsumerToken=null,nativeRetirementNotified=false,deviceIsLost=false,nativeDrainPromise=null;
  let uninstalledNativeBaseline=null;
  let retiredIdleCyclePhases=[];
  function disposeNativeRouteControl(){
    if(routeControl&&!routeControl.status().closed)retiredIdleCyclePhases=routeControl.idleCycleRecoveryPhases();
    routeControl?.dispose();
  }
  // Terminal callers freeze every submission before capturing this queue.
  // Failure, requested retirement and disposal share its actual completion.
  function drainNativeSubmissions(){return nativeDrainPromise??=Promise.resolve().then(()=>device.queue.onSubmittedWorkDone());}
  function notifyNativeRetired(){
    if(nativeRetirementNotified)return;nativeRetirementNotified=true;
    const control=routeControl?.status()??uninstalledNativeBaseline;
    try{if(control)intentControl.port.postMessage({type:'intent-control-retired',protocolVersion:2,
      session:intentControl.session,authorityEpoch:control.authorityEpoch,
      sequence:control.sequence,consumerToken:nativeConsumerToken,drained:true,
      ...(retiredIdleCyclePhases.length?{idleCyclePhases:retiredIdleCyclePhases}:{})});}catch{}
    intentControl?.port.close?.();
  }
  const mutationSubmissionWaiters=new Set();
  function settleMutationSubmissions(error=null){
    for(const waiter of mutationSubmissionWaiters){mutationSubmissionWaiters.delete(waiter);error?waiter.reject(error):waiter.resolve();}
  }
  function waitMutationSubmission(){
    return nativeMutationHold?new Promise((resolve,reject)=>mutationSubmissionWaiters.add({resolve,reject})):Promise.resolve();
  }
  const nativeControlWaiters=new Set();
  const nativeControlTimeoutMs=intentControl?.timeoutMs??10000;
  if(!Number.isFinite(nativeControlTimeoutMs)||nativeControlTimeoutMs<=0)throw TypeError('Invalid native intent control timeout');
  const resources = new Map([['@device', { id: '@device', value: device, pins: 0, dependencies: new Set() }]]);
  const retired = new Set(), clockBindings = new Map(), cameraBindings = new Map();
  const clockBindingKeys = new Map(), cameraBindingKeys = new Map();
  const reverseDependencies = new Map(), obsoleteVersions = new Set();
  const pendingResources = new Map();
  const pendingRetirement = new Set(), nativeRetirement = new Set();
  let retirementScheduled = false;
  let resolutionResources = null;
  let admittingFrame=null;
  let stagedOperations = [],retainedPreparationSnapshot=null,preparationRecoveryRequired=false,lastReceivedFrameSequence=0,retainedPreparationOperationCount=0;
  let disposalPromise=null;
  let active = null, pending = null, stopped = false, failed = false, deviceDestroyRequested = false, frameHandle = null, chain = Promise.resolve();
  let currentTexture = null, currentViews = new Map(), deviceConfigured = false, canvasConfiguration = null;
  let previousFrameAt = null, sampleCursor = 0;
  let previousOpportunityAt = null, opportunityCursor = 0;
  const presentationOpportunities = new Array(512);
  let nativeRouteFrame = null;
  const guardianPointerFrames=[];
  let guardianPointerOriginal=null;
  let hidden = !!initiallyHidden, hiddenStartedAt = initiallyHidden ? absoluteNow() : null;
  let resourceSliceStarted = absoluteNow(), queuedMessages = 0;
  let lastTransportSequence=0;
  function acknowledgeDispatch(message){if(message.transportSequence!==undefined&&!stopped)port.postMessage({type:'resource-dispatched',transportSequence:message.transportSequence});}
  const samples = new Array(4096), errors = [];
  const frameTimings = [], fenceTimings = [];
  function recordTiming(ring, value, limit = 256) { ring.push(value); if (ring.length > limit) ring.shift(); return value; }
  const frameTime = createRemoteFrameTimeGuard();
  let observedTime=null;
  const metrics = { nativeFrames: 0, replayFrames: 0, packets: 0, computePackets: 0, commands: 0, queueWrites: 0, gpuErrors: 0, cameraUpdatesRejected: 0, uniformForks: 0, uniformForkBytes: 0, bindingForks: 0, resourceRetirements: 0, dependencyVisits: 0, retirementChecks: 0, producerReleases: 0, hiddenMs: 0, visibilityTransitions: 0, resourceTaskYields: 0, resourceJobMaxMs: 0, resourceJobMaxType: null, resourceJobMaxStage: null, resourceJobMaxAt: null,firstUseSubmissions:0,firstUsePasses:0,firstUseDraws:0,firstUsePipelines:0,firstUseTargets:0 };
  function resourceJob(type,stage,run){
    const started=absoluteNow();
    try{return run();}finally{const elapsed=absoluteNow()-started;if(elapsed>metrics.resourceJobMaxMs){metrics.resourceJobMaxMs=elapsed;metrics.resourceJobMaxType=type;metrics.resourceJobMaxStage=stage;metrics.resourceJobMaxAt=started;}}
  }
  function resourceBudget(signal=null){
    if(absoluteNow()-resourceSliceStarted<resourceSliceMs)return null;
    metrics.resourceTaskYields++;
    return Promise.resolve(yieldResourceTask()).then(()=>{if(!signal?.aborted)resourceSliceStarted=absoluteNow();});
  }
  // All frame admission stays in the resource FIFO, but pure inspection can
  // resume across tasks. No native generation, permission or upload is exposed
  // by these steps. Close the continuation explicitly on abort or failure.
  async function inspectPreparation(steps,current,interrupted,signal,cancelled){
    try{
      let count=0;
      for(;;){
        if(count%64===0&&!current())throw interrupted;
        const step=steps.next();if(step.done)return step.value;
        if(++count%64!==0)continue;
        const yielding=resourceBudget(signal);if(yielding)await Promise.race([yielding,cancelled]);
      }
    }finally{steps.return();}
  }
  function settleNativeControl(error=null){
    const current=routeControl?.status();
    for(const waiter of nativeControlWaiters){
      if(!error&&(!current||current.sequence<waiter.sequence))continue;
      nativeControlWaiters.delete(waiter);clearTimeout(waiter.timer);waiter.signal?.removeEventListener('abort',waiter.abort);
      error?waiter.reject(error):waiter.resolve();
    }
  }
  function waitNativeControl(sequence,signal){
    if(signal?.aborted)return Promise.resolve();
    if(!intentControl)return Promise.reject(Error('Native route control unavailable'));
    if(!Number.isSafeInteger(sequence)||sequence<0)return Promise.reject(Error('Invalid native route assignment sequence'));
    const current=routeControl?.status();
    if(stopped||failed||current?.closed)return Promise.reject(Error('Native route control is closed'));
    if(current&&current.sequence>=sequence)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const waiter={sequence,resolve,reject,timer:null,signal,abort:null};
      waiter.abort=()=>{if(!nativeControlWaiters.delete(waiter))return;clearTimeout(waiter.timer);resolve();};
      waiter.timer=setTimeout(()=>{
        if(!nativeControlWaiters.delete(waiter))return;signal?.removeEventListener('abort',waiter.abort);
        const error=Error('Native intent control sequence did not arrive');
        error.code='native-route-control-timeout';reject(error);
      },nativeControlTimeoutMs);
      nativeControlWaiters.add(waiter);signal?.addEventListener('abort',waiter.abort,{once:true});if(signal?.aborted)waiter.abort();
    });
  }
  function reply(message, result, error) {
    if (message.requestId) port.postMessage({ type: 'reply', requestId: message.requestId, result, error: error?.message });
  }
  // Start native work in FIFO order, but do not serialize unrelated work behind
  // completion notifications. Pin the exact resource generation until settled.
  function observeNative(message, promise, convert = value => value, entry = null) {
    if (entry) entry.pins++;
    Promise.resolve(promise).then(value => {
      if (!stopped) reply(message, convert(value));
    }).catch(error => { if (!stopped) reply(message, null, error); }).finally(() => {
      if (entry) { entry.pins--; tryRetire(entry); }
    });
  }
  function cancelMapping(entry, reason) {
    const job = entry.mapJob;
    if (!job) return;
    entry.mapJob = null;
    entry.value.unmap();
    job.finish(null, Error(reason));
  }
  function fail(error) {
    if (failed || stopped) return;
    failed = true;
    nativeMutationOpportunity=null;
    admittingFrame?.cancel();
    discardRetainedPreparations();
    settleMutationSubmissions(error);
    disposeNativeRouteControl();settleNativeControl(error);
    errors.push(error?.stack || String(error));
    // A validation failure stops drawing, not completion of accepted GPU work.
    // Keep its resources until explicit disposal and certify only the real
    // queue completion (or the existing explicit device-loss proof).
    if((routeControl||uninstalledNativeBaseline)&&nativeConsumerToken)
      drainNativeSubmissions().then(notifyNativeRetired,error=>{if(deviceIsLost)notifyNativeRetired();else errors.push(error?.stack||String(error));});
    port.postMessage({ type: 'error', error: error?.stack || String(error) });
  }
  function references(value, result = new Set()) {
    if (!value || typeof value !== 'object' || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return result;
    if (value[REF]) { result.add(value[REF]); return result; }
    for (const child of Object.values(value)) references(child, result);
    return result;
  }
  function resolve(value) {
    if (!value || typeof value !== 'object' || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
    if (value[REF]) {
      const key = value[REF];
      if (key === CURRENT) return currentTexture ||= context.getCurrentTexture();
      const entry = resolutionResources?.get(key) || resources.get(key);
      if (!entry) throw Error(`Unknown remote GPU resource ${key}`);
      if (entry.pending) throw Error(`Remote GPU resource is not ready ${key}`);
      if (entry.currentView) {
        if (!currentViews.has(key)) currentViews.set(key, resolve({ [REF]: CURRENT }).createView(entry.descriptor));
        return currentViews.get(key);
      }
      return entry.value;
    }
    if (Array.isArray(value)) return value.map(resolve);
    // External images are native cloneable objects, not descriptors.
    if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, resolve(child)]));
  }
  function retainClosure(initial, snapshot = resources) {
    const retained = new Set();
    const visit = (key, entry = snapshot.get(key)) => {
      metrics.dependencyVisits++;
      if (retained.has(key)) return;
      retained.add(key);
      if (entry?.dependencyEntries) for (const [dependency, resolved] of entry.dependencyEntries) visit(dependency, resolved);
      else for (const dependency of entry?.dependencies || []) visit(dependency);
    };
    for (const key of initial || []) visit(key);
    return retained;
  }
  function setResource(key, entry) {
    const previous = resources.get(key);
    entry.id = key; entry.pins = 0; entry.dependents = 0;
    entry.retirementRequested = false; entry.retired = false; entry.producerReleased = false; entry.internalRetirement = false; entry.nativeDestroyed = false;
    entry.dependencyEntries = new Map();
    for (const dependency of entry.dependencies) {
      const resolved = resources.get(dependency);
      if (resolved) { entry.dependencyEntries.set(dependency, resolved); resolved.dependents = (resolved.dependents || 0) + 1; }
    }
    resources.set(key, entry);
    for (const dependency of entry.dependencies) {
      if (!reverseDependencies.has(dependency)) reverseDependencies.set(dependency, new Set());
      reverseDependencies.get(dependency).add(key);
    }
    if (previous && previous !== entry) { previous.producerReleased = true; previous.internalRetirement = true; obsoleteVersions.add(previous); tryRetire(previous); }
  }
  function waitForResources(keys) {
    const waits = [];
    for (const key of keys) {
      if (pendingResources.has(key)) waits.push(pendingResources.get(key).promise);
      else if (key !== CURRENT && !resources.has(key)) throw Error(`Unknown remote GPU resource ${key}`);
    }
    return waits.length ? Promise.all(waits) : null;
  }
  function createResourceJob(message, dependencies, build, extra = {}) {
    if (resources.has(message.id)) throw Error(`Duplicate remote resource ${message.id}`);
    const waiting = waitForResources(dependencies);
    const entry = { value: null, pending: true, dependencies, descriptor: message.descriptor, kind: message.method || message.type, ...extra };
    setResource(message.id, entry);
    let resolveReady, rejectReady;
    const promise = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    promise.catch(() => {});
    pendingResources.set(message.id, { promise, reject: rejectReady });
    const failedJob = error => {
      entry.pending = false; pendingResources.delete(message.id); rejectReady(error);
      if (stopped) return;
      reply(message, null, error);
      if (!deviceDestroyRequested) fail(error);
    };
    const finished = value => {
      if (stopped) { rejectReady(Error('Remote GPU disposed during preparation')); return; }
      entry.value = value; entry.pending = false; pendingResources.delete(message.id);
      resolveReady(entry); reply(message); tryRetire(entry);
    };
    const start = () => {
      if (stopped || failed) { failedJob(Error('Remote GPU preparation canceled')); return; }
      // Resolve the native dependency generation held by this job, not whatever
      // happens to be in the global alias table when asynchronous work finishes.
      const previous = resolutionResources; resolutionResources = entry.dependencyEntries;
      try {
        // Measure the actual factory, including builds resumed after dependency
        // promises. Dispatch time alone ends at the first await, not at this call.
        const result = resourceJob(entry.kind,'build',build);
        if (result?.then) result.then(finished, failedJob);
        else finished(result);
      } catch (error) { failedJob(error); }
      finally { resolutionResources = previous; }
    };
    if (waiting) waiting.then(async () => {
      const yielding=resourceBudget();if(yielding)await yielding;
      start();
    }).catch(failedJob);
    else start();
  }
  function snapshotResources(initial,{allowPending=false,source=null}={}) {
    const result = new Map();
    const visit = (key, entry = resources.get(key)) => {
      metrics.dependencyVisits++;
      if (key === CURRENT) return;
      if (!entry || entry.pending&&!allowPending || entry.retired || entry.nativeDestroyed) throw Error(`Unknown, pending or retired remote GPU resource ${key}`);
      if (result.has(key)) {
        if (result.get(key) !== entry) throw Error(`Mixed native generations for remote resource ${key}`);
        return;
      }
      result.set(key, entry);
      for (const [dependency, resolved] of entry.dependencyEntries || []) visit(dependency, resolved);
    };
    for (const key of initial) visit(key,source?.get(key)||resources.get(key));
    return result;
  }
  function pinSnapshot(snapshot, frameOwned = false) {
    for (const entry of snapshot.values()) {
      entry.pins = (entry.pins || 0) + 1;
      if (frameOwned && entry.kind === 'createTexture') entry.frameOwned = true;
      if (entry.currentView) entry.retirementRequested = true;
    }
  }
  function releaseSnapshot(snapshot) {
    for (const entry of snapshot?.values() || []) {
      entry.pins--;
      if (entry.pins < 0) throw Error('Unbalanced GPU generation retention');
      tryRetire(entry);
    }
  }
  function scheduleNativeRetirement(value) {
    if (!value?.destroy) return;
    nativeRetirement.add(value);
    if (retirementScheduled) return;
    retirementScheduled = true;
    queueMicrotask(() => {
      retirementScheduled = false;
      const batch = Array.from(nativeRetirement); nativeRetirement.clear();
      device.queue.onSubmittedWorkDone().then(() => { for (const item of batch) item.destroy(); }).catch(fail);
    });
  }
  function tryRetire(entry) {
    metrics.retirementChecks++;
    if (!entry || entry.pending || entry.retired || entry.id === '@device' || entry.pins > 0) return;
    const current = resources.get(entry.id) === entry;
    if (current && !entry.retirementRequested && !entry.producerReleased) return;
    if (stagedOperations.length) { pendingRetirement.add(entry); return; }
    // Explicit GPUBuffer.destroy has different semantics from JS collection:
    // it invalidates native storage even if an unused bind group still refers
    // to it. Collection only releases ownership and never calls destroy.
    if (entry.retirementRequested && !entry.nativeDestroyed) {
      entry.nativeDestroyed = true; scheduleNativeRetirement(entry.value);
    }
    if (entry.dependents > 0) return;
    entry.retired = true; obsoleteVersions.delete(entry); pendingRetirement.delete(entry);
    if (current) {
      resources.delete(entry.id); retired.delete(entry.id);
      for (const dependency of entry.dependencies) reverseDependencies.get(dependency)?.delete(entry.id);
      for (const key of clockBindingKeys.get(entry.id) || []) clockBindings.delete(key);
      for (const key of cameraBindingKeys.get(entry.id) || []) cameraBindings.delete(key);
      clockBindingKeys.delete(entry.id); cameraBindingKeys.delete(entry.id);
    }
    metrics.resourceRetirements++;
    if (entry.internalRetirement && !entry.nativeDestroyed) {
      entry.nativeDestroyed = true; scheduleNativeRetirement(entry.value);
    }
    for (const dependency of entry.dependencyEntries?.values() || []) {
      dependency.dependents--;
      if (dependency.dependents < 0) throw Error('Unbalanced native GPU resource dependency');
      tryRetire(dependency);
    }
    entry.dependencyEntries?.clear();
  }
  function unchangedPublishedUniformWrite(op) {
    if (op.method !== 'writeBuffer') return false;
    const key = op.args[0][REF], entry = resources.get(key);
    if (!entry?.uniformShadow || !(entry.descriptor.usage & 8)) return false;
    const packets = [active, pending].filter(packet => packet?.resourceSnapshot?.get(key) === entry);
    if (!packets.length || packets.some(packet => packet.gpuWrittenBuffers.has(key))) return false;
    const offset = op.args[1], data = op.args[2], bytes = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
    // Equality must not bypass native bounds/alignment validation.
    if (!Number.isSafeInteger(offset) || offset < 0 || offset % 4 || bytes.length % 4 || offset + bytes.length > entry.uniformShadow.length) return false;
    // Presentation clocks/cameras patch native bytes without changing the
    // producer shadow. Those ranges are not certified equal by this shadow.
    const overlaps = (start, size) => offset < start + size && start < offset + bytes.length;
    if (packets.some(packet => packet.clockBindings?.some(binding => binding.id === key && overlaps(binding.byteOffset, 4)) || packet.cameraBindings?.some(binding => binding.id === key))) return false;
    let shadow = entry.uniformShadow;
    // Pending CPU writes already belong to the producer's logical state. Never
    // compare against only the older frame currently displayed by the consumer.
    if (pending?.resourceSnapshot?.get(key) === entry) for (const write of pending.operations) {
      if (write.method !== 'writeBuffer' || write.args[0][REF] !== key) continue;
      if (shadow === entry.uniformShadow) shadow = shadow.slice();
      shadow.set(new Uint8Array(write.args[2].buffer || write.args[2], write.args[2].byteOffset || 0, write.args[2].byteLength), write.args[1]);
    }
    return bytes.every((value, index) => value === shadow[offset + index]);
  }
  function forkPublishedBuffer(key) {
    const entry = resources.get(key);
    if (!entry || entry.kind !== 'createBuffer') return false;
    if (active?.resourceSnapshot?.get(key) !== entry && pending?.resourceSnapshot?.get(key) !== entry) return true;
    if (!entry.uniformShadow) return forkPublishedReadOnlyBuffer(key, entry);
    const descriptor = { ...entry.descriptor, mappedAtCreation: false, usage: entry.descriptor.usage | 8 };
    const shadow = entry.uniformShadow.slice();
    // The producer has already issued a pending frame's writes, even though the
    // consumer has not shown that frame yet. A subsequent partial write starts
    // from that logical state, never from an older displayed generation.
    if (pending?.resourceSnapshot?.get(key) === entry) for (const op of pending.operations) {
      if (op.method === 'writeBuffer' && op.args[0][REF] === key) shadow.set(new Uint8Array(op.args[2].buffer || op.args[2], op.args[2].byteOffset || 0, op.args[2].byteLength), op.args[1]);
    }
    const value = device.createBuffer(descriptor);
    device.queue.writeBuffer(value, 0, shadow);
    // The Host alone assigns the source shared by these physical generations.
    entry.uniformSource??=Symbol();
    setResource(key, { ...entry, value, descriptor, uniformShadow: shadow });
    metrics.uniformForks++; metrics.uniformForkBytes += descriptor.size; metrics.uniformForkLastAt = absoluteNow();
    // Bind groups are immutable native objects. Recreate just the groups that
    // reference the fork; old packets keep their original native groups.
    rebuildDependentBindings(key);
    return true;
  }
  function copyablePublishedTexture(key){
    const entry=resources.get(key);if(!entry||entry.kind!=='createTexture')return false;
    if(active?.resourceSnapshot.get(key)!==entry&&pending?.resourceSnapshot.get(key)!==entry)return true;
    const d=entry.descriptor;
    // Compressed copies require physical block extents at every mip. Keep
    // them on the existing publication path until that path is covered.
    if ((d.usage & 8) !== 0 || /^(bc|etc2|eac|astc)/.test(d.format)) return false;
    for (const packet of [active, pending]) if (packet?.resourceSnapshot.get(key) === entry) {
      // Never copy an output whose contents are still owned by a replay or
      // unexecuted pass. Pending CPU writes have an exact overlay below.
      if (packet.gpuWrittenTextures.has(key)) return false;
      if (packet === pending && packet.operations.some(op => op.method !== 'writeTexture' && op.method !== 'submit' && writtenResources(op).has(key))) return false;
    }
    return (d.usage&3)===3&&(d.sampleCount??1)===1&&(d.dimension??'2d')==='2d'&&typeof d.format==='string'&&!/depth|stencil/.test(d.format);
  }
  function forkPublishedTexture(key){
    if(!copyablePublishedTexture(key))return false;
    const entry=resources.get(key);if(active?.resourceSnapshot.get(key)!==entry&&pending?.resourceSnapshot.get(key)!==entry)return true;
    const d=entry.descriptor,size=Array.isArray(d.size)||ArrayBuffer.isView(d.size)?Array.from(d.size):[d.size.width,d.size.height??1,d.size.depthOrArrayLayers??1],value=device.createTexture(d),encoder=device.createCommandEncoder();
    for(let mipLevel=0;mipLevel<(d.mipLevelCount??1);mipLevel++)encoder.copyTextureToTexture({texture:entry.value,mipLevel},{texture:value,mipLevel},[Math.max(1,Math.floor(size[0]/2**mipLevel)),Math.max(1,Math.floor((size[1]??1)/2**mipLevel)),size[2]??1]);
    device.queue.submit([encoder.finish()]);
    // Copy the logical producer prefix, including an unpresented packet's CPU
    // updates. Its pinned generation and immutable bindings remain unchanged.
    if (pending?.resourceSnapshot.get(key) === entry) for (const op of pending.operations) {
      if (op.method !== 'writeTexture' || op.args[0].texture[REF] !== key) continue;
      const [destination, data, layout, size] = op.args;
      device.queue.writeTexture({ ...resolve(destination), texture: value }, data, layout, size);
    }
    setResource(key,{...entry,value});rebuildDependentBindings(key);
    metrics.textureForks=(metrics.textureForks||0)+1;metrics.textureForkMipLevels=(metrics.textureForkMipLevels||0)+(d.mipLevelCount??1);metrics.textureForkLastResource={reference:key,label:d.label??'',size:d.size,format:d.format,usage:d.usage};return true;
  }
  function forkPublishedReadOnlyBuffer(key, entry) {
    // COPY_SRC must have been reserved at allocation; mapping buffers and
    // writable shader bindings require an explicit ownership protocol instead.
    if (!(entry.descriptor.usage & 4) || (entry.descriptor.usage & 3) || entry.descriptor.size % 4) return false;
    for (const packet of [active, pending]) if (packet?.resourceSnapshot?.get(key) === entry) {
      if (packet.unsafeForkBuffers.has(key)) return false;
      // Pending copies/compute have not executed yet. Copying current bytes
      // would silently lose their output. Only pending CPU writes can be overlaid.
      if (packet === pending && packet.gpuWrittenBuffers.has(key)) return false;
    }
    const descriptor = { ...entry.descriptor, mappedAtCreation: false, usage: entry.descriptor.usage | 8 };
    const value = device.createBuffer(descriptor), encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(entry.value, 0, value, 0, descriptor.size);
    device.queue.submit([encoder.finish()]);
    if (pending?.resourceSnapshot?.get(key) === entry) for (const op of pending.operations) {
      if (op.method === 'writeBuffer' && op.args[0][REF] === key) device.queue.writeBuffer(value, op.args[1], op.args[2]);
    }
    setResource(key, { ...entry, value, descriptor });
    metrics.bufferForks = (metrics.bufferForks || 0) + 1;
    metrics.bufferForkBytes = (metrics.bufferForkBytes || 0) + descriptor.size;
    metrics.bufferForkLastAt = absoluteNow();
    metrics.bufferForkLastResource = {reference:key,label:descriptor.label??'',size:descriptor.size,usage:descriptor.usage};
    rebuildDependentBindings(key);
    return true;
  }
  function markTextureDestination(packet, target) {
    const entry = packet.resourceSnapshot.get(target?.[REF]);
    if (entry?.kind === 'createTexture') packet.gpuWrittenTextures.add(entry.id);
    else if (entry?.kind === 'view') for (const [key, texture] of entry.dependencyEntries) {
      if (texture.kind === 'createTexture') packet.gpuWrittenTextures.add(key);
    }
  }
  function classifyResourceOwnership(packet) {
    packet.unsafeForkBuffers = new Set();
    packet.gpuWrittenBuffers = new Set();
    packet.gpuWrittenTextures = new Set();
    // Explicit layouts are authoritative. Pipeline-inferred layouts have no
    // inspectable access declaration, so never infer read-only from usage bits.
    for (const group of packet.resourceSnapshot.values()) if (group.kind === 'createBindGroup') {
      const layout = group.dependencyEntries.get(group.descriptor.layout?.[REF]);
      for (const binding of group.descriptor.entries || []) {
        const key = binding.resource?.buffer?.[REF]; if (!key) continue;
        const buffer = packet.resourceSnapshot.get(key);
        if (!(buffer?.descriptor?.usage & 128)) continue;
        const declaration = layout?.descriptor?.entries?.find(item => item.binding === binding.binding)?.buffer;
        if (!declaration || !['uniform', 'read-only-storage'].includes(declaration.type || 'uniform')) packet.unsafeForkBuffers.add(key);
      }
    }
    for (const op of packet.operations) if (op.method === 'submit') for (const buffer of op.args[0]) for (const command of buffer.__remoteCommands) {
      const destination = command.method === 'copyBufferToBuffer' ? command.args[2]
        : command.method === 'resolveQuerySet' ? command.args[3]
        : command.method === 'clearBuffer' ? command.args[0]
        : command.method === 'copyTextureToBuffer' ? command.args[1]?.buffer : null;
      if (destination?.[REF]) packet.gpuWrittenBuffers.add(destination[REF]);
      // Fold texture destinations into the existing command traversal. Only
      // attachment views and copy destinations can write non-storage textures;
      // storage usage is excluded before COW, without visiting compute groups.
      if (command.method === 'beginRenderPass') {
        const pass = command.args[0];
        for (const attachment of pass.colorAttachments ?? []) if (attachment) {
          markTextureDestination(packet, attachment.view);
          markTextureDestination(packet, attachment.resolveTarget);
        }
        markTextureDestination(packet, pass.depthStencilAttachment?.view);
      } else if (command.method === 'copyTextureToTexture' || command.method === 'copyBufferToTexture') {
        markTextureDestination(packet, command.args[1]?.texture);
      }
    }
  }
  function rebuildDependentBindings(key) {
    for (const dependent of reverseDependencies.get(key) || []) {
      const entry = resources.get(dependent);
      if (entry?.pending) {
        const previous = entry.dependencyEntries.get(key), current = resources.get(key);
        if (previous !== current) {
          entry.dependencyEntries.set(key, current); current.dependents++;
          if (previous) { previous.dependents--; tryRetire(previous); }
        }
        continue;
      }
      let value;
      if(entry?.kind==='view'){const texture=resources.get(entry.dependencies.values().next().value);value=texture.value.createView(resolve(entry.descriptor));}
      else if (entry?.kind === 'createBindGroup') value = device.createBindGroup(resolve(entry.descriptor));
      else if (entry?.kind === 'bundle') {
        const encoder = device.createRenderBundleEncoder(resolve(entry.descriptor));
        runPass(encoder, entry.commands, false); value = encoder.finish();
      } else continue;
      setResource(dependent, { ...entry, value });
      metrics.bindingForks++; metrics.bindingForkLastAt = absoluteNow();
      rebuildDependentBindings(dependent);
    }
  }
  function runPass(target, commands, replay) {
    for (const command of commands) {
      if (!PASS.has(command.method)) throw Error(`Unsupported remote pass command ${command.method}`);
      if (replay && ['beginOcclusionQuery','endOcclusionQuery'].includes(command.method)) continue;
      target[command.method](...resolve(command.args)); metrics.commands++;
    }
  }
  function encodeCommandBuffer(buffer, replay = false) {
    if(buffer.texturePreparation){if(!validRemoteTexturePreparation(buffer,key=>resolutionResources?.get(key)||resources.get(key)))throw Error('Invalid remote texture preparation');if(replay)return null;}
    const encoder = device.createCommandEncoder(buffer.descriptor || {});
    let count = 0;
    for (const command of buffer.__remoteCommands || []) {
      if (command.method === 'beginRenderPass' || command.method === 'beginComputePass') {
        if (replay && command.method === 'beginComputePass') continue;
        const descriptor = resolve(command.args[0]);
        if (replay) { delete descriptor.timestampWrites; delete descriptor.occlusionQuerySet; }
        const pass = encoder[command.method](descriptor);
        runPass(pass, command.commands, replay); pass.end(); count++;
      } else {
        if (!COMMANDS.has(command.method)) throw Error(`Unsupported remote encoder command ${command.method}`);
        // Readbacks, query resolutions and resource copies are one-shot jobs.
        // Render-target copies are replayed as part of the rendering pass chain.
        if (replay && !['copyTextureToTexture','insertDebugMarker','pushDebugGroup','popDebugGroup'].includes(command.method)) continue;
        encoder[command.method](...resolve(command.args)); count++;
      }
    }
    return count ? encoder.finish() : null;
  }
  function nativeRetiringError(){const error=Error('Native GPU consumer is retiring');error.code='native-gpu-consumer-retiring';return error;}
  function applyQueue(op, replay = false, initialized = false, closeImage = true, overwritten = null) {
    if(nativeConsumerRetirement)throw nativeRetiringError();
    if (!QUEUE.has(op.method)) throw Error(`Unsupported remote queue method ${op.method}`);
    if (op.method === 'submit') {
        const buffers = op.args[0].filter(buffer=>!initialized||!buffer.texturePreparation).map(buffer => encodeCommandBuffer(buffer, replay)).filter(Boolean);
      if (buffers.length) device.queue.submit(buffers);
      return buffers.length > 0;
      } else if (!replay&&!initialized || (op.method === 'writeBuffer' && active?.replayWriteBuffers?.has(op.args[0][REF]))) {
      device.queue[op.method](...resolve(op.args)); metrics.queueWrites++;
      if (op.method === 'writeBuffer') {
        overwritten?.add(op.args[0][REF]);
        const entry = resolutionResources?.get(op.args[0][REF]) || resources.get(op.args[0][REF]);
        if (entry?.uniformShadow) entry.uniformShadow.set(new Uint8Array(op.args[2].buffer || op.args[2], op.args[2].byteOffset || 0, op.args[2].byteLength), op.args[1]);
      }
      if (op.method === 'writeTexture' || op.method === 'copyExternalImageToTexture') {
        const id = (op.method === 'writeTexture' ? op.args[0] : op.args[1]).texture[REF];
        (resolutionResources?.get(id) || resources.get(id)).pixelUploadSubmitted = true;
      }
      if (closeImage && op.method === 'copyExternalImageToTexture') op.args[0]?.source?.close?.();
    }
  }
  async function uploadExternalImage(op,{checkpoint=null,closeImage=true}={}){
    const snapshot=snapshotResources(references(op));pinSnapshot(snapshot);
    try{
      const texture=snapshot.get(op.args[1].texture[REF])?.value;
      for(const region of externalImageUploadRegions(op,texture)){
        if(stopped||failed)throw Error('Remote GPU upload cancelled');
        const previous=resolutionResources;resolutionResources=snapshot;
        try{resourceJob(op.method,'image-region',()=>applyQueue(region,false,false,false));}finally{resolutionResources=previous;}
        const yielding=checkpoint?checkpoint():resourceBudget();if(yielding)await yielding;
      }
    }finally{if(closeImage)op.args[0]?.source?.close?.();releaseSnapshot(snapshot);}
  }
  function retainedStoppedGateRecord(binding,proof){
    const key=`${binding.id}:${binding.byteOffset}`,current=()=>clockBindings.get(key)?.stoppedGateProjection===proof&&nativeGateReferenceCovered({gateId:proof.selector.gateId,worldBoundary:proof.worldBoundary},nativeWorldBoundary);
    return Object.freeze({isCurrent:current,isPrepared:current,worldBoundary:proof.worldBoundary,value(field){if(field!=='opening'||!current())throw Error('Native stopped motor lost its resident projection');return proof.opening;}});
  }
  function installStoppedValues() {
    const changed = new Set();
    for (const binding of active.clockBindings) {
      if (!binding.nativeStopped || binding.semantic !== 'stop-value') continue;
      const value = binding.motionRecord.value(binding.stopField);
      if (!Number.isFinite(value)) throw Error('Invalid native stopped value');
      if(isNativeStoppedGate(binding.nativeStopped)){
        const live=clockBindings.get(`${binding.id}:${binding.byteOffset}`),proof=live?.stoppedGateProjection??Object.freeze({selector:binding.nativeStopped,worldBoundary:binding.motionRecord.worldBoundary,opening:Math.fround(value)});
        if(!proof.worldBoundary||proof.opening!==Math.fround(value)||!sameNativeWorldBoundary(proof.worldBoundary,binding.motionRecord.worldBoundary)||value<0||value>1||!live||nativeStoppedClockKey(live)!==nativeStoppedClockKey(binding))throw Error('Native stopped motor lost its physical binding');
        live.stoppedGateProjection=proof;binding.stoppedGateProjection=proof;binding.motionRecord=retainedStoppedGateRecord(binding,proof);
      }
      binding.submittedStopValue = binding.stopField === 'age' ? floorFloat32(value) : Math.fround(value);
      const bytes = new Uint8Array(new Float32Array([binding.submittedStopValue]).buffer);
      const entry = active.resourceSnapshot.get(binding.id);
      if (!entry?.uniformShadow) throw Error('Native stopped value requires a retained uniform buffer');
      entry.uniformShadow.set(bytes, binding.byteOffset);
      active.preparedBaselines?.get(binding.id)?.set(bytes, binding.byteOffset);
      // Keep the existing per-pass replay owner coherent. A captured upload or
      // read-before-write baseline must never restore the prepared placeholder.
      for (const op of active.operations) {
        if (op.method !== 'writeBuffer' || op.args[0][REF] !== binding.id) continue;
        const data = op.args[2], target = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
        const start = Math.max(binding.byteOffset, op.args[1]), end = Math.min(binding.byteOffset + 4, op.args[1] + target.byteLength);
        if (start < end) target.set(bytes.subarray(start - binding.byteOffset, end - binding.byteOffset), start - op.args[1]);
      }
      changed.add(entry);
    }
    // Native acquisition changes these constants once. Later frames upload only
    // their live clocks/camera; no JS position stream or extra GPU resource.
    for (const entry of changed) device.queue.writeBuffer(entry.value, 0, entry.uniformShadow);
  }
  // Installed Farm/Stroll endpoint data remains drawable while the same body
  // waits for its next prepared owner. This is not permission to execute past the route end.
  function retainedCompletedEndpoint(binding,at){return !!(binding.nativeFarmArrival||binding.nativeStroll||binding.nativeStart)&&binding.motionRecord.isCurrent()&&at>=binding.motionRecord.executionEnd&&(binding.routeRecord?.safeUntil??Infinity)>=binding.motionRecord.executionEnd;}
  const nativePresentationBinding=binding=>!!(binding.nativeRestoredWallRepair||binding.nativeBarrierAddition||binding.nativeStopped||
    binding.nativeRoute||binding.nativeGate||binding.nativeSuspended||binding.nativeResume||binding.nativeStart||binding.nativeConsequence||
    binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll||binding.nativeAction||
    binding.nativeSettlement||binding.nativeInitialIdleBody||binding.nativeIdleCycle);
  const clockBindingCurrent=binding=>!gateClockRemoved(binding)&&(!binding.restoredRepairRecord||binding.restoredRepairRecord.isCurrent())&&
    (!binding.suspendedRecord||binding.suspendedRecord.isCurrent())&&(!binding.motionRecord||binding.motionRecord.isCurrent());
  function retainedHomeReplay(packet){
    // Keep the executed Home pose while its successor is prepared.
    // A revocation does not admit a fresh packet or extend other bindings.
    if(packet!==active||nativeRouteFrame?.sequence!==packet.sequence)return null;
    let home,cut;
    for(const binding of packet.admittedClockBindings){
      if(clockBindingCurrent(binding))continue;
      const flight=binding.nativeHome&&binding.motionRecord.flightCut();
      if(!flight||home&&!sameNativeHomeRouteReference(home,binding.nativeHome))return null;
      home=binding.nativeHome;cut=flight;
    }
    if(!home)return null;
    const gates=packet.admittedClockBindings.filter(binding=>binding.nativeGate&&cut.gateIds.includes(binding.nativeGate.gateId)&&
      sameNativeWorldBoundary(binding.nativeGate.worldBoundary,home.worldBoundary)&&Number.isFinite(binding.resourceEnd));
    if(cut.gateIds.length&&!gates.length)return null;
    if(!gates.length&&nativeRouteFrame.clockElapsed>cut.at)return null;
    const ceiling=gates.length?Math.max(...gates.map(binding=>(binding.executionEpoch??binding.epoch)+(binding.resourceEnd-binding.epoch))):cut.at;
    return {home,gates,ceiling,cut};
  }
  function acknowledgeRetainedHomeFlight(packet,replay,frame){
    if(packet.homeFlightReplayAcknowledged||!replay.gates.length||
       frame.clockElapsed<=replay.cut.at||!replay.cut.gateIds.every(id=>replay.gates.some(gate=>gate.nativeGate.gateId===id)))return;
    const body=frame.bindings.find(row=>sameNativeHomeRouteReference(row.nativeHome,replay.home));
    if(!body||body.relativeTime!==floorFloat32(replay.cut.at-body.executionEpoch)||
       !frame.bindings.some(row=>row.nativeGate&&replay.gates.some(gate=>row.nativeGate.gateId===gate.nativeGate.gateId&&
        sameNativeWorldBoundary(row.nativeGate.worldBoundary,gate.nativeGate.worldBoundary)&&
        (gate.executionEpoch??gate.epoch)+(row.elapsed-row.epoch)>replay.cut.at)))return;
    packet.homeFlightReplayAcknowledged=true;
    port.postMessage({type:'retained-home-flight-presented',sequence:frame.sequence,
      source:replay.cut.source,request:replay.cut.request});
  }
  function patchPresentation(elapsed, camera, nativeTimes, originDraws, homeReplay, observedElapsed, overwritten) {
    if (elapsed !== null) {
      for (const binding of active.clockBindings) {
        if (overwritten && !overwritten.has(binding.id)) continue;
        if (!active?.retained?.has(binding.id)) continue;
        // A scene can contain long-lived independent motors and a finite
        // resumed body. Each binding retains its own data and revocation cap.
        const independentGate=homeReplay?.gates.includes(binding);
        const heldHome=homeReplay&&binding.nativeHome&&sameNativeHomeRouteReference(homeReplay.home,binding.nativeHome);
        const heldEpoch=heldHome?binding.routeRecord.startTime:null;
        const executionEpoch=binding.barrierOrigin?.proof?.reference.worldBoundary.effectiveTime??binding.motionRecord?.executionEpoch??heldEpoch??binding.executionEpoch??binding.epoch;
        const packetClockOnly=homeReplay?!independentGate&&!heldHome:
          !nativePresentationBinding(binding)&&(active.admittedMotionBinding||active.admittedBarrierAdditionBinding||active.admittedBarrierClockCoverageEnd!=null||active.admittedRestoredRepairCoverageEnd!=null);
        const bindingTime=binding.observed?observedElapsed:packetClockOnly?Math.min(elapsed,active.metadata.clock.safeUntil):elapsed;
        const resumeCeiling=(binding.nativeResume||binding.nativeStart||binding.nativeConsequence||binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll)&&binding.resourceEnd!==undefined?executionEpoch+(binding.resourceEnd-binding.epoch):binding.motionRecord?.executionEnd??binding.nativeResume?.endTime??binding.nativeStart?.endTime??binding.nativeConsequence?.endTime??binding.nativeFarmArrival?.endTime??binding.nativeHome?.endTime??binding.nativeStroll?.endTime??Infinity;
        const idleRoute=binding.nativeFarmArrival??binding.nativeStroll,terminalRoute=idleRoute??binding.nativeStart,terminalIdle=retainedCompletedEndpoint(binding,bindingTime);
        // Prepared and ordinary aliases resolve to the same acquired route (or strike).
        // Hold its local origin until a frame actually submits it.
        const cropRecord=binding.nativeAnimalCrop?binding.motionRecord.routeRecord:null;
        // Civil flight, Task14 and Carry start new programs on an existing body.
        // Their first submitted movement sample uses the acquired origin.
        const flightHome=binding.semantic==='relative'&&binding.nativeHome?.sourceRequest?.homeFlightSourceSequence?binding.routeRecord:null;
        const taskRecord=binding.semantic==='relative'&&(binding.nativeStart||binding.nativeConsequence)?binding.routeRecord:null;
        const originRecord=cropRecord??flightHome??taskRecord;
        const originCeiling=originRecord&&!originRecord.recoveredCrop&&!originRecord.recoveringWorkerRoute&&
          (originRecord.lastDrawTime===null||originRecord.originDrawClock===elapsed)?executionEpoch:Infinity;
        // The replacement owns the last Home sample until Home19 retires it.
        const cropEndpoint=cropRecord?.recoveredCropEndpoint;
        const sampleTime=binding.nativeHome&&binding.routeRecord?.recoveredHomeEndpoint||cropEndpoint?resumeCeiling:bindingTime;
        const routeTime=terminalIdle?Math.min(sampleTime,executionEpoch+(nativeClockResourceEnd(binding.epoch,terminalRoute.endTime)-binding.epoch)):Math.min(sampleTime,binding.routeRecord?.safeUntil??binding.actionRecord?.safeUntil??binding.settlementRecord?.safeUntil??binding.initialIdleBodyRecord?.safeUntil??binding.idleCycleRecord?.safeUntil??Infinity,resumeCeiling,originCeiling);
        const resourceCeiling=binding.resourceEnd??binding.nativeResume?.endTime??binding.nativeStart?.endTime??binding.nativeConsequence?.endTime??binding.nativeFarmArrival?.endTime??binding.nativeHome?.endTime??binding.nativeStroll?.endTime??(active.admittedMotionBinding?active.metadata.clock.safeUntil:Infinity);
        const resourceTime=Math.min(resourceCeiling,(binding.nativeResume||binding.nativeStart||binding.nativeConsequence||binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll||binding.executionEpoch!==undefined)?binding.epoch+Math.max(0,routeTime-executionEpoch):routeTime);
        // Finite actions retain their declared duration. Do not add the age to
        // a large absolute epoch and subtract it again before its float upload.
        const cycleRoute=binding.nativeIdleCycle,cycleTerminal=!!cycleRoute&&binding.motionRecord.isCurrent()&&bindingTime>=executionEpoch+cycleRoute.duration&&binding.motionRecord.executionEnd>=executionEpoch+cycleRoute.duration&&(binding.idleCycleRecord?.safeUntil??Infinity)>=executionEpoch+cycleRoute.duration,cycleRelative=cycleRoute?(cycleTerminal?cycleRoute.duration:Math.min(cycleRoute.duration,Math.max(0,routeTime-executionEpoch))):null;
        const idleRelative=idleRoute?Math.max(0,Math.min((nativeClockResourceEnd(binding.epoch,idleRoute.endTime)-binding.epoch),routeTime-executionEpoch)):null;
        const cyclePhaseDelay=cycleRoute&&(cycleRoute.initialState.mode==='watch'||floorFloat32(cycleRelative)<binding.idleCycleWatchKnot)?binding.idleCycleRecord?.phaseDelay??0:0,cyclePhaseTime=cycleRoute&&!cycleTerminal?Math.min(bindingTime,executionEpoch+cycleRelative):bindingTime;
        const idleOffset=binding.semantic==='idle-offset'?cycleRoute?nativeIdleCyclePhaseOffset({elapsed:cyclePhaseTime,executionEpoch,relativeTime:floorFloat32(cycleRelative),duration:cycleRoute.duration,period:binding.period,phaseDelay:cyclePhaseDelay}):nativeFarmIdlePhaseOffset({elapsed:bindingTime,executionEpoch,relativeTime:floorFloat32(idleRelative),duration:floorFloat32(idleRoute.endTime-binding.epoch),period:binding.period}):null;
        const value=binding.nativeRestoredWallRepair?Math.min(WALL_REPAIR_DURATION,Math.max(0,bindingTime-binding.epoch)):binding.nativeBarrierAddition?Math.min(WALL_REPAIR_DURATION,Math.max(0,bindingTime-executionEpoch)):idleOffset??(binding.nativeStopped&&binding.semantic==='stop-value'?binding.submittedStopValue:binding.semantic==='idle-cycle-watch-knot'?binding.idleCycleWatchKnot:(binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll)&&binding.semantic==='relative'?Math.max(0,Math.min(resourceCeiling-binding.epoch,routeTime-executionEpoch)):binding.nativeInitialIdleBody&&binding.semantic==='relative'?Math.max(0,routeTime-executionEpoch):binding.nativeIdleCycle&&binding.semantic==='relative'?cycleRelative:binding.nativeSettlement&&binding.semantic==='relative'?Math.max(0,routeTime-executionEpoch):binding.nativeAction?(routeTime>=binding.motionRecord.executionEnd?nativeTaskActionRemainingDuration(binding.nativeAction.request):Math.min(nativeTaskActionRemainingDuration(binding.nativeAction.request),Math.max(0,routeTime-executionEpoch))):binding.semantic==='origin-modulo'?executionEpoch%binding.period:binding.semantic==='relative'?resourceTime-binding.epoch:resourceTime);
        if (!Number.isFinite(value)) throw Error('Invalid remote presentation clock value');
        const fixedStop=binding.nativeStopped&&binding.semantic==='stop-value';
        const submittedValue=fixedStop?binding.submittedStopValue:['origin-modulo','idle-offset'].includes(binding.semantic)?Math.fround(value):floorFloat32(value);
        if(!fixedStop)device.queue.writeBuffer(resolve({ [REF]: binding.id }), binding.byteOffset, new Float32Array([submittedValue]));
        if(binding.nativeRestoredWallRepair)nativeTimes.set(binding.restoredRepairRecord.declaration,{nativeRestoredWallRepair:binding.nativeRestoredWallRepair,declaration:binding.restoredRepairRecord.declaration,semantic:'relative',epoch:binding.epoch,relativeTime:submittedValue,elapsed:binding.epoch+submittedValue});
        if(binding.nativeBarrierAddition)nativeTimes.set(binding.barrierOrigin,{nativeBarrierAddition:binding.nativeBarrierAddition,nativeBarrierAdditionBinding:binding.barrierOrigin.proof,semantic:'relative',epoch:binding.epoch,executionEpoch,relativeTime:submittedValue,elapsed:executionEpoch+submittedValue});
        if(isNativeStoppedGate(binding.nativeStopped)){
          nativeTimes.set(binding.nativeClockKey,{nativeStopped:binding.nativeStopped,semantic:'stop-value',stopField:'opening',epoch:binding.epoch,worldBoundary:binding.motionRecord.worldBoundary,opening:binding.submittedStopValue});
        }else if(binding.nativeStopped){
          const key=nativeStoppedClockKey({nativeStopped:binding.nativeStopped,semantic:'relative',epoch:binding.epoch});let fact=nativeTimes.get(key);
          if(!fact){fact={nativeStopped:binding.nativeStopped,semantic:'relative',epoch:binding.epoch,bodyReference:binding.motionRecord.bodyReference,projection:{}};nativeTimes.set(key,fact);}
          if(binding.semantic==='relative'){fact.elapsed=submittedValue+binding.epoch;fact.relativeTime=submittedValue;}else fact.projection[binding.stopField]=submittedValue;
        }
        if(binding.semantic==='idle-offset')nativeTimes.set(binding.nativeClockKey,{...(cycleRoute?{nativeIdleCycle:cycleRoute}:binding.nativeFarmArrival?{nativeFarmArrival:binding.nativeFarmArrival}:{nativeStroll:binding.nativeStroll}),semantic:'idle-offset',epoch:binding.epoch,period:binding.period,executionEpoch,...(cycleRoute?{phaseDelay:cyclePhaseDelay,phaseTime:cyclePhaseTime}:{}),relativeTime:floorFloat32(cycleRoute?cycleRelative:idleRelative),phaseOffset:submittedValue,elapsed:binding.epoch+floorFloat32(cycleRoute?cycleRelative:idleRelative)});
        if(binding.semantic!=='idle-offset'&&binding.semantic!=='origin-modulo'&&binding.semantic!=='idle-cycle-watch-knot'&&(binding.nativeRoute||binding.nativeGate||binding.nativeSuspended||binding.nativeResume||binding.nativeStart||binding.nativeConsequence||binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll||binding.nativeAction||binding.nativeSettlement||binding.nativeInitialIdleBody||binding.nativeIdleCycle))nativeTimes.set(binding.nativeClockKey,{
          ...(binding.nativeRoute?{nativeRoute:binding.nativeRoute}:binding.nativeGate?{nativeGate:binding.nativeGate}:binding.nativeResume?{nativeResume:binding.nativeResume}:binding.nativeStart?{nativeStart:binding.nativeStart,relativeTime:submittedValue}:binding.nativeStroll?{nativeStroll:binding.nativeStroll,relativeTime:submittedValue}:binding.nativeAnimalCrop?{nativeAnimalCrop:binding.nativeAnimalCrop,relativeTime:submittedValue}:binding.nativeFarmArrival?{nativeFarmArrival:binding.nativeFarmArrival,relativeTime:submittedValue}:binding.nativeHome?{nativeHome:binding.nativeHome,relativeTime:submittedValue}:binding.nativeConsequence?{nativeConsequence:binding.nativeConsequence,relativeTime:submittedValue}:binding.nativeInitialIdleBody?{nativeInitialIdleBody:binding.nativeInitialIdleBody,relativeTime:submittedValue}:binding.nativeIdleCycle?{nativeIdleCycle:binding.nativeIdleCycle,relativeTime:submittedValue}:binding.nativeSettlement?{nativeSettlement:binding.nativeSettlement,relativeTime:submittedValue}:binding.nativeAction?{nativeAction:binding.nativeAction,relativeTime:submittedValue}:{nativeSuspended:binding.nativeSuspended}),semantic:binding.semantic,epoch:binding.epoch,...((binding.nativeResume||binding.nativeStart||binding.nativeConsequence||binding.nativeAnimalCrop||binding.nativeFarmArrival||binding.nativeHome||binding.nativeStroll||binding.nativeAction||binding.nativeSettlement||binding.nativeInitialIdleBody||binding.nativeIdleCycle)?{executionEpoch}:{}),
          elapsed:binding.semantic==='relative'?submittedValue+binding.epoch:submittedValue});
        if(originRecord){
          originDraws??=new Map();
          originDraws.set(originRecord,Math.min(routeTime,executionEpoch+submittedValue,cropEndpoint?bindingTime:Infinity));
        }else if(binding.routeRecord&&binding.semantic!=='origin-modulo'&&binding.semantic!=='idle-offset')binding.routeRecord.lastDrawTime=Math.max(
          binding.routeRecord.lastDrawTime??-Infinity,
          Math.min(routeTime,idleRoute?binding.motionRecord.executionEnd:Infinity,binding.semantic==='relative'?submittedValue+executionEpoch:submittedValue));
        if(binding.initialIdleBodyRecord&&binding.semantic!=='origin-modulo')binding.initialIdleBodyRecord.lastDrawTime=Math.max(binding.initialIdleBodyRecord.lastDrawTime??-Infinity,Math.min(routeTime,executionEpoch+submittedValue));
        if(binding.idleCycleRecord&&binding.semantic==='relative')binding.idleCycleRecord.lastDrawTime=Math.max(binding.idleCycleRecord.lastDrawTime??-Infinity,Math.min(routeTime,executionEpoch+submittedValue));
        if(binding.settlementRecord&&binding.semantic!=='origin-modulo')binding.settlementRecord.lastDrawTime=Math.max(binding.settlementRecord.lastDrawTime??-Infinity,Math.min(routeTime,executionEpoch+submittedValue));
        if(binding.actionRecord)binding.actionRecord.lastDrawTime=Math.max(binding.actionRecord.lastDrawTime??-Infinity,Math.min(routeTime,executionEpoch+submittedValue));
      }
    }
    if (camera) for (const binding of active.cameraBindings) {
      if (overwritten && !overwritten.has(binding.id)) continue;
      if (!active?.retained?.has(binding.id)) continue;
      const value = camera.values[binding.semantic];
      if (!value) throw Error(`Unknown remote camera semantic ${binding.semantic}`);
      device.queue.writeBuffer(resolve({ [REF]: binding.id }), binding.byteOffset, value);
    }
    return originDraws;
  }
  function cancelRevokedCropAdmission(){
    const item=admittingFrame;
    if(!item?.cropLeases?.some(lease=>lease.isRevoked())||hidden||nativeMutationHold||nativeConsumerRetirement)return;
    item.revokedCrop=true;
    item.cancel();
  }
  function rejectRevokedPendingMotion(){
    if(!pending||pending.preparedWorldBoundary)return;
    const revoked=pending.admittedClockBindings.filter(b=>(b.nativeAnimalCrop||b.nativeHome)&&b.motionRecord?.isRevoked()||
      b.nativeStopped&&b.motionRecord?.retiredByBirthContact?.());
    if(revoked.length){
      const obsolete=pending;pending=null;
      const home=revoked[0].nativeHome;
      const obsoleteHome=home&&revoked.every(b=>sameNativeHomeRouteReference(b.nativeHome,home))?home:null;
      rejectPreparedFrame(obsolete,'Acquired native program ended before its first presentation',true,'native-route',null,false,null,obsoleteHome);
      releaseSnapshot(obsolete.resourceSnapshot);
    }
  }
  function retireCropHandoff(packet,permit){
    if(packet.preparedWorldBoundary||packet.metadata.preparedInterval||packet.hasCompute||
       permit.safeUntil<packet.metadata.clock.elapsed||
       !frameWorldCurrent(packet)||!active||!frameWorldCurrent(active))return;
    const successor=packet.waitingNativeCrop;
    if(!successor||successor.worldBoundary.ticket<=frameBoundary(packet)?.ticket)return;
    const at=packet.metadata.clock.elapsed;
    // Keep an ordinary packet eligible while the successor prepares its rig.
    // Yield only when capture needs the slot and direct control proves its source.
    const obsoleteRoute=successor.kind===26&&active.admittedClockBindings.some(binding=>
      binding.nativeAnimalCrop&&binding.motionRecord?.canYieldToCropRoute(successor,at));
    // A strike on a live route can replace the waiting scene only after Draw
    // actually sampled that route's endpoint. The world and body stay current.
    const arrivedRoute=successor.kind===27&&
      nativeRouteFrame?.sequence===active.sequence&&active.admittedClockBindings.some(binding=>{
        if(binding.semantic!=='relative'||!binding.nativeAnimalCrop||!binding.motionRecord?.canYieldToCropStrike(successor,at))return false;
        const route=binding.motionRecord.routeRecord,ref=binding.nativeAnimalCrop,start=ref.worldBoundary.effectiveTime;
        const terminalAge=ref.endTime===start?0:floorFloat32(nativeClockResourceEnd(start,ref.endTime)-start);
        return nativeRouteFrame.clockElapsed>=binding.motionRecord.executionEnd&&
          nativeRouteFrame.bindings.some(value=>sameNativeAnimalCropReference(value.nativeAnimalCrop,ref)&&value.relativeTime>=terminalAge)&&
          packet.admittedClockBindings.some(value=>value.nativeAnimalCrop&&value.motionRecord?.routeRecord===route);
      });
    if(!obsoleteRoute&&!arrivedRoute)return;
    // An exact native successor needs the only preparation slot. Discard
    // this ordinary predecessor without submitting its scene or moving time.
    pending=null;
    rejectPreparedFrame(packet,obsoleteRoute?'Ordinary frame yielded to the native crop successor':'Ordinary frame yielded to the native strike from an arrived route',true,'native-route',null,true);
    releaseSnapshot(packet.resourceSnapshot);
  }
  function retireForRecoveryCheckpoint(packet,permit){
    // Keep replaying the acquired strike. Its ordinary successor can wait on
    // wall time while the producer must apply an already received checkpoint.
    if(!packet.waitingRecoveryCheckpoint||packet.preparedWorldBoundary||packet.metadata.preparedInterval||
       packet.metadata.guardianPointerOrigin!==undefined||packet.hasCompute||permit.paused||
       permit.safeUntil<packet.metadata.clock.elapsed||!active||!frameWorldCurrent(active)||
       !frameWorldCurrent(packet)||active.nativeMutationEpoch!==packet.nativeMutationEpoch||
       !active.clockBindings.some(binding=>binding.nativeAnimalCrop?.kind===27&&binding.motionRecord?.isCurrent()&&
         packet.admittedClockBindings.some(next=>sameNativeAnimalCropReference(next.nativeAnimalCrop,binding.nativeAnimalCrop))))return false;
    const retained=rejectPreparedFrame(packet,'Ordinary frame yielded to a received recovery checkpoint',true,'native-route',
      null,false,{checkpointSequence:packet.waitingRecoveryCheckpoint});
    if(!retained)return false;
    pending=null;
    releaseSnapshot(packet.resourceSnapshot);
    return true;
  }
  function retireForCenterRuin(packet,permit){
    const ruin=packet.waitingCenterRuin,clock=packet.metadata.clock;
    if(!ruin?.retreat||centerRuinClockRevocations(ruin).length||
       packet.preparedWorldBoundary||packet.metadata.preparedInterval||
       packet.metadata.guardianPointerOrigin!==undefined||packet.hasCompute||permit.paused||
       permit.safeUntil<clock.elapsed||clock.elapsed>ruin.boundary.effectiveTime||
       !active||!frameWorldCurrent(active)||!frameWorldCurrent(packet)||
       active.nativeMutationEpoch!==packet.nativeMutationEpoch||
       !sameNativeWorldBoundary(frameBoundary(packet),ruin.previous)||
       !centerRuinSourceCurrent(ruin,routeControl.status()))return false;
    try{requireCenterRuinClocks(packet,packet.admittedClockBindings,ruin);}catch{return false;}
    // The staged ruin needs the slot held by this unpresented predecessor.
    // Leave the current Retreat on screen and keep the recoverable uploads.
    if(!rejectPreparedFrame(packet,'Ordinary frame yielded to a prepared center ruin',true,'native-route',
       null,false,{centerRuinHandoff:ruin.boundary}))return false;
    pending=null;
    releaseSnapshot(packet.resourceSnapshot);
    return true;
  }
  function present() {
    if (stopped || failed || deviceDestroyRequested) return;
    frameHandle = requestFrame(present);
    const at = absoluteNow(), holdId = nativeMutationHold?.holdId ?? null;
    const outcome = draw();
    presentationOpportunities[opportunityCursor++ % presentationOpportunities.length] = {
      at, intervalMs: previousOpportunityAt === null ? null : at - previousOpportunityAt,
      outcome, holdId, sequence: active?.sequence ?? null,
    };
    previousOpportunityAt = at;
    publishNativeMutationOpportunity();
  }
  function draw(trigger = 'raf') {
    if (stopped || failed) return 'stopped';
    if(deviceDestroyRequested)return 'device-destroying';
    if (hidden) return 'hidden';
    if(nativeConsumerRetirement)return 'consumer-retirement';
    if(nativeMutationHold){nativeMutationHold.presentationMissed=true;return 'mutation-hold';} // No submission between drain and release.
    if(intentControl&&!routeControl)return 'awaiting-native-baseline'; // A prepared image is not a native baseline.
    if (!deviceConfigured || (!active && !pending)) return 'awaiting-prepared-frame';
    try {
      const startedAt = absoluteNow();
      currentTexture = null; currentViews = new Map();
      rejectRevokedPendingMotion();
      let next = pending;
      if(next?.preparedWorldBoundary&&!frameWorldCurrent(next))next=null;
      if (next) {
        const scheduled = scheduleRemoteFrame({ metadata: next.metadata, previousMetadata: active?.metadata || null, receivedAt: next.receivedAt, now: startedAt });
        if (!scheduled.ready) next = null;
        else {
          const metadata = scheduled.metadata?.clock?.consumerAnchored
            ? { ...scheduled.metadata, clock: { ...scheduled.metadata.clock, consumerAnchored: false } }
            : scheduled.metadata;
          next = { ...next, metadata };
        }
      }
      const previous = active;
      if(next&&next.nativeMutationEpoch!==nativeMutationEpoch)next=null;
      if(next&&!next.preparedWorldBoundary&&routeControl?.status().clock){
        const presented=frameTime.status(),coverage=frameClock(next);
        const behindPresentation=presented.elapsed!==null&&coverage?.epoch===presented.epoch&&coverage.safeUntil<presented.elapsed;
        const behindMutationFloor=nativeMutationFloor!==null&&coverage?.safeUntil<nativeMutationFloor;
        // Neither the submitted clock nor the released mutation floor can
        // move backwards. Reject the packet so its producer can record again.
        if(behindPresentation||behindMutationFloor){
          const obsolete=pending;pending=null;next=null;
          const reason=behindPresentation?'Prepared clock coverage precedes the presented frame':'Prepared clock coverage precedes the native mutation floor';
          const retained=rejectPreparedFrame(obsolete,reason,true,'native-clock',{
            epoch:coverage.epoch,safeUntil:coverage.safeUntil,
            ...(behindPresentation?{presentedThrough:presented.elapsed}:{mutationFloor:nativeMutationFloor}),
          });
          // A submitted Home absence has no native clocks to keep moving.
          // Hold its last time so recapture can catch up to it.
          if(behindPresentation&&retained&&obsolete.metadata.preparedInterval&&active?.admittedMotionBinding?.reference?.kind==='native-home-arrival-reference'&&
             frameWorldCurrent(active)&&sameNativeWorldBoundary(frameBoundary(active),frameBoundary(obsolete))&&
             !active.admittedClockBindings.some(nativePresentationBinding))active.replacementClockCeiling=presented.elapsed;
          releaseSnapshot(obsolete.resourceSnapshot);
        }
      }
      if(next&&routeControl?.status().clock){
        const permit=routeControl.clockLease(frameClock(next).epoch,frameClock(next).safeUntil),at=evaluateRemoteClock(permit,startedAt);
        const bounded=Math.max(at,nativeMutationFloor??-Infinity);
        if(nativeMutationFloor!==null&&(permit.safeUntil<nativeMutationFloor||next.admittedClockBindings.some(binding=>
             binding.routeRecord&&binding.routeRecord.safeUntil<nativeMutationFloor&&!retainedCompletedEndpoint(binding,nativeMutationFloor)))||bounded<next.metadata.clock.elapsed||
           next.admittedClockBindings.some(binding=>binding.routeRecord&&binding.routeRecord.startTime>bounded)){
          if(bounded<next.metadata.clock.elapsed&&!retireForRecoveryCheckpoint(pending,permit)&&!retireForCenterRuin(pending,permit))
            retireCropHandoff(pending,permit);
          next=null;
        }
      }
      const candidate = next || active;
      if(!candidate||candidate.admittedActionRecord&&!candidate.admittedActionRecord.isCurrent())return 'stale-binding';
      const stale=candidate.admittedClockBindings.some(binding=>!clockBindingCurrent(binding));
      const homeReplay=stale&&!next?retainedHomeReplay(candidate):null;
      if(stale&&!homeReplay)return 'stale-binding';
      // Never replay a packet prepared before a physical commit. f-R4 will
      // coordinate replacement resources; until then retain the last image.
      if(candidate.nativeMutationEpoch!==nativeMutationEpoch||!frameWorldCurrent(candidate))return 'stale-world';
      // Causal mode belongs to the direct connection, not a preparer's tags.
      // Omitting a nativeRoute binding in a later packet cannot restore an
      // unbounded producer clock or bypass the compute replay restriction.
      // Only a retained motor may keep time moving past the stopped Home cut.
      const coverage=frameClock(candidate),ceiling=homeReplay?.gates.length?Math.max(coverage.safeUntil,homeReplay.ceiling):
        homeReplay?.ceiling??coverage?.safeUntil;
      const causalLease=routeControl?.clockLease(coverage?.epoch,ceiling),
        effectiveLease=causalLease??candidate.metadata?.clock??null;
      if(nativeMutationFloor!==null&&(!causalLease||causalLease.safeUntil<nativeMutationFloor))return 'causal-floor';
      if(causalLease&&candidate.hasCompute)throw Error('Native causal clock cannot replay one-shot compute');
      const timeTicket = frameTime.propose({ generation: candidate.sequence, lease: effectiveLease, absoluteNow: startedAt,
        observed:!intentControl&&!routeControl&&effectiveLease?.observed===true,minimum:nativeMutationFloor });
      // A confirmed world frame can carry independently replayable programs.
      // Their estimate must never advance world effects or a native mutation.
      const observation=candidate.metadata?.observedClock;
      let observedTicket=null;
      if(observation){
        if(!effectiveLease||intentControl||routeControl||nativeMutationFloor!==null||!observation.observed)
          throw Error('Invalid observed program clock');
        observedTime??=createRemoteFrameTimeGuard();
        observedTicket=observedTime.propose({generation:candidate.sequence,lease:observation,absoluteNow:startedAt,observed:true});
      }
      if (next) {
        pending = null;
        if (next.width !== canvas.width) canvas.width = next.width;
        if (next.height !== canvas.height) canvas.height = next.height;
        active = next; active.retained = new Set(active.resourceSnapshot.keys());
        active.clockBindings = active.admittedClockBindings;
        active.cameraBindings = active.preparedCameraBindings??Array.from(cameraBindings.values());
        installStoppedValues();
        active.baselineWrites = [];
        for (const key of active.baselineBuffers) {
          const entry = active.resourceSnapshot.get(key);
          if (!entry?.uniformShadow) throw Error(`Cannot replay an unversioned GPU buffer read before its first write: ${key}`);
          active.baselineWrites.push({ id: key, bytes: active.preparedBaselines?.get(key)??entry.uniformShadow.slice() });
        }
      }
      resolutionResources = active.resourceSnapshot;
      const clockElapsed = timeTicket.elapsed;
      const candidateCamera = active.metadata?.cameraSafe === false ? null : cameraState?.sample({ width: canvas.width, height: canvas.height });
      if (candidateCamera) {
        if (remoteCameraWithinEnvelope(candidateCamera, active.metadata?.cameraEnvelope)) {
          if (!active.acceptedCamera || candidateCamera.revision !== active.acceptedCamera.revision || candidateCamera.version !== active.acceptedCamera.version) {
            active.acceptedCamera = { ...candidateCamera, values: Object.fromEntries(Object.entries(candidateCamera.values).map(([key, value]) => [key, value.slice()])) };
          }
        }
        else metrics.cameraUpdatesRejected++;
      }
      const camera = active.acceptedCamera || null;
      if (!next||active.initializedPreparation) for (const baseline of active.baselineWrites) device.queue.writeBuffer(resolve({ [REF]: baseline.id }), 0, baseline.bytes);
      // Preserve the original queue order (a buffer can change between passes).
      // Only the generation boundary is atomic, never reorder WebGPU operations.
      const nativeTimes=new Map();let submitted=false,originDraws=null,recoveredPose=null;
      const encounter=recovered?.encounter??recoveredSubmission?.encounter;
      const pose=encounter&&clockElapsed===encounter.at&&
        sameRecoveredEncounter(active.metadata.recoveredEncounterFall,encounter)?encounter:null;
      const guardianFall=recovered?.guardianFall??recoveredSubmission?.guardianFall;
      const guardianUniforms=guardianFall?.at===clockElapsed&&sameRecoveredGuardianFall(active.metadata.recoveredGuardianFall,guardianFall)?
        recoveredGuardianPoseUniforms(active.metadata.guardianPoseWitness,guardianFall.pose.bones.length):null;
      const guardianDrawn=guardianUniforms?new Set():null;
      const pendingFlight=recovered?.pendingFlight??recoveredSubmission?.pendingFlight;
      const refugeGates=recovered?.refugeGates??recoveredSubmission?.refugeGateOpenings;
      const gateUniforms=refugeGates&&(recovered?.at??recoveredSubmission?.elapsed)===clockElapsed?
        recoveredGateOpeningUniforms(active.metadata.recoveredRefugeGateWitness,refugeGates):
        pose?.openingGates?recoveredGateOpeningUniforms(active.metadata.recoveredEncounterGateWitness,pose.openingGates):
        pendingFlight?.openingGates&&pendingFlight.at===clockElapsed&&
        samePendingFlightRecovery(active.metadata.recoveredPendingFlight,pendingFlight)?
        recoveredGateOpeningUniforms(active.metadata.recoveredFlightGateWitness,pendingFlight.openingGates):null;
      const gateDrawn=gateUniforms?new Set():null;
      // One camera and one time sample per frame. Later passes only need
      // these values restored if an intervening operation wrote the buffer.
      let overwritten=null;
      for (const op of active.operations) {
        let witness=null,guardianWitness=null,gateWitness=null;
        if(op.method==='submit'){
          if(!overwritten || overwritten.size)
            originDraws=patchPresentation(clockElapsed,camera,nativeTimes,originDraws,homeReplay,observedTicket?.elapsed??clockElapsed,overwritten);
          overwritten??=new Set();
          overwritten.clear();
          for(const id of active.gpuWrittenBuffers)overwritten.add(id);
          if(pose&&!active.gpuWrittenBuffers.has(active.metadata.recoveryPoseWitness?.id))
            witness=submittedRecoveryPose(op,active.resourceSnapshot,active.metadata.recoveryPoseWitness,pose.phase);
          if(guardianUniforms)guardianWitness=submittedGuardianPose(op,active.resourceSnapshot,guardianUniforms,active.gpuWrittenBuffers);
          if(gateUniforms)gateWitness=gateUniforms.filter(gate=>submittedGateOpening(op,active.resourceSnapshot,gate,active.gpuWrittenBuffers));
        }
        if(applyQueue(op, !next,active.initializedPreparation,true,overwritten)===true){submitted=true;if(witness)recoveredPose=witness;
          if(guardianWitness)for(const id of guardianWitness)guardianDrawn.add(id);
          if(gateWitness)for(const {gateId} of gateWitness)gateDrawn.add(gateId);}
      }
      // Publish input witnesses only after the actual command submissions have
      // succeeded. A preparation, rejected frame or failed submit is no image.
      if(submitted&&originDraws)for(const [record,at] of originDraws){
        if(record.lastDrawTime===null)record.originDrawClock=clockElapsed;
        record.lastDrawTime=Math.max(record.lastDrawTime??-Infinity,at);
      }
      if(submitted&&!active.firstUseTracked){for(const pipeline of active.drawnPipelines)pipeline.firstUseSubmitted=true;active.firstUseTracked=true;}
      const recoveredGuardian=guardianDrawn!==null&&guardianDrawn.size===guardianUniforms.size;
      if(submitted)nativeRouteFrame={sequence:active.sequence,clockElapsed,...(recoveredPose?{recoveredEncounterPose:{...pose,...recoveredPose}}:{}),...(recoveredGuardian?{recoveredGuardianFall:guardianFall}:{}),...(active.admittedRestoredRepairCoverageEnd!=null?{authorityEpoch:routeControl.status().authorityEpoch}:{}),...(clockElapsed===null?{}:{presentationElapsed:floorFloat32((homeReplay||active.admittedMotionBinding||active.admittedBarrierAdditionBinding||active.admittedBarrierClockCoverageEnd!=null||active.admittedRestoredRepairCoverageEnd!=null)?Math.min(clockElapsed,active.metadata.clock.safeUntil):clockElapsed)}),worldBoundary:frameBoundary(active),bindings:Array.from(nativeTimes.values())};
      if(submitted&&gateDrawn&&gateDrawn.size===gateUniforms.length){
        const samples=gateUniforms.map(({gateId,opening})=>({gateId,opening}));
        if(refugeGates)nativeRouteFrame.recoveredRefugeGateOpenings=samples;
        else if(pose?.openingGates)nativeRouteFrame.recoveredEncounterGateOpenings=samples;
        else nativeRouteFrame.recoveredFlightGateOpenings=samples;
      }
      if(submitted&&homeReplay)acknowledgeRetainedHomeFlight(active,homeReplay,nativeRouteFrame);
      metrics.nativeFrames++;
      if(recovered&&submitted&&nativeRouteFrame?.sequence===active.sequence&&nativeRouteFrame.clockElapsed===recovered.at){
        const motors=recovered.gateMotion??recovered.ruinMotors;
        const motorSamples=motors?.gates.map(gate=>{
          const row=nativeRouteFrame.bindings.find(b=>recoveryGateMatches(b,gate.gateId,gate.worldBoundary));
          return row&&{nativeGate:row.nativeGate,gateElapsed:row.elapsed};
        });
        const members=recovered.members.map(({profile,ref,assignmentSequence,gateIds,proof})=>{
          const row=nativeRouteFrame.bindings.find(b=>recoveryBindingMatches(b,profile,ref));
          if(!row||profile.stopProjectionMatches&&!profile.stopProjectionMatches(row,proof))return null;
          const inherited=profile.kind===21&&ref.sourceCycleSequence!==0;
          const phaseDelay=inherited&&nativeRouteFrame.bindings.find(b=>recoveredIdleOffsetMatches(b,ref))?.phaseDelay;
          if(inherited&&!Number.isFinite(phaseDelay))return null;
          const gates=gateIds.map(id=>nativeRouteFrame.bindings.find(b=>
            recoveryGateMatches(b,id,ref.worldBoundary)&&b.elapsed===row.elapsed));
          if(!gates.every(Boolean))return null;
          const samples=gates.map(gate=>({nativeGate:gate.nativeGate,gateElapsed:gate.elapsed}));
          const stoppedGates=profile.stopProjectionMatches?recoveredStoppedGates(proof).map(gate=>
            nativeRouteFrame.bindings.find(binding=>nativeStoppedGateClockMatches(binding,gate,proof.proof.preparedReference))):[];
          if(stoppedGates.length&&!recoveredStoppedGateSamplesMatch(stoppedGates,proof))return null;
          return {assignmentSequence,kind:profile.kind,[profile.clockField]:row[profile.clockField],relativeTime:row.relativeTime,
            ...(inherited?{phaseDelay}:{}),
            ...(profile.stopProjectionMatches?{projection:row.projection,bodyReference:row.bodyReference}:{}),
            ...(stoppedGates.length?{stoppedGates}:{}),
            ...(samples.length===1?samples[0]:samples.length?{nativeGates:samples}:{})};
        });
        const gateFinish=recovered.pendingGateRuin??recovered.retainedFixedGate?.binding.reference;
        const finishedBodies=recoveredCropWaveFinishedBodies(recovered.cropWave,gateFinish??recovered.pendingGateApproach);
        const stationaryWave=requiresStationaryCropWaveProof(recovered.cropWave);
        const wallSample=submittedWallRepair(nativeRouteFrame,recovered.repairedWall);
        if((!encounter||recoveredPose)&&
           (!encounter?.openingGates||nativeRouteFrame.bindings.length===1&&
             matchesRecoveredGateOpenings(nativeRouteFrame.recoveredEncounterGateOpenings,encounter.openingGates))&&(!recovered.guardianFall||recoveredGuardian)&&members.every(Boolean)&&
           matchesStationaryCropWaveRecovery(active.metadata.recoveredStationaryCropWave,recovered.cropWave,frameBoundary(active))&&
           matchesRecoveredCropWaveFinishedBodies(active.metadata.recoveredFinishedCropBodies,finishedBodies)&&
           (!(gateFinish?.finishedStrike||recovered.pendingFlight||(recovered.pendingGateMotion||recovered.pendingWorkers||stationaryWave)&&recovered.members.length===0)||nativeRouteFrame.bindings.length===0)&&
           matchesRecoveredFlightGateOpenings(nativeRouteFrame.recoveredFlightGateOpenings,recovered.pendingFlight)&&
           (!recovered.refugeGates||nativeRouteFrame.bindings.length===0&&
             matchesRecoveredGateOpenings(nativeRouteFrame.recoveredRefugeGateOpenings,recovered.refugeGates))&&
           (!recovered.pendingGateMotion||matchesPendingGateDraw(active.metadata.recoveredPendingGateMotion,recovered.pendingGateMotion))&&
           (!recovered.gateMotion?.pendingApproach||samePendingAnimalCrop(active.metadata.recoveredPendingNightApproach,recovered.gateMotion.pendingApproach))&&
           matchesRecoveredRuinMotorSamples(motorSamples,motors,recovered.at)&&
           (recovered.pendingWorkers?.version!==5||submittedFrozenIdleMatches(nativeRouteFrame,recovered.pendingWorkers,recovered.members[0].ref))&&
           recoveredWallRepairSampleMatches(wallSample,recovered.repairedWall)){
          if(recovered.refuge)routeControl.installRecoveredRefuge(recovered.refuge,frameBoundary(active),recovered.refugeWorker,recovered.refugeGates,recovered.retainedFixedGate);
          if(gateFinish?.finishedStrike)routeControl.installRecoveredStationaryGateRuin(gateFinish);
          if(recovered.pendingGateRuin?.retiredHome)recoveredGateRuin=recovered.pendingGateRuin;
          if(encounter)routeControl.installRecoveredEncounterPose(encounter);
          if(recovered.guardianFall)routeControl.installRecoveredGuardianInterruption(recovered.guardianFall);
          for(const {profile,ref} of recovered.members)
            if(profile.kind===26||profile.kind===27)retainAcquiredCropClock(active,ref);
          recoveredSubmission={holdId:recovered.holdId,consumerToken:recovered.consumerToken,frameSequence:active.sequence,
            elapsed:recovered.at,...(recovered.grouped?{members}:members[0]),
            ...(recovered.ruinMotors?{ruinMotorSamples:motorSamples}:{}),
            ...(recovered.repairedWall?{worldBoundary:frameBoundary(active),wallRepair:recovered.repairedWall,
              ...(wallSample?{wallRepairSample:wallSample}:{})}:{}),
            ...(recovered.removedGateId?{removedGateId:recovered.removedGateId,worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.retainedFixedGate||recovered.pendingGateRuin||recovered.pendingGateApproach||recovered.retainedShieldStrike?{worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.gateMotion?{gateMotorSamples:motorSamples,worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.gateMotion?.pendingApproach?{pendingNightApproach:recovered.gateMotion.pendingApproach}:{}),
            ...(recovered.pendingGateMotion?{pendingGateMotion:recovered.pendingGateMotion,worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.refuge?{refuge:recovered.refuge,worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.refugeGates?{refugeGateOpenings:nativeRouteFrame.recoveredRefugeGateOpenings}:{}),
            ...(recovered.pendingFlight?{pendingFlight:recovered.pendingFlight,worldBoundary:frameBoundary(active),
              ...(recovered.pendingFlight.openingGates?{flightGateOpenings:nativeRouteFrame.recoveredFlightGateOpenings}:{})}:{}),
            ...(recovered.pendingWorkers?{pendingWorkers:recovered.pendingWorkers,worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.cropWave?{cropWaveId:recovered.cropWave.raidId,worldBoundary:frameBoundary(active)}:{}),
            ...(stationaryWave?{stationaryCropWave:recovered.cropWave}:{}),
            ...(finishedBodies?{finishedCropBodies:finishedBodies}:{}),
            ...(recovered.guardianFall?{guardianFall:recovered.guardianFall,worldBoundary:frameBoundary(active)}:{}),
            ...(recovered.encounter?{encounter:recovered.encounter}:{}),
            ...(recovered.encounter?.openingGates?{encounterGateOpenings:nativeRouteFrame.recoveredEncounterGateOpenings,
              worldBoundary:frameBoundary(active)}:{})};
          recovered=null;
        }
      }
      frameTime.consume(timeTicket);
      if(observedTicket)observedTime.consume(observedTicket);
      if (!next) metrics.replayFrames++;
      samples[sampleCursor++ % samples.length] = { at: startedAt,sequence:active.sequence,trigger,nativeWorldBoundary:frameBoundary(active),intervalMs: previousFrameAt === null ? null : startedAt - previousFrameAt, drawMs: absoluteNow() - startedAt, replay: !next, clockElapsed, safeUntil: effectiveLease?.safeUntil ?? null, cameraVersion: camera?.version ?? null };
      previousFrameAt = startedAt;
      if (next) {
        active.transportTiming.firstDrawStartedAt = startedAt;
        active.transportTiming.firstDrawCompletedAt = absoluteNow();
        recordTiming(frameTimings, active.transportTiming);
        const crop=active.admittedMotionBinding,cropKind=crop?.reference.kind;
        const stoppedCarrySubmission=submitted&&active.initializedPreparation?carryStopSubmission(nativeRouteFrame,crop):null;
        const nativeSubmission=submitted&&active.initializedPreparation&&(cropKind===26||cropKind===27)&&
          clockElapsed===crop.reference.worldBoundary.effectiveTime&&
          nativeRouteFrame.bindings.some(row=>sameNativeAnimalCropReference(row.nativeAnimalCrop,crop.preparedReference)&&
            row.executionEpoch===clockElapsed&&row.relativeTime===0)?
          {version:1,sequence:active.sequence,worldBoundary:frameBoundary(active),elapsed:clockElapsed,assignment:crop.assignmentSequence}:null;
        const gateIds=active.metadata?.preparedGateMotorIds,world=frameBoundary(active),idle=active.metadata?.preparedGateIdleCycle;
        const ruin=active.metadata?.preparedCenterRuin;
        const centerRuinSubmission=submitted&&active.initializedPreparation&&ruin&&
          clockElapsed===ruin.end&&world?.effectiveTime===ruin.end&&sameNativeWorldBoundary(world,active.admittedWorldBoundary)?
          {version:1,sequence:active.sequence,worldBoundary:world,elapsed:clockElapsed}:null;
        const shieldCompletion=active.metadata?.preparedWorkdayShield;
        const shieldCompletionSubmission=submitted&&active.initializedPreparation&&shieldExpiryRequiresSubmission(shieldCompletion)&&
          clockElapsed===shieldCompletion.end&&world?.effectiveTime===shieldCompletion.end&&
          sameNativeWorldBoundary(world,active.admittedWorldBoundary)&&!nativeRouteFrame.bindings.length?
          {version:1,sequence:active.sequence,worldBoundary:world,elapsed:clockElapsed}:null;
        const gateMotionSubmission=submitted&&world&&clockElapsed===world.effectiveTime&&Array.isArray(gateIds)&&gateIds.length&&
          (!idle||nativeRouteFrame.bindings.some(row=>row.semantic==='relative'&&nativeIdleCycleAttestationCovers(idle,row.nativeIdleCycle)&&
            row.executionEpoch===idle.reference.worldBoundary.effectiveTime&&row.relativeTime===floorFloat32(clockElapsed-row.executionEpoch)))&&
          nativeRouteFrame.bindings.filter(row=>row.nativeGate&&sameNativeWorldBoundary(row.nativeGate.worldBoundary,world)).length===gateIds.length&&
          gateIds.every(id=>nativeRouteFrame.bindings.some(row=>row.nativeGate?.gateId===id&&row.elapsed===clockElapsed&&row.epoch===clockElapsed&&
            sameNativeWorldBoundary(row.nativeGate.worldBoundary,world)))?
          {version:1,sequence:active.sequence,worldBoundary:world,elapsed:clockElapsed,gateIds,...(idle?{retainedIdleCycle:idle}:{})}:null;
        const guardianPointerSource=active.metadata.guardianPointerSource===true&&submitted?{
          ...nativeRouteFrame,cameraVersion:camera?.version??active.metadata.cameraVersion,viewportVersion:active.metadata.viewportVersion
        }:null;
        const origin=active.metadata.guardianPointerOrigin;
        if(guardianPointerOriginal?.sequence!==origin)guardianPointerOriginal=guardianPointerFrames.find(value=>value.sequence===origin)??null;
        const original=guardianPointerSource&&guardianPointerOriginal;
        if(guardianPointerSource){guardianPointerFrames.push(guardianPointerSource);if(guardianPointerFrames.length>8)guardianPointerFrames.shift();}
        port.postMessage({ type: 'presented', ...(nativeSubmission?{nativeSubmission}:{}), ...(gateMotionSubmission?{gateMotionSubmission}:{}),
          ...(stoppedCarrySubmission?{stoppedCarrySubmission}:{}),
          ...(centerRuinSubmission?{centerRuinSubmission}:{}),
          ...(shieldCompletionSubmission?{shieldCompletionSubmission}:{}),
          ...(guardianPointerSource?{guardianPointerSource:true}:{}),...(original?{guardianPointerOriginal:original,guardianPointerFrame:guardianPointerSource}:{}),
          sequence: active.sequence, metadata: active.metadata, transportTiming: active.transportTiming, absoluteTime: absoluteNow(), backend: 'webgpu', replayFrames: metrics.replayFrames });
        releaseSnapshot(previous?.resourceSnapshot);
      }
      return submitted ? 'submitted' : 'no-submission';
    } catch (error) { fail(error); return 'failed'; }
    finally { resolutionResources = null; }
  }
  function packetBytes(value) {
    if(typeof ImageBitmap!=='undefined'&&value instanceof ImageBitmap)return value.width*value.height*4;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value.byteLength;
    if (!value || typeof value !== 'object') return 0;
    return Object.values(value).reduce((sum, child) => sum + packetBytes(child), 0);
  }
  function* packetValues(value,stopAtReference=false){
    const ancestors=new WeakSet(),stack=[{values:[value][Symbol.iterator](),owner:null}];
    while(stack.length){
      const frame=stack[stack.length-1],item=frame.values.next();
      if(item.done){stack.pop();if(frame.owner)ancestors.delete(frame.owner);continue;}
      const child=item.value;yield child;
      if(!child||typeof child!=='object'||child instanceof ArrayBuffer||ArrayBuffer.isView(child)||
        typeof ImageBitmap!=='undefined'&&child instanceof ImageBitmap||stopAtReference&&child[REF])continue;
      if(ancestors.has(child))throw Error('Cyclic remote frame');
      ancestors.add(child);
      stack.push({values:(Array.isArray(child)?child:Object.values(child))[Symbol.iterator](),owner:child});
    }
  }
  function* packetByteSteps(value){
    let bytes=0;
    for(const child of packetValues(value)){
      if(typeof ImageBitmap!=='undefined'&&child instanceof ImageBitmap)bytes+=child.width*child.height*4;
      else if(child instanceof ArrayBuffer||ArrayBuffer.isView(child))bytes+=child.byteLength;
      if(bytes>maxFrameBytes)throw Error('Remote frame exceeds safety limit');
      yield;
    }
    return bytes;
  }
  function* packetReferenceSteps(value){
    const result=new Set();
    for(const child of packetValues(value,true)){
      if(child&&typeof child==='object'&&!(child instanceof ArrayBuffer)&&!ArrayBuffer.isView(child)&&child[REF])result.add(child[REF]);
      yield;
    }
    return result;
  }
  function validateOperations(operations) {
    const steps=operationValidationSteps(operations);
    while(!steps.next().done){} // Same validation for ordinary and prepared packets.
  }
  function* operationValidationSteps(operations) {
    let count = 0;
    for (const op of operations) {
      if (!QUEUE.has(op.method) || !Array.isArray(op.args)) throw Error(`Invalid remote queue operation ${op.method}`);
      yield;
      if (op.method !== 'submit') continue;
      if (!Array.isArray(op.args[0])) throw Error('Invalid remote submission');
      for (const buffer of op.args[0]) {
        if (!Array.isArray(buffer.__remoteCommands)) throw Error('Invalid remote command buffer');
        for (const command of buffer.__remoteCommands) {
          if (++count > maxFrameOperations) throw Error('Remote command count exceeds safety limit');
          if (!Array.isArray(command.args)) throw Error('Invalid remote command arguments');
          yield;
          if (command.method === 'beginRenderPass' || command.method === 'beginComputePass') {
            if (!Array.isArray(command.commands)) throw Error('Invalid remote pass');
            for (const item of command.commands) {
              if (++count > maxFrameOperations || !PASS.has(item.method) || !Array.isArray(item.args)) throw Error(`Invalid remote pass command ${item.method}`);
              const computeCommand = item.method.startsWith('dispatch');
              if (computeCommand && command.method !== 'beginComputePass') throw Error('Compute dispatch cannot execute in a render pass');
              if (command.method === 'beginComputePass' && !['setPipeline','setBindGroup','dispatchWorkgroups','dispatchWorkgroupsIndirect','insertDebugMarker','pushDebugGroup','popDebugGroup'].includes(item.method)) throw Error('Render command cannot execute in a compute pass');
              yield;
            }
          } else if (!COMMANDS.has(command.method)) throw Error(`Invalid remote encoder command ${command.method}`);
        }
      }
    }
  }
  function writtenResources(op) {
    if (op.method === 'writeBuffer') return references(op.args[0]);
    if (op.method === 'writeTexture') return references(op.args[0].texture);
    if (op.method === 'copyExternalImageToTexture') return references(op.args[1].texture);
    const result = new Set();
    if (op.method === 'submit') for (const buffer of op.args[0]) for (const command of buffer.__remoteCommands) {
      let destination;
      if (command.method === 'beginComputePass') destination = command.commands;
      else if (command.method === 'beginRenderPass') destination = command.args[0];
      else if (command.method === 'copyBufferToBuffer') destination = command.args[2];
      else if (command.method === 'resolveQuerySet') destination = command.args[3];
      else if (command.method.startsWith('copy')) destination = command.args[1];
      else if (command.method === 'clearBuffer') destination = command.args[0];
      for (const key of retainClosure(references(destination))) result.add(key);
    }
    return result;
  }
  function discardRetainedPreparations(closeImages=true){
    const old=retainedPreparationSnapshot;retainedPreparationSnapshot=null;
    if(closeImages)closePreparationImages(stagedOperations);stagedOperations=[];retainedPreparationOperationCount=0;releaseSnapshot(old);
    for(const entry of pendingRetirement)tryRetire(entry);
  }
  function rejectPreparedFrame(packet,reason,wasPending=false,cause='native-world',clockRejection=null,cropHandoff=false,yieldProof=null,obsoleteHome=null){
    if(!wasPending)validateOperations(packet.operations);
    const groups=wasPending?[{operations:packet.operations,source:packet.resourceSnapshot},{operations:stagedOperations,source:retainedPreparationSnapshot}]:
      [{operations:stagedOperations,source:retainedPreparationSnapshot},{operations:packet.operations,source:null}];
    const operations=[],snapshot=new Map();let retained=!preparationRecoveryRequired;
    try{
      for(const group of groups){
        const projected=rejectedFramePreparations(group.operations,buffer=>validRemoteTexturePreparation(buffer,key=>group.source?.get(key)||resources.get(key)));
        if(!projected){retained=false;break;}operations.push(...projected);
        const owned=snapshotResources(references(projected),{allowPending:true,source:group.source});
        for(const [key,entry]of owned){if(snapshot.has(key)&&snapshot.get(key)!==entry)throw Error('Rejected preparation mixed resource generations');snapshot.set(key,entry);}
      }
      validateOperations(operations);
      if(operations.length>maxFrameOperations||packetBytes(operations)>maxFrameBytes)retained=false;
    }catch{retained=false;}
    if(!retained&&yieldProof)return false;
    if(retained){
      pinSnapshot(snapshot);const old=retainedPreparationSnapshot;retainedPreparationSnapshot=snapshot;stagedOperations=operations;retainedPreparationOperationCount=operations.length;releaseSnapshot(old);
    }else{
      preparationRecoveryRequired=true;
      closePreparationImages(groups.flatMap(group=>group.operations));
      discardRetainedPreparations(false);
    }
    port.postMessage({type:'frame-obsolete',sequence:packet.sequence,reason,cause,resourcePreparationsRetained:retained,
      ...(clockRejection?{clockRejection}:{}),...(cropHandoff?{cropHandoff:true}:{}),...(retained&&obsoleteHome?{obsoleteHome}:{}),
      ...yieldProof});
    return retained;
  }
  function retainedPreparationsFor(operations){
    if(!retainedPreparationSnapshot)return stagedOperations;
    const later=stagedOperations.slice(retainedPreparationOperationCount),needed=snapshotResources(references([...later,...operations]),{allowPending:true}),result=[];
    for(const op of stagedOperations.slice(0,retainedPreparationOperationCount)){
      const targets=writtenResources(op);
      if(![...targets].some(key=>needed.has(key)))continue;
      for(const key of references(op)){
        const prior=retainedPreparationSnapshot.get(key),current=needed.get(key)||resources.get(key);
        if(prior&&current!==prior)throw Error('Retained preparation no longer owns its resource generation');
      }
      result.push(op);
    }
    return [...result,...later];
  }
  // Obsolete drawing can leave CPU uploads waiting for the next
  // image. Admission must be able to finish those uploads without replaying
  // that image or changing the last good generation. Reuse the existing COW
  // buffers/textures and rebuild their immutable views/bindings; every byte is
  // submitted before a real queue fence is acknowledged.
  let producerEndedFrames = false;
  function retainedRetirementDisposition() {
    if (!retainedPreparationSnapshot || preparationRecoveryRequired || nativeMutationHold || nativeConsumerRetirement || pending || admittingFrame) return false;
    // The rejected packet already pins its complete prefix, including images
    // and dependencies. A later operation may use a different generation.
    // Only acknowledge retirement when it, too, has the exact same owner.
    for (const [id, owner] of retainedPreparationSnapshot) {
      if (owner.pins <= 0 || owner !== resources.get(id)) return false;
    }
    let disposition = 'pinned';
    for (let i = retainedPreparationOperationCount; i < stagedOperations.length; i++) {
      const operation = stagedOperations[i];
      if (!['writeBuffer', 'writeTexture', 'copyExternalImageToTexture'].includes(operation.method)) return false;
      for (const id of references(operation)) {
        const owner = retainedPreparationSnapshot.get(id);
        if (owner) {
          if (owner !== resources.get(id) || owner.pins <= 0) return false;
        } else {
          const resource = resources.get(id);
          if (!resource || resource.pending || resource.retired || resource.nativeDestroyed ||
              resource.retirementRequested || resource.producerReleased) return false;
          const bufferWrite = operation.method === 'writeBuffer' && resource.kind === 'createBuffer';
          const textureUpload = (operation.method === 'writeTexture' || operation.method === 'copyExternalImageToTexture') &&
            !resource.frameOwned && privateTexture(id) === resource;
          if (!bufferWrite && !textureUpload) return false;
          disposition = 'uncommitted-upload';
        }
      }
    }
    return disposition;
  }
  function privateTexture(key) {
    const entry = resources.get(key);
    if (!entry || entry.kind !== 'createTexture' || entry.pending || entry.pins ||
        entry.retirementRequested || entry.producerReleased || admittingFrame || preparationRecoveryRequired ||
        nativeConsumerRetirement || deviceDestroyRequested || active?.resourceSnapshot.has(key) ||
        pending?.resourceSnapshot.has(key) || retainedPreparationSnapshot?.has(key)) return null;
    return entry;
  }
  function privateMipmapsAfterMutation(buffers) {
    if (!buffers.length || !buffers.every(buffer => buffer.texturePreparation?.operation === 'mipmaps')) return false;
    return buffers.every(buffer => {
      const target = buffer.texturePreparation.texture?.[REF], entry = privateTexture(target);
      // A commit can drop the prior pending packet while this operation waits.
      // Its texture is still a world resource even after the final pin drops.
      if (!entry || entry.frameOwned ||
          stagedOperations.some(op => op.method === 'submit' && retainClosure(references(op)).has(target))) return false;
      // Resolve views and bind groups through the generation captured when
      // each was created. The producer's texture ID alone can survive a fork.
      const dependencies = snapshotResources(references(buffer.__remoteCommands));
      return dependencies.get(target) === entry; // drawCommandsCurrent also validates the filter's commands.
    });
  }
  function privateUploadMipmapBatch(op,key,entry) {
    return !entry.frameOwned&&op.args[0].length>0&&op.args[0].every(buffer=>{
      const scope=buffer.texturePreparation;
      return scope?.operation==='mipmaps'&&scope.texture?.[REF]===key&&
        snapshotResources(references(buffer.__remoteCommands)).get(key)===entry;
    });
  }
  // A fresh texture stays private until its owner publishes the material.
  // Keep its uploads and certified mip passes in order while unrelated work waits.
  async function orderPrivateTextureUpload(key) {
    const entry = privateTexture(key);
    if (!entry) return false;
    if (!stagedOperations.length) return entry.pixelUploadSubmitted === true;
    const uploads = [], retained = [];
    let pixelsOrdered = entry.pixelUploadSubmitted === true;
    for (const [i, op] of stagedOperations.entries()) {
      const target = op.method === 'writeTexture' ? op.args[0].texture :
        op.method === 'copyExternalImageToTexture' ? op.args[1].texture : null;
      if (target?.[REF] === key) {
        if (i < retainedPreparationOperationCount) return false;
        uploads.push(op);
        pixelsOrdered = true;
      } else {
        if (op.method === 'submit') {
          // A submission may observe a texture through a view or bind group.
          // Unclassified GPU work may also carry query or readback side effects.
          if (!op.args[0].every(buffer => validRemoteTexturePreparation(buffer, id => resources.get(id)))) return false;
          if (retainClosure(references(op)).has(key)) {
            if (i < retainedPreparationOperationCount || !pixelsOrdered || !privateUploadMipmapBatch(op,key,entry)) return false;
            uploads.push(op);
            continue;
          }
        } else if (!target && op.method !== 'writeBuffer') return false;
        retained.push(op);
      }
    }
    if (!uploads.length) return entry.pixelUploadSubmitted === true;
    // The serialized resource dispatcher owns this batch while an image upload
    // yields between regions. Keep unrelated staged writes in their original order.
    stagedOperations = retained;
    for (const [index, op] of uploads.entries()) {
      try {
        if (op.method === 'copyExternalImageToTexture') await uploadExternalImage(op);
        else {
          if (op.method === 'submit') {
            while (nativeMutationHold) await waitMutationSubmission();
            if (privateTexture(key)!==entry || !privateUploadMipmapBatch(op,key,entry))
              throw Error('Private texture generation changed before mipmap submission');
          }
          resourceJob(op.method, 'queue', () => applyQueue(op));
        }
      } catch (error) {
        closePreparationImages(uploads.slice(index + 1));
        throw error;
      }
    }

    return true;
  }
  function submitRetainedCpuPreparations(){
    if(!retainedPreparationSnapshot||!stagedOperations.length||pending||admittingFrame||nativeMutationHold||nativeConsumerRetirement||preparationRecoveryRequired)return false;
    const keys=new Set(),textures=new Set(),nonUniformKeys=new Set();
    for(const op of stagedOperations){
      if(op.method==='writeTexture'){
        const key=op.args[0].texture[REF],prior=retainedPreparationSnapshot.get(key);
        if(prior&&prior!==resources.get(key)||!copyablePublishedTexture(key)){metrics.retainedFenceBlock={method:op.method,key};return false;}textures.add(key);continue;
      }
      if(op.method!=='writeBuffer'){metrics.retainedFenceBlock={method:op.method};return false;}
      const key=op.args[0][REF],entry=resources.get(key),prior=retainedPreparationSnapshot.get(key);
      // New native generations can receive CPU uploads in place. A published
      // non-uniform generation still requires its explicit ownership protocol.
      const published=active?.resourceSnapshot?.get(key)===entry||pending?.resourceSnapshot?.get(key)===entry;
      if(!entry||entry.kind!=='createBuffer'||prior&&prior!==entry||!entry.uniformShadow&&published){metrics.retainedFenceBlock={key,uniform:!!entry?.uniformShadow,generation:entry?.generation,prior:prior?.generation};return false;}
      keys.add(key);if(!entry.uniformShadow)nonUniformKeys.add(key);
    }
    for(const key of keys)if(!forkPublishedBuffer(key))throw Error('Retained buffer preparation lost its copy-on-write owner');
    for(const key of textures)if(!forkPublishedTexture(key))throw Error('Retained texture preparation lost its copy-on-write owner');
    const operations=stagedOperations;stagedOperations=[];retainedPreparationOperationCount=0;
    for(const op of operations)applyQueue(op);
    const retained=retainedPreparationSnapshot;retainedPreparationSnapshot=null;releaseSnapshot(retained);
    metrics.retainedUniformUploads=(metrics.retainedUniformUploads||0)+operations.filter(op=>op.method==='writeBuffer'&&!nonUniformKeys.has(op.args[0][REF])).length;
    metrics.retainedNonUniformBufferUploads=(metrics.retainedNonUniformBufferUploads||0)+operations.filter(op=>op.method==='writeBuffer'&&nonUniformKeys.has(op.args[0][REF])).length;
    metrics.retainedTextureUploads=(metrics.retainedTextureUploads||0)+operations.filter(op=>op.method==='writeTexture').length;
    for(const entry of pendingRetirement)tryRetire(entry);
    return true;
  }
  function assertGateRuinRoute(packet,bindings,ref){
    if(ref.finishedStrike){
      if(bindings.some(binding=>binding.nativeAnimalCrop)||!routeControl.stationaryGateRuinCurrent(ref))
        throw Error('Stationary gate ruin lacks its completed strike');
      return;
    }
    const route=barrierRuinAnimalMotion(ref);
    if(!route)return;
    if(ref.home){
      if(!routeControl.gateRuinActiveHomeCurrent(ref))throw Error('Native gate ruin lacks its exact acquired Home');
      requireCenterRuinClocks(packet,bindings,{previous:ref.collapse.previous,home:ref.home,approach:route});
      return;
    }
    // At replacement the direct log has the acquired animal but starts after
    // Home19. Only the exact ruin witnessed in the held cut may use that proof.
    const restored=ref.approach&&recoveredGateRuin&&
      sameNativeWorldBoundary(ref.collapse.previous,recoveredGateRuin.collapse.previous);
    const retiredHomeCurrent=restored?matchesRecoveredGateRuinRetry(recoveredGateRuin,ref):
      !ref.approach||routeControl.gateRuinRetiredHomeCurrent(ref);
    if(ref.approach&&(!retiredHomeCurrent||
       ref.retiredHome&&bindings.some(binding=>binding.nativeHome)))
      throw Error('Native gate ruin lacks its exact retired Home');
    const old=active?.admittedClockBindings.filter(b=>b.nativeAnimalCrop)??[];
    const next=bindings.filter(b=>b.nativeAnimalCrop);
    const matches=b=>b.semantic==='relative'&&b.motionRecord?.matchesCenterRuinOwner(route);
    if(!active||!sameNativeWorldBoundary(frameBoundary(active),ref.collapse.previous)||!old.length||old.length!==next.length||
       old.some(b=>{
         const replacement=next.find(item=>item.id===b.id&&item.byteOffset===b.byteOffset);
         const source=active.resourceSnapshot.get(b.id),resource=packet.resourceSnapshot.get(b.id);
         return !matches(b)||!replacement||replacement.nativeClockKey!==b.nativeClockKey||
           replacement.resourceEnd!==b.resourceEnd||resource!==source&&(!source?.uniformSource||resource?.uniformSource!==source.uniformSource);
       }))throw Error('Native gate ruin lacks its exact acquired animal route clocks');
  }
  function assertRetainedGateRemoval(removal,bindings,options){
    const gateId=Number(removal.entityId.slice('structure-'.length));
    if(bindings.some(binding=>gateClockId(binding)===gateId))throw Error('Native gate removal still includes its motor clock');
    if(removal.proxies||removal.proxy)return;
    routeControl.retainRoutesAcrossGateRemoval(gateId,removal,bindings,options);
    if(options?.committing)removedGateClocks.add(gateId);
  }
  // Listing historical gate IDs never substitutes for the independent clocks
  // actually included in this retained frame's pinned resource snapshot.
  function assertTerminalGateClocks(reference,bindings){
    const source=reference?.sourceHome??reference?.sourceCarry;if(!source)return;
    for(const id of source.gateIds)if(!bindings.some(b=>!b.nativeRoute&&(b.nativeGate?.gateId===id&&nativeGateReferenceCovered(b.nativeGate,reference.worldBoundary)||isNativeStoppedGate(b.nativeStopped)&&b.nativeStopped.gateId===id&&nativeGateReferenceCovered({gateId:id,worldBoundary:b.nativeStopped.stop.worldBoundary},reference.worldBoundary))))
      throw Error(reference.sourceHome?'Native Home absence gate graphics are not prepared':'Native settlement gate graphics are not prepared');
  }
  function centerRuinSourceCurrent(ruin,status){
    return sameNativeWorldBoundary(ruin.previous,nativeWorldBoundary)&&
      ruin.intent===status.sequence&&ruin.initialClock===status.clock.clockSequence&&
      ruin.boundary.effectiveTime<=status.clock.committedThrough;
  }
  function solidWallRuinSourceCurrent(ref,status){
    const cut=ref.collapse;
    return ref.worldBoundary.effectiveTime===cut.at&&status.clock.committedThrough===cut.at&&
      status.clock.clockSequence===cut.clockSequence&&status.sequence===ref.sourceControlSequence&&
      sameNativeWorldBoundary(cut.previous,nativeWorldBoundary);
  }

  function protectedShieldStrikeClock(bindings,proof){
    const native=bindings.filter(binding=>binding.nativeClockKey);
    return native.length>0&&native.every(binding=>binding.nativeAnimalCrop?.kind===27&&
      binding.semantic==='relative'&&binding.motionRecord?.matchesCenterRuinOwner(proof));
  }
  function validatePreparedWorldBoundary(packet){
    const boundary=copyNativeWorldBoundary(packet.metadata?.nativeWorldBoundary??null),status=routeControl?.status(),clock=packet.metadata?.clock;
    // Keep the rejection fatal. Report the first failed prerequisite from this
    // snapshot, before a replacement Draw can advance its control clock.
    let reason;
    if(!worldBoundaryRequired)reason='boundary protocol inactive';
    else if(!status?.clock)reason='missing control clock';
    else if(!clock)reason='missing frame clock';
    else if(!boundary)reason='missing proposal';
    else if(boundary.authorityEpoch!==status.authorityEpoch)reason='authority epoch mismatch';
    else if(boundary.nativeSession!==status.clock.nativeSession)reason='native session mismatch';
    else if(boundary.effectiveTime>status.clock.committedThrough)reason=`proposal ${boundary.effectiveTime} after committed time ${status.clock.committedThrough}`;
    else if(nativeWorldBoundary&&boundary.ticket<=nativeWorldBoundary.ticket)reason=`ticket ${boundary.ticket} not newer than ${nativeWorldBoundary.ticket}`;
    else if(clock.safeUntil<boundary.effectiveTime)reason=`frame coverage ends at ${clock.safeUntil} before proposal ${boundary.effectiveTime}`;
    else if(clock.elapsed>boundary.effectiveTime)reason=`frame time ${clock.elapsed} after proposal ${boundary.effectiveTime}`;
    if(reason)throw Error('Prepared frame requires a new native world proposal boundary and covering resources ('+reason+')');
    if(packet.metadata.preparedShieldCropStop){
      const stop=copyNativeShieldCropStop(packet.metadata.preparedShieldCropStop);
      if(packet.metadata.preparedCenterRuin||Object.keys(packet.metadata).some(key=>key.endsWith('Template'))||
         !sameNativeWorldBoundary(stop.worldBoundary,boundary)||!routeControl.shieldCropStopCurrent(stop))
        throw Error('Invalid retained Shield crop stop');
      packet.metadata.preparedShieldCropStop=stop;
    }
    if(packet.metadata.preparedShieldCropExpiry){
      const proof=copyNativeShieldCropExpiry(packet.metadata.preparedShieldCropExpiry);
      if(packet.metadata.preparedCenterRuin||packet.metadata.preparedShieldCropStop||Object.keys(packet.metadata).some(key=>key.endsWith('Template'))||
         !sameNativeWorldBoundary(proof.worldBoundary,boundary)||!routeControl.shieldCropExpirySource(proof))
        throw Error('Invalid retained Shield expiry after a crop strike');
      packet.metadata.preparedShieldCropExpiry=proof;
    }
    if(packet.metadata.preparedWorkdayShield){
      const cut=workdaySource(packet.metadata.preparedWorkdayShield),end=workdayShieldEnd(cut),rate=workdayShieldRate(cut);
      const segment=clock.segments?.[0];
      if(packet.metadata.preparedCenterRuin||packet.metadata.preparedShieldCropStop||packet.metadata.preparedShieldCropExpiry||
         Object.keys(packet.metadata).some(key=>key.endsWith('Template'))||!sameNativeWorldBoundary(cut.boundary,boundary)||
         clock.elapsed!==boundary.effectiveTime||clock.safeUntil!==end||clock.paused!==false||clock.segments?.length!==1||
         segment?.start!==clock.elapsed||segment.end!==end||segment.rate!==rate||segment.realDuration!==(end-clock.elapsed)/rate||
         cut.guardian&&!routeControl.shieldCropExpirySource(cut.guardian)?.retired())
        throw Error('Prepared Shield clock differs from its reserved substep');
      packet.metadata.preparedWorkdayShield=cut;
    }
    if(packet.metadata.preparedCenterRuin){
      const ruin=centerSource(packet.metadata.preparedCenterRuin);
      if(Object.keys(packet.metadata).some(key=>key.endsWith('Template'))||
         !sameNativeWorldBoundary(ruin.boundary,boundary)||!centerRuinSourceCurrent(ruin,status)||
         packet.metadata.clock.elapsed!==ruin.boundary.effectiveTime||packet.metadata.clock.safeUntil!==ruin.end)
        throw Error('Invalid retained center ruin source');
    }
    if([packet.metadata.nativeAnimalCropTemplate,packet.metadata.nativeBarrierAdditionTemplate,packet.metadata.nativeTaskRouteStopTemplate,packet.metadata.nativeFarmArrivalStopTemplate,packet.metadata.nativeIdleStrollStopTemplate,packet.metadata.nativeTaskStartTemplate,packet.metadata.nativeResumeTemplate,packet.metadata.nativeTaskActionTemplate,packet.metadata.nativeTaskConsequenceTemplate,packet.metadata.nativeTaskSettlementTemplate,packet.metadata.nativeInitialIdleBodyTemplate,packet.metadata.nativeIdleCycleTemplate,packet.metadata.nativeIdleStrollTemplate,packet.metadata.nativeFarmArrivalTemplate,packet.metadata.nativeHomeRouteTemplate,packet.metadata.nativeHomeArrivalTemplate].filter(Boolean).length>1)throw Error('Conflicting native prepared templates');
    if(packet.metadata.nativeIdleStrollStopTemplate){const ref=copyNativeIdleStrollStopReference(packet.metadata.nativeIdleStrollStopTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native moving stop template');routeControl.admitStrollStop(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeTaskRouteStopTemplate){
      const ref=copyNativeTaskRouteStopReference(packet.metadata.nativeTaskRouteStopTemplate);
      if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native Task stop template');
      routeControl.admitTaskRouteStop(ref,{preparingWorldBoundary:boundary});
    }
    if(packet.metadata.nativeBarrierAdditionTemplate){
      const ref=copyNativeBarrierAdditionReference(packet.metadata.nativeBarrierAdditionTemplate);
      if(!sameNativeWorldBoundary(ref.worldBoundary,boundary)||ref.collapse&&(!solidWallRuinSourceCurrent(ref,status)||
         clock.elapsed!==ref.collapse.at||clock.safeUntil!==ref.collapse.end))
        throw Error('Invalid native solid addition template');
      if(ref.collapse?.rate===5){
        const segment=clock.segments?.[0],{at,end,rate}=ref.collapse;
        if(clock.paused!==false||clock.segments?.length!==1||segment?.start!==at||
           segment.end!==end||segment.rate!==rate||segment.realDuration!==(end-at)/rate)
          throw Error('Prepared wall ruin clock differs from its reserved substep');
      }
    }
    if(packet.metadata.nativeFarmArrivalStopTemplate){const ref=copyNativeFarmArrivalStopReference(packet.metadata.nativeFarmArrivalStopTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native Farm stop template');routeControl.admitFarmArrivalStop(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeInitialIdleBodyTemplate){const ref=copyNativeInitialIdleBodyReference(packet.metadata.nativeInitialIdleBodyTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native initial Idle body template');routeControl.admitInitialIdleBody(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeIdleCycleTemplate){const ref=packet.metadata.nativeIdleCycleTemplate=copyNativeIdleCycleReference(packet.metadata.nativeIdleCycleTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native Idle cycle template');routeControl.admitIdleCycle(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeTaskSettlementTemplate){const ref=packet.metadata.nativeTaskSettlementTemplate=copyNativeTaskSettlementReference(packet.metadata.nativeTaskSettlementTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native settlement template');assertTerminalGateClocks(ref,Array.from(clockBindings.values()).filter(b=>resources.has(b.id)));routeControl.admitSettlement(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeHomeArrivalTemplate){const ref=copyNativeHomeArrivalReference(packet.metadata.nativeHomeArrivalTemplate);assertTerminalGateClocks(ref,Array.from(clockBindings.values()).filter(b=>resources.has(b.id)));if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native Home absence template');packet.preparedHomeArrivalLease=routeControl.admitHomeArrival(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeIdleStrollTemplate){const ref=copyNativeIdleStrollReference(packet.metadata.nativeIdleStrollTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native Idle stroll template');routeControl.admitStroll(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.encounterRetreatDraft&&!packet.metadata.nativeAnimalCropTemplate)throw Error('Encounter draft lacks its retained animal template');
    if(packet.metadata.nativeAnimalCropTemplate){
      const ref=packet.metadata.nativeAnimalCropTemplate;
      if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native crop frame boundary');
      routeControl.admitAnimalCrop(ref,{preparingWorldBoundary:boundary,encounterRetreatDraft:packet.metadata.encounterRetreatDraft});
    }
    if(packet.metadata.nativeFarmArrivalTemplate){const ref=copyNativeFarmArrivalRouteReference(packet.metadata.nativeFarmArrivalTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native farm arrival template');routeControl.admitFarmArrival(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeHomeRouteTemplate){const ref=copyNativeHomeRouteReference(packet.metadata.nativeHomeRouteTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native Home template');routeControl.admitHome(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeTaskConsequenceTemplate){const ref=packet.metadata.nativeTaskConsequenceTemplate=copyNativeTaskConsequenceReference(packet.metadata.nativeTaskConsequenceTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native consequence template');routeControl.admitConsequence(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeTaskActionTemplate){const ref=packet.metadata.nativeTaskActionTemplate=copyNativeTaskActionReference(packet.metadata.nativeTaskActionTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid native action template');routeControl.admitAction(ref,{preparingWorldBoundary:boundary});}
    if(packet.metadata.nativeTaskStartTemplate){const ref=copyNativeTaskStartReference(packet.metadata.nativeTaskStartTemplate);if(packet.metadata.nativeResumeTemplate||!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid first-task template');}
    if(packet.metadata.nativeResumeTemplate){const ref=copyNativeResumeReference(packet.metadata.nativeResumeTemplate);if(!sameNativeWorldBoundary(ref.worldBoundary,boundary))throw Error('Invalid deferred native resume template');}
    return boundary;
  }
  function centerRuinReplacesClock(ruin,binding){
    return binding.motionRecord?.relinquishedWaveApproach?.(ruin)||
      ruin.finishedStrikes?.some(row=>binding.motionRecord?.matchesCenterRuinPriorStrike?.(row))||
      ruin.pendingRoutes?.some(request=>request.actorId===binding.nativeAnimalCrop?.actorId&&
        binding.motionRecord?.hasPendingCropSuccessor?.(ruin.boundary.effectiveTime,request.requestSequence));
  }
  function requireCenterRuinClocks(packet,bindings,ruin,{committing=false}={}){
    if(ruin?.retreatPeers){
      if(!routeControl.centerRuinStationaryMembersCurrent(ruin))throw Error('Center ruin lacks its exact stationary wave census');
      const owners=centerRuinAnimalOwners(ruin);
      const revoked=new Set(centerRuinClockRevocations(ruin).map(owner=>owner.reference.actorId));
      const source=active?.admittedClockBindings.filter(binding=>binding.nativeAnimalCrop&&!centerRuinReplacesClock(ruin,binding)&&
        (!binding.motionRecord?.completedCohortRetreatAt?.(ruin.boundary.effectiveTime)||
          owners.some(owner=>owner.reference.actorId===binding.nativeAnimalCrop.actorId)))??[];
      const retained=source.filter(binding=>!revoked.has(binding.nativeAnimalCrop.actorId));
      const next=bindings.filter(b=>b.nativeAnimalCrop),matches=(binding,owner)=>
        binding.semantic==='relative'&&binding.motionRecord?.matchesCenterRuinOwner(owner);
      if(!active||!sameNativeWorldBoundary(frameBoundary(active),ruin.previous)||retained.length!==next.length||
         !owners.length&&bindings.some(binding=>binding.nativeClockKey)||
         owners.some(owner=>!source.some(binding=>{
           if(!committing||!revoked.has(owner.reference.actorId))return matches(binding,owner);
           if(binding.semantic!=='relative')return false;
           return owner.reference.kind===27?binding.motionRecord?.matchesCenterRuinStrikeCompletion(owner,ruin.end,ruin.intent):
             binding.motionRecord?.matchesCenterRuinRetirement(owner,ruin.end,ruin.intent);
         }))||
         retained.some(old=>{
           const replacement=next.find(b=>b.id===old.id&&b.byteOffset===old.byteOffset);
           const oldBuffer=active.resourceSnapshot.get(old.id),newBuffer=packet.resourceSnapshot.get(old.id);
           return !replacement||replacement.nativeClockKey!==old.nativeClockKey||replacement.resourceEnd!==old.resourceEnd||
             !owners.some(owner=>matches(old,owner))||!sameNativeAnimalCropReference(old.nativeAnimalCrop,replacement.nativeAnimalCrop)||
             oldBuffer!==newBuffer&&(!oldBuffer?.uniformSource||oldBuffer.uniformSource!==newBuffer?.uniformSource);
         }))throw Error('Center ruin lacks its acquired wave retreat clocks');
      return;
    }
    const home=ruin?.home,refuge=ruin?.refuge,gateIds=home?.gateIds??ruin?.retainedGateIds;
    if(!gateIds&&!refuge)return;
    const animal=(home||refuge)&&(ruin.retreat??ruin.approach??ruin.strike);
    const missing=()=>Error(home?'Center ruin lacks its acquired animal, Home or crossing clocks':
      refuge?'Center ruin lacks its acquired animal clock or Home retirement':'Center ruin lacks its acquired motor clocks');
    if(!active||!sameNativeWorldBoundary(frameBoundary(active),ruin.previous))throw missing();
    if(refuge&&(!routeControl.centerRuinRefugeCurrent(refuge)||
       includesRecoveredWorkerClock(bindings,refuge.reference.actorId)||
       includesRecoveredWorkerClock(active.admittedClockBindings,refuge.reference.actorId)))throw missing();
    const required=b=>b.nativeGate||home&&b.nativeHome||animal&&b.nativeAnimalCrop;
    const retained=new Map(bindings.filter(required).map(b=>[`${b.id}:${b.byteOffset}`,b]));
    const expected=new Set(gateIds),seen=new Set(),gateWorld=home?.preparedReference.worldBoundary??ruin.previous;
    let hasHome=false,hasAnimal=false;
    for(const old of active.admittedClockBindings){
      if(!required(old))continue;
      const id=old.nativeGate?.gateId,key=`${old.id}:${old.byteOffset}`,next=retained.get(key),live=clockBindings.get(key);
      const source=active.resourceSnapshot.get(old.id),resource=packet.resourceSnapshot.get(old.id);
      const relative=old.semantic==='relative';
      const homePhase=old.nativeHome&&old.semantic==='origin-modulo'&&old.period===next?.period&&old.period===live?.period;
      if(!(relative||homePhase)||
         !next||next.nativeClockKey!==old.nativeClockKey||live?.nativeClockKey!==old.nativeClockKey||
         next.resourceEnd!==old.resourceEnd||live.resourceEnd!==old.resourceEnd||
         resource!==source&&(!source?.uniformSource||resource?.uniformSource!==source.uniformSource))throw missing();
      if(old.nativeGate){
        // A replacement rebuilds Home's gate program at the acquired epoch.
        const matchesOrigin=sameNativeWorldBoundary(old.nativeGate.worldBoundary,gateWorld)||
          home&&recoveryGateMatches(old,id,home.reference.worldBoundary);
        if(!expected.has(id)||!matchesOrigin)throw missing();
        seen.add(id);
      }else if(old.nativeHome){
        if(!nativeHomeRouteAttestationCovers(home,old.nativeHome)||!old.motionRecord?.isCurrent()||old.routeRecord?.assignmentSequence!==home.assignmentSequence)throw missing();
        hasHome||=relative;
      }else{
        if(!old.motionRecord?.matchesCenterRuinOwner(animal))throw missing();
        hasAnimal=true;
      }
      retained.delete(key);
    }
    if(retained.size||seen.size!==expected.size||home&&!hasHome||animal&&!hasAnimal)throw missing();
  }
  function admitClockBindings(packet,preparing=false){
    // Retained uploads may still write a retired route's uniform. Only a
    // submitted command can use an animal or Home clock in this frame.
    const preparedBindings=(packet.preparedClockBindings??Array.from(clockBindings.values())).filter(binding=>
      packet.resourceSnapshot.has(binding.id)&&(!(binding.nativeAnimalCrop||binding.nativeHome)||packet.submittedClockBuffers.has(binding.id)));
    if(preparing)requireCenterRuinClocks(packet,preparedBindings,packet.metadata.preparedCenterRuin);
    if(preparing&&packet.metadata.preparedGateIdleCycle!==undefined){
      const proof=packet.metadata.preparedGateIdleCycle=copyNativeIdleCycleAttestation(packet.metadata.preparedGateIdleCycle),idle=proof.reference;
      const boundary=frameBoundary(packet),gateIds=packet.metadata.preparedGateMotorIds;
      const kept=preparedBindings.filter(binding=>nativeIdleCycleAttestationCovers(proof,binding.nativeIdleCycle));
      const owner=routeControl.admitIdleCycle(idle);
      if(!Array.isArray(gateIds)||!gateIds.length||!nativeWorldBoundaryCovers(boundary,idle.worldBoundary)||
         boundary.ticket===idle.worldBoundary.ticket||owner.idleCycleRecord?.cycleSequence!==proof.cycleSequence||
         !kept.some(binding=>binding.semantic==='relative')||
         !gateIds.every(id=>preparedBindings.some(binding=>recoveryGateMatches(binding,id,boundary)))||
         preparedBindings.some(binding=>binding.nativeClockKey&&!kept.includes(binding)&&
           !gateIds.some(id=>recoveryGateMatches(binding,id,boundary))))
        throw Error('Closing motor preparation lacks its retained Idle cycle and gates');
    }
    if(recovered) {
      const motors=recovered.gateMotion??recovered.ruinMotors;
      const requiredGate=(b,gate)=>recoveryGateMatches(b,gate.gateId,gate.worldBoundary)&&
        b.resourceEnd===nativeClockResourceEnd(gate.startTime,gate.endTime);
      const liveTaskGate=(binding,stop)=>{
        const gateId=binding.nativeGate?.gateId;
        return stop.cancellation&&!stop.removal&&stop.settledGates?.some(gate=>gate.gateId===gateId&&gate.opening===1)&&
          recovered.members.some(({profile,ref,gateIds})=>profile.kind===14&&gateIds.includes(gateId)&&
            recoveryGateMatches(binding,gateId,ref.worldBoundary)&&binding.epoch===ref.worldBoundary.effectiveTime&&
            binding.resourceEnd===nativeClockResourceEnd(binding.epoch,ref.endTime));
      };
      const missingRuinMotors=motors&&(!motors.gates.every(gate=>preparedBindings.some(b=>requiredGate(b,gate)))||
        preparedBindings.some(b=>b.nativeGate&&!motors.gates.some(gate=>requiredGate(b,gate))));
      const missing=recovered.members.find(({profile,ref,gateIds,proof})=>{
        const stopped=!!profile.stopProjectionMatches,epoch=stopped?ref.epoch:ref.worldBoundary.effectiveTime;
        if(stopped&&(!preparedBindings.some(b=>recoveryBindingMatches(b,profile,ref)&&b.epoch===epoch)||
           stopFields.some(field=>!preparedBindings.some(b=>b.semantic==='stop-value'&&b.stopField===field&&b.epoch===epoch&&
             profile.sameReference(b.nativeStopped,ref)))))return true;
        const predecessor=proof.stroll??proof.farm??proof.task??proof.carry;
        if(stopped&&predecessor){
          const stoppedGates=recoveredStoppedGates(proof);
          if(stoppedGates.some(gate=>!preparedBindings.some(binding=>nativeStoppedGateClockMatches(binding,gate,proof.proof.preparedReference)))||
             preparedBindings.some(binding=>predecessor.gateIds.includes(binding.nativeGate?.gateId)&&!liveTaskGate(binding,proof)))return true;
        }
        const end=stopped?Number.MAX_SAFE_INTEGER:[15,17,20,21].includes(profile.kind)?undefined:profile.kind===27?ref.endTime:nativeClockResourceEnd(epoch,ref.endTime);
        return !preparedBindings.some(b=>recoveryBindingMatches(b,profile,ref)&&b.epoch===epoch&&b.resourceEnd===end)||
          profile.kind===21&&ref.sourceCycleSequence!==0&&!preparedBindings.some(b=>recoveredIdleOffsetMatches(b,ref)&&b.epoch===epoch)||
          profile.kind===21&&recovered.pendingWorkers?.version===5&&[ref.durations.rest,ref.durations.watch].some(period=>
            !preparedBindings.some(b=>recoveredIdleOffsetMatches(b,ref)&&b.epoch===epoch&&b.period===period))||
          !gateIds.every(id=>preparedBindings.some(b=>recoveryGateMatches(b,id,ref.worldBoundary)&&
            b.resourceEnd===nativeClockResourceEnd(b.epoch,ref.endTime)));
      });
      const gateFinish=recovered.pendingGateRuin??recovered.retainedFixedGate?.binding.reference??recovered.pendingGateApproach;
      const missingFinishedBodies=!matchesRecoveredCropWaveFinishedBodies(packet.metadata.recoveredFinishedCropBodies,
        recoveredCropWaveFinishedBodies(recovered.cropWave,gateFinish));
      const stationaryWave=requiresStationaryCropWaveProof(recovered.cropWave);
      const missingWallRepair=recoveredWallRepairs(recovered.repairedWall).map(recoveredWallRepairDeclaration).filter(Boolean).some(wall=>
        !preparedBindings.some(binding=>binding.nativeRestoredWallRepair&&
          restoredWallRepairKey(binding.nativeRestoredWallRepair)===restoredWallRepairKey(wall.reference)));
      if(preparing||missingFinishedBodies||gateFinish?.finishedStrike&&preparedBindings.some(binding=>binding.nativeAnimalCrop)||
         !sameNativeWorldBoundary(packet.metadata.nativeWorldBoundary,nativeWorldBoundary)||
         recovered.sharedWorkerGate&&preparedBindings.some(b=>b.nativeGate?.gateId===recovered.sharedWorkerGate.gateId&&
           (!recoveryGateMatches(b,recovered.sharedWorkerGate.gateId,recovered.sharedWorkerGate.worldBoundary)||
            b.resourceEnd!==recovered.sharedWorkerGate.resourceEnd))||
         recovered.removedGateId&&preparedBindings.some(gateClockRemoved)||
         packet.metadata.clock?.elapsed!==recovered.at||packet.metadata.clock?.safeUntil!==recovered.at||
          recovered.gateMotion?.pendingApproach&&(!samePendingAnimalCrop(packet.metadata.recoveredPendingNightApproach,recovered.gateMotion.pendingApproach)||
            preparedBindings.some(binding=>binding.nativeClockKey&&!binding.nativeGate||binding.nativeBarrierAddition||binding.nativeRestoredWallRepair))||
         recovered.cropWave&&preparedBindings.some(binding=>binding.nativeClockKey&&
           !recovered.members.some(({profile,ref})=>recoveryBindingMatches(binding,profile,ref)))||
         !matchesStationaryCropWaveRecovery(packet.metadata.recoveredStationaryCropWave,recovered.cropWave,nativeWorldBoundary)||
         stationaryWave&&preparedBindings.some(binding=>binding.nativeBarrierAddition||binding.nativeRestoredWallRepair)||
         recovered.pendingFlight&&(!samePendingFlightRecovery(packet.metadata.recoveredPendingFlight,recovered.pendingFlight)||
           preparedBindings.some(binding=>binding.nativeClockKey||binding.nativeBarrierAddition||binding.nativeRestoredWallRepair))||
         recovered.pendingGateMotion&&(!matchesPendingGateDraw(packet.metadata.recoveredPendingGateMotion,recovered.pendingGateMotion)||
           preparedBindings.some(binding=>binding.nativeBarrierAddition||binding.nativeRestoredWallRepair||binding.nativeClockKey&&
             !recovered.members.some(({proof})=>nativeIdleCycleAttestationCovers(proof,binding.nativeIdleCycle))))||
         recovered.pendingWorkers&&(!samePendingWorkerRecovery(packet.metadata.recoveredPendingWorkers,recovered.pendingWorkers)||
           preparedBindings.some(binding=>binding.nativeBarrierAddition||binding.nativeRestoredWallRepair||binding.nativeClockKey&&
             !recovered.members.some(({profile,ref,gateIds})=>recoveryBindingMatches(binding,profile,ref)||
               recovered.pendingWorkers.version===5&&profile.kind===21&&binding.epoch===ref.worldBoundary.effectiveTime&&
                 (recoveredIdleOffsetMatches(binding,ref)||binding.semantic==='idle-cycle-watch-knot'&&sameNativeIdleCycleReference(binding.nativeIdleCycle,ref))||
               binding.semantic==='origin-modulo'&&binding.epoch===ref.worldBoundary.effectiveTime&&
                 profile.sameReference(binding[profile.clockField],ref)||
               gateIds.some(id=>recoveryGateMatches(binding,id,ref.worldBoundary)))))||
         recovered.guardianFall&&(!sameRecoveredGuardianFall(packet.metadata.recoveredGuardianFall,recovered.guardianFall)||
           !recoveredGuardianPoseUniforms(packet.metadata.guardianPoseWitness,recovered.guardianFall.pose.bones.length)||
           preparedBindings.some(binding=>binding.nativeClockKey||binding.nativeBarrierAddition||binding.nativeRestoredWallRepair))||
         recovered.refuge&&includesRecoveredWorkerClock(preparedBindings,recovered.refuge.reference.actorId)||
         recovered.refugeGates&&(!recoveredGateOpeningUniforms(packet.metadata.recoveredRefugeGateWitness,recovered.refugeGates)||
           preparedBindings.some(binding=>binding.nativeClockKey||binding.nativeBarrierAddition||binding.nativeRestoredWallRepair))||
         recovered.encounter&&(!sameRecoveredEncounter(packet.metadata.recoveredEncounterFall,recovered.encounter)||
           preparedBindings.some(({nativeHome,nativeRoute})=>
             (nativeHome?.actorId??nativeRoute?.actorId)===recovered.encounter.workerId))||
         missingRuinMotors||missingWallRepair||missing)
        throw Object.assign(Error('Replacement requires its bound worker clock at the loss cut'),
           {code:missingRuinMotors||missingFinishedBodies||recovered.pendingFlight||recovered.pendingGateMotion||recovered.gateMotion?.pendingApproach||recovered.pendingWorkers||recovered.guardianFall||recovered.refugeGates||stationaryWave?
            'native-route-admission-obsolete':(missing??recovered.members[0])?.profile.obsoleteCode});
      for(const member of recovered.members)if(member.install){member.install();member.install=null;}
    }
    assertTerminalGateClocks(packet.metadata.nativeHomeArrivalTemplate??packet.metadata.nativeTaskSettlementTemplate,preparedBindings);
    const removedGate=packet.metadata.nativeBarrierAdditionTemplate?.removal;
    if(preparedBindings.some(gateClockRemoved))throw Object.assign(Error('Native gate motor was retired'),{code:'native-route-admission-obsolete'});
    if(removedGate&&preparing){
      assertRetainedGateRemoval(removedGate,preparedBindings);
      assertGateRuinRoute(packet,preparedBindings,packet.metadata.nativeBarrierAdditionTemplate);
    }
    if(preparing&&packet.metadata.nativeHomeArrivalTemplate){if(!packet.preparedHomeArrivalLease?.isPrepared())throw Error('Native Home absence lost its current source');const actor=packet.metadata.nativeHomeArrivalTemplate.actorId;if(preparedBindings.some(binding=>binding.nativeHome?.actorId===actor||binding.nativeRoute?.actorId===actor))throw Error('Native Home absence still includes its actor clock');}
    // One synchronous admission pass can share a lease for equal Host-owned
    // binding identities. This map never survives a yield or control event.
    const leases=new Map();
    // References and keys were copied/validated by this Host. Reuse only the
    // same predicate over the same key in this synchronous admission pass.
    // Never retain these results across READY, a control event or a yield.
    const checkedMotion=new Map();
    const checkMotion=(binding,predicate,check)=>{
      if(!binding.nativeClockKey)return check();
      const key=predicate+':'+binding.nativeClockKey;
      if(!checkedMotion.has(key))checkedMotion.set(key,check());
      return checkedMotion.get(key);
    };
    const admitMotion=(binding,method,reference)=>{
      const key=binding.nativeClockKey?method+':'+binding.nativeClockKey:null;
      if(key&&leases.has(key))return leases.get(key);
      const lease=routeControl[method](reference,{preparingWorldBoundary:preparing?packet.metadata.nativeWorldBoundary:null,...(preparing&&method==='admitAnimalCrop'?{encounterRetreatDraft:packet.metadata.encounterRetreatDraft}:{})});
      if(key)leases.set(key,lease);return lease;
    };
    packet.admittedBarrierClockCoverageEnd=null;packet.admittedRestoredRepairCoverageEnd=null;
    return preparedBindings.map(original=>{let binding=original;
      if(binding.nativeRestoredWallRepair){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired)throw Error('Restored wall Repair requires its causal baseline');
        const record=routeControl.admitRestoredWallRepair(binding.nativeRestoredWallRepair);if(packet.metadata.clock.elapsed<record.declaration.restoredAt)throw Error('Restored wall Repair packet precedes its declaration');
        packet.admittedRestoredRepairCoverageEnd=Math.max(packet.admittedRestoredRepairCoverageEnd??0,record.end);return {...binding,restoredRepairRecord:record};
      }
      if(binding.nativeBarrierAddition){
        const ref=binding.nativeBarrierAddition,proof=binding.barrierOrigin?.proof,boundary=proof?.reference.worldBoundary;
        const covered=b=>b&&boundary&&b.authorityEpoch===boundary.authorityEpoch&&b.nativeSession===boundary.nativeSession&&b.ticket>=boundary.ticket&&b.effectiveTime>=boundary.effectiveTime;
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired)throw Error('Native solid Repair requires its causal world');
        if(proof){if(!sameNativeBarrierAdditionReference(proof.preparedReference,ref)||!covered(packet.admittedWorldBoundary??packet.metadata.nativeWorldBoundary)||!covered(nativeWorldBoundary))throw Error('Native solid Repair lost its acquired origin');packet.admittedBarrierClockCoverageEnd=Math.max(packet.admittedBarrierClockCoverageEnd??0,boundary.effectiveTime+WALL_REPAIR_DURATION);}
        else if(!preparing||!sameNativeBarrierAdditionReference(ref,packet.metadata.nativeBarrierAdditionTemplate))throw Error('Native solid Repair lacks its acquired origin');
        return binding;
      }
      if(binding.nativeInitialIdleBody){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeInitialIdleBodyReferenceCovered(binding.nativeInitialIdleBody,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeInitialIdleBodyReferenceCovered(binding.nativeInitialIdleBody,nativeWorldBoundary))throw Error('Native initial Idle body requires its applied world and causal clock');
        const motionRecord=admitMotion(original,'admitInitialIdleBody',binding.nativeInitialIdleBody);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeInitialIdleBodyReference(binding.nativeInitialIdleBody,packet.metadata.nativeInitialIdleBodyTemplate)))throw Error('Pending settlement clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeInitialIdleBody.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native initial Idle body');
        return {...binding,motionRecord,initialIdleBodyRecord:motionRecord.initialIdleBodyRecord};
      }
      if(binding.nativeIdleCycle){
        if(binding.semantic==='idle-offset'&&!checkMotion(original,'relative-clock',()=>preparedBindings.some(b=>b.semantic==='relative'&&b.nativeIdleCycle&&sameNativeIdleCycleReference(b.nativeIdleCycle,binding.nativeIdleCycle)&&b.resourceEnd===undefined)))throw Error('Native Idle cycle phase requires its submitted physical clock');
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeIdleCycleReferenceCovered(binding.nativeIdleCycle,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeIdleCycleReferenceCovered(binding.nativeIdleCycle,nativeWorldBoundary))throw Error('Native Idle cycle requires its applied world and causal clock');
        const motionRecord=admitMotion(original,'admitIdleCycle',binding.nativeIdleCycle);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeIdleCycleReference(binding.nativeIdleCycle,packet.metadata.nativeIdleCycleTemplate)))throw Error('Pending settlement clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeIdleCycle.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native Idle cycle');
        return {...binding,motionRecord,idleCycleRecord:motionRecord.idleCycleRecord,idleCycleWatchKnot:nativeIdleCycleWatchKnot(binding.nativeIdleCycle,motionRecord.executionEpoch??binding.epoch)};
      }
      if(binding.nativeSettlement){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeTaskSettlementReferenceCovered(binding.nativeSettlement,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeTaskSettlementReferenceCovered(binding.nativeSettlement,nativeWorldBoundary))throw Error('Native settlement requires its applied world and causal clock');
        const motionRecord=admitMotion(original,'admitSettlement',binding.nativeSettlement);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeTaskSettlementReference(binding.nativeSettlement,packet.metadata.nativeTaskSettlementTemplate)))throw Error('Pending settlement clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeSettlement.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native settlement');
        return {...binding,motionRecord,settlementRecord:motionRecord.settlementRecord};
      }
      if(binding.nativeAction){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeTaskActionReferenceCovered(binding.nativeAction,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeTaskActionReferenceCovered(binding.nativeAction,nativeWorldBoundary))throw Error('Native action requires its applied world and causal clock');
        const motionRecord=admitMotion(original,'admitAction',binding.nativeAction);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeTaskActionReference(binding.nativeAction,packet.metadata.nativeTaskActionTemplate)))throw Error('Pending action clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeAction.startTime)throw Error('Prepared clock does not cover native action');
        return {...binding,motionRecord,actionRecord:motionRecord.actionRecord};
      }
      if(binding.nativeStopped){
        const ref=binding.nativeStopped.stop,boundary=packet.metadata?.nativeWorldBoundary,gate=isNativeStoppedGate(binding.nativeStopped),
          farm=ref.kind==='native-farm-arrival-stop-reference',task=ref.kind==='native-task-route-stop-reference';
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!boundary||boundary.authorityEpoch!==ref.worldBoundary.authorityEpoch||boundary.nativeSession!==ref.worldBoundary.nativeSession||boundary.ticket<ref.worldBoundary.ticket||boundary.effectiveTime<ref.worldBoundary.effectiveTime)throw Error('Native stopped body requires its causal world');
        // The acquired scalar belongs to this existing physical binding, not to
        // the stopped actor's later lifetime. No cache outside that owner.
        const frozen=gate?clockBindings.get(`${binding.id}:${binding.byteOffset}`)?.stoppedGateProjection:null;
        if(frozen){
          if(JSON.stringify(frozen.selector)!==JSON.stringify(binding.nativeStopped)||!nativeGateReferenceCovered({gateId:binding.nativeStopped.gateId,worldBoundary:frozen.worldBoundary},boundary))throw Error('Native stopped motor belongs to another acquired world');
          return {...binding,motionRecord:retainedStoppedGateRecord(binding,frozen)};
        }
        const motionRecord=routeControl[gate?'admitStoppedGate':task?'admitTaskRouteStoppedBody':farm?'admitFarmArrivalStoppedBody':'admitStoppedBody'](binding.nativeStopped,{preparingWorldBoundary:preparing?boundary:null});
        if(preparing&&!motionRecord.isCurrent()&&!(task?sameNativeTaskRouteStopReference:farm?sameNativeFarmArrivalStopReference:sameNativeIdleStrollStopReference)(ref,packet.metadata[task?'nativeTaskRouteStopTemplate':farm?'nativeFarmArrivalStopTemplate':'nativeIdleStrollStopTemplate']))throw Error('Native stopped body differs from its prepared template');
        if(!preparing&&!motionRecord.isCurrent())throw Error('Native stopped body lacks its final projection');
        return {...binding,motionRecord};
      }
      if(binding.nativeStroll){
        if(binding.semantic==='idle-offset'&&!checkMotion(original,'relative-clock',()=>preparedBindings.some(b=>b.semantic==='relative'&&b.nativeStroll&&sameNativeIdleStrollReference(b.nativeStroll,binding.nativeStroll)&&b.resourceEnd===nativeClockResourceEnd(binding.epoch,binding.nativeStroll.endTime))))throw Error('Native Stroll Idle phase requires its terminal decoder clock');
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeIdleStrollReferenceCovered(binding.nativeStroll,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeIdleStrollReferenceCovered(binding.nativeStroll,nativeWorldBoundary))throw Error('Native Idle stroll requires its exact template and causal world');
        const motionRecord=admitMotion(original,'admitStroll',binding.nativeStroll);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeIdleStrollReference(binding.nativeStroll,packet.metadata.nativeIdleStrollTemplate)))throw Error('Pending Idle stroll clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeStroll.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native Idle stroll');
        if(!preparing&&!motionRecord.isCurrent())throw Error('Native Idle stroll lacks its installed association');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord,executionEpoch:motionRecord.executionEpoch}:{})};
      }
      if(binding.nativeAnimalCrop){
        const r=binding.nativeAnimalCrop,w=packet.metadata?.nativeWorldBoundary;
        const covers=b=>b?.authorityEpoch===r.worldBoundary.authorityEpoch&&b.nativeSession===r.worldBoundary.nativeSession&&
          b.ticket>=r.worldBoundary.ticket&&b.effectiveTime>=r.worldBoundary.effectiveTime;
        if(!worldBoundaryRequired||!routeControl?.status().clock||!covers(w)||!preparing&&!covers(nativeWorldBoundary)||
           !(packet.metadata.clock?.safeUntil>=r.worldBoundary.effectiveTime))throw Error('Animal crop clock exceeds its declared world');
        const registered=clockBindings.get(`${binding.id}:${binding.byteOffset}`);
        const prior=registered?.acquiredCropLease;
        const revoked=prior&&sameNativeAnimalCropReference(prior.reference,r)&&prior.isRevoked();
        const retiredPeerAt=revoked&&preparing?prior.retiredCohortPeerAt(packet.metadata.nativeAnimalCropTemplate):null;
        if(revoked&&(!preparing||retiredPeerAt!==null)){
          const error=Error('The acquired animal clock was revoked before this frame arrived');
          error.code='native-route-admission-obsolete';
          if(preparing){error.retiredCropPeer=r;error.retiredCropPeerAt=retiredPeerAt;}
          throw error;
        }
        const motionRecord=admitMotion(original,'admitAnimalCrop',r);
        if(preparing&&!motionRecord.isCurrent()&&!sameNativeAnimalCropReference(r,packet.metadata.nativeAnimalCropTemplate)||
           !preparing&&!motionRecord.isCurrent())throw Error('Animal crop clock lacks its prepared or acquired owner');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord}:{})};
      }
      if(binding.nativeFarmArrival){
        if(binding.semantic==='idle-offset'&&!checkMotion(original,'relative-clock',()=>preparedBindings.some(b=>b.semantic==='relative'&&b.nativeFarmArrival&&sameNativeFarmArrivalRouteReference(b.nativeFarmArrival,binding.nativeFarmArrival)&&b.resourceEnd===nativeClockResourceEnd(binding.epoch,binding.nativeFarmArrival.endTime))))throw Error('Native Farm Idle phase requires its terminal decoder clock');
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeFarmArrivalRouteReferenceCovered(binding.nativeFarmArrival,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeFarmArrivalRouteReferenceCovered(binding.nativeFarmArrival,nativeWorldBoundary))throw Error('Native farm arrival requires its exact template and causal world');
        const motionRecord=admitMotion(original,'admitFarmArrival',binding.nativeFarmArrival);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeFarmArrivalRouteReference(binding.nativeFarmArrival,packet.metadata.nativeFarmArrivalTemplate)))throw Error('Pending farm arrival clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeFarmArrival.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native farm arrival');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord}:{})};
      }
      if(binding.nativeHome){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeHomeRouteReferenceCovered(binding.nativeHome,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeHomeRouteReferenceCovered(binding.nativeHome,nativeWorldBoundary))throw Error('Native Home requires its exact template and causal world');
        let motionRecord;
        try{motionRecord=admitMotion(original,'admitHome',binding.nativeHome);}
        catch(error){if(!preparing&&error?.code==='native-home-admission-obsolete')error.obsoleteHome=binding.nativeHome;throw error;}
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeHomeRouteReference(binding.nativeHome,packet.metadata.nativeHomeRouteTemplate)))throw Error('Pending Home clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeHome.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native Home');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord}:{})};
      }
      if(binding.nativeConsequence){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeTaskConsequenceReferenceCovered(binding.nativeConsequence,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeTaskConsequenceReferenceCovered(binding.nativeConsequence,nativeWorldBoundary))throw Error('Native consequence requires its exact template and causal world');
        const motionRecord=admitMotion(original,'admitConsequence',binding.nativeConsequence);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeTaskConsequenceReference(binding.nativeConsequence,packet.metadata.nativeTaskConsequenceTemplate)))throw Error('Pending consequence clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeConsequence.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native consequence');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord}:{})};
      }
      if(binding.nativeStart){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeTaskStartReferenceCovered(binding.nativeStart,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeTaskStartReferenceCovered(binding.nativeStart,nativeWorldBoundary))throw Error('Native first task requires its exact prepared template and causal world');
        const motionRecord=admitMotion(original,'admitStart',binding.nativeStart);
        if(preparing&&!motionRecord.isCurrent()&&!checkMotion(original,'template',()=>sameNativeTaskStartReference(binding.nativeStart,packet.metadata.nativeTaskStartTemplate)))throw Error('Pending first-task clock differs from its retained template');
        if(packet.metadata.clock.safeUntil<binding.nativeStart.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover first task');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord}:{})};
      }
      if(binding.nativeResume){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeResumeReferenceCovered(binding.nativeResume,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeResumeReferenceCovered(binding.nativeResume,nativeWorldBoundary))throw Error('Native resume requires its applied world and causal clock');
        const motionRecord=admitMotion(original,'admitResume',binding.nativeResume);
        if(packet.metadata.clock.safeUntil<binding.nativeResume.worldBoundary.effectiveTime)throw Error('Prepared clock does not cover native resume resources');
        return {...binding,motionRecord,...(!preparing?{routeRecord:motionRecord.routeRecord}:{})};
      }
      if(binding.nativeSuspended){
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeSuspendedBodyReferenceCovered(binding.nativeSuspended,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeSuspendedBodyReferenceCovered(binding.nativeSuspended,nativeWorldBoundary))throw Error('Native suspension requires its applied world and causal clock');
        const suspendedRecord=admitMotion(original,'admitSuspended',binding.nativeSuspended);
        if(packet.metadata.clock.safeUntil<binding.nativeSuspended.suspendedAt)throw Error('Prepared clock does not cover native suspension');
        return {...binding,suspendedRecord};
      }
      if(binding.nativeGate){
        const live=clockBindings.get(`${binding.id}:${binding.byteOffset}`);if(live?.executionEpoch!==undefined&&live.epoch===binding.epoch&&JSON.stringify(live.nativeGate)===JSON.stringify(binding.nativeGate))binding={...binding,executionEpoch:live.executionEpoch};
        if(!routeControl?.status().clock||!packet.metadata?.clock||!worldBoundaryRequired||!nativeGateReferenceCovered(binding.nativeGate,packet.metadata.nativeWorldBoundary)||!preparing&&!nativeGateReferenceCovered(binding.nativeGate,nativeWorldBoundary))throw Error('Native gate requires its applied world and causal clock');
        const startEpoch=routeControl.startGateExecutionEpoch(binding.nativeGate);
        return {...binding,...(binding.executionEpoch===undefined&&startEpoch!==null?{executionEpoch:startEpoch}:{})};
      }
      if(!binding.nativeRoute)return {...binding};
      if(!routeControl||!packet.metadata?.clock)throw Error('Native route requires direct control and a presentation clock lease');
      const routeRecord=routeControl.admit(binding.nativeRoute);
      if(packet.metadata.clock.safeUntil<routeRecord.startTime)throw Error('Prepared clock does not cover native route assignment');
      if(preparing)return {...binding}; // Revalidate the current assignment at native release; never grant a future one.
      return {...binding,routeRecord};
    });
  }
  async function initializePreparedWorldFrame(packet,checkpoint){
    // Keep the exact inspected generations alive while the resource FIFO
    // yields. Control can revoke this candidate; it cannot publish it early.
    let retained=packet.resourceSnapshot;pinSnapshot(retained);
    try{
    const uploads=[],drawReferences=new Set();
    for(const op of packet.operations){
      const pause=checkpoint();if(pause)await pause;
      if(op.method==='submit'){
        const buffers=op.args[0].filter(buffer=>buffer.texturePreparation);
        for(const key of references(buffers))if(resources.get(key)?.kind==='createTexture'&&drawReferences.has(key))throw Error('Prepared texture initialization depends on an earlier drawing pass');
        if(buffers.length)uploads.push({method:'submit',args:[buffers]});
        for(const key of references(op.args[0].filter(buffer=>!buffer.texturePreparation)))drawReferences.add(key);
        continue;
      }
      if(op.method!=='writeBuffer'&&[...writtenResources(op)].some(key=>drawReferences.has(key)))throw Error('Prepared texture mutation follows an earlier drawing pass');
      uploads.push(op);
    }
    // Fork only changed buffers. Texture initialization must own an unpublished
    // target; drawing/attachments remain encoded and run only after commit.
    for(const op of uploads)for(const key of writtenResources(op)){
      const pause=checkpoint();if(pause)await pause;
      const entry=resources.get(key);if(!entry||entry.pending)throw Error('Prepared upload resource unavailable');
      if(op.method!=='writeBuffer'&&(active?.resourceSnapshot.has(key)||pending?.resourceSnapshot.has(key)))throw Error('Prepared texture upload requires a separate resource generation');
    }
    // Each COW buffer and its dependent bindings form an atomic transition.
    // Before yielding, repin the inspected and retained preparation graphs so
    // cancellation can retry without mixing old and new native generations.
    const refreshOwnership=()=>{
      packet.resourceSnapshot=snapshotResources(packet.references);
      pinSnapshot(packet.resourceSnapshot);releaseSnapshot(retained);retained=packet.resourceSnapshot;
      if(retainedPreparationSnapshot){
        const updated=snapshotResources(references(stagedOperations),{allowPending:true});
        pinSnapshot(updated);const previous=retainedPreparationSnapshot;retainedPreparationSnapshot=updated;releaseSnapshot(previous);
      }
    };
    for(const op of uploads){
      if(op.method==='writeBuffer'&&!forkPublishedBuffer(op.args[0][REF]))throw Error('Prepared upload cannot fork a published writable resource');
      const pause=checkpoint();if(pause){refreshOwnership();await pause;}
    }
    refreshOwnership();
    packet.preparedBaselines=new Map([...packet.baselineBuffers].map(key=>[key,packet.resourceSnapshot.get(key).uniformShadow.slice()]));
    for(const op of uploads){
      const pause=checkpoint();if(pause)await pause;
      // Do not close individual images until the complete initializer succeeds.
      // An interrupted candidate retains its original CPU payloads for retry.
      if(op.method==='copyExternalImageToTexture')await uploadExternalImage(op,{checkpoint,closeImage:false});
      else applyQueue(op);
    }
    closePreparationImages(uploads);
    packet.initializedPreparation=true;
    }catch(error){if(stopped||failed||nativeConsumerRetirement)closePreparationImages(packet.operations);throw error;}
    finally{releaseSnapshot(retained);}
  }
  async function handle(message) {
    if(message.type==='dispose'){try{await api.dispose();reply(message,{disposed:true});}catch(error){reply(message,null,error);}return;}
    if (stopped || failed) return;
    if(nativeConsumerRetirement&&['operation','frame'].includes(message.type))throw nativeRetiringError();
    switch (message.type) {
      case 'create': {
        if (!CREATION.has(message.method)) throw Error(`Unsupported remote resource ${message.method}`);
        // Even Three's synchronous factory is admitted asynchronously here: its
        // producer gets an ID immediately; drawing keeps its prior generation.
        const method = message.method === 'createRenderPipeline' ? 'createRenderPipelineAsync' : message.method === 'createComputePipeline' ? 'createComputePipelineAsync' : message.method;
        // Enable native generation copies without retaining large CPU shadows.
        // MAP_READ/MAP_WRITE usage combinations cannot accept arbitrary flags.
        if (message.method === 'createBuffer' && !(message.descriptor.usage & 3)) message.descriptor = { ...message.descriptor, usage: message.descriptor.usage | 4 };
        const uniformShadow = message.method === 'createBuffer' && (message.descriptor.usage & 64) && !(message.descriptor.usage & 128) ? new Uint8Array(message.descriptor.size) : null;
        createResourceJob(message, references(message.descriptor), () => device[method](resolve(message.descriptor)), { uniformShadow, mapMode: message.descriptor.mappedAtCreation ? 2 : 0 });
        break;
      }
      case 'view': {
        if (message.texture === CURRENT) setResource(message.id, { currentView: true, descriptor: message.descriptor, sequence: message.sequence ?? ((active?.sequence || 0) + 1), dependencies: new Set([CURRENT]) });
        else createResourceJob(message, new Set([message.texture]), () => resolve({ [REF]: message.texture }).createView(resolve(message.descriptor)));
        break;
      }
      case 'pipeline-layout': createResourceJob(message, new Set([message.pipeline]), () => resolve({ [REF]: message.pipeline }).getBindGroupLayout(message.index)); break;
      case 'bundle': {
        createResourceJob(message, references(message.commands), () => {
          const encoder = device.createRenderBundleEncoder(resolve(message.descriptor));
          runPass(encoder, message.commands, false); return encoder.finish();
        }, { commands: message.commands }); break;
      }
      case 'operation': {
        if(message.nativeMutationEpoch===undefined)message.nativeMutationEpoch=nativeMutationEpoch;
        const readiness = waitForResources(references(message.op));
        if (readiness) {
          await readiness;
          // A dependency can resume this continuation long after dispatch's
          // slice expired. Re-enter the existing budget before native work.
          const yielding=resourceBudget();if(yielding)await yielding;
        }
        if(stopped||failed||nativeConsumerRetirement)throw Error('Native GPU consumer is retiring or closed');
        if(message.op.method==='submit'){
          if(intentControl&&!routeControl&&[...references(message.op)].some(key=>key===CURRENT||resources.get(key)?.currentView))
            throw Error('Standalone world drawing requires a native baseline');
          // Standalone resource/diagnostic submissions share the same queue as
          // drawing. They cannot slip between the captured drain and release.
          await waitMutationSubmission();
          const yielding=resourceBudget();if(yielding)await yielding;
          while(nativeMutationHold)await waitMutationSubmission();
          if(stopped||failed||nativeConsumerRetirement)throw nativeRetiringError();
          if(message.nativeMutationEpoch!==nativeMutationEpoch&&!privateMipmapsAfterMutation(message.op.args[0]))
            throw Error('Native mutation invalidated a pending standalone GPU submission');
          if(!drawCommandsCurrent(message.op,nativeWorldBoundary))throw Error('Standalone drawing resources do not match the committed native world');
        }
        // Like Three's uniform groups, omit unchanged uploads before creating
        // a GPU version and rebuilding its immutable dependent bindings.
        if (!stagedOperations.length && unchangedPublishedUniformWrite(message.op)) break;
        const touchesPublishedState = [...writtenResources(message.op)].some(key => active?.resourceSnapshot?.has(key) || pending?.resourceSnapshot?.has(key));
        const canFork = !stagedOperations.length && touchesPublishedState && (
          (message.op.method === 'writeBuffer' && forkPublishedBuffer(message.op.args[0][REF])) ||
          (message.op.method === 'writeTexture' && forkPublishedTexture(message.op.args[0].texture[REF]))
        );
        if (stagedOperations.length || (touchesPublishedState && !canFork)) {
          // Preparation may touch existing resources. Such mutations belong to
          // the next atomic generation, even if Three issued them before render.
          if (stagedOperations.length >= maxFrameOperations) throw Error('Remote preparation exceeds safety limit');
          stagedOperations.push(message.op);
        } else if(message.op.method==='copyExternalImageToTexture')await uploadExternalImage(message.op);
        else resourceJob(message.op.method,'queue',()=>applyQueue(message.op));
        break;
      }
      case 'configure':
        if (active || pending) throw Error('Remote canvas configuration is fixed while a frame is published; recreate the renderer to change it');
        context.configure(resolve(message.descriptor));canvasConfiguration={...message.descriptor};deviceConfigured = true; break;
      case 'unconfigure': context.unconfigure(); deviceConfigured = false; break;
      case 'settle-before-native-crop': {
        if(message.version!==1)throw Error('Unsupported native crop settlement version');
        if(pending?.sequence===message.sequence&&!pending.preparedWorldBoundary)
          pending.waitingNativeCrop=copyNativeAnimalCropReference(message.reference,message.reference?.kind);
        break;
      }
      case 'settle-before-native-center-ruin': {
        if(message.version!==1)throw Error('Unsupported native center ruin settlement version');
        if(pending?.sequence===message.sequence&&!pending.preparedWorldBoundary)
          pending.waitingCenterRuin=centerSource(message.ruin);
        break;
      }
      case 'settle-before-recovery-checkpoint': {
        if(message.version!==1||!Number.isSafeInteger(message.checkpointSequence)||message.checkpointSequence<1)
          throw Error('Invalid recovery checkpoint settlement request');
        if(pending?.sequence===message.sequence&&!pending.preparedWorldBoundary)
          pending.waitingRecoveryCheckpoint=message.checkpointSequence;
        break;
      }
      case 'prepare-world-frame':
      case 'frame': {
        if(['preparedClockBindings','preparedCameraBindings','preparedWorldBoundary','preparedUploadsComplete','initializedPreparation','drawnPipelines','firstUseTracked','preparedHomeArrivalLease','admittedActionRecord','admittedWorldBoundary','admittedResumeBinding','admittedMotionBinding','admittedClockBindings','submittedClockBuffers','admittedClockCoverageEnd','admittedBarrierAdditionBinding','admittedBarrierClockCoverageEnd','admittedRestoredRepairCoverageEnd','waitingNativeCrop','waitingRecoveryCheckpoint','waitingCenterRuin'].some(key=>Object.hasOwn(message.packet??{},key)))throw Error('A producer cannot supply native execution bindings');
        if (producerEndedFrames) throw Error('Renderer has ended frame production');
        const preparing=message.type==='prepare-world-frame';
        if(preparing&&message.version!==1)throw Error('Unsupported prepared world frame version');
        if(!Number.isSafeInteger(message.packet?.sequence)||message.packet.sequence<=lastReceivedFrameSequence)throw Error('Stale remote frame');
        lastReceivedFrameSequence=message.packet.sequence;
        if(preparing&&cancelledWorldFrames.delete(message.packet.sequence)){rejectPreparedFrame(message.packet,'Prepared world frame cancelled');reply(message,null,Error('Prepared world frame cancelled'));break;}
        if(!Array.isArray(message.packet.operations)||message.packet.operations.length>maxFrameOperations)throw Error('Remote frame exceeds safety limit');
        if(preparationRecoveryRequired){rejectPreparedFrame(message.packet,'Rejected preparation requires a fresh surface');break;}
        let boundary=null;
        const controller=new AbortController();let cancel;const cancelled=new Promise(resolve=>{cancel=()=>{controller.abort();resolve();};});
        const admission={packet:message.packet,cancel,controller,prepared:preparing};admittingFrame=admission;
        if(message.nativeMutationEpoch===undefined)message.nativeMutationEpoch=nativeMutationEpoch;
        const interrupted=Error('Native mutation invalidated the prepared frame');
        let preparedReady=false,inspectionSnapshot=null;
        const current=()=>!stopped&&!failed&&!nativeConsumerRetirement&&!controller.signal.aborted&&message.nativeMutationEpoch===nativeMutationEpoch&&(preparing||frameWorldCurrent(message.packet));
        const inspect=steps=>inspectPreparation(steps,current,interrupted,controller.signal,cancelled);
        const checkpoint=()=>{
          if(!current())throw interrupted;
          const pause=resourceBudget(controller.signal);
          return pause?Promise.race([pause,cancelled]).then(()=>{if(!current())throw interrupted;}):null;
        };
        try{
        await inspect(packetByteSteps(message.packet));
        if(preparing){
          try{boundary=validatePreparedWorldBoundary(message.packet);}catch(error){
            if(!NATIVE_ADMISSION_OBSOLETE.has(error?.code))throw error;
            // Direct intent control can overtake preparation/cancellation on
            // the resource port. Reuse the existing obsolete-frame path;
            // malformed packets and unrelated errors still fail the device.
            rejectPreparedFrame(message.packet,error.message,false,'native-route');break;
          }
        }
        if(!preparing&&!frameWorldCurrent(message.packet)){
          rejectPreparedFrame(message.packet,'Prepared resources do not match the committed native world');break;
        }
        if(message.nativeMutationEpoch!==nativeMutationEpoch){
          rejectPreparedFrame(message.packet,'Native mutation invalidated the prepared frame');break;
        }
        if (pending) throw Error('Remote GPU backpressure: pending generation already exists');
        if (!Array.isArray(message.packet?.operations)) throw Error('Invalid remote frame operations');
        const packet = { ...message.packet,...(preparing?{preparedWorldBoundary:boundary}:{}),resourceSnapshot:null, operations: [...retainedPreparationsFor(message.packet.operations), ...message.packet.operations] };
        if(packet.operations.some(op=>!drawCommandsCurrent(op,packet.metadata?.nativeWorldBoundary??null))){
          rejectPreparedFrame({...packet,operations:message.packet.operations},'Old draw commands cannot be retagged for another native world');break;
        }
        packet.transportTiming = { ...message.packet.transportTiming, sequence: packet.sequence, workerReceivedAt: message.receivedAt ?? absoluteNow(), admissionStartedAt: absoluteNow() };
        packet.receivedAt = absoluteNow();
        if (!Number.isSafeInteger(packet.sequence) || packet.sequence <= (active?.sequence || 0)) throw Error('Stale remote frame');
        if (!Array.isArray(packet.operations) || packet.operations.length > maxFrameOperations) throw Error('Remote frame exceeds safety limit');
        await inspect(packetByteSteps(packet));
        if (!packet.operations.some(op => op.method === 'submit')) throw Error('Remote frame contains no drawing submission');
        await inspect(operationValidationSteps(packet.operations));
        if (packet.metadata?.clock) evaluateRemoteClock(packet.metadata.clock, packet.metadata.clock.anchorAbsoluteMs);
        const hasCompute = packet.operations.some(op => op.method === 'submit' && op.args[0].some(buffer => buffer.__remoteCommands.some(command => command.method === 'beginComputePass')));
        packet.hasCompute=hasCompute;
        if (hasCompute && packet.metadata?.clock && !packet.metadata.clock.paused && packet.metadata.clock.safeUntil > packet.metadata.clock.elapsed) throw Error('An advancing remote clock cannot replay a frame containing one-shot compute; certify a repeatable compute contract first');
        packet.references = await inspect(packetReferenceSteps(packet.operations));
        const readiness = waitForResources(packet.references);
        packet.transportTiming.resourcesWaitStartedAt = absoluteNow();
        if(readiness){
          if(!preparing&&active?.admittedClockBindings.some(binding=>binding.nativeAnimalCrop)){
            // Match the physical generation used by the acquired clock.
            // The pipeline may stay pending after that route is revoked.
            const generations=snapshotResources(packet.references,{allowPending:true});
            admission.cropLeases=active.admittedClockBindings.flatMap(binding=>{
              const generation=active.resourceSnapshot.get(binding.id);
              if(!binding.nativeAnimalCrop||!generation||generations.get(binding.id)!==generation)return [];
              const live=clockBindings.get(`${binding.id}:${binding.byteOffset}`),lease=live?.acquiredCropLease;
              return lease&&sameNativeAnimalCropReference(lease.reference,binding.nativeAnimalCrop)?[lease]:[];
            });
            cancelRevokedCropAdmission();
          }
          await Promise.race([readiness,cancelled]);
          if(admission.revokedCrop)throw interrupted;
          admission.cropLeases=null;
        }
        if(stopped||failed||nativeConsumerRetirement)throw Error('Native GPU consumer is retiring or closed');
        if(!current()){
          rejectPreparedFrame({...packet,operations:message.packet.operations},'Native mutation invalidated the prepared frame');break;
        }
        packet.transportTiming.resourcesReadyAt = absoluteNow();
        packet.receivedAt = absoluteNow();
        {const pause=checkpoint();if(pause)await pause;}
        if(preparing&&!packet.operations.some(op=>op.method==='submit'&&op.args[0].some(buffer=>!buffer.texturePreparation&&buffer.__remoteCommands.some(command=>command.method==='beginRenderPass'&&(command.args[0]?.colorAttachments??[]).some(attachment=>[...references([attachment.view,attachment.resolveTarget])].some(key=>key===CURRENT||resources.get(key)?.currentView))))))throw Error('Prepared world frame contains no canvas presentation pass');
        packet.resourceSnapshot = snapshotResources(packet.references);
        // Admission owns the inspected generations across every subsequent
        // yield, independently of the producer and the currently drawn packet.
        inspectionSnapshot=packet.resourceSnapshot;pinSnapshot(inspectionSnapshot, true);
        {const pause=checkpoint();if(pause)await pause;}
        const nativeBindings=Array.from(clockBindings.values()).filter(binding=>
          packet.resourceSnapshot.has(binding.id)&&binding.nativeRoute);
        if(nativeBindings.length&&!preparing){
          // A control message and its prepared packet use different ports.
          // Rendezvous on the native high-water mark, never on a resource job.
          const through=Math.max(...nativeBindings.map(binding=>binding.nativeRoute.assignmentSequence));
          await Promise.race([waitNativeControl(through,controller.signal),cancelled]);
        }
        if(!current()){
          rejectPreparedFrame({...packet,operations:message.packet.operations},'Native mutation invalidated the prepared frame');break;
        }
        packet.nativeMutationEpoch=message.nativeMutationEpoch;
        classifyResourceOwnership(packet);
        {const pause=checkpoint();if(pause)await pause;}
        const writeCounts = new Map();
        for (const op of packet.operations) if (op.method === 'writeBuffer') {
          const key = op.args[0][REF]; writeCounts.set(key, (writeCounts.get(key) || 0) + 1);
        }
        // Retained uploads still own their buffers. Only a submitted command
        // can make an animal clock part of this frame's execution. Use the
        // same pinned dependencies that determine which writes replay.
        const written = new Set();
        packet.submittedClockBuffers = new Set();
        packet.baselineBuffers = new Set();
        packet.replayWriteBuffers = new Set([...writeCounts].filter(([, count]) => count > 1).map(([key]) => key));
        for (const op of packet.operations) {
          if (op.method === 'writeBuffer') written.add(op.args[0][REF]);
          else if (op.method === 'submit') for (const key of retainClosure(references(op),packet.resourceSnapshot)) {
            if (clockBindingKeys.has(key)) packet.submittedClockBuffers.add(key);
            if (writeCounts.has(key) && !written.has(key)) {
              packet.baselineBuffers.add(key); packet.replayWriteBuffers.add(key);
            }
          }
        }
        // Resolve permissions after all resource awaits. A direct revocation may
        // have arrived while this generation waited for a model or pipeline.
        try{packet.admittedClockBindings=admitClockBindings(packet,preparing);}catch(error){
          if(!NATIVE_ADMISSION_OBSOLETE.has(error?.code))throw error;
          // The same healthy-device preparation retention applies when direct
          // route control overtakes a packet on the resource channel. It grants
          // no route/time and does not turn this into a physical world change.
          const retained=rejectPreparedFrame({...packet,operations:message.packet.operations},error.message,false,'native-route',null,false,null,error.obsoleteHome);
          if(preparing&&retained&&error.retiredCropPeer){
            reply(message,{version:1,sequence:packet.sequence,worldBoundary:boundary,retiredCropPeer:error.retiredCropPeer,
              retiredCropPeerAt:error.retiredCropPeerAt});
            preparedReady=true;
          }
          break;
        }
        if(routeControl?.status().clock&&packet.admittedClockBindings.some(binding=>packet.gpuWrittenBuffers.has(binding.id)))throw Error('Native presentation clocks cannot be overwritten by GPU commands');
        // Restore per-pass uniforms when a buffer has several values within the
        // same frame. Single immutable uploads and all texture uploads stay out
        // of replay; clocks/camera are patched immediately before submission.
        if(preparing&&[...writeCounts.keys()].some(key=>packet.gpuWrittenBuffers.has(key)))throw Error('Prepared CPU uploads cannot overlap one-shot GPU outputs');
        for (const key of packet.baselineBuffers) if (!packet.resourceSnapshot.get(key)?.uniformShadow) throw Error(`Cannot replay an unversioned GPU buffer read before its first write: ${key}`);
        {const pause=checkpoint();if(pause)await pause;}
        packet.drawnPipelines=remoteDrawPipelineEntries(packet.operations,packet.resourceSnapshot,{strict:preparing});
        if(preparing){
          if(hasCompute)throw Error('Prepared native world frame cannot contain one-shot compute');
          await initializePreparedWorldFrame(packet,checkpoint);
          if(!current()){port.postMessage({type:'frame-obsolete',sequence:packet.sequence,reason:'Prepared world frame cancelled',resourcePreparationsRetained:true});break;}
          packet.preparedClockBindings=packet.admittedClockBindings;
          packet.preparedCameraBindings=Array.from(cameraBindings.values()).filter(binding=>packet.resourceSnapshot.has(binding.id));
        }
        pinSnapshot(packet.resourceSnapshot, true);
        releaseSnapshot(inspectionSnapshot);inspectionSnapshot=null;
        closePreparationImages(stagedOperations.filter(op=>!packet.operations.includes(op)));
        stagedOperations = [];retainedPreparationOperationCount=0;const retained=retainedPreparationSnapshot;retainedPreparationSnapshot=null;releaseSnapshot(retained);
        if (hasCompute) metrics.computePackets++;
        pending = packet;
        packet.transportTiming.admittedAt = absoluteNow();
        if(preparing){
          // Compile completion is not first GPU use. Exercise only cold render
          // pipelines with private writable attachments and existing bindings.
          // No warm-up is a presented image or an authority/clock witness.
          let firstUse=null,submitted=false,validation;const previousResolution=resolutionResources;
          device.pushErrorScope('validation');resolutionResources=packet.resourceSnapshot;
          try{
            firstUse=prepareRemoteFirstUse({device,packet,canvasConfiguration,resolve});
            if(firstUse.buffers.length){device.queue.submit(firstUse.buffers);submitted=true;metrics.firstUseSubmissions++;}
            metrics.firstUsePasses+=firstUse.passes;metrics.firstUseDraws+=firstUse.draws;metrics.firstUseTargets+=firstUse.textures.length;
          }finally{
            resolutionResources=previousResolution;validation=device.popErrorScope();validation.catch(()=>{});
            for(const texture of firstUse?.textures??[])if(!submitted)texture.destroy();
          }
          const firstUseComplete=Promise.all([device.queue.onSubmittedWorkDone(),validation,...firstUse.waiting]).then(([,error])=>{
            if(error)throw Error('Prepared pipeline first use failed: '+error.message);
            for(const pipeline of firstUse.pipelines)pipeline.firstUseSubmitted=true;
            metrics.firstUsePipelines+=firstUse.pipelines.size;
          }).finally(()=>{
            if(submitted)for(const texture of firstUse.textures)texture.destroy();
            for(const pipeline of firstUse.pipelines)if(pipeline.firstUseCompletion===firstUseComplete)delete pipeline.firstUseCompletion;
          });
          for(const pipeline of firstUse.pipelines)pipeline.firstUseCompletion=firstUseComplete;
          firstUseComplete.catch(fail); // Cancellation cannot hide a native validation failure.
          await Promise.race([firstUseComplete,cancelled]);
          if(!current()||pending!==packet){cancelPreparedWorldFrame(packet.sequence);reply(message,null,Error('Prepared world frame cancelled'));break;}
          packet.preparedUploadsComplete=true;
          reply(message,{version:1,sequence:packet.sequence,worldBoundary:boundary,uploadsSubmitted:true,pipelineFirstUseComplete:true});
          preparedReady=true;
        }
        for (const entry of pendingRetirement) tryRetire(entry);
        metrics.packets++; break;
        }catch(error){
          if(error===interrupted){
            if(!stopped&&!failed&&!nativeConsumerRetirement)rejectPreparedFrame(message.packet,
              admission.revokedCrop?'Acquired crop program revoked during resource admission':error.message,
              false,admission.revokedCrop?'native-route':'native-world');
            break;
          }
          if(preparing){preparedReady=true;reply(message,null,error);}throw error;
        }
        finally{if(preparing&&!preparedReady)reply(message,null,Error('Prepared world frame unavailable'));controller.abort();releaseSnapshot(inspectionSnapshot);if(admittingFrame===admission)admittingFrame=null;}
      }
      case 'destroy': {
        const entry = resources.get(message.id);
        if (entry) { cancelMapping(entry, 'Remote buffer mapping canceled by destroy'); retired.add(message.id); entry.retirementRequested = true; tryRetire(entry); }
        break;
      }
      case 'release': {
        const entry = resources.get(message.id);
        if (entry && message.id !== '@device') {
          entry.producerReleased = true; metrics.producerReleases++; tryRetire(entry);
        }
        break;
      }
      case 'map': {
        // GPUDevice.destroy() has already unmapped its buffers. Outstanding
        // map RPCs settle through the device's actual lost notification.
        if (deviceDestroyRequested) break;
        const entry = resources.get(message.id); if (!entry) throw Error('Unknown mapped buffer');
        if (entry.mapJob || entry.mapMode) { reply(message, null, Error('Remote buffer already mapped')); break; }
        const job = { done: false, finish(result, error) {
          if (job.done) return;
          job.done = true;
          if (entry.mapJob === job) entry.mapJob = null;
          if (!stopped && !deviceDestroyRequested) reply(message, result, error);
          entry.pins--; tryRetire(entry);
        } };
        entry.mapJob = job; entry.pins++;
        try {
          Promise.resolve(entry.value.mapAsync(message.mode, message.offset, message.size)).then(() => {
            if (job.done) return;
            if (stopped || deviceDestroyRequested) { job.finish(); return; }
            entry.mapMode = message.mode;
            entry.mappedRange = entry.value.getMappedRange(message.offset, message.size);
            job.finish({ bytes: entry.mappedRange.slice(0) });
          }).catch(error => job.finish(null, error));
        } catch (error) { job.finish(null, error); }
        break;
      }
      case 'unmap': {
        if (deviceDestroyRequested) break;
        const entry = resources.get(message.id); if (!entry) throw Error('Unknown unmapped buffer');
        if (entry.mapJob) { cancelMapping(entry, 'Remote buffer mapping canceled by unmap'); break; }
        if ((entry.mapMode & 2) && message.bytes) new Uint8Array(entry.mappedRange || entry.value.getMappedRange(message.offset, message.bytes.byteLength)).set(new Uint8Array(message.bytes));
        if ((entry.mapMode & 2) && entry.uniformShadow && message.bytes) entry.uniformShadow.set(new Uint8Array(message.bytes), message.offset);
        entry.value.unmap(); entry.mapMode = 0; entry.mappedRange = null; break;
      }
      case 'ordered-texture-upload': {
        // device.destroy() can overtake queued uploads. The lost notification
        // rejects the client's outstanding requests with the actual cause.
        if (deviceDestroyRequested) break;
        const submitted = await orderPrivateTextureUpload(message.textureId);
        if (deviceDestroyRequested) break;
        if (!submitted) {
          reply(message, null, Error('Texture upload does not have an independent unpublished generation'));
        } else {
          reply(message, {kind:'remote-ordered-texture-upload', textureId:message.textureId, submitted:true});
        }
        break;
      }
      case 'ordered-submission': {
        // The client outbox already captured asynchronous image payloads, and
        // this FIFO has submitted every preceding operation. WebGPU preserves
        // their order relative to later drawing without a queue-completion wait.
        if (stagedOperations.length) { reply(message, null, Error('Cannot order uncommitted published resource mutations')); break; }
        if (deviceDestroyRequested) { reply(message, null, Error('Remote GPU device is being destroyed')); break; }
        metrics.orderedSubmissions = (metrics.orderedSubmissions || 0) + 1;
        reply(message, { kind: 'remote-ordered-submission', submitted: true });
        break;
      }
      case 'fence': {
        const timing = recordTiming(fenceTimings, { requestId: message.requestId || null, producerRequestedAt: message.producerRequestedAt ?? null, workerReceivedAt: message.receivedAt ?? absoluteNow(), startedAt: absoluteNow(), caller: message.caller?.split('\n').find(line => line.includes('.js:') && !line.includes('remote-webgpu-client')) || null }, 128);
        submitRetainedCpuPreparations();
        // Producer-side retirement covers the submitted prefix. The Host
        // independently pins retained generations until replacement/discard,
        // then fences their last native use in scheduleNativeRetirement().
        const retirement = message.purpose === 'resource-retirement';
        const disposition = retirement && stagedOperations.length && retainedRetirementDisposition();
        // A queued CPU write outside the rejected frame has no retirement proof.
        // Hold the producer's disposal callback. Do not submit writes or take pins.
        if (retirement && message.deferUntilReplacement === true && disposition === 'uncommitted-upload') {
          if (message.endOfFrames !== true) {
            timing.rejected = 'uncommitted-published-resources';
            timing.retryAfterPresentation = lastReceivedFrameSequence;
            timing.finishedAt = absoluteNow();
            reply(message, {kind:'retirement-deferred', timing});
            break;
          }
          // Only the final Surface owner ends this stream. No future frame may
          // adopt these unpublished bytes. The actual queue fence below still
          // protects every prior submit, and displayed generations stay pinned.
          producerEndedFrames = true;
          discardRetainedPreparations();
        }
        const pinnedRetirement = disposition === 'pinned' && stagedOperations.length > 0;
        if (pinnedRetirement) {
          timing.retainedUploadCount = stagedOperations.length;
          timing.retainedThroughSequence = lastReceivedFrameSequence;
        }
        if (stagedOperations.length && !pinnedRetirement) {
          timing.finishedAt = absoluteNow(); timing.rejected = 'uncommitted-published-resources';
          const details = stagedOperations.slice(0, 8).map(op => ({ method: op.method, resources: [...writtenResources(op)].map(id => ({ id, kind: resources.get(id)?.kind, label: resources.get(id)?.descriptor?.label, usage: resources.get(id)?.descriptor?.usage, size: resources.get(id)?.descriptor?.size })) }));
          reply(message, null, Error(`A fence cannot cover uncommitted changes to a published frame; publish the next frame first. State: ${JSON.stringify({retained:!!retainedPreparationSnapshot,pending:!!pending,admitting:!!admittingFrame,hold:!!nativeMutationHold,retiring:!!nativeConsumerRetirement,recovery:preparationRecoveryRequired,block:metrics.retainedFenceBlock})}. Deferred: ${JSON.stringify(details)}\n${message.caller || ''}`));
          break;
        }
        // Native onSubmittedWorkDone captures this queue prefix immediately; its
        // Promise does not prevent later writes/submits. Awaiting it in the FIFO
        // would turn independent completion notifications into serial barriers.
        device.queue.onSubmittedWorkDone().then(() => {
          timing.finishedAt = absoluteNow();
          if (!stopped) reply(message, { timing });
        }, error => {
          timing.finishedAt = absoluteNow(); timing.error = error?.message || String(error);
          if (!stopped) reply(message, null, error);
        });
        break;
      }
      case 'inspect': reply(message, {...api.inspect(),intentControl:routeControl?.status()??null}); break;
      case 'device-destroy': deviceDestroyRequested = true; device.destroy(); break;
      case 'compilation-info': {
        const entry = resources.get(message.id);
        if (!entry) throw Error('Unknown shader module');
        observeNative(message, entry.value.getCompilationInfo(), info => ({ messages: Array.from(info.messages, item => ({ message: item.message, type: item.type, lineNum: item.lineNum, linePos: item.linePos, offset: item.offset, length: item.length })) }), entry);
        break;
      }
      case 'clock-binding': {
        if(message.binding.semantic==='idle-offset'&&(!(message.binding.nativeFarmArrival||message.binding.nativeStroll||message.binding.nativeIdleCycle)||message.binding.resourceEnd!==undefined||!Number.isFinite(message.binding.period)||message.binding.period<=0))throw Error('Invalid native Farm Idle phase offset');
        if(message.binding.semantic==='stop-value'&&!message.binding.nativeStopped)throw Error('Native stopped value requires its body');
        const stopped=message.binding.nativeStopped?copyNativeStoppedClock(message.binding):null;
        if(Object.hasOwn(message.binding,'barrierOrigin'))throw Error('A preparer cannot supply a native solid receipt');
        const solid=message.binding.nativeBarrierAddition?copyNativeBarrierClock(message.binding):null;
        if(Object.hasOwn(message.binding,'restoredRepairRecord')||Object.hasOwn(message.binding,'declaration'))throw Error('A preparer cannot supply a restored Repair authority declaration');
        const restored=message.binding.nativeRestoredWallRepair?copyRestoredWallRepairClock(message.binding):null;
        // The existing physical binding owner retains the receipt. A later
        // material binding for this same immutable curve borrows that origin.
        const barrierOrigin=solid?Array.from(clockBindings.values()).find(b=>b.nativeBarrierAddition&&sameNativeBarrierAdditionReference(b.nativeBarrierAddition,solid.nativeBarrierAddition))?.barrierOrigin??{proof:null}:null;
        if(message.binding.observed!==undefined&&(message.binding.observed!==true||intentControl||routeControl||
            message.binding.semantic!=='relative'||message.binding.resourceEnd===undefined||
            Object.keys(message.binding).some(k=>!['byteOffset','epoch','resourceEnd','observed','semantic'].includes(k))))
          throw Error('Invalid observed clock binding');
        if(message.binding.resourceEnd!==undefined&&(!Number.isFinite(message.binding.resourceEnd)||message.binding.resourceEnd<message.binding.epoch))throw Error('Invalid native clock resource end');
        if(message.binding.executionEpoch!==undefined)throw Error('A preparer cannot set the execution origin');
        if(message.binding.stoppedGateProjection!==undefined)throw Error('A preparer cannot supply an acquired motor projection');
        if(message.binding.semantic==='idle-cycle-watch-knot'&&!message.binding.nativeIdleCycle)throw Error('Native watch knot requires its cycle');
        if(message.binding.semantic==='origin-modulo'&&(!(message.binding.nativeResume||message.binding.nativeStart||message.binding.nativeConsequence||message.binding.nativeFarmArrival||message.binding.nativeHome||message.binding.nativeStroll||message.binding.nativeSettlement)||!Number.isFinite(message.binding.period)||message.binding.period<=0))throw Error('Invalid native origin phase binding');
        const key = `${message.id}:${message.binding.byteOffset}`;const prior=clockBindings.get(key);
        const nativeRoute=message.binding.nativeRoute?copyNativeRouteReference(message.binding.nativeRoute):null,nativeGate=message.binding.nativeGate?copyNativeGateReference(message.binding.nativeGate):null;
        const nativeResume=message.binding.nativeResume?copyNativeResumeReference(message.binding.nativeResume):null,nativeStart=message.binding.nativeStart?copyNativeTaskStartReference(message.binding.nativeStart):null;
        const nativeSuspended=message.binding.nativeSuspended?copyNativeSuspendedBodyReference(message.binding.nativeSuspended):null,nativeAction=message.binding.nativeAction?copyNativeTaskActionReference(message.binding.nativeAction):null;
        const nativeConsequence=message.binding.nativeConsequence?copyNativeTaskConsequenceReference(message.binding.nativeConsequence):null;
        const nativeStroll=message.binding.nativeStroll?copyNativeIdleStrollReference(message.binding.nativeStroll):null;
        if(nativeStroll&&(!['relative','origin-modulo','idle-offset'].includes(message.binding.semantic)||message.binding.epoch!==nativeStroll.worldBoundary.effectiveTime))throw Error('Invalid native Idle stroll clock');
        const nativeAnimalCrop=message.binding.nativeAnimalCrop?copyAnimalCropClock(message.binding).nativeAnimalCrop:null;
        const nativeFarmArrival=message.binding.nativeFarmArrival===undefined?null:copyNativeFarmArrivalRouteReference(message.binding.nativeFarmArrival);
        const nativeHome=message.binding.nativeHome?copyNativeHomeRouteReference(message.binding.nativeHome):null;
        if(nativeFarmArrival&&(!['relative','origin-modulo','idle-offset'].includes(message.binding.semantic)||message.binding.epoch!==nativeFarmArrival.worldBoundary.effectiveTime))throw Error('Invalid native farm arrival clock');
        if(nativeHome&&(!['relative','origin-modulo'].includes(message.binding.semantic)||message.binding.epoch!==nativeHome.worldBoundary.effectiveTime))throw Error('Invalid native Home clock');
        const nativeSettlement=message.binding.nativeSettlement?copyNativeTaskSettlementReference(message.binding.nativeSettlement):null;
        const nativeInitialIdleBody=message.binding.nativeInitialIdleBody?copyNativeInitialIdleBodyReference(message.binding.nativeInitialIdleBody):null;
        const nativeIdleCycle=message.binding.nativeIdleCycle?copyNativeIdleCycleReference(message.binding.nativeIdleCycle):null;
        if(nativeSettlement&&(!['relative','origin-modulo'].includes(message.binding.semantic)||message.binding.epoch!==nativeSettlement.worldBoundary.effectiveTime||message.binding.resourceEnd!==undefined))throw Error('Invalid native settlement phase clock');
        if(nativeInitialIdleBody&&(message.binding.semantic!=='relative'||message.binding.epoch!==nativeInitialIdleBody.worldBoundary.effectiveTime||message.binding.resourceEnd!==undefined))throw Error('Invalid native initial Idle body phase clock');
        if(nativeIdleCycle&&(!['relative','idle-cycle-watch-knot','idle-offset'].includes(message.binding.semantic)||message.binding.epoch!==nativeIdleCycle.worldBoundary.effectiveTime||message.binding.resourceEnd!==undefined))throw Error('Invalid native Idle cycle phase clock');
        if(nativeConsequence&&message.binding.epoch!==nativeConsequence.worldBoundary.effectiveTime)throw Error('Invalid native consequence clock epoch');
        if([nativeRoute,nativeGate,nativeSuspended,nativeResume,nativeStart,nativeAction,nativeConsequence,nativeSettlement,nativeHome,nativeAnimalCrop,nativeFarmArrival,nativeStroll,nativeInitialIdleBody,nativeIdleCycle].filter(Boolean).length>1)throw Error('Conflicting native clock references');
        if(nativeAction&&(message.binding.semantic!=='relative'||message.binding.epoch!==nativeAction.startTime||message.binding.resourceEnd!==undefined))throw Error('Invalid native action phase clock');
        clockBindings.set(key, { ...message.binding, ...(restored??{}), ...(solid?{...solid,barrierOrigin}:{}), ...(stopped?stopped:{}), ...(nativeRoute?{nativeRoute}:{}),...(nativeGate?{nativeGate}:{}),...(nativeSuspended?{nativeSuspended}:{}),...(nativeResume?{nativeResume}:{}),...(nativeStart?{nativeStart}:{}),...(nativeAction?{nativeAction}:{}),...(nativeConsequence?{nativeConsequence}:{}),...(nativeStroll?{nativeStroll}:{}),...(nativeHome?{nativeHome}:{}),...(nativeAnimalCrop?{nativeAnimalCrop}:{}),...(nativeFarmArrival?{nativeFarmArrival}:{}),...(nativeSettlement?{nativeSettlement}:{}),...(nativeInitialIdleBody?{nativeInitialIdleBody}:{}),...(nativeIdleCycle?{nativeIdleCycle}:{}),
          ...((nativeRoute||nativeGate||nativeSuspended||nativeResume||nativeStart||nativeAction||nativeConsequence||nativeSettlement||nativeHome||nativeAnimalCrop||nativeFarmArrival||nativeStroll||nativeInitialIdleBody||nativeIdleCycle)?{nativeClockKey:JSON.stringify([nativeRoute?'route':nativeGate?'gate':nativeResume?'resume':nativeStart?'start':nativeAnimalCrop?'animal-crop':nativeFarmArrival?'farm-arrival':nativeStroll?'idle-stroll':nativeHome?'home':nativeConsequence?'consequence':nativeAction?'action':nativeInitialIdleBody?'initial-idle-body':nativeIdleCycle?'idle-cycle':nativeSettlement?'settlement':'suspended',nativeRoute??nativeGate??nativeSuspended??nativeResume??nativeStart??nativeAction??nativeConsequence??nativeSettlement??nativeAnimalCrop??nativeFarmArrival??nativeHome??nativeStroll??nativeInitialIdleBody??nativeIdleCycle,message.binding.semantic,message.binding.epoch,...(message.binding.semantic==='idle-offset'?[message.binding.period]:[])])}:{}), ...(prior?.acquiredCropLease&&prior.epoch===message.binding.epoch&&prior.semantic===message.binding.semantic&&sameNativeAnimalCropReference(prior.nativeAnimalCrop,nativeAnimalCrop)?{acquiredCropLease:prior.acquiredCropLease}:{}), ...(prior?.executionEpoch!==undefined&&JSON.stringify(prior.nativeGate)===JSON.stringify(nativeGate)&&prior.epoch===message.binding.epoch?{executionEpoch:prior.executionEpoch}:{}),...(stopped?{nativeClockKey:nativeStoppedClockKey(stopped)}:{}),...(prior?.stoppedGateProjection&&stopped&&nativeStoppedClockKey(prior)===nativeStoppedClockKey(stopped)?{stoppedGateProjection:prior.stoppedGateProjection}:{}),id: message.id });
        if (!clockBindingKeys.has(message.id)) clockBindingKeys.set(message.id, new Set());
        clockBindingKeys.get(message.id).add(key); break;
      }
      case 'camera-binding': {
        const key = `${message.id}:${message.binding.byteOffset}`;
        if (message.binding.enabled === false) { cameraBindings.delete(key); cameraBindingKeys.get(message.id)?.delete(key); }
        else {
          cameraBindings.set(key, { ...message.binding, id: message.id });
          if (!cameraBindingKeys.has(message.id)) cameraBindingKeys.set(message.id, new Set());
          cameraBindingKeys.get(message.id).add(key);
        }
        break;
      }
      case 'camera-mailbox': if (!cameraState) throw Error('Remote camera state unavailable'); else cameraState.setMailbox(message.mailbox); break;
      case 'push-error-scope': device.pushErrorScope(message.filter); break;
      case 'pop-error-scope': observeNative(message, device.popErrorScope(), error => error ? { message: error.message } : null); break;

      default: throw Error(`Unknown remote GPU message ${message.type}`);
    }
  }
  function enqueueResourceMessage(message,dispatchReceipt=message){
    if(message.type==='frame'||message.type==='prepare-world-frame'||message.type==='operation')message.nativeMutationEpoch=nativeMutationEpoch;
    if (message.type === 'frame' || message.type==='prepare-world-frame'||message.type === 'fence') message.receivedAt = absoluteNow();
    if(message.type==='cancel-world-frame'){try{if(message.version!==1)throw Error('Unsupported prepared world frame cancellation');cancelPreparedWorldFrame(message.sequence);}catch(error){fail(error);}return;}
    if (message.type === 'inspect') { reply(message, {...api.inspect(),intentControl:routeControl?.status()??null}); acknowledgeDispatch(message);return; }
    if (message.type === 'device-destroy') { deviceDestroyRequested = true; device.destroy(); return; }
    if (++queuedMessages > maxFrameOperations) { fail(Error('Remote resource queue exceeds safety limit')); return; }
    chain = chain.then(async () => {
      // A resolved pipeline can unlock thousands of queued promise callbacks.
      // Admit resource jobs in interruptible tasks so they cannot monopolize a
      // single microtask checkpoint while the independent draw loop is ready.
      const yielding=resourceBudget();if(yielding)await yielding;
      const job = resourceJob(message.method || message.op?.method || message.type,'dispatch',()=>handle(message));
      await job;
    }).catch(error => {
      // Work from the retiring producer cannot submit again. Its cancellation
      // must not poison the already accepted queue-drain callback/receipt.
      if(nativeConsumerRetirement&&error?.code==='native-gpu-consumer-retiring'){
        if(message.type==='frame')port.postMessage({type:'frame-obsolete',sequence:message.packet?.sequence,cause:'native-mutation',reason:error.message,resourcePreparationsRetained:false});
        else reply(message,null,error);
        return;
      }
      reply(message,null,error);fail(error);
    }).finally(() => { queuedMessages--;if(dispatchReceipt)acknowledgeDispatch(dispatchReceipt); });
  }
  port.onmessage = event => {
    const message = event.data;
    if(message.type==='resource-batch'){
      const items=message.messages;
      if(!Array.isArray(items)||items.length<1||items.length>remoteResourceBatchLimit||
         items.includes(undefined)||!items.every(isRemoteResourceBatchItem)||!Number.isSafeInteger(message.transportSequence)||
         message.transportSequence!==lastTransportSequence+items.length){
        fail(Error('Invalid remote resource batch'));return;
      }
      if(queuedMessages+items.length>maxFrameOperations){fail(Error('Remote resource queue exceeds safety limit'));return;}
      lastTransportSequence=message.transportSequence;
      for(let index=0;index<items.length;index++)
        enqueueResourceMessage(items[index],index===items.length-1?message:null);
      return;
    }
    if(message.transportSequence!==undefined){
      if(!Number.isSafeInteger(message.transportSequence)||message.transportSequence!==lastTransportSequence+1){fail(Error('Invalid remote resource transport sequence'));return;}
      lastTransportSequence=message.transportSequence;
    }
    enqueueResourceMessage(message);
  };
  port.start?.();
  if(intentControl){
    // Never enter the resource FIFO: it can await native pipeline creation.
    intentControl.port.onmessage=event=>{
      if(stopped||failed)return;
      try{
         const message=event.data;
         if(intentControl.session&&message?.session!==intentControl.session)
           throw Error('Native intent control transport session mismatch');
         if(message?.type==='IntentMutationOpportunityCancel'){
           const status=routeControl?.status();
           if(!nativeMutationOpportunityEnabled||message.protocolVersion!==2||message.opportunityVersion!==1||message.authorityEpoch!==status?.authorityEpoch||
              message.consumerToken!==nativeConsumerToken||!Number.isSafeInteger(message.opportunityId)||message.opportunityId<1||message.opportunityId>lastNativeMutationOpportunity)
             throw Error('Invalid native mutation opportunity cancellation');
           // The original response may already be in transit. Never send a
           // second one or release a physical hold for this scheduling cancel.
           if(nativeMutationOpportunity?.opportunityId===message.opportunityId)publishNativeMutationOpportunity(false,'request-cancelled');
           return;
         }
         if(message?.type==='IntentMutationOpportunity'){
           const status=routeControl?.status();
           if(!nativeMutationOpportunityEnabled||!status?.clock||status.closed||nativeConsumerRetirement||nativeMutationHold||nativeMutationOpportunity||
              message.protocolVersion!==2||message.opportunityVersion!==1||message.authorityEpoch!==status.authorityEpoch||
              message.consumerToken!==nativeConsumerToken||!Number.isSafeInteger(message.opportunityId)||message.opportunityId!==lastNativeMutationOpportunity+1)
             throw Error('Invalid native mutation opportunity request');
           lastNativeMutationOpportunity=message.opportunityId;
           nativeMutationOpportunity={...message,preparedFrameSequence:pending?.sequence??null};
           if(message.preparedWorldBoundary&&(!pending?.preparedUploadsComplete||!sameNativeWorldBoundary(message.preparedWorldBoundary,pending.preparedWorldBoundary)))
             publishNativeMutationOpportunity(false,'prepared-frame-unavailable');
           else if(hidden||!active||!deviceConfigured)publishNativeMutationOpportunity();
           return;
         }
         if(message?.type==='IntentControlRetire'){
           const status=routeControl?.status();
           if(!status||status.closed||nativeConsumerRetirement||nativeMutationHold||nativeGpuFences.size||
              message.protocolVersion!==2||message.fenceVersion!==1||message.authorityEpoch!==status.authorityEpoch||
              message.sequence!==status.sequence||message.effectiveTime!==status.effectiveTime||
              message.clockSequence!==status.clock?.clockSequence||typeof message.retirementId!=='string'||!message.retirementId)
             throw Error('Invalid native GPU retirement boundary');
           nativeConsumerRetirement={...message,drained:false};
           nativeMutationOpportunity=null;
           if(admittingFrame?.prepared)admittingFrame.cancel();
           if(pending?.preparedWorldBoundary)cancelPreparedWorldFrame(pending.sequence);
           discardRetainedPreparations();
           // Freeze both rAF and standalone submissions before capturing the
           // queue. Resource jobs may finish, but cannot submit after this fence.
           routeControl.dispose();settleNativeControl(Error('Native GPU consumer is retiring'));
           drainNativeSubmissions().then(()=>{
             if(stopped||failed||nativeConsumerRetirement?.retirementId!==message.retirementId)return;
             nativeConsumerRetirement.drained=true;metrics.nativeRetiredAt=absoluteNow();
             intentControl.port.postMessage({...message,type:'intent-control-drained',accepted:true});
           }).catch(error=>fail(error));return;
         }
         if(message?.type==='IntentMutationQuiesce'){
           // Reuse only within this synchronous control event; never across an await or authority change.
           let checkedBindings;const quiescenceBindings=()=>checkedBindings??=admitClockBindings(pending,true);
           const status=routeControl?.status();
           const cropExpiry=message.preparedShieldCropExpiry&&copyNativeShieldCropExpiry(message.preparedShieldCropExpiry);
           const expirySource=cropExpiry&&routeControl?.shieldCropExpirySource(cropExpiry);
           const workdayPacket=pending?.metadata?.preparedWorkdayShield;
           const guardianExpiry=workdayPacket?.guardian&&sameWorkday(workdayPacket,message.preparedWorkdayShield)&&workdayPacket.guardian;
           const guardianExpirySource=guardianExpiry&&routeControl?.shieldCropExpirySource(guardianExpiry);
           const cropTemplate=message.preparedAnimalCropRouteTemplate??message.preparedAnimalCropStrikeTemplate;
           const encounterDraft=pending?.metadata?.encounterRetreatDraft;
           function replacesEncounterHome(binding){
             return !!encounterDraft&&!!binding.nativeHome&&pending.preparedUploadsComplete&&
               sameNativeWorldBoundary(pending.preparedWorldBoundary,message.preparedWorldBoundary)&&
               JSON.stringify(encounterDraft)===JSON.stringify(message.preparedEncounterRetreatDraft)&&
               binding.motionRecord?.canQuiesceForEncounterRetreat?.(encounterDraft)&&
               !quiescenceBindings().some(next=>next.nativeHome?.actorId===binding.nativeHome.actorId);
           }
           function replacesRetiredCropPeer(binding){
             if(!pending?.preparedUploadsComplete||
                !sameNativeWorldBoundary(pending.preparedWorldBoundary,message.preparedWorldBoundary))return false;
             const ruin=message.preparedCenterRuin;
             if(ruin?.retreatPeers&&sameCenter(ruin,pending.metadata.preparedCenterRuin)&&
                (binding.motionRecord?.completedCohortRetreatAt?.(message.effectiveTime)||centerRuinReplacesClock(ruin,binding)))
               return !quiescenceBindings().some(b=>b.nativeAnimalCrop?.actorId===binding.nativeAnimalCrop.actorId);
             const gateRuin=message.preparedBarrierAdditionTemplate;
             if(gateRuin?.finishedStrike&&sameNativeBarrierAdditionReference(gateRuin,pending.metadata.nativeBarrierAdditionTemplate)&&
                binding.motionRecord?.isRevoked()&&
                (sameNativeAnimalCropReference(gateRuin.finishedStrike.proof.reference,binding.nativeAnimalCrop)||
                 sameNativeAnimalCropReference(gateRuin.finishedStrike.proof.preparedReference,binding.nativeAnimalCrop))&&
                routeControl.stationaryGateRuinCurrent(gateRuin))
               return !quiescenceBindings().some(b=>b.nativeAnimalCrop);
             const arrival=message.preparedHomeArrivalTemplate;
             if(arrival&&sameNativeHomeArrivalReference(arrival,pending.metadata.nativeHomeArrivalTemplate)&&
                pending.preparedHomeArrivalLease?.isPrepared()&&
                binding.motionRecord?.canQuiesceForHomeArrival?.(arrival,message.effectiveTime))
               return !quiescenceBindings().some(b=>b.nativeAnimalCrop?.actorId===binding.nativeAnimalCrop.actorId);
             if(!cropTemplate||
                !sameNativeAnimalCropReference(pending.metadata.nativeAnimalCropTemplate,cropTemplate)||
                !binding.motionRecord?.canQuiescePastCohortRetirement?.(cropTemplate,message.effectiveTime))return false;
             return !quiescenceBindings().some(b=>b.nativeAnimalCrop?.actorId===binding.nativeAnimalCrop.actorId);
           }
           if(!status?.clock||status.closed||nativeMutationHold||message.protocolVersion!==2||message.fenceVersion!==1||
              message.authorityEpoch!==status.authorityEpoch||message.sequence!==status.sequence||
              message.effectiveTime!==status.effectiveTime||message.clockSequence!==status.clock.clockSequence||
              !Number.isSafeInteger(message.holdId)||message.holdId!==lastNativeMutationFence+1||
              cropExpiry&&(!expirySource||!sameNativeWorldBoundary(cropExpiry.worldBoundary,message.preparedWorldBoundary)||
                !sameNativeShieldCropExpiry(cropExpiry,pending?.metadata?.preparedShieldCropExpiry))||
              active?.clockBindings?.some(binding=>binding.routeRecord&&binding.routeRecord.safeUntil<message.effectiveTime&&!retainedCompletedEndpoint(binding,message.effectiveTime)&&
                !expirySource?.matches(binding.nativeAnimalCrop)&&
                !guardianExpirySource?.matches(binding.nativeAnimalCrop)&&
                !binding.motionRecord?.canQuiesceForHomeFlight?.(message.preparedHomeRouteTemplate)&&
                !binding.motionRecord?.canQuiesceFor?.(message.preparedAnimalCropRouteTemplate)&&
                !binding.motionRecord?.canQuiesceForRefugeReturn?.(message.preparedFarmArrivalTemplate)&&
                !replacesEncounterHome(binding)&&
                !replacesRetiredCropPeer(binding)))
             throw Error('Invalid or unsafe native mutation quiescence boundary');
           const preparedWorldBoundary=copyNativeWorldBoundary(message.preparedWorldBoundary??null);
           if(preparedWorldBoundary&&(!pending?.preparedUploadsComplete||!sameNativeWorldBoundary(pending.preparedWorldBoundary,preparedWorldBoundary))){
             intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});
             throw Error('Native mutation lacks its retained prepared command packet');
           }
           if(preparedWorldBoundary&&!!cropExpiry!==!!pending?.metadata?.preparedShieldCropExpiry||
              cropExpiry&&(message.preparedCenterRuin||Object.keys(message).some(k=>k.endsWith('Template'))||
                quiescenceBindings().some(binding=>binding.nativeAnimalCrop)))
             throw Error('Shield expiry hold lacks its prescribed stationary packet');
           if(message.preparedWorkdayShield||pending?.metadata?.preparedWorkdayShield&&preparedWorldBoundary)try{
             const cut=workdaySource(message.preparedWorkdayShield);
             if(!sameWorkday(cut,pending?.metadata?.preparedWorkdayShield)||!sameNativeWorldBoundary(cut.boundary,preparedWorldBoundary)||
                !sameNativeWorldBoundary(cut.previous,nativeWorldBoundary)||cut.initialClock!==message.clockSequence||
                cut.intent!==message.sequence||(cut.version===4?
                  quiescenceBindings().some(binding=>binding.nativeClockKey)||!protectedShieldStrikeClock(active?.admittedClockBindings??[],cut.strike):cut.version===3?!protectedShieldStrikeClock(quiescenceBindings(),cut.strike):cut.version===2?quiescenceBindings().some(binding=>binding.nativeClockKey):
                  cut.version===5?quiescenceBindings().some(binding=>binding.nativeClockKey)||!guardianExpirySource?.retired():
                  !routeControl.workdayIdleCurrent(cut.idle)||!quiescenceBindings().some(binding=>binding.semantic==='relative'&&
                    nativeIdleCycleAttestationCovers(cut.idle,binding.nativeIdleCycle))))
               throw Error('Workday Shield hold differs from the civil cohort');
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedCenterRuin||pending?.metadata?.preparedCenterRuin&&preparedWorldBoundary)try{
             const ruin=centerSource(message.preparedCenterRuin);
             if(!sameCenter(ruin,pending?.metadata?.preparedCenterRuin)||
                !sameNativeWorldBoundary(ruin.boundary,preparedWorldBoundary)||!sameNativeWorldBoundary(ruin.previous,nativeWorldBoundary)||
                ruin.intent!==message.sequence||ruin.initialClock!==message.clockSequence)
               throw Error('Center ruin hold has another source');
             const relatives=quiescenceBindings().filter(binding=>binding.semantic==='relative'&&binding.nativeAnimalCrop);
             const revoked=new Set(centerRuinClockRevocations(ruin));
             const owners=centerRuinAnimalOwners(ruin).filter(owner=>!revoked.has(owner));
             if(owners.some(owner=>!relatives.some(binding=>binding.motionRecord?.matchesCenterRuinOwner(owner)))||
                relatives.some(binding=>!owners.some(owner=>binding.motionRecord?.matchesCenterRuinOwner(owner))))
               throw Error('Center ruin hold lost its animal route');
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedIdleStrollStopTemplate)try{
             const ref=copyNativeIdleStrollStopReference(message.preparedIdleStrollStopTemplate);if(!sameNativeIdleStrollStopReference(ref,pending?.metadata?.nativeIdleStrollStopTemplate))throw Error('Native moving stop lacks its retained template');
             const bindings=quiescenceBindings();
             for(const gate of ref.gates)if(!bindings.some(b=>nativeStoppedGateClockMatches(b,gate,ref)))throw Error('Native moving stop lacks its prepared motor opening uniform');
             for(const owner of ref.routes){if(owner.state!==4)throw Error('Native moving stop has no suspended graphical owner');for(const field of ['age','x','z','yaw','phase','arrived','runPhase','walkPhase','carryPhase'])if(!bindings.some(b=>b.nativeStopped?.actorId===owner.nativeRoute.actorId&&b.semantic==='stop-value'&&b.stopField===field&&sameNativeIdleStrollStopReference(b.nativeStopped.stop,ref)))throw Error('Native moving stop lacks its prepared final-value uniforms');}
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedFarmArrivalStopTemplate)try{
             const ref=copyNativeFarmArrivalStopReference(message.preparedFarmArrivalStopTemplate);if(!sameNativeFarmArrivalStopReference(ref,pending?.metadata?.nativeFarmArrivalStopTemplate))throw Error('Native Farm stop lacks its retained template');
             const bindings=quiescenceBindings();
             for(const gate of ref.gates)if(!bindings.some(b=>nativeStoppedGateClockMatches(b,gate,ref)))throw Error('Native Farm stop lacks its prepared motor opening uniform');
             for(const owner of ref.routes){if(!bindings.some(b=>b.nativeStopped?.actorId===owner.nativeRoute.actorId&&b.semantic==='relative'&&sameNativeFarmArrivalStopReference(b.nativeStopped.stop,ref)))throw Error('Native Farm stop lacks its prepared relative clock');if(owner.state!==4)throw Error('Native Farm stop has no suspended graphical owner');for(const field of ['age','x','z','yaw','phase','arrived','runPhase','walkPhase','carryPhase'])if(!bindings.some(b=>b.nativeStopped?.actorId===owner.nativeRoute.actorId&&b.semantic==='stop-value'&&b.stopField===field&&sameNativeFarmArrivalStopReference(b.nativeStopped.stop,ref)))throw Error('Native Farm stop lacks its prepared final-value uniforms');}
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(preparedWorldBoundary&&pending?.metadata?.nativeTaskRouteStopTemplate&&!message.preparedTaskRouteStopTemplate){
             intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});
             throw Error('Native Task stop quiescence omitted its retained template');
           }
           if(message.preparedTaskRouteStopTemplate)try{
             const ref=copyNativeTaskRouteStopReference(message.preparedTaskRouteStopTemplate);
             if(!sameNativeTaskRouteStopReference(ref,pending?.metadata?.nativeTaskRouteStopTemplate))throw Error('Native Task stop lacks its retained template');
             const bindings=quiescenceBindings();
             for(const gate of ref.gates)if(!bindings.some(b=>nativeStoppedGateClockMatches(b,gate,ref)))
               throw Error('Native Task stop lacks its prepared motor opening uniform');
             for(const owner of ref.routes){
               if(owner.state!==4)throw Error('Native Task stop has no suspended graphical owner');
               const pose=bindings.filter(b=>b.nativeStopped?.actorId===owner.nativeRoute.actorId&&sameNativeTaskRouteStopReference(b.nativeStopped.stop,ref));
               if(!pose.some(b=>b.semantic==='relative'))throw Error('Native Task stop lacks its prepared relative clock');
               const fields=new Set(pose.filter(b=>b.semantic==='stop-value').map(b=>b.stopField));
               if(['age','x','z','yaw','phase','arrived','runPhase','walkPhase','carryPhase'].some(field=>!fields.has(field)))throw Error('Native Task stop lacks its prepared final-value uniforms');
             }
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if([message.preparedAnimalCropRouteTemplate,message.preparedAnimalCropStrikeTemplate,message.preparedBarrierAdditionTemplate,message.preparedTaskRouteStopTemplate,message.preparedFarmArrivalStopTemplate,message.preparedIdleStrollStopTemplate,message.preparedTaskActionTemplate,message.preparedTaskStartTemplate,message.preparedResumeTemplate,message.preparedTaskConsequenceTemplate,message.preparedTaskSettlementTemplate,message.preparedInitialIdleBodyTemplate,message.preparedIdleCycleTemplate,message.preparedIdleStrollTemplate,message.preparedFarmArrivalTemplate,message.preparedHomeRouteTemplate,message.preparedHomeArrivalTemplate].filter(Boolean).length>1)throw Error('Conflicting native quiescence templates');
           if(message.preparedBarrierAdditionTemplate||pending?.metadata?.nativeBarrierAdditionTemplate)try{
             const ref=copyNativeBarrierAdditionReference(message.preparedBarrierAdditionTemplate);
             if(!preparedWorldBoundary||ref.sourceControlSequence!==message.sequence||
                !sameNativeWorldBoundary(ref.worldBoundary,preparedWorldBoundary)||
                !sameNativeBarrierAdditionReference(ref,pending?.metadata?.nativeBarrierAdditionTemplate)||
                ref.collapse?.rate===5&&quiescenceBindings().some(binding=>binding.nativeClockKey)||
                ref.collapse&&!solidWallRuinSourceCurrent(ref,status))throw Error('Native solid addition lacks its retained template');
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedInitialIdleBodyTemplate)try{const ref=copyNativeInitialIdleBodyReference(message.preparedInitialIdleBodyTemplate);if(!sameNativeInitialIdleBodyReference(ref,pending?.metadata?.nativeInitialIdleBodyTemplate))throw Error('Native quiescence lacks its settlement template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.semantic==='relative'&&b.nativeInitialIdleBody&&sameNativeInitialIdleBodyReference(b.nativeInitialIdleBody,ref)))throw Error('Native initial Idle body has no prepared clock binding');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedIdleCycleTemplate)try{const ref=copyNativeIdleCycleReference(message.preparedIdleCycleTemplate);if(!sameNativeIdleCycleReference(ref,pending?.metadata?.nativeIdleCycleTemplate))throw Error('Native quiescence lacks its settlement template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.semantic==='relative'&&b.nativeIdleCycle&&sameNativeIdleCycleReference(b.nativeIdleCycle,ref)))throw Error('Native Idle cycle has no prepared clock binding');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedTaskSettlementTemplate)try{const ref=copyNativeTaskSettlementReference(message.preparedTaskSettlementTemplate);if(!sameNativeTaskSettlementReference(ref,pending?.metadata?.nativeTaskSettlementTemplate))throw Error('Native quiescence lacks its settlement template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.semantic==='relative'&&b.nativeSettlement&&sameNativeTaskSettlementReference(b.nativeSettlement,ref)))throw Error('Native settlement has no prepared clock binding');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedHomeArrivalTemplate)try{const ref=copyNativeHomeArrivalReference(message.preparedHomeArrivalTemplate);if(!sameNativeHomeArrivalReference(ref,pending?.metadata?.nativeHomeArrivalTemplate)||!pending?.preparedHomeArrivalLease?.isPrepared())throw Error('Native quiescence lacks its current Home absence template');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedIdleStrollTemplate)try{const ref=copyNativeIdleStrollReference(message.preparedIdleStrollTemplate);if(!sameNativeIdleStrollReference(ref,pending?.metadata?.nativeIdleStrollTemplate))throw Error('Native quiescence lacks its Idle stroll template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.semantic==='relative'&&b.nativeStroll&&sameNativeIdleStrollReference(b.nativeStroll,ref)))throw Error('Native Idle stroll has no prepared relative clock');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(encounterDraft||message.preparedEncounterRetreatDraft)try{
             if(!encounterDraft||JSON.stringify(encounterDraft)!==JSON.stringify(message.preparedEncounterRetreatDraft))
               throw Error('Encounter hold lost its retained source');
             routeControl.admitAnimalCrop(message.preparedAnimalCropRouteTemplate,
               {preparingWorldBoundary:preparedWorldBoundary,encounterRetreatDraft:encounterDraft});
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(cropTemplate||pending?.metadata.nativeAnimalCropTemplate)try{
             const ref=copyNativeAnimalCropReference(cropTemplate,message.preparedAnimalCropRouteTemplate?26:27);
             if(!sameNativeWorldBoundary(ref.worldBoundary,preparedWorldBoundary)||!sameNativeAnimalCropReference(ref,pending?.metadata.nativeAnimalCropTemplate)||
                !quiescenceBindings().some(b=>sameNativeAnimalCropReference(b.nativeAnimalCrop,ref)))throw Error('Animal crop lacks its retained clock');
           }catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedFarmArrivalTemplate)try{const ref=copyNativeFarmArrivalRouteReference(message.preparedFarmArrivalTemplate);if(!sameNativeFarmArrivalRouteReference(ref,pending?.metadata?.nativeFarmArrivalTemplate))throw Error('Native quiescence lacks its farm arrival template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.semantic==='relative'&&b.nativeFarmArrival&&sameNativeFarmArrivalRouteReference(b.nativeFarmArrival,ref)))throw Error('Native farm arrival has no prepared relative clock');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedHomeRouteTemplate)try{const ref=copyNativeHomeRouteReference(message.preparedHomeRouteTemplate);if(!sameNativeHomeRouteReference(ref,pending?.metadata?.nativeHomeRouteTemplate))throw Error('Native quiescence lacks its Home template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.semantic==='relative'&&b.nativeHome&&sameNativeHomeRouteReference(b.nativeHome,ref)))throw Error('Native Home has no prepared relative clock');}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           if(message.preparedTaskConsequenceTemplate){const ref=copyNativeTaskConsequenceReference(message.preparedTaskConsequenceTemplate);if(!sameNativeTaskConsequenceReference(ref,pending?.metadata?.nativeTaskConsequenceTemplate))throw Error('Native quiescence lacks its consequence template');const bindings=quiescenceBindings();if(!bindings.some(b=>b.nativeConsequence&&sameNativeTaskConsequenceReference(b.nativeConsequence,ref)))throw Error('Native consequence has no prepared clock binding');}
           if(message.preparedTaskActionTemplate){const ref=copyNativeTaskActionReference(message.preparedTaskActionTemplate);if(!sameNativeTaskActionReference(ref,pending?.metadata?.nativeTaskActionTemplate)){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw Error('Native quiescence lacks its action template');}routeControl.admitAction(ref,{preparingWorldBoundary:preparedWorldBoundary});}
           if(message.preparedTaskStartTemplate&&(message.preparedResumeTemplate||!sameNativeTaskStartReference(copyNativeTaskStartReference(message.preparedTaskStartTemplate),pending?.metadata?.nativeTaskStartTemplate))){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw Error('Native quiescence lacks its first-task template');}
           if(message.preparedResumeTemplate&&!sameNativeResumeReference(copyNativeResumeReference(message.preparedResumeTemplate),pending?.metadata?.nativeResumeTemplate)){
             intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw Error('Native quiescence lacks its deferred template');
           }
           if(message.preparedTaskRouteStopTemplate||message.preparedFarmArrivalStopTemplate||message.preparedIdleStrollStopTemplate||message.preparedResumeTemplate||message.preparedTaskStartTemplate||message.preparedTaskActionTemplate||message.preparedTaskConsequenceTemplate||message.preparedTaskSettlementTemplate||message.preparedInitialIdleBodyTemplate||message.preparedIdleCycleTemplate||message.preparedFarmArrivalTemplate||message.preparedHomeRouteTemplate||message.preparedIdleStrollTemplate||message.preparedHomeArrivalTemplate)try{quiescenceBindings();}catch(error){intentControl.port.postMessage({...message,type:'intent-mutation-quiesced',accepted:false});throw error;}
           lastNativeMutationFence=message.holdId;nativeMutationHold={...message,quiesced:false,shieldCropExpirySource:expirySource};
           if(preparedWorldBoundary)nativeMutationHold.preparedFrameSequence=pending.sequence;
           Promise.resolve(device.queue.onSubmittedWorkDone()).then(()=>{
             if(stopped||failed||nativeMutationHold?.holdId!==message.holdId)return;
             nativeMutationHold.quiesced=true;metrics.nativeMutationQuiescedAt=absoluteNow();
             intentControl.port.postMessage({type:'intent-mutation-quiesced',...(encounterDraft?{preparedEncounterRetreatDraft:encounterDraft}:{}),fenceVersion:1,session:intentControl.session,
               authorityEpoch:message.authorityEpoch,holdId:message.holdId,sequence:message.sequence,
               effectiveTime:message.effectiveTime,clockSequence:message.clockSequence,accepted:true,
               ...(message.preparedInitialIdleBodyTemplate?{nativeInitialIdleBodyVersion:1,preparedInitialIdleBodyTemplate:copyNativeInitialIdleBodyReference(message.preparedInitialIdleBodyTemplate)}:{}),...(message.preparedIdleCycleTemplate?{nativeIdleCycleVersion:1,preparedIdleCycleTemplate:copyNativeIdleCycleReference(message.preparedIdleCycleTemplate)}:{}),...(message.preparedTaskSettlementTemplate?{nativeTaskSettlementVersion:1,preparedTaskSettlementTemplate:copyNativeTaskSettlementReference(message.preparedTaskSettlementTemplate)}:{}),
               ...(message.preparedHomeArrivalTemplate?{nativeHomeArrivalVersion:1,preparedHomeArrivalTemplate:copyNativeHomeArrivalReference(message.preparedHomeArrivalTemplate)}:{}),
               ...(message.preparedIdleStrollStopTemplate?{nativeIdleStrollStopVersion:1,preparedIdleStrollStopTemplate:copyNativeIdleStrollStopReference(message.preparedIdleStrollStopTemplate)}:{}),
               ...(message.preparedTaskRouteStopTemplate?{nativeTaskRouteStopVersion:1,preparedTaskRouteStopTemplate:copyNativeTaskRouteStopReference(message.preparedTaskRouteStopTemplate)}:{}),
               ...(message.preparedBarrierAdditionTemplate?{nativeBarrierAdditionVersion:1,preparedBarrierAdditionTemplate:copyNativeBarrierAdditionReference(message.preparedBarrierAdditionTemplate)}:{}),
               ...(message.preparedFarmArrivalStopTemplate?{nativeFarmArrivalStopVersion:1,preparedFarmArrivalStopTemplate:copyNativeFarmArrivalStopReference(message.preparedFarmArrivalStopTemplate)}:{}),
               ...(message.preparedIdleStrollTemplate?{nativeIdleStrollVersion:1,preparedIdleStrollTemplate:copyNativeIdleStrollReference(message.preparedIdleStrollTemplate)}:{}),
               ...(message.preparedAnimalCropRouteTemplate?{nativeAnimalCropRouteVersion:1,preparedAnimalCropRouteTemplate:cropTemplate}:{}),
               ...(message.preparedAnimalCropStrikeTemplate?{nativeAnimalCropStrikeVersion:1,preparedAnimalCropStrikeTemplate:cropTemplate}:{}),
               ...(message.preparedFarmArrivalTemplate?{nativeFarmArrivalVersion:1,preparedFarmArrivalTemplate:copyNativeFarmArrivalRouteReference(message.preparedFarmArrivalTemplate)}:{}),
               ...(message.preparedHomeRouteTemplate?{nativeHomeRouteVersion:1,preparedHomeRouteTemplate:copyNativeHomeRouteReference(message.preparedHomeRouteTemplate)}:{}),
               ...(message.preparedTaskStartTemplate?{nativeTaskStartVersion:1,preparedTaskStartTemplate:copyNativeTaskStartReference(message.preparedTaskStartTemplate)}:{}),
               ...(message.preparedTaskConsequenceTemplate?{nativeTaskConsequenceVersion:1,preparedTaskConsequenceTemplate:copyNativeTaskConsequenceReference(message.preparedTaskConsequenceTemplate)}:{}),
               ...(cropExpiry?{preparedShieldCropExpiry:cropExpiry}:{}),...(message.preparedWorkdayShield?{preparedWorkdayShield:message.preparedWorkdayShield}:{}),...(message.preparedCenterRuin?{preparedCenterRuin:message.preparedCenterRuin}:{}),...(preparedWorldBoundary?{preparedWorldBoundary,preparedFrameSequence:nativeMutationHold.preparedFrameSequence}:{})});
           }).catch(error=>fail(error));return;
         }
         if(message?.type==='IntentMutationRelease'){
           const status=routeControl?.status(),hold=nativeMutationHold;
           if(!hold?.quiesced||!status?.clock||status.closed||message.protocolVersion!==2||message.fenceVersion!==1||
              message.authorityEpoch!==status.authorityEpoch||message.holdId!==hold.holdId||
              message.heldSequence!==hold.sequence||message.heldTime!==hold.effectiveTime||message.heldClockSequence!==hold.clockSequence||
              message.sequence!==status.sequence||message.effectiveTime!==status.effectiveTime||message.clockSequence!==status.clock.clockSequence||
              status.clock.committedThrough<hold.effectiveTime||typeof message.committed!=='boolean')throw Error('Invalid native mutation release boundary');
           if(message.nativeHomeArrivals!==undefined&&(!Array.isArray(message.nativeHomeArrivals)||!message.committed||message.nativeHomeArrivals.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native Home arrival attestation');
           if(message.nativeResumedRoutes!==undefined&&(!Array.isArray(message.nativeResumedRoutes)||!message.committed||message.nativeResumedRoutes.some(value=>value?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native resume attestation');
           if(message.nativeStartedRoutes!==undefined&&(!Array.isArray(message.nativeStartedRoutes)||!message.committed||message.nativeStartedRoutes.some(value=>value?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native first-task attestation');
           if(message.nativeStrollStops!==undefined&&(!Array.isArray(message.nativeStrollStops)||!message.committed))throw Error('Uncommitted native moving stop attestation');
           if(message.nativeTaskRouteStops!==undefined&&(!Array.isArray(message.nativeTaskRouteStops)||!message.committed))throw Error('Uncommitted native Task stop attestation');
           if(message.nativeBarrierAdditions!==undefined&&(!Array.isArray(message.nativeBarrierAdditions)||message.nativeBarrierAdditions.length!==1||!message.committed||!hold.preparedBarrierAdditionTemplate))throw Error('Uncommitted or unsolicited native solid addition');
           if(message.nativeFarmArrivalStops!==undefined&&(!Array.isArray(message.nativeFarmArrivalStops)||!message.committed))throw Error('Uncommitted native Farm stop attestation');
           if(message.nativeStrolls!==undefined&&(!Array.isArray(message.nativeStrolls)||!message.committed||message.nativeStrolls.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native Idle stroll attestation');

           const encounter=hold.preparedEncounterRetreatDraft;
           if(message.acquiredEncounterRetreatHit!==undefined||message.committed&&encounter){
             if(!encounter||!message.committed||!Number.isSafeInteger(message.acquiredEncounterRetreatHit)||
                status.sequence!==hold.sequence+3||status.clock.clockSequence!==hold.clockSequence+2||
                status.clock.committedThrough!==encounter.at||message.worldBoundary?.effectiveTime!==encounter.at)
               throw Error('Encounter GO differs from the held substep');
           }
           const cropField=hold.preparedAnimalCropRouteTemplate?'nativeAnimalCropRoutes':hold.preparedAnimalCropStrikeTemplate?'nativeAnimalCropStrikes':null;
           for(const field of ['nativeAnimalCropRoutes','nativeAnimalCropStrikes']){
             if(message[field]!==undefined&&(field!==cropField||!message.committed||!Array.isArray(message[field])||message[field].length!==1))
               throw Error('Unsolicited animal crop acquisition');
           }
           if(message.nativeFarmArrivals!==undefined&&(!Array.isArray(message.nativeFarmArrivals)||!message.committed||message.nativeFarmArrivals.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native farm arrival attestation');
           if(message.nativeHomes!==undefined&&(!Array.isArray(message.nativeHomes)||!message.committed||message.nativeHomes.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native Home attestation');
           if(message.nativeInitialIdleBodies!==undefined&&(!Array.isArray(message.nativeInitialIdleBodies)||!message.committed||message.nativeInitialIdleBodies.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native initial Idle body attestation');
           if(message.nativeIdleCycles!==undefined&&(!Array.isArray(message.nativeIdleCycles)||!message.committed||message.nativeIdleCycles.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native Idle cycle attestation');
           if(message.nativeSettlements!==undefined&&(!Array.isArray(message.nativeSettlements)||!message.committed||message.nativeSettlements.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native settlement attestation');
           if(message.nativeConsequences!==undefined&&(!Array.isArray(message.nativeConsequences)||!message.committed||message.nativeConsequences.some(v=>v?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native consequence attestation');
           if(message.nativeActions!==undefined&&(!Array.isArray(message.nativeActions)||!message.committed||message.nativeActions.some(value=>value?.reference?.sourceControlSequence!==hold.sequence)))throw Error('Uncommitted or mismatched native action attestation');
           if(message.nativeSuspendedBodies!==undefined&&(!Array.isArray(message.nativeSuspendedBodies)||!message.committed))throw Error('Uncommitted native suspension attestation');
           if(message.acquiredWorkdayShield!==undefined&&(!message.committed||!hold.preparedWorkdayShield))
             throw Error('Unsolicited workday Shield acquisition');
           if(message.acquiredCenterRuin!==undefined&&(!message.committed||!hold.preparedCenterRuin))
             throw Error('Unsolicited center ruin acquisition');
           if(message.committed){
             const boundary=copyNativeWorldBoundary(message.worldBoundary??null);
             if(hold.preparedWorkdayShield){
               const cut=hold.preparedWorkdayShield;
               if(!pending||pending.sequence!==hold.preparedFrameSequence||!sameWorkday(cut,pending.metadata.preparedWorkdayShield)||
                  !sameNativeWorldBoundary(cut.previous,nativeWorldBoundary)||!verifiesWorkday(cut,boundary,message.acquiredWorkdayShield)||
                  status.sequence!==hold.sequence+workdayShieldIntentDelta(cut)||status.clock.clockSequence!==hold.clockSequence+1||
                  status.clock.rate!==workdayShieldRate(cut)||
                  (cut.version===4?pending.preparedClockBindings.some(binding=>binding.nativeClockKey)||
                    !routeControl.shieldCropExpirySource(workdayShieldCompletedStrike(cut))?.retired():
                    cut.version===3?!protectedShieldStrikeClock(pending.preparedClockBindings,cut.strike):cut.version===2?pending.preparedClockBindings.some(binding=>binding.nativeClockKey):
                    cut.version===5?pending.preparedClockBindings.some(binding=>binding.nativeClockKey)||
                      !routeControl.shieldCropExpirySource({...cut.guardian,worldBoundary:boundary})?.retired():
                    !routeControl.workdayHomeCurrent(cut.home)||!pending.preparedClockBindings.some(binding=>binding.semantic==='relative'&&
                      nativeIdleCycleAttestationCovers(cut.idle,binding.nativeIdleCycle))))throw Error('Workday Shield GO differs from the civil cohort');
               pending.admittedWorldBoundary=boundary;
             }
             if(hold.preparedCenterRuin){
               const other=['nativeBarrierAdditions','nativeSuspendedBodies','nativeResumedRoutes','nativeStartedRoutes',
                'nativeActions','nativeConsequences','nativeSettlements','nativeInitialIdleBodies','nativeIdleCycles',
                'nativeStrollStops','nativeFarmArrivalStops','nativeTaskRouteStops','nativeStrolls','nativeHomes',
                'nativeAnimalCropRoutes','nativeAnimalCropStrikes','nativeFarmArrivals','nativeHomeArrivals'];
               if(!pending||pending.sequence!==hold.preparedFrameSequence||other.some(key=>message[key]?.length)||
                  !sameCenter(hold.preparedCenterRuin,pending.metadata.preparedCenterRuin)||
                  !verifiesCenter(hold.preparedCenterRuin,boundary,message.acquiredCenterRuin)||
                  status.clock.clockSequence!==hold.clockSequence+1||status.sequence!==hold.sequence+centerRuinClockRevocations(hold.preparedCenterRuin).length||
                  !sameNativeWorldBoundary(hold.preparedCenterRuin.previous,nativeWorldBoundary))
                 throw Error('Center ruin GO lacks the reserved packet or clock');
               requireCenterRuinClocks(pending,pending.preparedClockBindings,hold.preparedCenterRuin,{committing:true});
               pending.admittedWorldBoundary=boundary;
             }
             if(hold.preparedWorldBoundary&&!hold.preparedWorkdayShield&&!hold.preparedCenterRuin&&!hold.preparedAnimalCropRouteTemplate&&!hold.preparedAnimalCropStrikeTemplate&&!hold.preparedBarrierAdditionTemplate&&!hold.preparedResumeTemplate&&!hold.preparedTaskStartTemplate&&!hold.preparedTaskActionTemplate&&!hold.preparedTaskConsequenceTemplate&&!hold.preparedTaskSettlementTemplate&&!hold.preparedInitialIdleBodyTemplate&&!hold.preparedIdleCycleTemplate&&!hold.preparedFarmArrivalTemplate&&!hold.preparedHomeRouteTemplate&&!hold.preparedTaskRouteStopTemplate&&!hold.preparedFarmArrivalStopTemplate&&!hold.preparedIdleStrollStopTemplate&&!hold.preparedIdleStrollTemplate&&!hold.preparedHomeArrivalTemplate&&!sameNativeWorldBoundary(hold.preparedWorldBoundary,boundary))throw Error('Native release differs from its prepared command receipt');
             if(worldBoundaryRequired&&(!boundary||boundary.authorityEpoch!==status.authorityEpoch||
                boundary.nativeSession!==status.clock.nativeSession||boundary.effectiveTime!==message.effectiveTime||
                nativeWorldBoundary&&boundary.ticket<=nativeWorldBoundary.ticket))throw Error('Invalid committed world resource boundary');
             if(hold.preparedBarrierAdditionTemplate){
               const other=['nativeTaskRouteStops','nativeFarmArrivalStops','nativeStrollStops','nativeFarmArrivals','nativeStrolls','nativeIdleCycles','nativeInitialIdleBodies','nativeSettlements','nativeConsequences','nativeActions','nativeStartedRoutes','nativeSuspendedBodies','nativeResumedRoutes','nativeHomes','nativeHomeArrivals'];
               if(other.some(key=>message[key]?.length)||message.nativeBarrierAdditions?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native solid addition lost its retained frame');
               const binding=copyNativeBarrierAdditionAttestation(message.nativeBarrierAdditions[0]);
               if(!sameNativeBarrierAdditionReference(binding.preparedReference,hold.preparedBarrierAdditionTemplate)||!sameNativeWorldBoundary(binding.reference.worldBoundary,boundary)||binding.reference.sourceControlSequence!==hold.sequence)throw Error('Native solid addition differs from its retained frame');
               const cut=binding.reference.collapse;
               if(cut&&(status.sequence!==hold.sequence||status.clock.clockSequence!==hold.clockSequence+1||
                  status.clock.committedThrough!==cut.end||status.clock.rate!==(cut.rate??1)||hold.clockSequence!==cut.clockSequence||
                  message.nativeAnimalCropRoutes?.length||message.nativeAnimalCropStrikes?.length||
                  !sameNativeWorldBoundary(cut.previous,nativeWorldBoundary)))
                 throw Error('Native wall ruin GO changed its reserved clock or world');
               assertGateRuinRoute(pending,pending.preparedClockBindings,binding.reference);
               if(binding.reference.removal)assertRetainedGateRemoval(binding.reference.removal,pending.preparedClockBindings,{committing:true});
               if(recoveredGateRuin&&sameNativeWorldBoundary(cut?.previous,recoveredGateRuin.collapse.previous))
                 recoveredGateRuin=null;
               pending.admittedWorldBoundary=boundary;pending.admittedBarrierAdditionBinding=binding;
               for(const clock of clockBindings.values())if(clock.nativeBarrierAddition&&sameNativeBarrierAdditionReference(clock.nativeBarrierAddition,binding.preparedReference)){
                 if(clock.barrierOrigin.proof){if(clock.barrierOrigin.proof===binding)continue;throw Error('Native solid Repair origin already acquired');}
                 // Several physical uniforms share this object. Install once.
                 clock.barrierOrigin.proof=binding;
               }
             }
             if(hold.preparedTaskRouteStopTemplate){
               const other=['nativeFarmArrivalStops','nativeStrollStops','nativeFarmArrivals','nativeStrolls','nativeIdleCycles','nativeInitialIdleBodies','nativeSettlements','nativeConsequences','nativeActions','nativeStartedRoutes','nativeSuspendedBodies','nativeResumedRoutes','nativeHomes','nativeHomeArrivals'];
               if(other.some(key=>message[key]?.length)||message.nativeTaskRouteStops?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native Task stop lost its retained frame');
               const binding=copyNativeTaskRouteStopAttestation(message.nativeTaskRouteStops[0]);
               if(!binding.projection||!sameNativeTaskRouteStopReference(binding.preparedReference,hold.preparedTaskRouteStopTemplate)||!sameNativeWorldBoundary(binding.reference.worldBoundary,boundary))throw Error('Native Task stop differs from its final projection');
               routeControl.installTaskRouteStops(boundary,[binding]);pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeTaskRouteStops?.length)throw Error('Native Task stop lacks its retained template');
             if(message.nativeFarmArrivalStops?.length&&!hold.preparedFarmArrivalStopTemplate)throw Error('Native Farm stop lacks its retained template');
             if(hold.preparedFarmArrivalStopTemplate){
               if(message.nativeStrollStops?.length||message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeHomes?.length||message.nativeHomeArrivals?.length||message.nativeFarmArrivalStops?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native Farm stop lost its retained frame');
               const binding=copyNativeFarmArrivalStopAttestation(message.nativeFarmArrivalStops[0]);if(!binding.projection||!sameNativeFarmArrivalStopReference(binding.preparedReference,hold.preparedFarmArrivalStopTemplate)||!sameNativeWorldBoundary(binding.reference.worldBoundary,boundary))throw Error('Native Farm stop differs from its final projection');
               routeControl.installFarmArrivalStops(boundary,[binding]);pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeFarmArrivalStops?.length)throw Error('Native Farm stop lacks its retained template');
             if(hold.preparedIdleStrollStopTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeHomes?.length||message.nativeHomeArrivals?.length||message.nativeStrollStops?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native moving stop lost its retained frame');
               const binding=copyNativeIdleStrollStopAttestation(message.nativeStrollStops[0]);if(!binding.projection||!sameNativeIdleStrollStopReference(binding.preparedReference,hold.preparedIdleStrollStopTemplate)||!sameNativeWorldBoundary(binding.reference.worldBoundary,boundary))throw Error('Native moving stop differs from its final projection');
               routeControl.installStrollStops(boundary,[binding]);pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeStrollStops?.length)throw Error('Native moving stop lacks its retained template');
             if(hold.preparedHomeArrivalTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeHomes?.length||message.nativeHomeArrivals?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native Home absence lost its retained frame');
               const binding=copyNativeHomeArrivalAttestation(message.nativeHomeArrivals[0]);if(!sameNativeHomeArrivalReference(binding.preparedReference,hold.preparedHomeArrivalTemplate)||!sameNativeWorldBoundary(binding.reference.worldBoundary,boundary))throw Error('Native Home absence names another retained template');pending.preparedHomeArrivalLease?.validateCommitted(binding);if(!pending.preparedHomeArrivalLease)throw Error('Native Home absence lost its prepared source');pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeHomeArrivals?.length)throw Error('Native Home absence lacks its retained template');
             if(hold.preparedIdleStrollTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeHomes?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeStrolls?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native Idle stroll lost its retained frame');
               const binding=copyNativeIdleStrollAttestation(message.nativeStrolls[0]);if(!sameNativeIdleStrollReference(binding.preparedReference,hold.preparedIdleStrollTemplate))throw Error('Native Idle stroll names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeStrolls?.length)throw Error('Native Idle stroll lacks its retained template');
             if(cropField){
               const ref=hold.preparedAnimalCropRouteTemplate??hold.preparedAnimalCropStrikeTemplate;
               const binding=copyNativeAnimalCropAttestation(message[cropField]?.[0],ref.kind);
               if(!pending||pending.sequence!==hold.preparedFrameSequence||binding.reference.sourceControlSequence!==(encounter?hold.sequence+2:hold.sequence)||
                  !sameNativeAnimalCropReference(ref,binding.preparedReference)||
                  Object.keys(message).some(k=>k!==cropField&&k.startsWith('native')&&Array.isArray(message[k])&&message[k].length))
                 throw Error('Animal crop release differs from its retained frame');
               if(encounter&&!routeControl.verifyEncounterRetreatGo(encounter,binding,message.acquiredEncounterRetreatHit))
                 throw Error('Encounter GO lacks the issued revocation and request');
               routeControl.installAnimalCrop(boundary,binding);
               retainAcquiredCropClock(pending,ref);
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }
             if(hold.preparedFarmArrivalTemplate){
               if(message.nativeHomes?.length||message.nativeStrollStops?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeFarmArrivals?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native farm arrival lost its retained frame');
               const binding=copyNativeFarmArrivalRouteAttestation(message.nativeFarmArrivals[0]);if(!sameNativeFarmArrivalRouteReference(binding.preparedReference,hold.preparedFarmArrivalTemplate))throw Error('Native farm arrival names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeFarmArrivals?.length)throw Error('Native farm arrival lacks its retained template');
             if(hold.preparedHomeRouteTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeHomes?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native Home lost its retained frame');
               const binding=copyNativeHomeRouteAttestation(message.nativeHomes[0]);if(!sameNativeHomeRouteReference(binding.preparedReference,hold.preparedHomeRouteTemplate))throw Error('Native Home names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeHomes?.length)throw Error('Native Home lacks its retained template');
             if(hold.preparedInitialIdleBodyTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeSettlements?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeInitialIdleBodies?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native initial Idle body lost its retained frame');
               const binding=copyNativeInitialIdleBodyAttestation(message.nativeInitialIdleBodies[0]);if(!sameNativeInitialIdleBodyReference(binding.preparedReference,hold.preparedInitialIdleBodyTemplate))throw Error('Native initial Idle body names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeInitialIdleBodies?.length)throw Error('Native initial Idle body lacks its retained template');
             if(hold.preparedIdleCycleTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeInitialIdleBodies?.length||message.nativeSettlements?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeIdleCycles?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native Idle cycle lost its retained frame');
               const binding=copyNativeIdleCycleAttestation(message.nativeIdleCycles[0]);if(!sameNativeIdleCycleReference(binding.preparedReference,hold.preparedIdleCycleTemplate))throw Error('Native Idle cycle names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeIdleCycles?.length)throw Error('Native Idle cycle lacks its retained template');
             if(hold.preparedTaskSettlementTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeSettlements?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native settlement lost its retained frame');
               const binding=copyNativeTaskSettlementAttestation(message.nativeSettlements[0]);if(!sameNativeTaskSettlementReference(binding.preparedReference,hold.preparedTaskSettlementTemplate))throw Error('Native settlement names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeSettlements?.length)throw Error('Native settlement lacks its retained template');
             if(hold.preparedTaskConsequenceTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeSettlements?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeConsequences?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native consequence lost its retained frame');
               const binding=copyNativeTaskConsequenceAttestation(message.nativeConsequences[0]);if(!sameNativeTaskConsequenceReference(binding.preparedReference,hold.preparedTaskConsequenceTemplate))throw Error('Native consequence names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
               for(const [key,clock] of clockBindings)if(clock.nativeGate&&sameNativeWorldBoundary(clock.nativeGate.worldBoundary,binding.preparedReference.worldBoundary)){if(!binding.gateIds.includes(clock.nativeGate.gateId))throw Error('Native consequence did not attest its gate');clockBindings.set(key,{...clock,executionEpoch:binding.reference.worldBoundary.effectiveTime});}
             }else if(message.nativeConsequences?.length)throw Error('Native consequence lacks its retained template');
             if(hold.preparedTaskActionTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeActions?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Native action lost its retained frame');
               const binding=copyNativeTaskActionAttestation(message.nativeActions[0]);if(!sameNativeTaskActionReference(binding.preparedReference,hold.preparedTaskActionTemplate))throw Error('Native action names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
             }else if(message.nativeActions?.length)throw Error('Native action lacks a retained template');
             if(hold.preparedTaskStartTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length||message.nativeStartedRoutes?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('First task lost its retained frame');
               const binding=copyNativeTaskStartAttestation(message.nativeStartedRoutes[0]);if(!sameNativeTaskStartReference(binding.preparedReference,hold.preparedTaskStartTemplate))throw Error('First task names another retained template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
               for(const [key,clock] of clockBindings)if(clock.nativeGate&&sameNativeWorldBoundary(clock.nativeGate.worldBoundary,binding.preparedReference.worldBoundary)){if(!binding.gateIds.includes(clock.nativeGate.gateId))throw Error('First task did not attest its gate');clockBindings.set(key,{...clock,executionEpoch:binding.reference.worldBoundary.effectiveTime});}
             }else if(message.nativeStartedRoutes?.length)throw Error('First-task attestation lacks a retained template');
             if(hold.preparedResumeTemplate){
               if(message.nativeFarmArrivals?.length||message.nativeStrolls?.length||message.nativeIdleCycles?.length||message.nativeInitialIdleBodies?.length||message.nativeHomeArrivals?.length||message.nativeHomes?.length||message.nativeSettlements?.length||message.nativeConsequences?.length||message.nativeActions?.length||message.nativeStartedRoutes?.length||message.nativeSuspendedBodies?.length||message.nativeResumedRoutes?.length!==1||!pending||pending.sequence!==hold.preparedFrameSequence)throw Error('Deferred native resume lost its prepared frame');
               const binding=copyNativeResumeAttestation(message.nativeResumedRoutes[0]);if(!sameNativeResumeReference(binding.preparedReference,hold.preparedResumeTemplate))throw Error('Native resume names another prepared template');
               pending.admittedMotionBinding=binding;pending.admittedWorldBoundary=boundary;
               for(const [key,clock] of clockBindings)if(clock.nativeGate&&sameNativeWorldBoundary(clock.nativeGate.worldBoundary,binding.preparedReference.worldBoundary)){
                 if(!binding.gateIds.includes(clock.nativeGate.gateId))throw Error('Native resume did not attest its prepared gate');clockBindings.set(key,{...clock,executionEpoch:binding.reference.worldBoundary.effectiveTime});
               }
             }else if(message.nativeResumedRoutes?.some(value=>value.preparedReference))throw Error('Deferred attestation without a retained template');
             const shieldStop=pending?.metadata?.preparedShieldCropStop;
             if(!!shieldStop!==!!routeControl.shieldCropStopAtBoundary(boundary)||shieldStop&&(
                !sameNativeWorldBoundary(boundary,shieldStop.worldBoundary)||pending.sequence!==hold.preparedFrameSequence||
                !routeControl.shieldCropStopCurrent(shieldStop,{revoked:true})||
                pending.admittedClockBindings.some(binding=>!!binding.nativeAnimalCrop)))
               throw Error('Native Shield GO lacks its prescribed stationary packet');
             if(hold.preparedShieldCropExpiry&&(!hold.shieldCropExpirySource?.retired()||
                !sameNativeShieldCropExpiry(hold.preparedShieldCropExpiry,pending?.metadata?.preparedShieldCropExpiry)||
                pending.sequence!==hold.preparedFrameSequence||pending.admittedClockBindings.some(binding=>binding.nativeAnimalCrop)))
               throw Error('Native Shield GO lacks the retired crop successor');
             routeControl.installSuspendedBodies(boundary,message.nativeSuspendedBodies??[]);
             routeControl.installResumedRoutes(boundary,message.nativeResumedRoutes??[]);
             routeControl.installStartedRoutes(boundary,message.nativeStartedRoutes??[]);
             routeControl.installActions(boundary,message.nativeActions??[]);
             routeControl.installConsequences(boundary,message.nativeConsequences??[]);
             routeControl.installInitialIdleBodies(boundary,message.nativeInitialIdleBodies??[]);
             routeControl.installIdleCycles(boundary,message.nativeIdleCycles??[]);
             routeControl.installSettlements(boundary,message.nativeSettlements??[]);
             routeControl.installHomes(boundary,message.nativeHomes??[]);
             if(message.nativeFarmArrivals?.length)routeControl.installFarmArrivals(boundary,message.nativeFarmArrivals);
             if(message.nativeStrolls?.length)routeControl.installStrolls(boundary,message.nativeStrolls);
             if(hold.preparedTaskActionTemplate)pending.admittedActionRecord=routeControl.admitAction(hold.preparedTaskActionTemplate);
             nativeWorldBoundary=boundary;
             // Retiming can acquire later than the drained hold. The actual
             // certified world boundary, rather than the earlier fence time,
             // is the first legal presentation of this committed generation.
             nativeMutationFloor=Math.max(nativeMutationFloor??0,boundary.effectiveTime);
             nativeMutationEpoch++;
             invalidatePendingNativeWorld('Native mutation invalidated the prepared frame');
           }
           nativeMutationFloor=Math.max(nativeMutationFloor??0,hold.effectiveTime);nativeMutationHold=null;
           if(!message.committed&&pending?.preparedWorldBoundary)cancelPreparedWorldFrame(pending.sequence);
           if(message.committed&&worldBoundaryRequired)publishWorldBoundary();
           settleMutationSubmissions();
            metrics.nativeMutationReleasedAt=absoluteNow();
            // Finish a presentation missed during this hold as soon as its
            // direct release is installed. Reuse all normal draw validations;
            // do not create another RAF chain or replay a revoked generation.
            if(hold.presentationMissed)draw('mutation-release');
            return;
         }
         if(message?.type==='IntentControlFence'){
          const status=routeControl?.status();
          if(!status||status.closed||message.protocolVersion!==2||message.fenceVersion!==1||
             !Number.isFinite(message.effectiveTime)||message.effectiveTime<0||
             !Number.isSafeInteger(message.fenceId)||message.fenceId<1||
             message.authorityEpoch!==status.authorityEpoch||message.sequence!==status.sequence||
              message.effectiveTime!==status.effectiveTime||message.clockSequence!==status.clock?.clockSequence||
              message.fenceId!==lastNativeGpuFence+1||nativeGpuFences.size>=64)
            throw Error('Invalid native GPU fence boundary');
          lastNativeGpuFence=message.fenceId;nativeGpuFences.add(message.fenceId);
          const rows=recoveredSubmission?.members??[recoveredSubmission];
          const motorSamples=recoveredSubmission?.gateMotorSamples??recoveredSubmission?.ruinMotorSamples;
          const wallRepair=recoveredSubmission?.wallRepair;
          const recoveredAtFence=recoveredSubmission?.elapsed===message.effectiveTime&&
            (recoveredSubmission.worldBoundary===undefined||sameNativeWorldBoundary(nativeRouteFrame?.worldBoundary,recoveredSubmission.worldBoundary))&&
            (!recoveredSubmission.removedGateId||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              nativeRouteFrame.bindings.every(binding=>!gateClockRemoved(binding)))&&
            (!wallRepair||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              recoveredWallRepairSampleMatches(submittedWallRepair(nativeRouteFrame,wallRepair),wallRepair))&&
            (!motorSamples||motorSamples.every(gate=>
              nativeRouteFrame?.bindings.some(b=>recoveryGateMatches(b,gate.nativeGate.gateId,gate.nativeGate.worldBoundary)&&
                b.elapsed===gate.gateElapsed)))&&
            (!recoveredSubmission.gateMotorSamples||sameNativeWorldBoundary(nativeRouteFrame?.worldBoundary,recoveredSubmission.worldBoundary))&&
            (!recoveredSubmission.pendingNightApproach||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              nativeRouteFrame.bindings.every(binding=>binding.nativeGate)&&
              samePendingAnimalCrop(active?.metadata.recoveredPendingNightApproach,recoveredSubmission.pendingNightApproach))&&
            (!recoveredSubmission.pendingGateMotion||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              nativeRouteFrame.bindings.every(binding=>rows.some(row=>row.kind===21&&
                (recoveryBindingMatches(binding,nativeWorkerRouteRecoveryProfile(21),row.nativeIdleCycle)||
                  recoveredIdleOffsetMatches(binding,row.nativeIdleCycle))))&&
              matchesPendingGateDraw(active?.metadata.recoveredPendingGateMotion,recoveredSubmission.pendingGateMotion))&&
            (!recoveredSubmission.refuge||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              !includesRecoveredWorkerClock(nativeRouteFrame.bindings,recoveredSubmission.refuge.reference.actorId))&&
            (!recoveredSubmission.refugeGateOpenings||nativeRouteFrame?.bindings.length===0&&
              matchesRecoveredGateOpenings(nativeRouteFrame.recoveredRefugeGateOpenings,recoveredSubmission.refugeGateOpenings))&&
            (!recoveredSubmission.encounter||sameRecoveredEncounter(active?.metadata.recoveredEncounterFall,recoveredSubmission.encounter))&&
            (!recoveredSubmission.pendingFlight||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&nativeRouteFrame.bindings.length===0&&
              samePendingFlightRecovery(active?.metadata.recoveredPendingFlight,recoveredSubmission.pendingFlight)&&
              matchesRecoveredFlightGateOpenings(nativeRouteFrame.recoveredFlightGateOpenings,recoveredSubmission.pendingFlight))&&
            (!recoveredSubmission.pendingWorkers||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              (recoveredSubmission.pendingWorkers.version===5?submittedFrozenIdleMatches(nativeRouteFrame,recoveredSubmission.pendingWorkers,rows[0]?.nativeIdleCycle):
                rows.length===0?nativeRouteFrame.bindings.length===0:
                !includesRecoveredWorkerClock(nativeRouteFrame.bindings,(recoveredSubmission.pendingWorkers.home??recoveredSubmission.pendingWorkers.idle).actorId))&&
              samePendingWorkerRecovery(active?.metadata.recoveredPendingWorkers,recoveredSubmission.pendingWorkers))&&
            (!recoveredSubmission.cropWaveId||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              nativeRouteFrame.bindings.every(binding=>rows.some(row=>
                recoveryBindingMatches(binding,nativeWorkerRouteRecoveryProfile(row.kind),row.nativeAnimalCrop))))&&
            matchesStationaryCropWaveRecovery(active?.metadata.recoveredStationaryCropWave,recoveredSubmission.stationaryCropWave,
              recoveredSubmission.worldBoundary)&&
            matchesRecoveredCropWaveFinishedBodies(active?.metadata.recoveredFinishedCropBodies,recoveredSubmission.finishedCropBodies)&&
            (!recoveredSubmission.guardianFall||nativeRouteFrame?.clockElapsed===message.effectiveTime&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&nativeRouteFrame.bindings.length===0&&
              sameRecoveredGuardianFall(nativeRouteFrame.recoveredGuardianFall,recoveredSubmission.guardianFall))&&
            (!recoveredSubmission.encounter||sameRecoveredEncounter(nativeRouteFrame?.recoveredEncounterPose,recoveredSubmission.encounter))&&
            (!recoveredSubmission.encounter?.openingGates||nativeRouteFrame?.bindings.length===1&&
              sameNativeWorldBoundary(nativeRouteFrame.worldBoundary,recoveredSubmission.worldBoundary)&&
              matchesRecoveredGateOpenings(nativeRouteFrame.recoveredEncounterGateOpenings,recoveredSubmission.encounter.openingGates))&&rows.every(row=>{
            const profile=nativeWorkerRouteRecoveryProfile(row.kind);
            return nativeRouteFrame?.bindings.some(b=>recoveryBindingMatches(b,profile,row[profile.clockField])&&b.relativeTime===row.relativeTime&&(row.kind!==24||JSON.stringify(b.projection)===JSON.stringify(row.projection)))&&
              (row.phaseDelay===undefined||nativeRouteFrame.bindings.some(b=>recoveredIdleOffsetMatches(b,row[profile.clockField])&&
                b.phaseDelay===row.phaseDelay))&&
              (row.stoppedGates??[]).every(gate=>nativeRouteFrame.bindings.some(b=>
                b.opening===gate.opening&&sameNativeWorldBoundary(b.worldBoundary,gate.worldBoundary)&&
                b.nativeStopped&&nativeStoppedClockKey(b)===nativeStoppedClockKey(gate)))&&
              recoveredNativeGateSamples(row).every(gate=>nativeRouteFrame.bindings.some(b=>
                recoveryGateMatches(b,gate.nativeGate.gateId,gate.nativeGate.worldBoundary)&&b.elapsed===gate.gateElapsed));
          })
            ?recoveredSubmission:null;
          // Snapshot the already-submitted GPU work now, outside the resource
          // FIFO. Future draws read the revoked records; late preparations must
          // still pass native admission. This is not a new clock/mutation permit.
          Promise.resolve(device.queue.onSubmittedWorkDone()).then(()=>{
            nativeGpuFences.delete(message.fenceId);
            if(stopped||failed||routeControl.status().closed)return;
            metrics.nativeIntentGpuFencedAt=absoluteNow();metrics.nativeIntentGpuFencedSequence=message.sequence;
            intentControl.port.postMessage({type:'intent-control-fenced',fenceVersion:1,...(recoveredAtFence?{recoveredSubmission:recoveredAtFence}:{}),
              ...(intentControl.session?{session:intentControl.session}:{}),authorityEpoch:message.authorityEpoch,
              sequence:message.sequence,effectiveTime:message.effectiveTime,fenceId:message.fenceId,accepted:true,
              ...(message.clockSequence===undefined?{}:{clockSequence:message.clockSequence})});
          }).catch(error=>{nativeGpuFences.delete(message.fenceId);fail(error);});
          return;
         }
         if(message?.type==='IntentClock'){
           if(!routeControl)throw Error('Native causal clock arrived before its baseline');
           if(frameTime.status().elapsed!==null&&message.committedThrough<frameTime.status().elapsed)
             throw Error('Native causal clock arrived after presented time');
           routeControl.acceptClock(message);
           metrics.nativeCausalClockAppliedAt=absoluteNow();metrics.nativeCausalClockAppliedSequence=message.clockSequence;
           intentControl.port.postMessage({type:'intent-clock-applied',session:intentControl.session,
             authorityEpoch:message.authorityEpoch,clockSequence:message.clockSequence,intentSequence:message.intentSequence,
             committedThrough:message.committedThrough,accepted:true});return;
         }
        let accepted;
        if(message?.type==='IntentBaseline'){
          const recovery=message.recoveredWorkerRoute;
          const recoveryMembers=message.recoveredWorkerRoute?.members;
          const cycleCount=Array.isArray(recoveryMembers)?recoveryMembers.filter(member=>member?.kind===21).length:0;
          if(message.nativeIdleCycles!==undefined&&(!Array.isArray(message.nativeIdleCycles)||message.nativeIdleCycles.length)||
             message.pendingIdleCycleRequests!==undefined&&(!Array.isArray(message.pendingIdleCycleRequests)||
               message.pendingIdleCycleRequests.length>cycleCount))throw Error('Native Idle cycles require prepared graphical admission');
          if(message.nativeInitialIdleBodies!==undefined&&(!Array.isArray(message.nativeInitialIdleBodies)||message.nativeInitialIdleBodies.length))throw Error('Native initial Idle bodies require prepared graphical admission');
          if(message.nativeHomeArrivals!==undefined&&(!Array.isArray(message.nativeHomeArrivals)||message.nativeHomeArrivals.length))throw Error('Native Home arrival requires prepared graphical admission');
          if(message.nativeStrolls!==undefined&&(!Array.isArray(message.nativeStrolls)||message.nativeStrolls.length))throw Error('Native Idle stroll routes require prepared graphical admission');
          if(message.nativeFarmArrivals!==undefined&&(!Array.isArray(message.nativeFarmArrivals)||message.nativeFarmArrivals.length))throw Error('Native farm arrival routes require prepared graphical admission');
          if(message.nativeHomes!==undefined&&(!Array.isArray(message.nativeHomes)||message.nativeHomes.length))throw Error('Native Home routes require prepared graphical admission');
          if(routeControl||message.protocolVersion!==2||!Array.isArray(message.routes)||
             !Number.isFinite(message.effectiveTime))throw Error('Invalid or repeated native intent baseline');
          if(message.consumerToken!==undefined&&(typeof message.consumerToken!=='string'||!message.consumerToken))throw Error('Invalid native consumer identity');
          nativeConsumerToken=message.consumerToken??null;
          // Recovery proof validation can fail before the route store exists.
          // Retain the connection identity for the real queue completion receipt.
          if(nativeConsumerToken&&typeof message.authorityEpoch==='string'&&message.authorityEpoch&&
             Number.isSafeInteger(message.sequence)&&message.sequence>=0)
            uninstalledNativeBaseline={authorityEpoch:message.authorityEpoch,sequence:message.sequence};
          if(message.pendingAnimalCropCohort!=null&&(message.worldBoundary!=null||recovery!==undefined))
            throw Error('Pending crop cohort requires a fresh draw baseline');
           const recoverySource=recovery?.version===2?
             copyNativeRecoveryGroup(recovery,copyNativeWorldBoundary(message.worldBoundary??null)):null;
           const pendingGateApproach=recoverySource?.pendingGateApproach;
           if(pendingGateApproach&&(!samePendingAnimalCrop(message.pendingAnimalCrop,pendingGateApproach.pending)||
              message.pendingAnimalCrop.previousStrike?.attackId!==pendingGateApproach.pending.previousStrike.attackId||
              message.pendingAnimalCrop.previousStrike?.ticket!==pendingGateApproach.pending.previousStrike.ticket||
              pendingGateApproach.at!==message.clock?.committedThrough||message.restoredFlight||message.restoredRefugeReturn))
             throw Error('Pending gate approach differs from the direct control baseline');
           const recoveryCycles=recoverySource?.members.filter(member=>member.kind===21).map(member=>member.proof)??[];
           const recoveryInitialBodies=recoverySource?.members.filter(member=>member.kind===20).map(member=>member.proof)??[];
           const recoverySettlements=recoverySource?.members.filter(member=>member.kind===17).map(member=>member.proof)??
             (recovery?.kind===17?[recovery.proof]:[]);
           const baselineSettlements=message.nativeSettlements===undefined?[]:message.nativeSettlements;
           if(!Array.isArray(baselineSettlements)||baselineSettlements.length!==recoverySettlements.length)
             throw Error('Native settled bodies require prepared graphical admission');
           const settlementsByActor=new Map(baselineSettlements.map(value=>{
             const proof=copyNativeTaskSettlementAttestation(value);
             return [proof.reference.actorId,proof];
           }));
           if(recoverySettlements.some(proof=>!sameNativeTaskSettlementAttestation(settlementsByActor.get(proof.reference.actorId),proof)))
             throw Error('Native settled bodies require prepared graphical admission');
           const recoveredAnimalId=recovery?.version===2?recovery.members?.find(member=>member.kind===26||member.kind===27)?.proof?.reference?.actorId:
             [26,27].includes(recovery?.kind)?recovery.proof?.reference?.actorId:null;
           routeControl=createNativeRouteControl({authorityEpoch:message.authorityEpoch,
             restoredRefugeReturn:message.restoredRefugeReturn??null,restoredFlight:message.restoredFlight??null,initialNativeSession:message.clock?.nativeSession,recoveredAnimalId,recoveredInitialIdleBodies:recoveryInitialBodies,nativeIdleCycles:recoveryCycles,pendingIdleCycleRequests:message.pendingIdleCycleRequests??[],
             recoveredCropWave:recoverySource?.cropWave?recoverySource:null,
             frozenTaskIdle:recoverySource?.pendingWorkers?.version===5?recoverySource.pendingWorkers.task:null,

             recoveredFlightHome:message.restoredFlight&&recovery?.kind===18?recovery.proof:null,
             recoveredPendingFlight:recoverySource?.pendingFlight??null,
             recoveredFlightFarm:message.restoredFlight?.version===3&&recovery?.kind===23?recovery.proof:null,
             initialSequence:message.sequence,initialTime:message.effectiveTime,routes:message.routes,restoredWallRepairs:message.restoredWallRepairs??[],pendingTaskRequests:message.pendingTaskRequests??[],pendingActionRequests:message.pendingActionRequests??[],pendingHomeRequests:message.pendingHomeRequests??[],pendingInitialIdleRequests:message.pendingInitialIdleRequests??[],pendingIdleStrollRequests:message.pendingIdleStrollRequests??[],pendingAnimalCrop:pendingGateApproach?null:message.pendingAnimalCrop??null,pendingAnimalCropCohort:message.pendingAnimalCropCohort??null,pendingFarmArrivalRequests:message.pendingFarmArrivalRequests===undefined?[]:message.pendingFarmArrivalRequests,pendingDeliveryRestores:message.pendingDeliveryRestores===undefined?[]:message.pendingDeliveryRestores});
           uninstalledNativeBaseline=null;
           nativeMutationOpportunityEnabled=message.mutationOpportunityVersion===1;
           if(message.clock)routeControl.acceptClock(message.clock,{baseline:true});
           if(message.worldBoundaryVersion!==undefined&&message.worldBoundaryVersion!==1)throw Error('Unsupported native world resource boundary');
           worldBoundaryRequired=message.worldBoundaryVersion===1;
           nativeWorldBoundary=copyNativeWorldBoundary(message.worldBoundary??null);
           if(message.nativeStartedRoutes!==undefined)routeControl.installStartedRoutes(nativeWorldBoundary,message.nativeStartedRoutes,{bootstrap:true});
           if(message.nativeActions!==undefined)routeControl.installActions(nativeWorldBoundary,message.nativeActions,{bootstrap:true});
           if(message.nativeConsequences!==undefined)routeControl.installConsequences(nativeWorldBoundary,message.nativeConsequences,{bootstrap:true});
           if(recoverySettlements.length)routeControl.installSettlements(nativeWorldBoundary,recoverySettlements,{bootstrap:true});
           if(nativeWorldBoundary&&(nativeWorldBoundary.authorityEpoch!==message.authorityEpoch||
              nativeWorldBoundary.nativeSession!==message.clock?.nativeSession||
              nativeWorldBoundary.effectiveTime>message.clock.committedThrough))throw Error('Invalid native world resource baseline');
           if(message.restoredFarmBirthRetreat!==undefined&&message.recoveredWorkerRoute?.version!==2)
             throw Error('Recovered Farm birth requires the acquired pair');
           if(message.recoveredWorkerRoute!==undefined){
             // Only a fresh receiver created for this exact recovery attempt.
             const q=message.recoveredWorkerRoute;
             if(!Number.isSafeInteger(intentControl.recoveryHold)||intentControl.recoveryHold<1||
                q.holdId!==intentControl.recoveryHold||!nativeConsumerToken||q.consumerToken!==nativeConsumerToken||
                !worldBoundaryRequired||!message.clock)throw Error('Invalid recovered worker route attachment');
             const grouped=q.version===2,source=recoverySource??copyNativeRecoveryGroup(q,nativeWorldBoundary);
             const retainedRuin=source.retainedFixedGate?.binding.reference;
             const removal=(barrierRuinAnimalMotion(retainedRuin)||retainedRuin?.finishedStrike)?retainedRuin:recoveredGateRemovalReference(source);
             if(removal&&removal.sourceControlSequence>message.sequence)throw Error('Gate removal is newer than the control baseline');
             const removedGateId=removal&&Number(removal.removal.entityId.slice('structure-'.length));
             const ruinRefuge=source.ruin?.prepared.refuge??source.pendingRuin?.refuge,refuge=source.refuge??ruinRefuge;
             if(refuge&&refuge.retiredSequence>message.sequence)throw Error('Refuge retirement is newer than the control baseline');
             if(source.refugeGates&&(message.routes.length||refuge.retiredSequence!==message.sequence||
                nativeWorldBoundary.effectiveTime!==message.clock.committedThrough))throw Error('Gated refuge differs from the direct control baseline');
             if(source.encounter?.version===4&&(message.routes.length!==1||message.pendingHomeRequests?.length!==1||
                !sameNativeHomeRequestReference(message.pendingHomeRequests[0],source.encounter.home)))
               throw Error('Pending recovered Home differs from the direct control baseline');
             if(source.encounter&&source.encounter.at!==message.clock.committedThrough)
               throw Error('Recovered pose differs from the held control clock');
             if(source.guardianFall&&(source.guardianFall.at!==message.clock.committedThrough||
                (source.guardianFall.pending?.requestSequence??source.guardianFall.revocation)!==message.sequence||message.routes.length||
                !sameGuardianPendingRequest(source.guardianFall.pending,message.pendingAnimalCrop)))
               throw Error('Guardian fall differs from the held control clock');
             if(source.pendingRuin&&source.pendingRuin.boundary.effectiveTime!==message.clock.committedThrough)
               throw Error('Pending center ruin differs from the held control clock');
             if(source.pendingGateRuin&&(source.pendingGateRuin.collapse.at!==message.clock.committedThrough||
                source.pendingGateRuin.sourceControlSequence!==message.sequence))
               throw Error('Pending gate ruin differs from the held control clock');

             if(source.retainedShieldStrike&&(message.routes.length||
                source.retainedShieldStrike.strike.assignmentSequence!==message.sequence||
                message.clock.committedThrough>=source.retainedShieldStrike.strike.reference.endTime))
               throw Error('Shield expiry recovery differs from the direct control baseline');
             const gateWorld=source.pendingGateMotion?.proposal.worldBoundary??source.gateMotion?.worldBoundary;
             const pendingNightApproach=source.gateMotion?.pendingApproach;
             if(gateWorld&&((source.gateMotion?.heldAt??gateWorld.effectiveTime)!==message.clock.committedThrough||gateWorld.authorityEpoch!==message.authorityEpoch||
                gateWorld.nativeSession!==message.clock.nativeSession||!source.members.length&&
                (message.routes.length||!samePendingAnimalCrop(pendingNightApproach,message.pendingAnimalCrop)||message.pendingAnimalCropCohort||
                 ['pendingHomeRequests','pendingTaskRequests','pendingActionRequests','pendingInitialIdleRequests',
                  'pendingIdleStrollRequests','pendingIdleCycleRequests','pendingFarmArrivalRequests','pendingDeliveryRestores']
                   .some(key=>message[key]?.length))))
               throw Error('Closing motor acquisition differs from the held control clock');
             if(source.pendingFlight&&(source.pendingFlight.at!==message.clock.committedThrough||!message.restoredFlight||
                message.routes.length||message.pendingHomeRequests?.length!==1||
                !samePendingFlightRecovery({...source.pendingFlight,home:message.pendingHomeRequests[0],animal:message.pendingAnimalCrop},source.pendingFlight)))
               throw Error('Pending flight differs from the direct control baseline');
             if(source.pendingWorkers){
               const pending=source.pendingWorkers;
               const refugeBoundary=pending.version===7?(pending.wall?.worldBoundary??pending.shield.prepared.boundary):null;
               if(pending.at!==message.clock.committedThrough||message.routes.length!==(pending.version===5?0:source.members.length)||
                  refugeBoundary&&(refugeBoundary.authorityEpoch!==message.authorityEpoch||
                    refugeBoundary.nativeSession!==message.clock.nativeSession||
                    message.pendingAnimalCrop||message.pendingAnimalCropCohort||[
                      'pendingHomeRequests','pendingActionRequests','pendingIdleStrollRequests','pendingIdleCycleRequests',
                      'pendingFarmArrivalRequests','nativeIdleCycles','nativeInitialIdleBodies'].some(key=>message[key]?.length))||
                  (message.pendingTaskRequests?.length??0)!==Number(!!pending.task)||
                  (message.pendingDeliveryRestores?.length??0)!==Number(!!pending.delivery)||
                  (message.pendingInitialIdleRequests?.length??0)!==Number(!!pending.idle)||
                  pending.home&&message.pendingHomeRequests?.length!==1||
                  !samePendingWorkerRecovery({...pending,...(pending.task?{task:{...pending.task,request:message.pendingTaskRequests[0]}}:{}),
                    ...(pending.delivery?{delivery:message.pendingDeliveryRestores[0]}:{}),
                    ...(pending.home?{home:message.pendingHomeRequests[0]}:pending.idle?{idle:message.pendingInitialIdleRequests[0]}:{})},pending))
                 throw Error('Pending workers differ from the direct control baseline');
             }
             const flightHome=source.members.length===2&&source.members[0].kind===18?source.members[0].proof:null;
             const strikeHome=source.members[1]?.kind===27?flightHome:null;
             const heldStopCount=source.members.filter(({kind,proof})=>kind===24&&proof.held||kind===25&&proof.cancellation&&!proof.request).length;
             const baselineCount=source.members.length-heldStopCount;
             const movingCount=baselineCount-recoveryCycles.length-recoveryInitialBodies.length-
               recoverySettlements.length-source.members.filter(({kind,proof})=>kind===12||kind===15||kind===27||kind===25&&!!proof.request&&!!proof.cancellation).length;
             const sharedWorkerGate=recoveredSharedWorkerGate(source.members,nativeWorldBoundary,source.retainedFixedGate);
             const members=source.members.map(({kind,proof,idleCyclePhase})=>({
               profile:nativeWorkerRouteRecoveryProfile(kind),assignmentSequence:nativeRecoverySequence(proof),proof,
               ref:proof.reference,gateIds:recoveredWorkerGateIds(proof,sharedWorkerGate),
               install:routeControl.prepareRecoveredWorkerRoute(kind,proof,nativeWorldBoundary,
                 {cohortSize:baselineCount+Number(source.pendingWorkers?.version>1&&source.pendingWorkers.version<5||source.encounter?.version===4),movingCount,sharedCut:grouped,ruin:source.ruin,pendingRuin:source.pendingRuin,retainedFixedGate:source.retainedFixedGate,
                   ordinaryWorkers:source.ordinaryWorkers===true,idleCyclePhase,strikeHome,refuge:source.refuge,
                   approachHome:kind===26?flightHome:null,nightHomeAt:source.nightHomeAt,pendingGateApproach})
             }));
             if(message.restoredFarmBirthRetreat!==undefined)
               routeControl.restoreFarmBirthRetreat(message.restoredFarmBirthRetreat,source.members);
             recovered={holdId:q.holdId,consumerToken:q.consumerToken,grouped,members,at:message.clock.committedThrough,
               sharedWorkerGate:sharedWorkerGate&&{...sharedWorkerGate,resourceEnd:nativeClockResourceEnd(sharedWorkerGate.worldBoundary.effectiveTime,
                 members.find(({ref})=>ref.actorId===sharedWorkerGate.actorId).ref.endTime)},
               removedGateId,retainedFixedGate:source.retainedFixedGate,pendingGateRuin:source.pendingGateRuin,pendingGateApproach,
               refuge,ruinRefuge,refugeGates:source.refugeGates,refugeWorker:source.refuge&&source.ordinaryWorkers?source.members[0].proof:null,
               encounter:source.encounter,ruinMotors:source.ruinMotors,gateMotion:source.gateMotion,
               retainedShieldStrike:source.retainedShieldStrike,pendingGateMotion:source.pendingGateMotion?pendingGateDrawSample(source.pendingGateMotion):null,
               pendingFlight:source.pendingFlight,pendingWorkers:source.pendingWorkers,guardianFall:source.guardianFall,cropWave:source.cropWave,repairedWall:source.repairedWall};
             if(removedGateId)removedGateClocks.add(removedGateId);
           }
           if(worldBoundaryRequired)publishWorldBoundary();
           if(pending&&!frameWorldCurrent(pending)||admittingFrame&&!frameWorldCurrent(admittingFrame.packet))invalidatePendingNativeWorld('Prepared resources precede the native world baseline');
          accepted=true;
        }else if(message?.type==='IntentControlClosed'){
          nativeMutationOpportunity=null;
          if(message.protocolVersion!==2||message.authorityEpoch!==routeControl?.status().authorityEpoch)
            throw Error('Invalid native intent control retirement');
          routeControl.dispose();settleNativeControl(Error('Native intent control retired'));
          if(!['replaced','disposed','consumer-retired'].includes(message.reason))
            fail(Error('Native intent control failed: '+message.reason));
          return;
        }else{
          if(!routeControl)throw Error('Native intent event arrived before its baseline');
          accepted=routeControl.accept(message);
        }
        if(accepted){metrics.nativeIntentControlAppliedAt=absoluteNow();
          metrics.nativeIntentControlAppliedSequence=routeControl.status().sequence;}
        if(accepted&&!hidden&&!nativeMutationHold&&!nativeConsumerRetirement){
          rejectRevokedPendingMotion();
          cancelRevokedCropAdmission();
        }
        settleNativeControl();
        intentControl.port.postMessage({type:'intent-control-applied',
          ...(intentControl.session?{session:intentControl.session}:{}),
          authorityEpoch:routeControl.status().authorityEpoch,
           sequence:routeControl.status().sequence,accepted,...(message?.type==='IntentBaseline'&&message.mutationOpportunityVersion===1?{mutationOpportunityVersion:1,consumerToken:nativeConsumerToken}:{}),...(message?.type==='IntentBaseline'&&message.clock?{
             clockSequence:message.clock.clockSequence,clockIntentSequence:message.clock.intentSequence,
             clockCommittedThrough:message.clock.committedThrough}:{})});
      }catch(error){fail(error);}
    };
    intentControl.port.onmessageerror=()=>fail(Error('Native route control transfer failed'));
    intentControl.port.start?.();
  }
  device.lost?.then(info => { deviceIsLost=true;port.postMessage({ type: 'lost', info: { reason: info.reason, message: info.message } }); api.dispose();notifyNativeRetired(); });
  device.addEventListener?.('uncapturederror', event => { metrics.gpuErrors++; fail(event.error); });
  frameHandle = requestFrame(present);
  const api = {
    handle, present, idle: () => chain,
    intentControlStatus:()=>routeControl?{...routeControl.status(),retiring:nativeConsumerRetirement!==null||nativeDrainPromise!==null,drained:!!nativeConsumerRetirement?.drained||nativeRetirementNotified}:null,
    setVisibility(nextHidden) {
      nextHidden = !!nextHidden;
      if (nextHidden === hidden) return;
      const now = absoluteNow(); metrics.visibilityTransitions++;
      if (nextHidden) hiddenStartedAt = now;
      else {
        const duration = Math.max(0, now - hiddenStartedAt);
        metrics.hiddenMs += duration;
        if (active?.metadata?.preparedInterval && active.metadata.clock) {
          active.metadata = { ...active.metadata, clock: { ...active.metadata.clock, anchorAbsoluteMs: active.metadata.clock.anchorAbsoluteMs + duration } };
        }
        if (pending) pending.receivedAt = pending.receivedAt >= hiddenStartedAt ? now : pending.receivedAt + duration;
        hiddenStartedAt = null; previousFrameAt = null; previousOpportunityAt = null;
      }
      hidden = nextHidden;
      if(hidden)publishNativeMutationOpportunity();
    },
    inspect: () => ({ ...metrics, hidden, mutationOpportunityWaiting:nativeMutationOpportunity!==null, resources: resources.size, pendingResources: pendingResources.size, activeSequence: active?.sequence || null, pendingSequence: pending?.sequence || null, queuedMessages, stagedOperations: stagedOperations.length,retainedPreparationResources:retainedPreparationSnapshot?.size??0,retainedPreparationBytes:retainedPreparationSnapshot?packetBytes(stagedOperations):0,preparationRecoveryRequired, obsoleteVersions: obsoleteVersions.size, failed, backend: 'webgpu', rafIndependent: true, adapterInfo, frameTime: frameTime.status(), ...(observedTime?{observedTime:observedTime.status(),observedBindings:active?.clockBindings.filter(b=>b.observed&&active.submittedClockBuffers.has(b.id)).length??0}:{}), frameTimings: frameTimings.slice(), fenceTimings: fenceTimings.slice(), lease: frameClock(active) || null, nativeCausalClock:routeControl?.status().clock??null, nativeMutationHold:nativeMutationHold?.holdId??null,nativeMutationFloor,nativeMutationEpoch, cameraSafe: active?.metadata?.cameraSafe ?? false, cameraEnvelope: active?.metadata?.cameraEnvelope || null, clockBindings: active?.clockBindings.length || 0, cameraBindings: active?.cameraBindings.length || 0, clockAtHorizon: !!frameClock(active) && frameTime.status().elapsed >= Math.min(routeControl?.status().clock?.committedThrough??Infinity,frameClock(active).safeUntil), nativeRouteFrame: nativeRouteFrame ? structuredClone(nativeRouteFrame) : null, errors: errors.slice(), presentationOpportunities: opportunityCursor < presentationOpportunities.length ? presentationOpportunities.slice(0, opportunityCursor) : [...presentationOpportunities.slice(opportunityCursor % presentationOpportunities.length), ...presentationOpportunities.slice(0, opportunityCursor % presentationOpportunities.length)], samples: sampleCursor < samples.length ? samples.slice(0, sampleCursor) : [...samples.slice(sampleCursor % samples.length), ...samples.slice(0, sampleCursor % samples.length)] }),
    dispose() {
      if (stopped) return disposalPromise; stopped = true;
      nativeMutationOpportunity=null;
      admittingFrame?.cancel();discardRetainedPreparations();
      settleMutationSubmissions(Error('Remote GPU disposed during native mutation'));
      settleNativeControl(Error('Remote GPU disposed'));
      disposeNativeRouteControl();
      for (const job of pendingResources.values()) job.reject(Error('Remote GPU disposed'));
      pendingResources.clear();
      if (frameHandle !== null) cancelFrame(frameHandle);
      disposalPromise=drainNativeSubmissions().then(notifyNativeRetired,error=>{
        if(deviceIsLost)notifyNativeRetired();else throw error;
      }).finally(() => {
        for (const [key, entry] of resources) if (key !== '@device') entry.value?.destroy?.();
        resources.clear(); context.unconfigure(); device.destroy();
      });
      disposalPromise.catch(()=>{});return disposalPromise;
    },
  };
  return api;
}
