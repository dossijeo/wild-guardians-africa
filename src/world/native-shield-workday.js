import {copyNativeWorldBoundary,sameNativeWorldBoundary as sameWorld} from './native-world-boundary.js';
import {copyNativeShieldWorld,sameNativeShieldWorld as sameShield} from './native-shield-world.js';
import {copyNativeHomeRequestReference,sameNativeHomeRequestReference as sameHome,nativeHomeRequestContinuesIdleCycle} from './native-home-request-reference.js';
import {copyNativeIdleCycleAttestation} from './native-idle-cycle.js';

export function workdaySource(value){
 const boundary=copyNativeWorldBoundary(value?.boundary),previous=copyNativeWorldBoundary(value?.previous);
 const home=copyNativeHomeRequestReference(value?.home);
 const shield=copyNativeShieldWorld(value?.shield,4,{proposal:true});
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
export function sameWorkday(a,b){
 try{return JSON.stringify(workdaySource(a))===JSON.stringify(workdaySource(b));}catch{return false;}
}
export function verifiesWorkday(source,boundary,value){
 try{
   const prepared=workdaySource(source);
   return value?.version===1&&sameWorkday(prepared,value.prepared)&&
    sameWorld(boundary,value.acquired)&&
    sameWorld(boundary,{...prepared.boundary,effectiveTime:prepared.home.requestedAt})&&
    sameHome(prepared.home,value.home)&&
    sameShield(copyNativeShieldWorld(value.shield,4),{...prepared.shield,spell:{...prepared.shield.spell,remaining:0}});
 }catch{return false;}
}
