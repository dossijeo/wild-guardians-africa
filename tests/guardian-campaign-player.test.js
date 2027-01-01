import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {openCampaignWorker} from '../tools/guardian/campaign-worker.mjs';
import {campaignReserve,dawnCrew,desiredCrew,chooseGuardianAttack,chooseAwakening,createMechanicsTracker,campaignResultKind} from '../tools/guardian/campaign-mechanics.mjs';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {previewSpell} from '../src/simulation/game.js';
import {ATTACK} from '../src/simulation/guardian-combat.js';
import {AWAKENINGS} from '../src/simulation/awakening-config.js';
import {validateAwakenings} from '../src/simulation/awakenings.js';

const read=name=>JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/'+name+'.json.gz',import.meta.url))));
test('campaign player protects the projected wage bill and budgets for a day with no deliveries',()=>{
 const state={plants:Array.from({length:69},()=>({alive:true})),structures:[{kind:'center',status:'intact'}],crates:[]};
 assert.equal(desiredCrew(state),12);
 assert.equal(dawnCrew(state,122),3);
 assert.equal(dawnCrew(state,32),1);
 assert.equal(dawnCrew(state,29),0);
 assert.equal(campaignReserve(state,4),360);
 for(const p of state.plants.slice(6))p.alive=false;
 assert.equal(campaignReserve(state,1),30);
 assert.equal(campaignReserve(state,1,1),60);
 assert.equal(campaignReserve(state,3,1),90);
 assert.equal(dawnCrew(state,900),1);
});
async function player(t,save){
 const worker=await openCampaignWorker({...savedNativeAuthorityOptions(JSON.stringify(save)),nativeWorkerLifecycle:true,authoredCenterTemplates:true});
 t.after(()=>worker.dispose());
 const tracker=createMechanicsTracker();
 let state=save;
 async function run(command){
  tracker.begin(command);
  const result=await worker.submit(command);
  const before=state;
  state=JSON.parse(result.snapshot);
  tracker.result(command,result,before,state);
  return result;
 }
 await run({kind:'snapshot'});
 return {run,tracker,get state(){return state;}};
}

test('campaign player interrupts a live raid and forces retreat with separate guardian gestures without Draw',async t=>{
 const p=await player(t,read('sabana714-d2-before-hyena-paid-crop-raid'));
 const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
 let first,rolling=false,retreated=false,ended=false;
 for(let i=0;i<1200&&!ended;i++){
  const attack=chooseGuardianAttack(p.state,'campaign-hit-'+i);
  if(attack){
   const {value,rejection,events}=await p.run(attack);
   assert.equal(value,true,rejection);
   assert.equal(chooseGuardianAttack(p.state,'too-early'),null);
   retreated||=events.some(e=>e.type==='AnimalRetreating');
   if(!first){
    first=attack;
    const animal=p.state.raid.animals.find(a=>a.id===attack.targetId);
    assert.equal(animal.magicHealth,ATTACK.profiles[animal.species].resilience-ATTACK.damage);
    assert.equal(animal.targetId,null);
    for(const rejected of [attack,{...attack,id:'busy'}]){
     const duplicate=await p.run(rejected);
     assert.equal(duplicate.value,false);
     assert.equal(duplicate.events.length,0);
    }
   }
  }
  const r=await p.run(step);
  rolling||=p.state.raid?.animals.some(a=>a.magicDown?.phase==='rolling')??false;
  ended=r.events.some(e=>e.type==='RaidEnded');
 }
 assert(rolling&&retreated&&ended);
 assert.deepEqual(p.tracker.snapshot().attack,{attempts:4,verified:2,rejected:2,errors:0});
 assert(!p.tracker.complete(p.state));
});

