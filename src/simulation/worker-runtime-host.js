import {createConfirmedVfxEventWindow} from '../rendering/confirmed-vfx-event-window.js';
import {createMainThreadHudDeltaEncoder} from './main-thread-hud-delta.js';
import {createRecoveryCheckpointEstimator} from './retained-size.js';
import {resolvePresentationRecoveryOptions} from './presentation-recovery-options.js';
import {createSimulationAuthorityClient} from './simulation-authority-client.js';
import {createAuthorityDispatchFence} from './authority-dispatch-fence.js';
import {createRunningAuthorityRecoveryEncoder} from './running-authority-recovery-transport.js';
import {createWorkerGameRuntime} from './worker-game-runtime.js';
import {createHostPublicationQueue} from './host-publication-queue.js';
import {projectMainThreadPublication,copyPublication} from './main-thread-publication.js';
import {createMainSnapshotEncoder,createSnapshotPreparationCache} from './main-thread-snapshot-transport.js';
import {openVisualStream} from './visual-publication-stream.js';
import {createPresentationRecoveryJournal,assertPresentationRecoveryBoundary,preparePresentationRecoveryRetry,withPresentationRecoveryCheckpoint} from './presentation-recovery-journal.js';
import {createPresentationRecoveryReplay} from './presentation-recovery-replay.js';
import {createRecoveryProgressWatchdog,awaitRecoveryProgress,RECOVERY_IDLE_MS,RECOVERY_TOTAL_MS} from './recovery-progress-watchdog.js';
import {isPresentationInputCommand} from './presentation-input-command.js';
import {createPresentationInputRouter} from './presentation-input-router.js';
import {validateHistoricalTerrainRecovery} from './historical-terrain-recovery.js';
import {historicalRecoveryHarnessEnabled} from './historical-recovery-harness.js';
import {historicalPublicationRuntimeOptions} from './historical-publication-limits.js';

