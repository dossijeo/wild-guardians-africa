import {operational} from './rules.js';
import {nativeCropRouteSubject,nativePressureWaveMembers,nativeRetreatSubject,nativeShelteredPendingPressureWave,nativeShelteredPressureWave,nativeWaveApproachRetirement,nativeWaveWaitRetreatWitness,savedRaidStrike} from './raids.js';

const actorId=id=>typeof id==='string'&&/^animal-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(7)));
const endsAt=(path,point)=>Array.isArray(path)&&path.length>0&&path.length<=4096&&
 path.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z))&&
 path.at(-1).x===Math.fround(point?.x)&&path.at(-1).z===Math.fround(point?.z);
const eventSequence=id=>typeof id==='string'&&/^event-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(6)))?Number(id.slice(6)):null;

export function savedNativeWaveBirth(state){
 const raid=state.raid,animals=nativePressureWaveMembers(raid);
 if(!animals)return null;
 const index=raid.waveIndex??0;
 const spawn=state.events.findLast(event=>event.type===(index?'RaidWaveSpawned':'RaidSpawned')&&
  event.raidFacts?.id===raid.id&&(event.raidFacts.waveIndex??0)===index);
 const sequence=eventSequence(spawn?.id),members=spawn?.raidFacts.actors;
 if(!sequence||sequence>=state.sequence||!Number.isFinite(spawn.simulationTime)||spawn.simulationTime<0||spawn.simulationTime>state.elapsed||
    !Array.isArray(members)||members.length!==animals.length||new Set(members.map(row=>row?.id)).size!==members.length)return null;
 const byId=new Map(members.map(row=>[row?.id,row]));
 for(const animal of animals){
  const source=byId.get(animal.id);
  if(!source||source.species!==animal.species||!Number.isSafeInteger(source.hitsRemaining)||!Number.isSafeInteger(animal.hitsRemaining)||
     animal.hitsRemaining<0||source.hitsRemaining<animal.hitsRemaining||
     ['x','z'].some(key=>!Number.isFinite(source.spawn?.[key])||!Number.isFinite(source.exit?.[key])||
       source.spawn[key]!==animal.spawn?.[key]||source.exit[key]!==animal.exit?.[key]))return null;
 }
 return {sequence,at:spawn.simulationTime,members:byId};
}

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
  const cut=eventSequence(loss.eventId),event=state.events.find(row=>row.id===loss.eventId);
  const crop=state.plants.find(plant=>plant.id===loss.cropId);
  if(loss.version!==1||loss.raidSpawnSequence!==birth.sequence||!cut||cut<=birth.sequence||cut>=state.sequence||
     !['CropDestroyed','CropPicked'].includes(event?.type)||event.targetId!==loss.cropId||event.simulationTime!==loss.at||
     !Number.isFinite(loss.at)||loss.at<birth.at||loss.at>wait.since||crop?.alive!==false||
     loss.x!==animal.x||loss.z!==animal.z||loss.yaw!==animal.heading||loss.phase!==animal.motionPhase||loss.phase<0||
     loss.quota!==animal.hitsRemaining)return null;
  return {event:birth.sequence,since:wait.since,loss:{eventSequence:cut,at:loss.at}};
 }
 if(animal.attackId||animal.hitApplied!==false||(animal.motionPhase??0)!==0||
    member.hitsRemaining!==animal.hitsRemaining||animal.x!==member.spawn.x||animal.z!==member.spawn.z)return null;
 return {event:birth.sequence,since:wait.since};
}

export const waveWithoutActiveCenter=state=>!state.structures.some(operational);

export function nativeCropWaveCheckpoint(state,pendingRetreats=new Set(),acquired){
 if(!nativeShelteredPressureWave(state)||!Number.isFinite(state.elapsed)||state.elapsed<0)return null;
 const {raid}=state,actors=[],ids=new Set(),targets=new Set(),attacks=new Set();
 if(raid.pendingWavePlan){
  const lastActorId=raid.animals.at(-1).id;
  return !pendingRetreats.size&&actorId(lastActorId)&&nativeShelteredPendingPressureWave(state)?{
   version:3,raidId:raid.id,at:state.elapsed,actors:[],nextWaveIndex:raid.pendingWavePlan.index,lastActorId
  }:null;
 }
 const centerCollapsed=waveWithoutActiveCenter(state);
 if(pendingRetreats.size&&!centerCollapsed)return null;
 if(typeof raid.id!=='string'||!raid.id)return null;
 for(const animal of raid.animals){
  const id=animal.id;
  if(ids.has(id)||!actorId(id))return null;
  ids.add(id);
  if(animal.status==='gone')continue;
  if(centerCollapsed&&animal.status!=='retreating')return null;
  if(!Number.isFinite(animal.radius)||animal.radius<=0||animal.radius>2||animal.approachShieldId)return null;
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
  const subject=nativeCropRouteSubject(state,animal);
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
 }
 const pending=actors.filter(({id,mode})=>mode==='retreat'&&pendingRetreats.has(id)).map(({id})=>id);
 if(pending.length!==pendingRetreats.size)return null;
 if(acquired!==undefined){
  if(centerCollapsed||pending.length||!actors.length)return null;
  validateAcquiredWave(actors,acquired);
  return {version:4,raidId:raid.id,at:state.elapsed,actors,acquired};
 }
 return actors.length?{version:pending.length?2:1,raidId:raid.id,at:state.elapsed,actors,
  ...(pending.length?{pendingRetreats:pending}:{})}:null;
}

// Store only the acquisition order, never identifiers of expired native
// leases. Pending bodies remain present but do not get a head start on reload.
function validateAcquiredWave(actors,acquired,nextPending){
 const eligible=new Set(actors.filter(a=>a.mode!=='waiting').map(a=>a.id));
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
 if(![1,2,3,4].includes(version)||typeof raidId!=='string'||!raidId||!Number.isFinite(at)||at<0||
    !Array.isArray(actors)||(version===3?actors.length!==0:!actors.length)||actors.length>64||new Set(actors.map(row=>row?.id)).size!==actors.length||
    actors.some(row=>!actorId(row?.id)||
      !['approach','strike','retreat','waiting'].includes(row.mode)||(row.mode==='strike'?
       !Number.isSafeInteger(row.attackId)||row.attackId<=0:row.attackId!==undefined)))
  throw TypeError('Invalid native crop wave checkpoint');
 if(version===3?(!Number.isSafeInteger(nextWaveIndex)||nextWaveIndex<1||!actorId(lastActorId)):
    nextWaveIndex!==undefined||lastActorId!==undefined)throw TypeError('Invalid native wave handoff checkpoint');
 if(version===4)validateAcquiredWave(actors,value.acquired,value.nextPending);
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
  const expected=nativeCropWaveCheckpoint(state,pending,value.acquired);
  if(!expected||version!==expected.version||raidId!==expected.raidId||at!==expected.at||actors.length!==expected.actors.length||
     nextWaveIndex!==expected.nextWaveIndex||lastActorId!==expected.lastActorId||
     actors.some((row,i)=>row.id!==expected.actors[i].id||row.mode!==expected.actors[i].mode||row.attackId!==expected.actors[i].attackId))
   throw Error('Native crop wave checkpoint has another source');
 }
 return value;
}
