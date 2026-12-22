import {farmActivity, FarmContactAudio} from 'game/src/audio/farm-contact-audio.js';
import {PROFILES} from 'game/src/simulation/workforce.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';

import {SowAudioProjection} from './sow-audio-projection.mjs';

const base = JSON.parse(gunzipSync(readFileSync('tests/fixtures/manglares712-mid-water.json.gz')).toString());
function fixture(profile) {
  const s = structuredClone(base), w = s.workers[0], t = s.tasks.find(t => t.id === w.taskId),
        p = s.plants.find(p => p.id === t.targetId);
  Object.assign(w, {profile, status: 'acting', incapacitated: false, fallRemaining: 0, gateWaiting: false});
  t.kind = 'initial';
  p.alive = true;
  s.pauses = [];
  s.result = null;
  s.elapsed = 100;
  return {s, w, t, p, speed: PROFILES.find(x => x.id === profile).speed};
}
function setProgress(f, progress, elapsed) {
  f.s.elapsed = elapsed;
  f.w.actionRemaining = (7.2 - progress) / f.speed;
}
test('all profiles: original markers, one crossing, gain and confirmed position', () => {
  for (const profile of PROFILES.map(x => x.id)) {
    const f = fixture(profile), projector = new SowAudioProjection(), played = [],
          web = new FarmContactAudio((id, opts) => {
            played.push({id, gain: opts.gain});
            return Promise.resolve(null)
          }, () => {}, () => 0), listener = {x: f.w.x + 24, z: f.w.z};
    let output = [];
    for (const [progress, time] of [[.9, 100], [1.1, 100.1], [1.3, 100.2]]) {
      setProgress(f, progress, time);
      const plan = farmActivity(f.w, f.t, f.p);
      assert.equal(plan.phase, 'plant');
      output.push(...projector.update(f.s));
      web.update(f.s, {listener});
    }
    assert.deepEqual(output.map(e => e.kind), ['plant-start', 'farm_sow', 'farm_seeds_drop']);
    assert.deepEqual(played.map(e => e.id), ['farm_sow', 'farm_seeds_drop']);
    for (const [i, e] of output.slice(1).entries()) {
      assert.equal(e.gain, played[i].gain * 2);
      assert.equal(e.x, f.w.x);
      assert.equal(e.z, f.w.z);
    }
    assert.deepEqual(projector.update(f.s), []);
    web.dispose();
  }
});
test('cancellation, late observation, discontinuity and no marker replay', () => {
  const f = fixture('youngMale'), q = new SowAudioProjection();
  setProgress(f, .9, 1);
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-start']);
  f.w.incapacitated = true;
  f.s.elapsed = 1.1;
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-stop']);
  assert.deepEqual(q.update(f.s), []);
  f.w.incapacitated = false;
  setProgress(f, 1.3, 1.2);
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-start']);
  assert.deepEqual(q.update(f.s), []);
  f.s.pauses = ['menu'];
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-stop']);
  assert.deepEqual(q.update(f.s), []);
  f.s.pauses = [];
  setProgress(f, .9, 2);
  q.update(f.s);
  setProgress(f, 1.3, 3);
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-stop', 'plant-start']);
  f.p.alive = false;
  f.s.elapsed = 3.1;
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-stop']);
});

test('interrupt after sow cannot emit late seed', () => {
  const f = fixture('youngMale'), q = new SowAudioProjection();
  setProgress(f, .9, 1);
  q.update(f.s);
  setProgress(f, 1.1, 1.1);
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['farm_sow']);
  f.w.incapacitated = true;
  setProgress(f, 1.3, 1.2);
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-stop']);
  f.w.incapacitated = false;
  setProgress(f, 1.3, 1.3);
  assert.deepEqual(q.update(f.s).map(e => e.kind), ['plant-start']);
  assert.deepEqual(q.update(f.s), []);
});
