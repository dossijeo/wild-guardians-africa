import {checkRecovery} from './physics-recovery-check.mjs';
import assert from 'node:assert/strict';

// Real Rapier solver; the separately supplied oracle owns its reference clone.
export function checkFall({
  prepared,
  asset,
  base,
  original,
  ref,
  species,
  createPhysicsPlayer,
  createPhysicsPalette,
  createAnimalFall,
  createFallOracle,
}) {
  assert.ok(prepared && asset?.skeleton?.order && base && !base.parent);
  assert.ok(ref?.R && typeof ref.BeastRagdollSolver === 'function' && typeof ref.Group === 'function');
  assert.ok(Array.isArray(ref.RAGDOLL_LINKS) && ref.RAGDOLL_LINKS.length === 14);
  for (const fn of [createPhysicsPlayer, createPhysicsPalette, createAnimalFall, createFallOracle])
    assert.equal(typeof fn, 'function');
  const clip = asset.clips.find((c) => c.name === 'Running');
  assert.ok(
    clip && clip.duration > 0 && original.some((c) => c.name === 'Running'),
    'real Running clip required',
  );
  const time = clip.duration * 0.43,
    root = new ref.Group();
  root.position.set(3.25, 1.4, -2.75);
  root.rotation.y = 0.73;
  root.updateMatrixWorld(true);
  const modelRoot = Float64Array.from(root.matrixWorld.elements);
  const player = createPhysicsPlayer(asset),
    restWorld = player.sample(null, 0).map((m) => m.slice());
  const sampledWorld = player.sample(clip, time, modelRoot);
  const local = player.local.map((m) => m.slice()),
    world = sampledWorld.map((m) => m.slice());
  const palette = createPhysicsPalette(asset),
    palettes = palette.update(world).map((m) => m.slice());
  const frame = {local, world, palettes};
  const worldBefore = world.map((m) => m.slice()),
    localBefore = local.map((m) => m.slice()),
    paletteBefore = palettes.map((m) => m.slice()),
    rootBefore = modelRoot.slice();
  const fall = createAnimalFall(prepared, ref.RAGDOLL_LINKS, restWorld);
  const duplicate = createAnimalFall(prepared, ref.RAGDOLL_LINKS, restWorld);
  const solver = new ref.BeastRagdollSolver(ref.R, {capacity: 1});
  let oracle = null,
    actor = null;
  const stats = {
    species,
    steps: 0,
    cuts: 0,
    weights: 0,
    nodeValues: 0,
    paletteValues: 0,
    maxMatrix: 0,
    maxPalette: 0,
    maxMovement: 0,
    groundContact: false,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats[key] = Math.max(stats[key], d);
    assert.ok(d <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${d}`);
  };
  try {
    const floor = solver.box({x: 0, y: -0.1, z: 0}, {x: 30, y: 0.1, z: 30});
    oracle = createFallOracle({asset, base, ref, species, original, time, modelRoot});
    assert.equal(typeof oracle?.apply, 'function');
    assert.equal(typeof oracle?.close, 'function');
    const options = {mass: 1, scale: 1, heading: 0.73, direction: {x: 0.8, y: -0.2, z: 0.4}, intensity: 1};
    actor = fall.begin(solver, 'qa-fall', frame, options);
    assert.ok(actor && solver.actors.get('qa-fall') === actor, 'begin must own actual solver actor');
    assert.equal(solver.world.bodies.len(), 14);
    const initial = Float64Array.from(actor.pose);
    assert.throws(() => duplicate.begin(solver, 'qa-fall', frame, options), /identity already in use/);
    assert.equal(duplicate.begin(solver, 'qa-overflow', frame, options), null);
    assert.equal(duplicate.release(), false);
    assert.equal(solver.actors.get('qa-fall'), actor, 'duplicate must not replace original');
    assert.equal(solver.world.bodies.len(), 14, 'duplicate must not leak bodies');
    function compare(label) {
      assert.ok(
        actor.pose?.length === 98 && actor.pose.every(Number.isFinite),
        `${label}: invalid physics snapshot`,
      );
      for (const weight of [0, 0.4, 1]) {
        const snapshot = Float64Array.from(actor.pose),
          snapshotBefore = snapshot.slice();
        const expected = oracle.apply(snapshot, weight);
        const result = fall.sample(local, modelRoot, weight);
        assert.ok(result?.world && result?.palettes && result?.local, `${label}: missing result`);
        for (const id of asset.skeleton.order) {
          assert.ok(
            result.world[id]?.length === 16 && expected.world[id]?.length === 16,
            `${label}: node ${id}`,
          );
          for (let k = 0; k < 16; k++)
            near(result.world[id][k], expected.world[id][k], 'maxMatrix', `${label}: node ${id}/${k}`);
          stats.nodeValues += 16;
        }
        assert.equal(result.palettes.length, expected.palettes.length, `${label}: skin count`);
        for (let i = 0; i < result.palettes.length; i++) {
          const a = result.palettes[i],
            b = expected.palettes[i];
          assert.equal(a.length, b.length, `${label}: palette length`);
          for (let k = 0; k < a.length; k++) near(a[k], b[k], 'maxPalette', `${label}: palette ${i}/${k}`);
          stats.paletteValues += a.length;
        }
        assert.deepEqual(snapshot, snapshotBefore, 'oracle cannot mutate snapshot');
        assert.deepEqual(local, localBefore, 'animation local cannot be mutated');
        assert.deepEqual(modelRoot, rootBefore, 'root cannot be mutated');
        stats.weights++;
      }
      stats.cuts++;
    }
    compare('start');
    for (let i = 1; i <= 150; i++) {
      solver.step();
      stats.steps++;
      for (let k = 0; k < actor.pose.length; k++) {
        assert.ok(Number.isFinite(actor.pose[k]), `step ${i}: nonfinite physics pose`);
        if (k % 7 < 3) stats.maxMovement = Math.max(stats.maxMovement, Math.abs(actor.pose[k] - initial[k]));
      }
      if (!stats.groundContact)
        for (const part of actor.parts) {
          solver.world.contactPair(part.body.collider(0), floor, (manifold) => {
            for (let k = 0; k < manifold.numContacts(); k++)
              if (manifold.contactImpulse(k) > 0) stats.groundContact = true;
          });
        }
      if ([30, 90, 150].includes(i)) compare(`step ${i}`);
    }
    assert.ok(stats.maxMovement > 0.01, 'solver did not produce visible body motion');
    assert.deepEqual(world, worldBefore);
    assert.deepEqual(palettes, paletteBefore);
    assert.ok(stats.groundContact, 'expected a physical impulse against the ground');
    stats.recovery = checkRecovery({
      solver,
      actor,
      id: 'qa-fall',
      prepared,
      asset,
      base,
      original,
      ref,
      species,
      manifest: ref.manifest,
      bytes: ref.bytes,
      snapshot: actor.pose.slice(),
      time,
      modelRoot,
    });
    solver.remove('qa-fall');
    const replacement = duplicate.begin(solver, 'qa-fall', frame, options);
    assert.ok(replacement && replacement !== actor);
    assert.throws(() => fall.sample(local, modelRoot), /not active/);
    assert.equal(fall.release(), false);
    assert.equal(solver.actors.get('qa-fall'), replacement);
    assert.equal(duplicate.release(), true);
    assert.equal(duplicate.release(), false);
    assert.equal(solver.actors.size, 0, 'released actor');
    assert.equal(solver.world.bodies.len(), 0, 'no dynamic bodies after release');
  } finally {
    try {
      if (oracle) oracle.close();
    } finally {
      try {
        fall.release();
      } finally {
        solver.dispose();
      }
    }
  }
  return stats;
}
