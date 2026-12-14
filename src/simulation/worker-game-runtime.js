import {copyPublication} from './confirmed-snapshot-handoff.js';
import {validateAuthorityRecoveryPublication} from './authority-recovery-publication.js';
import {validAuthorityDispatchTicket} from './authority-dispatch-fence.js';
import {validateTutorialUpdateStatus} from '../tutorial/update-status.js';
import {copyNativeWorldBoundary,copyPublishedNativeWorldBoundary,sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {copyNativeHomeArrivalAttestation} from '../world/native-home-arrival.js';
import {MAX_COLD_RAID_CHUNK_BATCH} from '../world/raid-entry-residency.js';
// Coordinates one authoritative Worker with a presentation-only WorldScene.
// Its timer is independent of rendering; it never advances the game locally.
export function createWorkerGameRuntime({client,world,session,stepSeconds=.05,nightFastForward=true,captureClockSegments=false,maxCommands=128,controlReserve=8,maxBatchSteps=1,batchWindowSteps=1,diagnostics=false,startupCommand=null,startupSuspended=false,now=()=>performance.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),onError=()=>{},onConfirmedEvents=null,onConfirmedState=null,onPresentationError=onError,canDispatch=()=>true,canDispatchChunks=()=>true,acceptNativeRecoveryCut=null,onAuthorityPublication=null}){
 if(!client?.ready||typeof client.submit!=='function'||typeof world?.createConfirmedReceiver!=='function'||typeof canDispatch!=='function'||typeof canDispatchChunks!=='function'||typeof session!=='string'||!session||!Number.isFinite(stepSeconds)||stepSeconds<=0||stepSeconds>1||typeof nightFastForward!=='boolean'||typeof captureClockSegments!=='boolean'||!Number.isSafeInteger(maxCommands)||maxCommands<1||!Number.isSafeInteger(controlReserve)||controlReserve<1||!Number.isSafeInteger(maxBatchSteps)||maxBatchSteps<1||maxBatchSteps>256||!Number.isSafeInteger(batchWindowSteps)||batchWindowSteps<1||batchWindowSteps>maxBatchSteps||batchWindowSteps>1&&batchWindowSteps*stepSeconds>.25)throw TypeError('Invalid worker game runtime');
 if(onAuthorityPublication!==null&&typeof onAuthorityPublication!=='function')throw TypeError('Invalid authority publication observer');
 if(typeof startupSuspended!=='boolean')throw TypeError('Invalid startup clock policy');
 if(startupCommand!==null&&(!['pause','resume'].includes(startupCommand?.kind)||startupCommand.reason!=='hidden'||Object.keys(startupCommand).length!==2))throw TypeError('Invalid startup visibility command');
 if(onConfirmedEvents!==null&&typeof onConfirmedEvents!=='function'||onConfirmedState!==null&&typeof onConfirmedState!=='function'||typeof onPresentationError!=='function')throw TypeError('Invalid confirmed event handler');
 const receiver=world.createConfirmedReceiver(session),queue=[],pendingChunks=new Set(),completedKinds=diagnostics?Object.create(null):null;let starting=false,running=false,closed=false,clockArmed=!startupSuspended,clockCaptureSuspended=false,pausedQuiescent=false,fault=null,busy=false,activeItem=null,activeSteps=0,timer=null,last=null,fraction=0,fast=nightFastForward,confirmed=null,lastAttackDiagnostic=null;
 function fail(error){if(fault||closed)return;fault=error instanceof Error?error:Error(String(error));running=false;if(timer!==null)cancel(timer);timer=null;if(activeItem?.kind==='command')activeItem.reject(fault);for(const item of queue)if(item.kind==='command'||item.kind==='barrier')item.reject(fault);queue.length=0;try{onError(fault);}catch{}client.dispose();}
 function enqueueElapsed(at){
  if(!Number.isFinite(at)||last!==null&&at<last)throw RangeError('Runtime clock must be monotonic');
  if(last!==null){const total=fraction+(at-last)/1000,steps=Math.floor((total+1e-10)/stepSeconds);if(!Number.isSafeInteger(steps))throw RangeError('Runtime clock overflow');fraction=Math.max(0,total-steps*stepSeconds);if(steps){const previous=queue.at(-1);if(previous?.kind==='steps'&&previous.seconds===undefined&&previous.fast===fast){previous.count+=steps;if(!Number.isSafeInteger(previous.count))throw RangeError('Runtime backlog overflow');}else queue.push({kind:'steps',count:steps,fast});}}
  last=at;
 }
 function addDemands(result,placementRegions=[]){
  const missing=result.residency?.missing;if(!Array.isArray(missing))throw TypeError('Missing authority residency');
  const add=[];for(const key of [...placementRegions,...missing]){if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))throw TypeError('Invalid authority residency');if(!pendingChunks.has(key)){pendingChunks.add(key);add.push({kind:'chunk',key});}}
  if(result.residency.coldWaveBatch===true&&!placementRegions.length&&add.length===missing.length&&
     add.length>1&&add.length<=MAX_COLD_RAID_CHUNK_BATCH){
   queue.unshift({kind:'chunks',keys:add.map(({key})=>key)});return;
  }
  queue.unshift(...add);
 }
 function pump(){
  if(!running||busy||closed||fault||!queue.length)return;
  // An earlier residency request also holds clock steps that depend on it.
  // Foreground commands can finish the proposal that is delaying the request.
  const waitingPlacement=item=>item.placementTerrainRetry==='owner'||!!item.placementRegions;
  const needsTerrain=item=>item.kind==='chunk'||item.kind==='chunks'||waitingPlacement(item);
  let index=0;
  if(needsTerrain(queue[0])&&!canDispatchChunks()){
   const preservePlacementOrder=queue.some(waitingPlacement);
   index=queue.findIndex(item=>item.kind==='barrier'||item.kind==='command'&&!needsTerrain(item)&&
     (!preservePlacementOrder||item.nativeTerrainOwner));
  }
  if(index<0)return;
  const item=queue[index];if(item.kind==='barrier'){queue.splice(index,1);item.resolve();return;}const planned=item.kind==='steps'?Math.min(item.count,maxBatchSteps):0,command=item.kind==='steps'?{kind:'advance',seconds:item.seconds??stepSeconds,nightFastForward:item.fast,...(captureClockSegments?{captureClockSegments:true}:{}),...(planned>1?{steps:planned}:{})}:item.kind==='chunk'?{kind:'addChunk',key:item.key}:item.kind==='chunks'?{kind:'addChunks',keys:item.keys}:item.command;
  if(item.recoveryNeeded&&!item.recoveryNeeded()){
   queue.splice(index,1);item.resolve();pump();return;
  }
  if(!item.recoverySnapshot&&!canDispatch(command))return;
   if(item.kind==='steps'){item.count-=planned;if(!item.count)queue.splice(index,1);}else{queue.splice(index,1);delete item.undispatchedHostId;}
  let request;try{request=item.liveScene?client.submit(command,item.liveScene.authority):client.submit(command);if(!request.accepted)throw request.error??Error('Worker command not admitted: '+request.reason);busy=true;activeItem=item;activeSteps=planned;}
  catch(error){if(item.kind==='command')item.reject(error);fail(error);return;}
  request.result.then(result=>{
   if(closed||fault)return;
   if(result.tutorialUpdate!==undefined)validateTutorialUpdateStatus(result.tutorialUpdate);
   const plantWait=result.plantPlacementRegions!==undefined||result.plantTerrainRetry!==undefined;
   const villageWait=result.villagePlacementRegions!==undefined||result.villageTerrainRetry!==undefined;
   if(plantWait&&command.kind!=='plant'||villageWait&&command.kind!=='foundVillage')throw Error('Unexpected placement terrain wait');
   const placementRegions=plantWait?result.plantPlacementRegions:result.villagePlacementRegions;
   const placementRetry=plantWait?result.plantTerrainRetry:result.villageTerrainRetry;
   if(placementRetry!==undefined){
    if(item.kind!=='command'||result.value!==null||result.unchanged||
       placementRegions!==undefined||!['owner','projection'].includes(placementRetry)||
       placementRetry==='owner'&&item.placementTerrainRetry==='owner'&&canDispatchChunks())
     throw Error('Invalid placement terrain retry');
    item.placementTerrainRetry=placementRetry;
    delete result.plantTerrainRetry;delete result.villageTerrainRetry;
   }
   if(placementRegions!==undefined){
    if(item.kind!=='command'||result.value!==null||result.unchanged||
       !Array.isArray(placementRegions)||!placementRegions.length||new Set(placementRegions).size!==placementRegions.length)
     throw Error('Invalid placement terrain wait');
    const previous=item.placementRegions??new Set();
    if(placementRegions.some(key=>previous.has(key))||previous.size+placementRegions.length>64)
     throw Error('Placement terrain wait did not make progress');
    for(const key of placementRegions)previous.add(key);
    item.placementRegions=previous;
    delete result.plantPlacementRegions;delete result.villagePlacementRegions;
   }
   const placementDeferred=placementRegions!==undefined||placementRetry!==undefined;
   const cropWaveCut=result.cropWaveRecoveryCut;
   const retryCropCommand=cropWaveCut?.retryCommand===true;
   const deferredChunk=result.deferredTerrainChunk;
   if(deferredChunk!==undefined){
    if(item.kind!=='chunk'||deferredChunk!==item.key||result.value!==false||result.unchanged===true)
     throw Error('Invalid deferred terrain demand');
    delete result.deferredTerrainChunk;
   }
   const deferredBatch=result.deferredTerrainBatch;
   if(deferredBatch!==undefined){
    if(item.kind!=='chunks'||deferredBatch!==true||result.value!==false||result.unchanged===true)
     throw Error('Invalid deferred terrain batch');
    delete result.deferredTerrainBatch;
   }else if(item.kind==='chunks'&&!retryCropCommand&&(result.value!==true||result.unchanged===true||
      item.keys.some(key=>result.residency?.missing?.includes(key))))throw Error('Incomplete terrain batch');
   const pendingRuin=result.pendingRuinRecoveryCut!==undefined,carryRaid=result.carryRaidRecoveryCut!==undefined;
   const cut=carryRaid?result.carryRaidRecoveryCut:pendingRuin?result.pendingRuinRecoveryCut:result.encounterRecoveryCut,motion=result.centerMotionPublication;
   const gateMotionCut=result.gateMotionRecoveryCut;
   const openingHomeCut=result.pendingFlightRecoveryCut;
   const nightHomeCut=result.nightHomeRecoveryCut;
   const strikeEndpointCut=result.strikeEndpointRecoveryCut;
   const taskCut=result.taskRecoveryCut;
   if(carryRaid&&(pendingRuin||result.encounterRecoveryCut!==undefined)||pendingRuin&&result.encounterRecoveryCut!==undefined||cropWaveCut!==undefined&&(cut!==undefined||motion!==undefined)||
      gateMotionCut!==undefined&&(cut!==undefined||motion!==undefined||cropWaveCut!==undefined)||
      openingHomeCut!==undefined&&(cut!==undefined||motion!==undefined||cropWaveCut!==undefined||gateMotionCut!==undefined)||
      nightHomeCut!==undefined&&(cut!==undefined||motion!==undefined||cropWaveCut!==undefined||gateMotionCut!==undefined||openingHomeCut!==undefined)||
      strikeEndpointCut!==undefined&&[cut,motion,cropWaveCut,gateMotionCut,openingHomeCut,nightHomeCut].some(value=>value!==undefined)||
      (taskCut!==undefined||item.recoverySnapshot==='task')&&[cut,motion,cropWaveCut,gateMotionCut,openingHomeCut,nightHomeCut,strikeEndpointCut].some(value=>value!==undefined))
    throw Error('Conflicting native advance recovery cuts');
   const demand=result.motionDemand;
   if(demand!==undefined){
    if(item.kind!=='steps'||!demand||!/^animal-[1-9]\d*$/.test(demand.actorId)||
       !Number.isSafeInteger(demand.requestSequence)||demand.requestSequence<1||
       !Number.isFinite(demand.at)||demand.at!==result.elapsed||result.unchanged||
       !Number.isSafeInteger(result.stepsExecuted)||result.stepsExecuted<1||result.stepsExecuted>=planned||
       [cut,motion,cropWaveCut,gateMotionCut,openingHomeCut,nightHomeCut,strikeEndpointCut,taskCut].some(value=>value!==undefined))
      throw Error('Invalid motion demand at batch boundary');
    delete result.motionDemand;
   }
   if(motion!==undefined){
    const boundary=copyNativeWorldBoundary(motion?.worldBoundary),remaining=motion?.remainingSeconds,done=result.stepsExecuted;
    const ruin=motion?.kind===4,wallRuin=motion?.kind===2,shieldExpiry=ruin&&motion.phase==='shield-expiry';
    const resource=result.nativeWorldResources?.length===1?result.nativeWorldResources[0]:null;
    const wallReceipt=wallRuin&&resource?.kind===2?resource:null;
    const expiredShield=shieldExpiry&&resource?.kind===4?resource.nativeShield?.spell:null;
    const wallReference=wallReceipt?.nativeBarrierAdditionBinding?.reference,tail=motion?.substepTailSeconds;
    const restoredHome=motion?.kind===18,flightStop=motion?.kind===24;
    const farmReturn=motion?.kind===23;
    const spawn=flightStop&&motion.phase==='spawn';
    const nightHome=motion?.kind===19;
    const gateHome=nightHome&&motion.phase==='gate-retired';
    const retirement=nightHome&&(motion.phase==='retired'||gateHome)?copyNativeHomeArrivalAttestation(motion.retirement):null;
    const actor=Number.isSafeInteger(motion?.actorId)&&motion.actorId>0;
    const strikeEndpoint=motion?.kind===27&&motion.phase==='endpoint';
    const farmBirth=[18,26,27].includes(motion?.kind)&&motion.phase==='farm-birth';
    const strikeSuccessor=motion?.kind===26&&motion.phase==='successor';
    const successorAcquired=motion?.kind===26&&motion.phase==='successor-acquired';
    const attack=motion?.kind===27&&!strikeEndpoint&&!farmBirth?Number.isSafeInteger(motion.attackId)&&motion.attackId>0:motion?.attackId===undefined;
    if(item.kind!=='steps'||motion?.version!==1||![2,4,18,19,23,24,26,27].includes(motion.kind)||!attack||
       !boundary||!Number.isFinite(result.elapsed)||boundary.effectiveTime>result.elapsed||!Number.isSafeInteger(done)||
       !Number.isFinite(remaining)||remaining>command.seconds||result.unchanged||cut!==undefined||
       tail!==undefined&&(!(wallReference?.collapse||expiredShield||gateHome||nightHome&&motion.phase==='endpoint'||strikeEndpoint)||!Number.isFinite(tail)||tail<=1e-9||tail>remaining||tail>.020000001)||
       restoredHome&&!farmBirth&&(done!==0||remaining!==command.seconds||boundary.effectiveTime!==result.elapsed)||
       (ruin||wallRuin?motion.actorId!==undefined||boundary.effectiveTime!==result.elapsed||remaining<0||remaining>=command.seconds||
         done<(remaining?0:1)||done>planned-(remaining?1:0)||!Array.isArray(result.nativeWorldResources)||
         (wallRuin?wallReference?.collapse?.end!==boundary.effectiveTime||!sameNativeWorldBoundary(copyPublishedNativeWorldBoundary(result),boundary):
           shieldExpiry?!expiredShield||expiredShield.remaining>1e-9||!sameNativeWorldBoundary(copyPublishedNativeWorldBoundary(result),boundary):
           !result.nativeWorldResources.some(resource=>resource.kind===4&&sameNativeWorldBoundary(resource.worldBoundary,boundary)&&
             sameNativeWorldBoundary(resource.nativeCenterRuin?.acquired,boundary))):
         nightHome?!actor||remaining<0||done<(remaining?0:1)||done>planned-(remaining?1:0)||
           (retirement?(gateHome?remaining<=0||!retirement.reference.sourceHome.reference.sourceRequest?.raidSpawnSequence:
             done!==0||remaining!==command.seconds)||boundary.effectiveTime!==result.elapsed||
             retirement.reference.actorId!==motion.actorId||!sameNativeWorldBoundary(retirement.reference.worldBoundary,boundary):
             motion.phase!=='endpoint'||motion.retirement!==undefined):
         farmReturn?!actor||remaining<0||done<(remaining?0:1)||done>planned-(remaining?1:0)||
           !result.events?.some(event=>event.type==='RaidEnded'&&event.simulationTime===result.elapsed):
         flightStop?!actor||remaining<0||done<(remaining?0:1)||done>planned-(remaining?1:0)||
           (spawn?!result.events?.some(event=>event.type==='RaidSpawned'&&event.simulationTime===result.elapsed):
             motion.phase!=='stopped'||done!==0||remaining!==command.seconds||boundary.effectiveTime!==result.elapsed):
         strikeEndpoint||strikeSuccessor||farmBirth?!actor||motion.at!==result.elapsed||remaining<0||done<(remaining?0:1)||done>planned-(remaining?1:0)||
           result.nativeWorldResources?.length&&!sameNativeWorldBoundary(copyPublishedNativeWorldBoundary(result),boundary):
         successorAcquired?!actor||done!==0||remaining!==command.seconds||boundary.effectiveTime!==result.elapsed:
         !actor||done<0||done>=planned||remaining<=0))
     throw Error(wallRuin?'Invalid wall ruin publication boundary':'Invalid center motion publication boundary');
    if(remaining===command.seconds)queue.unshift({kind:'steps',count:planned-done,seconds:item.seconds,fast:item.fast});
    else{
     const full=planned-done-(remaining?1:0);
     if(full)queue.unshift({kind:'steps',count:full,seconds:item.seconds,fast:item.fast});
     if(tail!==undefined){
      if(remaining-tail>1e-9)queue.unshift({kind:'steps',count:1,seconds:remaining-tail,fast:item.fast});
      queue.unshift({kind:'steps',count:1,seconds:tail,fast:item.fast});
     }else if(remaining)queue.unshift({kind:'steps',count:1,seconds:remaining,fast:item.fast});
    }
    delete result.centerMotionPublication;
   }else if(cut!==undefined){
    const boundary=copyNativeWorldBoundary(cut?.worldBoundary),remaining=cut?.remainingSeconds,done=result.stepsExecuted;
    const substep=cut?.substepRemainingSeconds;
    const coldRefuge=pendingRuin&&cut?.coldRefuge===true&&boundary===null&&copyPublishedNativeWorldBoundary(result)===null;
    if(item.kind!=='steps'||cut?.version!==1||!Number.isSafeInteger(cut.holdId)||cut.holdId<1||
       !boundary&&!coldRefuge||cut.coldRefuge!==undefined&&!coldRefuge||!Number.isFinite(result.elapsed)||!Number.isFinite(remaining)||
       substep!==undefined&&(!pendingRuin||!Number.isFinite(substep)||substep<=1e-9||
         substep>.020000001||substep>=remaining||remaining===command.seconds)||
       (carryRaid?cut.at!==result.elapsed||boundary.effectiveTime>cut.at||remaining<0||remaining>command.seconds:
        pendingRuin?boundary?.effectiveTime>result.elapsed||remaining<=0||remaining>command.seconds:
        boundary.effectiveTime!==result.elapsed||remaining<0||remaining>=command.seconds)||
       !Number.isSafeInteger(done)||done<(remaining?0:1)||done>planned-(remaining?1:0)||result.unchanged||
       acceptNativeRecoveryCut?.(cut,result.sequence)!==true)
      throw Error('Invalid native advance recovery cut');
    if(remaining===command.seconds)queue.unshift({kind:'steps',count:planned-done,seconds:item.seconds,fast:item.fast});
    else{
     const full=planned-done-(remaining?1:0);
     if(full)queue.unshift({kind:'steps',count:full,seconds:item.seconds,fast:item.fast});
     if(substep!==undefined){
      queue.unshift({kind:'steps',count:1,seconds:remaining-substep,fast:item.fast});
      queue.unshift({kind:'steps',count:1,seconds:substep,fast:item.fast});
     }else if(remaining)queue.unshift({kind:'steps',count:1,seconds:remaining,fast:item.fast});
    }
    delete result[carryRaid?'carryRaidRecoveryCut':pendingRuin?'pendingRuinRecoveryCut':'encounterRecoveryCut'];
   }else if(cropWaveCut!==undefined||gateMotionCut!==undefined||openingHomeCut!==undefined||nightHomeCut!==undefined||strikeEndpointCut!==undefined){
    const cut=cropWaveCut??gateMotionCut??openingHomeCut??nightHomeCut??strikeEndpointCut,boundary=copyNativeWorldBoundary(cut?.worldBoundary);
    const snapshot=cropWaveCut!==undefined&&item.recoverySnapshot==='crop'&&command.nativeCropLossHold===cut?.holdId;
    const deferred=retryCropCommand&&!item.recoverySnapshot&&item.kind!=='steps'&&!placementDeferred&&result.value===null;
    const pendingCrop=cropWaveCut?.pendingAt!==undefined;
    const pending=pendingCrop||openingHomeCut!==undefined||nightHomeCut!==undefined||strikeEndpointCut!==undefined||gateMotionCut!==undefined&&cut?.pendingAt!==undefined;
    if((!snapshot&&!deferred&&item.kind!=='steps')||cut?.retryCommand!==undefined&&!deferred||
       cut?.version!==1||!Number.isSafeInteger(cut.holdId)||cut.holdId<1||
       pendingCrop&&(snapshot||deferred||result.events?.length)||
       (pendingCrop||openingHomeCut!==undefined)&&cut.worldBoundary!==null&&!boundary||
       (nightHomeCut!==undefined||strikeEndpointCut!==undefined)&&(!boundary||result.events?.length)||
       (pending?!Number.isFinite(cut.pendingAt)||cut.pendingAt<0||cut.pendingAt!==result.elapsed||boundary&&boundary.effectiveTime>cut.pendingAt:
        !boundary||boundary.effectiveTime!==result.elapsed)||result.unchanged||
       (snapshot||deferred?cut.remainingSeconds!==0||result.stepsExecuted!==undefined:
        cut.remainingSeconds!==command.seconds||(command.steps===undefined?result.stepsExecuted!==undefined:result.stepsExecuted!==0))||
       acceptNativeRecoveryCut?.(cut,result.sequence)!==true)
      throw Error(nightHomeCut!==undefined?'Invalid night Home loss publication':openingHomeCut!==undefined?'Invalid opening Home loss publication':
        gateMotionCut===undefined?'Invalid acquired crop loss publication':'Invalid closing gate loss publication');
    if(!snapshot)queue.splice(queue[0]?.recoverySnapshot?1:0,0,
     deferred?item:{kind:'steps',count:planned,seconds:item.seconds,fast:item.fast});
    delete result[strikeEndpointCut!==undefined?'strikeEndpointRecoveryCut':nightHomeCut!==undefined?'nightHomeRecoveryCut':
      openingHomeCut!==undefined?'pendingFlightRecoveryCut':gateMotionCut!==undefined?'gateMotionRecoveryCut':'cropWaveRecoveryCut'];
   }else if(taskCut!==undefined||item.recoverySnapshot==='task'){
    const boundary=copyNativeWorldBoundary(taskCut?.worldBoundary);
    if(item.recoverySnapshot!=='task'||command.kind!=='snapshot'||taskCut?.version!==1||
       taskCut.holdId!==command.nativeTaskLossHold||!boundary||boundary.effectiveTime!==result.elapsed||
       result.unchanged||result.stepsExecuted!==undefined||acceptNativeRecoveryCut?.(taskCut,result.sequence)!==true)
      throw Error('Invalid acquired Task loss publication');
    delete result.taskRecoveryCut;
   }else if(item.recoverySnapshot==='crop'){
    throw Error('Missing acquired crop loss publication');
   }else if(planned>1&&(!Number.isSafeInteger(result.stepsExecuted)||result.stepsExecuted<1||result.stepsExecuted>planned||result.stepsExecuted<planned&&demand===undefined&&!result.residency?.missing?.length)){
    throw Error('Invalid worker batch result');
   }
   const quiet=result.pausedQuiescent===true;if(result.pausedQuiescent!==undefined&&(result.pausedQuiescent!==true||!Array.isArray(result.pauses)||!result.pauses.length))throw TypeError('Invalid paused quiescence certificate');delete result.pausedQuiescent;if(result.unchanged===true&&command.kind!=='setNavigationView'&&!(command.kind==='advance'&&result.pausedAdvance===true))throw Error('Unexpected unchanged publication');
   const commandDeferred=placementDeferred||retryCropCommand;
   const meta=item.liveScene?{kind:'liveScene',presentationPort:item.liveScene.presentationPort}:retryCropCommand?{kind:'snapshot',backgroundView:false}:{kind:command.kind,backgroundView:item.backgroundView===true,
    ...(item.presentationInput===undefined||commandDeferred?{}:{presentationInput:item.presentationInput})};
   let publication=result;
   if(result.liveSnapshot!==undefined){
    const checkpoint=command.nativeAuthorityCheckpoint===true&&(command.kind==='snapshot'||command.kind==='pause'&&command.reason==='menu');
    if(!checkpoint||typeof result.liveSnapshot!=='string'||result.unchanged===true)
     throw Error('Unexpected live snapshot for native checkpoint');
    publication=copyPublication(result,{omit:['snapshot','liveSnapshot'],add:{snapshot:result.liveSnapshot}});
   }
   const dispatchTicket=result.hostedDispatchTicket;
   if(dispatchTicket!==undefined&&(!result.authorityRecovery||!validAuthorityDispatchTicket(dispatchTicket)))
    throw Error('Invalid authority dispatch ticket');
   if(result.authorityRecovery!==undefined){
    if(command.kind!=='advance'||result.unchanged===true)throw Error('Unexpected authority recovery receipt');
    const recovery=dispatchTicket===undefined?result.authorityRecovery:{...result.authorityRecovery,ticket:dispatchTicket};
    meta.authorityRecovery=validateAuthorityRecoveryPublication(recovery,publication,{allowLiveSnapshot:true});
    publication=copyPublication(publication,{omit:['authorityRecovery','hostedDispatchTicket']});
   }
   const accepted=publication.unchanged===true?receiver.acceptUnchanged(publication,meta):receiver.accept(publication,meta);if(!accepted.accepted)throw Error('Confirmed scene publication rejected: '+accepted.reason);
   if(motion===undefined&&cut===undefined&&cropWaveCut===undefined&&gateMotionCut===undefined&&openingHomeCut===undefined&&
      nightHomeCut===undefined&&strikeEndpointCut===undefined&&planned>1&&result.stepsExecuted<planned)
     queue.unshift({kind:'steps',count:planned-result.stepsExecuted,seconds:item.seconds,fast:item.fast});
   if(placementDeferred)queue.unshift(item);
   if(diagnostics&&!commandDeferred){const label=command.kind==='tutorialCommand'?`${command.kind}:${command.action}`:command.kind;completedKinds[label]=(completedKinds[label]??0)+1;if(result.diagnostics?.kind==='castAttack')lastAttackDiagnostic=result.diagnostics;}
   confirmed=publication;if(onConfirmedState)try{onConfirmedState(result.sequence);}catch(error){try{onPresentationError(error instanceof Error?error:Error(String(error)));}catch{}}if(onConfirmedEvents&&result.events?.length)try{onConfirmedEvents(result.events);}catch(error){try{onPresentationError(error instanceof Error?error:Error(String(error)));}catch{}}
   if(item.kind==='chunk'&&deferredChunk===undefined&&!retryCropCommand)pendingChunks.delete(item.key);
   if(item.kind==='chunks'&&!deferredBatch&&!retryCropCommand)for(const key of item.keys)pendingChunks.delete(key);
   addDemands(result,placementRegions);
   if(deferredChunk!==undefined)queue.unshift(item);
   if(deferredBatch)queue.unshift(...item.keys.map(key=>({kind:'chunk',key})));
   if(item.kind==='command'&&!commandDeferred)item.resolve(result);busy=false;activeItem=null;activeSteps=0;if(quiet&&!queue.some(queued=>queued.kind==='command')&&!pendingChunks.size)pausedQuiescent=true;
   if(dispatchTicket!==undefined)
    onAuthorityPublication?.(dispatchTicket,meta.authorityRecovery.running===true?publication:null,!queue.length&&!pendingChunks.size);
   pump();
  }).catch(error=>{busy=false;if(item.kind==='command')item.reject(error);activeItem=null;fail(error);});
 }
 function wake(){timer=null;if(!running||closed||fault)return;try{if(!clockCaptureSuspended&&!pausedQuiescent)enqueueElapsed(now());pump();if(running&&!closed&&!fault)timer=schedule(wake,stepSeconds*batchWindowSteps*1000);}catch(error){fail(error);}}
 async function start(){
  if(closed||fault||running||starting)throw Error('Worker runtime cannot start');starting=true;try{await client.ready;if(closed||fault)throw Error('Worker runtime closed before start');running=true;last=now();
   // The first publication supplies residency demand before the first tick.
   const initial=await submit(startupCommand??{kind:'snapshot'});if(closed||fault)throw fault??Error('Worker runtime closed');last=now();fraction=0;if(clockArmed)timer=schedule(wake,stepSeconds*batchWindowSteps*1000);return initial;
  }catch(error){fail(error);throw error;}finally{starting=false;}
 }
  function submit(command,{backgroundView=false,presentationInput=undefined,nativeTerrainOwner=false,hostCommandId=undefined,liveScene=null}={}){
  if(!running||closed||fault)return Promise.reject(fault??Error('Worker runtime is not running'));
  if(!command||typeof command!=='object'||Array.isArray(command)||['advance','addChunk','addChunks'].includes(command.kind))return Promise.reject(TypeError('Invalid external worker runtime command'));
  if(liveScene&&(command.kind!=='snapshot'||!liveScene.authority||!liveScene.presentationPort))return Promise.reject(TypeError('Invalid live scene snapshot'));
  if(typeof nativeTerrainOwner!=='boolean')return Promise.reject(TypeError('Invalid native terrain owner claim'));
  if(backgroundView&&command.kind!=='setNavigationView')return Promise.reject(TypeError('Invalid background view'));
   if(presentationInput!==undefined&&(!Number.isSafeInteger(presentationInput)||presentationInput<1||backgroundView))return Promise.reject(TypeError('Invalid presentation input'));
   if(hostCommandId!==undefined&&(!Number.isSafeInteger(hostCommandId)||hostCommandId<1||backgroundView||presentationInput!==undefined))return Promise.reject(TypeError('Invalid host command identity'));
  try{if(pausedQuiescent){pausedQuiescent=false;if(clockArmed&&!clockCaptureSuspended){const at=now();if(!Number.isFinite(at)||last!==null&&at<last)throw RangeError('Runtime clock must be monotonic');last=at;}}if(clockArmed&&!clockCaptureSuspended)enqueueElapsed(now());const captured=structuredClone(command),previous=queue.at(-1);
   // Only views with no intervening tick or command are observationally
   // equivalent to their last value. Never cross a simulation boundary.
   if(backgroundView&&previous?.kind==='command'&&previous.backgroundView){previous.command=captured;return previous.promise;}
    const count=queue.filter(item=>item.kind==='command'&&!item.liveScene).length,control=['pause','resume','snapshot'].includes(command.kind);if(count>=maxCommands+(control?controlReserve:0))return Promise.reject(Error('Worker runtime command queue is full'));let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});queue.push({kind:'command',command:captured,resolve,reject,backgroundView,presentationInput,nativeTerrainOwner,promise,liveScene,...(hostCommandId===undefined?{}:{undispatchedHostId:hostCommandId})});pump();return promise;
  }catch(error){fail(error);return Promise.reject(error);}
  }
  // A retried placement has already crossed the authority boundary and is not certified here.
  function discardUndispatchedHostCommands(error){
   const discarded=[];
   for(let i=queue.length-1;i>=0;i--){
    if(queue[i].undispatchedHostId===undefined)continue;
    const [item]=queue.splice(i,1);
    discarded.push(item.undispatchedHostId);
    item.reject(error);
   }
   return discarded.reverse();
  }
 function cancelQueuedNativeStructureCommand(command,error){
  const index=queue.findIndex(item=>item.kind==='command'&&item.nativeTerrainOwner&&
    item.command.kind===command.kind&&item.command.id===command.id&&item.command.targetId===command.targetId);
  if(index<0)return false;
  const [item]=queue.splice(index,1);item.reject(error);return true;
 }
 function queueBarrier({signal}={}){if(!running||closed||fault)return Promise.reject(fault??Error('Worker runtime is not running'));if(signal!==undefined&&typeof signal?.addEventListener!=='function')return Promise.reject(TypeError('Invalid barrier signal'));if(signal?.aborted)return Promise.reject(new DOMException('Queue barrier cancelled','AbortError'));return new Promise((resolve,reject)=>{let item;const cleanup=()=>signal?.removeEventListener('abort',abort),abort=()=>{const index=queue.indexOf(item);if(index>=0){queue.splice(index,1);cleanup();reject(new DOMException('Queue barrier cancelled','AbortError'));}};item={kind:'barrier',resolve(){cleanup();resolve();},reject(error){cleanup();reject(error);}};queue.push(item);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();else pump();});}
 function captureNativeLoss(holdId,kind,recoveryNeeded){
  if(!running||closed||fault||!Number.isSafeInteger(holdId)||holdId<1)
   return Promise.reject(fault??Error('Native recovery snapshot unavailable'));
  return new Promise((resolve,reject)=>{
   const field=kind==='task'?'nativeTaskLossHold':'nativeCropLossHold';
   queue.unshift({kind:'command',command:{kind:'snapshot',[field]:holdId},recoverySnapshot:kind,recoveryNeeded,resolve,reject});
   pump();
  });
 }
 return {discardUndispatchedHostCommands,cancelQueuedNativeStructureCommand,confirmedEventDelivery:onConfirmedEvents!==null,start,submit,queueBarrier,captureNativeCropLoss:(holdId,needed)=>captureNativeLoss(holdId,'crop',needed),captureNativeTaskLoss:holdId=>captureNativeLoss(holdId,'task'),hasPauseReason(reason){return !!confirmed?.pauses?.includes(reason);},canDispatchFarQuery(){return !queue.some(item=>item.kind!=='steps');},farQueryBlockers(){const counts={};for(const item of queue){if(item.kind==='steps')continue;const key=item.kind==='command'?(item.backgroundView?'background-view':item.command.kind):item.kind;counts[key]=(counts[key]??0)+1;}return counts;},activateClock(){if(!startupSuspended||clockArmed||!running||closed||fault)throw Error('Worker clock cannot activate');clockArmed=true;last=now();fraction=0;timer=schedule(wake,stepSeconds*batchWindowSteps*1000);},rejectQueuedCommands(error){if(!(error instanceof Error))throw TypeError('Expected command rejection error');for(let i=queue.length-1;i>=0;i--)if(queue[i].kind==='command'||queue[i].kind==='barrier'){const [item]=queue.splice(i,1);item.reject(error);}},resumeDispatch(){if(!closed&&!fault)pump();},suspendClockCapture(){if(!running||closed||fault)throw Error('Runtime clock unavailable');if(clockCaptureSuspended)return false;if(clockArmed&&!pausedQuiescent)enqueueElapsed(now());clockCaptureSuspended=true;return true;},resumeClockCapture(){if(!running||closed||fault)throw Error('Runtime clock unavailable');if(!clockCaptureSuspended)return false;const at=now();if(!Number.isFinite(at)||last!==null&&at<last)throw RangeError('Runtime clock must be monotonic');last=at;clockCaptureSuspended=false;return true;},setNightFastForward(value){if(typeof value!=='boolean'||!running||closed||fault)throw TypeError('Invalid runtime speed policy');if(clockArmed&&!clockCaptureSuspended&&!pausedQuiescent)enqueueElapsed(now());fast=value;pump();},status(){return {running,closed,fault:fault?.message??null,busy,...(clockCaptureSuspended?{clockCaptureSuspended:true}:{}),...(pausedQuiescent?{pausedQuiescent:true}:{}),queued:queue.length,pendingSteps:queue.reduce((sum,item)=>sum+(item.kind==='steps'?item.count:0),activeSteps),pendingChunks:pendingChunks.size,confirmedSequence:receiver.status().sequence,confirmedElapsed:receiver.status().lastElapsed,tutorialUpdate:confirmed?.tutorialUpdate??null,saveAvailable:confirmed?.saveAvailable??false,...(diagnostics?{lastAttackDiagnostic,completedKinds:{...completedKinds},queuedKinds:queue.reduce((counts,item)=>{const kind=item.kind==='command'?item.command.kind:item.kind;counts[kind]=(counts[kind]??0)+1;return counts;},{})}:{})};},dispose(){if(closed)return;closed=true;running=false;if(timer!==null)cancel(timer);timer=null;const error=Error('Worker runtime disposed');if(activeItem?.kind==='command')activeItem.reject(error);for(const item of queue)if(item.kind==='command'||item.kind==='barrier')item.reject(error);queue.length=0;client.dispose();}};
}
