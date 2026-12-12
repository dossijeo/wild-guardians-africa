import {copyNativeWorldBoundary,nativeWorldBoundaryCovers,sameNativeWorldBoundary} from './native-world-boundary.js';
import {copyNativeGatePresentation} from './native-gate-presentation.js';
import {copyNativeIdleCycleAttestation,sameNativeIdleCycleAttestation} from './native-idle-cycle.js';

export function copyNativeGateMotionResources(value){
 const worldBoundary=copyNativeWorldBoundary(value?.worldBoundary);
 if(!worldBoundary||value.version!==1||value.kind!==12||!['proposal','committed'].includes(value.phase)||!Array.isArray(value.gates)||value.gates.length>1024)throw TypeError('Invalid native gate motion resources');
 const gates=value.gates.map(gate=>{if(!sameNativeWorldBoundary(gate.worldBoundary,worldBoundary))throw TypeError('Native gate proposal world mismatch');return copyNativeGatePresentation(gate,{worldBoundary,startTime:worldBoundary.effectiveTime,endTime:gate.endTime});});
 if(new Set(gates.map(gate=>gate.gateId)).size!==gates.length)throw TypeError('Duplicate native motor resource');
 const retainedIdleCycle=value.retainedIdleCycle===undefined?null:copyNativeIdleCycleAttestation(value.retainedIdleCycle);
 const idle=retainedIdleCycle?.reference;
 if(idle&&(!nativeWorldBoundaryCovers(worldBoundary,idle.worldBoundary)||
    worldBoundary.ticket===idle.worldBoundary.ticket||
    !gates.some(gate=>gate.endTime>worldBoundary.effectiveTime)||gates.some(gate=>gate.rows.at(-1)!==0||
      gate.endTime>idle.worldBoundary.effectiveTime+idle.duration)))
   throw Error('Native gate proposal differs from its retained Idle cycle');
 return Object.freeze({version:1,kind:12,phase:value.phase,worldBoundary,gates:Object.freeze(gates),
  ...(retainedIdleCycle?{retainedIdleCycle}:{})});
}

export function matchesNativeGateMotionSubmission(value,resources,sequence){
 const {worldBoundary,gates,retainedIdleCycle}=resources;
 return value?.version===1&&value.sequence===sequence&&sameNativeWorldBoundary(value.worldBoundary,worldBoundary)&&
  value.elapsed===worldBoundary.effectiveTime&&Array.isArray(value.gateIds)&&value.gateIds.length===gates.length&&
  gates.every((gate,i)=>value.gateIds[i]===gate.gateId)&&
  (retainedIdleCycle?sameNativeIdleCycleAttestation(value.retainedIdleCycle,retainedIdleCycle):value.retainedIdleCycle===undefined);
}

export function copyPendingGateMotion(value,world){
 const predecessor=copyNativeWorldBoundary(value?.worldBoundary),proposal=copyNativeGateMotionResources(value?.proposal);
 const prepared=proposal.worldBoundary;
 if(value.version!==1||!sameNativeWorldBoundary(world,predecessor)||proposal.phase!=='proposal'||
    predecessor&&(prepared.authorityEpoch!==predecessor.authorityEpoch||prepared.nativeSession!==predecessor.nativeSession||
      prepared.ticket<=predecessor.ticket||prepared.effectiveTime<predecessor.effectiveTime)||
    !proposal.gates.some(gate=>gate.endTime>prepared.effectiveTime)||proposal.gates.some(gate=>gate.rows.at(-1)!==0))
  throw Error('Pending closing gates differ from their predecessor');
 return {version:1,worldBoundary:predecessor,proposal};
}

export function pendingGateDrawSample(source){
 return {preparedWorldBoundary:source.proposal.worldBoundary,gates:source.proposal.gates.map(gate=>({gateId:gate.gateId,opening:gate.rows[1]}))};
}

export function matchesPendingGateDraw(sample,expected){
 return !!sample&&!!expected&&sameNativeWorldBoundary(sample.preparedWorldBoundary,expected.preparedWorldBoundary)&&
  Array.isArray(sample.gates)&&sample.gates.length===expected.gates.length&&
  sample.gates.every((gate,i)=>gate?.gateId===expected.gates[i].gateId&&gate.opening===expected.gates[i].opening);
}
