import {copyNativeAnimalCropReference,sameNativeAnimalCropReference} from './native-animal-crop-resource.js';

const fields=['actor','body','session','revocation','assignmentSequence','at','hitAt','impactAt','phase','quota','retreat','terminalPhase'];
const transform=value=>Array.isArray(value)&&value.length===10&&value.every(Number.isFinite);

export function copyRecoveredGuardianFall(value,world){
 const {version,actor,body,session,revocation,assignmentSequence,at,hitAt,impactAt,phase,quota,retreat,terminalPhase,pose}=value??{};
 const reference=copyNativeAnimalCropReference(value?.reference,value?.reference?.kind);
 if(version!==1||![actor,body,session,revocation].every(n=>Number.isSafeInteger(n)&&n>0)||
    !Number.isSafeInteger(quota)||quota<0||typeof retreat!=='boolean'||!['falling','rolling','recovering'].includes(phase)||
    ![at,hitAt,impactAt,terminalPhase].every(Number.isFinite)||at<impactAt||impactAt<hitAt||
    hitAt<reference.worldBoundary.effectiveTime||hitAt>=reference.endTime||terminalPhase<reference.phase||
    reference.kind===27&&terminalPhase!==reference.phase||reference.purpose==='retreat'||reference.actorId!==actor||reference.bodyId!==body||
    reference.worldBoundary.nativeSession!==session||!Number.isSafeInteger(assignmentSequence)||
    assignmentSequence<=reference.sourceControlSequence||revocation<=assignmentSequence||!world||world.effectiveTime>at||
    world.authorityEpoch!==reference.worldBoundary.authorityEpoch||world.nativeSession!==session||
    world.ticket<reference.worldBoundary.ticket||world.effectiveTime<reference.worldBoundary.effectiveTime||
    world.ticket===reference.worldBoundary.ticket&&world.effectiveTime!==reference.worldBoundary.effectiveTime||
    pose?.actorId!=='animal-'+actor||pose.active!==true||
    pose.visualTransition!==undefined||!transform(pose.root)||!transform(pose.model)||!Array.isArray(pose.bones)||
    !pose.bones.length||pose.bones.length>128||pose.bones.some(bone=>typeof bone?.name!=='string'||!bone.name||!transform(bone.transform))||
    new Set(pose.bones.map(bone=>bone.name)).size!==pose.bones.length)
  throw Error('Invalid held Guardian fall');
 const bones=pose.bones.map(({name,transform})=>({name,transform:[...transform]}));
 return {version,...Object.fromEntries(fields.map(key=>[key,value[key]])),reference,
  pose:{actorId:pose.actorId,active:true,root:[...pose.root],model:[...pose.model],bones}};
}

export function sameRecoveredGuardianPose(a,b){
 const same=(x,y)=>Array.isArray(x)&&Array.isArray(y)&&x.length===y.length&&x.every((n,i)=>n===y[i]);
 return a?.active===true&&b?.active===true&&a.actorId===b.actorId&&a.visualTransition===undefined&&b.visualTransition===undefined&&
  same(a.root,b.root)&&same(a.model,b.model)&&Array.isArray(a.bones)&&Array.isArray(b.bones)&&a.bones.length===b.bones.length&&
  a.bones.every((bone,i)=>bone?.name===b.bones[i]?.name&&same(bone?.transform,b.bones[i]?.transform));
}

export function sameRecoveredGuardianFall(a,b){
 return a?.version===1&&b?.version===1&&fields.every(key=>a[key]===b[key])&&
  !!a.reference?.worldBoundary&&!!b.reference?.worldBoundary&&sameNativeAnimalCropReference(a.reference,b.reference)&&sameRecoveredGuardianPose(a.pose,b.pose);
}
