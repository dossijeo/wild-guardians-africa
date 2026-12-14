import {sameWorkday,shieldExpiryRequiresSubmission,workdayShieldEnd} from './native-shield-workday.js';
import {copyNativeWorldBoundary,sameNativeWorldBoundary} from './native-world-boundary.js';
import {nativeSuspendedBodiesFromProposal} from './native-suspended-body-reference.js';
import {nativeResourceAdmissionProfile} from './native-resource-admission-profiles.js';
import {sameNativeShieldCropExpiry} from './native-shield-world.js';

// Shared vertical: stage -> prepare -> drain -> current native validation ->
// synchronous native commit -> retain -> publish/release. The bridge supplies
// its existing authority and protocol. This factory owns no world, clock,
// renderer, execution queue, retry loop or per-action state.
export function createNativeResourceAdmission({presentation='draw',wasm,isReady,simulationTime,epoch,
  syncBoundaryTime,flushNativeIntentControl,nativeCausalClock,coversGpuConsumers,
  nativeWorldBoundary,commitWorldBoundary,captureWorldProposalResources,
  nativeSuspendedGateRoute,nativeRouteTiming,nativeTaskStartBinding,nativeTaskActionBinding,nativeTaskConsequenceBinding,nativeTaskSettlementBinding,nativeHomeRouteBinding,nativeFarmArrivalRouteBinding,nativeInitialIdleBodyBinding,nativeIdleCycleBinding,nativeIdleStrollBinding}){
  const native={nativeSuspendedGateRoute,nativeRouteTiming,nativeTaskStartBinding,nativeTaskActionBinding,nativeTaskConsequenceBinding,nativeTaskSettlementBinding,nativeHomeRouteBinding,nativeFarmArrivalRouteBinding,nativeInitialIdleBodyBinding,nativeIdleCycleBinding,nativeIdleStrollBinding};
  return async function commitNativeWorldProposal(getPublication,stage,commit,prepareResources=null,signal=null,protocol=null){
    const motion=nativeResourceAdmissionProfile(protocol?.motionKind),
      {reference:fromProposal,sameReference:sameTemplate,templateField,bindingField,releaseField}=motion;
    if(!isReady())throw Error('Reset the native intent session first');
    // Absence of a port on a graphical authority is never permission to bypass
    // Draw. A simulation-only session cannot acquire a GPU consumer later.
    const detached=presentation==='none';
    if(detached){
      if(getPublication!==null||prepareResources!==null||!(protocol?.deferred||protocol?.gateMotion||protocol?.terrain||protocol?.shield))
        throw Error('Unsupported native admission without presentation');
    }else if(typeof getPublication!=='function')throw TypeError('Expected current native control publication');
    if(wasm.nav_intent_barrier_proposal_version?.()!==1)throw Error('Rebuild native world proposal service');
    const outcome=(status,extra={})=>({status,authorizedAutonomy:false,authorizedPassage:false,...extra}),
      owner=epoch();syncBoundaryTime();flushNativeIntentControl();
    const clock=nativeCausalClock(),source=detached?null:getPublication(),control=source?.status?.();
    if(!detached){
      if(!source||typeof source.quiesceGpuForMutation!=='function'||typeof source.releaseGpuAfterMutation!=='function'||
         control?.closed||control?.authorityEpoch!==owner)return outcome('control-unavailable');
      if(!coversGpuConsumers(source))return outcome('control-consumers-mismatch');
      if(!clock||control.sentSequence!==clock.intentSequence||control.sentTime!==clock.committedThrough||
         control.clockSequence!==clock.clockSequence)return outcome('control-boundary-mismatch');
    }
    if(!clock||simulationTime()!==clock.committedThrough)return outcome('control-boundary-mismatch');
    const replaced=()=>epoch()!==owner||source&&(getPublication()!==source||source.status().closed||!coversGpuConsumers(source));
    const result=stage();
    if(result!==1)return outcome(result===0?'blocked':result===-4?'busy':result===-2?'unsupported':'invalid');
    if((protocol?protocol.ticket():wasm.nav_intent_barrier_proposal_ticket())!==1)throw Error('Native mutation proposal lost its ticket');
    let [nativeSession,ticket,sequence,time,clockSequence]=Array.from(new Float64Array(wasm.memory.buffer,protocol?protocol.ticketPtr():wasm.nav_intent_barrier_proposal_ticket_ptr(),6));
    const initialWorld=nativeWorldBoundary(),worldUnchanged=()=>initialWorld===null?nativeWorldBoundary()===null:sameNativeWorldBoundary(initialWorld,nativeWorldBoundary());let preparedMotionTemplate=null;
    let receipt=null,preparedResources=null,answer=outcome('control-failed'),physicalCommitted=false,commitAttempted=false,commitFailed=false,committedValue={},suspendedBodies=Object.freeze([]),motionReferences=Object.freeze([]),motionRoutes=Object.freeze([]);
    let submission=null,stoppedCommit=null;const stopCommit=(status,extra={})=>{stoppedCommit=outcome(status,extra);throw stoppedCommit;};
    const preparationController=new AbortController(),abortPreparation=()=>preparationController.abort();signal?.addEventListener('abort',abortPreparation,{once:true});
    const cleanupPreparation=()=>{
      signal?.removeEventListener('abort',abortPreparation);preparationController.abort();
      if(preparedResources)try{preparedResources.abort();}catch{}
    };
    let finalized=false;
    const finalizeAdmission=()=>{
      if(finalized)return;finalized=true;
      if(!submission)cleanupPreparation();
      if(protocol){protocol.release(nativeSession,ticket);protocol.cancel(nativeSession,ticket);}
      else{wasm.spatial_world_proposal_resource_release?.(nativeSession,ticket);wasm.nav_intent_barrier_proposal_cancel(nativeSession,ticket);}
      if(commitFailed&&source&&!source.status().closed)source.dispose('mutation-commit-failed');
      if(source?receipt&&!source.status().closed:physicalCommitted){
        try{
          // The commit may have revoked routes. Publish their exact sequence and
          // a same-time native watermark before releasing the GPU hold.
          flushNativeIntentControl();const latest=nativeCausalClock();
          if(!latest||!committedValue.acquiredWorkdayShield&&wasm.nav_intent_clock_commit(latest.rate,latest.paused?1:0)<0)throw Error('Native clock cannot publish mutation boundary');
          flushNativeIntentControl();source?.releaseGpuAfterMutation(receipt,{committed:physicalCommitted,
            ...(physicalCommitted?{worldBoundary:nativeWorldBoundary(),...(committedValue.acquiredWorkdayShield?{acquiredWorkdayShield:committedValue.acquiredWorkdayShield}:{}),...(suspendedBodies.length?{nativeSuspendedBodies:suspendedBodies}:{}),...(motionRoutes.length?{[releaseField]:motionRoutes}:{})}:{})});
        }catch(error){source?.dispose('mutation-release-failed');answer=outcome(physicalCommitted?'committed-control-failed':'control-failed',
          {...committedValue,error:String(error?.message??error)});}
      }
    };
    try{
      if(signal?.aborted)throw new DOMException('Native resource preparation cancelled','AbortError');
      let proposedWorldBoundary,resources;
      if(prepareResources||detached){
        proposedWorldBoundary=copyNativeWorldBoundary({version:1,authorityEpoch:owner,nativeSession,ticket,effectiveTime:time});
        resources=protocol?protocol.capture(proposedWorldBoundary):captureWorldProposalResources(proposedWorldBoundary);
        suspendedBodies=motion.projectedStop?Object.freeze([]):nativeSuspendedBodiesFromProposal(resources,proposedWorldBoundary);
        if(resources?.kind===motion.proposalKind)motionReferences=Object.freeze([fromProposal(resources)]);
        if(protocol?.deferred)preparedMotionTemplate=motionReferences[0];
      }
      if(prepareResources){
        let stopWaiting;const interrupted=new Promise((resolve,reject)=>{stopWaiting=()=>reject(new DOMException('Native resource preparation cancelled','AbortError'));});interrupted.catch(()=>{});
        preparationController.signal.addEventListener('abort',stopWaiting,{once:true});
        const preparing=Promise.resolve().then(()=>prepareResources({proposedWorldBoundary,resources,signal:preparationController.signal,...(protocol?.deferred?{deferredStart:true}:{}),...(protocol?.confirmCropMotion?{confirmCropMotion:true}:{})})).then(handle=>{
          if(preparationController.signal.aborted){handle?.abort?.();throw new DOMException('Native resource preparation cancelled','AbortError');}return handle;
        });
        try{preparedResources=await Promise.race([preparing,interrupted]);}finally{preparationController.signal.removeEventListener('abort',stopWaiting);}
        if(!preparedResources||['valid','commit','abort'].some(key=>typeof preparedResources[key]!=='function')||preparedResources.valid()!==true)throw Error('Native resources were not prepared');
        if((protocol?.confirmCropMotion||protocol?.confirmCarryStop||protocol?.confirmFarmStop)&&typeof preparedResources.commitAndWaitForSubmission!=='function')
          throw Error('Native motion lacks submission confirmation');
        if(protocol?.preparedFrameRequired&&!preparedResources.preparedWorldBoundary)throw Error('Native gate requires a retained prepared command packet');
        if(replaced())return outcome('control-replaced');
        if(protocol?.deferred){
          if(!sameTemplate(preparedResources[templateField],preparedMotionTemplate))throw Error('Native resume lacks its retained deferred template');
          if(!worldUnchanged()||!protocol.retained(nativeSession,ticket))return outcome('stale');
        }else if((protocol?protocol.snapshot(nativeSession,ticket):wasm.spatial_world_proposal_resource_snapshot(nativeSession,ticket))!==1)return outcome('stale');
      }
      const preparedWorldBoundary=copyNativeWorldBoundary(preparedResources?.preparedWorldBoundary??null);
      if(preparedWorldBoundary&&(preparedWorldBoundary.authorityEpoch!==owner||preparedWorldBoundary.nativeSession!==nativeSession||preparedWorldBoundary.ticket!==ticket||preparedWorldBoundary.effectiveTime!==time))throw Error('Prepared command packet names a different native mutation');
      if(source?.waitForMutationOpportunity)await source.waitForMutationOpportunity({signal:preparationController.signal,preparedWorldBoundary});
      if(replaced())return outcome('control-replaced');
      if(preparationController.signal.aborted||preparedResources&&preparedResources.valid()!==true)throw Error('Native prepared resources became stale');
      // A concurrent intent may retire while Draw waits for an opportunity.
      // Recheck each deferred proposal's own dependencies before fencing.
      if(protocol?.deferred&&(!worldUnchanged()||!protocol.retained(nativeSession,ticket)))return outcome('stale');
      const quiescence=protocol?.deferred&&source?source.status():{sentSequence:sequence,sentTime:time,clockSequence};
      const preparedShieldCropExpiry=protocol?.preparedShieldCropExpiry,preparedWorkdayShield=protocol?.preparedWorkdayShield;
      if(!detached&&preparedWorkdayShield&&!sameWorkday(preparedWorkdayShield,preparedResources.preparedWorkdayShield))throw Error("Missing workday Shield resource READY");
      if(source)receipt=await source.quiesceGpuForMutation(preparedWorldBoundary?{preparedWorldBoundary,
        ...(preparedMotionTemplate?{[templateField]:preparedMotionTemplate}:{}),...(preparedWorkdayShield?{preparedWorkdayShield}:{}),...(preparedShieldCropExpiry?{preparedShieldCropExpiry}:{})}:undefined);
      let consumed=false,commitWindowOpen=true;
      const consumeCommit=()=>{
        if(!commitWindowOpen||consumed)throw Error('Native command commit already consumed or retired');
        consumed=true;
        try{
          if(preparationController.signal.aborted)throw new DOMException('Native command preparation cancelled','AbortError');
          const current=source?.status();
      if(replaced()||current&&(current.session!==control.session||current.authorityEpoch!==owner))
        answer=outcome('control-replaced');
      else if(!detached&&(receipt.authorityEpoch!==owner||receipt.session!==control.session||receipt.sequence!==quiescence.sentSequence||
         receipt.effectiveTime!==quiescence.sentTime||receipt.clockSequence!==quiescence.clockSequence||!Number.isSafeInteger(receipt.holdId)||receipt.holdId<1||
         preparedWorldBoundary&&(!sameNativeWorldBoundary(receipt.preparedWorldBoundary,preparedWorldBoundary)||!Number.isSafeInteger(receipt.preparedFrameSequence)||receipt.preparedFrameSequence<1)||
         preparedShieldCropExpiry&&!sameNativeShieldCropExpiry(preparedShieldCropExpiry,receipt.preparedShieldCropExpiry)||
         (shieldExpiryRequiresSubmission(preparedWorkdayShield)||protocol?.confirmFarmStop)&&receipt.preparedFrameSequence!==preparedResources.preparedFrameSequence||
         motion.receiptCompatible&&motion.receiptCompatible(receipt,preparedMotionTemplate)!==true))
        answer=outcome('invalid-receipt');
      else{
        if(preparationController.signal.aborted||preparedResources&&preparedResources.valid()!==true)throw Error('Native prepared resources became stale');
        if(protocol?.deferred){
          if(!worldUnchanged())stopCommit('stale');
          // A clock can advance during the drain. A new intent transition may
          // require another actor's graphical resources and cannot borrow it.
          if(nativeCausalClock()?.intentSequence!==quiescence.sentSequence)stopCommit('resources-changed');
          const fresh=protocol.revalidate(nativeSession,ticket);
          if(fresh.status!=='revalidated')stopCommit(fresh.status);
          [nativeSession,ticket,sequence,time,clockSequence]=Array.from(new Float64Array(wasm.memory.buffer,protocol.ticketPtr(),6));
          if(!motion.compatible(fresh.timeTranslation))stopCommit('resources-changed',{timeTranslation:fresh.timeTranslation});
          motionReferences=Object.freeze([fromProposal(fresh.proposal)]);
        }
        commitAttempted=true;
        const committed=commit(value=>{physicalCommitted=true;committedValue=value??{};
          commitWorldBoundary(copyNativeWorldBoundary({version:1,authorityEpoch:owner,nativeSession,ticket,effectiveTime:preparedWorkdayShield?workdayShieldEnd(preparedWorkdayShield):time}));
        },nativeSession,ticket,sequence,time,clockSequence);
        if(committed.status===1&&!physicalCommitted)throw Error('Native mutation returned without a commit marker');
        if(committed.status===1)for(const reference of suspendedBodies){
          const actual=nativeSuspendedGateRoute(reference.nativeRoute.actorId),handle=actual?.resumeHandle,old=reference.nativeRoute.routeHandle;
          if(!actual||actual.actorId!==reference.nativeRoute.actorId||actual.bodyId!==reference.bodyId||actual.suspendedAt!==reference.suspendedAt||handle.authorityEpoch!==old.authorityEpoch||handle.session!==old.session||handle.slot!==old.slot||handle.generation!==reference.resumeGeneration)throw Error('Committed native body differs from its proposed suspension');
        }
        if(committed.status===1)motionRoutes=Object.freeze(motionReferences.map(reference=>
          motion.attest(native,reference,preparedMotionTemplate,protocol)));
        if(committed.status===1&&committed.value.acquiredWorkdayShield)committedValue=committed.value;
        if(committed.status===1&&preparedResources){
          const data={worldBoundary:nativeWorldBoundary(),resources:committed.value.resources,...(committed.value.acquiredWorkdayShield?{acquiredWorkdayShield:committed.value.acquiredWorkdayShield}:{}),...(preparedMotionTemplate?{[bindingField]:motionRoutes[0]}:{})};
          if(protocol?.confirmCropMotion||protocol?.confirmCarryStop||protocol?.confirmFarmStop||shieldExpiryRequiresSubmission(preparedWorkdayShield)){
            submission=preparedResources.commitAndWaitForSubmission(data);
            submission.catch(()=>{});
          }else if(preparedResources.commit(data)!==true)throw Error('Native prepared resources were not retained for publication');
        }
        answer=committed.status===1?outcome('committed',{...committed.value,receipt,worldBoundary:nativeWorldBoundary(),...(motion.projectedStop?{[bindingField]:motionRoutes[0]}:{}),...(protocol?.deferred?{timeTranslation:protocol.timeTranslation()}:{})}):
          outcome(committed.status===-2?'stale':committed.status===-3?'invalid-receipt':committed.status===-6?'blocked':'stale');
      }
        }catch(error){commitFailed=commitAttempted;answer=stoppedCommit!==null&&error===stoppedCommit?stoppedCommit:outcome(physicalCommitted?'committed-control-failed':'control-failed',{...committedValue,error:String(error?.message??error)});}
        if(protocol?.atCommitBoundary)finalizeAdmission();
        return answer;
      };
      try{
        if(protocol?.atCommitBoundary){
          let rejectWaiting;const interrupted=new Promise((resolve,reject)=>{rejectWaiting=()=>{if(!consumed)reject(new DOMException('Native command preparation cancelled','AbortError'));};});interrupted.catch(()=>{});
          preparationController.signal.addEventListener('abort',rejectWaiting,{once:true});
          try{
            if(preparationController.signal.aborted)rejectWaiting();
            await Promise.race([Promise.resolve().then(()=>protocol.atCommitBoundary(consumeCommit,{signal:preparationController.signal})),interrupted]);
            if(!consumed)throw Error('Native command boundary returned without consumption');
          }finally{preparationController.signal.removeEventListener('abort',rejectWaiting);}
        }else consumeCommit();
      }finally{commitWindowOpen=false;}
    }catch(error){commitFailed=commitAttempted;answer=stoppedCommit!==null&&error===stoppedCommit?stoppedCommit:outcome(physicalCommitted?'committed-control-failed':'control-failed',{...committedValue,error:String(error?.message??error)});}
    finally{finalizeAdmission();}
    if(submission){
      if((protocol?.confirmCarryStop||shieldExpiryRequiresSubmission(committedValue.acquiredWorkdayShield?.prepared))&&answer.status==='committed')
        return {...answer,submitted:submission.finally(cleanupPreparation)};
      try{if(answer.status==='committed')await submission;}
      catch(error){answer=outcome('committed-control-failed',{...committedValue,error:String(error?.message??error)});}
      finally{cleanupPreparation();}
    }
    return answer;
  };
}
