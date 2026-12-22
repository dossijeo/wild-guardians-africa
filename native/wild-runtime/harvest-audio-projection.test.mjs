import {FarmContactAudio} from 'game/src/audio/farm-contact-audio.js';
import {PROFILES} from 'game/src/simulation/workforce.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';

import {HarvestAudioProjection} from './harvest-audio-projection.mjs';

const base = JSON.parse(gunzipSync(readFileSync('tests/fixtures/manglares712-mid-water.json.gz')).toString());
function fixture(profile, kind, species = 'mijo') {
  const s = structuredClone(base), w = s.workers[0], t = s.tasks.find(t => t.id === w.taskId),
        plant = s.plants.find(p => p.id === t.targetId);
  Object.assign(w, {profile, status: 'acting', incapacitated: false, fallRemaining: 0, gateWaiting: false});
  s.crates = [];
  s.pauses = [];
  s.result = null;
  s.elapsed = 100;
  t.kind = kind;
  if (kind === 'harvest') {
    Object.assign(plant, {species, alive: true, growth: 1e9, harvestRequested: true, blessing: false});
  } else {
    t.targetId = 'crate-test';
    s.crates = [{id: 'crate-test', delivered: false, carrierId: null}];
  }
  return {
    s,
    w,
    t,
    plant,
    speed: PROFILES.find(x => x.id === profile).speed,
    duration: kind === 'harvest' ? 3.6 : 1
  };
}
function progress(f, v, time) {
  f.s.elapsed = time;
  f.w.actionRemaining = (f.duration - v) / f.speed;
}
test('all profiles: web harvest/pull/pickup marker, gain, position and no duplicate', () => {
  for (const profile of PROFILES.map(x => x.id))
    for (const [kind, species, cue, level] of [
             ['harvest', 'mijo', 'farm_harvest_pick', .35], ['harvest', 'batata', 'farm_plant_pull', .35],
             ['harvest', 'yuca', 'farm_plant_pull', .35], ['crate', null, 'eco_item_pickup', .25]]) {
      const f = fixture(profile, kind, species), q = new HarvestAudioProjection(), played = [],
            web = new FarmContactAudio((id, opts) => {
              played.push({id, gain: opts.gain});
              return Promise.resolve(null)
            }, () => {}, () => 0), listener = {x: f.w.x + 24, z: f.w.z};
      let output = [];
      for (const [v, time] of [[.42 * f.duration, 100], [.46 * f.duration, 100.1]]) {
        progress(f, v, time);
        output.push(...q.update(f.s));
        web.update(f.s, {listener});
      }
      assert.deepEqual(output.map(e => e.kind), ['contact-start', cue]);
      assert.deepEqual(played.map(e => e.id), [cue]);
      assert.equal(output[1].gain, level);
      assert(Math.abs(played[0].gain - level / 2) < 1e-12);
      assert.equal(output[1].x, f.w.x);
      assert.equal(output[1].z, f.w.z);
      assert.deepEqual(q.update(f.s), []);
      web.dispose();
    }
});
test('interrupt, late observation, pause, discontinuity and invalid target', () => {
  const f = fixture('youngMale', 'harvest'), q = new HarvestAudioProjection();
  progress(f, 1.5, 1);
  assert.deepEqual(q.update(f.s).map(x => x.kind), ['contact-start']);
  f.w.incapacitated = true;
  progress(f, 1.7, 1.1);
  assert.deepEqual(q.update(f.s).map(x => x.kind), ['contact-stop']);
  assert.deepEqual(q.update(f.s), []);
  f.w.incapacitated = false;
  assert.deepEqual(q.update(f.s).map(x => x.kind), ['contact-start']);
  assert.deepEqual(q.update(f.s), []);
  f.s.pauses = ['menu'];
  assert.deepEqual(q.update(f.s).map(x => x.kind), ['contact-stop']);
  f.s.pauses = [];
  progress(f, 1.5, 2);
  q.update(f.s);
  progress(f, 1.7, 3);
  assert.deepEqual(q.update(f.s).map(x => x.kind), ['contact-stop', 'contact-start']);
  f.plant.alive = false;
  f.s.elapsed = 3.1;
  assert.deepEqual(q.update(f.s).map(x => x.kind), ['contact-stop']);
});
test('crate carrying tail stays valid until delivery, shared target resolver', () => {
  const f = fixture('youngMale', 'crate'), q = new HarvestAudioProjection(),
        resolver = (kind, id) => kind === 'crate' ? f.s.crates.find(c => c.id === id) : null;
  let lookups = 0;
  const resolveTask = id => {
    lookups++;
    return f.s.tasks.find(t => t.id === id);
  };
  progress(f, .42, 1);
  assert.deepEqual(q.update(f.s, {resolveTarget: resolver, resolveTask}).map(e => e.kind), ['contact-start']);
  assert.ok(lookups > 0);
  progress(f, .46, 1.1);
  assert.deepEqual(q.update(f.s, {resolveTarget: resolver, resolveTask}).map(e => e.kind), ['eco_item_pickup']);
  Object.assign(f.w, {status: 'carrying', crateId: 'crate-test'});
  f.s.crates[0].carrierId = f.w.id;
  f.s.elapsed = 1.2;
  assert.deepEqual(q.update(f.s, {resolveTarget: resolver}), []);
  f.s.crates[0].delivered = true;
  f.s.elapsed = 1.3;
  assert.deepEqual(q.update(f.s, {resolveTarget: resolver}).map(e => e.kind), ['contact-stop']);
});