// Experimental host: scheduling and admission live away from presentation.
// The simulation Worker remains the sole authority; this Worker never waits
// for the renderer to consume a publication.
let runtime=null,session=null,initializing=false,hostFailed=false,monitor=null,sequence=0,farVisualRevision=null,acknowledged=0,peakBacklog=0,measureBacklog=false,outbox=null,visualStream=null,recoveryBase=null,recoveryBaseBytes=0,recoveryJournal=null,authorityClient=null,recoveryFrozen=false,recoveryReplay=null,concurrentRecovery=false,workRecovery=false,backpressureRecovery=false,recoveryEnabled=false,recoveryAttachStarted=false,recoverySwitching=false,recoveryLossFrozen=false,recoveryClockSuspended=false,recoveryFault=null,recoveryTimer=null,recoveryWatchdog=null,recoveryTimeouts={idleMs:RECOVERY_IDLE_MS,totalMs:RECOVERY_TOTAL_MS},recoveryAttempt=0,recoveryRetryPreparing=false,pendingTerrainSwitch=null,snapshotPreparation=null,recoveryVisibility=null,recoveryVisibilityVersion=0,recoveryVisibilityFlushing=false,recoveryActivating=false,recoveryResumed=false,recoveryReadyForActivation=false;const foldedViews=new Map();let preparedAuthority=null,preparedRecovery=null,preparedHistory=null,preparedHistoricalRecovery=false,qaPresentationInputs=false,presentationInputs=false,visualIncremental=false,presentationTimeline=false;
function terrainHistorySignature(value){if(value===undefined||value===null)return null;const keys=['maxPending','maxRetainedBytes','maxBatchBytes','maxBatchRevisions'];if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Number.isSafeInteger(value[key])||value[key]<1))throw TypeError('Invalid terrain history negotiation');return keys.map(key=>value[key]).join(':');}
const inputRouter=createPresentationInputRouter({isAllowed:command=>qaPresentationInputs||isPresentationInputCommand(command),submit:(command,id)=>runtime.submit(command,{presentationInput:id})});
function recordTerrainJournal(sequence,chunks,terrainManifest){if(!recoveryJournal)throw Error('Terrain journal before recovery initialization');recoveryJournal.appendTerrain(sequence,chunks,terrainManifest);recoveryReplay?.wake();}
let journalClockSuspended=false,dispatchFence=null,settledRunningCut=null;
let drainingAuthorityFailure=null;
let passive=false;
let nativeResourceAttached=false,nativeRecoveryHold=null,nativeStructureRelease=null,nativeStructureBlocksChunks=false,nativeStructureCommand=null;
function publishHostFailure(error,failedSession=session,authorityCut=null){
 visualStream?.fail(error);
 postMessage({kind:'failure',session:failedSession,message:String(error?.stack??error),...(authorityCut?{authorityCut}:{})});
}
function reportHostFailure(error,{lostWorker=false,completedAdvance=null}={}){
 if(hostFailed)return;
 hostFailed=true;
 const current=runtime?.status();
 let authorityCut=null;
 if(lostWorker&&current?.running&&current.confirmedSequence===sequence&&!current.pendingChunks&&
  !nativeRecoveryHold&&!recoveryFrozen&&!recoverySwitching&&!recoveryFault&&
  !nativeStructureBlocksChunks&&!nativeStructureRelease){
  const elapsed=current.confirmedElapsed;
  if(completedAdvance){
   if(!current.busy&&completedAdvance.sequence===sequence&&completedAdvance.elapsed===elapsed&&
       dispatchFence?.seal(completedAdvance.ticket,{allowPostedAdvance:true,allowStagedAdvance:completedAdvance.staged})){
     // No later dispatch may cross the sealed cut. Certify only commands we actually remove before first dispatch.
     const discarded=completedAdvance.staged?runtime.discardUndispatchedHostCommands(error):[];
     authorityCut={sequence,elapsed,...(discarded.length?{discardedCommands:discarded}:{})};
    }
  }else if(!current.busy&&!current.queued&&!current.pendingSteps)authorityCut={sequence,elapsed};
  else if(settledRunningCut?.sequence===sequence&&settledRunningCut.elapsed===elapsed&&
          dispatchFence.seal(settledRunningCut.ticket,{allowUnclaimedAdvance:true}))
   authorityCut={sequence,elapsed};
 }
 if(monitor!==null)clearInterval(monitor);
 runtime?.dispose();
 // The last valid capture may be queued behind a Window publication ACK.
 // Keep the normal send order and credit until Window has accepted that cut.
 if(authorityCut&&outbox?.status().queued){drainingAuthorityFailure={error,authorityCut};return;}
 publishHostFailure(error,session,authorityCut);
}
function confirmAuthorityPublication(ticket,publication,idle){
 if(idle&&dispatchFence&&!nativeRecoveryHold&&!recoveryFrozen&&!recoverySwitching&&!recoveryFault&&
    !nativeStructureBlocksChunks&&!nativeStructureRelease&&authorityClient.mutationIdle()&&dispatchFence.confirm(ticket))
   settledRunningCut=publication?{ticket,sequence:publication.sequence,elapsed:publication.elapsed}:null;
 authorityClient.settleTerminalAdvance(ticket,publication);
}
function reportFailedNativeAuthority(error){if(hostFailed)return true;if(authorityClient.status().state!=='failed')return false;reportHostFailure(error);return true;}
function resumeHostedDispatch(){if(hostFailed)return;considerNativeRecoveryCheckpoint();visualStream?.reconsiderBackpressure();const status=recoveryJournal?.status();if(journalClockSuspended&&(!status?.saturated||status?.checkpointRetry)){journalClockSuspended=false;if(!recoveryClockSuspended)runtime?.resumeClockCapture();}runtime?.resumeDispatch();}
function exhaustJournalReserve(){if(journalClockSuspended)return;if(runtime?.status().running){runtime.suspendClockCapture();journalClockSuspended=true;}postMessage({kind:'viewFailure',session,message:'Presentation recovery journal reserve exhausted; simulation is paused until a checkpoint becomes available.'});}
function suspendRecoveryClock(){if(presentationTimeline&&!recoveryClockSuspended){runtime.suspendClockCapture();recoveryClockSuspended=true;}}
function resumeRecoveryClock(){if(recoveryClockSuspended){recoveryClockSuspended=false;if(!journalClockSuspended)runtime.resumeClockCapture();}}
async function releaseNativeRecoveryHold(record=nativeRecoveryHold,retainForActivation=false){
 if(!record||nativeRecoveryHold!==record)return;
 if(record.holdId===null){nativeRecoveryHold=null;return;}
 if(!record.releasePromise)record.releasePromise=(async()=>{try{
  await awaitRecoveryProgress({...recoveryTimeouts,readProgress:()=>authorityClient.status().state,run:async signal=>{await authorityClient.resumeNativeIntentProduction(record.holdId,record.resumeId);if(signal.aborted||nativeRecoveryHold!==record||!runtime)throw Error('Native recovery release became indeterminate');}});
 }catch(error){if(nativeRecoveryHold===record&&runtime){recoveryFault='Native recovery hold release failed: '+String(error?.message??error);recoveryFrozen=true;if(runtime.status().running)suspendRecoveryClock();throw Error(recoveryFault);}throw error;}})();
 await record.releasePromise;
 if(!retainForActivation&&nativeRecoveryHold===record)nativeRecoveryHold=null;
}
function considerNativeRecoveryCheckpoint(){
 const record=nativeRecoveryHold;if(!record?.waiting)return;
 if(record.cancel.signal.aborted){record.waiting.reject(new DOMException('Native recovery cancelled','AbortError'));return;}
 const status=recoveryJournal.status();
 const channel=visualStream?.status();if(!channel?.active||channel.detached||channel.recoveryFailure||status.closed||status.encoderFault||status.checkpointDeferred){record.waiting.reject(Error('Native recovery checkpoint unavailable'));return;}
 if(recoveryBase?.sequence>record.floor){recoveryFrozen=true;suspendRecoveryClock();record.waiting.resolve();return;}
 if(status.candidate===null&&!status.checkpointRetry){if(!recoveryJournal.retryAfterRecovery()){record.waiting.reject(Error('Native recovery checkpoint renewal unavailable'));return;}resumeHostedDispatch();}
}
function prepareNativeRecoveryCheckpoint(data){
 if(!nativeResourceAttached)return Promise.resolve(null);
 if(nativeRecoveryHold)throw Object.assign(Error('Native recovery already in progress'),{code:'native-recovery-busy'});
 if(!Number.isSafeInteger(data.nativeResumeId)||data.nativeResumeId<=data.id)throw Error('Invalid native recovery release identity');
 const forLostDraw=data.kind==='markVisualLost';
 const record={id:data.id,resumeId:data.nativeResumeId,holdId:null,floor:null,forLostDraw,awaitingTerminal:forLostDraw,preparing:true,cancel:new AbortController(),waiting:null,promise:null};nativeRecoveryHold=record;
 record.promise=(async()=>{try{
  const holding=authorityClient.quiesceNativeIntentProduction(data.id,{withPublicationFloor:true,...(forLostDraw?{forLostDraw:true}:{})});
  if(forLostDraw&&nativeStructureCommand){
   nativeStructureCommand.interrupted=true;
   if(nativeStructureCommand.recoverable)
    runtime.cancelQueuedNativeStructureCommand(nativeStructureCommand.command,Error('Native gate mutation interrupted by recovery'));
  }
  const receipt=await holding;
  if(nativeRecoveryHold!==record||!runtime)throw Error('Native recovery preparation disposed');
  if(receipt?.version!==1||receipt.holdId!==data.id)throw Error('Invalid native recovery suspension');record.holdId=receipt.holdId;record.floor=receipt.publicationFloor;
  if(record.cancel.signal.aborted)throw new DOMException('Native recovery cancelled','AbortError');
  if(record.floor===null){await releaseNativeRecoveryHold(record);return null;}
  const channel=visualStream?.status();
  if(!Number.isSafeInteger(record.floor)||record.floor<0||!presentationTimeline||concurrentRecovery||!channel?.active||channel.detached&&!record.interruptionSequence||channel.recoveryFailure)throw Error('Native recovery requires a live checkpoint channel');

  if(data.kind==='markVisualLost'&&receipt.terminal===true){
    if(receipt.cropWavePublication&&record.interruptionSequence!==undefined){
      // The reply can cross the result of the command that published the cut.
      if(record.interruptionSequence!==sequence||record.floor+1!==sequence)
        throw Error('Invalid acquired crop loss publication floor');
      record.floor=sequence;
    }else if(receipt.cropWavePublication||receipt.taskRecoveryPublication){
      if(record.interruptionSequence!==undefined||record.floor!==sequence)
        throw Error('Invalid native loss publication floor');
      record.floor++;
      suspendRecoveryClock();
      await (receipt.taskRecoveryPublication?runtime.captureNativeTaskLoss(record.holdId):
        runtime.captureNativeCropLoss(record.holdId,()=>record.interruptionSequence===undefined));
      if(nativeRecoveryHold!==record||record.interruptionSequence!==record.floor||sequence!==record.floor)
        throw Error('Native loss publication did not reach the recovery journal');
    }
    if(record.interruptionSequence!==undefined&&record.interruptionSequence!==record.floor)throw Error('Native recovery changed its interrupted publication');
    record.terminal=true;record.awaitingTerminal=false;recoveryFrozen=true;suspendRecoveryClock();return record;
  }
  record.awaitingTerminal=false;
  resumeHostedDispatch();
  if(recoveryBase.sequence<=record.floor&&recoveryJournal.status().candidate===null&&!recoveryJournal.retryAfterRecovery())throw Error('Native recovery checkpoint renewal unavailable');
  await awaitRecoveryProgress({...recoveryTimeouts,readProgress:()=>{const s=recoveryJournal?.status();return [sequence,s?.base,s?.candidate,s?.through].join(':');},run:signal=>new Promise((resolve,reject)=>{
   const abort=()=>record.waiting?.reject(new DOMException('Native checkpoint wait aborted','AbortError')),finish=fn=>value=>{signal.removeEventListener('abort',abort);record.cancel.signal.removeEventListener('abort',abort);record.waiting=null;fn(value);};
   record.waiting={resolve:finish(resolve),reject:finish(reject)};signal.addEventListener('abort',abort,{once:true});record.cancel.signal.addEventListener('abort',abort,{once:true});if(signal.aborted||record.cancel.signal.aborted)abort();else considerNativeRecoveryCheckpoint();
  })});
  return record;
 }catch(error){try{if(nativeRecoveryHold===record)await releaseNativeRecoveryHold(record);}catch(releaseError){error=releaseError;}reportFailedNativeAuthority(error);throw error;}
 finally{record.preparing=false;record.waiting=null;}})();return record.promise;
}
function acceptNativeRecoveryCut(cut,publicationSequence){
 const hold=nativeRecoveryHold,status=visualStream?.status();
 if(!hold?.forLostDraw||hold.id!==cut.holdId||hold.cancel.signal.aborted||hold.interruptionSequence!==undefined||
    hold.floor!==null&&hold.floor!==publicationSequence||publicationSequence!==sequence+1||
    !presentationTimeline||!workRecovery||concurrentRecovery||!recoveryBase||!status?.active||status.detached||status.recoveryFailure)
   return false;
 hold.interruptionSequence=publicationSequence;
 recoveryFrozen=true;
 suspendRecoveryClock();
 visualStream.detachForRecovery();
 return true;
}
function openHostedVisualStream(port,passive=false){let proposedBaseBytes=0,preflightSequence=null,stream;const checkpointEstimator=createRecoveryCheckpointEstimator(),onPresentationInput=inputRouter.forStream(()=>stream),farCurrent=request=>request?.expectedRevision!=null&&farVisualRevision!==null?farVisualRevision===request.expectedRevision&&sequence>=request.expectedSequence:sequence===request?.expectedSequence,onFarVisualQuery=async(request,options)=>{if(!authorityClient?.queryFarVisualChunk||visualStream!==stream||recoveryFrozen||recoverySwitching||recoveryFault||!farCurrent(request))return null;const result=await authorityClient.queryFarVisualChunk(request,options);return visualStream===stream&&!recoveryFrozen&&!recoverySwitching&&!recoveryFault&&farCurrent(request)&&(farVisualRevision!==null||result===null||result?.sequence===request.expectedSequence)?result:null;};stream=openVisualStream(port,session,resumeHostedDispatch,{passive,onFarVisualQuery,diagnostics:measureBacklog,workRecovery,presentationCheckpoint:presentationTimeline&&recoveryEnabled,allowDeferredJournalReserve:presentationTimeline&&recoveryEnabled,onJournalReserveExhausted:exhaustJournalReserve,incrementalTransport:visualIncremental,...(presentationTimeline?{receiptAcknowledgements:true,timelineHandshake:true}:{}),prepareSnapshot:snapshotPreparation?.prepare??null,prepareState:snapshotPreparation?.prepareState??null,...(presentationInputs?{onPresentationInput}:{}),...(recoveryJournal?{recoveryJournal,onCheckpointMinimum:checkpoint=>{preflightSequence=checkpoint.sequence;proposedBaseBytes=checkpointEstimator.estimate(checkpoint,{preflight:true});return recoveryJournal.canFitBase({previousSharedBytes:recoveryBaseBytes,nextSharedBytes:proposedBaseBytes});},onCheckpointCandidate:(checkpoint,options)=>{if(!options?.preflight||preflightSequence!==checkpoint.sequence)proposedBaseBytes=checkpointEstimator.estimate(checkpoint,options);return recoveryJournal.canConfirm(checkpoint.sequence,{previousSharedBytes:recoveryBaseBytes,nextSharedBytes:proposedBaseBytes});},onCheckpointAcknowledged:checkpoint=>{recoveryBase=checkpoint;recoveryBaseBytes=proposedBaseBytes;considerNativeRecoveryCheckpoint();}}:{}),...(backpressureRecovery?{highWatermark:64,canBackpressureDetach:()=>!nativeRecoveryHold&&!recoveryFrozen&&!recoverySwitching&&!recoveryFault,onBackpressureDetach:info=>{try{assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);postMessage({kind:'visualBackpressureDetached',...info});}catch(error){postMessage({kind:'visualBackpressureFailure',session,message:String(error?.message??error)});throw error;}}}: {})});return stream;}
self.onmessage=async({data})=>{
 if(hostFailed&&data?.kind!=='dispose'){
  if(drainingAuthorityFailure&&data?.kind==='publicationAck'&&data.session===session){
   const {error,authorityCut}=drainingAuthorityFailure;
   try{outbox.ack(data.sequence);}
   catch{drainingAuthorityFailure=null;publishHostFailure(error);return;}
   if(data.sequence===authorityCut.sequence){drainingAuthorityFailure=null;publishHostFailure(error,session,authorityCut);}
  }
  return;
 }
 try{
  if(data?.kind==='hostProbe'){
   if(!session||data.session!==session||!Number.isSafeInteger(data.id)||data.id<1)throw Error('Invalid Hosted worker probe');
   postMessage({kind:'hostProbeResult',session,id:data.id});
   return;
  }
  if(data?.kind==='prepareAuthority'){
   if(initializing||runtime||preparedAuthority||typeof data.session!=='string'||!data.session||!data.clientOptions||data.clientOptions.terrainPort)throw Error('Invalid authority preparation');
   preparedRecovery=resolvePresentationRecoveryOptions({visualRecovery:data.recovery});preparedHistory=terrainHistorySignature(data.clientOptions.terrainHistory);preparedHistoricalRecovery=data.historicalRecovery===true||data.testHistoricalRecovery===true;if(data.historicalRecovery!==undefined&&data.historicalRecovery!==true||data.historicalRecovery===true&&data.testHistoricalRecovery!==undefined||data.testHistoricalRecovery!==undefined&&(!historicalRecoveryHarnessEnabled||data.testHistoricalRecovery!==true)||preparedHistoricalRecovery&&(data.presentationTimeline!==true||!preparedRecovery.enabled||!preparedRecovery.work||preparedRecovery.concurrent||preparedRecovery.backpressure||preparedRecovery.compactTicks)||data.presentationTimeline!==undefined&&typeof data.presentationTimeline!=='boolean'||(data.presentationTimeline===true)!==(preparedHistory!==null)||preparedHistory&&preparedRecovery.enabled&&!preparedHistoricalRecovery)throw Error('Incomplete historical presentation configuration');initializing=true;session=data.session;dispatchFence=data.dispatchFence===undefined?null:createAuthorityDispatchFence(data.dispatchFence);const client=authorityClient=createSimulationAuthorityClient({...data.clientOptions,session,dispatchFence,runningAuthorityRecovery:data.clientOptions.nativeAuthorityCheckpoints===true,canDispatchFar:()=>runtime?.canDispatchFarQuery?.()??true,allowTerrainBootstrap:true,onTerrainPressure:()=>runtime?.resumeDispatch(),onTerminalFailure:reportHostFailure,superviseWorker:true,...(preparedHistoricalRecovery?{recoverHistoricalTerrainFailures:true,onTerrainFailure:error=>postMessage({kind:'terrainRecoveryRequired',session,message:String(error?.message??error)})}:{}),...(preparedRecovery.enabled?{onTerrainJournal:recordTerrainJournal}:{})});preparedAuthority=client;
   try{await client.ready;if(hostFailed||preparedAuthority!==client)return;initializing=false;postMessage({kind:'authorityPrepared',session});}catch(error){if(preparedAuthority!==client)return;preparedAuthority=null;initializing=false;throw error;}return;
  }
  if(data?.kind==='dispose'&&preparedAuthority&&!runtime){if(data.session!==session)throw Error('Invalid runtime host session');preparedAuthority.dispose();preparedAuthority=null;initializing=false;close();return;}
  if(data?.kind==='initialize'){
   const recovery=resolvePresentationRecoveryOptions(data.runtimeOptions??{},{allowQa:import.meta.env.DEV});const timeouts=data.runtimeOptions?.visualRecoveryTimeouts;if(timeouts!==undefined){if(!timeouts||typeof timeouts!=='object'||Array.isArray(timeouts)||Object.keys(timeouts).some(key=>!['idleMs','totalMs'].includes(key))||!Number.isFinite(timeouts.idleMs)||timeouts.idleMs<=0||!Number.isFinite(timeouts.totalMs)||timeouts.totalMs<timeouts.idleMs||timeouts.totalMs>3600000)throw TypeError('Invalid visual recovery timeouts');recoveryTimeouts={idleMs:timeouts.idleMs,totalMs:timeouts.totalMs};}
   if(initializing||runtime||typeof data.session!=='string'||!data.session||preparedAuthority&&data.session!==session||preparedAuthority&&Object.keys(recovery).some(key=>recovery[key]!==preparedRecovery[key]))throw Error('Invalid runtime host initialization');
   const requestedTimeline=data.runtimeOptions?.presentationTimeline,testHistoricalRecovery=data.runtimeOptions?.historicalRecovery===true||data.runtimeOptions?.testHistoricalRecovery===true;if(data.runtimeOptions?.historicalRecovery!==undefined&&data.runtimeOptions.historicalRecovery!==true||data.runtimeOptions?.historicalRecovery===true&&data.runtimeOptions?.testHistoricalRecovery!==undefined)throw Error('Invalid historical recovery profile');if(requestedTimeline!==undefined&&typeof requestedTimeline!=='boolean')throw TypeError('Invalid presentation timeline option');if(data.runtimeOptions?.testHistoricalRecovery!==undefined&&(data.runtimeOptions.testHistoricalRecovery!==true||!historicalRecoveryHarnessEnabled)||testHistoricalRecovery&&(!requestedTimeline||!recovery.enabled||!recovery.work||recovery.concurrent||recovery.backpressure||recovery.compactTicks))throw Error('Invalid test historical recovery profile');const historySignature=terrainHistorySignature(data.clientOptions?.terrainHistory);if(requestedTimeline===true?(!historySignature||recovery.enabled&&!testHistoricalRecovery||!data.terrainPort||!data.presentationPort||data.terrainPort===data.presentationPort):historySignature!==null)throw Error('Incomplete historical presentation configuration');if(preparedAuthority&&(historySignature!==preparedHistory||testHistoricalRecovery!==preparedHistoricalRecovery))throw Error('Prepared terrain history configuration changed');presentationTimeline=requestedTimeline===true;
   if(data.runtimeOptions?.visualRecovery&&recovery.enabled&&(!data.terrainPort||!data.presentationPort||data.terrainPort===data.presentationPort))throw Error('Visual recovery requires distinct terrain and presentation ports');
   if(data.runtimeOptions?.mainThreadProjection===true&&!data.presentationPort)throw Error('Main-thread projection requires a graphical consumer');
   if(data.runtimeOptions?.hudEntityDeltas!==undefined&&typeof data.runtimeOptions.hudEntityDeltas!=='boolean'||data.runtimeOptions?.hudEntityDeltas===true&&(data.runtimeOptions?.mainThreadProjection!==true||data.runtimeOptions?.coalescePublications!==true))throw TypeError('HUD entity deltas require coalesced main-thread projection');
   if(data.runtimeOptions?.mainThreadHudOnly!==undefined&&typeof data.runtimeOptions.mainThreadHudOnly!=='boolean'||data.runtimeOptions?.mainThreadHudOnly===true&&(data.runtimeOptions?.hudEntityDeltas!==true||!data.presentationPort))throw TypeError('HUD-only mode requires compact HUD and graphical consumer');
   snapshotPreparation=data.runtimeOptions?.mainThreadProjection===true&&data.runtimeOptions?.coalescePublications===true?createSnapshotPreparationCache():null;const mainEncoder=snapshotPreparation&&data.runtimeOptions?.mainThreadHudOnly!==true?createMainSnapshotEncoder({prepareSnapshot:snapshotPreparation.prepare,prepareState:snapshotPreparation.prepareState}):null;const mainHudEncoder=data.runtimeOptions?.hudEntityDeltas===true?createMainThreadHudDeltaEncoder():null;const fullSnapshotSequences=new Set(),encodeRunningRecovery=createRunningAuthorityRecoveryEncoder(snapshotPreparation??undefined);
   if(!preparedAuthority)dispatchFence=data.dispatchFence===undefined?null:createAuthorityDispatchFence(data.dispatchFence);
   initializing=true;session=data.session;visualIncremental=data.runtimeOptions?.mainThreadProjection===true&&data.runtimeOptions?.coalescePublications===true;qaPresentationInputs=import.meta.env.DEV&&data.runtimeOptions?.qaPresentationInputs===true;presentationInputs=data.runtimeOptions?.presentationInputs===true||qaPresentationInputs;measureBacklog=data.runtimeOptions?.diagnostics===true;recoveryEnabled=recovery.enabled;workRecovery=recovery.work;concurrentRecovery=recovery.concurrent;backpressureRecovery=recovery.backpressure;if(backpressureRecovery&&(!workRecovery||!concurrentRecovery||!data.presentationPort))throw Error('Backpressure recovery requires concurrent work recovery and presentation');passive=data.clientOptions.presentation==='none'&&!recoveryEnabled&&!presentationTimeline;
   if(data.runtimeOptions?.coalescePublications===true)outbox=createHostPublicationQueue({session,quietSeconds:passive?1:0,diagnostics:measureBacklog,foldViews:data.runtimeOptions?.foldViews===true,prepareState:snapshotPreparation?.prepareState??null,send:message=>{if(data.runtimeOptions?.mainThreadHudOnly===true&&message.kind==='publication'&&message.publication.unchanged!==true&&message.publication.hudProjection===undefined)throw Error('HUD-only publication missing projection');const preserve=message.kind==='publication'&&fullSnapshotSequences.delete(message.publication.sequence);const envelope=message.kind==='publication'&&message.publication.authorityRecovery?.running?{...message,publication:encodeRunningRecovery(message.publication)}:message;const hudMessage=mainHudEncoder?mainHudEncoder.encode(envelope,{omitSnapshot:data.runtimeOptions?.mainThreadHudOnly===true&&!preserve}):envelope;postMessage(mainEncoder?mainEncoder.encode(hudMessage):hudMessage);}});if(recoveryEnabled)recoveryJournal=createPresentationRecoveryJournal({strictBoundaries:presentationTimeline,compactTicks:!presentationTimeline&&!workRecovery&&recovery.compactTicks,incrementalSnapshots:visualIncremental&&workRecovery,prepareSnapshot:snapshotPreparation?.prepare??null,prepareState:snapshotPreparation?.prepareState??null,sharedRetainedBytes:()=>recoveryBaseBytes+(snapshotPreparation?.retainedBytes()??0)});if(data.presentationPort)visualStream=openHostedVisualStream(data.presentationPort,passive);const client=authorityClient=preparedAuthority??createSimulationAuthorityClient({...data.clientOptions,session,dispatchFence,runningAuthorityRecovery:data.clientOptions.nativeAuthorityCheckpoints===true,canDispatchFar:()=>runtime?.canDispatchFarQuery?.()??true,terrainPort:data.terrainPort??null,onTerrainPressure:()=>runtime?.resumeDispatch(),onTerminalFailure:reportHostFailure,superviseWorker:true,...(testHistoricalRecovery?{recoverHistoricalTerrainFailures:true,onTerrainFailure:error=>postMessage({kind:'terrainRecoveryRequired',session,message:String(error?.message??error)})}:{}),...(recoveryJournal?{onTerrainJournal:recordTerrainJournal}:{})});if(preparedAuthority){if(data.terrainPort)await client.reattachTerrain(data.terrainPort,{bootstrap:true});preparedAuthority=null;preparedRecovery=null;preparedHistoricalRecovery=false;}let lastElapsed=0;
   // Owned by the host, never by Game. A fresh viewer can join after
   // the gameplay event ring rotated, even if the previous port was lost.
   const liveEffects=passive?createConfirmedVfxEventWindow():null;
   if(liveEffects&&typeof data.clientOptions.snapshot==='string'){
    const initial=JSON.parse(data.clientOptions.snapshot);
    liveEffects.retain(initial.elapsed,initial.events);
   }
   const world={createConfirmedReceiver(){const forward=(message,meta)=>{if(message.session!==session||message.sequence!==sequence+1)throw Error('Host publication out of order');sequence=message.sequence;lastElapsed=message.elapsed;if(message.farVisualRevision!==undefined){if(!Number.isSafeInteger(message.farVisualRevision)||message.farVisualRevision<1||farVisualRevision!==null&&message.farVisualRevision<farVisualRevision)throw Error('Invalid far visual revision');farVisualRevision=message.farVisualRevision;}else farVisualRevision=null;const windowPublication=meta?.authorityRecovery?copyPublication(message,{add:{authorityRecovery:meta.authorityRecovery}}):message;if(data.runtimeOptions?.mainThreadHudOnly===true&&meta?.kind==='snapshot')fullSnapshotSequences.add(sequence);if(measureBacklog)peakBacklog=Math.max(peakBacklog,sequence-acknowledged);if(outbox){const original=visualStream&&message.terrainCheckpoint?copyPublication(windowPublication,{omit:['terrainCheckpoint']}):windowPublication,mainMessage=data.runtimeOptions?.mainThreadProjection===true?projectMainThreadPublication(original,{hud:true}):original;if(outbox.publication(mainMessage,meta?.kind==='advance',{backgroundView:meta?.backgroundView===true,...(measureBacklog?{sourceKind:meta?.kind??'unknown'}:{})})&&!meta?.backgroundView)foldedViews.set(sequence,message);}else{const original=visualStream&&message.terrainCheckpoint?copyPublication(windowPublication,{omit:['terrainCheckpoint']}):windowPublication;const windowState=data.runtimeOptions?.mainThreadProjection===true?projectMainThreadPublication(original,{hud:true}):original;postMessage({kind:'publication',session,publication:encodeRunningRecovery(windowState)});}
    liveEffects?.retain(message.elapsed,message.events);
    if(meta?.kind==='liveScene'){
     // Sidecar only. Replaying these as publication events would also
     // retrigger sound and gameplay feedback for a past hit.
     meta.viewer.effects=liveEffects.sync(message.elapsed);
     visualStream?.close();
     visualStream=openHostedVisualStream(meta.viewer.presentationPort,true);
    }
    const receipt=meta?.presentationInput===undefined?undefined:inputRouter.receipt(meta.presentationInput,visualStream);visualStream?.publish(copyPublication(message,{omit:['tutorialUpdate'],...(receipt===undefined?{}:{add:{presentationInput:receipt}})}),meta?.kind==='advance',{backgroundView:meta?.backgroundView===true,...(measureBacklog?{sourceKind:meta?.kind??'unknown'}:{})});recoveryReplay?.wake();considerNativeRecoveryCheckpoint();return {accepted:true,sequence};};return {accept:forward,acceptUnchanged:forward,status:()=>({sequence,lastElapsed})};}};
   // Attach renewal to an already ordered command. Never inject or prioritize
   // a snapshot: even sampling Rapier an extra time can affect rig state.
   const dispatchClient=recoveryJournal?{...client,submit(command){return client.submit(withPresentationRecoveryCheckpoint(command,recoveryJournal.status(),{frozen:recoveryFrozen&&!recoveryVisibilityFlushing,detached:visualStream?.status().detached===true}));}}:client;
   runtime=createWorkerGameRuntime({...historicalPublicationRuntimeOptions(data.runtimeOptions??{},testHistoricalRecovery),captureClockSegments:presentationTimeline,client:dispatchClient,world,session,acceptNativeRecoveryCut,onAuthorityPublication:dispatchFence?confirmAuthorityPublication:null,canDispatchChunks:()=>!nativeStructureBlocksChunks,canDispatch:command=>!nativeRecoveryHold?.awaitingTerminal&&!recoveryFault&&!recoverySwitching&&(!recoveryFrozen||concurrentRecovery||recoveryVisibilityFlushing)&&!visualStream?.blocked()&&!client.terrainBlocked?.()&&!(command.visualTerrain===true&&(recoveryFrozen&&!recoveryVisibilityFlushing||recoveryJournal?.status().candidate!==null&&recoveryJournal?.status().candidate!==undefined)),onError:reportHostFailure});
   const initial=await runtime.start();if(hostFailed)return;initializing=false;if(outbox)outbox.message({kind:'started',sequence:initial.sequence,status:runtime.status()});else postMessage({kind:'started',session,sequence:initial.sequence,status:runtime.status()});monitor=setInterval(()=>postMessage({kind:'status',session,status:{...runtime.status(),...(import.meta.env?.DEV&&authorityClient?.farQueryStatus?{farQuery:{...authorityClient.farQueryStatus(),blockers:runtime.farQueryBlockers()}}:{}),...(outbox?{outbox:outbox.status()}:{}),...(measureBacklog&&visualStream?{visualPublication:visualStream.status()}:{}),...(measureBacklog?{publicationBacklog:sequence-acknowledged,peakPublicationBacklog:peakBacklog}:{}),...(recoveryEnabled?{recoveryBaseSequence:recoveryBase?.sequence??null,recoveryBaseBytes,recoveryJournal:recoveryJournal?.status()??null,recoveryFault}:{})}}),250);return;
  }
  if(data?.session!==session||!runtime)throw Error('Invalid runtime host session');
  if(data.kind==='dispose'){nativeRecoveryHold?.waiting?.reject(Error('Native recovery disposed'));nativeRecoveryHold=null;if(monitor!==null)clearInterval(monitor);if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryWatchdog?.dispose();recoveryWatchdog=null;recoveryReplay?.dispose();visualStream?.fail(Error('Simulation authority disposed'));recoveryJournal?.dispose();snapshotPreparation?.clear();snapshotPreparation=null;recoveryBase=null;recoveryBaseBytes=0;runtime.dispose();inputRouter.clear();runtime=null;close();return;}
   if(data.kind==='openLiveScene'){
    const channels=[];
    try{
     if(!passive||initializing)throw Error('Live scene unavailable');
     const channel=()=>{const pair=new MessageChannel();channels.push(pair);return pair.port1;};
     const liveScene={authority:{terrainPort:channel(),motionPort:channel()},presentationPort:channel()};
     const result=await runtime.submit({kind:'snapshot'},{liveScene});
     // The first complete publication is already queued. Start the new
     // receiver immediately before it, including when the game is paused.
     const [terrain,sceneMotionPort,presentation]=channels.map(c=>c.port2);
     postMessage({kind:'liveScene',session,id:data.id,initialSequence:result.sequence-1,
      snapshot:result.snapshot,liveEffects:liveScene.effects,terrain,presentation,sceneMotionPort},[terrain,presentation,sceneMotionPort]);
    }catch(error){
     for(const c of channels){c.port1.close();c.port2.close();}
     postMessage({kind:'liveSceneError',session,id:data.id,message:String(error.message??error)});
    }
    return;
   }
   if(data.kind==='observeSceneMotion'){
    try{authorityClient.observeSceneMotion(data.port,{workers:data.workers===true});}
    catch(error){
     try{data.port?.postMessage({kind:'motionError',message:String(error.message??error)});}catch{}
     data.port?.close?.();
    }
    return;
   }
   if(data.kind==='activateClock'){if(!Number.isSafeInteger(data.id))throw TypeError('Invalid clock activation');runtime.activateClock();postMessage({kind:'clockActivated',session,id:data.id});return;}
   if(data.kind==='quiesceNativeIntentProduction'||data.kind==='resumeNativeIntentProduction'){
    try{if(nativeRecoveryHold)throw Error('Native production is held by visual recovery');if(!Number.isSafeInteger(data.id)||data.id<1)throw Error('Invalid native production request identity');const quiesce=data.kind==='quiesceNativeIntentProduction';if(data.withPublicationFloor!==undefined&&(!quiesce||data.withPublicationFloor!==true))throw Error('Invalid native publication floor request');const result=quiesce?await authorityClient.quiesceNativeIntentProduction(data.id,{withPublicationFloor:data.withPublicationFloor===true}):await authorityClient.resumeNativeIntentProduction(data.holdId,data.id);postMessage({kind:quiesce?'nativeIntentProductionQuiesced':'nativeIntentProductionResumed',session,id:data.id,...result});}
    catch(error){if(!reportFailedNativeAuthority(error))postMessage({kind:'nativeIntentProductionControlError',session,id:data.id,message:String(error?.message??error)});}return;
   }
   if(data.kind==='attachNativeResourcePreparation'){
    if(!Number.isSafeInteger(data.id)||data.id<1||!data.port)throw TypeError('Invalid native resource attachment');
    try{
    const hold=nativeRecoveryHold,attempt=recoveryAttempt;
    if(data.recoveryHold!==undefined){
      if(!hold?.terminal||data.recoveryHold!==hold.holdId||hold.attachment!==attempt||hold.resources||
         !recoveryFrozen||recoverySwitching||recoveryReplay||recoveryFault)throw Error('Invalid replacement resource owner');
    }else if(hold||recoveryFrozen)throw Error('Native resource attachment unavailable during recovery');
    const result=await authorityClient.attachNativeResourcePreparation(data.port,{recoveryHold:data.recoveryHold});
    if(hold){
      if(hold!==nativeRecoveryHold||attempt!==recoveryAttempt||recoveryFault||!recoveryFrozen)
        throw Error('Replacement changed during resource attachment');
      hold.resources=true;
    }nativeResourceAttached=true;postMessage({kind:'nativeResourcePreparationAttached',session,id:data.id,...result});}
    catch(error){data.port.close?.();postMessage({kind:'nativeResourcePreparationAttachError',session,id:data.id,message:String(error?.message??error)});}
    return;
   }
   if(data.kind==='attachNativeIntentControl'){
    if(!Number.isSafeInteger(data.id)||data.id<1||!data.port)throw TypeError('Invalid native intent control attachment');
    try{if(nativeRecoveryHold)throw Error('Native control attachment unavailable during recovery');const result=await authorityClient.attachNativeIntentControl(data.port);
      postMessage({kind:'nativeIntentControlAttached',session,id:data.id,...result});}
    catch(error){data.port.close?.();postMessage({kind:'nativeIntentControlAttachError',session,id:data.id,message:String(error?.message??error)});}
    return;
   }
  if(data.kind==='publicationAck'){if(outbox){outbox.ack(data.sequence);acknowledged=data.sequence;return;}if(!measureBacklog||!Number.isSafeInteger(data.sequence)||data.sequence<=acknowledged||data.sequence>sequence)throw Error('Invalid publication acknowledgement');acknowledged=data.sequence;return;}
  if(recoveryEnabled&&data.kind==='markVisualLost'){try{if(nativeRecoveryHold)throw Object.assign(Error('Native recovery already in progress'),{code:'native-recovery-busy'});if(!workRecovery||!recoveryJournal||!recoveryBase||recoveryFrozen||recoverySwitching||recoveryFault||!Number.isSafeInteger(data.id))throw Error('Visual loss recovery unavailable');await prepareNativeRecoveryCheckpoint(data);if(!runtime)return;recoveryResumed=false;recoveryReadyForActivation=false;recoverySwitching=true;suspendRecoveryClock();const deadline=performance.now()+10000;while(runtime.status().busy&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));if(runtime.status().busy)throw Error('Visual loss boundary unavailable');const status=recoveryJournal.status();if(status.base!==recoveryBase.sequence||status.through!==sequence||status.pendingTerrain||status.encoderFault||status.entries>status.capacity||status.bytes>status.maxBytes||status.closed)throw Error('Visual loss journal incomplete');if(!nativeRecoveryHold?.interruptionSequence)visualStream.detachForRecovery();assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);if(presentationTimeline){recoveryFrozen=true;recoveryLossFrozen=true;}recoverySwitching=false;resumeHostedDispatch();postMessage({kind:'visualRecoveryLost',session,id:data.id,sequence});}catch(error){if(!runtime)return;if(error?.code!=='native-recovery-busy'){try{if(nativeRecoveryHold?.id===data.id)await releaseNativeRecoveryHold();}catch(releaseError){error=releaseError;}if(!recoveryFault){recoveryFrozen=false;recoverySwitching=false;resumeRecoveryClock();resumeHostedDispatch();}}postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;}
  if(recoveryEnabled&&data.kind==='prepareVisualRecovery'){const retry=!!(recoveryFault&&recoveryFrozen&&recoveryAttachStarted&&!recoveryReplay);try{
   if(retry){if(!Number.isSafeInteger(data.id)||runtime.status().busy||recoveryRetryPreparing)throw Error('Visual recovery retry unavailable');recoveryRetryPreparing=true;try{if(pendingTerrainSwitch){let waitTimer;try{await Promise.race([pendingTerrainSwitch.catch(()=>{}),new Promise((_,reject)=>{waitTimer=setTimeout(()=>reject(Error('Previous terrain switch is still pending')),10000);})]);}finally{if(waitTimer!==undefined)clearTimeout(waitTimer);}}if(!runtime||!recoveryFault||!recoveryFrozen||recoveryReplay||runtime.status().busy)throw Error('Visual recovery retry unavailable');preparePresentationRecoveryRetry(recoveryJournal,visualStream,recoveryBase,sequence);postMessage({kind:'visualRecoveryPrepared',session,id:data.id,checkpoint:recoveryBase,...(nativeRecoveryHold?.terminal?{terminalHoldId:nativeRecoveryHold.holdId}:{})});recoveryFault=null;recoveryAttachStarted=false;recoverySwitching=false;}finally{recoveryRetryPreparing=false;}return;}
   if(nativeRecoveryHold?.preparing)throw Object.assign(Error('Native recovery already in progress'),{code:'native-recovery-busy'});if(!recoveryJournal||!recoveryBase||recoveryFrozen&&!recoveryLossFrozen||!Number.isSafeInteger(data.id))throw Error('Visual recovery unavailable');if(!recoveryLossFrozen)await prepareNativeRecoveryCheckpoint(data);if(!runtime)return;recoveryFrozen=true;recoveryResumed=false;recoveryReadyForActivation=false;recoveryLossFrozen=false;suspendRecoveryClock();
   const deadline=performance.now()+10000;while(runtime.status().busy&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
   if(runtime.status().busy)throw Error('Visual recovery boundary unavailable');
   assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);
   postMessage({kind:'visualRecoveryPrepared',session,id:data.id,checkpoint:recoveryBase,...(nativeRecoveryHold?.terminal?{terminalHoldId:nativeRecoveryHold.holdId}:{})});}catch(error){if(!runtime)return;if(!retry&&error?.code!=='recovery-incomplete'&&error?.code!=='native-recovery-busy'){try{if(nativeRecoveryHold&&!recoveryAttachStarted)await releaseNativeRecoveryHold();}catch(releaseError){error=releaseError;}if(!recoveryFault){recoveryFrozen=false;resumeRecoveryClock();resumeHostedDispatch();}}postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;
  }
  if(recoveryEnabled&&data.kind==='attachVisualRecovery'){let attempt=null,recoveredWorkerRoute=null;try{
   if(!recoveryFrozen||recoveryReplay||!data.presentationPort||!data.terrainPort||!data.recoveryPort||!Number.isSafeInteger(data.id))throw Error('Invalid visual recovery attachment');
   const retained=data.retainedCheckpoint??null;if(retained!==null&&(!presentationTimeline||!workRecovery||data.intentControlPort||!retained||typeof retained!=='object'||Array.isArray(retained)||Object.keys(retained).some(key=>!['sequence','presentationCheckpoint','workCheckpoint'].includes(key))))throw Error('Invalid retained visual recovery attachment');
   recoveryAttachStarted=true;attempt=++recoveryAttempt;
   recoverySwitching=true;
   const failRecovery=error=>{if(attempt!==recoveryAttempt||recoveryFault)return;recoveryAttempt++;recoverySwitching=false;recoveryFault=String(error?.message??error);runtime.rejectQueuedCommands(Error(recoveryFault));if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryTimer=null;recoveryWatchdog?.dispose();recoveryWatchdog=null;recoveryReplay?.dispose();recoveryReplay=null;postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:recoveryFault,retryable:true});};
   recoveryTimer=setTimeout(()=>failRecovery(Error('Visual recovery timed out; explicit recovery is required')),10000);
   const deadline=performance.now()+10000;while(runtime.status().busy&&!recoveryFault&&attempt===recoveryAttempt&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));if(recoveryFault||attempt!==recoveryAttempt)return;if(runtime.status().busy)throw Error('Visual recovery terrain switch unavailable');
   const prepareReplay=retainedCheckpoint=>createPresentationRecoveryReplay({port:data.recoveryPort,session,checkpoint:recoveryBase,journal:recoveryJournal,deferStart:true,...(retainedCheckpoint?{retainedCheckpoint}:{}),...(presentationTimeline?{atomicBoundaries:true}:{}),onProgress:()=>recoveryWatchdog?.progress(),onCaughtUp:result=>{
    if(assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence)!==result.sequence)throw Error('Recovery replay did not reach authority boundary');
    if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryTimer=null;recoveryWatchdog?.dispose();recoveryWatchdog=null;
    recoveryReplay.dispose();recoveryReplay=null;visualStream?.close();visualStream=openHostedVisualStream(data.presentationPort);
    postMessage({kind:'visualRecoveryAttached',session,id:data.id,sequence:result.sequence,...(recoveredWorkerRoute?{recoveredWorkerRoute}:{})});
   },onError:failRecovery});
   const terrainSwitch=presentationTimeline?(async()=>{const boundary=sequence,handoff=await authorityClient.inspectTerrainRecoveryHandoff(boundary);if(!recoveryFrozen||!recoverySwitching||runtime.status().busy||sequence!==boundary)throw Error('Historical terrain authority boundary changed');validateHistoricalTerrainRecovery({journal:recoveryJournal,checkpoint:recoveryBase,handoff});recoveryReplay=prepareReplay(retained===null?null:{...retained,handoff});if(!recoveryFrozen||!recoverySwitching||runtime.status().busy||sequence!==boundary)throw Error('Historical terrain authority boundary changed');await authorityClient.reattachTerrain(data.terrainPort,{historicalHandoff:handoff});})():(recoveryReplay=prepareReplay(null),authorityClient.reattachTerrain(data.terrainPort));pendingTerrainSwitch=terrainSwitch;try{await terrainSwitch;}finally{if(pendingTerrainSwitch===terrainSwitch)pendingTerrainSwitch=null;}
    if(recoveryFault||attempt!==recoveryAttempt)return;

    if(nativeRecoveryHold?.terminal){
      const hold=nativeRecoveryHold;
      if(retained!==null||!data.intentControlPort)throw Error('Worker route recovery requires a fresh Draw');
      const result=await authorityClient.attachNativeIntentControl(data.intentControlPort,{recoveryHold:hold.holdId});
      if(recoveryFault||attempt!==recoveryAttempt)return;
      recoveredWorkerRoute=result?.recoveredWorkerRoute;
      if(nativeRecoveryHold!==hold||recoveredWorkerRoute?.holdId!==hold.holdId||
         recoveredWorkerRoute.publicationSequence!==sequence)throw Error('Replacement source differs from frozen publication');
      hold.attachment=attempt;hold.resources=false;
    }else if(data.intentControlPort)await authorityClient.attachNativeIntentControl(data.intentControlPort);
    if(recoveryFault||attempt!==recoveryAttempt)return;
   if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryTimer=null;recoveryWatchdog=createRecoveryProgressWatchdog({...recoveryTimeouts,onTimeout:reason=>failRecovery(Error('Visual recovery '+reason+' timeout; explicit recovery is required'))});
   recoveryReplay.start();recoverySwitching=false;resumeHostedDispatch();}catch(error){if(attempt!==null&&attempt!==recoveryAttempt)return;if(recoveryAttachStarted){recoveryAttempt++;recoverySwitching=false;recoveryFault=String(error?.message??error);runtime.rejectQueuedCommands(Error(recoveryFault));if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryTimer=null;recoveryWatchdog?.dispose();recoveryWatchdog=null;recoveryReplay?.dispose();recoveryReplay=null;}postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error),...(attempt!==null&&recoveryFault?{retryable:true}:{})});}return;
  }
  if(recoveryEnabled&&data.kind==='rejectVisualRecovery'){try{if(!Number.isSafeInteger(data.id)||!recoveryFrozen||!recoveryAttachStarted||recoveryReplay||recoverySwitching||recoveryFault)throw Error('Attached visual recovery cannot be rejected');preparePresentationRecoveryRetry(recoveryJournal,visualStream,recoveryBase,sequence);recoveryAttempt++;recoveryReadyForActivation=false;recoveryFault='Attached visual recovery rejected before visible frame';postMessage({kind:'visualRecoveryRejected',session,id:data.id,sequence});}catch(error){postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;}
  if(data.kind==='cancelNativeRecoveryPreparation'){
   const record=nativeRecoveryHold;if(!record||record.id!==data.id)return;
   record.cancel.abort();
   if(record.preparing){record.waiting?.reject(new DOMException('Native recovery request expired','AbortError'));await record.promise.catch(()=>{});}
   else if(!recoveryAttachStarted&&!visualStream?.status().detached&&!recoveryFault){try{await releaseNativeRecoveryHold(record);recoveryFrozen=false;resumeRecoveryClock();resumeHostedDispatch();}catch{}}
   return;
  }
  if(recoveryEnabled&&data.kind==='cancelVisualRecovery'){try{if(nativeRecoveryHold&&visualStream?.status().detached)throw Error('Detached native recovery must finish before releasing its producer');if(nativeRecoveryHold?.preparing&&!recoveryAttachStarted){if(!Number.isSafeInteger(data.id))throw Error('Invalid native recovery cancellation');const record=nativeRecoveryHold;record.cancel.abort();record.waiting?.reject(new DOMException('Native recovery cancelled','AbortError'));await record.promise.catch(()=>{});if(recoveryFault)throw Error(recoveryFault);if(!runtime)return;postMessage({kind:'visualRecoveryCancelled',session,id:data.id});return;}if(!Number.isSafeInteger(data.id)||!recoveryFrozen||recoveryAttachStarted||recoveryReplay||recoveryFault)throw Error('Visual recovery cannot be safely cancelled');await releaseNativeRecoveryHold();resumeRecoveryClock();recoveryFrozen=false;resumeHostedDispatch();postMessage({kind:'visualRecoveryCancelled',session,id:data.id});}catch(error){postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;}
  if(recoveryEnabled&&data.kind==='stageRecoveryVisibility'){try{if(!Number.isSafeInteger(data.id)||typeof data.hidden!=='boolean')throw TypeError('Invalid recovery visibility');recoveryVisibility=data.hidden;const version=++recoveryVisibilityVersion;if(recoveryResumed&&!recoveryFrozen){await runtime.submit({kind:data.hidden?'pause':'resume',reason:'hidden'});}postMessage({kind:'visualRecoveryVisibilityStaged',session,id:data.id,version,sequence});}catch(error){postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;}
  if(recoveryEnabled&&data.kind==='activateVisualRecovery'){try{if(!Number.isSafeInteger(data.id)||!recoveryFrozen||!recoveryReadyForActivation||recoveryReplay||recoveryFault||recoveryActivating||recoveryVisibility===null)throw Error('Visual recovery activation unavailable');recoveryActivating=true;try{
    if(nativeRecoveryHold?.terminal){
      // The replacement submitted this moving body at the frozen clock. The
      // visibility barrier drains older FIFO steps, so fence before opening it.
      assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);
      // Keep the Hosted recovery owner until the barrier and visibility settle.
      // Its acknowledged release promise is shared with the completion below.
      await releaseNativeRecoveryHold(nativeRecoveryHold,true);
    }
    recoveryVisibilityFlushing=true;await awaitRecoveryProgress({...recoveryTimeouts,readProgress:()=>{const channel=visualStream?.status(),journal=recoveryJournal?.status();return [sequence,channel?.acknowledged,channel?.lastReceived,journal?.base,journal?.candidate].join(':');},run:async signal=>{await runtime.queueBarrier({signal});while(!signal.aborted){const version=recoveryVisibilityVersion,hidden=recoveryVisibility;if(runtime.hasPauseReason('hidden')!==hidden)await runtime.submit({kind:hidden?'pause':'resume',reason:'hidden'});while(!signal.aborted&&recoveryJournal.status().candidate!==null)await new Promise(resolve=>setTimeout(resolve,10));if(signal.aborted||version===recoveryVisibilityVersion)return;}}});if(!recoveryFrozen||recoveryFault)throw Error('Visual recovery activation invalidated');assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);await releaseNativeRecoveryHold();resumeRecoveryClock();recoveryFrozen=false;recoveryAttachStarted=false;recoveryResumed=true;recoveryReadyForActivation=false;postMessage({kind:'visualRecoveryActivated',session,id:data.id,sequence});}finally{recoveryVisibilityFlushing=false;recoveryActivating=false;resumeHostedDispatch();}}catch(error){postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;}
  if(recoveryEnabled&&data.kind==='finishVisualRecoveryConfirmed'){try{if(nativeRecoveryHold?.terminal&&!nativeRecoveryHold.resources)throw Error('Visual recovery not caught up');if(!Number.isSafeInteger(data.id)||!recoveryFrozen||recoveryReplay||recoveryFault)throw Error('Visual recovery not caught up');assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);if(recoveryJournal.status().saturated&&!recoveryJournal.retryAfterRecovery())throw Error('Cannot renew recovery checkpoint');recoveryReadyForActivation=true;postMessage({kind:'visualRecoveryFinished',session,id:data.id,sequence});}catch(error){postMessage({kind:'visualRecoveryFailed',session,id:data.id,message:String(error?.message??error)});}return;}
  if(recoveryEnabled&&data.kind==='finishVisualRecovery'){if(nativeRecoveryHold?.terminal)throw Error('Worker route recovery requires confirmed replacement');if(!recoveryFrozen||recoveryReplay||recoveryFault)throw Error('Visual recovery not caught up');assertPresentationRecoveryBoundary(recoveryJournal,visualStream,recoveryBase,sequence);if(recoveryJournal.status().saturated&&!recoveryJournal.retryAfterRecovery())throw Error('Cannot renew recovery checkpoint');await releaseNativeRecoveryHold();resumeRecoveryClock();recoveryFrozen=false;recoveryAttachStarted=false;resumeHostedDispatch();return;}
  if(data.kind==='speed'){runtime.setNightFastForward(data.value);return;}
  if(data.kind==='view'){if(!outbox||data.command?.kind!=='setNavigationView')throw Error('Invalid background view');try{if(recoveryFault)throw Error(recoveryFault);await runtime.submit(data.command,{backgroundView:true});}catch(error){postMessage({kind:'viewFailure',session,message:String(error?.message??error)});}return;}
  if(data.kind==='command'){
   if(!Number.isSafeInteger(data.id)||data.id<1)throw TypeError('Invalid host command id');
   let receiptSent=false;try{if(recoveryFault)throw Error(recoveryFault);let structurePrepared=false,holdsChunks=false,result;
    try{
     // Preparation is not a command admission. The ordinary FIFO and Game
     // clock continue; purchase/placement are revalidated at the later command.
     const kind=data.command?.kind;
     if(nativeResourceAttached&&(['buildWallChain','placeStructure','bless','removeWall'].includes(kind)||
        kind==='castShield'&&authorityClient.preparesNativeShield===true)){
      if(nativeRecoveryHold||recoveryFrozen)throw Error('Native structure preparation unavailable during recovery');
      if(nativeStructureRelease)await nativeStructureRelease;
      if(nativeStructureBlocksChunks)throw Error('Native structure preparation unavailable');
      // Let prior residency commands finish. Allow Game to run during READY,
      // while new streaming requests wait for this world proposal to retire.
      await runtime.queueBarrier();
      if(nativeStructureBlocksChunks||nativeRecoveryHold||recoveryFrozen||recoveryFault)
       throw Error('Native structure preparation unavailable');
      nativeStructureBlocksChunks=holdsChunks=true;
      const preparation={command:data.command,recoverable:kind==='removeWall',interrupted:false};nativeStructureCommand=preparation;
      const preparing=authorityClient.prepareNativeStructureCommand(data.command);
      runtime.resumeDispatch();
      const ready=await preparing;structurePrepared=ready.shieldPreparationSkipped!==true;
      if(ready.recoverableGatePreparation)preparation.recoverable=true;
     }
     if(recoveryFault||structurePrepared&&(recoveryFrozen||nativeStructureCommand?.command===data.command&&nativeStructureCommand.recoverable&&nativeStructureCommand.interrupted))
       throw Error(recoveryFault||'Native structure preparation interrupted by recovery');
      result=await runtime.submit(data.command,{nativeTerrainOwner:structurePrepared,...(structurePrepared?{}:{hostCommandId:data.id})});
    const receipt=foldedViews.get(result.sequence);if(receipt)foldedViews.delete(result.sequence);
     const checkpointPause=kind==='pause'&&data.command.reason==='menu'&&data.command.nativeAuthorityCheckpoint===true&&
      result.saveAvailable===true&&result.nativeAuthorityCheckpoint!=null;
    const reply={kind:'commandResult',id:data.id,sequence:result.sequence,
      ...(receipt?{receipt}:{}),...(result.liveSnapshot===undefined&&!checkpointPause?{}:{checkpointSnapshot:result.snapshot})};
     if(outbox)outbox.message(reply);else postMessage({...reply,session});
     receiptSent=true;
    }finally{
     try{if(structurePrepared){const releasing=authorityClient.finishNativeStructureCommand(data.command);nativeStructureRelease=releasing;try{await releasing;}finally{if(nativeStructureRelease===releasing)nativeStructureRelease=null;}}}
     finally{if(holdsChunks){if(nativeStructureCommand?.command===data.command)nativeStructureCommand=null;nativeStructureBlocksChunks=false;runtime.resumeDispatch();}}
    }
   }
   catch(error){if(hostFailed)return;if(receiptSent)throw error;const message={kind:'commandFailure',id:data.id,message:String(error?.message??error)};if(outbox)outbox.message(message);else postMessage({...message,session});}return;
  }
  throw Error('Unknown runtime host message');
 }catch(error){if(!hostFailed)publishHostFailure(error,data?.session??session);}
};
