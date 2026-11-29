import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {previewRaidStrike} from '../src/simulation/raids.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createEventDrivenTaskPlanner} from '../src/world/wild-engine/spatial-intent-bridge.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';

const read = path => readFileSync(new URL(path, import.meta.url));
const fixture = './fixtures/sabana712-d6-native-multi-reservation.json.gz';
const numericId = id => Number(id.split('-').at(-1));

async function withSavedAnimalPair(pthread, actors, check) {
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
    const sources = animals.map((animal, index) => {
      const actor = numericId(animal.id), body = index + 1;
      assert.equal(w.spatial_body_upsert(body, animal.x, animal.z, animal.radius, 1, 1), 1);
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
    const nativeSession = w.nav_intent_session();
    const stage = source => w.nav_animal_route_proposal_stage(source.actor, nativeSession, source.requestSequence);
    const conflict = () => Array.from(new Float64Array(w.memory.buffer, w.nav_intent_route_reservation_result_ptr(), 6));
    await check({state, w, planner, sources, nativeSession, stage, conflict, syncClock, proposal, advance});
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
  test(`a moving animal reserves its timetable and a stop reserves its pose (${runtime})`, () =>
    withSavedAnimalPair(pthread, [5063, 5064], ({state, w, planner, sources, nativeSession, stage, conflict, syncClock, proposal, advance}) => {
      const [leader, follower] = sources;
      syncClock();
      assert.equal(stage(follower), 0);
      assert.deepEqual(conflict().slice(0, 2), [1, leader.body]);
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
    }));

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
}
