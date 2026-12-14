import {nativeCarryRaid,nativeDamagedGateTarget,nativeCenterCollapseImpact,nativeCropRouteSubject,nativeGateCenterSuccessor,nativeRaidFlightWorker,nativeMovingHomeCenterRaid,nativeMovingHomeCropRaid,savedMovingHomeFlightRetreat,savedRaidStrike} from './raids.js';
import {checkpointGateOpenings,nativeDesertRefugeLayout,recoveredFlightImpactMatches,refugeWorkerPose,sameCheckpointGateOpenings,sameRefugePose,validCheckpointGateOpening} from '../world/native-refuge-return.js';
import {isActiveGateMechanism,validGateOpening} from '../world/gate-passages.js';
import {CENTER_COLLAPSE_SECONDS,WALL_COLLAPSE_SECONDS} from './rules.js';
import {GATE_MOVE_SECONDS} from './gates.js';
import {RECOVERY_EXIT_SECONDS,workerRecoveryExitRemaining} from './worker-recovery.js';

const poseFields=['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'];
const positive=value=>Number.isSafeInteger(value)&&value>0;
const pointValue=value=>Number.isFinite(value)&&Math.abs(value)<2147483000;
const numberFromId=id=>Number(id?.split('-').at(-1));

export function nativeRaidFlightGateSuccessor(state){
 const animal=state.raid?.animals[0],site=nativeGateCenterSuccessor(state,animal,{allowUnboundHome:true});
 if(!site||site.worker.status!=='fleeing'||animal.status!=='walking'||animal.hitsRemaining!==site.remainingAfterGate||
    !nativeCropRouteSubject(state,animal,site.worker))return null;
 const due=site.hit.simulationTime+WALL_COLLAPSE_SECONDS;
 const collapsing=site.gate.status==='collapsing';
 const ruin=collapsing?null:state.events.find(event=>event.type==='StructureRuined'&&event.targetId===site.gate.id&&
   event.simulationTime>=due-1e-8&&event.simulationTime<=due+.020000001&&event.simulationTime<=state.elapsed);
 if(collapsing?(site.gate.collapseRemaining<=0||Math.abs(site.gate.collapseRemaining-(due-state.elapsed))>1e-8):!ruin)return null;
 // Intact solid walls restore through the spatial bootstrap. The flight
 // checkpoint describes the moving gate mechanisms and their reservations.
 const gates=state.structures.slice(1).filter(wall=>wall.status!=='ruined'&&
   !(wall.kind==='wall'&&wall.gate===false&&wall.status==='intact'&&wall.hp>0));
 if(gates.length+(ruin?1:0)>2||gates.some(wall=>!isActiveGateMechanism(wall)||wall!==site.gate&&
   (wall.status!=='intact'||wall.hp!==wall.maxHp||!validCheckpointGateOpening({id:wall.id,opening:wall.gateOpen}))))return null;
 return {site,gates,collapse:{gateId:site.gate.id,hitId:site.hit.id,...(ruin?{ruinId:ruin.id}:{})}};
}

export function copyFarmStopCut(value,at,gate,gates){
 const {startTime,pose,motionFlags,motor,motors,endTime,waiting}=value??{};
 if(!Number.isFinite(startTime)||startTime<0||startTime>=at||
    !pose||!poseFields.every(key=>pointValue(pose[key]))||poseFields.slice(3).some(key=>pose[key]<0)||
    ![0,1].includes(motionFlags)||typeof waiting!=='boolean'||!Number.isFinite(endTime)||endTime<=at)
  throw Error('Invalid saved Farm stop program');
 const copyMotor=(row,owner)=>{
  if(!owner||!row||!validGateOpening(row.from)||row.from>=1||row.target!==1||!Number.isFinite(row.at)||row.at<startTime||
     !Number.isFinite(row.endsAt)||row.endsAt<=row.at||endTime<row.endsAt||
     (at<=row.at?owner.opening!==row.from:at>=row.endsAt?owner.opening!==row.target:false))
   throw Error('Invalid saved Farm stop program');
  return {from:row.from,target:row.target,at:row.at,endsAt:row.endsAt};
 };
 const program={startTime,pose:Object.fromEntries(poseFields.map(key=>[key,pose[key]])),motionFlags};
 if(!gates){
  if(!gate||gate.reservedByHome!==undefined||motors!==undefined)throw Error('Invalid saved Farm stop program');
  return {...program,motor:copyMotor(motor,gate),endTime,waiting};
 }
 if(motor!==undefined||!Array.isArray(motors)||!motors.length||motors.length>gates.length)
  throw Error('Invalid saved Farm stop program');
 const remaining=new Map(gates.map(row=>[numberFromId(row.id),row]));
 const claims=[];
 for(const row of motors){
  const id=row?.gateId;
  claims.push({gateId:id,...copyMotor(row,remaining.get(id))});
  remaining.delete(id);
 }
 return {...program,motors:claims,endTime,waiting};
}

