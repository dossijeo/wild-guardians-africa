import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {nativeFarmIdlePhaseOffset,nativeIdleCyclePhaseOffset} from '../src/rendering/native-farm-idle-phase.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';
import {plant} from '../src/simulation/game.js';
import {copyNativeRecoveryGroup,copyNativeRuinMotors,nativeOrdinaryRecoveryKinds,nativeRecoveryCovers,nativeWorkerRouteRecoveryProfile,recoveredCropWaveFinishedBodies,recoveredGateRemovalReference,recoveredSharedWorkerGate,requiresStationaryCropWaveProof} from '../src/world/native-worker-route-recovery.js';
import {sameNativeWorldBoundary} from '../src/world/native-world-boundary.js';
import {barrierRuinAnimalMotion} from '../src/world/native-barrier-addition.js';
import {recoveredWallRepairs} from '../src/world/restored-wall-repair-reference.js';
import {nativeIdleCycleBodyState} from '../src/world/native-idle-cycle-body-source.js';
import {nativeTaskActionActor,nativeTaskActionRemainingDuration} from '../src/world/native-task-action-presentation.js';
import {nativeTaskActionProjectionMatches} from '../src/world/native-task-action-attestation.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {centerServicePoint} from '../src/world/centers.js';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';

async function assertRecoveredSurfaceWaitsForGates(source,homeBoundary,ids){
 const surface=readFileSync(new URL('../src/rendering/webgpu-world-surface.js',import.meta.url),'utf8');
 const extract=(start,end)=>{
  const from=surface.indexOf(start),to=surface.indexOf(end,from);
  assert(from>=0&&to>from);return surface.slice(from,to);
 };
 const code=extract('  const nativePublicationWaiters','  const nativeFrameState')+
  extract('  let firstReplacementFrame','  function remoteClockLease');
 for(const outcome of ['ready','replaced','cancelled']){
  const signal=new AbortController(),ready=new Set(),installed=[];
  let replacement=false;
  const deps={copyNativeRuinMotors,nativeOrdinaryRecoveryKinds,nativeRecoveryCovers,nativeWorkerRouteRecoveryProfile,
   recoveredCropWaveFinishedBodies,recoveredGateRemovalReference,recoveredSharedWorkerGate,requiresStationaryCropWaveProof,sameNativeWorldBoundary,recoveredWallRepairs,barrierRuinAnimalMotion,
   recoveryHold:source.holdId,state:{elapsed:source.members[0].execution.executedThrough},stream:{status:()=>({sequence:source.publicationSequence})},
   remoteGpu:{requiredNativeWorldBoundary:()=>source.worldBoundary},
   settlements:{nativeGatePreparationReadiness({gates}){
    assert.deepEqual(gates.map(gate=>gate.gateId),ids);
    assert(gates.every(gate=>sameNativeWorldBoundary(gate.worldBoundary,homeBoundary)));
    return ()=>{if(replacement)throw new DOMException('Native gate preparation owner changed','AbortError');return gates.every(gate=>ready.has(gate.gateId));};
   }},
   terrainSupport:{prepareNativeIdleCycle:()=>({valid:()=>true})},
   workers:{prepareRecoveredWorkerRoute(){installed.push(18);},prepareRecoveredIdleCycle(){installed.push(21);},
    recoveredIdleCycleCurrent:()=>true,nativeRouteCurrent:()=>true},
   admitRecoveredNativeWorld:async boundary=>{installed.push('frame');return boundary;},onPresentationReady(){}
  };
  const start=new Function(...Object.keys(deps),`let closed=false,observedTerrain=null,timelineRecovering=true,preparedNativeWorldBoundary=null,
    nativeRoutePreparations=0,nativeWorldFrameAdmission=null,nativeRouteResourceRevision=0,nativeRouteRejected=false;
   ${code}\nreturn {prepareRecoveredWorkerRoute,wakeNativePublications,firstFrame:()=>firstReplacementFrame};`);
  const api=start(...Object.values(deps)),promise=api.prepareRecoveredWorkerRoute(source,signal.signal);
  let settled=false,failure;
  promise.then(()=>{settled=true;},error=>{settled=true;failure=error;});
  ready.add(ids[0]);api.wakeNativePublications();await flush();
  if(failure)throw failure;
  assert.deepEqual(installed,[]);assert.equal(settled,false,'One resident motor must not settle recovery');
  if(outcome==='cancelled')signal.abort();
  else {replacement=outcome==='replaced';ready.add(ids[1]);api.wakeNativePublications();}
  if(outcome==='ready'){
   await promise;
   assert.deepEqual(installed,[18,21,'frame']);assert.equal(api.firstFrame()?.at,deps.state.elapsed);
  }else{
   await assert.rejects(promise,{name:'AbortError'});
   assert.deepEqual(installed,[]);assert.equal(api.firstFrame(),null);
  }
 }
}

