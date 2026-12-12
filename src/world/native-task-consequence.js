import {copyNativeWorldBoundary,sameNativeWorldBoundary} from './native-world-boundary.js';
import {copyNativeTaskActionAttestation,sameNativeTaskActionAttestation} from './native-task-action-attestation.js';
import {nativeTaskActionActor} from './native-task-action-presentation.js';
import {copyNativePresentationSamples} from './native-presentation-samples.js';
import {copyNativeGatePresentation} from './native-gate-presentation.js';
import {nativeMotionPresentationMatches} from './native-motion-presentation-match.js';
import {floorFloat32} from '../float32-time.js';
import {sameNativeRouteReference} from './native-route-reference.js';
import {nativeEntityNumericId} from './native-entity-id.js';
import {centerDeliveryPoint,matchesCenterDeliveryPoint} from './centers.js';
import {PROFILES} from '../simulation/workforce.js';
import {WORKER_SPATIAL_PROFILE} from './wild-engine/spatial-movement-profiles.js';

const id=n=>Number.isSafeInteger(n)&&n>0;
const sameHandle=(a,b)=>!!a&&!!b&&['authorityEpoch','session','slot','generation'].every(k=>a[k]===b[k]);
const sourceKeys=['actorId','bodyId','crateId','centerId'];
const requestKeys=[...sourceKeys,'plantId','nativeSession','requestSequence','requestedAt','authorityEpoch','profile','workerProfile','bodyFlags'];
const poseKeys=['x','z','yaw','radius','runPhase','walkPhase','carryPhase','runRemaining'];
const pointKeys=['x','z'];
const finite=n=>Number.isFinite(n)&&Number.isFinite(Math.fround(n));
export function copyRestoredDeliveryRequest(value){
 const pose=value?.pose,destination=value?.destination;
 if(value?.kind!=='native-restored-delivery-request'||value.version!==1||
    [...sourceKeys,'nativeSession','requestSequence'].some(k=>!id(value[k]))||!(value.plantId===0||id(value.plantId))||
    typeof value.authorityEpoch!=='string'||!value.authorityEpoch||value.authorityEpoch.length>256||
    !finite(value.requestedAt)||value.requestedAt<0||value.profile!==WORKER_SPATIAL_PROFILE.index||!Number.isInteger(value.workerProfile)||!PROFILES[value.workerProfile]||
    !Number.isSafeInteger(value.bodyFlags)||value.bodyFlags<0||value.bodyFlags>0x7fffffff||!(value.bodyFlags&1)||(value.bodyFlags&2)||
    !pose||poseKeys.some(k=>!finite(pose[k]))||pose.radius<=0||pose.radius>2||poseKeys.slice(4).some(k=>pose[k]<0)||
    !destination||pointKeys.some(k=>!finite(destination[k])))throw TypeError('Invalid restored delivery request');
 return Object.freeze({kind:value.kind,version:1,...Object.fromEntries(requestKeys.map(k=>[k,value[k]])),
  pose:Object.freeze(Object.fromEntries(poseKeys.map(k=>[k,pose[k]]))),destination:Object.freeze({x:destination.x,z:destination.z})});
}
export const sameRestoredDeliveryRequest=(a,b)=>!!a&&!!b&&requestKeys.every(k=>a[k]===b[k])&&
  poseKeys.every(k=>a.pose[k]===b.pose[k])&&pointKeys.every(k=>a.destination[k]===b.destination[k]);

