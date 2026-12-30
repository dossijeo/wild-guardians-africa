import assert from 'node:assert/strict';
import {openActorModel} from './actor-model.mjs';
import {verifyWorkerBank} from './verify-worker-bank.mjs';

// Keep older, five-clip guardians readable. Only new releases require the
// seated awakening, the pointing chain and emitters for both hands.
export function verifyGuardianBank(bytes) {
  const model = openActorModel(bytes);
  assert.equal(model.id, 'guardian');
  assert.equal(model.kind, 'guardian');
  const idle = model.clips.get('Tutorial_Idle');
  assert.equal(idle?.bones.length, 37, 'guardian rig');
  assert.equal(idle.playback, 'loop');
  assert.equal(idle.frames, 360);
  // These slots are addressed directly by guardian-cast.h and the guide.
  assert.deepEqual(idle.bones.slice(1, 5), ['Torso', 'Head', 'EyeL', 'EyeR'], 'guardian head');
  assert.deepEqual(idle.bones.slice(13, 21), [
    'ShoulderL', 'ArmL', 'ForearmL', 'HandL', 'ShoulderR', 'ArmR', 'ForearmR', 'HandR',
  ], 'guardian arms');
  assert.ok(Array.isArray(idle.pointing), 'guardian pointing chain');
  assert.deepEqual(idle.pointing.map(j => j.index), [14, 15, 16, 18, 19, 20], 'guardian pointing chain');
  const vector = (v, size) => Array.isArray(v) && v.length === size && v.every(Number.isFinite);
  for (const joint of idle.pointing) {
    assert.ok(vector(joint.origin, 3), 'guardian pointing origin');
    assert.ok(vector(joint.axis, 3) && Math.abs(Math.hypot(...joint.axis) ** 2 - 1) < .01,
              'guardian pointing axis');
  }
  // casting::prepare consumes the first five slots and expects awakening last.
  assert.equal(model.clips.size, 6, 'guardian requires six clips including Spell_Awakening');
  assert.equal([...model.clips.keys()].at(-1), 'Spell_Awakening', 'guardian awakening slot');
  for (const name of ['Tutorial_Idle', 'Spell_Grow', 'Spell_Multiply', 'Spell_Shield', 'Spell_Attack', 'Spell_Awakening']) {
    const clip = model.clips.get(name);
    assert.ok(clip, name);
    assert.deepEqual(clip.bones, idle.bones, name + ' bones');
    assert.equal(clip.layers, 1, name);
    assert.equal(clip.attachments.length, 0, name);
    assert.equal(clip.sampleRate, 30, name);
    assert.ok(Math.abs(clip.duration * clip.sampleRate - clip.frames) < .001, name + ' duration');
    if (clip === idle) continue;
    assert.equal(clip.playback, 'once', name);
    assert.equal(clip.frames, name === 'Spell_Awakening' ? 84 : 66, name);
    assert.ok(Array.isArray(clip.emit) && clip.emit.length === clip.frames, name + ' emitters');
    for (const pair of clip.emit) assert.ok(vector(pair, 6), name + ' emitter coordinates');
  }
  return model;
}

// The static fallback may take over from the live pose. All six actions
// must address the same rig, even on species with different sample rates.
export function verifyAnimalBank(id, bytes) {
  const model = openActorModel(bytes);
  assert.equal(model.id, id);
  assert.equal(model.kind, 'animal');
  const rig = model.clips.get('Walking')?.bones;
  assert.ok(rig, id + ' Walking');
  for (const joint of ['Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'])
    assert.ok(rig.includes(joint), id + ' missing ' + joint);
  for (const action of ['Walking', 'Running', 'Right_Hand_Sword_Slash', 'Charged_Upward_Slash',
                        'Weapon_Combo', 'Weapon_Combo_2']) {
    const clip = model.clips.get(action);
    const label = id + ' ' + action;
    assert.ok(clip, label);
    assert.deepEqual(clip.bones, rig, label + ' joint order');
    assert.equal(clip.playback, action === 'Walking' || action === 'Running' ? 'loop' : 'once', label);
    assert.ok(clip.frames > 1 && clip.sampleTimes[0] === 0, label + ' start');
    assert.ok(clip.duration - clip.sampleTimes.at(-1) < .001, label + ' endpoint');
  }
  return model;
}

export function verifyReleaseBanks(read) {
  for (const id of ['youngMale', 'youngFemale', 'olderMale', 'olderFemale'])
    verifyWorkerBank(id, read(id));
  verifyGuardianBank(read('guardian'));
  for (const id of ['lion', 'hyena', 'buffalo', 'rhino', 'warthog']) verifyAnimalBank(id, read(id));
}
