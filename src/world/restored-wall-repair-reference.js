import {WALL_REPAIR_DURATION} from '../simulation/structure-presentation.js';
import {copyNativeBarrierAdditionAttestation} from './native-barrier-addition.js';
import {copyNativeTaskActionAttestation} from './native-task-action-attestation.js';
import {nativeWorldBoundaryCovers} from './native-world-boundary.js';
import {floorFloat32} from '../float32-time.js';
import {spatialStructureBarriers} from './wild-engine/spatial-wall-bridge.js';
export function copyRestoredWallRepairReference(value){
 if(value?.kind!=='restored-wall-repair-reference'||value.version!==1||typeof value.entityId!=='string'||!/^structure-[1-9][0-9]*$/.test(value.entityId)||!['zarzas','empalizada','adobe','piedra','reforzado'].includes(value.material)||!Number.isFinite(value.maxHp)||value.maxHp<=0||!Number.isFinite(value.from)||value.from<0||value.from>=1||value.to!==1||!Number.isFinite(value.at)||value.at<0)throw TypeError('Invalid restored wall Repair reference');
 return Object.freeze({kind:value.kind,version:1,entityId:value.entityId,material:value.material,maxHp:value.maxHp,from:value.from,to:1,at:value.at});
}
export function restoredWallRepairReference(entity){return copyRestoredWallRepairReference({kind:'restored-wall-repair-reference',version:1,entityId:entity.id,material:entity.material,maxHp:entity.maxHp,...entity.wallPresentation});}
export function restoredWallRepairKey(value){return JSON.stringify(copyRestoredWallRepairReference(value));}
export function copyRestoredWallRepairDeclaration(value){
 const reference=copyRestoredWallRepairReference(value?.reference);
 if(value?.version!==1||typeof value.authorityEpoch!=='string'||!value.authorityEpoch||!Number.isFinite(value.restoredAt)||value.restoredAt<reference.at||value.restoredAt>=reference.at+WALL_REPAIR_DURATION)throw TypeError('Invalid restored wall Repair declaration');
 return Object.freeze({version:1,authorityEpoch:value.authorityEpoch,restoredAt:value.restoredAt,reference});
}
// Cold semantic restoration only; never derive permission from a draw packet.
export function captureRestoredWallRepairs(state,authorityEpoch){return (state.structures??[]).filter(e=>e.kind==='wall'&&!e.gate&&e.status==='intact'&&e.hp===e.maxHp&&e.wallPresentation&&e.wallPresentation.to===1&&e.wallPresentation.from>=0&&e.wallPresentation.from<1&&state.elapsed>=e.wallPresentation.at&&state.elapsed<e.wallPresentation.at+WALL_REPAIR_DURATION).map(e=>copyRestoredWallRepairDeclaration({version:1,authorityEpoch,restoredAt:state.elapsed,reference:restoredWallRepairReference(e)}));}
export function copyRestoredWallRepairClock(binding){
 const reference=copyRestoredWallRepairReference(binding.nativeRestoredWallRepair);
 if(binding.semantic!=='relative'||binding.epoch!==reference.at||binding.resourceEnd!==undefined||binding.period!==undefined||Object.keys(binding).some(k=>k.startsWith('native')&&k!=='nativeRestoredWallRepair')||['restoredRepairRecord','executionEpoch','barrierOrigin','declaration'].some(k=>Object.hasOwn(binding,k)))throw TypeError('Invalid restored wall Repair clock');
 return {semantic:'relative',epoch:reference.at,nativeRestoredWallRepair:reference};
}

export function wallRepairActionMatchesAcquisition(repair,action){
 const {request,endTime,worldBoundary}=action.reference,barrier=repair.barrier.reference;
 return request.actionKind==='repair'&&`structure-${request.targetId}`===repair.reference.entityId&&
  endTime<=repair.reference.at&&action.actionSequence<=barrier.sourceControlSequence&&
  nativeWorldBoundaryCovers(barrier.worldBoundary,worldBoundary);
}

export function copyRecoveredWallRepair(value,world){
 const barrier=copyNativeBarrierAdditionAttestation(value?.barrier),reference=copyRestoredWallRepairReference(value?.reference),at=value?.at;
 const origin=barrier.reference.worldBoundary;
 if(value.version!==1||barrier.reference.version!==1||barrier.reference.additions.length!==1||
    barrier.reference.additions[0].entityId!==reference.entityId||!nativeWorldBoundaryCovers(world,origin)||
    reference.from!==0||reference.at!==origin.effectiveTime||!Number.isFinite(at)||at<world.effectiveTime)
  throw Error('Recovered wall differs from its acquired Repair boundary');
 const repair={version:1,at,barrier,reference};
 if(value.repairAction!==undefined){
  const action=copyNativeTaskActionAttestation(value.repairAction);
  if(action.reference.worldBoundary.ticket>=origin.ticket||!wallRepairActionMatchesAcquisition(repair,action))
   throw Error('Acquired Repair recovery lost its completed action');
  repair.repairAction=action;
 }
 return Object.freeze(repair);
}

// Existing single-wall receipts stay scalar. A compound cut carries its
// distinct, acquired walls in native ticket order.
export function recoveredWallRepairs(value){return value==null?[]:Array.isArray(value)?value:[value];}
export function copyRecoveredWallRepairSet(value,world){
 if(!Array.isArray(value))return copyRecoveredWallRepair(value,world);
 const repairs=Array.from(value,row=>copyRecoveredWallRepair(row,world));
 const entities=new Set(repairs.map(row=>row.reference.entityId));
 const obstacles=new Set(repairs.map(row=>row.barrier.nativeIds[0]));
 if(repairs.length<2||entities.size!==repairs.length||obstacles.size!==repairs.length||
    repairs.some((row,i)=>row.at!==repairs[0].at||i>0&&row.barrier.reference.worldBoundary.ticket<=repairs[i-1].barrier.reference.worldBoundary.ticket))
  throw Error('Invalid acquired Repair set');
 return Object.freeze(repairs);
}

export function recoveredWallRepairDeclaration(repair){
 if(!repair||repair.at>=repair.reference.at+WALL_REPAIR_DURATION)return null;
 return copyRestoredWallRepairDeclaration({version:1,authorityEpoch:repair.barrier.reference.worldBoundary.authorityEpoch,
  restoredAt:repair.at,reference:repair.reference});
}

export function recoveredWallRepairProjectionMatches(entity,repair){
 if(entity?.kind!=='wall'||entity.gate||entity.status!=='intact'||entity.hp!==entity.maxHp||!entity.wallPresentation)return false;
 try{
  const [shape]=spatialStructureBarriers(entity),[acquired]=repair.barrier.reference.additions;
  return restoredWallRepairKey(restoredWallRepairReference(entity))===restoredWallRepairKey(repair.reference)&&
   Object.keys(shape).every(key=>Math.fround(shape[key])===acquired[key]);
 }
 catch{return false;}
}

export function recoveredWallRepairSampleMatches(sample,repair){
 if(Array.isArray(repair))
  return Array.isArray(sample)&&repair.length===sample.length&&repair.every((row,i)=>recoveredWallRepairSampleMatches(sample[i],row));
 const declaration=recoveredWallRepairDeclaration(repair);
 if(!declaration)return sample===undefined;
 try{return sample?.relativeTime===floorFloat32(repair.at-declaration.reference.at)&&
  JSON.stringify(copyRestoredWallRepairDeclaration(sample.declaration))===JSON.stringify(declaration)&&
  restoredWallRepairKey(sample.nativeRestoredWallRepair)===restoredWallRepairKey(declaration.reference);}
 catch{return false;}
}
