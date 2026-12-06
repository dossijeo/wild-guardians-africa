import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {shelteredGateRouteStartup} from '../src/app/webgpu-native-startup.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {nativeDesertDamagedGateTarget} from '../src/simulation/raids.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';
import {fixture,flush,pair,preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';

async function playSecondNight(disk,{checkpoint=false,replaceDraw=false}={}){
 const start=deserialize(disk),{port1,port2}=new MessageChannel(),session='desert-second-night';
 const terrain=createTerrainPublication({port:port1,session,epoch:session,retainRevisions:true});
 const restoring=!!start.workerNativeAuthorityCheckpoint;
 let world,draw,state=start,firstCenter,ruin,spawnState,beforeRuin,afterRuin;
 const events=[],errors=[];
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
 async function command(input){
  let done=false;
  const task=Promise.resolve(world.command(input)).finally(()=>{done=true;});
  task.catch(()=>{});
  for(let turn=0;turn<2000&&!done;turn++)await world.present();
  assert(done,'Expected the authority result while Draw presents');
  const result=await task;
  assert.equal(result.rejection,undefined);
  if(result.snapshot)state=JSON.parse(result.snapshot);
  events.push(...result.events);
  if(result.events.some(event=>event.type==='RaidSpawned'))spawnState=structuredClone(state);
  await publish(result);await world.present();
  return result;
 }
 function observe(record){
  const observed=record.packet.presented.then(receipt=>{
   const frame=world.host.inspect().nativeRouteFrame;
   assert.equal(frame.sequence,receipt.sequence);
   return frame;
  });
  observed.catch(()=>{});
  return observed;
 }
 async function save(){
  const reply=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const saved=prepareWorkerCheckpoint(reply,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(saved.saved,true,saved.reason);
  return serialize(saved.state);
 }
 try{
  const chunkKeys=Array.from({length:90},(_,i)=>`${Math.floor(i/9)-3},${i%9-4}`);
  const options=restoring?savedNativeAuthorityOptions(disk):{chunkKeys};
  world=await nativeProductionAuthority(start,{...options,attach:false,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true,
   onReady(record){
    if(!firstCenter&&record.kind==='animal-crop-route'&&record.resources.reference.purpose==='center')firstCenter=observe(record);
    if(record.kind==='barrier-addition'&&record.resources.nativeBarrierAddition?.retiredHome)ruin=observe(record);
   },
   onTerrainChunk:(data,time)=>terrain.stage(data,time),getTerrainManifest:terrain.manifest,
   prepareNativeTerrainResources:terrain.prepareNativeWorldResources});
  terrain.commit(0);await world.attach();await publish({elapsed:start.elapsed,sequence:1});
  if(restoring)await untilProduction(world,()=>world.records.some(r=>r.kind==='animal-crop-route'&&r.committed));
  else await command({kind:'setNavigationView',view:{bounds:[-120,-168,312,216],eye:{x:57,z:8},target:{x:60,z:0}}});
  for(let turn=0;turn<3000&&state.elapsed<1000&&!events.some(e=>e.type==='RaidEnded');turn++){
   if(state.pauses.includes('hiring'))await command({kind:'hire',id:'native-day2-hire',selection:{olderFemale:1}});
   const result=await command({kind:'advance',seconds:state.time>=309?.05:1,steps:1,nightFastForward:false});
   for(const key of result.residency?.missing??[])await command({kind:'addChunk',key});
   if(checkpoint&&state.workers[0]?.status==='home'&&state.raid){
    const target=state.structures.find(s=>s.id==='structure-5');
    if(!beforeRuin&&target.status==='collapsing')beforeRuin=await save();
    if(!afterRuin&&target.status==='ruined')afterRuin=await save();
   }
   if(replaceDraw&&!draw&&result.events.some(event=>event.type==='StructureRuined'&&event.targetId==='structure-5')){
    await ruin;
    draw=await recoverAfterGateRuin(world,state);
   }
  }
  assert.deepEqual([...errors,...world.errors,...world.faults,...(draw?.errors??[])],[]);
  return {state,events,spawnState,shared:await firstCenter,ruined:await ruin,records:world.records,beforeRuin,afterRuin};
 }finally{
  await world?.close();terrain.dispose();receiver.dispose();
 }
}

async function recoverAfterGateRuin(world,state){
 const [animal]=state.raid.animals;
 world.gpu.device.destroy();
 world.retireResourceEndpoint();
 const loss={forLostDraw:true,lossHoldId:30};
 const hold=await world.authority.quiesceNativeIntentProduction(loss);
 const retirement=await world.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
 assert(retirement.terminal&&retirement.callbacksSettled);
 const route=await world.authority.terminalWorkerRoute(loss);
 assert.deepEqual(route,{version:2,retainedFixedGate:true,members:[{kind:26,actorId:Number(animal.id.slice('animal-'.length))}]});
 assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held fixed gate world/);
 const [authorityPort,drawPort]=pair();
 const draw=await fixture({capabilities:{nativeAnimalCropVersion:1,nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1}},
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
   retainedFixedGate:source.retainedFixedGate});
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
  assert.equal(witness.removedGateId,5);
  assert.equal(witness.members[0].relativeTime,floorFloat32(state.elapsed-epoch));
  rig.presented(witness.members[0].relativeTime);
  assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings.map(row=>row.nativeAnimalCrop),[ref]);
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
 const {state,events,spawnState,shared,ruined,records,beforeRuin,afterRuin}=await playSecondNight(disk,{checkpoint:true,replaceDraw:true});
  const [animal]=spawnState.raid.animals,gate=spawnState.structures.find(s=>s.id==='structure-5');
  assert.equal(animal.species,'hyena');
  assert(nativeDesertDamagedGateTarget(spawnState,animal,gate));
  const latest=spawnState.events.findLast(e=>e.type==='StructureHit'&&e.targetId===gate.id);
  latest.structureHit.hp++;
  assert.equal(nativeDesertDamagedGateTarget(spawnState,animal,gate),false);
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
   const cold=await playSecondNight(text);
   const [walking]=saved.raid.animals;
   const initial=cold.shared.bindings.find(row=>row.nativeAnimalCrop).nativeAnimalCrop;
   assert.deepEqual([initial.x,initial.z,initial.yaw,initial.phase],[walking.x,walking.z,walking.heading,walking.motionPhase]);
   assert(!cold.shared.bindings.some(row=>row.nativeHome));
   const expected=events.filter(event=>['StructureRuined','StructureHit','RaidEnded'].includes(event.type)&&event.simulationTime>saved.elapsed);
   assert.deepEqual(cold.events.filter(event=>['StructureRuined','StructureHit','RaidEnded'].includes(event.type)),expected);
   assert.equal(cold.state.structures.find(s=>s.id==='structure-6').hp,60);
  }
});
