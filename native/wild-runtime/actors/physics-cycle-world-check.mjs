import assert from 'node:assert/strict';
import {createCycleWorld, createFixedStep} from './index.mjs';
import {createPairFixture} from './physics-pair-fixture.mjs';

export function checkCycleWorld({prepared, clip, ref}) {
  const clock = createFixedStep(1 / 60, 8);
  let ticks = 0;
  assert.equal(
    clock.advance(0.5, () => ticks++),
    8,
    'clock caps work per call',
  );
  assert.ok(clock.pending > 0, 'unprocessed time remains pending');
  while (clock.pending >= 1 / 60 - 1e-10) {
    const before = ticks,
      n = clock.advance(0, () => ticks++);
    assert.equal(ticks - before, n);
    if (!n) break;
  }
  assert.equal(ticks, 30, 'drain preserves elapsed time');
  assert.ok(clock.pending < 1 / 60);
  for (const dt of [-1, NaN, Infinity]) assert.throws(() => clock.advance(dt, () => {}));
  assert.throws(() => createFixedStep(0));
  function run(schedule) {
    const fixture = createPairFixture({prepared, clip, ref});
    try {
      const {solver, options} = fixture;
      assert.equal(options.length, 2, 'two real actors required');
      assert.ok(options[0].clip && !options[1].clip, 'authored and rescue');
      const world = createCycleWorld(solver),
        ids = options.map((o) => o.id),
        done = new Map();
      assert.notEqual(ids[0], ids[1]);
      for (const option of options) world.add(option);
      assert.throws(() => world.add(options[0]), undefined, 'duplicate cycle rejected');
      const startSteps = solver.stats.steps,
        startBodies = solver.world.bodies.len();
      let reportedSteps = 0,
        last;
      for (const dt of schedule) {
        last = world.advance(dt);
        reportedSteps += last.steps;
        assert.ok(last.steps >= 0 && last.steps <= 8 && Number.isFinite(last.pending) && last.pending >= 0);
        assert.ok(Array.isArray(last.completed));
        for (const entry of last.completed) {
          assert.ok(ids.includes(entry.id) && !done.has(entry.id), 'completion exactly once');
          assert.ok(
            entry.frame?.local && entry.frame?.world && entry.frame?.palettes && entry.root?.length === 16,
          );
          done.set(entry.id, entry);
        }
      }
      assert.equal(reportedSteps, solver.stats.steps - startSteps, 'step count');
      assert.equal(reportedSteps, 600, 'ten seconds at 60 Hz');
      assert.equal(done.size, 2, 'both recoveries complete');
      assert.equal(last.active, 0, 'cycles retired');
      for (const id of ids) assert.ok(solver.actors.has(id), 'completed actor remains owned by solver');
      assert.equal(solver.world.bodies.len(), startBodies, 'completion preserves bodies');
      return {
        poses: ids.map((id) => Float32Array.from(solver.actors.get(id).pose)),
        ids,
        steps: reportedSteps,
        pending: last.pending,
        completed: done.size,
      };
    } finally {
      fixture.close();
    }
  }
  const fixed = run(Array(600).fill(1 / 60));
  // Alternating 1/120 and 1/40 sums to 1/30 per pair, exactly ten seconds.
  const variable = run(Array.from({length: 600}, (_, i) => (i % 2 === 0 ? 1 / 120 : 1 / 40)));
  assert.deepEqual(variable.ids, fixed.ids, 'fixture identity');
  let maxPose = 0;
  for (let i = 0; i < fixed.poses.length; i++) {
    assert.equal(variable.poses[i].length, fixed.poses[i].length);
    for (let k = 0; k < fixed.poses[i].length; k++) {
      const a = fixed.poses[i][k],
        b = variable.poses[i][k];
      assert.ok(Number.isFinite(a) && Number.isFinite(b));
      const d = Math.abs(a - b);
      maxPose = Math.max(maxPose, d);
      assert.ok(d <= 1e-5, `actor ${i} pose ${k}: delta ${d}`);
    }
  }
  return {
    steps: fixed.steps,
    completed: fixed.completed,
    maxPose,
    fixedPending: fixed.pending,
    variablePending: variable.pending,
    clockTicks: ticks,
  };
}
