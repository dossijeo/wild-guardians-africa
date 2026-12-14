import {createNativeResourcePreparationReceiver,attachNativeResourcePreparationEndpoint} from './native-resource-preparation-receiver.js';
import {isPreparedFrameInvalidation} from './webgpu-frame-recovery.js';
import {createRemoteWebGpu} from './remote-webgpu-client.js';
import {createWebGpuWorldSurface} from './webgpu-world-surface.js';
import {createSharedCameraMailbox} from './shared-camera-mailbox.js';
import {assertPickFrame,verifyCameraPick} from './verified-camera-pick.js';
import {respondToWebGpuPreparation} from './webgpu-preparation-request.js';
import {createWebGpuSurfaceOwner} from './webgpu-surface-owner.js';
import {runWebGpuPreview} from './webgpu-preview-request.js';
import {createTemporalRecoveryReceiver} from './temporal-recovery-receiver.js';
import {beginWebGpuGuardianImpact} from './webgpu-guardian-impact.js';
import {guardianFrameTokenMatches,pickSubmittedGuardian} from './guardian-native-pick.js';
import {nativeHomeRequestContinuesMovingHome,nativeHomeRouteAttestationCovers} from '../world/native-home-route.js';

// Experimental presentation worker; it cannot advance the simulation.
const inspectionGeneration=globalThis.crypto.randomUUID();
const nativeRouteFrames=new Set();
const nativeResourceReceivers=new Set();
const nativeResourcePorts=new Map();
// A typed retained failure may drain callbacks before source recovery; it may
// not prepare new resources. Rebind still waits for the frame and GPU health.
function canFlushNativeResources(){return phase==='running'||phase==='failed'&&retainedFailure&&surface!==null;}
function resourceReceiver(send){const receiver=createNativeResourcePreparationReceiver({prepare:(kind,resources,options)=>{if(!remoteGpu)throw Error('Native gate preparation unavailable');return surface[kind](resources,options);},isRunning:()=>phase==='running',canFlush:canFlushNativeResources,postMessage:send,onCommit:resumePreparation,onError:fail});nativeResourceReceivers.add(receiver);return receiver;}
const nativeResources=resourceReceiver(message=>postMessage(message));
function cancelNativeGatePreparations(){for(const endpoint of nativeResourcePorts.values())endpoint.dispose();nativeResourcePorts.clear();for(const receiver of nativeResourceReceivers)receiver.dispose();}
let nativeResourceSession=null;
function settleNativeRouteFrames(error=null,requests=nativeRouteFrames){for(const item of requests){nativeRouteFrames.delete(item);if(error)item.reject(error);else if(surface?.nativeRouteCurrent(item.actorId,item.ref)===item.expected)item.resolve(item.result);else item.reject(Error('Native route superseded before its consumer frame'));}}
const structureFrames=new Map(),cropFrames=new Map();const owner=createWebGpuSurfaceOwner();let phase='new',surface=null,frame=null,latestCamera=null,latestSize=null,firstFrame=false,actorTextured=false,actorTextureError=null,guardianError=null,inspectWorkerState=false,workRecovery=false,recoveryEnabled=false,recoveryPort=null,recoverySession=null,recoveryId=0,recoveryGeneration=0,retainedFailure=false,recoveryStaged=[],recoveryEvents=[],temporalRecovery=null,qaFrameTracking=false,presentationInputsEnabled=false,qaFrameSequence=-1,qaFrameTerrain=-1,qaFrameSelectable=-1,latestCameraVersion=0,qaFrameCameraVersion=-1,latestViewportVersion=0,qaFrameViewportVersion=-1,guardianGuideGeneration=0,presentationHidden=false;
let remoteGpu=null,frameIsTask=false,waitingForPreparation=false,rejectedNativeFrame=null,nativeRetryTimer=null,nativeRetryRemaining=10000,nativeRetryStarted=0,nativeRetryGeneration=0;
let frameCheckpointRequest=null,recoveryCheckpoint=null;
let nativeStrikeRetrySource=null;
let retainedHomeFlight=null;
function suspendNativeRetry(){if(nativeRetryTimer===null)return;nativeRetryGeneration++;clearTimeout(nativeRetryTimer);nativeRetryTimer=null;nativeRetryRemaining=Math.max(0,nativeRetryRemaining-(performance.now()-nativeRetryStarted));}
function armNativeRetry(){if(!rejectedNativeFrame||presentationHidden||nativeRetryTimer!==null)return;nativeRetryStarted=performance.now();const generation=++nativeRetryGeneration,error=rejectedNativeFrame;nativeRetryTimer=setTimeout(()=>{if(generation!==nativeRetryGeneration)return;nativeRetryTimer=null;if(phase==='running')fail(error);},nativeRetryRemaining);}
function clearNativeRetry(){nativeRetryGeneration++;if(nativeRetryTimer!==null)clearTimeout(nativeRetryTimer);nativeRetryTimer=null;rejectedNativeFrame=null;nativeStrikeRetrySource=null;nativeRetryRemaining=10000;}
function nativeStrikeAdopted(reference){
 const source=nativeStrikeRetrySource,world=reference.worldBoundary;
 // The prepared strike has been submitted and adopted. Its ordinary successor
 // may still wait for the causal clock without owing the rejected frame an ACK.
 if(phase==='running'&&source&&reference.kind===27&&reference.routeTicket===source.ticket&&
    world.authorityEpoch===source.authorityEpoch&&world.nativeSession===source.nativeSession&&
    world.ticket>source.ticket&&world.effectiveTime>=source.effectiveTime)clearNativeRetry();
}
function nativeHomeFlightPresented(source,reference){
 // Draw has acknowledged the prepared replacement. The publication that
 // adopts it can arrive after the ordinary packet's retry deadline.
 const obsolete=rejectedNativeFrame?.obsoleteHome;
 if(phase==='running'&&obsolete&&nativeHomeRouteAttestationCovers(source,obsolete)&&
    nativeHomeRequestContinuesMovingHome(reference.sourceRequest,source)&&
    reference.worldBoundary.ticket>source.reference.worldBoundary.ticket)clearNativeRetry();
}
function resolveRetainedHomeFlight(){
 const obsolete=rejectedNativeFrame?.obsoleteHome;
 if(phase==='running'&&obsolete&&nativeHomeRouteAttestationCovers(retainedHomeFlight,obsolete)){
  // Draw submitted the stopped body and its independent motor. The retired
  // ordinary packet no longer owes a frame; Home still needs its own READY.
  retainedHomeFlight=null;
  clearNativeRetry();
 }
}
function resumePreparation(){
 if(phase!=='running')return;
 if(frameCheckpointRequest&&!frameCheckpointRequest.checkpoint&&!presentationHidden){
  const checkpoint=surface.stream?.queuedRecoveryCheckpoint();
  if(checkpoint!=null&&checkpoint>frameCheckpointRequest.source&&remoteGpu.settleBeforeRecoveryCheckpoint(checkpoint))
   frameCheckpointRequest.checkpoint=checkpoint;
 }
 if(waitingForPreparation){waitingForPreparation=false;scheduleDraw(true);}
}
function scheduleDraw(immediate=false){waitingForPreparation=false;frameIsTask=immediate;frame=immediate?setTimeout(draw,0):requestAnimationFrame(draw);}
function cancelDraw(){frameCheckpointRequest=recoveryCheckpoint=null;retainedHomeFlight=null;clearNativeRetry();cancelGuardianPick();guardianPickFrames.length=0;if(frame!==null)(frameIsTask?clearTimeout:cancelAnimationFrame)(frame);frame=null;}let cameraMailbox=null,bootstrapStage=null,latestQuality='media',latestAwakeningSelection={selecting:false,targetId:null};
const guardianPickFrames=[];
let guardianPick=null;
function cancelGuardianPick(){
 if(!guardianPick)return;
 postMessage({kind:'pickError',id:guardianPick.id,message:'Stale WebGPU pick'});guardianPick=null;
}
function captureGuardianPickFrame(){
 if(!presentationInputsEnabled||!remoteGpu)return null;
 const reference=surface.nativeGuardianPickReference();
 if(!reference)return null;
 const token={sequence:surface.stream.status().sequence,terrainGeneration:surface.terrain.revisionGeneration(),
  selectableGeneration:surface.selectableGeneration,cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion};
 return {token,reference,worldBoundary:surface.nativeWorldBoundary};
}
function resolveGuardianPick(request,rendered,submission){
 if(guardianPick!==request)return;
 try{
  if(!rendered||presentationHidden)throw Error('Stale WebGPU pick');
  const result=pickSubmittedGuardian({surface,source:request.source,rendered,submission,
   cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion,coordinate:request.coordinate});
  guardianPick=null;
  postMessage({kind:'pickResult',id:request.id,result});
 }catch(error){
  // Asset admission may change selectables during submission. Keep the same
  // input for an ordinary draw of the admitted resources.
  if(error.details?.condition==='selectable-generation')return;
  guardianPick=null;
  postMessage({kind:'pickError',id:request.id,message:String(error?.message??error),
  ...(import.meta.env.DEV&&error?.message==='Stale WebGPU pick'?{reason:'frame',details:error.details??null}:{})});}
}
function updateSharedCamera(){if(!cameraMailbox)return;const next=cameraMailbox.read();if(!next||next.version<=latestCameraVersion)return;latestCameraVersion=next.version;latestCamera=next.pose;surface?.setCamera(latestCamera);}
function fail(error){if(phase==='closed')return;const retain=recoveryEnabled&&typeof surface?.rebindTimelineRecovery==='function'&&isPreparedFrameInvalidation(error);if(phase==='failed'){if(!retain&&surface){retainedFailure=false;cancelNativeGatePreparations();owner.close().catch(()=>{});surface=null;postMessage({kind:'failure',message:String(error?.stack??error)});}return;}phase='failed';retainedFailure=retain;if(!retain)cancelNativeGatePreparations();settleNativeRouteFrames(error);temporalRecovery?.dispose();cancelDraw();if(!retain){owner.close().catch(()=>{});surface=null;}const code=error?.code;postMessage({kind:'failure',message:String(error?.stack??error),...(typeof code==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(code)?{code}:{})});}
function openTemporalRecovery(){return createTemporalRecoveryReceiver({port:recoveryPort,session:recoverySession,signal:owner.signal,restoreCheckpoint:(checkpoint,options)=>surface.restoreTimelineCheckpoint(checkpoint,options),applyBoundary:(boundary,options)=>surface.applyTimelineRecoveryBoundary(boundary,options),onBoundary:events=>recoveryEvents.push(...events.map(event=>({id:event.id,type:event.type}))),onError:fail});}
async function rebindRecovery(data){let started=false;try{
 if(!recoveryEnabled||!workRecovery||!remoteGpu||typeof surface?.rebindTimelineRecovery!=='function'||phase!=='running'&&!(phase==='failed'&&retainedFailure)||data.session!==recoverySession||!Number.isSafeInteger(data.id)||data.id<=recoveryGeneration||!data.terrainPort||!data.presentationPort||!data.recoveryPort||new Set([data.terrainPort,data.presentationPort,data.recoveryPort]).size!==3||nativeRouteFrames.size||[...nativeResourceReceivers,...nativeResourcePorts.values()].some(value=>{const status=value.status();return status.closed||status.pending!==null||status.inflight>0||status.flushing!=null;}))throw Error('Retained recovery unavailable');
 phase='rebinding';started=true;cancelDraw();recoveryGeneration=data.id;try{await remoteGpu.whenFrameSettled();}catch(error){if(!isPreparedFrameInvalidation(error))throw error;}const health=await remoteGpu.inspectAsync();if(phase!=='rebinding'||health.failed||health.consumer?.failed!==false||health.consumer.gpuErrors!==0||health.pendingFrame!==null||health.openFrame!==null)throw Error('Retained GPU owner unavailable');
 const retainedCheckpoint=surface.rebindTimelineRecovery({terrainPort:data.terrainPort,presentationPort:data.presentationPort});temporalRecovery?.dispose();recoveryPort?.close?.();recoveryPort=data.recoveryPort;recoveryId=0;recoveryStaged=[];temporalRecovery=openTemporalRecovery();retainedFailure=false;firstFrame=false;qaFrameTracking=true;qaFrameSequence=qaFrameTerrain=qaFrameSelectable=qaFrameCameraVersion=qaFrameViewportVersion=-1;for(const id of cropFrames.keys())cropFrames.set(id,null);for(const id of structureFrames.keys())structureFrames.set(id,null);phase='recovering';postMessage({kind:'recovery-rebound',id:data.id,retainedCheckpoint});
 }catch(error){if(started&&phase!=='closed'){phase='failed';retainedFailure=false;cancelDraw();cancelNativeGatePreparations();temporalRecovery?.dispose();owner.close().catch(()=>{});surface=null;}for(const port of [data.terrainPort,data.presentationPort,data.recoveryPort])try{port?.close?.();}catch{}postMessage({kind:'recovery-rebind-error',id:data.id,message:String(error?.message??error)});}}

