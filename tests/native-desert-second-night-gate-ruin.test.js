import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {settledMixedFlightStartup,shelteredCenterStrikeStartup,shelteredGateRouteStartup} from '../src/app/webgpu-native-startup.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {createNativeRouteControl} from '../src/rendering/native-route-control.js';
import {nativeAnimalCropPublicationMatches,nativeDamagedGateTarget,nativeGateCenterSuccessor} from '../src/simulation/raids.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {matchesRecoveredGateRuinRetry} from '../src/world/native-barrier-addition.js';
import {sampleNativeGateOpening} from '../src/world/native-gate-presentation.js';
import {nativeHomeRoutePresentationMatches} from '../src/world/native-home-route.js';
import {spatialStructureBarriers} from '../src/world/wild-engine/spatial-wall-bridge.js';
import {copyNativeRecoveryGroup,copyPendingGateApproachRecovery,nativeRaidFlightApproachEndpoint,recoveredCropWaveFinishedBodies} from '../src/world/native-worker-route-recovery.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {readClientAssignment,settleReplacementFrame} from './helpers/native-center-ruin-recovery.js';
import {fixture,flush,pair,preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';

async function playSecondNight(disk,{checkpoint=false,replaceDraw=false,activeHomeCheckpoint=false,delayHomeArrival=false,movingPeer=false,latePeer=false,solidWallSite=null,homeBeforeStrike=false,readyAtRuin=false,holdHomeReady,pauseBeforeRuin=false,pauseOpeningStartup=false,retirePendingCenter=false,holdStrikeReadyTurns=0,loseStrikeAtReady=false,delayCenterSuccessor=false,directCenter=false}={}){
 const start=deserialize(disk),{port1,port2}=new MessageChannel(),session='desert-second-night';
 const terrain=createTerrainPublication({port:port1,session,epoch:session,retainRevisions:true});
 const restoring=!!start.workerNativeAuthorityCheckpoint;
 const strikeStartup=restoring?shelteredCenterStrikeStartup(start):null;
 const openingStartup=start.workerNativeAuthorityCheckpoint?.raidFlight?.homeOpening?.motors.find(motor=>motor.start>=start.elapsed);
 let pausedOpeningStartup=false;
 let directCenterStrikeSave,directCenterFlightSave,strikeStartupFrame;
 let world,draw,state=start,firstCenter,ruin,spawnState,beforeRuin,afterRuin,pendingRuin,withHome,releaseHome,gateHomeCut,peerPurchase,ruinState;
 let gateRig,releaseGateAt,releaseGate,releaseApproach,centerRouteCut,ruinRetry;
 let heldHomeReady,firstFlight,openingCut,gateApproach,gateStrikePending=false;
 let heldStrike,heldStrikeTime;
 let committedRuinBeforeDraw;
 let finishRuinFence;
 let paidWall;
 const loseOnGateApproach=replaceDraw==='damaged-gate-approach'||replaceDraw==='damaged-gate-endpoint';
 const loseAtGateEndpoint=replaceDraw==='damaged-gate-endpoint';
 const loseWhileRuinWaits=replaceDraw==='pending-center-approach';
 const events=[],errors=[],gateAdoptions=new Set();
 const receiver=createConfirmedTerrainReceiver({port:port2,session,confirmedElapsed:start.elapsed,
  retainRevisions:true,autoBootstrap:true,residency:{replace(){},remove(){}},
  onError:error=>errors.push(error),validateRevision(){},
  prepareGraphicalBatch:async()=>({valid:()=>true,commit:()=>true,abort(){}}),
  async prepareGraphicalProposal(_messages,{signal,proposedWorldBoundary}){
   const at=proposedWorldBoundary.effectiveTime;
   const packet=await preparedWorldDraw({...world,...draw,clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},
    proposedWorldBoundary,0,signal);
   packet.presented.catch(()=>{});
   return {canonicalPropsUnmasked:true,preparedWorldBoundary:packet.preparedWorldBoundary,valid:packet.valid,
    commit:proof=>packet.commit(proof?.worldBoundary??proposedWorldBoundary),abort:packet.abort};
  }});
 async function publish({sequence,elapsed}){
  terrain.commit(sequence);
  await untilProduction(world,()=>receiver.ready(sequence),{publish:false});
  receiver.confirm(sequence,elapsed);
 }
 async function prepareStructure(input){
  let done=false;
  const preparing=world.authority.prepareNativeStructureCommand(input).finally(()=>{done=true;});
  preparing.catch(()=>{});
  const deadline=performance.now()+15000;
  while(!done&&performance.now()<deadline)await world.present();
  assert(done,'Expected the paid gate preparation to settle');
  await preparing;
 }
 async function command(input,{structure=false}={}){
  if(structure)await prepareStructure(input);
  let done=false,hold,strikeHold,gateFrames=0;
  const task=Promise.resolve(structure?world.structureCommand(input):world.command(input)).finally(()=>{done=true;});
  task.catch(()=>{});
  const deadline=performance.now()+15000;
  while(!done&&performance.now()<deadline){
   await world.present();
   if(heldStrike&&input.kind==='advance'&&--heldStrike.turns===0){
    heldStrikeTime=state.elapsed;
    if(delayCenterSuccessor&&loseStrikeAtReady){
     await new Promise(resolve=>setTimeout(resolve,550));
     assert.equal(heldStrike.record.committed,false);
     assert.equal(done,false);
    }
    if(loseStrikeAtReady)strikeHold=await retireDraw(world);
    heldStrike.release();
    heldStrike=null;
   }
   if(pendingRuin&&!draw&&!hold&&(replaceDraw!=='ruin-fence'||finishRuinFence)){
    const retirement=retireDraw(world);
    finishRuinFence?.();
    hold=await retirement;
   }
   if(releaseApproach&&input.kind==='advance'&&state.structures.find(wall=>wall.id==='structure-5').collapseRemaining<=.05+1e-9&&
      (!(loseOnGateApproach||loseWhileRuinWaits)||world.authority.nativeIntentProductionStatus().phase==='quiescing')){
    if(loseWhileRuinWaits){
     assert.equal(world.authority.nativeIntentProductionStatus().active?.kind,'animal-crop-route');
     hold=await retireDraw(world);
    }else releaseApproach();
    releaseApproach=null;
   }
   if(releaseHome&&state.elapsed>929.39&&++gateFrames===3){
    assert(!done,'The ruin substep must still be waiting for Home19');
    releaseHome();releaseHome=null;
   }
  }
  assert(done,JSON.stringify({input,elapsed:state.elapsed,hold:!!hold,recovered:!!draw,
   issues:[...world.errors,...world.faults,...(draw?.errors??[])]}));
  const result=await task;
  assert.equal(result.rejection,undefined);
  if(result.snapshot)state=JSON.parse(result.snapshot);
  if(heldHomeReady&&state.elapsed+1e-8>=heldHomeReady.at){
   heldHomeReady.release();heldHomeReady=null;
  }
  if(releaseGate&&state.elapsed>=releaseGateAt){releaseGate();releaseGate=null;}
  if(latePeer&&state.raid){
   const [animal]=state.raid.animals;
   const gate=world.records.findLast(record=>record.cropBinding?.reference.purpose==='gate');
   const binding=gate?.cropBinding;
   if(binding&&!gateAdoptions.has(binding.reference.kind)&&animal.targetId==='structure-5'&&
      (binding.reference.kind===26?animal.status==='walking':animal.status==='attacking'&&!animal.hitApplied)){
    assert(nativeAnimalCropPublicationMatches(state,binding),'The gate packet must adopt its confirmed animal');
    const {reference}=binding;
    assert(!nativeAnimalCropPublicationMatches(state,{...binding,reference:{...reference,targetX:reference.targetX+1}}));
    const unreserved={...state,raid:{...state.raid,reservations:{}}};
    assert(!nativeAnimalCropPublicationMatches(unreserved,binding));
    gateAdoptions.add(binding.reference.kind);
   }
  }
  if(result.events.some(event=>event.type==='StructureRuined'&&event.targetId==='structure-5'))ruinState=state;
  if(structure)await world.authority.finishNativeStructureCommand(input);
  events.push(...result.events);
  if(result.events.some(event=>event.type==='RaidSpawned'))spawnState=structuredClone(state);
  await publish(result);
  if(strikeHold){
   assert.equal(result.strikeEndpointRecoveryCut?.pendingAt,heldStrikeTime);
   assert.equal(result.strikeEndpointRecoveryCut.remainingSeconds,input.seconds);
   assert.deepEqual(result.events,[]);
   draw=delayCenterSuccessor?await recoverCenterSuccessor(world,state,strikeHold):await recoverStrikeEndpoint(world,state,strikeHold);
   return command(input);
  }
  if(hold){
   const cut=result.pendingRuinRecoveryCut;
   assert.equal(cut?.holdId,drawLoss.lossHoldId);
   assert(!result.events.some(event=>event.type==='StructureRuined'));
   assert.equal(state.structures.find(s=>s.id==='structure-5').status,'collapsing');
   if(loseWhileRuinWaits){
    assert.equal(state.workers[0].nativeRouteAdmission,'native-home');
    assert.equal(state.raid.animals[0].hitsRemaining,2);
    assert.equal(state.raid.animals[0].targetId,'structure-2');
    assert.equal(events.filter(event=>event.type==='AnimalLogicalHit'&&event.targetId==='structure-5').length,1);
    assert.equal(world.authority.nativeIntentProductionStatus().phase,'suspended');
    assert.equal(world.authority.nativeIntentProductionStatus().last.status,'cancelled');
    assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Interrupted advance still owns/);
    const finished=world.records.findLast(row=>row.cropBinding?.reference.purpose==='gate'&&row.kind==='animal-crop-strike').cropBinding;
    const {reference}=world.records.findLast(row=>row.kind==='animal-crop-route'&&row.resources.reference.purpose==='center').resources;
    const hit=events.find(event=>event.type==='AnimalLogicalHit'&&event.targetId==='structure-5');
    const {authorityEpoch,nativeSession}=reference.worldBoundary;
    const source={version:1,at:state.elapsed,pending:{...reference,authorityEpoch,nativeSession,
     previousStrike:{attackId:finished.attackId,ticket:cut.worldBoundary.ticket}},finishedStrike:{proof:finished,at:hit.simulationTime}};
    const home=firstFlight.proof,worldBoundary=cut.worldBoundary;
    const group={version:2,members:[{kind:18,proof:home}],pendingGateApproach:source};
    const copied=copyNativeRecoveryGroup(group,worldBoundary);
    assert.deepEqual(copied.pendingGateApproach.pending.previousStrike,source.pending.previousStrike);
    assert.throws(()=>copyNativeRecoveryGroup({...group,members:[]},worldBoundary),/requires its sole Home/);
    assert.throws(()=>copyNativeRecoveryGroup({...group,pendingGateRuin:{}},worldBoundary),/requires its sole Home/);
    for(const forged of [
     {...source,pending:{...source.pending,bodyId:home.reference.bodyId}},
     {...source,pending:{...source.pending,targetId:finished.reference.targetId}},
     {...source,pending:{...source.pending,centerX:source.pending.centerX+1}},
     {...source,pending:{...source.pending,previousStrike:{...source.pending.previousStrike,ticket:worldBoundary.ticket+1}}},
     {...source,pending:{...source.pending,previousStrike:{...source.pending.previousStrike,attackId:finished.attackId+1}}},
     {...source,at:home.reference.endTime},
     {...source,finishedStrike:{...source.finishedStrike,at:state.elapsed+1}}
    ])assert.throws(()=>copyPendingGateApproachRecovery(forged,worldBoundary,home),/Pending gate approach|Invalid resting crop request/);
    const pending=copied.pendingGateApproach,homeRef=home.reference,sequence=pending.pending.requestSequence;
    const routes=[{actorId:homeRef.actorId,routeHandle:homeRef.expectedRouteHandle,assignmentSequence:home.assignmentSequence,
     startTime:homeRef.worldBoundary.effectiveTime}];
    const clock={protocolVersion:2,clockVersion:1,authorityEpoch,nativeSession,clockSequence:1,intentSequence:sequence,
     committedThrough:state.elapsed,rate:1,paused:true,reanchor:true,anchorLogicalTime:state.elapsed,anchorAbsoluteMs:0};
    const control=createNativeRouteControl({authorityEpoch,initialSequence:sequence,initialTime:state.elapsed,routes});
    control.acceptClock(clock,{baseline:true});
    const future={...worldBoundary,ticket:worldBoundary.ticket+1,effectiveTime:state.elapsed};
    const fresh={...reference,worldBoundary:future,sourceControlSequence:sequence,
     endTime:state.elapsed+reference.endTime-reference.worldBoundary.effectiveTime};
    const admit=()=>control.admitAnimalCrop(fresh,{preparingWorldBoundary:future});
    const install=control.prepareRecoveredWorkerRoute(18,home,worldBoundary,{sharedCut:true,pendingGateApproach:pending});
    assert.throws(admit,/lacks its current native source/);
    install();
    assert.equal(admit().isPrepared(),true);
    assert.equal(admit().isCurrent(),false);
    assert.throws(()=>control.admitAnimalCrop(finished.reference),/lacks its current native source/);
    control.dispose();
    draw=await recoverPendingApproachDraw(world,hold,copied,worldBoundary,state);
    ruinRetry={at:state.elapsed,remainingSeconds:cut.remainingSeconds};
    return command({...input,seconds:cut.remainingSeconds});
   }
   assert.equal(pendingRuin.committed,false);
   await assert.rejects(pendingRuin.packet.presented);
   draw=movingPeer?await recoverGateApproachWithHome(world,state,hold):await recoverGateRuinDraw(world,state,hold,{pending:true});
   assert(cut.remainingSeconds>0);
   ruinRetry={at:state.elapsed,remainingSeconds:cut.remainingSeconds};
   return command({...input,seconds:cut.remainingSeconds});
  }
  await world.present();
  if(['successor','successor-acquired'].includes(result.centerMotionPublication?.phase)){
   const {remainingSeconds}=result.centerMotionPublication;
   if(result.centerMotionPublication.phase==='successor-acquired'){
    assert.equal(result.stepsExecuted,0);
    assert.equal(remainingSeconds,input.seconds);
   }
   if(remainingSeconds>1e-9)return command({...input,seconds:remainingSeconds});
  }
  if(result.centerMotionPublication?.kind===26&&
     (readyAtRuin||movingPeer&&state.structures.find(wall=>wall.id==='structure-5').status==='collapsing')){
   assert.equal(centerRouteCut,undefined);
   assert.equal(state.structures.find(wall=>wall.id==='structure-5').status,'collapsing');
   assert(!result.events.some(event=>event.type==='StructureRuined'));
   // Like the Worker runtime, retry only the unspent part of the advance.
   centerRouteCut=state.elapsed;
   return command({...input,seconds:result.centerMotionPublication.remainingSeconds});
  }
  if(result.centerMotionPublication?.phase==='gate-retired'){
   assert.equal(gateHomeCut,undefined);
   assert(!result.events.some(event=>event.type==='StructureRuined'));
   assert.equal(state.workers[0].status,'home');
   assert.equal(state.structures.find(s=>s.id==='structure-5').status,'collapsing');
   gateHomeCut=state.elapsed;
   return command({...input,seconds:result.centerMotionPublication.remainingSeconds});
  }
  return result;
 }
 function observe(record){
  const observed=record.packet.presented.then(receipt=>{
   const frame=(draw??world).host.inspect().nativeRouteFrame;
   assert.equal(frame.sequence,receipt.sequence);
   return frame;
  });
  observed.catch(()=>{});
  return observed;
 }
 async function save({allowUnavailable=false}={}){
  const reply=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  if(allowUnavailable&&!reply.saveAvailable)return null;
  const saved=prepareWorkerCheckpoint(reply,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(saved.saved,true,saved.reason);
  return serialize(saved.state);
 }
 try{
  const chunkKeys=Array.from({length:90},(_,i)=>`${Math.floor(i/9)-3},${i%9-4}`);
  const options=restoring?savedNativeAuthorityOptions(disk):{chunkKeys};
  world=await nativeProductionAuthority(start,{...options,attach:false,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true,
   async onPrepare(record,{signal}={}){
    if(!latePeer||!record.kind.startsWith('animal-crop-')||record.resources.reference.purpose!=='gate')return;
    const source=structuredClone(state);
    if(gateRig)gateRig.update(source);
    else gateRig=await originalRig(source,record.terrainManifest??terrain.manifest());
    await gateRig.prepare(record.resources,signal);
   },
   onCommit(record,data){
    if(replaceDraw==='before-ruin-submit'&&record.kind==='barrier-addition'&&record.resources.nativeBarrierAddition?.home){
     assert.equal(committedRuinBeforeDraw?.record,record);
     committedRuinBeforeDraw.boundary=data.worldBoundary;
    }
    if(gateRig&&record.cropBinding?.reference.purpose==='gate')gateRig.commit(record.cropBinding,data);
    if(holdHomeReady&&record.kind==='home-route'&&record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence)
     firstFlight={proof:data.nativeHomeRouteBinding,presentation:data.resources.presentation,drawn:observe(record)};
   },
   onReady(record,{signal}={}){
    if(holdStrikeReadyTurns&&heldStrikeTime===undefined&&record.resources.reference?.purpose===(delayCenterSuccessor||'center')&&
       (delayCenterSuccessor?record.kind==='animal-crop-route'&&world.records.some(row=>
         row.cropBinding?.reference.kind===27&&row.cropBinding.reference.purpose==='center'):record.kind==='animal-crop-strike')){
     return new Promise(release=>{
      heldStrike={turns:holdStrikeReadyTurns,release,record};
      signal?.addEventListener('abort',release,{once:true});
     });
    }
    if(holdHomeReady&&record.kind==='home-route'){
     const at=holdHomeReady(record.resources);
     if(state.elapsed+1e-8<at)return new Promise(release=>{
      heldHomeReady={at,release};signal?.addEventListener('abort',release,{once:true});
     });
    }
    if(homeBeforeStrike&&record.kind==='animal-crop-route'&&record.resources.reference.purpose==='gate'&&releaseGateAt===undefined){
     const home=world.records.findLast(entry=>entry.kind==='home-route'&&entry.committed);
     assert(home?.resources.nativeHome.sourceRequest.raidSpawnSequence);
     releaseGateAt=home.resources.nativeHome.endTime+.2;
     return new Promise(resolve=>{releaseGate=resolve;signal?.addEventListener('abort',resolve,{once:true});});
    }
    if((readyAtRuin||retirePendingCenter)&&!centerRouteCut&&!(loseWhileRuinWaits&&draw)&&
       record.kind==='animal-crop-route'&&record.resources.reference.purpose==='center'){
     return new Promise(resolve=>{releaseApproach=resolve;signal?.addEventListener('abort',resolve,{once:true});});
    }
    if(delayHomeArrival&&record.kind==='home-arrival')
     return new Promise(resolve=>{releaseHome=resolve;});
    if(loseOnGateApproach&&!gateApproach&&record.kind==='animal-crop-route'&&record.resources.reference.purpose==='gate')
     gateApproach=observe(record);
    if(loseAtGateEndpoint&&!gateStrikePending&&record.kind==='animal-crop-strike'&&record.resources.reference.purpose==='gate'){
     gateStrikePending=true;
     return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
    }
    if(!firstCenter&&record.kind==='animal-crop-route'&&record.resources.reference.purpose==='center')firstCenter=observe(record);
    const gate=record.resources.nativeBarrierAddition;
    if(record.kind==='barrier-addition'&&(gate?.retiredHome||gate?.home||homeBeforeStrike&&[12,13].includes(gate?.version))){
     if(replaceDraw==='before-ruin-submit'&&gate.home){
      assert.equal(committedRuinBeforeDraw,undefined);
      const host=world.host;
      committedRuinBeforeDraw={host,previous:host.inspect().nativeRouteFrame,record,present:host.present};
      host.present=()=>{};
     }
     if((replaceDraw==='before'||replaceDraw==='ruin-fence')&&!pendingRuin){
      pendingRuin=record;
      if(replaceDraw==='before')
       return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
      const {controlPort,gpu}=world,send=controlPort.postMessage;
      controlPort.postMessage=message=>{
       if(message.type==='IntentMutationQuiesce'&&message.preparedBarrierAdditionTemplate?.version===12){
        controlPort.postMessage=send;
        const queue=gpu.device.queue,wait=queue.onSubmittedWorkDone;
        queue.onSubmittedWorkDone=()=>{
         queue.onSubmittedWorkDone=wait;
         return new Promise(resolve=>{finishRuinFence=resolve;});
        };
       }
       send(message);
      };
      return;
     }
     if(pendingRuin)assert(record.resources.worldBoundary.ticket>pendingRuin.resources.worldBoundary.ticket);
     ruin=observe(record);
    }
   },
   onTerrainChunk:(data,time)=>terrain.stage(data,time),getTerrainManifest:terrain.manifest,
   prepareNativeTerrainResources:terrain.prepareNativeWorldResources});
  terrain.commit(0);await world.attach();await publish({elapsed:start.elapsed,sequence:1});
  if(strikeStartup)await untilProduction(world,()=>{
   const frame=world.host.inspect().nativeRouteFrame;
   if(!frame?.bindings.some(row=>row.nativeAnimalCrop?.restore?.attackId===strikeStartup.strike.attackId))return false;
   strikeStartupFrame=frame;
   return true;
  });
  else if(openingStartup)await untilProduction(world,()=>{
   const frame=world.host.inspect().nativeRouteFrame;
   return frame?.bindings.some(row=>row.nativeHome)&&frame.bindings.some(row=>row.nativeAnimalCrop);
  });
  else if(restoring&&start.raid)await untilProduction(world,()=>world.records.some(r=>r.kind==='animal-crop-route'&&r.committed));
  else await command({kind:'setNavigationView',view:{bounds:[-120,-168,312,216],eye:{x:57,z:8},target:{x:60,z:0}}});
  if(movingPeer&&checkpoint)beforeRuin=await save();
  async function pauseOpening(gateId){
   await command({kind:'pause',reason:'menu'});
   assert(state.pauses.includes('menu'));
   let frame=world.host.inspect().nativeRouteFrame;
   assert.equal(frame.clockElapsed,state.elapsed);
   assert.equal(frame.bindings.find(row=>row.nativeHome)?.nativeHome.bodyId,1);
   assert.equal(frame.bindings.find(row=>row.nativeAnimalCrop)?.nativeAnimalCrop.bodyId,2);
   assert.deepEqual(frame.bindings.flatMap(row=>row.nativeGate?[row.nativeGate.gateId]:[]),[gateId]);
   const frozen={elapsed:state.elapsed,workers:state.workers,animals:state.raid.animals,walls:state.structures};
   const opening=frozen.walls.find(row=>row.id===`structure-${gateId}`).gateOpen;
   assert(opening>0&&opening<1);
   if(replaceDraw==='paused-opening'){
    draw=await recoverGateApproachWithHome(world,state,await retireDraw(world),{gateId,openingEnd:openingStartup.end});
    const replacement=draw.host.inspect().nativeRouteFrame;
    assert.equal(replacement.sequence,1);
    assert.equal(replacement.clockElapsed,frame.clockElapsed);
    for(const key of ['nativeHome','nativeAnimalCrop','nativeGate']){
     const before=frame.bindings.find(row=>row[key]);
     const after=replacement.bindings.find(row=>row[key]);
     assert.notEqual(after[key].worldBoundary.ticket,before[key].worldBoundary.ticket);
     assert.deepEqual({...after,[key]:{...after[key],worldBoundary:{
      ...after[key].worldBoundary,ticket:before[key].worldBoundary.ticket}}},before);
    }
    frame=replacement;
   }
   for(const nightFastForward of [false,true]){
    const paused=await command({kind:'advance',seconds:.5,steps:2,nightFastForward});
    assert.deepEqual(paused.events,[]);
    assert.deepEqual({elapsed:state.elapsed,workers:state.workers,animals:state.raid.animals,walls:state.structures},frozen);
    assert.deepEqual((draw?.host??world.host).inspect().nativeRouteFrame,frame);
   }
   await command({kind:'resume',reason:'menu'});
   assert(!state.pauses.includes('menu'));
  }
  if(pauseBeforeRuin){
   assert(firstCenter,'Expected the acquired center approach before pausing');
   await firstCenter;
   assert(state.structures.find(row=>row.id==='structure-5').collapseRemaining>0);
   await pauseOpening(6);
  }
  for(let turn=0;turn<3000&&state.elapsed<1000&&!events.some(e=>e.type==='RaidEnded');turn++){
   if(state.pauses.includes('hiring'))await command({kind:'hire',id:'native-day2-hire',selection:{olderFemale:1}});
   if(latePeer&&!peerPurchase&&state.elapsed>=840){
    const paid=await command({kind:'placeStructure',id:'late-peer-gate',structure:{kind:'wall',material:'zarzas',gate:true,x:60,z:1.3,yaw:.15}},{structure:true});
    assert.equal(paid.value,true);
    peerPurchase=state.structures.find(wall=>wall.gate&&wall.id!=='structure-5');
    assert.equal(peerPurchase.gateOpen,0);
    assert(Object.hasOwn(state.ledger.entries,'late-peer-gate'));
   }
   if(solidWallSite&&!paidWall&&peerPurchase){
    const id=`structure-${state.nextId}`;
    const paid=await command({kind:'placeStructure',id:'late-solid-wall',
     structure:{kind:'wall',material:'zarzas',gate:false,...solidWallSite,yaw:0}},{structure:true});
    assert.equal(paid.value,true);
    assert(Object.hasOwn(state.ledger.entries,'late-solid-wall'));
    paidWall=state.structures.find(wall=>wall.id===id);
    assert.equal(paidWall.gate,false);
   }
   const fineStep=holdHomeReady?state.elapsed>=899:state.time>=309;
   let result=await command({kind:'advance',seconds:fineStep?.05:1,steps:1,nightFastForward:false});
   if(result.centerMotionPublication?.kind===27&&result.centerMotionPublication.phase==='endpoint'){
    const {remainingSeconds,substepTailSeconds:tail=0}=result.centerMotionPublication;
    if(tail>1e-9)result=await command({kind:'advance',seconds:tail,nightFastForward:false});
    if(remainingSeconds-tail>1e-9)result=await command({kind:'advance',seconds:remainingSeconds-tail,nightFastForward:false});
   }
   if(pauseOpeningStartup&&!pausedOpeningStartup&&openingStartup&&
      state.elapsed>openingStartup.start&&state.elapsed<openingStartup.end){
    await pauseOpening(openingStartup.gateId);
    pausedOpeningStartup=true;
   }
   if(retirePendingCenter&&releaseApproach){
    const [animal]=state.raid.animals,[civil]=state.workers;
    const pending=world.records.findLast(row=>row.kind==='animal-crop-route');
    assert.equal(pending.resources.reference.purpose,'center');
    assert.equal(pending.committed,false);
    assert.equal(civil.nativeRouteAdmission,'native-home');
    assert.equal(animal.targetId,'structure-2');
    assert.equal(animal.hitsRemaining,2);
    const hits=events.filter(event=>event.type==='AnimalLogicalHit'&&event.targetId==='structure-5');
    assert.equal(hits.length,1);
    const [hit]=hits;
    assert.equal(animal.attackId,hit.attackId);
    assert.equal(state.structures.find(s=>s.id==='structure-5').status,'collapsing');
    world.gpu.device.destroy();
    world.retireResourceEndpoint();
    const production=()=>world.authority.nativeIntentProductionStatus();
    await untilProduction(world,()=>production().phase!=='preparing',{publish:false});
    const {phase,fault,active,last}=production();
    assert.deepEqual({phase,fault,active,last},{phase:'idle',fault:null,active:null,
     last:{kind:'animal-crop-route',actorId:animal.id,status:'cancelled'}});
    const unchanged=world.snapshot();
    assert.equal(unchanged.elapsed,state.elapsed);
    assert.deepEqual(unchanged.workers,state.workers);
    assert.deepEqual(unchanged.raid,state.raid);
    assert.deepEqual(unchanged.structures,state.structures);
    assert.equal(pending.committed,false);
    return {retiredPendingCenter:true};
   }
   if(directCenter&&!directCenterFlightSave&&state.elapsed>=927&&state.workers[0].nativeRouteAdmission==='native-home')
    directCenterFlightSave=await save();
   if(directCenter&&!directCenterStrikeSave&&state.workers[0].status==='home'){
    const animal=state.raid?.animals[0];
    if(animal?.status==='attacking'&&animal.hitsRemaining===2&&animal.attackRemaining<animal.attackDuration/2)
     directCenterStrikeSave=await save();
   }
   const peerOpening=firstFlight&&state.structures.find(row=>row.id===peerPurchase?.id)?.gateOpen;
   if(loseOnGateApproach&&!draw&&firstFlight&&gateApproach&&(!loseAtGateEndpoint||gateStrikePending)&&state.raid?.animals[0]?.targetId==='structure-5'){
    const frame=await firstFlight.drawn,approach=await gateApproach;
    assert.equal(firstFlight.proof.projectionVersion,2);
    assert.equal(frame.bindings.find(row=>row.nativeGate)?.nativeGate.gateId,14);
    const animal=approach.bindings.find(row=>row.nativeAnimalCrop);
    assert.deepEqual([animal.nativeAnimalCrop.purpose,animal.nativeAnimalCrop.targetId,animal.relativeTime],['gate',5,0]);
    draw=await recoverGateApproachWithHome(world,state,await retireDraw(world),{gateId:14,animalArrived:loseAtGateEndpoint});
   }else if(!replaceDraw&&!openingCut&&state.elapsed>=935.75&&peerOpening>0&&peerOpening<1&&firstCenter){
    const frame=await firstFlight.drawn;
    await firstCenter;
    openingCut={...firstFlight,frame,cut:await save()};
    const [motor]=settledMixedFlightStartup(deserialize(openingCut.cut)).homeOpening.motors;
    draw=await recoverGateApproachWithHome(world,state,await retireDraw(world),{gateId:motor.gateId,openingEnd:motor.end});
   }
   for(const key of result.residency?.missing??[])await command({kind:'addChunk',key});
   if(checkpoint&&paidWall&&!beforeRuin&&firstCenter&&state.workers[0].nativeRouteAdmission==='native-home'){
    const target=state.structures.find(wall=>wall.id==='structure-5');
    if(target.status==='collapsing'&&target.collapseRemaining<=.45)beforeRuin=await save({allowUnavailable:true});
   }
   if(checkpoint&&!paidWall&&state.workers[0]?.status==='home'&&state.raid){
    const target=state.structures.find(s=>s.id==='structure-5');
    if(!beforeRuin&&target.status==='collapsing')beforeRuin=await save();
    if(!afterRuin&&target.status==='ruined')afterRuin=await save();
   }
   if((replaceDraw==='after'||replaceDraw==='before-ruin-submit')&&!draw&&result.events.some(event=>event.type==='StructureRuined'&&event.targetId==='structure-5')){
    if(replaceDraw==='before-ruin-submit'){
     assert(committedRuinBeforeDraw?.boundary,'Expected GO while the retiring Draw submit was held');
     const {host,previous,boundary}=committedRuinBeforeDraw;
     assert.notDeepEqual(previous?.worldBoundary,boundary);
     assert.deepEqual(host.inspect().nativeRouteFrame,previous);
    }else await ruin;
    if(movingPeer&&checkpoint)afterRuin=await save();
    const hold=await retireDraw(world);
    draw=movingPeer?await recoverGateApproachWithHome(world,state,hold,{ruined:true}):await recoverGateRuinDraw(world,state,hold);
    if(committedRuinBeforeDraw){
     const replacement=draw.host.inspect().nativeRouteFrame;
     assert.equal(replacement.sequence,1);
     assert.deepEqual(replacement.worldBoundary,committedRuinBeforeDraw.boundary);
     ruin=replacement;
    }
   }
   if(replaceDraw==='with-home'&&!draw&&firstCenter&&state.elapsed>928.15&&state.workers[0].nativeRouteAdmission==='native-home'&&
      state.structures.find(s=>s.id==='structure-5').status==='collapsing'){
    await firstCenter;
    draw=await recoverGateApproachWithHome(world,state,await retireDraw(world));
   }
   if(activeHomeCheckpoint&&!withHome&&firstCenter&&state.elapsed>928.15&&state.workers[0].nativeRouteAdmission==='native-home'&&
      state.structures.find(s=>s.id==='structure-5').status==='collapsing')withHome=await save();
  }
  if(replaceDraw)assert(draw,'Expected to replace Draw at the selected ruin cut');
  if(pauseOpeningStartup)assert(pausedOpeningStartup,'Expected the restored gate to open while both routes were active');
  if(latePeer)assert.deepEqual([...gateAdoptions],directCenter?[]:[26,27]);
  assert.deepEqual([...errors,...world.errors,...world.faults,...(draw?.errors??[])],[]);
  return {state,events,spawnState,shared:await firstCenter,ruined:await ruin,records:world.records,beforeRuin,afterRuin,withHome,gateHomeCut,peerPurchase,paidWall,ruinState,centerRouteCut,openingCut,ruinRetry,heldStrikeTime,directCenterStrikeSave,directCenterFlightSave,strikeStartupFrame};
 }finally{
  finishRuinFence?.();
  if(committedRuinBeforeDraw)committedRuinBeforeDraw.host.present=committedRuinBeforeDraw.present;
  heldHomeReady?.release();
  gateRig?.close();await world?.close();terrain.dispose();receiver.dispose();
 }
}

const drawLoss={forLostDraw:true,lossHoldId:30};
async function recoverPendingApproachDraw(world,hold,group,worldBoundary,state){
 const route=await world.authority.terminalWorkerRoute(drawLoss);
 const home=group.members[0].proof,{reference}=home,epoch=reference.worldBoundary.effectiveTime;
 assert.deepEqual(route,{version:2,pendingGateApproach:true,members:[{kind:18,actorId:reference.actorId}]});
 const [authorityPort,drawPort]=pair();
 const draw=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1,
  nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}},
  {intentControl:{port:drawPort,session:'production-control',recoveryHold:drawLoss.lossHoldId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 let rig;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',drawLoss.lossHoldId,hold,route);
  const attached=await readClientAssignment(source,{nativeWorkerLifecycle:true});
  assert.deepEqual(attached.pendingGateApproach,group.pendingGateApproach);
  assert.deepEqual(attached.worldBoundary,worldBoundary);
  const effectiveTime=source.members[0].execution.executedThrough;
  assert.equal(effectiveTime,state.elapsed);
  rig=await originalRig(structuredClone(state),source.terrainManifest);
  const stationary=await rig.prepareRecoveredStationaryCrop(group.pendingGateApproach.finishedStrike.proof.reference,
   {signal:new AbortController().signal,isCurrent:()=>state.elapsed===effectiveTime});
  assert(stationary.current());
  const register=source=>{
   const buffer=draw.client.device.createBuffer({size:16,usage:72});
   draw.client.registerClockBinding(buffer,{...source,epoch,byteOffset:0,semantic:'relative',
    resourceEnd:nativeClockResourceEnd(epoch,reference.endTime)});
   return draw.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  };
  const groups=[register({nativeHome:reference}),...home.gateIds.map(gateId=>register({nativeGate:{gateId,worldBoundary:reference.worldBoundary}}))];
  const metadata={nativeWorldBoundary:worldBoundary,clock:{...world.clock,elapsed:effectiveTime,safeUntil:effectiveTime,paused:true,segments:[]}};
  const finishedRows=recoveredCropWaveFinishedBodies(null,group.pendingGateApproach);
  const invalid=await settleReplacementFrame(draw,draw.frame(0,metadata,groups));
  assert.match(invalid?.message??'',/Replacement requires its bound worker clock/);
  assert.equal(draw.gpu.canvasSubmissions.length,0);
  const result=await settleReplacementFrame(draw,draw.frame(0,{...metadata,recoveredFinishedCropBodies:finishedRows},groups));
  if(result instanceof Error)throw result;
  const receipt=await world.authority.checkHeldDraw(drawLoss.lossHoldId,hold,route);
  assert.deepEqual(receipt?.finishedCropBodies,finishedRows);
  assert.deepEqual(receipt.worldBoundary,worldBoundary);
  assert.equal(receipt.elapsed,effectiveTime);
  assert.equal(receipt.members[0].nativeHome.actorId,reference.actorId);
  assert.equal(draw.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop),false);
  world.records.findLast(row=>row.kind==='home-route'&&row.committed).homeGroup=groups[0];
  await world.attachRecoveredResources(draw,{homeGateGroups:groups.slice(1)});
  assert(world.authority.resumeNativeIntentProduction(hold));
  return draw;
 }catch(error){draw.client.dispose();await draw.host.dispose();throw error;}
 finally{rig?.close();}
}
async function retireDraw(world){
 world.gpu.device.destroy();
 world.retireResourceEndpoint();
 const hold=await world.authority.quiesceNativeIntentProduction(drawLoss);
 const retirement=await world.authority.flushNativeResourcePreparation({...drawLoss,allowRetired:true});
 assert(retirement.terminal&&retirement.callbacksSettled);
 return hold;
}