test('campaign player requires a charge, consumes it once and cannot certify a seeded charge as earned',async t=>{
 const save=read('sabana712-campaign-home');
 assert.equal(chooseAwakening(save,'empty'),null);
 const empty=await player(t,save);
 const rejected=await empty.run({kind:'bless',id:'too-early',targetId:save.plants[0].id});
 assert.equal(rejected.value,false);
 assert.equal(empty.tracker.snapshot().awakening.rejected,1);
 // Isolated input for the command contract. The campaign never injects a charge.
 save.awakenings.progress=AWAKENINGS.maximum;
 const p=await player(t,save);
 const bless=chooseAwakening(p.state,'ready');
 const before=p.state;
 const r=await p.run(bless);
 assert.equal(r.value,true,r.rejection);
 assert.equal(chooseAwakening(p.state,'spent'),null);
 const again=await p.run(bless);
 assert.equal(again.value,false);
 const metrics=p.tracker.snapshot();
 assert.equal(metrics.earned,0);
 assert.deepEqual(metrics.awakening,{attempts:2,verified:1,rejected:1,errors:0});
 assert(!p.tracker.complete(p.state));
 const resumed=createMechanicsTracker(metrics);
 assert.throws(()=>resumed.result(bless,r,before,p.state),/repeated campaign event/);
});

test('campaign player hits the first approach at its current position with available terrain',async t=>{
 const p=await player(t,read('sabana712-concurrent-home'));
 let ended=false,spawned=0;
 for(let i=0;i<120&&!ended;i++){
  const result=await p.run({kind:'advance',seconds:.1,steps:10,nightFastForward:true});
  spawned+=result.events.filter(e=>e.type==='RaidSpawned').length;
  ended=result.events.some(e=>e.type==='RaidEnded');
  for(const key of result.residency.missing){
   const add=await p.run({kind:'addChunk',key});
   assert.equal(add.value,true);
  }
  const attack=chooseGuardianAttack(p.state,'campaign-first-'+i);
  if(attack){
   if(!p.tracker.snapshot().attack.verified){
    assert.equal(spawned,1);
    const animal=p.state.raid.animals.find(a=>a.id===attack.targetId);
    assert.equal(animal.status,'entering');
    assert.deepEqual([attack.x,attack.z],[animal.x,animal.z]);
   }
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
   const hits=response.events.filter(e=>e.type==='GuardianMagicHit');
   assert.deepEqual(hits.map(e=>e.targetId),[attack.targetId]);
   assert(hits[0].damage>0);
  }
 }
 assert.equal(spawned,1);
 assert(ended);
 assert.equal(p.tracker.snapshot().attack.verified,Math.ceil(ATTACK.profiles.warthog.resilience/ATTACK.damage));
 assert(p.state.workers.every(w=>w.status==='home'));
});

test('campaign agricultural picks keep the same target from preview to commit, even by coordinates alone',async t=>{
 const p=await player(t,read('sabana712-before-growth'));
 const step={kind:'advance',seconds:.1,steps:10,nightFastForward:true};
 for(let i=0;i<10&&p.state.day===2;i++)await p.run(step);
 assert.equal(p.state.day,3);
 assert(p.state.pauses.includes('hiring'));
 const hire=await p.run({kind:'hire',id:'hire-d3',selection:{olderFemale:8}});
 assert(hire.events.some(e=>e.type==='HiringConfirmed'));
 const eligible=p.state.plants.filter(plant=>plant.alive&&previewSpell(p.state,'growth',plant.x,plant.z,null,plant.id).valid);
 assert(eligible.length>=2);
 const [first,second]=eligible;
 const command={kind:'castAgricultural',spell:'growth',x:first.x,z:first.z};
 const stale=await p.run({...command,id:'stale',selection:{targetId:second.id}});
 assert.equal(stale.value,false);
 assert.equal(stale.events.length,0);
 for(const target of [first,second]){
  const id='growth-'+target.id;
  const order={...command,id,x:target.x,z:target.z,...(target===second?{selection:{targetId:target.id}}:{})};
  const result=await p.run(order);
  assert.equal(result.value,true,result.rejection);
  assert.deepEqual(result.events.filter(e=>e.type==='SpellActivated').map(e=>e.targetId),[target.id]);
  assert.equal((await p.run(order)).value,false);
 }
});

