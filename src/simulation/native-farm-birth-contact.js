import {classifyWorkerEncounter,prepareWorkerEncounter} from './encounters.js';
import {nativeEntityNumericId} from '../world/native-entity-id.js';
import {nativeHomeRequestContinuesHeldFarmArrival} from '../world/native-home-request-reference.js';
import {sameNativeFarmArrivalRouteReference} from '../world/native-farm-arrival-route.js';

export function createNativeFarmBirthContact({session,planner,nav,bodies}){
  const {wasm}=session.core;
  // The candidate spans Farm's Stop24 admission and a single Game substep.
  let retained=null;

  function retain(state,worker,animal,spawn,farm){
    if(retained||!farm||state.biome!=='desierto'||state.raid?.daytime!==true||state.raid.animals.length!==1||
       state.raid.animals[0]!==animal||animal.species!=='warthog'||state.workers.length!==1||state.workers[0]!==worker||
       worker.hits!==0||worker.nativeRouteAdmission!=='pending-farm-flight-stop'||
       farm.actorId!==nativeEntityNumericId(worker.id)||Math.hypot(worker.x-animal.x,worker.z-animal.z)>=animal.radius+.28)
      return false;
    retained={state,raid:state.raid,worker,animal,spawn,farm,from:state.elapsed};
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

  function prepare(state,at){
    const home=pending(state);
    if(!home)return null;
    const {worker,animal,spawn}=retained;
    if(animal.magicDown||animal.magicStunUntil>at)return null;
    const registry=bodies();
    const {rng,hit}=prepareWorkerEncounter({elapsed:at,rng:state.rng},nav,animal,worker,true);
    if(!hit?.push||hit.incapacitated||registry.id(animal.id)!==undefined)
      throw Error('Farm birth lost its first contact');
    const animalId=nativeEntityNumericId(animal.id);
    const body=registry.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
    const args=[home.nativeSession,home.actorId,home.requestSequence,spawn,animalId,body,at,worker.x,worker.z,hit.push.x,hit.push.z];
    try{
      session.actorSectorRevision({worker:true});
      if(wasm.nav_farm_birth_contact_prepare(...args)!==1)throw Error('Farm birth could not reserve the Stop24 contact');
    }catch(error){
      registry.remove(animal.id);
      throw error;
    }
    const impact={home,body,animalId,at,hit:state.sequence,rng,plan:hit,args,remaining:animal.hitsRemaining-1};
    retained.impact=impact;
    return {home,body,at};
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
    impact.consumed=true;
    delete worker.nativeRouteAdmission;
    return {home:impact.home,body:impact.body,animalId:impact.animalId,hit:impact.hit,from,at:impact.at};
  }

  function verify(state){
    if(retained?.state!==state)return;
    if(retained.impact&&!retained.impact.consumed)throw Error('Farm birth contact was reserved without its Game hit');
    if(retained.impact||retained.raid!==state.raid)retained=null;
  }

  return {retain,ready:state=>!!pending(state),prepare,consume,verify};
}
