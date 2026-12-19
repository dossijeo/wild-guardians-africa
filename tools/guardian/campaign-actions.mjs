import {permission,spellUnlocked,dawnMinimum} from '../../src/simulation/rules.js';
import {AWAKENINGS} from '../../src/simulation/awakening-config.js';
import {eligibleBlessingTarget} from '../../src/simulation/blessings.js';
import {attackGestureActive,attackTargetAvailable} from '../../src/simulation/guardian-combat.js';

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
