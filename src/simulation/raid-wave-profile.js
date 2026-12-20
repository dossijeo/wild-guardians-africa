import {animalSpec,collapseThreshold} from './rules.js';
import {ANIMAL_ACTIONS} from './animal-actions-data.js';

// Game divides a plan into batches before asking for entry positions.
// This limit applies to a single batch, never to the history of the raid.
export const ACTIVE_WAVE_LIMIT=16;

export function raidFootprintRadius(species){
 if(typeof species!=='string')return null;
 const radius=ANIMAL_ACTIONS.animals[species]?.presentation?.footprint?.radius;
 return Number.isFinite(radius)&&radius>0?radius:null;
}

export function hasRaidFootprint(animal){
 return animal?.radius>0&&animal.radius===raidFootprintRadius(animal.species);
}
export function nativePressureWaveMembers(raid){
 const {animals,waves,waveIndex=0}=raid??{};
 // Daytime raids and saves predating pressure plans carry one batch.
 // Both draw the budget from the species instead of a planned row.
 if(typeof raid?.daytime==='boolean'&&waves===undefined&&raid.pressureFacts===undefined&&waveIndex===0&&!raid.pendingWavePlan&&
    Array.isArray(animals)&&animals.length>0&&animals.length<=ACTIVE_WAVE_LIMIT&&animals.every(hasRaidFootprint))return animals;
 if(!Array.isArray(waves)||!waves.length||!Array.isArray(animals)||!animals.length||
    !Number.isSafeInteger(waveIndex)||waveIndex<0||waveIndex>=waves.length||
    waves.some(wave=>!Array.isArray(wave)||!wave.length||wave.length>ACTIVE_WAVE_LIMIT||wave.some(a=>!raidFootprintRadius(a?.species))))return null;
 if(waves.length===1&&raid.pendingWavePlan)return null;
 // Only the present wave occupies slots. Prior members are retained as
 // history and must already have left under their original identity.
 let first=0;
 for(let i=0;i<waveIndex;i++)for(const planned of waves[i]){
  const prior=animals[first++];
  if(prior?.status!=='gone'||prior.species!==planned.species)return null;
 }
 const wave=waves[waveIndex];
 if(animals.length!==first+wave.length)return null;
 for(let i=first;i<animals.length;i++){
  const actor=animals[i];
  if(actor?.species!==wave[i-first].species||!hasRaidFootprint(actor))return null;
 }
 return first===0?animals:animals.slice(first);
}

export const waveEventSequence=id=>typeof id==='string'&&/^event-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(6)))?Number(id.slice(6)):null;

function currentBirth(raid,event){
 const index=raid.waveIndex??0;
 return event?.type===(index?'RaidWaveSpawned':'RaidSpawned')&&event.raidFacts?.id===raid.id&&
   (event.raidFacts.waveIndex??0)===index;
}

// Older saves put the birth clock inside raidFacts, before emit stamped
// every event. Never infer it from the current tick or overwrite the log.
function timedBirth(event){
 const at=event.raidFacts.elapsed;
 if(!Object.hasOwn(event,'simulationTime'))return {...event,simulationTime:at};
 if(at!==undefined&&at!==event.simulationTime)return {...event,simulationTime:null};
 return event;
}

export function waveCropContact(event){
 if(event?.type!=='AnimalLogicalHit')return null;
 const hits=event.agriculturalImpact?.hits;
 if(!Array.isArray(hits))return null;
 const root=hits.find(row=>row?.central===true);
 return root&&root.attackId===event.attackId&&root.targetId===event.targetId&&Number.isFinite(root.damage)&&root.damage>0?root:null;
}

// A crop may disappear between the start of a swing and its deadline.
// The actor still spent one charge, independently of agricultural damage.
export function lostCropSwing(state,animal,event,born){
 const loss=event.cropLoss;
 if(event.type!=='AnimalLogicalMiss'||!loss||event.animalId!==animal.id||event.species!==animal.species||event.reason!==undefined||
    !born||![loss.start,loss.at,event.simulationTime].every(Number.isFinite)||
    !(loss.start>=born.simulationTime&&loss.start<=loss.at&&loss.at<=event.simulationTime)||
    state.plants.find(p=>p.id===event.targetId)?.alive!==false)return false;
 const seq=waveEventSequence(loss.id),attack=Number(/^attack-([1-9]\d*)$/.exec(event.attackId)?.[1]);
 if(!Number.isSafeInteger(attack)||!(waveEventSequence(born.id)<attack&&attack<seq&&seq<waveEventSequence(event.id)))return false;
 if(seq<waveEventSequence(state.events[0].id))return loss.at<=state.events[0].simulationTime;
 const cause=state.events.find(e=>e.id===loss.id);
 return (cause?.type==='CropDestroyed'||cause?.type==='CropPicked')&&cause.targetId===event.targetId&&cause.simulationTime===loss.at;
}