export function farmStopCutFromNative(row){
 const [startTime,x,z,yaw,runPhase,walkPhase,carryPhase,runRemaining,motionFlags]=row;
 const [endTime,waiting]=row.subarray(row.length-2),motors=[];
 if(row.length<16||(row.length-11)%5||![0,1].includes(waiting))throw Error('Invalid native Farm stop row');
 for(let i=9;i<row.length-2;i+=5){
  const [gateId,from,target,at,endsAt]=row.subarray(i,i+5);
  if(!positive(gateId))throw Error('Invalid native Farm stop row');
  motors.push({gateId,from,target,at,endsAt});
 }
 return {startTime,pose:{x,z,yaw,runPhase,walkPhase,carryPhase,runRemaining},motionFlags,motors,endTime,waiting:waiting===1};
}

function completedCenterRuin(state,animal,center){
 if(center.status!=='ruined'||center.hp!==0)return false;
 const hit=state.events.findLast(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&event.targetId===center.id);
 if(!hit)return false;
 const ruin=state.events.findLast(event=>event.type==='StructureRuined'&&event.targetId===center.id&&event.structureKind==='center');
 if(!ruin||ruin.presentation?.x!==center.x||ruin.presentation.z!==center.z||ruin.simulationTime>state.elapsed)return false;
 const due=hit.simulationTime+CENTER_COLLAPSE_SECONDS;
 return ruin.simulationTime>=due-1e-7&&ruin.simulationTime<=due+.0200001;
}

export function nativeRaidFlightCheckpointLayout(state){
 const worker=nativeRaidFlightWorker(state),animal=state.raid?.animals[0];
 const center=state.structures.find(structure=>structure.id===worker?.centerId);
 if(center?.kind!=='center')return null;
 const gateSuccessor=nativeRaidFlightGateSuccessor(state);
 if(gateSuccessor)return gateSuccessor;
 const movingHome=nativeMovingHomeCenterRaid(state,animal);
 if(movingHome&&center.status==='intact'&&['entering','walking'].includes(animal.status)&&
    state.structures.some(s=>s.gate&&nativeDamagedGateTarget(state,animal,s))&&
    nativeCropRouteSubject(state,animal,worker)?.target===center){
  const gates=state.structures.filter(isActiveGateMechanism);
  if(gates.length===2&&gates.every(gate=>validCheckpointGateOpening({id:gate.id,opening:gate.gateOpen})))
   return {gates,directCenter:true};
 }
 if(center.status!=='intact'){
  if(!movingHome||state.structures.length!==1||!savedMovingHomeFlightRetreat(state,animal,worker))return null;
  return nativeCenterCollapseImpact(state,animal,center)||completedCenterRuin(state,animal,center)?{gates:[]}:null;
 }
 if((state.biome==='sabana'||movingHome)&&state.structures.length===1)return {gates:[]};
 // The estuary handoff starts beyond the open Palisade's swept volume.
 if(movingHome&&state.biome==='manglares'&&['entering','walking'].includes(animal.status))return {gates:[state.structures[1]]};
 return nativeDesertRefugeLayout(state);
}

