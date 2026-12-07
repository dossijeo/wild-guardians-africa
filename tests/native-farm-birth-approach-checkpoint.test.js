import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';

const load=()=>JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desert-farm-birth-approach.json.gz',import.meta.url))));
const advance=world=>world.command({kind:'advance',seconds:.02,steps:1,nightFastForward:false});
const admitted=(world,kind)=>world.records.filter(record=>record.kind===kind&&record.committed);
const stages=[
 [11.179999999999975,'animal-crop-strike',1],
 [12.759999999999941,'animal-crop-strike',2],
 [17.339999999999844,'animal-crop-strike',3],
 [17.55999999999984,'home-route',1],
 [21.059999999999764,'animal-crop-route',4],
 [22.019999999999744,'farm-arrival',1],
 [25.819999999999663,'idle-cycle',1],
];

async function restore(state){
 const options=savedNativeAuthorityOptions(serialize(state));
 let ready,release;
 const held=new Promise(resolve=>{release=resolve;});
 const world=await nativeProductionAuthority(state,{...options,emptyBeastPhysics:true,drawCropCohort:true,
  async onReady(record){if(!ready&&record.kind==='animal-crop-route'){ready=record;await held;}}});
 try{
  await untilProduction(world,()=>!!ready);
  assert.equal(ready.committed,false);
  const waiting=await advance(world);
  assert.equal(waiting.stepsExecuted,0);
  assert.equal(waiting.elapsed,state.elapsed);
  release();
  await untilProduction(world,()=>admitted(world,'animal-crop-route').length===1);
  const first=admitted(world,'animal-crop-route')[0];
  await world.present();await first.packet.presented;
  const frame=world.host.inspect().nativeRouteFrame,animal=frame.bindings.find(row=>row.nativeAnimalCrop);
  assert.equal(frame.worldBoundary.effectiveTime,state.elapsed);
  assert.equal(animal.nativeAnimalCrop.actorId,1000000);
  assert.equal(animal.relativeTime,0);
  return world;
 }catch(error){release();await world.close();throw error;}
}

async function play(world,at,{checkpointAtArrival=false}={}){
 const events=[];
 let checkpoint;
 for(let i=0;i<800&&world.snapshot().elapsed<at;i++){
  const elapsed=world.snapshot().elapsed,stage=stages.find(([time])=>time===elapsed);
  if(stage)await untilProduction(world,()=>admitted(world,stage[1]).length>=stage[2]);
  if(world.authority.nativeIntentProductionStatus().active)
   await untilProduction(world,()=>!world.authority.nativeIntentProductionStatus().active);
  const result=await advance(world);
  events.push(...result.events);
  await world.present();
  if(checkpointAtArrival&&result.elapsed===at)
   checkpoint=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 }
 assert.equal(world.snapshot().elapsed,at);
 return {events,checkpoint};
}

test('Desert reload during the first approach resumes the same three impacts, Home, Retreat and Idle',async()=>{
 const origin=load();
 let moving,arrived;
 try{
  moving=await restore(origin);
  const {checkpoint}=await play(moving,stages[0][0],{checkpointAtArrival:true});
  const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
  assert.equal(stored.saved,true);
  assert.equal(stored.state.workerNativeAuthorityCheckpoint.encounter.version,6);
  arrived=await restore(stored.state);
  const expected=[
   ['AnimalLogicalHit','attack-29210',12.739999999999942],
   ['AnimalLogicalHit','attack-29213',17.319999999999844],
   ['AnimalLogicalHit','attack-29216',21.059999999999764],
   ['AnimalRetreating',undefined,21.079999999999764],
   ['RaidEnded',undefined,22.019999999999744],
  ];
  for(const world of [moving,arrived]){
   const {events}=await play(world,stages.at(-1)[0]);
   assert.deepEqual(events.filter(e=>['AnimalLogicalHit','AnimalRetreating','RaidEnded','WorkerHit'].includes(e.type))
    .map(e=>[e.type,e.attackId,e.simulationTime]),expected);
   await untilProduction(world,()=>admitted(world,'idle-cycle').length===1);
   const idle=admitted(world,'idle-cycle')[0];
   await world.present();await idle.packet.presented;
   const frame=world.host.inspect().nativeRouteFrame,state=world.snapshot();
   assert.equal(frame.worldBoundary.effectiveTime,stages.at(-1)[0]);
   assert(frame.bindings.some(row=>row.nativeIdleCycle?.actorId===900011&&row.relativeTime===0));
   assert.equal(state.workers[0].status,'idle');
   assert.equal(state.workers[0].hits,1);
   assert.equal(state.structures[0].hp,540);
   assert.deepEqual(world.faults,[]);
  }
 }finally{await arrived?.close();await moving?.close();}
});

test('the first approach checkpoint rejects a different Fall clock or spawn identity',()=>{
 for(const change of [cut=>cut.fallEnd+=.1,cut=>{cut.hit+=10;cut.spawn+=10;}]){
  const state=load();
  change(state.workerNativeAuthorityCheckpoint.encounter);
  assert.throws(()=>savedNativeAuthorityOptions(serialize(state)),/differs from its first impact or approach/);
 }
});
