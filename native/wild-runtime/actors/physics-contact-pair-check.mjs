import assert from 'node:assert/strict';
import {createPairFixture} from './physics-pair-fixture.mjs';
import {
  clearContactOffset,
  createContactResolver,
  createPeerBounds,
  priorityPeers,
  createContactEnvelope,
  createPhysicsPlayer,
  createPhysicsPalette,
} from './index.mjs';

export function checkContacts({prepared, clip, ref}) {
  assert.ok(
    prepared?.asset && typeof ref?.clearBoxOffset === 'function' && typeof ref?.Vector3 === 'function',
  );
  const box = (x0, y0, z0, x1, y1, z1) => ({min: {x: x0, y: y0, z: z0}, max: {x: x1, y: y1, z: z1}});
  const bounds = box(-0.5, 0, -0.5, 0.5, 1, 0.5);
  const solid = box(0.2, -1, -1, 1, 2, 1),
    inactive = {...box(-10, -2, -10, 10, 3, 10), active: () => false};
  const solids = [solid, inactive],
    before = JSON.stringify([bounds, solids]);
  const out = {x: 0, y: 0, z: 0},
    expected = new ref.Vector3();
  const a = clearContactOffset(bounds, solids, out, 0.015, []);
  const b = ref.clearBoxOffset(bounds, solids, expected, 0.015, []);
  assert.equal(!!a, !!b, 'clearing existence');
  let maxOffset = 0;
  if (b)
    for (const axis of ['x', 'y', 'z']) {
      const d = Math.abs(out[axis] - expected[axis]);
      maxOffset = Math.max(maxOffset, d);
      assert.ok(d <= 1e-5, `clear ${axis}: ${d}`);
    }
  assert.equal(JSON.stringify([bounds, solids]), before, 'clear mutated inputs');
  const resolve = createContactResolver({x: -2, y: 0, z: 0});
  const result = resolve.resolve(bounds, solids, null);
  assert.ok(result && result.shift && Number.isInteger(result.unresolved));
  assert.ok(Math.abs(result.shift.x + 0.31501) < 1e-10 && result.shift.z === 0);
  assert.equal(result.unresolved, 0, 'single obstacle can be cleared');
  assert.ok(Number.isFinite(result.shift.x) && Number.isFinite(result.shift.z));
  assert.equal(JSON.stringify([bounds, solids]), before, 'resolver mutated inputs');
  const fixture = createPairFixture({prepared, clip, ref});
  try {
    const {solver, options} = fixture;
    assert.equal(options.length, 2);
    const peer = createPeerBounds(),
      peerBox = box(0, 0, 0, 0, 0, 0);
    peer(solver, options[0].actor, peerBox);
    for (const axis of ['x', 'y', 'z'])
      assert.ok(
        Number.isFinite(peerBox.min[axis]) &&
          Number.isFinite(peerBox.max[axis]) &&
          peerBox.min[axis] <= peerBox.max[axis],
      );
    // Use the original collider path and cache only the unused skin samples.
    const sources = options.map(({actor}) => ({actor, solver, data: {model: new ref.Group()}}));
    const controls = {
      peerBoxes: [],
      peers: () => sources,
      peerCache: new Map(sources.map((e) => [e.data.model, {box: new ref.Box3(), samples: []}])),
      partBox: new ref.Box3(),
      point: new ref.Vector3(),
    };
    let maxPeer = 0;
    for (let i = 0; i < 2; i++) {
      ref.BakedSolidContacts.prototype.refreshPeers.call(controls);
      for (const [j, source] of sources.entries()) {
        peer(solver, source.actor, peerBox);
        for (const side of ['min', 'max'])
          for (const axis of ['x', 'y', 'z']) {
            const delta = Math.abs(peerBox[side][axis] - controls.peerBoxes[j][side][axis]);
            assert.ok(delta <= 1e-5, 'physical peer envelope');
            maxPeer = Math.max(maxPeer, delta);
          }
      }
      if (!i) solver.step();
    }
    const entries = new Map(options.map((o) => [o.id, {animal: {id: o.id}, actor: o.actor, solver}]));
    const peers = priorityPeers(entries, new Map(), options[1].id);
    assert.equal(peers.length, 1, 'only earlier physical actor takes priority');
    assert.equal(peers[0].animal.id, options[0].id);
    assert.equal(priorityPeers(entries, new Map(), 'missing').length, 0, 'absent actor has no priority');
    const asset = prepared.asset,
      running = asset.clips.find((c) => c.name === 'Running');
    assert.ok(running);
    const player = createPhysicsPlayer(asset),
      world = player.sample(running, running.duration * 0.43, options[0].modelRoot);
    const frame = {local: player.local, world, palettes: createPhysicsPalette(asset).update(world)};
    const locals = frame.local.map((m) => m.slice()),
      worldBefore = frame.world.map((m) => m.slice());
    const envelope = createContactEnvelope(prepared).sample(frame);
    assert.ok(envelope && envelope.min && envelope.max, 'contact envelope');
    for (const axis of ['x', 'y', 'z'])
      assert.ok(
        Number.isFinite(envelope.min[axis]) &&
          Number.isFinite(envelope.max[axis]) &&
          envelope.min[axis] <= envelope.max[axis],
      );
    assert.deepEqual(frame.local, locals);
    assert.deepEqual(frame.world, worldBefore);
    return {maxOffset, maxPeer, peers: peers.length, actors: options.length, envelope: true};
  } finally {
    fixture.close();
  }
}
