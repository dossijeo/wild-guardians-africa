import {nativeFarmArrivalExecutionState} from '../world/native-farm-arrival-state.js';

const poseKeys=['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'];
const coordinate=value=>Number.isFinite(value)&&Math.abs(value)<2147483000;
const validPose=pose=>pose&&poseKeys.every(key=>Number.isFinite(pose[key]))&&
  coordinate(pose.x)&&coordinate(pose.z)&&poseKeys.slice(3).every(key=>pose[key]>=0);
const copyPose=pose=>Object.fromEntries(poseKeys.map(key=>[key,pose[key]]));

export function copyNativeCivilFarmReturnCheckpoint(value){
 const {version,workerId,at,pose,program}=value??{};
 const {startTime,endTime,origin,points}=program??{};
 if(version!==1||typeof workerId!=='string'||!/^worker-[1-9]\d*$/.test(workerId)||
    !Number.isSafeInteger(Number(workerId.slice(7)))||!validPose(pose)||!validPose(origin)||
    ![at,startTime,endTime].every(Number.isFinite)||startTime<0||startTime>at||endTime<=at||
    !Array.isArray(points)||!points.length||points.length>4096||
    !points.every(point=>coordinate(point?.x)&&coordinate(point?.z)&&
      Math.fround(point.x)===point.x&&Math.fround(point.z)===point.z))
  throw Error('Invalid civil Farm return checkpoint');
 return {version,workerId,at,pose:copyPose(pose),
  program:{startTime,endTime,origin:copyPose(origin),points:points.map(({x,z})=>({x,z}))}};
}

export function validateNativeCivilFarmReturnCheckpoint(state,value){
 const cut=copyNativeCivilFarmReturnCheckpoint(value),[worker]=state.workers;
 if(state.biome!=='desierto'||state.raid||state.workers.length!==1||worker?.id!==cut.workerId||
    worker.raidReturn||worker.nativeRefugeSequence!==undefined||worker.running||worker.gateWaiting||
    state.elapsed!==cut.at)
  throw Error('Civil Farm return differs from the saved worker or clock');
 const {pose}=nativeFarmArrivalExecutionState(state,worker);
 if(poseKeys.some(key=>pose[key]!==cut.pose[key]))
  throw Error('Civil Farm return differs from the saved pose');
 return cut;
}
