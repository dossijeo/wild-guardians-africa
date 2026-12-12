import {copyNativeWorldBoundary,sameNativeWorldBoundary as sameWorld} from './native-world-boundary.js';
import {copyNativeShieldCropExpiry,copyNativeShieldWorld,sameNativeShieldWorld as sameShield} from './native-shield-world.js';
import {copyNativeHomeRequestReference,sameNativeHomeRequestReference as sameHome,nativeHomeRequestContinuesIdleCycle} from './native-home-request-reference.js';
import {copyNativeAnimalCropAttestation} from './native-animal-crop-resource.js';
import {copyNativeIdleCycleAttestation} from './native-idle-cycle.js';

export const workdayShieldEnd=cut=>cut.home?.requestedAt??cut.end;
export const workdayShieldRate=cut=>cut.version===2?cut.rate:1;
export const workdayShieldIntentDelta=cut=>Number(cut.version===1||cut.version===4);
export const shieldExpiryRequiresSubmission=cut=>cut?.version===4||cut?.version===5;

export function workdaySource(value){
 const boundary=copyNativeWorldBoundary(value?.boundary),previous=copyNativeWorldBoundary(value?.previous);
 const shield=copyNativeShieldWorld(value?.shield,4,{proposal:true});
 if(value?.version===5){
   const {initialClock,intent,end}=value,guardian=copyNativeShieldCropExpiry(value.guardian);
   if(!boundary||!previous||!Number.isSafeInteger(initialClock)||initialClock<1||
      guardian.version!==2||guardian.revocation!==intent||guardian.polygonId!==shield.polygonId||
      !sameWorld(guardian.worldBoundary,boundary)||
      !sameWorld({...boundary,ticket:previous.ticket,effectiveTime:previous.effectiveTime},previous)||
      boundary.ticket<=previous.ticket||previous.effectiveTime>boundary.effectiveTime||
      !Number.isFinite(end)||end<=boundary.effectiveTime||end-boundary.effectiveTime>.020000001||
      shield.spell.remaining<=0||Math.abs(shield.spell.remaining-(end-boundary.effectiveTime))>1e-9||
      Object.keys(value).some(key=>!['version','boundary','previous','initialClock','intent','end','shield','guardian'].includes(key)))
     throw Error('Invalid prepared Guardian Shield source');
   return Object.freeze({version:5,boundary,previous,initialClock,intent,end,shield,guardian});
 }
 if(value?.version===3||value?.version===4){
   const finishes=value.version===4;
   const {initialClock,intent,end}=value,strike=copyNativeAnimalCropAttestation(value.strike,27);
   const ref=strike.reference;
   if(!boundary||!previous||!Number.isSafeInteger(initialClock)||initialClock<1||intent!==strike.assignmentSequence||
      ref.purpose||!sameWorld({...boundary,ticket:previous.ticket,effectiveTime:previous.effectiveTime},previous)||
      previous.ticket<ref.worldBoundary.ticket||previous.effectiveTime<ref.worldBoundary.effectiveTime||
      !sameWorld({...previous,ticket:ref.worldBoundary.ticket,effectiveTime:ref.worldBoundary.effectiveTime},ref.worldBoundary)||
      boundary.ticket<=previous.ticket||previous.effectiveTime>boundary.effectiveTime||
      !Number.isFinite(end)||end<=boundary.effectiveTime||end-boundary.effectiveTime>.020000001||(end>=ref.endTime)!==finishes||
      finishes&&(ref.endTime<=boundary.effectiveTime||!sameWorld(previous,ref.worldBoundary))||
      shield.spell.remaining<=0||Math.abs(shield.spell.remaining-(end-boundary.effectiveTime))>1e-9||
      Object.keys(value).some(key=>!['version','boundary','previous','initialClock','intent','end','shield','strike'].includes(key)))
     throw Error('Invalid prepared protected strike Shield source');
   return Object.freeze({version:value.version,boundary,previous,initialClock,intent,end,shield,strike});
 }
 if(value?.version===2){
   const {initialClock,intent,end,rate}=value;
   if(!boundary||!Number.isSafeInteger(initialClock)||initialClock<1||!Number.isSafeInteger(intent)||intent<0||
      previous&&(previous.authorityEpoch!==boundary.authorityEpoch||previous.nativeSession!==boundary.nativeSession||
        previous.ticket>=boundary.ticket||previous.effectiveTime>boundary.effectiveTime)||
      ![1,5].includes(rate)||!Number.isFinite(end)||end<=boundary.effectiveTime||end-boundary.effectiveTime>.02*rate+1e-9||
      shield.spell.remaining<=0||Math.abs(shield.spell.remaining-(end-boundary.effectiveTime))>1e-9||
      Object.keys(value).some(key=>!['version','boundary','previous','initialClock','intent','end','rate','shield'].includes(key)))
     throw Error('Invalid prepared sheltered workday Shield source');
   return Object.freeze({version:2,boundary,previous,initialClock,intent,end,rate,shield});
 }
 const home=copyNativeHomeRequestReference(value?.home);
 const idle=copyNativeIdleCycleAttestation(value?.idle);
 if(value?.version!==1||!boundary||!previous||!Number.isSafeInteger(value.initialClock)||value.initialClock<1||
    !Number.isSafeInteger(value.intent)||value.intent<idle.cycleSequence||
    !sameWorld({...boundary,ticket:previous.ticket,effectiveTime:previous.effectiveTime},previous)||
    boundary.ticket<=previous.ticket||previous.effectiveTime>boundary.effectiveTime||
    home.version!==1||home.requestSequence!==value.intent+1||
    home.authorityEpoch!==boundary.authorityEpoch||home.nativeSession!==boundary.nativeSession||
    home.requestedAt<=boundary.effectiveTime||home.requestedAt-boundary.effectiveTime>.020000001||
    shield.spell.remaining<=0||Math.abs(shield.spell.remaining-(home.requestedAt-boundary.effectiveTime))>1e-9||
    !nativeHomeRequestContinuesIdleCycle(home,idle))throw Error('Invalid prepared workday Shield source');
 return Object.freeze({version:1,boundary,previous,initialClock:value.initialClock,intent:value.intent,shield,idle,home});
}
export function workdayShieldCompletedStrike(cut){
 if(cut?.version!==4)return null;
 const {reference:r,attackId}=cut.strike;
 return copyNativeShieldCropExpiry({version:1,worldBoundary:{...cut.boundary,effectiveTime:cut.end},
  polygonId:cut.shield.polygonId,actorId:r.actorId,bodyId:r.bodyId,targetId:r.targetId,attackId,
  strikeTicket:r.worldBoundary.ticket,completionSequence:cut.intent+1,x:r.x,z:r.z,yaw:r.yaw,phase:r.phase});
}
export function matchesShieldCompletionSubmission(value,sequence,boundary){
 return value?.version===1&&value.sequence===sequence&&value.elapsed===boundary.effectiveTime&&sameWorld(value.worldBoundary,boundary);
}
export function completedShieldStrikeMatches(state,wave){
 const cut=wave?.completedShield?.prepared;
 if(cut?.version!==4||state.elapsed!==cut.end||state.raid?.id!==wave.raidId||
    state.raid.animals.length!==1||state.spells.some(spell=>spell.id===cut.shield.spell.id)||
    !state.workers.every(worker=>worker.status==='home'&&!worker.nativeRouteAdmission&&!worker.raidReturn))return false;
 const {reference:r,attackId}=cut.strike,[animal]=state.raid.animals;
 return animal.id==='animal-'+r.actorId&&animal.status==='walking'&&animal.hitApplied&&animal.attackId==='attack-'+attackId&&
   animal.x===r.x&&animal.z===r.z&&animal.heading===r.yaw&&animal.motionPhase===r.phase&&animal.radius===r.radius&&
   state.events.some(event=>event.type==='AnimalLogicalMiss'&&event.reason==='shield-expired'&&
     event.attackId===animal.attackId&&event.targetId==='plant-'+r.targetId&&event.simulationTime===cut.end);
}
export function sameWorkday(a,b){
 try{return JSON.stringify(workdaySource(a))===JSON.stringify(workdaySource(b));}catch{return false;}
}
export function verifiesWorkday(source,boundary,value){
 try{
   const prepared=workdaySource(source);
   return value?.version===1&&sameWorkday(prepared,value.prepared)&&
    sameWorld(boundary,value.acquired)&&
    sameWorld(boundary,{...prepared.boundary,effectiveTime:workdayShieldEnd(prepared)})&&
    (prepared.home?sameHome(prepared.home,value.home):value.home===null)&&
    sameShield(copyNativeShieldWorld(value.shield,4),{...prepared.shield,spell:{...prepared.shield.spell,remaining:0}});
 }catch{return false;}
}
