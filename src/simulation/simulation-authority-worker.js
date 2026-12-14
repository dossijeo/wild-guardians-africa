import {createSimulationAuthority,authoritySnapshotFields} from './simulation-authority.js';
import {createAuthorityDispatchFence} from './authority-dispatch-fence.js';
import {createAuthorityResultSlot} from './authority-result-slot.js';
import {createAdvanceDrawClockBoundary,executeWithDrawClock} from './advance-draw-clock-boundary.js';
import {guardianImpactTime} from './guardian-timing.js';
import {decodePhysicsCheckpoint} from './physics-checkpoint-codec.js';
import {createTerrainPublication} from './terrain-publication.js';
import {bootstrapTerrainPublication} from './terrain-bootstrap-publication.js';
import {loadAuthoredCenterTemplates} from './authored-center-templates.js';
import {loadGuardianAuthoredMetadata} from './guardian-authored-metadata.js';
import {createMainSnapshotEncoder} from './main-thread-snapshot-transport.js';
import {createSceneMotionPublisher} from './scene-motion-publisher.js';
import wasmUrl from '../world/wild-engine/spatial-savanna.wasm?url';
let authority=null,initializing=false,session=null,dynamicPhysics=false,diagnostics=false,qaAttackDelayMs=0,qaPlantDelayMs=0,qaStructureDelayMs=0,terrainPublication=null,terrainJournalEnabled=false,terrainBootstrapEnabled=false,terrainHistory=null,recoverHistoricalTerrainFailures=false,fatalTerrainError=null,guardianBiome=null,guardianMetadata=null,guardianPlacementEnabled=false,nativeCheckpointsEnabled=false,guardianMetadataReady=null,resultEncoder=null,farVisualQueries=false;
let publishedFarRevision=null,dispatchFence=null,resultSlot=null;
let advanceDrawClock=null,motionViewer=null,executingCommand=false;
// The receipt never crosses a structured-clone boundary. Only the existing
// caller RPC identity names this one local producer suspension.
let nativeProductionHold=null,lastNativeProductionRequestId=0,lastNativeStructureRequestId=0;
// Publish a compact derived read view only when its native inputs change.
// Commands are acknowledged one at a time; the receiving replica coalesces
// revisions while busy. No simulation state is advanced by the read worker.
function publishFarVisualState(){
 if(!farVisualQueries)return;
 const revision=authority.farVisualRevision();
 if(revision===publishedFarRevision)return;
 const view=authority.captureFarVisualState();
 postMessage({kind:'farVisualSnapshot',session,...view});
 publishedFarRevision=revision;
}
function stageTerrain(chunk,capturedAt){if(terrainPublication)try{if(!terrainPublication.stage(chunk,capturedAt)&&terrainHistory)throw Error('Terrain history staging unavailable');}catch(error){terrainPublication.fail(error);if(terrainHistory){fatalTerrainError=error;throw error;}}}
function commitTerrain(sequence){if(terrainPublication)try{if(!terrainPublication.commit(sequence)&&(terrainJournalEnabled||terrainHistory))throw Error('Terrain journal publication unavailable');}catch(error){terrainPublication.fail(error);if(terrainHistory)fatalTerrainError=error;if(terrainJournalEnabled||terrainHistory)throw error;}}
function makeTerrainPublication(port,epoch,initialState=null){return createTerrainPublication({port,session,epoch,...(initialState?{initialState}:{}),...(terrainHistory?{retainRevisions:true,...terrainHistory,onPressure:(blocked,failure)=>{if(failure){fatalTerrainError=failure;postMessage({kind:'terrainHistoryFailure',session,message:String(failure.message??failure)});}else postMessage({kind:'terrainPressure',session,blocked});}}:{}),...(recoverHistoricalTerrainFailures?{onDetached:error=>postMessage({kind:'terrainHistoryDetached',session,message:String(error.message??error)})}:{}),...(terrainJournalEnabled?{onCommitted:(sequence,chunks,terrainManifest)=>{if(sequence>0)postMessage({kind:'terrainJournal',session,sequence,chunks,terrainManifest});}}:{})});}
function motionPublisher(port,workers){
 return createSceneMotionPublisher(port,{workers,canSample:()=>!executingCommand});
}
// A new viewer receives the resident regions and active programs at the
// snapshot publication. Nothing from this viewer is awaited by the clock.
function installLiveViewer({terrainPort,motionPort},sequence){
 let replacement;
 try{
  replacement=makeTerrainPublication(terrainPort,crypto.randomUUID());
  bootstrapTerrainPublication(authority,replacement,sequence);
  const viewer=motionPublisher(motionPort,true);
  terrainPublication?.dispose();
  motionViewer?.close();
  terrainPublication=replacement;
  motionViewer=viewer;
 }catch(error){
  replacement?.fail(error);
  try{motionPort.postMessage({kind:'motionError',message:String(error.message??error)});}catch{}
  motionPort.close();terrainPort.close();
 }
}
self.onmessage=async ({data})=>{
 try{
  if(data?.kind==='initialize'){
   if(authority||initializing)throw Error('Simulation authority already initialized');if(data.captureHistoricalEvents!==undefined&&typeof data.captureHistoricalEvents!=='boolean')throw TypeError('Invalid historical events option');if(data.observeWorldMotion!==undefined&&typeof data.observeWorldMotion!=='boolean')throw TypeError('Invalid world motion observation');if(data.farVisualQueries!==undefined&&typeof data.farVisualQueries!=='boolean')throw TypeError('Invalid far visual query option');farVisualQueries=data.farVisualQueries===true;if(data.mudPresentation!==undefined&&typeof data.mudPresentation!=='boolean')throw TypeError('Invalid mud presentation option');if(typeof data.session!=='string'||!data.session)throw TypeError('Invalid session');initializing=true;session=data.session;resultEncoder=data.incrementalPublications===true?createMainSnapshotEncoder():null;nativeCheckpointsEnabled=data.nativeAuthorityCheckpoints===true;terrainJournalEnabled=data.qaTerrainJournal===true;terrainBootstrapEnabled=data.allowTerrainBootstrap===true;diagnostics=data.diagnostics===true;if(import.meta.env.DEV&&Number.isFinite(data.qaAttackDelayMs))qaAttackDelayMs=Math.max(0,Math.min(10000,data.qaAttackDelayMs));if(import.meta.env.DEV&&Number.isFinite(data.qaPlantDelayMs))qaPlantDelayMs=Math.max(0,Math.min(10000,data.qaPlantDelayMs));if(import.meta.env.DEV&&Number.isFinite(data.qaStructureDelayMs))qaStructureDelayMs=Math.max(0,Math.min(10000,data.qaStructureDelayMs));
   const response=await fetch(wasmUrl);if(!response.ok)throw Error(`Wild Engine fetch failed: ${response.status}`);
   terrainHistory=data.terrainHistory??null;if(terrainHistory!==null&&(!terrainHistory||typeof terrainHistory!=='object'||Array.isArray(terrainHistory)||!['maxPending','maxRetainedBytes','maxBatchBytes','maxBatchRevisions'].every(key=>Number.isSafeInteger(terrainHistory[key])&&terrainHistory[key]>0)||Object.keys(terrainHistory).length!==4||!data.terrainPort&&!terrainBootstrapEnabled)||data.recoverHistoricalTerrainFailures!==undefined&&typeof data.recoverHistoricalTerrainFailures!=='boolean')throw TypeError('Invalid terrain history negotiation');recoverHistoricalTerrainFailures=data.recoverHistoricalTerrainFailures===true;if(recoverHistoricalTerrainFailures&&(!terrainHistory||!terrainJournalEnabled))throw TypeError('Terrain recovery requires history and journal');
   if(data.terrainPort)terrainPublication=makeTerrainPublication(data.terrainPort,crypto.randomUUID());
    const onTerrainChunk=stageTerrain,onNativeIntentControlError=error=>
      postMessage({kind:'nativeIntentControlFailure',session,message:String(error?.message??error)});
    dispatchFence=data.dispatchFence===undefined?null:createAuthorityDispatchFence(data.dispatchFence);
    if(data.authorityResultSlot!==undefined){
     if(!dispatchFence||!resultEncoder||data.runningAuthorityRecovery!==true)throw Error('Shared authority result slot unavailable');
      resultSlot=createAuthorityResultSlot(data.authorityResultSlot);
      advanceDrawClock=createAdvanceDrawClockBoundary();
    }
    const saved=JSON.parse(data.snapshot);guardianBiome=saved.biome;const checkpoint=data.physicsCheckpoint??(saved.workerPhysicsCheckpoint?decodePhysicsCheckpoint(saved.workerPhysicsCheckpoint):null),module=await WebAssembly.compile(await response.arrayBuffer());authority=createSimulationAuthority(module,data.snapshot,data.chunkKeys,{presentation:data.presentation,nativeWorkerLifecycle:data.nativeWorkerLifecycle===true,qualifyFarmFlee:import.meta.env.DEV&&data.qualifyFarmFlee===true,qualifyAnimalCrop:import.meta.env.DEV&&data.qualifyAnimalCrop===true,qualifyRaidEncounter:import.meta.env.DEV&&data.qualifyRaidEncounter===true,recoverEncounterLoss:terrainJournalEnabled&&terrainHistory!==null,qualifyRunningShield:import.meta.env.DEV&&data.qualifyRunningShield===true,qualifyShieldExpiry:import.meta.env.DEV&&data.qualifyShieldExpiry===true,nativeBootstrap:data.nativeBootstrap??null,raidWaitBindings:data.raidWaitBindings??null,navigationView:data.navigationView??null,compactViewAcks:data.compactViewAcks===true,compactPausedAcks:data.compactPausedAcks===true,compactPhysicsPoses:data.compactPhysicsPoses===true,checkpointRaidWaitsOnly:data.checkpointRaidWaitsOnly===true,compactPresentationPaths:data.compactPresentationPaths===true,prepareTransportSnapshots:data.incrementalPublications===true,pausedAuthorityRecovery:nativeCheckpointsEnabled,runningAuthorityRecovery:nativeCheckpointsEnabled&&data.runningAuthorityRecovery===true,beforeNativeProductionDispatch:dispatchFence?dispatchFence.admit:null,observeWorldMotion:data.observeWorldMotion===true,captureHistoricalEvents:data.captureHistoricalEvents===true,captureHyenaDiagnostics:data.captureHyenaDiagnostics!==false,...(import.meta.env.DEV&&data.presentationWorkerHeadingSeed!==undefined?{presentationWorkerHeadingSeed:data.presentationWorkerHeadingSeed}:{}),restoringPhysics:checkpoint!==null,mudPresentation:data.mudPresentation===true,retainTerrainHistory:terrainHistory!==null,onTerrainChunk,onNativeIntentControlError,advanceDrawClock,getTerrainManifest:()=>terrainPublication?.manifest()??null,prepareNativeTerrainResources:data.presentation==='none'?null:options=>{if(!terrainPublication)throw Error('Native terrain transport unavailable');return terrainPublication.prepareNativeWorldResources(options);}});if(farVisualQueries)authority.farVisualRevision();if(data.nativeBootstrap!==undefined)authority.verifyNativeBootstrap(data.nativeBootstrap);const pendingImpact=(saved.raid?.animals??[]).some(a=>a.magicImpact&&saved.elapsed<guardianImpactTime(a.magicImpact));dynamicPhysics=data.dynamicPhysics===true||pendingImpact||checkpoint!==null;if(dynamicPhysics||data.physicsActorId!==undefined||data.physicsActorIds!==undefined){const structureTemplates=data.authoredCenterTemplates===true?await loadAuthoredCenterTemplates(saved):data.structureTemplates??null;await authority.enableBeastPhysics(data.physicsActorId,{actorIds:data.physicsActorIds,structureTemplates,allowEmpty:dynamicPhysics,checkpoint,shareSpeciesClips:data.shareSpeciesClips===true,shareSpeciesRigs:data.shareSpeciesRigs===true,shareAdmissionSource:import.meta.env.DEV&&data.shareAdmissionSource===true});}
   guardianPlacementEnabled=data.guardianPlacement===true||(import.meta.env.DEV&&data.qaGuardianOrigin===true);if(guardianPlacementEnabled)guardianMetadataReady=loadGuardianAuthoredMetadata(guardianBiome).then(metadata=>{guardianMetadata=metadata;authority?.setGuardianMetadata(metadata);return metadata;}).catch(error=>{authority?.setGuardianMetadataFailure(String(error?.message??error));return null;});
   commitTerrain(0);
   publishFarVisualState();
   postMessage({kind:'ready',session:data.session});return;
  }
  if(data?.session!==session)throw Error('Simulation session mismatch');
  if(data?.kind==='dispose'){motionViewer?.close();nativeProductionHold=null;terrainPublication?.dispose();authority?.dispose();authority=null;close();return;}
  if(data.kind==='observeSceneMotion'){
   motionViewer?.close();
   motionViewer=motionPublisher(data.port,data.workers===true);
   // A concurrent subscription first sees the next committed state.
   if(!executingCommand)motionViewer.publish(authority);
   return;
  }
  if(data.kind==='authorityProbe'){
   if(!session||!Number.isSafeInteger(data.id)||data.id<1)throw Error('Invalid simulation authority probe');
   postMessage({kind:'authorityProbeResult',session,id:data.id});
   return;
  }
  if(fatalTerrainError&&data.kind!=='inspectTerrainRecoveryHandoff'&&!(data.kind==='reattachTerrain'&&data.historicalHandoff!==undefined))throw Error('Terrain history session failed: '+String(fatalTerrainError.message??fatalTerrainError));
   if(!authority)throw Error('Simulation authority is not ready');
   if(data.kind==='prepareNativeStructureCommand'||data.kind==='finishNativeStructureCommand'){
    const source=authority;
    try{
     if(!Number.isSafeInteger(data.id)||data.id<=lastNativeStructureRequestId)throw Error('Invalid native structure request identity');
     lastNativeStructureRequestId=data.id;
     if(data.kind==='prepareNativeStructureCommand'&&nativeProductionHold)throw Error('Native production is held by another owner');
     const result=await (data.kind==='prepareNativeStructureCommand'?source.prepareNativeStructureCommand(data.command):source.finishNativeStructureCommand(data.command));
     if(authority===source)postMessage({kind:data.kind==='prepareNativeStructureCommand'?'nativeStructurePrepared':'nativeStructureFinished',session,id:data.id,...result});
    }catch(error){if(authority===source)postMessage({kind:'nativeStructureError',session,id:data.id,message:String(error?.message??error)});}
    return;
   }

   if(data.kind==='quiesceNativeIntentProduction'||data.kind==='resumeNativeIntentProduction'){
    const source=authority;let createdHold=null;
    try{
     if(!Number.isSafeInteger(data.id)||data.id<=lastNativeProductionRequestId)throw Error('Invalid native production request identity');
     if(data.forLostDraw!==undefined&&(data.forLostDraw!==true||data.withPublicationFloor!==true||data.kind!=='quiesceNativeIntentProduction'))throw Error('Invalid loss request');
     if(data.withPublicationFloor!==undefined&&(data.kind!=='quiesceNativeIntentProduction'||data.withPublicationFloor!==true))throw Error('Invalid native publication floor request');
     lastNativeProductionRequestId=data.id;
     if(data.kind==='quiesceNativeIntentProduction'){
      if(nativeProductionHold)throw Error('Native production suspension already held');
      createdHold={id:data.id,receipt:null,settled:false};nativeProductionHold=createdHold;
      const receipt=await source.quiesceNativeIntentProduction({forLostDraw:data.forLostDraw===true,
        ...(data.forLostDraw?{lossHoldId:data.id}:{})});
      if(authority!==source||nativeProductionHold!==createdHold)return;
      createdHold.receipt=receipt;
      // The checkpoint recovery path may consume a terminal callback receipt;
      // native consumer retirement still requires its independent GPU proof.
      const settled=await source.flushNativeResourcePreparation({allowRetired:data.withPublicationFloor===true,forLostDraw:data.forLostDraw===true,
        lossHoldId:data.forLostDraw===true?data.id:null});
      if(authority!==source||nativeProductionHold!==createdHold)return;
      const publicationFloor=data.withPublicationFloor===true&&receipt!==null?source.nativeIntentProductionStatus().publicationSequence:null;
      if(data.withPublicationFloor===true&&publicationFloor!==null&&(!Number.isSafeInteger(publicationFloor)||publicationFloor<0))throw Error('Native publication floor unavailable');

      if(data.forLostDraw&&receipt!==null&&settled?.terminal===true&&settled.callbacksSettled===true)
        createdHold.terminalRoute=await source.terminalWorkerRoute({lossHoldId:data.id});
      if(authority!==source||nativeProductionHold!==createdHold)return;
      createdHold.settled=true;
      const cropWavePublication=(createdHold.terminalRoute?.cropWave||createdHold.terminalRoute?.guardianFall)&&
        source.needsCropWaveLossPublication(receipt);
      const taskRecoveryPublication=createdHold.terminalRoute&&source.needsTaskLossPublication(receipt);
      postMessage({kind:'nativeIntentProductionQuiesced',session,id:data.id,version:1,holdId:createdHold.id,...(createdHold.terminalRoute?{terminal:true}:{}),
        ...(cropWavePublication?{cropWavePublication:true}:{}),...(taskRecoveryPublication?{taskRecoveryPublication:true}:{}),
        ...(data.withPublicationFloor===true?{publicationFloor}:{})});
     }else{
      const hold=nativeProductionHold;
      if(!hold?.settled||data.holdId!==hold.id||!Number.isSafeInteger(data.holdId)||data.holdId<1||data.holdId>=data.id)throw Error('Native production hold is stale or unavailable');

      if(hold.terminalRoute){
        if(!hold.replacement||source.nativeResourcePreparationStatus()?.phase!=='running')throw Error('Replacement is not ready for resume');
        await source.checkHeldDraw(hold.id,hold.receipt,hold.terminalRoute);
        if(authority!==source||nativeProductionHold!==hold||source.nativeResourcePreparationStatus()?.phase!=='running')throw Error('Replacement changed during resume');
      }
      if(source.resumeNativeIntentProduction(hold.receipt)!==true)throw Error('Native production did not resume');
      nativeProductionHold=null;postMessage({kind:'nativeIntentProductionResumed',session,id:data.id,version:1,holdId:hold.id});
     }
    }catch(error){if(authority!==source)return;if(createdHold&&nativeProductionHold===createdHold){if(createdHold.receipt!==null){postMessage({kind:'nativeIntentControlFailure',session,message:'Native production resource drain failed: '+String(error?.message??error)});return;}nativeProductionHold=null;}postMessage({kind:'nativeIntentProductionControlError',session,id:data.id,message:String(error?.message??error)});}
    return;
   }
   if(data.kind==='attachNativeResourcePreparation'){
    try{
    const held=nativeProductionHold,source=authority;
    if(data.recoveryHold!==undefined||held?.terminalRoute){
      if(!held?.terminalRoute||!held.settled||!held.replacement||held.id!==data.recoveryHold)
        throw Error('Invalid terminal replacement resource attachment');
      await source.checkHeldDraw(held.id,held.receipt,held.terminalRoute);
      if(held!==nativeProductionHold||source!==authority)throw Error('Terminal replacement changed during fence');
    }
    const result=await source.attachNativeResourcePreparation(data.port,session);postMessage({kind:'nativeResourcePreparationAttached',session,...result});}
    catch(error){data.port?.close?.();postMessage({kind:'nativeResourcePreparationAttachError',session,message:String(error?.message??error)});}
    return;
   }
   if(data.kind==='attachNativeIntentControl'){
    try{

      const hold=nativeProductionHold;
      let result;
      if(data.recoveryHold!==undefined){
       if(!hold?.terminalRoute||!hold.settled||data.recoveryHold!==hold.id)throw Error('Invalid replacement hold');
       // A retry keeps its original hold. The previous replacement must itself
       // have completed the direct retirement before a new Draw can take it.
       if(hold.replacement&&!authority.nativeIntentControlStatus().current?.drained)throw Error('Previous replacement is still live');
        result=await authority.attachHeldWorkerRoute(data.port,session,hold.id,hold.receipt,hold.terminalRoute);
        if(nativeProductionHold!==hold)throw Error('Stale replacement hold');
        hold.replacement=true;
      }else result=await authority.attachNativeIntentControl(data.port,session);
      postMessage({kind:'nativeIntentControlAttached',session,...result});
    }catch(error){data.port?.close?.();postMessage({kind:'nativeIntentControlAttachError',session,message:String(error?.message??error)});}
    return;
   }
  if(data.kind==='farVisualQuery'){if(!farVisualQueries||!Number.isSafeInteger(data.id)||data.id<1)throw Error('Far visual query unavailable');try{const result=authority.queryFarVisualChunk(data.request);postMessage({kind:'farVisualResult',session,id:data.id,result});}catch(error){postMessage({kind:'farVisualResult',session,id:data.id,error:String(error?.message??error)});}return;}
  if(data.kind==='inspectTerrainRecoveryHandoff'){try{if(!terrainHistory||!terrainJournalEnabled||!terrainPublication)throw Error('Historical terrain recovery unavailable');const handoff=terrainPublication.recoveryHandoff(data.through);postMessage({kind:'terrainRecoveryHandoff',session,handoff});}catch(error){postMessage({kind:'terrainRecoveryHandoffError',session,message:String(error?.message??error)});}return;}
  if((import.meta.env.DEV||terrainJournalEnabled||terrainBootstrapEnabled&&data.bootstrap===true)&&data.kind==='reattachTerrain'){if(data.historicalHandoff!==undefined){try{if(!terrainHistory||!terrainJournalEnabled||!terrainPublication||data.bootstrap===true||!data.port)throw Error('Historical terrain recovery unavailable');const handoff=terrainPublication.recoveryHandoff(data.historicalHandoff?.lastSequence);if(JSON.stringify(handoff)!==JSON.stringify(data.historicalHandoff))throw Error('Historical terrain recovery boundary changed');const replacement=makeTerrainPublication(data.port,handoff.epoch,handoff);terrainPublication.dispose();terrainPublication=replacement;fatalTerrainError=null;postMessage({kind:'terrainReattached',session});}catch(error){postMessage({kind:'terrainReattachError',session,message:String(error?.message??error)});}return;}if(!data.port)throw Error('Missing replacement terrain port');if(terrainHistory&&(!terrainBootstrapEnabled||data.bootstrap!==true||terrainPublication))throw Error('Historical terrain reattachment requires recovery');const handoff=terrainJournalEnabled&&terrainPublication?terrainPublication.handoff():null;terrainPublication?.dispose();terrainPublication=makeTerrainPublication(data.port,handoff?.epoch??crypto.randomUUID(),handoff);if(data.bootstrap===true){try{bootstrapTerrainPublication(authority,terrainPublication);}catch(error){if(terrainHistory)fatalTerrainError=error;throw error;}terrainBootstrapEnabled=false;}postMessage({kind:'terrainReattached',session});return;}
  if(data.kind!=='command')throw Error('Unknown worker message');
  if(data.advanceDispatchTicket!==undefined){
   if(!dispatchFence||data.command?.kind!=='advance')throw Error('Unexpected advance dispatch ticket');
   if(!dispatchFence.claimAdvance(data.advanceDispatchTicket))return;
    advanceDrawClock?.begin();
  }
  executingCommand=true;
  if(data.command?.kind==='qaGuardianOrigin'&&!import.meta.env.DEV)throw Error('Guardian origin query requires QA');if(data.command?.guardianContext!==undefined&&(!guardianPlacementEnabled||!['castAttack','tutorialGuideTarget'].includes(data.command.kind)))throw Error('Guardian placement unavailable');if(data.command?.guardianContext!==undefined&&guardianMetadataReady)await guardianMetadataReady;if(data.command?.nativeAuthorityCheckpoint===true&&!nativeCheckpointsEnabled&&!import.meta.env.DEV)throw Error('Native authority checkpoint is experimental');const begin=diagnostics?performance.now():0;if(qaAttackDelayMs&&data.command?.kind==='castAttack'){const delay=qaAttackDelayMs;qaAttackDelayMs=0;await new Promise(resolve=>setTimeout(resolve,delay));}if(import.meta.env.DEV&&qaPlantDelayMs&&data.command?.kind==='plant')await new Promise(resolve=>setTimeout(resolve,qaPlantDelayMs));if(import.meta.env.DEV&&qaStructureDelayMs&&['placeStructure','buildWallChain'].includes(data.command?.kind))await new Promise(resolve=>setTimeout(resolve,qaStructureDelayMs));if(dynamicPhysics&&data.command?.kind==='castAttack')await authority.prepareBeastAttack(data.command);if(import.meta.env.DEV&&data.command?.kind==='qaGuardianOrigin'||['castAttack','tutorialGuideTarget'].includes(data.command?.kind)&&data.command.guardianContext!==undefined)authority.setGuardianTerrainEpoch(terrainPublication?.manifest()?.epoch??null,terrainPublication?.manifest()??null);if(['buildWallChain','placeStructure','bless','removeWall','castShield'].includes(data.command?.kind))await authority.beginNativeStructureCommand(data.command);const prepared=diagnostics?performance.now():0,execution=executeWithDrawClock(authority,data.command,advanceDrawClock),result=execution instanceof Promise?await execution:execution;commitTerrain(result.sequence);if(data.command.kind==='addChunks'&&result.value===true)authority.confirmColdWaveTerrainPublication(result.sequence);if(terrainJournalEnabled&&result.terrainCheckpoint)result.terrainCheckpoint.terrainManifest=terrainPublication?.manifest()??null;if(result.worldMotionTrace)result.worldMotionTrace.terrainManifest=terrainPublication?.manifest()??null;const finished=diagnostics?performance.now():0,response={kind:'result',session:data.session};Object.defineProperties(response,Object.getOwnPropertyDescriptors(result));if(farVisualQueries)response.farVisualRevision=authority.farVisualRevision();if(diagnostics)response.diagnostics={kind:data.command.kind,preparationMs:prepared-begin,executionMs:finished-prepared};const wire=resultEncoder?resultEncoder.encode({kind:'publication',publication:response},{forceFull:data.command.kind==='snapshot'||!!result.terrainCheckpoint,preparedFields:result[authoritySnapshotFields]??null}).publication:response;if(diagnostics)wire.diagnostics.transportPreparationMs=performance.now()-finished;publishFarVisualState();
  executingCommand=false;
  if(data.liveScene)installLiveViewer(data.liveScene,result.sequence);
  motionViewer?.publish(authority);
  const staged=resultSlot?.write(data.advanceDispatchTicket,wire);
  postMessage(staged?{kind:'stagedResult',session,sequence:result.sequence,ticket:data.advanceDispatchTicket}:wire);
   if(data.advanceDispatchTicket!==undefined&&result.authorityRecovery?.running===true)
    dispatchFence.markAdvancePosted(data.advanceDispatchTicket);
   if(data.advanceDispatchTicket!==undefined)advanceDrawClock?.release();
  }catch(error){if(data?.kind==='command'){executingCommand=false;motionViewer?.close(error);}if(data?.advanceDispatchTicket!==undefined)advanceDrawClock?.discard();terrainPublication?.discard();if(data?.kind==='initialize')terrainPublication?.fail(error);postMessage({kind:'error',session:data?.session,sequence:data?.command?.sequence??null,message:String(error?.stack??error)});}
};
