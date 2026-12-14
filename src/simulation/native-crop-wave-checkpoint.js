import {operational} from './rules.js';
import {nativeProtectedCropCheckpoint,nativeShelteredCropRaid,waveCropPaceSite,nativeCropRouteSubject,nativeRetreatSubject,nativeShelteredPendingPressureWave,nativeShelteredPressureWave,nativeWaveApproachRetirement,nativeWaveWaitRetreatWitness,savedRaidStrike} from './raids.js';

import {waveCropPaceCuts,cropLossOrigin,pressureWaveBirth as savedNativeWaveBirth,waveEventSequence as eventSequence} from './raid-wave-profile.js';
export {savedNativeWaveBirth};

const actorId=id=>typeof id==='string'&&/^animal-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(7)));
const endsAt=(path,point)=>Array.isArray(path)&&path.length>0&&path.length<=4096&&
 path.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z))&&
 path.at(-1).x===Math.fround(point?.x)&&path.at(-1).z===Math.fround(point?.z);

export function matchesNativeWaveBirthRetreat(state,birth,animal,request){
 const origin=birth?.members.get(animal?.id);
 return !!origin&&request?.purpose==='retreat'&&animal.id==='animal-'+request.actorId&&
   animal.hitApplied===false&&!animal.attackId&&!animal.path&&!animal.approach&&
   animal.hitsRemaining===origin.hitsRemaining&&nativeWaveWaitRetreatWitness(state,animal)&&
   request.phase===0&&(animal.motionPhase??0)===0&&(animal.heading??0)===request.yaw&&
   animal.radius===request.radius&&animal.x===request.x&&animal.z===request.z&&
   request.x===origin.spawn.x&&request.z===origin.spawn.z&&
   request.targetX===origin.exit.x&&request.targetZ===origin.exit.z;
}

export function matchesNativeWaveWait(state,waiting){
 return waiting.bodies.every(row=>{
   const animal=state.raid?.animals.find(a=>a.id==='animal-'+row.actorId),origin=savedNativeWaveWait(state,animal,row);
   return !!origin&&origin.event===waiting.raidSpawnSequence&&origin.since===row.since&&
     origin.loss?.eventSequence===row.loss?.eventSequence&&origin.loss?.at===row.loss?.at&&
     animal.x===row.x&&animal.z===row.z&&animal.radius===row.radius&&(animal.heading??0)===row.yaw&&
     (animal.motionPhase??0)===row.phase&&animal.hitsRemaining===row.quota&&animal.exit.x===row.exitX&&animal.exit.z===row.exitZ;
 });
}
export function savedNativeWaveWait(state,animal,pose=null){
 const wait=animal?.raidWait;
 if(animal?.status!=='waiting'||animal.targetId||animal.reservation||animal.path||animal.approach||
    animal.attackRemaining!==0||animal.hitsRemaining<=0||
    !wait||!['contention','unknown'].includes(wait.reason)||!state.raid.waitQueue?.includes(animal.id)||
    ![wait.since,wait.retryAt,wait.moveRetryAt,animal.x,animal.z,animal.heading??0,animal.motionPhase??0].every(Number.isFinite)||
    wait.since<0||wait.since>state.elapsed||wait.retryAt<wait.since||wait.moveRetryAt<wait.since)return null;
 const birth=savedNativeWaveBirth(state),member=birth?.members.get(animal.id);
 if(!member||birth.at>wait.since)return null;
 // When a route is revoked, its last native pose can precede the
 // public hit by one substep. A live body must match the cut itself,
 // even if its route was still pending and it never left the spawn.
 const stop=pose&&nativeWaveApproachRetirement(state,animal);
 if(stop){
  const event=state.events.findLast(e=>e.centerApproachStop===stop),cut=eventSequence(event?.id);
  if(!cut||cut<=birth.sequence||cut>=state.sequence||event.simulationTime!==wait.since||
     pose.bodyId!==stop.bodyId||pose.at!==stop.poseAt||stop.poseAt<birth.at||stop.poseAt>stop.at||
     stop.x!==animal.x||stop.z!==animal.z||stop.yaw!==animal.heading||stop.phase!==animal.motionPhase)return null;
  return {event:birth.sequence,since:wait.since,loss:{eventSequence:cut,at:stop.poseAt}};
 }
 const loss=animal.nativeCropLossWait;
 if(loss){
  const origin=cropLossOrigin(state,animal,birth,wait.since,loss);
  if(!origin||loss.x!==animal.x||loss.z!==animal.z||loss.yaw!==animal.heading||loss.phase!==animal.motionPhase)return null;
  return {event:birth.sequence,since:wait.since,loss:origin};
 }
 if(animal.attackId||animal.hitApplied!==false||(animal.motionPhase??0)!==0||
    member.hitsRemaining!==animal.hitsRemaining||animal.x!==member.spawn.x||animal.z!==member.spawn.z)return null;
 return {event:birth.sequence,since:wait.since};
}