async function recoverGateApproachWithHome(world,state,hold,{ruined=false,gateId=6,openingEnd,animalArrived}={}){
 const [worker]=state.workers,[animal]=state.raid.animals;
 const route=await world.authority.terminalWorkerRoute(drawLoss);
 assert.deepEqual(route,{version:2,...(ruined?{retainedFixedGate:true}:{}),members:[{kind:18,actorId:Number(worker.id.slice(7))},{kind:26,actorId:Number(animal.id.slice(7))}]});
 const [authorityPort,drawPort]=pair();
 const draw=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,
  nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}},
  {intentControl:{port:drawPort,session:'production-control',recoveryHold:drawLoss.lossHoldId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',drawLoss.lossHoldId,hold,route);
  const [civil,beast]=source.members,{reference:home}=civil.execution.binding,{reference:ref}=beast.execution.binding;
  if(animalArrived!==undefined)assert.equal(beast.execution.arrived,animalArrived);
  if(animalArrived){
   assert(nativeRaidFlightApproachEndpoint(source.worldBoundary,beast.execution.binding,state.elapsed,civil.execution.binding));
   assert(!nativeRaidFlightApproachEndpoint(source.worldBoundary,beast.execution.binding,state.elapsed,
    {...civil.execution.binding,gateIds:[ref.targetId]}));
  }
  if(openingEnd!==undefined){
   const gate=civil.resources.presentation.gates.find(row=>row.gateId===gateId);
   const opening=state.structures.find(row=>row.id===gate.entityId).gateOpen;
   assert.equal(Math.fround(sampleNativeGateOpening(gate,state.elapsed)),Math.fround(opening));
   assert.equal(sampleNativeGateOpening(gate,openingEnd),1);
   assert(sampleNativeGateOpening(gate,openingEnd-.01)<1);
  }
  assert.deepEqual((await readClientAssignment(source)).members.map(member=>member.execution),[civil.execution,beast.execution]);
  assert.deepEqual([civil.execution.x,civil.execution.z,civil.execution.yaw],[worker.x,worker.z,worker.heading]);
  const gateOrigin=ref.purpose==='gate'&&beast.execution.executedThrough===ref.worldBoundary.effectiveTime;
  const defaultPose=gateOrigin?0:undefined;
  assert.deepEqual([beast.execution.x,beast.execution.z,beast.execution.yaw,beast.execution.phase],
   [animal.x,animal.z,animal.heading??defaultPose,animal.motionPhase??defaultPose]);
  const {client}=draw;
  const clockGroup=(declaration,epoch,end)=>{
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{...declaration,epoch,byteOffset:0,semantic:'relative',resourceEnd:nativeClockResourceEnd(epoch,end)});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  };
  const epoch=home.worldBoundary.effectiveTime;
  const homeGroup=clockGroup({nativeHome:home},epoch,home.endTime);
  const homeGateGroups=civil.resources.presentation.gates.map(gate=>
   clockGroup({nativeGate:{gateId:gate.gateId,worldBoundary:home.worldBoundary}},epoch,home.endTime));
  const cropGroup=clockGroup({nativeAnimalCrop:ref},ref.worldBoundary.effectiveTime,ref.endTime);
  const metadata={nativeWorldBoundary:source.worldBoundary,
   clock:{...world.clock,elapsed:state.elapsed,safeUntil:state.elapsed,paused:true,segments:[]}};
  const submitted=draw.frame(0,metadata,[homeGroup,...homeGateGroups,cropGroup]);
  const receipt=await settleReplacementFrame(draw,submitted);
  if(receipt instanceof Error)throw receipt;
  const witness=await world.authority.checkHeldDraw(drawLoss.lossHoldId,hold,route);
  const approachEpoch=ref.worldBoundary.effectiveTime;
  const approachSample=beast.execution.arrived?nativeClockResourceEnd(approachEpoch,ref.endTime):state.elapsed;
  assert.deepEqual(witness.members.map(row=>row.relativeTime),[floorFloat32(state.elapsed-epoch),floorFloat32(approachSample-approachEpoch)]);
  assert.equal(witness.members[0].nativeGate.gateId,gateId);
  assert.equal(witness.removedGateId,ruined?5:undefined);
  const homeRecord=world.records.findLast(row=>row.kind==='home-route'&&row.committed);
  homeRecord.homeGroup=homeGroup;
  await world.attachRecoveredResources(draw,{homeGateGroups,cropGroups:[{ref,group:cropGroup}]});
  assert(world.authority.resumeNativeIntentProduction(hold));
  return draw;
 }catch(error){
  draw.client.dispose();await draw.host.dispose();throw error;
 }
}
async function recoverGateRuinDraw(world,state,hold,{pending=false}={}){
 const [animal]=state.raid.animals;
 const route=await world.authority.terminalWorkerRoute(drawLoss);
 assert.deepEqual(route,{version:2,[pending?'pendingGateRuin':'retainedFixedGate']:true,members:[{kind:26,actorId:Number(animal.id.slice('animal-'.length))}]});
 assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),pending?/Interrupted advance still owns/:/Replacement has not submitted the held fixed gate world/);
 const [authorityPort,drawPort]=pair();
 const draw=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,
  nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}},
  {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 let rig;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
  const [member]=source.members,{execution}=member,{reference:ref}=execution.binding;
  assert.deepEqual((await readClientAssignment(source)).members[0].execution,execution);
  assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],
   [animal.x,animal.z,animal.heading,animal.motionPhase]);
  assert.equal(execution.executedThrough,state.elapsed);
  rig=await originalRig(structuredClone(state),source.terrainManifest);
  const requests=await rig.recover({...member,terrainManifest:source.terrainManifest,recoveryCut:source.worldBoundary,
   retainedFixedGate:source.retainedFixedGate,pendingGateRuin:source.pendingGateRuin});
  assert(requests.some(count=>count>0));
  await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  const epoch=ref.worldBoundary.effectiveTime;
  draw.client.registerClockBinding(draw.buffer,{byteOffset:0,epoch,semantic:'relative',
   resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),nativeAnimalCrop:ref});
  const submitted=draw.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...world.clock,elapsed:state.elapsed,safeUntil:state.elapsed,paused:true,segments:[]}});
  submitted.catch(()=>{});
  await flush();await draw.host.idle();draw.host.present();await submitted;
  const witness=await world.authority.checkHeldDraw(30,hold,route);
  assert.equal(witness.removedGateId,pending?undefined:5);
  assert.equal(witness.members[0].relativeTime,floorFloat32(state.elapsed-epoch));
  rig.presented(witness.members[0].relativeTime);
  assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings.map(row=>row.nativeAnimalCrop),[ref]);
  if(pending){
   const gate=source.pendingGateRuin;
   const fresh={...gate,worldBoundary:{...gate.worldBoundary,ticket:gate.worldBoundary.ticket+1}};
   const {retiredHome,...terrainOnly}=fresh;
   assert(retiredHome);
   assert(matchesRecoveredGateRuinRetry(gate,fresh));
   const wrongMechanism={...fresh,removal:{...gate.removal,mechanismId:gate.removal.mechanismId+1}};
   for(const forged of [gate,wrongMechanism,{...terrainOnly,retainedTerrain:true}])
    assert(!matchesRecoveredGateRuinRetry(gate,forged));
  }
  await world.attachRecoveredResources(draw,{cropGroups:[{ref,group:draw.group}]});
  assert.equal(world.authority.resumeNativeIntentProduction(hold),true);
  return draw;
 }catch(error){
  draw.client.dispose();await draw.host.dispose();throw error;
 }finally{rig?.close();}
}

