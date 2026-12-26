export {defenseCues} from './defense-cues.mjs';
// Project only confirmed simulation data. Target IDs survive camera movement and
// delayed input. Resolve coordinates again on the FIFO head before spending.
import {BALANCE} from 'game/src/simulation/balance.js';
import {permission,spellUnlocked} from 'game/src/simulation/rules.js';
import {wallCapacity} from 'game/src/simulation/game.js';
import {eligibleBlessingTarget} from 'game/src/simulation/blessings.js';
import {attackTargetAvailable,attackGestureActive} from 'game/src/simulation/guardian-combat.js';

const spells=['shield','growth','multiply','attack'];
const duration=new Map(BALANCE.spells.map(v=>[v.id,v.duration_seconds]));
const target=(v,eligible,radius)=>[v.id,v.x,v.z,radius,eligible];
// A shield may replace a raid route. Its first movement publication must
// precede interruption by the guardian, including when input arrives paused.
const freshShield=s=>s.spells.some(a=>a.kind==='shield'&&a.remaining===duration.get('shield'));

export function defenseView(s){
 const beasts=s.raid?.animals.filter(a=>a.status!=='gone')??[];
 const canBless=s.awakenings?.enabled!==false&&s.awakenings?.progress>=100&&permission(s,'awakening');
 const unlocked=spells.map(k=>spellUnlocked(s,k));
 const cooldown=s.cooldowns.shield||0;
 const enabled=spells.map((k,i)=>unlocked[i]&&permission(s,k)&&
   (k!=='shield'||cooldown<=0)&&(k!=='attack'||!freshShield(s)&&!attackGestureActive(s)&&
    beasts.some(a=>attackTargetAvailable(s,a))));
 const effects=s.spells.filter(a=>a.remaining>0).map(a=>
   [a.kind,a.x,a.z,a.radius,duration.get(a.kind)-a.remaining,duration.get(a.kind)]);
 for(const a of beasts){
  const at=a.magicImpact?.impactAt;
  if(Number.isFinite(at)&&s.elapsed>=at&&s.elapsed<at+.75){
   const {x,z}=a.magicImpact.point;
   effects.push(['attack',x,z,1.35,s.elapsed-at,.75]);
  }
 }
 const blessings=[];
 for(const items of [s.plants,s.structures])for(const v of items){
   if(v.blessing&&(v.alive||v.status==='intact'))effects.push(['blessing',v.x,v.z,.75,s.elapsed%3,3]);
  if(canBless&&eligibleBlessingTarget(v))blessings.push(target(v,true,v.species ? .55 : 1));
 }
 const canRepair=permission(s,'repair');
 const repairs=[];
 if(canRepair){
  let pending;
  for(const v of s.structures){
   if(!(v.hp<v.maxHp))continue;
   pending??=new Set(s.tasks.filter(t=>t.kind==='repair').map(t=>t.targetId));
   if(!pending.has(v.id))repairs.push(target(v,true,v.kind==='wall'?1.2:1));
  }
 }
 return {unlocked,enabled,cooldown,effects,canBless,blessings,canRepair,repairs,
  canCenter:permission(s,'center'),canWall:permission(s,'wall'),
  capacity:BALANCE.walls.map(v=>wallCapacity(s,v.id)),cost:BALANCE.walls.map(v=>v.cost),
  beasts:beasts.map(a=>target(a,attackTargetAvailable(s,a),a.radius)),
  crops:s.plants.filter(p=>p.alive).map(p=>target(p,!p.blessing,.55))};
}

export function defenseCommand(s,input,id){
 const {action,x,z,targetId}=input;
 const finite=(...values)=>values.every(Number.isFinite);
 if(action==='wall'){
  const material=BALANCE.walls[input.material]?.id;
  if(!Number.isInteger(input.material)||!material||!permission(s,'wall')||
     !finite(input.startX,input.startZ,x,z)||Math.hypot(input.startX-x,input.startZ-z)>256)return null;
  return {kind:'buildWallChain',id,material,capacityLimit:true,points:[[input.startX,input.startZ],[x,z]]};
 }
 if(action==='bless')return typeof targetId==='string'&&targetId?{kind:'bless',id,targetId}:null;
 if(action==='repair')return typeof targetId==='string'&&targetId?{kind:'requestRepair',id,targetId}:null;
 if(action==='shield')return finite(x,z)?{kind:'castShield',x,z,id}:null;
 if(action==='attack'){
  const a=s.raid?.animals.find(v=>v.id===targetId);
  if(freshShield(s)||!attackTargetAvailable(s,a))return null;
  return {kind:'castAttack',id,targetId,x:a.x,z:a.z};
 }
 if(action==='growth'||action==='multiply'){
  const plant=s.plants.find(p=>p.id===targetId&&p.alive);
  if(!plant)return null;
  return {kind:'castAgricultural',spell:action,id,x:plant.x,z:plant.z,selection:{targetId}};
 }
 throw Error('Invalid defense command');
}