export const waveWithoutActiveCenter=state=>!state.structures.some(operational);

// Older wave saves did not distinguish pacing sites. When one lease keeps an
// earlier site, persist every crop's site so omission cannot change its speed.
export function supportsAnimalWaveCheckpoint(state){
 const actors=state.raid?.animals;
 return nativeShelteredPressureWave(state)||actors?.length===1&&nativeShelteredCropRaid(state,actors[0]);
}
export function nativeCropWaveCheckpoint(state,pendingRetreats=new Set(),acquired,paceByActor){
 if(!supportsAnimalWaveCheckpoint(state)||!Number.isFinite(state.elapsed)||state.elapsed<0)return null;
 const {raid}=state,actors=[],ids=new Set(),targets=new Set(),attacks=new Set();
 if(raid.pendingWavePlan){
  const lastActorId=raid.animals.at(-1).id;
  return !pendingRetreats.size&&actorId(lastActorId)&&nativeShelteredPendingPressureWave(state)?{
   version:3,raidId:raid.id,at:state.elapsed,actors:[],nextWaveIndex:raid.pendingWavePlan.index,lastActorId
  }:null;
 }
 const defaultSite=state.structures.find(operational),centerCollapsed=!defaultSite;
 const cuts=acquired!==undefined||paceByActor?waveCropPaceCuts(state):new Map();
 if(!cuts)return null;
 const distinct=paceByActor?.size&&[...paceByActor.values()].some(p=>waveCropPaceSite(state,p)!==defaultSite);
 if(pendingRetreats.size&&!centerCollapsed)return null;
 if(typeof raid.id!=='string'||!raid.id)return null;
 for(const animal of raid.animals){
  const id=animal.id;
  if(ids.has(id)||!actorId(id))return null;
  ids.add(id);
  if(animal.status==='gone')continue;
  if(centerCollapsed&&animal.status!=='retreating')return null;
  if(!Number.isFinite(animal.radius)||animal.radius<=0||animal.radius>2||animal.approachShieldId&&(animal.magicDown||animal.status==='waiting'||animal.status==='retreating'))return null;
  if(animal.magicDown){
   if(!animal.magicImpact||animal.magicImpact.health!==animal.magicHealth||animal.targetId!==null||animal.reservation!==null||
      ![animal.x,animal.z,animal.heading,animal.motionPhase].every(Number.isFinite)||
      !(animal.magicHealth===0?animal.status==='retreating':animal.magicHealth>0&&['walking','entering'].includes(animal.status)))return null;
   actors.push({id,mode:'grounded'});
   continue;
  }
  if(animal.status==='waiting'){
   if(!savedNativeWaveWait(state,animal))return null;
   actors.push({id,mode:'waiting'});
   continue;
  }
  if(![animal.x,animal.z,animal.heading,animal.motionPhase].every(Number.isFinite)||animal.motionPhase<0)return null;
  if(animal.status==='retreating'){
   if(!endsAt(animal.path,nativeRetreatSubject(state,animal)))return null;
   actors.push({id,mode:'retreat'});
   continue;
  }
  const pace=paceByActor?.get(id);
  const subject=animal.approachShieldId?nativeProtectedCropCheckpoint(state,animal):nativeCropRouteSubject(state,animal,null,pace);
  if(distinct&&subject&&!!pace!==(subject.purpose===undefined))return null;
  if((acquired!==undefined||paceByActor)&&subject&&subject.purpose===undefined&&
     (subject.center.id!==(cuts.get(id)??animal.approach?.paceSite??defaultSite?.id)||
       cuts.has(id)&&animal.approach?.paceSite!==undefined))return null;
  if(pace&&(!subject||subject.purpose!==undefined||pace.targetId!==animal.targetId||
     subject.center!==waveCropPaceSite(state,pace)))return null;
  if(!subject)return null;
  if(subject.purpose!=='center'){
   if(targets.has(subject.target.id))return null;
   targets.add(subject.target.id);
  }
  if(animal.status==='attacking'){
   const strike=savedRaidStrike(animal);
   if(!strike||strike.attackId>=state.sequence||attacks.has(strike.attackId))return null;
   attacks.add(strike.attackId);
   actors.push({id,mode:'strike',attackId:strike.attackId});
  }else{
   if(!['entering','walking'].includes(animal.status)||!endsAt(animal.path,animal.approach))return null;
   actors.push({id,mode:'approach'});
  }
  if(distinct&&pace)actors.at(-1).pace=pace;
 }
 const pending=actors.filter(({id,mode})=>mode==='retreat'&&pendingRetreats.has(id)).map(({id})=>id);
 if(pending.length!==pendingRetreats.size)return null;
 if(acquired!==undefined){
  if(centerCollapsed||pending.length||!actors.length)return null;
  validateAcquiredWave(actors,acquired);
  const placed=actors.filter(a=>a.pace).length;
  if(distinct&&placed!==paceByActor.size)return null;
  const version=!placed?4:cuts.size?6:5;
  return {version,raidId:raid.id,at:state.elapsed,actors,acquired};
 }
 return actors.length?{version:pending.length?2:1,raidId:raid.id,at:state.elapsed,actors,
  ...(pending.length?{pendingRetreats:pending}:{})}:null;
}

