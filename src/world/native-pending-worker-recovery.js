import {copyNativeInitialIdleRequestReference,copyNativeInitialIdleState} from './native-initial-idle-request-reference.js';
import {copyNativeTaskRequestReference} from './native-task-request-reference.js';

const isId=value=>Number.isSafeInteger(value)&&value>0;
const phases=['runPhase','walkPhase','carryPhase','runRemaining'];
const poseKeys=['x','z','yaw',...phases];

export function copyPendingWorkerRecovery(value){
 const {version,at,task,gates}=value??{};
 const idle=copyNativeInitialIdleRequestReference(value?.idle);
 if(![1,2].includes(version)||!Number.isFinite(at)||at<0||idle.requestedAt>at||
    version===1&&(!task||idle.requestedAt!==at)||version===2&&task!==undefined||
    !Array.isArray(gates)||!gates.length||gates.length>1024||
    gates.some((gate,index)=>!isId(gate?.gateId)||index>0&&gates[index-1].gateId>=gate.gateId||
      !Number.isFinite(gate.opening)||gate.opening<0||gate.opening>1))
   throw TypeError('Invalid pending worker recovery');
 let pendingTask;
 if(task){
   const request=copyNativeTaskRequestReference(task.request),{pose}=task;
   if(request.requestedAt!==at||request.requestHandle.authorityEpoch!==idle.authorityEpoch||
      request.requestHandle.session!==idle.nativeSession||request.actorId===idle.actorId||
      !isId(task.bodyId)||task.bodyId===idle.bodyId||!pose||
      !poseKeys.every(key=>Number.isFinite(pose[key])&&Number.isFinite(Math.fround(pose[key])))||phases.some(key=>pose[key]<0))
     throw TypeError('Invalid pending Task recovery');
   pendingTask=Object.freeze({request,bodyId:task.bodyId,
     pose:Object.freeze(Object.fromEntries(poseKeys.map(key=>[key,pose[key]])))});
 }
 return Object.freeze({version,at,...(pendingTask?{task:pendingTask}:{}),idle,
   gates:Object.freeze(gates.map(({gateId,opening})=>Object.freeze({gateId,opening})))});
}

export function samePendingWorkerRecovery(a,b){
 try{return JSON.stringify(copyPendingWorkerRecovery(a))===JSON.stringify(copyPendingWorkerRecovery(b));}
 catch{return false;}
}

export function pendingWorkerRecoveryMatches(state,{at,task,idle,gates}){
 if(state.elapsed!==at||state.raid||state.workers.length!==2)return false;
 const worker=task&&state.workers.find(row=>row.id==='worker-'+task.request.actorId);
 const peer=state.workers.find(row=>row.id==='worker-'+idle.actorId);
 const matchesPose=(row,pose)=>row.heading===pose.yaw&&['x','z',...phases].every(key=>row[key]===pose[key]);
 return (!task||worker?.nativeRouteAdmission==='pending-resources'&&worker.status==='waiting-task'&&
   worker.taskId==='task-'+task.request.taskId&&worker.path===null&&worker.running===false&&worker.gateWaiting===false&&
   matchesPose(worker,task.pose))&&peer?.nativeRouteAdmission==='pending-idle-resources'&&peer.status==='idle'&&
   peer.profile===idle.workerProfile&&peer.centerId==='structure-'+idle.centerId&&matchesPose(peer,idle.pose)&&
   JSON.stringify(copyNativeInitialIdleState(peer.idleState??null))===JSON.stringify(idle.idleState)&&
   state.structures.filter(row=>row.gate&&row.status!=='ruined').length===gates.length&&
   gates.every(({gateId,opening})=>state.structures.some(row=>row.id==='structure-'+gateId&&row.gate&&row.status==='intact'&&row.gateOpen===opening));
}
