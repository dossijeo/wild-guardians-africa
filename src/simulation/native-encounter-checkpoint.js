import {hasRaidFootprint} from './raid-wave-profile.js';
import {nativeRecoveryStrikeWindow} from '../world/native-animal-crop-resource.js';
import {nativeEntityNumericId} from '../world/native-entity-id.js';
import {LOCOMOTION} from './locomotion-calibration.js';
import {RECOVERY_EXIT_SECONDS,WORKER_RECOVERY,workerGetUpMatchesProfile,workerRecoveryExitRemaining} from './worker-recovery.js';
import {copyNativeHomeRouteAttestation} from '../world/native-home-route.js';
import {nativeDesertRefugeLayout,recoveredFlightImpactMatches,sameCheckpointGateOpenings} from '../world/native-refuge-return.js';
import {savedRaidStrike} from './raids.js';

function validateFarmBirthApproach(state,marker){
 const {workerId,animalId,hit,spawn,fallEnd,getUpEnd,strike,homeProgram,retreat}=marker,[worker]=state.workers,raid=state.raid,animal=raid?.animals[0];
 const repeat=marker.confirmedCenterHits;
 const first=state.events.find(event=>event.id==='event-'+hit),birth=state.events.find(event=>event.id==='event-'+spawn);
 const village=state.villages.find(item=>item.id===worker?.villageId),home=village?.entry??village;
 const center=state.structures.find(item=>item.id===worker?.centerId);
 const claim='center:'+center?.id+':'+animal?.id;
 const getUp=worker?.recovery;
 const inRecovery=state.elapsed>=fallEnd;
 const recoveryMatches=homeProgram?worker?.fallRemaining===0&&!getUp&&homeProgram.startTime<=state.elapsed&&state.elapsed<homeProgram.endTime&&
  homeProgram.endTime>(retreat?.endTime??strike.end)&&homeProgram.exitRemaining===worker.recoveryExitRemaining&&
  Math.abs(homeProgram.exitRemaining-workerRecoveryExitRemaining(state.elapsed-homeProgram.startTime))<1e-10&&
  homeProgram.path.at(-1).x===Math.fround(home?.x)&&homeProgram.path.at(-1).z===Math.fround(home?.z):
  inRecovery?worker?.fallRemaining===0&&getUp&&workerGetUpMatchesProfile(worker,copyEncounterGetUp(getUp))&&
  Math.abs(state.elapsed-fallEnd-getUp.elapsed)<1e-8&&state.elapsed<getUpEnd:
  !getUp&&worker?.fallRemaining>0&&fallEnd>state.elapsed&&Math.abs(fallEnd-state.elapsed-worker.fallRemaining)<=1e-8;
 if(state.biome!=='desierto'||state.workers.length!==1||worker?.id!=='worker-'+workerId||
    worker.status!=='fleeing'||worker.hits!==1||worker.incapacitated||!recoveryMatches||
    (!homeProgram&&worker.recoveryExitRemaining)||worker.path!==null||worker.taskId||worker.crateId||worker.raidReturn||worker.nativeRouteAdmission||
    !['x','z',homeProgram?'heading':'downHeading','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>Number.isFinite(worker[key]))||
    !home||!coord(home.x)||!coord(home.z)||birth?.type!=='RaidSpawned'||
    birth.raidFacts?.id!==raid?.id||birth.raidFacts?.actors.length!==1||birth.raidFacts.actors[0].id!==animal?.id||
    birth.raidFacts.actors[0].hitsRemaining!==4||!raid?.daytime||raid.animals.length!==1||animal.id!=='animal-'+animalId||
    !hasRaidFootprint(animal)||(retreat?animal.hitsRemaining!==0||animal.hitApplied!==true||animal.attackRemaining!==0||
      animal.status!==(retreat.departure?'retreating':'walking')||animal.targetId||animal.reservation||animal.approach||animal.path||
      Object.keys(raid.reservations).length:
      animal.hitsRemaining!==birth.raidFacts.actors[0].hitsRemaining-1-repeat||animal.hitApplied!==false||!strike&&(animal.status!=='walking'||animal.attackId||animal.attackRemaining))||
    animal.approachShieldId||animal.magicDown||animal.magicStunUntil>state.elapsed||
    (animal.path!==null&&(!validPath(animal.path)||animal.path.length!==1||
      animal.path[0].x!==Math.fround(animal.approach?.x)||animal.path[0].z!==Math.fround(animal.approach?.z)))||
    !['x','z','heading','motionPhase'].every(key=>Number.isFinite(animal[key]))||
    center?.kind!=='center'||center.status!=='intact'||(!retreat&&(animal.targetId!==center.id||animal.reservation!==claim||
      raid.reservations[claim]!==animal.id||!coord(animal.approach?.x)||!coord(animal.approach?.z)))||
    state.structures.some(item=>item.gate&&item.status!=='ruined')||
    first?.type!=='WorkerHit'||first.targetId!==worker.id||first.animalId!==animal.id||first.collision!==true||
    !Number.isFinite(first.pushed)||first.pushed<=0||!Number.isFinite(first.simulationTime)||
    !Number.isFinite(birth.simulationTime)||first.simulationTime<=birth.simulationTime||
    first.simulationTime-birth.simulationTime>.021||first.simulationTime>state.elapsed||
    getUpEnd!==fallEnd+WORKER_RECOVERY[worker.profile]?.duration)
  throw Error('Saved Farm birth differs from its first impact or approach');
 if(retreat)return validateFarmBirthRetreat(state,marker,worker,animal,center,home,birth,first);
 const savedStrike=strike?savedRaidStrike(animal):null;
 if(strike&&(!savedStrike||strike.attackId!==savedStrike.attackId||strike.attackId<=hit||strike.attackId>=state.sequence||
    strike.start<first.simulationTime||strike.start>state.elapsed||
    Math.abs(strike.end-strike.start-savedStrike.duration)>1e-8||
    strike.end!==state.elapsed+savedStrike.remaining||
    animal.x!==Math.fround(animal.approach.x)||animal.z!==Math.fround(animal.approach.z)))
   throw Error('Saved Farm birth strike differs from its confirmed action');
 if(strike){
  const resolved=state.events.filter(event=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)&&
    event.species===animal.species&&event.simulationTime>=first.simulationTime);
  const previous=resolved.at(-1);
  if(resolved.length!==repeat||repeat&&(previous.id!=='event-'+strike.previousImpact||
     !(strike.start>previous.simulationTime&&strike.start-previous.simulationTime<=.021)||
     new Set(resolved.map(event=>event.attackId)).size!==repeat||
     resolved.some((event,i)=>{
      const pose=event.presentation?.animal;
      return event.type!=='AnimalLogicalHit'||event.attackId===animal.attackId||event.targetId!==center.id||
       !pose||pose.x!==animal.x||pose.z!==animal.z||pose.heading!==animal.heading||
       i>0&&event.simulationTime<=resolved[i-1].simulationTime;
     })))
   throw Error('Saved Farm birth strike differs from its preceding impacts');
 }
 return {marker,worker,animal,target:center,refuge:home,savedStrike};
}

