import assert from 'node:assert/strict';
import {createCycleWorld, createSolidEnvelope} from './index.mjs';
import {createPairFixture} from './physics-pair-fixture.mjs';
import {createRecoveryObstacle} from './physics-recovery-obstacle.mjs';
import {checkCycleExit} from './physics-cycle-exit-check.mjs';

export function checkCycleObstacle({prepared, clip, ref}) {
  const fixture = createPairFixture({prepared, clip, ref});
  try {
    const {solver, options} = fixture;
    assert.equal(options.length, 2);
    assert.ok(options[0].clip && !options[1].clip, 'authored and rescue actors required');
    const contacts = createRecoveryObstacle({...options[0], asset: prepared.asset});
    assert.ok(contacts.solids.length === 1 && contacts.reference);
    const world = createCycleWorld(solver),
      ids = options.map((o) => o.id),
      done = new Map();
    options[0].contacts = contacts;
    const firstCycle = world.add(options[0]);
    world.add(options[1]);
    // The roll selects the standing heading at admission. Place the wall once,
    // before stepping, using that heading and the original side of the hip.
    const {
      solids: [solid],
    } = createRecoveryObstacle({
      ...options[0],
      asset: prepared.asset,
      modelRoot: firstCycle.root,
      entryHip: contacts.reference,
    });
    contacts.solids[0] = solid;
    solid.min.z -= 100;
    solid.max.z += 100;
    solid.min.y -= 100;
    solid.max.y += 100;
    const left = contacts.reference.x < (solid.min.x + solid.max.x) / 2;
    assert.ok(
      left ? contacts.reference.x < solid.min.x : contacts.reference.x > solid.max.x,
      'initial hip must lie outside obstacle on the selected side',
    );
    const initialSteps = solver.stats.steps;
    let steps = 0;
    for (let i = 0; i < 600; i++) {
      const output = world.advance(1 / 60);
      steps += output.steps;
      for (const entry of output.completed) {
        assert.ok(ids.includes(entry.id) && !done.has(entry.id), 'completion exactly once');
        assert.ok(entry.frame && entry.root, 'complete frame required');
        done.set(entry.id, entry);
      }
    }
    assert.equal(steps, 600);
    assert.equal(solver.stats.steps - initialSteps, 600);
    assert.equal(done.size, 2, 'both actors complete');
    const first = done.get(ids[0]),
      second = done.get(ids[1]);
    assert.ok(first && second);
    const correction = first.frame.horizontalCorrection;
    assert.ok(
      correction && Number.isFinite(correction.x) && Number.isFinite(correction.z),
      'correction required',
    );
    assert.ok(Math.hypot(correction.x, correction.z) > 1e-5, 'obstacle must cause real shift');
    assert.equal(first.frame.unresolved, 0);
    const box = createSolidEnvelope(prepared).sample(first.frame, true);
    // Precondition: before the reported correction, the envelope intersected
    // the obstacle; otherwise this fixture does not exercise separation.
    const preMin = box.min.x - correction.x,
      preMax = box.max.x - correction.x;
    assert.ok(preMin <= solid.max.x && preMax >= solid.min.x, 'unshifted envelope must intersect obstacle');
    assert.ok(
      left ? box.max.x + 0.015 <= solid.min.x + 1e-5 : box.min.x - 0.015 >= solid.max.x - 1e-5,
      'corrected envelope retains 15 mm clearance on original side',
    );
    const other = second.frame.horizontalCorrection;
    assert.ok(!other || Math.hypot(other.x, other.y, other.z) <= 1e-5, 'rescue has no obstacle correction');
    const exitFirst = checkCycleExit({prepared, completion: first});
    const exitSecond = checkCycleExit({prepared, completion: second});
    for (const id of ids) assert.ok(solver.actors.has(id), 'cycle must not retire actor');
    return {steps, completed: done.size, shift: {...correction}, exitFirst, exitSecond};
  } finally {
    fixture.close();
  }
}
