import assert from 'node:assert/strict';
import {createNeighborFixture} from './physics-neighbor-fixture.mjs';
import {createLivePeers, createCycleWorld, createPeerBounds} from './index.mjs';

export function checkLivePeers({prepared, clip, ref}) {
  const fixture = createNeighborFixture({prepared, clip, ref});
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
    const firstArray = first.contacts.peers,
      secondArray = second.contacts.peers;
    const peers = createLivePeers(solver);
    peers.bind(first.id, first.contacts);
    peers.bind(second.id, second.contacts);
    let calls = 0,
      maxBound = 0,
      firstBox = null;
    const start = solver.stats.steps;
    const world = createCycleWorld(solver, {
      refresh() {
        assert.equal(solver.stats.steps, start + calls, 'refresh occurs before each solver step');
        calls++;
        peers.refresh();
        // Compare at the exact pre-step instant. A solver step can move the colliders.
        if (calls <= 3) {
          firstBox ??= secondArray[0];
          assert.equal(secondArray[0], firstBox);
          const expected = {min: {x: 0, y: 0, z: 0}, max: {x: 0, y: 0, z: 0}};
          createPeerBounds()(solver, first.actor, expected);

          for (const side of ['min', 'max'])
            for (const axis of ['x', 'y', 'z']) {
              const a = secondArray[0][side][axis],
                b = expected[side][axis],
                d = Math.abs(a - b);
              assert.ok(Number.isFinite(a) && Number.isFinite(b) && d <= 1e-5, `peer ${side}.${axis}: ${d}`);
              maxBound = Math.max(maxBound, d);
            }
        }
      },
    });
    world.add(first);
    world.add(second);
    const zero = world.advance(0);
    assert.equal(zero.steps, 0);
    assert.equal(calls, 0, 'no refresh without tick');
    const burst = world.advance(3 / 60);
    assert.equal(burst.steps, 3);
    assert.equal(calls, 3);
    assert.equal(first.contacts.peers, firstArray);
    assert.equal(second.contacts.peers, secondArray);
    assert.equal(firstArray.length, 0, 'first actor never yields to second');
    assert.equal(secondArray.length, 1, 'second actor sees first');
    const bodies = solver.world.bodies.len(),
      actor = solver.actors.get(first.id);
    peers.remove(first.id);
    peers.refresh();
    assert.equal(second.contacts.peers, secondArray, 'peer array remains stable');
    assert.equal(secondArray.length, 0, 'removed actor not retained as ghost');
    assert.equal(solver.actors.get(first.id), actor, 'removal does not remove actor');
    assert.equal(solver.world.bodies.len(), bodies, 'removal does not remove bodies');

    let completed = new Set(burst.completed.map((x) => x.id));
    for (let i = 3; i < 600; i++) {
      const result = world.advance(1 / 60);
      for (const entry of result.completed) {
        assert.ok(!completed.has(entry.id), 'completion once');
        completed.add(entry.id);
      }
    }
    assert.equal(completed.size, 2, 'both cycles complete');
    assert.equal(calls, 600, 'one automatic refresh per tick');
    peers.clear();
    assert.equal(solver.world.bodies.len(), bodies, 'clear preserves bodies');
    return {ticks: calls, completed: completed.size, maxBound};
  } finally {
    fixture.close();
  }
}
