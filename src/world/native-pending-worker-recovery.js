import {copyNativeInitialIdleRequestReference,copyNativeInitialIdleState} from './native-initial-idle-request-reference.js';
import {copyNativeHomeRequestReference,nativeHomeRequestContinuesIdleCycle} from './native-home-request-reference.js';
import {copyNativeIdleCycleAttestation} from './native-idle-cycle.js';
import {copyNativeWorldBoundary,nativeWorldBoundaryCovers} from './native-world-boundary.js';
import {copyNativeShieldWorld} from './native-shield-world.js';
import {copyNativeTaskRequestReference} from './native-task-request-reference.js';
import {isActiveGateMechanism} from './gate-passages.js';
import {copyRestoredDeliveryRequest,restoredDeliveryPublicationMatches} from './native-task-consequence.js';

const isId=value=>Number.isSafeInteger(value)&&value>0;
const phases=['runPhase','walkPhase','carryPhase','runRemaining'];
const poseKeys=['x','z','yaw',...phases];

export function copyPendingWorkerRecovery(value){
 const {version,at,task,delivery,gates}=value??{};
 if(version===6){
   const home=copyNativeHomeRequestReference(value.home),idleCycle=copyNativeIdleCycleAttestation(value.idleCycle);
   const worldBoundary=copyNativeWorldBoundary(value.worldBoundary),shield=copyNativeShieldWorld(value.shield,4);
   if(Object.keys(value).some(key=>!['version','at','home','idleCycle','worldBoundary','shield'].includes(key))||
      !worldBoundary||!Number.isFinite(at)||at<home.requestedAt||worldBoundary.effectiveTime!==home.requestedAt||
      worldBoundary.ticket<=idleCycle.reference.worldBoundary.ticket||
      !nativeWorldBoundaryCovers(worldBoundary,idleCycle.reference.worldBoundary)||shield.spell.remaining!==0||
      home.version!==1||!nativeHomeRequestContinuesIdleCycle(home,idleCycle))
     throw TypeError('Invalid Home request after Shield recovery');
   return Object.freeze({version,at,home,idleCycle,worldBoundary,shield});
 }
 if(version===5){
   const request=copyNativeTaskRequestReference(task?.request),pose=task.pose;
   if(Object.keys(value).some(key=>!['version','at','task'].includes(key))||!Number.isFinite(at)||
      request.requestedAt>at||!isId(task.bodyId)||!pose||
      !poseKeys.every(key=>Number.isFinite(pose[key])&&Number.isFinite(Math.fround(pose[key])))||phases.some(key=>pose[key]<0))
     throw TypeError('Invalid pending Task Idle recovery');
   return Object.freeze({version,at,task:Object.freeze({request,bodyId:task.bodyId,
     pose:Object.freeze(Object.fromEntries(poseKeys.map(key=>[key,pose[key]])))})});
 }
 const homePeer=version===3||version===4;
 const home=homePeer?copyNativeHomeRequestReference(value.home):null;
 const idle=homePeer?null:copyNativeInitialIdleRequestReference(value?.idle);
 const peer=home??idle;
 if(![1,2,3,4].includes(version)||!Number.isFinite(at)||at<0||peer.requestedAt>at||
    version===1&&((task!==undefined)===(delivery!==undefined)||peer.requestedAt!==at)||
    (version===2||version===3)&&(task!==undefined||delivery!==undefined)||
    version===4&&(task===undefined||delivery!==undefined)||
    (home?value.idle!==undefined||home.version!==1||home.requestedAt!==at:value.home!==undefined)||
    !Array.isArray(gates)||!gates.length||gates.length>1024||
    gates.some((gate,index)=>!isId(gate?.gateId)||index>0&&gates[index-1].gateId>=gate.gateId||
      !Number.isFinite(gate.opening)||gate.opening<0||gate.opening>1))
   throw TypeError('Invalid pending worker recovery');
 let pendingTask;
 if(task!==undefined){
   if(!task)throw TypeError('Invalid pending Task recovery');
   const request=copyNativeTaskRequestReference(task.request),{pose}=task;
   if(request.requestedAt!==at||request.requestHandle.authorityEpoch!==peer.authorityEpoch||
      request.requestHandle.session!==peer.nativeSession||request.actorId===peer.actorId||
      !isId(task.bodyId)||task.bodyId===peer.bodyId||!pose||
      !poseKeys.every(key=>Number.isFinite(pose[key])&&Number.isFinite(Math.fround(pose[key])))||phases.some(key=>pose[key]<0))
     throw TypeError('Invalid pending Task recovery');
   pendingTask=Object.freeze({request,bodyId:task.bodyId,
     pose:Object.freeze(Object.fromEntries(poseKeys.map(key=>[key,pose[key]])))});
 }
 const pendingDelivery=delivery===undefined?null:copyRestoredDeliveryRequest(delivery);
 if(pendingDelivery&&(pendingDelivery.requestedAt!==at||pendingDelivery.authorityEpoch!==idle.authorityEpoch||
    pendingDelivery.nativeSession!==idle.nativeSession||pendingDelivery.actorId===idle.actorId||
    pendingDelivery.bodyId===idle.bodyId||pendingDelivery.requestSequence===idle.requestSequence))
   throw TypeError('Invalid pending delivery recovery');
 return Object.freeze({version,at,...(pendingTask?{task:pendingTask}:{}),...(pendingDelivery?{delivery:pendingDelivery}:{}),...(home?{home}:{idle}),
   gates:Object.freeze(gates.map(({gateId,opening})=>Object.freeze({gateId,opening})))});
}