// The damage fact identifies the attacker, the immediately following hit
// identifies its animation. They spend one charge even across ring eviction.
export function waveStructureContact(damage,hit){
 const d=damage.structureHit,t=hit?.presentation?.target,sequence=waveEventSequence(damage.id);
 if(!sequence||damage.type!=='StructureHit'||!['center','wall'].includes(d?.kind)||!(d.hp<d.previousHp)||
    hit?.type!=='AnimalLogicalHit'||hit.targetId!==damage.targetId||t?.kind!==d.kind||
    t.x!==d.x||t.z!==d.z||hit.presentation.shield!==null||hit.simulationTime!==damage.simulationTime||
    waveEventSequence(hit.id)!==sequence+1)return null;
 return {actor:damage.animalId,species:hit.species,attackId:hit.attackId,sequence:sequence+1,
   targetId:hit.targetId,at:hit.simulationTime,kind:d.kind,x:d.x,z:d.z,previousHp:d.previousHp,hp:d.hp};
}

// An existing lease keeps the first running circle it lost. Subsequent
// attacks consume a charge, even on a miss, so the same animal returning
// to the same plant later cannot inherit this cut.
export function waveCropPaceCuts(state){
 const cuts=new Map(),birth=state.raid.waveOrigin,head=state.events[0];
 const record=(lease,site)=>{
   const actor=state.raid.animals.find(a=>a.id===lease.actor);
   if(actor&&actor.targetId===lease.target&&actor.hitsRemaining===lease.quota&&!cuts.has(actor.id))
     cuts.set(actor.id,site);
 };
 const valid=l=>typeof l?.actor==='string'&&/^plant-[1-9]\d*$/.test(l.target)&&Number.isSafeInteger(l.quota)&&l.quota>0;
 for(const actor of birth?.raidFacts?.actors??[]){
   const loss=actor.paceLoss;
   if(loss===undefined)continue;
   if(!valid(loss)||loss.actor!==actor.id||loss.quota>actor.hitsRemaining||
      !Number.isSafeInteger(loss.sequence)||loss.sequence<=waveEventSequence(birth.id)||
      !(loss.sequence<=waveEventSequence(head?.id))||!Number.isFinite(loss.at)||
      !(loss.at>=birth.simulationTime&&loss.at<=head?.simulationTime)||
      !state.structures.some(t=>t.id===loss.site&&t.kind==='center'&&t.status!=='intact'))return null;
   record(loss,loss.site);
 }
 for(let i=0;i<state.events.length;i++){
   const event=state.events[i],leases=event.structureHit?.leases;
   if(leases===undefined)continue;
   if(!Array.isArray(leases)||!leases.length||leases.length>ACTIVE_WAVE_LIMIT||!leases.every(valid)||
      new Set(leases.map(l=>l.actor)).size!==leases.length)return null;
   if(!leases.some(l=>state.raid.animals.some(a=>a.id===l.actor)))continue;
   const hit=waveStructureContact(event,state.events[i+1]);
   if(hit?.kind!=='center')return null;
   const site=state.structures.find(s=>s.id===hit.targetId);
   if(site?.kind!=='center'||site.status==='intact'||hit.x!==site.x||hit.z!==site.z||
      hit.hp>collapseThreshold(site)+1e-9||!(hit.previousHp>collapseThreshold(site)+1e-9))return null;
   for(const lease of leases)record(lease,site.id);
 }
 return cuts;
}