function validateFarmBirthRetreat(state,marker,worker,animal,center,refuge,birth,first){
 const {retreat,homeProgram}=marker;
 const {spawn,exit,species}=birth.raidFacts.actors[0];
 const resolved=state.events.filter(event=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)&&
   event.species===animal.species&&event.simulationTime>=first.simulationTime);
 const departures=state.events.filter(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id&&
   event.simulationTime>=birth.simulationTime);
 const last=resolved.at(-1),departure=departures[0];
 const attack=event=>nativeEntityNumericId(event.attackId);
 if(species!==animal.species||!coord(exit?.x)||!coord(exit?.z)||
    exit.x!==animal.exit?.x||exit.z!==animal.exit?.z||spawn?.x!==animal.spawn?.x||spawn?.z!==animal.spawn?.z||
    retreat.startTime<=homeProgram.startTime||retreat.startTime>state.elapsed||state.elapsed>=retreat.endTime||
    resolved.length!==marker.confirmedCenterHits||last.id!=='event-'+retreat.impact||last.attackId!==animal.attackId||last.simulationTime!==retreat.startTime||
    (retreat.departure?departures.length!==1||departure.id!=='event-'+retreat.departure||
      departure.id!=='event-'+(retreat.impact+1)||departure.species!==species||departure.hitsRemaining!==0||
      departure.reason!=='budget-exhausted'||departure.simulationTime<=retreat.startTime||
      departure.simulationTime-retreat.startTime>.021||departure.simulationTime>state.elapsed:
      departures.length||state.elapsed!==retreat.startTime||animal.x!==retreat.x||animal.z!==retreat.z||
      animal.heading!==retreat.yaw||animal.motionPhase!==retreat.phase))
  throw Error('Saved Farm birth retreat differs from its final impact or departure');
 let previousHp=null,previousSequence=marker.hit,previousTime=first.simulationTime;
 for(const event of resolved){
  const attackId=attack(event),id=nativeEntityNumericId(event.id);
  const damage=state.events.find(row=>row.id==='event-'+(id-1));
  const body=event.presentation?.animal,target=event.presentation?.target,health=damage?.structureHit;
  if(event.type!=='AnimalLogicalHit'||event.targetId!==center.id||!Number.isSafeInteger(attackId)||
     attackId<=previousSequence||event.attackId!=='attack-'+attackId||id!==attackId+2||event.id!=='event-'+id||
     event.simulationTime<=previousTime||
     !body||body.x!==retreat.x||body.z!==retreat.z||body.heading!==retreat.yaw||event.presentation.shield!==null||
     target?.kind!=='center'||target.x!==center.x||target.z!==center.z||
     damage?.type!=='StructureHit'||damage.targetId!==center.id||damage.animalId!==animal.id||damage.simulationTime!==event.simulationTime||
     health?.kind!=='center'||health.maxHp!==center.maxHp||!Number.isFinite(health.previousHp)||
     !Number.isFinite(health.hp)||health.previousHp<=health.hp||health.hp<=0||
     (previousHp!==null&&health.previousHp!==previousHp))
   throw Error('Saved Farm birth retreat differs from the confirmed damage history');
  previousHp=health.hp;previousSequence=id;previousTime=event.simulationTime;
 }
 if(previousHp!==center.hp)throw Error('Saved Farm birth retreat differs from the confirmed center health');
 return {marker,worker,animal,exit,target:center,refuge,savedStrike:null};
}