test('a live crop keeps its native attacker after surviving a direct hit, without a shield',async t=>{
 const p=await player(t,read('sabana712-blessed-millet'));
 const plant=()=>p.state.plants.find(row=>row.id==='plant-1857');
 assert.equal(plant().blessing.ordinal,1);
 assert.equal(plant().attackHitPoints,2);
 const events=[];
 for(let i=0;i<30&&plant()?.alive;i++){
  const result=await p.run({kind:'advance',seconds:.1,steps:10,nightFastForward:false});
  events.push(...result.events);
 }
 const hits=events.filter(e=>e.type==='CropHit'&&e.targetId==='plant-1857');
 assert.deepEqual(hits.map(e=>[e.before,e.after,e.destroyed]),[[0,1,false],[1,2,true]]);
 assert.equal(new Set(hits.map(e=>e.attackId)).size,2);
 for(const hit of hits){
  const logical=events.filter(e=>e.type==='AnimalLogicalHit'&&e.attackId===hit.attackId);
  assert.equal(logical.length,1);
  assert.equal(logical[0].presentation.shield,null);
 }
 assert.equal(events.filter(e=>e.type==='BlessingThreatened').length,1);
 assert.equal(events.filter(e=>e.type==='BlessingDestroyed').length,1);
});

async function repelWave(t,fixture){
 const p=await player(t,read(fixture));
 const day=p.state.day,initial=p.state.awakenings.progress;
 assert(initial>0&&initial<AWAKENINGS.maximum);
 const hit=new Set(),departures=new Set();
 let simultaneous=false,ended=false,spawned=0;
 for(let i=0;i<200&&p.state.day===day;i++){
  const attack=chooseGuardianAttack(p.state,'wave-hit-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
   hit.add(attack.targetId);
   assert.equal(chooseGuardianAttack(p.state,'busy'),null);
   simultaneous||=p.state.raid.animals.filter(a=>a.magicDown||a.magicStunUntil>p.state.elapsed).length>1;
   for(const e of response.events)if(e.type==='AnimalRetreating')departures.add(e.targetId);
  }
  const r=await p.run({kind:'advance',seconds:.1,steps:10,nightFastForward:true});
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
  const actors=p.state.raid?.animals.filter(a=>a.status!=='gone')??[];
  for(const [i,a] of actors.entries())for(const b of actors.slice(i+1)){
   assert(Math.hypot(a.x-b.x,a.z-b.z)+1e-6>=a.radius+b.radius,'overlapping roots '+a.id+' / '+b.id+' at '+p.state.elapsed);
  }
  spawned+=r.events.filter(e=>e.type==='RaidSpawned').length;
  ended||=r.events.some(e=>e.type==='RaidEnded');
 }
 assert(simultaneous&&ended);
 assert.equal(spawned,1);
 assert(hit.size>1);
 assert.deepEqual(departures,hit);
 assert(p.tracker.snapshot().attack.verified>=hit.size);
 assert(p.state.day>day);
 return p;
}

test('simultaneous Guardian landings keep distinct bodies and all defeated animals can leave',async t=>{
 await repelWave(t,'sabana712-wave-landing');
});

test('a campaign wave can be interrupted concurrently and the next earned awakening spent once without a viewer',async t=>{
 const p=await repelWave(t,'sabana712-wave-awakening');
 assert.equal(p.tracker.snapshot().earned,1);
 if(p.state.pauses.includes('hiring')){
  const hire=await p.run({kind:'hire',id:'next-day',selection:{olderFemale:7}});
  assert(hire.events.some(e=>e.type==='HiringConfirmed'));
 }
 const bless=chooseAwakening(p.state,'earned');
 assert(bless);
 const r=await p.run(bless);
 assert.equal(r.value,true,r.rejection);
 assert.equal((await p.run(bless)).value,false);
 assert.equal(p.tracker.snapshot().awakening.verified,1);
 assert.equal(p.state.awakenings.progress,0);
 assert((await p.run({kind:'advance',seconds:.1,steps:5,nightFastForward:false})).stepsExecuted>0);
});

