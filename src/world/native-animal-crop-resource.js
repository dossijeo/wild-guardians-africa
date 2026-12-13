import {copyNativeWorldBoundary,sameNativeWorldBoundary} from './native-world-boundary.js';
import {copyNativeMotionAges,copyNativePresentationSamples} from './native-presentation-samples.js';
import {ceilFloat32} from '../float32-time.js';

const common=['actorId','bodyId','targetId','centerId','requestSequence','slot','generation','radius','x','z','phase','yaw','targetX','targetZ','centerX','centerZ'];
const strike=['routeTicket','routeAssignment','clip','duration'];
const requestFields=common.filter(key=>key!=='slot'&&key!=='generation');
const restoreFields=['attackId','clip','duration','remaining','requestedAt'];
const id=n=>Number.isSafeInteger(n)&&n>0;
const validTime=n=>Number.isFinite(n)&&n>=0;
// Shared by the live event, Draw and the replacement bootstrap. This
// protocol carries one mechanical sweep. Two distinct leaves would need
// independent motion proofs in the same cut.
export function nativeBarrierRetarget(source,destination){
 if(source?.purpose==='center'&&destination?.purpose==='center')
   return source.kind===27&&source.targetId!==destination.targetId&&
     ['actorId','bodyId','radius'].every(k=>source[k]===destination[k])&&consistentWaveCenters([source,destination]);
 const barrier=q=>q?.purpose==='gate'||q?.purpose==='wall';
 return barrier(source)&&barrier(destination)&&source.kind===27&&
   !(source.purpose==='gate'&&destination.purpose==='gate')&&
   source.targetId!==destination.targetId&&
   ['actorId','bodyId','radius','centerId','centerX','centerZ'].every(k=>source[k]===destination[k]);
}
function validDestination(value,kind){
 if(value.purpose==='retreat')return kind===26&&value.targetId===null&&value.centerId===null&&value.centerX===null&&value.centerZ===null;
 if(value.purpose==='center')return id(value.targetId)&&value.centerId===value.targetId&&
  Number.isFinite(value.centerX)&&Number.isFinite(value.centerZ)&&value.centerX===value.targetX&&value.centerZ===value.targetZ;
 return (value.purpose===undefined||(value.purpose==='gate'||value.purpose==='wall')&&value.targetId!==value.centerId)&&
  id(value.targetId)&&id(value.centerId)&&Number.isFinite(value.centerX)&&Number.isFinite(value.centerZ);
}
const fields=value=>value.restore?requestFields:value.kind===26?common:[...common,...strike];

function copyRestoredStrike(value){
 if(!id(value?.attackId)||!Number.isInteger(value.clip)||value.clip<0||value.clip>3||
    !validTime(value.requestedAt)||!Number.isFinite(value.duration)||!(value.duration>0&&value.duration<=120)||
    !Number.isFinite(value.remaining)||!(value.remaining>0&&value.remaining<=value.duration))
  throw TypeError('Invalid saved animal strike');
 return Object.freeze(Object.fromEntries(restoreFields.map(key=>[key,value[key]])));
}
export const sameRestoredAnimalStrike=(a,b)=>a===b||!!a&&!!b&&restoreFields.every(key=>a[key]===b[key]);
export const nativeAnimalStrikeClipAge=(reference,age)=>reference.restore?
 Math.min(Math.fround(reference.duration),Math.fround(Math.fround(reference.duration-reference.restore.remaining)+age)):
 Math.min(reference.duration,age);

