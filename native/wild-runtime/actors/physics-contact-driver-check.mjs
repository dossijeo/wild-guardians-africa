import assert from 'node:assert/strict';
import {
  createSolidEnvelope,
  createSolidRecovery,
  createPhysicsPlayer,
  createPhysicsPalette,
} from './index.mjs';

export function checkSolidRecovery({prepared, ref}) {
  const asset = prepared?.asset;
  assert.ok(asset?.skeleton?.order && asset?.clips?.length);
  const clip = asset.clips.find((c) => c.name === 'Running');
  assert.ok(clip && clip.duration > 0);
  const yaw = 0.73,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const root = Float64Array.of(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 3.25, 1.4, -2.75, 1);
  const player = createPhysicsPlayer(asset),
    world = player.sample(clip, clip.duration * 0.43, root);
  const palette = createPhysicsPalette(asset),
    frame = {local: player.local, world, palettes: palette.update(world)};
  const frozen = {
    local: frame.local.map((x) => x.slice()),
    world: frame.world.map((x) => x.slice()),
    palettes: frame.palettes.map((x) => x.slice()),
    root: root.slice(),
  };
  const hip = asset.skeleton.order.find((i) => /^(mixamorig[:_]?)?Hips$/.test(asset.skeleton.nodes[i].name));
  assert.notEqual(hip, undefined, 'hip required');
  const hm = frame.world[hip],
    reference = {x: hm[12], y: hm[13], z: hm[14]};
  const envelope = createSolidEnvelope(prepared),
    bounds = envelope.sample(frame, true);
  const width = bounds.max.x - bounds.min.x;
  assert.ok(width > 0.01, 'nonempty envelope');
  const left = reference.x <= (bounds.min.x + bounds.max.x) / 2;
  const solid = left
    ? {
        min: {
          x: Math.max(bounds.min.x + width * 0.2, reference.x + 0.001),
          y: bounds.min.y - 1,
          z: bounds.min.z - 10,
        },
        max: {x: bounds.max.x + 2, y: bounds.max.y + 1, z: bounds.max.z + 10},
      }
    : {
        min: {x: bounds.min.x - 2, y: bounds.min.y - 1, z: bounds.min.z - 10},
        max: {
          x: Math.min(bounds.max.x - width * 0.2, reference.x - 0.001),
          y: bounds.max.y + 1,
          z: bounds.max.z + 10,
        },
      };
  assert.ok(solid.min.x < bounds.max.x && solid.max.x > bounds.min.x, 'solid overlaps envelope');
  const before = JSON.stringify(solid),
    eps = 1e-5;
  function unchanged() {
    assert.deepEqual(frame.local, frozen.local);
    assert.deepEqual(frame.world, frozen.world);
    assert.deepEqual(frame.palettes, frozen.palettes);
    assert.deepEqual(root, frozen.root);
    assert.equal(JSON.stringify(solid), before);
  }
  function apply(solids, peers = null) {
    const resolver = createSolidRecovery(prepared, reference),
      result = resolver.apply(frame, root, solids, peers);
    assert.ok(
      result?.frame?.world && result.frame.palettes && result.shift && Number.isInteger(result.unresolved),
    );
    unchanged();
    return result;
  }
  const zero = apply([]),
    inactive = apply([{...solid, active: () => false}]);
  for (const item of [zero, inactive]) {
    assert.ok(Math.abs(item.shift.x) < eps && Math.abs(item.shift.y) < eps && Math.abs(item.shift.z) < eps);
    assert.equal(item.unresolved, 0);
  }
  const moved = apply([solid]);
  assert.equal(moved.unresolved, 0);
  assert.ok(left ? moved.shift.x < 0 : moved.shift.x > 0, 'must exit on initial side');
  const shifted = createSolidEnvelope(prepared).sample(moved.frame, true);
  assert.ok(
    left ? shifted.max.x + 0.015 < solid.min.x + eps : shifted.min.x - 0.015 > solid.max.x - eps,
    '15 mm clearance',
  );
  const rebuilt = createPhysicsPalette(asset).update(moved.frame.world);
  assert.equal(rebuilt.length, moved.frame.palettes.length);
  let maxPalette = 0;
  for (let i = 0; i < rebuilt.length; i++)
    for (let j = 0; j < rebuilt[i].length; j++) {
      const d = Math.abs(rebuilt[i][j] - moved.frame.palettes[i][j]);
      maxPalette = Math.max(maxPalette, d);
      assert.ok(d <= eps, `palette ${i}/${j} differs ${d}`);
    }
  const withPeer = apply([], [solid]);
  assert.equal(withPeer.unresolved, 0);
  assert.ok(Math.hypot(withPeer.shift.x, withPeer.shift.z) > eps, 'separate peer causes separation');
  unchanged();
  return {shift: {...moved.shift}, peerShift: {...withPeer.shift}, maxPalette};
}
