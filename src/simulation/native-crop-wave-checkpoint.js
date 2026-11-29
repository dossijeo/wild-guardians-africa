import {nativeCropRouteSubject,nativeRetreatSubject,nativeShelteredSavannaCropWave,savedRaidStrike} from './raids.js';

const actorId=id=>typeof id==='string'&&/^animal-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(7)));
const endsAt=(path,point)=>Array.isArray(path)&&path.length>0&&path.length<=4096&&
 path.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z))&&
 path.at(-1).x===Math.fround(point?.x)&&path.at(-1).z===Math.fround(point?.z);

export function nativeCropWaveCheckpoint(state){
 if(!nativeShelteredSavannaCropWave(state)||!Number.isFinite(state.elapsed)||state.elapsed<0)return null;
 const {raid}=state,actors=[],ids=new Set(),targets=new Set(),attacks=new Set();
 if(typeof raid.id!=='string'||!raid.id||raid.animals.length>64)return null;
 for(const animal of raid.animals){
  const id=animal.id;
  if(ids.has(id)||!actorId(id))return null;
  ids.add(id);
  if(animal.status==='gone')continue;
  if(![animal.x,animal.z,animal.heading,animal.motionPhase,animal.radius].every(Number.isFinite)||
     animal.motionPhase<0||animal.radius<=0||animal.radius>2||animal.approachShieldId)return null;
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
 return actors.length?{version:1,raidId:raid.id,at:state.elapsed,actors}:null;
}

export function validateNativeCropWaveCheckpoint(value,state=null){
 const {version,raidId,at,actors}=value??{};
 if(version!==1||typeof raidId!=='string'||!raidId||!Number.isFinite(at)||at<0||
    !Array.isArray(actors)||!actors.length||actors.length>64||new Set(actors.map(row=>row?.id)).size!==actors.length||
    actors.some(row=>!actorId(row?.id)||
      !['approach','strike','retreat'].includes(row.mode)||(row.mode==='strike'?
       !Number.isSafeInteger(row.attackId)||row.attackId<=0:row.attackId!==undefined)))
  throw TypeError('Invalid native crop wave checkpoint');
 if(state){
  const expected=nativeCropWaveCheckpoint(state);
  if(!expected||raidId!==expected.raidId||at!==expected.at||actors.length!==expected.actors.length||
     actors.some((row,i)=>row.id!==expected.actors[i].id||row.mode!==expected.actors[i].mode||row.attackId!==expected.actors[i].attackId))
   throw Error('Native crop wave checkpoint has another source');
 }
 return value;
}
