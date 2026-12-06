import {copyFarmStopCut} from './native-raid-flight-checkpoint.js';
import {nativeFarmArrivalExecutionState} from '../world/native-farm-arrival-state.js';
import {nativeEntityNumericId} from '../world/native-entity-id.js';
import {isActiveGateMechanism,nativeGateModelId} from '../world/gate-passages.js';
import {sameCheckpointGateOpenings,validCheckpointGateOpening} from '../world/native-refuge-return.js';
import {usesInlandRiverTerrain,usesWadingWorkerTerrain} from '../world/wild-engine/spatial-movement-profiles.js';

const poseKeys=['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'];
const validWorkerId=id=>typeof id==='string'&&/^worker-[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id.slice(7)));
export const supportsCivilFarmGateCheckpoint=biome=>usesInlandRiverTerrain(biome)||usesWadingWorkerTerrain(biome);

export function copyNativeCivilFarmGateCheckpoint(value){
 const {version,workerId,at,pose,gates,program}=value??{};
 if(version!==1||!validWorkerId(workerId)||!Number.isFinite(at)||at<0||
    !pose||!poseKeys.every(key=>Number.isFinite(pose[key]))||poseKeys.slice(3).some(key=>pose[key]<0)||
    !Array.isArray(gates)||!gates.length||gates.length>1024||!gates.every(validCheckpointGateOpening)||
    new Set(gates.map(gate=>gate.id)).size!==gates.length)
  throw Error('Invalid civil Farm gate checkpoint');
 const cut=copyFarmStopCut(program,at,undefined,gates);
 return {version,workerId,at,pose:Object.fromEntries(poseKeys.map(key=>[key,pose[key]])),
  gates:gates.map(({id,opening})=>({id,opening})),program:cut};
}

export function validateNativeCivilFarmGateCheckpoint(state,value){
 const cut=copyNativeCivilFarmGateCheckpoint(value),[worker]=state.workers;
 const gates=state.structures.filter(isActiveGateMechanism);
 if(!supportsCivilFarmGateCheckpoint(state.biome)||state.raid||state.workers.length!==1||worker?.id!==cut.workerId||
    worker.raidReturn||cut.at!==state.elapsed||worker.gateWaiting!==cut.program.waiting||
    !sameCheckpointGateOpenings(gates,cut)||gates.some(gate=>!nativeGateModelId(gate.material)||gate.status!=='intact'||
     gate.hp!==gate.maxHp||gate.wallPresentation))
  throw Error('Civil Farm gate checkpoint differs from the saved worker or enclosure');
 const {pose}=nativeFarmArrivalExecutionState(state,worker);
 if(poseKeys.some(key=>cut.pose[key]!==pose[key]))throw Error('Civil Farm gate checkpoint differs from the saved worker pose');
 return cut;
}

export function nativeFarmGateProgramInput(program,gateId){
 const {startTime,pose,motionFlags,motor,motors,endTime,waiting}=program;
 const programs=motors??[{gateId:nativeEntityNumericId(gateId),...motor}];
 return [startTime,pose.x,pose.z,pose.yaw,pose.runPhase,pose.walkPhase,pose.carryPhase,pose.runRemaining,
  motionFlags,...programs.flatMap(row=>[row.gateId,row.from,row.target,row.at,row.endsAt]),endTime,Number(waiting)];
}