test('Desert second night carries a natural gate collapse and both center hits through Draw',{timeout:150000},async()=>{
 // Dawn from replay_desert_gate_ruin_flight.mjs. Game paid for both gates,
 // and the first raid's logged hits left one of them at 20 of 60 HP.
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-natural-second-dawn.json.gz',import.meta.url))).toString();
 const {state,events,spawnState,shared,ruined,records,beforeRuin,afterRuin}=await playSecondNight(disk,{checkpoint:true,replaceDraw:'after'});
  const [animal]=spawnState.raid.animals,gate=spawnState.structures.find(s=>s.id==='structure-5');
  assert.equal(animal.species,'hyena');
  assert(nativeDamagedGateTarget(spawnState,animal,gate));
  // Dependency probes over the real witness, not a second map simulation.
  const relocated=structuredClone(spawnState);
  relocated.biome='sabana';
  const [actor]=relocated.raid.animals;
  const leaf=relocated.structures.find(wall=>wall.id===gate.id);
  assert(nativeDamagedGateTarget(relocated,actor,leaf));
  actor.radius+=.125;
  assert.equal(nativeDamagedGateTarget(relocated,actor,leaf),false);
  const latest=spawnState.events.findLast(e=>e.type==='StructureHit'&&e.targetId===gate.id);
  latest.structureHit.hp++;
  assert.equal(nativeDamagedGateTarget(spawnState,animal,gate),false);
  assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
   [['structure-5',0],['structure-2',575],['structure-2',550]]);
  const [collapse]=events.filter(e=>e.type==='StructureRuined');
  assert.equal(collapse.targetId,'structure-5');
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert(shared&&ruined,'The shared approach and ruin must both be presented');
  const approach=shared.bindings.find(row=>row.nativeAnimalCrop).nativeAnimalCrop,body=approach.bodyId;
  const strike=records.find(row=>row.committed&&row.kind==='animal-crop-strike'&&row.acquiredReference.purpose==='gate').acquiredReference;
  for(const key of ['actorId','bodyId','x','z','yaw','phase'])assert.equal(approach[key],strike[key],key);
  assert(shared.bindings.some(row=>row.nativeHome));
  assert(shared.bindings.some(row=>row.nativeGate?.gateId===6));
  assert.equal(ruined.clockElapsed,collapse.simulationTime);
  assert.deepEqual(ruined.bindings.filter(row=>row.nativeAnimalCrop).map(row=>row.nativeAnimalCrop.bodyId),[body]);
  assert(!ruined.bindings.some(row=>row.nativeHome||row.nativeGate?.gateId===5));
  assert.equal(state.structures.find(s=>s.id==='structure-6').hp,60);
  for(const [text,gateStatus] of [[beforeRuin,'collapsing'],[afterRuin,'ruined']]){
   assert(text,'Missing the settled-Home checkpoint');
   const saved=deserialize(text);
   assert.equal(saved.structures.find(s=>s.id==='structure-5').status,gateStatus);
   assert.equal(shelteredGateRouteStartup(saved)?.purpose,'center');
   const forged=structuredClone(saved);
   forged.events.findLast(e=>e.type==='StructureHit'&&e.targetId==='structure-5').structureHit.previousHp++;
   assert.equal(shelteredGateRouteStartup(forged),null);
   const other=structuredClone(saved);
   other.biome='sabana';
   const [owner]=other.raid.animals;
   assert.equal(nativeGateCenterSuccessor(other,owner).remainingAfterGate,owner.hitsRemaining);
   other.events.findLast(e=>e.type==='RaidSpawned').raidFacts.actors[0].hitsRemaining++;
   assert.equal(nativeGateCenterSuccessor(other,owner),null);
   const cold=await playSecondNight(text,gateStatus==='ruined'?
     {holdStrikeReadyTurns:12,delayCenterSuccessor:'center',loseStrikeAtReady:true}:undefined);
   const [walking]=saved.raid.animals;
   const initial=cold.shared.bindings.find(row=>row.nativeAnimalCrop).nativeAnimalCrop;
   assert.deepEqual([initial.x,initial.z,initial.yaw,initial.phase],[walking.x,walking.z,walking.heading,walking.motionPhase]);
   assert(!cold.shared.bindings.some(row=>row.nativeHome));
   const expected=events.filter(event=>['StructureRuined','StructureHit','RaidEnded'].includes(event.type)&&event.simulationTime>saved.elapsed);
   assert.deepEqual(cold.events.filter(event=>['StructureRuined','StructureHit','RaidEnded'].includes(event.type)),expected);
   assert.equal(cold.state.structures.find(s=>s.id==='structure-6').hp,60);
  }
});

