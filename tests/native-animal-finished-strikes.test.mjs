import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {assignRaidTarget,previewRaidStrike,projectAcquiredRaidStrike,targetFor,updateRaid} from '../src/simulation/raids.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createEventDrivenTaskPlanner} from '../src/world/wild-engine/spatial-intent-bridge.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';
import {createSpatialNavigationMovement} from '../src/world/wild-engine/spatial-navigation-movement.js';

const read = path => readFileSync(new URL(path, import.meta.url));
const fixture = './fixtures/sabana712-d6-native-multi-reservation.json.gz';
const numericId = id => Number(id.split('-').at(-1));

async function withSavedAnimalPair(pthread, actors, check, {liveCohort=false}={}) {
  const state = deserialize(gunzipSync(read(fixture)).toString());
  // Isolate the two real approaches from the rest of the saved wave.
  const animals = actors.map(actor => state.raid.animals.find(animal => animal.id === 'animal-'+actor));
  assert(animals.every(Boolean));
  state.raid.animals = animals;
  state.raid.reservations = Object.fromEntries(animals.map(animal => [animal.reservation, animal.id]));

  let thread, session;
  try {
    if (pthread) {
      const {default: createRuntime} = await import('../public/wild-engine/spatial-threaded.mjs');
      thread = await createThreadedSpatialWorld(createRuntime);
      assert(thread.memory.buffer instanceof SharedArrayBuffer);
      const [village] = state.villages;
      thread.core.generate(state.seed, Math.floor((village.x + 24) / 48), Math.floor((village.z + 24) / 48), state.biome, state);
    }
    const module = thread ? null : new WebAssembly.Module(read('../src/world/wild-engine/spatial-savanna.wasm'));
    const chunks = new Map();
    session = createSpatialGameSession(module, state, {...(thread?{core:thread.core}:{}), loaded:() => chunks,
      onData:row => chunks.set(`${row.cx},${row.cz}`, row)});
    const w = session.core.wasm;
    for (let z = -1; z <= 2; z++) for (let x = 1; x <= 3; x++) {
      if (session.core.selectChunk(x, z) < 0) assert(session.core.addChunk(x, z) >= 0);
      session.stream.onData(session.core.chunkPayload());
    }
    const planner = createEventDrivenTaskPlanner(session);
    assert.equal(planner.resetFromState(state).restoredAnimalRoutes, 2);
    const center = numericId(state.structures[0].id);
    const nativeSession = w.nav_intent_session();
    if(liveCohort){
      const census=[];
      animals.forEach((animal,index)=>{
        const body=index+1;
        assert.equal(w.spatial_body_upsert(body,animal.x,animal.z,animal.radius,1,1),1);
        census.push(numericId(animal.id),body);
      });
      const birth=state.events.findLast(event=>event.type==='RaidSpawned'&&event.raidFacts?.id===state.raid.id);
      new Float64Array(w.memory.buffer,w.nav_animal_cold_cohort_input(),census.length).set(census);
      assert.equal(w.nav_animal_cold_cohort_declare(nativeSession,animals.length,numericId(birth.id)),1);
    }
    const sources = animals.map((animal, index) => {
      const actor = numericId(animal.id), body = index + 1;
      if(!liveCohort)assert.equal(w.spatial_body_upsert(body, animal.x, animal.z, animal.radius, 1, 1), 1);
      assert.equal(w.nav_animal_route_request(actor, body, center, 1, animal.heading, animal.motionPhase), 1);
      const request = planner.nativeAnimalCropState(animal.id);
      assert.equal(request.mode, 1);
      return {animal, actor, body, requestSequence:request.requestSequence};
    });
    const syncClock = () => {
      const clock = planner.commitNativeCausalClock();
      assert(['committed', 'unchanged'].includes(clock.status), clock.status);
    };
    const proposal = kind => {
      assert.equal(w.nav_intent_barrier_proposal_ticket(), 1);
      const receipt = Array.from(new Float64Array(w.memory.buffer, w.nav_intent_barrier_proposal_ticket_ptr(), 6));
      assert.equal(receipt.pop(), kind);
      return receipt;
    };
    const advance = time => {
      state.elapsed = time;
      assert.equal(planner.advanceNativeRouteExecution(time).status, 'advanced');
      syncClock();
    };
    const stage = source => w.nav_animal_route_proposal_stage(source.actor, nativeSession, source.requestSequence);
    const conflict = () => Array.from(new Float64Array(w.memory.buffer, w.nav_intent_route_reservation_result_ptr(), 6));
    await check({state, w, planner, session, sources, nativeSession, stage, conflict, syncClock, proposal, advance});
  } finally {
    session?.dispose();
    await thread?.dispose();
  }
}

