import {readFileSync} from 'node:fs';
import {MessageChannel} from 'node:worker_threads';
import {executeWithDrawClock} from '../../src/simulation/advance-draw-clock-boundary.js';
import {createSimulationAuthority} from '../../src/simulation/simulation-authority.js';
import {serialize} from '../../src/persistence/snapshots.js';
import {attachNativeResourcePreparationEndpoint} from '../../src/rendering/native-resource-preparation-receiver.js';
import {nativeResourceAdmissionProfile} from '../../src/world/native-resource-admission-profiles.js';
import {sameNativeAnimalCropReference} from '../../src/world/native-animal-crop-resource.js';
import {barrierRuinAnimalMotion} from '../../src/world/native-barrier-addition.js';
import {centerRuinAnimalOwners,centerRuinClockRevocations,centerRuinStrikeCompletions} from '../../src/world/native-center-ruin-source.js';
import {pair,fixture,flush,preparedWorldDraw} from './remote-webgpu-fixture.js';
import {prepareHomeAbsenceDraw} from './native-home-arrival-remote.js';
import {nativeGateStopCodec,NATIVE_STOP_POSE_FIELDS} from '../../src/world/native-worker-route-stop-codec.js';
import {nativeClockResourceEnd} from '../../src/rendering/native-clock-resource-end.js';
import {nativeAnimalCropPublicationMatches} from '../../src/simulation/raids.js';
import {shieldExpiryRequiresSubmission} from '../../src/world/native-shield-workday.js';