test('the delayed Desert Home keeps the inherited opening clock at the first replacement submit',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const delays=[4.55,2.3,.7];
 const {openingCut,records,events}=await playSecondNight(disk,{latePeer:true,holdHomeReady(resources){
  if(!resources.nativeHome.sourceRequest.homeFlightSourceSequence)return 906.2;
  return resources.startTime+(delays.shift()??0);
 }});
 const {proof,presentation,frame,cut}=openingCut;
 const attempts=records.filter(record=>record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.homeFlightSourceSequence);
 assert.deepEqual(attempts.map(({aborted,committed})=>[aborted,committed]),[[true,false],[true,false],[false,true]]);
 assert.equal(proof.projectionVersion,2);
 const prepared=attempts.at(-1).resources,gateOnly=frame.bindings.find(row=>row.nativeGate?.gateId===14);
 const pick=captureNativeRoutePickFrame({nativeRouteFrame:frame});
 assert.equal(pick.getHomeElapsed(proof.preparedReference),0);
 assert.equal(pick.getHomeExecutionTime(proof.preparedReference),proof.reference.worldBoundary.effectiveTime);
 assert.equal(gateOnly.epoch,prepared.startTime);
 assert.equal(gateOnly.elapsed,prepared.startTime+floorFloat32(frame.clockElapsed-prepared.startTime));
 assert(gateOnly.elapsed>prepared.startTime);
 assert.deepEqual(Array.from(presentation.gates[0].rows).slice(2,6),Array.from(prepared.gates[0].rows).slice(2,6));
 assert(nativeHomeRoutePresentationMatches(prepared,presentation,proof));
 const shifted=structuredClone(presentation);
 shifted.gates[0].rows[2]+=.02;shifted.gates[0].rows[4]+=.02;
 assert.equal(nativeHomeRoutePresentationMatches(prepared,shifted,proof),false);
 assert.equal(nativeHomeRoutePresentationMatches(prepared,presentation,{...proof,projectionVersion:1}),false);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,1);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
 const restored=deserialize(cut);
 const gate=restored.structures.find(row=>row.id==='structure-14');
 assert(gate.gateOpen>0&&gate.gateOpen<1);
 const {homeOpening}=settledMixedFlightStartup(restored);
 assert.deepEqual(homeOpening.motors.map(row=>row.gateId),[14]);
 const wrongClock=structuredClone(restored);
 for(const row of wrongClock.workerNativeAuthorityCheckpoint.raidFlight.homeOpening.motors){
  row.start+=.02;row.end+=.02;
 }
 assert.throws(()=>savedNativeAuthorityOptions(serialize(wrongClock)),/Invalid saved Home gate opening/);
 const cold=await playSecondNight(cut);
 const restoredHome=cold.records.find(row=>row.kind==='home-route'&&row.committed);
 const resumedGate=restoredHome.resources.gates.find(row=>row.gateId===14);
 const [motor]=homeOpening.motors;
 assert.equal(sampleNativeGateOpening(resumedGate,restored.elapsed),gate.gateOpen);
 assert.deepEqual(Array.from(resumedGate.rows).slice(2,4),[motor.end,1]);
 assert.deepEqual(cold.shared.bindings.flatMap(row=>row.nativeGate?[row.nativeGate.gateId]:[]),[14]);
 assert.equal(cold.shared.clockElapsed,restored.elapsed);
 assert.equal(cold.events.filter(event=>event.type==='RaidSpawned').length,0);
 assert(restored.events.some(event=>event.type==='StructureHit'&&event.targetId==='structure-5'&&event.structureHit.hp===0));
 assert.deepEqual(cold.events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-2',575],['structure-2',550]]);
 assert.equal(cold.events.filter(event=>event.type==='StructureRuined').length,1);
 assert.equal(cold.events.filter(event=>event.type==='RaidEnded').length,1);
});

