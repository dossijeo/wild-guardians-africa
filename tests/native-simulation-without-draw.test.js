import {openCampaignWorker} from '../tools/guardian/campaign-worker.mjs';
import test from 'node:test';
import {WORKER_SPATIAL_PROFILE} from '../src/world/wild-engine/spatial-movement-profiles.js';
import {chooseGuardianAttack} from '../tools/guardian/campaign-actions.mjs';
import {pressureWaveBirth} from '../src/simulation/raid-wave-profile.js';
import {emit as emitGameEvent,previewSpell} from '../src/simulation/game.js';
import {animalSpec} from '../src/simulation/rules.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const disk=name=>gunzipSync(readFileSync(new URL('./fixtures/'+name+'.json.gz',import.meta.url))).toString();
const step={kind:'advance',seconds:.1,steps:1,nightFastForward:false};

async function simulation(snapshot,initial=savedNativeAuthorityOptions(snapshot)){
 const {chunkKeys,...options}=initial;
 const authority=createSimulationAuthority(wasm,snapshot,chunkKeys,{...options,presentation:'none'});
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
  await authority.enableBeastPhysics(undefined,{allowEmpty:true});
 }catch(error){authority.dispose();throw error;}
 finally{globalThis.fetch=original;}
 let sequence=0;
 return {authority,dispatch:command=>executeWithDrawClock(authority,{...command,sequence:++sequence})};
}

for(const [x,hits,z=0,contact=false,down=false,saveAt,species='warthog',offRoute=false] of [
 [-16,4,1.4,'collision',false,null,'lion'],
 ...['fall','recovery','after contact'].map(cut=>[-16,4,1.4,'collision',false,cut,'lion',true]),
 ...['hyena','rhino','buffalo'].map(k=>[-16,4,1.4,false,true,null,k]),
 [-16,4,1.4,false,true,'fall','hyena'],[-16,4,1.4,false,true,'refuge','buffalo'],
 [-16,3,1.4,false,true],[-16,4,1.4,false,true],
 [-16,3,1.4,false,true,'fall'],[-16,4,1.4,false,true,'recovery'],
 [-16,4,1.4,false,true,'refuge after final attack'],[-16,4,1.4,false,true,'refuge'],
 [-16,3,1.4,false,true,'retreat'],[-16,4,1.4,false,true,'attack'],
 [-15,2],[-14,3],[-13,4],[-16,2,.4],[-16,2,1,'graze'],[-16,3,1,'graze']])
test('a raid finds a clear entrance beside Farm ('+[x,z]+') and spends its '+hits+' hits without Draw as '+species+(saveAt?' from '+saveAt:'')+(offRoute?' beside a closed gate':''),async t=>{
 const {nativeFarmArrivalRouteFixture,addOffRouteGate}=await import('./helpers/native-farm-arrival-route.js');
 const {serialize}=await import('../src/persistence/snapshots.js');
 const fixture=nativeFarmArrivalRouteFixture({peer:false});
 const state=structuredClone(fixture.state);
 fixture.close();
 const gateId=offRoute&&addOffRouteGate(state);
 if(z)state.rng=down||contact==='collision'?811107:3;
 state.dayPlan={done:false,at:state.time+.8,group:[species],actors:[{species,hits}]};
 const chunkKeys=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
 let {dispatch,authority}=await simulation(serialize(state),{nativeWorkerLifecycle:true,chunkKeys});
 t.after(()=>authority.dispose());
 let restored=false;
 await dispatch({kind:'setNavigationView',view:{bounds:[-48,-48,48,48],eye:{x,z},target:{x:z?-10:x+4,z:0}}});
 const events=[];
 let current;
 for(let i=0;i<150;i++){
  const result=await dispatch({...step,seconds:.02,steps:offRoute?10:20});
  current=JSON.parse(result.snapshot);
  const actor=current.workers[0],phase=current.raid?.animals[0].status;
  if(saveAt&&!restored&&actor.hits===(down?2:1)&&(
     saveAt==='after contact'?actor.recoveryExitRemaining>0:
     saveAt==='refuge after final attack'?actor.status==='home'&&phase==='retreating':
     saveAt==='refuge'?actor.status==='home'&&current.raid:
     saveAt==='fall'?actor.fallRemaining>0:saveAt==='recovery'?actor.recovery:
     actor.nativeRouteAdmission==='native-home'&&phase===(saveAt==='attack'?'attacking':'retreating'))){
   const cut=await dispatch({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(saved.saved,saved.reason);
   const text=JSON.stringify(saved.state);
   const forged=JSON.parse(text);
   forged.raid.animals[0].hitsRemaining++;
   assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(forged)),/first impact|Native refuge return|Native raid flight checkpoint/);
   forged.raid.animals[0].hitsRemaining--;
   forged.events=forged.events.filter(e=>e.type!==(down?'WorkerIncapacitated':'WorkerHit'));
   assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(forged)),/first impact|Native refuge return|Native raid flight checkpoint/);
   authority.dispose();
   ({dispatch,authority}=await simulation(text));
   if(saveAt==='fall'||saveAt==='recovery'){
    const first=authority.captureSceneMotion({workers:true});
    assert.equal(first.elapsed,current.elapsed);
    assert.deepEqual(first.actors.map(a=>a.id).sort(),[current.raid.animals[0].id,actor.id].sort());
   }
   restored=true;
  }
  if(down&&current.workers[0].status==='home')assert(current.workers[0].incapacitated);
  if(result.events.some(e=>e.type==='RaidSpawned')){
   const [worker]=current.workers,[animal]=current.raid.animals;
   assert.equal(animal.species,species);
   assert(Math.hypot(worker.x-animal.spawn.x,worker.z-animal.spawn.z)>animal.radius+1.1);
  }
  events.push(...result.events);
  if(!current.raid&&events.some(e=>e.type==='RaidEnded')&&(!down||current.workers[0].status==='home'))break;
 }
 for(const kind of ['RaidSpawned','RaidEnded'])assert.equal(events.filter(e=>e.type===kind).length,1);
 const contacts=events.filter(e=>e.type==='WorkerHit');
 assert.equal(contacts.length,Number(!!contact||down));
 if(contact){
  assert.equal(contacts[0].collision,contact==='collision');
  assert(contacts[0].simulationTime>events.find(e=>e.type==='RaidSpawned').simulationTime);
  assert.equal(current.workers[0].hits,1);
 }
 const collapses=events.filter(e=>e.type==='WorkerIncapacitated');
 assert.equal(collapses.length,Number(down));
 assert.equal(restored,!!saveAt);
 if(offRoute)assert.equal(current.structures.find(s=>s.id===gateId).gateOpen,0);
 if(down){
  assert(contacts[0].collision);
  assert.equal(contacts[0].targetId,collapses[0].targetId);
  assert.equal(current.workers[0].hits,2);
  assert.equal(current.workers[0].status,'home');
 }
 const strikes=events.filter(e=>e.type==='StructureHit');
 assert.equal(strikes.length,hits-contacts.length-collapses.length);
 const impacts=events.filter(e=>e.type==='AnimalLogicalHit');
 assert.equal(impacts.length,strikes.length);
 assert.equal(new Set(impacts.map(e=>e.attackId)).size,strikes.length);
 assert.equal(state.structures[0].hp-current.structures[0].hp,animalSpec(species).structure_hit_damage*strikes.length);
});

test('simulation without Draw runs whole batches through two ruins with no presentation or terrain publisher',async t=>{
 const solo=await simulation(disk('savanna-pressure-wait'));
 t.after(()=>solo.authority.dispose());
 await assert.rejects(solo.authority.attachNativeIntentControl(),/attachment unavailable/);
 await assert.rejects(solo.authority.attachNativeResourcePreparation(),/attachment unavailable/);
 await solo.dispatch({kind:'snapshot'});
 const first=JSON.parse((await solo.dispatch(step)).snapshot);
 assert.equal(first.raid.animals.length,11);
 const second=JSON.parse((await solo.dispatch(step)).snapshot);
 assert(second.elapsed>first.elapsed);
 assert(second.raid.animals.some(a=>a.x!==first.raid.animals.find(b=>b.id===a.id).x));
 const ruins=new Set(),departures=new Set();
 const batch={...step,steps:8};
 let ended=false;
 for(let i=0;i<150&&!ended;i++){
  const result=await solo.dispatch(batch);
  assert.equal(result.stepsExecuted,batch.steps);
  assert.equal(result.motionDemand,undefined);
  for(const event of result.events){
   const set=event.type==='StructureRuined'?ruins:event.type==='AnimalRetreating'?departures:null;
   if(set){
    assert(!set.has(event.targetId));
    set.add(event.targetId);
   }
   if(event.type==='RaidEnded')ended=true;
  }
 }
 assert(ended);
 assert.deepEqual(ruins,new Set(first.structures.filter(s=>s.kind==='center').map(s=>s.id)));
 assert.equal(ruins.size,2);
 assert.deepEqual(departures,new Set(first.raid.animals.map(a=>a.id)));
 assert.equal(solo.authority.nativeIntentProductionStatus().fault,null);
});

async function playWave(dispatch,state){
 const quota=new Map(state.raid.animals.map(a=>[a.id,a.hitsRemaining]));
 const attacks=new Set(),departures=new Set();
 const site=state.structures[0];
 let hp=site.hp,ends=0,previous=state.elapsed;
 for(let i=0;i<500;i++){
  const result=await dispatch(step);
  assert(result.elapsed>=previous);
  previous=result.elapsed;
  assert.deepEqual(result.residency.missing,[]);
  for(const event of result.events){
   if(event.type==='StructureHit'){
    const actor=state.raid.animals.find(a=>a.id===event.animalId);
    assert.equal(event.targetId,site.id);
    assert(!departures.has(actor.id));
    assert(quota.get(actor.id)>0);
    quota.set(actor.id,quota.get(actor.id)-1);
    hp-=actor.damageProfile.structureDamage;
    assert.equal(event.structureHit.hp,hp);
   }else if(event.type==='AnimalLogicalHit'){
    assert(!attacks.has(event.attackId));
    attacks.add(event.attackId);
   }else if(event.type==='AnimalRetreating'){
    assert.equal(quota.get(event.targetId),0);
    assert(!departures.has(event.targetId));
    departures.add(event.targetId);
   }else if(event.type==='RaidEnded')ends++;
  }
  if(ends){
   assert.equal(ends,1);
   const after=JSON.parse(result.snapshot);
   assert(!after.raid);
   assert.equal(after.structures.find(s=>s.id===site.id).hp,hp);
   assert.equal(departures.size,quota.size);
   assert.equal(attacks.size,state.raid.animals.reduce((n,a)=>n+a.hitsRemaining,0));
   assert(attacks.has(state.raid.animals.find(a=>a.attackId).attackId));
   return;
  }
 }
 assert.fail('Wave did not finish');
}

for(const mode of ['none','draw'])test('saved mixed wave spends each remaining charge once and retires all owners ('+mode+')',async t=>{
 const snapshot=disk('gran-rio712-pressure-center-strike'),state=JSON.parse(snapshot);
 if(mode==='none'){
  const solo=await simulation(snapshot);
  t.after(()=>solo.authority.dispose());
  await solo.dispatch({kind:'snapshot'});
  await playWave(async command=>{
   const result=await solo.dispatch(command);
   assert.equal(result.stepsExecuted,1);
   assert.equal(solo.authority.nativeIntentProductionStatus().fault,null);
   return result;
  },state);
  return;
 }
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(snapshot),drawCropCohort:true,emptyBeastPhysics:true});
 t.after(()=>run.close());
 const expected=state.workerNativeAuthorityCheckpoint.cropWave.acquired.length;
 await untilProduction(run,()=>run.records.filter(r=>r.committed&&r.cropBinding).length===expected);
 await playWave(async command=>{
  const response=run.dispatch(command);
  if(response instanceof Promise){
   let settled=false;
   response.finally(()=>{settled=true;}).catch(()=>{});
   await untilProduction(run,()=>settled,{publish:false});
  }
  const result=await response;
  await run.present();
  await untilProduction(run,()=>run.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  return result;
 },state);
});

async function simulationWorker(t,snapshot=disk('gran-rio712-pressure-center-strike')){
 const {client,submit}=await openCampaignWorker(savedNativeAuthorityOptions(snapshot),'no-renderer');
 t.after(()=>client.dispose());
 return {client,submit,snapshot};
}

test('production Worker restores and finishes a wave from commands alone, with no Draw channels',async t=>{
 const {submit,snapshot}=await simulationWorker(t);
 const start=await submit({kind:'snapshot'});
 await submit({kind:'pause',reason:'menu'});
 assert.equal((await submit(step)).elapsed,start.elapsed);
 await submit({kind:'resume',reason:'menu'});
 await playWave(submit,JSON.parse(snapshot));
});

for(const gate of [false,true])test('estuary raid adds terrain during a crop approach and finishes after reload, gate='+gate,{timeout:120000},async t=>{
 const raw=disk('manglares712-estuary-crop'+(gate?'-gate':''));
 const initial=JSON.parse(raw),center=initial.structures[0],plots=initial.plants.map(p=>p.id);
 assert.equal(initial.mangroveSettlementVersion,2);
 assert.equal(initial.workerNativeAuthorityCheckpoint.chunkKeys.length,9);
 assert.equal(initial.workers[0].status,'home');
 assert.equal(plots.length,2);
 assert.equal(initial.structures.some(s=>s.gate),gate);
 let {submit,client}=await simulationWorker(t,raw);
 await submit({kind:'snapshot'});
 const events=[],regions=new Set(),capture={kind:'snapshot',nativeAuthorityCheckpoint:true,visualTerrain:true};
 let restored=false,current,selected;
 for(let i=0;i<400;i++){
  const result=await submit({...step,seconds:.05,steps:4,nightFastForward:true});
  current=JSON.parse(result.snapshot);
  events.push(...result.events);
  const animal=current.raid?.animals[0];
  if(!selected&&animal){
   selected=animal.targetId;
   assert(plots.includes(selected));
   assert.equal(current.raid.reservations[animal.reservation],animal.id);
  }
  // With the batched route planner the approach can fit in the original
  // nine chunks. Stream an adjacent camera region during that approach.
  const chunks=new Set(result.residency.missing);
  if(animal&&!regions.size)chunks.add('2,2');
  for(const key of chunks){
   const add=await submit({kind:'addChunk',key});
   assert.equal(add.value,true);
   assert.equal(add.elapsed,result.elapsed);
   assert(add.nativeWorldResources.some(r=>r.kind===6&&r.chunks.some(c=>c.cx+','+c.cz===key)));
   assert(!regions.has(key));
   regions.add(key);
   const duplicate=await submit({kind:'addChunk',key});
   assert.equal(duplicate.value,false);
   assert.equal(duplicate.nativeWorldResources,undefined);
  }
  if(!restored&&animal?.status===(gate?'attacking':'walking')){
   assert.equal(animal.targetId,selected);
   assert(regions.size>0);
   const snapshot=await submit(capture);
   for(const key of regions)assert(snapshot.nativeAuthorityCheckpoint.chunkKeys.includes(key));
   const saved=prepareWorkerCheckpoint(snapshot,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(saved.saved,saved.reason);
   client.dispose();
   ({submit,client}=await simulationWorker(t,JSON.stringify(saved.state)));
   await submit({kind:'snapshot'});
   restored=true;
  }
  if(events.some(e=>e.type==='RaidEnded'))break;
 }
 assert(restored);
 assert.equal(events.filter(e=>e.type==='RaidSpawned').length,1);
 assert.deepEqual(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>e.targetId),[selected,center.id]);
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 assert.equal(current.structures[0].hp,center.hp-20);
 assert.deepEqual(current.structures.slice(1),initial.structures.slice(1));
 assert.equal(current.plants.filter(p=>p.alive).length,1);
 assert.deepEqual(current.ledger,initial.ledger);
});

