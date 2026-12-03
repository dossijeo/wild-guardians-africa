import {createChunkPublicationCoordinator as carryRemovalCoordinator} from '../src/rendering/webgpu-chunk-publication.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {Group,Mesh,PlaneGeometry,Scene} from 'three';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {plant} from '../src/simulation/game.js';
import {createPlant} from '../src/simulation/crops.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {prepareNativeTaskConsequenceGpuTable,sampleNativeRouteGpuTableRelative} from '../src/rendering/native-route-gpu-table.js';
import {createRecoveredStoppedWorkerGpuMotion,createRecoveredWorkerRouteGpuMotion} from '../src/rendering/native-gpu-motion.js';
import {createWebGpuCrateRoster} from '../src/rendering/webgpu-crate-roster.js';
import {copyNativeRecoveryGroup,nativeWorkerRouteRecoveryProfile} from '../src/world/native-worker-route-recovery.js';
import {NATIVE_STOP_POSE_FIELDS,nativeTaskRouteStopCodec} from '../src/world/native-worker-route-stop-codec.js';
import {stoppedCarryPublicationMatches} from '../src/world/native-task25-home-recovery.js';
import {nativeTaskActionProjectionMatches} from '../src/world/native-task-action-attestation.js';
import {nativeTaskActionRemainingDuration} from '../src/world/native-task-action-presentation.js';
import {nativeTaskStartReferenceFromProposal} from '../src/world/native-task-start-reference.js';
import {copyNativeTaskConsequenceProposal,nativeDeliveryProjectionMatches} from '../src/world/native-task-consequence.js';
import {nativeTaskSettlementProjectionMatches} from '../src/world/native-task-settlement.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {WILD_ENGINE_WORLD_VERSION} from '../src/world/wild-engine/world-version.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeWorkerGraphicsFixture} from './helpers/native-task-consequence-graphics.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';

async function openWorkerScenario(carry){
 if(carry){
  const saved=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d3-before-paid-harvest.json.gz',import.meta.url))).toString();
  return {state:JSON.parse(saved),options:savedNativeAuthorityOptions(saved)};
 }
 const opening=await createSpatialCampaignOpening(),{state,nav}=opening;
 try{
  const center=state.structures.find(item=>item.kind==='center');
  state.tutorial.step='plant';
  assert(plant(state,'first-native-crop','platano',center.x+4,center.z-7,nav));
  return {state,options:{chunkKeys:[...opening.loaded.keys()],nativeWorkerLifecycle:true}};
 }finally{opening.dispose();}
}

const workerTaskRecoveryCases=[
 ...[14,15,16,17].map(kind=>({kind,label:`preserves acquired phase ${kind} through one ${kind>=16?'crate delivery':'watering action'}`})),
 ...['hold first','preparer first'].map(loss=>({kind:15,loss,label:`preserves finished harvest Action15 before Carry16 (${loss})`}))
];
for(const {kind,loss,label} of workerTaskRecoveryCases)test(`terminal Draw recovery ${label}`,{timeout:45000},async()=>{
 const profile=nativeWorkerRouteRecoveryProfile(kind),action=kind===15,carry=kind===16,settlement=kind===17,
  paid=carry||settlement||!!loss,stationary=action||settlement;
 const {state,options}=await openWorkerScenario(paid);
 let releaseFarm,releaseSuccessor,acquired,successor,reacquired,reacquiredCarry;
 const farmReady=new Promise(resolve=>releaseFarm=resolve);
 const successorReady=new Promise(resolve=>releaseSuccessor=resolve);
 const holdCarry=record=>{
  if(successor||record.kind!=='task-consequence')return;
  successor=record;
  return successorReady;
 };
 const f=await nativeProductionAuthority(state,{...options,
  onPrepare(record){if(loss==='preparer first')return holdCarry(record);},
  onReady(record){
   if(!paid&&record.kind==='farm-arrival')return farmReady;
   if(settlement&&acquired&&!successor&&record.kind==='idle-stroll'){successor=record;return successorReady;}
   if(loss==='hold first')return holdCarry(record);
  },
  onCommit(_record,receipt){
   acquired??=receipt[profile.bindingField];
   if(successor){reacquired??=receipt.nativeIdleStrollBinding;reacquiredCarry??=receipt.nativeTaskConsequenceBinding;}
  }});
 const ports=new MessageChannel();
 let replacement,attached=false;
 try{
  f.command({kind:'setNavigationView',view:options.navigationView??{bounds:[24,-48,144,48],eye:{x:76,z:30},target:{x:75,z:-4}}});
  if(!paid)f.command({kind:'openInitialHiring'});
  f.command({kind:'hire',id:paid?'terminal-carry-third-turn':'savanna-first-hire',selection:{youngMale:1}});
  async function advance(steps){
   const result=await f.command({kind:'advance',seconds:.05,steps,nightFastForward:false});
   for(const key of result.residency?.missing??[])f.command({kind:'addChunk',key});
   await f.present();
   return f.snapshot();
  }
  let cut;
  for(let i=0;i<600;i++){
   const current=await advance(paid?4:2);
   if(current.workers[0]?.nativeRouteAdmission==='pending-resources')releaseFarm();
   const frame=f.host.inspect().nativeRouteFrame;
   const earliest=action&&acquired?acquired.reference.request.duration*(3.8/7.2):0;
   if(acquired&&(!(settlement||loss)||successor)&&current.workers[0]?.nativeRouteAdmission===profile.admission&&
      frame?.bindings.some(row=>row[profile.clockField]&&row.relativeTime>earliest)){
    cut=current;
    break;
   }
  }
  assert(cut,`The paid phase ${kind} never appeared with positive age`);
  if(settlement)assert.equal(successor.committed,false);
  const suspend=()=>f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  const retire=()=>{f.retireResourceEndpoint();releaseSuccessor();};
  let hold;
  if(loss==='preparer first'){
   f.gpu.device.destroy();retire();
   await untilProduction(f,()=>!f.authority.nativeIntentProductionStatus().active,{publish:false});
   hold=await suspend();
  }else if(loss){
   hold=await suspend();
   f.gpu.device.destroy();retire();
  }else{
   const holding=suspend();retire();hold=await holding;
   f.gpu.device.destroy();
  }
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const terminal=await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
  assert(terminal.terminal&&terminal.callbacksSettled);
  if(loss==='hold first')await assert.rejects(successor.packet.presented);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind,actorId:paid?16:6});
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
   nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,
   nativeIdleStrollVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {execution,resources}=source,ref=acquired.reference,epoch=ref.worldBoundary.effectiveTime;
  assert.deepEqual(execution.binding,acquired);
  assert.deepEqual(resources[profile.bindingField],acquired);
  assert.equal(execution.executedThrough,cut.elapsed);
  assert.equal(execution.bodyId,1);
  if(action){
   const worker=cut.workers[0],task=cut.tasks.find(task=>task.id===worker.taskId);
   assert(nativeTaskActionProjectionMatches(execution,worker,task,cut.elapsed));
   assert(!nativeTaskActionProjectionMatches(execution,worker,{...task,targetId:'plant-100'},cut.elapsed));
   assert(!nativeTaskActionProjectionMatches(execution,{...worker,actionRemaining:worker.actionRemaining+.05},task,cut.elapsed));
   assert.throws(()=>profile.copyResources({...resources,worldBoundary:{...resources.worldBoundary,
    ticket:resources.worldBoundary.ticket+1}}),/Native action resource boundary mismatch/);
   assert.equal(execution.completed,!!loss);
   if(loss){
    assert.equal(ref.request.actionKind,'harvest');
    assert.equal(successor.committed,false);
    assert(cut.plants.find(plant=>plant.id===task.targetId).alive);
    assert.equal(cut.crates.length,0);
   }else assert.equal(cut.events.filter(event=>event.type==='WaterSatisfied').length,0);
  }else if(settlement){
   const worker=cut.workers[0],crate=cut.crates.find(crate=>crate.id===`crate-${ref.crateId}`);
   const center=cut.structures.find(center=>center.id===worker.centerId);
   assert(nativeTaskSettlementProjectionMatches(execution,worker,crate,center,cut.elapsed));
   assert(!nativeTaskSettlementProjectionMatches(execution,worker,{...crate,delivered:false},center,cut.elapsed));
   assert(!nativeTaskSettlementProjectionMatches(execution,{...worker,walkPhase:worker.walkPhase+1},crate,center,cut.elapsed));
   assert(!nativeTaskSettlementProjectionMatches({...execution,bodyId:2},worker,crate,center,cut.elapsed));
   assert.deepEqual(cut.ledger.entries[`deliver:${crate.id}`],{n:'321',d:'1'});
   assert(successor.aborted&&!successor.committed);
  }else{
   for(const field of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])
    assert.equal(execution[field],cut.workers[0][field]);
   if(carry){
    const worker=cut.workers[0],crate=cut.crates.find(crate=>crate.id===worker.crateId);
    const center=cut.structures.find(center=>center.id===worker.centerId);
    assert(nativeDeliveryProjectionMatches(execution,worker,crate,center,cut.elapsed));
    assert(!nativeDeliveryProjectionMatches(execution,worker,{...crate,carrierId:'worker-100'},center,cut.elapsed));
    assert(!nativeDeliveryProjectionMatches(execution,worker,{...crate,delivered:true},center,cut.elapsed));
    assert(!nativeDeliveryProjectionMatches(execution,{...worker,carryPhase:worker.carryPhase+1},crate,center,cut.elapsed));
   }else assert.equal('task-'+execution.taskId,cut.workers[0].taskId);
   assert.equal(resources.nativeRoute.assignmentSequence,acquired.assignmentSequence);
   assert.throws(()=>profile.copyResources({...resources,nativeRoute:{...resources.nativeRoute,
    routeHandle:{...resources.nativeRoute.routeHandle,generation:resources.nativeRoute.routeHandle.generation+1}}}),
    /Recovered (Task14|Carry16) program differs/);
  }

  const {host,client,pipeline}=replacement;
  const buffer=client.device.createBuffer({size:16,usage:72});
  client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
  client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,[profile.clockField]:ref,
   ...(stationary?{}:{resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)})});
  const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  function frame(bind){
   client.beginFrame({nativeWorldBoundary:ref.worldBoundary,clock:{...f.clock,
    elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}});
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);
   if(bind)pass.setBindGroup(0,group);
   pass.draw(3);pass.end();client.device.queue.submit([encoder.finish()]);
   return client.endFrame();
  }
  await assert.rejects(frame(false),/Replacement requires its bound worker clock/);
  const pending=frame(true);pending.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await pending;
  const witness=await f.authority.checkHeldDraw(30,hold,route),
    age=floorFloat32(loss?nativeTaskActionRemainingDuration(ref.request):cut.elapsed-epoch);
  assert.equal(witness.relativeTime,age);
  assert.equal(witness.assignmentSequence,action?acquired.actionSequence:settlement?acquired.settlementSequence:acquired.assignmentSequence);
  assert.deepEqual(witness[profile.clockField],ref);
  const pick=captureNativeRoutePickFrame(host.inspect());
  assert.equal(action?pick.getActionElapsed(ref):settlement?pick.getSettlementElapsed(ref):carry?pick.getConsequenceTime(ref,epoch):pick.getStartTime(ref,epoch),stationary?age:epoch+age);
  await f.attachRecoveredResources(replacement);attached=true;
  if(loss)assert.deepEqual(f.snapshot().crates,[]);
  assert(f.authority.resumeNativeIntentProduction(hold));

  let later;
  const crateId=loss?`crate-${successor.resources.nativeConsequence.crateId}`:
    settlement?`crate-${ref.crateId}`:carry?cut.workers[0].crateId:null;
  const consequence=paid?event=>event.type==='CrateDelivered'&&event.targetId===crateId:event=>event.type==='WaterSatisfied';
  const laterAdmission=settlement?'native-idle-stroll':'native-idle';
  for(let i=0;i<300;i++){
   later=await advance(4);
   if(later.workers[0].nativeRouteAdmission===laterAdmission&&later.events.some(consequence))break;
  }
  assert.equal(later.workers[0].nativeRouteAdmission,laterAdmission);
  assert.equal(later.events.filter(consequence).length,1);
  assert.equal(f.records.filter(record=>record.kind==='task-start'&&record.committed).length,1);
  assert.equal(f.records.filter(record=>record.kind==='task-action'&&record.committed).length,1);
  assert.equal(later.workers[0].id,cut.workers[0].id);
  if(paid){
   assert.equal(f.records.filter(record=>record.kind==='task-consequence'&&record.committed).length,1);
   assert.equal(f.records.filter(record=>record.kind==='task-settlement'&&record.committed).length,1);
   const crate=later.crates.find(crate=>crate.id===crateId);
   assert(crate.delivered);
   assert.equal(crate.carrierId,null);
   assert.deepEqual(later.ledger.entries,{...cut.ledger.entries,[`deliver:${crateId}`]:{n:'321',d:'1'}});
   if(loss){
    assert.deepEqual(later.events.filter(event=>event.type==='CropPicked'&&event.targetId===`plant-${ref.request.targetId}`)
      .map(event=>event.crateId),[crateId]);
    assert.deepEqual(reacquiredCarry.reference.sourceAction,acquired);
    assert.equal(reacquiredCarry.reference.bodyId,execution.bodyId);
    assert(reacquiredCarry.reference.worldBoundary.ticket>successor.resources.worldBoundary.ticket);
   }
   if(settlement){
    await untilProduction(f,()=>reacquired);
    const stroll=f.authority.nativeIntentControlStatus().current;
    assert(stroll.worldBoundary.ticket>ref.worldBoundary.ticket);
    assert.equal(reacquired.reference.bodyId,execution.bodyId);
    assert.equal(reacquired.reference.sourceSettlement.sourceSequence,acquired.settlementSequence);
    assert.equal(reacquired.reference.sourceSettlement.sourceAt,epoch);
    assert.deepEqual(reacquired.reference.sourceSettlement.pose,ref.pose);
    assert.equal(f.records.filter(record=>record.kind==='idle-stroll'&&record.committed).length,1);
   }
  }else assert.deepEqual(later.ledger,cut.ledger);
  assert.deepEqual(f.faults,[]);
 }catch(error){
  if(replacement?.host.inspect().errors.length)throw new Error(replacement.host.inspect().errors.join('\n'),{cause:error});
  throw error;
 }finally{
  releaseFarm();releaseSuccessor();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

function gatedHarvest({gatesOnReturnOnly=false,withIdlePeer=false}={}){
 const original=nativeIdleCycleGameFixture({peer:false,remaining:5});
 const state=structuredClone(original.state);original.close();
 const [worker]=state.workers,center=state.structures.find(row=>row.id===worker.centerId);
 Object.assign(worker,{x:-14,z:gatesOnReturnOnly?15.5:5.7});
 Object.assign(center,{x:-14,z:2});
 Object.assign(state.plants.find(row=>row.id==='plant-900098'),{x:worker.x,z:worker.z});
 const gate={id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,x:-14,z:8.2,yaw:0,
  hp:60,maxHp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0,gateOpen:0};
 state.structures.push(gate,{...gate,id:'structure-1000001',created:29208,z:11.1});state.nextId=1000002;
 const crop=createPlant('plant-'+state.nextId++,'mijo',-14,13.8,center.id);
 crop.growth=999999;
 for(const slot of crop.water)slot.status='manual';
 state.plants.push(crop);
 if(withIdlePeer){
  const anchor=createPlant('plant-'+state.nextId++,'mijo',-22,6,center.id);
  anchor.water[0].status='manual';state.plants.push(anchor);
  state.workers.push({...structuredClone(worker),id:'worker-'+state.nextId++,personId:'person-7',x:anchor.x,z:anchor.z,
   idleState:{...worker.idleState,anchorId:'farm-'+anchor.id,remaining:12}});
 }
 const chunkKeys=[...Array.from({length:9},(_,i)=>[i%3-1,Math.floor(i/3)-1].join(',')),'2,-1','2,0','2,1'];
 return {state,worker,crop,chunkKeys};
}

function twoTasksAtSharedGate(){
 const original=nativeIdleCycleGameFixture({peer:true,remaining:5});
 const state=structuredClone(original.state);original.close();
 const [worker,peer]=state.workers,center=state.structures.find(s=>s.id===worker.centerId);
 // The lateral offset clears the second corridor even while the first body
 // is stationary. Both timed corridors then depend on the same opening.
 Object.assign(center,{x:-20,z:2});
 peer.personId='person-7';
 const gate={id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,x:-14,z:8.2,yaw:0,
  hp:60,maxHp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0,gateOpen:0};
 state.structures=state.structures.filter(s=>!s.gate).concat(gate);
 state.nextId=1000001;
 const origins=[[-15.6,6.2],[-14.25,3.2]],targets=[[-16,13.2],[-12,16.2]];
 state.plants=state.workers.map((worker,i)=>{
  const plant=createPlant('plant-'+state.nextId++,'mijo',...targets[i],worker.centerId);
  plant.growth=999999;plant.harvestRequested=true;
  for(const slot of plant.water)slot.status='manual';
  return plant;
 });
 state.tasks=state.plants.map((plant,i)=>({id:'task-'+state.nextId++,kind:'harvest',centerId:state.workers[i].centerId,
  targetId:plant.id,created:i,workerId:state.workers[i].id}));
 state.workers.forEach((worker,i)=>Object.assign(worker,{x:origins[i][0],z:origins[i][1],taskId:state.tasks[i].id,
  status:'waiting-task',nativeRouteAdmission:'pending-resources',gateWaiting:false,path:null,idleState:null,
  heading:0,runPhase:0,walkPhase:0,carryPhase:0,runRemaining:0}));
 const chunkKeys=[...Array.from({length:9},(_,i)=>[i%3-1,Math.floor(i/3)-1].join(',')),'2,-1','2,0','2,1'];
 return {state,gate,chunkKeys};
}

async function advanceToSharedTaskGate(f,gateId,{fullyOpen=false}={}){
 await untilProduction(f,()=>f.records.filter(row=>row.kind==='task-start'&&row.committed).length===2);
 for(let i=0;i<80;i++){
  const view=f.advance(.025);await f.present();
  const opening=view.structures.find(s=>s.id===gateId).gateOpen;
  if((fullyOpen?opening===1:opening>0&&opening<1)&&view.workers.every(worker=>worker.nativeRouteAdmission==='native-task'))return view;
 }
 throw Error('Both Task14 routes must be active at the selected gate opening');
}

function taskAndHomeAtSharedGate(){
 const {state,gate,chunkKeys}=twoTasksAtSharedGate();
 const returning=state.workers[1];
 state.tasks.pop();state.plants.pop();
 Object.assign(returning,{taskId:null,status:'returning',nativeRouteAdmission:'pending-home-resources'});
 state.villages.find(village=>village.id===returning.villageId).entry={x:-12,z:16.2};
 return {state,gate,chunkKeys};
}

async function advanceToSharedTaskHomeGate(f,gateId){
 for(let i=0;i<60;i++){
  const view=f.advance(.025);await f.present();
  if(view.workers[0].nativeRouteAdmission==='native-task'&&view.workers[1].nativeRouteAdmission==='native-home'&&
     view.structures.find(row=>row.id===gateId).gateOpen>0)return view;
 }
 throw Error('Both acquired routes must cross the actual gate');
}

async function saveTaskHomeAtSharedGate(){
 const {state,gate,chunkKeys}=taskAndHomeAtSharedGate();
 const view={bounds:[-45,-48,32,55],eye:{x:-2,z:13},target:{x:-13,z:7}};
 const source=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 try{
  source.command({kind:'setNavigationView',view});
  const cut=await advanceToSharedTaskHomeGate(source,gate.id);
  const checkpoint=await source.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(saved.saved);
  assert.equal(saved.elapsed,cut.elapsed);
  const previousEpoch=source.records.find(row=>row.kind==='home-route'&&row.committed).resources.worldBoundary.authorityEpoch;
  return {saved,gate,view,previousEpoch};
 }finally{await source.close();}
}

function sharedGateClockGroup(client,ref,field,gateId){
 const epoch=ref.worldBoundary.effectiveTime,buffer=client.device.createBuffer({size:4,usage:72});
 client.device.queue.writeBuffer(buffer,0,new Float32Array(1));
 client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),
  [field]:field==='nativeGate'?{gateId,worldBoundary:ref.worldBoundary}:ref});
 return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
}

test('terminal Draw restores Task14 and Home18 with only the newer shared gate motor',async()=>{
 const {state,gate,chunkKeys}=taskAndHomeAtSharedGate();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
  onPrepare(record){if(record.kind==='home-route')record.homeOriginPhase=true;}});
 try{
  const {elapsed}=await advanceToSharedTaskHomeGate(f,gate.id);
  await recoverTaskHomeAtSharedGate(f,gate,elapsed,state);
 }finally{await f.close();}
});

for(const remove of [false,true])for(const loss of ['after submit','after FIFO release','before FIFO release'])test(
 `terminal Draw restores both shared-gate routes after fixed arch ${remove?'removal':'purchase'} ${loss}`,async()=>{
 const {state,gate,chunkKeys}=taskAndHomeAtSharedGate();
 const acquired=new Map();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
  onPrepare(record){if(record.kind==='home-route')record.homeOriginPhase=true;},
  onCommit(record,receipt){
   if(record.kind==='task-start')acquired.set(14,receipt.nativeTaskStartBinding);
   if(record.kind==='home-route')acquired.set(18,receipt.nativeHomeRouteBinding);
  }});
 try{
  await advanceToSharedTaskHomeGate(f,gate.id);
  async function settle(promise){
   let done=false;promise.then(()=>{done=true;},()=>{done=true;});
   await untilProduction(f,()=>done,{publish:false});
   return promise;
  }
  async function mutate(command){
   await settle(f.authority.prepareNativeStructureCommand(command));
   const result=await settle(f.structureCommand(command));
   await settle(f.authority.finishNativeStructureCommand(command));
   assert.equal(result.value,true,result.rejection);
   return result.nativeWorldResources[0].nativeBarrierAdditionBinding;
  }
  const buy={kind:'placeStructure',id:'buy-fixed-adobe',structure:{kind:'wall',material:'adobe',gate:true,x:-7.8,z:8.2,yaw:.73}};
  const command=remove?{kind:'removeWall',id:'remove-fixed-adobe',targetId:(await mutate(buy)).reference.additions[0].entityId}:buy;
  const before=f.host.inspect().nativeRouteFrame;
  let binding,cut,finished,oldSubmitCount;
  if(loss==='after submit'){
   binding=await mutate(command);
   cut=f.snapshot();
   assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,binding.reference.worldBoundary);
  }else{
   await settle(f.authority.prepareNativeStructureCommand(command));
   const result=await f.structureCommand(command);
   assert.equal(result.value,true,result.rejection);
   binding=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
   cut=JSON.parse(result.snapshot);
   if(loss==='after FIFO release')await f.authority.finishNativeStructureCommand(command);
   else finished=()=>f.authority.finishNativeStructureCommand(command);
   await flush();await f.host.idle();
   assert.equal(f.host.inspect().nativeRouteFrame.sequence,before.sequence);
   assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,before.worldBoundary);
   oldSubmitCount=f.gpu.canvasSubmissions.length;
  }
  assert.equal(binding.reference.version,remove?6:5);
  const arch=remove?command.targetId:binding.reference.additions[0].entityId;
  assert.equal(cut.structures.some(wall=>wall.id===arch),!remove);
  assert.equal(cut.commandIds.filter(id=>id===command.id).length,1);
  assert(Object.hasOwn(cut.ledger.entries,command.id));
  assert.equal(cut.events.filter(row=>row.type===(remove?'WallRemoved':'PlacementCommitted')&&row.targetId===arch).length,1);
  const oldSubmission=loss==='after submit'?null:assert.rejects(f.records.findLast(row=>row.kind==='barrier-addition').packet.presented);
  oldSubmission?.catch(()=>{});
  await recoverTaskHomeAtSharedGate(f,gate,cut.elapsed,cut,{binding,acquired,finished});
  await oldSubmission;
  if(oldSubmitCount!==undefined)assert.equal(f.gpu.canvasSubmissions.length,oldSubmitCount);
 }finally{await f.close();}
});

