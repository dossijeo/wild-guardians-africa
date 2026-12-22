import {checkClosePeers} from './physics-close-peers-check.mjs';
import {checkLivePeers} from './physics-live-peers-check.mjs';
import {checkCycleObstacle} from './physics-cycle-obstacle-check.mjs';
import {checkRecoveryObstacle} from './physics-recovery-obstacle-check.mjs';
import {checkSolidRecovery} from './physics-contact-driver-check.mjs';
import {checkContacts} from './physics-contact-pair-check.mjs';
import {checkCycleWorld} from './physics-cycle-world-check.mjs';
import {checkCycle} from './physics-cycle-check.mjs';
import {checkDynamicRoll} from './physics-roll-check.mjs';
import assert from 'node:assert/strict';
import {createGroundedRecovery, createRecoveryFollow} from './index.mjs';
import {createRecoveryOracle} from './physics-recovery-oracle.mjs';
import {checkRoll} from './physics-recovery-roll-check.mjs';

// The caller owns solver and actor. This test makes it kinematic but never removes it.
export function checkFollow({
  asset,
  base,
  original,
  ref,
  species,
  manifest,
  bytes,
  snapshot,
  time,
  modelRoot,
  standing,
  fallen,
  clip,
  prepared,
  restWorld,
  captured,
  solver,
  actor,
  id,
}) {
  assert.ok(asset?.skeleton?.order && base && !base.parent && solver?.actors?.get(id) === actor);
  assert.ok(snapshot instanceof Float32Array && snapshot.length === 98 && snapshot.every(Number.isFinite));
  const surface = () => 0;
  const recovery = createGroundedRecovery(prepared, clip, standing, fallen, surface);
  const follower = createRecoveryFollow({
    asset,
    links: ref.RAGDOLL_LINKS,
    restWorld,
    captured,
    recovery,
    modelRoot,
  });
  const oracle = createRecoveryOracle({
    asset,
    base,
    original,
    ref,
    species,
    manifest,
    bytes,
    snapshot,
    time,
    modelRoot,
    surface,
  });
  const stats = {
    species,
    samples: 0,
    values: 0,
    maxPosition: 0,
    maxQuaternion: 0,
    maxFollow: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats[key] = Math.max(stats[key], d);
    assert.ok(d <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${d}`);
  };
  function comparePose(actual, expected, label) {
    assert.ok(
      actual instanceof Float32Array && actual.length === 98 && expected?.length === 98,
      `${label}: pose`,
    );
    for (let i = 0; i < 14; i++) {
      const j = i * 7;
      for (let k = 0; k < 3; k++)
        near(actual[j + k], expected[j + k], 'maxPosition', `${label}: body ${i}/${k}`);
      let same = 0,
        opposite = 0;
      for (let k = 3; k < 7; k++) {
        assert.ok(
          Number.isFinite(actual[j + k]) && Number.isFinite(expected[j + k]),
          `${label}: invalid quaternion`,
        );
        same = Math.max(same, Math.abs(actual[j + k] - expected[j + k]));
        opposite = Math.max(opposite, Math.abs(actual[j + k] + expected[j + k]));
      }
      const d = Math.min(same, opposite);
      stats.maxQuaternion = Math.max(stats.maxQuaternion, d);
      assert.ok(d <= stats.tolerance, `${label}: body ${i} quaternion delta ${d}`);
      stats.values += 7;
    }
  }
  const originalSnapshot = snapshot.slice();
  try {
    assert.equal(typeof follower?.sample, 'function');
    assert.equal(typeof follower?.follow, 'function');
    assert.equal(typeof oracle?.sample, 'function');
    assert.equal(typeof oracle?.close, 'function');
    near(follower.duration, oracle.duration, 'maxPosition', 'duration');
    for (const age of [0, 0.15, 0.65, 1.3, 3.75, follower.duration, 2, 0]) {
      const a = follower.sample(age),
        b = oracle.sample(age);
      assert.ok(a?.frame && a.pose, 'missing recovery frame');
      comparePose(a.pose, b.pose, `age ${age}`);
      stats.samples++;
    }
    const target = follower.sample(0.65).pose.slice();
    stats.roll = checkRoll({snapshot: originalSnapshot.slice(), targetPose: target.slice(), ref});
    assert.equal(solver.actors.get(id), actor, 'actor retained before follow');
    assert.throws(() => follower.follow(solver, id, 0), /not kinematic/);
    stats.dynamic = checkDynamicRoll({
      asset,
      base,
      original,
      manifest,
      bytes,
      time,
      standing,
      prepared,
      restWorld,
      captured,
      solver,
      id,
      actor,
      preview: follower,
      oracle,
      modelRoot,
      species,
      ref,
    });
    stats.obstacle = checkRecoveryObstacle({
      asset,
      base,
      original,
      ref,
      species,
      manifest,
      bytes,
      snapshot,
      time,
      modelRoot,
      prepared,
      standing,
      fallen,
      clip,
    });
    stats.cycleObstacle = checkCycleObstacle({prepared, clip, ref});
    stats.closePeers = checkClosePeers({prepared, clip, ref});
    stats.livePeers = checkLivePeers({prepared, clip, ref});
    stats.solid = checkSolidRecovery({prepared, ref});
    stats.contacts = checkContacts({prepared, clip, ref});
    stats.pair = checkCycleWorld({prepared, clip, ref});
    stats.cycle = checkCycle(
      {
        base,
        solver,
        id,
        actor,
        prepared,
        links: ref.RAGDOLL_LINKS,
        restWorld,
        captured,
        standing,
        modelRoot,
        surface,
        clip,
      },
      ref,
    );
    solver.makeKinematic(id);
    const alias = follower.sample(0.65).pose;
    assert.throws(() => follower.follow(solver, id, 2, alias), /aliased/);
    assert.deepEqual(alias, target);
    assert.ok(actor.kinematic, 'solver must make actor kinematic');
    // Use independent input arrays and verify follow does not step the solver.
    for (const [age, weight] of [
      [0.65, 0],
      [1.3, 0.4],
      [2, 1],
    ]) {
      const from = Float32Array.from(actor.pose),
        beforePose = from.slice(),
        beforeSteps = solver.stats.steps;
      const targetPose = follower.sample(age).pose.slice();
      const result = follower.follow(solver, id, age, from, weight);
      assert.ok(result?.frame && result.pose);
      comparePose(result.pose, targetPose, `follow target ${age}`);
      assert.equal(solver.stats.steps, beforeSteps, 'follow must not step solver');
      assert.deepEqual(Float32Array.from(actor.pose), beforePose, 'follow cannot publish unstepped pose');
      assert.deepEqual(from, beforePose, 'from pose changed');
      solver.step();
      assert.equal(solver.stats.steps, beforeSteps + 1);
      const expected = new Float32Array(98);
      for (let i = 0; i < 14; i++) {
        const j = i * 7;
        for (let k = 0; k < 3; k++)
          expected[j + k] = from[j + k] + (targetPose[j + k] - from[j + k]) * weight;
        let dot = 0;
        for (let k = 3; k < 7; k++) dot += from[j + k] * targetPose[j + k];
        const sign = dot < 0 ? -1 : 1;
        let norm = 0;
        for (let k = 3; k < 7; k++) {
          const v = from[j + k] * (1 - weight) + targetPose[j + k] * weight * sign;
          expected[j + k] = v;
          norm += v * v;
        }
        norm = Math.sqrt(norm);
        assert.ok(norm > 1e-6);
        for (let k = 3; k < 7; k++) expected[j + k] /= norm;
      }
      const oldPosition = stats.maxPosition,
        oldQuaternion = stats.maxQuaternion;
      stats.maxPosition = stats.maxQuaternion = 0;
      comparePose(Float32Array.from(actor.pose), expected, `stepped follow ${age}`);
      stats.maxFollow = Math.max(stats.maxFollow, stats.maxPosition, stats.maxQuaternion);
      stats.maxPosition = oldPosition;
      stats.maxQuaternion = oldQuaternion;
      assert.equal(solver.actors.get(id), actor, 'follow cannot retire actor');
    }
    assert.deepEqual(snapshot, originalSnapshot, 'input snapshot changed');
  } finally {
    oracle.close();
  }
  return stats;
}
