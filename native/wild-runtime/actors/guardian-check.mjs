import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {openActorModel} from './actor-model.mjs';
import {openGuardianFace} from './actor-face.mjs';
import {createGuardianController} from './actor-guardian.mjs';

// Run after integrating next to actor-*.mjs. dir = absolute world/actors.
export function checkGuardian(dir, {allowAstc = false, tutorial = path.resolve(dir, "../../tutorial")} = {}) {
  assert.ok(path.isAbsolute(dir), 'absolute world/actors path required');
  const wga = readFileSync(path.join(dir, 'guardian.wga'));
  const wgf = readFileSync(path.join(dir, 'guardian.wgf'));
  const gestures = JSON.parse(readFileSync(path.join(tutorial, 'gestures.json'), 'utf8'));
  const sha = createHash('sha256').update(wga).digest('hex');
  const model = openActorModel(wga, {allowAstc});
  const face = openGuardianFace(wgf, {model, verifiedWgaSha256: sha});
  assert.equal(face.identityVerified, true);
  assert.equal(face.wgaSha256, sha);
  const incorrect = (sha[0] === '0' ? '1' : '0') + sha.slice(1);
  assert.throws(() => openGuardianFace(wgf, {model, verifiedWgaSha256: incorrect}), /identity mismatch/);
  assert.equal(face.meshes.size, 4);
  const out = () => ({visemes: new Float32Array(9), blink: 0, expression: '', expressionWeight: 0});
  let cues = 0,
    deltas = 0,
    gesturesChecked = 0;
  for (const language of ['es', 'en']) {
    const record = [...face.records.values()].find((r) => r.language === language && r.mouthCues.length);
    assert.ok(record, `${language}: real record with mouth cues`);
    const cue = record.mouthCues[0],
      t = (cue.start + cue.end) / 2,
      frame = out();
    assert.equal(face.sample(record.id, language, t, 0, true, false, false, false, frame), true);
    const total = [...frame.visemes].reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-5, `${language}: normalized visemes`);
    assert.ok(frame.visemes['ABCDEFGHX'.indexOf(cue.value)] > 0, `${language}: cue`);
    const end = out();
    assert.equal(face.sample(record.id, language, record.duration, 0, true, true, false, false, end), true);
    assert.equal(end.visemes[8], 1, `${language}: ended neutral`);
    assert.equal(
      face.sample(record.id, language === 'es' ? 'en' : 'es', t, 0, true, false, false, false, out()),
      false,
    );
    const paused = out();
    assert.equal(face.sample(record.id, language, t, 0, true, false, true, false, paused), true);
    assert.deepEqual([...paused.visemes], [...frame.visemes], `${language}: pause keeps observed voice time`);
    for (const [name, mesh] of face.meshes) {
      const weights = new Float32Array(mesh.targets.length);
      assert.equal(face.weights(name, frame, weights), weights);
      for (let i = 0; i < weights.length; i++) {
        assert.ok(Number.isFinite(weights[i]) && weights[i] >= 0 && weights[i] <= 1);
        const target = mesh.targets[i];
        if (target.name.startsWith('viseme_') && target.name.length === 8) {
          const k = 'ABCDEFGHX'.indexOf(target.name[7]);
          if (k >= 0) assert.equal(weights[i], frame.visemes[k]);
        }
      }
      if (mesh.targets.length) {
        const delta = new Float32Array(6),
          target = mesh.targets[0];
        assert.equal(face.delta(name, 0, 0, delta), delta);
        for (let k = 0; k < 6; k++) assert.equal(delta[k], face.view.getFloat32(target.offset + k * 4, true));
        assert.throws(() => face.delta(name, 0, mesh.vertexCount, delta), /invalid delta/);
        deltas++;
      }
    }
    cues++;
    const voiceRecord = gestures.records.find((r) => r.language === language && r.gestures.length);
    assert.ok(voiceRecord, `${language}: real gesture record`);
    const event = voiceRecord.gestures[0],
      playedSeconds = (event.start + event.end) / 2;
    const voice = {
      voiceId: voiceRecord.id,
      language,
      generation: 1,
      activeGeneration: 1,
      status: 'playing',
      playedSeconds,
      audible: true,
    };
    const controller = createGuardianController(gestures);
    const reading = controller.update({visualTime: 1, voice});
    assert.equal(reading.pose.name, 'Tutorial_Idle');
    assert.equal(reading.gesture.clip, event.clip);
    assert.ok(reading.gesture.gestureWeight > 0 && reading.gesture.gestureWeight <= 1);
    assert.equal(controller.update({visualTime: 1, voice, paused: true}).gesture, null);
    assert.equal(controller.update({visualTime: 1, voice: {...voice, status: 'ended'}}).gesture, null);
    assert.equal(controller.update({visualTime: 1, voice: {...voice, activeGeneration: 2}}).gesture, null);
    assert.equal(controller.update({visualTime: 1, voice, reduced: true}).gesture, null);
    gesturesChecked++;
  }
  const controller = createGuardianController(gestures);
  const params = {
    target: {sequence: 1, x: 4, y: 2, z: 5},
    camera: {x: 0, y: 0, z: 0, pitch: 0.7, yaw: 0.3, distance: 25},
    portrait: {x: 30, y: 20, w: 100, h: 160},
    width: 1280,
    height: 720,
    heightAt: () => 1,
    dt: 0.06,
    visualTime: 1,
  };
  const first = controller.update(params),
    frozen = controller.update({...params, paused: true});
  assert.ok(first.flight && first.flight.phase > 0 && first.flight.phase < 1 && first.flight.aim);
  assert.equal(frozen.flight.phase, first.flight.phase, 'pause freezes flight');
  let last = first;
  for (let i = 0; i < 20; i++) last = controller.update(params);
  assert.equal(last.flight.phase, 1, 'flight reaches destination');
  assert.equal(last.flight.weight, 1, 'pointing reaches full weight');
  const restarted = controller.update({...params, target: {...params.target, sequence: 2}});
  assert.ok(restarted.flight.phase < 1, 'new target starts flight');
  const reduced = controller.update({...params, reduced: true});
  assert.equal(reduced.flight.phase, 1);
  assert.equal(reduced.pose.time, 0);
  controller.interrupt();
  assert.ok(controller.update(params).flight.phase < 1, 'interrupt resets flight');
  assert.equal(controller.update({visualTime: 1}).flight, null);
  return {
    sha256: sha,
    meshes: face.meshes.size,
    languages: cues,
    deltaChecks: deltas,
    gestureChecks: gesturesChecked,
  };
}
