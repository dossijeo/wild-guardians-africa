import {HIRING_RESERVE} from './budget.js';
import {expansionVillagePriceForRuntime} from './village-expansion-price.js';
import {BALANCE as B} from './balance.js';
import {wallVisualAt,recordWallPresentation} from './structure-presentation.js';
import {activeCrops} from './active-crops.js';
import {activeCrates} from './active-crates.js';
import {wallDamageReduction} from './blessed-walls.js';
export const cropSpec = id => { const c=B.crops.find(c=>c.id===id); if(!c)throw new Error('Cultivo desconocido'); return c; };
export const animalSpec = id => { const c=B.animals.find(c=>c.id===id); if(!c)throw new Error('Animal desconocido'); return c; };
export const wallSpec = id => { const c=B.walls.find(c=>c.id===id); if(!c)throw new Error('Material desconocido'); return c; };
export function villageCost(ordinal) {
  return expansionVillagePriceForRuntime(ordinal,B.postgame.additional_village_cost.variant);
}
export const operational = c => c.kind==='center' && c.status==='intact';
export const isIntactRepairTarget = target => target?.status === 'intact' && (target.kind === 'center' || target.kind === 'wall' && target.hp > 0);
export const isRuinedSolidRepairTarget = target => target?.kind === 'wall' && !target.gate && target.status === 'ruined' && target.hp === 0;
export const spellUnlocked=(state,kind)=>['shield','attack'].includes(kind)?state.day>=1&&state.time>=300||state.day>1:['growth','multiply'].includes(kind)&&state.day>=1;
export function permission(state,action) {
  if(state.result || state.pauses.some(reason=>reason!=='tutorial-action')) return false;
  const hasCenter=state.structures.some(operational);
  const peaceful=state.time<300 && !state.raid;
  if(action==='camera')return true;
  if(!hasCenter) return action==='center' && peaceful;
  if(action==='shield'||action==='awakening')return true;
  if(action==='attack')return !!state.raid;
  if(!peaceful)return false;
  if(action==='village')return state.postgame;
  return true;
}
export function attraction(plants) { return activeCrops(plants).reduce((sum,p)=>sum+(p.alive?cropSpec(p.species).base_harvest_value:0),0); }
export function threatTier(value) { return B.threat_tiers.find(t=>value>=t.attraction_min&&(t.attraction_max_exclusive===null||value<t.attraction_max_exclusive))??null; }
export function compositions(budget,unlocked) {
  if(!Number.isSafeInteger(budget)||budget<1)return [];
  const species=B.animals.filter(a=>unlocked.includes(a.id));
  const result=[];
  function visit(i,cost,count,group) {
    if(i===species.length) {
      if(count && count<=(B.raids.max_animals??budget) && cost>=Math.ceil(.75*budget)&&cost<=budget)result.push([...group]);
      return;
    }
    const a=species[i];
    for(let n=0;n<=(a.max_per_raid??Math.floor(budget/a.threat_cost)) && count+n<=(B.raids.max_animals??budget) && cost+n*a.threat_cost<=budget;n++) {
      visit(i+1,cost+n*a.threat_cost,count+n,[...group,...Array(n).fill(a.id)]);
    }
  }
  visit(0,0,0,[]);return result;
}
export function dawnMinimum(state) {
  const center=state.structures.some(operational);
  const resources=activeCrops(state.plants).some(p=>p.alive&&!p.blessing)||activeCrates(state.crates).length>0;
  return (center?0:B.work_center.cost)+HIRING_RESERVE+(resources?0:Math.min(...B.crops.map(c=>c.plant_cost)));
}
export function structureHealth(kind,material,gate=false) { return kind==='center'?600:gate?wallSpec(material).gate_hp:wallSpec(material).hp; }
export function collapseThreshold(s) { return s.kind==='center'?s.maxHp*.21:s.maxHp*.2; }
export const CENTER_COLLAPSE_SECONDS=3.2;
export const WALL_COLLAPSE_SECONDS=1.4;
export function hitStructure(s,damage,elapsed,state=null) {
  if(s.status!=='intact')return false;
  const visual=s.kind==='wall'&&Number.isFinite(elapsed)?wallVisualAt(s,elapsed):null;
  s.hp=Math.max(0,s.hp-damage*(1-wallDamageReduction(s,state)));
  if(s.hp<=collapseThreshold(s)+1e-9) {
    s.status='collapsing'; s.collapseRemaining=s.kind==='center'?CENTER_COLLAPSE_SECONDS:WALL_COLLAPSE_SECONDS;
  }
  if(visual!==null)recordWallPresentation(s,visual,elapsed);
  return true;
}
export function nextRandom(state) {
  // State is persisted; no reroll on loading a snapshot.
  let x=state.rng>>>0;x^=x<<13;x^=x>>>17;x^=x<<5;state.rng=x>>>0;
  return state.rng/4294967296;
}
export const randomInt=(state,a,b)=>a+Math.floor(nextRandom(state)*(b-a+1));
