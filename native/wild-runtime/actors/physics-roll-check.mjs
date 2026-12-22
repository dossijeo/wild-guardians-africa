import {checkRescue} from './physics-rescue-check.mjs';
import assert from 'node:assert/strict';
import {beginAnimalRoll} from './index.mjs';
import {referenceRoll} from './physics-roll-reference.mjs';

// The caller retains its live solver; each actual roll runs in a restored clone.
export function checkDynamicRoll({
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
  preview,
  oracle,
  modelRoot,
  species,
  ref,
}) {
  assert.ok(solver?.actors?.get(id) === actor && !actor.kinematic, 'live dynamic actor required');
  assert.ok(typeof ref?.BeastRagdollSolver?.restoreCheckpoint === 'function' && ref.R);
  assert.ok(preview && typeof preview.sample === 'function');
  assert.ok(modelRoot instanceof Float64Array && modelRoot.length === 16 && modelRoot.every(Number.isFinite));
  const originalPose = Float32Array.from(actor.pose),
    originalRoot = modelRoot.slice(),
    originalActorCount = solver.actors.size,
    originalSteps = solver.stats.steps;
  const checkpoint = solver.checkpoint();
  const tolerance = 1e-5,
    stats = {species, runs: [], maxYaw: 0, maxOrientation: 0, maxRoot: 0, tolerance};
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const delta = Math.abs(a - b);
    stats[key] = Math.max(stats[key], delta);
    assert.ok(delta <= tolerance, `${label}: ${a} vs ${b}, delta ${delta}`);
  };
  function compare(actual, expected, label) {
    near(actual.yaw, expected.yaw, 'maxYaw', `${label}: yaw`);
    assert.ok(actual.root?.length === 16 && expected.root?.length === 16, `${label}: root`);
    for (let i = 0; i < 16; i++) near(actual.root[i], expected.root[i], 'maxRoot', `${label}: root ${i}`);
    let direct = 0,
      opposite = 0;
    for (const k of ['x', 'y', 'z', 'w']) {
      assert.ok(Number.isFinite(actual.orientation?.[k]) && Number.isFinite(expected.orientation?.[k]));
      direct = Math.max(direct, Math.abs(actual.orientation[k] - expected.orientation[k]));
      opposite = Math.max(opposite, Math.abs(actual.orientation[k] + expected.orientation[k]));
    }
    const d = Math.min(direct, opposite);
    stats.maxOrientation = Math.max(stats.maxOrientation, d);
    assert.ok(d <= tolerance, `${label}: quaternion delta ${d}`);
  }
  for (const [name, options] of [
    ['normal', {}],
    ['short', {timeout: 0.01}],
  ]) {
    const copy = ref.BeastRagdollSolver.restoreCheckpoint(ref.R, checkpoint);
    try {
      const cloneActor = copy.actors.get(id);
      assert.ok(cloneActor && cloneActor !== actor, `${name}: restored actor`);
      assert.equal(copy.actors.size, originalActorCount, `${name}: actor count`);
      const beforeSteps = copy.stats.steps,
        clonePose = Float32Array.from(cloneActor.pose);
      const expected = referenceRoll({actor: cloneActor, preview: oracle, modelRoot, ref});
      assert.deepEqual(Float32Array.from(cloneActor.pose), clonePose, `${name}: reference changed pose`);
      const run = beginAnimalRoll({solver: copy, id, actor: cloneActor, preview, modelRoot, options});
      compare(run, expected, name);
      assert.equal(copy.stats.steps, beforeSteps, `${name}: begin must not step`);
      assert.equal(copy.actors.get(id), cloneActor, `${name}: owner identity`);
      assert.ok(cloneActor.roll && !cloneActor.kinematic, `${name}: roll active`);
      assert.equal(run.status(), 'rolling', `${name}: initial status`);
      assert.throws(
        () => beginAnimalRoll({solver: copy, id, actor: cloneActor, preview, modelRoot, options}),
        /Invalid roll session/,
      );
      const activeRoll = cloneActor.roll;
      let steps = 0;
      while (!cloneActor.roll.done && steps < 480) {
        copy.step();
        steps++;
        assert.equal(cloneActor.roll, activeRoll);
        assert.ok(cloneActor.pose.every(Number.isFinite));
        assert.ok(Number.isFinite(cloneActor.roll.error));
      }
      assert.ok(cloneActor.roll.done, `${name}: did not finish in 480 steps`);
      const outcome = cloneActor.roll.timedOut ? 'timed-out' : 'ready';
      // Run the unmodified solver with the original authored pose as a control.
      // Compare outcomes, not exact step counts under floating-point perturbations.
      const control = ref.BeastRagdollSolver.restoreCheckpoint(ref.R, checkpoint);
      let referenceSteps = 0;
      try {
        const original = control.actors.get(id);
        control.rollTo(id, expected.orientation, options);
        while (!original.roll.done && referenceSteps < 480) {
          control.step();
          referenceSteps++;
        }
        assert.ok(original.roll.done, 'reference roll did not finish');
        assert.equal(outcome, original.roll.timedOut ? 'timed-out' : 'ready', 'roll diverged from reference');
      } finally {
        control.dispose();
      }
      // Hold the orientation constant to isolate differences introduced by sampling.
      const identical = ref.BeastRagdollSolver.restoreCheckpoint(ref.R, checkpoint);
      try {
        identical.rollTo(id, run.orientation, options);
        const replay = identical.actors.get(id);
        for (let i = 0; i < steps; i++) {
          assert.equal(replay.roll.done, false, 'identical roll finished early');
          identical.step();
        }
        assert.ok(replay.roll.done, 'identical roll finished late');
        assert.equal(replay.roll.timedOut, activeRoll.timedOut);
        assert.deepEqual(replay.pose, cloneActor.pose, 'identical target changed final pose');
      } finally {
        identical.dispose();
      }
      assert.equal(run.status(), outcome, `${name}: final status`);
      stats.runs.push({
        name,
        steps,
        referenceSteps,
        seconds: steps * copy.stepSize,
        error: activeRoll.error,
        outcome,
      });
      if (outcome === 'timed-out')
        stats.rescue = checkRescue({
          asset,
          base,
          original,
          ref,
          species,
          manifest,
          bytes,
          snapshot: cloneActor.pose.slice(),
          time,
          modelRoot: run.root,
          capturedRoot: modelRoot,
          standing,
          prepared,
          restWorld,
          captured,
        });
      // A stale session must not follow a removed/replaced actor.
      copy.remove(id);
      assert.notEqual(copy.actors.get(id), cloneActor);
      assert.throws(() => run.status(), undefined, `${name}: stale actor identity`);
    } finally {
      copy.dispose();
    }
  }
  assert.deepEqual(
    stats.runs.map((r) => r.outcome),
    ['ready', 'timed-out'],
    'expected both recovery paths in this fixture',
  );
  assert.equal(solver.actors.get(id), actor, 'original actor changed');
  assert.equal(solver.actors.size, originalActorCount, 'original actor count changed');
  assert.equal(solver.stats.steps, originalSteps, 'original solver stepped');
  assert.deepEqual(Float32Array.from(actor.pose), originalPose, 'original pose changed');
  assert.deepEqual(modelRoot, originalRoot, 'original root changed');
  return stats;
}