// The checkpoint contains the original cargo and its semantic destination. A
// new session may acquire motion from that pose without repeating Harvest.
export function restoredDeliveryState(state,worker){
 const crate=state.crates.find(c=>c.id===worker.crateId),center=state.structures.find(c=>c.id===worker.centerId);
 const plant=crate?.sourcePlantId&&state.plants.find(p=>p.id===crate.sourcePlantId),delivery=worker.nativeDelivery,approach=worker.deliveryApproach;
 const source=crate?.sourcePlantId===undefined?delivery?.pickupOrigin:plant;
 const pose={x:worker.x,z:worker.z,yaw:worker.heading,runPhase:worker.runPhase,walkPhase:worker.walkPhase,
  carryPhase:worker.carryPhase,runRemaining:worker.runRemaining};
 const workerProfile=PROFILES.findIndex(p=>p.id===worker.profile);
 if(worker.status!=='carrying'||!['native-delivery','pending-delivery-resources'].includes(worker.nativeRouteAdmission)||
    worker.taskId||worker.nativeTaskAction!==undefined||!Array.isArray(worker.path)||worker.path.length||
    worker.running!==false||typeof worker.gateWaiting!=='boolean'||worker.incapacitated||worker.recovery||worker.recoveryExitRemaining||worker.fallRemaining||
    state.tasks.some(task=>task.workerId===worker.id||task.targetId===worker.crateId)||workerProfile<0||
    !Object.values(pose).every(finite)||poseKeys.slice(4).some(k=>pose[k]<0)||
    !crate||crate.delivered!==false||crate.carrierId!==worker.id||crate.centerId!==worker.centerId||
    crate.x!==pose.x||crate.z!==pose.z||!source||!pointKeys.every(k=>finite(source[k]))||
    (crate.sourcePlantId!==undefined?plant.alive!==false||plant.species!==crate.species||delivery?.pickupOrigin!==undefined:plant)||
    center?.kind!=='center'||center.status!=='intact'||Object.hasOwn(state.ledger.entries,`deliver:${crate.id}`)||
    delivery?.version!==1||delivery.crateId!==crate.id||delivery.centerId!==center.id||
    approach?.crateId!==crate.id||approach.centerId!==center.id)throw Error('Invalid saved native delivery');
 if(!matchesCenterDeliveryPoint(approach,centerDeliveryPoint(center,source,state),center,state))
  throw Error('Saved delivery destination differs from its center');
 const destination={x:approach.x,z:approach.z};
 const facts={actorId:nativeEntityNumericId(worker.id),crateId:nativeEntityNumericId(crate.id),centerId:nativeEntityNumericId(center.id),
  plantId:plant?nativeEntityNumericId(plant.id):0,workerProfile,pose,destination};
 if(['actorId','crateId','centerId'].some(k=>!id(facts[k])))throw Error('Invalid saved delivery identity');
 return facts;
}
export function restoredDeliveryPublicationMatches(state,worker,request){
 try{
  const f=restoredDeliveryState(state,worker);
  return worker.nativeRouteAdmission==='pending-delivery-resources'&&state.elapsed>=request.requestedAt&&
   ['actorId','crateId','centerId','plantId','workerProfile'].every(k=>f[k]===request[k])&&
   poseKeys.every(k=>k==='radius'||f.pose[k]===request.pose[k])&&pointKeys.every(k=>f.destination[k]===request.destination[k]);
 }catch{return false;}
}

