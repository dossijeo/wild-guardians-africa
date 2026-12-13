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
 if(!Array.isArray(waves)||!waves.length||!Array.isArray(animals)||!animals.length||
    !Number.isSafeInteger(waveIndex)||waveIndex<0||waveIndex>=waves.length||
    waves.some(wave=>!Array.isArray(wave)||!wave.length||wave.length>ACTIVE_WAVE_LIMIT||wave.some(a=>!raidFootprintRadius(a?.species))))return null;
 if(waves.length===1&&(animals.length===1||raid.pendingWavePlan))return null;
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

// The public event ring can turn over while the same group still owns
// bodies. Retain only its birth, never another wave or the pressure history.
export function retainWaveBirth(raid,event){
 if(!raid?.waves||!currentBirth(raid,event)||!nativePressureWaveMembers(raid))return;
 const {id,type,simulationTime,raidFacts:{actors}}=event;
 raid.waveOrigin={id,type,simulationTime,raidFacts:{id:raid.id,waveIndex:raid.waveIndex??0,actors:structuredClone(actors)}};
}

function sameDamage(a,b){
 return a===b||!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
}

export function pressureWaveBirth(state){
 const raid=state.raid,animals=nativePressureWaveMembers(raid);
 if(!animals||!Array.isArray(state.events))return null;
 const recent=state.events.findLast(e=>currentBirth(raid,e));
 const spawn=recent??raid.waveOrigin;
 if(!currentBirth(raid,spawn))return null;
 const sequence=waveEventSequence(spawn.id),members=spawn.raidFacts.actors,at=spawn.simulationTime;
 if(raid.waveOrigin!==undefined&&(recent||!(sequence<waveEventSequence(state.events[0]?.id))||
    at>state.events[0].simulationTime))return null;
 if(!sequence||sequence>=state.sequence||!Number.isFinite(at)||at<0||at>state.elapsed||
    !Array.isArray(members)||members.length!==animals.length)return null;
 const byId=new Map(),plan=raid.waves[raid.waveIndex??0];
 for(const [i,animal] of animals.entries()){
  const source=members[i];
  if(!source||source.id!==animal.id||byId.has(source.id)||source.species!==animal.species||
     source.hitsRemaining!==plan[i].hits||!sameDamage(source.damageProfile,plan[i].damageProfile)||
     !Number.isSafeInteger(source.hitsRemaining)||!Number.isSafeInteger(animal.hitsRemaining)||
     animal.hitsRemaining<0||source.hitsRemaining<animal.hitsRemaining||
     ['x','z'].some(key=>!Number.isFinite(source.spawn?.[key])||!Number.isFinite(source.exit?.[key])||
       source.spawn[key]!==animal.spawn?.[key]||source.exit[key]!==animal.exit?.[key]))return null;
  byId.set(source.id,source);
 }
 return {sequence,at,members:byId,spawn};
}
