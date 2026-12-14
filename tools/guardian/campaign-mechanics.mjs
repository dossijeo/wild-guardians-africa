import {isDeepStrictEqual} from 'node:util';
import {dawnMinimum,permission,spellUnlocked} from '../../src/simulation/rules.js';
import {AWAKENINGS} from '../../src/simulation/awakening-config.js';
import {eligibleBlessingTarget,blessingTarget} from '../../src/simulation/blessings.js';
import {ATTACK,attackGestureActive,attackTargetAvailable} from '../../src/simulation/guardian-combat.js';

import {hiringCost} from '../../src/simulation/workforce.js';

const wage=Number(hiringCost({olderFemale:1}));
const living=state=>state.plants.reduce((n,plant)=>n+Number(plant.alive===true),0);
export const desiredCrew=(state,additional=0)=>Math.max(1,Math.ceil((living(state)+additional)/6));

// Keep the October player's forecast for the next morning even when
// the current crew is smaller than the farm needs.
export function campaignReserve(state,staff,additional=0){
 return wage*Math.max(staff,desiredCrew(state,additional));
}
export function dawnCrew(state,cash){
 const affordable=Math.floor(cash/wage);
 if(!affordable)return 0;
 // Staff at least one farmhand when possible, but do not spend the
 // next dawn's survival minimum on additional hires.
 return Math.min(desiredCrew(state),Math.max(1,Math.floor((cash-dawnMinimum(state))/wage)));
}

export function chooseGuardianAttack(state,id){
 if(!permission(state,'attack')||!spellUnlocked(state,'attack')||attackGestureActive(state))return null;
 const target=state.raid.animals.find(animal=>attackTargetAvailable(state,animal));
 return target?{kind:'castAttack',id,targetId:target.id,x:target.x,z:target.z}:null;
}

// Preserve the October policy's preference for a wall after recurrent crop
// losses. Otherwise invest in a permanent source surrounded by live crops.
export function chooseAwakening(state,id){
 const charge=state.awakenings;
 if(!charge||charge.enabled===false||charge.progress!==AWAKENINGS.maximum||!permission(state,'awakening'))return null;
 const plants=state.plants.filter(eligibleBlessingTarget);
 const walls=state.structures.filter(eligibleBlessingTarget);
 const recent=charge.history.slice(-3);
 const losses=recent.every(h=>Number.isFinite(h.facts?.losses))?recent.reduce((n,h)=>n+h.facts.losses,0):null;
 const damage=wall=>wall.maxHp-wall.hp;
 walls.sort((a,b)=>damage(b)-damage(a)||a.id.localeCompare(b.id));
 const scores=plants.map(p=>({p,count:plants.filter(q=>Math.hypot(p.x-q.x,p.z-q.z)<=AWAKENINGS.radius).length}));
 scores.sort((a,b)=>b.count-a.count||a.p.id.localeCompare(b.p.id));
 const target=losses!==null&&losses>3&&walls.length?walls[0]:scores[0]?.p??walls[0];
 return target?{kind:'bless',id,targetId:target.id}:null;
}

