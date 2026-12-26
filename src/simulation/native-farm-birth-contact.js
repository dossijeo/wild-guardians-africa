import {LOCOMOTION} from './locomotion-calibration.js';
import {WORKER_SPEED_MULTIPLIER} from './locomotion.js';
import {classifyWorkerEncounter,prepareWorkerEncounter} from './encounters.js';
import {advanceWorkerFarmArrival,walkTo} from './game.js';
import {assignRaidTarget,targetFor} from './raids.js';
import {operational} from './rules.js';
import {WORKER_RECOVERY,prepareWorkerRecovery,workerGetUpMatchesProfile} from './worker-recovery.js';
import {nativeEntityNumericId} from '../world/native-entity-id.js';
import {nativeHomeRequestContinuesHeldFarmArrival,sameNativeHomeRequestReference} from '../world/native-home-request-reference.js';
import {sameNativeFarmArrivalRouteReference} from '../world/native-farm-arrival-route.js';
import {createSpatialNavigationMovement} from '../world/wild-engine/spatial-navigation-movement.js';
import {FARM_BIRTH_FORMAT,nativeEncounterCheckpointActors} from './native-encounter-checkpoint.js';

export function createNativeFarmBirthContact({session,planner,nav,bodies}){
  const {wasm}=session.core;
  // The candidate spans Farm's Stop24 admission and a single Game substep.
  let retained=null;
  let falling=null;
  let publishedContact=null,publishedApproach=null,publishedReturn=null;

  function retain(state,worker,animal,spawn,farm){
    if(retained||!farm||state.biome!=='desierto'||state.raid?.daytime!==true||state.raid.animals.length!==1||
       state.raid.animals[0]!==animal||animal.species!=='warthog'||state.workers.length!==1||state.workers[0]!==worker||
       worker.hits!==0||worker.nativeRouteAdmission!=='pending-farm-flight-stop'||
       farm.actorId!==nativeEntityNumericId(worker.id)||Math.hypot(worker.x-animal.x,worker.z-animal.z)>=animal.radius+.28)
      return false;
    retained={state,raid:state.raid,worker,animal,spawn,farm,from:state.elapsed};
    publishedContact=publishedApproach=publishedReturn=null;
    return true;
  }

  function pending(state){
    const owner=retained;
    if(!owner||owner.impact||owner.state!==state||owner.raid!==state.raid||owner.from!==state.elapsed)return null;
    const {worker,animal,farm,spawn,raid}=owner;
    if(state.workers.length!==1||state.workers[0]!==worker||raid.animals.length!==1||raid.animals[0]!==animal||worker.hits!==0||
       worker.nativeRouteAdmission!=='pending-raid-flight-resources')return null;
    const home=planner.nativeHomeRequestReference(worker.id);
    const held=planner.nativeFarmArrivalHeldExecution(worker.id);
    const world=planner.nativeWorldResourceBoundary(),source=farm.worldBoundary;
    if(!world||!nativeHomeRequestContinuesHeldFarmArrival(home,held)||!sameNativeFarmArrivalRouteReference(held.sourceReference,farm)||
       home.raidSpawnSequence!==spawn||home.bodyId!==farm.bodyId||home.requestedAt!==state.elapsed||
       home.pose.x!==worker.x||home.pose.z!==worker.z||world.authorityEpoch!==source.authorityEpoch||
       world.nativeSession!==source.nativeSession||world.ticket<=source.ticket)return null;
    const pair=`${animal.id}:${worker.id}`;
    const contact=classifyWorkerEncounter(animal,worker,raid.encounterPositions??{},
      (raid.encounterContacts??raid.encounters??[]).includes(pair),(raid.encounterHits??[]).includes(pair));
    return contact?.collision&&contact.eligible?home:null;
  }

  function waitingForStop(state){
    const owner=retained;
    if(!owner||owner.state!==state||owner.raid!==state.raid||owner.worker.nativeRouteAdmission!=='pending-farm-flight-stop')return null;
    if(owner.from!==state.elapsed)throw Error('Farm birth moved before its native Stop');
    return owner;
  }

  function publishSpawn(state){
    const owner=waitingForStop(state);
    if(!owner||owner.spawnPublished)return null;
    owner.spawnPublished=true;
    return {version:1,kind:24,phase:'spawn',actorId:owner.farm.actorId,worldBoundary:owner.farm.worldBoundary};
  }

  function waitingForImpact(state,actorId){
    return retained?.spawnPublished===true&&retained.worker.id===actorId&&!!pending(state);
  }

  function prepare(state,at){
    prepareGetUpExit(state,at);
    prepareCivilReturn(state,at);
    const home=pending(state);
    if(!home)return null;
    const {worker,animal,spawn}=retained;
    if(animal.magicDown||animal.magicStunUntil>at)return null;
    const registry=bodies();
    const {rng,hit}=prepareWorkerEncounter({elapsed:at,rng:state.rng},nav,animal,worker,true);
    if(!hit?.push||hit.incapacitated||registry.id(animal.id)!==undefined)
      throw Error('Farm birth lost its first contact');
    const animalId=nativeEntityNumericId(animal.id);
    const world=planner.nativeWorldResourceBoundary();
    const body=registry.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
    const args=[home.nativeSession,home.actorId,home.requestSequence,spawn,animalId,body,at,worker.x,worker.z,hit.push.x,hit.push.z];
    try{
      session.actorSectorRevision({worker:true});
      if(wasm.nav_farm_birth_contact_prepare(...args)!==1)throw Error('Farm birth could not reserve the Stop24 contact');
    }catch(error){
      registry.remove(animal.id);
      throw error;
    }
    const impact={home,body,animalId,at,hit:state.sequence,rng,plan:hit,args,remaining:animal.hitsRemaining-1,
      world,animalX:animal.x,animalZ:animal.z,animalRadius:animal.radius};
    retained.impact=impact;
    return {home,body,at};
  }

  function prepareGetUpExit(state,at){
    const owner=falling;
    if(!owner||owner.rootExit||!owner.worker.recovery||workerFor(state,owner.animal,{includeGetUp:true})!==owner.worker)return;
    const {worker,animal,impact}=owner;
    const destination=prepareWorkerRecovery(worker,at-state.elapsed,nav)?.destination;
    if(!destination)return;
    const strike=planner.nativeAnimalCropState(animal.id)?.strike;
    if(!strike||animal.hitsRemaining!==1)throw Error('Farm birth GetUp exit lacks its active last strike');
    session.actorSectorRevision({worker:true});
    const args=[impact.home.nativeSession,impact.home.actorId,impact.hit,strike.attackId,strike.ticket,
      at,destination.x,destination.z,destination.heading];
    if(wasm.nav_farm_birth_get_up_prepare(...args)!==1)throw Error('Farm birth could not reserve the GetUp exit');
    owner.rootExit={args,destination,at,attack:strike.attackId,ticket:strike.ticket,from:state.elapsed};
  }

  function finishGetUp(state,worker,prepared){
    const owner=falling;
    if(!owner||owner.state!==state||owner.raid!==state.raid||owner.worker!==worker)return null;
    const exit=owner.rootExit,dest=prepared.destination;
    if(!exit||exit.consumed||exit.at!==state.elapsed||planner.nativeCausalClock().committedThrough!==exit.from||
       !['x','z','heading'].every(key=>dest[key]===exit.destination[key])||
       wasm.nav_farm_birth_get_up_commit(...exit.args)!==1)throw Error('Farm birth could not consume the exact GetUp exit');
    exit.consumed=true;
    return {at:exit.at,dest,attack:exit.attack,ticket:exit.ticket,consumeClock:exit.from};
  }

  function requestHome(state,worker){
    const owner=falling,exit=owner?.rootExit;
    if(!exit?.consumed||owner.state!==state||owner.raid!==state.raid||owner.worker!==worker)return false;
    const {impact}=owner;
    if(owner.flight||exit.at!==state.elapsed||worker.hits!==1||worker.recovery||worker.incapacitated||
       worker.x!==exit.destination.x||worker.z!==exit.destination.z||worker.heading!==exit.destination.heading||
       wasm.nav_farm_birth_get_up_home(impact.home.nativeSession,impact.home.actorId,impact.hit,exit.at)!==1)
      throw Error('Farm birth could not declare Home from its GetUp exit');
    const home=planner.nativeHomeRequestReference(worker.id);
    if(!home||home.flightRecoveryHit!==impact.hit||home.raidSpawnSequence!==owner.spawn||
       home.bodyId!==impact.home.bodyId||home.requestedAt!==exit.at)
      throw Error('Farm birth Home lost its original worker');
    owner.flight=Object.freeze({home,attack:exit.attack,ticket:exit.ticket,at:exit.at,from:exit.from,destination:exit.destination});
    Object.assign(worker,{nativeRouteAdmission:'pending-raid-flight-resources',running:false,gateWaiting:false});
    if(!planner.projectNativeHomeExecution(state,worker))throw Error('Farm birth Home could not project its pending pose');
    return true;
  }

  function requestRestoredHome(state){
    const owner=falling;
    if(!owner?.restoredHome||owner.state!==state||owner.raid!==state.raid||owner.flight)return false;
    const {worker,animal,impact}=owner;
    const strike=planner.nativeAnimalCropState(animal.id)?.strike;
    if(!strike||strike.at!==state.elapsed||strike.attackId!==owner.restoredHome.attackId||
       wasm.nav_farm_birth_restored_home_request(impact.home.nativeSession,impact.home.actorId,impact.hit,
         strike.attackId,strike.ticket,worker.recoveryExitRemaining)!==1)
      throw Error('Restored Farm birth Home lacks its acquired strike');
    const home=planner.nativeHomeRequestReference(worker.id);
    if(!home||home.requestedAt!==state.elapsed||home.bodyId!==impact.home.bodyId||
       home.flightRecoveryHit!==impact.hit||home.raidSpawnSequence!==owner.spawn)
      throw Error('Restored Farm birth Home has another native owner');
    owner.flight=Object.freeze({home,attack:strike.attackId,ticket:strike.ticket,at:state.elapsed,restored:true});
    Object.assign(worker,{nativeRouteAdmission:'pending-raid-flight-resources',running:false,gateWaiting:false});
    if(!planner.projectNativeHomeExecution(state,worker))throw Error('Restored Farm birth Home lost its saved pose');
    return true;
  }

  function planRetreat(state,animal,strike){
    const owner=falling,flight=owner?.flight;
    if(!flight||owner.state!==state||owner.raid!==state.raid||owner.animal!==animal||
       strike?.strike?.attackId!==flight.attack||animal.hitsRemaining!==0)return false;
    if(owner.retreat||strike.strike.ticket!==flight.ticket||planner.requestNativeRetreat(state,animal)!=='pending')
      throw Error('Farm birth lost the retreat from its final strike');
    const route=planner.nativeAnimalCropState(animal.id);
    if(route?.mode!==1||!route.retreat||route.previousStrike?.attackId!==flight.attack||
       route.previousStrike.ticket!==flight.ticket||route.body!==owner.impact.body)
      throw Error('Farm birth retreat has another native source');
    owner.retreat={at:state.elapsed,sequence:route.requestSequence,x:route.x,z:route.z,phase:route.phase};
    return true;
  }

  function beginRetreat(state,animal,route,dt){
    const owner=falling,retreat=owner?.retreat;
    if(!retreat||retreat.started||owner.state!==state||owner.raid!==state.raid||owner.animal!==animal)return false;
    if(animal.status!=='walking'||animal.targetId||animal.reservation||animal.hitsRemaining||
       route.mode!==2||route.requestSequence!==retreat.sequence||route.body!==owner.impact.body||
       route.executedThrough!==state.elapsed||state.elapsed!==retreat.at+dt||dt<=0||dt>.021||
       retreat.x!==animal.x||retreat.z!==animal.z||retreat.phase!==animal.motionPhase||
       Math.abs(route.phase-(retreat.phase+dt))>1e-10)
      throw Error('Farm birth retreat lost its first executed step');
    retreat.started=true;
    return true;
  }

  function prepareCivilReturn(state,at){
    const owner=falling;
    if(!owner?.retreat?.started||owner.state!==state||owner.raid!==state.raid||owner.civilReturn||
       owner.animal.status!=='retreating'||owner.worker.nativeRouteAdmission!=='native-home')return;
    const retreat=planner.nativeAnimalRouteBinding(owner.animal.id);
    if(!retreat||retreat.endTime>at||retreat.endTime<=state.elapsed)return;
    const worker=owner.worker,home=planner.nativeHomeRouteBinding(worker.id);
    const center=state.structures.find(s=>s.id===worker.centerId&&operational(s));
    if(!home||!center)throw Error('Farm birth return lost its active Home or center');
    const from=state.elapsed,dt=at-from;
    const next={...worker,status:'arriving',raidReturn:true,path:null};
    delete next.nativeRouteAdmission;
    const preview={...state,elapsed:at,time:state.time+dt,raid:null,events:[],workers:[next]};
    const statics=createSpatialNavigationMovement(session,preview);
    statics.setActiveBounds(nav.activeBounds);
    if(advanceWorkerFarmArrival(preview,next,center,dt,statics))
      throw Error('Farm birth return reached the farm during the first step');
    const corridor=civilReturnCorridor(preview,next,center,dt,statics);
    if(wasm.nav_farm_birth_return_prepare(home.reference.worldBoundary.nativeSession,at,home.assignmentSequence,
         home.reference.worldBoundary.ticket,retreat.assignmentSequence,next.x,next.z)!==1)
      throw Error('Farm birth could not reserve the first civil step');
    owner.civilReturn={at,from,home,retreat,next,fromX:worker.x,fromZ:worker.z,center,corridor};
  }

  function civilReturnCorridor(preview,first,center,dt,statics){
    if(!first.path?.length)throw Error('Farm birth return has no civil corridor');
    const walker={...first,path:first.path.map(point=>({...point}))};
    const projected={...preview,workers:[walker]};
    // Keep the original corridor through the first ordinary arrival sample.
    // No Game ticks, events or actor changes leave this isolated projection.
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    // Bound the projection by the actual ungated walk, not a frame count.
    // Reducing the simulation step must not shorten the admissible path.
    const metres=first.path.reduce((sum,p,i)=>sum+distance(i?first.path[i-1]:first,p),0);
    const step=LOCOMOTION.walkMetresPerSecond*WORKER_SPEED_MULTIPLIER*dt;
    const steps=Math.ceil(metres/step)+first.path.length;
    if(!(step>0)||!Number.isSafeInteger(steps))throw Error('Invalid Farm return clock or path');
    for(let i=0;i<steps;i++){
      const x=walker.x,z=walker.z;
      projected.elapsed+=dt;
      projected.time+=dt;
      if(!advanceWorkerFarmArrival(projected,walker,center,dt,statics)){
        if(walker.x===x&&walker.z===z)break;
        continue;
      }
      const last=first.path.findIndex((point,index)=>{
        const from=index?first.path[index-1]:first;
        return Math.abs(distance(from,walker)+distance(walker,point)-distance(from,point))<1e-8;
      });
      if(last>=0)return [...first.path.slice(0,last),{x:walker.x,z:walker.z}];
      break;
    }
    throw Error('Farm birth could not retain the ordinary arrival sample');
  }

  function finishCivilReturn(state,worker,endedRaid,event){
    const owner=falling,cut=owner?.civilReturn;
    if(!cut||owner.state!==state||owner.raid!==endedRaid||owner.worker!==worker)return false;
    const {at,from,home,retreat,next,fromX,fromZ,center,corridor}=cut;
    if(cut.consumed||state.raid||state.elapsed!==at||event.type!=='RaidEnded'||event.simulationTime!==at||
       planner.nativeCausalClock().committedThrough!==from||
       wasm.nav_farm_birth_return_consume(home.reference.worldBoundary.nativeSession,at,next.x,next.z)!==1)
      throw Error('Farm birth lost the exact RaidEnded substep');
    cut.consumed=true;
    for(const key of ['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining','running','path','destinationId','pathVersion'])
      worker[key]=next[key];
    delete worker.nativeRouteAdmission;
    worker.path=null;worker.destinationId=null;
    const sequence=wasm.nav_intent_transition_sequence();
    const {request}=planner.requestNativeFarmArrivalResources(state,worker,{canonical:true,retiredSequence:sequence});
    if(request?.requestSequence!==sequence+1||request.bodyId!==home.reference.bodyId||
       request.refugeSequence!==sequence||request.centerId!==nativeEntityNumericId(center.id)||
       request.pose.x!==next.x||request.pose.z!==next.z)
      throw Error('Farm birth return lost its retained body');
    const size=corridor.length,pointer=wasm.nav_intent_attack_route_input_ptr(size);
    if(!pointer)throw Error('Farm birth could not allocate its return corridor');
    const points=new Float32Array(wasm.memory.buffer,pointer,size*2);
    corridor.forEach(({x,z},i)=>{points[i*2]=x;points[i*2+1]=z;});
    if(wasm.nav_farm_birth_return_corridor(request.nativeSession,request.actorId,request.requestSequence,size)!==1)
      throw Error('Farm birth return corridor differs from its Farm request');
    worker.nativeRefugeSequence=sequence;
    publishedReturn=Object.freeze({at,from,home,retreat,fromX,fromZ,sequence,
      raidEnd:nativeEntityNumericId(event.id),center:request.centerId,pose:request.pose});
    return true;
  }

  function consume(state,worker,animal,{collision,pushed,presentation}){
    const owner=retained;
    if(!owner||owner.worker!==worker||owner.animal!==animal||owner.raid!==state.raid)return null;
    const {impact,from}=owner;
    if(!impact||impact.consumed||owner.state!==state||state.elapsed!==impact.at||state.sequence!==impact.hit||!collision||
       worker.nativeRouteAdmission!=='pending-raid-flight-resources'||
       state.rng!==impact.rng||animal.hitsRemaining!==impact.remaining||worker.hits!==impact.plan.hits||
       worker.x!==impact.plan.push.x||worker.z!==impact.plan.push.z||pushed!==impact.plan.push.distance||
       presentation.x!==impact.plan.presentation.x||presentation.z!==impact.plan.presentation.z||presentation.elapsed!==impact.at||
       planner.nativeCausalClock().committedThrough!==from)
      throw Error('Game impact differs from the reserved Farm birth contact');
    if(wasm.nav_farm_birth_contact_consume(...impact.args,impact.hit)!==1||
       wasm.nav_farm_birth_contact_current(impact.home.actorId,impact.home.bodyId,impact.hit)!==1)
      throw Error('Farm birth could not consume the exact Stop24 contact');
    const sequence=wasm.nav_intent_transition_sequence();
    if(sequence!==impact.home.requestSequence+1)throw Error('Farm birth contact has another native sequence');
    publishedContact=Object.freeze({home:impact.home,world:impact.world,from,at:impact.at,hit:impact.hit,sequence,
      animal:impact.animalId,animalBody:impact.body,animalX:impact.animalX,animalZ:impact.animalZ,animalRadius:impact.animalRadius});
    impact.consumed=true;
    falling=owner;
    delete worker.nativeRouteAdmission;
    return publishedContact;
  }

  function approach(state,animal){
    const owner=retained,impact=owner?.impact;
    if(!impact?.consumed||owner.state!==state||owner.raid!==state.raid||owner.animal!==animal)return null;
    const {worker,from}=owner;
    const event=state.events.at(-1);
    if(state.elapsed!==impact.at||owner.approach||event?.type!=='WorkerHit'||event.targetId!==worker.id||
       event.animalId!==animal.id||event.id!==`event-${impact.hit}`||event.simulationTime!==impact.at||
       animal.status!=='entering'||animal.path||animal.targetId||animal.reservation||!worker.fallRemaining)
      throw Error('Farm birth lost the Game boundary for the first approach');

    const selection=targetFor(state,animal,{...nav,intentTaskPlanner:null});
    const {target,shieldId,approach:route}=selection??{};
    if(target?.kind!=='center'||shieldId||route?.path?.length!==1||Math.hypot(animal.x-target.x,animal.z-target.z)>=25)
      throw Error('Farm birth has no direct center approach from Game');
    const {point,path}=route;
    const moving={...animal,path:path.map(node=>({...node})),destinationId:point.id};
    const preview={...state,events:[],raid:{...state.raid,animals:[moving]}};
    const movement=createSpatialNavigationMovement(session,preview);
    movement.setActiveBounds(nav.activeBounds);
    moving.pathVersion=movement.version;
    const step=impact.at-from;
    if(walkTo(preview,moving,point,step,movement,{speed:3.8,worker:false,externallyPlanned:true})||!moving.path?.length)
      throw Error('Farm birth approach has no first interior step');

    session.actorSectorRevision({worker:false,species:animal.species});
    const {x,z,heading:yaw,motionPhase:phase}=moving,fall=worker.fallRemaining;
    const getUp=WORKER_RECOVERY[worker.profile].duration,fallEnd=from+fall;
    if(wasm.nav_farm_birth_contact_approach(impact.home.nativeSession,impact.hit,impact.animalId,impact.body,
       nativeEntityNumericId(target.id),point.x,point.z,fall,x,z,yaw,phase,getUp)!==1)
      throw Error('Farm birth could not admit the first Game approach');
    Object.assign(animal,{x,z,heading:yaw,motionPhase:phase,status:'walking'});
    assignRaidTarget(state,animal,{...selection,approach:{point,path:null}},nav);
    const request=planner.nativeAnimalCropState(animal.id);
    if(request?.requestSequence!==publishedContact.sequence+1||request.body!==impact.body||
       request.x!==x||request.z!==z||request.yaw!==yaw||request.phase!==phase)
      throw Error('Farm birth approach has another native request');
    const first=Object.freeze({x,z,yaw,phase});
    publishedApproach=Object.freeze({worker:impact.home.actorId,sequence:publishedContact.sequence,first,fallEnd,getUpEnd:fallEnd+getUp});
    owner.approach={first,point,request:request.requestSequence,fallEnd,getUpEnd:fallEnd+getUp};
    return owner.approach;
  }

  function verify(state){
    if(falling?.state===state&&falling.civilReturn&&!falling.civilReturn.consumed)
      throw Error('Farm birth reserved a civil step without ending the raid');
    if(falling?.state===state&&falling.raid!==state.raid)falling=null;
    if(retained?.state!==state)return;
    if(retained.impact&&!retained.impact.consumed)throw Error('Farm birth contact was reserved without its Game hit');
    if(retained.impact||retained.raid!==state.raid)retained=null;
  }

  function workerFor(state,animal,{includePending=false,includeGetUp=false,home=null,retreat=null}={}){
    if(includePending&&retained?.animal===animal&&pending(state))return retained.worker;
    const owner=falling;
    if(!owner||owner.state!==state||owner.raid!==state.raid||owner.animal!==animal||
       state.workers.length!==1||state.workers[0]!==owner.worker)return null;
    const {worker,impact}=owner;
    if(owner.flight){
      if(worker.status!=='fleeing'||worker.hits!==1||worker.incapacitated||worker.recovery||worker.fallRemaining||
         home&&!sameNativeHomeRequestReference(owner.flight.home,home))return null;
      const execution=worker.nativeRouteAdmission==='native-home'?planner.nativeHomeRouteExecution(worker.id):null;
      if(retreat){
        if(!execution||execution.arrived||execution.executedThrough!==state.elapsed||animal.hitsRemaining!==0||
           animal.targetId||animal.reservation||animal.attackId!=='attack-'+owner.flight.attack)return null;
        if(retreat!==true&&(!owner.retreat||!retreat.retreat||retreat.requestSequence!==owner.retreat.sequence||
           retreat.body!==impact.body||!(animal.status==='retreating'||animal.status==='walking'&&!owner.retreat.started)))return null;
      }
      const current=worker.nativeRouteAdmission==='pending-raid-flight-resources'?planner.nativeHomeRequestReference(worker.id):
        execution?.binding.reference.sourceRequest;
      return sameNativeHomeRequestReference(owner.flight.home,current)?worker:null;
    }
    if(home||retreat)return null;
    const recovery=worker.recovery;
    const restored=owner.restoredHome&&(includeGetUp||includePending)&&!recovery&&!worker.fallRemaining&&
      animal.attackId==='attack-'+owner.restoredHome.attackId&&state.elapsed===owner.restoredHome.at;
    const stationary=restored||worker.fallRemaining>0||includeGetUp&&recovery&&recovery.elapsed<recovery.duration&&
      workerGetUpMatchesProfile(worker,recovery);
    return worker.status==='fleeing'&&worker.hits===1&&!worker.incapacitated&&stationary&&
      worker.x===impact.plan.push.x&&worker.z===impact.plan.push.z&&
      wasm.nav_farm_birth_contact_current(impact.home.actorId,impact.home.bodyId,impact.hit)===1?worker:null;
  }

  function controlEvent(actor,sequence,at){
    const proof=publishedContact;
    const nativeSession=wasm.nav_intent_session();
    if(publishedReturn&&nativeSession===publishedReturn.home.reference.worldBoundary.nativeSession&&
       actor===publishedReturn.home.reference.actorId&&sequence===publishedReturn.sequence&&at===publishedReturn.at)
      return {farmBirthReturn:publishedReturn};
    if(nativeSession!==(proof?.home??falling?.impact.home)?.nativeSession)return null;
    const flight=falling?.flight;
    if(flight&&actor===flight.home.actorId&&sequence===flight.home.requestSequence&&at===flight.at)return {farmBirthFlight:flight};
    if(proof?.at!==at)return null;
    if(actor===proof.home.actorId&&sequence===proof.sequence)return {farmBirthContact:proof};
    if(publishedApproach&&actor===proof.animal&&sequence===proof.sequence+1)return {farmBirthApproach:publishedApproach};
    return null;
  }

  function active(state){
    return falling?.state===state&&falling.raid===state.raid;
  }

  function pendingMotion(state){
    if(!active(state)||!falling.spawnPublished)return null;
    const {animal,worker}=falling;
    if(worker.nativeRouteAdmission==='pending-raid-flight-resources'&&falling.flight)
      return {actor:worker.id,kind:18};
    const motion=planner.nativeAnimalCropState(animal.id);
    if(motion?.mode===1)return {actor:animal.id,kind:26};
    if(motion?.mode===5||motion?.mode===2&&motion.arrived&&!motion.retreat&&
       planner.nativeCenterFlightStrikeReady(state,animal,motion.requestSequence))return {actor:animal.id,kind:27};
    return null;
  }

  function pendingCivilReturn(state){
    const cut=publishedReturn,actorId=cut?.home.reference.actorId;
    const worker=actorId&&state.workers.find(row=>row.id==='worker-'+actorId);
    if(worker?.nativeRouteAdmission!=='pending-farm-arrival-resources'||worker.nativeRefugeSequence!==cut.sequence)return null;
    if(state.elapsed!==cut.at||state.raid)throw Error('Farm birth return moved before its native Farm admission');
    return {version:1,kind:23,actorId,worldBoundary:planner.nativeWorldResourceBoundary()};
  }

  function capturedHomeProgram(state){
    const {worker,impact,flight}=falling;
    const execution=worker.nativeRouteAdmission==='native-home'&&planner.nativeHomeRouteExecution(worker.id);
    if(!execution||execution.arrived||execution.executedThrough!==state.elapsed||
       execution.bodyId!==impact.home.bodyId||execution.binding.gateIds.length||
       !sameNativeHomeRequestReference(execution.binding.reference.sourceRequest,flight.home))return null;
    const handle=execution.nativeRoute.routeHandle,timing=planner.nativeRouteTiming(handle);
    const origin=timing&&planner.sampleNativeRoute(handle,timing.startTime);
    if(!origin||timing.holds?.length||timing.endTime!==execution.binding.reference.endTime)return null;
    const path=[];
    for(let i=0;i<timing.points.length;i+=2)path.push({x:timing.points[i],z:timing.points[i+1]});
    return {startTime:timing.startTime,endTime:timing.endTime,x:origin.x,z:origin.z,yaw:origin.yaw,
      runPhase:origin.runPhase,walkPhase:origin.walkPhase,carryPhase:origin.carryPhase,runRemaining:origin.runRemaining,
      exitRemaining:worker.recoveryExitRemaining,path};
  }

  function capturedRetreatProgram(state,route){
    const {worker,animal,impact,flight,retreat}=falling;
    if(typeof wasm.nav_restore_farm_birth_retreat!=='function'||!flight||!retreat||
       route.mode!==2||route.requestSequence!==retreat.sequence||route.arrived||
       route.x!==animal.x||route.z!==animal.z||route.phase!==animal.motionPhase)return null;
    const binding=planner.nativeAnimalRouteBinding(animal.id);
    const timing=binding&&planner.nativeRouteTiming(binding.routeHandle);
    const origin=timing&&planner.sampleNativeRoute(binding.routeHandle,timing.startTime);
    const exit=animal.exit;
    if(!origin||timing.holds?.length||timing.points.length!==2||!exit||
       timing.points[0]!==Math.fround(exit.x)||timing.points[1]!==Math.fround(exit.z)||
       binding.bodyId!==impact.body||binding.requestSequence!==retreat.sequence||timing.endTime!==binding.endTime)return null;
    const final=state.events.findLast(event=>event.type==='AnimalLogicalHit'&&event.attackId==='attack-'+flight.attack&&
      event.targetId===worker.centerId&&event.simulationTime===timing.startTime);
    const departure=retreat.started&&state.events.findLast(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id&&
      event.simulationTime>timing.startTime);
    const yaw=final?.presentation?.animal?.heading;
    if(!Number.isFinite(yaw)||retreat.started&&!departure)return null;
    return {startTime:timing.startTime,endTime:timing.endTime,x:origin.x,z:origin.z,
      yaw,phase:origin.phase,
      impact:nativeEntityNumericId(final.id),departure:departure?nativeEntityNumericId(departure.id):0};
  }

  function checkpoint(state){
    if(!active(state))return null;
    const {worker,animal,impact,spawn,approach:source}=falling;
    const route=planner.nativeAnimalCropState(animal.id);
    if(!source||route?.executedThrough!==state.elapsed||route.body!==impact.body)return null;
    const born=state.events.find(event=>event.id==='event-'+spawn&&event.type==='RaidSpawned')?.raidFacts?.actors
      .find(actor=>actor.id===animal.id);
    // The collision consumed one hit. Count only the center impacts that
    // followed it and cross-check them against Game's event history below.
    if(!born||!Number.isSafeInteger(born.hitsRemaining))return null;
    const repeat=born.hitsRemaining-1-animal.hitsRemaining;
    const retreat=route.purpose==='retreat'?capturedRetreatProgram(state,route):null;
    if(!retreat&&(route.purpose!=='center'||route.target!==nativeEntityNumericId(worker.centerId)||
       (repeat>0?route.mode!==3:repeat!==0||![2,3].includes(route.mode)||route.requestSequence!==source.request)))return null;
    const marker={version:FARM_BIRTH_FORMAT,confirmedCenterHits:repeat,workerId:impact.home.actorId,animalId:impact.animalId,hit:impact.hit,spawn,
      fallEnd:source.fallEnd,getUpEnd:source.getUpEnd};
    if(route.strike){
      const {attackId,at,endTime}=route.strike;
      const start=(route.requestSequence===source.request?source.strikeStart:undefined)??at;
      const previous=repeat?state.events.findLast(event=>event.type==='AnimalLogicalHit'&&event.targetId===worker.centerId&&
       event.simulationTime<start):null;
      if(repeat&&!previous)return null;
      marker.strike={attackId,start,end:endTime,...(previous?{previousImpact:nativeEntityNumericId(previous.id)}:{})};
    }
    let disk=state;
    if(falling.flight){
      const {attack,ticket}=falling.flight;
      if(!retreat&&(animal.hitsRemaining!==1||route.strike?.attackId!==attack||route.strike.ticket!==ticket))return null;
      const homeProgram=capturedHomeProgram(state);
      if(!homeProgram)return null;
      marker.homeProgram=homeProgram;
      if(retreat)marker.retreat=retreat;
      const savedWorker={...worker};delete savedWorker.nativeRouteAdmission;
      disk={...state,workers:[savedWorker]};
    }
    try{return nativeEncounterCheckpointActors(disk,marker).marker;}
    catch{return null;}
  }

  function restore(state,source,workerBody,animalBody){
    const {worker,animal,marker}=source;
    const home={nativeSession:wasm.nav_intent_session(),actorId:marker.workerId,bodyId:workerBody};
    const route=planner.nativeAnimalCropState(animal.id);
    if(marker.retreat){
      const request=planner.nativeHomeRequestReference(worker.id);
      if(falling||route?.mode!==1||!route.retreat||route.body!==animalBody||request?.bodyId!==workerBody||
         request.flightRecoveryHit!==marker.hit||request.raidSpawnSequence!==marker.spawn)
        throw Error('Restored Farm birth has no Home and Retreat pair');
      const {retreat}=marker;
      const hit=state.events.find(event=>event.id==='event-'+retreat.impact);
      falling={state,raid:state.raid,worker,animal,spawn:marker.spawn,
        impact:{home,hit:marker.hit,animalId:marker.animalId,body:animalBody},
        approach:{fallEnd:marker.fallEnd,getUpEnd:marker.getUpEnd},
        flight:{home:request,attack:nativeEntityNumericId(hit.attackId)},
        retreat:{at:retreat.startTime,sequence:route.requestSequence,x:retreat.x,z:retreat.z,
          phase:retreat.phase,started:retreat.departure>0}};
      return;
    }
    if(falling||route?.mode!==(marker.strike?5:1)||route.body!==animalBody||
       wasm.nav_farm_birth_contact_current(marker.workerId,workerBody,marker.hit)!==1)
      throw Error('Restored Farm birth has no retained worker or approach');
    falling={state,raid:state.raid,worker,animal,spawn:marker.spawn,
      impact:{home,hit:marker.hit,animalId:marker.animalId,body:animalBody,plan:{push:{x:worker.x,z:worker.z}}},
      approach:{request:route.requestSequence,fallEnd:marker.fallEnd,getUpEnd:marker.getUpEnd,strikeStart:marker.strike?.start},
      ...(marker.homeProgram?{restoredHome:{attackId:marker.strike.attackId,at:state.elapsed}}:{})};
  }

  return {retain,waitingForStop,publishSpawn,waitingForImpact,ready:state=>!!pending(state),prepare,consume,approach,verify,workerFor,controlEvent,finishGetUp,requestHome,requestRestoredHome,planRetreat,beginRetreat,finishCivilReturn,pendingMotion,pendingCivilReturn,active,checkpoint,restore};
}