for (const pthread of [false, true]) test(`completed strikes preserve each terminal body (${pthread?'pthread':'standalone'})`, () =>
  withSavedAnimalPair(pthread, [5062, 5063], ({state, w, planner, sources, nativeSession, stage, conflict, syncClock, proposal, advance}) => {
    const [blocked, independent] = sources;
    const pointCount = w.nav_animal_pending_crop_points(blocked.actor, nativeSession, blocked.requestSequence);
    assert(pointCount > 0);
    const pointData = w.nav_animal_pending_crop_points_ptr(blocked.actor, nativeSession, blocked.requestSequence);
    const [blockX, blockZ] = new Float32Array(w.memory.buffer, pointData, pointCount * 2).slice(-2);
    const obstruction = 91;
    assert.equal(w.spatial_body_upsert(obstruction, blockX, blockZ, .28, 1, 1), 1);
    syncClock();
    assert.equal(stage(blocked), 0);
    assert.deepEqual(conflict().slice(0, 2), [1, obstruction]);
    assert.equal(w.nav_intent_route_reservation_count(), 0);
    assert.equal(stage(independent), 1, 'A conflict on one approach cannot block an independent approach');
    assert.deepEqual(conflict(), [0, 0, 0, 0, 0, 0]);
    const independentDraft = proposal(26);
    assert.equal(w.nav_animal_route_proposal_cancel(nativeSession, independentDraft[1]), 1);
    assert.equal(stage(blocked), 0, 'The actual obstruction still blocks its own approach');
    assert.deepEqual(conflict().slice(0, 2), [1, obstruction]);
    assert.equal(w.nav_intent_route_reservation_count(), 0);
    assert.equal(w.spatial_body_remove(obstruction), 1);

    const routes = sources.map(source => {
      syncClock();
      assert.equal(stage(source), 1);
      const receipt = proposal(26);
      const endTime = new Float64Array(w.memory.buffer, w.nav_animal_route_proposal_header_ptr(), 24)[11];
      assert.equal(w.nav_animal_route_proposal_commit_bound(...receipt, receipt[1]), 1);
      assert.equal(planner.beginNativeRouteExecution().status, 'started');
      const changes = new Float64Array(w.memory.buffer, w.nav_intent_change_ptr(), 15 * w.nav_intent_change_count());
      const assigned = changes.subarray(changes.length - 15);
      assert.equal(assigned[0], source.actor);
      assert.equal(assigned[1], 1);
      return {...source, assignment:assigned[8], endTime};
    });
    assert.equal(w.nav_intent_route_reservation_count(), 2);
    advance(Math.max(...routes.map(route => route.endTime)));
    const strikes = routes.map(route => {
      syncClock();
      const clip = previewRaidStrike(state, route.animal);
      assert.equal(w.nav_animal_strike_proposal_stage(route.actor, w.nav_intent_session(), route.assignment, clip.index, clip.duration), 1);
      const receipt = proposal(27), attack = state.sequence + route.body;
      assert.equal(w.nav_animal_strike_proposal_commit_bound(...receipt, receipt[1], attack), 1);
      assert.equal(w.nav_animal_strike_snapshot(route.actor), 1);
      const endTime = new Float64Array(w.memory.buffer, w.nav_animal_strike_snapshot_ptr(), 25)[16];
      return {...route, attack, endTime};
    });
    advance(Math.max(...strikes.map(strike => strike.endTime)));
    const [first, second] = pthread ? [...strikes].reverse() : strikes;
    const readTerminalBody = ({actor, body, attack}) => {
      assert.equal(w.nav_animal_finished_strike_snapshot(actor), 1);
      const row = Array.from(new Float64Array(w.memory.buffer, w.nav_animal_strike_snapshot_ptr(), 8));
      assert.deepEqual(row.slice(2, 5), [actor, body, attack]);
      return row.slice(5, 8);
    };
    assert.equal(w.nav_intent_attack_finished(first.actor), 0);
    syncClock();
    const original = readTerminalBody(first);
    assert.equal(w.nav_animal_finished_strike_snapshot(second.actor), 0);
    assert.equal(w.nav_intent_attack_finished(second.actor), 0);
    syncClock();
    assert.equal(w.nav_intent_route_reservation_count(), 0);
    assert.deepEqual(readTerminalBody(first), original);
    const other = readTerminalBody(second);

    assert.equal(w.nav_animal_plan_finished_retreat(first.actor, second.attack, first.animal.exit.x, first.animal.exit.z), -2);
    assert.equal(w.spatial_body_remove(first.body), 1);
    assert.equal(w.spatial_body_upsert(first.body, ...original, 1, 1), 1);
    assert.equal(w.nav_animal_finished_strike_snapshot(first.actor), 0);
    assert.deepEqual(readTerminalBody(second), other);
    w.spatial_bodies_reset();
    assert.equal(w.spatial_body_upsert(second.body, ...other, 1, 1), 1);
    assert.equal(w.nav_animal_finished_strike_snapshot(second.actor), 0);
  }));