// Store only the acquisition order, never identifiers of expired native
// leases. Pending bodies remain present but do not get a head start on reload.
function validateAcquiredWave(actors,acquired,nextPending){
 const eligible=new Set(actors.filter(a=>a.mode!=='waiting'&&a.mode!=='grounded').map(a=>a.id));
 if(!Array.isArray(acquired)||acquired.length>eligible.size||new Set(acquired).size!==acquired.length)
  throw TypeError('Invalid acquired wave members');
 if(acquired.some(id=>!eligible.delete(id)))throw Error('Native crop wave checkpoint has another source');
 if(nextPending!==undefined&&(!eligible.has(nextPending)||eligible.size<2))
  throw TypeError('Invalid pending wave turn');
 if(actors.some(a=>a.mode==='strike'&&eligible.has(a.id)))
  throw TypeError('Invalid acquired wave members');
}

export function validateNativeCropWaveCheckpoint(value,state=null){
 const {version,raidId,at,actors,pendingRetreats,nextWaveIndex,lastActorId}=value??{};
 if(![1,2,3,4,5,6].includes(version)||typeof raidId!=='string'||!raidId||!Number.isFinite(at)||at<0||
    !Array.isArray(actors)||(version===3?actors.length!==0:!actors.length)||actors.length>64||new Set(actors.map(row=>row?.id)).size!==actors.length||
    actors.some(row=>!actorId(row?.id)||
      !['approach','strike','retreat','waiting','grounded'].includes(row.mode)||(row.mode==='strike'?
       !Number.isSafeInteger(row.attackId)||row.attackId<=0:row.attackId!==undefined)))
  throw TypeError('Invalid native crop wave checkpoint');
 if(version===3?(!Number.isSafeInteger(nextWaveIndex)||nextWaveIndex<1||!actorId(lastActorId)):
    nextWaveIndex!==undefined||lastActorId!==undefined)throw TypeError('Invalid native wave handoff checkpoint');
 const pace=new Map();
 for(const actor of actors)if(actor.pace!==undefined){
  const row=actor.pace;
  if(!row||version<5||!['approach','strike'].includes(actor.mode)||Object.keys(row).length!==4||
     !Number.isSafeInteger(row.centerId)||row.centerId<=0||![row.centerX,row.centerZ].every(Number.isFinite)||
     typeof row.targetId!=='string'||!/^plant-[1-9]\d*$/.test(row.targetId))throw TypeError('Invalid wave pacing site');
  pace.set(actor.id,row);
 }
 if(version>=5&&!pace.size)throw TypeError('Missing wave pacing site');
 if(version>=4)validateAcquiredWave(actors,value.acquired,value.nextPending);
 else if(value.acquired!==undefined||value.nextPending!==undefined)throw TypeError('Unexpected acquired wave members');
 let pending;
 if(version===2){
  if(!Array.isArray(pendingRetreats)||!pendingRetreats.length||pendingRetreats.length>actors.length)
   throw TypeError('Invalid pending wave retreats');
  pending=new Set(pendingRetreats);
  const ordered=actors.filter(({id,mode})=>mode==='retreat'&&pending.has(id)).map(({id})=>id);
  if(ordered.length!==pendingRetreats.length||ordered.some((id,i)=>id!==pendingRetreats[i]))
   throw TypeError('Invalid pending wave retreat owners');
 }else if(pendingRetreats!==undefined)throw TypeError('Invalid pending wave retreats');
 if(state){
  const expected=nativeCropWaveCheckpoint(state,pending,value.acquired,pace);
  if(!expected||version!==expected.version||raidId!==expected.raidId||at!==expected.at||actors.length!==expected.actors.length||
     nextWaveIndex!==expected.nextWaveIndex||lastActorId!==expected.lastActorId||
     actors.some((row,i)=>row.id!==expected.actors[i].id||row.mode!==expected.actors[i].mode||row.attackId!==expected.actors[i].attackId))
   throw Error('Native crop wave checkpoint has another source');
 }
 return value;
}
