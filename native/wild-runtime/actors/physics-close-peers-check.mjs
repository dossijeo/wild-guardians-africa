import assert from 'node:assert/strict';
import {createNeighborFixture} from './physics-neighbor-fixture.mjs';
import {observeCycleSteps} from './physics-cycle-observer.mjs';
import {createPeerClearance} from './physics-peer-clearance.mjs';
import {createLivePeers, createCycleWorld} from './index.mjs';

export function checkClosePeers({prepared, clip, ref}) {
  const attempts = [];
  for (const separation of [2.5, 1.5, 0.9, 0.55]) {
    const fixture = createNeighborFixture({prepared, clip, ref, separation});
    let restore = null;
    try {
      const {solver, options} = fixture;
      assert.equal(options.length, 2);
      const [first, second] = options;
      assert.ok(
        first.clip &&
          second.clip &&
          Array.isArray(first.contacts?.peers) &&
          Array.isArray(second.contacts?.peers) &&
          first.contacts.peers !== second.contacts.peers,
      );
      const peers = createLivePeers(solver);
      peers.bind(first.id, first.contacts);
      peers.bind(second.id, second.contacts);
      const world = createCycleWorld(solver, peers),
        clearance = createPeerClearance(prepared);
      let authored = 0,
        frames = 0,
        resolved = 0,
        maxShift = 0,
        minGap = Infinity;
      restore = observeCycleSteps(options, world, ({id, frame, step, option}) => {
        assert.ok(frame && option && Number.isSafeInteger(step));
        frames++;
        if (frame.horizontalCorrection) {
          authored++;
          assert.equal(frame.unresolved, 0);
        }
        if (id === first.id) {
          assert.equal(option.contacts.peers.length, 0, 'first cannot yield to second');
          const shift = frame.horizontalCorrection;
          assert.ok(!shift || Math.hypot(shift.x, shift.y, shift.z) <= 1e-5, 'first has no peer correction');
        } else {
          assert.equal(id, second.id, 'unexpected actor');
          assert.equal(option.contacts.peers.length, 1, 'second sees first');
          const report = clearance(frame, option.contacts.peers[0]);
          assert.ok(Number.isFinite(report.gap) && Number.isFinite(report.shift), 'clearance metrics');
          assert.equal(
            report.overlapAfter,
            false,
            `overlap at ${separation} m after step ${step}, gap ${report.gap}`,
          );
          minGap = Math.min(minGap, report.gap);
          maxShift = Math.max(maxShift, report.shift);
          if (report.overlapBefore && report.shift > 1e-5) resolved++;
        }
      });
      const completed = new Set();
      let steps = 0;
      for (let i = 0; i < 600; i++) {
        const result = world.advance(1 / 60);
        steps += result.steps;
        for (const entry of result.completed) {
          assert.ok(!completed.has(entry.id), 'completion exactly once');
          completed.add(entry.id);
        }
      }
      assert.equal(steps, 600);
      assert.ok(frames > 0, 'recovery frames required');
      const both = completed.has(first.id) && completed.has(second.id) && completed.size === 2;
      attempts.push({separation, steps, frames, resolved, maxShift, minGap, authored, both});
      if (both && authored === 2 * 243 && resolved > 0)
        return {separation, steps, frames, resolved, maxShift, minGap, attempts};
    } finally {
      if (restore) restore();
      fixture.close();
    }
  }
  assert.fail(
    'No real close-neighbor case completed both cycles and resolved a previous overlap: ' +
      JSON.stringify(attempts),
  );
}