// A resource identifies the escrowed program. Only the release from the
// issuer can associate its prepared ticket with an acquired assignment.
export function copyNativeAnimalCropReference(value,kind){
 if(![26,27].includes(kind)||value?.kind!==kind||value.version!==1)throw TypeError('Invalid native crop resource family');
 const boundary=copyNativeWorldBoundary(value.worldBoundary);
 const restore=value.restore===undefined?null:copyRestoredStrike(value.restore);
 if(!boundary||!validDestination(value,kind)||!['actorId','bodyId','requestSequence','sourceControlSequence'].every(key=>id(value[key]))||
    (!restore&&(!id(value.generation)||!Number.isSafeInteger(value.slot)||value.slot<0||value.slot>0xffffffff||value.generation>0xffffffff))||
    value.sourceControlSequence<value.requestSequence||!Number.isFinite(value.radius)||value.radius<=0||
    !['x','z','yaw','targetX','targetZ'].every(k=>Number.isFinite(value[k]))||!validTime(value.phase)||
    !validTime(value.endTime)||value.endTime<boundary.effectiveTime)throw TypeError('Invalid native crop resource owner');
 if(restore&&(kind!==27||['slot','generation','routeTicket','routeAssignment'].some(key=>value[key]!==undefined)||
    value.clip!==restore.clip||value.duration!==restore.duration||restore.requestedAt>boundary.effectiveTime||
    value.endTime!==boundary.effectiveTime+restore.remaining||value.endTime<=boundary.effectiveTime))
  throw TypeError('Saved animal strike cannot use a route or another clip');
 if(kind===27&&!restore&&(!id(value.routeTicket)||value.routeTicket>=boundary.ticket||!id(value.routeAssignment)||
    value.routeAssignment<=value.requestSequence||value.routeAssignment>value.sourceControlSequence||
    !Number.isInteger(value.clip)||value.clip<0||value.clip>3||!Number.isFinite(value.duration)||value.duration<=0||
    value.endTime!==boundary.effectiveTime+value.duration))throw TypeError('Invalid native strike source');
 return Object.freeze({version:1,kind,worldBoundary:boundary,sourceControlSequence:value.sourceControlSequence,endTime:value.endTime,
  ...(value.purpose?{purpose:value.purpose}:{}),...(restore?{restore,clip:restore.clip,duration:restore.duration}:{}),
  ...Object.fromEntries(fields(value).map(key=>[key,value[key]]))});
}
const sameOwner=(a,b)=>!!a&&!!b&&[26,27].includes(a.kind)&&a.kind===b.kind&&a.purpose===b.purpose&&
 a.worldBoundary.authorityEpoch===b.worldBoundary.authorityEpoch&&a.worldBoundary.nativeSession===b.worldBoundary.nativeSession&&
 sameRestoredAnimalStrike(a.restore,b.restore)&&fields(a).every(key=>a[key]===b[key]);
export const sameNativeAnimalCropReference=(a,b)=>sameOwner(a,b)&&sameNativeWorldBoundary(a.worldBoundary,b.worldBoundary)&&
 a.sourceControlSequence===b.sourceControlSequence&&a.endTime===b.endTime;
export function nativeAnimalCropSuccessor(actual,prepared){
 return sameOwner(actual,prepared)&&actual.worldBoundary.ticket>=prepared.worldBoundary.ticket&&
  actual.worldBoundary.effectiveTime>=prepared.worldBoundary.effectiveTime&&actual.sourceControlSequence>=prepared.sourceControlSequence&&
  ceilFloat32(actual.endTime-actual.worldBoundary.effectiveTime)===ceilFloat32(prepared.endTime-prepared.worldBoundary.effectiveTime)&&
  (actual.worldBoundary.ticket!==prepared.worldBoundary.ticket||sameNativeAnimalCropReference(actual,prepared));
}
export function copyNativeAnimalCropAttestation(value,kind){
 const reference=copyNativeAnimalCropReference(value?.reference,kind),preparedReference=copyNativeAnimalCropReference(value?.preparedReference,kind);
 if(value.version!==1||!nativeAnimalCropSuccessor(reference,preparedReference)||!id(value.assignmentSequence)||
    value.assignmentSequence<=reference.sourceControlSequence||
    (kind===27?!id(value.attackId)||reference.restore&&reference.restore.attackId!==value.attackId:value.attackId!==undefined))
  throw TypeError('Native crop acquisition is unrelated to its prepared resource');
 return Object.freeze({version:1,reference,preparedReference,assignmentSequence:value.assignmentSequence,...(kind===27?{attackId:value.attackId}:{})});
}
export function copyNativeAnimalCropProposal(value,kind){
 const reference=copyNativeAnimalCropReference(value?.reference,kind);
 const expected=kind===26?'native-animal-crop-route-proposal':'native-animal-crop-strike-proposal';
 if(value.kind!==expected||value.version!==1||value.authorizedAutonomy!==false||
    !sameNativeWorldBoundary(value.worldBoundary,reference.worldBoundary))throw TypeError('Invalid native crop preparation');
 const base={kind:expected,version:1,worldBoundary:reference.worldBoundary,reference,authorizedAutonomy:false};
 if(kind===27)return Object.freeze(base);
 const rows=copyNativePresentationSamples(value);
 const motionAges=copyNativeMotionAges(value,rows);
 if(value.startTime!==reference.worldBoundary.effectiveTime||value.endTime!==reference.endTime||
    value.motionMode!=='animal'||value.motionFlags!==0||value.radius!==reference.radius||!Number.isSafeInteger(value.profile)||value.profile<0||
    rows[1]!==reference.x||rows[2]!==reference.z||rows[4]!==reference.phase||rows.at(-9)!==1||
    reference.purpose==='retreat'&&(rows.at(-15)!==Math.fround(reference.targetX)||rows.at(-14)!==Math.fround(reference.targetZ))||
    !Array.isArray(value.gates)||value.gates.length)throw TypeError('Native crop route program lost its source or arrival');
 return Object.freeze({...base,startTime:value.startTime,endTime:value.endTime,rowWidth:16,rows,motionFlags:0,
   radius:value.radius,profile:value.profile,motionMode:'animal',...(motionAges?{motionAges}:{}),gates:Object.freeze([])});
}