for(const [fixture,total,waveSize] of [['sabana712-return-wave',2,7],['sabana712-return-wave-mixed',2,8],['sabana712-return-blockade',2],['sabana712-return-birth',7],['sabana712-delivery-return-birth',null]])
test('a raid interrupts '+(total??'post-delivery')+' returns together and accepts Guardian attacks without a viewer in '+fixture,async t=>{
 const p=await player(t,read(fixture));
 const arrived=new Set(),actors=new Set(),delivered=new Set();
 let spawn=0,ended=false,attacks=0;
 for(let i=0;i<220&&!ended;i++){
  const attack=chooseGuardianAttack(p.state,'return-hit-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
   attacks++;
  }
  const r=await p.run({kind:'advance',seconds:.1,steps:spawn||!total||waveSize?10:1,nightFastForward:true});
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
  for(const e of r.events)if(e.type==='CrateDelivered')delivered.add(e.workerId);
  for(const e of r.events)if(e.type==='RaidSpawned'){
   if(waveSize){
    assert.equal(e.raidFacts.actors.length,waveSize);
    assert.equal(new Set(e.raidFacts.actors.map(a=>a.id)).size,waveSize);
   }
   spawn++;
  }
  ended=r.events.some(e=>e.type==='RaidEnded');
  if(!spawn)continue;
  for(const w of p.state.workers){
   if(w.status==='home'){if(actors.has(w.id))arrived.add(w.id);continue;}
   assert.equal(w.status,'fleeing');
   assert(!arrived.has(w.id));
   assert(['native-home','pending-raid-flight-resources'].includes(w.nativeRouteAdmission));
   actors.add(w.id);
  }
 }
 assert.equal(spawn,1);
 assert(ended);
 if(total)assert.equal(actors.size,total);
 else{
  assert(actors.size>1);
  assert([...actors].some(id=>delivered.has(id)));
 }
 assert(p.state.workers.every(w=>w.status==='home'));
 assert.deepEqual(arrived,actors);
 assert(attacks>0);
 assert.equal(p.tracker.snapshot().attack.verified,attacks);
});

for(const [fixture,group,dropped] of [['sabana712-harvest-evacuation',10,0],['sabana712-cargo-evacuation',12,2]])
test('a wave releases work and preserves dropped cargo through shelter and Guardian attacks in '+fixture,{timeout:210000},async t=>{
 const save=read(fixture),p=await player(t,save);
 const events=[],workers=new Set(save.workers.map(w=>w.id));
 assert(save.workers.some(w=>w.nativeTaskAction?.kind==='harvest'));
 assert(save.workers.some(w=>w.nativeRouteAdmission==='native-home'));
 let ended=false;
 for(let i=0;i<320&&!ended;i++){
  const attack=chooseGuardianAttack(p.state,'evacuation-hit-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
   events.push(...response.events);
  }
  const r=await p.run({kind:'advance',seconds:.1,steps:10,nightFastForward:true});
  events.push(...r.events);
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
  if(r.events.some(e=>e.type==='RaidSpawned')){
   const spawn=r.events.find(e=>e.type==='RaidSpawned');
   assert.equal(spawn.raidFacts.actors.length,group);
   assert.deepEqual(new Set(p.state.workers.map(w=>w.id)),workers);
   for(const w of p.state.workers){
    assert(w.status==='home'||w.status==='fleeing'&&['native-home','pending-raid-flight-resources'].includes(w.nativeRouteAdmission));
    assert(!w.crateId&&!w.nativeDelivery&&!w.taskId&&!w.nativeTaskAction);
   }
   const drops=events.filter(e=>e.type==='CrateDropped');
   assert.equal(drops.length,dropped);
   assert.equal(new Set(drops.map(e=>e.targetId)).size,dropped);
   for(const e of drops){
    assert.equal(e.simulationTime,spawn.simulationTime);
    const crate=p.state.crates.find(c=>c.id===e.targetId);
    assert(crate&&!crate.carrierId&&!crate.delivered);
    assert.deepEqual([crate.x,crate.z],[e.presentation.x,e.presentation.z]);
   }
  }
  ended=r.events.some(e=>e.type==='RaidEnded');
 }
 assert(ended&&p.state.workers.every(w=>w.status==='home'));
 assert.equal(events.filter(e=>e.type==='RaidSpawned').length,1);
 assert.equal(events.filter(e=>e.type==='CrateDropped').length,dropped);
 for(const drop of events.filter(e=>e.type==='CrateDropped'))
  assert(!events.some(e=>e.type==='CrateDelivered'&&e.targetId===drop.targetId));
 assert(p.tracker.snapshot().attack.verified>0);
});

