import {floorFloat32} from '../float32-time.js';
import {copyNativeFarmArrivalHeldExecution,copyNativeFarmArrivalRouteAttestation,copyNativeFarmArrivalRouteProposal,sameNativeFarmArrivalRouteReference} from './native-farm-arrival-route.js';
import {copyNativeIdleStrollAttestation,copyNativeIdleStrollProposal,sameNativeIdleStrollReference} from './native-idle-stroll.js';
import {copyNativeTaskRequestReference} from './native-task-request-reference.js';
import {copyNativeSuspendedBodyReference,sameNativeSuspendedBodyReference} from './native-suspended-body-reference.js';
import {copyNativeWorldBoundary,nativeWorldBoundaryCovers,sameNativeWorldBoundary} from './native-world-boundary.js';
import {copyNativeBarrierAdditionAttestation} from './native-barrier-addition.js';
import {nativeFarmArrivalStopCodec,nativeIdleStrollStopCodec,nativeStoppedGateClockMatches,nativeStoppedPoseRows,NATIVE_STOP_POSE_FIELDS} from './native-worker-route-stop-codec.js';
import {sameNativeRouteReference} from './native-route-reference.js';

export const stopFields=Object.freeze(['age',...Object.keys(NATIVE_STOP_POSE_FIELDS)]);

export function stoppedGatePlateau(gate,source,at,opening){
 const start=source.reference.worldBoundary.effectiveTime,prepared=source.preparedReference.worldBoundary.effectiveTime;
 const time=at-start+prepared,rows=gate.rows;
 let knot=0;
 while(knot+2<rows.length&&rows[knot+2]<=time)knot+=2;
 return rows[knot]<=time&&rows[knot+1]===opening&&(knot+3>=rows.length||rows[knot+3]===opening);
}

function predecessorStopGates(proof,previous){
 const gates=proof.reference.gates;
 return proof.reference.routes.length===1?gates:gates.filter(gate=>previous.gateIds.includes(gate.gateId));
}

export function copySettledStopGates(input,proof,previous){
 const stopped=new Set(predecessorStopGates(proof,previous).map(({gateId})=>gateId)),ids=previous.gateIds;
 const settled=input??[];
 if(!Array.isArray(settled)||settled.length!==ids.length-stopped.size||
    new Set(settled.map(gate=>gate?.gateId)).size!==settled.length||
    [...stopped].some(id=>!ids.includes(id)))throw Error('Stopped route lost a gate owner');
 return Object.freeze(ids.filter(id=>!stopped.has(id)).map(id=>{
   const gate=settled.find(row=>row?.gateId===id);
   if(!gate||!Number.isSafeInteger(gate.mechanism)||gate.mechanism<1||
      !Number.isFinite(gate.opening)||gate.opening<0||gate.opening>1)
     throw Error('Invalid settled stop gate');
   return Object.freeze({gateId:id,mechanism:gate.mechanism,opening:gate.opening});
 }));
}

export function stoppedGateSourcesMatch(gates,proof,previous,settledGates=[]){
 const at=proof.reference.worldBoundary.effectiveTime;
 return gates.length===previous.gateIds.length&&gates.every(gate=>previous.gateIds.includes(gate.gateId))&&
   [...predecessorStopGates(proof,previous),...settledGates].every(gate=>gates.find(source=>source.gateId===gate.gateId)?.mechanism===gate.mechanism)&&
   settledGates.every(gate=>stoppedGatePlateau(gates.find(source=>source.gateId===gate.gateId),previous,at,gate.opening));
}