for(const endpoint of [false,true])test(
 `Desert second night replaces Draw during the damaged-gate approach ${endpoint?'with Strike READY pending':'before arrival'}`,
 {timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const delays=[4.55,2.3,.7];
 const {events}=await playSecondNight(disk,{latePeer:true,
  replaceDraw:endpoint?'damaged-gate-endpoint':'damaged-gate-approach',holdHomeReady(resources){
  if(!resources.nativeHome.sourceRequest.homeFlightSourceSequence)return 906.2;
  return resources.startTime+(delays.shift()??0);
 }});
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,1);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
});

test('Desert second night publishes the center approach before the gate ruin with recovered Home in motion',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const delays=[4.55,2.3,.7];
 const {events,centerRouteCut,ruinState,ruined}=await playSecondNight(disk,
  {latePeer:true,replaceDraw:'damaged-gate-approach',readyAtRuin:true,holdHomeReady(resources){
   if(!resources.nativeHome.sourceRequest.homeFlightSourceSequence)return 906.2;
   return resources.startTime+(delays.shift()??0);
  }});
 const [collapse]=events.filter(event=>event.type==='StructureRuined');
 assert.equal(collapse.targetId,'structure-5');
 assert(centerRouteCut<collapse.simulationTime);
 assert.equal(ruinState.workers[0].nativeRouteAdmission,'native-home');
 assert.equal(ruined.clockElapsed,collapse.simulationTime);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,1);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
});