function validateApproachCheckpoint(state,marker){
 const {workerId,animalId,hit,spawn,approachPath}=marker;
 const worker=state.workers[0],raid=state.raid,animal=raid?.animals[0];
 const first=state.events.find(event=>event.id==='event-'+hit);
 const birth=state.events.find(event=>event.id==='event-'+spawn);
 const impact=first?.nativeHomeImpact;
 const disabled=worker?.incapacitated;
 const spent=disabled?2:1;
 const second=state.events.find(event=>event.type==='WorkerIncapacitated'&&event.targetId===worker?.id&&event.simulationTime>=first?.simulationTime);
 const {gate,getUp}=marker,layout=gate&&nativeDesertRefugeLayout(state);
 const village=state.villages.find(item=>item.id===worker?.villageId),refuge=village?.entry??village;
 const target=state.structures[0],claim='center:'+target?.id+':'+animal?.id;
 if(state.biome!=='desierto'||state.workers.length!==1||worker?.id!=='worker-'+workerId||
    worker.status!==(disabled?'incapacitated':'fleeing')||worker.hits!==spent||
    (getUp?worker.fallRemaining!==0||!worker.recovery||Object.keys(getUp).some(key=>getUp[key]!==worker.recovery[key])||
      getUp.travelLimit!==worker.recovery.travelLimit||!workerGetUpMatchesProfile(worker,getUp):
      !(worker.fallRemaining>0)||!Number.isFinite(worker.fallRemaining)||worker.recovery)||
    worker.recoveryExitRemaining||worker.nativeRouteAdmission||
    worker.taskId||worker.crateId||worker.raidReturn||worker.path!==null||
    !['x','z','downHeading','runPhase','walkPhase','carryPhase','runRemaining'].every(k=>Number.isFinite(worker[k]))||
    !raid?.daytime||raid.animals.length!==1||animal?.id!=='animal-'+animalId||!hasRaidFootprint(animal)||
    !['walking','entering'].includes(animal.status)||!Number.isSafeInteger(animal.hitsRemaining)||animal.hitsRemaining<1||animal.hitApplied!==false||
    animal.attackRemaining!==0||animal.attackId||animal.approachShieldId||animal.magicDown||animal.magicStunUntil>state.elapsed||
    !['x','z','motionPhase','heading'].every(k=>Number.isFinite(animal[k]))||
    target?.kind!=='center'||target.status!=='intact'||animal.targetId!==target.id||animal.reservation!==claim||
    raid.reservations[claim]!==animal.id||!animal.approach||
    approachPath.at(-1).x!==Math.fround(animal.approach.x)||approachPath.at(-1).z!==Math.fround(animal.approach.z)||
    (gate?layout?.gates.length!==1||layout.gates[0].material!=='zarzas'||!sameCheckpointGateOpenings(layout.gates,marker):
      state.structures.some(structure=>structure.gate&&structure.status!=='ruined'))||
    birth?.type!=='RaidSpawned'||!Number.isFinite(birth.simulationTime)||birth.raidFacts?.id!==raid.id||
    birth.raidFacts.actors?.length!==1||birth.raidFacts.actors[0].id!==animal.id||
    birth.raidFacts.actors[0].species!==animal.species||birth.raidFacts.actors[0].hitsRemaining!==animal.hitsRemaining+spent||
    first?.type!=='WorkerHit'||first.targetId!==worker.id||first.animalId!==animal.id||
    !Number.isFinite(first.simulationTime)||first.simulationTime<birth.simulationTime||first.simulationTime>state.elapsed||
    impact?.version!==1||impact.event!==hit||impact.at!==first.simulationTime||
    impact.x!==worker.x||impact.z!==worker.z||impact.heading!==worker.downHeading||
    !!second!==!!disabled||second&&(second.animalId!==animal.id||second.simulationTime>state.elapsed))
   throw Error('Invalid saved encounter after the first impact');
 if(getUp){
  const fall=LOCOMOTION.sources.find(source=>source.profile===worker.profile)?.fallSeconds;
  // The impact's own substep can consume up to 20 ms of Fall before publication.
  const lead=fall+getUp.elapsed-(state.elapsed-first.simulationTime);
  if(!(lead>=-1e-8&&lead<=.02+1e-8))throw Error('Saved encounter GetUp differs from the impact clock');
 }
 const home=copyNativeHomeRouteAttestation(impact.home);
 if(home.reference.actorId!==workerId||home.reference.sourceRequest?.raidSpawnSequence!==spawn||
    home.reference.worldBoundary.effectiveTime>impact.at||home.reference.endTime<impact.at||
    (gate?home.gateIds.length!==1||home.gateIds[0]!==nativeEntityNumericId(gate.id)||!refuge||
      !recoveredFlightImpactMatches(state,worker,animal,birth,refuge,{
       actorId:workerId,villageId:worker.villageId,spawnSequence:spawn,firstImpact:hit,
      }):home.gateIds.length))
   throw Error('First impact lacks its historical Home source');
 const exit=animal.exit??animal.spawn;
 if(!Number.isFinite(exit?.x)||!Number.isFinite(exit?.z))throw Error('Invalid saved encounter exit');
 return {marker,worker,animal,exit,target,refuge};
}

