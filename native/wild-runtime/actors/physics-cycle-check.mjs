import {checkExit} from './physics-exit-check.mjs';
import assert from 'node:assert/strict';
import {beginRecoveryCycle} from './index.mjs';
import {checkContinuity} from './physics-cycle-continuity.mjs';

// Solver steps are performed only on independent restored checkpoints.
export function checkCycle(options, ref) {
  const {solver, id, actor, modelRoot, clip} = options;
  assert.ok(solver?.actors?.get(id) === actor && !actor.kinematic, 'live dynamic actor required');
  assert.ok(clip && ref?.R && typeof ref.BeastRagdollSolver?.restoreCheckpoint === 'function');
  const checkpoint = solver.checkpoint(),
    originalPose = Float32Array.from(actor.pose),
    originalRoot = modelRoot.slice(),
    originalCount = solver.actors.size,
    originalSteps = solver.stats.steps;
  const stats = {species: options.prepared.species, runs: []};
  for (const [name, overrides] of [
    ['normal', {rollOptions: {}}],
    ['timeout', {rollOptions: {timeout: 0.01}}],
    ['no-clip', {clip: null, rollOptions: {}}],
  ]) {
    const copy = ref.BeastRagdollSolver.restoreCheckpoint(ref.R, checkpoint);
    try {
      const cloneActor = copy.actors.get(id);
      assert.ok(cloneActor && cloneActor !== actor, `${name}: restored actor`);
      const opts = {...options, ...overrides, solver: copy, actor: cloneActor};
      const scratch = {
        ...opts,
        standing: opts.standing.map((m) => m.slice()),
        restWorld: opts.restWorld.map((m) => m.slice()),
        modelRoot: modelRoot.slice(),
        captured: {lengths: opts.captured.lengths.slice(), offsets: opts.captured.offsets.slice()},
      };
      const initialSteps = copy.stats.steps,
        cycle = beginRecoveryCycle(scratch);
      for (const m of [...scratch.standing, ...scratch.restWorld]) m.fill(NaN);
      scratch.captured.lengths.fill(NaN);
      scratch.captured.offsets.fill(NaN);
      scratch.modelRoot.fill(NaN);
      assert.equal(copy.stats.steps, initialSteps, `${name}: begin must not step`);
      assert.equal(copy.actors.get(id), cloneActor, `${name}: actor retained`);
      assert.ok(cycle.root instanceof Float64Array && cycle.root.length === 16 && Number.isFinite(cycle.yaw));
      let phase = cycle.status(),
        entry = null,
        mode = null,
        frame = null,
        recoveryFrames = 0,
        steps = 0;
      if (name === 'no-clip') assert.equal(phase, 'rescue', `${name}: direct rescue`);
      else assert.equal(phase, 'rolling', `${name}: starts rolling`);
      const recordEntry = (p, pose) => {
        if (!entry && (p === 'authored' || p === 'rescue')) {
          entry = Float32Array.from(pose);
          mode = p;
        }
      };
      recordEntry(phase, cloneActor.pose);
      while (phase !== 'complete' && steps < 900) {
        const count = copy.stats.steps,
          prePose = Float32Array.from(cloneActor.pose),
          prePhase = phase;
        cycle.beforeStep();
        assert.equal(copy.stats.steps, count, `${name}: beforeStep must not step`);
        if (!steps) {
          assert.throws(() => cycle.beforeStep(), /order/);
          assert.throws(() => cycle.afterStep(), /exactly one/);
        }
        const afterBefore = cycle.status();
        recordEntry(afterBefore, prePose);
        assert.equal(copy.actors.get(id), cloneActor, `${name}: beforeStep owner`);
        copy.step();
        assert.equal(copy.stats.steps, count + 1, `${name}: exactly one external step`);
        const afterSolver = Float32Array.from(cloneActor.pose);
        const nextFrame = cycle.afterStep();
        assert.equal(copy.stats.steps, count + 1, `${name}: afterStep must not step`);
        const next = cycle.status();
        assert.ok(
          ['rolling', 'authored', 'rescue', 'complete'].includes(next),
          `${name}: invalid phase ${next}`,
        );
        if (!entry && (next === 'authored' || next === 'rescue')) recordEntry(next, afterSolver);
        if (prePhase === 'rolling' && afterBefore === 'rolling' && next === 'rolling')
          assert.equal(nextFrame, null, `${name}: rolling frame`);
        if (nextFrame) {
          assert.ok(nextFrame.local && nextFrame.world && nextFrame.palettes, `${name}: recovery frame`);
          frame = nextFrame;
          recoveryFrames++;
          if (recoveryFrames === 1 || recoveryFrames === 57)
            checkContinuity({
              options: {...opts, actor: {pose: entry}},
              frame,
              pose: afterSolver,
              root: cycle.root,
              mode,
              age: recoveryFrames * copy.stepSize,
            });
        }
        if (mode && next !== 'complete') assert.equal(next, mode, `${name}: recovery mode changed`);
        phase = next;
        steps++;
      }
      assert.equal(phase, 'complete', `${name}: no completion within bound`);
      assert.ok(entry && frame && recoveryFrames > 0, `${name}: recovery evidence`);
      assert.equal(mode, name === 'normal' ? 'authored' : 'rescue');
      assert.equal(recoveryFrames, mode === 'authored' ? 243 : 114);
      assert.throws(() => cycle.beforeStep(), /order/);
      assert.throws(() => cycle.afterStep(), /not prepared/);
      if (name === 'normal' && cloneActor.roll?.timedOut === false) assert.equal(mode, 'authored');
      if (name === 'timeout' && cloneActor.roll?.timedOut) assert.equal(mode, 'rescue');
      assert.ok(cloneActor.kinematic, `${name}: recovery actor kinematic`);
      const age = mode === 'authored' ? 4.05 : 1.9;
      const continuity = checkContinuity({
        options: {...opts, actor: {pose: entry}},
        frame,
        pose: Float32Array.from(cloneActor.pose),
        root: cycle.root,
        mode,
        age,
      });
      assert.equal(copy.actors.get(id), cloneActor, `${name}: cycle must not remove actor`);
      const exit = checkExit({
        asset: options.prepared.asset,
        base: options.base,
        ref,
        species: options.prepared.species,
        finalFrame: frame,
        initialRoot: cycle.root,
        mode,
      });
      copy.remove(id);
      assert.throws(() => cycle.status(), /actor changed/);
      stats.runs.push({name, mode, steps, seconds: steps * copy.stepSize, recoveryFrames, continuity, exit});
    } finally {
      copy.dispose();
    }
  }
  assert.equal(solver.actors.get(id), actor, 'original actor changed');
  assert.equal(solver.actors.size, originalCount, 'original actor count changed');
  assert.equal(solver.stats.steps, originalSteps, 'original solver stepped');
  assert.deepEqual(Float32Array.from(actor.pose), originalPose, 'original pose changed');
  assert.deepEqual(modelRoot, originalRoot, 'original root changed');
  return stats;
}