async function recoverTaskHomeAtSharedGate(f,gate,at,state,fixedBarrier,held){
 const gateId=Number(gate.id.slice('structure-'.length));
 const ports=new MessageChannel();let replacement,attached=false;
 try{
  let hold=held;
  if(!hold){
   const ready=f.authority.quiesceNativeIntentProduction({forLostDraw:true,...(fixedBarrier?{lossHoldId:30}:{})});
   f.gpu.device.destroy();f.retireResourceEndpoint();hold=await ready;
  }
  const retired=await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
  assert(retired.terminal&&retired.callbacksSettled);
  if(fixedBarrier?.finished){
   await fixedBarrier.finished();
   assert.equal(f.authority.nativeIntentProductionStatus().phase,'suspended');
   assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held fixed gate world/);
   await assert.rejects(f.authority.terminalWorkerRoute({lossHoldId:31}),/Exact fixed gate loss hold required/);
  }
  const route=await f.authority.terminalWorkerRoute(fixedBarrier?{lossHoldId:30}:undefined);
  assert.deepEqual(route,{version:2,members:[{kind:14,actorId:900011},{kind:18,actorId:900012}],
   ...(fixedBarrier?{retainedFixedGate:true}:{})});
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const [task,home]=source.members.map(({execution,resources})=>{
   assert.equal(execution.executedThrough,at);
   assert.deepEqual(execution.binding.gateIds,[gateId]);
   assert.deepEqual(resources.presentation.gates.map(row=>row.gateId),[gateId]);
   return execution.binding.reference;
  });
  assert.notEqual(task.bodyId,home.bodyId);
  assert(task.worldBoundary.ticket<home.worldBoundary.ticket);
  if(fixedBarrier){
   const {binding:fixedBarrierBinding,acquired}=fixedBarrier;
   assert.deepEqual(task,acquired.get(14).reference);
   assert.deepEqual(home,acquired.get(18).reference);
   assert.deepEqual(source.retainedFixedGate.binding,fixedBarrierBinding);
   assert.deepEqual(source.worldBoundary,fixedBarrierBinding.reference.worldBoundary);
   assert(home.worldBoundary.ticket<source.worldBoundary.ticket);
   const evidence={...source,members:source.members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding}))};
   assert.throws(()=>copyNativeRecoveryGroup({...evidence,retainedFixedGate:undefined},source.worldBoundary),/current assignments/);
   assert.throws(()=>copyNativeRecoveryGroup({...evidence,retainedFixedGate:{...source.retainedFixedGate,
    previous:task.worldBoundary}},source.worldBoundary),/differs from the committed world/);
   const changeOwner=ref=>ref.removal?{...ref,removal:{...ref.removal,entityId:gate.id}}:
    {...ref,additions:ref.additions.map(owner=>({...owner,entityId:gate.id}))};
   const unrelated={...fixedBarrierBinding,reference:changeOwner(fixedBarrierBinding.reference),
    preparedReference:changeOwner(fixedBarrierBinding.preparedReference)};
   assert.throws(()=>copyNativeRecoveryGroup({...evidence,retainedFixedGate:{...source.retainedFixedGate,binding:unrelated}},
    source.worldBoundary),/differs from the committed world/);
  }else assert.deepEqual(source.worldBoundary,home.worldBoundary);
  const {client,host}=replacement;
  const group=(ref,field)=>sharedGateClockGroup(client,ref,field,gateId);
  const taskGroup=group(task,'nativeStart'),homeGroup=group(home,'nativeHome');
  const motor=group(home,'nativeGate'),oldMotor=group(task,'nativeGate');
  const frame=groups=>replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  for(const groups of [[taskGroup,motor],[homeGroup,motor],[taskGroup,homeGroup],[taskGroup,homeGroup,oldMotor],
   [taskGroup,homeGroup,motor,oldMotor]])await assert.rejects(frame(groups),/Replacement requires its bound worker clock/);
  if(fixedBarrier){
   const wrongMotor=group({...home,worldBoundary:source.worldBoundary},'nativeGate');
   await assert.rejects(frame([taskGroup,homeGroup,wrongMotor]),/Replacement requires its bound worker clock/);
  }
  const drawing=frame([taskGroup,homeGroup,motor]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const proof=await f.authority.checkHeldDraw(30,hold,route),pick=captureNativeRoutePickFrame(host.inspect());
  assert.deepEqual(proof.members.map(row=>row.nativeGate?.gateId),[undefined,gateId]);
  const taskEpoch=task.worldBoundary.effectiveTime,homeEpoch=home.worldBoundary.effectiveTime;
  assert.equal(pick.getStartTime(task,taskEpoch),taskEpoch+floorFloat32(at-taskEpoch));
  assert.equal(pick.getHomeTime(home,homeEpoch),homeEpoch+floorFloat32(at-homeEpoch));
  assert.equal(pick.getGateTime(proof.members[1].nativeGate,homeEpoch),proof.members[1].gateElapsed);
  await f.attachRecoveredResources(replacement,{homeGateGroups:[motor]});attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  let next;
  for(let i=0;i<10;i++){
   const advanced=await f.command({kind:'advance',seconds:.025,steps:2,nightFastForward:false});await f.present();
   if(advanced.stepsExecuted===2){next=f.snapshot();break;}
  }
  assert(next?.elapsed>at);
  assert.deepEqual(next.workers.map(w=>w.nativeRouteAdmission),['native-task','native-home']);
  assert.equal(next.workers[0].taskId,state.workers[0].taskId);
  assert.deepEqual(next.ledger,state.ledger);
  assert.deepEqual([...f.faults,...host.inspect().errors],[]);
 }finally{
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
}

for(const ordering of ['Draw loss before READY','Draw loss after READY','Draw loss with an admitted FIFO command'])test(
 `fixed arch purchase cancellation survives ${ordering}`,{timeout:20000},async()=>{
 const holdReady=ordering==='Draw loss before READY';
 const {state,gate,chunkKeys}=taskAndHomeAtSharedGate();
 let proposal,readyReached=false;
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
  onPrepare(record){
   if(record.kind==='home-route')record.homeOriginPhase=true;
   if(record.kind==='barrier-addition')proposal=record;
  },
  onReady(record,{signal}){
   if(record!==proposal)return;
   readyReached=true;
   if(holdReady)return new Promise((_,reject)=>{
    const abort=()=>reject(new DOMException('Unsent purchase READY cancelled','AbortError'));
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   });
  }});
 try{
  await advanceToSharedTaskHomeGate(f,gate.id);
  const before=f.snapshot(),frame=f.host.inspect().nativeRouteFrame;
  const command={kind:'placeStructure',id:'cancelled-fixed-arch',structure:{kind:'wall',material:'adobe',gate:true,x:-7.8,z:8.2,yaw:.73}};
  let prepared;
  const preparing=f.authority.prepareNativeStructureCommand(command);
  preparing.then(ready=>{prepared=ready;},()=>{});
  await untilProduction(f,()=>holdReady?readyReached:prepared,{publish:false});
  if(holdReady)assert.equal(prepared,undefined);
  else assert.deepEqual(prepared,{version:1,recoverableGatePreparation:true});
  const abandoned=assert.rejects(proposal.packet.presented);
  abandoned.catch(()=>{});
  const hold=await loseDrawBeforeGateRemoval(f,command,preparing,ordering);
  await abandoned;
  assert(!proposal.committed);
  if(!holdReady)await f.authority.finishNativeStructureCommand(command);
  assert.equal(f.authority.nativeIntentProductionStatus().phase,'suspended');
  const after=f.snapshot();
  assert.deepEqual(after.structures,before.structures);
  assert.deepEqual(after.workers,before.workers);
  assert.deepEqual(after.ledger,before.ledger);
  assert.equal(after.nextId,before.nextId);
  assert.equal(after.commandIds.includes(command.id),false);
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,frame.worldBoundary);
  await recoverTaskHomeAtSharedGate(f,gate,after.elapsed,after,null,hold);
 }finally{await f.close();}
});

for(const loseDraw of [false,true])test(loseDraw?
 'terminal Draw restores cold Task14 and Home18 at their saved shared gate before any advance':
 'public checkpoint readmits Task14 and Home18 through their shared gate at the saved origin',async()=>{
 const {saved,gate,view,previousEpoch}=await saveTaskHomeAtSharedGate(),gateId=Number(gate.id.slice('structure-'.length));
 const readPose=w=>[w.x,w.z,w.heading,w.runPhase,w.walkPhase,w.carryPhase,w.runRemaining];
 const snapshot=serialize(saved.state),options=savedNativeAuthorityOptions(snapshot);
 assert.deepEqual(options.navigationView,view);
 assert(options.nativeWorkerLifecycle);
 assert.deepEqual(saved.state.workers.map(w=>w.nativeRouteAdmission),['native-task','native-home']);
 let release,homeReady;
 const ready=new Promise(resolve=>{release=resolve;});
 const cold=await nativeProductionAuthority(saved.state,{...options,transportSession:'shared-gate-cold',
  onPrepare(record){if(record.kind==='home-route')record.homeOriginPhase=true;},
  onReady(record){if(record.kind==='home-route'){homeReady=record;return ready;}}});
 try{
  assert.equal(cold.snapshot().workers[0].nativeRouteAdmission,'pending-resources');
  await untilProduction(cold,()=>homeReady?.packet);
  const taskReady=cold.records.find(row=>row.kind==='task-start'&&row.committed);
  assert(taskReady);
  assert(!homeReady.committed);
  for(const record of [taskReady,homeReady]){
   assert.deepEqual(record.resources.gates.map(row=>row.gateId),[gateId]);
   assert.equal(record.resources.worldBoundary.effectiveTime,saved.elapsed);
   assert.notEqual(record.resources.worldBoundary.authorityEpoch,previousEpoch);
  }
  const held=cold.snapshot();
  assert.equal(held.elapsed,saved.elapsed);
  assert.deepEqual(held.workers.map(readPose),saved.state.workers.map(readPose));
  assert.deepEqual(held.structures,saved.state.structures);
  release();await untilProduction(cold,()=>homeReady.committed);
  if(loseDraw){
   await recoverTaskHomeAtSharedGate(cold,gate,saved.elapsed,saved.state);
   return;
  }
  assert.deepEqual(held.workers.map(w=>w.nativeRouteAdmission),['native-task','pending-home-resources']);
  let continued;
  for(let i=0;i<10;i++){
   const next=await cold.command({kind:'advance',seconds:.025,steps:2,nightFastForward:false});await cold.present();
   if(next.stepsExecuted===2){continued=cold.snapshot();break;}
  }
  assert(continued?.elapsed>saved.elapsed);
  assert.deepEqual(continued.workers.map(w=>w.nativeRouteAdmission),['native-task','native-home']);
  assert.equal(continued.workers[0].taskId,saved.state.workers[0].taskId);
  assert.deepEqual(continued.ledger,saved.state.ledger);
  assert.deepEqual(cold.faults,[]);
 }finally{release();await cold.close();}
});