// Only the disk adapter understands the old phase-specific version codes.
export const FARM_BIRTH_FORMAT=12;
function upgradeFarmBirth(value){
 const {version}=value;
 const home=version===10||version===11,retreat=version===11;
 if(Object.keys(value).length!==(version===6?7:home?9:8)||
    Object.hasOwn(value,'confirmedCenterHits')||Object.hasOwn(value,'homeProgram')!==home||
    Object.hasOwn(value,'retreat')!==retreat||Object.hasOwn(value,'strike')!==(version!==6&&!retreat))
   throw Error('Invalid saved Farm birth program set');
 return {...value,version:FARM_BIRTH_FORMAT,confirmedCenterHits:retreat?3:home?2:Math.max(0,version-7)};
}

export function copyNativeEncounterCheckpoint(value){
 if([6,7,8,9,10,11].includes(value?.version))value=upgradeFarmBirth(value);
 const {version,workerId,animalId,hit,home,spawn,approachPath,gate,getUp}=value??{};
 if(version===FARM_BIRTH_FORMAT){
  const {fallEnd,getUpEnd,strike,homeProgram,retreat,confirmedCenterHits:repeat}=value;
  // A strike consumes its quota only at impact. Retreat is possible only
  // after exhaustion. The simultaneous Home must be independently proved.
  if(!Number.isInteger(repeat)||repeat<0||repeat>3||
     Object.keys(value).length!==8+Number(!!strike)+Number(!!retreat)+Number(!!homeProgram)||
     !!retreat!==(repeat===3)||retreat&&(!homeProgram||strike)||
     homeProgram&&repeat<2||!strike&&!retreat&&repeat!==0||
     ![workerId,animalId,hit,spawn].every(id=>Number.isSafeInteger(id)&&id>0)||
     workerId===animalId||hit!==spawn+1||!Number.isFinite(fallEnd)||!Number.isFinite(getUpEnd)||
     fallEnd<0||getUpEnd-fallEnd<.5||getUpEnd-fallEnd>5)
   throw Error('Invalid saved Farm birth approach');
  const base={version,workerId,animalId,hit,spawn,fallEnd,getUpEnd,confirmedCenterHits:repeat};
  if(!strike&&!retreat)return Object.freeze(base);
  if(retreat){
   const {startTime,endTime,x,z,yaw,phase,impact,departure}=retreat??{};
   if(strike!==undefined||!retreat||Object.keys(retreat).length!==8||
      ![startTime,endTime,yaw,phase].every(Number.isFinite)||startTime<=getUpEnd||endTime<=startTime||phase<0||
      !coord(x)||!coord(z)||!Number.isSafeInteger(impact)||impact<=hit||!Number.isSafeInteger(departure)||
      departure<0||departure!==0&&departure!==impact+1)throw Error('Invalid saved Farm birth retreat program');
   return Object.freeze({...base,homeProgram:copyFarmBirthHomeProgram(homeProgram,getUpEnd),
     retreat:Object.freeze({startTime,endTime,x,z,yaw,phase,impact,departure})});
  }
  const {attackId,start,end,previousImpact}=strike;
  const window=nativeRecoveryStrikeWindow(strike,fallEnd,getUpEnd,repeat>0,!!homeProgram);
  if(!strike||Object.keys(strike).length!==(repeat?4:3)||!Number.isSafeInteger(attackId)||attackId<=hit||
     !window||repeat&&(!Number.isSafeInteger(previousImpact)||previousImpact<=hit||previousImpact>=attackId))
   throw Error('Invalid saved Farm birth strike');
  return Object.freeze({...base,strike:Object.freeze({attackId,start,end,...(repeat?{previousImpact}:{})}),
    ...(homeProgram?{homeProgram:copyFarmBirthHomeProgram(homeProgram,getUpEnd)}:{})});
 }
 if(![1,2,3,4,5].includes(version)||![workerId,animalId,hit].every(id=>Number.isSafeInteger(id)&&id>0)||
    workerId===animalId||Object.keys(value).length!==3+version+(version===3&&getUp?1:0))
  throw Error('Invalid native encounter checkpoint');
 if(version===1)return Object.freeze({version,workerId,animalId,hit});
 if(version>=3){
  if(version>=4&&(!gate||Object.keys(gate).length!==2||typeof gate.id!=='string'||!/^structure-[1-9]\d*$/.test(gate.id)||
     !Number.isSafeInteger(nativeEntityNumericId(gate.id))||gate.opening!==1))throw Error('Invalid saved first Fall gate');
  if(!Number.isSafeInteger(spawn)||spawn<=0||hit!==spawn+1||!validPath(approachPath))
   throw Error('Invalid saved encounter origin or approach corridor');
  return Object.freeze({version,workerId,animalId,hit,spawn,approachPath:freezePath(approachPath),
    ...(version>=4?{gate:Object.freeze({id:gate.id,opening:gate.opening})}:{}),...(version===5||version===3&&getUp?{getUp:copyEncounterGetUp(getUp)}:{})});
 }
 const {villageId,x,z,exitRemaining,path}=home??{};
 if(!home||Object.keys(home).length!==5||!Number.isSafeInteger(villageId)||villageId<=0||
    !coord(x)||!coord(z)||!Number.isFinite(exitRemaining)||exitRemaining<0||exitRemaining>RECOVERY_EXIT_SECONDS||
    !validPath(path)||
    path.at(-1).x!==Math.fround(x)||path.at(-1).z!==Math.fround(z))
  throw Error('Invalid saved encounter Home path or exit phase');
 return Object.freeze({version,workerId,animalId,hit,home:Object.freeze({villageId,x,z,exitRemaining,
  path:freezePath(path)})});
}

