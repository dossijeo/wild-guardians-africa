import assert from 'node:assert/strict';

// Snapshot/apply comparison on an isolated skeletal clone, without colliders.
export function checkBody({
  asset,
  base,
  original,
  ref,
  species,
  createPhysicsPlayer,
  createRagdollCapture,
  createBodySnapshot,
  createBodyBinding,
}) {
  assert.ok(base && !base.parent && asset?.skeleton?.order && asset?.clips?.length);
  assert.ok(Array.isArray(ref?.RAGDOLL_LINKS) && ref.RAGDOLL_LINKS.length === 14);
  for (const name of ['BeastRagdollBinding', 'Group', 'AnimationMixer', 'clone'])
    assert.equal(typeof ref[name], 'function', `missing reference ${name}`);
  for (const fn of [createPhysicsPlayer, createRagdollCapture, createBodySnapshot, createBodyBinding])
    assert.equal(typeof fn, 'function');
  const clip = asset.clips.find((c) => c.name === 'Running'),
    matches = original.filter((c) => c.name === 'Running');
  assert.ok(clip && clip.duration > 0 && matches.length === 1, 'real Running clip required');
  assert.ok(Math.abs(clip.duration - matches[0].duration) < 1e-5, 'clip duration');
  const model = ref.clone(base),
    root = new ref.Group();
  assert.ok(model && model !== base && !model.parent, 'isolated skeletal clone');
  // Map before constructing the reference, which may add virtual toe bones.
  const nodes = [];
  model.traverse((n) => {
    if (n !== model && !n.isSkinnedMesh) nodes.push(n);
  });
  assert.equal(nodes.length, asset.skeleton.order.length);
  const byIndex = new Map(nodes.map((n, i) => [asset.skeleton.order[i], n]));
  const player = createPhysicsPlayer(asset),
    restWorld = player.sample(null, 0).map((m) => m.slice());
  const capture = createRagdollCapture(asset, ref.RAGDOLL_LINKS, restWorld);
  const snapshot = createBodySnapshot(asset, ref.RAGDOLL_LINKS, restWorld);
  const body = createBodyBinding(asset, ref.RAGDOLL_LINKS, restWorld);
  assert.equal(typeof capture?.capture, 'function');
  assert.equal(typeof snapshot, 'function');
  assert.equal(typeof body?.bind, 'function');
  assert.equal(typeof body?.apply, 'function');
  const tolerance = 1e-5,
    stats = {
      species,
      snapshots: 0,
      weights: 0,
      nodeValues: 0,
      maxPosition: 0,
      maxQuaternion: 0,
      maxMatrix: 0,
      maxRestore: 0,
      tolerance,
    };
  let mixer;
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const delta = Math.abs(a - b);
    stats[key] = Math.max(stats[key], delta);
    assert.ok(delta <= tolerance, `${label}: ${a} vs ${b}, delta ${delta}`);
  };
  const quat = (a, ai, b, bi, label) => {
    let direct = 0,
      negated = 0;
    for (let k = 0; k < 4; k++) {
      assert.ok(Number.isFinite(a[ai + k]) && Number.isFinite(b[bi + k]), `${label}: nonfinite quaternion`);
      direct = Math.max(direct, Math.abs(a[ai + k] - b[bi + k]));
      negated = Math.max(negated, Math.abs(a[ai + k] + b[bi + k]));
    }
    const d = Math.min(direct, negated);
    stats.maxQuaternion = Math.max(stats.maxQuaternion, d);
    assert.ok(d <= tolerance, `${label}: quaternion delta ${d}`);
  };
  try {
    root.add(model);
    root.updateMatrixWorld(true);
    const reference = new ref.BeastRagdollBinding(model, {species});
    const restCaptured = capture.capture(restWorld);
    reference.capture();
    body.bind(player.local, restCaptured);
    const restLengths = Float64Array.from(restCaptured.lengths),
      restOffsets = Float64Array.from(restCaptured.offsets);
    const captured = {lengths: restLengths, offsets: restOffsets};
    const captureSnapshot = (world, label) => {
      const expected = new Float64Array(98);
      reference.physicalSnapshot(expected);
      const out = new Float64Array(98);
      assert.equal(snapshot(world, captured, out), out);
      for (let i = 0; i < 14; i++) {
        for (let k = 0; k < 3; k++)
          near(out[i * 7 + k], expected[i * 7 + k], 'maxPosition', `${label} ${i}/${k}`);
        quat(out, i * 7 + 3, expected, i * 7 + 3, `${label} ${i}`);
      }
      stats.snapshots++;
      return out;
    };
    captureSnapshot(restWorld, 'rest');
    root.position.set(13.25, 2.1, -7.75);
    root.rotation.y = 0.73;
    root.updateMatrixWorld(true);
    const parent = Float64Array.from(root.matrixWorld.elements);
    mixer = new ref.AnimationMixer(model);
    const action = mixer.clipAction(matches[0]);
    action.setLoop(ref.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const time = clip.duration * 0.43;
    mixer.setTime(time);
    root.updateMatrixWorld(true);
    const movingWorld = player.sample(clip, time, parent);
    const physical = captureSnapshot(movingWorld, 'moving');
    // Change every rigid body pose in world space with a small rotation and shift.
    const modified = physical.slice(),
      half = 0.13 / 2,
      c = Math.cos(half),
      s = Math.sin(half);
    for (let i = 0; i < 14; i++) {
      const j = i * 7;
      modified[j] += 0.19;
      modified[j + 1] += 0.11;
      modified[j + 2] -= 0.14;
      const x = modified[j + 3],
        y = modified[j + 4],
        z = modified[j + 5],
        w = modified[j + 6];
      modified[j + 3] = x * c - z * s;
      modified[j + 4] = y * c + w * s;
      modified[j + 5] = z * c + x * s;
      modified[j + 6] = w * c - y * s;
    }

    const invalid = modified.slice();
    invalid.fill(0, 94, 98);
    assert.throws(() => body.apply(player.local, parent, invalid, 1), RangeError);
    const badOffsets = restOffsets.slice();
    badOffsets.fill(0, 0, 4);
    assert.throws(() => body.bind(player.local, {lengths: restLengths, offsets: badOffsets}), RangeError);
    // Rapier's actor pose uses float32, while intermediate snapshots may retain doubles.
    for (const input of [modified, Float32Array.from(modified)])
      for (const weight of [0, 0.4, 1]) {
        // restore() returns the reference to this exact fresh animation pose.
        mixer.setTime(clip.duration * 0.71);
        root.updateMatrixWorld(true);
        player.sample(clip, clip.duration * 0.71, parent);
        const localBefore = player.local.map((m) => m.slice()),
          worldBefore = asset.skeleton.order.map((id) => byIndex.get(id).matrixWorld.elements.slice());
        const rootBefore = parent.slice(),
          snapBefore = input.slice();
        const out = body.apply(player.local, parent, input, weight);
        reference.apply(input, weight);
        root.updateMatrixWorld(true);
        for (const id of asset.skeleton.order) {
          assert.ok(
            out.world[id]?.length === 16 && out.local[id]?.length === 16,
            `weight ${weight}: node ${id}`,
          );
          for (let k = 0; k < 16; k++) {
            near(
              out.world[id][k],
              byIndex.get(id).matrixWorld.elements[k],
              'maxMatrix',
              `weight ${weight}: world ${id}/${k}`,
            );
            near(
              out.local[id][k],
              byIndex.get(id).matrix.elements[k],
              'maxMatrix',
              `weight ${weight}: local ${id}/${k}`,
            );
            stats.nodeValues++;
          }
        }
        assert.deepEqual(player.local, localBefore, 'input local unchanged');
        assert.deepEqual(parent, rootBefore, 'root unchanged');
        assert.deepEqual(input, snapBefore, 'snapshot unchanged');
        reference.restore();
        root.updateMatrixWorld(true);
        asset.skeleton.order.forEach((id, i) => {
          for (let k = 0; k < 16; k++)
            near(
              byIndex.get(id).matrixWorld.elements[k],
              worldBefore[i][k],
              'maxRestore',
              `restore ${id}/${k}`,
            );
        });
        stats.weights++;
      }
    assert.deepEqual(captured.lengths, restLengths);
    assert.deepEqual(captured.offsets, restOffsets);
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    }
    root.remove(model);
  }
  assert.equal(stats.snapshots, 2);
  assert.equal(stats.weights, 6);
  return stats;
}
