import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

for(const [biome,seed] of [['manglares',123],['gran-rio',712],['volcanes',712]])test(`the first ${biome} raid keeps the paid worker sheltered and presents the two center strikes`,async()=>{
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
 try{
  await submit({kind:'pause',reason:'hiring'});
  await submit({kind:'hire',id:`${biome}-paid-hire`,selection:{olderFemale:1}});
  let current=f.snapshot(),testedHeld=false;
  for(let i=0;i<2400&&current.day===1;i++){
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(current.raid)rememberDraw();
   const result=await advance(current.elapsed<1||current.raid?.animals.length ? .05 : 1);
   current=JSON.parse(result.snapshot);
   for(const key of result.residency.missing)await submit({kind:'addChunk',key});
   if(current.raid&&!testedHeld){
    const [worker]=current.workers,[animal]=current.raid.animals;
    assert.equal(worker.status,'home');
    assert.deepEqual([worker.x,worker.z],[village.entry.x,village.entry.z]);
    assert.equal(animal.targetId,center.id);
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
  assert.equal(current.day,2);
  assert.equal(current.raid,null);
  assert.deepEqual(current.pauses,['hiring']);
  const acquired=f.records.filter(record=>record.committed&&record.kind.startsWith('animal-crop'));
  assert.deepEqual(acquired.map(r=>[r.kind,r.resources.reference.purpose]),[
   ['animal-crop-route','center'],['animal-crop-strike','center'],
   ['animal-crop-route','center'],['animal-crop-strike','center'],['animal-crop-route','retreat']]);
  assert.equal(new Set(acquired.map(r=>r.resources.reference.bodyId)).size,1);
  assert.deepEqual(acquired.map(r=>submitted.get(r.resources.reference.worldBoundary.ticket)),[0,0,0,0,0]);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.equal(hits.length,2);
  assert.equal(new Set(hits.map(event=>event.attackId)).size,2);
  assert(hits.every(event=>event.targetId===center.id));
  const damage=events.filter(event=>event.type==='StructureHit');
  assert.deepEqual(damage.map(event=>[event.structureHit.previousHp,event.structureHit.hp]),[[600,580],[580,560]]);
  assert.equal(current.structures[0].hp,560);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{release();await f.close();}
});