export function copyPendingAnimalCrop(value){
 if(value?.version!==1||!value.authorityEpoch||typeof value.authorityEpoch!=='string'||!id(value.nativeSession)||
    !validDestination(value,26)||!['actorId','bodyId','requestSequence'].every(key=>id(value[key]))||
    !['x','z','yaw','targetX','targetZ','radius','phase'].every(key=>Number.isFinite(value[key]))||value.phase<0||value.radius<=0)
   throw TypeError('Invalid resting crop request');
 const restore=value.restore===undefined?null:copyRestoredStrike(value.restore);
 if(restore&&!validDestination(value,27))throw TypeError('A restored strike requires a crop or center destination');
 const impact=value.restoredWorkerImpact;
 const nextHome=impact?.nextHome;
 const hits=impact?.confirmedCenterHits;
 if(impact!==undefined&&(!impact||![1,2,3].includes(impact.version)||
    Object.keys(impact).length!==(impact.version===3?10+Number(impact.restoredHomeAt!==undefined):impact.version===2?7:6)||value.purpose!=='center'||
    (impact.version===3?!Number.isInteger(hits)||hits<0||hits>2||hits>0&&!restore:hits!==undefined)||
    (impact.version>=2?(!nextHome||Object.keys(nextHome).length!==4||!id(nextHome.villageId)||
      ![nextHome.x,nextHome.z].every(Number.isFinite)||!Number.isSafeInteger(nextHome.profile)||nextHome.profile<0):nextHome!==undefined)||
    impact.version===3&&(!Number.isFinite(impact.fallEnd)||!Number.isFinite(impact.getUpEnd)||impact.fallEnd<=impact.at||
      impact.getUpEnd-impact.fallEnd<.5||impact.getUpEnd-impact.fallEnd>5)||
    impact.restoredHomeAt!==undefined&&(impact.version!==3||hits!==2||!restore||
      !Number.isFinite(impact.restoredHomeAt)||impact.restoredHomeAt<impact.getUpEnd||
      impact.restoredHomeAt-impact.getUpEnd>.020000001||impact.restoredHomeAt>restore.requestedAt)||
    ![impact.actorId,impact.bodyId,impact.spawn,impact.hit].every(id)||impact.hit!==impact.spawn+1||
    impact.actorId===value.actorId||impact.bodyId===value.bodyId||!Number.isFinite(impact.at)||impact.at<0))
   throw TypeError('Invalid restored worker impact source');
 return Object.freeze({version:1,authorityEpoch:value.authorityEpoch,nativeSession:value.nativeSession,
   ...(value.purpose?{purpose:value.purpose}:{}),...(restore?{restore}:{}),
   ...(impact?{restoredWorkerImpact:Object.freeze({...impact,...(nextHome?{nextHome:Object.freeze({...nextHome})}:{})})}:{}),
   ...Object.fromEntries(requestFields.map(key=>[key,value[key]]))});
}
// Before the animal reaches its service point it can only retain a
// moving corridor through Fall. Subsequent strikes hold the point. They
// either finish with a substep to spare or cover the exact GetUp exit.
export function nativeRecoveryStrikeWindow({start,end},fallEnd,getUpEnd,stationary,home){
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)return false;
 if(!stationary)return !home&&end<fallEnd;
 return start<getUpEnd&&(!home&&end+.021<getUpEnd||end>getUpEnd&&end-start<=5);
}
export function samePendingAnimalCrop(a,b){
 if(!a||!b)return !a&&!b;
 try{return JSON.stringify(copyPendingAnimalCrop(a))===JSON.stringify(copyPendingAnimalCrop(b));}
 catch{return false;}
}
function copyWaveWaitingBodies(rows,requests,cut=null,recovery=false){
 const actors=new Set(requests.map(q=>q.actorId)),bodies=new Set(requests.map(q=>q.bodyId));
 return Object.freeze(rows.map(row=>{
  const {actorId,bodyId,x,z,radius,yaw,phase,exitX,exitZ,at,since,quota,loss}=row??{};
  if(!id(actorId)||!id(bodyId)||actors.has(actorId)||bodies.has(bodyId)||
     ![x,z,radius,yaw,phase,exitX,exitZ].every(Number.isFinite)||radius<=0||radius>2||phase<0||
     (cut===null?at!==undefined:!validTime(at)||at>cut)||
     (loss===undefined?cut!==null&&phase!==0:cut===null||!id(loss?.eventSequence)||loss.at!==at)||
     (recovery?(!validTime(since)||since<at||since>cut||!id(quota)):since!==undefined||quota!==undefined))
    throw Error('Crop wave has an invalid waiting body');
  actors.add(actorId);bodies.add(bodyId);
  return Object.freeze({actorId,bodyId,x,z,radius,yaw,phase,exitX,exitZ,...(cut===null?{}:{at}),...(recovery?{since,quota}:{}),
   ...(loss?{loss:Object.freeze({eventSequence:loss.eventSequence,at:loss.at})}:{})});
 }));
}
// Center attacks share sites by identity. The native registry checks the
// actual structures. Reject any disagreement within one publication here.
export function consistentWaveCenters(rows){
 const centers=new Map(),positions=new Set(),other=new Set();
 for(const q of rows){
   if(q.purpose==='retreat')continue;
   if(q.purpose!=='center'&&q.targetId!=null)other.add(q.targetId);
   const prior=centers.get(q.centerId);
   if(prior){
     if(prior.centerX!==q.centerX||prior.centerZ!==q.centerZ)return false;
     continue;
   }
   const key=q.centerX+','+q.centerZ;
   if(positions.has(key))return false;
   centers.set(q.centerId,q);positions.add(key);
 }
 for(const target of other)if(centers.has(target))return false;
 return true;
}
export function copyAnimalWaveWaiters(value,requests,cut,{recovery=false}={}){
 const {raidSpawnSequence,bodies}=value??{};
 if(!validTime(cut)||!id(raidSpawnSequence)||!Array.isArray(bodies)||!bodies.length||bodies.length+requests.length>64||
    bodies.some(row=>row?.loss?.eventSequence<=raidSpawnSequence))throw Error('Saved wave has an invalid waiting origin');
 return Object.freeze({raidSpawnSequence,bodies:copyWaveWaitingBodies(bodies,requests,cut,recovery)});
}
export function copyAnimalWaveWaiting(value,requests,cut,options){
 const {centerId,centerX,centerZ}=value??{};
 if(!id(centerId)||![centerX,centerZ].every(Number.isFinite)||
    !consistentWaveCenters([...requests,{centerId,centerX,centerZ}]))throw Error('Saved wave has an invalid waiting origin');
 const {raidSpawnSequence,bodies}=copyAnimalWaveWaiters(value,requests,cut,options);
 return Object.freeze({raidSpawnSequence,centerId,centerX,centerZ,bodies});
}
export function copyPendingAnimalCropCohort(value,{authorityEpoch,nativeSession,sequence,effectiveTime,hasWaitingMembers=false,liveWave=false}){
 const {version,at,requests,waiting,raidSpawnSequence}=value??{},cold=version===2;
 if(![1,2].includes(version)||(cold?!validTime(at)||at!==effectiveTime:at!==undefined)||
    waiting!==undefined&&(!cold||!Array.isArray(waiting?.bodies)||waiting.bodies.length===0)||
    raidSpawnSequence!==undefined&&(!cold||!id(raidSpawnSequence)||waiting!==undefined)||
    !id(nativeSession)||!Array.isArray(requests)||(!id(sequence)&&!(waiting&&requests.length===0&&sequence===0))||
    requests.length<(waiting?0:cold||hasWaitingMembers||liveWave?1:2)||requests.length+(waiting?.bodies.length??0)>64)
   throw TypeError('Invalid pending crop cohort');
 const actors=new Set(),bodies=new Set(),targets=new Set(),sources=new Set(),attacks=new Set();
 const copies=[];
 for(const request of requests){
   const q=copyPendingAnimalCrop(request);
   const barrier=q.purpose==='gate'||q.purpose==='wall';
   const exclusive=!q.purpose||barrier;
   if(q.authorityEpoch!==authorityEpoch||q.nativeSession!==nativeSession||q.requestSequence>sequence||
      (q.purpose!==undefined&&!(cold&&q.purpose==='retreat'||(cold||liveWave)&&(q.purpose==='center'||barrier)))||
      (q.restore&&(!cold||q.restore.requestedAt!==at||attacks.has(q.restore.attackId)))||
      q.restoredWorkerImpact||request.previousStrike!==undefined||request.previousShieldCrop!==undefined||
      actors.has(q.actorId)||bodies.has(q.bodyId)||exclusive&&targets.has(q.targetId)||sources.has(q.requestSequence))
     throw Error('Pending crop cohort has another or duplicate owner');
   actors.add(q.actorId);bodies.add(q.bodyId);if(exclusive)targets.add(q.targetId);sources.add(q.requestSequence);
   if(q.restore)attacks.add(q.restore.attackId);
   copies.push(q);
 }
 if((cold||liveWave)&&!consistentWaveCenters(copies))
   throw Error((cold?'Saved':'Live')+' wave has another center at the same site or a conflicting identity');
 const held=waiting&&copyAnimalWaveWaiting(waiting,copies,at);
 return Object.freeze({version,...(cold?{at}:{}),requests:Object.freeze(copies),...(held?{waiting:held}:{}),
  ...(raidSpawnSequence?{raidSpawnSequence}:{})});
}
export function copyLiveAnimalWaveBirth(source,context){
 const {version,at,raidSpawnSequence,requests,waiting=[],waitingCenter}=source??{};
 if(version!==1||!validTime(at)||at!==context.effectiveTime||!id(raidSpawnSequence)||!Array.isArray(waiting)||
    !Array.isArray(requests)||requests.length+waiting.length>64)throw TypeError('Invalid live crop wave birth');
 if(!requests.length){
  if(!id(context.nativeSession)||!id(context.sequence)||!waiting.length||waiting.some(row=>row?.phase!==0))
   throw TypeError('Invalid stationary crop wave birth');
  const center=waitingCenter===undefined?null:copyWaitingCenter(waitingCenter);
  return Object.freeze({version,at,raidSpawnSequence,requests:Object.freeze([]),waiting:copyWaveWaitingBodies(waiting,requests),
   ...(center?{waitingCenter:center}:{})});
 }
 if(waitingCenter!==undefined)throw TypeError('Live crop requests already name their center');
 const cohort=copyPendingAnimalCropCohort({version,requests},{...context,hasWaitingMembers:waiting.length>0,liveWave:true});
 const standing=copyWaveWaitingBodies(waiting,cohort.requests);
 return Object.freeze({...cohort,at,raidSpawnSequence,...(standing.length?{waiting:standing}:{})});
}
function copyWaitingCenter(value){
 const {centerId,centerX,centerZ}=value??{};
 if(!id(centerId)||!Number.isFinite(centerX)||!Number.isFinite(centerZ))throw TypeError('Invalid waiting crop wave center');
 return Object.freeze({centerId,centerX,centerZ});
}
export function animalCropMatchesRequest(r,q){
 return !!q&&r.purpose===q.purpose&&r.worldBoundary.authorityEpoch===q.authorityEpoch&&r.worldBoundary.nativeSession===q.nativeSession&&
   sameRestoredAnimalStrike(r.restore,q.restore)&&requestFields.every(key=>r[key]===q[key]);
}