export function copyNativeRaidFlightCheckpoint(value){
 const {version,at,spawnSequence,actorId,animalId,personId,contractDay,villageId,centerId,workerPose,animalPose,homePath,homePending,farmStop,gate,gates,strike,retreat,homeOpening,homeRecovery,gateCollapse}=value??{};
 const gateSuccessor=version===7,ruined=gateSuccessor&&Object.hasOwn(gateCollapse??{},'ruinId');
 const eventId=id=>typeof id==='string'&&/^event-[1-9][0-9]*$/.test(id);
 const reserved=homePath!==undefined;
 const pendingRecovery=version===6,recovered=version===5||pendingRecovery;
 const pendingOpening=version===4,openingVersion=version===3||pendingOpening||gateSuccessor&&!!homeOpening;
 const openingMatchesStage=!openingVersion?homeOpening===undefined:
   !!homeOpening&&farmStop===undefined&&(pendingOpening?homePending===true&&!reserved&&homeOpening.waiting===false:reserved&&!homePending);
 if(![1,2,3,4,5,6,7].includes(version)||!Number.isFinite(at)||at<0||![spawnSequence,actorId,animalId].every(positive)||actorId===animalId||
    ![personId,villageId,centerId].every(id=>typeof id==='string'&&id)||!Number.isSafeInteger(contractDay)||contractDay<0||
    !workerPose||!poseFields.every(key=>Number.isFinite(workerPose[key]))||poseFields.slice(3).some(key=>workerPose[key]<0)||
    !animalPose||![animalPose.x,animalPose.z,animalPose.yaw,animalPose.phase].every(Number.isFinite)||animalPose.phase<0||
    (retreat===true?animalPose.targetId!==null||animalPose.reservation!==null:
      typeof animalPose.targetId!=='string'||!animalPose.targetId||typeof animalPose.reservation!=='string'||!animalPose.reservation)||
    retreat!==undefined&&(retreat!==true||!reserved||strike!==undefined)||
    strike!==undefined&&(!reserved||!strike||!positive(strike.attackId)||![0,1,2,3].includes(strike.clip)||
      !Number.isFinite(strike.duration)||strike.duration<=0||strike.duration>120||
      !Number.isFinite(strike.remaining)||strike.remaining<=0||strike.remaining>strike.duration)||
    homePending!==undefined&&(homePending!==true||farmStop!==undefined)||
    !openingMatchesStage||
    (gateSuccessor?!reserved||homePending||farmStop!==undefined||strike!==undefined||retreat!==undefined||
      !gateCollapse||Object.keys(gateCollapse).length!==(ruined?3:2)||
      !validCheckpointGateOpening({id:gateCollapse.gateId,opening:0})||!eventId(gateCollapse.hitId)||
      !Array.isArray(gates)||(ruined?
        !eventId(gateCollapse.ruinId)||gates.some(row=>row?.id===gateCollapse.gateId):
        !gates.some(row=>row?.id===gateCollapse.gateId&&row.opening===0&&row.reservedByHome===false)):gateCollapse!==undefined)||
    (recovered?!homeRecovery||Object.keys(homeRecovery).length!==3||
      (pendingRecovery?reserved||homePending!==true||homeRecovery.startedAt!==at||homeRecovery.exitRemaining!==RECOVERY_EXIT_SECONDS:!reserved||homePending)||
      farmStop!==undefined||strike!==undefined||retreat!==undefined||
      !positive(homeRecovery.firstImpact)||homeRecovery.firstImpact<=spawnSequence||
      !Number.isFinite(homeRecovery.startedAt)||homeRecovery.startedAt<0||homeRecovery.startedAt>at||
      !Number.isFinite(homeRecovery.exitRemaining)||homeRecovery.exitRemaining<0||homeRecovery.exitRemaining>RECOVERY_EXIT_SECONDS||
      Math.abs(homeRecovery.exitRemaining-workerRecoveryExitRemaining(at-homeRecovery.startedAt))>1e-12||
      gate?.opening!==1||gate.reservedByHome!==false:homeRecovery!==undefined)||
    (version===1||recovered?gates!==undefined||gate!==undefined&&(!validCheckpointGateOpening(gate)||
      gate.reservedByHome!==undefined&&(gate.reservedByHome!==false||!reserved&&!pendingRecovery)||reserved&&gate.reservedByHome!==false&&gate.opening!==1):
      gate!==undefined||!Array.isArray(gates)||gates.length<(ruined?0:openingVersion||gateSuccessor?1:2)||gates.length>(gateSuccessor?2:1024)||
      !gates.every(row=>validCheckpointGateOpening(row)&&typeof row.reservedByHome==='boolean'&&
        (!gateSuccessor||row.opening===0||row.opening===1||row.reservedByHome&&openingVersion)&&
        (!row.reservedByHome||reserved&&(row.opening===1||version===3||gateSuccessor&&openingVersion&&row.opening>0)))||new Set(gates.map(row=>row.id)).size!==gates.length)||
    (homePending||farmStop!==undefined?homePath!==undefined:!Array.isArray(homePath)||!homePath.length||homePath.length>4096||
      homePath.some(point=>!pointValue(point?.x)||!pointValue(point?.z)||point.x!==Math.fround(point.x)||point.z!==Math.fround(point.z))))
  throw Error('Invalid native raid flight checkpoint');
 let opening;
 if(homeOpening){
  const {waiting,motors}=homeOpening;
  const moving=new Map(gates.filter(row=>row.opening<1&&
    (pendingOpening?row.opening>0:row.reservedByHome&&(version===3||row.opening>0)))
    .map(row=>[numberFromId(row.id),row]));
  if(typeof waiting!=='boolean'||!Array.isArray(motors)||!motors.length||motors.length>moving.size||
     (version===3||gateSuccessor)&&motors.length!==moving.size)
   throw Error('Invalid saved Home gate opening');
  opening={waiting,motors:motors.map(({gateId,from,target,start,end}={})=>{
   const gate=moving.get(gateId),scheduled=start>=at;
   if(!gate||!validGateOpening(from)||target!==1||!Number.isFinite(start)||start<0||
      end!==start+(1-from)*GATE_MOVE_SECONDS||end<=at||
      (scheduled?version!==3||from!==0||gate.opening!==0:
        gate.opening<=from||Math.abs(gate.opening-(from+(at-start)/GATE_MOVE_SECONDS))>1e-9))
    throw Error('Invalid saved Home gate opening');
   moving.delete(gateId);
   return {gateId,from,target,start,end};
  })};
 }
 const pose=Object.fromEntries(poseFields.map(key=>[key,workerPose[key]]));
 const animal={x:animalPose.x,z:animalPose.z,yaw:animalPose.yaw,phase:animalPose.phase,
  targetId:animalPose.targetId,reservation:animalPose.reservation};
 return {version,at,spawnSequence,actorId,animalId,personId,contractDay,villageId,centerId,workerPose:pose,animalPose:animal,
  ...(gateSuccessor?{gateCollapse:{gateId:gateCollapse.gateId,hitId:gateCollapse.hitId,...(ruined?{ruinId:gateCollapse.ruinId}:{})}}:{}),
  ...(recovered?{homeRecovery:{firstImpact:homeRecovery.firstImpact,startedAt:homeRecovery.startedAt,exitRemaining:homeRecovery.exitRemaining}}:{}),
  ...(strike?{strike:{attackId:strike.attackId,clip:strike.clip,duration:strike.duration,remaining:strike.remaining}}:{}),...(retreat?{retreat}:{}),...(opening?{homeOpening:opening}:{}),
  ...(farmStop!==undefined?{farmStop:copyFarmStopCut(farmStop,at,gate,gates)}:homePending?{homePending}:{homePath:homePath.map(({x,z})=>({x,z}))}),
  ...(gates?{gates:gates.map(({id,opening,reservedByHome})=>({id,opening,reservedByHome}))}:
    gate?{gate:{id:gate.id,opening:gate.opening,...(gate.reservedByHome===false?{reservedByHome:false}:{})}}:{})};
}