for(const loss of ['stroll','cycle','preparer first','hold first','acquired successor'])test(`terminal Draw recovery requires Home18 and ${loss==='stroll'?'Idle22':'Idle21'} at the same cut (${loss})`,async()=>{
 const stationary=loss!=='stroll',duringSuccessor=loss==='preparer first'||loss==='hold first',acquiredSuccessor=loss==='acquired successor';
 const save=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d1-two-paid-workers-before-home.json.gz',import.meta.url))).toString();
 const options=savedNativeAuthorityOptions(save),manifest={epoch:'ordinary-worker-pair',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 let successor,release,acquiredCycle;
 const retained=new Promise(resolve=>{release=resolve;});
 const f=await nativeProductionAuthority(JSON.parse(save),{...options,getTerrainManifest:()=>manifest,onCommit(record,commit){
  const binding=commit.nativeIdleCycleBinding;
  if(acquiredSuccessor&&record.kind==='idle-cycle'&&binding.reference.actorId===6&&binding.reference.sourceCycleSequence)acquiredCycle=binding;
 },onPrepare(record){
  const ref=record.resources.nativeIdleCycle;
  if(duringSuccessor&&!successor&&record.kind==='idle-cycle'&&ref?.actorId===6&&ref.sourceCycleSequence){successor=record;return retained;}
 }});
 const ports=new MessageChannel();
 let replacement,attached=false,state;
 try{
  f.command({kind:'setNavigationView',view:options.navigationView});
  for(let i=0;i<250;i++){
   const result=await f.command({kind:'advance',seconds:.05,steps:4,nightFastForward:true});
   for(const key of result.residency?.missing??[])f.command({kind:'addChunk',key});
   await f.present();
   const view=JSON.parse(result.snapshot);
   if((!duringSuccessor||successor)&&(!acquiredSuccessor||acquiredCycle)&&view.workers.some(worker=>worker.nativeRouteAdmission==='native-home')&&
      view.workers.some(worker=>worker.nativeRouteAdmission===(stationary?'native-idle':'native-idle-stroll'))){state=view;break;}
  }
  assert(state);
  if(loss==='preparer first'){
   f.retireResourceEndpoint();release();
   await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().active===null);
  }
  const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  if(loss!=='preparer first')f.retireResourceEndpoint();
  release();
  const hold=await holding;
  f.gpu.device.destroy();
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const retired=await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
  assert(retired.terminal&&retired.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute();
  assert(route);
  const {idleCyclePhases,...membership}=route;
  const idleCyclePhase=idleCyclePhases?.[0];
  assert.deepEqual(membership,{version:2,members:[{kind:18,actorId:8},{kind:stationary?21:22,actorId:6}]});
  if(acquiredSuccessor){
   assert.equal(idleCyclePhase.cycleSequence,acquiredCycle.cycleSequence);
   assert.deepEqual(idleCyclePhase.worldBoundary,acquiredCycle.reference.worldBoundary);
   await assert.rejects(f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,
    {...route,idleCyclePhases:[{...idleCyclePhase,phaseDelay:idleCyclePhase.phaseDelay+0.01}]}),/exact Idle cycle phase/);
  }else assert.equal(idleCyclePhase,undefined);
  replacement=await drawFixture({capabilities:{nativeHomeRouteVersion:1,nativeIdleStrollVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(source.terrainManifest,manifest);
  const proofs={version:2,members:source.members.map(({resources,execution})=>({kind:resources.kind,proof:execution.binding})),idleCyclePhases:source.idleCyclePhases};
  if(acquiredSuccessor){
   assert.deepEqual(source.idleCyclePhases,[idleCyclePhase]);
   assert.throws(()=>copyNativeRecoveryGroup({...proofs,idleCyclePhases:undefined},source.worldBoundary),/requires its retired phase/);
  }
  assert.equal(copyNativeRecoveryGroup(proofs,source.worldBoundary).ordinaryWorkers,true);
  assert.throws(()=>copyNativeRecoveryGroup(proofs,{...source.worldBoundary,ticket:source.worldBoundary.ticket+1}),/one world cut/);
  const at=state.elapsed,metadata={nativeWorldBoundary:source.worldBoundary,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
  const {client,host,pipeline}=replacement;
  const periods=[3.8,4.0416669845581055];
  function clockGroup(kind,ref,withPhase=false){
   const home=kind===18,cycle=kind===21,epoch=ref.worldBoundary.effectiveTime;
   const buffer=client.device.createBuffer({size:16,usage:72});client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,
    ...(cycle?{}:{resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)}),[home?'nativeHome':cycle?'nativeIdleCycle':'nativeStroll']:ref});
   if(withPhase)for(const [i,period] of periods.entries())client.registerClockBinding(buffer,
    {byteOffset:4+i*4,semantic:'idle-offset',epoch,period,nativeIdleCycle:ref});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const groups=source.members.map(({resources,execution})=>{
   const worker=state.workers.find(worker=>worker.id==='worker-'+execution.actorId),cycle=resources.kind===21,ref=execution.binding.reference;
   const pose=cycle?nativeIdleCycleBodyState(ref.sourceBody).pose:execution.pose??execution;
   assert.equal(execution.executedThrough,at);
   for(const key of ['x','z','walkPhase','runPhase','carryPhase','runRemaining'])assert.equal(worker[key],pose[key]);
   assert.equal(worker.heading,pose.yaw);
   if(cycle){assert.deepEqual(worker.idleState,execution.idleState);assert.equal(execution.finished,duringSuccessor);}
   return clockGroup(resources.kind,ref,cycle&&acquiredSuccessor);
  });
  function frame(bindings){
   client.beginFrame(metadata);
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);for(const group of bindings){pass.setBindGroup(0,group);pass.draw(3);}pass.end();
   client.device.queue.submit([encoder.finish()]);return client.endFrame();
  }
  await assert.rejects(frame(groups.slice(0,1)),/Replacement requires its bound worker clock/);
  const cycleReference=source.members[1].execution.binding.reference;
  if(acquiredSuccessor)await assert.rejects(frame([groups[0],clockGroup(21,cycleReference)]),/Replacement requires its bound worker clock/);
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  const drawing=frame(groups);drawing.catch(()=>{});await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  host.present();await drawing;
  const proof=await f.authority.checkHeldDraw(30,hold,route);
  assert.equal(proof.elapsed,at);
  if(acquiredSuccessor){
   assert.equal(proof.members[1].phaseDelay,idleCyclePhase.phaseDelay);
   const pick=captureNativeRoutePickFrame(host.inspect()),epoch=cycleReference.worldBoundary.effectiveTime;
   for(const period of periods)assert.equal(pick.getIdleCyclePhaseOffset(cycleReference,period),nativeIdleCyclePhaseOffset({elapsed:at,
    executionEpoch:epoch,relativeTime:proof.members[1].relativeTime,duration:cycleReference.duration,period,phaseDelay:idleCyclePhase.phaseDelay}));
  }
  for(const [i,{execution}] of source.members.entries()){
   const ref=execution.binding.reference;
   assert.equal(proof.members[i].relativeTime,floorFloat32(execution.finished?ref.duration:at-ref.worldBoundary.effectiveTime));
   assert.deepEqual(proof.members[i][i===0?'nativeHome':stationary?'nativeIdleCycle':'nativeStroll'],ref);
  }
  await f.attachRecoveredResources(replacement);attached=true;
  assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
  if(duringSuccessor){
   assert.equal(successor.committed,false);
   await untilProduction(f,()=>f.records.some(row=>row!==successor&&row.kind==='idle-cycle'&&
    row.resources.nativeIdleCycle.actorId===6&&row.resources.nativeIdleCycle.sourceCycleSequence&&row.committed));
  }
  const result=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert.equal(result.stepsExecuted,2);
  const later=JSON.parse(result.snapshot);
  assert.deepEqual(later.ledger,state.ledger);
  assert(later.workers.every(worker=>{
   const source=state.workers.find(peer=>peer.id===worker.id);
   if(stationary&&worker.id==='worker-6')return worker.x===source.x&&worker.z===source.z&&
    (duringSuccessor?worker.idleState!==null:worker.idleState.elapsed>source.idleState.elapsed);
   return worker.x!==source.x||worker.z!==source.z;
  }));
  assert.deepEqual(f.faults,[]);
 }finally{
  release();
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

const paidCases=[
 ...[0,1,2].map(strolls=>({strolls,label:`all three paid Idle bodies with ${strolls} in Idle22`})),
 {label:'three paid workers in Idle22, Farm23 and Task14',roles:['native-idle-stroll','native-farm-arrival','native-task']},
 {label:'three paid workers in inherited Idle21, completed Farm23 and ongoing Action15',
  roles:['native-idle','native-farm-arrival','native-action'],hasAction:true},
 ...['hold first','preparer first'].map(loss=>({
  label:`three paid workers with completed Action15 and unacquired Idle20 (${loss})`,
  roles:['native-idle','native-farm-arrival','native-action'],hasAction:true,loss
 }))
];
for(const {strolls,label,roles,hasAction=false,loss} of paidCases)test(`terminal Draw recovery requires ${label}`,async()=>{
 const opening=await createSpatialCampaignOpening({seed:714});
 const {state,nav,loaded}=opening;
 const chunkKeys=[...loaded.keys()];
 try{
  state.tutorial.step='plant';
  const center=state.structures.find(s=>s.kind==='center');
  assert(plant(state,'three-paid-crop','platano',center.x+4,center.z-7,nav));
 }finally{opening.dispose();}
 const manifest={epoch:'three-paid-recovery',chunks:chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 let successor,release;
 const retained=new Promise(resolve=>{release=resolve;});
 const holdSuccessor=record=>{
  if(successor||record.kind!=='initial-idle-body'||record.resources.nativeInitialIdleBody?.actorId!==10)return;
  successor=record;
  return retained;
 };
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,getTerrainManifest:()=>manifest,
  ...(loss==='preparer first'?{onPrepare:holdSuccessor}:loss?{onReady:holdSuccessor}:{})});
 const ports=new MessageChannel();
 let replacement,attached=false;
 try{
  f.command({kind:'setNavigationView',view:{bounds:[24,-48,144,48],eye:{x:76,z:30},target:{x:75,z:-4}}});
  f.command({kind:'openInitialHiring'});
  const hired=f.command({kind:'hire',id:'three-paid-hire',selection:{youngMale:1,olderFemale:2}});
  const initial=JSON.parse(hired.snapshot);
  const workerIds=initial.workers.map(w=>w.id);
  const actorIds=workerIds.map(id=>Number(id.slice(7)));
  assert.equal(new Set(initial.workers.map(w=>w.personId)).size,3);
  assert.deepEqual(initial.ledger.entries['three-paid-hire'],{n:'-100',d:'1'});
  let frozen;
  for(let i=0;i<800;i++){
   const result=await f.command({kind:'advance',seconds:.025,steps:6,nightFastForward:false});
   for(const key of result.residency?.missing??[])f.command({kind:'addChunk',key});
   await f.present();
   const cut=f.snapshot();
   const acquired=new Set(f.records.filter(row=>row.kind==='idle-cycle'&&row.committed).map(row=>row.resources.nativeIdleCycle.actorId));
   const action=cut.workers[2].nativeTaskAction;
   if(roles?cut.workers.map(w=>w.nativeRouteAdmission).join()===roles.join()&&
       (!hasAction||action?.elapsed>0&&(loss?!!successor&&action.elapsed===action.duration:action.elapsed<action.duration)):
      cut.workers.filter(w=>w.nativeRouteAdmission==='native-idle-stroll').length===strolls&&
      cut.workers.filter(w=>w.nativeRouteAdmission==='native-idle'&&w.idleState&&acquired.has(Number(w.id.slice(7)))).length===3-strolls){
    frozen=cut;break;
   }
  }
  assert(frozen,'Three paid workers must acquire the requested programs together');
  const expected=roles?[{kind:23,actorId:actorIds[1]},{kind:hasAction?15:14,actorId:actorIds[2]},{kind:hasAction?21:22,actorId:actorIds[0]}]:
   frozen.workers.map((worker,i)=>({kind:worker.nativeRouteAdmission==='native-idle-stroll'?22:21,actorId:actorIds[i]}));
  const suspend=()=>f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();release();};
  let hold;
  if(loss==='preparer first'){
   retire();
   await untilProduction(f,()=>!f.authority.nativeIntentProductionStatus().active,{publish:false});
   hold=await suspend();
  }else if(loss){
   hold=await suspend();
   retire();
  }else{
   const holding=suspend();retire();hold=await holding;
  }
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const retirement=await f.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
  assert(retirement.terminal&&retirement.callbacksSettled);
  if(loss==='hold first')await assert.rejects(successor.packet.presented);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route?.members,expected);
  if(strolls===0)assert(route.idleCyclePhases?.some(phase=>phase.actorId===actorIds[2]));
  if(hasAction)assert.deepEqual(route.idleCyclePhases?.map(phase=>phase.actorId),[actorIds[0]]);
  replacement=await drawFixture({capabilities:{nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1,nativeIdleStrollVersion:1,
   nativeFarmArrivalVersion:1,nativeFarmArrivalIdlePhaseVersion:1,nativeTaskStartVersion:1,nativeTaskActionVersion:1,nativeTaskActionClockVersion:1,
   nativeInitialIdleBodyVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const references=source.members.map(({execution})=>execution.binding.reference);
  assert.deepEqual(references.map(ref=>ref.request?nativeTaskActionActor(ref.request):ref.actorId),expected.map(row=>row.actorId));
  assert.equal(new Set(references.map(ref=>ref.request?.bodyId??ref.bodyId)).size,3);
  assert.deepEqual(source.idleCyclePhases,route.idleCyclePhases);
  for(const [i,{execution,resources}] of source.members.entries()){
   const worker=frozen.workers.find(row=>row.id==='worker-'+execution.actorId);
   if(resources.kind===15){
    const task=frozen.tasks.find(row=>row.id===worker.taskId);
    assert(nativeTaskActionProjectionMatches(execution,worker,task,frozen.elapsed));
    assert(execution.elapsed>0);
    assert.equal(execution.completed,!!loss);
    continue;
   }
   const pose=resources.kind===21?nativeIdleCycleBodyState(references[i].sourceBody).pose:execution.pose??execution;
   assert.deepEqual([worker.x,worker.z,worker.heading,worker.walkPhase,worker.carryPhase,worker.runPhase],
    [pose.x,pose.z,pose.yaw,pose.walkPhase,pose.carryPhase,pose.runPhase]);
   if(resources.kind===21)assert.deepEqual(execution.idleState,worker.idleState);
   else assert.deepEqual(resources.presentation.worldBoundary,source.worldBoundary);
  }
  if(hasAction){
   const farm=source.members[0].execution;
   assert(farm.arrived&&farm.currentSpeed===0&&farm.executedThrough>references[0].endTime);
   assert.deepEqual({x:farm.x,z:farm.z},references[0].destination);
   assert(!frozen.events.some(event=>event.type==='WaterSatisfied'));
  }
  await validateCivilRecoveryClient(source);
  if(roles&&!hasAction){
   const claimingSameGate=source.members.map(({resources,execution})=>({kind:resources.kind,
    proof:resources.kind===22?execution.binding:{...execution.binding,gateIds:[99999]}}));
   assert.throws(()=>copyNativeRecoveryGroup({version:2,members:claimingSameGate},source.worldBoundary),/distinct current assignments/);
  }
  const {client,host,pipeline,gpu}=replacement,at=frozen.elapsed,period=3.8;
  const metadata={nativeWorldBoundary:source.worldBoundary,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
  function group(ref,kind,withPhase){
   const buffer=client.device.createBuffer({size:16,usage:72}),epoch=ref.worldBoundary.effectiveTime;
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   const field=nativeWorkerRouteRecoveryProfile(kind).clockField;
   const route={[field]:ref,...([15,21].includes(kind)?{}:{resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)})};
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,...route});
   if(withPhase)client.registerClockBinding(buffer,{byteOffset:4,semantic:'idle-offset',epoch,period,[field]:ref});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const groups=references.map((ref,i)=>{
   const {kind}=expected[i];
   return group(ref,kind,kind===21&&!!ref.sourceCycleSequence||kind===23&&hasAction);
  });
  function frame(bindings){
   client.beginFrame(metadata);
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);for(const bindGroup of bindings){pass.setBindGroup(0,bindGroup);pass.draw(3);}pass.end();
   client.device.queue.submit([encoder.finish()]);return client.endFrame();
  }
  const before=gpu.canvasSubmissions.length;
  for(const i of groups.keys())await assert.rejects(frame(groups.filter((_,index)=>index!==i)),/Replacement requires its bound worker clock/);
  const inherited=references.findIndex((ref,i)=>expected[i].kind===21&&ref.sourceCycleSequence);
  if(inherited>=0)await assert.rejects(frame(groups.map((binding,i)=>i===inherited?group(references[i],21,false):binding)),/Replacement requires its bound worker clock/);
  assert.equal(gpu.canvasSubmissions.length,before);
  const drawing=frame(groups);drawing.catch(()=>{});await client.pendingFramePost();await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  host.present();await drawing;
  const witness=await f.authority.checkHeldDraw(30,hold,route);
  assert.equal(witness.elapsed,at);
  const pick=captureNativeRoutePickFrame(host.inspect());
  for(const [i,ref] of references.entries()){
   const row=witness.members[i],phase=route.idleCyclePhases?.find(item=>item.actorId===ref.actorId),kind=expected[i].kind;
   const epoch=ref.worldBoundary.effectiveTime;
   const getter={14:'getStartExecutionTime',15:'getActionExecutionTime',21:'getIdleCycleExecutionTime',
    22:'getStrollExecutionTime',23:'getFarmArrivalExecutionTime'}[kind];
   assert.deepEqual(row[nativeWorkerRouteRecoveryProfile(kind).clockField],ref);
   const routeAt=kind===23&&hasAction?nativeClockResourceEnd(epoch,ref.endTime):at;
   const expectedAge=kind===15&&loss?nativeTaskActionRemainingDuration(ref.request):routeAt-epoch;
   assert.equal(row.relativeTime,floorFloat32(expectedAge));
   assert.equal(pick[getter](ref,epoch),epoch+row.relativeTime);
   if(kind===23&&hasAction)assert.equal(pick.getFarmArrivalIdleOffset(ref,epoch,period),nativeFarmIdlePhaseOffset({
    elapsed:at,executionEpoch:epoch,relativeTime:row.relativeTime,duration:floorFloat32(ref.endTime-epoch),period}));
   if(phase)assert.equal(pick.getIdleCyclePhaseOffset(ref,period),nativeIdleCyclePhaseOffset({elapsed:at,
    executionEpoch:ref.worldBoundary.effectiveTime,relativeTime:row.relativeTime,duration:ref.duration,period,phaseDelay:phase.phaseDelay}));
  }
  await f.attachRecoveredResources(replacement);attached=true;
  if(loss){
   assert.equal(successor.committed,false);
   assert(!f.snapshot().events.some(event=>event.type==='WaterSatisfied'));
  }
  assert(f.authority.resumeNativeIntentProduction(hold));
  const result=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert.equal(result.stepsExecuted,2);
  const resumed=JSON.parse(result.snapshot);
  assert.deepEqual(resumed.workers.map(w=>w.id),workerIds);
  assert.deepEqual(resumed.ledger,frozen.ledger);
  for(const [i,worker] of resumed.workers.entries()){
   const before=frozen.workers[i],moved=worker.x!==before.x||worker.z!==before.z;
   assert.equal(moved,!hasAction&&before.nativeRouteAdmission!=='native-idle');
  }
  if(hasAction&&!loss)assert(resumed.workers[2].nativeTaskAction.elapsed>frozen.workers[2].nativeTaskAction.elapsed);
  if(roles){
   let completed=resumed;
   for(let i=0;i<800&&!completed.events.some(event=>event.type==='WaterSatisfied');i++){
    const report=await f.command({kind:'advance',seconds:.025,steps:6,nightFastForward:false});
    for(const key of report.residency?.missing??[])f.command({kind:'addChunk',key});
    await f.present();
    completed=f.snapshot();
   }
   const watering=completed.events.filter(event=>event.type==='WaterSatisfied');
   assert.deepEqual(watering.map(event=>[event.workerId,event.targetId]),[[workerIds[2],'plant-3']]);
   assert.equal(completed.plants.find(plant=>plant.id==='plant-3').water[0].status,'manual');
   assert.deepEqual(completed.ledger,frozen.ledger);
   if(loss){
    const reacquired=()=>f.records.find(row=>row.kind==='initial-idle-body'&&
      row.resources.nativeInitialIdleBody?.actorId===actorIds[2]&&row.committed);
    await untilProduction(f,()=>!!reacquired());
    const retry=reacquired();
    assert.notEqual(retry,successor);
    assert.equal(retry.resources.nativeInitialIdleBody.bodyId,references[1].request.bodyId);
    assert(retry.resources.worldBoundary.ticket>successor.resources.worldBoundary.ticket);
    await f.present();
    await retry.packet.presented;
   }
  }
  assert.deepEqual(f.faults,[]);
 }finally{
  release();
  try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});

async function validateCivilRecoveryClient(source){
 const {holdId,worldBoundary}=source;
 const stalePresentation=source.members.find(({resources})=>[22,23].includes(resources.kind)&&
  !sameNativeWorldBoundary(resources.worldBoundary,worldBoundary));
 const staleMembers=stalePresentation&&source.members.map(member=>member!==stalePresentation?member:{...member,
  resources:{...member.resources,presentation:{...member.resources.presentation,worldBoundary:member.resources.worldBoundary}}});
 const completedFarm=source.members.find(({resources,execution})=>resources.kind===23&&execution.arrived);
 const completedAction=source.members.find(({resources,execution})=>resources.kind===15&&execution.completed);
 for(const {members,error} of [
  {members:source.members},
  {members:[source.members[0],source.members[0],source.members[2]],error:/distinct current assignments|retired phase/},
  {members:[...source.members.slice(0,2),{resources:{kind:19}}],error:/Invalid replacement world cut/},
  ...(completedFarm?[{members:source.members.map(member=>member!==completedFarm?member:{...member,
   execution:{...member.execution,walkPhase:member.execution.walkPhase+1}}),error:/Invalid replacement committed assignment/}]:[]),
  ...(completedAction?[{members:source.members.map(member=>member!==completedAction?member:{...member,
   execution:{...member.execution,completed:false}}),error:/Invalid replacement committed assignment/}]:[]),
  ...(staleMembers?[{members:staleMembers,error:/resource association mismatch/}]:[]),
 ]){
  const worker={postMessage(){},terminate(){}};
  const receive=data=>worker.onmessage({data:{session:'stationary-recovery',...data}});
  const client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'stationary-recovery',
   nativeWorkerLifecycle:true,workerFactory:()=>worker});
  try{
   receive({kind:'ready'});await client.ready;
   const snapshot=client.submit({kind:'snapshot'});receive({kind:'result',sequence:1});await snapshot.result;
   const attached=client.attachNativeIntentControl({postMessage(){}},{recoveryHold:holdId});
   receive({kind:'nativeIntentControlAttached',authorityEpoch:worldBoundary.authorityEpoch,sequence:30,
    recoveredWorkerRoute:{...source,members,publicationSequence:1}});
   if(error)await assert.rejects(attached,error);
   else assert.deepEqual((await attached).recoveredWorkerRoute.members,members);
  }finally{client.dispose();}
 }
}

for(const removeGate of [false,true])test(removeGate?'terminal Draw recovery after gate removal requires both civil clocks and the surviving Home18 motor':
 'terminal Draw recovery requires both civil clocks and both Home18 gate motors',async()=>{
 const original=nativeIdleCycleGameFixture({peer:true,remaining:14}),state=structuredClone(original.state);original.close();
 const [idle,home]=state.workers,center=state.structures.find(row=>row.id===home.centerId);
 const service=centerServicePoint(center,state,.8);
 state.tasks=[];state.plants=state.plants.filter(row=>row.id==='plant-900098');
 Object.assign(idle,{x:-10.6,z:11.8});Object.assign(state.plants[0],{x:idle.x,z:idle.z});
 Object.assign(home,{x:-14,z:3.2,status:'returning',nativeRouteAdmission:'pending-home-resources',idleState:null,
  destinationId:null,taskId:null,path:null,crateId:null,running:false,gateWaiting:false,raidReturn:false});
 center.x+=-14-service.x;center.z+=3.2-service.z;
 state.villages.find(row=>row.id===home.villageId).entry={x:-14,z:11.8};
 const gate={id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,x:-14,z:8.2,yaw:0,maxHp:60,hp:60,
  status:'intact',villageId:home.villageId,cost:10,collapseRemaining:0,gateOpen:0};
 state.structures.push(gate,{...gate,id:'structure-1000001',created:29208,z:5.3});state.nextId=1000002;
 const chunkKeys=[...Array.from({length:9},(_,i)=>[i%3-1,Math.floor(i/3)-1].join(',')),'2,-1','2,0','2,1'];
 let releaseReady,committedRemoval;
 const ready=new Promise(resolve=>{releaseReady=resolve;});
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
  onPrepare(record){if(removeGate&&record.kind==='home-route')record.homeOriginPhase=true;},
  onReady(record){if(removeGate&&record.kind==='barrier-addition')return ready;},
  onCommit(record,commit){if(record.kind==='barrier-addition')committedRemoval=commit.worldBoundary;}}),ports=new MessageChannel();
 const originalIds=[1000001,1000000],ids=removeGate?[1000001]:originalIds;
 const route={version:2,members:[{kind:18,actorId:900012},{kind:21,actorId:900011}],...(removeGate?{retainedGateRemoval:true}:{})};
 let view,replacement,attached=false;
 try{
  for(let i=0;i<50;i++){
   f.advance(.025);await f.present();const cut=f.snapshot();
   if(cut.workers[1].nativeRouteAdmission==='native-home'&&f.records.some(r=>r.kind==='idle-cycle'&&r.committed)&&
      cut.structures.some(row=>row.id==='structure-1000001'&&row.gateOpen>0&&row.gateOpen<1)){view=cut;break;}
  }
  assert(view,'The selected cut must include the opening motor and the stationary peer');
  assert.deepEqual(f.records.find(row=>row.kind==='home-route'&&row.committed).resources.gates.map(row=>row.gateId),originalIds);
  assert.equal(view.structures.find(row=>row.id===gate.id).gateOpen,0);
  let abandoned;
  if(removeGate){
   const command={kind:'removeWall',id:'paid-pair-gate-removal',targetId:gate.id};
   const prepared=f.authority.prepareNativeStructureCommand(command);
   prepared.catch(()=>{});
   await untilProduction(f,()=>f.records.some(row=>row.kind==='barrier-addition'&&row.packet),{publish:false});
   const removal=f.records.find(row=>row.kind==='barrier-addition');
   const ref=removal.resources.nativeBarrierAddition.removal;
   assert.deepEqual(ref.retainedHomes.map(owner=>owner.actorId),[900012]);
   assert.deepEqual(f.snapshot().structures,view.structures);
   assert.deepEqual(f.snapshot().ledger,view.ledger);
   releaseReady();await prepared;
   const result=await f.structureCommand(command);
   assert.equal(result.value,true,result.rejection);
   assert.deepEqual(result.events.map(event=>[event.type,event.refund]),[['WallRemoved',10]]);
   await f.authority.finishNativeStructureCommand(command);
   const beforeDraw=f.host.inspect().nativeRouteFrame;
   for(let i=0;i<200&&!committedRemoval;i++){
    await flush();await new Promise(resolve=>setImmediate(resolve));await f.host.idle();
   }
   assert(committedRemoval);
   assert.deepEqual(f.host.inspect().nativeRouteFrame,beforeDraw);
   assert(committedRemoval.ticket>beforeDraw.worldBoundary.ticket);
   view=f.snapshot();assert.equal(view.structures.some(row=>row.id===gate.id),false);
   assert.deepEqual(view.ledger.entries[command.id],{n:'10',d:'1'});
   abandoned=assert.rejects(removal.packet.presented);
  }
  const held=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  f.gpu.device.destroy();f.retireResourceEndpoint();const hold=await held;
  await abandoned;
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  assert.deepEqual(await f.authority.terminalWorkerRoute(),route);
  replacement=await drawFixture({capabilities:{nativeHomeRouteVersion:1,nativeIdleCycleVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const [homeSource,idleSource]=source.members;
  const homeRef=homeSource.execution.binding.reference,idleRef=idleSource.execution.binding.reference;
  const at=view.elapsed,origin=homeRef.worldBoundary.effectiveTime,resourceEnd=nativeClockResourceEnd(origin,homeRef.endTime);
  assert.deepEqual(homeSource.resources.presentation.gates.map(row=>row.gateId),ids);
  assert(source.members.every(row=>row.execution.executedThrough===at));
  assert.notEqual(homeRef.bodyId,idleRef.bodyId);
  if(removeGate){
   assert.deepEqual(source.worldBoundary,committedRemoval);
   assert.equal(source.retainedGateRemoval.binding.reference.removal.entityId,gate.id);
  }else await assertRecoveredSurfaceWaitsForGates(source,homeRef.worldBoundary,ids);
  const {client,host,pipeline}=replacement;
  function group(binding){
   const buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',...binding});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  }
  const actors=[group({epoch:origin,resourceEnd,nativeHome:homeRef}),
   group({epoch:idleRef.worldBoundary.effectiveTime,nativeIdleCycle:idleRef})];
  const motors=ids.map(gateId=>group({epoch:origin,resourceEnd,nativeGate:{gateId,worldBoundary:homeRef.worldBoundary}}));
  const metadata={nativeWorldBoundary:source.worldBoundary,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
  function frame(groups){
   client.beginFrame(metadata);
   const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
   pass.setPipeline(pipeline);for(const bindGroup of groups){pass.setBindGroup(0,bindGroup);pass.draw(3);}pass.end();
   client.device.queue.submit([encoder.finish()]);return client.endFrame();
  }
  async function present(groups){
   const drawing=frame(groups);drawing.catch(()=>{});await flush();await host.idle();host.present();await drawing;
  }
  await assert.rejects(frame([actors[0],...motors]),/Replacement requires its bound worker clock/);
  if(removeGate){
   await assert.rejects(frame([actors[1],...motors]),/Replacement requires its bound worker clock/);
   const retiredMotor=group({epoch:origin,resourceEnd,nativeGate:{gateId:1000000,worldBoundary:homeRef.worldBoundary}});
   await assert.rejects(frame([...actors,...motors,retiredMotor]),/Replacement requires its bound worker clock/);
  }
  for(const motor of motors)await assert.rejects(frame([...actors,...motors.filter(group=>group!==motor)]),/Replacement requires its bound worker clock/);
  assert.notDeepEqual(source.worldBoundary,homeRef.worldBoundary);
  const wrongMotor=group({epoch:source.worldBoundary.effectiveTime,resourceEnd,
   nativeGate:{gateId:ids.at(-1),worldBoundary:source.worldBoundary}});
  await assert.rejects(frame([...actors,...motors.slice(0,-1),wrongMotor]),/Replacement requires its bound worker clock/);
  const exact=[...actors,...motors];
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  await present(exact);
  const witness=await f.authority.checkHeldDraw(30,hold,route);
  const age=floorFloat32(at-origin);
  assert.equal(witness.elapsed,at);
  assert.deepEqual(witness.members.map(row=>row.kind),[18,21]);
  assert.equal(witness.members[0].relativeTime,age);
  const gateWitness=ids.map(gateId=>({nativeGate:{gateId,worldBoundary:homeRef.worldBoundary},gateElapsed:origin+age}));
  assert.deepEqual(witness.members[0].nativeGates??[{
   nativeGate:witness.members[0].nativeGate,gateElapsed:witness.members[0].gateElapsed}],gateWitness);
  if(removeGate)assert.equal(witness.removedGateId,1000000);
  assert.equal(witness.members[1].relativeTime,floorFloat32(at-idleRef.worldBoundary.effectiveTime));
  const pick=captureNativeRoutePickFrame(host.inspect());
  for(const sample of gateWitness)assert.equal(pick.getGateTime(sample.nativeGate,origin),sample.gateElapsed);
  for(const motor of motors){
   await present([...actors,...motors.filter(group=>group!==motor)]);
   await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  }
  await present(exact);
  assert.deepEqual(await f.authority.checkHeldDraw(30,hold,route),witness);
  await f.attachRecoveredResources(replacement,removeGate?{homeGateGroups:[motors[0],null]}:undefined);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  const resumed=f.advance(.1);
  assert(resumed.elapsed>at);
  assert.deepEqual(resumed.workers.map(worker=>worker.nativeRouteAdmission),['native-idle','native-home']);
  assert.deepEqual(resumed.ledger,view.ledger);
  assert.deepEqual(f.faults,[]);
 }finally{
  releaseReady();try{await f.close();}finally{if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }
});