// The public ring can turn over while the same wave still owns bodies.
// Keep only its birth and bounded summaries of previously spent charges.
export function retainWaveEvidence(raid,event,next){
 if(raid?.waveOrigin&&(event.type==='WorkerHit'||event.type==='WorkerIncapacitated')){
  const source=raid.waveOrigin.raidFacts.actors.find(a=>a.id===event.animalId),animal=raid.animals.find(a=>a.id===event.animalId);
  if(source&&animal?.hitsRemaining===0)source.encounterHitPrefix=structuredClone(event);
  return;
 }
 if(raid?.waveOrigin&&event.type==='AnimalRetreating'&&event.reason==='budget-exhausted'&&event.encounterStop){
  const source=raid.waveOrigin.raidFacts.actors.find(a=>a.id===event.targetId);
  if(source&&source.species===event.species)source.encounterRetreatPrefix=structuredClone(event);
  return;
 }

 if(raid?.waveOrigin&&event.type==='StructureHit'){
  const last=waveStructureContact(event,next);
  if(last?.kind==='center'&&event.structureHit.leases){
   for(const lease of event.structureHit.leases){
    const owner=raid.waveOrigin.raidFacts.actors.find(a=>a.id===lease.actor);
    if(!owner||owner.paceLoss?.target===lease.target&&owner.paceLoss.quota===lease.quota)continue;
    owner.paceLoss={...lease,site:last.targetId,sequence:last.sequence,at:last.at};
   }
  }
  const source=last&&raid.waveOrigin.raidFacts.actors.find(a=>a.id===last.actor);
  if(source&&source.species===last.species)
   source.structurePrefix={count:(source.structurePrefix?.count??0)+1,last};
  return;
 }
 if(raid?.waveOrigin&&event.type==='AnimalLogicalMiss'&&event.cropLoss){
  const source=raid.waveOrigin.raidFacts.actors.find(a=>a.id===event.animalId);
  if(source&&source.species===event.species)
   source.cropMissPrefix={count:(source.cropMissPrefix?.count??0)+1,last:structuredClone(event)};
  return;
 }
 if(raid?.waveOrigin&&event.type==='AnimalLogicalHit'){
  // Area damage can touch several plants. Fold the central hit once,
  // in the same order as the actor's existing agricultural attack ids.
  const contact=waveCropContact(event);
  if(!contact)return;
  const source=raid.waveOrigin.raidFacts.actors.find(a=>a.id===contact.animalId);
  if(!source||source.species!==event.species)return;
  const actor=raid.animals.find(a=>a.id===source.id),count=(source.cropPrefix?.count??0)+1;
  if(actor?.agriculturalAttackIds?.[count-1]===event.attackId)
    source.cropPrefix={count,attackId:event.attackId,targetId:event.targetId,sequence:waveEventSequence(event.id),at:event.simulationTime};
  return;
 }
 if(!raid||!currentBirth(raid,event)||!nativePressureWaveMembers(raid))return;
 const {id,type,simulationTime,raidFacts:{actors}}=timedBirth(event);
 raid.waveOrigin={id,type,simulationTime,raidFacts:{id:raid.id,...(raid.daytime?{daytime:true}:{}),waveIndex:raid.waveIndex??0,actors:structuredClone(actors)}};
}

export function cropLossOrigin(state,animal,birth,until,loss){
 const cut=waveEventSequence(loss?.eventId);
 if(!birth||!cut||loss.version!==1||loss.raidSpawnSequence!==birth.sequence||
    cut<=birth.sequence||cut>=state.sequence||loss.quota!==animal.hitsRemaining||
    ![loss.at,loss.x,loss.z,loss.yaw,loss.phase].every(Number.isFinite)||loss.phase<0||
    loss.at<birth.at||loss.at>until)return null;
 const event=state.events.find(row=>row.id===loss.eventId);
 if(!['CropDestroyed','CropPicked'].includes(event?.type)||event.targetId!==loss.cropId||event.simulationTime!==loss.at||
    state.plants.find(plant=>plant.id===loss.cropId)?.alive!==false)return null;
 return {eventSequence:cut,at:loss.at};
}

function sameDamage(a,b){
 return a===b||!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
}

