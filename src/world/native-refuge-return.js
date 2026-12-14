import {hasRaidFootprint} from '../simulation/raid-wave-profile.js';
import {isActiveGateMechanism,nativeGateModelId,validGateOpening} from './gate-passages.js';
import {GATE_MOVE_SECONDS} from '../simulation/gates.js';
import {copyNativeHomeRouteAttestation} from './native-home-route.js';

const poseFields=['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'];
const id=value=>Number.isSafeInteger(value)&&value>0;
const actorNumber=value=>Number(String(value).split('-').at(-1));

function copyPose(pose){
  if(!pose||poseFields.some(key=>!Number.isFinite(pose[key]))||poseFields.slice(3).some(key=>pose[key]<0))
    throw TypeError('Invalid native refuge return pose');
  return Object.freeze(Object.fromEntries(poseFields.map(key=>[key,pose[key]])));
}

export function sameRefugePose(a,b){
  return !!a&&!!b&&poseFields.every(key=>a[key]===b[key]);
}

export function refugeWorkerPose(worker){
  return {x:worker.x,z:worker.z,yaw:worker.heading,runPhase:worker.runPhase,
    walkPhase:worker.walkPhase,carryPhase:worker.carryPhase,runRemaining:worker.runRemaining};
}

export function nativeDesertRefugeLayout(state){
  if(state.biome!=='desierto'||!state.structures.some(structure=>structure.kind==='center')||
     state.structures.some(structure=>structure.kind!=='center'&&structure.kind!=='wall'))return null;
  const gates=state.structures.filter(isActiveGateMechanism);
  if(gates.some(gate=>gate.status!=='intact'||gate.hp!==gate.maxHp||
     !nativeGateModelId(gate.material)||!validGateOpening(gate.gateOpen)))return null;
  return {gates};
}

export function checkpointGateOpenings(value){
  return value?.gates??(value?.gate?[value.gate]:[]);
}

export function validCheckpointGateOpening(gate){
  return !!gate&&typeof gate.id==='string'&&/^structure-[1-9]\d*$/.test(gate.id)&&
    id(actorNumber(gate.id))&&validGateOpening(gate.opening);
}

// The format dictates whether a list may be empty. A motion transaction
// need not move all the gates present in the world.
export function validCheckpointGateList(rows,minimum=1,accept=null){
  if(!Array.isArray(rows)||rows.length<minimum)return false;
  const seen=new Set();
  for(const row of rows){
    if(!validCheckpointGateOpening(row)||seen.has(row.id)||accept&&!accept(row))return false;
    seen.add(row.id);
  }
  return true;
}

export function sameCheckpointGateOpenings(gates,checkpoint){
  const saved=checkpointGateOpenings(checkpoint);
  return gates.length===saved.length&&gates.every((gate,i)=>gate.id===saved[i].id&&gate.gateOpen===saved[i].opening);
}

export function refugeGateFields(gates){
  const rows=gates.map(gate=>({id:gate.id,opening:gate.gateOpen}));
  return rows.length>1?{version:2,gates:rows}:{version:1,...(rows.length?{gate:rows[0]}:{})};
}

export function copyClosingGateCut(gates,at,motors){
  if(!validCheckpointGateList(gates)||
     !Number.isFinite(at)||at<0||!Array.isArray(motors)||!motors.length||motors.length>gates.length)
    throw Error('Invalid saved refuge gate motors');
  const owners=new Map(gates.map(row=>[row.id,row.opening]));
  const closing=motors.map(({id,from,target,start,end}={})=>{
    const opening=owners.get(id);
    if(!(opening>0)||!validGateOpening(from)||from<opening||target!==0||!Number.isFinite(start)||start<0||start>at||
       !Number.isFinite(end)||end<=at||end!==start+from*GATE_MOVE_SECONDS||
       Math.abs(opening-(from-(at-start)/GATE_MOVE_SECONDS))>1e-9)
      throw Error('Invalid saved refuge gate motors');
    owners.delete(id);
    return Object.freeze({id,from,target,start,end});
  });
  if([...owners.values()].some(opening=>opening!==0))throw Error('Invalid saved refuge gate motors');
  return Object.freeze(closing);
}

export function copyRefugeReturnCheckpoint(value){
  const {version,actorId,animalId,spawnSequence,personId,contractDay,centerId,villageId,pose,gate,gates,at,motors,firstImpact}=value??{};
  if(![1,2,3].includes(version)||![actorId,animalId,spawnSequence].every(id)||actorId===animalId||
     firstImpact!==undefined&&(!id(firstImpact)||firstImpact<=spawnSequence)||
     !Number.isSafeInteger(contractDay)||contractDay<0||
     ![personId,centerId,villageId].every(key=>typeof key==='string'&&key.length>0)||
     (version===1?gates!==undefined||gate!==undefined&&!validCheckpointGateOpening(gate):
       gate!==undefined||!validCheckpointGateList(gates,version===3?1:2))||
     version!==3&&(at!==undefined||motors!==undefined))
    throw TypeError('Invalid native refuge return checkpoint');
  const copyGate=({id,opening})=>Object.freeze({id,opening});
  const closing=version===3?copyClosingGateCut(gates,at,motors):null;
  return Object.freeze({version,actorId,animalId,spawnSequence,personId,contractDay,centerId,villageId,pose:copyPose(pose),
    ...(gates?{gates:Object.freeze(gates.map(copyGate))}:gate?{gate:copyGate(gate)}:{}),
    ...(closing?{at,motors:Object.freeze(closing)}:{}),...(firstImpact===undefined?{}:{firstImpact})});
}