test('legacy awakening history without facts remains selectable',()=>{
 const save=read('sabana712-campaign-home');save.awakenings.progress=AWAKENINGS.maximum;save.awakenings.history=[{day:1,agriculture:0,economy:0,defense:0,events:0,penalty:0,positive:0,earned:0,before:0,after:0}];
 validateAwakenings(save);const choice=chooseAwakening(save,'legacy');assert.equal(choice?.kind,'bless');assert(save.plants.some(p=>p.id===choice.targetId));
});

test('a resumed campaign cannot certify an unbroken run',()=>{
 const tracker={complete:()=>true},state={completedNights:100};
 assert.equal(campaignResultKind(tracker,state,false),'certified');
 assert.equal(campaignResultKind(tracker,state,true),'diagnostic-resume');
 assert.equal(campaignResultKind({complete:()=>false},state,true),'incomplete');
});

async function interruptedWave(t){
 const p=await player(t,read('sabana712-wave-guardian-shield'));
 const step={kind:'advance',seconds:.1,steps:10,nightFastForward:true};
 for(let i=0;i<60;i++){
  const attack=chooseGuardianAttack(p.state,'wave-shield-hit-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
  }
  const r=await p.run(step);
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
  if(p.tracker.snapshot().attack.verified===4)return {p,step};
 }
 assert.fail('campaign did not reach concurrent Guardian impacts');
}

test('Guardian falls only exclude occupied ground for a shield that retains all routes',async t=>{
 const {p,step}=await interruptedWave(t);
 const bodies=p.state.raid.animals.filter(a=>a.magicDown);
 assert(bodies.length>1);
 const spell={kind:'castShield',x:83,z:-9,id:'wave-free-shield'};
 const blocked={...spell,id:'wave-occupied-shield',x:bodies[0].x,z:bodies[0].z};
 const before=p.state.ledger.balance;
 assert.equal(previewSpell(p.state,'shield',blocked.x,blocked.z,null).valid,false);
 assert.equal((await p.run(blocked)).value,false);
 assert.deepEqual(p.state.ledger.balance,before);
 assert.equal(previewSpell(p.state,'shield',spell.x,spell.z,null).valid,true);
 const r=await p.run(spell);
 assert.equal(r.value,true,r.rejection);
 const [event]=r.events.filter(e=>e.type==='SpellActivated'&&e.kind==='shield');
 assert.equal(event.commandId,spell.id);
 assert.deepEqual(p.state.ledger.balance,before);
 assert.deepEqual(p.state.raid.animals.filter(a=>a.magicDown).map(a=>a.id),bodies.map(a=>a.id));
 const cooldown=p.state.cooldowns.shield;
 assert(cooldown>0);
 assert.equal((await p.run(spell)).value,false);
 assert.equal(p.state.cooldowns.shield,cooldown);
 assert.deepEqual(p.state.spells.filter(s=>s.kind==='shield').map(s=>s.id),[event.spellId]);
 for(let i=0;i<40&&p.state.elapsed<=event.simulationTime+event.duration;i++){
  const u=await p.run(step);
  for(const key of u.residency.missing)await p.run({kind:'addChunk',key});
 }
 assert(p.state.elapsed>event.simulationTime+event.duration);
 assert(!p.state.spells.some(s=>s.id===event.spellId));
});


