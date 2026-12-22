import {writeRagdollFrame} from './physics-ragdoll-frame.mjs';
import assert from 'node:assert/strict';

// Compares capture only; never creates colliders or modifies the caller's rig.
export function checkRagdoll({
  asset,
  base,
  original,
  ref,
  species,
  createPhysicsPlayer,
  createRagdollCapture,
}) {
  assert.ok(asset?.skeleton?.order && asset?.clips?.length && base && !base.parent);
  assert.ok(Array.isArray(ref?.RAGDOLL_LINKS) && ref.RAGDOLL_LINKS.length === 14);
  for (const name of ['BeastRagdollBinding', 'Group', 'AnimationMixer', 'clone'])
    assert.equal(typeof ref[name], 'function', `missing reference ${name}`);
  assert.equal(typeof createPhysicsPlayer, 'function');
  assert.equal(typeof createRagdollCapture, 'function');
  const clip = asset.clips.find((c) => c.name === 'Running');
  const matches = original.filter((c) => c.name === 'Running');
  assert.ok(clip && clip.duration > 0 && matches.length === 1, 'real Running clip required');
  assert.ok(Math.abs(clip.duration - matches[0].duration) < 1e-5, 'clip duration');
  const player = createPhysicsPlayer(asset);
  const rest = player.sample(null, 0).map((m) => m.slice());
  const capture = createRagdollCapture(asset, ref.RAGDOLL_LINKS, rest);
  assert.equal(typeof capture?.capture, 'function');
  const model = ref.clone(base),
    root = new ref.Group();
  assert.ok(model && model !== base && !model.parent, 'isolated skeletal clone');
  const tolerance = 1e-5,
    stats = {
      species,
      samples: 0,
      points: 0,
      links: 0,
      maxPosition: 0,
      maxLength: 0,
      maxQuaternion: 0,
      tolerance,
    };
  const identity = Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const a = new ref.Vector3(),
    up = new ref.Vector3(0, 1, 0),
    lengths = new Float64Array(1),
    offsets = new Float64Array(4);
  for (const x of [0, 0.00001, 0.001]) {
    const b = new ref.Vector3(x, -1, 0).normalize();
    const inverse = new ref.Quaternion().setFromUnitVectors(up, b).invert().toArray();
    writeRagdollFrame(identity, a, b, lengths, offsets, 0);
    for (let i = 0; i < 4; i++)
      assert.ok(Math.abs(inverse[i] - offsets[i]) < 1e-8, 'opposite direction convention');
  }
  assert.throws(() => writeRagdollFrame(identity, a, a, lengths, offsets, 0), RangeError);
  const invalid = rest.map((m) => m.slice());
  invalid.at(-1)[0] = NaN;
  assert.throws(() => capture.capture(invalid), RangeError);
  let mixer, previous;
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats[key] = Math.max(stats[key], d);
    assert.ok(d <= tolerance, `${label}: ${a} vs ${b}, delta ${d}`);
  };
  try {
    root.add(model);
    root.updateMatrixWorld(true);
    // Virtual toes are attached only to the clone; rest setup happens once.
    const binding = new ref.BeastRagdollBinding(model, {species});
    mixer = new ref.AnimationMixer(model);
    const action = mixer.clipAction(matches[0]);
    action.setLoop(ref.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    function compare(world, label) {
      const expected = binding.capture(),
        got = capture.capture(world);
      if (previous) assert.equal(previous, got);
      previous = got;
      assert.ok(
        got?.pose &&
          got.lengths instanceof Float64Array &&
          got.lengths.length === 14 &&
          got.offsets instanceof Float64Array &&
          got.offsets.length === 56,
        `${label}: capture shape`,
      );
      assert.deepEqual(got.pose.parents, expected.parents, `${label}: parents`);
      const expectedNames = Object.keys(expected)
        .filter((k) => k !== 'parents')
        .sort();
      const actualNames = Object.keys(got.pose)
        .filter((k) => k !== 'parents')
        .sort();
      assert.deepEqual(actualNames, expectedNames, `${label}: bone identities`);
      for (const name of expectedNames) {
        const a = got.pose[name],
          b = expected[name];
        assert.ok(a && b, `${label}: ${name}`);
        for (const axis of ['x', 'y', 'z'])
          near(a[axis], b[axis], 'maxPosition', `${label}: ${name}.${axis}`);
        stats.points++;
      }
      for (let i = 0; i < 14; i++) {
        const entry = binding.entries[i];
        near(got.lengths[i], entry.length, 'maxLength', `${label}: length ${i}`);
        const q = entry.offset,
          expectedQ = [q.x, q.y, q.z, q.w];
        let same = 0,
          opposite = 0;
        for (let k = 0; k < 4; k++) {
          assert.ok(Number.isFinite(got.offsets[i * 4 + k]));
          same = Math.max(same, Math.abs(got.offsets[i * 4 + k] - expectedQ[k]));
          opposite = Math.max(opposite, Math.abs(got.offsets[i * 4 + k] + expectedQ[k]));
        }
        const d = Math.min(same, opposite);
        stats.maxQuaternion = Math.max(stats.maxQuaternion, d);
        assert.ok(d <= tolerance, `${label}: quaternion ${i}, delta ${d}`);
        stats.links++;
      }
      stats.samples++;
    }
    // Capture rest before animation; the same prepared capture is reused below.
    action.stop();
    root.updateMatrixWorld(true);
    compare(player.sample(null, 0), 'rest');
    root.position.set(13.25, 2.1, -7.75);
    root.rotation.y = 0.73;
    root.updateMatrixWorld(true);
    const transform = Float64Array.from(root.matrixWorld.elements);
    action.reset().setLoop(ref.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const phase of [0, 0.1, 0.16, 0.25, 0.35, 0.43, 0.5, 0.6, 0.71, 0.8, 0.93, 1]) {
      const time = clip.duration * phase;
      mixer.setTime(time);
      root.updateMatrixWorld(true);
      compare(player.sample(clip, time, transform), `Running ${phase}`);
    }
    action.stop();
    root.updateMatrixWorld(true);
    compare(player.sample(null, 0, transform), 'rest after running');
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    }
    root.remove(model);
  }
  assert.ok(stats.samples >= 7 && stats.points > 0 && stats.links === stats.samples * 14);
  return stats;
}