test('Desert second night retains the pending center approach when its preparation endpoint retires',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const delays=[4.55,2.3,.7];
 const {retiredPendingCenter}=await playSecondNight(disk,{latePeer:true,retirePendingCenter:true,holdHomeReady(resources){
  if(!resources.nativeHome.sourceRequest.homeFlightSourceSequence)return 906.2;
  return resources.startTime+(delays.shift()??0);
 }});
 assert.equal(retiredPendingCenter,true);
});

test('Desert second night replaces Draw while the gate ruin waits for the center approach',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const delays=[4.55,2.3,.7];
 const {events,ruinRetry,ruined,state}=await playSecondNight(disk,{latePeer:true,replaceDraw:'pending-center-approach',readyAtRuin:true,holdHomeReady(resources){
  if(!resources.nativeHome.sourceRequest.homeFlightSourceSequence)return 906.2;
  return resources.startTime+(delays.shift()??0);
 }});
 assert(Math.abs(ruinRetry.remainingSeconds-.01)<1e-12);
 assert.equal(ruined.clockElapsed,ruinRetry.at+ruinRetry.remainingSeconds);
 assert.deepEqual(events.filter(e=>e.type==='StructureRuined').map(e=>[e.targetId,e.simulationTime]),[['structure-5',ruined.clockElapsed]]);
 assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 assert.equal(state.structures.find(s=>s.id==='structure-14').hp,60);
});

test('Desert second night recovers a gate ruin interrupted before its commit',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-natural-second-dawn.json.gz',import.meta.url))).toString();
 const {events,ruined}=await playSecondNight(disk,{replaceDraw:'before'});
 const [collapse]=events.filter(event=>event.type==='StructureRuined');
 assert.equal(collapse.targetId,'structure-5');
 assert.equal(collapse.simulationTime,929.4499999996146);
 assert.equal(ruined.clockElapsed,collapse.simulationTime);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,1);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
});

test('Desert second night restores Draw with Home18 and the gate successor still active',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-natural-second-dawn.json.gz',import.meta.url))).toString();
 const {events,ruined}=await playSecondNight(disk,{replaceDraw:'with-home'});
 const uninterrupted=await playSecondNight(disk);
 const [collapse]=events.filter(event=>event.type==='StructureRuined');
 assert.equal(collapse.targetId,'structure-5');
 assert.equal(collapse.simulationTime,929.4499999996146);
 assert.equal(ruined.clockElapsed,collapse.simulationTime);
 const raidEnded=result=>result.filter(event=>event.type==='RaidEnded');
 assert.equal(raidEnded(events).length,1);
 assert.deepEqual(raidEnded(events),raidEnded(uninterrupted.events));
});

test('Desert second night saves and reloads both routes before the gate collapses',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-natural-second-dawn.json.gz',import.meta.url))).toString();
 const {events,withHome}=await playSecondNight(disk,{activeHomeCheckpoint:true});
 assert(withHome);
 const saved=deserialize(withHome),marker=settledMixedFlightStartup(saved);
 assert.equal(marker?.version,7);
 assert.equal(saved.workers[0].status,'fleeing');
 assert.equal(saved.structures.find(s=>s.id==='structure-5').status,'collapsing');
 assert.equal(marker.gateCollapse.gateId,'structure-5');
 const forged=structuredClone(saved);
 forged.workerNativeAuthorityCheckpoint.raidFlight.gateCollapse.hitId='event-1';
 assert.throws(()=>savedNativeAuthorityOptions(serialize(forged)),/checkpoint differs from the saved cohort/);
 const cold=await playSecondNight(withHome,{delayHomeArrival:true});
 assert.equal(cold.gateHomeCut,929.4399999996147);
 const home=cold.shared.bindings.find(row=>row.nativeHome)?.nativeHome;
 const animal=cold.shared.bindings.find(row=>row.nativeAnimalCrop)?.nativeAnimalCrop;
 assert.equal(cold.shared.clockElapsed,saved.elapsed);
 assert.notEqual(home?.bodyId,animal?.bodyId);
 for(const key of Object.keys(marker.workerPose))assert.equal(home?.sourceRequest.pose[key],marker.workerPose[key]);
 for(const key of ['x','z','yaw','phase'])assert.equal(animal[key],marker.animalPose[key]);
 const facts=rows=>rows.filter(event=>['StructureRuined','StructureHit','RaidEnded'].includes(event.type)&&event.simulationTime>saved.elapsed);
 assert.deepEqual(facts(cold.events),facts(events));
});

const movingPeerDisk=()=>gunzipSync(readFileSync(new URL('./fixtures/desierto259-moving-peer-before-ruin.json.gz',import.meta.url))).toString();

function assertMovingRuinFrame(result){
 const [collapse]=result.events.filter(event=>event.type==='StructureRuined');
 assert.equal(result.events.filter(event=>event.type==='StructureRuined').length,1);
 assert.equal(collapse.targetId,'structure-5');
 assert.equal(collapse.simulationTime,929.4499999996146);
 assert.equal(result.ruined.clockElapsed,collapse.simulationTime);
 const [home,gate,approach]=result.ruined.bindings;
 assert.equal(home.nativeHome.bodyId,1);
 assert.equal(gate.nativeGate.gateId,6);
 assert.equal(approach.nativeAnimalCrop.bodyId,2);
 assert.equal(gate.elapsed,home.elapsed);
 assert.equal(home.elapsed,approach.elapsed);
 assert.deepEqual(result.events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-2',575],['structure-2',550]]);
 assert.equal(result.events.filter(event=>event.type==='RaidEnded').length,1);
}

function movingRuinWithSolidWall(x,z){
 const state=deserialize(movingPeerDisk()),peer=state.structures.find(wall=>wall.id==='structure-6');
 const {gateOpen,...solid}=peer;
 const id=`structure-${state.nextId++}`;
 const wall={...solid,id,created:state.sequence++,gate:false,x,z,yaw:0};
 state.structures.push(wall);
 const {spatialState,wallOwners}=state.workerNativeAuthorityCheckpoint;
 const [shape]=spatialStructureBarriers(wall),barrierId=spatialState.nextBarrierId++;
 spatialState.barriers.push({id:barrierId,...Object.fromEntries(Object.entries(shape).map(([key,value])=>[key,Math.fround(value)]))});
 wallOwners.push({entityId:id,ids:[barrierId]});
 wallOwners.sort((a,b)=>a.entityId<b.entityId?-1:a.entityId>b.entityId?1:0);
 return {disk:serialize(state),id,barrier:spatialState.barriers.at(-1)};
}
async function recoverStrikeEndpoint(world,state,hold){
 const [animal]=state.raid.animals;
 const route=await world.authority.terminalWorkerRoute(drawLoss);
 assert.deepEqual(route,{version:2,refuge:true,members:[{kind:26,actorId:Number(animal.id.slice(7))}]});
 assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/has not submitted the held center strike endpoint/);
 const [authorityPort,drawPort]=pair();
 const draw=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeHomeArrivalVersion:1}},
  {intentControl:{port:drawPort,session:'production-control',recoveryHold:drawLoss.lossHoldId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 let rig;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',drawLoss.lossHoldId,hold,route);
  const [member]=(await readClientAssignment(source)).members;
  const {execution}=member,ref=execution.binding.reference;
  assert.equal(execution.arrived,true);
  assert.equal(execution.executedThrough,state.elapsed);
  assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
  rig=await originalRig(structuredClone(state),source.terrainManifest);
  const requests=await rig.recover({...member,terrainManifest:source.terrainManifest,recoveryCut:source.worldBoundary,refuge:source.refuge});
  assert(requests.some(count=>count>0));
  const epoch=ref.worldBoundary.effectiveTime;
  draw.client.registerClockBinding(draw.buffer,{byteOffset:0,epoch,semantic:'relative',nativeAnimalCrop:ref,
   resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
  await assert.rejects(world.authority.checkHeldDraw(drawLoss.lossHoldId,hold,route),/Missing submitted/);
  const submitted=draw.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...world.clock,elapsed:state.elapsed,safeUntil:state.elapsed,paused:true,segments:[]}});
  const drawn=await settleReplacementFrame(draw,submitted);
  if(drawn instanceof Error)throw drawn;
  const witness=await world.authority.checkHeldDraw(drawLoss.lossHoldId,hold,route);
  assert.equal(witness.elapsed,execution.executedThrough);
  assert.deepEqual(witness.members.map(row=>row.nativeAnimalCrop),[ref]);
  await world.attachRecoveredResources(draw,{cropGroups:[{ref,group:draw.group}]});
  assert(world.authority.resumeNativeIntentProduction(hold));
  return draw;
 }catch(error){draw.client.dispose();await draw.host.dispose();throw error;}
 finally{rig?.close();}
}
async function recoverCenterSuccessor(world,state,hold){
 const route=await world.authority.terminalWorkerRoute(drawLoss);
 assert.deepEqual(route,{version:2,cropWave:state.raid.id,members:[]});
 assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/has not submitted/);
 const [authorityPort,drawPort]=pair();
 const draw=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeHomeArrivalVersion:1}},
  {intentControl:{port:drawPort,session:'production-control',recoveryHold:drawLoss.lossHoldId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 let rig;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',drawLoss.lossHoldId,hold,route);
  const {cropWave,worldBoundary}=source,[request]=cropWave.pending;
  assert.equal(cropWave.at,state.elapsed);
  assert.equal(request.bodyId,cropWave.strikeSuccessor.proof.reference.bodyId);
  assert.equal(request.previousStrike.attackId,cropWave.strikeSuccessor.proof.attackId);
  for(const forged of [
    {...request,actorId:request.actorId+1},
    {...request,bodyId:request.bodyId+1},
    {...request,previousStrike:{...request.previousStrike,ticket:request.previousStrike.ticket-1}},
    {...request,x:request.x+.125}
  ])assert.throws(()=>copyNativeRecoveryGroup({version:2,members:[],cropWave:{...cropWave,pending:[forged]}},worldBoundary),/differs/);
  rig=await originalRig(structuredClone(state),source.terrainManifest);
  const resident=await rig.prepareRecoveredStationaryCrop(request,{isCurrent:()=>true,pending:true});
  assert(resident.current());
  await assert.rejects(world.authority.checkHeldDraw(drawLoss.lossHoldId,hold,route),/Missing submitted/);
  const clock={...world.clock,elapsed:state.elapsed,safeUntil:state.elapsed,paused:true,segments:[]};
  const submitted=draw.frame(0,{nativeWorldBoundary:worldBoundary,recoveredStationaryCropWave:cropWave,clock},[]);
  const drawn=await settleReplacementFrame(draw,submitted);
  if(drawn instanceof Error)throw drawn;
  const witness=await world.authority.checkHeldDraw(drawLoss.lossHoldId,hold,route);
  assert.equal(witness.elapsed,state.elapsed);
  assert.deepEqual(witness.members,[]);
  assert.deepEqual(witness.stationaryCropWave,cropWave);
  await world.attachRecoveredResources(draw,{cropGroups:[]});
  assert(world.authority.resumeNativeIntentProduction(hold));
  return draw;
 }catch(error){draw.client.dispose();await draw.host.dispose();throw error;}
 finally{rig?.close();}
}
test('A delayed center Strike READY cannot move the logical approach endpoint',{timeout:90000},async()=>{
 const fast=await playSecondNight(movingPeerDisk(),{movingPeer:true});
 const delayed=await playSecondNight(movingPeerDisk(),{movingPeer:true,holdStrikeReadyTurns:12});
 const firstStrike=delayed.records.find(row=>row.cropBinding?.reference.kind===27).cropBinding;
 const endpoint=delayed.shared.bindings.find(row=>row.nativeAnimalCrop).nativeAnimalCrop.endTime;
 assert.equal(delayed.heldStrikeTime,endpoint);
 assert.equal(firstStrike.reference.worldBoundary.effectiveTime,endpoint);
 const facts=events=>events.filter(event=>['StructureHit','StructureRuined','AnimalLogicalHit','RaidEnded'].includes(event.type));
 assert.deepEqual(facts(delayed.events),facts(fast.events));
});
for(const loseStrikeAtReady of [false,true])test('The second center approach and retreat keep their clocks '+(
 loseStrikeAtReady?'after Draw loss':'while READY waits'),{timeout:90000},async()=>{
 const fast=await playSecondNight(movingPeerDisk(),{movingPeer:true});
 const facts=result=>result.events.filter(event=>['StructureHit','StructureRuined','AnimalLogicalHit','RaidEnded'].includes(event.type));
 const programs=result=>result.records.filter(row=>row.cropBinding&&['center','retreat'].includes(row.cropBinding.reference.purpose))
  .map(({cropBinding:{reference:ref,preparedReference}})=>[ref.kind,ref.purpose,ref.bodyId,ref.requestSequence,
    preparedReference.worldBoundary.effectiveTime,ref.worldBoundary.effectiveTime,ref.endTime]);
 for(const delayCenterSuccessor of ['center','retreat']){
  const result=await playSecondNight(movingPeerDisk(),{movingPeer:true,holdStrikeReadyTurns:12,
    delayCenterSuccessor,loseStrikeAtReady});
  assert(result.heldStrikeTime>0);
  assert.deepEqual(facts(result),facts(fast));
  assert.deepEqual(programs(result),programs(fast));
  if(loseStrikeAtReady){
   const retired=result.records.find(row=>row.kind==='animal-crop-route'&&
     row.resources.reference.purpose===delayCenterSuccessor&&!row.committed);
   assert(retired);
   const successor=result.records.find(row=>row.cropBinding?.reference.requestSequence===retired.resources.reference.requestSequence);
   assert(successor);
   assert.equal(successor.cropBinding.reference.worldBoundary.effectiveTime,result.heldStrikeTime);
   assert.equal(successor.cropBinding.reference.bodyId,retired.resources.reference.bodyId);
   assert.notEqual(successor.cropBinding.reference.worldBoundary.ticket,retired.resources.reference.worldBoundary.ticket);
  }
 }
});
test('A lost Draw submits the exact center approach endpoint before retrying Strike READY',{timeout:90000},async()=>{
 const fast=await playSecondNight(movingPeerDisk(),{movingPeer:true});
 const replaced=await playSecondNight(movingPeerDisk(),{movingPeer:true,holdStrikeReadyTurns:12,loseStrikeAtReady:true});
 const facts=events=>events.filter(event=>['StructureHit','StructureRuined','AnimalLogicalHit','RaidEnded'].includes(event.type));
 assert.deepEqual(facts(replaced.events),facts(fast.events));
 const strikes=replaced.records.filter(row=>row.kind==='animal-crop-strike'&&row.resources.reference.purpose==='center');
 assert.equal(strikes[0].committed,false);
 assert.equal(strikes[1].cropBinding.reference.worldBoundary.effectiveTime,replaced.heldStrikeTime);
});

