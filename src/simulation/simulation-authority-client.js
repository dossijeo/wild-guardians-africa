import {validFarSelection,validFarContents} from './far-visual-selection.js';
import {centerRuinApproachEndpoint,centerRuinHomeEndpoint,solidWallRuinHomeEndpoint,copyNativeRecoveryGroup,matchesNativeAnimalEndpointPose,matchesNativeOrdinaryRefuge,matchesNativeWorkerEndpointPose,MAX_RECOVERED_WORKERS,nativeAnimalApproachEndpoint,nativeFarmRecoveryAtEndpoint,nativeNightHomeEndpoint,nativeOrdinaryRecoveryKinds,nativeRaidFlightApproachEndpoint,nativeRefugeApproachEndpoint,nativeWorkerRouteRecoveryProfile,recoveredCropWaveEndpoint,woundedHomeEndpoint} from '../world/native-worker-route-recovery.js';
import {recoveredWallRepairs} from '../world/restored-wall-repair-reference.js';
import {nativeTaskActionActor} from '../world/native-task-action-presentation.js';
import {nativeTaskActionRecoverySampleMatches} from '../world/native-task-action-attestation.js';
import {nativeInitialIdleRecoverySampleMatches} from '../world/native-initial-idle-body.js';
import {copyNativeWorldBoundary} from '../world/native-world-boundary.js';
import {createFarVisualReplicaClient} from './far-visual-replica-client.js';
import {createMainSnapshotDecoder} from './main-thread-snapshot-transport.js';
import {watchWorkerLiveness} from './worker-liveness.js';
import {createAuthorityResultSlot} from './authority-result-slot.js';
// One ordered asynchronous authority. The caller must retain commands rejected
// by capacity and must never mutate the confirmed state locally.
export function createSimulationAuthorityClient({snapshot,chunkKeys,raidWaitBindings=null,navigationView=null,nativeBootstrap=null,physicsActorId=undefined,physicsActorIds=undefined,dynamicPhysics=false,authoredCenterTemplates=false,nativeAuthorityCheckpoints=false,runningAuthorityRecovery=false,shareSpeciesClips=false,shareSpeciesRigs=false,shareAdmissionSource=false,presentationWorkerHeadingSeed=null,structureTemplates=null,physicsCheckpoint=null,diagnostics=false,compactViewAcks=false,compactPausedAcks=false,compactPhysicsPoses=false,checkpointRaidWaitsOnly=false,compactPresentationPaths=false,incrementalPublications=false,presentation='draw',nativeWorkerLifecycle=false,qualifyFarmFlee=false,qualifyAnimalCrop=false,qualifyRaidEncounter=false,qualifyShieldExpiry=false,qualifyRunningShield=false,observeWorldMotion=false,captureHistoricalEvents=false,captureHyenaDiagnostics=true,mudPresentation=false,farVisualQueries=false,farReplicaWorkerFactory=undefined,canDispatchFar=()=>true,qaAttackDelayMs=0,qaPlantDelayMs=0,qaStructureDelayMs=0,qaGuardianOrigin=false,guardianPlacement=false,terrainPort=null,onTerrainJournal=null,allowTerrainBootstrap=false,terrainHistory=null,onTerrainPressure=null,recoverHistoricalTerrainFailures=false,onTerrainFailure=null,onTerminalFailure=null,superviseWorker=false,dispatchFence=null,session=globalThis.crypto.randomUUID(),capacity=64,workerFactory=()=>new Worker(new URL('./simulation-authority-worker.js',import.meta.url),{type:'module'})}){
 if(typeof snapshot!=='string'||!Array.isArray(chunkKeys)||typeof session!=='string'||!session||!Number.isSafeInteger(capacity)||capacity<1||onTerrainJournal!==null&&typeof onTerrainJournal!=='function'||typeof allowTerrainBootstrap!=='boolean'||typeof guardianPlacement!=='boolean'||typeof nativeAuthorityCheckpoints!=='boolean'||typeof runningAuthorityRecovery!=='boolean'||runningAuthorityRecovery&&!nativeAuthorityCheckpoints||typeof checkpointRaidWaitsOnly!=='boolean'||typeof compactPresentationPaths!=='boolean'||typeof incrementalPublications!=='boolean'||typeof observeWorldMotion!=='boolean'||typeof captureHistoricalEvents!=='boolean'||typeof captureHyenaDiagnostics!=='boolean'||typeof mudPresentation!=='boolean')throw TypeError('Invalid authority client');
 if(onTerminalFailure!==null&&typeof onTerminalFailure!=='function'||typeof superviseWorker!=='boolean')throw TypeError('Invalid authority supervision options');
 if(typeof nativeWorkerLifecycle!=='boolean')throw TypeError('Invalid native worker lifecycle option');
 if(typeof farVisualQueries!=='boolean'||typeof canDispatchFar!=='function')throw TypeError('Invalid far visual query option');
 if(mudPresentation&&terrainHistory===null&&presentation!=='none')throw TypeError('Mud presentation requires terrain history');
 if(terrainHistory!==null&&(!terrainHistory||typeof terrainHistory!=='object'||Array.isArray(terrainHistory)||!['maxPending','maxRetainedBytes','maxBatchBytes','maxBatchRevisions'].every(key=>Number.isSafeInteger(terrainHistory[key])&&terrainHistory[key]>0)||Object.keys(terrainHistory).length!==4||!terrainPort&&!allowTerrainBootstrap)||onTerrainPressure!==null&&typeof onTerrainPressure!=='function'||typeof recoverHistoricalTerrainFailures!=='boolean'||onTerrainFailure!==null&&typeof onTerrainFailure!=='function'||recoverHistoricalTerrainFailures&&(!terrainHistory||!onTerrainJournal||!onTerrainFailure))throw TypeError('Invalid terrain history options');
 const decoder=incrementalPublications?createMainSnapshotDecoder():null,worker=workerFactory();let state='initializing',failure=null,next=1,inflight=null,queue=[],resolveReady,rejectReady,reattach=null,inspection=null,bootstrapAvailable=allowTerrainBootstrap,terrainBlocked=false,terrainFailure=null,farSerial=0,farPending=null,farOutstanding=null;
  const resultSlot=superviseWorker&&dispatchFence&&runningAuthorityRecovery&&incrementalPublications?createAuthorityResultSlot():null;
  let farReplica=null,liveness=null,terminalAfterResult=null;
  let nativeIntentAttachment=null,nativeResourceAttachment=null,nativeProductionControl=null,lastNativeProductionRequestId=0;
  let nativeStructureControl=null,nativeStructureHold=null,nativeStructureSerial=0;
  const supportsWoundedRecovery=()=>qualifyRaidEncounter||nativeWorkerLifecycle&&JSON.parse(snapshot).biome==='desierto';
  function postToAuthority(message,transfer){
   if(terminalAfterResult&&message.kind!=='dispose')throw terminalAfterResult.error;
   if(dispatchFence&&!['authorityProbe','observeSceneMotion','farVisualQuery','inspectTerrainRecoveryHandoff','dispose'].includes(message.kind)){
    const advance=message.kind==='command'&&inflight.command.kind==='advance';
    const ticket=advance?dispatchFence.admitAdvance():dispatchFence.admit();
    if(message.kind==='command')inflight.dispatchTicket=ticket;
    if(advance&&ticket!==null)message={...message,advanceDispatchTicket:ticket};
   }
   worker.postMessage(message,transfer);
  }
  function mutationIdle(){
   return state==='ready'&&!inflight&&!queue.length&&!reattach&&!nativeIntentAttachment&&!nativeResourceAttachment&&
     !nativeProductionControl&&!nativeStructureControl&&!nativeStructureHold;
  }
  function rejectNativeStructureControl(error){const pending=nativeStructureControl;nativeStructureControl=null;nativeStructureHold=null;pending?.reject(error);}
  function nativeStructureRequest(action,command){
    if(state!=='ready'||nativeStructureControl||action==='prepare'&&nativeStructureHold||action==='finish'&&!nativeStructureHold)return Promise.reject(Error('Native structure control unavailable'));
    if(!command||!['buildWallChain','placeStructure','bless','removeWall','castShield'].includes(command.kind))return Promise.reject(TypeError('Invalid native structure command'));
    if(nativeStructureSerial>=Number.MAX_SAFE_INTEGER)return Promise.reject(Error('Native structure request IDs exhausted'));
    const captured=structuredClone(command),id=++nativeStructureSerial;
    return new Promise((resolve,reject)=>{nativeStructureControl={id,action,command:captured,resolve,reject};try{postToAuthority({kind:action==='prepare'?'prepareNativeStructureCommand':'finishNativeStructureCommand',session,id,command:captured});}catch(error){rejectNativeStructureControl(error);}});
  }
  function receiveNativeStructureControl(data){
    if(!['nativeStructurePrepared','nativeStructureFinished','nativeStructureError'].includes(data.kind))return false;
    if(!Number.isSafeInteger(data.id)||data.id<1||data.id>nativeStructureSerial){fail(Error('Invalid native structure response identity'));return true;}
    const item=nativeStructureControl;if(!item||item.id!==data.id)return true;nativeStructureControl=null;
    if(data.kind==='nativeStructureError'){if(item.action==='prepare')nativeStructureHold=null;item.reject(Error(data.message||'Native structure control failed'));return true;}
    if(data.version!==1||data.kind!==(item.action==='prepare'?'nativeStructurePrepared':'nativeStructureFinished')||
       data.recoverableGatePreparation!==undefined&&(data.recoverableGatePreparation!==true||item.action!=='prepare'||
         !['placeStructure','buildWallChain'].includes(item.command.kind))||
       data.shieldPreparationSkipped!==undefined&&(data.shieldPreparationSkipped!==true||item.action!=='prepare'||item.command.kind!=='castShield'||!nativeWorkerLifecycle)){
      const error=Error('Invalid native structure response');item.reject(error);fail(error);return true;
    }
    nativeStructureHold=item.action==='prepare'&&!data.shieldPreparationSkipped?item.command:null;
    item.resolve({version:1,...(data.recoverableGatePreparation?{recoverableGatePreparation:true}:{}),
      ...(data.shieldPreparationSkipped?{shieldPreparationSkipped:true}:{})});return true;
  }

  function rejectNativeProductionControl(error){const item=nativeProductionControl;nativeProductionControl=null;item?.reject(error);}
  function nativeProductionRequest(action,id,holdId=id,{withPublicationFloor=false,forLostDraw=false}={}){
   if(state!=='ready'||nativeProductionControl)return Promise.reject(Error('Native production control unavailable'));
   if(typeof forLostDraw!=='boolean'||forLostDraw&&!withPublicationFloor||typeof withPublicationFloor!=='boolean'||withPublicationFloor&&action!=='quiesce')return Promise.reject(TypeError('Invalid native publication floor option'));
   if(!Number.isSafeInteger(id)||id<=lastNativeProductionRequestId||!Number.isSafeInteger(holdId)||holdId<1||action==='resume'&&holdId>=id)return Promise.reject(Error('Invalid native production request identity'));
   lastNativeProductionRequestId=id;
   return new Promise((resolve,reject)=>{const item={action,id,holdId,withPublicationFloor,forLostDraw,resolve,reject};nativeProductionControl=item;try{postToAuthority({kind:action==='quiesce'?'quiesceNativeIntentProduction':'resumeNativeIntentProduction',session,id,...(action==='resume'?{holdId}:{}),...(withPublicationFloor?{withPublicationFloor:true}:{}),...(forLostDraw?{forLostDraw:true}:{})});}catch(error){if(nativeProductionControl===item)rejectNativeProductionControl(error);}});
  }
  function receiveNativeProductionControl(data){
   if(!['nativeIntentProductionQuiesced','nativeIntentProductionResumed','nativeIntentProductionControlError'].includes(data.kind))return false;
   if(!Number.isSafeInteger(data.id)||data.id<1||data.id>lastNativeProductionRequestId){fail(Error('Invalid native production response identity'));return true;}
   const item=nativeProductionControl;if(!item||item.id!==data.id)return true;
   nativeProductionControl=null;
   if(data.kind==='nativeIntentProductionControlError'){item.reject(Error(data.message||'Native production control failed'));return true;}
   if(state!=='ready'||data.version!==1||data.holdId!==item.holdId||data.kind!==(item.action==='quiesce'?'nativeIntentProductionQuiesced':'nativeIntentProductionResumed')){const error=Error('Invalid native production response');item.reject(error);fail(error);return true;}
   if(item.withPublicationFloor){const sent=inflight?.sequence??next-queue.length-1,confirmed=sent-(inflight?1:0),floor=data.publicationFloor;if(floor!==null&&(!Number.isSafeInteger(floor)||floor<confirmed||floor>sent)){const error=Error('Invalid native publication floor response');item.reject(error);fail(error);return true;}}
   if(data.terminal!==undefined&&(!item.forLostDraw||data.terminal!==true||data.publicationFloor===null)||
      data.cropWavePublication!==undefined&&(data.cropWavePublication!==true||data.terminal!==true||data.taskRecoveryPublication!==undefined)||
      data.taskRecoveryPublication!==undefined&&(data.taskRecoveryPublication!==true||data.terminal!==true)){
      const error=Error('Invalid terminal producer response');item.reject(error);fail(error);return true;
   }
   item.resolve({version:1,holdId:item.holdId,...(data.terminal?{terminal:true}:{}),
     ...(data.cropWavePublication?{cropWavePublication:true}:{}),...(data.taskRecoveryPublication?{taskRecoveryPublication:true}:{}),
     ...(item.withPublicationFloor?{publicationFloor:data.publicationFloor}:{})});return true;
  }
  function rejectNativeResourceAttachment(error){const item=nativeResourceAttachment;nativeResourceAttachment=null;if(item){item.reject(error);item.port.close?.();}}
  function receiveNativeResourceAttachment(data){if(!['nativeResourcePreparationAttached','nativeResourcePreparationAttachError'].includes(data.kind))return false;const item=nativeResourceAttachment;if(!item){fail(Error('Unexpected native resource attachment'));return true;}nativeResourceAttachment=null;if(data.kind==='nativeResourcePreparationAttachError')item.reject(Error(data.message||'Native resource attachment failed'));else if(data.version!==1){const error=Error('Invalid native resource attachment');item.reject(error);fail(error);}else item.resolve({version:1,session});return true;}
 const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
 function finishFar(value,error=null){const item=farPending;if(!item)return;farPending=null;item.signal?.removeEventListener('abort',item.abort);if(error)item.reject(error);else item.resolve(value);}
   function fail(error,lostWorker=false,completedAdvance=null){
    if(state==='failed'||state==='closed')return;
    // A bad late result can end the drain, but cannot replace the Worker loss
    // or suggest that the failed authority is still available.
    if(terminalAfterResult){error=terminalAfterResult.error;lostWorker=true;}
    failure=error;state='failed';terminalAfterResult=null;liveness?.dispose();rejectNativeStructureControl(error);rejectNativeProductionControl(error);rejectNativeResourceAttachment(error);farReplica?.dispose();farOutstanding=null;finishFar(null,error);rejectReady(error);nativeIntentAttachment?.reject(error);nativeIntentAttachment?.port.close?.();nativeIntentAttachment=null;reattach?.reject(error);reattach=null;inspection?.reject(error);inspection=null;inflight?.reject(error);inflight=null;for(const item of queue)item.reject(error);queue=[];decoder?.dispose();worker.terminate();try{onTerminalFailure?.(error,{lostWorker,...(completedAdvance?{completedAdvance}:{})});}catch{}
   }
  function settleTerminalAdvance(ticket,publication){
   if(!terminalAfterResult||terminalAfterResult.ticket!==ticket||!publication)return;
   const {error,staged}=terminalAfterResult;
   fail(error,true,{ticket,sequence:publication.sequence,elapsed:publication.elapsed,staged});
  }
 // At most one optional query waits for a command boundary. Never put it
 // ahead of an already queued action; advances alone cannot starve it.
  function pump(){if(state!=='ready'||terminalAfterResult||inflight||reattach||inspection)return;try{
   if(nativeIntentAttachment){if(!nativeIntentAttachment.sent){nativeIntentAttachment.sent=true;
    postToAuthority({kind:'attachNativeIntentControl',session,...(nativeIntentAttachment.recoveryHold===undefined?{}:{recoveryHold:nativeIntentAttachment.recoveryHold}),port:nativeIntentAttachment.port},[nativeIntentAttachment.port]);}return;}
   if(terrainBlocked)return;
   if(farPending&&farOutstanding===null&&canDispatchFar()&&queue.every(item=>item.command.kind==='advance')){farOutstanding=farPending.id;postToAuthority({kind:'farVisualQuery',session,id:farPending.id,request:farPending.request});}if(queue.length){inflight=queue.shift();
    const {command,sequence,liveScene}=inflight;
    postToAuthority({kind:'command',session,command:{...command,sequence},...(liveScene?{liveScene}:{})},
     liveScene?[liveScene.terrainPort,liveScene.motionPort]:undefined);}}catch(error){fail(error);}}
  function receiveNativeIntentControl(data){
   if(data.kind==='nativeIntentControlFailure'){fail(Error(data.message));return true;}
   if(!['nativeIntentControlAttached','nativeIntentControlAttachError'].includes(data.kind))return false;
   if(state!=='ready'||!nativeIntentAttachment?.sent){fail(Error('Unexpected native intent control attachment'));return true;}
   const item=nativeIntentAttachment;nativeIntentAttachment=null;
   if(data.kind==='nativeIntentControlAttachError')item.reject(Error(data.message||'Native intent control attachment failed'));
   else if(typeof data.authorityEpoch!=='string'||!data.authorityEpoch||!Number.isSafeInteger(data.sequence)||data.sequence<0){
    const error=Error('Invalid native intent control attachment');item.reject(error);fail(error);
   }else{
      try{
        let recoveredWorkerRoute;
        if(item.recoveryHold!==undefined||data.recoveredWorkerRoute!==undefined){
          const q=data.recoveredWorkerRoute;
          if(![1,2].includes(q?.version)||item.recoveryHold===undefined||q.holdId!==item.recoveryHold||
             !Number.isSafeInteger(q.publicationSequence)||q.publicationSequence<1||q.publicationSequence!==next-queue.length-1||
             !Array.isArray(q.terrainManifest?.chunks))throw Error('Invalid replacement publication');
          const grouped=q.version===2,cut=grouped?copyNativeWorldBoundary(q.worldBoundary):null;
          const emptyWorld=cut===null&&(q.pendingFlight||q.pendingWorkers||q.pendingGateMotion||q.cropWave?.unacquired===true||q.cropWave?.intermission||
            q.worldBoundary===null&&q.cropWave?.waitingBirthAt!==undefined);
          if(grouped&&(!emptyWorld&&cut?.authorityEpoch!==data.authorityEpoch||!Array.isArray(q.members)||
             q.members.length>(q.cropWave===undefined?MAX_RECOVERED_WORKERS:64)||q.cropWave===undefined&&q.members.length>2&&
             !nativeOrdinaryRecoveryKinds(q.members.map(member=>member?.resources?.kind),q.refuge!==undefined,q.repairedWall!==undefined,
               q.retainedGateRemoval!==undefined,q.retainedFixedGate)))
            throw Error('Invalid replacement world cut');
          const flightHome=grouped&&q.members.length===2&&q.members[0]?.resources?.kind===18?q.members[0].execution?.binding:null;
          const members=(grouped?q.members:[q]).map(({execution,resources:input})=>{
            const profile=nativeWorkerRouteRecoveryProfile(input?.kind),resources=profile.copyResources(input,cut);
            const binding=resources[profile.bindingField],ref=binding.reference;
            const nightHome=q.nightHomeAt!==undefined&&nativeWorkerLifecycle&&!grouped&&profile.kind===18&&
              execution?.arrived===true&&execution.executedThrough===q.nightHomeAt&&nativeNightHomeEndpoint(resources.worldBoundary,binding,q.nightHomeAt)&&
              matchesNativeWorkerEndpointPose(execution,resources.presentation);
            if(q.nightHomeAt!==undefined&&!nightHome)throw Error('Invalid replacement night Home endpoint');
            const endpoint=execution?.arrived===true&&(profile.kind===18&&(grouped?
              (centerRuinHomeEndpoint(q.ruin,cut,binding,execution.executedThrough,q.pendingRuin)||
               solidWallRuinHomeEndpoint(q.retainedFixedGate,cut,binding,execution.executedThrough))&&
                matchesNativeWorkerEndpointPose(execution,resources.presentation):
              nightHome||woundedHomeEndpoint(binding,execution.executedThrough)&&supportsWoundedRecovery())||
              profile.kind===23&&nativeFarmRecoveryAtEndpoint(execution,execution.executedThrough,ref)&&
                matchesNativeWorkerEndpointPose(execution,resources.presentation)||profile.kind===26&&(grouped?
              q.cropWave!==undefined&&recoveredCropWaveEndpoint(binding,execution.executedThrough)||
                centerRuinApproachEndpoint(q.ruin,cut,binding,execution.executedThrough,q.pendingRuin)||
                nativeRefugeApproachEndpoint(cut,binding,execution.executedThrough,q.refuge)||
                nativeRaidFlightApproachEndpoint(cut,binding,execution.executedThrough,flightHome):
              nativeAnimalApproachEndpoint(resources.worldBoundary,binding,execution.executedThrough))&&
              matchesNativeAnimalEndpointPose(execution,resources.presentation));
            const cycle=profile.kind===21,initialBody=profile.kind===20,action=profile.kind===15,settlement=profile.kind===17,stopped=!!profile.stopProjectionMatches;
            const held=binding.held?.kind==='native-farm-arrival-held-execution'?binding.held:null;
            const stoppedTask=profile.kind===25?binding.cancellation:null;
            const invalidStop=held?!nativeWorkerLifecycle||execution?.executedThrough!==held.executedThrough||
              !Object.keys(held.pose).every(key=>execution?.pose?.[key]===held.pose[key]):
              stoppedTask?!nativeWorkerLifecycle||execution?.executedThrough<stoppedTask.sourceAt:
              stopped&&(grouped&&!(profile.kind===12&&q.repairedWall!==undefined)||
                execution?.executedThrough<binding.request.requestedAt);
            const end=cycle?ref.worldBoundary.effectiveTime+ref.duration:settlement||initialBody||stopped?Infinity:ref.endTime;
            const cycleEnd=cycle&&execution?.finished===true&&execution.nextStatus===1&&
              Number.isSafeInteger(execution.nextSequence)&&execution.nextSequence>binding.cycleSequence&&execution.executedThrough>=end;
            if((cycle?execution?.endTime!==end||!cycleEnd&&(execution?.finished!==false||execution.nextStatus!==0):
                initialBody?!grouped||!nativeInitialIdleRecoverySampleMatches(execution,binding):action?!nativeTaskActionRecoverySampleMatches(execution,ref):
                settlement?!!ref.home:stopped?invalidStop:!endpoint&&execution?.arrived!==false)||!Number.isFinite(execution.executedThrough)||
               execution.kind!==profile.executionKind||resources.worldBoundary.authorityEpoch!==data.authorityEpoch||
               (action?nativeTaskActionActor(ref.request):ref.actorId)!==execution.actorId||
               (action?ref.request.bodyId:ref.bodyId)!==execution.bodyId||
               execution.executedThrough<ref.worldBoundary.effectiveTime||!action&&!endpoint&&!cycleEnd&&
                 (cycle&&q.pendingWorkers?.version===5?q.pendingWorkers.task?.request?.requestedAt:execution.executedThrough)>=end||
               !profile.sameAttestation(binding,execution.binding))
              throw Error('Invalid replacement committed assignment');
            return {execution,resources};
          });
          let evidence={};
          if(grouped){
            const proofs=members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding}));
            const {refuge,refugeGates,ruin,pendingRuin,pendingGateRuin,pendingGateApproach,ruinMotors,gateMotion,pendingGateMotion,encounter,ordinaryWorkers,idleCyclePhases,pendingFlight,pendingWorkers,cropWave,repairedWall,retainedGateRemoval,retainedFixedGate,retainedShieldStrike}=copyNativeRecoveryGroup({...q,members:proofs},cut);
            const preparedGate=pendingGateMotion?.proposal.worldBoundary;
            if(preparedGate&&(!nativeWorkerLifecycle||preparedGate.authorityEpoch!==data.authorityEpoch))
              throw Error('Pending closing gates belong to another authority');
            const restoredHome=retainedGateRemoval&&proofs.length===1&&proofs[0].kind===18&&!refuge&&!repairedWall;
            if(ordinaryWorkers&&!nativeWorkerLifecycle&&!restoredHome)throw Error('Ordinary worker recovery is unavailable');
            if(pendingFlight&&(!nativeWorkerLifecycle||pendingFlight.home.authorityEpoch!==data.authorityEpoch))
              throw Error('Pending flight belongs to another authority');
            if(pendingWorkers&&(!nativeWorkerLifecycle||(pendingWorkers.version===5?pendingWorkers.task.request.requestHandle:
               pendingWorkers.version===7?(pendingWorkers.wall?.worldBoundary??pendingWorkers.shield.prepared.boundary):
               pendingWorkers.home??pendingWorkers.idle).authorityEpoch!==data.authorityEpoch))
              throw Error('Pending workers belong to another authority');
            if(cropWave?.unacquired&&(!nativeWorkerLifecycle||cropWave.pending[0].authorityEpoch!==data.authorityEpoch))
              throw Error('Unacquired crop wave belongs to another authority');
            if(cropWave?.intermission&&!nativeWorkerLifecycle)throw Error('Crop wave intermission recovery is unavailable');
            if(cropWave?.waitingBirthAt!==undefined&&!nativeWorkerLifecycle)throw Error('Waiting crop wave recovery is unavailable');
            if(refuge&&members.length===0){
              if(refugeGates||retainedFixedGate||matchesNativeOrdinaryRefuge(cut,refuge)){
                if(!nativeWorkerLifecycle)throw Error('Ordinary Home recovery is unavailable');
              }else if(!supportsWoundedRecovery())throw Error('Wounded refuge recovery is unavailable');
            }
            evidence={...(refuge?{refuge}:{}),...(refugeGates?{refugeGates}:{}),...(ruin?{ruin}:{}),...(pendingRuin?{pendingRuin}:{}),...(ruinMotors?{ruinMotors}:{}),...(gateMotion?{gateMotion}:{}),...(pendingGateMotion?{pendingGateMotion}:{}),...(encounter?{encounter}:{}),...(idleCyclePhases?{idleCyclePhases}:{}),...(pendingFlight?{pendingFlight}:{}),...(pendingWorkers?{pendingWorkers}:{}),...(cropWave?{cropWave}:{}),...(repairedWall?{repairedWall}:{})};
            if(retainedGateRemoval)evidence.retainedGateRemoval=retainedGateRemoval;
            if(retainedFixedGate)evidence.retainedFixedGate=retainedFixedGate;

            if(retainedShieldStrike){
              if(!nativeWorkerLifecycle)throw Error('Retained Shield strike recovery is unavailable');
              evidence.retainedShieldStrike=retainedShieldStrike;
            }
            if(pendingGateRuin)evidence.pendingGateRuin=pendingGateRuin;
            if(pendingGateApproach){
              if(!nativeWorkerLifecycle)throw Error('Pending gate approach recovery is unavailable');
              evidence.pendingGateApproach=pendingGateApproach;
            }
            const at=members[0]?.execution.executedThrough??encounter?.at??pendingFlight?.at??pendingWorkers?.at??cropWave?.at??
              gateMotion?.heldAt??pendingGateRuin?.collapse.at??preparedGate?.effectiveTime??cut?.effectiveTime;
            if(cut&&at<cut.effectiveTime||pendingRuin&&at!==pendingRuin.boundary.effectiveTime||
               pendingGateRuin&&at!==pendingGateRuin.collapse.at||pendingGateApproach&&at!==pendingGateApproach.at||cropWave&&at!==cropWave.at||
               pendingWorkers?.version===5&&at!==pendingWorkers.at||
               gateMotion&&at!==(gateMotion.heldAt??gateMotion.worldBoundary.effectiveTime)||recoveredWallRepairs(repairedWall).some(row=>at!==row.at)||
               !members.every(member=>member.execution.executedThrough===at))
              throw Error('Replacement samples span different times');
          }
          recoveredWorkerRoute=grouped?{...q,worldBoundary:cut,members,...evidence}:{...q,...members[0]};
        }
        item.resolve({authorityEpoch:data.authorityEpoch,sequence:data.sequence,...(recoveredWorkerRoute?{recoveredWorkerRoute}:{})});
      }catch(error){item.reject(error);fail(error);return true;}
   }
   pump();return true;
  }
  const nativeIntentControlApi={preparesNativeShield:nativeWorkerLifecycle||import.meta.env?.DEV===true&&qualifyRunningShield===true,prepareNativeStructureCommand:command=>nativeStructureRequest('prepare',command),finishNativeStructureCommand:command=>nativeStructureRequest('finish',command),quiesceNativeIntentProduction(id,options){return nativeProductionRequest('quiesce',id,id,options);},resumeNativeIntentProduction(holdId,id){return nativeProductionRequest('resume',id,holdId);},attachNativeResourcePreparation(port,{recoveryHold}={}){
   if(state!=='ready'||nativeResourceAttachment||!port||typeof port.postMessage!=='function')return Promise.reject(Error('Native resource attachment unavailable'));
   return new Promise((resolve,reject)=>{nativeResourceAttachment={port,resolve,reject};try{postToAuthority({kind:'attachNativeResourcePreparation',session,port,...(recoveryHold===undefined?{}:{recoveryHold})},[port]);}catch(error){rejectNativeResourceAttachment(error);}});
  },attachNativeIntentControl(port,{recoveryHold}={}){
   if(state!=='ready'||nativeIntentAttachment||!port||typeof port.postMessage!=='function')
    return Promise.reject(Error('Native intent control attachment unavailable'));
   return new Promise((resolve,reject)=>{nativeIntentAttachment={port,recoveryHold,resolve,reject,sent:false};pump();});
  }};
  function receive(data){
   if(state==='failed'||state==='closed')return;
   if(data?.session!==session){fail(Error('Simulation session mismatch'));return;}
   if(data.kind==='stagedResult'){
    try{
     if(!resultSlot||!inflight||inflight.dispatchTicket!==data.ticket||inflight.sequence!==data.sequence)
      throw Error('Unexpected shared authority result');
     data=resultSlot.read(data.ticket,session,data.sequence);
     if(!data)throw Error('Missing shared authority result');
    }catch(error){fail(error);return;}
   }
   if(data.kind==='authorityProbeResult'){
    if(!liveness?.acknowledge(data.id))fail(Error('Invalid simulation authority probe response'));
    return;
   }
   if(terminalAfterResult&&data.kind!=='result')return;
   liveness?.observe();
   if(receiveNativeStructureControl(data)||receiveNativeProductionControl(data)||receiveNativeResourceAttachment(data)||receiveNativeIntentControl(data))return;if(data.kind==='farVisualSnapshot'){if(!farVisualQueries){fail(Error('Unexpected far visual snapshot'));return;}if(farReplicaWorkerFactory!==undefined||typeof Worker!=='undefined'){farReplica??=createFarVisualReplicaClient({session,...(farReplicaWorkerFactory?{workerFactory:farReplicaWorkerFactory}:{})});farReplica.updateSnapshot(data);}return;}if(data.kind==='farVisualResult'){if(!Number.isSafeInteger(data.id)||data.id<1||data.id>farSerial){fail(Error('Invalid far visual response'));return;}if(data.id!==farOutstanding)return;farOutstanding=null;if(!farPending||data.id!==farPending.id)return;if(data.error!==undefined){finishFar(null,Error(String(data.error)));return;}const value=data.result;if(value!==null&&(!value||(!Number.isSafeInteger(value.sequence)||value.sequence<farPending.expectedSequence||farPending.expectedRevision===null&&value.sequence!==farPending.expectedSequence)||value.cx!==farPending.cx||value.cz!==farPending.cz||!Number.isSafeInteger(value.revision)||value.revision<1||farPending.expectedRevision!==null&&value.revision!==farPending.expectedRevision||!Number.isFinite(value.elapsed)||!validFarContents(farPending.request,value,true))){finishFar(null,Error('Invalid far visual result'));return;}finishFar(value);return;}if(data.kind==='terrainRecoveryHandoff'||data.kind==='terrainRecoveryHandoffError'){if(!inspection||state!=='ready'){fail(Error('Unexpected terrain recovery inspection'));return;}const done=inspection;inspection=null;if(data.kind==='terrainRecoveryHandoffError')done.reject(Error(data.message||'Terrain recovery inspection failed'));else if(data.handoff?.lastSequence!==done.through||typeof data.handoff?.epoch!=='string'||!Array.isArray(data.handoff.chunks))done.reject(Error('Invalid terrain recovery handoff'));else done.resolve(data.handoff);pump();return;}if(data.kind==='terrainReattachError'){if(!reattach||state!=='ready'){fail(Error('Unexpected terrain reattachment error'));return;}const done=reattach;reattach=null;done.reject(Error(data.message||'Terrain reattachment failed'));pump();return;}if(data.kind==='terrainHistoryDetached'){const error=Error(data.message||'Terrain history detached');if(recoverHistoricalTerrainFailures&&state==='ready'&&!reattach&&!inspection&&!terrainFailure){terrainFailure=error;terrainBlocked=true;try{onTerrainPressure?.(true);onTerrainFailure(error);}catch(failure){fail(failure);}return;}fail(error);return;}if(data.kind==='terrainHistoryFailure'){const error=Error(data.message||'Terrain history failed');if(recoverHistoricalTerrainFailures&&state==='ready'&&!inflight&&!reattach&&!inspection&&!terrainFailure){terrainFailure=error;terrainBlocked=true;try{onTerrainPressure?.(true);onTerrainFailure(error);}catch(failure){fail(failure);}return;}fail(error);return;}if(data.kind==='terrainPressure'){if(!terrainHistory||typeof data.blocked!=='boolean'){fail(Error('Invalid terrain pressure'));return;}terrainBlocked=data.blocked;try{onTerrainPressure?.(terrainBlocked);if(!terrainBlocked)pump();}catch(error){fail(error);}return;}if(data.kind==='terrainReattached'){if(!reattach||state!=='ready'){fail(Error('Unexpected terrain reattachment'));return;}const done=reattach;reattach=null;if(done.bootstrap)bootstrapAvailable=false;if(done.historical)terrainFailure=null;done.resolve();pump();return;}if(data.kind==='terrainJournal'){if(!onTerrainJournal||state!=='ready'||!inflight||data.sequence!==inflight.sequence||!Array.isArray(data.chunks)){fail(Error('Invalid terrain journal'));return;}try{onTerrainJournal(data.sequence,data.chunks,data.terrainManifest??null);}catch(error){fail(error);}return;}if(data.kind==='ready'&&state==='initializing'){
    state='ready';
    resolveReady();pump();return;
   }if(data.kind==='error'){fail(Error(data.message));return;}if(data.kind!=='result'||state!=='ready'||!inflight||data.sequence!==inflight.sequence){fail(Error('Unexpected simulation response'));return;}let result;try{result=decoder?decoder.decode({kind:'publication',publication:data}).publication:data;}catch(error){fail(error);return;}if(terminalAfterResult&&(result.authorityRecovery?.running!==true||!dispatchFence.hasPostedAdvance(inflight.dispatchTicket)&&!(terminalAfterResult.staged&&dispatchFence.hasClaimedAdvance(inflight.dispatchTicket)))){fail(terminalAfterResult.error,true);return;}farReplica?.confirm({sequence:result.sequence,elapsed:result.elapsed,revision:result.farVisualRevision});const item=inflight;inflight=null;if(item.dispatchTicket&&result.authorityRecovery)result.hostedDispatchTicket=item.dispatchTicket;item.resolve(result);pump();
  }
  worker.onmessage=({data})=>receive(data);
 function loseAuthority(error,waitForPosted){
  if(terminalAfterResult){
   if(!waitForPosted)fail(terminalAfterResult.error,true);
   return;
  }
  if(superviseWorker&&inflight?.command.kind==='advance'&&dispatchFence){
   const {dispatchTicket:ticket,sequence}=inflight,posted=dispatchFence.hasPostedAdvance(ticket);
   if(posted||dispatchFence.hasClaimedAdvance(ticket)){
    let staged=null;
    try{staged=resultSlot?.read(ticket,session,sequence);}
    catch{fail(error,true);return;}
    if(staged||posted&&waitForPosted){
     terminalAfterResult={error,ticket,staged:!!staged};
     if(staged)receive(staged);
     return;
    }
   }
  }
  fail(error,true);
 }
 worker.onerror=event=>{
  // Hosted reports the child failure on its ordered publication channel.
  // A second, uncaught error event would reach Window ahead of that report.
  if(superviseWorker)event.preventDefault?.();
  loseAuthority(Error(event.message||'Simulation worker failed'),true);
 };worker.onmessageerror=()=>fail(Error('Simulation worker message failed'));
 try{postToAuthority({kind:'initialize',session,...(dispatchFence?{dispatchFence:dispatchFence.buffer}:{}),...(resultSlot?{authorityResultSlot:resultSlot.buffer}:{}),snapshot,chunkKeys,raidWaitBindings,navigationView,...(nativeBootstrap===null?{}:{nativeBootstrap}),...(physicsActorId===undefined?{}:{physicsActorId}),...(physicsActorIds===undefined?{}:{physicsActorIds}),...(dynamicPhysics?{dynamicPhysics:true}:{}),...(authoredCenterTemplates?{authoredCenterTemplates:true}:{}),...(nativeAuthorityCheckpoints?{nativeAuthorityCheckpoints:true}:{}),...(runningAuthorityRecovery?{runningAuthorityRecovery:true}:{}),...(qaAttackDelayMs?{qaAttackDelayMs}:{}),...(qaPlantDelayMs?{qaPlantDelayMs}:{}),...(qaStructureDelayMs?{qaStructureDelayMs}:{}),...(qaGuardianOrigin?{qaGuardianOrigin:true}:{}),...(guardianPlacement?{guardianPlacement:true}:{}),...(shareSpeciesClips?{shareSpeciesClips:true}:{}),...(shareSpeciesRigs?{shareSpeciesRigs:true}:{}),...(shareAdmissionSource?{shareAdmissionSource:true}:{}),...(presentationWorkerHeadingSeed===null?{}:{presentationWorkerHeadingSeed}),...(diagnostics?{diagnostics:true}:{}),...(compactViewAcks?{compactViewAcks:true}:{}),...(compactPausedAcks?{compactPausedAcks:true}:{}),...(compactPhysicsPoses?{compactPhysicsPoses:true}:{}),...(checkpointRaidWaitsOnly?{checkpointRaidWaitsOnly:true}:{}),...(compactPresentationPaths?{compactPresentationPaths:true}:{}),...(incrementalPublications?{incrementalPublications:true}:{}),...(presentation==='draw'?{}:{presentation}),...(nativeWorkerLifecycle?{nativeWorkerLifecycle:true}:{}),...(qualifyFarmFlee===true?{qualifyFarmFlee:true}:{}),...(qualifyAnimalCrop===true?{qualifyAnimalCrop:true}:{}),...(qualifyRaidEncounter===true?{qualifyRaidEncounter:true}:{}),...(qualifyRunningShield===true?{qualifyRunningShield:true}:{}),...(qualifyShieldExpiry===true?{qualifyShieldExpiry:true}:{}),...(observeWorldMotion?{observeWorldMotion:true}:{}),...(captureHistoricalEvents?{captureHistoricalEvents:true}:{}),...(!captureHyenaDiagnostics?{captureHyenaDiagnostics:false}:{}),...(mudPresentation?{mudPresentation:true}:{}),...(farVisualQueries?{farVisualQueries:true}:{}),...(structureTemplates===null?{}:{structureTemplates}),...(physicsCheckpoint===null?{}:{physicsCheckpoint}),...(terrainPort?{terrainPort}:{}),...(onTerrainJournal?{qaTerrainJournal:true}:{}),...(allowTerrainBootstrap?{allowTerrainBootstrap:true}:{}),...(terrainHistory?{terrainHistory}:{}),...(recoverHistoricalTerrainFailures?{recoverHistoricalTerrainFailures:true}:{})},terrainPort?[terrainPort]:[]);
  if(superviseWorker&&state!=='failed'&&state!=='closed')liveness=watchWorkerLiveness({workerName:'Simulation authority',sendProbe:id=>{if(!terminalAfterResult)postToAuthority({kind:'authorityProbe',session,id});},onFailure:error=>loseAuthority(error,false)});
 }catch(error){fail(error);}
  function observeSceneMotion(port,{workers=false}={}){
   if(state!=='ready'||presentation!=='none'||typeof port?.postMessage!=='function')throw Error('Scene motion subscription unavailable');
   postToAuthority({kind:'observeSceneMotion',session,port,workers},[port]);
  }
  return {...nativeIntentControlApi,observeSceneMotion,ready,mutationIdle,settleTerminalAdvance,terrainBlocked:()=>terrainBlocked,...(farVisualQueries?{farQueryStatus:()=>farReplica?farReplica.status():({pending:farPending?.id??null,outstanding:farOutstanding,expectedSequence:farPending?.expectedSequence??null,expectedRevision:farPending?.expectedRevision??null,inflight:inflight?.sequence??null,queued:queue.length,dispatchAllowed:canDispatchFar()}),queryFarVisualChunk(request,{signal=null}={}){if(!request||!Number.isSafeInteger(request.expectedSequence)||request.expectedSequence<0||!Number.isSafeInteger(request.cx)||!Number.isSafeInteger(request.cz)||Math.abs(request.cx)>1000000||Math.abs(request.cz)>1000000||!validFarSelection(request)||request.expectedRevision!=null&&(!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)||signal!==null&&(typeof signal.addEventListener!=='function'||typeof signal.removeEventListener!=='function'))throw TypeError('Invalid far visual request');if(farReplica)return state==='ready'?farReplica.query(request,{signal}):Promise.resolve(null);if(state!=='ready'||farPending||farOutstanding!==null||signal?.aborted)return Promise.resolve(null);if(farSerial>=Number.MAX_SAFE_INTEGER)throw Error('Far visual request IDs exhausted');return new Promise((resolve,reject)=>{const id=++farSerial,abort=()=>finishFar(null),item={id,resolve,reject,signal,abort,expectedSequence:request.expectedSequence,expectedRevision:request.expectedRevision??null,cx:request.cx,cz:request.cz,request:structuredClone(request)};farPending=item;signal?.addEventListener('abort',abort,{once:true});pump();});}}:{}),...((import.meta.env?.DEV||onTerrainJournal!==null||allowTerrainBootstrap)?{reattachTerrain(port,{bootstrap=false,historicalHandoff=null}={}){if(!import.meta.env?.DEV&&onTerrainJournal===null&&(bootstrap!==true||!bootstrapAvailable))return Promise.reject(Error('Only initial terrain bootstrap is enabled'));if(historicalHandoff!==null&&(!terrainHistory||onTerrainJournal===null||bootstrap||!Number.isSafeInteger(historicalHandoff?.lastSequence)||historicalHandoff.lastSequence<0||typeof historicalHandoff.epoch!=='string'||!Array.isArray(historicalHandoff.chunks)))return Promise.reject(Error('Invalid historical terrain handoff'));if(state!=='ready'||inflight||queue.length&&!terrainFailure||reattach||inspection||!port)return Promise.reject(Error('Terrain reattachment requires idle authority'));return new Promise((resolve,reject)=>{reattach={resolve,reject,bootstrap,historical:historicalHandoff!==null};try{postToAuthority({kind:'reattachTerrain',session,port,...(bootstrap?{bootstrap:true}:{}),...(historicalHandoff?{historicalHandoff}:{})},[port]);}catch(error){reattach=null;reject(error);}});},inspectTerrainRecoveryHandoff(through){if(!terrainHistory||onTerrainJournal===null||!Number.isSafeInteger(through)||through<0||state!=='ready'||inflight||queue.length&&!terrainFailure||reattach||inspection)return Promise.reject(Error('Terrain recovery inspection requires idle authority'));return new Promise((resolve,reject)=>{inspection={resolve,reject,through};try{postToAuthority({kind:'inspectTerrainRecoveryHandoff',session,through});}catch(error){inspection=null;reject(error);}});}}:{}),submit(command,liveScene=null){if(liveScene&&(presentation!=='none'||terrainHistory||onTerrainJournal||command?.kind!=='snapshot'||typeof liveScene.terrainPort?.postMessage!=='function'||typeof liveScene.motionPort?.postMessage!=='function'||liveScene.terrainPort===liveScene.motionPort))throw TypeError('Invalid live scene attachment');if(state==='failed')return {accepted:false,reason:state,error:failure};if(state==='closed')return {accepted:false,reason:state};if(!command||!['advance','trackPathMotion','pause','resume','continuePostgame','cinematicStart','cinematicFinish','setNavigationView','raidCameraFocus','tutorialStart','tutorialCommand','tutorialActionPause','tutorialGuideTarget','qaGuardianOrigin','snapshot','castShield','castAttack','castAgricultural','microIncome','microSchedule','microReserve','microSettle','microDisable','previewBlessing','bless','plant','removeWall','buildWallChain','placeStructure','previewVillage','foundVillage','addChunk','addChunks','harvest','requestRepair','openInitialHiring','hire','hireAdditional'].includes(command.kind))throw TypeError('Invalid simulation command');if(queue.length+(inflight?1:0)>=capacity)return {accepted:false,reason:'capacity'};let resolve,reject;const captured=structuredClone(command),result=new Promise((a,b)=>{resolve=a;reject=b;}),sequence=next++;queue.push({command:captured,sequence,resolve,reject,liveScene});pump();return {accepted:true,sequence,result};},dispose(){if(state==='closed')return;liveness?.dispose();const error=Error('Simulation authority disposed');rejectNativeStructureControl(error);rejectNativeProductionControl(error);rejectNativeResourceAttachment(error);nativeIntentAttachment?.reject(error);nativeIntentAttachment?.port.close?.();nativeIntentAttachment=null;farReplica?.dispose();farOutstanding=null;finishFar(null,error);if(state!=='failed'){rejectReady(error);reattach?.reject(error);reattach=null;inspection?.reject(error);inspection=null;inflight?.reject(error);for(const item of queue)item.reject(error);try{postToAuthority({kind:'dispose',session});}catch{}worker.terminate();}state='closed';inflight=null;queue=[];decoder?.dispose();},status(){return {state,inflight:inflight?.sequence??null,queued:queue.length,next};}};
}