function recoveredRefugeMatches(state,worker,animal,spawn,home,saved){
  if(saved.firstImpact===undefined)return worker.hits===0&&!worker.incapacitated;
  if(worker.hits!==(worker.incapacitated?2:1)||worker.recovery||worker.recoveryExitRemaining||worker.fallRemaining)return false;
  return recoveredFlightImpactMatches(state,worker,animal,spawn,home,saved);
}

export function recoveredFlightImpactMatches(state,worker,animal,spawn,home,saved){
  const hits=state.events.filter(row=>row.type==='WorkerHit'&&row.targetId===worker.id&&row.simulationTime>=spawn.simulationTime);
  const fact=hits[0],impact=fact?.nativeHomeImpact;
  if(hits.length!==1||fact.id!=='event-'+saved.firstImpact||fact.animalId!==animal.id||fact.simulationTime>state.elapsed||
     impact?.version!==1||impact.event!==saved.firstImpact||impact.at!==fact.simulationTime)return false;
  const disabled=state.events.find(row=>row.type==='WorkerIncapacitated'&&row.targetId===worker.id&&row.simulationTime>=fact.simulationTime);
  if(!!disabled!==!!worker.incapacitated||disabled&&(disabled.animalId!==animal.id||disabled.simulationTime>state.elapsed))return false;
  // In this single-animal raid a strike consumes one attack even on a miss.
  const born=spawn.raidFacts.actors.find(actor=>actor.id===animal.id);
  let spent=0;
  for(const row of state.events)if((row.type==='AnimalLogicalHit'||row.type==='AnimalLogicalMiss')&&
    row.simulationTime>=spawn.simulationTime&&row.simulationTime<=state.elapsed)spent++;
  if(born?.hitsRemaining!==animal.hitsRemaining+worker.hits+spent)return false;
  const binding=copyNativeHomeRouteAttestation(impact.home),reference=binding.reference,source=reference.sourceRequest;
  return reference.actorId===saved.actorId&&source?.raidSpawnSequence===saved.spawnSequence&&!source.flightRecoveryHit&&
    reference.worldBoundary.effectiveTime<=impact.at&&reference.endTime>=impact.at&&
    source.home.villageId===actorNumber(saved.villageId)&&source.home.x===home.x&&source.home.z===home.z;
}

export function validateRefugeReturnState(state,value){
  const saved=copyRefugeReturnCheckpoint(value),[worker]=state.workers,[animal]=state.raid?.animals??[];
  const spawn=state.events.findLast(event=>event.type==='RaidSpawned');
  const village=state.villages.find(item=>item.id===saved.villageId),home=village?.entry??village;
  const layout=state.biome==='sabana'?{gates:[]}:nativeDesertRefugeLayout(state);
  if(!layout||!sameCheckpointGateOpenings(layout.gates,saved)||saved.motors&&(saved.at!==state.elapsed||
     !['walking','retreating'].includes(animal?.status)||typeof animal.targetId!=='string'&&animal.status!=='retreating')||
     state.raid?.daytime!==true||state.raid.animals.length!==1||state.workers.length!==1||
     animal?.id!=='animal-'+saved.animalId||!hasRaidFootprint(animal)||worker?.id!=='worker-'+saved.actorId||
     worker.status!=='home'||worker.running!==false||worker.gateWaiting!==false||worker.nativeRouteAdmission||
     worker.raidReturn||worker.taskId||worker.crateId||worker.path?.length||
     worker.personId!==saved.personId||worker.contractDay!==saved.contractDay||worker.centerId!==saved.centerId||
     worker.villageId!==saved.villageId||!home||worker.x!==home.x||worker.z!==home.z||
     !sameRefugePose(refugeWorkerPose(worker),saved.pose)||spawn?.id!=='event-'+saved.spawnSequence||
     spawn.raidFacts?.daytime!==true||spawn.raidFacts.id!==state.raid.id||spawn.raidFacts.day!==state.day||
     !Array.isArray(spawn.raidFacts.actors)||!spawn.raidFacts.actors.some(item=>item.id===animal.id&&item.species===animal.species)||
     !Number.isFinite(spawn.simulationTime)||spawn.simulationTime>state.elapsed||!recoveredRefugeMatches(state,worker,animal,spawn,home,saved)||state.events.some(event=>event.type==='RaidEnded'&&event.simulationTime>=spawn.simulationTime))
    throw Error('Native refuge return differs from the saved worker, refuge, or raid');
  return saved;
}

export function refugeCheckpointGateFields(state,gates,motors){
  return motors?{version:3,at:state.elapsed,gates:gates.map(({id,gateOpen})=>({id,opening:gateOpen})),motors}:refugeGateFields(gates);
}

export function captureRefugeReturnCheckpoint(state,worker,spawnSequence,gates=[],motors=null,firstImpact){
  return validateRefugeReturnState(state,{...refugeCheckpointGateFields(state,gates,motors),actorId:actorNumber(worker.id),
    animalId:actorNumber(state.raid.animals[0].id),spawnSequence,personId:worker.personId,contractDay:worker.contractDay,
    centerId:worker.centerId,villageId:worker.villageId,pose:refugeWorkerPose(worker),...(firstImpact===undefined?{}:{firstImpact})});
}

export function copyRestoredRefugeReturn(value){
  const {version,authorityEpoch,nativeSession,retiredSequence,actorId,animalId,at,pose}=value??{};
  if(version!==1||typeof authorityEpoch!=='string'||!authorityEpoch||
     ![nativeSession,retiredSequence,actorId,animalId].every(id)||actorId===animalId||!Number.isFinite(at)||at<0)
    throw Error('Invalid restored native refuge return');
  return Object.freeze({version,authorityEpoch,nativeSession,retiredSequence,actorId,animalId,at,pose:copyPose(pose)});
}