test('Menu pause freezes both routes, the opening leaf and the pending gate ruin',{timeout:90000},async()=>{
 const result=await playSecondNight(movingPeerDisk(),{movingPeer:true,pauseBeforeRuin:true});
 assertMovingRuinFrame(result);
});

for(const [replaceDraw,cut] of [['before','READY'],['ruin-fence','the mutation fence']])
test(`Moving peer survives replacement during the pending gate ruin at ${cut}`, {timeout:90000},async()=>{
 const result=await playSecondNight(movingPeerDisk(),{movingPeer:true,replaceDraw});
 assert.equal(result.ruinRetry.at,result.centerRouteCut);
 assert(Math.abs(result.ruinRetry.remainingSeconds-.01)<1e-12);
 assert.equal(result.ruined.clockElapsed,result.ruinRetry.at+result.ruinRetry.remainingSeconds);
 assertMovingRuinFrame(result);
});

test('Moving peer retains the acquired gate ruin when Draw is lost before its first submit',{timeout:90000},async()=>{
 const uninterrupted=await playSecondNight(movingPeerDisk(),{movingPeer:true});
 const replacement=await playSecondNight(movingPeerDisk(),{movingPeer:true,replaceDraw:'before-ruin-submit'});
 assertMovingRuinFrame(replacement);
 assert.deepEqual(replacement.events,uninterrupted.events);
 assert.deepEqual(replacement.state.ledger,uninterrupted.state.ledger);
});

test('Moving peer and both routes save and recover on both sides of the gate ruin',{timeout:90000},async()=>{
 const result=await playSecondNight(movingPeerDisk(),{movingPeer:true,checkpoint:true,replaceDraw:'after'});
 assertMovingRuinFrame(result);
 assert(result.beforeRuin&&result.afterRuin);
 const before=deserialize(result.beforeRuin),after=deserialize(result.afterRuin);
 const beforeFlight=settledMixedFlightStartup(before),afterFlight=settledMixedFlightStartup(after);
 assert.equal(beforeFlight?.gateCollapse.ruinId,undefined);
 assert.equal(afterFlight?.gateCollapse.ruinId,result.events.find(event=>event.type==='StructureRuined').id);
 assert.deepEqual(beforeFlight.homeOpening,afterFlight.homeOpening);
 assert.deepEqual(beforeFlight.homeOpening.motors.map(row=>row.gateId),[6]);
 assert.equal(afterFlight.gates[0].opening,0.7236681107192074);
 assert.deepEqual(afterFlight.gates.map(row=>row.id),['structure-6']);
 const forged=structuredClone(after);
 forged.workerNativeAuthorityCheckpoint.raidFlight.gateCollapse.ruinId='event-1';
 assert.throws(()=>savedNativeAuthorityOptions(serialize(forged)),/checkpoint differs from the saved cohort/);
 const wrongMotor=structuredClone(before);
 wrongMotor.workerNativeAuthorityCheckpoint.raidFlight.homeOpening.motors[0].gateId=5;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(wrongMotor)),/Invalid saved Home gate opening/);
 const cold=await playSecondNight(result.afterRuin);
 assert.equal(cold.shared.clockElapsed,after.elapsed);
 assert.deepEqual(cold.shared.bindings.flatMap(row=>row.nativeGate?[row.nativeGate.gateId]:[]),[6]);
 assert.equal(cold.events.filter(event=>event.type==='StructureRuined').length,0);
 const factsAfter=(events,elapsed)=>events.filter(event=>
  event.simulationTime>elapsed&&['StructureHit','StructureRuined','AnimalLogicalHit','RaidEnded'].includes(event.type));
 const coldFacts=factsAfter(cold.events,after.elapsed);
 assert.deepEqual(coldFacts.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[575,550]);
 assert.equal(coldFacts.filter(event=>event.type==='RaidEnded').length,1);
 assert.deepEqual(coldFacts,factsAfter(result.events,after.elapsed));
 const restoredBeforeRuin=await playSecondNight(result.beforeRuin,{movingPeer:true});
 assert.equal(restoredBeforeRuin.shared.clockElapsed,before.elapsed);
 assertMovingRuinFrame(restoredBeforeRuin);
 assert.deepEqual(factsAfter(restoredBeforeRuin.events,before.elapsed),factsAfter(result.events,before.elapsed));
});

test('Moving peer saves and reloads a gate ruin with an unrelated intact wall',{timeout:90000},async()=>{
 const {disk,id,barrier}=movingRuinWithSolidWall(55,20);
 const result=await playSecondNight(disk,{movingPeer:true,checkpoint:true,replaceDraw:'after'});
 assertMovingRuinFrame(result);
 for(const saved of [result.beforeRuin,result.afterRuin]){
  const state=deserialize(saved);
  assert.equal(state.structures.find(wall=>wall.id===id).hp,60);
  assert(!settledMixedFlightStartup(state).gates.some(gate=>gate.id===id));
  const {wallOwners,spatialState}=state.workerNativeAuthorityCheckpoint;
  assert.deepEqual(wallOwners.find(wall=>wall.entityId===id).ids,[barrier.id]);
  assert.deepEqual(spatialState.barriers.find(row=>row.id===barrier.id),barrier);
  const reopened=await playSecondNight(saved,{movingPeer:saved===result.beforeRuin});
  assert.deepEqual(reopened.events,result.events.filter(event=>event.simulationTime>state.elapsed));
 }
});

test('Moving peer rejects a restored solid wall that blocks the recorded Home route',{timeout:30000},async()=>{
 const {disk}=movingRuinWithSolidWall(60,3.3);
 await assert.rejects(playSecondNight(disk,{movingPeer:true}),/"kind":"home-route","status":"blocked"/);
});

test('Moving peer rejects a solid wall whose saved collision footprint differs from Game',async()=>{
 const {disk,id}=movingRuinWithSolidWall(55,20),state=deserialize(disk);
 state.structures.find(wall=>wall.id===id).x+=1;
 await assert.rejects(playSecondNight(serialize(state),{movingPeer:true}),/Native world bootstrap reconstruction mismatch/);
});

