import {copyPublication} from './confirmed-snapshot-handoff.js';
import {RECOVERY_REQUEST_MS} from './recovery-progress-watchdog.js';
import {validateTutorialUpdateStatus} from '../tutorial/update-status.js';
import {validateConfirmedSettlements} from './confirmed-settlements.js';
import {validateConfirmedHudSchema} from './confirmed-hud-projection.js';
import {createConfirmedHudReceiver} from './confirmed-hud-receiver.js';
import {resolvePresentationRecoveryOptions} from './presentation-recovery-options.js';
import {createMainSnapshotDecoder} from './main-thread-snapshot-transport.js';
import {historicalRecoveryHarnessEnabled} from './historical-recovery-harness.js';
import {watchWorkerLiveness} from './worker-liveness.js';
import {validateAuthorityRecoveryPublication} from './authority-recovery-publication.js';
import {createAuthorityDispatchFence} from './authority-dispatch-fence.js';
import {createRunningAuthorityRecoveryDecoder} from './running-authority-recovery-transport.js';
// Presentation receives confirmed publications asynchronously. It does not
// own the simulation clock, queue, or nested simulation Worker.
export function createWorkerHostedRuntime({world,confirmedReceiver=null,session,clientOptions,runtimeOptions={},maxPending=256,controlReserve=8,onError=()=>{},onViewError=onError,onConfirmedEvents=null,onConfirmedState=null,onVisualBackpressure=null,onTerrainRecoveryRequired=null,terrainPort=null,presentationPort=null,workerFactory=()=>new Worker(new URL('./worker-runtime-host.js',import.meta.url),{type:'module'})}){
 if(confirmedReceiver===null&&typeof world?.createConfirmedReceiver!=='function'||confirmedReceiver!==null&&(!confirmedReceiver||typeof confirmedReceiver.accept!=='function'||typeof confirmedReceiver.acceptUnchanged!=='function'||typeof confirmedReceiver.status!=='function')||typeof session!=='string'||!session||!clientOptions||typeof clientOptions!=='object'||!Number.isSafeInteger(maxPending)||maxPending<1||!Number.isSafeInteger(controlReserve)||controlReserve<1)throw TypeError('Invalid hosted runtime');
 if(runtimeOptions.backgroundViews===true&&(!runtimeOptions.coalescePublications||!clientOptions.compactViewAcks))throw TypeError('Background views require compact coalescing');
 if(runtimeOptions.hudEntityDeltas!==undefined&&typeof runtimeOptions.hudEntityDeltas!=='boolean'||runtimeOptions.hudEntityDeltas===true&&(runtimeOptions.mainThreadProjection!==true||runtimeOptions.coalescePublications!==true))throw TypeError('HUD entity deltas require coalesced main-thread projection');
 if(runtimeOptions.mainThreadHudOnly!==undefined&&typeof runtimeOptions.mainThreadHudOnly!=='boolean'||runtimeOptions.mainThreadHudOnly===true&&(runtimeOptions.hudEntityDeltas!==true||typeof clientOptions.snapshot!=='string'))throw TypeError('HUD-only mode requires compact HUD and bootstrap snapshot');
 if(onTerrainRecoveryRequired!==null&&typeof onTerrainRecoveryRequired!=='function')throw TypeError('Invalid terrain recovery handler');
 if(onConfirmedEvents!==null&&typeof onConfirmedEvents!=='function'||onConfirmedState!==null&&typeof onConfirmedState!=='function')throw TypeError('Invalid confirmed event handler');
 if(onVisualBackpressure!==null&&typeof onVisualBackpressure!=='function'||runtimeOptions.qaVisualBackpressureRecovery===true&&(runtimeOptions.qaVisualRecovery!==true||runtimeOptions.qaVisualRecoveryConcurrent!==true||runtimeOptions.qaVisualWorkRecovery!==true||onVisualBackpressure===null))throw TypeError('Invalid visual backpressure recovery');
 const recovery=resolvePresentationRecoveryOptions(runtimeOptions);
 const timeline=runtimeOptions.presentationTimeline,historicalRecovery=runtimeOptions.historicalRecovery===true||runtimeOptions.testHistoricalRecovery===true;if(runtimeOptions.historicalRecovery!==undefined&&runtimeOptions.historicalRecovery!==true||runtimeOptions.historicalRecovery===true&&runtimeOptions.testHistoricalRecovery===true)throw TypeError('Invalid historical recovery option');if(timeline!==undefined&&typeof timeline!=='boolean'||(historicalRecovery&&(!runtimeOptions.historicalRecovery&&!historicalRecoveryHarnessEnabled||timeline!==true||!recovery.enabled||!recovery.work||recovery.concurrent||recovery.backpressure||recovery.compactTicks)||runtimeOptions.testHistoricalRecovery!==undefined&&!historicalRecovery)||(timeline===true)!==(clientOptions.terrainHistory!=null)||timeline===true&&recovery.enabled&&!historicalRecovery)throw TypeError('Incomplete historical presentation configuration');
 if(timeline===true){const history=clientOptions.terrainHistory,keys=['maxPending','maxRetainedBytes','maxBatchBytes','maxBatchRevisions'];if(!history||typeof history!=='object'||Array.isArray(history)||Object.keys(history).length!==keys.length||keys.some(key=>!Number.isSafeInteger(history[key])||history[key]<1))throw TypeError('Invalid terrain history negotiation');}
 if(recovery.backpressure&&onVisualBackpressure===null)throw TypeError('Invalid visual backpressure recovery');
 if(terrainPort&&terrainPort===presentationPort)throw TypeError('Terrain and state need distinct ports');
 const hudOnly=runtimeOptions.mainThreadHudOnly===true,initialHudState=hudOnly?((({sequence,elapsed,slotId})=>({sequence,elapsed,slotId}))(JSON.parse(clientOptions.snapshot))):null;let decodedHud=null,priorHudElapsed=null;const hudReceiver=runtimeOptions.hudEntityDeltas===true?createConfirmedHudReceiver({session,...(hudOnly?{initialState:initialHudState}:{}),onPublication:view=>{decodedHud=view;}}):null;
 const recoveryReplies={markVisualLost:'visualRecoveryLost',prepareVisualRecovery:'visualRecoveryPrepared',attachVisualRecovery:'visualRecoveryAttached',cancelVisualRecovery:'visualRecoveryCancelled',rejectVisualRecovery:'visualRecoveryRejected',finishVisualRecoveryConfirmed:'visualRecoveryFinished',stageRecoveryVisibility:'visualRecoveryVisibilityStaged',activateVisualRecovery:'visualRecoveryActivated'};
 const worker=workerFactory(),receiver=confirmedReceiver??world.createConfirmedReceiver(session),pending=new Map(),expiredRecovery=new Map(),receptionSamples=[],mainDecoder=!hudOnly&&runtimeOptions.mainThreadProjection===true&&runtimeOptions.coalescePublications===true?createMainSnapshotDecoder():null;let phase='new',next=1,resolveStart,rejectStart,resolvePrepare,rejectPrepare,lastStatus={},lastPublication=null,lastAttackDiagnostic=null,lastGuideVersion=0,fault=null,visualDispatchFault=null,visualDispatchEpoch=0,liveness=null,authorityCheckpoint=null,authorityCheckpointThrough=null,authorityCheckpointTicket=null;
 const runningRecoveryDecoder=createRunningAuthorityRecoveryDecoder();
 let runningAuthorityCut=false,liveRequest=null;
 const dispatchFence=clientOptions.nativeAuthorityCheckpoints===true&&globalThis.crossOriginIsolated===true&&
   typeof SharedArrayBuffer==='function'?createAuthorityDispatchFence():null;
 function startLiveness(){
  if(phase==='closed'||phase==='failed')return;
  liveness??=watchWorkerLiveness({workerName:'Hosted runtime',sendProbe:id=>worker.postMessage({kind:'hostProbe',session,id}),onFailure:error=>fail(error,null,true)});
 }
 function currentStatus(){return hudOnly?hudReceiver.status():receiver.status();}
 function receptionStats(){if(!receptionSamples.length)return null;const values=[...receptionSamples].sort((a,b)=>a-b),at=q=>values[Math.min(values.length-1,Math.ceil(values.length*q)-1)];return {count:values.length,mean:values.reduce((a,b)=>a+b,0)/values.length,p95:at(.95),p99:at(.99),max:values.at(-1)};}
 function fail(error,authorityCut=null,lostHosted=false){if(phase==='closed'||phase==='failed')return;
   const discarded=authorityCut?.discardedCommands;
   // Commands without a discard receipt (including requests still in transit) remain ambiguous.
   const pendingResolved=discarded===undefined?!pending.size:runningAuthorityCut&&Array.isArray(discarded)&&
     discarded.length>0&&discarded.length===pending.size&&new Set(discarded).size===discarded.length&&
     discarded.every(id=>pending.get(id)?.ordinaryCommand===true);
   const exact=phase==='running'&&pendingResolved&&!visualDispatchFault&&authorityCheckpoint&&
    currentStatus().sequence===authorityCheckpointThrough;
  const supplied=authorityCut?.sequence===authorityCheckpointThrough&&authorityCut?.elapsed===authorityCheckpoint?.elapsed;
  if(!exact||!supplied&&!(lostHosted&&dispatchFence?.seal(authorityCheckpointTicket,{allowUnclaimedAdvance:runningAuthorityCut})))authorityCheckpoint=null;
  fault=error instanceof Error?error:Error(String(error));phase='failed';liveness?.dispose();rejectPrepare?.(fault);rejectStart?.(fault);liveRequest?.reject(fault);liveRequest=null;for(const p of pending.values())p.reject(fault);pending.clear();expiredRecovery.clear();mainDecoder?.dispose();hudReceiver?.dispose();runningRecoveryDecoder.dispose();lastPublication=null;worker.terminate();try{onError(fault);}catch{}}
 worker.onmessage=({data})=>{if(phase==='closed'||phase==='failed')return;try{
  if(data?.session!==session)throw Error('Runtime host session mismatch');
  if(data.kind==='hostProbeResult'){
   if(!liveness?.acknowledge(data.id))throw Error('Invalid Hosted worker probe response');
   return;
  }
  liveness?.observe();
  const receptionStarted=runtimeOptions.diagnostics===true&&data.kind==='publication'&&!data.publication?.unchanged?performance.now():null;
  if(mainDecoder&&data.kind==='publication')data=mainDecoder.decode(data);
  if(hudReceiver&&data.kind==='publication'){priorHudElapsed=hudReceiver.status().lastElapsed;decodedHud=null;hudReceiver.accept(data);}
  if(data.kind==='failure'){fail(Error(data.message),data.authorityCut);return;}
  if(data.kind==='authorityPrepared'&&phase==='preparing'){phase='prepared';resolvePrepare();return;}
  if(data.kind==='publication'){
   const raw=data.publication,recovery=raw?.authorityRecovery===undefined?null:
     validateAuthorityRecoveryPublication(runningRecoveryDecoder.decode(raw.authorityRecovery,raw.sequence),raw);
   const p=recovery?copyPublication(raw,{omit:['authorityRecovery']}):raw;
   if(p?.tutorialUpdate!==undefined)validateTutorialUpdateStatus(p.tutorialUpdate);if(p?.tutorialGuideRevision!==undefined&&(!Number.isSafeInteger(p.tutorialGuideRevision)||p.tutorialGuideRevision<1||p.tutorialGuideRevision<lastGuideVersion))throw Error('Invalid tutorial guide revision');let hud=hudReceiver?decodedHud:null;if(p?.hudProjection!==undefined){if(p.unchanged===true)throw Error('Invalid confirmed HUD publication');hud=validateConfirmedHudSchema(p.hudProjection,p.sequence);}const settlements=validateConfirmedSettlements(p?.settlements,{start:hudOnly?priorHudElapsed:receiver.status().lastElapsed,end:p?.elapsed});if(p?.unchanged===true&&settlements.length)throw Error('Settlement on unchanged publication');const firstSequence=data.firstSequence??p?.sequence;if(firstSequence!==p?.sequence&&(!runtimeOptions.coalescePublications||data.tick!==true&&!(runtimeOptions.backgroundViews&&data.backgroundView&&p?.unchanged)))throw Error('Invalid coalesced publication');const accepted=hudOnly?{accepted:true}:p?.unchanged?receiver.acceptUnchanged(p,{firstSequence}):receiver.accept(p,{firstSequence});if(!accepted.accepted)throw Error('Hosted publication rejected: '+accepted.reason);lastPublication=p;
   if(recovery?.checkpoint){
    authorityCheckpoint=copyPublication(recovery.checkpoint,{add:{sequence:p.sequence,elapsed:p.elapsed,saveAvailable:true}});
    authorityCheckpointThrough=p.sequence;
   }else if(authorityCheckpoint&&recovery?.base===authorityCheckpoint.sequence&&p.elapsed===authorityCheckpoint.elapsed){
    authorityCheckpointThrough=p.sequence;
   }else{authorityCheckpoint=null;authorityCheckpointThrough=null;}
   authorityCheckpointTicket=authorityCheckpoint?recovery?.ticket??null:null;
   runningAuthorityCut=authorityCheckpoint!==null&&recovery?.running===true;
   if(p.tutorialGuideRevision!==undefined)lastGuideVersion=p.tutorialGuideRevision;if(onConfirmedState)try{onConfirmedState(p.sequence,hud);}catch(error){try{onViewError(error instanceof Error?error:Error(String(error)));}catch{}}if(p.diagnostics?.kind==='castAttack')lastAttackDiagnostic=p.diagnostics;if(onConfirmedEvents&&(p.events?.length||settlements.length))try{onConfirmedEvents(p.events??[],settlements);}catch(error){try{onViewError(error instanceof Error?error:Error(String(error)));}catch{}}if(runtimeOptions.diagnostics===true||runtimeOptions.coalescePublications===true)worker.postMessage({kind:'publicationAck',session,sequence:p.sequence});if(receptionStarted!==null){receptionSamples.push(performance.now()-receptionStarted);if(receptionSamples.length>512)receptionSamples.shift();}return;}
  if(data.kind==='visualRecoveryPrepared'||data.kind==='visualRecoveryAttached'||data.kind==='visualRecoveryCancelled'||data.kind==='visualRecoveryRejected'||data.kind==='visualRecoveryFinished'||data.kind==='visualRecoveryVisibilityStaged'||data.kind==='visualRecoveryActivated'||data.kind==='visualRecoveryLost'||data.kind==='visualRecoveryFailed'){const item=pending.get(data.id);if(!item){const expected=expiredRecovery.get(data.id);if(expected){if(data.kind===expected||data.kind==='visualRecoveryFailed')expiredRecovery.delete(data.id);return;}throw Error('Unexpected visual recovery response');}if(item.kind!=='visualRecovery')throw Error('Unexpected visual recovery response');const expected=recoveryReplies[item.request];if(data.kind!==expected&&data.kind!=='visualRecoveryFailed'){pending.delete(data.id);if(expiredRecovery.size>=1024)throw Error('Too many unresolved visual recovery requests');expiredRecovery.set(data.id,expected);const error=Error('Visual recovery response does not match its request');error.code='visual-recovery-indeterminate';item.reject(error);return;}pending.delete(data.id);if(data.kind==='visualRecoveryFailed'){const error=Error(data.message);if(data.retryable===true)error.retryable=true;item.reject(error);}else item.resolve(data);return;}
   if(data.kind==='liveScene'||data.kind==='liveSceneError'){
    if(!liveRequest||liveRequest.id!==data.id)throw Error('Unexpected live scene reply');
    const item=liveRequest;liveRequest=null;
    if(data.kind==='liveSceneError'){item.reject(Error(data.message));return;}
    const {snapshot,initialSequence,sceneMotionPort,terrain,presentation}=data;
    item.resolve({snapshot,initialSequence,sceneMotionPort,liveEffects:data.liveEffects,livePorts:{terrain,presentation}});
    return;
   }
   if(data.kind==='clockActivated'){const item=pending.get(data.id);if(!item||item.kind!=='clockActivation')throw Error('Unexpected clock activation');pending.delete(data.id);item.resolve();return;}
   if(['nativeIntentProductionQuiesced','nativeIntentProductionResumed','nativeIntentProductionControlError'].includes(data.kind)){
    if(!Number.isSafeInteger(data.id)||data.id<1||data.id>=next)throw Error('Invalid native production response identity');
    const item=pending.get(data.id);if(!item)return;if(item.kind!=='nativeIntentProduction')throw Error('Unexpected native production response');pending.delete(data.id);
    if(data.kind==='nativeIntentProductionControlError'){item.reject(Error(data.message||'Native production control failed'));return;}
    if(data.version!==1||data.holdId!==item.holdId||data.kind!==(item.action==='quiesce'?'nativeIntentProductionQuiesced':'nativeIntentProductionResumed')){const error=Error('Invalid native production response');item.reject(error);throw error;}
    if(item.withPublicationFloor&&data.publicationFloor!==null&&(!Number.isSafeInteger(data.publicationFloor)||data.publicationFloor<0)){const error=Error('Invalid native publication floor response');item.reject(error);throw error;}
    item.resolve({version:1,holdId:item.holdId,...(item.withPublicationFloor?{publicationFloor:data.publicationFloor}:{})});return;
   }
   if(data.kind==='nativeResourcePreparationAttached'||data.kind==='nativeResourcePreparationAttachError'){
    const item=pending.get(data.id);if(!item||item.kind!=='nativeResourcePreparation')throw Error('Unexpected native resource attachment');pending.delete(data.id);if(data.kind==='nativeResourcePreparationAttachError')item.reject(Error(data.message));else if(data.version!==1){const error=Error('Invalid native resource attachment');item.reject(error);throw error;}else item.resolve({version:1,session});return;
   }
   if(data.kind==='nativeIntentControlAttached'||data.kind==='nativeIntentControlAttachError'){
    const item=pending.get(data.id);if(!item||item.kind!=='nativeIntentControl')throw Error('Unexpected native intent attachment');
    if(data.kind==='nativeIntentControlAttachError'){pending.delete(data.id);item.reject(Error(data.message));return;}
    if(typeof data.authorityEpoch!=='string'||!data.authorityEpoch||!Number.isSafeInteger(data.sequence)||data.sequence<0)
      throw Error('Invalid native intent attachment identity');
    pending.delete(data.id);item.resolve({authorityEpoch:data.authorityEpoch,sequence:data.sequence});return;
   }
  if(data.kind==='visualBackpressureDetached'){if(!recovery.backpressure||!Number.isSafeInteger(data.base)||data.base<1||!Number.isSafeInteger(data.through)||data.through<data.base||!Number.isSafeInteger(data.queued)||data.queued<1||data.queued>256)throw Error('Invalid visual backpressure notification');try{onVisualBackpressure({base:data.base,through:data.through,queued:data.queued});}catch(error){onViewError(error instanceof Error?error:Error(String(error)));}return;}
  if(data.kind==='terrainRecoveryRequired'){if(!historicalRecovery||typeof data.message!=='string'||!data.message||!onTerrainRecoveryRequired)throw Error('Unexpected terrain recovery notification');const error=Error(data.message);error.code='historical-terrain-detached';try{onTerrainRecoveryRequired(error);}catch(failure){onViewError(failure);}return;}
  if(data.kind==='visualBackpressureFailure'){if(!recovery.backpressure)throw Error('Unexpected visual backpressure failure');onViewError(Error(data.message));return;}
  if(data.kind==='viewFailure'){onViewError(Error(data.message));return;}
  if(data.kind==='status'){lastStatus=data.status;return;}
  if(data.kind==='started'&&phase==='starting'){if(!Number.isSafeInteger(data.sequence)||data.sequence<1||data.sequence!==currentStatus().sequence||data.sequence!==lastPublication?.sequence)throw Error('Hosted start before confirmed publication');phase='running';lastStatus=data.status;resolveStart(lastPublication);return;}
  if(data.kind==='commandResult'||data.kind==='commandFailure'){const item=pending.get(data.id);if(!item)throw Error('Unexpected hosted command result');if(data.kind==='commandResult'&&(!Number.isSafeInteger(data.sequence)||data.sequence<1||data.sequence!==currentStatus().sequence||data.sequence!==lastPublication?.sequence))throw Error('Hosted command before confirmed publication');if(data.receipt&&(runtimeOptions.foldViews!==true||item.kind!=='setNavigationView'||data.receipt.sequence!==data.sequence||data.receipt.session!==session||data.receipt.unchanged!==true||!Array.isArray(data.receipt.events)||data.receipt.events.length))throw Error('Invalid folded view receipt');let result=data.receipt??lastPublication;
   if(data.checkpointSnapshot!==undefined){
    if(data.kind!=='commandResult'||!item.nativeCheckpoint||data.receipt||typeof data.checkpointSnapshot!=='string'||
       lastPublication.nativeAuthorityCheckpoint==null)throw Error('Invalid native checkpoint snapshot reply');
    result=copyPublication(lastPublication,{omit:['snapshot'],add:{snapshot:data.checkpointSnapshot}});
   }
   if(data.kind==='commandResult'&&item.nativeCheckpoint&&result.saveAvailable===true&&result.nativeAuthorityCheckpoint&&
    typeof result.snapshot==='string'&&Number.isFinite(result.elapsed)){authorityCheckpoint=result;authorityCheckpointThrough=result.sequence;authorityCheckpointTicket=null;runningAuthorityCut=false;}
   pending.delete(data.id);if(data.kind==='commandFailure')item.reject(Error(data.message));else item.resolve(item.kind==='pause'?lastPublication:result);return;}
  throw Error('Unexpected runtime host message');
 }catch(error){fail(error);}};
 worker.onerror=event=>fail(Error(event.message||'Runtime host failed'),null,true);worker.onmessageerror=()=>fail(Error('Runtime host message failed'));
 function recoveryRequest(kind,payload={},transfer=[],{timeoutMs=null,signal=null}={}){if(phase!=='running')return Promise.reject(Error('Hosted runtime not running'));if(timeoutMs!==null&&(!Number.isFinite(timeoutMs)||timeoutMs<=0)||signal!==null&&typeof signal?.addEventListener!=='function')return Promise.reject(TypeError('Invalid visual recovery deadline'));if(signal?.aborted)return Promise.reject(new DOMException('Visual recovery request cancelled','AbortError'));const expected=recoveryReplies[kind];if((timeoutMs!==null||signal)&&!expected)return Promise.reject(TypeError('Unsupported visual recovery deadline'));const id=next++,nativeResumeId=kind==='markVisualLost'||kind==='prepareVisualRecovery'?next++:null;return new Promise((resolve,reject)=>{let timer=null;const cleanup=()=>{if(timer!==null)clearTimeout(timer);signal?.removeEventListener('abort',abort);},done=fn=>value=>{cleanup();fn(value);},expire=error=>{if(!pending.delete(id))return;cleanup();if(expiredRecovery.size>=1024){fail(Error('Too many unresolved visual recovery requests'));reject(error);return;}expiredRecovery.set(id,expected);if(nativeResumeId!==null)try{worker.postMessage({kind:'cancelNativeRecoveryPreparation',session,id});}catch{}reject(error);},abort=()=>expire(new DOMException('Visual recovery request cancelled','AbortError'));pending.set(id,{resolve:done(resolve),reject:done(reject),kind:'visualRecovery',request:kind});if(timeoutMs!==null)timer=setTimeout(()=>expire(Error('Visual recovery request timed out')),timeoutMs);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}try{worker.postMessage({kind,session,id,...payload,...(nativeResumeId===null?{}:{nativeResumeId})},transfer);}catch(error){pending.delete(id);cleanup();reject(error);}});}
 function nativeProductionRequest(action,holdId,{withPublicationFloor=false}={}){
  if(phase!=='running'||[...pending.values()].some(item=>item.kind==='nativeIntentProduction'))return Promise.reject(fault??Error('Native production control unavailable'));
  if(typeof withPublicationFloor!=='boolean'||withPublicationFloor&&action!=='quiesce')return Promise.reject(TypeError('Invalid native publication floor option'));
  if(!Number.isSafeInteger(next)||action==='resume'&&(!Number.isSafeInteger(holdId)||holdId<1||holdId>=next))return Promise.reject(Error('Invalid native production hold identity'));
  const id=next++;if(action==='quiesce')holdId=id;
  return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject,kind:'nativeIntentProduction',action,holdId,withPublicationFloor});try{worker.postMessage({kind:action==='quiesce'?'quiesceNativeIntentProduction':'resumeNativeIntentProduction',session,id,...(action==='resume'?{holdId}:{}),...(withPublicationFloor?{withPublicationFloor:true}:{})});}catch(error){pending.delete(id);reject(error);}});
 }
  return {
   quiesceNativeIntentProduction(options){return nativeProductionRequest('quiesce',undefined,options);},
   resumeNativeIntentProduction(holdId){return nativeProductionRequest('resume',holdId);},
   // Pass through the subscription once. No per-frame relay via Main or
   // Hosted, and no pending command tied to this viewer's lifetime.
   openLiveScene(){
    if(phase!=='running'||clientOptions.presentation!=='none'||recovery.enabled||timeline||liveRequest)return Promise.reject(Error('Live scene unavailable'));
    const id=next++;
    return new Promise((resolve,reject)=>{
     liveRequest={id,resolve,reject};
     try{worker.postMessage({kind:'openLiveScene',session,id});}
     catch(error){liveRequest=null;reject(error);}
    });
   },
   observeSceneMotion(port,{workers=false}={}){
    if(phase!=='running'||clientOptions.presentation!=='none'||typeof port?.postMessage!=='function')
     throw Error('Scene motion subscription unavailable');
    worker.postMessage({kind:'observeSceneMotion',session,port,workers},[port]);
   },
   attachNativeResourcePreparation(port,{recoveryHold}={}){
    if(phase!=='running'||!port||typeof port.postMessage!=='function')return Promise.reject(Error('Native resource attachment unavailable'));
    const id=next++;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject,kind:'nativeResourcePreparation'});try{worker.postMessage({kind:'attachNativeResourcePreparation',session,id,port,...(recoveryHold===undefined?{}:{recoveryHold})},[port]);}catch(error){pending.delete(id);reject(error);}});
   },
   attachNativeIntentControl(port){
    if(phase!=='running'||!port||typeof port.postMessage!=='function')return Promise.reject(Error('Native intent control attachment unavailable'));
    const id=next++;return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject,kind:'nativeIntentControl'});
      try{worker.postMessage({kind:'attachNativeIntentControl',session,id,port},[port]);}
      catch(error){pending.delete(id);reject(error);}
    });
   },
  ...(recovery.enabled?{
   markVisualLost(options={timeoutMs:RECOVERY_REQUEST_MS}){return recoveryRequest('markVisualLost',{},[],options);},
   prepareVisualRecovery(options={timeoutMs:RECOVERY_REQUEST_MS}){return recoveryRequest('prepareVisualRecovery',{},[],options);},
    attachVisualRecovery({terrainPort,presentationPort,recoveryPort,intentControlPort=null,retainedCheckpoint=null}){if(!terrainPort||!presentationPort||!recoveryPort)return Promise.reject(Error('Invalid visual recovery ports'));return recoveryRequest('attachVisualRecovery',{terrainPort,presentationPort,recoveryPort,...(intentControlPort?{intentControlPort}:{}),...(retainedCheckpoint===null?{}:{retainedCheckpoint})},[terrainPort,presentationPort,recoveryPort,...(intentControlPort?[intentControlPort]:[])]);},
   finishVisualRecovery(){if(phase!=='running')throw Error('Hosted runtime not running');worker.postMessage({kind:'finishVisualRecovery',session});},
   finishVisualRecoveryConfirmed(options={timeoutMs:10000}){return recoveryRequest('finishVisualRecoveryConfirmed',{},[],options);},
   stageRecoveryVisibility(hidden,options={timeoutMs:10000}){if(typeof hidden!=='boolean')return Promise.reject(TypeError('Invalid recovery visibility'));return recoveryRequest('stageRecoveryVisibility',{hidden},[],options);},
   activateVisualRecovery(options={timeoutMs:RECOVERY_REQUEST_MS}){return recoveryRequest('activateVisualRecovery',{},[],options);},
   blockVisualRecoveryDispatch(){visualDispatchEpoch++;visualDispatchFault=Error('Visual recovery has not published a confirmed surface; commands are blocked');visualDispatchFault.code='visual-recovery-indeterminate';return visualDispatchEpoch;},
   visualRecoveryDispatchToken(){return visualDispatchEpoch;},
   canPublishVisualRecovery(token){return Number.isSafeInteger(token)&&token===visualDispatchEpoch&&phase==='running';},
   publishVisualRecovery(token){if(!Number.isSafeInteger(token)||token!==visualDispatchEpoch||phase!=='running')throw Error('Stale visual recovery dispatch token');visualDispatchFault=null;return true;},
   cancelVisualRecovery(){return recoveryRequest('cancelVisualRecovery');},
   rejectVisualRecovery(options={timeoutMs:15000}){return recoveryRequest('rejectVisualRecovery',{},[],options);},
   ...(runtimeOptions.qaVisualRecovery===true?{
    markVisualLostForQa(){return recoveryRequest('markVisualLost');},
    prepareVisualRecoveryForQa(){return recoveryRequest('prepareVisualRecovery');},
     attachVisualRecoveryForQa({terrainPort,presentationPort,recoveryPort,intentControlPort=null,retainedCheckpoint=null}){if(!terrainPort||!presentationPort||!recoveryPort)return Promise.reject(Error('Invalid visual recovery ports'));return recoveryRequest('attachVisualRecovery',{terrainPort,presentationPort,recoveryPort,...(intentControlPort?{intentControlPort}:{}),...(retainedCheckpoint===null?{}:{retainedCheckpoint})},[terrainPort,presentationPort,recoveryPort,...(intentControlPort?[intentControlPort]:[])]);},
    finishVisualRecoveryForQa(){if(phase!=='running')throw Error('Hosted runtime not running');worker.postMessage({kind:'finishVisualRecovery',session});},
    cancelVisualRecoveryForQa(){return recoveryRequest('cancelVisualRecovery');},
   }:{})
  }:{}),
  takeAuthorityRecoveryCheckpoint(){
   if(phase!=='failed')return null;
   const checkpoint=authorityCheckpoint;authorityCheckpoint=null;return checkpoint;
  },
  backgroundViews:runtimeOptions.backgroundViews===true,confirmedEventDelivery:onConfirmedEvents!==null,
  prepare(){if(phase!=='new')return Promise.reject(fault??Error('Hosted runtime cannot prepare'));phase='preparing';return new Promise((resolve,reject)=>{resolvePrepare=resolve;rejectPrepare=reject;try{worker.postMessage({kind:'prepareAuthority',session,clientOptions,recovery,...(dispatchFence?{dispatchFence:dispatchFence.buffer}:{}),...(timeline===true?{presentationTimeline:true,...(historicalRecovery?(runtimeOptions.historicalRecovery===true?{historicalRecovery:true}:{testHistoricalRecovery:true}):{})}:{})});startLiveness();}catch(error){fail(error);}});},
  start(ports={}){if(phase==='failed')return Promise.reject(fault);if(ports.startupCommand!==undefined&&(phase!=='prepared'||!['pause','resume'].includes(ports.startupCommand?.kind)||ports.startupCommand.reason!=='hidden'||Object.keys(ports.startupCommand).length!==2))return Promise.reject(TypeError('Invalid startup visibility command'));if(phase!=='new'&&phase!=='prepared')return Promise.reject(Error('Hosted runtime cannot start'));const nextTerrain=ports.terrainPort??terrainPort,nextPresentation=ports.presentationPort??presentationPort;if(nextTerrain&&nextTerrain===nextPresentation)return Promise.reject(TypeError('Terrain and state need distinct ports'));if(timeline===true&&(!nextTerrain||!nextPresentation))return Promise.reject(TypeError('Historical presentation requires terrain and presentation ports'));if(runtimeOptions.visualRecovery&&recovery.enabled&&(!nextTerrain||!nextPresentation))return Promise.reject(TypeError('Visual recovery requires terrain and presentation ports'));const fenceForNewHost=phase==='new'?dispatchFence:null;phase='starting';return new Promise((resolve,reject)=>{resolveStart=resolve;rejectStart=reject;try{const transferred=[nextTerrain,nextPresentation].filter(Boolean);worker.postMessage({kind:'initialize',session,clientOptions,...(fenceForNewHost?{dispatchFence:fenceForNewHost.buffer}:{}),runtimeOptions:ports.startupCommand?{...runtimeOptions,startupCommand:ports.startupCommand}:runtimeOptions,...(nextTerrain?{terrainPort:nextTerrain}:{}),...(nextPresentation?{presentationPort:nextPresentation}:{})},transferred);startLiveness();}catch(error){fail(error);}});},
  activateClock(){if(visualDispatchFault)return Promise.reject(visualDispatchFault);if(phase!=='running'||runtimeOptions.startupSuspended!==true)return Promise.reject(Error('Clock activation unavailable'));const id=next++;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject,kind:'clockActivation'});try{worker.postMessage({kind:'activateClock',session,id});}catch(error){pending.delete(id);reject(error);}});},
  // postMessage performs the structured clone synchronously; a prior explicit
  // clone duplicated main-thread work without providing additional isolation.
  submit(command){if(visualDispatchFault)return Promise.reject(visualDispatchFault);if(phase!=='running')return Promise.reject(fault??Error('Hosted runtime is not running'));const control=['pause','resume','snapshot'].includes(command?.kind);if(pending.size>=maxPending+(control?controlReserve:0))return Promise.reject(Error('Hosted runtime queue is full'));const id=next++,checkpointPause=clientOptions.nativeAuthorityCheckpoints===true&&command?.kind==='pause'&&command.reason==='menu';
   const request=checkpointPause?{...command,nativeAuthorityCheckpoint:true}:command;
   return new Promise((resolve,reject)=>{
     pending.set(id,{resolve,reject,kind:command?.kind,ordinaryCommand:true,nativeCheckpoint:checkpointPause||command?.kind==='snapshot'&&command.nativeAuthorityCheckpoint===true});
    try{worker.postMessage({kind:'command',session,id,command:request});}catch(error){pending.delete(id);reject(error);}
   });},
  setNavigationView(view){if(visualDispatchFault)throw visualDispatchFault;if(phase!=='running'||!runtimeOptions.backgroundViews)throw Error('Background navigation view unavailable');worker.postMessage({kind:'view',session,command:{kind:'setNavigationView',view}});},
  setNightFastForward(value){if(visualDispatchFault)throw visualDispatchFault;if(phase!=='running'||typeof value!=='boolean')throw TypeError('Invalid hosted runtime speed');worker.postMessage({kind:'speed',session,value});},
  status(){const current=currentStatus(),recoveryRequests=[...pending.values()].filter(item=>item.kind==='visualRecovery').map(item=>item.request);return {...lastStatus,...(recoveryRequests.length?{pendingRecoveryRequests:recoveryRequests}:{}),running:phase==='running',closed:phase==='closed',fault:fault?.message??null,...(visualDispatchFault?{visualDispatchBlocked:true,visualDispatchReason:visualDispatchFault.message}:{}),confirmedSequence:current.sequence,confirmedElapsed:current.lastElapsed,tutorialGuideRevision:lastPublication?.tutorialGuideRevision??null,tutorialUpdate:lastPublication?.tutorialUpdate??null,saveAvailable:lastPublication?.saveAvailable??false,...(runtimeOptions.diagnostics===true?{reception:receptionStats()}:{}),...(lastAttackDiagnostic?{lastAttackDiagnostic}:{})};},
  dispose(){if(phase==='closed')return;liveness?.dispose();authorityCheckpoint=null;if(phase==='failed'){phase='closed';return;}const error=Error('Hosted runtime disposed');if(phase==='preparing')rejectPrepare?.(error);if(phase==='starting')rejectStart?.(error);liveRequest?.reject(error);liveRequest=null;for(const p of pending.values())p.reject(error);pending.clear();expiredRecovery.clear();mainDecoder?.dispose();hudReceiver?.dispose();runningRecoveryDecoder.dispose();lastPublication=null;try{worker.postMessage({kind:'dispose',session});}catch{}worker.terminate();phase='closed';},
 };
}