const metric=()=>({attempts:0,rejected:0,verified:0,errors:0});
const kind=c=>c.kind==='castAttack'?'attack':c.kind==='bless'?'awakening':null;
export function createMechanicsTracker(saved){
 const metrics=structuredClone(saved??{attack:metric(),awakening:metric(),earned:0,eventIds:[]});
 const ids=new Set(metrics.eventIds);
 function remember(event){
  if(!event.id||ids.has(event.id))throw Error('Missing or repeated campaign event '+event.type);
  ids.add(event.id);
 }
 function result(command,response,before,state){
  const events=response.events??[];
  const evaluations=events.filter(event=>event.type==='AwakeningDayEvaluated');
  const ready=events.filter(event=>event.type==='AwakeningReady');
  if(evaluations.length||ready.length){
   const old=before.awakenings,now=state.awakenings,oldHistory=old?.history??[],history=now?.history;
   if(!Array.isArray(oldHistory)||!Array.isArray(history)||history.length!==oldHistory.length+evaluations.length||
      !isDeepStrictEqual(history.slice(0,oldHistory.length),oldHistory))throw Error('Unconfirmed awakening history');
   let progress=old?.progress??0,previousDay=oldHistory.at(-1)?.day??0,lastTime=-Infinity;
   const newIds=new Set();let pendingReady=false,index=0;
   for(const event of events){
    if(pendingReady&&event.type==='AwakeningDayEvaluated')throw Error('Missing awakening ready after evaluation');
    if(event.type==='AwakeningDayEvaluated'){
     const gain=event.summary,stored=history[oldHistory.length+index++];
     if(!gain||!Number.isSafeInteger(gain.day)||gain.day<=previousDay||!Number.isFinite(event.simulationTime)||
        event.simulationTime<lastTime||Number.isFinite(before.elapsed)&&event.simulationTime<before.elapsed||
        Number.isFinite(state.elapsed)&&event.simulationTime>state.elapsed||
        !event.id||ids.has(event.id)||newIds.has(event.id)||gain.before!==progress||!Number.isFinite(gain.after)||gain.after<0||gain.after>AWAKENINGS.maximum||
        !isDeepStrictEqual(gain,stored))throw Error('Unconfirmed awakening evaluation');
     newIds.add(event.id);previousDay=gain.day;lastTime=event.simulationTime;progress=gain.after;
     pendingReady=gain.before<AWAKENINGS.maximum&&gain.after===AWAKENINGS.maximum;
    }else if(event.type==='AwakeningReady'){
     if(!pendingReady||event.simulationTime!==lastTime||!event.id||ids.has(event.id)||newIds.has(event.id))throw Error('Unconfirmed awakening charge');
     newIds.add(event.id);pendingReady=false;
    }
   }
   if(pendingReady||index!==evaluations.length||progress!==now.progress)throw Error('Unconfirmed awakening result');
   for(const id of newIds)ids.add(id);
   metrics.earned+=ready.length;
  }
  const key=kind(command);
  if(!key)return;
  const applied=events.filter(e=>e.type===(key==='attack'?'GuardianMagicHit':'BlessingApplied'));
  const activated=events.filter(e=>e.type==='SpellActivated'&&e.kind==='attack');
  if(response.value!==true){
   if(applied.length||activated.length)throw Error('Rejected campaign command had an effect');
   metrics[key].rejected++;
   return;
  }
  const hit=applied[0];
  if(applied.length!==1||hit.targetId!==command.targetId)throw Error('Unconfirmed campaign target '+command.id);
  if(key==='attack'){
   const target=s=>s.raid?.animals.find(a=>a.id===command.targetId);
   const from=target(before),to=target(state),health=from?.magicHealth??ATTACK.profiles[from?.species]?.resilience;
   if(!to||hit.damage!==ATTACK.damage||hit.health!==Math.max(0,health-ATTACK.damage)||to.magicHealth!==hit.health||
      activated.length!==1||activated[0].commandId!==command.id||activated[0].targetId!==command.targetId)
    throw Error('Unconfirmed guardian attack '+command.id);
   remember(activated[0]);
  }else{
   const source=blessingTarget(state,command.targetId);
   if(before.awakenings.progress!==AWAKENINGS.maximum||!eligibleBlessingTarget(blessingTarget(before,command.targetId))||
      hit.commandId!==command.id||state.awakenings.progress!==0||state.awakenings.total!==before.awakenings.total+1||
      source?.blessing?.ordinal!==state.awakenings.total||hit.blessing?.ordinal!==state.awakenings.total)
    throw Error('Unconfirmed awakening '+command.id);
  }
  remember(hit);
  metrics[key].verified++;
 }
 return {
  begin(command){const key=kind(command);if(key)metrics[key].attempts++;},
  error(command){const key=kind(command);if(key)metrics[key].errors++;},
  result,snapshot:()=>({...structuredClone(metrics),eventIds:[...ids]}),
  complete(state){
   return state.completedNights===100&&state.result==='victory'&&metrics.earned>0&&
    metrics.attack.verified>0&&metrics.awakening.verified===metrics.earned-(state.awakenings.progress===AWAKENINGS.maximum?1:0)&&
    metrics.awakening.verified===state.awakenings.total&&metrics.awakening.verified>0&&
    [metrics.attack,metrics.awakening].every(m=>!m.errors&&m.attempts===m.verified+m.rejected);
  }
 };
}

// An external checkpoint can support diagnostics, never certify an unbroken run.
export function campaignResultKind(tracker,state,resumed){
 if(!tracker.complete(state))return 'incomplete';
 return resumed?'diagnostic-resume':'certified';
}
