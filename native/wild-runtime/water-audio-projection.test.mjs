import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {savedNativeAuthorityOptions} from 'game/src/simulation/native-authority-checkpoint.js';
import {createSimulationAuthority} from 'game/src/simulation/simulation-authority.js';
import {executeWithDrawClock} from 'game/src/simulation/advance-draw-clock-boundary.js';
import {farmActivity} from 'game/src/audio/farm-contact-audio.js';
import {PROFILES} from 'game/src/simulation/workforce.js';
import {WaterAudioProjection} from './water-audio-projection.mjs';

const saved = gunzipSync(readFileSync('tests/fixtures/manglares712-mid-water.json.gz')).toString();
const kinds = events => events.map(e => e.kind);

test('restored watering stops on pause, resumes once and ends with the task', async () => {
  const {chunkKeys, snapshot, ...options} = savedNativeAuthorityOptions(saved);
  const wasm = new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm'));
  const authority = createSimulationAuthority(wasm, snapshot, chunkKeys,
    {...options, presentation:'none', nativeWorkerLifecycle:true});
  const projection = new WaterAudioProjection();
  let sequence = 0;
  const execute = async command => {
    const reply = await executeWithDrawClock(authority, {...command, sequence:++sequence});
    const state = JSON.parse(reply.liveSnapshot ?? reply.snapshot);
    const events = projection.update(state);
    assert.deepEqual(projection.update(state), []);
    return {events, reply};
  };
  try {
    let events = projection.update(JSON.parse(snapshot));
    let interrupted = false, completed = false;
    const history = [...kinds(events)];
    for (let i=0; i<35; ++i) {
      if (!interrupted && kinds(events).includes('can-start')) {
        const paused = await execute({kind:'pause', reason:'menu'});
        const resumed = await execute({kind:'resume', reason:'menu'});
        assert.deepEqual(kinds(paused.events), ['can-stop']);
        assert.deepEqual(kinds(resumed.events), ['can-start']);
        interrupted = true;
      }
      const step = await execute({kind:'advance', seconds:.1, steps:1, nightFastForward:false});
      events = step.events;
      history.push(...kinds(events));
      if (step.reply.events.some(e => e.type === 'WaterSatisfied')) {
        completed = true;
        break;
      }
    }
    assert.ok(completed && interrupted);
    assert.deepEqual(history.filter(k => k !== 'soil'), ['can-start','can-stop']);
    assert.deepEqual(projection.reset(), []);
  } finally { authority.dispose(); }
});

test('one soil contact per crossing, no late contact after a discontinuity', () => {
  const state = JSON.parse(savedNativeAuthorityOptions(saved).snapshot);
  const worker = state.workers[0], task = state.tasks.find(t => t.id === worker.taskId);
  const target = state.plants.find(p => p.id === task.targetId);
  const speed = PROFILES.find(p => p.id === worker.profile).speed;
  const marker = farmActivity(worker, task, target).markers[0].at;
  const p = new WaterAudioProjection();
  const sample = (elapsed, delta) => {
    state.elapsed = elapsed;
    worker.actionRemaining = (3.4 - (marker + delta)) / speed;
    return p.update(state);
  };
  assert.deepEqual(sample(1,-.1), []);
  const start = sample(1.1,.1);
  assert.deepEqual(kinds(start), ['can-start','soil']);
  assert.deepEqual(start[1], {kind:'soil', workerId:worker.id, taskId:task.id, targetId:target.id, x:worker.x, z:worker.z});
  assert.deepEqual(sample(1.1,.1), []);
  worker.incapacitated = true;
  assert.deepEqual(kinds(sample(1.2,.2)), ['can-stop']);
  assert.deepEqual(sample(1.2,.2), []);
  worker.incapacitated = false;
  assert.deepEqual(sample(2,-.1), []);
  assert.deepEqual(kinds(sample(3,.1)), ['can-start']);
  assert.deepEqual(kinds(p.reset()), ['can-stop']);
  assert.deepEqual(p.reset(), []);
});

test('event coordinates use confirmed worker position', () => {
  const state = JSON.parse(saved), worker = state.workers[0];
  worker.actionRemaining = 2.4 / PROFILES.find(p => p.id === worker.profile).speed;
  const events = new WaterAudioProjection().update(state);
  assert.ok(events.length);
  for (const event of events) {
    assert.equal(event.x, worker.x);
    assert.equal(event.z, worker.z);
    assert.ok(Number.isFinite(event.x) && Number.isFinite(event.z));
  }
});