function copyStoppedTaskSource(kind,input){
 const farm=kind===24,codec=farm?nativeFarmArrivalStopCodec:nativeIdleStrollStopCodec,field=farm?'farm':'stroll';
 const stop=codec.copyAttestation(input?.proof),previous=(farm?copyNativeFarmArrivalRouteAttestation:copyNativeIdleStrollAttestation)(input[field]),
   held=farm&&input.held!==undefined?copyNativeFarmArrivalHeldExecution(input.held):null,
   request=held?null:copyNativeTaskRequestReference(input.request),revokedSequence=input.revokedSequence;
 const r=stop.reference,boundary=r.worldBoundary,source=previous.reference,owner=r.routes[0];
 if(!stop.projection||r.routes.length!==1||
    !sameNativeRouteReference(r.sourceRoute,{actorId:source.actorId,assignmentSequence:previous.assignmentSequence,routeHandle:source.expectedRouteHandle})||
    owner.state!==4||owner.bodyId!==source.bodyId||
    !Number.isSafeInteger(revokedSequence)||revokedSequence<=previous.assignmentSequence||
    source.worldBoundary.ticket>=boundary.ticket||source.worldBoundary.effectiveTime>boundary.effectiveTime||
    (!held&&source.worldBoundary.effectiveTime===boundary.effectiveTime)||
    r.worldBoundary.effectiveTime>=source.endTime||
    request&&(source.actorId!==request.actorId||boundary.nativeSession!==request.requestHandle.session||
      boundary.authorityEpoch!==request.requestHandle.authorityEpoch||revokedSequence>=request.requestSequence||
      request.requestedAt<boundary.effectiveTime))
   throw Error('Invalid suspended worker task recovery source');
 const selector=codec.copyStoppedBody({kind:codec.stoppedBodyKind,version:1,actorId:source.actorId,stop:r});
 const bodyReference=copyNativeSuspendedBodyReference({kind:'native-suspended-body',version:1,nativeRoute:owner.nativeRoute,
   worldBoundary:boundary,bodyId:owner.bodyId,resumeGeneration:owner.resumeGeneration,suspendedAt:boundary.effectiveTime});
 if(held){
   const p=stop.projection.routeEffects.rows.slice(8,26),h=held.resumeHandle;
   if(input.request!==undefined||!sameNativeFarmArrivalRouteReference(held.sourceReference,source)||
      held.assignmentSequence!==previous.assignmentSequence||held.suspendedAt!==bodyReference.suspendedAt||
      h.generation!==bodyReference.resumeGeneration||
      ![p[0],p[1],p[4],p[9],p[10],p[11],p[14]].every((v,i)=>v===held.pose[['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'][i]]))
     throw Error('Held Farm differs from its acquired Stop24 projection');
 }
 const settledGates=copySettledStopGates(input.settledGates,stop,previous);
 const removal=input.removal===undefined?null:copyNativeBarrierAdditionAttestation(input.removal);
 if(removal){
   const {worldBoundary:current,removal:gate,sourceControlSequence}=removal.reference;
   const stoppedGate=gate&&[...predecessorStopGates(stop,previous),...settledGates].find(row=>
     'structure-'+row.gateId===gate.entityId&&row.mechanism===gate.mechanismId);
   const prepared=removal.preparedReference.worldBoundary;
   if(!held||!stoppedGate||!nativeWorldBoundaryCovers(prepared,boundary)||prepared.ticket<=boundary.ticket||
      current.effectiveTime!==held.executedThrough||sourceControlSequence<revokedSequence)
     throw Error('Invalid committed Stop24 gate removal');
 }
 const reference=Object.freeze({actorId:source.actorId,bodyId:source.bodyId,worldBoundary:removal?.reference.worldBoundary??boundary,selector,
   epoch:previous.preparedReference.worldBoundary.effectiveTime});
 return Object.freeze({kind:held?'native-stop24-held-recovery':`native-stop${kind}-task-recovery`,version:1,proof:stop,[field]:previous,
   ...(held?{held}:{request}),revokedSequence,reference,bodyReference,
   ...(settledGates.length?{settledGates}:{}),...(removal?{removal}:{})});
}
export const copyStop24Source=input=>copyStoppedTaskSource(24,input);
export const copyStop12Source=input=>copyStoppedTaskSource(12,input);
export const sameStop24Source=(a,b)=>{try{return JSON.stringify(copyStop24Source(a))===JSON.stringify(copyStop24Source(b));}catch{return false;}};
export const sameStop12Source=(a,b)=>{try{return JSON.stringify(copyStop12Source(a))===JSON.stringify(copyStop12Source(b));}catch{return false;}};
export function copyStop24Resources(value){
 if(value?.kind!==24||value.version!==1||value.phase!=='committed'||
    Object.keys(value).some(k=>!['version','kind','phase','worldBoundary','stoppedTaskBinding','farmTemplate'].includes(k)))throw Error('Invalid Stop24 recovery resources');
 const stoppedTaskBinding=copyStop24Source(value.stoppedTaskBinding),worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
 if(!sameNativeWorldBoundary(worldBoundary,stoppedTaskBinding.reference.worldBoundary))throw Error('Stop24 recovery source belongs to another world');
 const farmTemplate=copyNativeFarmArrivalRouteProposal(value.farmTemplate);
 const {farm,proof,settledGates=[]}=stoppedTaskBinding;
 if(!sameNativeFarmArrivalRouteReference(farmTemplate.nativeFarmArrival,farm.preparedReference)||
    !stoppedGateSourcesMatch(farmTemplate.gates,proof,farm,settledGates))
   throw Error('Stop24 recovery lost its admitted Farm table');
 return Object.freeze({kind:24,version:1,phase:'committed',worldBoundary,stoppedTaskBinding,farmTemplate});
}
export function copyStop12Resources(value){
 if(value?.kind!==12||value.version!==1||value.phase!=='committed'||
    Object.keys(value).some(k=>!['version','kind','phase','worldBoundary','stoppedTaskBinding','strollTemplate'].includes(k)))throw Error('Invalid Stop12 recovery resources');
 const stoppedTaskBinding=copyStop12Source(value.stoppedTaskBinding),worldBoundary=copyNativeWorldBoundary(value.worldBoundary),
   strollTemplate=copyNativeIdleStrollProposal(value.strollTemplate);
 const {stroll,proof,settledGates=[]}=stoppedTaskBinding;
 if(!sameNativeWorldBoundary(worldBoundary,stoppedTaskBinding.reference.worldBoundary)||
    !sameNativeIdleStrollReference(strollTemplate.nativeIdleStroll,stroll.preparedReference)||
    !stoppedGateSourcesMatch(strollTemplate.gates,proof,stroll,settledGates))throw Error('Stop12 recovery lost its admitted Idle table');
 return Object.freeze({kind:12,version:1,phase:'committed',worldBoundary,stoppedTaskBinding,strollTemplate});
}
export const sameStop24Clock=(selector,ref)=>nativeFarmArrivalStopCodec.sameStoppedBody(selector?.selector??selector,ref?.selector??ref);
export const sameStop12Clock=(selector,ref)=>nativeIdleStrollStopCodec.sameStoppedBody(selector?.selector??selector,ref?.selector??ref);