for(const continued of [false,true])test('casting Shield over pending and moving attackers preserves the wave, further attacks='+continued,async t=>{
 const {p,step}=await interruptedWave(t);
 const spell={kind:'castShield',x:81.5,z:12,id:'wave-cover'};
 assert.equal(previewSpell(p.state,'shield',spell.x,spell.z,null).valid,true);
 const owners=p.state.raid.animals.filter(a=>a.targetId).map(a=>({
  id:a.id,targetId:a.targetId,reservation:a.reservation,x:a.x,z:a.z
 }));
 assert(owners.length>1);
 const result=await p.run(spell);
 assert.equal(result.value,true,result.rejection);
 const activated=result.events.filter(e=>e.type==='SpellActivated'&&e.kind==='shield');
 assert.equal(activated.length,1);
 const {spellId,simulationTime,duration}=activated[0];
 for(const source of owners){
  const a=p.state.raid.animals.find(b=>b.id===source.id);
  for(const key of Object.keys(source))assert.equal(a[key],source[key]);
  assert.equal(p.state.raid.reservations[a.reservation],a.id);
  assert.equal(a.approachShieldId,spellId);
 }
 assert.equal((await p.run(spell)).value,false);
 let ended=false,protectedHits=0;
 const impacts=new Set();
 for(let i=0;i<220&&!ended;i++){
  const attack=continued&&chooseGuardianAttack(p.state,'follow-up-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
  }
  const r=await p.run(step);
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
  for(const e of r.events){
   if(e.type==='RaidEnded')ended=true;
   if(e.type!=='AnimalLogicalHit'&&e.type!=='AnimalLogicalMiss')continue;
   assert(!impacts.has(e.attackId));
   impacts.add(e.attackId);
   if(e.type==='AnimalLogicalHit'&&owners.some(a=>a.targetId===e.targetId)&&e.simulationTime<simulationTime+duration){
    assert.equal(e.presentation.shield.id,spellId);
    protectedHits++;
   }
  }
 }
 assert(!p.state.spells.some(s=>s.id===spellId));
 assert(ended);
 if(continued)assert(p.tracker.snapshot().attack.verified>4);
 else assert(protectedHits>0);
});

