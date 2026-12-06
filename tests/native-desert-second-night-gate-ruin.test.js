import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {shelteredGateRouteStartup} from '../src/app/webgpu-native-startup.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {nativeDesertDamagedGateTarget} from '../src/simulation/raids.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';

async function playSecondNight(disk,{checkpoint=false}={}){
 const start=deserialize(disk),{port1,port2}=new MessageChannel(),session='desert-second-night';
 const terrain=createTerrainPublication({port:port1,session,epoch:session,retainRevisions:true});
 const restoring=!!start.workerNativeAuthorityCheckpoint;
 let world,state=start,firstCenter,ruin,spawnState,beforeRuin,afterRuin;
 const events=[],errors=[];
 const receiver=createConfirmedTerrainReceiver({port:port2,session,confirmedElapsed:start.elapsed,
  retainRevisions:true,autoBootstrap:true,residency:{replace(){},remove(){}},
  onError:error=>errors.push(error),validateRevision(){},
  prepareGraphicalBatch:async()=>({valid:()=>true,commit:()=>true,abort(){}}),
  async prepareGraphicalProposal(_messages,{signal,proposedWorldBoundary}){
   const at=proposedWorldBoundary.effectiveTime;
   const packet=await preparedWorldDraw({...world,clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},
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
  }
  assert.deepEqual([...errors,...world.errors,...world.faults],[]);
  return {state,events,spawnState,shared:await firstCenter,ruined:await ruin,records:world.records,beforeRuin,afterRuin};
 }finally{
  await world?.close();terrain.dispose();receiver.dispose();
 }
}

test('Desert second night carries a natural gate collapse and both center hits through Draw',{timeout:150000},async()=>{
 // Dawn from replay_desert_gate_ruin_flight.mjs. Game paid for both gates,
 // and the first raid's logged hits left one of them at 20 of 60 HP.
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desierto259-natural-second-dawn.json.gz',import.meta.url))).toString();
 const {state,events,spawnState,shared,ruined,records,beforeRuin,afterRuin}=await playSecondNight(disk,{checkpoint:true});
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