function copyEncounterGetUp(value){
 const {elapsed,duration,heading,dx,dz,fraction,travelLimit}=value??{};
 if(![elapsed,duration,heading,dx,dz,fraction].every(Number.isFinite)||elapsed<0||elapsed>=duration||fraction<0||fraction>1||
    travelLimit!==undefined&&(!Number.isFinite(travelLimit)||travelLimit<0||travelLimit>1)||
    Object.keys(value).length!==(travelLimit===undefined?6:7))throw Error('Invalid native encounter GetUp');
 return Object.freeze({elapsed,duration,heading,dx,dz,fraction,...(travelLimit===undefined?{}:{travelLimit})});
}

const coord=n=>Number.isFinite(n)&&Math.abs(n)<2147483000;
const validPath=path=>Array.isArray(path)&&path.length>=1&&path.length<=4096&&
 path.every(p=>p&&Object.keys(p).length===2&&coord(p.x)&&coord(p.z)&&p.x===Math.fround(p.x)&&p.z===Math.fround(p.z));
const freezePath=path=>Object.freeze(path.map(({x,z})=>Object.freeze({x,z})));

function copyFarmBirthHomeProgram(value,getUpEnd){
 const {startTime,endTime,x,z,yaw,runPhase,walkPhase,carryPhase,runRemaining,exitRemaining,path}=value??{};
 if(!value||Object.keys(value).length!==11||!coord(x)||!coord(z)||!Number.isFinite(yaw)||
    ![runPhase,walkPhase,carryPhase,runRemaining,exitRemaining].every(n=>Number.isFinite(n)&&n>=0)||
    exitRemaining>RECOVERY_EXIT_SECONDS||!Number.isFinite(startTime)||startTime<getUpEnd||
    startTime-getUpEnd>.020000001||!Number.isFinite(endTime)||endTime<=startTime||!validPath(path))
  throw Error('Invalid saved Farm birth Home program');
 return Object.freeze({startTime,endTime,x,z,yaw,runPhase,walkPhase,carryPhase,runRemaining,exitRemaining,path:freezePath(path)});
}