for(const [fixture,hits,count,x,z,continueAttacking] of [
 ['sabana712-wave-delayed-shield',8,2,84.5,13.5,false],
 ['sabana712-wave-shield-entry',2,6,83,16.5,true],
 ['sabana712-wave-shield-entry',2,6,83,16.5,'interrupt']
])test(continueAttacking==='interrupt'?'Guardian interrupts an animal waiting for Shield access':'Shield reroutes approaches to exterior crops without granting protection in '+fixture,async t=>{
 const p=await player(t,read(fixture));
 const step={kind:'advance',seconds:.1,steps:10,nightFastForward:true};
 for(let i=0;i<30&&p.tracker.snapshot().attack.verified<hits;i++){
  const attack=chooseGuardianAttack(p.state,'guard-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
   if(p.tracker.snapshot().attack.verified===hits)break;
  }
  await p.run(step);
 }
 assert.equal(p.tracker.snapshot().attack.verified,hits);
 const spell={kind:'castShield',x,z,id:'late-cover'};
 const targets=p.state.raid.animals.filter(a=>a.targetId);
 assert.equal(targets.length,count);
 const result=await p.run(spell);
 assert.equal(result.value,true,result.rejection);
 const active=p.state.spells.find(s=>s.kind==='shield');
 assert(active);
 const covered=new Set(),waiting=new Set();
 let displaced=0;
 for(const actor of targets){
  const current=p.state.raid.animals.find(b=>b.id===actor.id);
  const target=p.state.plants.find(plant=>plant.id===actor.targetId);
  const inside=Math.hypot(active.x-target.x,active.z-target.z)<=active.radius;
  covered.add(inside);
  if(!inside&&Math.hypot(active.x-actor.approach.x,active.z-actor.approach.z)<active.radius+actor.radius){
   assert(Math.hypot(active.x-current.approach.x,active.z-current.approach.z)>=active.radius+actor.radius);
   displaced++;
  }
  assert.equal(current.targetId,target.id);
  if(inside&&!current.approachShieldId)waiting.add(actor);
  else assert.equal(current.approachShieldId,inside?active.id:null);
  assert.equal(p.state.raid.reservations[current.reservation],actor.id);
 }
 assert.equal(covered.size,2);
 assert(displaced>0);
 if(continueAttacking==='interrupt'){
  assert.equal(waiting.size,1);
  const [held]=waiting;
  for(let i=0;i<2;i++)await p.run(step);
  const a=p.state.raid.animals.find(b=>b.id===held.id);
  assert.equal(a.targetId,held.targetId);
  assert.equal(a.approachShieldId,null);
  assert.equal(a.x,held.x);
  assert.equal(a.z,held.z);
  const hit=await p.run({kind:'castAttack',id:'hit-stationary',targetId:a.id,x:a.x,z:a.z});
  assert.equal(hit.value,true,hit.rejection);
  const stopped=p.state.raid.animals.find(b=>b.id===a.id);
  assert.equal(stopped.targetId,null);
  assert.equal(stopped.reservation,null);
  assert(!p.state.raid.reservations[held.reservation]);
  assert.equal(p.tracker.snapshot().attack.verified,hits+1);
  waiting.delete(held);
  await p.run({kind:'advance',seconds:.02,steps:1,nightFastForward:false});
 }
 for(let i=0;i<260&&p.state.raid;i++){
  for(const actor of waiting){
   const current=p.state.raid.animals.find(b=>b.id===actor.id);
   assert.equal(current.targetId,actor.targetId);
   if(current.approachShieldId===active.id)waiting.delete(actor);
   else{
    assert.equal(current.x,actor.x);
    assert.equal(current.z,actor.z);
    assert.notEqual(current.status,'attacking');
   }
  }
  const attack=continueAttacking&&chooseGuardianAttack(p.state,'follow-'+i);
  if(attack){
   const response=await p.run(attack);
   assert.equal(response.value,true,response.rejection);
  }
  const r=await p.run(step);
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
 }
 assert.equal(waiting.size,0);
 assert(!p.state.raid);
 assert(!p.state.spells.some(s=>s.id===active.id));
});

test('awakening tracker verifies every evaluation and Ready in a multi-day batch',()=>{
 const summary=(day,before,after)=>({day,before,after});
 const a=summary(1,70,90),b=summary(2,90,100),c=summary(3,100,100);
 const before={awakenings:{progress:70,history:[]}},after={awakenings:{progress:100,history:[a,b,c]}};
 const events=[{type:'AwakeningDayEvaluated',id:'eval-1',simulationTime:1,summary:a},{type:'AwakeningDayEvaluated',id:'eval-2',simulationTime:2,summary:b},{type:'AwakeningReady',id:'ready-2',simulationTime:2},{type:'AwakeningDayEvaluated',id:'eval-3',simulationTime:3,summary:c}];
 const run=(input=events,from=before,to=after)=>{const tracker=createMechanicsTracker();tracker.result({kind:'advance'},{events:input},from,to);return tracker.snapshot();};
 assert.equal(run().earned,1);
 assert.throws(()=>run(events,{awakenings:{progress:0,history:[]}}),/Unconfirmed awakening/);
 assert.throws(()=>run(events.filter(e=>e.type!=='AwakeningReady')),/awakening/i);
 assert.throws(()=>run([...events,{type:'AwakeningReady',id:'ready-3',simulationTime:3}]),/awakening/i);
 assert.throws(()=>run(events.map(e=>e.id==='ready-2'?{...e,simulationTime:2.1}:e)),/awakening/i);
 assert.throws(()=>run(events,before,{awakenings:{progress:100,history:[a,{...b,before:99},c]}}),/awakening/i);
 assert.throws(()=>run(events.map(e=>e.id==='eval-3'?{...e,id:'eval-1'}:e)),/awakening/i);
 assert.throws(()=>run(events,before,{awakenings:{progress:99,history:[a,b,c]}}),/awakening/i);
});

