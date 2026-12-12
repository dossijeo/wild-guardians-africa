import {sliceHistoricalPreview} from './slice-historical-preview.js';
import {beginHistoricalEventPlayback} from './confirmed-historical-event-playback.js';
// Advance only confirmed boundaries. Optional historical playback retains the
// next boundary until a separately certified visual clock reaches its endpoint.
export function createConfirmedTimelinePump({stream,maxBoundaries=8,onPreview=null,deferredEventObserver=false,historicalPlayback=null,preparedIntervals=false}={}){
 const ordinaryPublicationUsers=new Set();
 if(typeof deferredEventObserver!=='boolean'||deferredEventObserver&&typeof onPreview!=='function')throw TypeError('Deferred event preview needs an observer');
 const needsPreview=onPreview!==null||historicalPlayback!==null;
 if(!stream||typeof stream.nextTimelineBoundary!=='function'||typeof stream.advanceNextTimelineBoundary!=='function'||typeof stream.lastConfirmedClockSegments!=='function'||typeof stream.timelineStatus!=='function'||typeof stream.status!=='function'||onPreview!==null&&typeof onPreview!=='function'||needsPreview&&typeof stream.previewNextMotionBoundary!=='function'||!Number.isSafeInteger(maxBoundaries)||maxBoundaries<1)throw TypeError('Invalid confirmed timeline pump');
 if(historicalPlayback!==null&&(!historicalPlayback||historicalPlayback.afterCommit!==undefined&&typeof historicalPlayback.afterCommit!=='function'||['certify','start','finish','abort','isCurrent'].some(key=>typeof historicalPlayback[key]!=='function')||['begin','advance','suspend','resume','invalidate','commitBoundary','cancelAtStart','syncCommitted','status'].some(key=>typeof historicalPlayback.clock?.[key]!=='function')||historicalPlayback.canStart!==undefined&&typeof historicalPlayback.canStart!=='function'||historicalPlayback.now!==undefined&&typeof historicalPlayback.now!=='function'||historicalPlayback.onInvalidated!==undefined&&typeof historicalPlayback.onInvalidated!=='function'||historicalPlayback.watchdogGraceMs!==undefined&&(!Number.isFinite(historicalPlayback.watchdogGraceMs)||historicalPlayback.watchdogGraceMs<=0)))throw TypeError('Invalid historical playback');
 if(typeof preparedIntervals!=='boolean'||preparedIntervals&&(!historicalPlayback||typeof historicalPlayback.canPrepareInterval!=='function'||['setLimit','prepareInterval','completePreparedInterval','resumeWallPlayback'].some(key=>typeof historicalPlayback.clock[key]!=='function')))throw TypeError('Prepared timeline playback unavailable');
 let preparedToken=0,preparationPending=null;
 const historicalDiagnostics={starts:0,finishes:0,preparedIntervals:0,sealedIntervals:0,finishedSameTurn:0,certifierRejections:0,previewBarriers:0,startRejections:0,eventPublicationsStarted:0,eventPublicationsFinished:0,lastRejection:null,preparationChecks:0,preparationRejections:0,preparationBlockers:{},lastPreparationRejection:null,clockedBoundaries:0,clocklessBoundaries:0,lastClocklessBoundary:null};
 function recordBoundaryClock(clock,sequence,start,end,kind){if(clock===null){historicalDiagnostics.clocklessBoundaries++;historicalDiagnostics.lastClocklessBoundary={sequence,start,end,kind};}else historicalDiagnostics.clockedBoundaries++;}
 function nextPreparedToken(){historicalDiagnostics.preparedIntervals++;return ++preparedToken;}
 function certify(preview,current){const result=historicalPlayback.certify(preview,current);if(result===null||result===undefined){historicalDiagnostics.certifierRejections++;const rejection=historicalPlayback.lastRejection?.();if(preparedIntervals&&rejection?.preparationPending===true)preparationPending={sequence:preview.sequence,reason:rejection.reason??'resources-pending'};historicalDiagnostics.lastRejection={stage:'certify',sequence:preview?.sequence??null,start:preview?.start??null,end:preview?.end??null,reason:rejection?.reason??'unavailable',actorId:rejection?.actorId??null};}return result;}
 function canPrepareInterval(preview){
  const result=historicalPlayback.canPrepareInterval(preview),ready=result===true||result?.ready===true;
  historicalDiagnostics.preparationChecks++;
  if(!ready){
   const supplied=result?.remoteBlockers,reasons=Array.isArray(supplied)&&supplied.length?Array.from(new Set(supplied.filter(reason=>typeof reason==='string'&&reason))):['unspecified'];
   historicalDiagnostics.preparationRejections++;
   for(const reason of reasons)Object.defineProperty(historicalDiagnostics.preparationBlockers,reason,{value:(Object.hasOwn(historicalDiagnostics.preparationBlockers,reason)?historicalDiagnostics.preparationBlockers[reason]:0)+1,writable:true,enumerable:true,configurable:true});
   historicalDiagnostics.lastPreparationRejection={sequence:preview.sequence,start:preview.start,end:preview.end,reasons,...(result?.clock?{clock:{...result.clock}}:{})};
  }
  return ready;
 }
 const eventPlayback=historicalPlayback?{...historicalPlayback,certify,canPrepareInterval}:null;
 let closed=false,lastClock=null,pending=null,eventRun=null,hidden=false,fallbackSequence=null,awaitingReplacement=false;const deferred=new Map(),maxDeferred=128;
 function clearPreview(current){onPreview?.(null,current);}
 function abortPending(current){if(!pending)return;const old=pending;pending=null;try{historicalPlayback.clock.invalidate();}finally{try{historicalPlayback.abort(old.preview);}finally{clearPreview(current);}}}
 function holdPending(reason){if(!pending)return false;if(pending.held){if(reason==='visibility'||pending.held!=='visibility')return false;pending.held=reason;}else{historicalPlayback.clock.suspend();pending.held=reason;}const held=pending;historicalPlayback.hold?.(held.preview,historicalPlayback.clock.elapsed,reason);if((reason==='reconciliation'||reason==='watchdog')&&!held.invalidationNotified){held.invalidationNotified=true;historicalPlayback.onInvalidated?.(held.preview,reason);}return true;}
 function advance(limit=maxBoundaries){if(closed)throw Error('Confirmed timeline pump disposed');preparationPending=null;let count=0,eventStartedThisTurn=null;while(count<limit){
  if(eventRun){if(hidden||!eventRun.advance())break;const status=eventRun.status(),after=stream.status(),clock=stream.lastConfirmedClockSegments();historicalDiagnostics.finishes++;historicalDiagnostics.eventPublicationsFinished++;if(eventStartedThisTurn===status.sequence)historicalDiagnostics.finishedSameTurn++;if(after.closed||after.sequence!==status.sequence)throw Error('Historical event publication not committed');eventRun=null;recordBoundaryClock(clock,after.sequence,null,after.lastElapsed,'event');lastClock=clock===null?null:{sequence:after.sequence,...clock};clearPreview(after);count++;for(const [key,item] of deferred)if(item.sequence===after.sequence){deferred.delete(key);item.callback();}continue;}
  const boundary=stream.nextTimelineBoundary();if(boundary===null){if(pending)holdPending('reconciliation');break;}
  const current=stream.status(),received=stream.timelineStatus();if(current.closed||!Number.isSafeInteger(boundary.sequence)||boundary.sequence!==current.sequence+1||!Number.isFinite(boundary.elapsed)||boundary.elapsed<current.lastElapsed||!Number.isFinite(received.receivedElapsed)||boundary.elapsed>received.receivedElapsed){if(pending){holdPending('reconciliation');break;}throw Error('Invalid confirmed timeline boundary');}
  if(historicalPlayback&&hidden&&!pending)break;
  let preview=null,finishedHistorical=false;if(pending){if(pending.held||pending.prepared&&!pending.prepared.sealed)break;if(pending.sequence!==boundary.sequence||pending.start!==current.lastElapsed||pending.end!==boundary.elapsed){holdPending('reconciliation');break;}if(historicalPlayback.isCurrent(pending.preview,current)!==true){holdPending(pending.preview.certificates?.wateringSynchronized&&historicalPlayback.cancel?'fallback':'reconciliation');break;}if(pending.prepared?.sealed&&historicalPlayback.clock.elapsed<pending.end)historicalPlayback.clock.completePreparedInterval(pending.end);const now=(historicalPlayback.now??performance.now.bind(performance))();if(!Number.isFinite(now)||now<pending.watchAt)throw Error('Invalid historical watchdog time');pending.watchElapsed+=now-pending.watchAt;pending.watchAt=now;const elapsed=historicalPlayback.clock.advance();if(elapsed<boundary.elapsed){if(pending.watchElapsed>pending.watchLimit)holdPending('watchdog');break;}preview=pending.preview;if(historicalPlayback.finish(preview)===false){holdPending(preview.certificates?.wateringSynchronized&&historicalPlayback.cancel?'fallback':'reconciliation');break;}pending=null;finishedHistorical=true;historicalDiagnostics.finishes++;}
  else if(onPreview||historicalPlayback&&!ordinaryPublicationUsers.size){// A generic observer receives the full preview. The motion feed can retain
   // a validated reader when the same native owner already vetoes every slice.
   let readGroups=null;
   preview=deferredEventObserver?stream.previewNextMotionBoundary({
    eligible:historicalPlayback?.hasNativeCropOwner,retain:reader=>{readGroups=reader;}
   }):stream.previewNextMotionBoundary();
   if(readGroups){
    onPreview(preview,current,readGroups);
    if(historicalPlayback.hasNativeCropOwner()!==true)preview=stream.previewNextMotionBoundary();
   }
   else onPreview?.(preview,current);
   if(historicalPlayback&&preview&&fallbackSequence!==boundary.sequence&&!ordinaryPublicationUsers.size&&!awaitingReplacement){const original=preview;if(original.eventBoundaries&&typeof stream.beginHistoricalEvents==='function'){eventRun=beginHistoricalEventPlayback({stream,playback:eventPlayback,preview:original,current,slice:sliceHistoricalPreview,preparedIntervals,nextPreparedToken});if(eventRun){historicalDiagnostics.starts++;historicalDiagnostics.eventPublicationsStarted++;eventStartedThisTurn=boundary.sequence;continue;}if(preparationPending)break;}const barrier=!Array.isArray(original.reasons)||original.reasons.some(reason=>reason==='events'||reason==='pause'),certified=barrier?null:certify(structuredClone(original),current);if(preparationPending)break;if(barrier){historicalDiagnostics.previewBarriers++;historicalDiagnostics.lastRejection={stage:'preview',sequence:original.sequence,start:original.start,end:original.end,reason:Array.isArray(original.reasons)?original.reasons.join(',').slice(0,100):'invalid-reasons',actorId:null};}if(certified!==null&&certified!==undefined){if(certified.sequence!==original.sequence||certified.start!==original.start||certified.end!==original.end||certified.safeForAutonomousPlayback!==true||!Array.isArray(certified.reasons)||certified.reasons.length||JSON.stringify(certified.trace)!==JSON.stringify(original.trace)||JSON.stringify(certified.clockSegments)!==JSON.stringify(original.clockSegments)||JSON.stringify(certified.workerHeadingProof)!==JSON.stringify(original.workerHeadingProof))throw Error('Invalid historical playback certificate');preview=certified;if(historicalPlayback.canStart&&historicalPlayback.canStart(preview,current)!==true)throw Error('Stale historical playback certificate');historicalPlayback.clock.begin(preview);let started=false;try{started=historicalPlayback.start(preview,historicalPlayback.clock)===true;}catch(error){historicalPlayback.clock.cancelAtStart();try{historicalPlayback.abort(preview);}finally{clearPreview(current);}throw error;}if(started&&historicalPlayback.isCurrent(preview,current)!==true){historicalPlayback.clock.cancelAtStart();try{historicalPlayback.abort(preview);}finally{clearPreview(current);}throw Error('Stale historical playback after start');}if(started){historicalDiagnostics.starts++;const watchAt=(historicalPlayback.now??performance.now.bind(performance))(),watchLimit=preview.clockSegments.segments.reduce((sum,segment)=>sum+segment.realDuration*1000,0)+(historicalPlayback.watchdogGraceMs??5000);if(!Number.isFinite(watchAt)||!Number.isFinite(watchLimit))throw Error('Invalid historical watchdog');pending={sequence:boundary.sequence,start:current.lastElapsed,end:boundary.elapsed,preview,held:null,watchAt,watchElapsed:0,watchLimit};if(preparedIntervals&&canPrepareInterval(preview)===true){historicalPlayback.clock.prepareInterval(preview.end);pending.prepared={token:nextPreparedToken(),sequence:preview.sequence,start:preview.start,end:preview.end,segments:structuredClone(preview.clockSegments.segments),sealed:false};break;}if(historicalPlayback.clock.advance()<boundary.elapsed)break;if(historicalPlayback.finish(preview)===false){holdPending(preview.certificates?.wateringSynchronized&&historicalPlayback.cancel?'fallback':'reconciliation');break;}pending=null;finishedHistorical=true;historicalDiagnostics.finishes++;historicalDiagnostics.finishedSameTurn++;}else{historicalDiagnostics.startRejections++;const rejection=historicalPlayback.lastRejection?.();historicalDiagnostics.lastRejection={stage:'start',sequence:preview.sequence,start:preview.start,end:preview.end,reason:rejection?.reason??'unavailable',actorId:rejection?.actorId??null};historicalPlayback.clock.cancelAtStart();}}}}
  let applied=false;try{applied=stream.advanceNextTimelineBoundary();}finally{clearPreview(current);}if(!applied){if(historicalPlayback&&historicalPlayback.clock.status().active){historicalPlayback.clock.invalidate();historicalPlayback.abort(preview);throw Error('Historical boundary could not commit');}break;}
  const after=stream.status();if(after.closed||after.sequence!==boundary.sequence||after.lastElapsed!==boundary.elapsed)throw Error('Confirmed timeline boundary was not applied');const clock=stream.lastConfirmedClockSegments();if(clock!==null&&(clock.start!==current.lastElapsed||clock.end!==after.lastElapsed))throw Error('Confirmed timeline clock does not match boundary');if(historicalPlayback){const historical=historicalPlayback.clock.status();if(historical.sequence!==after.sequence||historical.elapsed!==after.lastElapsed){if(historical.active)historicalPlayback.clock.commitBoundary(after.sequence,after.lastElapsed);else historicalPlayback.clock.syncCommitted(after.sequence,after.lastElapsed);}}if(finishedHistorical)historicalPlayback?.afterCommit?.(preview,{continuation:false});recordBoundaryClock(clock,boundary.sequence,current.lastElapsed,after.lastElapsed,'boundary');lastClock=clock===null?null:{sequence:boundary.sequence,...clock};if(fallbackSequence===boundary.sequence)fallbackSequence=null;count++;
  // Only callbacks tied to this committed interval may run here. Clear each
  // before calling it so cancellation and failure cannot replay an effect.
  for(const [key,item] of deferred)if(item.sequence===boundary.sequence){deferred.delete(key);item.callback();}
 }return count;}
 function nativePreparationBacklog(){
  if(closed||hidden||pending||eventRun||!ordinaryPublicationUsers.size)return 0;
  let target=-1;
  for(const request of ordinaryPublicationUsers)target=Math.max(target,request.catchUpThrough);
  return Math.max(0,target-stream.status().sequence);
 }
 return {advance,
  hasNativePreparationBacklog:()=>nativePreparationBacklog()>0,
  async advanceNativePreparationSource({yieldBetween,isCurrent}){
   let count=0;
   // If only a final slice remains, give the waiting preparation its exact
   // source before we record another intermediate packet. Each slice still
   // yields, and a blocked stream gives the frame back to the renderer.
   for(let turn=0;turn<4;turn++){
    if(!isCurrent())return null;
    const backlog=nativePreparationBacklog();
    if(!backlog||turn===3&&backlog>maxBoundaries)break;
    const limit=Math.min(maxBoundaries,backlog);
    const applied=advance(limit);
    count+=applied;
    const remaining=nativePreparationBacklog();
    if(remaining===0||turn===3||turn===2&&remaining>maxBoundaries)break;
    if(applied<limit){
     // A committed recovery checkpoint may briefly hide a queued successor
     // while its acknowledgement is prepared. Give it the normal task yield.
     const timeline=stream.timelineStatus();
     if(!applied||!timeline.checkpointPending||!timeline.pending)break;
    }
    await yieldBetween();
   }
   return count;
  },
  async withOrdinaryPublications(operation,{minSequence=-1}={}){
   if(!Number.isSafeInteger(minSequence)||minSequence< -1)throw TypeError('Invalid native source publication');
   // Keep committing through the existing stream while a native preparation
   // waits for its source. An already opened interval still owns its endpoint.
   // Keep the ordinary draw path for requests already within one normal turn.
   // A larger catch-up keeps its exact endpoint through its final short turn.
   const catchUpThrough=minSequence>=0&&minSequence-stream.status().sequence>maxBoundaries?minSequence:-1;
   const request={catchUpThrough};
   ordinaryPublicationUsers.add(request);
   try{return await operation(pending?.sequence??eventRun?.status().sequence??null);}
   finally{ordinaryPublicationUsers.delete(request);}
  },
 preparedInterval(){if(eventRun)return eventRun.preparedInterval();if(!pending?.prepared||pending.prepared.sealed)return null;const {sealed,...descriptor}=pending.prepared;return structuredClone(descriptor);},
 discardExpiredPreparedInterval(interval,presentedThrough){
  const prepared=pending?.prepared;
  if(closed||eventRun||!prepared||prepared.sealed||pending.held||!interval||
     interval.token!==prepared.token||interval.sequence!==prepared.sequence||interval.start!==prepared.start||interval.end!==prepared.end||
     !Number.isFinite(presentedThrough)||presentedThrough<=prepared.end||
     typeof historicalPlayback.cancel!=='function'||typeof historicalPlayback.clock.abandonForBoundary!=='function')return false;
  const boundary=stream.nextTimelineBoundary(),current=stream.status();
  if(current.closed||boundary?.sequence!==pending.sequence||boundary.elapsed!==pending.end||
     current.sequence+1!==pending.sequence||current.lastElapsed!==pending.start||historicalPlayback.clock.elapsed!==pending.start)return false;
  // The first submission was rejected. Undo speculative participants and
  // apply the same publication through the confirmed stream on the next turn.
  historicalPlayback.cancel(pending.preview);
  historicalPlayback.clock.abandonForBoundary(pending.preview);
  pending=null;
  awaitingReplacement=true;
  return true;
 },
 beginOrdinaryContinuation(){
  if(closed||pending||eventRun)return false;
  awaitingReplacement=true;
  return true;
 },
 finishOrdinaryContinuation(){awaitingReplacement=false;},
 sealPreparedInterval(token){
  if(eventRun){const result=eventRun.sealPreparedInterval(token);historicalDiagnostics.sealedIntervals++;return result;}
  if(closed||!pending?.prepared||pending.prepared.sealed||pending.prepared.token!==token)throw Error('Prepared historical interval token unavailable');
  if(historicalPlayback.isCurrent(pending.preview,stream.status())!==true)throw Error('Prepared historical participants changed');
  pending.prepared.sealed=true;historicalDiagnostics.sealedIntervals++;return true;
 },fallbackHistorical({ready=false}={}){if(typeof ready!=='boolean')throw TypeError('Invalid historical fallback readiness');if(!pending||!pending.preview.certificates?.wateringSynchronized||typeof historicalPlayback?.cancel!=='function'||typeof historicalPlayback.clock.abandonForBoundary!=='function')return false;const boundary=stream.nextTimelineBoundary(),current=stream.status();if(!boundary||boundary.sequence!==pending.sequence||boundary.elapsed!==pending.end||current.sequence+1!==pending.sequence||current.lastElapsed!==pending.start)return false;if(!ready){holdPending('fallback');return false;}const old=pending;historicalPlayback.cancel(old.preview);historicalPlayback.clock.abandonForBoundary(old.preview);pending=null;fallbackSequence=old.sequence;return true;},deferUntilBoundary(key,callback){if(closed||typeof key!=='string'||!key||typeof callback!=='function')throw TypeError('Invalid deferred boundary action');if(deferred.has(key))throw Error('Duplicate deferred boundary action');if(!pending&&!eventRun){callback();return false;}if(deferred.size>=maxDeferred)throw Error('Deferred boundary capacity exceeded');deferred.set(key,{sequence:pending?.sequence??eventRun.status().sequence,callback});return true;},cancelDeferred(key){return deferred.delete(key);},setHistoricalVisibility(value){if(typeof value!=='boolean')throw TypeError('Invalid historical visibility');hidden=value;if(hidden&&!pending&&!eventRun)historicalPlayback?.clock.resetContinuity?.();if(eventRun){if(hidden)eventRun.hold('visibility');else eventRun.resume('visibility');return;}if(hidden)holdPending('visibility');else if(pending?.held==='visibility'){const boundary=stream.nextTimelineBoundary(),current=stream.status();if(boundary?.sequence===pending.sequence&&boundary.elapsed===pending.end&&current.sequence+1===pending.sequence&&current.lastElapsed===pending.start&&historicalPlayback.isCurrent(pending.preview,current)===true){historicalPlayback.clock.resume();pending.held=null;pending.watchElapsed=0;pending.watchAt=(historicalPlayback.now??performance.now.bind(performance))();}else if(historicalPlayback.onInvalidated)holdPending('reconciliation');}},suspendHistorical(reason='pause'){if(typeof reason!=='string'||!reason)throw TypeError('Invalid historical hold');if(eventRun)return eventRun.hold(reason);if(!pending)historicalPlayback?.clock.resetContinuity?.();if(pending&&!pending.held&&historicalPlayback.isCurrent(pending.preview,stream.status())===true&&historicalPlayback.clock.advance()===pending.end){advance(1);if(!pending)return true;}return holdPending(reason);},resumeHistorical({evidence}={}){if(eventRun)return !hidden&&eventRun.resume();if(hidden||!pending?.held||typeof historicalPlayback.reconcile!=='function'||historicalPlayback.reconcile(pending.preview,stream.status(),evidence,pending.held)!==true||historicalPlayback.isCurrent(pending.preview,stream.status())!==true)return false;historicalPlayback.clock.resume();pending.held=null;pending.watchElapsed=0;pending.watchAt=(historicalPlayback.now??performance.now.bind(performance))();return true;},status(){return {closed,preparationPending:preparationPending&&{...preparationPending},preparedWaiting:pending?.prepared?{token:pending.prepared.token,sequence:pending.sequence,start:pending.start,end:pending.end,sealed:pending.prepared.sealed,held:!!pending.held||hidden}:eventRun?.status().preparedWaiting??null,historicalDiagnostics:{...historicalDiagnostics,preparationBlockers:{...historicalDiagnostics.preparationBlockers},lastClocklessBoundary:historicalDiagnostics.lastClocklessBoundary?{...historicalDiagnostics.lastClocklessBoundary}:null,lastPreparationRejection:historicalDiagnostics.lastPreparationRejection?structuredClone(historicalDiagnostics.lastPreparationRejection):null,lastRejection:historicalDiagnostics.lastRejection?{...historicalDiagnostics.lastRejection}:null},lastClock:lastClock===null?null:structuredClone(lastClock),historicalPending:pending?.sequence??eventRun?.status().sequence??null,historicalHold:pending?.held??(eventRun?.status().held?'reconciliation':eventRun?.status().suspended?'pause':null),historicalFallback:fallbackSequence};},dispose(){if(closed)return;deferred.clear();if(eventRun){eventRun.abort();eventRun=null;}if(pending)abortPending(stream.status());closed=true;lastClock=null;}};
}
