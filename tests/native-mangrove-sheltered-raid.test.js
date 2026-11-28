import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

for(const [biome,seed] of [['manglares',123],['gran-rio',712],['volcanes',712]])test(`the sheltered ${biome} raid sequence presents every center strike and withdrawal`,async()=>{
 const strikes=biome==='manglares'?[2]:[2,3,4];
 const opening=await createSpatialCampaignOpening({seed,biome,culture:'mapungubwe',slotId:`${biome}-first-night`,
  ...(biome==='manglares'?{mangroveNetwork:true,mangroveSettlementVersion:2}:{})});
 const state=opening.state,[center]=state.structures,[village]=state.villages;
 const cx=Math.floor((center.x+24)/48),cz=Math.floor((center.z+24)/48);
 const bounds=[(cx-2)*48-24,(cz-2)*48-24,(cx+2)*48+24,(cz+2)*48+24];
 opening.nav.setActiveBounds(bounds);
 const chunkKeys=opening.session.core.captureResidentChunks().keys;
 const navigationView={bounds,...opening.nav.raidView};
 await opening.dispose();

 let held,release;
 const ready=new Promise(resolve=>{release=resolve;});
 const f=await nativeProductionAuthority(state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,
  async onReady(record){if(record.kind==='animal-crop-route'&&!held){held=record;await ready;}}});
 const events=[],submitted=new Map();
 const rememberDraw=()=>{
  const binding=f.host.inspect().nativeRouteFrame?.bindings.find(row=>row.nativeAnimalCrop);
  const ticket=binding?.nativeAnimalCrop.worldBoundary.ticket;
  if(ticket&&!submitted.has(ticket))submitted.set(ticket,binding.relativeTime);
 };
 const submit=async command=>{
  const result=await f.command(command);
  assert.equal(result.rejection,undefined);
  events.push(...result.events);
  return result;
 };
 const advance=seconds=>submit({kind:'advance',seconds,steps:1,nightFastForward:true});
 async function presentAbsence(elapsed){
  const {client,host}=f,nativeWorldBoundary=client.requiredNativeWorldBoundary();
  const previous=host.inspect().nativeRouteFrame;
  assert(previous.bindings.some(binding=>binding.nativeAnimalCrop?.purpose==='retreat'));
  client.beginFrame({nativeWorldBoundary});
  const encoder=client.device.createCommandEncoder();
  encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]}).end();
  client.device.queue.submit([encoder.finish()]);
  const frame=client.endFrame({nativeWorldBoundary,clock:{...f.clock,elapsed,safeUntil:elapsed,segments:[],paused:true}});
  let settled=false;
  frame.finally(()=>{settled=true;}).catch(()=>{});
  await untilProduction(f,()=>settled);
  await frame;
  const draw=host.inspect().nativeRouteFrame;
  assert.equal(draw.clockElapsed,elapsed);
  assert(draw.sequence>previous.sequence);
  assert.deepEqual(draw.bindings,[]);
 }
 try{
  await submit({kind:'pause',reason:'hiring'});
  await submit({kind:'hire',id:`${biome}-paid-hire`,selection:{olderFemale:1}});
  let current=f.snapshot(),testedHeld=false;
  for(let i=0;i<2400*strikes.length&&current.day<=strikes.length;i++){
   if(current.pauses.includes('hiring')){
    const hired=await submit({kind:'hire',id:`${biome}-paid-hire-${current.day}`,selection:{olderFemale:1}});
    current=JSON.parse(hired.snapshot);
    assert.equal(current.workers.length,1);
   }
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(current.raid)rememberDraw();
   const result=await advance(current.time<1||current.raid?.animals.length ? .05 : 1);
   current=JSON.parse(result.snapshot);
   if(result.events.some(event=>event.type==='RaidEnded'))await presentAbsence(current.elapsed);
   for(const key of result.residency?.missing??[])await submit({kind:'addChunk',key});
   if(result.events.some(event=>event.type==='RaidSpawned')){
    const [worker]=current.workers,[animal]=current.raid.animals;
    assert.equal(worker.status,'home');
    assert.deepEqual([worker.x,worker.z],[village.entry.x,village.entry.z]);
    assert.equal(animal.targetId,center.id);
   }
   if(current.raid&&!testedHeld){
    const [animal]=current.raid.animals;
    await untilProduction(f,()=>held);
    assert.equal(held.committed,false);
    const waiting=JSON.parse((await advance(.05)).snapshot).raid.animals[0];
    assert.deepEqual([waiting.x,waiting.z,waiting.hitsRemaining],[animal.x,animal.z,animal.hitsRemaining]);
    release();
    await untilProduction(f,()=>held.committed);
    await untilProduction(f,()=>{rememberDraw();return submitted.size>0;});
    testedHeld=true;
   }
  }
  assert(testedHeld);
  assert.equal(current.day,strikes.length+1);
  assert.equal(current.raid,null);
  assert.deepEqual(current.pauses,['hiring']);
  const acquired=f.records.filter(record=>record.committed&&record.kind.startsWith('animal-crop'));
  let first=0;
  for(const count of strikes){
   const raid=acquired.slice(first,first+2*count+1);
   assert.deepEqual(raid.map(r=>[r.kind,r.resources.reference.purpose]),[
    ...Array.from({length:count},()=>[['animal-crop-route','center'],['animal-crop-strike','center']]).flat(),['animal-crop-route','retreat']]);
   assert.equal(new Set(raid.map(r=>r.resources.reference.bodyId)).size,1);
   assert(raid.every(r=>submitted.get(r.resources.reference.worldBoundary.ticket)===0));
   first+=raid.length;
  }
  assert.equal(acquired.length,first);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  const total=strikes.reduce((sum,count)=>sum+count,0);
  assert.equal(hits.length,total);
  assert.equal(new Set(hits.map(event=>event.attackId)).size,total);
  assert(hits.every(event=>event.targetId===center.id));
  const damage=events.filter(event=>event.type==='StructureHit');
  const hp=[600,580,560,535,510,485,450,415,380,345].slice(0,total+1);
  assert.deepEqual(damage.map(event=>[event.structureHit.previousHp,event.structureHit.hp]),hp.slice(1).map((n,i)=>[hp[i],n]));
  assert.equal(current.structures[0].hp,hp.at(-1));
 assert.deepEqual(events.filter(event=>event.type==='RaidSpawned').map(event=>event.raidFacts.actors.map(actor=>actor.species)),
  [['warthog'],['hyena'],['buffalo']].slice(0,strikes.length));
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,strikes.length);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{release();await f.close();}
});
