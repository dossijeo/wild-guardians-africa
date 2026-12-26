import test from 'node:test';
import assert from 'node:assert/strict';
import * as Game from '../src/simulation/game.js';
import {applyGuardianAttack} from '../src/simulation/guardian-combat.js';
import {assignRaidTarget,nativeRetreatSubject,nativeWaveWaitRetreatWitness,updateRaid} from '../src/simulation/raids.js';
import {targetReservationKey} from '../src/simulation/raid-target-reservations.js';
import {spawnPlannedNightRaid} from './helpers/planned-night-raid.js';
import {clearNavigation} from './clear-navigation.js';

for(const origin of ['resisted spell','previous strike'])test(`a pending approach can retire at dawn after a ${origin}`,()=>{
 const s=Game.newGame({seed:712}),nav=clearNavigation();
 Game.resume(s,'intro');
 Game.placeStructure(s,'center',{x:4,z:0},nav);
 s.time=500;s.elapsed=500;s.day=73;
 spawnPlannedNightRaid(s,['buffalo'],nav);
 const a=s.raid.animals[0],target=s.structures[0],born=a.hitsRemaining;
 if(origin==='resisted spell'){
  applyGuardianAttack(s,a,{nav});
  assert(a.magicHealth>0);
  assert.equal(a.attackId,null);
 }else{
  Object.assign(a,{status:'attacking',targetId:target.id,animation:'Right_Hand_Sword_Slash',
   attackId:'attack-'+s.sequence++,attackRemaining:.01});
  updateRaid(s,.02,nav);
  assert.equal(s.events.at(-1).type,'AnimalLogicalHit');
 }
 const quota=a.hitsRemaining;
 assert.equal(quota,origin==='resisted spell'?born:born-1);
 assert.equal(a.hitApplied,true);
 s.elapsed=600;s.time=600;
 assignRaidTarget(s,a,{target,reservation:targetReservationKey(target,a),approach:{point:{x:6,z:0},path:null}},nav);
 // The planner double holds the same request until the real timeout expires.
 const id=Number(target.id.split('-')[1]);
 let stops=0;
 nav.intentTaskPlanner={
  nativeAnimalCropState:()=>({actor:Number(a.id.split('-')[1]),mode:1,purpose:'center',
   x:a.x,z:a.z,phase:a.motionPhase??0,radius:a.radius,requestSequence:93,executedThrough:s.elapsed,
   target:id,targetX:target.x,targetZ:target.z,center:id,centerX:target.x,centerZ:target.z}),
  stopWaveApproach(){stops++;return true;}
 };
 updateRaid(s,.02,nav);
 s.elapsed+=89;
 updateRaid(s,.02,nav);
 assert.equal(stops,0);
 s.elapsed++;
 updateRaid(s,.02,nav);
 assert.equal(stops,1);
 assert.equal(a.status,'retreating');
 assert.equal(a.hitsRemaining,quota);
 assert.equal(a.reservation,null);
 assert.equal(nativeRetreatSubject(s,a),a.exit);
 const fact=s.events.findLast(e=>e.type==='AnimalRetreating');
 const hit=s.events.findLast(e=>e.type==='GuardianMagicHit'||e.type==='StructureHit');
 const corrupt=origin==='resisted spell'?[[hit,'targetId','animal-0'],[hit,'health',0]]:
  [[hit,'animalId','animal-0'],[hit.structureHit,'hp',hit.structureHit.previousHp]];
 for(const [object,key,value] of [[fact,'expiredApproach',null],[fact.expiredApproach,'since',s.elapsed-89],
    ...corrupt,[a,'attackId','attack-1'],[a,'hitsRemaining',quota-1]]){
  const previous=object[key];
  object[key]=value;
  assert.equal(nativeWaveWaitRetreatWitness(s,a),false,key);
  object[key]=previous;
 }
 assert(nativeWaveWaitRetreatWitness(s,a));
});