export function nativeEncounterCheckpointActors(state,value){
 const marker=copyNativeEncounterCheckpoint(value);
 if(marker.version===FARM_BIRTH_FORMAT)return validateFarmBirthApproach(state,marker);
 if(marker.version>=3)return validateApproachCheckpoint(state,marker);
 const {workerId,animalId,hit,home}=marker;
 const worker=state.workers[0],animal=state.raid?.animals[0];
 const fact=state.events.find(event=>event.id==='event-'+hit);
 const retreat=state.events.find(event=>event.id==='event-'+(hit+1));
 if(state.biome!=='desierto'||state.workers.length!==1||nativeEntityNumericId(worker.id)!==workerId||
    worker.hits!==2||!worker.incapacitated||worker.status!=='incapacitated'||
    worker.taskId||worker.crateId||worker.nativeRouteAdmission||
    ![worker.x,worker.z].every(Number.isFinite)||
    fact?.type!=='WorkerIncapacitated'||fact.targetId!==worker.id||fact.animalId!=='animal-'+animalId||
    !Number.isFinite(fact.simulationTime)||fact.simulationTime>state.elapsed||
    retreat?.type!=='AnimalRetreating'||retreat.targetId!==fact.animalId||retreat.reason!=='budget-exhausted'||
    retreat.simulationTime!==fact.simulationTime||
    state.raid&&(!state.raid.daytime||state.raid.animals.length!==1||animal?.id!==fact.animalId||
      !hasRaidFootprint(animal)||animal.status!=='retreating'||animal.hitsRemaining!==0||
      animal.attackRemaining>0||animal.targetId||animal.reservation||animal.magicDown||animal.magicStunUntil>state.elapsed||
      ![animal.x,animal.z,animal.motionPhase,animal.heading].every(Number.isFinite))||
    !state.raid&&!state.events.some(event=>event.type==='RaidEnded'&&event.simulationTime>=fact.simulationTime&&event.simulationTime<=state.elapsed))
  throw Error('Native encounter checkpoint differs from the completed hit');
 if(home){
  const village=state.villages.find(v=>v.id===worker.villageId),entry=village?.entry??village;
  if(state.raid||!village||nativeEntityNumericId(village.id)!==home.villageId||entry.x!==home.x||entry.z!==home.z||
     worker.recovery||worker.fallRemaining||worker.recoveryExitRemaining!==home.exitRemaining||
     worker.path!==null||worker.gateWaiting!==false||worker.raidReturn||
     !['heading','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>Number.isFinite(worker[key])))
   throw Error('Invalid saved encounter Home worker or refuge');
 }else if(worker.recoveryExitRemaining||!(worker.fallRemaining>0||worker.recovery)||!Number.isFinite(worker.downHeading)||
    fact.presentation?.x!==worker.x||fact.presentation?.z!==worker.z)
  throw Error('Native encounter checkpoint differs from the completed hit');
 const exit=animal&&(animal.exit??animal.spawn);
 if(animal&&![exit?.x,exit?.z].every(Number.isFinite))throw Error('Invalid saved encounter exit');
 return {marker,worker,animal,exit,home};
}