for (const pthread of [false, true]) {
  const runtime = pthread ? 'pthread' : 'standalone';
  for(const liveCohort of [false,true])test(liveCohort?
    `a stopped crop approach requests another native route on the same body (${runtime})`:
    `a moving animal reserves its timetable and a stop reserves its pose (${runtime})`, () =>
    withSavedAnimalPair(pthread, [5063, 5064], ({state, w, planner, sources, nativeSession, stage, conflict, syncClock, proposal, advance}) => {
      const [leader, follower] = sources;
      syncClock();
      if(!liveCohort){
        assert.equal(stage(follower), 0);
        assert.deepEqual(conflict().slice(0, 2), [1, leader.body]);
      }
      assert.equal(stage(leader), 1);
      const leaderDraft = proposal(26);
      assert.equal(w.nav_animal_route_proposal_commit_bound(...leaderDraft, leaderDraft[1]), 1);
      assert.equal(planner.beginNativeRouteExecution().status, 'started');
      syncClock();
      assert.equal(stage(follower), 1, 'The leader leaves the crossing before the follower reaches it');
      assert.deepEqual(conflict(), [0, 0, 0, 0, 0, 0]);
      const followerDraft = proposal(26);
      const header = Array.from(new Float64Array(w.memory.buffer, w.nav_animal_route_proposal_header_ptr(), 24));
      const handle = [nativeSession, header[20], header[4]];
      assert.equal(w.nav_animal_route_proposal_commit_bound(...followerDraft, followerDraft[1]), 1);
      assert.equal(planner.beginNativeRouteExecution().status, 'started');
      assert.equal(w.nav_animal_route_binding(...handle), 1);
      assert.equal(w.nav_intent_route_reservation_count(), 2);
      advance(state.elapsed + .05);
      const before = planner.nativeAnimalCropState(follower.animal.id);
      assert(before.phase > follower.animal.motionPhase);
      const bodies = () => {
        const count=w.spatial_bodies_near(before.x,before.z,20);
        assert.equal(count,2);
        return Array.from(new Float64Array(w.memory.buffer,w.spatial_bodies_result_ptr(),count*6));
      };
      const physicalBefore=bodies();
      assert.equal(w.nav_intent_attack_cancel(leader.actor), 1);
      syncClock();
      assert.equal(w.nav_animal_route_binding(...handle), 0, 'A held leader still blocks the approaching follower');
      assert.equal(w.nav_intent_route_reservation_count(), 0);
      const changes = planner.intentChanges();
      const revoked = changes.find(event => event.actorId === follower.actor && event.revokedRouteHandle);
      assert.deepEqual(revoked?.revokedRouteHandle, {authorityEpoch:revoked?.authorityEpoch,
        session:handle[0],slot:handle[1],generation:handle[2]});
      assert.equal(revoked.effectiveTime, state.elapsed);
      assert.equal(w.spatial_body_count(), 2);
      assert.deepEqual(bodies(), physicalBefore);
      if(liveCohort){
        const pending=planner.nativeAnimalCropState(follower.animal.id);
        assert.equal(pending?.mode,1);
        assert.equal(revoked.state,6);
        assert.equal(pending.requestSequence,revoked.sequence);
        for(const field of ['actor','body','target','x','z','yaw','phase'])assert.equal(pending[field],before[field]);
        assert.equal(stage(follower),-2,'The original request may not acquire under the new generation');
        assert(w.nav_animal_pending_crop_points(follower.actor,nativeSession,pending.requestSequence)>0);
        assert.equal(w.spatial_body_remove(leader.body),1);
        assert.equal(stage({...follower,requestSequence:pending.requestSequence}),1);
        const retry=proposal(26);
        const replacement=new Float64Array(w.memory.buffer,w.nav_animal_route_proposal_header_ptr(),24);
        assert.equal(replacement[20],handle[1]);
        assert.notEqual(replacement[4],handle[2]);
        assert.equal(w.nav_animal_route_proposal_commit_bound(...retry,retry[1]),1);
        assert.equal(planner.beginNativeRouteExecution().status,'started');
        const active=planner.nativeAnimalCropState(follower.animal.id);
        assert.equal(active.mode,2);
        for(const field of ['actor','body','target','x','z','phase'])assert.equal(active[field],pending[field]);
        const acquired=planner.nativeAnimalRouteBinding(follower.animal.id);
        assert.deepEqual(acquired.origin,{x:pending.x,z:pending.z,yaw:pending.yaw,phase:pending.phase});
        assert.equal(acquired.requestSequence,pending.requestSequence);
      }
    },{liveCohort}));

  test(`a genuine simultaneous animal crossing stays blocked (${runtime})`, () =>
    withSavedAnimalPair(pthread, [5062, 5067], ({w, planner, sources, stage, conflict, syncClock, proposal}) => {
      const [leader, follower] = sources;
      syncClock();
      assert.equal(stage(leader), 1);
      const ticket = proposal(26);
      assert.equal(w.nav_animal_route_proposal_commit_bound(...ticket, ticket[1]), 1);
      assert.equal(planner.beginNativeRouteExecution().status, 'started');
      syncClock();
      assert.equal(stage(follower), 0);
      assert.deepEqual(conflict().slice(0, 3), [2, leader.body, leader.actor]);
      assert.equal(w.nav_intent_route_reservation_count(), 1);
    }));

  test(`a retiring animal can leave around a peer with a pending crop route (${runtime})`, () =>
    withSavedAnimalPair(pthread,[5063,5067],({state,w,planner,session,sources,nativeSession,stage,conflict,syncClock,proposal,advance})=>{
      const [leader,waiting]=sources;
      const {animal}=leader, waitingTarget=waiting.animal.targetId,waitingReservation=waiting.animal.reservation;
      const nav=createSpatialNavigationMovement(session,state);
      nav.intentTaskPlanner=planner;
      const stop=planner.observeWorld(state),animals=state.raid.animals;
      const row=(ptr,count)=>Array.from(new Float64Array(w.memory.buffer,ptr,count));
      const commitRoute=(ticket,prepared=ticket[1])=>{
        const header=row(w.nav_animal_route_proposal_header_ptr(),24);
        assert.equal(w.nav_animal_route_proposal_commit_bound(...ticket,prepared),1);
        assert.equal(planner.beginNativeRouteExecution().status,'started');
        syncClock();
        return header[11];
      };
      try{
        const waitingOrigin=planner.nativeAnimalCropState(waiting.animal.id);
        syncClock();
        assert.equal(stage(leader),1);
        advance(commitRoute(proposal(26)));
        // Run the real Game strike/hit rules for this actor only. The waiting
        // peer keeps its body, request and crop reservation in the same world.
        state.raid.animals=[animal];
        const crops=['plant-4522','plant-4517','plant-4705'];
        for(const crop of crops){
          assert.equal(animal.targetId,crop);
          const {x,z,yaw,phase,arrived}=planner.nativeAnimalCropState(animal.id);
          assert(arrived);
          Object.assign(animal,{x,z,heading:yaw,motionPhase:phase,status:'walking'});
          const clip=previewRaidStrike(state,animal),source=planner.nativeAnimalRouteBinding(animal.id),attack=state.sequence;
          assert.equal(w.nav_animal_strike_proposal_stage(leader.actor,nativeSession,source.assignmentSequence,clip.index,clip.duration),1);
          const ticket=proposal(27);
          assert.equal(w.nav_animal_strike_proposal_commit_bound(...ticket,ticket[1],attack),1);
          assert.equal(w.nav_animal_strike_snapshot(leader.actor),1);
          const a=row(w.nav_animal_strike_snapshot_ptr(),25);
          projectAcquiredRaidStrike(state,animal,{actor:a[1],body:a[2],target:a[3],clip:a[7],duration:a[8],
            targetX:a[9],targetZ:a[10],x:a[11],z:a[12],yaw:a[14],at:a[15],attackId:attack});
          advance(a[16]);
          updateRaid(state,a[8],nav);
          assert.equal(animal.targetId,null);
          assert.equal(state.events.filter(e=>e.type==='AnimalLogicalHit'&&e.attackId==='attack-'+attack&&e.targetId===crop).length,1);
          assert.equal(stage(waiting),0,'Ending a strike leaves the body in the way');
          planner.flushWorldEvents();
          advance(state.elapsed+.05);
          if(!animal.hitsRemaining)break;
          const selected=targetFor(state,animal,nav,true);
          assert(selected?.native);
          assignRaidTarget(state,animal,selected,nav);
          const next=planner.nativeAnimalCropState(animal.id);
          syncClock();
          assert.equal(next.body,leader.body);
          assert.equal(w.nav_animal_route_proposal_stage(leader.actor,nativeSession,next.requestSequence),1);
          advance(commitRoute(proposal(26)));
        }
        assert.equal(animal.hitsRemaining,0);
        assert.equal(planner.requestNativeRetreat(state,animal),'pending');
        const retreat=planner.nativeAnimalCropState(animal.id);
        const stageRetreat=()=>w.nav_animal_route_proposal_stage(leader.actor,nativeSession,retreat.requestSequence);
        const originalLength=w.nav_animal_pending_retreat_points(leader.actor,nativeSession,retreat.requestSequence);
        assert(originalLength>0);
        const foreignBody=91,exit=[Math.fround(retreat.targetX),Math.fround(retreat.targetZ)];
        assert.equal(w.spatial_body_upsert(foreignBody,...exit,.28,0,1),1);
        syncClock();
        assert.equal(stageRetreat(),0,'The detour cannot go through an occupied exit');
        assert.deepEqual(conflict().slice(0,2),[1,waiting.body]);
        assert.equal(w.spatial_body_remove(foreignBody),1);
        syncClock();
        assert.equal(stageRetreat(),1,'The established retreat can move around the pending animal');
        const originalTicket=proposal(26);
        assert.equal(w.nav_animal_route_proposal_cancel(nativeSession,originalTicket[1]),1);
        assert.deepEqual(planner.nativeAnimalCropState(animal.id),retreat);
        assert.equal(stageRetreat(),1);
        const ready=proposal(26),count=w.nav_animal_route_proposal_points(nativeSession,ready[1]);
        const points=Array.from(new Float32Array(w.memory.buffer,w.nav_animal_route_proposal_points_ptr(),count*2));
        assert(count>originalLength);
        assert.deepEqual(points.slice(-2),exit);
        assert.equal(w.nav_animal_route_proposal_revalidate(nativeSession,ready[1]),1);
        const go=proposal(26);
        assert(go[1]>ready[1]);
        assert.equal(row(w.nav_animal_route_proposal_time_translation_ptr(nativeSession,go[1]),11)[9],1);
        const end=commitRoute(go,ready[1]);
        assert.equal(planner.finishNativeRetreat(animal,planner.nativeAnimalCropState(animal.id)),false);
        advance(end-.4);
        assert.equal(planner.nativeAnimalCropState(animal.id).arrived,false);
        const pending=planner.nativeAnimalCropState(waiting.animal.id);
        for(const key of ['body','target','x','z','phase','requestSequence'])assert.equal(pending[key],waitingOrigin[key]);
        assert.equal(waiting.animal.targetId,waitingTarget);
        assert.equal(waiting.animal.reservation,waitingReservation);
        assert.equal(stage(waiting),1,'The follower can leave while the detouring body is still moving');
        const followerEnd=commitRoute(proposal(26));
        advance(end);
        const arrived=planner.nativeAnimalCropState(animal.id);
        assert.deepEqual([arrived.body,arrived.x,arrived.z,arrived.arrived],[leader.body,...exit,true]);
        assert(planner.nativeAnimalCropState(waiting.animal.id).phase>waitingOrigin.phase);
        assert.equal(planner.finishNativeRetreat(animal,arrived),true);
        assert.equal(w.spatial_body_remove(leader.body),1);
        syncClock();
        advance(followerEnd);
        const arrives=planner.nativeAnimalCropState(waiting.animal.id);
        assert.deepEqual([arrives.body,arrives.target,arrives.arrived],[waiting.body,numericId(waitingTarget),true]);
      }finally{state.raid.animals=animals;stop();}
    }));
}