export function savedRaidFlightHomeGateIds(marker){
 return checkpointGateOpenings(marker).filter(gate=>gate.reservedByHome!==false).map(gate=>numberFromId(gate.id));
}

export function nativeRaidFlightCheckpointActors(state,marker){
 const value=copyNativeRaidFlightCheckpoint(marker),worker=nativeRaidFlightWorker(state),[animal]=state.raid?.animals??[];
 const spawn=state.events.findLast(event=>event.type==='RaidSpawned'),village=state.villages.find(item=>item.id===value.villageId),home=village?.entry??village;
 const spawned=spawn?.raidFacts?.actors?.find(item=>item.id===animal?.id&&item.species===animal.species);
 const endpoint=value.homePath?.at(-1),approachEnd=animal?.path?.at(-1);
 const admission=value.farmStop?'pending-farm-flight-stop':value.homePending?'pending-raid-flight-resources':'native-home';
 const layout=nativeRaidFlightCheckpointLayout(state);
 const subject=animal&&nativeCropRouteSubject(state,animal,worker);
 const strike=value.strike,action=strike&&animal&&savedRaidStrike(animal);
 const collapse=layout?.collapse;
 const movingHome=!!collapse||nativeMovingHomeCenterRaid(state,animal),movingCrop=subject&&!subject.purpose&&nativeMovingHomeCropRaid(state,animal,worker);
 const pendingFixedHome=state.biome==='desierto'&&value.version===1&&value.homePending&&layout?.gates.length===0;
 const daytime=!movingHome;
 const exit=value.retreat?savedMovingHomeFlightRetreat(state,animal,worker):null;
 const recovery=value.homeRecovery;
 if(!layout||!sameCheckpointGateOpenings(layout.gates,value)||
    value.homeOpening?.motors.some(motor=>motor.start>=value.at)&&!layout.directCenter||
    (collapse?value.gateCollapse?.gateId!==collapse.gateId||value.gateCollapse.hitId!==collapse.hitId||value.gateCollapse.ruinId!==collapse.ruinId:!!value.gateCollapse)||
    state.biome==='manglares'&&value.gate?.reservedByHome!==false||
    state.elapsed!==value.at||state.raid?.daytime!==daytime||state.raid.animals.length!==1||
    !worker||!movingHome&&animal?.species!=='warthog'&&!nativeCarryRaid(state,animal,worker)||
    value.version===4&&(!movingHome||state.biome!=='desierto'||subject?.purpose!=='center'||!spawn||
      value.homeOpening.motors.some(motor=>motor.start>spawn.simulationTime))||
    movingHome&&(value.version!==4&&!pendingFixedHome&&!value.homePath?.length||!value.retreat&&subject?.purpose!=='center'&&!movingCrop)||
    (strike?state.biome!=='desierto'&&!movingHome||subject?.purpose!=='center'&&!movingCrop||!action||
      !Object.keys(strike).every(key=>strike[key]===action[key])||strike.attackId>=state.sequence||
      state.events.some(event=>event.attackId===animal.attackId&&['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type))||
      animal.x!==Math.fround(animal.approach.x)||animal.z!==Math.fround(animal.approach.z):
      !value.retreat&&!['entering','walking'].includes(animal.status))||value.farmStop&&(state.biome!=='desierto'||animal.status!=='entering'||subject?.purpose!=='center')||
    worker?.status!=='fleeing'||worker.hits!==(recovery?1:0)||
    worker.incapacitated||worker.recovery||(recovery?worker.recoveryExitRemaining!==recovery.exitRemaining:worker.recoveryExitRemaining)||worker.fallRemaining||worker.raidReturn||
    worker.taskId||worker.crateId||worker.path!==null||worker.gateWaiting!==(value.farmStop?.waiting??value.homeOpening?.waiting??false)||
    ![undefined,admission].includes(worker.nativeRouteAdmission)||value.homePending&&worker.running!==false||
    worker.id!=='worker-'+value.actorId||
    animal.id!=='animal-'+value.animalId||worker.personId!==value.personId||worker.contractDay!==value.contractDay||
    worker.villageId!==value.villageId||worker.centerId!==value.centerId||!home||
    !value.homePending&&!value.farmStop&&(endpoint.x!==Math.fround(home.x)||endpoint.z!==Math.fround(home.z))||
    !sameRefugePose(refugeWorkerPose(worker),value.workerPose)||
    animal.x!==value.animalPose.x||animal.z!==value.animalPose.z||animal.heading!==value.animalPose.yaw||
    animal.motionPhase!==value.animalPose.phase||animal.targetId!==value.animalPose.targetId||animal.reservation!==value.animalPose.reservation||
    (value.retreat?(!exit||spawned?.exit?.x!==exit.x||spawned.exit.z!==exit.z||
      !approachEnd||approachEnd.x!==Math.fround(exit.x)||approachEnd.z!==Math.fround(exit.z)):
      !subject||!strike&&(!approachEnd||approachEnd.x!==Math.fround(animal.approach.x)||approachEnd.z!==Math.fround(animal.approach.z)))||
    spawn?.id!=='event-'+value.spawnSequence||spawn.raidFacts?.daytime!==daytime||spawn.raidFacts.id!==state.raid.id||
    spawn.raidFacts.day!==state.day||spawn.simulationTime>value.at||
    !spawned||recovery&&(state.biome!=='desierto'||layout.gates[0]?.material!=='zarzas'||
      subject?.purpose!=='center'||spawned.hitsRemaining!==2||animal.hitsRemaining!==1||animal.hitApplied!==false||
      animal.attackRemaining!==0||animal.attackId||animal.magicDown||animal.magicStunUntil>value.at||
      !recoveredFlightImpactMatches(state,worker,animal,spawn,home,{...value,firstImpact:recovery.firstImpact})||
      state.events.find(event=>event.id==='event-'+recovery.firstImpact).simulationTime>recovery.startedAt)||
    state.events.some(event=>event.type==='RaidEnded'&&event.simulationTime>=spawn.simulationTime))
  throw Error('Native raid flight checkpoint differs from the saved cohort or destination');
 return {marker:value,worker,animal,home,...(collapse&&!collapse.ruinId?{gateCollapseSite:layout.site}:{})};
}

export function captureNativeRaidFlightCheckpoint(state,worker,animal,spawnSequence,homePath,gates=[],homeGateIds=[],farmStop=null,strike=null,homeOpening=null,homeRecovery=null,gateCollapse=null){
 const [gate]=gates,multiple=gates.length>1||!!homeOpening||!!gateCollapse;
 if(farmStop&&!multiple){
  const {motors,...program}=farmStop;
  farmStop={...program,motor:motors[0]};
 }
 const marker={version:gateCollapse?7:homeRecovery?(homePath?5:6):homeOpening?(homePath?3:4):multiple?2:1,at:state.elapsed,spawnSequence,actorId:numberFromId(worker.id),animalId:numberFromId(animal.id),
  personId:worker.personId,contractDay:worker.contractDay,villageId:worker.villageId,centerId:worker.centerId,
  workerPose:refugeWorkerPose(worker),animalPose:{x:animal.x,z:animal.z,yaw:animal.heading,phase:animal.motionPhase,
   targetId:animal.targetId,reservation:animal.reservation},...(farmStop?{farmStop}:homePath?{homePath}:{homePending:true}),
  ...(strike?{strike}:animal.status==='retreating'?{retreat:true}:{}),...(homeOpening?{homeOpening}:{}),...(homeRecovery?{homeRecovery}:{}),
  ...(gateCollapse?{gateCollapse}:{}),
  ...(multiple?{gates:gates.map(({id,gateOpen})=>({id,opening:gateOpen,reservedByHome:homeGateIds.includes(numberFromId(id))}))}:
    gate?{gate:{id:gate.id,opening:gate.gateOpen,...((homePath||homeRecovery)&&!homeGateIds.length?{reservedByHome:false}:{})}}:{})};
 return nativeRaidFlightCheckpointActors(state,marker).marker;
}