async function draw(){if(phase!=='running')return;if(remoteGpu&&presentationHidden){scheduleDraw();return;}const generation=recoveryGeneration;let preparedFrame=null;try{const notices=[];updateSharedCamera();const pump=surface.timelinePump;
 if(recoveryCheckpoint!==null){
  const checkpoint=recoveryCheckpoint;
  // The obsolete receipt freed the only ordinary recording slot. Apply the
  // queued checkpoint in order before recording another packet that can wait.
  if(surface.stream.status().sequence<checkpoint){
   const applied=await pump.withOrdinaryPublications(()=>pump.advance(),{minSequence:checkpoint});
   if(phase!=='running'||generation!==recoveryGeneration)return;
   if(surface.stream.status().sequence<checkpoint){
    if(applied&&surface.stream.nextTimelineBoundary())scheduleDraw(true);
    else{waitingForPreparation=true;frame=null;}
    return;
   }
  }
  recoveryCheckpoint=null;
 }
 const committedBoundaries=remoteGpu&&pump?.hasNativePreparationBacklog?.()
  ?await pump.advanceNativePreparationSource({
   yieldBetween:()=>new Promise(resolve=>setTimeout(resolve,0)),
   isCurrent:()=>phase==='running'&&generation===recoveryGeneration&&!presentationHidden,
  }):pump?.advance()??0;
 if(committedBoundaries===null){if(phase==='running'&&generation===recoveryGeneration)scheduleDraw();return;}
 if(remoteGpu&&committedBoundaries===0&&surface.timelinePump?.status().preparationPending){waitingForPreparation=true;frame=null;return;}const nativeReadiness=surface.nativeFrameReadiness;if(remoteGpu&&nativeReadiness&&nativeReadiness!=='ready'){if(nativeReadiness==='next-frame'){scheduleDraw();return;}if(nativeReadiness==='unavailable'){const error=rejectedNativeFrame??Object.assign(Error('Native world lacks its prepared graphical delta'),{code:'remote-frame-native-mutation-obsolete'});throw error;}
  // Prefer the next queued publication over another port wake after progress.
  if(committedBoundaries>0&&surface.stream?.nextTimelineBoundary?.()){scheduleDraw(true);return;}
  waitingForPreparation=true;frame=null;return;
 }
 const nativeFrameRequests=[...nativeRouteFrames];surface.crops?.beginFrame();const preparedWaiting=surface.timelinePump?.status().preparedWaiting;if(remoteGpu&&preparedWaiting?.sealed&&preparedWaiting.held){scheduleDraw();return;}remoteGpu?.beginFrame({nativeWorldBoundary:surface.nativeWorldBoundary??null});if(surface.render()===false){remoteGpu?.cancelFrame();scheduleDraw();return;}for(const [id,previous] of cropFrames){const pending=surface.crops?.previewFramePending(id)===true,version=latestCameraVersion+':'+latestViewportVersion;if(!pending){notices.push({kind:'cropUnavailable',id});continue;}if(!surface.crops.previewRendered(id)){cropFrames.set(id,null);continue;}if(previous===version)notices.push({kind:'cropFrame',id,cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion});else cropFrames.set(id,version);}for(const [id,previous] of structureFrames){const status=surface.settlements?.previewStatus(id)??'unavailable',version=latestCameraVersion+':'+latestViewportVersion;if(status!=='pending'&&status!=='reconciled'){notices.push({kind:'structureUnavailable',id,reason:status});continue;}const visible=status==='reconciled'||surface.settlements?.previewVisible(id)===true;if(!visible){structureFrames.set(id,null);continue;}if(previous===version)notices.push({kind:'structureFrame',id,cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion});else structureFrames.set(id,version);}if(qaFrameTracking){const sequence=surface.stream?.status().sequence??-1,terrainGeneration=surface.terrain?.revisionGeneration?.()??-1,selectableGeneration=surface.selectableGeneration;if(sequence!==qaFrameSequence||terrainGeneration!==qaFrameTerrain||selectableGeneration!==qaFrameSelectable||latestCameraVersion!==qaFrameCameraVersion||latestViewportVersion!==qaFrameViewportVersion){qaFrameSequence=sequence;qaFrameTerrain=terrainGeneration;qaFrameSelectable=selectableGeneration;qaFrameCameraVersion=latestCameraVersion;qaFrameViewportVersion=latestViewportVersion;notices.push({cameraVersion:latestCameraVersion,...(latestViewportVersion?{viewportVersion:latestViewportVersion}:{}),kind:presentationInputsEnabled?'rendered-frame':recoveryPort?'recovery-frame':'qa-rendered-frame',sequence,terrainGeneration,selectableGeneration});}}const guardianFrame=guardianPick||notices.some(notice=>notice.kind==='rendered-frame')?captureGuardianPickFrame():null;
 if(remoteGpu){
  preparedFrame=surface.remoteFrameMetadata();const pointer=guardianPick;
  const submissionPending=remoteGpu.endFrame({...preparedFrame,cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion,
   ...(guardianFrame?{guardianPointerSource:true,...(pointer?{guardianPointerOrigin:pointer.source.transportSequence}:{})}:{})});
  if(preparedFrame.nativeWorldBoundary&&preparedFrame.clock&&!preparedFrame.preparedInterval&&!pointer&&surface.stream){
   frameCheckpointRequest={source:surface.stream.status().sequence,checkpoint:null};
   resumePreparation();
  }
  const submission=await submissionPending;
  if(phase!=='running'||generation!==recoveryGeneration)return;
  frameCheckpointRequest=null;
  if(guardianFrame&&submission.guardianPointerSource===true)guardianFrame.transportSequence=submission.sequence;
  if(pointer)resolveGuardianPick(pointer,guardianFrame,submission);
  settleNativeRouteFrames(null,nativeFrameRequests);retainedHomeFlight=null;clearNativeRetry();surface.finishNativeFrameContinuation?.();
  if(preparedFrame.preparedInterval)surface.sealPreparedFrame(preparedFrame.preparedInterval.token);
 }
 for(const notice of notices){
  if(guardianFrame?.transportSequence&&notice.kind==='rendered-frame'&&guardianFrameTokenMatches(notice,guardianFrame.token)){
   guardianPickFrames.push(guardianFrame);if(guardianPickFrames.length>8)guardianPickFrames.shift();
  }
  postMessage({...notice,...(generation?{recoveryId:generation}:{})});
 }
 if(!firstFrame){firstFrame=true;postMessage({kind:'firstFrame',...(generation?{recoveryId:generation}:{})});}scheduleDraw(!!preparedFrame?.preparedInterval);}catch(error){
 if(phase!=='running'||generation!==recoveryGeneration)return;
 const checkpoint=frameCheckpointRequest?.checkpoint;
 frameCheckpointRequest=null;
 const yielded=checkpoint!=null&&error?.code==='remote-frame-native-route-obsolete'&&error.resourcePreparationsRetained===true&&error.checkpointSequence===checkpoint;
 if(yielded||surface?.retainRejectedNativeFrame?.(error,preparedFrame)===true){
  if(yielded)recoveryCheckpoint=checkpoint;
  clearNativeRetry();rejectedNativeFrame=error;
  if(error?.cropHandoff===true)nativeStrikeRetrySource=preparedFrame?.nativeWorldBoundary??null;
  resolveRetainedHomeFlight();
  armNativeRetry();
  for(const id of cropFrames.keys())cropFrames.set(id,null);for(const id of structureFrames.keys())structureFrames.set(id,null);
  qaFrameSequence=qaFrameTerrain=qaFrameSelectable=qaFrameCameraVersion=qaFrameViewportVersion=-1;
  scheduleDraw();return;
 }
 fail(error);
}}
self.onmessage=async({data})=>{try{if(data?.kind!=='initialize')updateSharedCamera();
 if(data?.kind==='initialize'){
  if(phase!=='new')throw Error('World worker already initialized');nativeResourceSession=data.session;if(data.cameraMailbox!==undefined)cameraMailbox=createSharedCameraMailbox(data.cameraMailbox);if(data.initialPresentationHidden!==undefined&&typeof data.initialPresentationHidden!=='boolean')throw Error('Invalid initial presentation visibility');presentationHidden=data.initialPresentationHidden===true;phase='initializing';latestQuality=data.quality??'media';presentationInputsEnabled=data.presentationInputs===true;qaFrameTracking=presentationInputsEnabled||!!data.recoveryPort||import.meta.env.DEV&&data.experimentalPresentationInputs===true;inspectWorkerState=data.experimentalInspectWorkerState===true;recoveryEnabled=data.presentationRecovery===true||(import.meta.env.DEV&&(!!data.recoveryPort||data.experimentalWorkRecovery===true));workRecovery=data.presentationWorkRecovery===true||(import.meta.env.DEV&&data.experimentalWorkRecovery===true);if(workRecovery&&!recoveryEnabled)throw Error('Work recovery requires presentation recovery');if(data.experimentalTimelineRecovery!==undefined&&typeof data.experimentalTimelineRecovery!=='boolean'||data.experimentalTimelineRecovery===true&&(!recoveryEnabled||!data.recoveryPort))throw Error('Invalid temporal recovery configuration');
  if(data.remoteGpuPort){remoteGpu=await createRemoteWebGpu({port:data.remoteGpuPort,onError:fail,onPresented:message=>surface?.groundBakePresented(message.sequence),
   onRetainedHomeFlight(source){if(phase!=='running')return;retainedHomeFlight=source;resolveRetainedHomeFlight();},
   onNativeWorldBoundary:resumePreparation});if(data.cameraMailbox)remoteGpu.setCameraMailbox(data.cameraMailbox);}
  const created=await owner.start(createWebGpuWorldSurface({...data,...(remoteGpu?{canvas:remoteGpu.canvas,remoteGpu}:{}),onPresentationReady:resumePreparation,onNativeStrikeAdopted:nativeStrikeAdopted,onNativeHomeFlightPresented:nativeHomeFlightPresented,onBootstrapStage:stage=>{bootstrapStage=stage;},signal:owner.signal,getBootstrapCamera:()=>{updateSharedCamera();return latestCamera??data.camera??null;},onError:fail,onResourceError:(resource,error)=>postMessage({kind:'resourceError',resource,message:String(error?.message??error)}),onCameraTerrain:payload=>postMessage({kind:'cameraTerrain',payload},payload.heights?[payload.heights.buffer]:[]),onCameraTreeChunk:payload=>postMessage({kind:'cameraTreeChunk',payload}),onCameraStructures:payload=>postMessage({kind:'cameraStructures',payload}),onGuardianPresence:(id,origin)=>{if(phase==='running')postMessage({kind:'guardianPresence',id,origin});},onGuardianError:error=>{guardianError=String(error?.message??error);postMessage({kind:'guardianError',message:guardianError});},onActorReady:actorId=>postMessage({kind:'actorReady',actorId}),onActorTextured:()=>{actorTextured=true;postMessage({kind:'actorTextured'});},onActorTextureError:error=>{actorTextureError=String(error?.message??error);postMessage({kind:'actorTextureError',message:actorTextureError});},onSettlementTextureError:error=>postMessage({kind:'settlementTextureError',message:String(error?.message??error)})}));if(phase!=='initializing'||!owner.claim(created)){owner.close().catch(()=>{});return;}surface=created;surface.setQuality(latestQuality);surface.settlements?.setAwakeningSelection(latestAwakeningSelection.selecting,latestAwakeningSelection.targetId);surface.crops?.setAwakeningSelection?.(latestAwakeningSelection.selecting,latestAwakeningSelection.targetId);updateSharedCamera();
  if(latestSize)surface.resize(latestSize.width,latestSize.height);if(!latestCamera&&data.camera)latestCamera=data.camera;if(latestCamera)surface.setCamera(latestCamera);
  recoveryPort=data.recoveryPort??null;recoverySession=data.session;
  if(recoveryPort){if(!recoveryEnabled)throw Error('Presentation recovery disabled');phase='recovering';if(data.experimentalTimelineRecovery===true){if(typeof surface.restoreTimelineCheckpoint!=='function'||typeof surface.applyTimelineRecoveryBoundary!=='function')throw Error('Transactional temporal recovery unavailable');temporalRecovery=openTemporalRecovery();}else recoveryPort.onmessage=async({data:entry})=>{try{
   if(entry?.session!==recoverySession||!Number.isSafeInteger(entry.id)||entry.id!==recoveryId+1||!Number.isSafeInteger(entry.sequence))throw Error('Invalid recovery message identity');
   let stage;if(entry.kind==='recoveryCheckpoint'){if(recoveryId!==0||entry.checkpoint?.sequence!==entry.sequence)throw Error('Invalid recovery checkpoint');surface.restoreTerrainCheckpoint(entry.checkpoint);if(workRecovery){await surface.agricultureVfx.restoreWorkCheckpoint(entry.checkpoint.workCheckpoint,entry.sequence);await surface.agricultureVfx.ensureRecoveryWorkReady({signal:owner.signal});}stage='checkpoint';}
   else if(entry.kind==='recoveryTerrain'){if(!Array.isArray(entry.chunks)||entry.sequence!==surface.stream.status().sequence+1)throw Error('Invalid recovery terrain');const manifest=entry.terrainManifest??null,map=new Map();if(manifest){if(typeof manifest.epoch!=='string'||!manifest.epoch||!Array.isArray(manifest.chunks)||manifest.chunks.length!==entry.chunks.length)throw Error('Invalid recovery terrain manifest');for(const item of manifest.chunks){const key=item?.cx+','+item?.cz;if(!Number.isSafeInteger(item?.cx)||!Number.isSafeInteger(item?.cz)||!Number.isSafeInteger(item?.revision)||item.revision<1||map.has(key))throw Error('Invalid recovery terrain manifest');map.set(key,{epoch:manifest.epoch,revision:item.revision});}}for(const chunk of entry.chunks){const metadata=manifest?map.get(chunk.cx+','+chunk.cz):null;if(manifest&&!metadata)throw Error('Recovery terrain manifest mismatch');recoveryStaged.push({chunk,metadata});}stage='terrain';}
   else if(entry.kind==='recoveryPublication'){if(entry.publication?.sequence!==entry.sequence)throw Error('Invalid recovery publication');if(recoveryStaged.length&&(entry.publication.unchanged||entry.firstSequence!==entry.sequence))throw Error('Terrain replay needs a complete publication');const staged=[...new Map(recoveryStaged.map(item=>[`${item.chunk.cx},${item.chunk.cz}`,item])).values()],chunks=staged.map(item=>item.chunk),hasMetadata=staged.length>0&&staged.every(item=>item.metadata),epoch=hasMetadata?staged[0].metadata.epoch:null;if(hasMetadata&&staged.some(item=>item.metadata.epoch!==epoch))throw Error('Recovery terrain epochs differ');const terrainManifest=hasMetadata?{epoch,chunks:staged.map(({chunk,metadata})=>({cx:chunk.cx,cz:chunk.cz,revision:metadata.revision}))}:undefined;surface.acceptRecoveryPublication(entry.publication,entry.tick,entry.options,chunks.length?()=>surface.restoreTerrainCheckpoint({...entry.publication,terrainCheckpoint:{sequence:entry.sequence,chunks,...(terrainManifest?{terrainManifest}:{})}}):null,entry.firstSequence);if(workRecovery)await surface.agricultureVfx.ensureRecoveryWorkReady({signal:owner.signal});recoveryEvents.push(...(entry.publication.events??[]).map(event=>({id:event.id,type:event.type})));recoveryStaged=[];stage='publication';}
   else throw Error('Unknown recovery message');recoveryId=entry.id;recoveryPort.postMessage({kind:'recoveryAck',session:recoverySession,id:entry.id,sequence:entry.sequence,phase:stage});
  }catch(error){try{recoveryPort.postMessage({kind:'recoveryFailure',session:recoverySession,message:String(error?.stack??error)});}catch{}fail(error);}};recoveryPort.start?.();}
  else{phase='running';scheduleDraw();}postMessage({kind:'ready',backend:'WebGPU'});return;
 }
 if(data?.kind==='dispose'){cancelNativeGatePreparations();settleNativeRouteFrames(Error('World worker disposed'));temporalRecovery?.dispose();cancelDraw();phase='closed';surface=null;try{await owner.close();}finally{postMessage({kind:'disposed'});close();}return;}
 if(data?.kind==='recovery-rebind'){await rebindRecovery(data);return;}
 if(data?.kind==='flushNativeResources'&&phase==='failed'&&canFlushNativeResources()){await nativeResources.accept(data);return;}
 if(recoveryEnabled&&data.kind==='recovery-live'){const temporal=temporalRecovery?.status();if(phase!=='recovering'||(data.recoveryId??0)!==recoveryGeneration||recoveryStaged.length||temporal&&(temporal.busy||temporal.failed||temporal.cursor===null||surface.stream?.status().sequence!==temporal.cursor))throw Error('Recovery is not ready');if(data.recoveredWorkerRoute!==undefined){
     if(!temporal||!remoteGpu||typeof surface.prepareRecoveredWorkerRoute!=='function')throw Error('Worker route recovery requires fresh temporal Surface');
     await surface.prepareRecoveredWorkerRoute(data.recoveredWorkerRoute,owner.signal);
     if(phase!=='recovering'||owner.signal.aborted||surface.stream?.status().sequence!==data.recoveredWorkerRoute.publicationSequence)
       throw Error('Worker route recovery preparation was superseded');
   }
   if(temporal){if(surface.finishTimelineRecovery?.()!==true)throw Error('Temporal recovery handoff failed');temporalRecovery.dispose();temporalRecovery=null;}phase='running';scheduleDraw();postMessage({kind:'recoveryLive',...(recoveryGeneration?{recoveryId:recoveryGeneration}:{})});return;}
 if(phase!=='initializing'&&phase!=='running'&&phase!=='recovering'&&phase!=='rebinding')throw Error('World worker not running');
 if(import.meta.env.DEV&&data.kind==='qa-presentation-control'){try{if(phase!=='running'||!surface?.stream||!Number.isSafeInteger(data.id))throw Error('Presentation control unavailable');if(data.action==='hold')surface.stream.holdPresentation();else if(data.action==='release')surface.stream.releasePresentation();else throw Error('Unknown presentation control');postMessage({kind:'qa-presentation-result',id:data.id,result:surface.stream.status()});}catch(error){postMessage({kind:'qa-presentation-error',id:data.id,message:String(error?.message??error)});}return;}
 if(data.kind==='presentation-input'||import.meta.env.DEV&&data.kind==='qa-presentation-input'){const prefix=data.kind==='presentation-input'?'presentation':'qa-presentation';try{if(phase!=='running'||!surface?.stream?.submitInput||!Number.isSafeInteger(data.id))throw Error('Presentation input unavailable');const result=await surface.stream.submitInput(data.inputId,data.command);postMessage({kind:prefix+'-result',id:data.id,result});}catch(error){if(data.command?.kind==='castAttack'&&typeof data.command.id==='string'){surface?.timelinePump?.cancelDeferred?.(`attack:${data.command.id}`);surface?.guardianAttack?.resolve(data.command.id,false);surface?.animalRoster?.resolveImpact(data.command.id,false);}postMessage({kind:prefix+'-error',id:data.id,message:String(error?.message??error)});}return;}
 if(import.meta.env.DEV&&data.kind==='qa-work-checkpoint'){try{if(phase!=='running'||!surface?.stream||!Number.isSafeInteger(data.id))throw Error('Work checkpoint unavailable');const sequence=surface.stream.status().sequence;postMessage({kind:'qa-work-checkpoint-result',id:data.id,result:surface.agricultureVfx.exportWorkCheckpoint(sequence)});}catch(error){postMessage({kind:'qa-work-checkpoint-error',id:data.id,message:String(error?.message??error)});}return;}
 if(data.kind==='inspect'&&data.restoredHomeSource){
  const {actorId,animalId,at,exitRemaining,retreat}=data.restoredHomeSource,world=surface?.state;
  const id='worker-'+actorId,peer='animal-'+animalId,worker=world?.workers[0],animal=world?.raid?.animals[0];
  const restoredHomeSourceReady=phase==='running'&&world?.elapsed===at&&worker?.id===id&&
   worker.nativeRouteAdmission==='pending-raid-flight-resources'&&worker.hits===1&&worker.recoveryExitRemaining===exitRemaining&&
   animal?.id===peer&&animal.hitsRemaining===(retreat===true?0:1)&&surface.workerRoster?.get(id)?.hasBakedWalking?.()===true&&
   surface.animalRoster?.get(peer)?.hasBakedWalking?.()===true;
  postMessage({kind:'inspection',id:data.id,restoredHomeSourceReady});return;
 }
 if(data.kind==='inspect'){
  const visibleRuins=import.meta.env.DEV&&surface?.state?.structures?.filter(s=>s.kind==='wall'&&s.status==='ruined'&&
   surface.settlements?.recoveredWallRuinReady(s)).map(s=>s.id);
  const workerState=inspectWorkerState?{sequence:surface?.stream?.status().sequence??null,byStatus:(surface?.state?.workers??[]).reduce((counts,w)=>(counts[w.status]=(counts[w.status]??0)+1,counts),{})}:null;postMessage({kind:'inspection',...(visibleRuins?.length?{visibleRuins}:{}),...(remoteGpu?{drawExecution:await remoteGpu.inspectAsync()}:{}),...(import.meta.env.DEV?{inspectionGeneration,bootstrapStage,preparation:surface?.preparationStatus,device:surface?.renderer?.backend?.device?{adapter:Object.fromEntries(['vendor','architecture','device','description','isFallbackAdapter'].map(key=>[key,surface.renderer.backend.device.adapterInfo?.[key]??null])),maxVertexBuffers:surface.renderer.backend.device.limits.maxVertexBuffers}:null}:{}),...(import.meta.env.DEV?{confirmedPauses:surface?.state?[...surface.state.pauses]:null}:{}),...(import.meta.env.DEV&&typeof data.auditActorId==='string'?{poseAudit:surface?.animalRoster?.auditPoseForQa(data.auditActorId)??null}:{}),...(import.meta.env.DEV&&data.auditHistoricalPreview===true?{historicalPreviewAudit:surface?.auditHistoricalPreview?.()??null,historicalAnimalAudit:surface?.animalRoster?.auditHistoricalRejection?.()??null}:{}),workerState,id:data.id,phase,nativeWorldBoundary:surface?.nativeWorldBoundary??null,nativeFrameReadiness:surface?.nativeFrameReadiness??null,backend:surface?.renderer.backend?.isWebGPUBackend?'WebGPU':null,state:surface?.stream?.status()??null,...(import.meta.env.DEV?{recoveryEvents:[...recoveryEvents]}:{}),lastTerrainCheckpoint:surface?.lastTerrainCheckpoint??null,presentationClock:surface?.presentationClock??null,terrain:surface?.terrain.status()??null,resident:surface?.residency.size??0,actor:!!surface?.animal,actors:surface?.animalRoster?.status()??null,workers:surface?.workerRoster?.status()??null,crates:surface?.crateRoster?.status()??null,settlements:surface?.settlements?.status()??null,crops:surface?.crops?.status()??null,agricultureVfx:surface?.agricultureVfx?.status()??null,blessingVfx:surface?.blessingVfx?.status()??null,guardianAttack:surface?.guardianAttack?.status()??null,guardianError,sky:surface?.sky?.status()??null,ground:surface?.groundStatus??null,grass:surface?.grassStatus??null,...(import.meta.env.DEV?{waterReflection:surface?.waterReflectionStatus??null,farCoverage:surface?.farCoverageStatus??null,farCoverageDiagnostic:surface?.farCoverageDiagnostic??null}:{}),syncTiming:surface?.syncTiming??null,lighting:surface?.lighting??null,assetBudget:surface?.assetBudget??null,props:surface?.biomeProps?.status()??null,motion:surface?.motionFeed?.status()??null,actorTextured,actorTextureError});return;}
 if(import.meta.env.DEV&&data.kind==='qa-restore-terrain'){try{postMessage({kind:'qa-terrain-result',id:data.id,result:surface.restoreTerrainCheckpoint(data.checkpoint)});}catch(error){postMessage({kind:'qa-terrain-error',id:data.id,message:String(error?.message??error)});}return;}
 if(import.meta.env.DEV&&data.kind==='qa-lose-device'){if(!surface?.renderer.backend?.device)throw Error('WebGPU device unavailable');surface.renderer.backend.device.destroy();return;}
 if(data.kind==='pickTerrainStroke'){try{if(!surface?.pickTerrainStroke)throw Error('WebGPU picking unavailable');const result=await surface.pickTerrainStroke(data.samples,data.camera??null);postMessage({kind:'pickResult',id:data.id,result});}catch(error){postMessage({kind:'pickError',id:data.id,message:String(error?.message??error),...(import.meta.env.DEV&&error?.message==='Stale WebGPU pick'?{reason:'frame',details:error.details??null}:{})});}return;}
 if(data.kind==='guardian-narration'){if(phase==='running')surface?.guardianAttack?.setNarration(data);return;}
 if(data.kind==='guardian-guide-clear'){if(Number.isSafeInteger(data.generation)&&data.generation>guardianGuideGeneration){guardianGuideGeneration=data.generation;surface?.guardianAttack?.setGuide(null);}return;}
 if(data.kind==='guardian-guide-set'){try{if(!presentationInputsEnabled||phase!=='running'||!surface?.guardianAttack||!Number.isSafeInteger(data.generation)||data.generation<=guardianGuideGeneration)throw Error('Guardian guide unavailable or stale');guardianGuideGeneration=data.generation;surface.guardianAttack.setGuide(null);assertPickFrame(surface,data.frame,{cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion});if(!surface.guardianAttack.setGuide(data.guide))throw Error('Guardian guide unavailable');postMessage({kind:'guardianGuideResult',id:data.id});}catch(error){postMessage({kind:'guardianGuideError',id:data.id,message:String(error?.message??error)});}return;}
 if(data.kind==='guardian-context'||data.kind==='verify-guardian-frame'){try{if(!presentationInputsEnabled||phase!=='running'||!surface)throw Error('Guardian context unavailable');assertPickFrame(surface,data.frame,{cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion});if(data.kind==='guardian-context'){const result=surface.guardianContext?.();if(!result)throw Error('Guardian context unavailable');postMessage({kind:'guardianContextResult',id:data.id,result});}else postMessage({kind:'guardianFrameResult',id:data.id});}catch(error){postMessage({kind:'guardianFrameError',id:data.id,message:String(error?.message??error)});}return;}
 if(data.kind==='verify-pick'){try{if(!surface)throw Error('WebGPU picking unavailable');const result=await surface.withNativePickTime(()=>{if(!qaFrameTracking||phase!=='running')throw Error('Camera verification unavailable');assertPickFrame(surface,data.frame,{viewportVersion:latestViewportVersion});return verifyCameraPick({surface,coordinate:data.coordinate,cameraOld:data.cameraOld,cameraNew:data.cameraNew,restoreCamera:latestCamera??data.cameraNew,expected:data.expected});});postMessage({kind:'pickResult',id:data.id,result});}catch(error){postMessage({kind:'pickError',id:data.id,message:String(error?.message??error),...(import.meta.env.DEV&&error?.message==='Stale WebGPU pick'?{reason:'frame',details:error.details??null}:{})});}return;}
 if(data.kind==='pick'){
  cancelGuardianPick();
  const source=data.strictGuardianFrame===true&&data.guardianContext===true&&phase==='running'&&!presentationHidden&&
   guardianPickFrames.findLast(item=>guardianFrameTokenMatches(item.token,data.frame));
  if(source&&data.frame.cameraVersion===latestCameraVersion&&(data.frame.viewportVersion??0)===latestViewportVersion){
   guardianPick={id:data.id,coordinate:data.coordinate,source};
   return;
  }
 }
 if(data.kind==='pick'){try{if(!surface?.pick)throw Error('WebGPU picking unavailable');const picked=await surface.withNativePickTime(()=>{if(data.guardianContext===true){if(!qaFrameTracking)throw Error('Guardian context unavailable');assertPickFrame(surface,data.frame,data.strictGuardianFrame===true?{cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion}:{viewportVersion:latestViewportVersion});}const restore=latestCamera;let result,guardianContext;try{if(data.camera)surface.setCamera(data.camera);result=surface.pick(data.coordinate);guardianContext=data.guardianContext===true?surface.guardianContext?.()??null:null;}finally{if(data.camera&&restore)surface.setCamera(restore);}return {...result,...(guardianContext?{guardianContext}:{})};});postMessage({kind:'pickResult',id:data.id,result:picked});}catch(error){postMessage({kind:'pickError',id:data.id,message:String(error?.message??error),...(import.meta.env.DEV&&error?.message==='Stale WebGPU pick'?{reason:'frame',details:error.details??null}:{})});}return;}
 if(data.kind==='presentation-visibility'){if(typeof data.hidden!=='boolean')throw Error('Invalid presentation visibility');presentationHidden=data.hidden;surface?.timelinePump?.setHistoricalVisibility(presentationHidden);if(presentationHidden){cancelGuardianPick();suspendNativeRetry();}else{armNativeRetry();resumePreparation();if(phase==='running'&&frame===null)scheduleDraw();}return;}
 if(data.kind==='prepareMicroevents'){try{if(phase!=='running'||!surface?.microevents)throw Error('Microevent presentation unavailable');await surface.microevents.prepare();if(phase==='running')postMessage({kind:'microeventPrepareResult'});}catch(error){if(phase==='running')postMessage({kind:'microeventPrepareError',message:String(error?.message??error)});}return;}
 if(data.kind==='microeventVisibility'){try{if(phase!=='running'||!surface?.microeventVisibility||!Number.isSafeInteger(data.id))throw Error('Microevent visibility unavailable');assertPickFrame(surface,data.frame,{cameraVersion:latestCameraVersion,viewportVersion:latestViewportVersion});postMessage({kind:'microeventVisibilityResult',id:data.id,visible:surface.microeventVisibility.visible(data.point)});}catch(error){postMessage({kind:'microeventVisibilityError',id:data.id,message:String(error?.message??error)});}return;}
 if(data.kind==='microeventFrame'){try{if(phase!=='running'||!surface?.microevents)throw Error('Microevent presentation unavailable');surface.microevents.update(data.frame);postMessage({kind:'microeventFrameAck',sequence:data.frame.sequence});}catch(error){surface?.microevents?.hide();postMessage({kind:'microeventFrameAck',sequence:data.frame?.sequence,error:true});postMessage({kind:'resourceError',resource:'microevents',message:String(error?.message??error)});}return;}
 if(data.kind==='camera'){if(!Number.isSafeInteger(data.cameraVersion)||data.cameraVersion<=latestCameraVersion)throw Error('Invalid camera version');latestCameraVersion=data.cameraVersion;latestCamera=data.camera;if(surface)surface.setCamera(data.camera);postMessage({kind:'cameraAck'});return;}
 if(data.kind==='awakening-selection'){if(typeof data.selecting!=='boolean'||data.targetId!==null&&(typeof data.targetId!=='string'||!data.targetId))throw TypeError('Invalid awakening selection');latestAwakeningSelection={selecting:data.selecting,targetId:data.targetId};surface?.settlements?.setAwakeningSelection(data.selecting,data.targetId);surface?.crops?.setAwakeningSelection?.(data.selecting,data.targetId);return;}
 if(data.kind==='quality'){if(!['muy_baja','baja','media','alta'].includes(data.quality))throw TypeError('Invalid world quality');latestQuality=data.quality;surface?.setQuality(latestQuality);return;}
 if(data.kind==='resize'){if(!Number.isSafeInteger(data.viewportVersion)||data.viewportVersion<=latestViewportVersion)throw Error('Invalid viewport version');latestViewportVersion=data.viewportVersion;latestSize={width:data.width,height:data.height};if(surface)surface.resize(data.width,data.height);return;}
 if(import.meta.env.DEV&&data.kind==='qaGuardianContext'){try{if(data.camera)surface?.setCamera(data.camera);postMessage({kind:'qaGuardianContextResult',id:data.id,result:surface?.guardianContext()??null});}catch(error){postMessage({kind:'qaGuardianContextError',id:data.id,message:String(error?.message??error)});}return;}
 if(data.kind==='guardianAgricultureBegin'){surface?.guardianAttack?.beginAgriculture(data.command);return;}
 if(data.kind==='guardianShieldBegin'){surface?.guardianAttack?.beginShield(data.command);return;}
 if(data.kind==='guardianAwakeningBegin'){surface?.guardianAttack?.beginAwakening(data.command);return;}
 if(data.kind==='attachNativeResourcePreparation'){
  if(phase!=='running'||!remoteGpu||nativeResourcePorts.size||data.session!==nativeResourceSession||!data.port)throw Error('Native resource attachment unavailable');
  const port=data.port,endpoint=attachNativeResourcePreparationEndpoint({port,session:data.session,prepare:(kind,resources,options)=>surface[kind](resources,options),isRunning:()=>phase==='running',canFlush:canFlushNativeResources,onCommit:resumePreparation,onError:fail,onClosed:()=>nativeResourcePorts.delete(port)});nativeResourcePorts.set(port,endpoint);return;
 }
 const resourceRequest=nativeResources.accept(data);if(resourceRequest!==false){await resourceRequest;return;}
 if(data.kind==='prepareNativeRoute'||data.kind==='releaseNativeRoute'){
  try{
   if(phase!=='running'||!remoteGpu||nativeRouteFrames.size>=256)throw Error('Native route presentation unavailable');
   const preparing=data.kind==='prepareNativeRoute',result=preparing?await surface.prepareNativeRoute(data.actorId,data.packet,{terrainManifest:data.terrainManifest}):surface.releaseNativeRoute(data.actorId,data.nativeRoute);
   if(phase!=='running')return;
   // Resource admission is not a draw acknowledgement. The existing endFrame
   // receipt settles this request only after the consumer submits fresh passes.
   const acknowledged=result===false?false:await new Promise((resolve,reject)=>{nativeRouteFrames.add({actorId:data.actorId,ref:preparing?result.nativeRoute:data.nativeRoute,expected:preparing,result,resolve,reject});resumePreparation();});
   if(phase==='running')postMessage({kind:'nativeRouteResult',id:data.id,result:acknowledged});
  }catch(error){if(phase==='running')postMessage({kind:'nativeRouteError',id:data.id,message:String(error?.message??error)});}
  return;
 }
 if(data.kind==='prepareGuardian'){await respondToWebGpuPreparation({id:data.id,kind:'guardian',prepare:()=>{if(!surface?.guardianAttack)throw Error('Guardian presentation unavailable');void surface.agricultureVfx?.prepareAssets().catch(()=>{});return surface.guardianAttack.prepare({awakening:data.awakening??false});},send:message=>postMessage(message),isOpen:()=>phase==='running'||phase==='recovering'});return;}
 if(data.kind==='prepareStructure'){await respondToWebGpuPreparation({id:data.id,kind:'structure',prepare:()=>{if(!surface?.settlements)throw Error('Structure presentation unavailable');return surface.settlements.preparePreview(data.structureKind,data.key);},send:message=>postMessage(message),isOpen:()=>phase==='running'||phase==='recovering'});return;}
 if(data.kind==='villagePreviewShow'){if(!surface?.settlements)throw Error('Village preview unavailable');surface.settlements.showVillagePreview(data.preview);if(typeof data.preview?.feedbackId==='string'&&data.preview.feedbackId)structureFrames.set(data.preview.feedbackId,null);return;}
 if(data.kind==='villagePreviewClear'){surface?.settlements?.clearVillagePreview();return;}
 if(data.kind==='villagePreviewConfirm'){surface?.settlements?.confirmVillagePreview(data.targetId);return;}
 if(data.kind==='structureBegin'){surface?.settlements?.watchPreviewStatus(data.command?.id);const begun=runWebGpuPreview({resource:'structure-preview',begin:()=>surface?.settlements?.beginPreview(data.command),report:notice=>postMessage({kind:'resourceError',...notice})});if(!begun)surface?.settlements?.abandonPreview(data.command?.id);if(typeof data.command?.id==='string')structureFrames.set(data.command.id,null);return;}
 if(data.kind==='structureConfirm'){surface?.settlements?.confirmPreview(data.id,data.targetId);return;}
 if(data.kind==='structureReject'){structureFrames.delete(data.id);surface?.settlements?.rejectPreview(data.id);surface?.settlements?.forgetPreviewStatus(data.id);return;}
 if(data.kind==='structureFrameAck'){structureFrames.delete(data.id);surface?.settlements?.forgetPreviewStatus(data.id);return;}
 if(data.kind==='prepareCrops'){await respondToWebGpuPreparation({id:data.id,kind:'crop',prepare:()=>{if(!surface?.crops)throw Error('Crop presentation unavailable');return surface.crops.prepare();},send:message=>postMessage(message),isOpen:()=>phase==='running'||phase==='recovering'});return;}
 if(data.kind==='prepareCropSpecies'){await respondToWebGpuPreparation({id:data.id,kind:'crop',prepare:()=>{if(!surface?.crops)throw Error('Crop presentation unavailable');return surface.crops.prepareSpecies(data.species);},send:message=>postMessage(message),isOpen:()=>phase==='running'||phase==='recovering'});return;}
 if(data.kind==='preferCropSpecies'){if(!surface?.crops)throw Error('Crop presentation unavailable');surface.crops.preferSpecies(data.species);return;}
 if(data.kind==='cropBegin'){const begun=runWebGpuPreview({resource:'crop-preview',begin:()=>surface?.crops?.beginProvisional(data.id,data.species,data.x,data.z),report:notice=>postMessage({kind:'resourceError',...notice})});if(!begun)surface?.crops?.abandonProvisional(data.id);if(typeof data.id==='string')cropFrames.set(data.id,null);return;}
 if(data.kind==='cropConfirm'){surface?.crops?.confirmProvisional(data.id,data.targetId);return;}
 if(data.kind==='cropReject'){cropFrames.delete(data.id);surface?.crops?.rejectProvisional(data.id);return;}
 if(data.kind==='cropFrameAck'){cropFrames.delete(data.id);surface?.crops?.forgetPreviewFrame(data.id);return;}
 if(data.kind==='prepareProvisionalFalls'){surface?.animalRoster?.prepareProvisionalFalls();return;}
 if(data.kind==='guardianBegin'){beginWebGpuGuardianImpact(surface?.guardianAttack,surface?.animalRoster,data.command,null,surface?.timelinePump?.deferUntilBoundary?.bind(surface.timelinePump)??null);return;}
 if(data.kind==='guardianResolve'){if(data.accepted===false)surface?.timelinePump?.cancelDeferred?.(`attack:${data.id}`);surface?.guardianAttack?.resolve(data.id,data.accepted);surface?.animalRoster?.resolveImpact(data.id,data.accepted,data.sequence);return;}
 throw Error('Unknown world worker message');
 }catch(error){fail(error);}};