for(const late of [false,true])test('shield is governed by the game clock on an acquired crop approach without Draw, late='+late,{timeout:90000},async t=>{
 const snapshot=disk('sabana714-d2-before-hyena-paid-crop-raid');
 let {client,submit}=await simulationWorker(t,snapshot);
 let state,animal;
 const tick=async()=>{
  const result=await submit({...step,seconds:.05,steps:2});
  state=JSON.parse(result.snapshot);
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
  return result.events;
 };
 await submit({kind:'snapshot'});
 for(let i=0;i<1000;i++){
  await tick();
  animal=state.raid?.animals.find(a=>a.status==='walking'&&a.targetId?.startsWith('plant-'));
  if(animal&&(!late||state.elapsed>=974))break;
 }
 assert.equal(animal?.species,'hyena');
 const plot=state.plants.find(p=>p.id===animal.targetId),balance=state.ledger.balance;
 const order={kind:'castShield',x:plot.x,z:plot.z,id:'native-shield'};
 const cast=await submit(order);
 assert.equal(cast.value,true,cast.rejection);
 assert.equal(cast.elapsed,state.elapsed);
 assert.equal(cast.events.filter(e=>e.type==='SpellActivated').length,1);
 const spell=JSON.parse(cast.snapshot).spells.find(s=>s.kind==='shield');
 assert.equal(spell.remaining,20);
 const capture={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 const current=await submit(capture);
 assert.equal(current.nativeAuthorityCheckpoint.shieldOwners.length,1);
 if(late){
  const saved=prepareWorkerCheckpoint(current,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(saved.saved,saved.reason);
  client.dispose();
  ({client,submit}=await simulationWorker(t,JSON.stringify(saved.state)));
  await submit({kind:'snapshot'});
 }
 const repeated=await submit(order);
 assert.equal(repeated.value,false);
 assert.equal(repeated.events.length,0);
 assert.deepEqual(JSON.parse(repeated.snapshot).ledger.balance,balance);
 const facts=[];
 for(let i=0;i<900;i++){
  facts.push(...await tick());
  const active=state.spells.some(s=>s.id===spell.id);
  if(Math.abs(state.elapsed-cast.elapsed-spell.remaining)>1e-6)assert.equal(active,state.elapsed<cast.elapsed+spell.remaining);
  if(!state.raid&&!active)break;
 }
 assert.equal(facts.filter(e=>e.type==='RaidEnded').length,1);
 const hits=facts.filter(e=>e.type==='AnimalLogicalHit');
 assert.equal(hits.length,animal.hitsRemaining);
 assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
 assert.equal(hits[0].targetId,plot.id);
 assert.equal(state.plants.find(p=>p.id===plot.id).alive,late);
 if(late)assert(hits.every(hit=>hit.presentation.shield&&hit.simulationTime<cast.elapsed+spell.remaining));
 else assert(hits[0].simulationTime>cast.elapsed+spell.remaining);
 assert.equal((await submit(capture)).nativeAuthorityCheckpoint.shieldOwners?.length??0,0);
});

test('a multi-animal raid keeps advancing after a crop shield expires without Draw',async t=>{
 const snapshot=disk('sabana712-blessed-millet');
 const {authority,dispatch}=await simulation(snapshot);
 t.after(()=>authority.dispose());
 async function advance(seconds){
  const result=await dispatch({...step,seconds});
  assert(!result.rejection,result.rejection);
  for(const key of result.residency?.missing??[]){
   const added=await dispatch({kind:'addChunk',key});
   assert(!added.rejection,added.rejection);
  }
  return JSON.parse(result.snapshot);
 }
 const state=await advance(.05);
 assert(state.raid.animals.filter(a=>a.status!=='gone').length>=2);
 const animal=state.raid.animals.find(a=>a.status==='entering'&&a.targetId?.startsWith('plant-'));
 const crop=state.plants.find(p=>p.id===animal?.targetId&&p.alive);
 assert(crop,'expected a live crop targeted by an incoming animal');
 // Leave the animals where the save put them and find a legal shield over the crop.
 let point;
 for(let i=-7;i<=7&&!point;i++)for(let j=-7;j<=7;j++){
  const dx=i*.25,dz=j*.25;
  if(Math.hypot(dx,dz)>1.9)continue;
  const x=crop.x+dx,z=crop.z+dz;
  if(previewSpell(state,'shield',x,z,null).valid){point={x,z};break;}
 }
 assert(point,'no legal shield centre');
 const cast=await dispatch({kind:'castShield',id:'crop-defense',...point});
 assert.equal(cast.value,true,cast.rejection);
 const spell=JSON.parse(cast.snapshot).spells.find(s=>s.kind==='shield'&&!state.spells.some(old=>old.id===s.id));
 assert(spell);
 const checkpoint=async()=> (await dispatch({kind:'snapshot',nativeAuthorityCheckpoint:true})).nativeAuthorityCheckpoint;
 const active=await checkpoint();
 const owner=active.shieldOwners.find(o=>o.spellId===spell.id);
 assert(owner);
 const shieldPolygon=p=>p.id===owner.polygonId;
 assert(active.spatialState.polygons.some(shieldPolygon));
 let current;
 for(let i=0;i<240;i++){
  current=await advance(.1);
  if(!current.spells.some(s=>s.id===spell.id))break;
 }
 assert(!current.spells.some(s=>s.id===spell.id),'shield never expired');
 assert(current.elapsed-cast.elapsed>=spell.remaining-1e-6,'shield disappeared early');
 const expired=current.elapsed;
 for(let i=0;i<10;i++)current=await advance(.1);
 assert(current.elapsed>expired,'simulation stalled after shield expiration');
 const end=await checkpoint();
 assert(!end.shieldOwners.some(o=>o.spellId===spell.id));
 assert(!end.spatialState.polygons.some(shieldPolygon));
});

test('campaign reload allows physical contention for Home without requiring the same worker to move first',async t=>{
 const initial=disk('sabana712-campaign-home'),before=JSON.parse(initial);
 const returning=before.workers.filter(w=>w.status==='returning');
 assert.equal(returning.length,6);
 assert(returning.some(w=>w.nativeRouteAdmission==='native-home'));
 let {client,submit}=await simulationWorker(t,initial);
 await submit({kind:'snapshot'});
 const capture={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 for(let attempt=0;attempt<2;attempt++){
  const result=await submit(step),state=JSON.parse(result.snapshot);
  assert.equal(result.stepsExecuted,1);
  assert(Math.abs(state.elapsed-before.elapsed-.1*(attempt+1))<1e-7);
  const workers=state.workers.filter(w=>w.status==='returning');
  assert.equal(workers.length,returning.length);
  assert(workers.some(w=>w.nativeRouteAdmission==='native-home'));
  for(const w of workers){
   const old=returning.find(other=>other.id===w.id);
   assert(old);
   assert(Math.hypot(w.x-old.x,w.z-old.z)<1);
   assert(['native-home','pending-home-resources'].includes(w.nativeRouteAdmission));
   assert.equal(w.villageId,old.villageId);
   assert.equal(w.centerId,old.centerId);
  }
  assert.equal(result.events.filter(e=>e.type==='RaidSpawned').length,0);
  if(!attempt){
   const saved=prepareWorkerCheckpoint(await submit(capture),{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(saved.saved,saved.reason);
   client.dispose();
   ({client,submit}=await simulationWorker(t,JSON.stringify(saved.state)));
   await submit({kind:'snapshot'});
  }
 }
});

for(const scenario of ['pressure','protected','flight','edge','divert','cover-and-divert'])test('Shield retains existing leases through save and expiry without Draw: '+scenario,{timeout:90000},async t=>{
 const edge=scenario==='edge',flight=scenario==='flight'||edge,divert=scenario==='divert'||scenario==='cover-and-divert';
 const protect=scenario==='protected'||edge||scenario==='cover-and-divert';
 const initial=flight?disk('canyon712-mixed-crop-strike'):disk('gran-rio712-pressure-center-strike');
 let {client,submit}=await simulationWorker(t,initial);
 await submit({kind:'snapshot'});
 const before=JSON.parse((await submit(step)).snapshot);
 const site=before.structures[0],raid=before.raid,actor=raid.animals.find(a=>a.status==='attacking');
 const target=flight?before.plants.find(p=>p.id===actor.targetId):site;
 assert.equal(raid.animals.length,flight?1:3);
 const castAt=(id,x,z)=>submit({kind:'castShield',x,z,id});
 const invalid=await castAt('overlap',actor.x,actor.z);
 assert.equal(invalid.value,false);
 assert.match(invalid.rejection,/solapa/);
 assert.equal(invalid.events.length,0);
 assert.equal(JSON.parse(invalid.snapshot).spells.length,0);
 // Target protection and obstruction of another approach are independent.
 const cast=divert?await castAt('shield',target.x+(protect?1:5),target.z+(protect?1:3)):
  await castAt('shield',target.x+(edge?-1.08:protect?0:12),target.z-(edge?1.5:0));
 assert.equal(cast.value,true,cast.rejection);
 assert.equal(cast.events.filter(e=>e.type==='SpellActivated').length,1);
 const spell=JSON.parse(cast.snapshot).spells.find(s=>s.kind==='shield');
 assert.equal(spell.remaining,20);
 if(divert){
  const crosses=a=>a.path?.some(p=>Math.hypot(p.x-spell.x,p.z-spell.z)<a.radius+spell.radius);
  assert.equal(raid.animals.filter(crosses).length,protect?1:2);
  assert.equal(Math.hypot(target.x-spell.x,target.z-spell.z)<=spell.radius,protect);
  const diverted=JSON.parse(cast.snapshot).raid;
  assert.equal(diverted.animals.find(a=>a.id===actor.id).attackId,actor.attackId);
  assert(!diverted.animals.some(crosses));
 }
 const capture={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 await submit({...step,steps:6});
 const cut=await submit(capture);
 const owners=cut.nativeAuthorityCheckpoint.shieldOwners;
 assert.equal(owners.length,1);
 assert.equal(owners[0].spellId,spell.id);
 if(flight){
  assert(cut.nativeAuthorityCheckpoint.raidFlight?.strike);
  assert.equal(JSON.parse(cut.snapshot).workers[0].status,'fleeing');
 }else assert(cut.nativeAuthorityCheckpoint.cropWave);
 const saved=prepareWorkerCheckpoint(cut,{slotId:before.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(saved.saved,saved.reason);
 client.dispose();
 const forged=structuredClone(saved.state);
 forged.workerNativeAuthorityCheckpoint.shieldOwners[0].polygonId=0;
 assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(forged)),/shield/i);
 const moved=structuredClone(saved.state);
 moved.spells[0].x+=.25;
 await assert.rejects(simulation(JSON.stringify(moved)),/shield/i);
 ({client,submit}=await simulationWorker(t,JSON.stringify(saved.state)));
 const restored=await submit(capture);
 assert.equal(restored.elapsed,cut.elapsed);
 assert.deepEqual(restored.nativeAuthorityCheckpoint.shieldOwners,owners);
 const events=[];
 let current;
 for(let i=0;i<120;i++){
  const result=await submit({...step,steps:6});
  current=JSON.parse(result.snapshot);
  events.push(...result.events);
  if(!current.raid&&current.elapsed>cast.elapsed+20)break;
 }
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 const hits=events.filter(e=>e.type==='AnimalLogicalHit');
 assert.equal(hits.length,raid.animals.reduce((sum,a)=>sum+a.hitsRemaining,0));
 assert(hits.some(e=>e.attackId===actor.attackId));
 assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
 for(const hit of hits)assert.equal(hit.presentation.shield?.id,protect?spell.id:undefined);
 if(flight){
  assert.equal(current.workers[0].status,'home');
  assert.equal(events.filter(e=>e.type==='CropDestroyed'&&e.targetId===target.id).length,edge?0:1);
  if(edge){
   assert(current.plants.find(p=>p.id===target.id)?.alive);
   assert(hits.every(hit=>hit.targetId===target.id));
  }
 }
 const damage=events.filter(e=>e.type==='StructureHit');
 assert.equal(damage.length,protect?0:flight?1:hits.length);
 const hp=damage.reduce((value,e)=>{
  const a=raid.animals.find(a=>a.id===e.animalId);
  return value-(a.damageProfile?.structureDamage??animalSpec(a.species).structure_hit_damage);
 },site.hp);
 assert.equal(current.structures[0].hp,hp);
 assert(!current.spells.some(s=>s.id===spell.id));
 assert.equal((await submit(capture)).nativeAuthorityCheckpoint.shieldOwners?.length??0,0);
});

test('a save immediately after hiring queues workers sharing the village doorway',async t=>{
 const first=await simulationWorker(t,disk('sabana714-d3-before-paid-harvest'));
 const hire=await first.submit({kind:'hire',id:'crew',selection:{olderFemale:2}});
 const state=JSON.parse(hire.snapshot);
 assert.equal(state.workers.length,2);
 const cut=await first.submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
 const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(saved.saved,saved.reason);
 first.client.dispose();
 const {submit}=await simulationWorker(t,JSON.stringify(saved.state));
 const moved=new Set();
 for(let i=0;i<20&&moved.size<2;i++){
   const next=JSON.parse((await submit({...step,steps:10})).snapshot);
   for(const w of next.workers){
     const start=state.workers.find(a=>a.id===w.id);
     if(Math.hypot(w.x-start.x,w.z-start.z)>1)moved.add(w.id);
   }
 }
 assert.equal(moved.size,2);
});

test('shield survives a save with two hires and expires during harvest without a viewer',{timeout:60000},async t=>{
 let {submit,client}=await simulationWorker(t,disk('sabana714-d3-before-paid-harvest'));
 const hire=await submit({kind:'hire',id:'paid',selection:{youngMale:2}});
 const state=JSON.parse(hire.snapshot),crop=state.plants.find(p=>p.alive);
 assert.equal(state.workers.length,2);
 const order={kind:'castShield',x:crop.x,z:crop.z,id:'native-shield'};
 const cast=await submit(order);
 assert.equal(cast.value,true,cast.rejection);
 assert.equal(cast.events.filter(e=>e.type==='SpellActivated').length,1);
 const capture={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 await submit({...step,steps:8});
 const cut=await submit(capture);
 const owners=cut.nativeAuthorityCheckpoint.shieldOwners;
 assert.equal(owners.length,1);
 const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(saved.saved,saved.reason);
 client.dispose();
 ({client,submit}=await simulationWorker(t,JSON.stringify(saved.state)));
 const restored=await submit(capture);
 assert.equal(restored.elapsed,cut.elapsed);
 assert.deepEqual(restored.nativeAuthorityCheckpoint.shieldOwners,owners);
 const again=await submit({...order,id:'cooldown'});
 assert.equal(again.value,false);
 assert.equal(again.events.length,0);
 assert.deepEqual(JSON.parse(again.snapshot).ledger.balance,state.ledger.balance);
 const events=[];
 for(let i=0;i<60;i++){
  const result=await submit({...step,steps:8});
  const current=JSON.parse(result.snapshot);
  assert.equal(current.workers.length,2);
  assert.equal(current.spells.some(s=>s.id===owners[0].spellId),result.elapsed<cast.elapsed+20-1e-6);
  events.push(...result.events);
  if(events.some(e=>e.type==='CrateDelivered'))break;
 }
 for(const type of ['CropPicked','CrateDelivered'])assert.equal(events.filter(e=>e.type===type).length,1);
 const end=await submit(capture);
 assert.equal(end.nativeAuthorityCheckpoint.shieldOwners?.length??0,0);
});

test('simulation-only expiry retains the civilian and releases the shield polygon',async t=>{
 const fixture=JSON.parse(disk('desierto983-gated-flight-input'));
 const {deserialize,serialize}=await import('../src/persistence/snapshots.js');
 const state=deserialize(fixture.snapshot);
 state.structures=state.structures.filter(item=>!item.gate);
 state.dayPlan={done:true};
 const due=31.925;
 state.spells.push({id:'simultaneous-shield',kind:'shield',x:-14,z:8.2,radius:1.95,remaining:due-state.elapsed});
 const {dispatch,authority}=await simulation(serialize(state),{nativeWorkerLifecycle:true,chunkKeys:fixture.chunkKeys,navigationView:fixture.navigationView});
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 let r;
 for(let i=0;i<200;i++){
  r=await dispatch({...step,seconds:.02,steps:10});
  const current=JSON.parse(r.snapshot);
  assert.equal(current.workers[0].id,state.workers[0].id);
  if(r.elapsed>=due-1e-8){assert.equal(current.spells.length,0);break;}
  assert.equal(current.spells.length,1);
 }
 assert(r.elapsed>=due-1e-8);
 assert((await dispatch(step)).elapsed>due);
 const result=await dispatch({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
 assert.equal(result.nativeAuthorityCheckpoint.shieldOwners?.length??0,0);
});

async function motionTerrain(t,snapshot){
 const {createSpatialGameSession}=await import('../src/world/wild-engine/spatial-game-session.js');
 const {createWebGpuTerrainResidency}=await import('../src/rendering/webgpu-terrain-residency.js');
 const {createConfirmedTerrainSupport}=await import('../src/rendering/confirmed-terrain-support.js');
 const {Scene,MeshBasicMaterial,DoubleSide}=await import('three');
 const game=JSON.parse(snapshot),world=createSpatialGameSession(wasm,game,{loaded:()=>new Map(),onData(){}});
 const scene=new Scene(),material=new MeshBasicMaterial({side:DoubleSide});
 const residency=createWebGpuTerrainResidency({scene,material,waterMaterial:material});
 const manifest={epoch:'native',chunks:[]};
 for(const key of savedNativeAuthorityOptions(snapshot).chunkKeys){
  const [cx,cz]=key.split(',').map(Number);
  if(world.core.selectChunk(cx,cz)<0)world.core.addChunk(cx,cz);
  residency.replace(world.core.chunkPayload(),1,manifest.epoch);
  manifest.chunks.push({cx,cz,revision:1});
 }
 const terrain=createConfirmedTerrainSupport({residency});
 t.after(()=>{terrain.dispose();residency.dispose();material.dispose();world.dispose();});
 return {terrain,residency,manifest};
}

test('a late viewer receives current native programs and a slow rig never delays or resurrects an attack',{timeout:60000},async t=>{
 const {client,submit,snapshot}=await simulationWorker(t);
 const {createSceneMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {createAnimalProgramMotion}=await import('../src/rendering/animal-program-motion.js');
 const {terrain,manifest}=await motionTerrain(t,snapshot);
 const first=await submit({kind:'snapshot'});
 const {port1,port2}=new MessageChannel();
 client.observeSceneMotion(port1);
 // Do not start the viewer until the Worker has advanced. Only one packet
 // can be queued in the port. The next one must skip directly to the live cut.
 const next=await submit({...step,steps:5});
 assert(next.elapsed>first.elapsed);
 // Unchanged motion does not require an update after half a second.
 // Pause while the first packet is still unread to require an immediate anchor.
 const pause=await submit({kind:'pause',reason:'menu'});
 const received=[],faults=[],loaded=new Set();
 let release,late,disposed=false;
 port2.addEventListener('message',({data})=>received.push(data));
 const view=createSceneMotionView(port2,{onError:error=>faults.push(error),
  async prepare(program,signal){
   const {reference:r}=program;
   assert(!loaded.has(r.worldBoundary.ticket),'unchanged program uploaded twice');
   loaded.add(r.worldBoundary.ticket);
   const support=terrain.prepareAnimalCrop(program,{terrainManifest:manifest});
   assert(support?.valid(),'missing terrain for '+r.actorId);
   const gpu=createAnimalProgramMotion(r,support,{observed:true});
   if(r.kind===27&&!late){
    late={signal,ticket:r.worldBoundary.ticket,id:'animal-'+r.actorId};
    await new Promise(resolve=>{release=resolve;});
   }
   return {...gpu,valid:support.valid,dispose(){gpu.motion.dispose();if(late?.ticket===r.worldBoundary.ticket)disposed=true;}};
  }});
 t.after(()=>{release?.();view.close();});
 async function until(condition){
  for(let i=0;i<2000;i++){
   if(faults.length)throw faults[0];
   if(condition())return;
   await new Promise(r=>setTimeout(r,1));
  }
  assert.fail('Viewer missed the latest publication '+JSON.stringify(view.status()));
 }
 await until(()=>release&&view.status().elapsed===next.elapsed);
 assert.equal(received[1].sequence,pause.sequence);
 assert.equal(received[1].paused,true);
 const route=received.at(-1).actors.find(a=>a.program?.reference.kind===26);
 assert(route,'Expected a currently acquired animal route');
 await until(()=>!!view.sample(route.id)?.resource);
 const sample=view.sample(route.id,received[1].anchorMs);
 assert(sample.age>0);
 const {motion,clockNode,sampleAt}=sample.resource;
 const start=motion.sample(motion.clockEpoch);
 clockNode.value=sample.age;
 const current=motion.sample(sampleAt());
 assert(Math.hypot(current.x-start.x,current.z-start.z)>.1);

 const paused=received.at(-1);
 assert.equal(view.clock().safeUntil,paused.elapsed);
 assert.deepEqual(view.clock().segments,[]);
 assert.equal(view.sample(route.id,paused.anchorMs+600000).elapsed,paused.elapsed);
 await submit({kind:'resume',reason:'menu'});
 await until(()=>!received.at(-1)?.paused);
 const shared=view.clock();
 assert.equal(shared.observed,true);
 assert.equal(shared.sequence,received.at(-1).serial);
 assert(Object.isFrozen(shared)&&Object.isFrozen(shared.segments));
 const programs=new Map(received.flatMap(p=>p.actors.filter(a=>a.program).map(a=>[a.id+':'+a.ticket,a.program.reference])));
 const horizons=received.at(-1).actors.filter(a=>a.ticket!==null).map(a=>programs.get(a.id+':'+a.ticket)?.endTime);
 assert(horizons.length>=2&&horizons.every(Number.isFinite));
 assert.equal(shared.safeUntil,Math.max(...horizons));
 assert(Math.min(...horizons)<shared.safeUntil);
 assert.equal(view.sample(route.id,received.at(-1).anchorMs+600000).elapsed,sample.reference.endTime);
 const events=[];
 for(let i=0;i<10&&!late.signal.aborted;i++){
  const result=await submit({...step,steps:5});
  events.push(...result.events);
 }
 await until(()=>late.signal.aborted);
 assert(events.some(e=>e.type==='AnimalLogicalHit'));
 release();await until(()=>disposed);
 assert.notEqual(view.sample(late.id)?.reference?.worldBoundary.ticket,late.ticket);
 // Replace a live subscriber. Its successor has no prior program cache.
 const replacement=new MessageChannel(),fresh=[];
 replacement.port2.onmessage=({data})=>fresh.push(data);
 t.after(()=>replacement.port2.close());
 const advancing=submit(step);
 client.observeSceneMotion(replacement.port1);
 const committed=await advancing;
 events.push(...committed.events);
 await until(()=>view.status().closed&&fresh.length);
 assert.equal(fresh[0].sequence,committed.sequence);
 assert.equal(fresh[0].elapsed,committed.elapsed);
 assert.equal(view.sample(route.id),null);
 assert.equal(view.clock(),null);
 assert(fresh[0].actors.some(a=>a.ticket));
 assert(fresh[0].actors.every(a=>!a.ticket||a.program));
 // This receiver never acknowledges anything. Simulation must finish anyway.
 for(let i=0;i<120&&!events.some(e=>e.type==='RaidEnded');i++)
  events.push(...(await submit({...step,steps:8})).events);
 assert.equal(events.filter(e=>e.type==='AnimalLogicalHit').length,8);
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 assert.equal(fresh.length,1);
 replacement.port2.postMessage({kind:'motionReceived',serial:1});
 await until(()=>fresh.length>1);
 assert.deepEqual(fresh[1].actors,[]);
 assert.deepEqual(faults,[]);
});

test('native hire, harvest and delivery survive a disk restart without any renderer',{timeout:90000},async t=>{
 const snapshot=disk('sabana714-d3-before-paid-harvest');
 const {submit}=await simulationWorker(t,snapshot);
 const options=savedNativeAuthorityOptions(snapshot);
 await submit({kind:'setNavigationView',view:options.navigationView});
 const hired=await submit({kind:'hire',id:'third-paid-turn',selection:{youngMale:1}});
 assert.equal(hired.events.filter(e=>e.type==='HiringConfirmed').length,1);
 const worker=JSON.parse(hired.snapshot).workers[0];
 assert.equal(worker.nativeRouteAdmission,'native-farm-arrival');
 const events=[],seen=new Set();
 const batch={...step,steps:8};
 async function advance(run){
  const r=await run(batch);
  assert.equal(r.stepsExecuted,batch.steps);
  assert.deepEqual(r.residency.missing,[]);
  assert.equal(r.centerMotionPublication,undefined);
  events.push(...r.events);
  const state=JSON.parse(r.snapshot);
  seen.add(state.workers[0].nativeRouteAdmission);
  return state;
 }
 for(let i=0;i<80&&!seen.has('native-delivery');i++)await advance(submit);
 assert(seen.has('native-task')&&seen.has('native-action')&&seen.has('native-delivery'));
 const cut=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true});
 const optionsForDisk={slotId:JSON.parse(snapshot).slotId,policy:{nativeAuthority:true},savedAt:1};
 const saved=prepareWorkerCheckpoint(cut,optionsForDisk);
 assert(saved.saved);
 const crate=saved.state.crates.find(c=>c.carrierId===worker.id);
 assert(crate&&!crate.delivered);
 const forged=JSON.parse(cut.snapshot);
 forged.crates.find(c=>c.id===crate.id).carrierId='worker-999';
 assert.throws(()=>prepareWorkerCheckpoint({...cut,snapshot:JSON.stringify(forged)},optionsForDisk));
 const restored=await simulationWorker(t,JSON.stringify(saved.state));
 const start=await restored.submit({kind:'snapshot'});
 assert.equal(start.elapsed,cut.elapsed);
 const paused=await restored.submit({kind:'pause',reason:'menu'});
 assert.equal((await restored.submit(batch)).elapsed,paused.elapsed);
 await restored.submit({kind:'resume',reason:'menu'});
 let end;
 for(let i=0;i<40&&!seen.has('native-idle');i++)end=await advance(restored.submit);
 assert(seen.has('native-idle'));
 assert.equal(end.workers[0].crateId,null);
 assert.deepEqual(events.filter(e=>e.type==='CropPicked').map(e=>e.crateId),[crate.id]);
 assert.deepEqual(events.filter(e=>e.type==='CrateDelivered').map(e=>e.targetId),[crate.id]);
 // Game settles fractional crop values to whole coins, rounding up.
 assert.deepEqual(crate.value,{n:'1602',d:'5'});
 assert.deepEqual(end.ledger.entries['deliver:'+crate.id],{n:'321',d:'1'});
 assert.equal(BigInt(end.ledger.balance.n)-BigInt(saved.state.ledger.balance.n),321n);
});

test('a change of direction at a shield preserves the pending crop and the four downed animals',{timeout:240000},async t=>{
 const snapshot=disk('sabana712-shield-turn');
 const worker=await simulationWorker(t,snapshot);
 const advance=()=>worker.submit({...step,steps:10,nightFastForward:true});
 let result;
 for(let i=0;i<5;i++)result=await advance();
 let state=JSON.parse(result.snapshot);
 const ids=state.raid.animals.map(a=>a.id);
 const hits=[];
 for(let i=0;i<4;i++){
  const target=state.raid.animals.find(a=>a.id===ids[i]);
  const cast=await worker.submit({kind:'castAttack',id:'turn-'+i,targetId:target.id,x:target.x,z:target.z});
  assert.equal(cast.value,true);
  hits.push(...cast.events.filter(e=>e.type==='GuardianMagicHit'));
  if(i===1)assert.equal((await worker.submit({kind:'castShield',id:'turn-shield',x:78.5,z:25.5})).value,true);
  for(let j=0;j<2;j++){
   result=await advance();
   hits.push(...result.events.filter(e=>e.type==='GuardianMagicHit'));
  }
  state=JSON.parse(result.snapshot);
 }
 const protectedActor=state.raid.animals.find(a=>a.approachShieldId);
 assert(protectedActor);
 const down=state.raid.animals.filter(a=>a.magicDown).map(a=>[a.id,a.magicHealth]);
 assert.equal(down.length,4);
 const cut=await worker.submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
 const checkpoint=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});
 assert.deepEqual(hits.map(e=>e.targetId),ids.slice(0,4));
 assert.equal(checkpoint.saved,true);
 const altered=JSON.parse(cut.snapshot);
 altered.raid.animals.find(a=>a.id===protectedActor.id).approachShieldId='spell-999999';
 assert.throws(()=>prepareWorkerCheckpoint({...cut,snapshot:JSON.stringify(altered)},
  {slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1}),/another source/);
 worker.client.dispose();
 const restored=await simulationWorker(t,JSON.stringify(checkpoint.state));
 const after=await restored.submit({...step,steps:2});
 const current=JSON.parse(after.snapshot);
 assert.equal(current.raid.reservations[protectedActor.reservation],protectedActor.id);
 assert.deepEqual(current.raid.animals.filter(a=>a.magicDown).map(a=>[a.id,a.magicHealth]),down);
 assert(!after.events.some(e=>e.type==='GuardianMagicHit'));
 let cleared=false;
 for(let i=0;i<30;i++){
  const out=await restored.submit({...step,steps:10,nightFastForward:true});
  for(const key of out.residency.missing)await restored.submit({kind:'addChunk',key});
  const resumed=JSON.parse(out.snapshot);
  assert(!out.events.some(e=>e.type==='GuardianMagicHit'));
  if(!resumed.spells.length&&!resumed.raid?.animals.some(a=>a.magicDown)){cleared=true;break;}
 }
 assert(cleared);
});

async function paidGateEnclosure(t,count){
 const {createSpatialCampaignOpening}=await import('../tools/experiments/spatial-campaign-opening.mjs');
 const {serialize}=await import('../src/persistence/snapshots.js');
 const opening=await createSpatialCampaignOpening({seed:712,biome:'gran-rio',culture:'mapungubwe',slotId:'river-enclosure'});
 const {state,nav,session}=opening;
 const chunkKeys=session.core.captureResidentChunks().keys,navigationView={bounds:nav.activeBounds,...nav.raidView};
 await opening.dispose();
 const {dispatch,authority}=await simulation(serialize(state),{nativeWorkerLifecycle:true,chunkKeys,navigationView});
 t.after(()=>authority.dispose());
 const place=(id,x,z,material='zarzas')=>({kind:'placeStructure',id,structure:{kind:'wall',gate:true,material,x,z,yaw:0}});
 for(const c of [
  {kind:'plant',id:'river-north-enclosed-banana',species:'platano',x:86.5,z:10},
  place('river-plantation-north-palisade',86.5,13,'empalizada'),
  {kind:'buildWallChain',id:'river-closed-plantation',material:'empalizada',points:[[88.5,13],[90.5,9],[90.5,6],[82.5,6],[82.5,9],[84.5,13]],options:{smooth:false,snap:false}}
 ]){
  const res=await dispatch(c);
  assert(res.value,c.id+': '+res.rejection);
 }
 // Hiring must be possible even when the enclosure predates the first contract.
 const {x:doorX,z:doorZ}=state.villages[0].entry;
 const atDoor=await dispatch(place('at-door',doorX,doorZ));
 assert(!atDoor.value);
 const paid=[];
 for(let z=0;z>=-24&&paid.length<count-1;z-=4)for(let x=76;x>=60&&paid.length<count-1;x-=2){
  const id='outlying-'+x+'-'+(-z);
  if((await dispatch(place(id,x,z))).value)paid.push(id);
 }
 assert.equal(paid.length,count-1);
 await dispatch({kind:'openInitialHiring'});
 const hire=await dispatch({kind:'hire',id:'river-north-hire',selection:{youngMale:1}});
 assert(hire.events.some(e=>e.type==='HiringConfirmed'),hire.rejection);
 for(let i=0;i<115;i++){
  const out=await dispatch({...step,steps:32,nightFastForward:false});
  for(const key of out.residency?.missing??[])await dispatch({kind:'addChunk',key});
 }
 const cut=await dispatch({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
 const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(saved.saved,saved.reason);
 assert(!Object.hasOwn(saved.state.ledger.entries,'at-door'));
 for(const id of paid)assert.deepEqual(saved.state.ledger.entries[id],{n:'-10',d:'1'});
 return saved.state;
}

const savedEnclosures=['gran-rio712-direct-palisade-before-night','gran-rio712-two-gates-before-first-night'];
test('Guardian interruption preserves an enclosure as a valid attack target', {timeout:90000}, async t=>{
 const {submit}=await simulationWorker(t,disk('gran-rio712-direct-palisade-before-night'));
 let interrupted,hitCount=0;
 for(let i=0;i<180;i++){
  const out=await submit({...step,steps:16});
  for(const key of out.residency?.missing??[])await submit({kind:'addChunk',key});
  const state=JSON.parse(out.snapshot);
  if(!interrupted){
   const attack=chooseGuardianAttack(state,'interrupt-at-enclosure');
   if(!attack)continue;
   const hit=await submit(attack);
   assert.equal(hit.value,true,hit.rejection);
   assert.equal(hit.events.filter(e=>e.type==='GuardianMagicHit').length,1);
   interrupted=attack.targetId;
   continue;
  }
  for(const e of out.events){
   if(e.type==='StructureHit'&&e.animalId===interrupted){
    assert.equal(state.structures.find(s=>s.id===e.targetId)?.kind,'wall');
    hitCount++;
   }
   if(e.type==='RaidEnded'){
    assert.equal(hitCount,2);
    return;
   }
  }
 }
 assert.fail('raid did not finish after interruption');
});

for(const [count,legacy,hp=120] of [[1,true],...[120,60,40].flatMap(hp=>savedEnclosures.map((_,i)=>[i+1,false,hp])),...[3,5,8].map(n=>[n,false,40])])
test('the first raid attacks its chosen palisade at '+hp+' HP '+(legacy?'from a pre-pressure plan':'with '+count+' gates'),{timeout:240000},async t=>{
 const fixture=savedEnclosures[count-1];
 const initial=fixture?JSON.parse(disk(fixture)):await paidGateEnclosure(t,count);
 if(legacy)for(const key of ['pressureVersion','pressureFacts','waves','actors'])delete initial.nightPlan[key];
 const gates=initial.structures.filter(s=>s.gate),[target,...others]=gates;
 assert.equal(gates.length,count);
 assert.equal(target.hp,120);
 if(fixture)for(const peer of others){
  const placement=initial.events.find(e=>e.type==='PlacementCommitted'&&e.targetId===peer.id);
  assert.deepEqual(initial.ledger.entries[placement.commandId],{n:'-10',d:'1'});
 }
 let text=JSON.stringify(initial);
 if(hp!==target.hp){
  const {hitStructure}=await import('../src/simulation/rules.js');
  const {deserialize,serialize}=await import('../src/persistence/snapshots.js');
  const game=deserialize(text);
  assert(hitStructure(game.structures.find(s=>s.id===target.id),target.hp-hp,game.elapsed,game));
  text=serialize(game);
 }
 const hits=new Set(),ruins=[];
 let worker=await simulationWorker(t,text);
 const restored=new Set();
 for(let i=0;i<80;i++){
  const out=await worker.submit({...step,steps:16});
  for(const key of out.residency?.missing??[])await worker.submit({kind:'addChunk',key});
  const state=JSON.parse(out.snapshot);
  for(const other of others){
   const untouched=state.structures.find(s=>s.id===other.id);
   assert.equal(untouched.gateOpen,0);
   assert.equal(untouched.hp,other.hp);
  }
  for(const event of out.events)if(event.type==='StructureRuined')ruins.push(event.targetId);
  for(const event of out.events)if(event.type==='AnimalLogicalHit'){
   if(hp===40&&hits.size===1){
    const wall=initial.structures.find(s=>s.id===event.targetId);
    assert(wall?.kind==='wall'&&!wall.gate);
    assert.equal(state.structures.find(s=>s.id===wall.id).hp,wall.hp-20);
   }else assert.equal(event.targetId,target.id);
   assert(event.attackId&&!hits.has(event.attackId));
   hits.add(event.attackId);
  }
  const gate=state.structures.find(s=>s.id===target.id);
  assert.equal(gate.hp,ruins.length?0:Math.max(20,hp-20*hits.size));
  if(hits.size&&!restored.has(gate.status)){
   const cut=await worker.submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   const checkpoint=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(checkpoint.saved,checkpoint.reason);
   worker.client.dispose();
   worker=await simulationWorker(t,JSON.stringify(checkpoint.state));
   restored.add(gate.status);
  }
  if(out.events.some(e=>e.type==='RaidEnded')){
   assert.deepEqual([...restored],hp===120?['intact']:hp===60?['intact','collapsing','ruined']:['collapsing','ruined']);
   assert.equal(hits.size,2);
   assert.equal(gate.status,hp===120?'intact':'ruined');
   assert.deepEqual(ruins,hp===120?[]:[target.id]);
   assert.equal(state.structures[0].hp,initial.structures[0].hp);
   return;
  }
 }
 assert.fail('raid did not end');
});

test('multiple crops lost together leave a clear exit in the live Worker',{timeout:150000},async t=>{
 const snapshot=disk('pressure-before-retreat-stop');
 const {submit}=await simulationWorker(t,snapshot);
 const original=JSON.parse(snapshot);
 const leaving=original.raid.animals.filter(a=>a.status==='retreating');
 assert.equal(leaving.length,1);
 const [actor]=leaving,exit=actor.exit??actor.spawn;
 const attacks=new Set(),losses=new Set();
 for(let n=0;n<50;n++){
  const result=await submit({...step,seconds:.8,steps:1});
  const state=JSON.parse(result.snapshot);
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
  for(const event of result.events){
   if(event.type==='AnimalLogicalHit'||event.type==='AnimalLogicalMiss'){
    assert(!attacks.has(event.attackId));
    attacks.add(event.attackId);
   }
   if(event.type==='CropDestroyed'){
    assert(!losses.has(event.targetId));
    losses.add(event.targetId);
    assert.equal(state.plants.find(p=>p.id===event.targetId)?.alive,false);
   }
   assert(!(event.type==='AnimalRetreating'&&event.targetId===actor.id));
  }
  const current=state.raid?.animals.find(a=>a.id===actor.id);
  if(current?.status==='gone'){
   assert.deepEqual([current.x,current.z],[Math.fround(exit.x),Math.fround(exit.z)]);
   assert(losses.size>=2&&attacks.size>0);
   return;
  }
  assert.equal(current?.status,'retreating');
  assert.equal(current.hitsRemaining,0);
 }
 assert.fail('The retreat did not reach its exit');
});

async function pressureEnclosure(name='gran-rio712-two-gates-before-first-night'){
 const {planNight}=await import('../src/simulation/raids.js');
 const {hitStructure}=await import('../src/simulation/rules.js');
 const {deserialize,serialize}=await import('../src/persistence/snapshots.js');
 const game=deserialize(disk(name));
 // Advance the pressure planner only. The paid enclosure is unchanged.
 while(game.day<6){game.day++;game.nightPlan=null;planNight(game);}
 return {game,serialize,hitStructure};
}

for(const [kind,hp] of [['gate',40],['solid',60],['solid',45]])
test('a wave finishes its remaining attacks after losing a '+kind+' at '+hp+' HP',{timeout:90000},async t=>{
 const {game,serialize,hitStructure}=await pressureEnclosure();
 const [gate,peer]=game.structures.filter(s=>s.gate);
 const wall=kind==='gate'?gate:game.structures.find(s=>s.id==='structure-6');
 assert(hitStructure(wall,wall.hp-hp,game.elapsed,game));
 assert.equal(wall.hp,hp);
 let worker=await simulationWorker(t,serialize(game));
 const strikes=new Set(),hits=[],ruins=[],resumed=[];
 let budget;
 for(let i=0;i<600;i++){
  const out=await worker.submit({...step,steps:16});
  for(const key of out.residency?.missing??[])await worker.submit({kind:'addChunk',key});
  const state=JSON.parse(out.snapshot);
  if(!budget&&state.raid?.animals.length===4)budget=new Map(state.raid.animals.map(a=>[a.id,a.hitsRemaining]));
  for(const e of out.events){
   if(e.type==='AnimalLogicalHit'){
    assert(!strikes.has(e.attackId));
    strikes.add(e.attackId);
   }
   if(e.type==='StructureHit')hits.push(e);
   if(e.type==='StructureRuined')ruins.push(e.targetId);
  }
  const status=state.structures.find(s=>s.id===wall.id).status;
  if(status!=='intact'&&!resumed.includes(status)){
   const cut=await worker.submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   const checkpoint=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(checkpoint.saved,status+': '+checkpoint.reason);
   if(kind==='gate'&&status==='collapsing'){
    for(const change of [{hp:wall.maxHp},{gateOpen:.5},{collapseRemaining:8}]){
     const invalid=structuredClone(checkpoint.state);
     Object.assign(invalid.structures.find(s=>s.id===wall.id),change);
     await assert.rejects(simulation(JSON.stringify(invalid)),/cannot bootstrap this roster/);
    }
   }
   worker.client.dispose();
   worker=await simulationWorker(t,JSON.stringify(checkpoint.state));
   const first=await worker.submit({kind:'snapshot'});
   assert.equal(first.elapsed,cut.elapsed);
   assert.equal(JSON.parse(first.snapshot).structures.find(s=>s.id===wall.id).status,status);
   resumed.push(status);
  }
  if(out.events.some(e=>e.type==='RaidEnded')){
   assert.deepEqual(resumed,['collapsing','ruined']);
   assert.equal(strikes.size,10);
   assert.deepEqual(ruins,[wall.id]);
   assert.equal(hits.length,strikes.size);
   for(const [id,count] of budget)assert.equal(hits.filter(e=>e.animalId===id).length,count);
   const broken=state.structures.find(s=>s.id===wall.id);
   assert.equal(broken.status,'ruined');assert.equal(broken.hp,0);
   const survivor=state.structures.find(s=>s.id===peer.id);
   assert.equal(survivor.hp,peer.hp);assert.equal(survivor.gateOpen,0);
   assert.equal(state.structures[0].hp,game.structures[0].hp);
   const contact=hits.find(e=>e.targetId===wall.id);
   if(hp!==60)assert(hits.some(e=>e.animalId===contact.animalId&&e.targetId!==wall.id&&e.simulationTime>contact.simulationTime));
   return;
  }
 }
 assert.fail('raid did not finish');
});

for(const layout of ['intact','adjacent','all'])
test('a wave clears the enclosure with '+layout+' defenses',{timeout:90000},async t=>{
 const intact=layout==='intact';
 const {game,serialize,hitStructure}=await pressureEnclosure(intact?'gran-rio712-direct-palisade-before-night':undefined);
 const [gate,peer]=game.structures.filter(s=>s.gate);
 if(!intact){
  assert(hitStructure(gate,gate.hp-40,game.elapsed,game));
  for(const w of game.structures){
   if(w.kind!=='wall'||w.gate||w.material!=='empalizada')continue;
   if(layout==='all'||w.id==='structure-6'||w.id==='structure-7')assert(hitStructure(w,w.hp-45,game.elapsed,game));
  }
 }
 const {submit,snapshot}=await simulationWorker(t,serialize(game));
 if(intact){
  const view={...savedNativeAuthorityOptions(snapshot).navigationView,eye:{x:88,z:20},target:{x:88,z:0}};
  await submit({kind:'setNavigationView',view});
 }
 const attacks=new Set(),ruins=new Set(),byActor=new Map();
 let budget;
 for(let i=0;i<200;i++){
  const out=await submit({...step,steps:16});
  for(const key of out.residency?.missing??[])await submit({kind:'addChunk',key});
  const state=JSON.parse(out.snapshot);
  if(!budget&&state.raid?.animals.length===4)budget=new Map(state.raid.animals.map(a=>[a.id,a.hitsRemaining]));
  for(const e of out.events){
   if(e.type==='AnimalLogicalHit'){
    assert(!attacks.has(e.attackId));
    assert(!ruins.has(e.targetId));
    attacks.add(e.attackId);
   }
   const id=e.type==='StructureHit'?e.animalId:
    e.type==='AnimalLogicalHit'&&e.agriculturalImpact?.hits.find(h=>h.central)?.animalId;
   if(id)byActor.set(id,(byActor.get(id)??0)+1);
   if(e.type==='StructureRuined'){
    assert(!ruins.has(e.targetId));
    ruins.add(e.targetId);
   }
  }
  if(out.events.some(e=>e.type==='RaidEnded')){
   assert.equal(attacks.size,10);
   assert.deepEqual(byActor,budget);
   if(intact)assert.equal(ruins.size,0);
   else{
    assert(ruins.has(gate.id));
    assert(ruins.size>=(layout==='all'?4:3));
    assert.equal(state.structures.find(s=>s.id===peer.id).hp,peer.hp);
    assert(state.structures[0].hp<game.structures[0].hp);
   }
   return;
  }
 }
 assert.fail('raid did not finish');
});

test('a concurrent return and an attack on a different leaf survive save and load', {timeout:180000}, async t=>{
 const snapshot=disk('desierto259-natural-second-dawn');
 const chunkKeys=Array.from({length:90},(_,i)=>(Math.floor(i/9)-3)+','+(i%9-4));
 const {dispatch,authority}=await simulation(snapshot,{chunkKeys,nativeWorkerLifecycle:true});
 t.after(()=>authority.dispose());
 await dispatch({kind:'setNavigationView',view:{bounds:[-120,-168,312,216],eye:{x:57,z:8},target:{x:60,z:0}}});
 let submit=dispatch,paid,restored=false;
 const hits=new Set(),damage=[],ruins=[];
 for(let i=0;i<450;i++){
  const out=await submit({...step,steps:10});
  for(const key of out.residency?.missing??[])await submit({kind:'addChunk',key});
  const state=JSON.parse(out.snapshot);
  if(state.pauses.includes('hiring')){
   const hire=await submit({kind:'hire',id:'hire',selection:{olderFemale:1}});
   assert(hire.events.some(e=>e.type==='HiringConfirmed'));
  }else if(!paid&&state.elapsed>=620){
   const buy=await submit({kind:'placeStructure',id:'spare',structure:{kind:'wall',gate:true,material:'zarzas',x:55,z:-6,yaw:0}});
   paid=buy.events.find(e=>e.type==='PlacementCommitted')?.targetId;
   assert(paid,buy.rejection);
  }
  const [worker]=state.workers,animal=state.raid?.animals[0];
  if(!restored&&animal?.status==='entering'&&worker?.nativeRouteAdmission==='native-home'){
   const target=state.structures.find(s=>s.id===animal.targetId);
   assert(target.gate&&target.gateOpen===0&&target.hp===20);
   assert(state.structures.some(s=>s.gate&&s.id!==paid&&s.gateOpen===1));
   const cut=await submit({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
   const save=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});
   assert(save.saved,save.reason);
   authority.dispose();
   ({submit}=await simulationWorker(t,JSON.stringify(save.state)));
   restored=true;
  }
  for(const event of out.events){
   if(event.type==='AnimalLogicalHit'){
    assert(event.attackId&&!hits.has(event.attackId));
    hits.add(event.attackId);
    damage.push(event.targetId);
   }
   if(event.type==='StructureRuined')ruins.push(event.targetId);
  }
  if(out.events.some(e=>e.type==='RaidEnded')){
   assert(restored);
   assert.equal(worker.status,'home');
   assert.equal(ruins.length,1);
   const center=state.structures.find(s=>s.kind==='center');
   assert.deepEqual(damage,[ruins[0],center.id,center.id]);
   const other=state.structures.find(s=>s.id===paid);
   assert.equal(other.hp,other.maxHp);
   return;
  }
 }
 assert.fail('raid did not finish');
});

test('a gate rests on its posts on gently sloping ground outside the village',{timeout:60000},async t=>{
 const text=disk('sabana714-d1-two-paid-workers-before-home');
 const {authority,dispatch}=await simulation(text);
 t.after(()=>authority.dispose());
 const buy={kind:'placeStructure',id:'slope-gate',structure:{kind:'wall',gate:true,material:'zarzas',x:110,z:20,yaw:0}};
 const result=await dispatch(buy);
 assert.equal(result.value,true,result.rejection);
 const paid=JSON.parse(result.snapshot);
 const gate=paid.structures.find(s=>s.gate&&s.x===110&&s.z===20);
 assert(gate);
 assert.equal(result.events.filter(e=>e.type==='PlacementCommitted'&&e.targetId===gate.id).length,1);
 assert.deepEqual(paid.ledger.entries[buy.id],{n:'-10',d:'1'});
 const cut=await dispatch({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
 const saved=prepareWorkerCheckpoint(cut,{slotId:paid.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(saved.saved,saved.reason);
 const {submit}=await simulationWorker(t,JSON.stringify(saved.state));
 const resumed=await submit({...step,seconds:.02,steps:5});
 const restored=JSON.parse(resumed.snapshot);
 assert.equal(restored.structures.find(s=>s.id===gate.id).gateOpen,0);
 assert.deepEqual(restored.ledger,paid.ledger);
 assert(!resumed.events.some(e=>e.type==='PlacementCommitted'));
});

test('all paid workers can start at the same clock and finish their own shifts without Draw',{timeout:90000},async t=>{
 const saved=disk('sabana714-d1-two-paid-workers-before-home');
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 const initial=JSON.parse((await dispatch({kind:'snapshot'})).snapshot);
 assert.equal(initial.workers.length,2);
 assert(initial.workers.every(w=>w.nativeRouteAdmission==='native-idle'));
 await dispatch({kind:'setNavigationView',view:savedNativeAuthorityOptions(saved).navigationView});
 const routes=new Set(),home=new Set();
 for(let i=0;i<240&&home.size<initial.workers.length;i++){
  const result=await dispatch({...step,seconds:.05,steps:8,nightFastForward:true});
  for(const key of result.residency.missing)await dispatch({kind:'addChunk',key});
  const state=JSON.parse(result.snapshot);
  for(const w of state.workers){
   if(w.nativeRouteAdmission==='native-home')routes.add(w.id);
   if(w.status==='home')home.add(w.id);
  }
  assert.equal(authority.nativeIntentProductionStatus().phase,'idle');
 }
 assert.deepEqual(routes,new Set(initial.workers.map(w=>w.id)));
 assert.deepEqual(home,routes);
});

test('the first advance resumes a civil gate crossing, closes the leaf and permits work without Draw',{timeout:90000},async t=>{
 const saved=disk('manglares712-civil-farm-palisade');
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 let crossed=false,closed=false,paused=false,worked=false,idle=false;
 for(let i=0;i<600;i++){
  const result=await dispatch({...step,steps:crossed&&!closed?1:8});
  assert(result.stepsExecuted>0);
  assert.deepEqual(result.residency.missing,[]);
  const state=JSON.parse(result.snapshot);
  const worker=state.workers[0],gate=state.structures.find(s=>s.id==='structure-5');
  if(!crossed&&worker.x>gate.x+1){
   assert.equal(gate.gateOpen,1);
   crossed=true;
  }
  if(crossed&&!paused&&gate.gateOpen>0&&gate.gateOpen<1){
   await dispatch({kind:'pause',reason:'menu'});
   const frozen=await dispatch({...step,steps:8});
   assert.equal(frozen.elapsed,result.elapsed);
   assert.equal(JSON.parse(frozen.snapshot).structures.find(s=>s.id===gate.id).gateOpen,gate.gateOpen);
   await dispatch({kind:'resume',reason:'menu'});
   paused=true;
  }
  if(crossed&&gate.gateOpen===0)closed=true;
  if(result.events.some(e=>e.type==='WaterSatisfied'&&e.workerId===worker.id))worked=true;
  if(worked&&worker.nativeRouteAdmission==='native-idle'){idle=true;break;}
 }
 assert(crossed&&paused&&closed&&worked&&idle);
 assert.equal(authority.nativeIntentProductionStatus().fault,null);
});

test('a sheltered raid can approach, strike twice and retire inside a batch without any publication round trip',{timeout:90000},async t=>{
 const saved=disk('sabana714-d1-two-paid-workers-before-home');
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 await dispatch({kind:'setNavigationView',view:savedNativeAuthorityOptions(saved).navigationView});
 const events=[];
 let state;
 const advance=async seconds=>{
  const r=await dispatch({...step,seconds,steps:256,nightFastForward:true});
  assert.equal(r.stepsExecuted,256);
  assert.equal(r.motionDemand,undefined);
  assert.equal(r.centerMotionPublication,undefined);
  assert.deepEqual(r.residency.missing,[]);
  assert.equal(authority.nativeIntentProductionStatus().phase,'idle');
  state=JSON.parse(r.snapshot);
  events.push(...r.events);
  return r.events;
 };
 for(let i=0;i<8&&!state?.raid;i++)await advance(.1);
 assert(state.raid&&state.workers.every(w=>w.status==='home'));
 const [animal]=state.raid.animals;
 assert.equal(animal.hitsRemaining,2);
 const center=state.structures.find(s=>s.kind==='center');
 // One long command must permit all legal successors, even with no other
 // command, observer, receipt, frame or clock message between them.
 const batch=await advance(.2);
 const hits=batch.filter(e=>e.type==='AnimalLogicalHit');
 assert.equal(new Set(hits.map(e=>e.attackId)).size,2);
 assert.equal(hits.length,2);
 assert.equal(batch.filter(e=>e.type==='AnimalRetreating'&&e.targetId===animal.id).length,1);
 assert.equal(state.structures.find(s=>s.id===center.id).hp,center.hp-2*animalSpec(animal.species).structure_hit_damage);
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 assert.equal(state.raid,null);
});

test('native barriers are paid, saved and removed in their own FIFO command without a graphical owner',{timeout:90000},async t=>{
 const {createSpatialCampaignOpening}=await import('../tools/experiments/spatial-campaign-opening.mjs');
 const {serialize}=await import('../src/persistence/snapshots.js');
 const {rational}=await import('../src/simulation/money.js');
 const opening=await createSpatialCampaignOpening({seed:712,biome:'manglares',culture:'suajili'});
 const initial=serialize(opening.state),keys=[...opening.loaded.keys()];
 await opening.dispose();
 const first=createSimulationAuthority(wasm,initial,keys,{nativeWorkerLifecycle:true,presentation:'none',
  getTerrainManifest(){assert.fail('Game requested a visual manifest');},
  prepareNativeTerrainResources(){assert.fail('Game requested visual resources');}});
 t.after(()=>first.dispose());
 let sequence=0;
 const run=command=>first.execute({...command,sequence:++sequence});
 const cut={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 const before=JSON.parse((await run({kind:'snapshot'})).snapshot);
 const buy={kind:'placeStructure',id:'paid-palisade',structure:{kind:'wall',gate:true,material:'empalizada',x:64,z:0,yaw:Math.PI/2}};
 await assert.rejects(first.prepareNativeStructureCommand(buy),/inside the command/);
 const acquired=await run(buy);
 assert.equal(acquired.value,true,acquired.rejection);
 const paid=JSON.parse(acquired.snapshot),gate=paid.structures.find(s=>s.gate);
 assert.equal(acquired.events.filter(e=>e.type==='PlacementCommitted'&&e.targetId===gate.id).length,1);
 assert.deepEqual(paid.ledger.entries[buy.id],rational(-20));
 const proof=acquired.nativeWorldResources[0].nativeBarrierAdditionBinding;
 assert.equal(new Set(proof.nativeIds).size,3);
 assert.deepEqual(proof.reference.gate.proxies.map(p=>p.passMask),[0,0,1]);
 for(const command of [buy,{...buy,id:'overlap'}]){
  const rejected=await run(command);
  assert.equal(rejected.value,false);
  const state=JSON.parse(rejected.snapshot);
  assert.deepEqual(state.ledger,paid.ledger);
  assert.deepEqual(state.structures,paid.structures);
  assert.equal(rejected.events.length,0);
 }
 const save=await run(cut);
 assert.deepEqual(save.nativeAuthorityCheckpoint.wallOwners,[{entityId:gate.id,ids:proof.nativeIds}]);
 const diskOptions={slotId:before.slotId,policy:{nativeAuthority:true},savedAt:1};
 const saved=prepareWorkerCheckpoint(save,diskOptions);
 assert(saved.saved);
 const {submit}=await simulationWorker(t,serialize(saved.state));
 const remove={kind:'removeWall',targetId:gate.id,id:'refund-palisade'};
 await submit({kind:'pause',reason:'menu'});
 const denied=await submit(remove);
 assert.equal(denied.value,false);
 assert.deepEqual(JSON.parse(denied.snapshot).ledger,paid.ledger);
 await submit({kind:'resume',reason:'menu'});
 const removed=await submit(remove);
 assert.equal(removed.value,true,removed.rejection);
 assert.equal(removed.events.filter(e=>e.type==='WallRemoved'&&e.targetId===gate.id&&e.refund===20).length,1);
 assert.deepEqual(JSON.parse(removed.snapshot).ledger.balance,before.ledger.balance);
 const duplicate=await submit(remove);
 assert.equal(duplicate.events.filter(e=>e.type==='WallRemoved').length,0);
 assert.deepEqual(JSON.parse(duplicate.snapshot).ledger.balance,before.ledger.balance);
 const after=await submit(cut);
 assert.deepEqual(after.nativeAuthorityCheckpoint.wallOwners,[]);
 const restored=prepareWorkerCheckpoint(after,{...diskOptions,savedAt:2});
 assert(restored.saved);
 assert(!restored.state.structures.some(s=>s.id===gate.id));
 assert.equal((await submit({...step,steps:8})).stepsExecuted,8);
});

test('one simulation-only order buys a complete enclosure and its native ownership survives a partial refund',{timeout:90000},async t=>{
 const {submit}=await simulationWorker(t,disk('desierto712-two-crops-prehire'));
 const capture={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 const before=JSON.parse((await submit({kind:'snapshot'})).snapshot);
 const purchase={kind:'buildWallChain',id:'enclosure',material:'zarzas',
  points:[[96,-5],[102,-5],[102,-13],[96,-13],[96,-5]],options:{smooth:false,snap:false,requireComplete:true}};
 const bought=await submit(purchase);
 assert.equal(bought.value,true,bought.rejection);
 const paid=JSON.parse(bought.snapshot);
 const walls=paid.structures.filter(s=>s.kind==='wall');
 assert.equal(walls.length,13);
 assert.equal(walls.filter(s=>s.gate).length,1);
 assert.equal(paid.ledger.entries.enclosure.n,'-130');
 const save=async send=>{
  const result=await send(capture);
  const saved=prepareWorkerCheckpoint(result,{slotId:before.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(saved.saved);
  return JSON.stringify(saved.state);
 };
 const checkpoint=await save(submit);
 const claims=savedNativeAuthorityOptions(checkpoint).nativeBootstrap.wallOwners;
 assert.equal(claims.length,13);
 assert.equal(new Set(claims.flatMap(c=>c.ids)).size,15);
 const {submit:after}=await simulationWorker(t,checkpoint);
 const targetId=walls.find(w=>!w.gate).id;
 const removal=await after({kind:'removeWall',targetId,id:'one-segment'});
 assert.equal(removal.value,true,removal.rejection);
 assert.equal(removal.events.filter(e=>e.type==='WallRemoved'&&e.targetId===targetId&&e.refund===10).length,1);
 const remaining=await save(after);
 assert.deepEqual(savedNativeAuthorityOptions(remaining).nativeBootstrap.wallOwners,claims.filter(c=>c.entityId!==targetId));
 const {submit:again}=await simulationWorker(t,remaining);
 const restored=await again(capture);
 assert.equal(restored.elapsed,bought.elapsed);
 assert.deepEqual(restored.nativeAuthorityCheckpoint.wallOwners,claims.filter(c=>c.entityId!==targetId));
 assert.deepEqual(JSON.parse(restored.snapshot).ledger,JSON.parse(removal.snapshot).ledger);
});

async function verifyPurchaseReload(t,send,order){
 const capture={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 const before=await send(capture);
 const state=JSON.parse(before.snapshot);
 const saved=prepareWorkerCheckpoint(before,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(saved.saved,saved.reason);
 const diskState=JSON.stringify(saved.state);
 const restored=await simulationWorker(t,diskState);
 const next=await restored.submit(capture);
 assert.equal(next.elapsed,before.elapsed);
 assert.deepEqual(next.nativeAuthorityCheckpoint.spatialState,JSON.parse(diskState).workerNativeAuthorityCheckpoint.spatialState);
 const duplicate=await restored.submit(order);
 assert.equal(duplicate.value,false);
 assert.equal(duplicate.nativeWorldResources,undefined);
 const after=JSON.parse(duplicate.snapshot);
 for(const key of ['ledger','suppressed','plants','structures','villages'])assert.deepEqual(after[key],state[key],key);
 assert.equal((await restored.submit(step)).stepsExecuted,1);
}

test('simulation-only terrain purchases keep the paid center and new village across reload',async t=>{
 const {prepareFreshWorkerBootstrapFromOptions}=await import('../src/simulation/fresh-worker-bootstrap.js');
 const {deserialize,serialize}=await import('../src/persistence/snapshots.js');
 const payload=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url))).find(row=>row.id==='mapungubwe');
 const {initial}=await prepareFreshWorkerBootstrapFromOptions(wasm,{seed:712,biome:'desierto',culture:payload.id,slotId:'native-land'},payload);
 const state=deserialize(initial.snapshot);
 // Same post-campaign eligibility and treasury as the connected foundation test.
 Object.assign(state,{day:101,completedNights:100,postgame:true,initialPreparation:false,pauses:[]});
 state.tutorial.step='done';
 state.ledger.balance={n:'200000',d:'1'};
 const {authority,dispatch}=await simulation(serialize(state),{chunkKeys:initial.chunkKeys,nativeWorkerLifecycle:true,navigationView:initial.navigationView});
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 for(let i=0;i<26;i++)await dispatch({...step,seconds:.05});
 const placement={kind:'placeStructure',id:'center',structure:{kind:'center',x:83.00000011278749,z:2.0645394727125677e-7,yaw:0}};
 const placed=await dispatch(placement);
 assert.equal(placed.value,true,placed.rejection);
 assert.equal(JSON.parse(placed.snapshot).ledger.balance.n,'199200');
 assert.equal(placed.events.filter(e=>e.type==='PlacementCommitted').length,1);
 const conflict=await dispatch({...placement,id:'occupied'});
 assert.equal(conflict.value,false);
 assert.equal(JSON.parse(conflict.snapshot).ledger.balance.n,'199200');
 const site={culture:payload.id,x:95,z:44,payload};
 const preview=await dispatch({kind:'previewVillage',...site});
 assert.equal(preview.value.valid,true,preview.rejection);
 const order={kind:'foundVillage',id:'new-village',...site};
 const founded=await dispatch(order);
 assert.equal(founded.value,true,founded.rejection);
 assert.equal(founded.elapsed,placed.elapsed);
 assert.equal(founded.events.filter(e=>e.type==='VillageFounded').length,1);
 assert.equal(JSON.parse(founded.snapshot).ledger.balance.n,'149200');
 assert.equal(JSON.parse(founded.snapshot).villages.length,2);
 await verifyPurchaseReload(t,dispatch,order);
});

test('simulation-only terrain purchases suppress vegetation once after enclosing the site',async t=>{
 const {submit}=await simulationWorker(t,disk('desierto712-two-crops-prehire'));
 await submit({kind:'snapshot'});
 const paid=await submit({kind:'buildWallChain',id:'enclosure',material:'zarzas',
  points:[[96,-5],[102,-5],[102,-13],[96,-13],[96,-5]],options:{smooth:false,snap:false,requireComplete:true}});
 assert.equal(paid.value,true,paid.rejection);
 const order={kind:'plant',id:'cold-native-crop',species:'platano',x:233.25,z:36,nearTouch:true};
 const bought=await submit(order);
 assert.equal(bought.value,true,bought.rejection);
 assert.equal(bought.elapsed,paid.elapsed);
 const before=JSON.parse(paid.snapshot),current=JSON.parse(bought.snapshot);
 assert.equal(current.ledger.entries[order.id].n,'-150');
 assert.equal(current.plants.length,before.plants.length+1);
 assert.deepEqual(current.suppressed.filter(p=>!before.suppressed.includes(p)),['spatial:3:15:2']);
 assert.deepEqual(current.structures,before.structures);
 assert.deepEqual(bought.nativeWorldResources.map(r=>[r.kind,r.chunks]),[[9,[{cx:5,cz:1}]]]);
 await verifyPurchaseReload(t,submit,order);
});

async function buyGateDuringFarm(t,offset){
 const {serialize,deserialize}=await import('../src/persistence/snapshots.js');
 const {WILD_ENGINE_WORLD_VERSION}=await import('../src/world/wild-engine/world-version.js');
 const {gatePortalPoints}=await import('../src/world/gate-passages.js');
 const {snapshot,chunkKeys,navigationView}=JSON.parse(disk('desierto983-gated-flight-input'));
 const state=deserialize(snapshot),original=state.structures.find(s=>s.gate);
 state.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
 state.structures=state.structures.filter(s=>!s.gate);
 state.dayPlan.at=105.1;
 const structure={kind:'wall',gate:true,material:'empalizada',x:original.x,z:original.z,yaw:0};
 structure.x+=original.x-gatePortalPoints(structure)[0].x+offset;
 const live=await simulation(serialize(state),{chunkKeys,navigationView,nativeWorkerLifecycle:true});
 t.after(()=>live.authority.dispose());
 const advance={...step,seconds:.05},cut={kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true};
 const before=JSON.parse((await live.dispatch(advance)).snapshot).workers[0];
 assert.equal(before.nativeRouteAdmission,'native-farm-arrival');
 const paid=await live.dispatch({kind:'placeStructure',id:'buy-in-transit',structure});
 assert.equal(paid.value,true,paid.rejection);
 const gateId=JSON.parse(paid.snapshot).structures.find(s=>s.gate).id;
 const gateOf=s=>s.structures.find(row=>row.id===gateId);
 return {live,advance,cut,before,gateOf,gateId,structure,serialize,state};
}

test('a paid gate outside the Farm route does not create a motor reservation',async t=>{
 const {live,advance,cut,before,gateOf,serialize,state}=await buyGateDuringFarm(t,5);
 await live.dispatch({...advance,steps:6});
 const stored=prepareWorkerCheckpoint(await live.dispatch(cut),{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(stored.saved,stored.reason);
 assert.equal(stored.state.workerNativeAuthorityCheckpoint.civilFarmGate,undefined);
 assert.equal(gateOf(stored.state).gateOpen,0);
 const restored=await simulation(serialize(stored.state));
 t.after(()=>restored.authority.dispose());
 const next=await restored.dispatch({...advance,steps:6});
 assert(next.elapsed>stored.state.elapsed);
 const resumed=JSON.parse(next.snapshot);
 assert.equal(resumed.workers[0].id,before.id);
 assert.equal(resumed.workers[0].nativeRouteAdmission,'native-farm-arrival');
 assert.equal(gateOf(resumed).gateOpen,0);
});

test('an active worker can buy a gate and resume its partial opening from the reservation alone',{timeout:90000},async t=>{
 const {live,advance,cut,before,gateOf,gateId,structure,serialize,state}=await buyGateDuringFarm(t,0);
 let opening;
 for(let i=0;i<20;i++){
  const result=await live.dispatch({...advance,steps:2});
  opening=gateOf(JSON.parse(result.snapshot)).gateOpen;
  if(opening>0)break;
 }
 assert(opening>0&&opening<1);
 const receipt=await live.dispatch(cut);
 const stored=prepareWorkerCheckpoint(receipt,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(stored.saved,stored.reason);
 const checkpoint=stored.state.workerNativeAuthorityCheckpoint;
 assert.equal(checkpoint.civilFarmReturn,undefined);
 const reserved=checkpoint.civilFarmGate;
 assert(reserved,'missing the gate reservation during a partial opening');
 assert.equal(reserved.workerId,before.id);
 assert.deepEqual(reserved.gates,[{id:gateId,opening}]);
 assert.deepEqual(reserved.program.motors.map(row=>'structure-'+row.gateId),[gateId]);
 const forged=structuredClone(stored.state);
 forged.workerNativeAuthorityCheckpoint.civilFarmGate.gates[0].opening=1;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(forged)),/enclosure|gate/i);
 const restored=await simulation(serialize(stored.state));
 t.after(()=>restored.authority.dispose());
 let crossed=false,idle=false;
 for(let i=0;i<700&&!idle;i++){
  const result=await restored.dispatch({...advance,steps:2});
  const current=JSON.parse(result.snapshot),worker=current.workers[0],gate=gateOf(current);
  assert.equal(worker.id,before.id);
  if(!i){
   assert(gate.gateOpen>opening&&gate.gateOpen<1);
   const again=await restored.dispatch(cut);
   assert.deepEqual(again.nativeAuthorityCheckpoint.civilFarmGate.program.motors,reserved.program.motors);
  }
  if(!crossed&&worker.z<structure.z-1){
   assert.equal(gate.gateOpen,1);
   crossed=true;
  }
  idle=crossed&&worker.nativeRouteAdmission==='native-idle';
 }
 assert(crossed&&idle);
 const refund=await restored.dispatch({kind:'removeWall',id:'return-paid-gate',targetId:gateId});
 assert.equal(refund.value,true,refund.rejection);
 assert.equal(refund.events.filter(e=>e.type==='WallRemoved'&&e.targetId===gateId&&e.refund===20).length,1);
 assert.equal(gateOf(JSON.parse(refund.snapshot)),undefined);
 assert.equal(restored.authority.nativeIntentProductionStatus().fault,null);
});

test('a passive visitor keeps live programs while eleven animals leave the wave',{timeout:120000},async t=>{
 const {client,submit}=await simulationWorker(t,disk('savanna-pressure-wait'));
 const {createSceneMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {port1,port2}=new MessageChannel(),faults=[],prepared=new Set(),departures=new Set();
 const view=createSceneMotionView(port2,{onError:error=>faults.push(error),
  prepare:async({reference})=>{
   const key=[reference.actorId,reference.bodyId,reference.worldBoundary.ticket].join('/');
   assert(!prepared.has(key),'viewer recreated the same active program '+key);
   prepared.add(key);
   return {valid:()=>true};
  }});
 t.after(()=>view.close());
 await submit({kind:'snapshot'});
 client.observeSceneMotion(port1);
 let ended=false;
 for(let i=0;i<150&&!ended;i++){
  const result=await submit({...step,steps:8});
  for(const event of result.events){
   if(event.type==='AnimalRetreating')departures.add(event.targetId);
   if(event.type==='RaidEnded')ended=true;
  }
  if(faults.length)throw faults[0];
 }
 assert(ended);
 assert.equal(departures.size,11);
 assert(prepared.size>=11);
 for(let i=0;i<1000&&view.status().count&&!faults.length;i++)await new Promise(r=>setTimeout(r,1));
 assert.deepEqual(faults,[]);
 assert.equal(view.status().count,0);
 assert.equal(view.status().closed,false);
});

test('late scene subscription samples a worker and its gate together with no per-frame commands',{timeout:90000},async t=>{
 const {client,submit,snapshot}=await simulationWorker(t,disk('manglares712-civil-farm-palisade'));
 const {createSceneMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {createObservedTerrainSupport}=await import('../src/rendering/observed-terrain-support.js');
 const {createNativeGpuMotion}=await import('../src/rendering/native-gpu-motion.js');
 const {sampleNativeGateOpening}=await import('../src/world/native-gate-presentation.js');
 const {terrain,residency}=await motionTerrain(t,snapshot);
 const observer=createObservedTerrainSupport(residency,terrain);
 const initial=await submit(step),first=JSON.parse(initial.snapshot);
 const {port1,port2}=new MessageChannel(),faults=[],packets=[],loads=[];
 const id=first.workers[0].id;
 client.observeSceneMotion(port1,{workers:true});
 port2.addEventListener('message',({data})=>packets.push(data));
 let release,retired=false;
 const view=createSceneMotionView(port2,{onError:error=>faults.push(error),
  async prepare(program,signal){
   if(program.gate)return {clockNode:{value:0}};
   const support=await observer.prepareTerrain(program,signal);
   if(program.binding){
    const {createNativeIdleCycleGpuMotion}=await import('../src/rendering/native-idle-cycle-gpu-motion.js');
    const cycle=createNativeIdleCycleGpuMotion({actorId:id,support,observed:true});
    return {motion:cycle,valid:support.valid,dispose:cycle.dispose};
   }
   const motion=createNativeGpuMotion({actorId:id,support,observed:true});
   const index=loads.push({program,signal});
   if(index===2)await new Promise(r=>{release=r;});
   return {motion,valid:support.valid,dispose(){motion.dispose();if(index===2)retired=true;}};
  }});
 t.after(()=>{release?.();view.close();});
 async function until(fn){
  for(let i=0;i<2000;i++){
   if(faults.length)throw faults[0];
   if(fn())return;
   await new Promise(resolve=>setTimeout(resolve,1));
  }
  assert.fail('Missing worker program '+JSON.stringify(view.status()));
 }
 await until(()=>view.sample(id)?.resource);
 const start=view.clock(),[{program}]=loads;
 assert.equal(program.reference.kind,'worker-route');
 const [gate]=program.route.gates;
 assert.equal(gate.entityId,'structure-5');
 const read=absolute=>{
  const {elapsed,resource}=view.sample(id,absolute);
  return {...resource.motion.sample(elapsed),gate:sampleNativeGateOpening(gate,elapsed)};
 };
 const a=read(start.anchorAbsoluteMs),b=read(start.anchorAbsoluteMs+200);
 assert(a.gate>0&&a.gate<b.gate&&b.gate<1);
 assert.equal(packets.length,1);
 const advanced=await submit({...step,steps:2});
 const current=JSON.parse(advanced.snapshot);
 assert(Math.abs(current.structures.find(s=>s.id===gate.entityId).gateOpen-b.gate)<1e-5);
 assert(Math.hypot(current.workers[0].x-b.x,current.workers[0].z-b.z)<1e-4);
 const pause=await submit({kind:'pause',reason:'menu'});
 await until(()=>view.clock().paused);
 assert.equal(view.clock().elapsed,pause.elapsed);
 assert.deepEqual(read(view.clock().anchorAbsoluteMs),read(view.clock().anchorAbsoluteMs+5000));
 assert.equal(loads.length,1);
 await submit({kind:'resume',reason:'menu'});
 await until(()=>!view.clock().paused);
 for(let i=0;i<45&&!release;i++){
  const next=await submit({...step,steps:8});
  if(next.elapsed>35)break;
 }
 await until(()=>release);
 assert(loads[0].signal.aborted);
 for(let i=0;i<20&&!loads[1].signal.aborted;i++)await submit({...step,steps:8});
 await until(()=>loads[1].signal.aborted);
 release();
 await until(()=>retired);
 assert.deepEqual(faults,[]);
});

test('one scene clock retires Farm during an incursion and keeps Home and the animal independent',{timeout:90000},async t=>{
 const {live,advance,cut,before,serialize,state}=await buyGateDuringFarm(t,0);
 await live.dispatch({...advance,steps:6});
 const stored=prepareWorkerCheckpoint(await live.dispatch(cut),{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(stored.saved,stored.reason);
 const {client,submit}=await simulationWorker(t,serialize(stored.state));
 const {createRosterMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {port1,port2}=new MessageChannel(),faults=[],loads=[];
 let latest,animals,attempts=0;
 port2.addEventListener('message',({data})=>{latest=data;});
 const view=createRosterMotionView({port:port2,prepareWorker(program,signal,pose,getPickTime){
  assert.equal(pose.id,before.id);
  if(++attempts===1)throw new DOMException('Native gate preparation owner changed','AbortError');
  const clockNode={value:-1};
  loads.push({program,signal,clockNode,getPickTime});
  return {clockNode};
 }},{onError:error=>faults.push(error),onRoster:poses=>{animals=poses;},
  prepare(program){assert.notEqual(program.reference.kind,'worker-route');return {};}});

 t.after(()=>view.close());
 const until=async fn=>{
  for(let i=0;i<2000;i++){
   if(faults.length)throw faults[0];
   if(fn())return;
   await new Promise(resolve=>setTimeout(resolve,1));
  }
  assert.fail('Missing mixed roster '+JSON.stringify(view.status()));
 };
 await submit(advance);
 client.observeSceneMotion(port1,{workers:true});
 const id=before.id;
 await until(()=>view.sample(id)?.resource);
 const first=view.sample(id,latest.anchorMs);
 assert.equal(first.reference.kind,'worker-route');
 const farm=loads[0];
 assert.equal(attempts,2);
 view.tickAttachments(latest.anchorMs+150);
 assert.equal(farm.clockNode.value,view.sample(id,latest.anchorMs+150).age);
 const oldAge=farm.clockNode.value;
 let mixed=false,returned=false;
 for(let i=0;i<100&&!returned;i++){
  const result=await submit({...advance,steps:2});
  const current=JSON.parse(result.snapshot),worker=current.workers[0];
  const animal=current.raid?.animals.find(a=>a.status!=='gone');
  if(!mixed&&worker.nativeRouteAdmission==='native-home'&&animal){
   await until(()=>view.sample(id)?.resource&&view.sample(animal.id)?.resource);
   assert(farm.signal.aborted);
   const home=view.sample(id,latest.anchorMs),beast=view.sample(animal.id,latest.anchorMs);
   assert.equal(home.pose.status,'fleeing');
   assert.equal(home.pose.bodyId,first.pose.bodyId);
   assert.notEqual(home.reference.worldBoundary.ticket,first.reference.worldBoundary.ticket);
   assert.notEqual(home.pose.bodyId,beast.pose.bodyId);
   assert.equal(home.elapsed,beast.elapsed);
   assert.deepEqual(animals.map(row=>row.id),[animal.id]);
   view.tickAttachments(latest.anchorMs);
   assert.equal(loads.at(-1).clockNode.value,home.age);
   assert.equal(farm.clockNode.value,oldAge);
   mixed=true;
  }
  if(mixed&&worker.status==='home'){
   await until(()=>!view.sample(id));
   assert(animal&&view.sample(animal.id));
   returned=true;
  }
 }
 assert(mixed&&returned);
 assert.deepEqual(faults,[]);
});

test('a late viewer receives an independent closing motor after the worker stops',{timeout:90000},async t=>{
 const {client,submit}=await simulationWorker(t,disk('manglares712-civil-farm-palisade'));
 const {createRosterMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {sampleNativeGateOpening}=await import('../src/world/native-gate-presentation.js');
 const {createNativeGateGpuClock}=await import('../src/rendering/native-gate-gpu-clock.js');
 for(let i=0;i<48;i++)await submit({...step,steps:8});
 const id='structure-5';
 let state,actual;
 for(let i=0;i<80;i++){
  state=JSON.parse((await submit(step)).snapshot);
  actual=state.structures.find(s=>s.id===id).gateOpen;
  if(actual>0&&actual<1)break;
 }
 assert.equal(state.workers[0].status,'idle');
 assert(actual>0&&actual<1,JSON.stringify([state.elapsed,actual,state.workers[0].nativeRouteAdmission]));
 const {port1,port2}=new MessageChannel(),faults=[],packets=[],loads=[];
 port2.addEventListener('message',({data})=>packets.push(data));
 const view=createRosterMotionView({port:port2,prepareWorker(program){
  assert.equal(program.reference.kind,'worker-cycle');
  return {clockNode:{value:0}};
 },prepareGate({gate},signal){
  const motion=createNativeGateGpuClock(gate,{observed:true});
  const resource={gate,signal,clockNode:motion.clockNode};
  loads.push(resource);
  return resource;
 }},{prepare:()=>assert.fail('unexpected animal'),onRoster:actors=>assert.deepEqual(actors,[]),onError:error=>faults.push(error)});
 t.after(()=>view.close());
 const until=async fn=>{
  for(let i=0;i<2000;i++){
   if(faults.length)throw faults[0];
   if(fn())return;
   await new Promise(resolve=>setTimeout(resolve,1));
  }
  assert.fail('Missing gate program '+JSON.stringify(view.status()));
 };
 client.observeSceneMotion(port1,{workers:true});
 await until(()=>view.sample(id)?.resource);
 const {gate,signal,clockNode}=loads[0],at=view.clock().anchorAbsoluteMs;
 assert.equal(gate.entityId,id);
 assert(Math.abs(sampleNativeGateOpening(gate,view.sample(id,at).elapsed)-actual)<1e-6);
 view.tickAttachments(at+100);
 assert(Math.abs(clockNode.value-(state.elapsed-gate.startTime+.1))<1e-5);
 assert.equal(view.sample(id,at+5000).elapsed,gate.endTime);
 await submit({kind:'pause',reason:'menu'});
 await until(()=>view.clock().paused);
 assert.equal(packets.at(-1).gates[0].gate,undefined);
 view.tickAttachments(view.clock().anchorAbsoluteMs+5000);
 assert(Math.abs(clockNode.value-(state.elapsed-gate.startTime))<1e-5);
 await submit({kind:'resume',reason:'menu'});
 await until(()=>!view.clock().paused);
 const closed=JSON.parse((await submit({...step,steps:7})).snapshot);
 await until(()=>!view.sample(id));
 assert(signal.aborted);
 assert.equal(loads.length,1);
 assert.equal(closed.structures.find(s=>s.id===id).gateOpen,0);
 assert.deepEqual(faults,[]);
});

for(const [fixture,clip,effect] of [['sabana714-mid-harvest','Harvest','CropPicked'],['manglares712-mid-water','Water','WaterSatisfied']])
test('late observer projects the saved '+clip+' phase and retires it on completion',{timeout:90000},async t=>{
 const {client,submit,snapshot}=await simulationWorker(t,disk(fixture));
 const {createRosterMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {createObservedTerrainSupport}=await import('../src/rendering/observed-terrain-support.js');
 const {createNativeTaskActionGpuMotion}=await import('../src/rendering/native-task-action-gpu-motion.js');
 const {createNativeIdleCycleGpuMotion}=await import('../src/rendering/native-idle-cycle-gpu-motion.js');
 const {terrain,residency}=await motionTerrain(t,snapshot);
 const observer=createObservedTerrainSupport(residency,terrain);
 const saved=JSON.parse(snapshot).workers[0],id=saved.id;
 const result=await submit(step),current=JSON.parse(result.snapshot).workers[0],a=current.nativeTaskAction;
 assert(a&&a.elapsed>=saved.nativeTaskAction.elapsed&&a.elapsed<a.duration);
 const packets=[],errors=[],events=[],loads=[],{port1,port2}=new MessageChannel();
 port2.addEventListener('message',({data})=>packets.push(data));
 const view=createRosterMotionView({port:port2,async prepareWorker(program,signal,pose){
  const support=await observer.prepareTerrain(program,signal);
  if(program.route)return {clockNode:{value:0}};
  const create=program.reference.kind==='worker-action'?createNativeTaskActionGpuMotion:createNativeIdleCycleGpuMotion;
  const motion=create({actorId:id,support,observed:true});
  loads.push({program,signal,motion});
  return {clockNode:motion.clockNode,motion,dispose:motion.dispose};
 }},{prepare:()=>assert.fail('unexpected animal'),onRoster:actors=>assert.deepEqual(actors,[]),onError:error=>errors.push(error)});
 t.after(()=>view.close());
 const until=async fn=>{
  for(let i=0;i<2000;i++){
   if(errors.length)throw errors[0];
   if(fn())return;
   await new Promise(resolve=>setTimeout(resolve,1));
  }
  assert.fail('Missing stationary program '+JSON.stringify(view.status()));
 };
 client.observeSceneMotion(port1,{workers:true});
 await until(()=>view.sample(id)?.resource);
 const {program,motion,signal}=loads[0],start=view.clock().anchorAbsoluteMs;
 assert.equal(program.reference.kind,'worker-action');
 assert.equal(program.binding.reference.request.initialElapsed,saved.nativeTaskAction.elapsed);
 // A delayed or corrupted viewer cannot extend the authority's deadline.
 const forged=structuredClone(packets[0]),channel=new MessageChannel();
 forged.actors.find(row=>row.id===id).program.reference.endTime+=1;
 const refused=[];
 const invalid=createRosterMotionView({port:channel.port2,prepareWorker:()=>assert.fail('forged action prepared')},
  {prepare:()=>assert.fail('unexpected animal'),onRoster:()=>{},onError:error=>refused.push(error)});
 t.after(()=>{invalid.close();channel.port1.close();});
 channel.port1.postMessage(forged);
 await until(()=>refused.length);
 assert.match(refused[0].message,/Invalid stationary worker program/);
 assert.equal(motion.sampleClip(view.sample(id,start).age),clip);
 view.tickAttachments(start+200);
 assert(Math.abs(motion.sampleForClip(motion.clockNode.value,clip,a.duration)-(a.elapsed+.2))<1e-5);
 assert.equal(packets.length,1);
 await submit({kind:'pause',reason:'menu'});
 await until(()=>view.clock().paused);
 view.tickAttachments(start+3000);
 assert(Math.abs(motion.sampleForClip(motion.clockNode.value,clip,a.duration)-a.elapsed)<1e-5);
 assert.equal(loads.length,1);
 await submit({kind:'resume',reason:'menu'});
 let end;
 for(let i=0;i<60;i++){
  const r=await submit({...step,steps:4});
  events.push(...r.events);end=JSON.parse(r.snapshot);
  if(end.workers[0].nativeRouteAdmission==='native-idle')break;
 }
 assert.equal(events.filter(e=>e.type===effect).length,1);
 if(clip==='Harvest')assert.equal(events.filter(e=>e.type==='CrateDelivered').length,1);
 await until(()=>view.sample(id)?.reference?.kind==='worker-cycle');
 assert(signal.aborted);
 const cycle=view.sample(id,view.clock().anchorAbsoluteMs);
 assert.equal(cycle.pose.bodyId,program.reference.bodyId);
 assert(['Idle','Alert'].includes(cycle.resource.motion.sampleClip(cycle.age)));
 assert.deepEqual(errors,[]);
});

test('a late scene receives occupied terrain and all active bodies without any previous viewer acknowledgements',{timeout:60000},async t=>{
 const {client,submit,snapshot}=await simulationWorker(t);
 const {once}=await import('node:events');
 const regions=savedNativeAuthorityOptions(snapshot).chunkKeys;
 function open(){
  const {port1:terrainPort,port2:terrain}=new MessageChannel();
  const {port1:motionPort,port2:motion}=new MessageChannel();
  t.after(()=>{terrain.close();motion.close();});
  const result=client.submit({kind:'snapshot'},{terrainPort,motionPort}).result;
  return {terrain,motion,result};
 }
 const first=await submit({kind:'snapshot'});
 const old=open();
 await old.result;
 const progress=await submit({...step,steps:6});
 assert(progress.elapsed>first.elapsed);
 const paused=await submit({kind:'pause',reason:'menu'});
 const fresh=open();
 const scene=await fresh.result;
 assert.equal(scene.elapsed,paused.elapsed);
 const [packet]=await once(fresh.motion,'message');
 assert.equal(packet.kind,'sceneMotion');
 assert.equal(packet.sequence,scene.sequence);
 assert.equal(packet.elapsed,scene.elapsed);
 assert.ok(packet.paused);
 assert.equal(packet.actors.length,3);
 assert(packet.actors.some(actor=>actor.program));
 const seen=new Set();
 for(let i=0;i<regions.length;i++){
  const [tile]=await once(fresh.terrain,'message');
  assert.equal(tile.kind,'terrain');
  assert.equal(tile.sequence,scene.sequence);
  assert.equal(tile.payload.capturedAt,scene.elapsed);
  assert.equal(tile.revision,1);
  assert.ok(tile.payload.riverGround);
  seen.add(tile.payload.cx+','+tile.payload.cz);
  fresh.terrain.postMessage({kind:'terrainAck',session:'no-renderer',id:tile.id});
 }
 assert.deepEqual(seen,new Set(regions));
 await submit({kind:'resume',reason:'menu'});
 const neverRead=open();
 const later=await neverRead.result;
 assert.equal(later.elapsed,paused.elapsed);
 const advanced=await submit({...step,steps:4});
 assert(advanced.elapsed>later.elapsed);
});

test('observer follows tutorial suspension and nested menu without reissuing the water program',{timeout:60000},async t=>{
 const save=JSON.parse(disk('manglares712-mid-water'));
 save.tutorial.step='plant';
 const {client,submit}=await simulationWorker(t,JSON.stringify(save));
 const {port1,port2}=new MessageChannel(),packets=[];
 async function until(condition){
  for(let i=0;i<200&&!condition();i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(condition(),'expected motion publication after tutorial command');
 }
 t.after(()=>port2.close());
 port2.onmessage=({data})=>{
  packets.push(data);
  port2.postMessage({kind:'motionReceived',serial:data.serial});
 };
 await submit(step);
 client.observeSceneMotion(port1,{workers:true});
 await until(()=>packets.length);
 assert.equal(packets[0].paused,false);
 const guide={kind:'tutorialActionPause',hudTarget:true,worldTarget:false,selectionOpen:false};
 const held=await submit(guide);
 assert.equal(held.value,true);
 assert.equal((await submit(step)).elapsed,held.elapsed);
 await until(()=>packets.length>1);
 assert.equal(packets[1].paused,true);
 assert.equal(packets[1].elapsed,held.elapsed);
 assert.equal(packets[1].sequence,held.sequence);
 assert.ok(packets[0].actors[0].program);
 assert.equal(packets[1].actors[0].program,undefined);
 await submit({kind:'pause',reason:'menu'});
 assert.equal((await submit(guide)).value,false);
 assert.equal((await submit(step)).elapsed,held.elapsed);
 await submit({kind:'resume',reason:'menu'});
 await until(()=>packets.length>2);
 assert.equal(packets[2].paused,false);
 assert.ok((await submit(step)).elapsed>held.elapsed);
 assert.equal((await submit(guide)).value,true);
 await until(()=>packets.length>3);
 const free=await submit({...guide,hudTarget:false});
 await until(()=>packets.length>4);
 assert.equal(packets[4].sequence,free.sequence);
 assert.equal(packets[4].paused,false);
 assert.ok((await submit(step)).elapsed>free.elapsed);
});

test('campaign Home arrivals share one entrance in time without overlapping or parking a retired body',async t=>{
 const saved=disk('sabana712-concurrent-home'),start=JSON.parse(saved);
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 const present=new Set(start.workers.map(w=>w.id));
 assert.equal(present.size,8);
 let concurrent=0;
 for(let i=0;i<60&&present.size;i++){
  const result=await dispatch({...step,seconds:i%2?1:.1,nightFastForward:true});
  assert.equal(result.stepsExecuted,1);
  const state=JSON.parse(result.snapshot);
  const outside=state.workers.filter(w=>w.status!=='home');
  for(const w of state.workers){
   if(w.status==='home')present.delete(w.id);
   else assert(present.has(w.id));
  }
  for(const [index,w] of outside.entries()){
   assert.equal(w.status,'returning');
   for(const other of outside.slice(index+1))
    assert(Math.hypot(w.x-other.x,w.z-other.z)>2*WORKER_SPATIAL_PROFILE.radius);
  }
  concurrent=Math.max(concurrent,outside.filter(w=>w.nativeRouteAdmission==='native-home').length);
  assert(!state.raid);
 }
 assert(concurrent>1);
 assert.equal(present.size,0);
});

test('provisional tasks yield their real idle pose at shift end alongside a final crate and concurrent Home routes',async t=>{
 const saved=disk('sabana712-shift-delivery'),initial=JSON.parse(saved);
 const blocked=initial.workers.filter(w=>w.nativeRouteAdmission==='pending-resources');
 assert.equal(blocked.length,2);
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 const delivered=new Set(),waitingAfterDelivery=new Set();
 let state=initial,afterHours=false;
 for(let i=0;i<140&&state.workers.some(w=>w.status!=='home');i++){
  const result=await dispatch({...step,steps:10,nightFastForward:true});
  assert.equal(result.stepsExecuted,10);
  state=JSON.parse(result.snapshot);
  for(const event of result.events)if(event.type==='CrateDelivered'){
   assert(!delivered.has(event.targetId));
   delivered.add(event.targetId);
   if(state.time>=300)afterHours=true;
   else waitingAfterDelivery.add(event.workerId);
  }
  assert(!state.raid);
 }
 assert(afterHours);
 assert(waitingAfterDelivery.size);
 assert(state.workers.every(w=>w.status==='home'&&!w.crateId&&!w.taskId));
 assert(!state.tasks.some(task=>task.workerId));
 assert(Number(state.ledger.balance.n)>Number(initial.ledger.balance.n));
});

test('Home routes can pass stationary peers without displacing them or entering a shared disc',async t=>{
 const saved=disk('sabana712-return-blockade'),initial=JSON.parse(saved);
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 const peers=['worker-739','worker-744'];
 const returning=new Set();
 for(let i=0;i<50;i++){
  const result=await dispatch({...step,nightFastForward:true});
  assert.equal(result.stepsExecuted,1);
  const state=JSON.parse(result.snapshot);
  assert(!state.raid);
  const active=state.workers.filter(w=>w.status!=='home');
  for(const [index,w] of active.entries()){
   for(const other of active.slice(index+1))
    assert(Math.hypot(w.x-other.x,w.z-other.z)>2*WORKER_SPATIAL_PROFILE.radius);
   if(!peers.includes(w.id))continue;
   const start=initial.workers.find(a=>a.id===w.id);
   assert.equal(w.status,'returning');
   const distance=Math.hypot(w.x-start.x,w.z-start.z);
   if(w.nativeRouteAdmission==='pending-home-resources')assert.equal(distance,0);
   else if(w.nativeRouteAdmission==='native-home'&&distance>1)returning.add(w.id);
  }
 }
 assert.deepEqual(returning,new Set(peers));
});

test('a blocked watering site can be replaced without moving a stationary peer or changing the task',async t=>{
 const saved=disk('sabana712-stationary-water'),initial=JSON.parse(saved);
 assert.equal(initial.workers.length,8);
 assert(initial.workers.every(w=>w.status==='waiting-task'&&w.nativeRouteAdmission==='pending-resources'));
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 const initialTasks=new Map(initial.tasks.filter(task=>task.workerId).map(task=>[task.workerId,task]));
 const watered=new Set();
 for(let i=0;i<25;i++){
  const result=await dispatch({...step,steps:10});
  const state=JSON.parse(result.snapshot);
  for(const event of result.events)if(event.type==='WaterSatisfied'&&!watered.has(event.workerId)){
   const task=initialTasks.get(event.workerId);
   if(task.kind==='water'){
    assert.equal(event.targetId,task.targetId);
    watered.add(event.workerId);
   }
  }
  for(const [index,w] of state.workers.entries()){
   for(const peer of state.workers.slice(index+1))assert(Math.hypot(w.x-peer.x,w.z-peer.z)>2*WORKER_SPATIAL_PROFILE.radius);
   if(w.status==='waiting-task'&&w.taskId===initialTasks.get(w.id).id){
    const from=initial.workers.find(a=>a.id===w.id);
    assert.deepEqual([w.x,w.z],[from.x,from.z]);
   }
  }
 }
 assert(watered.size>1);
});

test('ending a shift preserves the crates of every worker whose reserved path crosses a stop',async t=>{
 const saved=disk('sabana712-shift-overlap'),initial=JSON.parse(saved);
 const {authority,dispatch}=await simulation(saved);
 t.after(()=>authority.dispose());
 await dispatch({kind:'snapshot'});
 const carried=new Map(initial.workers.filter(w=>w.crateId).map(w=>[w.crateId,w.id]));
 const delivered=new Set();
 let state=initial,afterShift=false;
 for(let i=0;i<140&&state.workers.some(w=>w.status!=='home');i++){
  const result=await dispatch({...step,steps:10,nightFastForward:true});
  state=JSON.parse(result.snapshot);
  for(const event of result.events){
   if(event.type==='CropPicked'){
    assert(!carried.has(event.crateId));
    carried.set(event.crateId,event.workerId);
   }
   if(event.type==='CrateDelivered'){
    assert.equal(carried.get(event.targetId),event.workerId);
    assert(!delivered.has(event.targetId));
    delivered.add(event.targetId);
    afterShift||=state.time>=300;
   }
  }
  for(const [crate,id] of carried)if(!delivered.has(crate)){
   assert.equal(state.workers.find(w=>w.id===id).crateId,crate);
   assert.equal(state.crates.find(c=>c.id===crate).carrierId,id);
  }
  const moving=state.workers.filter(w=>w.status!=='home');
  for(const [i,w] of moving.entries())for(const other of moving.slice(i+1)){
   assert(Math.hypot(w.x-other.x,w.z-other.z)+1e-6>=(w.radius??.28)+(other.radius??.28));
  }
 }
 assert(afterShift&&delivered.size>=3);
 assert.deepEqual(delivered,new Set(carried.keys()));
 assert(state.workers.every(w=>w.status==='home'&&!w.crateId&&!w.taskId));
 assert(!state.tasks.some(t=>t.workerId));
});

test('a late physical pose defers locomotion locally without compiler retries or a second message',async t=>{
 const {client,submit}=await simulationWorker(t);
 const {createSceneMotionView}=await import('../src/rendering/scene-motion-view.js');
 const {port1,port2}=new MessageChannel();
 await submit({kind:'snapshot'});
 let physical=true,requests=0,id,first,retired=0,messages=0;
 port2.addEventListener('message',()=>messages++);
 const errors=[];
 const view=createSceneMotionView(port2,{onError:e=>errors.push(e),prepare(program){
  const r=program.reference;
  if(r.kind!==26||id&&id!=='animal-'+r.actorId)return {valid:()=>true};
  id='animal-'+r.actorId;
  requests++;
  if(physical){
   first=r;
   return {valid:()=>false,readyToRetry:()=>!physical,dispose(){retired++;}};
  }
  assert.equal(r,first);
  return {valid:()=>true};
 }});
 t.after(()=>view.close());
 client.observeSceneMotion(port1);
 for(let i=0;i<50&&!id&&!errors.length;i++){
  await submit({...step,steps:1});
  await new Promise(resolve=>setImmediate(resolve));
 }
 for(let i=0;i<1000&&!id&&!errors.length;i++)await new Promise(r=>setTimeout(r,2));
 assert.deepEqual(errors,[]);
 assert(id);
 await new Promise(resolve=>setImmediate(resolve));
 const beforeMessages=messages;
 for(let i=0;i<200;i++)assert.equal(view.refresh(id,true),false);
 assert.equal(requests,1);
 assert.equal(view.sample(id).resource,undefined);
 physical=false;
 assert.equal(view.refresh(id),true);
 await Promise.resolve();
 assert.equal(requests,2);
 assert.equal(retired,1);
 assert.equal(view.sample(id).reference,first);
 assert.equal(view.refresh(id),false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(messages,beforeMessages,'refresh must not require another message');
 assert.deepEqual(errors,[]);
});

for(const reload of [true,false])test('the campaign Worker restores a falling beast on the ground and never spends the same hit twice, reload='+reload,{timeout:120000},async t=>{
 let {submit,client}=await simulationWorker(t,disk('sabana714-d2-before-hyena-paid-crop-raid'));
 const read=async(steps=1)=>JSON.parse((await submit({...step,seconds:.05,steps})).snapshot);
 let state,animal;
 for(let i=0;i<1200&&!animal;i++){
  state=await read(2);
  animal=state.raid?.animals.find(a=>['walking','attacking'].includes(a.status));
 }
 assert(animal);
 const attack=await submit({kind:'castAttack',id:'guard-before-reload',targetId:animal.id,x:animal.x,z:animal.z});
 assert.equal(attack.value,true);
 assert.equal(attack.events.filter(e=>e.type==='GuardianMagicHit').length,1);
 const id=animal.id;
 for(let i=0;i<70&&!animal.magicDown;i++){
  state=await read();
  animal=state.raid.animals.find(a=>a.id===id);
 }
 assert.equal(animal.magicDown.phase,'falling');
 let next=animal;
 if(reload){
  const checkpoint=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
  const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});
  assert(saved.saved&&saved.state.workerPhysicsCheckpoint);
  assert.equal(saved.state.workerNativeAuthorityCheckpoint.workerLifecycle,1);
  client.dispose();
  ({submit,client}=await simulationWorker(t,JSON.stringify(saved.state)));
  const start=await submit({kind:'snapshot'});
  const restored=JSON.parse(start.snapshot).raid.animals.find(a=>a.id===id);
  assert.equal(restored.magicDown.phase,'recovering');
  assert.deepEqual([restored.magicHealth,restored.hitsRemaining,restored.x,restored.z],
   [animal.magicHealth,animal.hitsRemaining,animal.x,animal.z]);
  next=restored;
 }
 for(let i=0;i<85&&(next.magicDown||next.x===animal.x&&next.z===animal.z);i++){
  const result=await submit({...step,seconds:.05,steps:5});
  assert(!result.events.some(e=>e.type==='GuardianMagicHit'));
  next=JSON.parse(result.snapshot).raid.animals.find(a=>a.id===id);
  assert.equal(next.magicHealth,animal.magicHealth);
 }
 assert(!next.magicDown);
 assert(next.x!==animal.x||next.z!==animal.z);
 const walking=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
 const again=prepareWorkerCheckpoint(walking,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:2});
 assert(again.saved&&!again.state.workerPhysicsCheckpoint);
 client.dispose();
 ({submit}=await simulationWorker(t,JSON.stringify(again.state)));
 const moved=await read(5),same=moved.raid.animals.find(a=>a.id===id);
 assert(!same.magicDown&&same.magicHealth===animal.magicHealth);
 assert(same.x!==next.x||same.z!==next.z);
});

test('a waiting wave member can recover without a free target and take another Guardian hit',{timeout:90000},async t=>{
 const {submit}=await simulationWorker(t,disk('savanna-guardian-wait'));
 const hits=new Map();
 let waited=false,ended=false;
 for(let i=0;i<80;i++){
  const result=await submit({...step,steps:i?20:1});
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
  if(result.events.some(e=>e.type==='RaidEnded')){ended=true;break;}
  const state=JSON.parse(result.snapshot);
  const attack=chooseGuardianAttack(state,'assist-wait-'+i);
  if(!attack)continue;
  const target=state.raid.animals.find(a=>a.id===attack.targetId);
  const hit=await submit(attack);
  if(!hit.value)continue;
  assert.equal(hit.events.filter(e=>e.type==='GuardianMagicHit'&&e.targetId===target.id).length,1);
  if(target.status==='waiting'&&hits.has(target.id))waited=true;
  hits.set(target.id,(hits.get(target.id)??0)+1);
 }
 assert(waited);
 assert(ended);
});

test('a shield expires while a recovered wave member waits with an inactive rig',{timeout:120000},async t=>{
 let {submit,client}=await simulationWorker(t,disk('savanna-guardian-wait'));
 const hitActors=new Set(),hitIds=new Set();
 let shieldId,expired=false,recovered=false,hitAfterExpiry=false,ended=false,state;
 for(let i=0;i<80;i++){
  const result=await submit({...step,steps:i?20:1});
  state=JSON.parse(result.snapshot);
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
  if(result.events.some(e=>e.type==='RaidEnded')){ended=true;break;}
  if(!shieldId){
   const animal=state.raid.animals[0];
   const overlap=await submit({kind:'castShield',id:'overlap',x:animal.x,z:animal.z});
   assert.equal(overlap.value,false);
   assert(!overlap.events.some(e=>e.type==='SpellActivated'));
   const cast=await submit({kind:'castShield',id:'protect',x:83,z:3});
   assert.equal(cast.value,true,cast.rejection);
   assert.equal(cast.events.filter(e=>e.type==='SpellActivated').length,1);
   shieldId=JSON.parse(cast.snapshot).spells.find(s=>s.kind==='shield').id;
  }else if(state.spells.some(s=>s.id===shieldId)){
   assert(!expired);
   recovered||=state.raid.animals.some(a=>hitActors.has(a.id)&&a.status==='waiting'&&!a.targetId&&!a.magicDown&&!a.recovery);
  }else expired=true;
  const attack=chooseGuardianAttack(state,'assist-shield-'+i);
  if(!attack)continue;
  const hit=await submit(attack);
  if(!hit.value)continue;
  const hits=hit.events.filter(e=>e.type==='GuardianMagicHit'&&e.targetId===attack.targetId);
  assert.equal(hits.length,1);
  assert(!hitIds.has(hits[0].id));
  hitIds.add(hits[0].id);
  hitActors.add(attack.targetId);
  hitAfterExpiry||=expired;
 }
 assert(recovered&&expired&&hitAfterExpiry&&ended);
 const cut=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
 assert.equal(cut.nativeAuthorityCheckpoint?.shieldOwners?.length??0,0);
 const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});
 assert(saved.saved,saved.reason);
 client.dispose();
 ({submit,client}=await simulationWorker(t,JSON.stringify(saved.state)));
 const resumed=JSON.parse((await submit({...step,steps:1})).snapshot);
 assert(resumed.elapsed>state.elapsed);
 assert(!resumed.spells.some(s=>s.id===shieldId));
});

test('two grounded animals do not drop the corridor of a third one during save and reload',{timeout:120000},async t=>{
 let {submit,client}=await simulationWorker(t,disk('gran-rio712-pressure-center-strike'));
 let state=JSON.parse((await submit({kind:'snapshot'})).snapshot);
 const struck=new Set();
 for(let i=0;i<80&&struck.size<2;i++){
  const target=state.raid.animals.find(a=>!struck.has(a.id)&&['walking','attacking'].includes(a.status));
  if(target){
   const attack=await submit({kind:'castAttack',id:'interrupt-'+i,targetId:target.id,x:target.x,z:target.z});
   if(attack.value)struck.add(target.id);
  }
  state=JSON.parse((await submit({...step,seconds:.05,steps:2})).snapshot);
 }
 for(let i=0;i<20&&state.raid.animals.filter(a=>a.magicDown).length<2;i++)
  state=JSON.parse((await submit({...step,seconds:.05})).snapshot);
 const walkers=state.raid.animals.filter(a=>!a.magicDown);
 assert.equal(state.raid.animals.length-walkers.length,2);
 assert.equal(walkers.length,1);
 const [peer]=walkers;
 const snapshot=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
 const diskCut=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});
 assert(diskCut.saved&&diskCut.state.workerPhysicsCheckpoint);
 assert.equal(diskCut.state.workerNativeAuthorityCheckpoint.workerLifecycle,1);
 client.dispose();
 ({submit}=await simulationWorker(t,JSON.stringify(diskCut.state)));
 let progressed=false;
 for(let i=0;i<30;i++){
  const result=await submit({...step,seconds:.05,steps:5});
  assert(!result.events.some(e=>e.type==='GuardianMagicHit'));
  const animals=JSON.parse(result.snapshot).raid.animals;
  for(const a of animals.filter(a=>struck.has(a.id))){
   assert.equal(a.magicHealth,state.raid.animals.find(b=>b.id===a.id).magicHealth);
   if(!i)assert.equal(a.magicDown.phase,'recovering');
   if(i===29)assert(!a.magicDown);
  }
  const other=animals.find(a=>a.id===peer.id);
  if(!i)assert.equal(other.targetId,peer.targetId);
  progressed||=other.x!==peer.x||other.z!==peer.z||other.status!==peer.status;
 }
 assert(progressed);
});

test('a raid after the final delivery takes every worker home without paying twice',{timeout:240000},async t=>{
 const {submit}=await simulationWorker(t,disk('sabana712-after-shift'));
 const events=[];
 let allSafe=false;
 for(let i=0;i<330;i++){
  const result=await submit({...step,steps:10,nightFastForward:true});
  const state=JSON.parse(result.snapshot);
  events.push(...result.events);
  if(state.raid){
   const attack=chooseGuardianAttack(state,'defend-return-'+i);
   if(attack){
    const hit=await submit(attack);
    assert.equal(hit.value,true,hit.rejection);
    events.push(...hit.events);
   }
  }
  if(state.raid&&state.workers.every(w=>w.status==='home'))allSafe=true;
  if(result.events.some(e=>e.type==='RaidEnded'))break;
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
 }
 const delivered=events.filter(e=>e.type==='CrateDelivered');
 assert.equal(delivered.length,2);
 assert.equal(new Set(delivered.map(e=>e.targetId)).size,2);
 assert(!events.some(e=>e.type==='CrateDropped'));
 assert(allSafe);
 for(const type of ['RaidSpawned','RaidEnded'])assert.equal(events.filter(e=>e.type===type).length,1);
});

test('falling beast and running workers resume together after a Guardian hit',{timeout:120000},async t=>{
 let {submit,client}=await simulationWorker(t,disk('sabana712-after-shift'));
 let target;
 for(let i=0;i<150;i++){
  const result=await submit({...step,steps:target?1:10,nightFastForward:true});
  const state=JSON.parse(result.snapshot);
  if(!state.raid)continue;
  if(!target){
   const attack=chooseGuardianAttack(state,'fall-during-flight');
   if(!attack)continue;
   const hit=await submit(attack);
   assert.equal(hit.value,true,hit.rejection);
   target=attack.targetId;
   assert.equal(hit.events.filter(e=>e.type==='GuardianMagicHit').length,1);
   continue;
  }
  const actor=state.raid.animals.find(a=>a.id===target);
  if(actor?.magicDown?.phase!=='falling')continue;
  const running=state.workers.filter(w=>w.status==='fleeing');
  assert(running.length);
  const checkpoint=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
  const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true,physics:true},savedAt:1});

  assert(saved.saved&&saved.state.workerPhysicsCheckpoint);
  assert.equal(saved.state.workerNativeAuthorityCheckpoint.shiftReturns.workers.length,running.length);
  const missingWave=structuredClone(saved.state);
  delete missingWave.workerNativeAuthorityCheckpoint.cropWave;
  assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(missingWave)),/Missing raid for saved Guardian impact/);
  const missingFall=structuredClone(saved.state);
  delete missingFall.workerPhysicsCheckpoint;
  assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(missingFall)),/Unmatched saved Guardian impact|Invalid/);
  client.dispose();
  ({submit,client}=await simulationWorker(t,JSON.stringify(saved.state)));
  const start=await submit({kind:'snapshot'});
  const live=JSON.parse(start.snapshot),restored=live.raid.animals.find(a=>a.id===target);
  assert.equal(restored.magicDown.phase,'recovering');
  assert.equal(restored.magicHealth,actor.magicHealth);
  assert.equal(restored.hitsRemaining,actor.hitsRemaining);
  assert.equal(live.workers.filter(w=>w.status==='fleeing').length,running.length);
  for(let n=0;n<80;n++){
   const tick=await submit({...step,steps:10});
   assert(!tick.events.some(e=>['GuardianMagicHit','CrateDelivered','CrateDropped','RaidSpawned'].includes(e.type)));
   if(JSON.parse(tick.snapshot).workers.every(w=>w.status==='home'))return;
  }
  assert.fail('workers did not make it home');
 }
 assert.fail('no fall during flight');
});

test('a wounded worker gets home while the animal rechecks its approach after loading',{timeout:240000},async t=>{
 const snapshot=disk('sabana712-glancing-return');
 const initial=JSON.parse(snapshot);
 const hit=initial.events.findLast(e=>e.type==='WorkerHit');
 assert.equal(hit.collision,false);
 assert(initial.workerNativeAuthorityCheckpoint.cropWave.acquired.includes(hit.animalId));
 const {submit,dispose}=await openCampaignWorker({...savedNativeAuthorityOptions(snapshot),authoredCenterTemplates:true});
 t.after(dispose);
 let home=false,moved=false;
 const start=initial.raid.animals.find(a=>a.id===hit.animalId);
 const events=[],interrupted=new Set();
 for(let i=0;i<320;i++){
  const result=await submit({...step,steps:10,nightFastForward:true});
  events.push(...result.events);
  const state=JSON.parse(result.snapshot);
  const worker=state.workers.find(w=>w.id===hit.targetId);
  assert.equal(worker.hits,1);
  home||=worker.status==='home';
  const animal=state.raid?.animals.find(a=>a.id===hit.animalId);
  if(animal&&(animal.x!==start.x||animal.z!==start.z))moved=true;
  if(!state.raid)break;
  const command=chooseGuardianAttack(state,'guard-after-return-'+i);
  if(command){
   const target=state.raid.animals.find(a=>a.id===command.targetId);
   const cast=await submit(command);
   assert.equal(cast.value,true);
   if(target.status==='attacking'&&!target.hitApplied)interrupted.add(target.attackId);
   events.push(...cast.events);
  }
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
 }
 assert(home&&moved);
 assert(interrupted.size>0);
 assert(!events.some(e=>e.type==='AnimalLogicalHit'&&interrupted.has(e.attackId)));
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 assert(!events.some(e=>e.type==='WorkerHit'&&e.targetId===hit.targetId));
});

test('a protected crop remains reserved while another animal falls across the approach',{timeout:240000},async t=>{
 const snapshot=disk('sabana712-shield-crossing');
 const {submit,dispose}=await openCampaignWorker({...savedNativeAuthorityOptions(snapshot),authoredCenterTemplates:true});
 t.after(dispose);
 let state,events=[];
 async function play(command){
  const result=await submit(command);
  if(command.kind!=='advance')assert.equal(result.value,true);
  events.push(...result.events);
  state=JSON.parse(result.snapshot);
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
 }
 const advance=()=>play({...step,steps:10,nightFastForward:true});
 await advance();
 await advance();
 const order=state.raid.animals.map(a=>a.id);
 const member=i=>state.raid?.animals.find(a=>a.id===order[i]);
 let id=0;
 const hit=i=>{
  const target=member(i);
  return play({kind:'castAttack',id:'crossing-'+(++id),targetId:target.id,x:target.x,z:target.z});
 };
 for(const i of [0,1,2,3,4,0,1,2]){
  await hit(i);
  await advance();
  if(id===8)await play({kind:'castShield',id:'crossing-shield',x:65,z:3});
  await advance();
 }
 const {x,z,targetId,approachShieldId}=member(6);
 assert(approachShieldId&&targetId);
 await hit(5);
 await advance();
 assert(member(5).magicDown);
 assert.equal(member(6).targetId,targetId);
 assert.equal(member(6).approachShieldId,approachShieldId);
 let moved=false;
 for(let i=0;i<140&&state.raid;i++){
  const peer=member(6);
  if(peer&&Math.hypot(peer.x-x,peer.z-z)>.1)moved=true;
  await advance();
 }
 assert(moved);
 assert(!state.raid);
 assert.equal(events.filter(e=>e.type==='GuardianMagicHit'&&e.targetId===order[5]).length,1);
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
});

test('a live shield leaves other crop sites available to the wave',{timeout:240000},async t=>{
 const snapshot=disk('sabana712-shield-return');
 const open=s=>openCampaignWorker({...savedNativeAuthorityOptions(s),authoredCenterTemplates:true});
 let {submit,dispose}=await open(snapshot);
 t.after(()=>dispose());
 let wounded,returned=false,saved=false,activeAtHit=false;
 const hits=new Set();
 const start=JSON.parse(snapshot);
 for(let i=1;i<=180;i++){
  const result=await submit({...step,steps:10,nightFastForward:true});
  const state=JSON.parse(result.snapshot);
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
  const active=state.spells.some(q=>q.kind==='shield'&&q.remaining>0);
  for(const e of result.events){
   if(e.type==='AnimalLogicalHit'){
    if(active)activeAtHit=true;
    assert(!hits.has(e.attackId));
    hits.add(e.attackId);
   }
   if(e.type==='WorkerHit'&&!e.collision)wounded=e.targetId;
  }
  if(!state.raid&&i>4){
   assert(returned&&saved&&activeAtHit);
   assert.equal(active,false);
   assert.equal(result.events.filter(e=>e.type==='RaidEnded').length,1);
   return;
  }
  if(i%2===0&&(!wounded||saved)){
   const attack=chooseGuardianAttack(state,'assist-'+i);
   if(attack)await submit(attack);
  }
  if(i===12){
   const shield=await submit({kind:'castShield',x:104,z:15,id:'shield-crop'});
   assert.equal(shield.value,true);
  }
  if(wounded&&active&&!saved){
   const cut=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true,physicsCheckpoint:'encoded'});
   const save=prepareWorkerCheckpoint(cut,{slotId:start.slotId,savedAt:1,policy:{nativeAuthority:true,physics:true}});
   if(save.saved){
    assert(save.state.workerPhysicsCheckpoint);
    assert(save.state.raid.animals.some(a=>a.magicDown?.phase==='rolling'));
    assert.equal(save.state.workers.find(w=>w.id===wounded).hits,1);
    dispose();
    ({submit,dispose}=await open(JSON.stringify(save.state)));
    saved=true;
   }
  }
  if(saved&&state.workers.every(w=>w.status==='home'))returned=true;
 }
 assert.fail('raid did not finish');
});

async function paidDelivery(t,count,workers=1,idle=false){
 const {submit,snapshot,client}=await simulationWorker(t,disk('sabana714-d3-before-paid-harvest'));
 await submit({kind:'setNavigationView',view:savedNativeAuthorityOptions(snapshot).navigationView});
 const hired=await submit({kind:'hire',id:'carry-hire',selection:{youngMale:workers}});
 assert.equal(hired.events.filter(e=>e.type==='HiringConfirmed'&&e.count===workers).length,1);
 for(const [x,z] of [[95,-7],[92,-3]].slice(0,count)){
  const planted=await submit({kind:'plant',id:'carry-millet-'+x,species:'mijo',x,z});
  assert.equal(planted.value,true);
  assert(planted.events.some(e=>e.type==='CropPlaced'));
 }
 for(let i=0;i<800;i++){
  const result=await submit({...step,steps:workers>1?1:8});
  const state=JSON.parse(result.snapshot),[worker]=state.workers;
  if(idle?!state.workers.every(w=>w.nativeRouteAdmission==='native-idle'):
     worker.nativeRouteAdmission!=='native-delivery'||!(worker.carryPhase>0))continue;
  const checkpoint=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert.equal(saved.saved,true,saved.reason);
  client.dispose();
  return saved.state;
 }
 assert.fail('Civil program not reached after hiring');
}

for(const idle of [false,true])test('daytime evacuation of two active workers from '+(idle?'rest':'delivery and arrival'),{timeout:120000},async t=>{
 const state=await paidDelivery(t,0,2,idle);
 assert.deepEqual(state.workers.map(w=>w.nativeRouteAdmission),idle?['native-idle','native-idle']:['native-delivery','native-farm-arrival']);
 const crate=state.workers[0].crateId;
 state.dayPlan={at:state.time+.15,done:false,group:['warthog']};
 let {submit,client}=await simulationWorker(t,JSON.stringify(state));
 const events=[];
 let home=false,ended=false,reloaded=false,returned=false;
 for(let i=0;i<400;i++){
  const result=await submit({...step,seconds:.05,steps:i<10?1:10});
  const current=JSON.parse(result.snapshot);
  events.push(...result.events);
  if(current.raid){
   if(!reloaded&&current.workers.every(w=>w.status==='fleeing'&&w.nativeRouteAdmission==='native-home')){
    const cut=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const saved=prepareWorkerCheckpoint(cut,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert(saved.saved,saved.reason);
    assert.equal(saved.state.workerNativeAuthorityCheckpoint.shiftReturns.workers.length,2);
    client.dispose();
    ({submit,client}=await simulationWorker(t,JSON.stringify(saved.state)));
    reloaded=true;
   }
   home||=current.workers.every(w=>w.status==='home');
  }
  if(result.events.some(e=>e.type==='RaidEnded'))ended=true;
  if(ended&&current.workers.every(w=>!w.raidReturn)){returned=true;break;}
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
 }
 assert(reloaded&&home&&ended&&returned);
 assert.deepEqual(events.filter(e=>e.type==='CrateDropped').map(e=>e.targetId),idle?[]:[crate]);
 for(const type of ['RaidSpawned','RaidEnded'])assert.equal(events.filter(e=>e.type===type).length,1);
 assert(events.some(e=>e.type==='AnimalLogicalHit'));
});

for(const [gate,count,species='warthog',defend=false,peer=false,midFlight=false] of [
 [true,0,'warthog',false,false,true],[false,0,'warthog',false,false,true],
 [true,1],[true,0],[true,0,'warthog',false,true],[true,1,'hyena+hyena'],[true,0,'warthog+buffalo'],[true,1,'lion'],[true,0,'rhino'],
 [false,0],[false,1],[false,2],[false,0,'lion'],[false,0,'rhino'],[false,2,'lion'],[false,2,'lion',true],[false,2,'rhino'],[false,1,'hyena+hyena'],[false,2,'warthog+buffalo'],[false,0,'hyena+hyena']])test('a daytime raid revokes a moving delivery and drops exactly its crate without a viewer, gate='+gate+', crops='+count+', species='+species+(defend?', Guardian':'')+(peer?', second sheltered worker':'')+(midFlight?', save on central approach':''),{timeout:120000},async t=>{
 // Schedule the same threat during deliveries obtained with and without gates.
 const initial=gate?JSON.parse(disk('desierto-carry-moving-gate')):await paidDelivery(t,count);
 if(gate&&!count)initial.plants.find(p=>p.alive).alive=false;
 const plots=initial.plants.filter(p=>p.alive).map(p=>p.id);
 assert.equal(plots.length,count);
 const group=species.split('+');
 initial.dayPlan={at:initial.time+.65,done:false,group};
 const [worker]=initial.workers,crate=worker.crateId;
 let {submit,client}=await simulationWorker(t,JSON.stringify(initial));
 const events=[];
 const reloadHome=!midFlight&&gate&&species==='warthog';
 const reloadFlight=midFlight||count===2&&(species==='lion'||group.length>1);
 let current,home=false,stopped=false,restored=false;
 for(let i=0;i<600;i++){
  const result=await submit({...step,seconds:.25,steps:1});
  current=JSON.parse(result.snapshot);
  events.push(...result.events);
  const [actor]=current.workers;
  if(!i){
   assert.equal(actor.nativeRouteAdmission,'native-delivery');
   assert.equal(actor.crateId,crate);
   assert.equal(current.structures.some(g=>g.gate&&g.gateOpen>0&&g.gateOpen<1),gate);
  }
  if(result.events.some(e=>e.type==='RaidSpawned')){
   const drop=events.filter(e=>e.type==='CrateDropped');
   assert.equal(drop.length,1);
   assert.equal(drop[0].targetId,crate);
   assert.equal(drop[0].simulationTime,events.find(e=>e.type==='RaidSpawned').simulationTime);
   assert(current.elapsed>drop[0].simulationTime,'the advance consumed its remainder');
   assert.equal(actor.nativeRouteAdmission,'native-home');
   assert.equal(actor.status,'fleeing');
   assert.equal(actor.crateId,null);
   assert.deepEqual(current.raid.animals.map(a=>a.species),group);
   {
    const copy=structuredClone(current);
    assert(!copy.raid.waves);
    const birth=pressureWaveBirth(copy);
    assert.equal(birth.members.size,group.length);
    for(let n=0;n<201;n++)emitGameEvent(copy,'Unrelated');
    assert.deepEqual(pressureWaveBirth(copy).members,birth.members);
    const actor=copy.raid.waveOrigin.raidFacts.actors.at(-1);
    actor.hitsRemaining=animalSpec(actor.species).hit_budget_max+1;
    assert.equal(pressureWaveBirth(copy),null);
   }
   const target=current.raid.animals[0].targetId;
   assert(count?plots.includes(target):target===initial.structures[0].id);
   stopped=true;
  }
  if(!restored&&stopped&&(reloadFlight&&actor.status==='fleeing'||reloadHome&&actor.status==='home')&&current.raid?.animals[0].status==='walking'){
   const snapshot=await submit({kind:'snapshot',nativeAuthorityCheckpoint:true});
   const saved=prepareWorkerCheckpoint(snapshot,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert.equal(saved.saved,true,saved.reason);
   client.dispose();
   // Separate cardinality control. The unmodified slot is exercised above.
   if(peer){
    const first=saved.state.workers[0];
    saved.state.workers.push({...first,id:'worker-900012',personId:'person-6',walkPhase:first.walkPhase+.25});
   }
   ({submit,client}=await simulationWorker(t,JSON.stringify(saved.state)));
   restored=true;
  }else if(defend&&restored&&!events.some(e=>e.type==='SpellActivated')){
   const attack=chooseGuardianAttack(current,'defend-crate');
   if(attack){
    const hit=await submit(attack);
    assert.equal(hit.value,true,hit.rejection);
    events.push(...hit.events);
   }
  }
  if(stopped){
   const loose=current.crates.filter(c=>c.id===crate);
   assert.equal(loose.length,1);
   assert.equal(loose[0].carrierId,null);
   assert.equal(loose[0].delivered,false);
   home||=actor.status==='home';
  }
  if(result.events.some(e=>e.type==='RaidEnded'))break;
  for(const key of result.residency.missing)await submit({kind:'addChunk',key});
 }
 assert(stopped&&home&&!current.raid);
 if(!gate||reloadHome||midFlight){
  if(peer){
   assert.equal(current.workers.length,2);
   assert(current.workers.every(w=>w.raidReturn&&w.status==='arriving'));
   assert.equal(new Set(current.workers.map(w=>w.nativeRefugeSequence)).size,2);
  }
  for(let i=0;i<100&&current.workers.some(w=>w.raidReturn);i++){
   const r=await submit({...step,seconds:.1,steps:4});
   current=JSON.parse(r.snapshot);
   for(const key of r.residency.missing)await submit({kind:'addChunk',key});
  }
  for(const w of current.workers)assert(!w.raidReturn,w.nativeRouteAdmission);
 }
 if(gate&&species==='rhino')assert.equal(events.filter(e=>e.type==='StructureRuined'&&e.targetId===initial.structures[0].id).length,1);
 assert.equal(restored,reloadFlight||reloadHome);
 if(defend){
  for(const type of ['SpellActivated','GuardianMagicHit']){
   const hits=events.filter(e=>e.type===type);
   assert.equal(hits.length,1);
   assert.equal(hits[0].targetId,events.find(e=>e.type==='RaidSpawned').raidFacts.actors[0].id);
  }
 }
 for(const type of ['CrateDropped','RaidSpawned','RaidEnded'])assert.equal(events.filter(e=>e.type===type).length,1);
 assert(!events.some(e=>e.type==='CrateDelivered'));
 const hits=events.filter(e=>e.type==='AnimalLogicalHit');
 assert(hits.length&&hits.some(e=>e.targetId===initial.structures[0].id));
 assert.deepEqual(new Set(hits.filter(e=>plots.includes(e.targetId)).map(e=>e.targetId)),new Set(plots));
 assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
});