export const nativeConsequencePlantId=r=>r.sourceRestore?.plantId??r.sourcePlantId??r.sourceAction.reference.request.targetId;
export function nativeConsequenceCratePlantMatches(r,crate){
 const plant=nativeConsequencePlantId(r);
 return !!crate&&crate.sourcePlantId===(plant?`plant-${plant}`:undefined);
}
export function nativeTaskCratePickupMatches(reference,crate){
 const action=reference.sourceAction?.reference;
 return action?.request.actionKind==='crate'&&crate?.id===`crate-${reference.crateId}`&&
   !crate.carrierId&&crate.delivered===false&&nativeConsequenceCratePlantMatches(reference,crate)&&
   Math.fround(crate.x)===action.origin.x&&Math.fround(crate.z)===action.origin.z;
}
export const nativeConsequenceBodyRadius=r=>r.sourceRestore?.pose.radius??r.sourceAction.reference.radius;
const canonicalReferences=new WeakSet(); // Validated immutable values, never execution permissions.
export function copyNativeTaskConsequenceReference(value){
 if(canonicalReferences.has(value))return value;
 if(value?.kind!=='native-task-consequence-reference'||value.version!==1)throw TypeError('Invalid native task consequence reference');
 if((value.sourceAction===undefined)===(value.sourceRestore===undefined))throw TypeError('Native consequence needs one source');
 const worldBoundary=copyNativeWorldBoundary(value.worldBoundary),h=value.expectedRouteHandle;
 const sourceRestore=value.sourceRestore===undefined?null:copyRestoredDeliveryRequest(value.sourceRestore);
 const sourceAction=sourceRestore?null:copyNativeTaskActionAttestation(value.sourceAction),q=sourceAction?.reference.request;
 const sourceBoundary=sourceAction?.reference.worldBoundary??sourceRestore;
 const pickup=q?.actionKind==='crate';
 const sourceMatches=sourceRestore?sourceKeys.every(k=>value[k]===sourceRestore[k])&&pointKeys.every(k=>value.destination?.[k]===sourceRestore.destination[k]):
  value.actorId===nativeTaskActionActor(q)&&value.bodyId===q.bodyId&&(q.actionKind==='harvest'||pickup&&q.targetId===value.crateId);
 if(!worldBoundary||sourceKeys.some(k=>!id(value[k]))||!sourceMatches||
    (pickup?!(value.sourcePlantId===0||id(value.sourcePlantId)):value.sourcePlantId!==undefined)||
    worldBoundary.authorityEpoch!==sourceBoundary.authorityEpoch||worldBoundary.nativeSession!==sourceBoundary.nativeSession||worldBoundary.effectiveTime<(sourceRestore?.requestedAt??sourceAction.reference.endTime)||
    !id(value.sourceControlSequence)||value.sourceControlSequence<(sourceRestore?.requestSequence??sourceAction.actionSequence)||!Number.isFinite(value.endTime)||value.endTime<worldBoundary.effectiveTime||
    ![value.destination?.x,value.destination?.z].every(n=>Number.isFinite(n)&&Number.isFinite(Math.fround(n)))||
    h?.authorityEpoch!==worldBoundary.authorityEpoch||h.session!==worldBoundary.nativeSession||!Number.isSafeInteger(h.slot)||h.slot<0||h.slot>0xffffffff||!id(h.generation)||h.generation>0xffffffff)throw TypeError('Invalid native consequence source, destination or boundary');
 const reference=Object.freeze({kind:value.kind,version:1,...Object.fromEntries(sourceKeys.map(k=>[k,value[k]])),...(sourceRestore?{sourceRestore}:{sourceAction}),...(pickup?{sourcePlantId:value.sourcePlantId}:{}),destination:Object.freeze({x:value.destination.x,z:value.destination.z}),sourceControlSequence:value.sourceControlSequence,endTime:value.endTime,
  expectedRouteHandle:Object.freeze({authorityEpoch:h.authorityEpoch,session:h.session,slot:h.slot,generation:h.generation}),worldBoundary});
 canonicalReferences.add(reference);return reference;
}
const sameSource=(a,b)=>!!a&&!!b&&a.sourcePlantId===b.sourcePlantId&&sourceKeys.every(k=>a[k]===b[k])&&
 (a.sourceRestore?sameRestoredDeliveryRequest(a.sourceRestore,b.sourceRestore):!b.sourceRestore&&sameNativeTaskActionAttestation(a.sourceAction,b.sourceAction))&&
 a.destination.x===b.destination.x&&a.destination.z===b.destination.z&&sameHandle(a.expectedRouteHandle,b.expectedRouteHandle);