const module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??new URL('../../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const kinds={prepareNativeAnimalCropRouteResources:['animal-crop-route'],prepareNativeAnimalCropStrikeResources:['animal-crop-strike'],prepareNativeFarmArrivalResources:['farm-arrival','farmArrivalTemplate','nativeFarmArrival'],prepareNativeIdleStrollResources:['idle-stroll','strollTemplate','nativeStroll'],prepareNativeIdleCycleResources:['idle-cycle','cycleTemplate','nativeIdleCycle'],prepareNativeInitialIdleBodyResources:['initial-idle-body','initialBodyTemplate','nativeInitialIdleBody'],prepareNativeHomeRouteResources:['home-route','homeTemplate','nativeHome'],prepareNativeHomeArrivalResources:['home-arrival'],prepareNativeTaskStartResources:['task-start','startTemplate','nativeStart'],prepareNativeTaskActionResources:['task-action','actionTemplate','nativeAction'],prepareNativeTaskConsequenceResources:['task-consequence','consequenceTemplate','nativeConsequence'],prepareNativeTaskSettlementResources:['task-settlement','settlementTemplate','nativeSettlement']};

// Actual authority and both production ports, existing remote draw Host and
// retained packets; the GPU queue is deterministic, not hardware/visual QA.
export async function nativeProductionAuthority(state,{chunkKeys=Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),nativeWorkerLifecycle=false,qualifyFarmFlee=false,qualifyAnimalCrop=false,qualifyRaidEncounter=false,recoverEncounterLoss=false,qualifyShieldExpiry=false,qualifyRunningShield=false,emptyBeastPhysics=false,nativeBootstrap=null,navigationView=null,raidWaitBindings=null,onPrepare=()=>{},onReady=()=>{},onCommit=null,attach=true,transportSession=null,onNativeIntentControlError=()=>{},onRetainedHomeFlight,compactPausedAcks=false,compactViewAcks=false,observeWorldMotion=false,captureHistoricalEvents=false,retainTerrainHistory=false,drawAllFarmActors=false,drawCropCohort=false,drawFarmGate=false,drawStrollGate=false,drawNow=()=>Number.MAX_SAFE_INTEGER,prepareNativeTerrainResources=null,onTerrainChunk=null,getTerrainManifest=()=>({epoch:'deterministic-host-test',chunks:[]})}={}){
 const controlSession=transportSession??'production-control',resourceSession=transportSession??'production-resources';
 const faults=[],authority=createSimulationAuthority(module,serialize(state),chunkKeys,{nativeWorkerLifecycle,qualifyFarmFlee,qualifyAnimalCrop,qualifyRaidEncounter,recoverEncounterLoss,qualifyShieldExpiry,qualifyRunningShield,nativeBootstrap,navigationView,raidWaitBindings,getTerrainManifest,prepareNativeTerrainResources,onTerrainChunk,compactPausedAcks,compactViewAcks,observeWorldMotion,captureHistoricalEvents,retainTerrainHistory,onNativeIntentControlError:e=>{faults.push(String(e));onNativeIntentControlError(e);}});
 const [sourcePort,drawPort]=pair();
 let recoveredGateIdleGroup;
 let graphics=await fixture({capabilities:{nativeAnimalCropVersion:1,width:20,height:10,format:'rgba8unorm',nativeTaskRouteStopVersion:1,nativeTaskRouteStopClockVersion:1,nativeTaskRouteStopGateVersion:1,nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1,nativeRestoredWallRepairVersion:1,nativeFarmArrivalVersion:1,nativeFarmArrivalStopVersion:1,nativeFarmArrivalStopClockVersion:1,nativeFarmArrivalStopGateVersion:1,nativeTaskStartVersion:1,nativeTaskSettlementVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeTaskConsequenceVersion:1,nativeDeferredResumeVersion:1,nativeTaskActionVersion:1,nativeTaskActionRestoreVersion:1,nativeTaskActionClockVersion:1,nativeResumeVersion:1,nativeSuspendedVersion:1,nativeHomeRouteVersion:1,nativeIdleStrollVersion:1,nativeIdleStrollStopVersion:1,nativeIdleStrollStopClockVersion:1,nativeIdleStrollStopGateVersion:1,nativeHomeArrivalVersion:1},onRetainedHomeFlight},{intentControl:{port:drawPort,session:controlSession},absoluteNow:drawNow});
 const originalGraphics=graphics,records=[];
 let resourcePorts=new MessageChannel();
 let confirmed=state,confirmedRecoveryExit=null;
 function cropCohortGroups(exclude){
  const latest=new Map();
  for(const record of records)if(record.cropBinding&&record.cropGraphics===graphics)
   latest.set(record.cropBinding.reference.actorId,record);
  return [...latest].filter(([id,record])=>id!==exclude&&nativeAnimalCropPublicationMatches(confirmed,record.cropBinding))
   .map(([,record])=>record.cropGroup);
 }
 const farmGroups=new Map();
 const clock={version:1,epoch:0,elapsed:state.elapsed,safeUntil:Number.MAX_SAFE_INTEGER,anchorAbsoluteMs:0,paused:false,segments:[{start:state.elapsed,end:Number.MAX_SAFE_INTEGER,rate:1,realDuration:Number.MAX_SAFE_INTEGER-state.elapsed}]};
 const openEndpoint=port=>attachNativeResourcePreparationEndpoint({port,session:resourceSession,isRunning:()=>true,onError:e=>faults.push(String(e)),prepare:async(method,resources,options)=>{
  if(method==='prepareNativeShieldGeometry'){
   const record={kind:'shield-geometry',resources,committed:false,aborted:false};records.push(record);
   await onReady(record);
   return {shield:resources,abort(){record.aborted=true;}};
  }
  if(method==='prepareNativeGateResources'&&resources.kind==='native-center-ruin-proposal'){
   const record={kind:'center-ruin',resources,minSequence:options.minSequence,committed:false,aborted:false};
   records.push(record);
   await onPrepare(record);
   const center=resources.nativeCenterRuin,start=center.boundary.effectiveTime,end=center.end;
   try{await graphics.client.whenFrameSettled({nativeCenterRuin:center});}
   catch(error){if(!['remote-frame-native-route-obsolete','remote-frame-native-mutation-obsolete','remote-frame-native-clock-obsolete'].includes(error?.code))throw error;}
   if(options.signal.aborted)throw new DOMException('Preparation cancelled','AbortError');
   const revoked=new Set(centerRuinClockRevocations(center));
   const owners=centerRuinAnimalOwners(center).filter(owner=>!revoked.has(owner)||
    record.includeCompletedStrike&&centerRuinStrikeCompletions(center).includes(owner));
   const routes=owners.map(({preparedReference})=>records.findLast(item=>item.kind===(preparedReference.kind===27?'animal-crop-strike':'animal-crop-route')&&item.committed&&
    sameNativeAnimalCropReference(item.resources.reference,preparedReference)));
   if(routes.some(route=>!route))throw Error('Center fixture has no matching animal rig');
   const metadata={nativeWorldBoundary:center.boundary,preparedCenterRuin:record.preparedCenterRuin??center,
    clock:{...clock,elapsed:start,safeUntil:end,segments:[{start,end,rate:1,realDuration:end-start}]}};
   const home=center.home&&records.findLast(item=>item.kind==='home-route'&&item.committed);
   if(center.home&&!home)throw Error('Center fixture has no matching Home rig');
   const homeGroups=home?[...(record.omitClock==='Home'?[]:[home.homeGroup??graphics.group]),...(home.gateGroups??[])]:[];
   const included=record.omitClock==='strike-peer'?routes.filter(route=>route.kind!=='animal-crop-strike'):
    routes.slice(0,record.omitClock==='retreat-peer'?-1:routes.length);
   const animalGroups=record.omitClock==='animal'?[]:included.map(route=>route.cropGroup);
   if(record.extraAnimalClock)animalGroups.push(record.extraAnimalClock);
   const groups=[...animalGroups,...homeGroups,...(record.retainedGateGroups??[])];
   const packet=await prepareExistingGroup(graphics,groups,metadata,options.signal,record.beforeDraw);
   packet.presented.catch(()=>{});record.packet=packet;
   try{await onReady(record,options);}catch(error){packet.abort();throw error;}
   return {preparedWorldBoundary:packet.preparedWorldBoundary,preparedCenterRuin:center,preparedFrameSequence:packet.sequence,presented:packet.presented,valid:packet.valid,
    commit(data){record.commit=data;record.committed=packet.commit(data.worldBoundary,data.nativeCenterRuin);if(record.committed)onCommit?.(record,data);return record.committed;},
    abort(){record.aborted=true;packet.abort();}};
  }
  if(method==='prepareNativeGateResources'&&resources.kind===12&&resources.phase==='proposal'&&resources.gates?.every(gate=>gate.worldBoundary)){
   const record={kind:'gate-motion',resources,committed:false,aborted:false};records.push(record);
   const boundary=resources.worldBoundary,at=boundary.effectiveTime;
   await graphics.client.whenFrameSettled();
   await onPrepare(record,options);
   // A replacement may bind the acquired reference instead of the prepared one.
   // The record list also contains approaches and retreats from previous raids.
   const activeBindings=graphics.host.inspect().nativeRouteFrame?.bindings??[];
   const route=records.findLast(item=>item.kind==='animal-crop-route'&&item.committed&&item.cropGraphics===graphics&&
    activeBindings.some(row=>row.nativeAnimalCrop&&
     (sameNativeAnimalCropReference(row.nativeAnimalCrop,item.cropBinding.preparedReference)||
      sameNativeAnimalCropReference(row.nativeAnimalCrop,item.cropBinding.reference))));
   const groups=resources.gates.map(gate=>{
    const buffer=graphics.client.device.createBuffer({size:16,usage:72});
    graphics.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
    graphics.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:at,resourceEnd:nativeClockResourceEnd(at,gate.endTime),
     nativeGate:{gateId:gate.gateId,worldBoundary:boundary}});
    return graphics.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   });
   record.gateGroups=groups;
   const idle=resources.retainedIdleCycle;
   const retained=route?[route.cropGroup]:idle?[recoveredGateIdleGroup??graphics.group]:[];
   const packet=await prepareExistingGroup(graphics,[...retained,...groups],
    {nativeWorldBoundary:boundary,...(options.confirmGateMotion?{preparedGateMotorIds:resources.gates.map(gate=>gate.gateId),
      ...(idle?{preparedGateIdleCycle:idle}:{})}:{}),
     clock:{...clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},options.signal);
   packet.presented.catch(()=>{});record.packet=packet;
   try{await onReady(record,options);}catch(error){packet.abort();throw error;}
   return {preparedWorldBoundary:packet.preparedWorldBoundary,preparedFrameSequence:packet.sequence,presented:packet.presented,valid:packet.valid,
    commit(data){record.committed=packet.commit(data.worldBoundary);if(record.committed)onCommit?.(record,data);return record.committed;},
    abort(){record.aborted=true;packet.abort();}};
  }
  if(method==='prepareNativeGateResources'&&[3,4].includes(resources.kind)){
   const record={kind:'shield',resources,minSequence:options.minSequence,committed:false,aborted:false};
   if(options.shieldGeometry&&(options.shieldGeometry.shield.spell.id!==resources.nativeShield.spell.id||resources.kind!==3))throw Error('Invalid fixture Shield geometry');
   records.push(record);
   await onPrepare(record);
   await graphics.client.whenFrameSettled();
   if(options.signal.aborted)throw new DOMException('Preparation cancelled','AbortError');
   const lastActorPacket=records.findLast(item=>item.committed&&item.kind!=='shield');
   const stopped=records.findLastIndex(item=>item.committed&&item.resources.nativeShieldCropStop)>records.indexOf(lastActorPacket);
   const recoveryExit=lastActorPacket?.cropBinding&&confirmedRecoveryExit==='animal-'+lastActorPacket.cropBinding.reference.actorId;

   const workday=resources.preparedWorkdayShield;
   const strikeClock=workday?.strike?{preparedWorkdayShield:workday,nativeWorldBoundary:workday.boundary,
     clock:{...clock,elapsed:workday.boundary.effectiveTime,safeUntil:workday.end,paused:false,
      segments:[{start:workday.boundary.effectiveTime,end:workday.end,rate:1,realDuration:workday.end-workday.boundary.effectiveTime}]}}:null;
   const packet=strikeClock?await prepareExistingGroup(graphics,workday.version===3?lastActorPacket.cropGroup:[],strikeClock,options.signal):resources.preparedWorkdayShield?
      await preparedWorldDraw({...graphics,clock},resources.worldBoundary,0,options.signal,(()=>{
       const start=resources.worldBoundary.effectiveTime,end=resources.preparedWorkdayShield.home?.requestedAt??resources.preparedWorkdayShield.end;
       const rate=resources.preparedWorkdayShield.rate??1;
       const idle=resources.preparedWorkdayShield.idle?.reference;
       if(idle)graphics.client.registerClockBinding(graphics.buffer,{byteOffset:0,semantic:'relative',
         epoch:idle.worldBoundary.effectiveTime,nativeIdleCycle:idle});
       return {preparedWorkdayShield:resources.preparedWorkdayShield,
         clock:{...clock,elapsed:start,safeUntil:end,paused:false,segments:[{start,end,rate,realDuration:(end-start)/rate}]}};
      })()):resources.nativeShieldCropStop?
    await prepareExistingGroup(graphics,[],{clock,nativeWorldBoundary:resources.worldBoundary,preparedShieldCropStop:resources.nativeShieldCropStop},options.signal):
    resources.nativeShieldCropExpiry?await prepareExistingGroup(graphics,[],{clock,nativeWorldBoundary:resources.worldBoundary,preparedShieldCropExpiry:resources.nativeShieldCropExpiry},options.signal):
    stopped||recoveryExit?await prepareExistingGroup(graphics,[],{clock,nativeWorldBoundary:resources.worldBoundary},options.signal):lastActorPacket?.cropGroup?await prepareExistingGroup(graphics,lastActorPacket.cropGroup,{clock,nativeWorldBoundary:resources.worldBoundary},options.signal):drawAllFarmActors?await prepareExistingGroup(graphics,[...farmGroups.values()],{clock,nativeWorldBoundary:resources.worldBoundary},options.signal):lastActorPacket?.kind==='home-arrival'?
    await prepareExistingGroup(graphics,[],{clock,nativeWorldBoundary:resources.worldBoundary},options.signal):
    await preparedWorldDraw({...graphics,clock},resources.worldBoundary,0,options.signal);
   packet.presented.catch(()=>{});record.packet=packet;
   try{await onReady(record);}catch(error){packet.abort();throw error;}
   return {preparedWorldBoundary:packet.preparedWorldBoundary,valid:packet.valid,
    ...(shieldExpiryRequiresSubmission(workday)?{preparedFrameSequence:packet.sequence,presented:packet.presented}:{}),
    ...(resources.preparedWorkdayShield?{preparedWorkdayShield:resources.preparedWorkdayShield}:{}),
    commit(data){record.committed=packet.commit(data.worldBoundary,data.acquiredWorkdayShield);if(record.committed){record.commit=data;onCommit?.(record,data);}return record.committed;},
    abort(){record.aborted=true;packet.abort();}};
  }
  const barrier=method==='prepareNativeBarrierAdditionResources';
  const [kind,template,clockField]=barrier?['barrier-addition']:method==='prepareNativeGateResources'&&resources.kind===12?['idle-stroll-stop']:method==='prepareNativeGateResources'&&resources.kind===25?['task-route-stop']:method==='prepareNativeGateResources'&&resources.kind===24?['farm-arrival-stop']:kinds[method],profile=nativeResourceAdmissionProfile(kind),reference=profile.reference(resources),record={kind,resources,minSequence:options.minSequence,terrainManifest:options.terrainManifest,...(barrier?{nativeBarrierWallEntities:options.nativeBarrierWallEntities}:{}),committed:false,aborted:false};records.push(record);
  await onPrepare(record,options);
  if(options.signal.aborted)throw new DOMException('Preparation cancelled','AbortError');
  // Same single-generation backpressure used by the real WorldSurface.
  const crop=kind.startsWith('animal-crop-');
  try{await graphics.client.whenFrameSettled(crop?{nativeAnimalCrop:reference}:undefined);}
  catch(error){if(!crop||error.cropHandoff!==true)throw error;}
  if(options.signal.aborted)throw new DOMException('Preparation cancelled','AbortError');
  const stationary=['initial-idle-body','idle-cycle','task-settlement'].includes(kind),acting=kind==='task-action',arrival=kind==='home-arrival';
  const stopped=['farm-arrival-stop','task-route-stop','idle-stroll-stop'].includes(kind);
  let farmGroup=null,taskGroup=null;
  if(!crop&&!arrival&&!stopped&&!barrier){
   let buffer=graphics.buffer;
   const homePhase=kind==='home-route'&&record.homeOriginPhase;
   if(homePhase||drawAllFarmActors&&kind==='farm-arrival'||(kind==='task-start'||kind==='task-consequence')&&record.retainPriorWorkerClock){
    buffer=graphics.client.device.createBuffer({size:16,usage:72});
    graphics.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
    const group=graphics.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
    if(homePhase){record.homeGroup=group;record.homePhaseBuffer=buffer;}
    else if(kind==='task-start'||kind==='task-consequence')taskGroup=group;
    else farmGroup=group;
   }
   const resourceEnd=kind==='home-route'?nativeClockResourceEnd(resources.startTime,resources.endTime):resources.endTime;
   graphics.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:stationary?resources.worldBoundary.effectiveTime:resources.startTime,...(stationary||acting?{}:{resourceEnd}),[clockField]:reference});
   if(homePhase)
    graphics.client.registerClockBinding(buffer,{byteOffset:4,semantic:'origin-modulo',epoch:resources.startTime,period:1.25,nativeHome:reference});
  }
  let preparedTemplate=reference;
  const removal=reference?.removal;
  if(removal?.retainedDeliveries&&record.retainCarry?.forgeBody)preparedTemplate={...reference,removal:{...removal,
   retainedDeliveries:removal.retainedDeliveries.map(owner=>({...owner,bodyId:owner.bodyId+1000}))}};
  const metadata=barrier?{nativeBarrierAdditionTemplate:preparedTemplate}:undefined;
  const previousStop=barrier?records.findLast(prior=>['farm-arrival-stop','task-route-stop'].includes(prior.kind)&&prior.committed):null;
  if(previousStop)await previousStop.packet.presented;
  let cropGroup;
  if(crop){
   const {nativeClockResourceEnd}=await import('../../src/rendering/native-clock-resource-end.js');
   const ref=reference,epoch=ref.worldBoundary.effectiveTime,resourceEnd=ref.kind===26?nativeClockResourceEnd(epoch,ref.endTime):ref.endTime;
   const buffer=graphics.client.device.createBuffer({size:16,usage:72});graphics.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   cropGroup=graphics.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   record.cropGroup=cropGroup;record.cropBuffer=buffer;record.cropGraphics=graphics;
   for(const byteOffset of ref.purpose==='retreat'?[0,4]:[0])
    graphics.client.registerClockBinding(buffer,{byteOffset,semantic:'relative',epoch,resourceEnd,nativeAnimalCrop:ref});
  }
  const homeSource=kind==='home-route'?reference.sourceRequest:arrival?reference.sourceHome.reference.sourceRequest:null;
  // Home19 and Home18 after a restored GetUp can overlap Strike27.
  // Use the acquired end time and the current Draw's group.
  const latestPeer=homeSource?.raidSpawnSequence&&!homeSource.recoveryHit&&records.findLast(r=>{
   const strike=r.kind==='animal-crop-strike'&&(arrival||homeSource.flightRecoveryHit&&r.acquiredReference?.restore);
   if(!r.committed||r.kind!=='animal-crop-route'&&!strike)return false;
   const world=r.resources.reference.worldBoundary;
   return world.authorityEpoch===homeSource.authorityEpoch&&world.nativeSession===homeSource.nativeSession&&
    (homeSource.flightRecoveryHit?r.acquiredReference?.purpose==='center'&&world.effectiveTime<=homeSource.requestedAt&&
     r.acquiredReference.endTime>=resources.worldBoundary.effectiveTime:world.effectiveTime>=homeSource.requestedAt);
  });
  const peer=latestPeer?.cropGraphics===graphics&&
   (latestPeer.kind!=='animal-crop-strike'||latestPeer.acquiredReference.endTime>resources.worldBoundary.effectiveTime)?latestPeer:null;
  if((kind==='home-route'||kind==='task-start'||kind==='task-consequence'||drawFarmGate&&kind==='farm-arrival'||drawStrollGate&&kind==='idle-stroll')&&resources.gates.length)record.gateGroups=resources.gates.map(gate=>{
   const buffer=graphics.client.device.createBuffer({size:16,usage:72});
   graphics.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   graphics.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:resources.startTime,
    ...(kind==='home-route'?{resourceEnd:nativeClockResourceEnd(resources.startTime,gate.endTime)}:{}),
    nativeGate:{gateId:gate.gateId,worldBoundary:resources.worldBoundary}});
   return graphics.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  });
  const activeHome=records.findLast(r=>r.committed&&(r.kind==='home-route'||r.kind==='home-arrival'));
  const gateGroups=record.gateGroups??(kind==='home-route'&&homeSource?.flightRecoveryHit?[]:activeHome?.kind==='home-route'?
   activeHome.gateGroups?.filter((_,index)=>!arrival||reference.sourceHome.gateIds.includes(activeHome.resources.gates[index].gateId)):null);
  const cropWithHome=crop&&!options.encounterRetreat&&activeHome?.kind==='home-route'&&
   activeHome.resources.sourceRequest?.raidSpawnSequence;
  let packet;
  if(barrier&&reference.collapse){
   const {at,end,rate=1}=reference.collapse;
   const retained=barrierRuinAnimalMotion(reference);
   const owner=retained&&records.findLast(r=>r.committed&&r.cropGraphics===graphics&&r.cropBinding?.assignmentSequence===retained.assignmentSequence);
   if(retained&&!owner)throw Error('Fixture lacks its acquired animal route');
   const groups=reference.home?[owner.cropGroup,activeHome.homeGroup??graphics.group,...(record.omitHomeMotor?[]:activeHome.gateGroups??[])]:record.emptyWallRuinCohort?[]:owner?.cropGroup??graphics.group;
   packet=await prepareExistingGroup(graphics,groups,{...metadata,nativeWorldBoundary:resources.worldBoundary,
    clock:{...clock,elapsed:at,safeUntil:end,paused:false,segments:[{start:at,end,rate,realDuration:(end-at)/rate}]}},options.signal);
  }else if(crop&&drawCropCohort){
   const at=resources.worldBoundary.effectiveTime;
   const groups=[...cropCohortGroups(reference.actorId),cropGroup];
   const metadata={nativeAnimalCropTemplate:reference,nativeWorldBoundary:resources.worldBoundary,
    clock:{...clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
   if(record.retiredCrop){
    const submissions=graphics.gpu.canvasSubmissions.length;
    const failure=await prepareExistingGroup(graphics,[record.retiredCrop.cropGroup,...groups],metadata,options.signal)
     .then(()=>null,error=>error);
    record.checkRetiredCropCapture(failure,graphics.gpu.canvasSubmissions.length-submissions);
   }
   packet=await prepareExistingGroup(graphics,groups,metadata,options.signal);
  }else if(farmGroup){
   const groups=new Map(farmGroups);groups.set(reference.actorId,farmGroup);
   packet=await prepareExistingGroup(graphics,[...groups.values()],{clock,nativeWorldBoundary:resources.worldBoundary,nativeFarmArrivalTemplate:reference},options.signal,record.beforeDraw);
  }else if(taskGroup||(kind==='farm-arrival'||kind==='task-start'||kind==='task-consequence'||kind==='idle-stroll')&&record.gateGroups?.length){
   const templateKey={'task-start':'nativeTaskStartTemplate','task-consequence':'nativeTaskConsequenceTemplate','farm-arrival':'nativeFarmArrivalTemplate','idle-stroll':'nativeIdleStrollTemplate'}[kind];
   packet=await prepareExistingGroup(graphics,[taskGroup??graphics.group,...(record.gateGroups??[])],
    {clock,nativeWorldBoundary:resources.worldBoundary,[templateKey]:reference},options.signal);
   }else if(barrier&&(removal?.retainedDeliveries||removal?.retainedStrolls||removal?.retainedHomes)){
    const sourceKind=removal.retainedHomes?'home-route':removal.retainedStrolls?'idle-stroll':'task-consequence';
    const source=records.findLast(item=>item.kind===sourceKind&&item.committed);
    const retained=record.omitHomeMotor?[]:source.gateGroups.filter((_,index)=>source.resources.gates[index].gateId!==Number(reference.removal.entityId.slice(10)));
    packet=await prepareExistingGroup(graphics,[...(record.retainCarry?.omitClock||record.omitStrollClock||record.omitHomeClock?[]:[source.homeGroup??graphics.group]),...retained],
      {clock,nativeWorldBoundary:resources.worldBoundary,...metadata},options.signal);
   }else if(kind==='task-settlement'&&reference.sourceCarry.gateIds.length){
   const carry=records.findLast(item=>item.kind==='task-consequence'&&item.committed);
   packet=await prepareExistingGroup(graphics,[graphics.group,...(carry?.gateGroups?.filter((_,index)=>reference.sourceCarry.gateIds.includes(carry.resources.gates[index].gateId))??[])],
    {clock,nativeWorldBoundary:resources.worldBoundary,nativeTaskSettlementTemplate:reference},options.signal);
  }else if(gateGroups?.length&&(kind==='home-route'||arrival)){
   const groups=arrival?[...gateGroups]:[record.homeGroup??graphics.group,...gateGroups];
   if(peer)groups.push(peer.cropGroup);
   packet=await prepareExistingGroup(graphics,groups,
    {clock,nativeWorldBoundary:resources.worldBoundary,[arrival?'nativeHomeArrivalTemplate':'nativeHomeRouteTemplate']:reference},options.signal);
  }else packet=peer?await prepareExistingGroup(graphics,arrival?peer.cropGroup:[peer.cropGroup,record.homeGroup??graphics.group],
    {clock,nativeWorldBoundary:resources.worldBoundary,[arrival?'nativeHomeArrivalTemplate':'nativeHomeRouteTemplate']:reference},options.signal):crop?await prepareExistingGroup(graphics,cropWithHome?[cropGroup,activeHome.homeGroup??graphics.group,...(gateGroups??[])]:cropGroup,{nativeAnimalCropTemplate:reference,nativeWorldBoundary:resources.worldBoundary,
   ...(options.encounterRetreat?{encounterRetreatDraft:options.encounterRetreat.source}:{}),
   clock:{...clock,safeUntil:resources.worldBoundary.effectiveTime,elapsed:resources.worldBoundary.effectiveTime,segments:[],paused:true}},options.signal):stopped?await prepareWorkerStoppedDraw(graphics,reference,records,record,options.signal):arrival?await prepareHomeAbsenceDraw({...graphics,clock},resources):previousStop?await prepareExistingGroup(graphics,previousStop.stoppedGroup,{clock,nativeWorldBoundary:resources.worldBoundary,...metadata},options.signal):await preparedWorldDraw({...graphics,clock,[template]:reference},resources.worldBoundary,0,options.signal,metadata);packet.presented.catch(()=>{});record.packet=packet;
  try{await onReady(record,options);}catch(error){packet.abort();throw error;}
  return {...(stopped?{canonicalPropsUnmasked:true}:{}),...(options.encounterRetreat||options.confirmCropMotion||options.confirmFarmStop||stopped&&reference.carryFlight?{preparedFrameSequence:packet.sequence,presented:packet.presented}:{}),
   preparedWorldBoundary:packet.preparedWorldBoundary,[profile.templateField]:reference,valid:packet.valid,commit(data){record.committed=packet.commit(data.worldBoundary,data[profile.bindingField]);if(record.committed){if(crop){record.cropBinding=data[profile.bindingField];record.acquiredReference=record.cropBinding.reference;}if(farmGroup)farmGroups.set(reference.actorId,farmGroup);onCommit?.(record,data);}return record.committed;},abort(){record.aborted=true;packet.abort();}};
 }});
 let endpoint=openEndpoint(resourcePorts.port2),sequence=0;
 const result={retireResourceEndpoint:()=>endpoint.dispose(),authority,...graphics,records,faults,clock,controlPort:sourcePort,resourcePort:resourcePorts.port1,
  dispatch(command){return result.command(command,executeWithDrawClock);},
  command(command,execute=(owner,c)=>owner.execute(c)){
   const response=execute(authority,{...command,sequence:++sequence});
   if(drawCropCohort){
    const remember=value=>{
     if(typeof value?.snapshot==='string'){
      confirmed=JSON.parse(value.snapshot);
      confirmedRecoveryExit=value.physicsPose?.visualTransition==='recovery-exit'?value.physicsPose.actorId:null;
     }
     return value;
    };
    return response instanceof Promise?response.then(remember):remember(response);
   }
   return response;
  },
  async structureCommand(command){const captured={...command,sequence:++sequence};await authority.beginNativeStructureCommand(captured);return authority.execute(captured);},
  snapshot(){return JSON.parse(result.command({kind:'snapshot'}).snapshot);},
  advance(seconds=.05){return JSON.parse(result.command({kind:'advance',seconds,nightFastForward:false,steps:2}).snapshot);},
  drawRetiredCarryMotor(gateId,at,boundary){
   const carry=records.findLast(item=>item.kind==='task-consequence'&&item.committed);
   const index=carry.resources.gates.findIndex(gate=>gate.gateId===gateId);
   const metadata={clock:{...clock,elapsed:at,safeUntil:at,paused:true,segments:[]},nativeWorldBoundary:boundary};
   encodeExistingGroup(graphics,[graphics.group,carry.gateGroups[index]],metadata);
   return graphics.client.endFrame(metadata);
  },
  drawCropCohort(at=confirmed.elapsed,worldBoundary=null){
   const latest=records.findLast(record=>record.cropBinding||record.kind==='center-ruin'&&record.committed);
   const metadata={nativeWorldBoundary:worldBoundary??latest.cropBinding?.reference.worldBoundary??latest.commit.worldBoundary,
    clock:{...clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
   encodeExistingGroup(graphics,cropCohortGroups(),metadata);
   return graphics.client.endFrame(metadata);
  },
  async attach(){result.snapshot();await authority.attachNativeIntentControl(sourcePort,controlSession);await authority.attachNativeResourcePreparation(resourcePorts.port1,resourceSession);},
  async attachRecoveredResources(replacement,{carryGateGroups,homeGateGroups,strollGateGroups,cropGroups=null,stoppedFarmGroups=null,gateIdleGroup=null}={}){
   const carry=carryGateGroups&&records.findLast(item=>item.kind==='task-consequence'&&item.committed);
   if(carryGateGroups&&carry?.gateGroups?.length!==carryGateGroups.length)throw Error('Replacement must restore all Carry gate groups');
   const home=homeGateGroups&&records.findLast(item=>item.kind==='home-route'&&item.committed);
   if(homeGateGroups&&home?.resources.gates.length!==homeGateGroups.length)throw Error('Replacement must restore all Home gate groups');
   const stroll=strollGateGroups&&records.findLast(item=>item.kind==='idle-stroll'&&item.committed);
   if(strollGateGroups&&stroll?.gateGroups?.length!==strollGateGroups.length)throw Error('Replacement must restore all Idle22 gate groups');
   const crops=(cropGroups??[]).map(({ref,group})=>{
    const record=records.findLast(item=>item.committed&&item.cropBinding?.reference.actorId===ref.actorId);
    if(!record||!sameNativeAnimalCropReference(record.cropBinding.reference,ref))throw Error('Replacement lost the acquired crop group');
    return {record,group};
   });
   const stoppedFarms=(stoppedFarmGroups??[]).map(({selector,group})=>{
    const record=records.findLast(item=>item.committed&&item.kind==='farm-arrival-stop'&&
     nativeResourceAdmissionProfile(item.kind).reference(item.resources).sourceRoute.actorId===selector.actorId);
    if(!record)throw Error('Replacement lost its acquired Stop24 group');
    return {record,group};
   });
   const ports=new MessageChannel(),nextEndpoint=openEndpoint(ports.port2),previous=graphics;
   graphics=replacement;
   try{await authority.attachNativeResourcePreparation(ports.port1,resourceSession);}
   catch(error){graphics=previous;nextEndpoint.dispose();ports.port1.close();ports.port2.close();throw error;}
   resourcePorts.port1.close();resourcePorts.port2.close();resourcePorts=ports;endpoint=nextEndpoint;
   recoveredGateIdleGroup=gateIdleGroup;
   if(carry)carry.gateGroups=carryGateGroups;
   if(home)home.gateGroups=homeGateGroups;
   if(stroll)stroll.gateGroups=strollGateGroups;
   for(const {record,group} of crops){record.cropGraphics=replacement;record.cropGroup=group;}
   for(const {record,group} of stoppedFarms)record.stoppedGroup=group;
  },
  async present(){await flush();await new Promise(resolve=>setImmediate(resolve));await graphics.host.idle();graphics.host.present();await flush();},
  async close(){
   authority.dispose();endpoint.dispose();resourcePorts.port1.close();resourcePorts.port2.close();
   originalGraphics.client.dispose();await originalGraphics.host.dispose();
   if(graphics!==originalGraphics){graphics.client.dispose();await graphics.host.dispose();}
  }
 };
 try{
  if(emptyBeastPhysics){
   const fetchOriginal=globalThis.fetch;
   globalThis.fetch=async path=>new Response(readFileSync(new URL('../../public'+path,import.meta.url)));
   try{await authority.enableBeastPhysics(undefined,{allowEmpty:true});}finally{globalThis.fetch=fetchOriginal;}
  }
  if(attach)await result.attach();
  return result;
 }catch(error){await result.close();throw error;}
}

// Same stopped-value packet as native-farm-arrival-stop-remote.js. The real
// Host must derive every stopped field and validate the typed24/25 template.
function prepareWorkerStoppedDraw(g,stop,records,record,signal){
 const task=stop.kind==='native-task-route-stop-reference',stroll=stop.kind==='native-idle-stroll-stop-reference';
 const kind=stop.carryFlight?'task-consequence':task?'task-start':stroll?'idle-stroll':'farm-arrival';
 const settled=new Map();
 const groups=stop.routes.filter(owner=>owner.state===4).map(({nativeRoute:{actorId}})=>{
  const prior=records.findLast(r=>r.kind===kind&&r.committed&&nativeResourceAdmissionProfile(r.kind).reference(r.resources).actorId===actorId);
  if(!prior)throw Error('Stopped worker has no acquired packet');
  const epoch=nativeResourceAdmissionProfile(prior.kind).reference(prior.resources).worldBoundary.effectiveTime;
  const selector={kind:nativeGateStopCodec(stop).stoppedBodyKind,version:1,stop,actorId};
  const buffer=g.client.device.createBuffer({label:'worker-authority-stopped-values',size:48,usage:72});
  g.client.device.queue.writeBuffer(buffer,0,new Float32Array(12));
  g.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,nativeStopped:selector});
  ['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)].forEach((field,i)=>g.client.registerClockBinding(buffer,{byteOffset:(i+1)*4,semantic:'stop-value',epoch,nativeStopped:selector,stopField:field}));
  if(task)prior.gateGroups?.forEach((group,i)=>{
   const gate=prior.resources.gates[i];
   if(!stop.gates.some(g=>g.gateId===gate.gateId))settled.set(gate.gateId,group);
  });
  return g.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
 });
 // A motor has its own physical uniform group, omitted by a later removal.
 // The Host supplies its acquired scalar; this fixture supplies no final value.
 const motorGroups=[];record.motorBuffers=[];
 for(const gate of stop.gates){const buffer=g.client.device.createBuffer({label:'worker-authority-stopped-motor',size:16,usage:72}),motor=g.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});g.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));g.client.registerClockBinding(buffer,{byteOffset:0,semantic:'stop-value',epoch:stop.worldBoundary.effectiveTime,nativeStopped:{kind:nativeGateStopCodec(stop).stoppedGateKind,version:1,stop,...gate},stopField:'opening'});motorGroups.push(motor);record.motorBuffers.push(buffer);}
 record.stoppedGroup=groups.length===1?groups[0]:groups;
 return prepareExistingGroup(g,[...groups,...motorGroups,...settled.values()],{nativeWorldBoundary:stop.worldBoundary,[task?'nativeTaskRouteStopTemplate':stroll?'nativeIdleStrollStopTemplate':'nativeFarmArrivalStopTemplate']:stop,clock:{version:1,epoch:0,elapsed:stop.worldBoundary.effectiveTime,safeUntil:Number.MAX_SAFE_INTEGER,anchorAbsoluteMs:0,paused:true,segments:[]}},signal);
}

function encodeExistingGroup(g,group,metadata,beforeDraw){
 g.client.beginFrame({nativeWorldBoundary:metadata.nativeWorldBoundary});
 beforeDraw?.();
 const encoder=g.client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{view:g.client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});pass.setPipeline(g.pipeline);for(const item of Array.isArray(group)?group:[group]){pass.setBindGroup(0,item);pass.draw(3);}pass.end();g.client.device.queue.submit([encoder.finish()]);
}

function prepareExistingGroup(g,group,metadata,signal,beforeDraw){
 encodeExistingGroup(g,group,metadata,beforeDraw);
 return g.client.prepareNativeWorldFrame(metadata,{signal});
}

export async function untilProduction(f,condition,{publish=true}={}){
 for(let i=0;i<2000;i++){
  if(f.faults.length)throw Error(f.faults.join('\n'));if(condition())return;
  const status=f.authority.nativeIntentProductionStatus();if(publish&&status.phase==='idle'&&status.last?.status==='committed')f.snapshot();
  await f.present();await new Promise(resolve=>setImmediate(resolve));
 }
 throw Error('Native authority production did not reach boundary: '+JSON.stringify(f.authority.nativeIntentProductionStatus()));
}