test('A solid wall paid before the second raid survives the moving gate ruin checkpoint',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const continuous=await playSecondNight(disk,{latePeer:true,solidWallSite:{x:98,z:-16},checkpoint:true});
 const {beforeRuin,paidWall}=continuous;
 assert(beforeRuin);
 const saved=deserialize(beforeRuin),flight=settledMixedFlightStartup(saved);
 assert.equal(flight.gateCollapse.gateId,'structure-5');
 assert.deepEqual(flight.gates.map(row=>row.id),['structure-5',continuous.peerPurchase.id]);
 const purchase=saved.events.filter(event=>event.type==='PlacementCommitted'&&event.targetId===paidWall.id);
 assert.equal(purchase.length,1);
 const {wallOwners,spatialState}=saved.workerNativeAuthorityCheckpoint;
 const owned=wallOwners.find(row=>row.entityId===paidWall.id);
 assert.equal(owned.ids.length,1);
 assert(spatialState.barriers.some(row=>row.id===owned.ids[0]&&row.passMask===0));
 const reloaded=await playSecondNight(beforeRuin,{movingPeer:true});
 assert.deepEqual(reloaded.events,continuous.events.filter(event=>event.simulationTime>saved.elapsed));
 assert.deepEqual(reloaded.state.structures.find(wall=>wall.id===paidWall.id),paidWall);
 assert.deepEqual(reloaded.state.ledger,continuous.state.ledger);
});

test('A paid wall can send the second-night hyena directly to the center while Home is moving',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const {state,events,spawnState,shared,records,paidWall,peerPurchase,directCenterStrikeSave,directCenterFlightSave}=await playSecondNight(disk,
  {latePeer:true,solidWallSite:{x:55,z:20},directCenter:true});
 const [animal]=spawnState.raid.animals;
 assert.equal(animal.targetId,'structure-2');
 assert.equal(animal.hitsRemaining,3);
 assert.equal(spawnState.workers[0].status,'fleeing');
 const approach=shared.bindings.find(row=>row.nativeAnimalCrop)?.nativeAnimalCrop;
 const home=shared.bindings.find(row=>row.nativeHome)?.nativeHome;
 assert(approach&&home);
 assert.equal(approach.targetId,2);
 assert.notEqual(approach.bodyId,home.bodyId);
 const programs=records.filter(row=>row.committed&&row.cropBinding).map(row=>row.cropBinding);
 assert.deepEqual(programs.map(({reference})=>[reference.kind,reference.purpose]),
  [[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']]);
 assert(programs.every(({reference})=>reference.actorId===approach.actorId&&reference.bodyId===approach.bodyId));
 const arrivals=records.filter(row=>row.committed&&row.kind==='home-arrival');
 assert.equal(arrivals.length,1);
 const hits=events.filter(event=>event.type==='AnimalLogicalHit');
 assert.deepEqual(hits.map(hit=>hit.attackId),programs.filter(({reference})=>reference.kind===27).map(({attackId})=>'attack-'+attackId));
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(event=>[event.targetId,event.structureHit.hp]),
  [['structure-2',575],['structure-2',550],['structure-2',525]]);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,0);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
 assert.equal(state.structures.find(s=>s.id==='structure-5').hp,20);
 assert.equal(state.structures.find(s=>s.id===peerPurchase.id).hp,60);
 assert.equal(state.structures.find(s=>s.id===paidWall.id).hp,100);
 assert.equal(state.workers[0].status,'home');
 assert.equal(state.raid,null);
 const saved=deserialize(directCenterStrikeSave),cut=shelteredCenterStrikeStartup(saved);
 assert(cut);
 assert.equal(cut.targetId,2);
 assert.equal(cut.strike.attackId,Number(hits[1].attackId.slice(7)));
 const reloaded=await playSecondNight(directCenterStrikeSave);
 const restored=reloaded.strikeStartupFrame.bindings.find(row=>row.nativeAnimalCrop?.actorId===cut.actorId);
 assert.equal(reloaded.strikeStartupFrame.clockElapsed,saved.elapsed);
 assert.equal(restored.relativeTime,0);
 const {nativeAnimalCrop:ref}=restored,pose=saved.raid.animals[0];
 assert.deepEqual([ref.kind,ref.purpose,ref.targetId,ref.x,ref.z,ref.yaw,ref.phase],
  [27,'center',cut.targetId,pose.x,pose.z,pose.heading,pose.motionPhase]);
 const {requestedAt,...strike}=ref.restore;
 assert.equal(requestedAt,saved.elapsed);
 assert.deepEqual(strike,cut.strike);
 assert.deepEqual(reloaded.events,events.filter(event=>event.simulationTime>saved.elapsed));
 assert.deepEqual(reloaded.state.structures,state.structures);
 assert.deepEqual(reloaded.state.ledger,state.ledger);

 const flightState=deserialize(directCenterFlightSave),flight=settledMixedFlightStartup(flightState);
 assert(flight);
 const [motor]=flight.homeOpening.motors;
 assert.equal(motor.gateId,14);
 assert.equal(flightState.structures.find(s=>s.id===peerPurchase.id).gateOpen,0);
 assert(flight.at<motor.start&&motor.start<motor.end);
 const invalid=structuredClone(flightState),marker=invalid.workerNativeAuthorityCheckpoint.raidFlight;
 marker.homeOpening.motors[0].end+=.02;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/Invalid saved Home gate opening/);
 marker.homeOpening.motors[0].end=motor.end;
 marker.gates.find(gate=>gate.id===peerPurchase.id).reservedByHome=false;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/Invalid saved Home gate opening/);
 const fromFlight=await playSecondNight(directCenterFlightSave,{pauseOpeningStartup:true,replaceDraw:'paused-opening'});
 const resumedHome=fromFlight.records.find(row=>row.kind==='home-route'&&row.committed);
 const resumedGate=resumedHome.resources.gates.find(row=>row.gateId===motor.gateId);
 assert.deepEqual(Array.from(resumedGate.rows).slice(0,6),[flight.at,0,motor.start,0,motor.end,1]);
 assert.equal(fromFlight.shared.clockElapsed,flight.at);
 const savedHome=fromFlight.shared.bindings.find(row=>row.nativeHome);
 const savedAnimal=fromFlight.shared.bindings.find(row=>row.nativeAnimalCrop);
 const savedGate=fromFlight.shared.bindings.find(row=>row.nativeGate?.gateId===motor.gateId);
 assert.deepEqual(savedGate.nativeGate.worldBoundary,savedHome.nativeHome.worldBoundary);
 assert.deepEqual([savedGate.epoch,savedGate.elapsed],[flight.at,flight.at]);
 for(const [key,value] of Object.entries(flight.workerPose))assert.equal(savedHome.nativeHome.sourceRequest.pose[key],value,key);
 assert.deepEqual(['x','z','yaw','phase'].map(key=>savedAnimal.nativeAnimalCrop[key]),
  ['x','z','yaw','phase'].map(key=>flight.animalPose[key]));
 assert.equal(savedHome.relativeTime,0);
 assert.equal(savedAnimal.relativeTime,0);
 assert.notEqual(savedHome.nativeHome.bodyId,savedAnimal.nativeAnimalCrop.bodyId);
 assert.deepEqual(fromFlight.events,events.filter(event=>event.simulationTime>flight.at));
 assert.deepEqual(fromFlight.state.structures,state.structures);
 assert.deepEqual(fromFlight.state.ledger,state.ledger);
});

test('A gate bought during the second day opens under its Home lease as the damaged gate collapses',{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const {events,records,spawnState,ruined,ruinState,peerPurchase}=await playSecondNight(disk,{latePeer:true});
 assert.equal(spawnState.structures.find(row=>row.id===peerPurchase.id).gateOpen,0);
 const routes=records.filter(record=>record.kind==='home-route'&&record.committed);
 assert.equal(routes.length,2);
 const [shiftHome,raidHome]=routes;
 const peerId=Number(peerPurchase.id.slice('structure-'.length));
 const original=shiftHome.resources.gates.find(gate=>gate.gateId===peerId);
 const resumed=raidHome.resources.gates.find(gate=>gate.gateId===peerId);
 const spawn=events.find(event=>event.type==='RaidSpawned');
 assert(original.rows[2]>spawn.simulationTime);
 assert.deepEqual(Array.from(resumed.rows).slice(1),[0,...Array.from(original.rows).slice(2,6),resumed.endTime,1]);
 assert.equal(shiftHome.resources.nativeHome.bodyId,raidHome.resources.nativeHome.bodyId);
 const collapses=events.filter(event=>event.type==='StructureRuined');
 assert.deepEqual(collapses.map(event=>event.targetId),['structure-5']);
 assert.equal(ruined.clockElapsed,collapses[0].simulationTime);
 const atRuin=ruinState.structures.find(row=>row.id===peerPurchase.id);
 assert.equal(ruinState.workers[0].nativeRouteAdmission,'native-home');
 assert(atRuin.gateOpen>0&&atRuin.gateOpen<1);
 assert.equal(atRuin.gateOpen,(ruined.clockElapsed-resumed.rows[2])/.6);
 assert.deepEqual(ruined.bindings.map(row=>row.nativeGate?.gateId??null),[null,peerId,null]);
 assert.equal(ruined.bindings[0].nativeHome.bodyId,1);
 assert.equal(ruined.bindings[2].nativeAnimalCrop.bodyId,2);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
});

for(const readyAtRuin of [false,true])test(`The hyena can finish collapsing the gate after Home19 (${readyAtRuin?'approach READY at ruin':'established approach'})`,{timeout:90000},async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-late-peer-dawn.json.gz',import.meta.url))).toString();
 const {events,records,ruined,ruinState,peerPurchase,centerRouteCut}=await playSecondNight(disk,{latePeer:true,homeBeforeStrike:true,readyAtRuin});
 const home=records.findIndex(record=>record.kind==='home-arrival'&&record.committed);
 const strike=records.findIndex(record=>record.cropBinding?.reference.kind===27&&record.cropBinding.reference.purpose==='gate');
 assert(home>=0&&strike>home);
 assert.equal(ruinState.workers[0].status,'home');
 assert.equal(ruinState.structures.find(row=>row.id===peerPurchase.id).gateOpen,1);
 assert(!ruined.bindings.some(row=>row.nativeHome));
 const collapses=events.filter(event=>event.type==='StructureRuined');
 assert.deepEqual(collapses.map(event=>event.targetId),['structure-5']);
 assert.equal(ruined.clockElapsed,collapses[0].simulationTime);
 if(readyAtRuin)assert(centerRouteCut<ruined.clockElapsed);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
  [['structure-5',0],['structure-2',575],['structure-2',550]]);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
});