export function samePendingWorkerRecovery(a,b){
 try{return JSON.stringify(copyPendingWorkerRecovery(a))===JSON.stringify(copyPendingWorkerRecovery(b));}
 catch{return false;}
}

export function pendingWorkerRecoveryMatches(state,{version,at,task,delivery,idle,home,gates,shield}){
 if(version===5){
   if(state.elapsed!==at||state.raid||state.workers.length!==1||state.structures.some(isActiveGateMechanism))return false;
   const [worker]=state.workers,{request,pose}=task;
   const assigned=state.tasks?.find(row=>row.id===worker.taskId);
   return worker.id==='worker-'+request.actorId&&worker.taskId==='task-'+request.taskId&&
     assigned?.workerId===worker.id&&assigned.centerId===worker.centerId&&Number(assigned.targetId?.split('-').at(-1))===request.targetId&&
     worker.status==='waiting-task'&&worker.nativeRouteAdmission==='pending-resources'&&worker.path===null&&
     !worker.crateId&&!worker.incapacitated&&!worker.recovery&&!worker.recoveryExitRemaining&&!worker.fallRemaining&&!worker.raidReturn&&
     worker.running===false&&worker.gateWaiting===false&&worker.heading===pose.yaw&&['x','z',...phases].every(key=>worker[key]===pose[key]);
 }
 if(state.elapsed!==at||state.raid||state.workers.length!==(version===6?1:2))return false;
 const worker=task&&state.workers.find(row=>row.id==='worker-'+task.request.actorId);
 const carrier=delivery&&state.workers.find(row=>row.id==='worker-'+delivery.actorId);
 const peer=state.workers.find(row=>row.id==='worker-'+(home??idle).actorId);
 const matchesPose=(row,pose)=>row.heading===pose.yaw&&['x','z',...phases].every(key=>row[key]===pose[key]);
 const village=home&&state.villages.find(row=>row.id==='village-'+home.home.villageId),entry=village?.entry??village;
 const pendingPeer=home?peer?.nativeRouteAdmission==='pending-home-resources'&&peer.status==='returning'&&
   !peer.taskId&&!peer.crateId&&!peer.recovery&&!peer.incapacitated&&!peer.fallRemaining&&!peer.recoveryExitRemaining&&!peer.raidReturn&&
   peer.path===null&&peer.running===false&&peer.gateWaiting===false&&peer.villageId===village?.id&&
   entry?.x===home.home.x&&entry.z===home.home.z&&matchesPose(peer,home.pose):
   peer?.nativeRouteAdmission==='pending-idle-resources'&&peer.status==='idle'&&
   peer.profile===idle.workerProfile&&peer.centerId==='structure-'+idle.centerId&&matchesPose(peer,idle.pose)&&
   JSON.stringify(copyNativeInitialIdleState(peer.idleState??null))===JSON.stringify(idle.idleState);
 if(version===6)return pendingPeer&&!state.structures.some(isActiveGateMechanism)&&
   !state.spells.some(spell=>spell.id===shield.spell.id);
 return (!task||worker?.nativeRouteAdmission==='pending-resources'&&worker.status==='waiting-task'&&
   worker.taskId==='task-'+task.request.taskId&&worker.path===null&&worker.running===false&&worker.gateWaiting===false&&
   matchesPose(worker,task.pose))&&(!delivery||restoredDeliveryPublicationMatches(state,carrier,delivery))&&pendingPeer&&
   state.structures.filter(isActiveGateMechanism).length===gates.length&&
   gates.every(({gateId,opening})=>state.structures.some(row=>row.id==='structure-'+gateId&&isActiveGateMechanism(row)&&row.status==='intact'&&row.gateOpen===opening));
}