function speciesQuota(source,animal){
 const spec=animalSpec(animal.species);
 return source.hitsRemaining>=spec.hit_budget_min&&source.hitsRemaining<=spec.hit_budget_max&&
   source.damageProfile===undefined&&animal.damageProfile===undefined;
}
export function pressureWaveBirth(state){
 const raid=state.raid,animals=nativePressureWaveMembers(raid);
 if(!animals||!Array.isArray(state.events))return null;
 const recent=state.events.findLast(e=>currentBirth(raid,e));
 const spawn=recent?timedBirth(recent):raid.waveOrigin;
 if(!currentBirth(raid,spawn)||raid.daytime&&spawn.raidFacts.daytime!==true)return null;
 const sequence=waveEventSequence(spawn.id),members=spawn.raidFacts.actors,at=spawn.simulationTime;
 if(raid.waveOrigin!==undefined&&(recent||!(sequence<waveEventSequence(state.events[0]?.id))||
    at>state.events[0].simulationTime))return null;
 if(!sequence||sequence>=state.sequence||!Number.isFinite(at)||at<0||at>state.elapsed||
    !Array.isArray(members)||members.length!==animals.length)return null;
 const byId=new Map(),plan=raid.waves?.[raid.waveIndex??0];
 for(const [i,animal] of animals.entries()){
  const source=members[i];
  if(!source||source.id!==animal.id||byId.has(source.id)||source.species!==animal.species||
     (plan?source.hitsRemaining!==plan[i].hits||!sameDamage(source.damageProfile,plan[i].damageProfile):
      !speciesQuota(source,animal))||
     !Number.isSafeInteger(source.hitsRemaining)||!Number.isSafeInteger(animal.hitsRemaining)||
     animal.hitsRemaining<0||source.hitsRemaining<animal.hitsRemaining||
     ['x','z'].some(key=>!Number.isFinite(source.spawn?.[key])||!Number.isFinite(source.exit?.[key])||
       source.spawn[key]!==animal.spawn?.[key]||source.exit[key]!==animal.exit?.[key]))return null;
  const encounterHit=source.encounterHitPrefix,encounterRetreat=source.encounterRetreatPrefix,head=state.events[0];
  if(encounterHit!==undefined){
   const n=waveEventSequence(encounterHit.id);
   if(recent||!['WorkerHit','WorkerIncapacitated'].includes(encounterHit.type)||encounterHit.animalId!==animal.id||
      !state.workers.some(w=>w.id===encounterHit.targetId)||!n||n<=sequence||n>=waveEventSequence(head?.id)||
      !Number.isFinite(encounterHit.simulationTime)||encounterHit.simulationTime<at||encounterHit.simulationTime>head.simulationTime)return null;
  }
  if(encounterRetreat!==undefined){
   const n=waveEventSequence(encounterRetreat.id),stop=encounterRetreat.encounterStop;
   if(recent||!encounterHit||encounterRetreat.type!=='AnimalRetreating'||encounterRetreat.targetId!==animal.id||
      encounterRetreat.species!==animal.species||encounterRetreat.reason!=='budget-exhausted'||encounterRetreat.hitsRemaining!==0||
      stop?.hit!==encounterHit.id||Object.keys(stop).length!==1||!n||n<=waveEventSequence(encounterHit.id)||
      n>=waveEventSequence(head?.id)||encounterRetreat.simulationTime!==encounterHit.simulationTime||
      encounterRetreat.simulationTime>head.simulationTime)return null;
  }
  const prefix=source.cropPrefix;
  if(prefix!==undefined){
   const ids=animal.agriculturalAttackIds;
   if(!prefix||recent||!Number.isSafeInteger(prefix.count)||prefix.count<1||
      prefix.targetId!==undefined&&!state.plants.some(p=>p.id===prefix.targetId)||
      prefix.count>source.hitsRemaining-animal.hitsRemaining||!Array.isArray(ids)||ids[prefix.count-1]!==prefix.attackId||
      !Number.isSafeInteger(prefix.sequence)||prefix.sequence<=sequence||prefix.sequence>=waveEventSequence(state.events[0].id)||
      !Number.isFinite(prefix.at)||prefix.at<at||prefix.at>state.events[0].simulationTime)return null;
  }
  const miss=source.cropMissPrefix;
  if(miss!==undefined){
   if(!miss?.last||recent||!Number.isSafeInteger(miss.count)||miss.count<1||
      miss.count+(prefix?.count??0)>source.hitsRemaining-animal.hitsRemaining||
      !lostCropSwing(state,animal,miss.last,spawn)||animal.agriculturalAttackIds?.includes(miss.last.attackId)||
      waveEventSequence(miss.last.id)>=waveEventSequence(state.events[0].id)||
      miss.last.simulationTime>state.events[0].simulationTime)return null;
  }
  const structural=source.structurePrefix;
  if(structural!==undefined){
   const last=structural?.last,head=state.events[0],cut=waveEventSequence(head.id);
   const target=last&&state.structures.find(s=>s.id===last.targetId);
   const attack=Number(/^attack-([1-9]\d*)$/.exec(last?.attackId)?.[1]);
   if(!target||recent||!Number.isSafeInteger(structural.count)||structural.count<1||
      structural.count+(prefix?.count??0)+(miss?.count??0)>source.hitsRemaining-animal.hitsRemaining||
      last.actor!==source.id||last.species!==source.species||last.kind!==target.kind||!['center','wall'].includes(last.kind)||
      last.x!==target.x||last.z!==target.z||!raid.attackedStructureIds?.includes(target.id)||
      !Number.isSafeInteger(last.sequence)||!Number.isSafeInteger(attack)||!(sequence<attack&&attack<last.sequence-1&&last.sequence<=cut)||
      ![last.at,last.hp,last.previousHp].every(Number.isFinite)||last.at<at||last.at>head.simulationTime||
      !(last.hp>=0&&last.hp<last.previousHp&&last.previousHp<=target.maxHp)||
      animal.agriculturalAttackIds?.includes(last.attackId)||last.attackId===miss?.last.attackId||
      last.sequence===cut&&(head.type!=='AnimalLogicalHit'||head.attackId!==last.attackId||head.targetId!==last.targetId||
        head.simulationTime!==last.at||head.species!==last.species||head.presentation?.target?.kind!==last.kind||
        head.presentation.target.x!==last.x||head.presentation.target.z!==last.z||head.presentation.shield!==null))return null;
  }
  byId.set(source.id,source);
 }
 return {sequence,at,members:byId,spawn};
}
