import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';

test('a sheltered Sabana hyena takes the paid crop, then attacks the center and retreats',async()=>{
 const before=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz',import.meta.url))).toString();
 const animal=state=>state.raid.animals[0];
 const pose=({x,z,heading,motionPhase,hitsRemaining})=>({x,z,heading,motionPhase,hitsRemaining});
 async function play(source,{saveAtFirstReady=false,previousEpoch}={}){
  const input=deserialize(source),options=savedNativeAuthorityOptions(source);
  const manifest={epoch:'sheltered-hyena',chunks:options.chunkKeys.map(key=>{
   const [cx,cz]=key.split(',').map(Number);
   return {cx,cz,revision:1};
  })};
  let release,rig;
  const held=new Promise(resolve=>{release=resolve;});
  const acquisitions=[],journal=new Map();
  let firstReady;
  const f=await nativeProductionAuthority(input,{...options,nativeWorkerLifecycle:true,getTerrainManifest:()=>manifest,
   async onPrepare(record){
    const observed=f.snapshot();
    rig??=await originalRig(observed,manifest);
    rig.update(observed);
    await rig.prepare(record.resources);
   },
   onReady(record){
    if(record.kind!=='animal-crop-route'||firstReady)return;
    firstReady=record;
    return held;
   },
   onCommit(record,data){
    const proof=data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding;
    rig.commit(proof,data);
    acquisitions.push({kind:record.kind,reference:proof.reference});
   },
  });
  async function advance(){
   const reply=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:true});
   for(const event of reply.events)journal.set(event.id,event);
   for(const key of reply.residency?.missing??[])f.command({kind:'addChunk',key});
   rig?.update(JSON.parse(reply.snapshot));
   await f.present();
   await f.present();
  }
  try{
   for(let n=0;n<2200&&!firstReady;n++)await advance();
   assert.ok(firstReady);
   const waiting=animal(f.snapshot()),proposal=firstReady.resources;
   assert.equal(waiting.species,'hyena');
   assert.equal(waiting.targetId,'plant-14');
   assert.equal(proposal.reference.targetId,14);
   if(previousEpoch){
    assert.notEqual(proposal.worldBoundary.authorityEpoch,previousEpoch);
    assert.deepEqual(pose(waiting),pose(animal(input)));
   }
   for(let n=0;n<4;n++)await advance();
   assert.deepEqual(pose(animal(f.snapshot())),pose(waiting));
   assert.equal(acquisitions.length,0);
   if(saveAtFirstReady){
    const checkpoint=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const stored=prepareWorkerCheckpoint(checkpoint,{slotId:input.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert.equal(stored.saved,true);
    assert.equal(stored.state.workerNativeAuthorityCheckpoint.workerLifecycle,1);
    return {source:serialize(stored.state),previousEpoch:proposal.worldBoundary.authorityEpoch};
   }
   release();
   for(let n=0;n<2200&&!Array.from(journal.values()).some(event=>event.type==='RaidEnded');n++){
    await advance();
    const current=acquisitions.at(-1),frame=f.host.inspect().nativeRouteFrame;
    if(current&&current.firstAge===undefined&&frame?.worldBoundary?.ticket===current.reference.worldBoundary.ticket){
     current.firstAge=frame.bindings.find(row=>row.nativeAnimalCrop?.kind===current.reference.kind)?.relativeTime;
    }
   }
   const events=[...journal.values()];
   assert.deepEqual(acquisitions.map(({kind,reference})=>[kind,reference.purpose??null,reference.targetId,reference.bodyId]),[
    ['animal-crop-route',null,14,1],['animal-crop-strike',null,14,1],
    ['animal-crop-route','center',2,1],['animal-crop-strike','center',2,1],
    ['animal-crop-route','center',2,1],['animal-crop-strike','center',2,1],
    ['animal-crop-route','retreat',null,1],
   ]);
   assert.deepEqual(acquisitions.map(({firstAge})=>firstAge),Array(7).fill(0));
   assert.deepEqual(events.filter(e=>e.type==='CropDestroyed').map(e=>e.targetId),['plant-14']);
   assert.deepEqual(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>[e.targetId,e.attackId]),[
    ['plant-14','attack-43'],['structure-2','attack-47'],['structure-2','attack-50'],
   ]);
   assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
   const end=f.snapshot();
   assert.deepEqual(end.workers.map(({id,status})=>[id,status]),[[input.workers[0].id,'home']]);
   assert.deepEqual(end.ledger.balance,input.ledger.balance);
   assert.equal(end.plants.find(entry=>entry.id==='plant-3').alive,true);
   assert.equal(end.structures.find(entry=>entry.id==='structure-2').hp,510);
   assert.deepEqual(f.faults,[]);
  }finally{
   release();
   rig?.close();
   await f.close();
  }
 }
 const checkpoint=await play(before,{saveAtFirstReady:true});
 await play(checkpoint.source,{previousEpoch:checkpoint.previousEpoch});
});
