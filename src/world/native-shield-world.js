import {BALANCE} from '../simulation/balance.js';
import {copyNativeAnimalCropAttestation,copyNativeAnimalCropReference,sameNativeAnimalCropReference} from './native-animal-crop-resource.js';
import {copyNativeWorldBoundary,nativeWorldBoundaryCovers,sameNativeWorldBoundary} from './native-world-boundary.js';

const duration=BALANCE.spells.find(spell=>spell.id==='shield').duration_seconds;


const cropStopIds=['actorId','assignmentSequence','generation','bodyId','targetId','routeTicket'];
const cropStopPose=['x','z','phase','yaw'];
export function copyNativeShieldCropStop(value){
 const worldBoundary=copyNativeWorldBoundary(value?.worldBoundary);
 if(!worldBoundary||value.version!==1||!cropStopIds.every(k=>Number.isSafeInteger(value[k])&&value[k]>0)||
    value.routeTicket>=worldBoundary.ticket||!Number.isSafeInteger(value.slot)||value.slot<0||
    !cropStopPose.every(k=>Number.isFinite(value[k]))||value.phase<0||
    (value.removal===true?typeof value.running!=='boolean':value.removal!==undefined||value.running!==undefined))
   throw Error('Invalid native Shield crop stop');
 return Object.freeze({version:1,worldBoundary,slot:value.slot,...(value.removal?{removal:true,running:value.running}:{}),
  ...Object.fromEntries([...cropStopIds,...cropStopPose].map(k=>[k,value[k]]))});
}
export function sameNativeShieldCropStop(a,b){
 return !!a&&!!b&&a.slot===b.slot&&a.removal===b.removal&&a.running===b.running&&sameNativeWorldBoundary(a.worldBoundary,b.worldBoundary)&&
  [...cropStopIds,...cropStopPose].every(k=>a[k]===b[k]);
}
const cropExpiryFields=['actorId','bodyId','targetId','attackId','strikeTicket','polygonId'];
export function copyNativeShieldCropExpiry(value){
 const worldBoundary=copyNativeWorldBoundary(value?.worldBoundary);
 if(value?.version===2){
  const reference=copyNativeAnimalCropReference(value.reference,value.reference?.kind);
  const {polygonId,revocation,hitAt}=value,previous=reference.worldBoundary;
  if(!worldBoundary||!Number.isSafeInteger(polygonId)||polygonId<1||polygonId>0x7fffffff||
     !Number.isSafeInteger(revocation)||revocation<=reference.sourceControlSequence||
     previous.nativeSession!==worldBoundary.nativeSession||previous.authorityEpoch!==worldBoundary.authorityEpoch||
     previous.ticket>=worldBoundary.ticket||reference.purpose==='retreat'||!Number.isFinite(hitAt)||
     hitAt<previous.effectiveTime||hitAt>=reference.endTime||hitAt>worldBoundary.effectiveTime)
    throw Error('Invalid native Shield expiry during a Guardian interruption');
  return Object.freeze({version:2,worldBoundary,polygonId,revocation,hitAt,reference});
 }
 const completed=value?.completionSequence!==undefined;
 const sequence=completed?value.completionSequence:value?.requestSequence;
 if(!worldBoundary||value.version!==1||!cropExpiryFields.every(k=>Number.isSafeInteger(value[k])&&value[k]>0)||
    value.strikeTicket>=worldBoundary.ticket||value.polygonId>0x7fffffff||!Number.isSafeInteger(sequence)||sequence<1||
    value.purpose!==undefined&&(!completed||value.purpose!=='center')||
    (completed?value.requestSequence!==undefined||!cropStopPose.every(k=>Number.isFinite(value[k]))||value.phase<0:
      cropStopPose.some(k=>value[k]!==undefined)))
   throw Error('Invalid native Shield expiry after a crop strike');
 return Object.freeze({version:1,worldBoundary,...Object.fromEntries(cropExpiryFields.map(k=>[k,value[k]])),
  ...(completed?{completionSequence:sequence,...(value.purpose?{purpose:value.purpose}:{}),
   ...Object.fromEntries(cropStopPose.map(k=>[k,value[k]]))}:{requestSequence:sequence})});
}
export function sameNativeShieldCropExpiry(a,b){
 if(a?.version===2||b?.version===2)return a?.version===2&&b?.version===2&&
  sameNativeWorldBoundary(a.worldBoundary,b.worldBoundary)&&a.polygonId===b.polygonId&&
  a.revocation===b.revocation&&a.hitAt===b.hitAt&&sameNativeAnimalCropReference(a.reference,b.reference);
 return a?.version===1&&b?.version===1&&sameNativeWorldBoundary(a.worldBoundary,b.worldBoundary)&&
  a.requestSequence===b.requestSequence&&a.completionSequence===b.completionSequence&&a.purpose===b.purpose&&
  [...cropExpiryFields,...cropStopPose].every(k=>a[k]===b[k]);
}
export function shieldCropStopFromProposal(resources,source,running){
 const row=resources.routeEffects.rows;
 if(!row.length)return null;
 if(!nativeShieldWorldKind(resources.kind)||resources.retainsNativeAssignments||resources.gateEffects.rows.length||row.length!==26||
    ![source.actorId,source.assignmentSequence,source.routeHandle.slot,source.routeHandle.generation,source.bodyId,0,
     resources.worldBoundary.effectiveTime,0].every((value,i)=>value===row[i]))
   throw Error('Shield route stop differs from its acquired crop');
 return copyNativeShieldCropStop({version:1,worldBoundary:resources.worldBoundary,actorId:row[0],assignmentSequence:row[1],
  ...(resources.kind===4?{removal:true,running}:{}),
  slot:row[2],generation:row[3],bodyId:row[4],x:row[8],z:row[9],phase:row[11],yaw:row[12],targetId:source.targetId,routeTicket:source.worldBoundary.ticket});
}

