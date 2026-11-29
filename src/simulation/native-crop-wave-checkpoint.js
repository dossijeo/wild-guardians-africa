import {nativeCropRouteSubject,nativeRetreatSubject,nativeShelteredSavannaCropWave,savedRaidStrike} from './raids.js';

const actorId=id=>typeof id==='string'&&/^animal-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(7)));
const endsAt=(path,point)=>Array.isArray(path)&&path.length>0&&path.length<=4096&&
 path.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z))&&
 path.at(-1).x===Math.fround(point?.x)&&path.at(-1).z===Math.fround(point?.z);

export function savedNativeWaveWait(state,animal){
 const wait=animal?.raidWait;
 if(animal?.status!=='waiting'||animal.targetId||animal.reservation||animal.path||animal.approach||
    animal.attackId||animal.hitApplied!==false||animal.attackRemaining!==0||animal.hitsRemaining<=0||
    !wait||!['contention','unknown'].includes(wait.reason)||!state.raid.waitQueue?.includes(animal.id)||
    ![wait.since,wait.retryAt,wait.moveRetryAt,animal.heading??0,animal.motionPhase??0].every(Number.isFinite)||
    wait.since<0||wait.since>state.elapsed||wait.retryAt<wait.since||wait.moveRetryAt<wait.since||
    (animal.motionPhase??0)!==0)return null;
 const spawn=state.events.findLast(event=>event.type==='RaidSpawned'&&event.raidFacts?.id===state.raid.id);
 const member=spawn?.raidFacts.actors?.find(row=>row.id===animal.id);
 const event=Number(spawn?.id?.slice(6));
 if(!Number.isSafeInteger(event)||event<=0||spawn.id!=='event-'+event||event>=state.sequence||
    !Number.isFinite(spawn.simulationTime)||spawn.simulationTime>wait.since||!member||
    member.species!==animal.species||member.hitsRemaining!==animal.hitsRemaining||
    !member.spawn||!member.exit||['x','z'].some(key=>!Number.isFinite(member.spawn[key])||
      !Number.isFinite(member.exit[key])||animal[key]!==member.spawn[key]||
      animal.spawn?.[key]!==member.spawn[key]||animal.exit?.[key]!==member.exit[key]))return null;
 return {event,since:wait.since};
}

export function nativeCropWaveCheckpoint(state,pendingRetreats=new Set()){
 if(!nativeShelteredSavannaCropWave(state)||!Number.isFinite(state.elapsed)||state.elapsed<0)return null;
 const {raid}=state,actors=[],ids=new Set(),targets=new Set(),attacks=new Set();
 const centerCollapsed=state.structures[0].status!=='intact';
 if(pendingRetreats.size&&!centerCollapsed)return null;
 if(typeof raid.id!=='string'||!raid.id||raid.animals.length>64)return null;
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
  if(!subject||!subject.purpose&&targets.has(subject.target.id))return null;
  if(!subject.purpose)targets.add(subject.target.id);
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
 return actors.length?{version:pending.length?2:1,raidId:raid.id,at:state.elapsed,actors,
  ...(pending.length?{pendingRetreats:pending}:{})}:null;
}

export function validateNativeCropWaveCheckpoint(value,state=null){
 const {version,raidId,at,actors,pendingRetreats}=value??{};
 if(![1,2].includes(version)||typeof raidId!=='string'||!raidId||!Number.isFinite(at)||at<0||
    !Array.isArray(actors)||!actors.length||actors.length>64||new Set(actors.map(row=>row?.id)).size!==actors.length||
    actors.some(row=>!actorId(row?.id)||
      !['approach','strike','retreat','waiting'].includes(row.mode)||(row.mode==='strike'?
       !Number.isSafeInteger(row.attackId)||row.attackId<=0:row.attackId!==undefined)))
  throw TypeError('Invalid native crop wave checkpoint');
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
  const expected=nativeCropWaveCheckpoint(state,pending);
  if(!expected||raidId!==expected.raidId||at!==expected.at||actors.length!==expected.actors.length||
     actors.some((row,i)=>row.id!==expected.actors[i].id||row.mode!==expected.actors[i].mode||row.attackId!==expected.actors[i].attackId))
   throw Error('Native crop wave checkpoint has another source');
 }
 return value;
}