export const sameNativeTaskConsequenceReference=(a,b)=>sameSource(a,b)&&a.sourceControlSequence===b.sourceControlSequence&&a.endTime===b.endTime&&sameNativeWorldBoundary(a.worldBoundary,b.worldBoundary);
export const nativeTaskConsequenceSuccessor=(a,b)=>sameSource(a,b)&&b.worldBoundary.ticket>a.worldBoundary.ticket&&b.worldBoundary.effectiveTime>=a.worldBoundary.effectiveTime&&b.sourceControlSequence>=a.sourceControlSequence;
export function nativeTaskConsequenceReferenceCovered(reference,boundary){const w=reference.worldBoundary;return !!boundary&&w.authorityEpoch===boundary.authorityEpoch&&w.nativeSession===boundary.nativeSession&&boundary.ticket>=w.ticket&&boundary.effectiveTime>=w.effectiveTime;}
export function nativeTaskConsequenceReferenceFromProposal(value){
 const b=copyNativeWorldBoundary(value?.worldBoundary),t=value?.ticket;
 if(value?.kind!=='native-task-consequence-proposal'||value.version!==1||value.authorizedAutonomy!==false||value.authorizedConsequences!==false||!b||value.startTime!==b.effectiveTime||t?.kind!=='native-task-consequence-proposal-ticket'||t.authorityEpoch!==b.authorityEpoch||t.session!==b.nativeSession||t.ticket!==b.ticket||['nativeRoute','nativeStart','nativeResume','sourceResumeHandle','sourceRequestHandle','assignmentSequence'].some(k=>value[k]!==undefined))throw TypeError('Invalid native consequence proposal identity');
 return copyNativeTaskConsequenceReference({...value,kind:'native-task-consequence-reference'});
}
export function copyNativeTaskConsequenceProposal(value){
 const nativeConsequence=nativeTaskConsequenceReferenceFromProposal(value),{worldBoundary}=nativeConsequence;
 if(value.nativeConsequence!==undefined&&!sameNativeTaskConsequenceReference(value.nativeConsequence,nativeConsequence)||value.motionMode!=='worker'||!Number.isSafeInteger(value.profile)||value.profile<0||value.motionFlags!==8||!Number.isFinite(value.radius)||value.radius<=0||
    ![value.origin?.x,value.origin?.z].every(Number.isFinite)||!['distance','speed','runDistance','runSpeed','runBudget'].every(k=>Number.isFinite(value[k])&&value[k]>=0)||!(value.points instanceof Float32Array)||value.points.length<2||value.points.length%2||value.points.length>8192||!value.points.every(Number.isFinite)||!Array.isArray(value.gates)||value.gates.length>1024)throw TypeError('Invalid native consequence motion');
 const rows=copyNativePresentationSamples(value),gates=value.gates.map(g=>copyNativeGatePresentation(g,{worldBoundary,startTime:value.startTime,endTime:value.endTime}));
 if(rows[1]!==value.origin.x||rows[2]!==value.origin.z||new Set(gates.map(g=>g.gateId)).size!==gates.length)throw TypeError('Invalid native consequence origin or gates');
 const {sourceRestore,sourceAction}=nativeConsequence;
 if(sourceRestore){const p=sourceRestore.pose;
  // The row supplies the right-hand travel heading. The saved source owns
  // the age-zero heading, including when a new corridor leaves it at an angle.
  if(sourceRestore.profile!==value.profile||p.radius!==value.radius||
     [p.x,p.z,p.runPhase,p.walkPhase,p.carryPhase,p.runRemaining].some((field,i)=>field!==rows[[1,2,8,9,10,13][i]])||
     value.distance===0&&p.yaw!==rows[5])throw TypeError('Restored delivery motion differs from its saved pose');
 }
 return Object.freeze({kind:value.kind,version:1,ticket:Object.freeze({...value.ticket}),worldBoundary,nativeConsequence,...Object.fromEntries(sourceKeys.map(k=>[k,nativeConsequence[k]])),...(sourceRestore?{sourceRestore}:{sourceAction}),...(nativeConsequence.sourcePlantId!==undefined?{sourcePlantId:nativeConsequence.sourcePlantId}:{}),destination:nativeConsequence.destination,expectedRouteHandle:nativeConsequence.expectedRouteHandle,sourceControlSequence:nativeConsequence.sourceControlSequence,
  profile:value.profile,motionFlags:8,radius:value.radius,origin:Object.freeze({x:value.origin.x,z:value.origin.z}),startTime:value.startTime,endTime:value.endTime,distance:value.distance,speed:value.speed,runDistance:value.runDistance,runSpeed:value.runSpeed,runBudget:value.runBudget,motionMode:'worker',rowWidth:16,rows,points:value.points.slice(),gates:Object.freeze(gates),authorizedAutonomy:false,authorizedConsequences:false});
}
export function copyNativeTaskConsequenceAttestation(value){
 if(value?.kind!=='native-task-consequence-attestation'||value.version!==1||value.projectionVersion!==1)throw TypeError('Invalid native consequence attestation');
 const reference=copyNativeTaskConsequenceReference(value.reference),preparedReference=copyNativeTaskConsequenceReference(value.preparedReference),assignmentSequence=value.assignmentSequence,gateIds=value.gateIds;
 if(!id(assignmentSequence)||assignmentSequence<=reference.sourceControlSequence||!sameSource(reference,preparedReference)||reference.worldBoundary.ticket<preparedReference.worldBoundary.ticket||reference.worldBoundary.effectiveTime<preparedReference.worldBoundary.effectiveTime||reference.sourceControlSequence<preparedReference.sourceControlSequence||
    floorFloat32(reference.endTime-reference.worldBoundary.effectiveTime)!==floorFloat32(preparedReference.endTime-preparedReference.worldBoundary.effectiveTime)||!Array.isArray(gateIds)||gateIds.length>1024||gateIds.some(n=>!id(n))||new Set(gateIds).size!==gateIds.length)throw TypeError('Native consequence differs from its prepared source');
 return Object.freeze({kind:value.kind,version:1,projectionVersion:1,reference,preparedReference,assignmentSequence,gateIds:Object.freeze([...gateIds])});
}
export const nativeTaskConsequenceAttestationCovers=(proof,reference)=>sameNativeTaskConsequenceReference(proof?.reference,reference)||sameNativeTaskConsequenceReference(proof?.preparedReference,reference);
export function nativeDeliveryProjectionMatches(execution,worker,crate,center,at){
 const proof=execution?.binding,r=proof?.reference,delivery=worker?.nativeDelivery,approach=worker?.deliveryApproach;
 return !!r&&!!worker&&!!crate&&!!center&&execution.kind==='native-delivery-execution'&&!execution.arrived&&
   execution.executedThrough===at&&at>=r.worldBoundary.effectiveTime&&at<r.endTime&&
   sourceKeys.every(key=>execution[key]===r[key])&&
   sameNativeRouteReference(execution.nativeRoute,{actorId:r.actorId,assignmentSequence:proof.assignmentSequence,routeHandle:r.expectedRouteHandle})&&
   worker.id===`worker-${r.actorId}`&&worker.status==='carrying'&&worker.nativeRouteAdmission==='native-delivery'&&
   !worker.taskId&&!worker.incapacitated&&!worker.recovery&&!worker.recoveryExitRemaining&&!worker.fallRemaining&&
   worker.crateId===crate.id&&crate.id===`crate-${r.crateId}`&&crate.carrierId===worker.id&&crate.delivered===false&&
   nativeConsequenceCratePlantMatches(r,crate)&&
   center.id===`structure-${r.centerId}`&&center.status==='intact'&&worker.centerId===center.id&&
   delivery?.version===1&&delivery.crateId===crate.id&&delivery.centerId===center.id&&
   approach?.crateId===crate.id&&approach.centerId===center.id&&approach.x===r.destination.x&&approach.z===r.destination.z&&
   crate.x===worker.x&&crate.z===worker.z&&worker.heading===execution.yaw&&worker.running===false&&
   worker.gateWaiting===(execution.currentSpeed===0)&&Array.isArray(worker.path)&&worker.path.length===0&&
   ['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>worker[key]===execution[key]);
}
export function nativeTaskConsequencePresentationMatches(prepared,actual,value){
 const b=copyNativeTaskConsequenceAttestation(value),r=b.reference,route=actual?.nativeRoute;
 return sameNativeTaskConsequenceReference(b.preparedReference,prepared.nativeConsequence)&&route?.actorId===r.actorId&&route.assignmentSequence===b.assignmentSequence&&sameHandle(route.routeHandle,r.expectedRouteHandle)&&actual.startTime===r.worldBoundary.effectiveTime&&actual.endTime===r.endTime&&nativeMotionPresentationMatches(prepared,actual,b.gateIds);
}