export function copyRetainedShieldStrike(value,world,strike){
 const boundary=copyNativeWorldBoundary(value?.worldBoundary),previous=copyNativeWorldBoundary(value?.previous);
 const shield=copyNativeShieldWorld(value?.shield,4),proof=copyNativeAnimalCropAttestation(value?.strike,27);
 const ref=proof.reference;
 if(value.version!==1||shield.spell.remaining!==0||ref.purpose||
    !sameNativeWorldBoundary(boundary,world)||!nativeWorldBoundaryCovers(boundary,previous)||
    boundary.ticket<=previous.ticket||!nativeWorldBoundaryCovers(previous,ref.worldBoundary)||
    boundary.effectiveTime>=ref.endTime||!strike||proof.assignmentSequence!==strike.assignmentSequence||
    proof.attackId!==strike.attackId||!sameNativeAnimalCropReference(ref,strike.reference)||
    !sameNativeAnimalCropReference(proof.preparedReference,strike.preparedReference))
   throw Error('Retained Shield strike differs from its acquired removal');
 return Object.freeze({version:1,worldBoundary:boundary,previous,shield,strike:proof});
}
export function nativeShieldWorldKind(kind){return kind===3||kind===4;}

export function copyNativeShieldWorld(value,kind,{proposal=false}={}){
 const spell=value?.spell,id=value?.polygonId;
 if(!nativeShieldWorldKind(kind)||!spell||spell.kind!=='shield'||typeof spell.id!=='string'||!spell.id||
    ![spell.x,spell.z,spell.radius,spell.remaining].every(Number.isFinite)||spell.radius<=0||
    spell.remaining<0||spell.remaining>duration||kind===3&&spell.remaining!==duration||
    (proposal&&kind===3?id!==null:!Number.isInteger(id)||id<=0||id>0x7fffffff))
  throw TypeError('Invalid native shield world declaration');
 return Object.freeze({spell:Object.freeze({id:spell.id,kind:'shield',x:spell.x,z:spell.z,radius:spell.radius,remaining:spell.remaining}),polygonId:id});
}

export function sameNativeShieldWorld(a,b,{addition=false}={}){
 return !!a&&!!b&&(addition||a.polygonId===b.polygonId)&&
  ['id','x','z','radius','remaining'].every(key=>a.spell[key]===b.spell[key]);
}
