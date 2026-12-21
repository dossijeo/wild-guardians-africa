import {farmCue} from './farm-cues.mjs';
// Project only confirmed simulation data. Target IDs survive camera movement and
// delayed input. Resolve coordinates again on the FIFO head before spending.
import {BALANCE} from 'game/src/simulation/balance.js';
import {permission,spellUnlocked} from 'game/src/simulation/rules.js';
import {wallCapacity} from 'game/src/simulation/game.js';
import {eligibleBlessingTarget} from 'game/src/simulation/blessings.js';
import {attackTargetAvailable,attackGestureActive} from 'game/src/simulation/guardian-combat.js';
import {loadWorkerPhysicsRig} from 'game/src/simulation/worker-physics-rig.js';
import {applyConfirmedAnimalPose} from 'game/src/rendering/confirmed-animal-pose.js';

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
  if(v.blessing&&(v.alive||v.status==='intact'))effects.push(['multiply',v.x,v.z,.75,s.elapsed%3,3]);
  if(canBless&&eligibleBlessingTarget(v))blessings.push(target(v,true,v.species ? .55 : 1));
 }
 return {unlocked,enabled,cooldown,effects,canBless,blessings,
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

const cues={RaidSpawned:'game_attack_alert',RaidEnded:'game_attack_over',SpellActivated:'spirit_power_activate',
 GuardianMagicHit:'beast_take_damage',RepairApplied:'build_repair',BlessingApplied:'spirit_power_activate'};
const build={empalizada:'build_wood',adobe:'build_adobe',reforzado:'build_adobe',piedra:'build_stone'};
const hits={zarzas:'wall_hit_thorns',empalizada:'wall_hit_wood',adobe:'wall_hit_adobe',
 reforzado:'wall_hit_reinforced_adobe',piedra:'wall_hit_stone'};
export function defenseCues(events,s){
 const sounds=new Set();
 for(const event of events??[]){
  let cue=cues[event.type] ?? farmCue(event);
  if(event.type==='WallChainBuilt'&&event.count>0)cue=build[event.material]??'build_place';
  if(event.type==='StructureHit'||event.type==='StructureRuined'){
   const v=s.structures.find(x=>x.id===event.targetId);
   if(v?.kind==='wall')cue=event.type==='StructureRuined'?'wall_collapse_full':hits[v.material];
  }
  if(cue)sounds.add(cue);
 }
 return [...sounds];
}

// The physics authority returns local bone transforms. Evaluate the original
// hierarchy once per active animal, retaining just one scratch rig per species.
// The SDL vertex shader applies the WGA bind matrix and world translation.
const rigs=new Map();
export async function confirmedPalettes(reply,s){
 const result=[];
 for(const pose of reply.physicsPoses??(reply.physicsPose?[reply.physicsPose]:[])){
  if(!pose.active)continue;
  const a=s.raid?.animals.find(v=>v.id===pose.actorId);
  if(!a||a.status==='gone')continue;
  if(!rigs.has(a.species)){
   const model=await loadWorkerPhysicsRig(a.species);
   const root=new model.constructor();
   let skeleton;
   root.add(model);
   model.traverse(node=>{
    if(node.isSkinnedMesh)skeleton??=node.skeleton;
   });
   if(!skeleton)throw Error('Missing animal skeleton');
   rigs.set(a.species,{root,model,skeleton});
  }
  const {root,model,skeleton}=rigs.get(a.species);
  // Use the web client's validation and normalization for auxiliary physics bones.
  applyConfirmedAnimalPose(root,model,{...pose,root:[0,0,0,...pose.root.slice(3)]});
  skeleton.update();
  result.push([a.id,...pose.root.slice(0,3),Array.from(skeleton.boneMatrices)]);
 }
 return result;
}