test('a shield expires through the native world after part of a wave leaves during another fall',{timeout:240000},async t=>{
 const p=await player(t,read('sabana712-wave-shield-departures'));
 let shield=null,overlap=false,expired=false,ended=false;
 const shot=()=>p.run({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
 for(let i=0;i<130&&!ended;i++){
  const attack=chooseGuardianAttack(p.state,'hit-'+i);
  if(attack)assert.equal((await p.run(attack)).value,true);
  if(!shield&&p.state.raid){
   for(const a of p.state.raid.animals){
    const target=[...p.state.structures,...p.state.plants].find(x=>x.id===a.targetId);
    if(!a.hitsRemaining||!target||Math.hypot(a.x-target.x,a.z-target.z)>=8)continue;
    const cast=await p.run({kind:'castShield',id:'protect-'+i+'-'+a.id,x:target.x,z:target.z});
    if(cast.value){shield=p.state.spells.find(x=>x.kind==='shield').id;break;}
   }
  }
  const spell=p.state.spells.find(x=>x.id===shield);
  const last=spell&&spell.remaining<=1+1e-9;
  if(last){
   const animals=p.state.raid.animals;
   overlap=animals.some(a=>a.status==='gone')&&animals.some(a=>a.magicDown);
   await shot();
  }
  const result=await p.run({kind:'advance',seconds:.1,steps:10,nightFastForward:true});
  if(last){
   await shot();
   assert(!p.state.spells.some(x=>x.id===shield));
   expired=true;
  }
  ended=result.events.some(e=>e.type==='RaidEnded');
 }
 assert(shield&&overlap&&expired&&ended);
 assert(p.tracker.snapshot().attack.verified>1);
 await shot();
});

test('a Guardian hit during the approach after a strike releases the previous pose',{timeout:300000},async t=>{
 const p=await player(t,read('sabana712-cargo-evacuation'));
 // Attack opportunities, in 50 ms steps, from the device loss run. Targets
 // come from the live player. Neither paths nor impact times are the oracle.
 const gestures=[465,623,701,743,790,836,883,976,1017,1054,1114,1185,1222,1260,1300,
   1379,1453,1494,1538,1616,1769,1930,2084,2217,2321,2468];
 const budgets=new Map(),hitAfterStrike=new Set(),strikeIds=new Set();
 let i=0,ended=false,advances=0;
 while(i<6000&&!ended&&advances++<550){
  if(gestures[0]===i){
   gestures.shift();
   const attack=chooseGuardianAttack(p.state,'cast-'+i);
   if(attack){
    const animal=p.state.raid.animals.find(a=>a.id===attack.targetId);
    if(animal.hitsRemaining<budgets.get(animal.id))hitAfterStrike.add(animal.id);
    const r=await p.run(attack);
    assert.equal(r.value,true,r.rejection);
   }
  }
  const steps=Math.min(16,(gestures[0]??6000)-i);
  const r=await p.run({kind:'advance',steps,seconds:.05,nightFastForward:false});
  i+=r.stepsExecuted??steps;
  for(const key of r.residency.missing)await p.run({kind:'addChunk',key});
  for(const event of r.events){
   if(event.type==='RaidSpawned')for(const a of event.raidFacts.actors)budgets.set(a.id,a.hitsRemaining);
   if(event.type==='AnimalLogicalHit'){
    assert(!strikeIds.has(event.attackId));strikeIds.add(event.attackId);
   }
   if(event.type==='RaidEnded')ended=true;
  }
 }
 assert(strikeIds.size>0&&hitAfterStrike.size>0);
 assert(ended&&!p.state.raid);
 assert(p.tracker.snapshot().attack.verified>0);
});