export function recoveredStoppedGates(proof){
 const removed=proof.removal?.reference.removal.entityId;
 return predecessorStopGates(proof.proof,proof.task??proof.carry??proof.farm??proof.stroll)
   .filter(gate=>'structure-'+gate.gateId!==removed);
}

export function recoveredStoppedGateSamplesMatch(samples,proof){
 const gates=recoveredStoppedGates(proof),rows=proof.proof.projection.gateEffects.rows;
 return Array.isArray(samples)&&samples.length===gates.length&&gates.every((gate,i)=>
   nativeStoppedGateClockMatches(samples[i],gate,proof.proof.preparedReference)&&
   sameNativeWorldBoundary(samples[i].worldBoundary,proof.proof.reference.worldBoundary)&&
   samples[i].opening===Math.fround(rows[3*proof.proof.reference.gates.indexOf(gate)+2]));
}

export const stop12ProjectionMatches=(row,proof)=>stoppedRecoveryProjectionMatches(row,proof,proof.stroll.reference.worldBoundary.effectiveTime);
export function stop24ProjectionMatches(row,proof){
 return stoppedRecoveryProjectionMatches(row,proof,proof.farm.reference.worldBoundary.effectiveTime);
}
export function stoppedRecoveryProjectionMatches(row,proof,startedAt){
 const value=row?.projection;
 if(!value||!sameNativeSuspendedBodyReference(row.bodyReference,proof.bodyReference)||
    value.age!==floorFloat32(proof.proof.reference.worldBoundary.effectiveTime-startedAt))return false;
 const p=nativeStoppedPoseRows(proof.proof,proof.reference.actorId);
 return Object.entries(NATIVE_STOP_POSE_FIELDS).every(([field,index])=>value[field]===Math.fround(p[index]));
}