for(const loss of ['hold first','preparer first','before Task publication'])test(loss==='before Task publication'?
 'cold Task14 survives terminal Draw loss before publishing its first acquisition':
 `cold Task14 survives terminal Draw loss with Home18 READY held (${loss})`,async()=>{
 const unpublished=loss==='before Task publication',preparerFirst=loss==='preparer first';
 const {saved,gate}=await saveTaskHomeAtSharedGate(),at=saved.elapsed,gateId=Number(gate.id.slice('structure-'.length));
 let ready,release,replacement,attached=false;
 const waiting=new Promise(resolve=>{release=resolve;}),ports=new MessageChannel();
 const cold=await nativeProductionAuthority(saved.state,{...savedNativeAuthorityOptions(serialize(saved.state)),
  onPrepare(record){if(record.kind==='home-route')record.homeOriginPhase=true;},
  onReady(record){if(record.kind==='home-route'&&!ready){ready=record;return waiting;}}});
 try{
  const firstPublication=cold.authority.nativeIntentProductionStatus().publicationSequence;
  if(unpublished){
   await untilProduction(cold,()=>cold.records.some(row=>row.kind==='task-start'&&row.committed),{publish:false});
   assert.equal(cold.authority.nativeIntentProductionStatus().publicationSequence,firstPublication);
   assert.equal(ready,undefined);
  }else await untilProduction(cold,()=>ready?.packet);
  const before=cold.host.inspect().nativeRouteFrame,cut=unpublished?null:cold.snapshot();
  const oldTask=before.bindings.find(row=>row.nativeStart),homeTicket=ready?.resources.worldBoundary.ticket;
  const oldHomeRequest=ready?.resources.sourceRequest;
  if(cut){
   assert.deepEqual(cut.workers.map(w=>w.nativeRouteAdmission),['native-task','pending-home-resources']);
   assert.equal(cut.elapsed,at);
  }
  assert.equal(oldTask.relativeTime,0);
  assert.deepEqual(before.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),[gateId]);
  assert(!before.bindings.some(row=>row.nativeHome));
  const oldPacket=ready?.packet;
  oldPacket?.presented.catch(()=>{});
  if(preparerFirst){
   cold.retireResourceEndpoint();release();
   await untilProduction(cold,()=>!cold.authority.nativeIntentProductionStatus().active);
  }
  const holding=cold.authority.quiesceNativeIntentProduction({forLostDraw:true});
  cold.gpu.device.destroy();
  if(!preparerFirst){cold.retireResourceEndpoint();release();}
  const hold=await holding;
  const retired=await cold.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(retired.terminal&&retired.callbacksSettled);
  if(oldPacket){assert(!ready.committed);await assert.rejects(oldPacket.presented);}
  const route=await cold.authority.terminalWorkerRoute({lossHoldId:30});
  assert.deepEqual(route,{version:2,pendingWorkers:true,members:[{kind:14,actorId:900011}]});
  assert.equal(cold.authority.needsTaskLossPublication(hold),unpublished);
  if(unpublished){
   assert.throws(()=>cold.authority.execute({kind:'snapshot',sequence:firstPublication+1,nativeTaskLossHold:29}),/Acquired Task is held/);
   assert.throws(()=>cold.authority.execute({kind:'snapshot',sequence:firstPublication+1}),/Acquired Task is held/);
   const recoveredPublication=await cold.command({kind:'snapshot',nativeTaskLossHold:30});
   assert.deepEqual(recoveredPublication.taskRecoveryCut,{version:1,holdId:30,worldBoundary:before.worldBoundary});
   assert.equal(recoveredPublication.sequence,firstPublication+1);
   assert.equal(recoveredPublication.elapsed,at);
   assert.deepEqual(JSON.parse(recoveredPublication.snapshot).workers.map(w=>w.nativeRouteAdmission),['native-task','pending-home-resources']);
   assert(!cold.authority.needsTaskLossPublication(hold));
   assert.throws(()=>cold.authority.execute({kind:'snapshot',sequence:firstPublication+2,nativeTaskLossHold:30}),/Acquired Task is held/);
   assert.throws(()=>cold.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the acquired Task frame/);
  }
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,
   nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await cold.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {worldBoundary,pendingWorkers,members}=source,{binding}=members[0].execution,ref=binding.reference;
  const peer={postMessage(){},terminate(){}},session='pending-home-recovery-client';
  const authorityClient=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session,nativeWorkerLifecycle:true,workerFactory:()=>peer});
  const receive=message=>peer.onmessage({data:{...message,session}});
  try{
   receive({kind:'ready'});await authorityClient.ready;
   const snapshot=authorityClient.submit({kind:'snapshot'});
   receive({kind:'result',sequence:1});await snapshot.result;
   const attaching=authorityClient.attachNativeIntentControl({postMessage(){}},{recoveryHold:30});
   receive({kind:'nativeIntentControlAttached',sequence:1,authorityEpoch:worldBoundary.authorityEpoch,
    recoveredWorkerRoute:{...source,publicationSequence:1}});
   assert.deepEqual((await attaching).recoveredWorkerRoute.pendingWorkers,pendingWorkers);
  }finally{authorityClient.dispose();}
  assert.equal(pendingWorkers.version,3);
  if(oldHomeRequest)assert.deepEqual(pendingWorkers.home,oldHomeRequest);
  assert.notEqual(pendingWorkers.home.bodyId,ref.bodyId);
  assert.deepEqual(worldBoundary,before.worldBoundary);
  assert.deepEqual(binding.preparedReference,oldTask.nativeStart);
  const sameBody={...pendingWorkers,home:{...pendingWorkers.home,bodyId:ref.bodyId}};
  assert.throws(()=>copyNativeRecoveryGroup({version:2,pendingWorkers:sameBody,members:[{kind:14,proof:binding}]},worldBoundary),
   /Pending worker differs from the acquired peer cut/);
  const {client,host,gpu}=replacement;
  const clock=sharedGateClockGroup(client,ref,'nativeStart',gateId),motor=sharedGateClockGroup(client,ref,'nativeGate',gateId);
  const frame=(proof,groups)=>replacement.frame(0,{nativeWorldBoundary:worldBoundary,recoveredPendingWorkers:proof,
   clock:{...cold.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  const sent=gpu.canvasSubmissions.length,forged=structuredClone(pendingWorkers);
  forged.home.requestSequence++;
  for(const [proof,groups] of [[undefined,[clock,motor]],[forged,[clock,motor]],[pendingWorkers,[clock]]])
   await assert.rejects(frame(proof,groups),/Replacement requires its bound worker clock/);
  assert.equal(gpu.canvasSubmissions.length,sent);
  const drawn=frame(pendingWorkers,[clock,motor]);drawn.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(cold.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawn;
  const proof=await cold.authority.checkHeldDraw(30,hold,route);
  assert.deepEqual(proof.pendingWorkers,pendingWorkers);
  assert.equal(proof.members[0].relativeTime,0);
  assert.equal(captureNativeRoutePickFrame(host.inspect()).getStartTime(ref,at),at);
  assert(!host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeHome));
  await cold.attachRecoveredResources(replacement);attached=true;
  assert(cold.authority.resumeNativeIntentProduction(hold));
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='home-route'&&row.committed));
  const [next]=cold.records.filter(row=>row.kind==='home-route'&&row.committed);
  assert.notEqual(next.resources.worldBoundary.ticket,homeTicket);
  assert.deepEqual(next.resources.sourceRequest,pendingWorkers.home);
  const both=cold.snapshot();
  assert.equal(both.elapsed,at);
  assert.deepEqual(both.workers.map(w=>w.nativeRouteAdmission),['native-task','native-home']);
  assert.deepEqual(both.ledger,saved.state.ledger);
  let arrived;
  for(let i=0;i<320;i++){
   await cold.command({kind:'advance',seconds:.025,steps:2,nightFastForward:false});await cold.present();
   const state=cold.snapshot();
   if(state.workers[1].status==='home'){arrived=state;break;}
  }
  assert(arrived);
  assert.equal(arrived.workers[1].nativeRouteAdmission,undefined);
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='home-arrival'&&row.committed));
  assert.equal(cold.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  assert.equal(cold.records.filter(row=>row.kind==='task-start'&&row.committed).length,1);
  assert.deepEqual(arrived.ledger,saved.state.ledger);
  assert.deepEqual([...cold.faults,...host.inspect().errors],[]);
 }finally{
  release();
  try{await cold.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

for(const preparerFirst of [false,true])test(`cold Task14 and Home18 survive terminal Draw loss before either GO (${preparerFirst?'preparer first':'hold first'})`,async()=>{
 const {saved,gate}=await saveTaskHomeAtSharedGate(),at=saved.elapsed,gateId=Number(gate.id.slice(10));
 let ready,release,replacement,attached=false;
 const waiting=new Promise(resolve=>{release=resolve;}),ports=new MessageChannel();
 const cold=await nativeProductionAuthority(saved.state,{...savedNativeAuthorityOptions(serialize(saved.state)),
  onPrepare(record){if(record.kind==='home-route')record.homeOriginPhase=true;},
  onReady(record){if(record.kind==='task-start'&&!ready){ready=record;return waiting;}}});
 try{
  await untilProduction(cold,()=>ready?.packet,{publish:false});
  const cut=cold.snapshot(),old=ready.packet,oldTaskTicket=ready.resources.worldBoundary.ticket;
  assert.equal(cut.elapsed,at);
  assert.deepEqual(cut.workers.map(w=>w.nativeRouteAdmission),['pending-resources','pending-home-resources']);
  assert(!cold.host.inspect().nativeRouteFrame?.bindings.length);
  assert(!ready.committed);
  old.presented.catch(()=>{});
  if(preparerFirst){
   cold.retireResourceEndpoint();release();
   await untilProduction(cold,()=>!cold.authority.nativeIntentProductionStatus().active,{publish:false});
  }
  const holding=cold.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  cold.gpu.device.destroy();
  if(!preparerFirst){cold.retireResourceEndpoint();release();}
  const hold=await holding;
  const retired=await cold.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(retired.terminal&&retired.callbacksSettled);
  await assert.rejects(old.presented);
  const route=await cold.authority.terminalWorkerRoute({lossHoldId:30});
  assert.deepEqual(route,{version:2,pendingWorkers:true,members:[]});
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,
   nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await cold.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const proof=source.pendingWorkers,{host,gpu,group}=replacement;
  assert.equal(source.worldBoundary,null);
  assert.equal(proof.version,4);
  assert.equal(proof.at,at);
  assert.equal(proof.task.request.taskId,ready.resources.taskId);
  assert.equal(proof.task.bodyId,ready.resources.bodyId);
  assert.notEqual(proof.home.bodyId,proof.task.bodyId);
  assert.deepEqual(proof.gates,[{gateId,opening:cut.structures.find(row=>row.id===gate.id).gateOpen}]);
  const sameBody={...proof,home:{...proof.home,bodyId:proof.task.bodyId}};
  assert.throws(()=>copyNativeRecoveryGroup({version:2,pendingWorkers:sameBody,members:[]},null),/Invalid pending Task recovery/);
  const draw=pending=>replacement.frame(0,{nativeWorldBoundary:null,recoveredPendingWorkers:pending,
   clock:{...cold.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},[group]);
  const wrong=structuredClone(proof),sent=gpu.canvasSubmissions.length;
  wrong.task.pose.walkPhase+=1;
  await assert.rejects(draw(wrong),/Replacement requires its bound worker clock/);
  assert.equal(gpu.canvasSubmissions.length,sent);
  const drawn=draw(proof);drawn.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(cold.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawn;
  assert.deepEqual(host.inspect().nativeRouteFrame.bindings,[]);
  assert.deepEqual((await cold.authority.checkHeldDraw(30,hold,route)).pendingWorkers,proof);
  await cold.attachRecoveredResources(replacement);attached=true;
  assert(cold.authority.resumeNativeIntentProduction(hold));
  const committed=kind=>cold.records.find(row=>row.kind===kind&&row.committed);
  await untilProduction(cold,()=>committed('home-route')&&committed('task-start'));
  const task=committed('task-start'),home=committed('home-route');
  assert.notEqual(task.resources.worldBoundary.ticket,oldTaskTicket);
  assert.equal(task.resources.bodyId,proof.task.bodyId);
  assert.deepEqual(home.resources.sourceRequest,proof.home);
  await Promise.all([home.packet.presented,task.packet.presented]);
  const both=cold.snapshot();
  assert.equal(both.elapsed,at);
  assert.deepEqual(both.workers.map(w=>w.nativeRouteAdmission),['native-task','native-home']);
  assert.deepEqual(both.workers.map(w=>['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>w[key])),
   cut.workers.map(w=>['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>w[key])));
  const frame=host.inspect().nativeRouteFrame;
  assert.equal(frame.bindings.find(row=>row.nativeStart||row.nativeHome).relativeTime,0);
  assert.deepEqual(frame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),[gateId]);
  assert.deepEqual(both.ledger,saved.state.ledger);
  for(let i=0;i<320&&!committed('home-arrival');i++){
   await cold.command({kind:'advance',seconds:.025,steps:2,nightFastForward:false});await cold.present();
  }
  assert(committed('home-arrival'));
  assert.equal(cold.snapshot().workers[1].status,'home');
  assert.equal(cold.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  assert.deepEqual([...cold.faults,...host.inspect().errors],[]);
 }finally{
  release();
  try{await cold.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

for(const cancel of [false,true])test(`one removal stops two acquired Tasks on their shared gate and readmits both assignments${cancel?' after cancellation':''}`,{timeout:30000},async t=>{
 const {state,gate,chunkKeys}=twoTasksAtSharedGate();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 const command={kind:'removeWall',id:'two-task-shared-gate-removal',targetId:gate.id};
 const starts=()=>f.records.filter(row=>row.kind==='task-start'&&row.committed);
 const pose=worker=>[worker.x,worker.z,worker.heading,worker.runPhase,worker.walkPhase,worker.carryPhase,worker.runRemaining];
 const settle=async promise=>{
  let done=false;
  promise.then(()=>{done=true;},()=>{done=true;});
  await untilProduction(f,()=>done,{publish:false});
  return promise;
 };
 try{
  const cut=await advanceToSharedTaskGate(f,gate.id);
  const previous=starts();
  assert.deepEqual(previous.map(row=>row.resources.actorId),[900011,900012]);
  assert.deepEqual(previous.map(row=>row.resources.gates.map(gate=>gate.gateId)),[[1000000],[1000000]]);
  await settle(f.authority.prepareNativeStructureCommand(command));
  const [stop]=f.records.filter(row=>row.kind==='task-route-stop'&&row.committed);
  assert(stop);
  assert.deepEqual(stop.resources.nativeStop.routes.map(owner=>owner.bodyId),previous.map(row=>row.resources.bodyId));
  assert.equal(stop.resources.nativeStop.gates.length,1);
  assert.equal(f.records.filter(row=>row.kind==='task-route-stop').length,1);
  assert.deepEqual(f.snapshot().workers.map(pose),cut.workers.map(pose));
  const fromDraw=f.host.inspect().nativeRouteFrame;
  assert.deepEqual(fromDraw.bindings.filter(row=>row.nativeStopped?.actorId&&row.bodyReference)
   .map(row=>row.nativeStopped.actorId),[900011,900012]);
  const removal=f.records.find(row=>row.kind==='barrier-addition');
  let projected;
  if(cancel){
   const abandoned=assert.rejects(removal.packet.presented);
   await settle(f.authority.finishNativeStructureCommand(command));
   await abandoned;
   assert.equal(removal.committed,false);
   projected=f.snapshot();
   assert.equal(projected.ledger.entries[command.id],undefined);
   assert.equal(projected.events.some(row=>row.type==='WallRemoved'&&row.targetId===gate.id),false);
   assert.equal(projected.structures.find(row=>row.id===gate.id).gateOpen,cut.structures.find(row=>row.id===gate.id).gateOpen);
  }else{
   const removed=await settle(f.structureCommand(command));
   assert.equal(removed.value,true,removed.rejection);
   assert.deepEqual(removed.events.filter(row=>row.type==='WallRemoved').map(row=>row.targetId),[gate.id]);
   projected=JSON.parse(removed.snapshot);
   assert.equal(projected.structures.some(row=>row.id===gate.id),false);
   assert.deepEqual(projected.ledger.entries[command.id],{n:'10',d:'1'});
   await settle(removal.packet.presented);
   const removalFrame=f.host.inspect().nativeRouteFrame;
   assert.equal(removalFrame.sequence,removal.packet.sequence);
   assert.deepEqual(removalFrame.bindings.filter(row=>row.nativeStopped?.actorId&&row.bodyReference)
    .map(row=>row.bodyReference.bodyId),[1,2]);
   assert(!removalFrame.bindings.some(row=>row.nativeGate?.gateId===1000000||row.nativeStopped?.gateId===1000000));
   await settle(f.authority.finishNativeStructureCommand(command));
  }
  assert.deepEqual(projected.workers.map(w=>w.nativeRouteAdmission),['pending-resources','pending-resources']);
  assert.deepEqual(projected.workers.map(w=>w.taskId),cut.workers.map(w=>w.taskId));
  assert.deepEqual(projected.workers.map(pose),cut.workers.map(pose));
  for(let i=0;i<150&&starts().length<4;i++){f.advance(.025);await f.present();}
  const current=starts().slice(2);
  assert.deepEqual(current.map(row=>[row.resources.actorId,row.resources.bodyId,row.resources.taskId,row.resources.gates.length]),
   previous.map(row=>[row.resources.actorId,row.resources.bodyId,row.resources.taskId,cancel?1:0]));
  assert.deepEqual(f.faults,[]);
  assert.deepEqual(f.host.inspect().errors,[]);
 }catch(error){
  t.diagnostic(JSON.stringify({faults:f.faults,errors:f.host.inspect().errors,
   packets:f.records.filter(row=>row.kind!=='task-start').map(row=>[row.kind,row.committed,row.aborted,row.packet?.sequence])}));
  throw error;
 }finally{await f.close();}
});

for(const fullyOpen of [false,true])for(const afterGo of [false,true])test(
 `replacement recovers both stopped Tasks and ${afterGo?'omits':'keeps'} their shared ${fullyOpen?'settled':'opening'} gate`,{timeout:30000},async t=>{
 const {state,gate,chunkKeys}=twoTasksAtSharedGate();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 const ports=new MessageChannel(),command={kind:'removeWall',id:'two-task-shared-gate-loss',targetId:gate.id};
 const starts=()=>f.records.filter(row=>row.kind==='task-start'&&row.committed);
 const settle=async promise=>{
  let done=false;promise.then(()=>{done=true;},()=>{done=true;});
  await untilProduction(f,()=>done,{publish:false});return promise;
 };
 let replacement,attached=false;
 try{
  const cut=await advanceToSharedTaskGate(f,gate.id,{fullyOpen});
  const previous=starts().map(row=>row.resources);
  await settle(f.authority.prepareNativeStructureCommand(command));await f.present();
  const removal=f.records.find(row=>row.kind==='barrier-addition'),before=f.host.inspect().nativeRouteFrame;
  const gateBindings=before.bindings.filter(row=>row.nativeStopped?.gateId===1000000);
  assert.equal(gateBindings.length,Number(!fullyOpen));
  const stops=f.records.filter(row=>row.kind==='task-route-stop'&&row.committed);
  assert.deepEqual(stops.map(row=>row.resources.nativeStop.routes.map(owner=>owner.bodyId)),fullyOpen?[[1],[2]]:[[1,2]]);
  assert(stops.every(row=>row.resources.nativeStop.worldBoundary.effectiveTime===cut.elapsed));
  let current=before.worldBoundary;
  if(afterGo){
   const result=await f.structureCommand(command);
   assert.equal(result.value,true,result.rejection);
   current=result.nativeWorldResources.find(row=>row.nativeBarrierAdditionBinding).worldBoundary;
   assert.equal(f.host.inspect().nativeRouteFrame.sequence,before.sequence);
  }
  const abandoned=assert.rejects(removal.packet.presented);
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  losing.catch(()=>{});f.gpu.device.destroy();f.retireResourceEndpoint();
  const hold=await losing;await abandoned;
  await f.authority.finishNativeStructureCommand(command);
  const snapshot=f.snapshot(),route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,members:[{kind:25,actorId:900011},{kind:25,actorId:900012}]});
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,{...route,members:route.members.slice(0,1)}),
   /Exact active native hold required/);
  replacement=await drawFixture({capabilities:{nativeTaskRouteStopVersion:1,nativeTaskRouteStopClockVersion:1,
   nativeTaskRouteStopGateVersion:1,nativeBarrierAdditionVersion:1,nativeTaskStartVersion:1,nativeTaskActionVersion:1,
   nativeTaskActionClockVersion:1,nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
  {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(source.worldBoundary,current);
  const {client,host}=replacement,profile=nativeWorkerRouteRecoveryProfile(25);
  function group(bindings){
   const buffer=client.device.createBuffer({size:48,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(12));
   bindings.forEach((value,i)=>client.registerClockBinding(buffer,{...value,byteOffset:i*4}));
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const proofs=source.members.map(({execution,resources},i)=>{
   const proof=execution.binding,checked=profile.copyResources(resources)[profile.bindingField];
   assert(profile.sameAttestation(checked,proof));
   assert.equal(proof.task.reference.taskId,previous[i].taskId);
   assert.equal(proof.held.bodyId,previous[i].bodyId);
   assert.equal(proof.held.pose.x,snapshot.workers[i].x);
   assert.equal(proof.held.pose.z,snapshot.workers[i].z);
   if(fullyOpen){
    assert.deepEqual(proof.settledGateCut,{gateId:1000000,worldBoundary:before.worldBoundary});
    assert.equal(proof.proof.preparedReference.worldBoundary.ticket,stops[i].resources.nativeStop.worldBoundary.ticket);
    assert.deepEqual(proof.settledGates,[{gateId:1000000,mechanism:1,opening:1}]);
   }else assert.deepEqual(proof.proof.reference.worldBoundary,before.worldBoundary);
   return proof;
  });
  const wrong=structuredClone(source.members[1].resources);
  wrong[profile.bindingField].cancellation=proofs[0].cancellation;
  assert.throws(()=>profile.copyResources(wrong),/Invalid Stop25 gate removal recovery source/);
  const mismatched={version:2,members:proofs.map(proof=>({kind:25,proof:structuredClone(proof)}))};
  if(fullyOpen){
   mismatched.members[1].proof.settledGates[0].mechanism++;
   const missingLatest={...mismatched,members:mismatched.members.slice(0,1)};
   assert.throws(()=>copyNativeRecoveryGroup(missingLatest,current),/Invalid mixed recovery membership/);
   const outsideStops=structuredClone(mismatched),unearned={...before.worldBoundary,ticket:before.worldBoundary.ticket+1};
   for(const [i,row] of outsideStops.members.entries()){
    row.proof.settledGateCut.worldBoundary=unearned;
    row.proof.settledGates[0].mechanism=proofs[i].settledGates[0].mechanism;
   }
   assert.throws(()=>copyNativeRecoveryGroup(outsideStops,afterGo?current:unearned),/same gate removal/);
   const partialOpening=structuredClone(mismatched);partialOpening.members[1].proof.settledGates[0].opening=.75;
   assert.throws(()=>copyNativeRecoveryGroup(partialOpening,current),/cut for an open gate/);
  }else mismatched.members[1].proof.proof.projection.gateEffects.rows[2]=.75;
  assert.throws(()=>copyNativeRecoveryGroup(mismatched,current),/same gate removal/);
  const groups=proofs.map(({reference:{epoch,selector:nativeStopped}})=>group([
   {semantic:'relative',epoch,nativeStopped},...['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)]
    .map(stopField=>({semantic:'stop-value',epoch,nativeStopped,stopField}))]));
  const [binding]=gateBindings,motor=binding&&group([{semantic:'stop-value',epoch:binding.epoch,nativeStopped:binding.nativeStopped,stopField:binding.stopField}]);
  const gates=afterGo||!motor?[]:[motor],at=snapshot.elapsed;
  const frame=(values,boundary=current)=>replacement.frame(0,{nativeWorldBoundary:boundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},values);
  for(const body of groups)await assert.rejects(frame([body,...gates]),/Replacement requires its bound worker clock/);
  if(motor)await assert.rejects(frame(afterGo?[...groups,motor]:groups),/Replacement requires its bound worker clock/);
  if(afterGo)await assert.rejects(frame(groups,before.worldBoundary));
  const drawing=frame([...groups,...gates]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const receipt=await f.authority.checkHeldDraw(30,hold,route),pick=captureNativeRoutePickFrame(host.inspect());
  assert.deepEqual(receipt.members.map(row=>row.bodyReference.bodyId),[1,2]);
  assert.equal(receipt.removedGateId,afterGo?1000000:undefined);
  assert.equal(host.inspect().nativeRouteFrame.bindings.filter(row=>row.nativeStopped?.gateId).length,gates.length);
  for(const [i,{reference:ref,held}] of proofs.entries()){
   const read=pick.getStoppedBody(ref.selector,ref.epoch);
   assert.deepEqual([read.x,read.z,read.yaw],[held.pose.x,held.pose.z,held.pose.yaw].map(Math.fround));
   assert.equal((receipt.members[i].stoppedGates??[]).length,gates.length);
  }
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/restored its resources/);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  assert.deepEqual(f.snapshot().workers.map(worker=>worker.nativeRouteAdmission),['pending-resources','pending-resources']);
  for(let i=0;i<150&&starts().length<4;i++){f.advance(.025);await f.present();}
  assert.deepEqual(starts().slice(2).map(row=>[row.resources.actorId,row.resources.bodyId,row.resources.taskId]),
   previous.map(row=>[row.actorId,row.bodyId,row.taskId]));
  const final=f.snapshot();
  assert.equal(final.structures.some(row=>row.id===gate.id),!afterGo);
  assert.deepEqual(final.ledger.entries[command.id],afterGo?{n:'10',d:'1'}:undefined);
  assert.deepEqual(f.faults,[]);assert.deepEqual(host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({afterGo,fullyOpen,at,source:before.worldBoundary.ticket,current:current.ticket,
   stops:proofs.map(proof=>proof.proof.reference.worldBoundary.ticket),bodies:receipt.members.map(row=>row.bodyReference.bodyId),motors:gates.length}));
 }finally{
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

for(const preparerFirst of [false,true])for(const advances of [false,true])test(
 `replacement keeps the first Stop25 and the second live Task14 (${preparerFirst?'preparer first':'hold first'}${advances?', clock advances after the first stop':''})`,{timeout:30000},async t=>{
 const {state,gate,chunkKeys}=twoTasksAtSharedGate();
 let releaseReady,withheld;
 const retained=new Promise(resolve=>releaseReady=resolve);
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,onReady(record){
  if(record.kind==='task-route-stop'&&record.resources.nativeStop.routes[0].bodyId===2){withheld=record;return retained;}
 }});
 const ports=new MessageChannel(),command={kind:'removeWall',id:'lose-between-task-stops',targetId:gate.id};
 let replacement,attached=false;
 try{
  const cut=await advanceToSharedTaskGate(f,gate.id,{fullyOpen:true});
  const prior=f.records.filter(row=>row.kind==='task-start'&&row.committed).map(row=>row.resources);
  const preparing=f.authority.prepareNativeStructureCommand(command),declined=assert.rejects(preparing,/Native structure stop/);
  declined.catch(()=>{});
  await untilProduction(f,()=>withheld,{publish:false});
  const firstPose=f.snapshot().workers[0];
  const at=advances?f.advance(.05).elapsed:cut.elapsed;
  if(advances)assert(at>cut.elapsed);
  const heldPose=f.snapshot().workers[0];
  assert.deepEqual([heldPose.x,heldPose.z,heldPose.walkPhase],[firstPose.x,firstPose.z,firstPose.walkPhase]);
  const old=f.host.inspect().nativeRouteFrame,readyAbandoned=assert.rejects(withheld.packet.presented);
  readyAbandoned.catch(()=>{});
  assert.equal(old.worldBoundary.ticket,6);
  assert.equal(withheld.committed,false);
  if(preparerFirst){f.retireResourceEndpoint();releaseReady();await declined;}
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  losing.catch(()=>{});
  f.gpu.device.destroy();if(!preparerFirst){f.retireResourceEndpoint();releaseReady();}
  const hold=await losing;
  await declined;await readyAbandoned;
  assert.equal(withheld.committed,false);
  assert(!f.records.some(row=>row.kind==='barrier-addition'));
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,members:[{kind:14,actorId:900012},{kind:25,actorId:900011}]});
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  replacement=await drawFixture({capabilities:{nativeTaskRouteStopVersion:1,nativeTaskRouteStopClockVersion:1,
   nativeTaskRouteStopGateVersion:1,nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
   nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
  {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(source.worldBoundary,old.worldBoundary);
  const [live,stopped]=source.members.map(row=>row.execution.binding),ref=live.reference,{client,host}=replacement;
  assert.deepEqual(live.preparedReference,nativeTaskStartReferenceFromProposal(prior[1]));
  assert.equal(stopped.cancellation.bodyId,prior[0].bodyId);
  assert.deepEqual(stopped.settledGates,[{gateId:1000000,mechanism:1,opening:1}]);
  function group(bindings){
   const buffer=client.device.createBuffer({size:48,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(12));
   bindings.forEach((value,i)=>client.registerClockBinding(buffer,{...value,byteOffset:i*4}));
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const epoch=ref.worldBoundary.effectiveTime,resourceEnd=nativeClockResourceEnd(epoch,ref.endTime);
  const moving=group([{semantic:'relative',epoch,resourceEnd,nativeStart:ref}]);
  const motor=group([{semantic:'relative',epoch,resourceEnd,nativeGate:{gateId:1000000,worldBoundary:ref.worldBoundary}}]);
  const foreignMotor=group([{semantic:'relative',epoch,resourceEnd,
   nativeGate:{gateId:1000000,worldBoundary:stopped.task.reference.worldBoundary}}]);
  const {epoch:stoppedEpoch,selector:nativeStopped}=stopped.reference;
  const held=group([{semantic:'relative',epoch:stoppedEpoch,nativeStopped},
   ...['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)].map(stopField=>({semantic:'stop-value',epoch:stoppedEpoch,nativeStopped,stopField}))]);
  const frame=groups=>replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  for(const groups of [[moving,motor],[held,motor],[moving,held],[moving,motor,held,foreignMotor]])
   await assert.rejects(frame(groups),/Replacement requires its bound worker clock/);
  const drawing=frame([moving,motor,held]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const receipt=await f.authority.checkHeldDraw(30,hold,route),[movingProof,stoppedProof]=receipt.members;
  const pick=captureNativeRoutePickFrame(host.inspect());
  assert.equal(movingProof.relativeTime,floorFloat32(at-epoch));
  assert.equal(movingProof.nativeGate.gateId,1000000);
  assert.equal(pick.getStartTime(ref,epoch),epoch+movingProof.relativeTime);
  assert.equal(pick.getStoppedBody(nativeStopped,stoppedEpoch).x,Math.fround(stopped.held.pose.x));
  assert.equal(stoppedProof.bodyReference.bodyId,prior[0].bodyId);
  assert.equal(stoppedProof.projection.age,floorFloat32(stopped.held.suspendedAt-stopped.task.reference.worldBoundary.effectiveTime));
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/restored its resources/);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  assert.deepEqual(f.snapshot().workers.map(worker=>worker.nativeRouteAdmission),['pending-resources','native-task']);
  await untilProduction(f,()=>f.records.filter(row=>row.kind==='task-start'&&row.committed).length===3);
  const retried=f.records.filter(row=>row.kind==='task-start'&&row.committed).at(-1).resources;
  assert.deepEqual([retried.actorId,retried.bodyId,retried.taskId],[prior[0].actorId,prior[0].bodyId,prior[0].taskId]);
  assert.equal(f.snapshot().structures.find(row=>row.id===gate.id).gateOpen,1);
  assert.equal(f.snapshot().ledger.entries[command.id],undefined);
  assert.deepEqual(f.faults,[]);assert.deepEqual(host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({preparerFirst,at,world:source.worldBoundary.ticket,movingAge:movingProof.relativeTime,body:stoppedProof.bodyReference.bodyId}));
 }finally{
  releaseReady();
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

for(const fullyOpen of [false,true])for(const preparerFirst of [false,true])test(
 `replacement keeps both live Tasks before the first Stop25 (${fullyOpen?'open':'opening'} gate, ${preparerFirst?'preparer first':'hold first'})`,{timeout:30000},async t=>{
 const {state,gate,chunkKeys}=twoTasksAtSharedGate();
 let releaseReady,withheld;
 const retained=new Promise(resolve=>releaseReady=resolve);
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,onReady(record){
  if(record.kind==='task-route-stop'){withheld=record;return retained;}
 }});
 const ports=new MessageChannel(),command={kind:'removeWall',id:'lose-before-task-stops',targetId:gate.id};
 let replacement,attached=false;
 try{
  const cut=await advanceToSharedTaskGate(f,gate.id,{fullyOpen}),at=cut.elapsed;
  const opening=cut.structures.find(row=>row.id===gate.id).gateOpen;
  const prior=f.records.filter(row=>row.kind==='task-start'&&row.committed).map(row=>row.resources);
  const old=f.host.inspect().nativeRouteFrame;
  const declined=assert.rejects(f.authority.prepareNativeStructureCommand(command),/Native structure stop/);
  declined.catch(()=>{});
  await untilProduction(f,()=>withheld,{publish:false});
  const readyAbandoned=assert.rejects(withheld.packet.presented);
  readyAbandoned.catch(()=>{});
  assert.equal(old.worldBoundary.ticket,4);
  assert.equal(withheld.resources.worldBoundary.ticket,5);
  assert.deepEqual(withheld.resources.nativeStop.routes.map(({bodyId})=>bodyId),fullyOpen?[1]:[1,2]);
  if(preparerFirst){f.retireResourceEndpoint();releaseReady();await declined;}
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  losing.catch(()=>{});
  f.gpu.device.destroy();if(!preparerFirst){f.retireResourceEndpoint();releaseReady();}
  const hold=await losing;
  await declined;await readyAbandoned;
  assert.equal(withheld.committed,false);
  assert(!f.records.some(row=>row.kind==='barrier-addition'));
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,members:[{kind:14,actorId:900011},{kind:14,actorId:900012}]});
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1}},
    {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(source.worldBoundary,old.worldBoundary);
  const {client,host}=replacement,gateId=1000000;
  const refs=source.members.map(({execution,resources},i)=>{
   const {reference,preparedReference,gateIds}=execution.binding;
   assert.deepEqual(preparedReference,nativeTaskStartReferenceFromProposal(prior[i]));
   assert.deepEqual(gateIds,[gateId]);
   assert.deepEqual(resources.presentation.gates.map(row=>row.gateId),[gateId]);
   return reference;
  });
  function group(ref,field){
   const buffer=client.device.createBuffer({size:4,usage:72}),epoch=ref.worldBoundary.effectiveTime;
   client.device.queue.writeBuffer(buffer,0,new Float32Array(1));
   client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),
    [field]:field==='nativeGate'?{gateId,worldBoundary:ref.worldBoundary}:ref});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const [first,peer]=refs.map(ref=>group(ref,'nativeStart'));
  const motor=group(refs[1],'nativeGate'),oldMotor=group(refs[0],'nativeGate');
  const frame=groups=>replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  for(const groups of [[first,motor],[peer,motor],[first,peer],[first,peer,oldMotor],[first,peer,motor,oldMotor]])
   await assert.rejects(frame(groups),/Replacement requires its bound worker clock/);
  const drawing=frame([first,peer,motor]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const receipt=await f.authority.checkHeldDraw(30,hold,route),pick=captureNativeRoutePickFrame(host.inspect());
  assert.deepEqual(receipt.members.map(row=>row.nativeGate?.gateId),[undefined,gateId]);
  for(const [i,ref] of refs.entries()){
   const epoch=ref.worldBoundary.effectiveTime,age=floorFloat32(at-epoch);
   assert.equal(receipt.members[i].relativeTime,age);
   assert.equal(pick.getStartTime(ref,epoch),epoch+age);
  }
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  assert.deepEqual(f.snapshot().workers.map(worker=>worker.nativeRouteAdmission),['native-task','native-task']);
  const after=f.advance(.05);
  assert(after.elapsed>at);
  assert.deepEqual(after.workers.map(worker=>worker.taskId),cut.workers.map(worker=>worker.taskId));
  const openingAfter=after.structures.find(row=>row.id===gate.id).gateOpen;
  if(fullyOpen)assert.equal(openingAfter,opening);else assert(openingAfter>opening);
  assert.equal(after.ledger.entries[command.id],undefined);
  assert.deepEqual(f.faults,[]);assert.deepEqual(host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({preparerFirst,at,opening,openingAfter,world:source.worldBoundary.ticket,ages:receipt.members.map(row=>row.relativeTime),gateOwner:refs[1].actorId}));
 }finally{
  releaseReady();
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

async function recoverAfterRetainedGateRemoval(world,{kind,acquired,removal,boundary,at,age}){
 const profile=nativeWorkerRouteRecoveryProfile(kind),{reference:ref}=acquired;
 const {actorId,bodyId,worldBoundary:previous}=ref,epoch=previous.effectiveTime;
 const removedId=Number(removal.entityId.slice('structure-'.length));
 const surviving=acquired.gateIds.filter(id=>id!==removedId);
 const holdPromise=world.authority.quiesceNativeIntentProduction({forLostDraw:true});
 world.gpu.device.destroy();world.retireResourceEndpoint();const hold=await holdPromise;
 await untilProduction(world,()=>world.authority.nativeIntentControlStatus().current?.drained,{publish:false});
 const retired=await world.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
 assert(retired.terminal&&retired.callbacksSettled);
 const route=await world.authority.terminalWorkerRoute();
 assert.deepEqual(route,{version:2,members:[{kind,actorId}],retainedGateRemoval:true});
 const ports=new MessageChannel(),replacement=await drawFixture({capabilities:{nativeIdleStrollVersion:1,nativeIdleCycleVersion:1,
  nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
  {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
 let attached=false;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const [{execution,resources}]=source.members;
  assert.deepEqual(source.worldBoundary,boundary);
  assert.deepEqual(source.retainedGateRemoval.previous,previous);
  assert.deepEqual(source.retainedGateRemoval.binding.reference.removal,removal);
  assert.deepEqual(resources[profile.bindingField],{...acquired,gateIds:surviving});
  assert.deepEqual(resources.presentation.gates.map(gate=>gate.gateId),surviving);
  assert.equal(execution.bodyId,bodyId);assert.equal(execution.executedThrough,at);
  const wrongOwner=structuredClone(source.retainedGateRemoval),ownerField=kind===22?'retainedStrolls':'retainedDeliveries';
  for(const entry of [wrongOwner.binding.reference,wrongOwner.binding.preparedReference])entry.removal[ownerField][0].bodyId++;
  const group={version:2,members:[{kind,proof:execution.binding}],retainedGateRemoval:wrongOwner};
  assert.throws(()=>copyNativeRecoveryGroup(group,boundary),/differs from its retained routes/);
  group.retainedGateRemoval=source.retainedGateRemoval;
  assert.throws(()=>copyNativeRecoveryGroup(group,previous),/differs from the committed world/);
  const {client,buffer,host}=replacement,resourceEnd=nativeClockResourceEnd(epoch,ref.endTime);
  client.registerClockBinding(buffer,{byteOffset:0,epoch,semantic:'relative',resourceEnd,[profile.clockField]:ref});
  const heldClock={...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]};
  const first=(groups,worldBoundary=boundary)=>replacement.frame(0,{nativeWorldBoundary:worldBoundary,clock:heldClock},groups);
  await assert.rejects(first([replacement.group]),/Replacement requires its bound worker clock/);
  const gateGroup=gateId=>{
   const gateBuffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(gateBuffer,0,new Float32Array(4));
   client.registerClockBinding(gateBuffer,{byteOffset:0,epoch,semantic:'relative',resourceEnd,nativeGate:{gateId,worldBoundary:previous}});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer:gateBuffer}}]});
  };
  const gates=new Map(surviving.map(id=>[id,gateGroup(id)]));
  const groups=[replacement.group,...gates.values()];
  const stale=[...groups,gateGroup(removedId)];
  await assert.rejects(first(stale),/Replacement requires its bound worker clock/);
  await assert.rejects(first(groups,previous));
  const packet=first(groups);await flush();await host.idle();
  await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await packet;
  const proof=await world.authority.checkHeldDraw(30,hold,route),[witness]=proof.members;
  assert.deepEqual(proof.worldBoundary,boundary);
  assert.equal(proof.removedGateId,removedId);
  assert.equal(witness.relativeTime,age);
  assert.equal(witness.nativeGate.gateId,surviving[0]);
  const pick=captureNativeRoutePickFrame(host.inspect());
  if(kind===22)assert.equal(pick.getStrollElapsed(ref),age);
  else assert.equal(pick.getConsequenceTime(ref,epoch),epoch+age);
  assert.equal(pick.getGateTime(witness.nativeGate,epoch),witness.gateElapsed);
  await assert.rejects(first(stale),{code:'remote-frame-native-route-obsolete'});
  assert.equal((await world.authority.checkHeldDraw(30,hold,route)).frameSequence,proof.frameSequence);
  await world.attachRecoveredResources(replacement,{carryGateGroups:kind===16?acquired.gateIds.map(id=>gates.get(id)):undefined});
  attached=true;
  assert(world.authority.resumeNativeIntentProduction(hold));
  return {host,ports};
 }finally{
  if(!attached){replacement.client.dispose();await replacement.host.dispose();ports.port1.close();ports.port2.close();}
 }
}

async function recoverBeforeRetainedGateRemoval(world,hold,{kind,acquired,at}){
 const {reference,gateIds}=acquired,profile=nativeWorkerRouteRecoveryProfile(kind);
 const terminal=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
 assert(terminal.terminal&&terminal.callbacksSettled);
 const route=await world.authority.terminalWorkerRoute();
 assert.deepEqual(route,{kind,actorId:reference.actorId});
 const ports=new MessageChannel(),replacement=await drawFixture({capabilities:{nativeIdleStrollVersion:1,nativeIdleCycleVersion:1,
  nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1,nativeBarrierAdditionVersion:1}},
  {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
 let attached=false;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {execution,resources}=source;
  assert.deepEqual(resources[profile.bindingField],acquired);
  assert.deepEqual(resources.presentation.gates.map(row=>row.gateId),gateIds);
  assert.equal(execution.executedThrough,at);
  const {host,client,buffer,group}=replacement,boundary=reference.worldBoundary,epoch=boundary.effectiveTime;
  const resourceEnd=nativeClockResourceEnd(epoch,reference.endTime);
  client.registerClockBinding(buffer,{byteOffset:0,epoch,semantic:'relative',resourceEnd,[profile.clockField]:reference});
  const motors=gateIds.map(gateId=>{
   const gateBuffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(gateBuffer,0,new Float32Array(4));
   client.registerClockBinding(gateBuffer,{byteOffset:0,epoch,semantic:'relative',resourceEnd,nativeGate:{gateId,worldBoundary:boundary}});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer:gateBuffer}}]});
  });
  const frame=groups=>replacement.frame(0,{nativeWorldBoundary:boundary,
   clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  await assert.rejects(frame([group,motors[0]]),/Replacement requires its bound worker clock/);
  const rendering=frame([group,...motors]);await flush();await host.idle();
  await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await rendering;
  const proof=await world.authority.checkHeldDraw(30,hold,route),age=floorFloat32(at-epoch);
  assert.equal(proof.relativeTime,age);
  assert.deepEqual(proof.nativeGates.map(sample=>sample.nativeGate.gateId),gateIds);
  const pick=captureNativeRoutePickFrame(host.inspect());
  if(kind===22)assert.equal(pick.getStrollElapsed(reference),age);
  else assert.equal(pick.getConsequenceTime(reference,epoch),epoch+age);
  await world.attachRecoveredResources(replacement,kind===22?{strollGateGroups:motors}:{carryGateGroups:motors});attached=true;
  assert(world.authority.resumeNativeIntentProduction(hold));
  return {host,ports};
 }finally{
  if(!attached){replacement.client.dispose();await replacement.host.dispose();ports.port1.close();ports.port2.close();}
 }
}

const pendingRemovalLoss=['Draw loss before READY','Draw loss after READY','Draw loss with an admitted FIFO command'];

async function loseDrawBeforeGateRemoval(world,command,preparing,ordering){
 const holdReady=ordering==='Draw loss before READY',fifo=ordering==='Draw loss with an admitted FIFO command';
 let orderedRemoval,releaseFence;
 if(fifo){
  const queue=world.gpu.device.queue,originalFence=queue.onSubmittedWorkDone;
  const waiting=new Promise(resolve=>{releaseFence=resolve;});
  let fencePending=false;
  queue.onSubmittedWorkDone=async()=>{
   queue.onSubmittedWorkDone=originalFence;
   fencePending=true;
   await waiting;
  };
  orderedRemoval=world.structureCommand(command);
  orderedRemoval.catch(()=>{});
  try{await untilProduction(world,()=>fencePending,{publish:false});}
  catch(error){releaseFence();throw error;}
 }
 const retire=()=>{world.gpu.device.destroy();world.retireResourceEndpoint();};
 if(holdReady||fifo)retire();
 if(holdReady){
  await assert.rejects(preparing);
  assert.equal(world.authority.nativeIntentProductionStatus().phase,'suspended');
 }
 const holding=world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
 if(!holdReady&&!fifo)retire();
 if(fifo)releaseFence();
 const hold=await holding;
 assert.equal(world.authority.nativeIntentProductionStatus().phase,'suspended');
 if(fifo){
  const rejected=await orderedRemoval;
  assert.equal(rejected.value,false);
  assert.match(rejected.rejection,/se canceló al recuperar la vista/);
  assert.deepEqual(rejected.events,[]);
  assert.equal(world.authority.nativeIntentProductionStatus().publicationSequence,rejected.sequence);
 }
 return hold;
}

for(const ordering of ['retimed READY','cancel then retry','missing clock','Draw loss after GO','Draw loss after GO before first submit',...pendingRemovalLoss])test(`retained Idle22 gate removal ${ordering}`,{timeout:45000},async t=>{
 const {state,crop,chunkKeys}=gatedHarvest({gatesOnReturnOnly:true});
 const removedId=1000001,otherId=1000000,gateId=`structure-${removedId}`;
 let removalRecord,strollProof,holdReady=ordering==='Draw loss before READY';
 const world=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,drawStrollGate:true,
  onPrepare(record){if(record.kind==='barrier-addition'){removalRecord=record;record.omitStrollClock=ordering==='missing clock';}},
  onReady(record,{signal}){
   if(record.kind==='barrier-addition'&&holdReady)return new Promise((_,reject)=>{
    const abort=()=>reject(new DOMException('Unsent removal READY cancelled','AbortError'));
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   });
  },
  onCommit(record,data){
   strollProof??=data.nativeIdleStrollBinding;
   if(record.kind==='barrier-addition')record.committedBoundary=data.worldBoundary;
  }
 });
 let finalHost=world.host,replacementPorts;
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert.equal(world.command({kind:'harvest',id:'carry-remove-gate-harvest',targetId:crop.id}).value,true);
  let cut,carry;
  for(let i=0;i<400&&!cut;i++){
   const snapshot=world.advance(.05);
   await world.present();
   const opening=snapshot.structures.find(item=>item.id===gateId).gateOpen;
   const frame=world.host.inspect().nativeRouteFrame;
   const binding=frame?.bindings.find(row=>row.nativeConsequence&&row.relativeTime>0);
   if(snapshot.workers[0].nativeRouteAdmission==='native-delivery'&&opening>0&&opening<1&&binding){
    cut=snapshot;
    carry=binding.nativeConsequence;
   }
  }
  assert(cut,'Must start from an acquired Carry with its gate opening');
  const crateId='crate-'+carry.crateId;
  assert.equal(cut.workers[0].crateId,crateId);
  const settled=promise=>{
   let done=false;
   promise.then(()=>{done=true;},()=>{done=true;});
   return untilProduction(world,()=>done,{publish:false}).then(()=>promise);
  };
  const command={kind:'removeWall',id:'stroll-remove-reserved-gate',targetId:gateId};

  let delivered;
  for(let i=0;i<400&&!delivered;i++){
   const snapshot=world.advance(.05);
   await world.present();
   if(snapshot.crates.find(crate=>crate.id===crateId)?.delivered)delivered=snapshot;
  }
  assert(delivered,'The original Carry must finish before the Idle22 control');
  assert.equal(delivered.events.filter(event=>event.type==='CrateDelivered'&&event.targetId===crateId).length,1);
  assert.equal(world.records.filter(r=>r.kind==='task-consequence'&&r.committed).length,1);
  assert.deepEqual(Object.keys(delivered.ledger.entries).filter(key=>!Object.hasOwn(cut.ledger.entries,key)),[`deliver:${crateId}`]);
  await untilProduction(world,()=>world.records.some(r=>r.kind==='idle-stroll'&&r.committed));
  await world.present();
  let stroll=world.snapshot();
  assert.equal(stroll.workers[0].nativeRouteAdmission,'native-idle-stroll');
  assert.deepEqual([...strollProof.gateIds].sort(),[otherId,removedId]);
  const frame=()=>finalHost.inspect().nativeRouteFrame;
  const clock=()=>frame().bindings.find(row=>row.nativeStroll);
  let before=clock();assert(before);
  const retainedBefore=()=>{
   const held=world.snapshot();
   for(const name of ['structures','workers','crates','ledger'])assert.deepEqual(held[name],stroll[name]);
  };
  if(ordering==='missing clock'){
   await assert.rejects(settled(world.authority.prepareNativeStructureCommand(command)),/Native gate removal lacks its exact Idle22 clock/);
   retainedBefore();assert.equal(removalRecord.committed,false);
   return;
  }
  if(pendingRemovalLoss.includes(ordering)){
   const preparing=world.authority.prepareNativeStructureCommand(command);
   preparing.catch(()=>{});
   if(holdReady)await untilProduction(world,()=>removalRecord?.packet,{publish:false});
   else await settled(preparing);
   const first=removalRecord;
   const presented=assert.rejects(first.packet.presented);
   stroll=world.advance(.05);await world.present();
   const latest=clock();assert(latest.relativeTime>before.relativeTime);
   const hold=await loseDrawBeforeGateRemoval(world,command,preparing,ordering);
   await presented;
   assert.equal(first.committed,false);
   retainedBefore();
   assert(!world.snapshot().events.some(event=>event.type==='WallRemoved'&&event.targetId===gateId));
   if(!holdReady){
    assert.throws(()=>world.authority.finishNativeStructureCommand({...command,id:'wrong-removal'}),/identity mismatch/);
    await world.authority.finishNativeStructureCommand(command);
    assert.equal(world.authority.nativeIntentProductionStatus().phase,'suspended');
   }
   ({host:finalHost,ports:replacementPorts}=await recoverBeforeRetainedGateRemoval(world,hold,{kind:22,acquired:strollProof,at:stroll.elapsed}));
   holdReady=false;
   before=clock();assert.equal(before.relativeTime,latest.relativeTime);
   await settled(world.authority.prepareNativeStructureCommand(command));
   assert.notEqual(removalRecord,first);
   assert(removalRecord.resources.worldBoundary.ticket>first.resources.worldBoundary.ticket);
  }else await settled(world.authority.prepareNativeStructureCommand(command));
  retainedBefore();
  if(ordering==='cancel then retry'){
   const aborted=removalRecord;
   await settled(world.authority.finishNativeStructureCommand(command));
   assert.equal(aborted.aborted,true);
   retainedBefore();
   await settled(world.authority.prepareNativeStructureCommand(command));
   assert.notEqual(removalRecord,aborted);
  }else if(!pendingRemovalLoss.includes(ordering)){
   stroll=world.advance(.05);await world.present();assert(clock().relativeTime>before.relativeTime);
  }
  const retainedClock=clock(),beforeFirstSubmit=ordering==='Draw loss after GO before first submit';
  const oldFrame=frame();
  const removed=beforeFirstSubmit?await world.structureCommand(command):await settled(world.structureCommand(command));
  assert.equal(removed.value,true,removed.rejection);
  if(beforeFirstSubmit){
   await world.authority.finishNativeStructureCommand(command);
   await flush();await new Promise(resolve=>setImmediate(resolve));await world.host.idle();
   assert.equal(frame().sequence,oldFrame.sequence);
   assert.deepEqual(frame().worldBoundary,oldFrame.worldBoundary);
   const {committedBoundary,resources,packet}=removalRecord;
   assert(committedBoundary.ticket>oldFrame.worldBoundary.ticket);
   assert.equal(committedBoundary.effectiveTime,removed.elapsed);
   const abandoned=assert.rejects(packet.presented);
   ({host:finalHost,ports:replacementPorts}=await recoverAfterRetainedGateRemoval(world,{kind:22,acquired:strollProof,
    removal:resources.nativeBarrierAddition.removal,boundary:committedBoundary,at:removed.elapsed,age:retainedClock.relativeTime}));
   await abandoned;
  }else{
   await settled(world.authority.finishNativeStructureCommand(command));
   await world.present();
  }
  const after=world.snapshot();
  assert.deepEqual(after.workers,stroll.workers);
  assert.deepEqual(after.crates,stroll.crates);
  assert.equal(after.structures.some(row=>row.id===gateId),false);
  assert.equal(after.structures.some(row=>row.id==='structure-1000000'),true);
  assert.equal(after.events.filter(event=>event.type==='WallRemoved'&&event.targetId===gateId).length,1);
  assert.deepEqual(after.ledger.entries[command.id],{n:'10',d:'1'});
  const result=world.records.find(r=>r.kind==='barrier-addition'&&r.committed);
  const removal=result.resources.nativeBarrierAddition.removal;
  assert.equal(removal.entityId,gateId);
  assert.equal(new Set(removal.nativeIds).size,3);
  const {actorId,bodyId,expectedRouteHandle}=strollProof.reference;
  assert.deepEqual(removal.retainedStrolls,[{actorId,bodyId,assignmentSequence:strollProof.assignmentSequence,slot:expectedRouteHandle.slot,generation:expectedRouteHandle.generation}]);
  assert.equal(removal.retainedDeliveries,undefined);
  const adopted=clock();
  assert.deepEqual(adopted.nativeStroll,beforeFirstSubmit?strollProof.reference:before.nativeStroll);
  assert.equal(adopted.executionEpoch,before.executionEpoch);
  assert.equal(adopted.relativeTime,retainedClock.relativeTime);
  assert.deepEqual(frame().bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),[otherId]);
  assert.equal(world.records.some(row=>row.kind==='idle-stroll-stop'),false);
  if(ordering==='retimed READY'){
   world.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
   const snapshot=world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   assert(saved.saved);
   assert.equal(saved.state.structures.some(row=>row.id===gateId),false);
   const restored=await nativeProductionAuthority(saved.state,{...savedNativeAuthorityOptions(serialize(saved.state)),drawStrollGate:true});
   try{
    await untilProduction(restored,()=>restored.records.some(row=>row.kind==='idle-stroll'&&row.committed));
    const reacquired=restored.records.find(row=>row.kind==='idle-stroll'&&row.committed);
    const pose=reacquired.resources.nativeIdleStroll.sourceRequest.pose;
    for(const field of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(pose[field],after.workers[0][field]);
    assert.deepEqual(reacquired.resources.gates.map(row=>row.gateId),[otherId]);
    await restored.present();await reacquired.packet.presented;
    const first=restored.host.inspect().nativeRouteFrame;
    assert.equal(first.bindings.find(row=>row.nativeStroll).relativeTime,0);
    assert.deepEqual(first.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),[otherId]);
    assert.deepEqual(restored.faults,[]);
   }finally{await restored.close();}
  }
  if(ordering==='Draw loss after GO'){
   ({host:finalHost,ports:replacementPorts}=await recoverAfterRetainedGateRemoval(world,{kind:22,acquired:strollProof,
    removal,boundary:frame().worldBoundary,at:after.elapsed,age:adopted.relativeTime}));
  }
  let arrived;
  for(let i=0;i<400&&!arrived;i++){
   const snapshot=world.advance(.05);await world.present();
   if(snapshot.workers[0].nativeRouteAdmission==='native-idle')arrived=snapshot;
  }
  assert(arrived,'The original Idle22 must finish after the removal');
  assert(arrived.workers[0].walkPhase>after.workers[0].walkPhase);
  const successor=world.records.find(row=>row.kind==='idle-cycle'&&row.resources.nativeIdleCycle.sourceBody.sourceSequence===strollProof.assignmentSequence);
  assert(successor?.committed);await world.present();await successor.packet.presented;
  assert.equal(finalHost.inspect().nativeRouteFrame.bindings.find(row=>row.nativeIdleCycle).nativeIdleCycle.bodyId,bodyId);
  assert.deepEqual(arrived.ledger.entries,after.ledger.entries);
  assert.deepEqual(world.faults,[]);
  t.diagnostic(JSON.stringify({opening:stroll.structures.find(row=>row.id===gateId).gateOpen,
   acquiredAt:adopted.executionEpoch,age:adopted.relativeTime,removalAt:after.elapsed,arrivalAt:arrived.elapsed,removal}));
 }finally{await world.close();replacementPorts?.port1.close();replacementPorts?.port2.close();}
});

test('a Desert raid stops gated Carry16 at spawn before completing the same advance',{timeout:120000},async t=>{
 const {state,crop,chunkKeys}=gatedHarvest({gatesOnReturnOnly:true});
 state.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
 const original=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 let save;
 try{
  await untilProduction(original,()=>original.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert.equal(original.command({kind:'harvest',id:'carry-flight-harvest',targetId:crop.id}).value,true);
  for(let i=0;i<400&&!save;i++){
   const current=original.advance(.05);
   await original.present();
   if(current.workers[0].nativeRouteAdmission!=='native-delivery'||
      !current.structures.some(row=>row.gate&&row.gateOpen>0&&row.gateOpen<1)||
      !original.host.inspect().nativeRouteFrame?.bindings.some(row=>row.nativeConsequence&&row.relativeTime>0))continue;
   original.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
   const disk=prepareWorkerCheckpoint(original.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),
    {slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   assert.equal(disk.saved,true,disk.reason);
   save=serialize(disk.state);
  }
  assert(save,'expected Carry with a moving gate');
  assert.deepEqual(original.faults,[]);
 }finally{await original.close();}
 for(const {delay,mode,southEntry,loss,afterGo,cropTarget,closeCrop,refugeLoss,refugeEndpointLoss} of [
  {delay:.2,mode:'moving gate, then center raid and retreat',southEntry:true},
  {delay:.65,mode:'open gate, then alternate approach to the same center'},
  {delay:.2,mode:'cancelled READY'},
  {delay:.2,mode:'terminal loss with the hold first',loss:'hold first',southEntry:true},
  {delay:.2,mode:'terminal loss with the preparer first',loss:'preparer first',southEntry:true},
  {delay:.2,mode:'terminal loss after GO with two stopped gates',loss:'hold first',afterGo:true,southEntry:true},
  {delay:.65,mode:'terminal loss after GO with one settled gate',loss:'preparer first',afterGo:true},
  {delay:.2,mode:'south crop waits for Home19',southEntry:true,cropTarget:true},
  {delay:.65,mode:'north crop moves alongside Home18',cropTarget:true},
  {delay:.65,mode:'north crop recovers from Draw loss after Home19 while walking',cropTarget:true,refugeLoss:26},
  {delay:.65,mode:'north crop recovers from Draw loss at the endpoint with Strike27 READY held',cropTarget:true,refugeLoss:26,refugeEndpointLoss:true},
  {delay:.65,mode:'north crop recovers from Draw loss after Home19 during its strike',cropTarget:true,refugeLoss:27},
  {delay:.65,mode:'a completed crop strike waits for the worker still moving Home',cropTarget:true,closeCrop:true},
  {delay:.2,mode:'south crop survives loss before Stop25 GO',southEntry:true,cropTarget:true,loss:'hold first'},
  {delay:.65,mode:'north crop survives loss after Stop25 GO',cropTarget:true,loss:'preparer first',afterGo:true}
 ]){
  await t.test(mode,async()=>{
   const initial=deserialize(save);
   const anchor=initial.plants.find(plant=>plant.id==='plant-900098');
   assert(anchor.alive);
   if(!cropTarget)anchor.alive=false;
   if(closeCrop)Object.assign(anchor,{x:-7,z:20});
   initial.dayPlan={at:initial.time+delay,done:false,group:['warthog']};
   let stop,accept,refuse,replacement,attached=false,ports,recoveredCrop,refugeBinding,heldStrike,civilFarmBinding,civilTask,civilAction;
   let civilCarry,civilSettlement,pickupReady,allowPickup;
   const world=await nativeProductionAuthority(initial,{
    ...savedNativeAuthorityOptions(save),nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true,
    async onPrepare(record){
     const boundary=record.resources.worldBoundary;
     if(!attached||!boundary)return;
     // This Host fixture has no Surface to wait for the covering publication.
     for(let i=0;i<150;i++){
      if(replacement.host.inspect().nativeCausalClock?.committedThrough>=boundary.effectiveTime)return;
      await new Promise(resolve=>setImmediate(resolve));
     }
     assert.fail('Causal clock did not cover replacement '+record.kind+' at '+boundary.effectiveTime);
    },
    onReady(record,{signal}){
     if(civilAction&&!pickupReady&&record.kind==='task-consequence'&&record.resources.sourceAction?.reference.request.actionKind==='crate'){
      pickupReady=record;
      return new Promise((resolve,reject)=>{
       allowPickup=resolve;signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      });
     }
     if(refugeEndpointLoss&&!heldStrike&&record.kind==='animal-crop-strike'&&record.resources.reference.targetId===900098){
      heldStrike=record;
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
     }
     if(stop||record.kind!=='task-route-stop'||!record.resources.nativeStop.carryFlight)return;
     stop=record;
     return new Promise((resolve,reject)=>{accept=resolve;refuse=reject;});
    },
    onCommit(_record,receipt){
     refugeBinding=receipt.nativeHomeArrivalBinding??refugeBinding;
     const farm=receipt.nativeFarmArrivalBinding;
     if(farm?.reference.sourceRequest.version===2)civilFarmBinding=farm;
     if(civilFarmBinding){
      civilTask=receipt.nativeTaskStartBinding??civilTask;
      civilAction=receipt.nativeTaskActionBinding??civilAction;
      civilCarry=receipt.nativeTaskConsequenceBinding??civilCarry;
      civilSettlement=receipt.nativeTaskSettlementBinding??civilSettlement;
     }
    }
   });
   try{
    await untilProduction(world,()=>world.records.some(row=>row.kind==='task-consequence'&&row.committed));
    if(southEntry)world.command({kind:'setNavigationView',view:{bounds:[-36,-36,36,32],eye:{x:-14,z:-34},target:{x:-14,z:-5}}});
    for(let i=0;i<Math.floor((delay-.055)/.025);i++)await world.command({kind:'advance',seconds:.025,nightFastForward:false});
    const start=world.snapshot().elapsed;
    let completed=false;
    const advance=Promise.resolve(world.command({kind:'advance',seconds:.05,steps:3,nightFastForward:false,captureClockSegments:true}));
    advance.finally(()=>{completed=true;}).catch(()=>{});
    await untilProduction(world,()=>!!stop||completed,{publish:false});
    if(completed)await advance;
    assert(stop&&!stop.committed);
    assert.deepEqual(stop.resources.nativeStop.gates.map(gate=>gate.gateId),delay===.2?[1000001,1000000]:[1000000]);
    assert.throws(()=>world.authority.execute({kind:'snapshot'}),/Native Carry raid owns this advance/);
    if(mode==='cancelled READY'){
     refuse(Error('cancelled Carry READY'));
     await assert.rejects(advance,/cancelled Carry READY/);
     assert(!stop.committed);
     await assert.rejects(stop.packet.presented);
     assert(!world.records.some(row=>row.kind==='home-route'));
     assert.throws(()=>world.authority.execute({kind:'snapshot'}),/cancelled Carry READY/);
     return;
    }
    let reply,activeHost=world.host;
    if(loss){
     const originalStop=stop;
     if(afterGo){
      world.host.setVisibility(true);accept();
      await untilProduction(world,()=>originalStop.committed,{publish:false});
      const before=world.host.inspect();
      assert.equal(before.pendingSequence,originalStop.packet.sequence);
      assert.equal(before.nativeRouteFrame.worldBoundary.ticket,originalStop.resources.worldBoundary.ticket-1);
      assert.equal(completed,false);
      assert(!world.records.some(row=>row.kind==='home-route'));
     }
     function loseDraw(){world.gpu.device.destroy();world.retireResourceEndpoint();if(!afterGo)accept();}
     if(loss==='preparer first'){
      loseDraw();
      await untilProduction(world,()=>world.authority.nativeIntentControlStatus().current?.drained,{publish:false});
      assert(!completed);
     }
     const held=world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
     held.catch(()=>{});
     if(loss==='hold first'){
      await flush();
      assert(!completed);
      loseDraw();
     }
     const hold=await held,partial=await advance,cut=partial.carryRaidRecoveryCut,state=JSON.parse(partial.snapshot);
     assert.equal(cut.holdId,30);
     assert.equal(cut.at,partial.elapsed);
     assert.equal(cut.at,originalStop.resources.nativeStop.worldBoundary.effectiveTime);
     assert(cut.remainingSeconds>0&&cut.remainingSeconds<.05);
     const cargo=partial.events.filter(event=>['CrateDropped','RaidSpawned','CrateDelivered'].includes(event.type));
     assert.deepEqual(cargo.map(event=>event.type),afterGo?['CrateDropped','RaidSpawned']:[]);
     assert.equal(state.dayPlan.done,!!afterGo);
     if(afterGo){
      assert.equal(state.raid.animals[0].status,'entering');
      assert.equal(state.workers[0].nativeRouteAdmission,'pending-raid-flight-resources');
      assert.equal(state.crates.find(crate=>crate.id===cargo[0].targetId).carrierId,null);
     }else{
      assert.equal(state.raid,null);
      assert.equal(state.workers[0].nativeRouteAdmission,'native-delivery');
      assert.equal(state.crates.find(crate=>crate.id===state.workers[0].crateId).carrierId,state.workers[0].id);
     }
     assert.deepEqual(state.ledger,initial.ledger);
     assert.equal(originalStop.committed,!!afterGo);
     await assert.rejects(originalStop.packet.presented);
     assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
     const route=await world.authority.terminalWorkerRoute();
     assert.deepEqual(route,{kind:afterGo?25:16,actorId:Number(state.workers[0].id.slice(7))});
     ports=new MessageChannel();
     replacement=await drawFixture({capabilities:{nativeTaskConsequenceVersion:1,nativeTaskRouteStopVersion:1,
      nativeTaskRouteStopClockVersion:1,nativeTaskRouteStopGateVersion:1,nativeHomeRouteVersion:1,
      nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1}},
      {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
     const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
     const {execution,resources}=source,ref=execution.binding.reference,epoch=afterGo?ref.epoch:ref.worldBoundary.effectiveTime;
     assert.equal(execution.executedThrough,cut.at);
     assert.equal(execution.bodyId,originalStop.resources.nativeStop.routes[0].bodyId);
     assert.equal(afterGo?execution.binding.carry.reference.crateId:ref.crateId,originalStop.resources.nativeStop.carryFlight.crateId);
     const {client,host}=replacement;
     function group(clocks){
      const buffer=client.device.createBuffer({size:48,usage:72});
      client.device.queue.writeBuffer(buffer,0,new Float32Array(12));
      for(const binding of clocks)client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,...binding});
      return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
     }
     let rig,motors;
     if(afterGo){
      const {proof,settledGates}=execution.binding;
      assert(stoppedCarryPublicationMatches(state,execution.binding));
      const profile=nativeWorkerRouteRecoveryProfile(25);
      assert.throws(()=>profile.copyResources({...resources,carryTemplate:{...resources.carryTemplate,crateId:ref.actorId}}));
      assert.throws(()=>profile.copyAttestation({...execution.binding,request:{...execution.binding.request,raidSpawnSequence:1}}));
      const altered=structuredClone(state);altered.crates.find(crate=>crate.id===cargo[0].targetId).x++;
      assert(!stoppedCarryPublicationMatches(altered,execution.binding));
      const nativeStopped=ref.selector;
      rig=group([{nativeStopped,resourceEnd:Number.MAX_SAFE_INTEGER},
       ...['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)].map((stopField,i)=>
        ({nativeStopped,semantic:'stop-value',stopField,byteOffset:(i+1)*4}))]);
      motors=proof.reference.gates.map(gate=>group([{semantic:'stop-value',stopField:'opening',epoch:proof.preparedReference.worldBoundary.effectiveTime,
       nativeStopped:{kind:nativeTaskRouteStopCodec.stoppedGateKind,version:1,stop:proof.preparedReference,...gate}}]));
      assert.equal(motors.length+(settledGates?.length??0),2);
     }else{
      const resourceEnd=nativeClockResourceEnd(epoch,ref.endTime);
      rig=group([{nativeConsequence:ref,resourceEnd}]);motors=resources.presentation.gates.map(({gateId})=>
       group([{nativeGate:{gateId,worldBoundary:ref.worldBoundary},resourceEnd}]));
      assert.equal(motors.length,2);
     }
     const frame=replacement.frame(0,{nativeWorldBoundary:ref.worldBoundary,
      clock:{...world.clock,elapsed:cut.at,safeUntil:cut.at,paused:true,segments:[]}},[rig,...motors]);
     let drawn=false;
     frame.finally(()=>{drawn=true;}).catch(()=>{});
     await flush();await host.idle();
     await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
     for(let i=0;i<150&&!drawn;i++){
      await new Promise(resolve=>setImmediate(resolve));
      await host.idle();host.present();
     }
     assert(drawn,'Expected a terminal Carry submit: '+JSON.stringify(host.inspect().presentationOpportunities.slice(-3)));
     await frame;
     const submitted=await world.authority.checkHeldDraw(30,hold,route);
     assert.equal(submitted.relativeTime,floorFloat32(cut.at-epoch));
     if(afterGo){
      const {carryTemplate:presentation}=resources,{rows}=presentation,segments=[];
      for(let i=0;i+16<rows.length;i+=16)segments.push({t0:rows[i],t1:rows[i+16],x0:rows[i+1],x1:rows[i+17],
        z0:rows[i+2],z1:rows[i+18],y0:3,y1:3});
      const support={kind:'native-task-consequence-terrain-support',presentation,valid:()=>true,
        actor:{actorId:String(ref.actorId),startHeight:3,endHeight:3,segments}};
      const projection=captureNativeRoutePickFrame(host.inspect()).getStoppedBody(ref.selector,epoch);
      const motion=createRecoveredStoppedWorkerGpuMotion({actorId:state.workers[0].id,resources,support,height:3,getProjection:()=>projection});
      try{
       const pose=motion.sample(projection.at);
       for(const field of ['x','z','yaw','carryPhase'])assert.equal(pose[field],Math.fround(execution.binding.held.pose[field]));
       assert.equal(pose.currentSpeed,0);
      }finally{motion.dispose();}
     }
     await world.attachRecoveredResources(replacement,afterGo?{}:{carryGateGroups:motors});attached=true;
     assert(world.authority.resumeNativeIntentProduction(hold));
     activeHost=host;
     const commands=[cut.remainingSeconds,...Array(3-partial.stepsExecuted-1).fill(.05)],results=[partial];
     for(const seconds of commands){
      let done=false;
      const result=Promise.resolve(world.command({kind:'advance',seconds,steps:1,nightFastForward:false,captureClockSegments:true}));
      result.finally(()=>{done=true;}).catch(()=>{});
      await untilProduction(world,()=>done,{publish:false});results.push(await result);
     }
     stop=world.records.findLast(record=>record.kind==='task-route-stop'&&record.committed);
     assert(stop&&(afterGo?stop===originalStop:stop!==originalStop));
     assert.deepEqual(stop.resources.nativeStop.carryFlight,originalStop.resources.nativeStop.carryFlight);
     assert.equal(stop.resources.nativeStop.worldBoundary.effectiveTime,cut.at);
     reply={...results.at(-1),events:results.flatMap(result=>result.events),stepsExecuted:partial.stepsExecuted+commands.length,
      clockSegments:{...results.at(-1).clockSegments,segments:results.flatMap(result=>result.clockSegments.segments)}};
    }else{
     accept();
     await untilProduction(world,()=>completed,{publish:false});
     reply=await advance;
    }
    const snapshot=JSON.parse(reply.snapshot),cargoEvents=reply.events.filter(event=>['CrateDropped','RaidSpawned','CrateDelivered'].includes(event.type));
    assert.deepEqual(cargoEvents.map(event=>event.type),['CrateDropped','RaidSpawned']);
    const [drop,spawn]=cargoEvents;
    assert.equal(drop.simulationTime,spawn.simulationTime);
    assert.equal(spawn.simulationTime,stop.resources.worldBoundary.effectiveTime);
    assert.equal(reply.stepsExecuted,3);
    assert.equal(reply.clockSegments.end,reply.elapsed);
    assert(Math.abs(reply.clockSegments.segments.reduce((sum,segment)=>sum+segment.realDuration,0)-.15)<1e-9);
    assert(Math.abs(reply.elapsed-start-.15)<1e-9);
    assert.deepEqual(snapshot.ledger,initial.ledger);
    const firstTarget=cropTarget?anchor.id:'structure-2';
    assert.equal(snapshot.raid.animals[0].targetId,firstTarget);
    if(!closeCrop)assert.equal(snapshot.raid.animals[0].approach.id,`approach-${firstTarget}-direct-${southEntry?(cropTarget?4:0):1}`);
    assert.equal(snapshot.crates.find(crate=>crate.id===drop.targetId).delivered,false);
    await world.present();
    if(!afterGo)await stop.packet.presented;
    assert(activeHost.inspect().nativeRouteFrame.bindings.some(row=>row.nativeStopped?.kind==='native-task-route-stopped-body'));
    const events=[...reply.events];
    const cropSaves=new Map();
    async function recoverCrop(current){
     const [animal]=current.raid.animals,at=current.elapsed,actorId=Number(animal.id.slice(7));
     const record=world.records.findLast(row=>row.cropBinding?.reference.actorId===actorId);
     const proof=record?.cropBinding;
     if(!refugeBinding||proof?.reference.kind!==refugeLoss||at<=proof.reference.worldBoundary.effectiveTime||
        (refugeEndpointLoss?at<proof.reference.endTime:at>=proof.reference.endTime))return;
     await record.packet.presented;
     if(refugeEndpointLoss){
      await untilProduction(world,()=>!!heldStrike);
      assert(!heldStrike.committed);
      assert.equal(animal.attackId,null);
      assert.equal(current.raid.reservations[animal.reservation],animal.id);
      assert(current.plants.find(plant=>plant.id===anchor.id).alive);
      const disk=prepareWorkerCheckpoint(world.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),
       {slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
      assert.equal(disk.saved,true,disk.reason);
      assert.deepEqual(disk.state.raid.animals[0].path,[{x:animal.x,z:animal.z}]);
      cropSaves.set('refuge endpoint',serialize(disk.state));
     }
     world.gpu.device.destroy();
     world.retireResourceEndpoint();
     const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
     const retired=await world.authority.flushNativeResourcePreparation({allowRetired:true});
     assert(retired.terminal&&retired.callbacksSettled);
     if(refugeEndpointLoss){
      assert.equal(world.authority.nativeIntentProductionStatus().last.status,'cancelled');
      await assert.rejects(heldStrike.packet.presented);
     }
     const route=await world.authority.terminalWorkerRoute();
     assert.deepEqual(route,{version:2,refuge:true,members:[{kind:refugeLoss,actorId}]});
     ports=new MessageChannel();
     replacement=await drawFixture({capabilities:{nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1}},
      {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
     const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
     const [{execution}]=source.members,{reference:ref}=execution.binding,epoch=ref.worldBoundary.effectiveTime;
     assert.equal(execution.executedThrough,at);
     assert.equal(execution.arrived,!!refugeEndpointLoss);
     assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
     assert.deepEqual(ref,proof.reference);
     assert.deepEqual(execution.binding.preparedReference,record.resources.reference);
     assert.equal(execution.binding.assignmentSequence,proof.assignmentSequence);
     if(refugeLoss===27)assert.equal(`attack-${execution.binding.attackId}`,animal.attackId);
     assert.deepEqual(source.refuge,refugeBinding);
     assert.notEqual(ref.bodyId,source.refuge.reference.bodyId);
     const {client,host,buffer,group}=replacement;
     client.registerClockBinding(buffer,{byteOffset:0,epoch,semantic:'relative',nativeAnimalCrop:ref,
      resourceEnd:ref.kind===26?nativeClockResourceEnd(epoch,ref.endTime):ref.endTime});
     await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
     const frame=replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
      clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}});
     await flush();await host.idle();host.present();await frame;
     const {members}=await world.authority.checkHeldDraw(30,hold,route);
     const age=floorFloat32((refugeEndpointLoss?nativeClockResourceEnd(epoch,ref.endTime):at)-epoch);
     assert.deepEqual(members,[{kind:refugeLoss,assignmentSequence:proof.assignmentSequence,nativeAnimalCrop:ref,relativeTime:age}]);
     assert.equal(captureNativeRoutePickFrame(host.inspect()).getAnimalCropAge(ref),age);
     assert.deepEqual(world.snapshot().raid.animals[0],animal);
     await world.attachRecoveredResources(replacement,{cropGroups:[{ref,group}]});
     attached=true;
     assert(world.authority.resumeNativeIntentProduction(hold));
     if(refugeEndpointLoss){
      await untilProduction(world,()=>world.records.some(row=>row.kind==='animal-crop-strike'&&row.committed));
      const admitted=world.records.find(row=>row.kind==='animal-crop-strike'&&row.committed);
      assert.notEqual(admitted.resources.worldBoundary.ticket,heldStrike.resources.worldBoundary.ticket);
      assert(!heldStrike.committed);
      const attacking=world.snapshot().raid.animals[0];
      assert.equal(attacking.targetId,animal.targetId);
      assert.deepEqual([attacking.x,attacking.z,attacking.motionPhase,attacking.hitsRemaining],
       [animal.x,animal.z,animal.motionPhase,animal.hitsRemaining]);
     }
     activeHost=host;
     recoveredCrop={attackId:animal.attackId,bodyId:ref.bodyId};
    }
    async function advanceRaid(){
     await world.present();
     const next=await world.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
     events.push(...next.events);
     if(cropTarget&&!southEntry&&!closeCrop&&!loss&&(refugeLoss?!recoveredCrop:cropSaves.size<3)){
      const current=JSON.parse(next.snapshot),animal=current.raid?.animals[0],worker=current.workers[0];
      const route=world.records.some(row=>row.kind==='animal-crop-route'&&row.committed);
      const cut=animal?.targetId!==anchor.id||!route?null:worker.nativeRouteAdmission==='native-home'?'paired approach':
       worker.status!=='home'?null:animal.status==='attacking'?'refuge strike':'refuge approach';
      if(refugeLoss){
       if(cut===(refugeLoss===26?'refuge approach':'refuge strike'))await recoverCrop(current);
      }else if(cut&&!cropSaves.has(cut)){
       const disk=prepareWorkerCheckpoint(world.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),
        {slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
       assert.equal(disk.saved,true,`${cut}: ${disk.reason}`);
       cropSaves.set(cut,serialize(disk.state));
      }
     }
     for(const key of next.residency?.missing??[]){
      const [cx,cz]=key.split(',').map(Number);
      world.command({kind:'addChunk',cx,cz});
     }
     return next;
    }
    for(let i=0;i<340&&!world.records.some(row=>row.kind==='home-arrival'&&row.committed);i++)await advanceRaid();
    const home=world.records.find(row=>row.kind==='home-route'&&row.committed);
    assert(home);
    assert.equal(home.resources.sourceRequest.bodyId,stop.resources.nativeStop.routes[0].bodyId);
    assert.equal(home.resources.sourceRequest.raidSpawnSequence,stop.resources.nativeStop.carryFlight.raidSpawnSequence);
    const retired=world.records.find(row=>row.kind==='home-arrival'&&row.committed);
    assert(retired);
    const next=await advanceRaid();
    assert.equal(next.stepsExecuted,2);
    const settled=JSON.parse(next.snapshot);
    assert.equal(settled.workers[0].status,'home');
    assert.deepEqual(settled.ledger,initial.ledger);
    for(let i=0;i<(cropTarget?950:650)&&!events.some(event=>event.type==='RaidEnded');i++)await advanceRaid();
    assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
    const hits=events.filter(event=>event.type==='AnimalLogicalHit');
    assert.equal(hits.length,4);
    assert.equal(new Set(hits.map(hit=>hit.attackId)).size,4);
    assert.deepEqual(hits.map(hit=>hit.targetId),[firstTarget,'structure-2','structure-2','structure-2']);
    assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(hit=>hit.structureHit.hp),cropTarget?[580,560,540]:[580,560,540,520]);
    const routes=world.records.filter(row=>row.kind==='animal-crop-route'&&row.committed);
    assert(routes.some(row=>row.resources.reference.purpose==='retreat'));
    if(cropTarget){
     const [first]=routes;
     assert.equal(first.resources.reference.targetId,900098);
     assert.equal(first.resources.worldBoundary.effectiveTime<retired.resources.worldBoundary.effectiveTime,!southEntry);
     assert.equal(new Set(routes.map(row=>row.resources.reference.bodyId)).size,1);
     if(closeCrop){
      assert(hits[0].simulationTime<retired.resources.worldBoundary.effectiveTime);
      assert(routes.find(row=>row.resources.reference.purpose==='center').resources.worldBoundary.effectiveTime>=
       retired.resources.worldBoundary.effectiveTime);
     }
    }
    assert.equal(events.filter(event=>event.type==='CrateDropped').length,1);
    assert.equal(events.filter(event=>event.type==='CrateDelivered').length,0);
    assert.deepEqual(world.faults,[]);
    if(cropTarget&&!southEntry&&!closeCrop&&!loss&&!refugeLoss){
     const end=events.find(event=>event.type==='RaidEnded');
     let returned;
     for(let i=0;i<120&&!returned;i++){
      const current=JSON.parse((await advanceRaid()).snapshot),civil=current.workers[0];
      if(civilFarmBinding&&!civil.raidReturn&&(civil.nativeRouteAdmission==='native-idle'||civil.taskId))returned=current;
     }
     const farm=civilFarmBinding?.reference;
     assert(farm,'The civilian must acquire Farm23 after RaidEnded');
     assert.equal(farm.sourceRequest.refugeSequence,refugeBinding.retiredSequence);
     assert.equal(farm.actorId,refugeBinding.reference.actorId);
     assert.notEqual(farm.bodyId,refugeBinding.reference.bodyId);
     assert.equal(farm.motionFlags,0);
     assert(farm.worldBoundary.effectiveTime>=end.simulationTime);
     assert(returned,'The civilian must complete the native return before resuming the farm cycle');
     assert.deepEqual(returned.ledger,initial.ledger);
     const [dropped]=events.filter(event=>event.type==='CrateDropped');
     const crateId=Number(dropped.targetId.split('-').at(-1));
     for(let i=0;i<420&&!civilAction;i++)await advanceRaid();
     assert(civilTask,'The route beside the second gate must acquire Task14');
     assert.equal(civilTask.reference.actorId,farm.actorId);
     assert.equal(civilTask.reference.bodyId,farm.bodyId);
     assert.equal(civilTask.reference.targetId,crateId);
     assert.deepEqual(civilTask.gateIds,[]);
     assert(civilAction,'The worker must acquire the pickup action at the dropped crate');
     assert.equal(civilAction.reference.request.bodyId,farm.bodyId);
     assert.equal(civilAction.reference.request.targetId,crateId);
     assert.equal(civilAction.reference.request.actionKind,'crate');
     const pickup=world.records.find(row=>row.kind==='task-action'&&row.resources.worldBoundary.ticket===civilAction.preparedReference.worldBoundary.ticket);
     assert(pickup?.committed);
     await world.present();
     await pickup.packet.presented;
     const snapshot=world.snapshot();
     const crate=snapshot.crates.find(row=>row.id===dropped.targetId);
     assert(crate&&!crate.carrierId&&!crate.delivered);
     assert.deepEqual(snapshot.ledger,initial.ledger);
     for(let i=0;i<30&&!pickupReady;i++)await advanceRaid();
     assert(pickupReady,'The completed crate action must request Carry16');
     assert(!pickupReady.committed);
     const held=world.snapshot();
     assert.equal(held.workers[0].actionRemaining,0);
     assert.deepEqual(held.crates,snapshot.crates);
     assert.deepEqual(held.ledger,initial.ledger);
     assert.throws(()=>copyNativeTaskConsequenceProposal({...pickupReady.resources,nativeConsequence:undefined,crateId:crateId+1}),/Invalid native consequence/);
     assert.equal(pickupReady.resources.sourcePlantId,Number(crate.sourcePlantId.split('-').at(-1)));
     const scene=new Scene(),floor=new Mesh(new PlaneGeometry(48,48));
     floor.geometry.rotateX(-Math.PI/2);
     let released=0;
     const crateRoster=createWebGpuCrateRoster({scene,state:held,residency:{get:()=>floor},
      assetBank:{async acquireCrate(){return {model:new Group(),release(){released++;}};}}});
     try{
      crateRoster.sync();
      const source=pickupReady.resources.nativeConsequence;
      await assert.rejects(crateRoster.prepareNativeTaskConsequence({...source,sourcePlantId:source.sourcePlantId+1}),/confirmed loose crate/);
      const pending=await crateRoster.prepareNativeTaskConsequence(source);
      const [root]=scene.children;
      pending.activate();
      assert.equal(root.visible,false);
      pending.withSourcePresentation(()=>assert.equal(root.visible,true));
      assert.equal(root.visible,false);
      assert(pending.cancel());
      assert.equal(root.visible,true);
      assert.equal(released,0);
     }finally{crateRoster.dispose();floor.geometry.dispose();floor.material.dispose();}
     allowPickup();
     await untilProduction(world,()=>!!civilCarry);
     let drawn=false;
     const presenting=pickupReady.packet.presented.then(()=>{drawn=true;});
     presenting.catch(()=>{});
     await untilProduction(world,()=>drawn);
     await presenting;
     const carried=world.snapshot();
     assert.equal(civilCarry.reference.bodyId,farm.bodyId);
     assert.equal(civilCarry.reference.crateId,crateId);
     assert.equal(civilCarry.reference.sourceAction.actionSequence,civilAction.actionSequence);
     assert.equal(carried.workers[0].nativeRouteAdmission,'native-delivery');
     assert.equal(carried.crates.find(row=>row.id===crate.id).carrierId,carried.workers[0].id);
     assert.equal(carried.nextId,held.nextId);
     assert.deepEqual(carried.ledger,initial.ledger);
     for(let i=0;i<420&&!civilSettlement;i++)await advanceRaid();
     assert(civilSettlement,'The existing crate must settle through kind17');
     for(let i=0;i<4;i++)await advanceRaid();
     const delivered=world.snapshot(),sameCrate=delivered.crates.find(row=>row.id===crate.id);
     assert.equal(civilSettlement.reference.bodyId,farm.bodyId);
     assert.equal(sameCrate.sourcePlantId,crate.sourcePlantId);
     assert.deepEqual(sameCrate.value,crate.value);
     assert.equal(sameCrate.carrierId,null);
     assert.equal(sameCrate.delivered,true);
     assert.equal(events.filter(event=>event.type==='CrateDelivered'&&event.targetId===crate.id).length,1);
     assert.deepEqual(delivered.ledger.entries,{...initial.ledger.entries,[`deliver:${crate.id}`]:{n:'14',d:'1'}});
     assert.deepEqual(world.faults,[]);
    }
    if(refugeLoss){
     assert(recoveredCrop);
     assert(routes.every(row=>row.resources.reference.bodyId===recoveredCrop.bodyId));
     if(refugeLoss===27)assert.equal(hits[0].attackId,recoveredCrop.attackId);
    }
    if(refugeEndpointLoss||cropTarget&&!southEntry&&!closeCrop&&!loss&&!refugeLoss){
     assert.deepEqual([...cropSaves.keys()],refugeEndpointLoss?['refuge endpoint']:['paired approach','refuge approach','refuge strike']);
     for(const [cut,save] of cropSaves){
      const saved=deserialize(save),animal=saved.raid.animals[0];
      const restored=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(save),
       chunkKeys,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true});
      try{
       const resumed=[];
       for(let i=0;i<600&&!resumed.some(event=>event.type==='RaidEnded');i++){
        await restored.present();
        const next=await restored.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
        resumed.push(...next.events);
        for(const key of next.residency?.missing??[]){
         const [cx,cz]=key.split(',').map(Number);
         restored.command({kind:'addChunk',cx,cz});
        }
       }
       const attacking=cut==='refuge strike',kind=attacking?'animal-crop-strike':'animal-crop-route';
       const first=restored.records.find(row=>row.kind===kind&&row.committed)?.resources.reference;
       assert(first,cut);
       assert.equal(first.targetId,900098);
       assert.deepEqual(['x','z','yaw','phase'].map(key=>first[key]),[animal.x,animal.z,animal.heading,animal.motionPhase]);
       assert.equal(resumed.filter(event=>event.type==='RaidEnded').length,1,cut);
       const resumedHits=resumed.filter(event=>event.type==='AnimalLogicalHit');
       assert.deepEqual(resumedHits.map(event=>event.targetId),hits.map(hit=>hit.targetId));
       if(attacking){
        assert.equal(resumedHits[0].attackId,animal.attackId);
        assert.equal(first.restore.remaining,animal.attackRemaining);
       }
       assert(!resumed.some(event=>event.type==='CrateDropped'||event.type==='CrateDelivered'));
       assert.deepEqual(restored.faults,[]);
      }finally{await restored.close();}
     }
    }
   }finally{
    accept?.();
    try{await world.close();}finally{
     if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
     ports?.port1.close();ports?.port2.close();
    }
   }
  });
 }
});

async function recoverTask25DuringGateRemoval(f,{cut,acquired,gateId,ordering,ports,onAttach}){
 const command={kind:'removeWall',id:'recover-task25-removal',targetId:'structure-'+gateId},settle=async promise=>{
  let done=false;
  promise.then(()=>{done=true;},()=>{done=true;});
  await untilProduction(f,()=>done,{publish:false});
  return promise;
 };
 const waitingForReady=ordering==='Draw loss before READY';
 const preparing=f.authority.prepareNativeStructureCommand(command);
 preparing.catch(()=>{});
 if(waitingForReady)await untilProduction(f,()=>f.records.some(row=>row.kind==='barrier-addition'&&row.packet),{publish:false});
 else await settle(preparing);
 await f.present();
 const stopped=f.snapshot(),oldFrame=f.host.inspect().nativeRouteFrame,old=oldFrame.bindings.find(row=>row.nativeStopped?.actorId===acquired.reference.actorId);
 const motors=oldFrame.bindings.filter(row=>row.nativeStopped?.gateId);
 assert(motors.length&&old?.bodyReference);
 const stop=f.records.find(row=>row.kind==='task-route-stop'&&row.committed);
 const proposal=f.records.find(row=>row.kind==='barrier-addition');
 assert(stop&&proposal?.packet&&!proposal.committed);
 const afterGo=ordering.startsWith('Draw loss after GO');
 let hold,snapshot,committedWorld,pendingSequence;
 if(afterGo){
  const removed=await f.structureCommand(command);
  assert.equal(removed.value,true,removed.rejection);
  const committed=JSON.parse(removed.snapshot),draw=f.host.inspect().nativeRouteFrame;
  assert.equal(committed.structures.some(row=>row.id===command.targetId),false);
  assert.deepEqual(committed.ledger.entries[command.id],{n:'10',d:'1'});
  assert.equal(removed.events.filter(row=>row.type==='WallRemoved'&&row.targetId===command.targetId).length,1);
  committedWorld=removed.nativeWorldResources?.find(row=>row.nativeBarrierAdditionBinding)?.worldBoundary;
  pendingSequence=removed.sequence;
  assert(committedWorld&&committedWorld.ticket>oldFrame.worldBoundary.ticket);
  await flush();await f.host.idle();
  assert.deepEqual(f.faults,[]);
  assert.equal(draw.sequence,oldFrame.sequence);
  assert.deepEqual(draw.worldBoundary,oldFrame.worldBoundary);
  assert.equal(committed.workers[0].nativeRouteAdmission,'pending-resources');
  const producerReleased=ordering==='Draw loss after GO and FIFO release before first submit';
  if(producerReleased)await f.authority.finishNativeStructureCommand(command);
  const abandoned=assert.rejects(proposal.packet.presented);
  const losing=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  losing.catch(()=>{});
  await assert.rejects(f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:31}),/no matching hold/);
  f.gpu.device.destroy();f.retireResourceEndpoint();
  await abandoned;
  hold=await losing;
  if(!producerReleased)await f.authority.finishNativeStructureCommand(command);
  assert(hold);
  snapshot=f.snapshot();
  for(const key of ['workers','structures','ledger','crates'])assert.deepEqual(snapshot[key],committed[key]);
 }else{
  const abandoned=assert.rejects(proposal.packet.presented);
  hold=await loseDrawBeforeGateRemoval(f,command,preparing,ordering);
  await abandoned;
  assert.equal(proposal.committed,false);
  snapshot=f.snapshot();
  for(const key of ['workers','structures','ledger','crates'])assert.deepEqual(snapshot[key],stopped[key]);
  assert.deepEqual(snapshot.structures.filter(row=>row.gate).map(row=>row.id),cut.structures.filter(row=>row.gate).map(row=>row.id));
  assert.equal(snapshot.ledger.entries[command.id],undefined);
  assert.equal(snapshot.events.some(row=>row.type==='WallRemoved'&&row.targetId===command.targetId),false);
  if(!waitingForReady)await f.authority.finishNativeStructureCommand(command);
 }
 assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the retained Stop25 task/);
 const route=await f.authority.terminalWorkerRoute();
 const stopMember={kind:25,actorId:acquired.reference.actorId},peer=snapshot.workers[1];
 if(peer)assert.deepEqual(route?.members,[{kind:21,actorId:Number(peer.id.slice(7))},stopMember]);
 else assert.deepEqual(route,stopMember);
 const replacement=await drawFixture({capabilities:{nativeTaskRouteStopVersion:1,nativeTaskRouteStopClockVersion:1,
  nativeTaskRouteStopGateVersion:1,nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeTaskConsequenceVersion:1,
  nativeTaskSettlementVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,nativeBarrierAdditionVersion:1}},
 {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
 try{
  await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',31,hold,route),/Exact active native hold required/);
  if(peer)await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,{...route,members:[stopMember]}),
   /Expected current native recovery assignments/);
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {execution,resources}=source.members?.[1]??source,idle=source.members?.[0]?.execution;
  const proof=execution.binding,ref=proof.reference,profile=nativeWorkerRouteRecoveryProfile(25);
  assert.deepEqual(proof.task,acquired);
  assert.equal(proof.cancellation.phase,25);
  assert.equal(proof.cancellation.taskId,acquired.reference.taskId);
  assert.equal(proof.held.bodyId,acquired.reference.bodyId);
  if(afterGo){
   assert.equal(proof.removal.reference.removal.entityId,command.targetId);
   assert.deepEqual(ref.worldBoundary,committedWorld);
   assert.deepEqual(ref.selector.stop.worldBoundary,oldFrame.worldBoundary);
   const forged=structuredClone(resources);forged[profile.bindingField].request.requestHandle.generation=proof.held.resumeHandle.generation;
   assert.throws(()=>profile.copyResources(forged),/Invalid committed Stop25 gate removal and Task request/);
  }
  const wrong=structuredClone(resources);wrong[profile.bindingField].cancellation.taskId++;
  assert.throws(()=>profile.copyResources(wrong),/Invalid Stop25 gate removal recovery source/);
  const {client,host}=replacement;
  const buffer=client.device.createBuffer({size:48,usage:72}),stoppedClock={nativeStopped:ref.selector,epoch:ref.epoch};
  client.device.queue.writeBuffer(buffer,0,new Float32Array(12));
  client.registerClockBinding(buffer,{...stoppedClock,byteOffset:0,semantic:'relative'});
  const poseFields=['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)];
  for(const [index,stopField] of poseFields.entries())
   client.registerClockBinding(buffer,{...stoppedClock,byteOffset:(index+1)*4,semantic:'stop-value',stopField});
  const stoppedGroup=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  const peers=[];
  if(idle){
   const nativeIdleCycle=idle.binding.reference,epoch=nativeIdleCycle.worldBoundary.effectiveTime;
   const idleBuffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(idleBuffer,0,new Float32Array(4));
   client.registerClockBinding(idleBuffer,{nativeIdleCycle,epoch,byteOffset:0,semantic:'relative'});
   client.registerClockBinding(idleBuffer,{nativeIdleCycle,epoch,byteOffset:4,semantic:'idle-offset',period:3.8});
   peers.push(client.device.createBindGroup({entries:[{binding:0,resource:{buffer:idleBuffer}}]}));
  }
  const motorGroups=motors.map(({nativeStopped,epoch,stopField})=>{
   const gateBuffer=client.device.createBuffer({size:4,usage:72});
   client.device.queue.writeBuffer(gateBuffer,0,new Float32Array(1));
   client.registerClockBinding(gateBuffer,{nativeStopped,epoch,stopField,byteOffset:0,semantic:'stop-value'});
   return {id:nativeStopped.gateId,group:client.device.createBindGroup({entries:[{binding:0,resource:{buffer:gateBuffer}}]})};
  });
  const surviving=motorGroups.filter(row=>!afterGo||'structure-'+row.id!==command.targetId).map(row=>row.group);
  const at=snapshot.elapsed;
  const frame=(groups,worldBoundary=ref.worldBoundary)=>replacement.frame(0,{nativeWorldBoundary:worldBoundary,clock:{
   ...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  if(surviving.length)await assert.rejects(frame([stoppedGroup,...surviving.slice(1),...peers]),/Replacement requires its bound worker clock/);
  if(idle)await assert.rejects(frame([stoppedGroup,...surviving]),/Replacement requires its bound worker clock/);
  if(afterGo){
   await assert.rejects(frame([stoppedGroup,...surviving,...peers],oldFrame.worldBoundary));
   if(motorGroups.length>surviving.length)await assert.rejects(frame([stoppedGroup,...motorGroups.map(row=>row.group),...peers]),/Replacement requires its bound worker clock/);
  }
  const drawing=frame([stoppedGroup,...surviving,...peers]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const witness=await f.authority.checkHeldDraw(30,hold,route);
  const stopWitness=witness.members?.[1]??witness;
  assert.deepEqual(stopWitness.projection,old.projection);
  if(idle){
   const idleWitness=witness.members[0];
   assert.notEqual(idle.bodyId,execution.bodyId);
   assert.deepEqual(idleWitness.nativeIdleCycle,idle.binding.reference);
   assert.equal(captureNativeRoutePickFrame(host.inspect()).getIdleCycleElapsed(idle.binding.reference),idleWitness.relativeTime);
  }
  if(afterGo){
   assert.deepEqual(witness.worldBoundary,committedWorld);
   assert.equal(witness.removedGateId,Number(command.targetId.slice(10)));
   if(motorGroups.length>surviving.length)await assert.rejects(frame([stoppedGroup,...motorGroups.map(row=>row.group),...peers]),
    {code:'remote-frame-native-route-obsolete'});
  }
  const picking=captureNativeRoutePickFrame(host.inspect()).getStoppedBody(ref.selector,ref.epoch);
  assert.equal(picking.x,Math.fround(snapshot.workers[0].x));
  assert.equal(picking.z,Math.fround(snapshot.workers[0].z));
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/restored its resources/);
  await f.attachRecoveredResources(replacement);onAttach();
  assert(f.authority.resumeNativeIntentProduction(hold));
  const replanningResult=f.command({kind:'snapshot'}),replanning=JSON.parse(replanningResult.snapshot);
  assert.equal(replanning.workers[0].nativeRouteAdmission,'pending-resources');
  assert.equal(replanning.workers[0].taskId,snapshot.workers[0].taskId);
  await untilProduction(f,()=>f.records.filter(row=>row.kind==='task-start'&&row.committed).length===2);
  const readmitted=f.records.findLast(row=>row.kind==='task-start'&&row.committed);
  assert(readmitted.minSequence>=(afterGo?pendingSequence:replanningResult.sequence),'Task14 preparation must await its pending publication');
  assert.equal(readmitted.resources.bodyId,ref.bodyId);
  assert.equal(readmitted.resources.taskId,proof.cancellation.taskId);
  let delivered;
  for(let i=0;i<400&&!delivered;i++){
   const state=f.advance();await f.present();
   delivered=state.events.find(row=>row.type==='CrateDelivered')&&state;
  }
  assert(delivered,'The original Task must finish after Stop25 recovery');
  const [delivery]=delivered.events.filter(row=>row.type==='CrateDelivered');
  assert.equal(delivered.events.filter(row=>row.type==='CrateDelivered').length,1);
  assert.deepEqual(delivered.ledger.entries['deliver:'+delivery.targetId],{n:'14',d:'1'});
  assert.deepEqual(delivered.ledger.entries[command.id],afterGo?{n:'10',d:'1'}:undefined);
  assert.deepEqual(f.faults,[]);
 }catch(error){replacement.client.dispose();await replacement.host.dispose();throw error;}
}

const stoppedTaskRemovalCuts=[...pendingRemovalLoss,'Draw loss after GO before first submit','Draw loss after GO and FIFO release before first submit'];
const gatedRecoveryCuts=[{kind:14},{kind:14,withIdlePeer:true},...stoppedTaskRemovalCuts.map(removalLoss=>({kind:14,removalLoss})),
 ...['Draw loss after READY','Draw loss after GO before first submit'].map(removalLoss=>({kind:14,withIdlePeer:true,removalLoss})),
 {kind:14,beforeStop:'hold first'},...['hold first','preparer first'].map(beforeStop=>({kind:14,withIdlePeer:true,beforeStop})),
 ...['hold first','preparer first'].map(beforeStop=>({kind:14,withIdlePeer:true,beforeStop,closedGate:true})),
 {kind:16},{kind:16,movingGate:true},{kind:16,movingGate:true,withIdlePeer:true},{kind:22}];
const gatedRecoveryNames={14:'Task14',16:'Carry16',22:'Idle22'};
for(const {kind,movingGate,withIdlePeer,removalLoss,beforeStop,closedGate} of gatedRecoveryCuts)test(`terminal Draw recovery keeps both gate motors on the acquired ${gatedRecoveryNames[kind]} corridor${movingGate?' while the first gate opens':''}${closedGate?' when removing the closed gate':''}${withIdlePeer?' with an Idle21 peer':''}${removalLoss?' after Stop25 during gate removal: '+removalLoss:''}${beforeStop?' before Stop25 during gate removal: '+beforeStop:''}`,{timeout:45000},async t=>{
 const stroll=kind===22;
 const {state,worker,crop,chunkKeys}=gatedHarvest({gatesOnReturnOnly:movingGate||stroll,withIdlePeer});
 const peer=state.workers[1];
 const carry=kind===16,profile=nativeWorkerRouteRecoveryProfile(kind),ids=carry?[1000001,1000000]:[1000000,1000001];
 let acquired,replacement,attached=false,firstStop;
 const stopController=new AbortController();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawStrollGate:stroll,
  onReady(record,{signal}){
   if(beforeStop&&record.kind==='task-route-stop'){
    firstStop=record;
    if(!stopController.signal.aborted)return new Promise(resolve=>stopController.signal.addEventListener('abort',resolve,{once:true}));
   }
   if(record.kind==='barrier-addition'&&removalLoss==='Draw loss before READY')return new Promise((_,reject)=>{
    const abort=()=>reject(new DOMException('Unsent removal READY cancelled','AbortError'));
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   });
  },
  onCommit(_record,data){acquired??=data[profile.bindingField];}});
 const ports=new MessageChannel();
 try{
  await untilProduction(f,()=>f.records.filter(row=>row.kind==='initial-idle-body'&&row.committed).length===state.workers.length);
  assert.equal(f.command({kind:'harvest',id:'gated-recovery-harvest',targetId:crop.id}).value,true);
  async function advance(){f.advance(.05);await f.present();return f.snapshot();}
  let cut;
  for(let i=0;i<400;i++){
   const view=await advance();
   assert.deepEqual(f.faults,[]);
   if(view.workers[0].nativeRouteAdmission!==profile.admission||!acquired||peer&&view.workers[1].nativeRouteAdmission!=='native-idle')continue;
   const openings=ids.map(id=>view.structures.find(row=>row.id===`structure-${id}`).gateOpen);
   const opening=stroll||carry&&!movingGate?openings.every(opening=>opening===1):openings[0]>0&&openings[0]<1&&openings[1]===0;
   if(opening){
    const frame=f.host.inspect().nativeRouteFrame;
    if(frame?.bindings.some(row=>row[profile.clockField]&&row.relativeTime>0)){cut=view;break;}
   }
  }
  assert(cut,'The cut must retain a moving worker and both gate reservations');
  assert.deepEqual(acquired.gateIds,ids);
  if(removalLoss){await recoverTask25DuringGateRemoval(f,{cut,acquired,gateId:ids[0],ordering:removalLoss,ports,onAttach:()=>{attached=true;}});return;}
  const command={kind:'removeWall',id:'lose-before-only-worker-stop',targetId:`structure-${ids[closedGate?1:0]}`};
  if(closedGate)assert.equal(cut.structures.find(row=>row.id===command.targetId).gateOpen,0);
  let cancelled,abandoned;
  if(beforeStop){
   cancelled=assert.rejects(f.authority.prepareNativeStructureCommand(command),/Native structure stop/);
   cancelled.catch(()=>{});
   await untilProduction(f,()=>firstStop,{publish:false});
   abandoned=assert.rejects(firstStop.packet.presented);
   abandoned.catch(()=>{});
   if(beforeStop==='preparer first'){f.retireResourceEndpoint();stopController.abort();await cancelled;}
  }
  const held=f.authority.quiesceNativeIntentProduction({forLostDraw:true,...(beforeStop?{lossHoldId:30}:{})});
  held.catch(()=>{});
  f.gpu.device.destroy();f.retireResourceEndpoint();stopController.abort();const hold=await held;
  if(beforeStop){
   await cancelled;await abandoned;
   assert.equal(firstStop.committed,false);
   assert(!f.records.some(row=>row.kind==='barrier-addition'));
   assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
  }
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const terminal=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(terminal.terminal&&terminal.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,peer?{version:2,members:[{kind,actorId:900011},{kind:21,actorId:Number(peer.id.slice(7))}]}:{kind,actorId:900011});
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
   nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,
   nativeIdleCycleIdlePhaseVersion:1,nativeIdleStrollVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  if(beforeStop){
   const wrong=peer?{...route,members:route.members.slice(0,1)}:{...route,actorId:state.nextId};
   await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,wrong),/Exact active native hold required/);
  }
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {execution,resources}=source.members?.[0]??source;
  const idle=source.members?.[1].execution;
  const idleRef=idle?.binding.reference;
  const idleEpoch=idleRef?.worldBoundary.effectiveTime;
  const ref=acquired.reference,boundary=ref.worldBoundary,epoch=boundary.effectiveTime,at=cut.elapsed;
  assert.equal(execution.executedThrough,at);
  assert.deepEqual(execution.binding,acquired);
  assert.deepEqual(resources.presentation.gates.map(gate=>gate.gateId),ids);
  const pose=stroll?execution.pose:execution;
  for(const key of ['x','z','walkPhase','carryPhase'])assert.equal(pose[key],cut.workers[0][key]);
  if(stroll){
   assert.equal(pose.yaw,cut.workers[0].heading);
   assert.equal(pose.runPhase,cut.workers[0].runPhase);
   assert.equal(pose.runRemaining,cut.workers[0].runRemaining);
  }
  const {client,host}=replacement;
  function makeGroup(clock,clockEpoch=epoch){
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:clockEpoch,...clock});
   if(clock.nativeIdleCycle)client.registerClockBinding(buffer,{byteOffset:4,semantic:'idle-offset',epoch:clockEpoch,period:3.8,...clock});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const actor=makeGroup({[profile.clockField]:ref,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
  const motors=ids.map(gateId=>makeGroup({nativeGate:{gateId,worldBoundary:boundary},resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)}));
  const peers=idle?[makeGroup({nativeIdleCycle:idleRef},idleEpoch)]:[];
  function frame(groups){
   return replacement.frame(0,{nativeWorldBoundary:source.worldBoundary??boundary,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  }
  for(const motor of motors)await assert.rejects(frame([actor,motor,...peers]),/Replacement requires its bound worker clock/);
  if(idle){
   await assert.rejects(frame([actor,...motors]),/Replacement requires its bound worker clock/);
   await assert.rejects(frame([...motors,...peers]),/Replacement requires its bound worker clock/);
  }
  const drawing=frame([actor,...motors,...peers]);drawing.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const receipt=await f.authority.checkHeldDraw(30,hold,route),age=floorFloat32(at-epoch);
  const witness=receipt.members?.[0]??receipt;
  assert.equal(witness.relativeTime,age);
  assert.deepEqual(witness.nativeGates,ids.map(gateId=>({nativeGate:{gateId,worldBoundary:boundary},gateElapsed:epoch+age})));
  const pick=captureNativeRoutePickFrame(host.inspect());
  if(idle){
   assert.notEqual(idle.bodyId,execution.bodyId);
   assert.equal(idle.executedThrough,at);
   assert.equal(receipt.members[1].relativeTime,floorFloat32(at-idleEpoch));
   assert.deepEqual(receipt.members[1].nativeIdleCycle,idleRef);
   assert.equal(pick.getIdleCycleElapsed(idleRef),receipt.members[1].relativeTime);
  }
  for(const sample of witness.nativeGates)assert.equal(pick.getGateTime(sample.nativeGate,epoch),sample.gateElapsed);
  const pickAge=stroll?pick.getStrollTime(ref,epoch):carry?pick.getConsequenceTime(ref,epoch):pick.getStartTime(ref,epoch);
  assert.equal(pickAge,epoch+age);
  await f.attachRecoveredResources(replacement,{carryGateGroups:carry?motors:undefined});attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  if(beforeStop){
   assert.deepEqual(f.snapshot().workers.map(worker=>worker.nativeRouteAdmission),peer?['native-task','native-idle']:['native-task']);
   for(const gateId of ids){
    const id=`structure-${gateId}`;
    assert.deepEqual(f.snapshot().structures.find(row=>row.id===id),cut.structures.find(row=>row.id===id));
   }
   assert.equal(f.snapshot().ledger.entries[command.id],undefined);
  }
  let later;
  for(let i=0;i<400;i++){
   later=await advance();
   if(stroll?later.workers[0].nativeRouteAdmission==='native-idle':later.events.some(event=>event.type==='CrateDelivered'))break;
  }
  const delivered=later.events.filter(event=>event.type==='CrateDelivered');
  assert.equal(delivered.length,1);
  assert.equal(later.workers[0].id,worker.id);
  if(peer)assert.equal(later.workers[1].id,peer.id);
  assert.equal(f.records.filter(record=>record.kind==='task-start'&&record.committed).length,1);
  assert.equal(f.records.filter(record=>record.kind==='task-consequence'&&record.committed).length,1);
  const crateId=delivered[0].targetId;
  assert(later.crates.find(crate=>crate.id===crateId)?.delivered);
  assert.deepEqual(Object.keys(later.ledger.entries).filter(key=>!cut.ledger.entries[key]),stroll?[]:[`deliver:${crateId}`]);
  if(stroll){
   assert(later.workers[0].walkPhase>cut.workers[0].walkPhase);
   const findSuccessor=()=>f.records.find(row=>row.kind==='idle-cycle'&&row.committed&&
    row.resources.nativeIdleCycle.sourceBody.sourceSequence===acquired.assignmentSequence);
   await untilProduction(f,findSuccessor);
   await f.present();await findSuccessor().packet.presented;
   assert.equal(host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeIdleCycle).nativeIdleCycle.bodyId,execution.bodyId);
  }
  assert.deepEqual(f.faults,[]);
  t.diagnostic(JSON.stringify({at,ticket:boundary.ticket,body:execution.bodyId,age,
   gates:ids.map(id=>[id,cut.structures.find(row=>row.id===`structure-${id}`).gateOpen]),
   deliveredAt:delivered[0].simulationTime,crateId,credit:later.ledger.entries[`deliver:${crateId}`]}));
 }finally{
  stopController.abort();
  try{await f.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

const gateOpenings=snapshot=>snapshot.structures.filter(row=>row.gate).map(row=>row.gateOpen);
async function saveWorkerRouteAtOpeningGateWithIdlePeer(carry=false){
 const {state,worker,crop,chunkKeys}=gatedHarvest({withIdlePeer:true,gatesOnReturnOnly:carry});
 const live=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 let saved,original;
 try{
  await untilProduction(live,()=>live.records.filter(row=>row.kind==='idle-cycle'&&row.committed).length===2);
  assert(live.command({kind:'harvest',id:'gated-cold-task-harvest',targetId:crop.id}).value);
  for(let i=0;i<(carry?470:80);i++){
   live.advance(.05);await live.present();
   const snapshot=live.snapshot(),[first,second]=gateOpenings(snapshot),[moving,closed]=carry?[second,first]:[first,second];
   if(snapshot.workers[0].nativeRouteAdmission!==(carry?'native-delivery':'native-task')||snapshot.workers[1].nativeRouteAdmission!=='native-idle'||
      !snapshot.workers[0].gateWaiting||!(moving>0&&moving<1)||closed!==0)continue;
   original=live.records.find(row=>row.kind===(carry?'task-consequence':'task-start')&&row.committed).resources;
   live.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
   saved=prepareWorkerCheckpoint(live.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),
    {slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   break;
  }
  assert(saved?.saved);
 }finally{await live.close();}
 return {saved,original,worker,peer:state.workers[1],crop};
}

for(const kind of [14,16])for(const loss of [null,'hold first','preparer first'])test(
 `a public ${kind===14?'Task14':'Carry16'} checkpoint plans through the installed gate leaves with an Idle21 peer${loss?` after READY loss (${loss})`:''}`,
 {timeout:45000},async()=>{
 const carry=kind===16,routeKind=carry?'task-consequence':'task-start',clockField=carry?'nativeConsequence':'nativeStart';
 const {saved,original,worker,peer,crop}=await saveWorkerRouteAtOpeningGateWithIdlePeer(carry);
 const ids=[1000000,1000001],openings=gateOpenings;
 const snapshot=serialize(saved.state),options=savedNativeAuthorityOptions(snapshot);
 const [savedWorker,savedPeer]=saved.state.workers,savedOpenings=openings(saved.state);
 let release,ready,replacement,attached=false,ports;
 const retained=new Promise(resolve=>release=resolve);
 const cold=await nativeProductionAuthority(saved.state,{...options,onReady(record){
  if(record.kind===routeKind&&!ready){ready=record;return retained;}
 }});
 try{
  await untilProduction(cold,()=>ready);
  const {resources}=ready;
  assert.notEqual(resources.worldBoundary.authorityEpoch,original.worldBoundary.authorityEpoch);
  if(carry)assert.equal(resources.crateId,original.crateId);
  else{
   assert.equal(resources.taskId,original.taskId);
   assert.equal(resources.targetId,original.targetId);
  }
  assert.deepEqual(resources.origin,{x:savedWorker.x,z:savedWorker.z});
  assert.deepEqual(Array.from(resources.rows.slice(8,11)),[savedWorker.runPhase,savedWorker.walkPhase,savedWorker.carryPhase]);
  assert.equal(resources.rows[13],savedWorker.runRemaining);
  const gateIds=resources.gates.map(gate=>gate.gateId);
  assert.deepEqual([...gateIds].sort((a,b)=>a-b),ids);
  assert.deepEqual(resources.gates.map(gate=>gate.rows[1]),gateIds.map(id=>savedOpenings[ids.indexOf(id)]));
  assert(resources.gates[0].rows[2]>saved.state.elapsed);
  assert.equal(cold.snapshot().workers[0].nativeRouteAdmission,carry?'pending-delivery-resources':'pending-resources');
  assert.deepEqual(openings(cold.snapshot()),savedOpenings);
  assert.equal(ready.committed,false);

  if(loss){
   const originalReady=ready,at=saved.state.elapsed;
   if(loss==='preparer first'){
    cold.retireResourceEndpoint();release();
    await untilProduction(cold,()=>!cold.authority.nativeIntentProductionStatus().active);
   }
   const holding=cold.authority.quiesceNativeIntentProduction({forLostDraw:true});
   if(loss==='hold first'){cold.retireResourceEndpoint();release();}
   cold.gpu.device.destroy();
   const hold=await holding;
   const retired=await cold.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
   assert(retired.terminal&&retired.callbacksSettled);
   await assert.rejects(originalReady.packet.presented);
   assert.equal(originalReady.committed,false);
   const route=await cold.authority.terminalWorkerRoute();
   assert.deepEqual(route,{version:2,pendingWorkers:true,members:[]});
   ports=new MessageChannel();
   replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,
    nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
    {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
   const {recoveredWorkerRoute:source}=await cold.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
   const proof=source.pendingWorkers,{client,host,gpu,pipeline,group}=replacement;
   assert.equal(source.worldBoundary,null);
   assert.deepEqual(proof.gates.map(row=>[row.gateId,row.opening]),ids.map((id,i)=>[id,savedOpenings[i]]));
   if(carry)assert.deepEqual(proof.delivery,resources.nativeConsequence.sourceRestore);
   else{
    assert.equal(proof.task.request.taskId,resources.taskId);
    assert.equal(proof.task.request.targetId,resources.targetId);
   }
   assert.equal(proof.idle.actorId,Number(peer.id.slice(7)));
   assert.notEqual((proof.delivery??proof.task).bodyId,proof.idle.bodyId);
   assert.equal(proof.at,at);
   function draw(pending){
    const metadata={clock:{...cold.clock,elapsed:at,safeUntil:at,paused:true,segments:[]},nativeWorldBoundary:null,
     ...(pending?{recoveredPendingWorkers:pending}:{})};
    client.beginFrame(metadata);
    const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({
     colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();client.device.queue.submit([encoder.finish()]);
    return client.endFrame(metadata);
   }
   await assert.rejects(cold.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
   const before=gpu.canvasSubmissions.length;
   const wrong=structuredClone(proof);
   wrong.gates.find(gate=>gate.opening>0).opening=0;
   const rejected=[undefined,wrong];
   if(carry){
    const wrongCargo=structuredClone(proof);
    wrongCargo.delivery.crateId+=100;
    rejected.push(wrongCargo);
   }
   for(const pending of rejected)await assert.rejects(draw(pending),/bound worker clock|obsolete/i);
   assert.equal(gpu.canvasSubmissions.length,before);
   const submitted=draw(proof);
   submitted.catch(()=>{});
   await flush();await host.idle();
   await assert.rejects(cold.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
   host.present();
   await submitted;
   assert.deepEqual(host.inspect().nativeRouteFrame.bindings,[]);
   const checked=await cold.authority.checkHeldDraw(30,hold,route);
   assert.deepEqual(checked.pendingWorkers,proof);
   await cold.attachRecoveredResources(replacement);attached=true;
   ready=null;
   cold.authority.resumeNativeIntentProduction(hold);
   await untilProduction(cold,()=>ready);
   assert.notEqual(ready.resources.worldBoundary.ticket,originalReady.resources.worldBoundary.ticket);
   if(carry)assert.deepEqual(ready.resources.nativeConsequence.sourceRestore,proof.delivery);
   else assert.deepEqual(ready.resources.sourceRequestHandle,originalReady.resources.sourceRequestHandle);
  }else release();
  const activeHost=replacement?.host??cold.host;
  await untilProduction(cold,()=>ready.committed&&activeHost.inspect().nativeRouteFrame?.bindings.some(row=>row[clockField]));
  await ready.packet.presented;
  const {bindings}=activeHost.inspect().nativeRouteFrame,frameRoute=bindings.find(row=>row[clockField]);
  assert.equal(frameRoute.relativeTime,0);
  assert.deepEqual(bindings.filter(row=>row.nativeGate).map(row=>[row.nativeGate.gateId,row.elapsed]),
   gateIds.map(id=>[id,frameRoute.elapsed]));
  await untilProduction(cold,()=>cold.snapshot().workers[1].nativeRouteAdmission==='native-idle');
  const restored=cold.snapshot();
  if(carry)assert.deepEqual(restored.crates,saved.state.crates);
  for(const field of ['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining']){
   assert.equal(restored.workers[0][field],savedWorker[field]);
   assert.equal(restored.workers[1][field],savedPeer[field]);
  }
  let final,delivery;
  for(let i=0;i<470;i++){
   cold.advance(.05);await cold.present();final=cold.snapshot();
   delivery=final.events.find(row=>row.type==='CrateDelivered');
   if(delivery)break;
  }
  assert.equal(delivery?.workerId,worker.id);
  if(carry)assert.equal(delivery.targetId,savedWorker.crateId);
  assert.equal(final.crates.find(row=>row.id===delivery.targetId)?.sourcePlantId,crop.id);
  assert.deepEqual(final.ledger.entries,{...saved.state.ledger.entries,[`deliver:${delivery.targetId}`]:{n:'14',d:'1'}});
  assert.deepEqual(final.workers.map(row=>row.id),[worker.id,peer.id]);
  assert.deepEqual(openings(final),[1,1]);
  assert.equal(cold.records.filter(row=>row.kind===routeKind&&row.committed).length,1);
  assert.deepEqual(cold.faults,[]);
 }finally{
  release();
  try{await cold.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports?.port1.close();ports?.port2.close();
  }
 }
});

for(const kind of [14,16])for(const nextKind of ['initial-idle-body','idle-cycle'])for(const loss of ['hold first','preparer first'])test(
 `a cold acquired ${kind===14?'Task14':'Carry16'} and both gates survive terminal loss with ${nextKind==='idle-cycle'?'Idle21':'Idle20'} READY held (${loss})`,{timeout:45000},async()=>{
 const carry=kind===16,clockField=carry?'nativeConsequence':'nativeStart',routeKind=carry?'task-consequence':'task-start';
 const acquiredIdle=nextKind==='idle-cycle';
 const {saved,worker,peer,crop}=await saveWorkerRouteAtOpeningGateWithIdlePeer(carry);
 const options=savedNativeAuthorityOptions(serialize(saved.state)),at=saved.state.elapsed;
 let ready,release,replacement,movingDraw,attached=false;
 const waiting=new Promise(resolve=>release=resolve),ports=new MessageChannel();
 const cold=await nativeProductionAuthority(saved.state,{...options,onReady(record){
  if(record.kind==='initial-idle-body')movingDraw=cold.host.inspect().nativeRouteFrame;
  if(record.kind===nextKind&&!ready){ready=record;return waiting;}
 }});
 try{
  await untilProduction(cold,()=>ready);
  const cut=cold.snapshot(),before=cold.host.inspect().nativeRouteFrame;
  const movingFrame=acquiredIdle?movingDraw:before;
  const priorRoute=movingFrame.bindings.find(row=>row[clockField]),originalTicket=ready.resources.worldBoundary.ticket;
  const priorIdle=before.bindings.find(row=>row.nativeInitialIdleBody);
  const ids=[1000000,1000001],opening=gateOpenings(saved.state);
  assert.deepEqual(cut.workers.map(row=>row.nativeRouteAdmission),[carry?'native-delivery':'native-task',acquiredIdle?'native-idle':'pending-idle-resources']);
  assert.equal(!!priorIdle,acquiredIdle);
  assert.equal(cut.elapsed,at);
  assert.deepEqual(gateOpenings(cut),opening);
  assert.deepEqual(cut.crates,saved.state.crates);
  assert.deepEqual(cut.ledger,saved.state.ledger);
  assert.equal(priorRoute.relativeTime,0);
  const gateIds=movingFrame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId);
  assert.deepEqual([...gateIds].sort((a,b)=>a-b),ids);
  if(loss==='preparer first'){
   cold.retireResourceEndpoint();release();
   await untilProduction(cold,()=>!cold.authority.nativeIntentProductionStatus().active);
  }
  const holding=cold.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(loss==='hold first'){cold.retireResourceEndpoint();release();}
  cold.gpu.device.destroy();
  const hold=await holding;
  const retired=await cold.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(retired.terminal&&retired.callbacksSettled);
  assert.equal(ready.committed,false);
  await assert.rejects(ready.packet.presented);
  const route=await cold.authority.terminalWorkerRoute();
  const peerId=Number(peer.id.slice(7));
  const movingMember={kind,actorId:Number(worker.id.slice(7))};
  assert.deepEqual(route,acquiredIdle?{version:2,members:[movingMember,{kind:20,actorId:peerId}]}:
    {version:2,pendingWorkers:true,members:[movingMember]});
  replacement=await drawFixture({capabilities:{nativeTaskStartVersion:1,nativeInitialIdleBodyVersion:1,nativeIdleCycleVersion:1,
   nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,nativeTaskConsequenceVersion:1,nativeTaskSettlementVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await cold.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {client,host,gpu}=replacement,{worldBoundary,pendingWorkers,members}=source;
  const {binding}=source.members[0].execution,ref=binding.reference,epoch=ref.worldBoundary.effectiveTime;
  assert.deepEqual(worldBoundary,before.worldBoundary);
  assert.deepEqual(binding.preparedReference,priorRoute[clockField]);
  const idle=members[1]?.execution.binding;
  if(acquiredIdle){
   assert.deepEqual(idle.preparedReference,priorIdle.nativeInitialIdleBody);
   assert.equal(idle.reference.actorId,peerId);
   assert.notEqual(idle.reference.bodyId,ref.bodyId);
  }else{
   assert.equal(pendingWorkers.version,2);
   assert.equal(pendingWorkers.idle.actorId,peerId);
   assert.notEqual(pendingWorkers.idle.bodyId,ref.bodyId);
   assert.deepEqual(pendingWorkers.gates.map(row=>row.opening),opening);
  }
  function group(fields){
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{semantic:'relative',byteOffset:0,epoch,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),...fields});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const routeClock=group({[clockField]:ref}),motors=gateIds.map(gateId=>group({nativeGate:{gateId,worldBoundary:ref.worldBoundary}}));
  const routeIdlePhase=group({[clockField]:ref,semantic:'origin-modulo',period:3.8,resourceEnd:undefined});
  const foreign={...ref,worldBoundary:{...ref.worldBoundary,ticket:ref.worldBoundary.ticket+100}};
  const otherIdlePhase=group({[clockField]:foreign,semantic:'origin-modulo',period:3.8,resourceEnd:undefined});
  const frame=(proof,groups)=>replacement.frame(0,{nativeWorldBoundary:worldBoundary,recoveredPendingWorkers:proof,
    clock:{...cold.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},groups);
  const stationary=idle?group({nativeInitialIdleBody:idle.reference,epoch:idle.reference.worldBoundary.effectiveTime,resourceEnd:undefined}):null;
  const sentBefore=gpu.canvasSubmissions.length;
  const mutated=structuredClone(pendingWorkers);
  if(mutated)mutated.idle.pose.x+=.125;
  const rejected=acquiredIdle?[[undefined,[routeClock,...motors]],[undefined,[stationary,...motors]],[undefined,[routeClock,stationary,motors[0]]]]:
   [[undefined,[routeClock,...motors]],[mutated,[routeClock,...motors]],
    [pendingWorkers,[routeIdlePhase,...motors]],[pendingWorkers,[routeClock,motors[0]]],
    [pendingWorkers,[routeClock,...motors,otherIdlePhase]]];
  for(const [proof,groups] of rejected){
   await assert.rejects(frame(proof,groups),/Replacement requires its bound worker clock/);
  }
  assert.equal(gpu.canvasSubmissions.length,sentBefore);
  const drawing=frame(pendingWorkers,[routeClock,...motors,routeIdlePhase,...(stationary?[stationary]:[])]);drawing.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(cold.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  host.present();await drawing;
  const receipt=await cold.authority.checkHeldDraw(30,hold,route);
  assert.deepEqual(receipt.pendingWorkers??null,pendingWorkers??null);
  assert.deepEqual(receipt.members[0][clockField],ref);
  assert.equal(receipt.members[0].relativeTime,priorRoute.relativeTime);
  assert.deepEqual(receipt.members[0].nativeGates.map(gate=>[gate.nativeGate.gateId,gate.gateElapsed]),gateIds.map(id=>[id,at]));
  assert.equal(captureNativeRoutePickFrame(host.inspect())[carry?'getConsequenceTime':'getStartTime'](ref,epoch),at);
  if(acquiredIdle){
   assert.deepEqual(receipt.members[1].nativeInitialIdleBody,idle.reference);
   assert.equal(receipt.members[1].relativeTime,priorIdle.relativeTime);
   assert.equal(captureNativeRoutePickFrame(host.inspect()).getInitialIdleBodyElapsed(idle.reference),priorIdle.relativeTime);
  }
  await cold.attachRecoveredResources(replacement,carry?{carryGateGroups:motors}:undefined);attached=true;
  cold.authority.resumeNativeIntentProduction(hold);
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  const next=cold.records.filter(row=>row.kind===nextKind&&row.committed);
  assert.equal(next.length,1);
  assert.notEqual(next[0].resources.worldBoundary.ticket,originalTicket);
  assert.deepEqual(next[0].resources.sourceRequest,ready.resources.sourceRequest);
  if(acquiredIdle){
   assert.deepEqual(next[0].resources.nativeIdleCycle.sourceBody,idle);
   assert.equal(cold.records.filter(row=>row.kind==='initial-idle-body'&&row.committed).length,1);
  }
  let final,delivery;
  for(let i=0;i<470;i++){
   cold.advance(.05);await cold.present();final=cold.snapshot();
   delivery=final.events.find(row=>row.type==='CrateDelivered');if(delivery)break;
  }
  assert.equal(delivery?.workerId,worker.id);
  assert.equal(final.crates.find(row=>row.id===delivery.targetId)?.sourcePlantId,crop.id);
  assert.deepEqual(final.ledger.entries,{...saved.state.ledger.entries,[`deliver:${delivery.targetId}`]:{n:'14',d:'1'}});
  assert.equal(cold.records.filter(row=>row.kind===routeKind&&row.committed).length,1);
  if(carry)assert.equal(delivery.targetId,saved.state.workers[0].crateId);
  assert.deepEqual(cold.faults,[]);
 }finally{
  release();
  try{await cold.close();}finally{
   if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
   ports.port1.close();ports.port2.close();
  }
 }
});

for(const variant of ['open','opening','turned','opening removal'])test(`a public Carry16 checkpoint restores the same cargo with ${{open:'both gates open',opening:'a gate opening',turned:'a separate saved heading','opening removal':'a moving gate removed before settlement'}[variant]}`, {timeout:45000}, async()=>{
 const removeCarryGate=variant==='opening removal',movingGate=removeCarryGate||variant==='opening';
 const {state,crop,chunkKeys}=gatedHarvest({gatesOnReturnOnly:movingGate});
 const navigationView={bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}};
 const live=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 const openings=snapshot=>snapshot.structures.filter(row=>row.gate).map(row=>row.gateOpen);
 let saved,original;
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert(live.command({kind:'harvest',id:'gated-cold-carry-harvest',targetId:crop.id}).value);
  for(let i=0;i<400;i++){
   live.advance(.05);await live.present();
   const frame=live.host.inspect().nativeRouteFrame;
   const owner=frame?.bindings.find(row=>row.nativeConsequence);
   const current=live.snapshot();
   if(!owner||current.elapsed<=owner.executionEpoch||current.workers[0].nativeRouteAdmission!=='native-delivery')continue;
   // Capture the authored mid-opening boundary from the authority; the body
   // may have just drawn its acquisition pose at a later causal clock.
   const [inner,outer]=openings(current);
   const atSavedOpening=movingGate?inner===0&&Math.abs(outer-1/6)<1e-10:inner===1&&outer===1;
   if(!atSavedOpening)continue;
   live.command({kind:'setNavigationView',view:navigationView});
   const result=live.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   saved=prepareWorkerCheckpoint(result,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   original=owner.nativeConsequence;
   break;
  }
  assert(saved?.saved);
 }finally{await live.close();}

 const [worker]=saved.state.workers;
 // Exercise a restored body facing away from the newly planned first leg.
 if(variant==='turned')worker.heading=-1.375;
 const snapshot=serialize(saved.state),options=savedNativeAuthorityOptions(snapshot);
 const savedOpenings=openings(saved.state);
 if(movingGate){assert.equal(savedOpenings[0],0);assert(Math.abs(savedOpenings[1]-1/6)<1e-10);}
 else assert.deepEqual(savedOpenings,[1,1]);
 assert.deepEqual(options.navigationView,navigationView);
 const forged=structuredClone(saved.state);
 forged.workers[0].deliveryApproach.x+=.5;
 await assert.rejects(nativeProductionAuthority(forged,options),/Saved delivery destination differs/);
 let release,ready,acquired,committed,carryGraphics,carryPart,removalPart,removalReceipt;
 const retained=new Promise(resolve=>release=resolve);
 const cold=await nativeProductionAuthority(saved.state,{...options,onPrepare(record){
  if(removeCarryGate&&record.kind==='barrier-addition')record.retainCarry={removedGateId:1000001};
 },onReady(record){
  if(record.kind==='task-consequence'&&!ready){ready=record;return retained;}
 },onCommit(_record,data){
  if(data.nativeTaskConsequenceBinding&&!acquired){acquired=data.nativeTaskConsequenceBinding;committed=data.resources;}
  if(removeCarryGate&&data.nativeBarrierAdditionBinding)removalReceipt=data.nativeBarrierAdditionBinding;
  if(removeCarryGate&&data.nativeTaskSettlementBinding)assert(removalPart,'Settlement requires its Carry removal participant');
 }});
 try{
  await untilProduction(cold,()=>ready);
  const ref=ready.resources.nativeConsequence,p=ref.sourceRestore.pose;
  assert.equal(ref.sourceAction,undefined);
  assert.notEqual(ref.worldBoundary.authorityEpoch,original.worldBoundary.authorityEpoch);
  assert.deepEqual(ref.destination,original.destination);
  assert.deepEqual(ready.resources.gates.map(g=>g.gateId),[1000001,1000000]);
  assert.deepEqual(ready.resources.gates.map(g=>g.rows[1]),savedOpenings.slice().reverse());
  if(movingGate){
   const [outer,inner]=ready.resources.gates;
   assert.equal(outer.rows[0],saved.state.elapsed);
   assert(Math.abs(outer.rows[2]-outer.rows[0]-.5)<1e-10);
   assert.equal(outer.rows[3],1);
   assert(inner.rows[2]>outer.rows[2]);
   assert.equal(inner.rows[3],0);
  }
  for(const field of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(p[field],worker[field]);
  assert.equal(p.yaw,worker.heading);
  const before=cold.snapshot();
  assert.equal(before.workers[0].nativeRouteAdmission,'pending-delivery-resources');
  assert.deepEqual(before.crates,saved.state.crates);
  assert.deepEqual(openings(before),savedOpenings);
  let startBake,finishBake,finishWalk;
  const bakeStarted=new Promise(resolve=>startBake=resolve),bakeHeld=new Promise(resolve=>finishBake=resolve);
  const walkHeld=new Promise(resolve=>finishWalk=resolve);
  const graphics=await nativeWorkerGraphicsFixture({...nativeIdleCycleGameFixture({peer:false}),
   state:before,worker:before.workers[0],actor:worker.id},{idle:removeCarryGate,coldWalk:movingGate,
   beforeBake(clip){if(movingGate&&clip==='Walk_Skip')return walkHeld;},beforeCarryAdmission(){startBake();return bakeHeld;}});
  try{
   await bakeStarted;
   const rig=graphics.roster.get(worker.id),support=graphics.terrain.prepareNativeTaskConsequenceProposal(ready.resources,{terrainManifest:graphics.manifest});
   assert(support?.valid());
   if(variant==='turned'){
    const table=prepareNativeTaskConsequenceGpuTable(support);
    const firstInterval=table.data[20];
    assert(firstInterval>0);
    const origin=sampleNativeRouteGpuTableRelative(table,0),interior=sampleNativeRouteGpuTableRelative(table,Math.fround(firstInterval/2));
    assert.equal(origin.yaw,Math.fround(worker.heading));
    assert.equal(interior.yaw,Math.fround(ready.resources.rows[5]));
    assert.notEqual(origin.yaw,interior.yaw);
    const forged=structuredClone(ready.resources);
    forged.rows[10]+=.125;
    assert.throws(()=>copyNativeTaskConsequenceProposal(forged),/saved pose/);
   }
   assert.equal(rig.hasBakedCarrying(),false);
   let completed=false;
   const proposal=graphics.roster.prepareNativeTaskConsequenceProposal(support,{getPickTime:graphics.getPickTime});
   void proposal.then(()=>completed=true,()=>completed=true);
   await new Promise(resolve=>setImmediate(resolve));
   try{if(completed)await proposal;assert.equal(completed,false);}
   finally{finishBake();}
   let timer;
   const waitingForWalk=Symbol();
   let part;
   try{part=movingGate?await Promise.race([proposal,new Promise(resolve=>{timer=setTimeout(resolve,2000,waitingForWalk);})]):await proposal;}
   finally{clearTimeout(timer);}
   assert.notEqual(part,waitingForWalk,'A blocked Walking bake must not delay preparing the restored Carry');
   assert(part.valid());
   assert.equal(graphics.carries,1);
   assert.equal(graphics.roster.get(worker.id),rig);
   assert.equal(part.request.options.include.filter(mesh=>Number.isInteger(mesh._wgWalkAttachmentIndex)).length,9);
   if(removeCarryGate){carryGraphics=graphics;carryPart=part;part.activate();}else assert(part.cancel());
   assert.deepEqual(graphics.errors,[]);
  }finally{finishBake();finishWalk();if(!carryGraphics)graphics.close();}
  for(let i=0;i<4;i++){cold.advance(.05);await cold.present();}
  const waiting=cold.snapshot();
  assert(waiting.elapsed>before.elapsed);
  assert.deepEqual(waiting.workers,before.workers);
  assert.deepEqual(waiting.crates,before.crates);
  assert.deepEqual(waiting.ledger,before.ledger);
  assert.deepEqual(openings(waiting),savedOpenings);
  assert.equal(acquired,undefined);
  release();await untilProduction(cold,()=>acquired);
  assert(acquired.reference.worldBoundary.effectiveTime>=waiting.elapsed);
  assert.deepEqual(acquired.reference.sourceRestore,ref.sourceRestore);
  const carry=cold.records.find(row=>row.kind==='task-consequence'&&row.committed);
  await untilProduction(cold,()=>cold.host.inspect().nativeRouteFrame?.bindings.some(row=>row.nativeConsequence));
  await carry.packet.presented;
  const frame=cold.host.inspect().nativeRouteFrame;
  const cargo=frame.bindings.find(row=>row.nativeConsequence),motors=frame.bindings.filter(row=>row.nativeGate);
  assert.equal(cargo.relativeTime,0);
  assert.deepEqual(motors.map(row=>row.nativeGate.gateId),[1000001,1000000]);
  assert(motors.every(row=>row.elapsed===cargo.elapsed));
  if(removeCarryGate){
   carryPart.finalize({nativeTaskConsequenceBinding:acquired,resources:committed});
   const syncGraphics=()=>{Object.assign(carryGraphics.state,cold.snapshot());carryGraphics.state.workers=carryGraphics.state.workers.filter(w=>w.id===worker.id);carryGraphics.roster.sync();};
   syncGraphics();
   const gate='structure-1000001',command={kind:'removeWall',id:'restored-carry-gate-removal',targetId:gate};
   const wait=async promise=>{let settled=false;void promise.then(()=>settled=true,()=>settled=true);await untilProduction(cold,()=>settled,{publish:false});return promise;};
   const coordinator=carryRemovalCoordinator({admission:{prepareManyAndPublish(){throw Error('Use batch tickets');},prepareTicket:async()=>({valid:()=>true})}});
   const signal=new AbortController().signal;
   try{
    await wait(cold.authority.prepareNativeStructureCommand(command));
    const ref=cold.records.findLast(row=>row.kind==='barrier-addition').resources.nativeBarrierAddition;
    const owner=ref.removal.retainedDeliveries[0];
    assert.throws(()=>carryGraphics.roster.prepareNativeGateRemovalRoutes({...ref,removal:{...ref.removal,retainedDeliveries:[{...owner,generation:owner.generation+1}]}},{signal}),/matching Carry rig/);
    const cancelled=carryGraphics.roster.prepareNativeGateRemovalRoutes(ref,{signal});
    const cancelledBatch=await coordinator.prepareBatch([],{signal,scene:carryGraphics.scene,dependents:cancelled});
    cancelledBatch.abort();assert.equal(cancelledBatch.valid(),false);
    let captured=false;
    const parts=carryGraphics.roster.prepareNativeGateRemovalRoutes(ref,{signal}),batch=await coordinator.prepareBatch([],{signal,scene:carryGraphics.scene,dependents:parts});
    const root=carryGraphics.roster.get(worker.id).root,meshes=[];
    root.traverse(mesh=>{if(mesh.isMesh&&mesh.visible)meshes.push({mesh,material:mesh.material});});
    batch.capturePresentation(()=>{captured=true;assert.equal(root.visible,true);assert(meshes.every(row=>row.mesh.material===row.material));});
    assert(captured);
    const result=await wait(cold.structureCommand(command));assert(result.value,result.rejection);
    for(const part of parts)part.acceptNativeBarrierBinding(removalReceipt);
    assert(batch.commit());removalPart=parts[0];
    assert.equal(carryGraphics.roster.get(worker.id).root,root);
    assert(meshes.every(row=>row.mesh.material===row.material));
    await wait(cold.authority.finishNativeStructureCommand(command));
    await cold.present();syncGraphics();
   }finally{coordinator.dispose();}
  }
  if(variant==='turned'){
   const replacement=await nativeWorkerGraphicsFixture({...nativeIdleCycleGameFixture({peer:false}),
    state:before,worker:before.workers[0],actor:worker.id});
   let motion;
   try{
    const support=replacement.terrain.prepareNativeRoute(committed.presentation,{terrainManifest:replacement.manifest});
    motion=createRecoveredWorkerRouteGpuMotion({actorId:worker.id,resources:committed,support});
    const at=acquired.reference.worldBoundary.effectiveTime;
    assert.equal(motion.sample(at).yaw,Math.fround(worker.heading));
    assert.equal(motion.sample(at+.01).yaw,Math.fround(committed.presentation.rows[5]));
   }finally{motion?.dispose();replacement.close();}
  }
  let final,lastCarrying=cold.snapshot();
  for(let i=0;i<400;i++){
   cold.advance(.05);await cold.present();final=cold.snapshot();
   if(final.workers[0].status==='carrying'&&final.workers[0].crateId===worker.crateId)lastCarrying=final;
   if(final.events.some(row=>row.type==='CrateDelivered'))break;
  }
  const deliveries=final.events.filter(row=>row.type==='CrateDelivered');
  assert.deepEqual(deliveries.map(row=>row.targetId),[worker.crateId]);
  assert.equal(final.events.filter(row=>row.type==='CropPicked').length,before.events.filter(row=>row.type==='CropPicked').length);
  assert.deepEqual(final.ledger.entries,{...before.ledger.entries,...(removeCarryGate?{'restored-carry-gate-removal':{n:'10',d:'1'}}:{}),[`deliver:${worker.crateId}`]:{n:'14',d:'1'}});
  assert.equal(cold.records.filter(row=>row.kind==='task-consequence'&&row.committed).length,1);
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='task-settlement'&&row.committed));
  const settlement=cold.records.find(row=>row.kind==='task-settlement'&&row.committed);
  if(removeCarryGate){
   const resources=settlement.resources,source=resources.nativeSettlement.sourceCarry;
   assert.deepEqual(source.gateIds,[1000000]);
   Object.assign(carryGraphics.state,lastCarrying);
   carryGraphics.roster.sync();
   const support=carryGraphics.terrain.prepareNativeTaskSettlement(resources.nativeSettlement,{terrainManifest:carryGraphics.manifest});
   const part=await carryGraphics.roster.prepareNativeTaskSettlementProposal(support,{getPickAge:()=>0});
   assert.deepEqual(part.retainedGatePresentations.map(row=>row.gateId),source.gateIds);
   assert(part.cancel());
  }
  await cold.present();await settlement.packet.presented;
  assert(cold.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeSettlement?.crateId===ref.crateId));
  assert.deepEqual(cold.faults,[]);
 }finally{release();carryGraphics?.close();await cold.close();}
});

for(const ordering of ['same cut','retimed READY','cancel then retry','forged body','missing Carry clock','Draw loss after GO',
 'Draw loss after GO before first submit',...pendingRemovalLoss])test('retained Carry gate removal '+ordering, {timeout:45000}, async t=>{
 const {state,crop,chunkKeys}=gatedHarvest({gatesOnReturnOnly:true});
 const removedGateId=1000001,retainedGateId=1000000,gateId='structure-'+removedGateId;
 let removalRecord,carryProof,holdReady=ordering==='Draw loss before READY';
 const world=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,
  onPrepare(record){
   if(record.kind==='barrier-addition'){
    removalRecord=record;
    record.retainCarry={removedGateId,forgeBody:ordering==='forged body',omitClock:ordering==='missing Carry clock'};
   }
  },
  onReady(record,{signal}){
   if(record.kind==='barrier-addition'&&holdReady)return new Promise((_,reject)=>{
    const abort=()=>reject(new DOMException('Unsent removal READY cancelled','AbortError'));
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   });
  },
  onCommit(record,receipt){
   if(record.kind==='task-consequence')carryProof=receipt.nativeTaskConsequenceBinding;
   if(record.kind==='barrier-addition')record.committedBoundary=receipt.worldBoundary;
  }
 });
 let finalHost=world.host,replacementPorts;
 const settle=async promise=>{
  let done=false;
  promise.then(()=>{done=true;},()=>{done=true;});
  await untilProduction(world,()=>done,{publish:false});
  return promise;
 };
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert.equal(world.command({kind:'harvest',id:'carry-remove-gate-harvest',targetId:crop.id}).value,true);
  let cut,priorFrame,opening;
  for(let i=0;i<400&&!cut;i++){
   const snapshot=world.advance(.05);
   await world.present();
   const candidate=snapshot.structures.find(item=>item.id===gateId).gateOpen, frame=world.host.inspect().nativeRouteFrame;
   if(snapshot.workers[0].nativeRouteAdmission==='native-delivery'&&candidate>0&&candidate<1&&
      frame?.bindings.some(row=>row.nativeConsequence&&row.relativeTime>0)){
    cut=snapshot;opening=candidate;priorFrame=frame;
   }
  }
  assert(cut,'Must start from an acquired Carry with its gate opening');
  const carry=priorFrame.bindings.find(row=>row.nativeConsequence),crateId='crate-'+carry.nativeConsequence.crateId;
  assert.equal(cut.workers[0].crateId,crateId);
  assert.deepEqual(carryProof.gateIds,[removedGateId,retainedGateId]);
  const command={kind:'removeWall',id:'carry-remove-moving-gate',targetId:gateId};
  if(ordering==='forged body'||ordering==='missing Carry clock'){
   await assert.rejects(settle(world.authority.prepareNativeStructureCommand(command)),/Native gate removal lacks its exact Carry clock/);
   assert.equal(removalRecord.committed,false);
   const unchanged=world.snapshot();
   assert.deepEqual(unchanged.structures,cut.structures);
   assert.deepEqual(unchanged.workers,cut.workers);
   assert.deepEqual(unchanged.crates,cut.crates);
   assert.deepEqual(unchanged.ledger,cut.ledger);
   return;
  }
  let expected=carry;
  if(pendingRemovalLoss.includes(ordering)){
   const preparing=world.authority.prepareNativeStructureCommand(command);
   preparing.catch(()=>{});
   if(holdReady)await untilProduction(world,()=>removalRecord?.packet,{publish:false});
   else await settle(preparing);
   const unconsumed=removalRecord,abandoned=assert.rejects(unconsumed.packet.presented);
   cut=world.advance(.05);await world.present();
   expected=world.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeConsequence&&row.semantic==='relative');
   assert(expected.relativeTime>carry.relativeTime);
   const hold=await loseDrawBeforeGateRemoval(world,command,preparing,ordering);
   await abandoned;
   assert.equal(unconsumed.committed,false);
   const unchanged=world.snapshot();
   for(const name of ['structures','workers','crates','ledger'])assert.deepEqual(unchanged[name],cut[name]);
   assert.equal(unchanged.events.some(event=>event.type==='WallRemoved'&&event.targetId===gateId),false);
   if(!holdReady)await world.authority.finishNativeStructureCommand(command);
   assert.equal(world.authority.nativeIntentProductionStatus().phase,'suspended');
   ({host:finalHost,ports:replacementPorts}=await recoverBeforeRetainedGateRemoval(world,hold,{kind:16,acquired:carryProof,at:cut.elapsed}));
   holdReady=false;
   assert.equal(finalHost.inspect().nativeRouteFrame.bindings.find(row=>row.nativeConsequence).relativeTime,expected.relativeTime);
   await settle(world.authority.prepareNativeStructureCommand(command));
   assert(removalRecord.resources.worldBoundary.ticket>unconsumed.resources.worldBoundary.ticket);
  }else await settle(world.authority.prepareNativeStructureCommand(command));
  const {actorId,bodyId,expectedRouteHandle}=carryProof.reference;
  assert.deepEqual(removalRecord.resources.nativeBarrierAddition.removal.retainedDeliveries,[{
   actorId,bodyId,assignmentSequence:carryProof.assignmentSequence,slot:expectedRouteHandle.slot,generation:expectedRouteHandle.generation
  }]);
  assert(removalRecord,'Existing kind2 must be prepared while Carry retains its identity');
  assert.equal(removalRecord.committed,false);
  const held=world.snapshot();
  assert.deepEqual(held.structures,cut.structures);
  assert.deepEqual(held.workers,cut.workers);
  assert.deepEqual(held.crates,cut.crates);
  assert.deepEqual(held.ledger,cut.ledger);
  if(ordering==='cancel then retry'){
   const cancelled=removalRecord;
   await settle(world.authority.finishNativeStructureCommand(command));
   assert(cancelled.aborted);
   assert.equal(cancelled.committed,false);
   assert.deepEqual(world.snapshot().structures,cut.structures);
   assert.deepEqual(world.snapshot().workers,cut.workers);
   assert.deepEqual(world.snapshot().ledger,cut.ledger);
   await settle(world.authority.prepareNativeStructureCommand(command));
   assert.notEqual(removalRecord,cancelled);
  }
  if(ordering==='retimed READY'){
   cut=world.advance(.05);await world.present();
   expected=world.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeConsequence);
   assert(expected.relativeTime>carry.relativeTime);
  }
  const beforeFirstSubmit=ordering==='Draw loss after GO before first submit',oldFrame=finalHost.inspect().nativeRouteFrame;
  const removing=world.structureCommand(command);
  const removed=await (beforeFirstSubmit?removing:settle(removing)).catch(error=>{
   t.diagnostic(JSON.stringify({errors:world.host.inspect().errors,faults:world.faults}));
   throw error;
  });
  assert.equal(removed.value,true,removed.rejection);
  if(beforeFirstSubmit){
   await world.authority.finishNativeStructureCommand(command);
   await flush();await new Promise(resolve=>setImmediate(resolve));await world.host.idle();
   assert.equal(world.host.inspect().nativeRouteFrame.sequence,oldFrame.sequence);
   assert.deepEqual(world.host.inspect().nativeRouteFrame.worldBoundary,oldFrame.worldBoundary);
   const {committedBoundary,resources,packet}=removalRecord;
   assert(committedBoundary.ticket>oldFrame.worldBoundary.ticket);
   assert.equal(committedBoundary.effectiveTime,removed.elapsed);
   const abandoned=assert.rejects(packet.presented);
   ({host:finalHost,ports:replacementPorts}=await recoverAfterRetainedGateRemoval(world,{kind:16,acquired:carryProof,
    removal:resources.nativeBarrierAddition.removal,boundary:committedBoundary,at:removed.elapsed,age:expected.relativeTime}));
   await abandoned;
  }else{
   await settle(world.authority.finishNativeStructureCommand(command));
   await world.present();
  }
  const after=world.snapshot(),frame=finalHost.inspect().nativeRouteFrame;
  assert.deepEqual(after.workers,cut.workers);
  assert.deepEqual(after.crates,cut.crates);
  assert.equal(after.workers[0].nativeRouteAdmission,'native-delivery');
  assert.equal(after.structures.some(row=>row.id===gateId),false);
  assert.equal(after.structures.some(row=>row.id==='structure-'+retainedGateId),true);
  assert.equal(removed.events.filter(event=>event.type==='WallRemoved').length,1);
  assert.deepEqual(after.ledger.entries[command.id],{n:'10',d:'1'});
  assert.equal(removalRecord.committed,true);
  assert.equal(frame.worldBoundary.ticket>priorFrame.worldBoundary.ticket,true);
  const current=frame.bindings.find(row=>row.nativeConsequence);
  assert.deepEqual(current.nativeConsequence,finalHost===world.host?carry.nativeConsequence:carryProof.reference);
  assert.equal(current.executionEpoch,carry.executionEpoch);
  assert.equal(current.relativeTime,expected.relativeTime);
  assert.equal(frame.bindings.some(row=>row.nativeGate?.gateId===removedGateId),false);
  assert.equal(frame.bindings.some(row=>row.nativeGate?.gateId===retainedGateId),true);
  assert.deepEqual(world.faults,[]);
  t.diagnostic(JSON.stringify({opening,era:current.executionEpoch,body:carry.nativeConsequence.bodyId,crateId,
   at:cut.elapsed,age:current.relativeTime,ticket:frame.worldBoundary.ticket,removed:removalRecord.resources.nativeBarrierAddition.removal}));
  if(ordering==='same cut'){
   const count=world.gpu.canvasSubmissions.length;
   await assert.rejects(world.drawRetiredCarryMotor(removedGateId,cut.elapsed,frame.worldBoundary),
    {code:'remote-frame-native-route-obsolete'});
   assert.equal(world.gpu.canvasSubmissions.length,count);
   assert.deepEqual(world.host.inspect().errors,[]);
   world.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
   const snapshot=world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   assert(saved.saved);
   assert.equal(saved.state.structures.some(row=>row.id===gateId),false);
   const restored=await nativeProductionAuthority(saved.state,savedNativeAuthorityOptions(serialize(saved.state)));
   try{
    await untilProduction(restored,()=>restored.records.some(row=>row.kind==='task-consequence'&&row.committed));
    const reacquired=restored.records.find(row=>row.kind==='task-consequence'&&row.committed);
    const source=reacquired.resources.nativeConsequence.sourceRestore;
    assert.equal(source.crateId,carry.nativeConsequence.crateId);
    for(const field of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(source.pose[field],after.workers[0][field]);
    assert.deepEqual(reacquired.resources.gates.map(row=>row.gateId),[retainedGateId]);
    await restored.present();await reacquired.packet.presented;
    const coldFrame=restored.host.inspect().nativeRouteFrame;
    assert.equal(coldFrame.bindings.find(row=>row.nativeConsequence).relativeTime,0);
    assert.deepEqual(coldFrame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),[retainedGateId]);
    assert.deepEqual(restored.faults,[]);
   }finally{await restored.close();}
  }
  if(ordering==='Draw loss after GO'){
   ({host:finalHost,ports:replacementPorts}=await recoverAfterRetainedGateRemoval(world,{kind:16,acquired:carryProof,
    removal:removalRecord.resources.nativeBarrierAddition.removal,boundary:frame.worldBoundary,at:after.elapsed,age:current.relativeTime}));
  }
  let moved=after;
  for(let i=0;i<20&&moved.workers[0].x===after.workers[0].x&&moved.workers[0].z===after.workers[0].z;i++){moved=world.advance(.05);await world.present();}
  assert.notDeepEqual([moved.workers[0].x,moved.workers[0].z],[after.workers[0].x,after.workers[0].z]);
  assert.equal(moved.workers[0].crateId,crateId);
  let delivered;
  for(let i=0;i<400&&!delivered;i++){
   const snapshot=world.advance(.05);
   await world.present();
   if(world.faults.length)t.diagnostic(JSON.stringify({faults:world.faults,draw:finalHost.inspect().errors,
    pendingSettlement:world.records.filter(row=>row.kind==='task-settlement').map(row=>row.resources.nativeSettlement.sourceCarry.gateIds)}));
   assert.deepEqual(world.faults,[]);
   if(snapshot.crates.find(crate=>crate.id===crateId)?.delivered)delivered=snapshot;
  }
  assert(delivered,'Carry must settle the original crate');
  assert.equal(delivered.events.filter(row=>row.type==='CrateDelivered'&&row.targetId===crateId).length,1);
  assert.deepEqual(delivered.ledger.entries['deliver:'+crateId],{n:'14',d:'1'});
  t.diagnostic(JSON.stringify({deliveredAt:delivered.elapsed,crateId}));
 }finally{await world.close();replacementPorts?.port1.close();replacementPorts?.port2.close();}
});
