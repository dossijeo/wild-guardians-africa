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

for (const pthread of [false, true]) test(`completed strikes preserve each terminal body (${pthread?'pthread':'standalone'})`, async () => {
  const state = deserialize(gunzipSync(read(fixture)).toString());
  // Isolate the two real approaches from the rest of the saved wave.
  const animals = state.raid.animals.slice(0, 2);
  assert.deepEqual(animals.map(animal => animal.id), ['animal-5062', 'animal-5063']);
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
    const [blocked, independent] = sources;
    const nativeSession = w.nav_intent_session();
    const pointCount = w.nav_animal_pending_crop_points(blocked.actor, nativeSession, blocked.requestSequence);
    assert(pointCount > 0);
    const pointData = w.nav_animal_pending_crop_points_ptr(blocked.actor, nativeSession, blocked.requestSequence);
    const [blockX, blockZ] = new Float32Array(w.memory.buffer, pointData, pointCount * 2).slice(-2);
    const obstruction = 91;
    assert.equal(w.spatial_body_upsert(obstruction, blockX, blockZ, .28, 1, 1), 1);
    syncClock();
    const stage = source => w.nav_animal_route_proposal_stage(source.actor, nativeSession, source.requestSequence);
    const conflict = () => Array.from(new Float64Array(w.memory.buffer, w.nav_intent_route_reservation_result_ptr(), 6));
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
  } finally {
    session?.dispose();
    await thread?.dispose();
  }
});
