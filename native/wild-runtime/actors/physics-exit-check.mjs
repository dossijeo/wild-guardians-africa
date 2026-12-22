import assert from 'node:assert/strict';
import {createRecoveryExit, createPhysicsPlayer, createPhysicsPalette, yawRecoveryRoot} from './index.mjs';
import {createExitOracle} from './physics-exit-oracle.mjs';

// Comparison of the final recovery pose with a changing native Running pose.
export function checkExit({asset, base, ref, species, finalFrame, initialRoot, mode}) {
  assert.ok(
    asset?.skeleton?.order &&
      base &&
      !base.parent &&
      finalFrame?.local &&
      finalFrame?.world &&
      finalFrame?.palettes,
  );
  assert.ok(
    initialRoot instanceof Float64Array && initialRoot.length === 16 && initialRoot.every(Number.isFinite),
  );
  const clip = asset.clips.find((c) => c.name === 'Running');
  assert.ok(clip && clip.duration > 0, 'Running clip required');
  const initialBefore = initialRoot.slice(),
    finalBefore = {
      local: finalFrame.local.map((m) => m.slice()),
      world: finalFrame.world.map((m) => m.slice()),
      palettes: finalFrame.palettes.map((m) => m.slice()),
    };
  const at = 20,
    duration = 0.3,
    player = createPhysicsPlayer(asset),
    palette = createPhysicsPalette(asset);
  const scratch = {
    local: finalFrame.local.map((m) => m.slice()),
    world: finalFrame.world.map((m) => m.slice()),
  };
  const actual = createRecoveryExit(asset, scratch, at, duration);
  for (const m of [...scratch.local, ...scratch.world]) m.fill(NaN);
  const oracle = createExitOracle({asset, base, ref, finalFrame, initialRoot, at, duration});
  assert.equal(typeof actual?.sample, 'function');
  assert.equal(typeof oracle?.sample, 'function');
  assert.equal(typeof oracle?.close, 'function');
  const stats = {
    species,
    mode,
    samples: 0,
    nodeValues: 0,
    paletteValues: 0,
    maxWorld: 0,
    maxPalette: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const diff = Math.abs(a - b);
    stats[key] = Math.max(stats[key], diff);
    assert.ok(diff <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${diff}`);
  };
  try {
    const ages = [-0.01, 0, 0.15, 0.2999, 0.3001, 0.15, 0, 0.08, 0.23];
    for (let i = 0; i < ages.length; i++) {
      const age = ages[i],
        now = at + age,
        root = yawRecoveryRoot(initialRoot, i < 7 ? 0.35 + i * 0.09 : i === 7 ? -2.8 : 3.05);
      root[12] += 1.7 + i * 0.15;
      root[13] += 0.12;
      root[14] -= 0.8 + i * 0.05;
      const rootBefore = root.slice();
      const nativeWorld = player.sample(clip, clip.duration * (0.2 + i * 0.05), root);
      const nativeFrame = {local: player.local, world: nativeWorld, palettes: palette.update(nativeWorld)};
      const inputBefore = {
        local: nativeFrame.local.map((m) => m.slice()),
        world: nativeFrame.world.map((m) => m.slice()),
        palettes: nativeFrame.palettes.map((m) => m.slice()),
      };
      const expected = oracle.sample(now, nativeFrame, root),
        result = actual.sample(now, nativeFrame, root);
      assert.equal(result.done, age >= duration, `age ${age}: done`);
      assert.equal(result.done, expected.done, `age ${age}: oracle done`);
      assert.ok(result.local && result.world && result.palettes && expected.world && expected.palettes);
      for (const id of asset.skeleton.order) {
        assert.ok(
          result.world[id]?.length === 16 && expected.world[id]?.length === 16,
          `age ${age}: node ${id}`,
        );
        for (let k = 0; k < 16; k++)
          near(result.world[id][k], expected.world[id][k], 'maxWorld', `age ${age}: node ${id}/${k}`);
        stats.nodeValues += 16;
      }
      assert.equal(result.palettes.length, expected.palettes.length, `age ${age}: skin count`);
      for (let j = 0; j < result.palettes.length; j++) {
        const a = result.palettes[j],
          b = expected.palettes[j];
        assert.equal(a.length, b.length);
        for (let k = 0; k < a.length; k++) near(a[k], b[k], 'maxPalette', `age ${age}: palette ${j}/${k}`);
        stats.paletteValues += a.length;
      }
      if (result.done)
        for (const id of asset.skeleton.order)
          for (let k = 0; k < 16; k++)
            near(
              result.world[id][k],
              nativeFrame.world[id][k],
              'maxWorld',
              `age ${age}: native pose ${id}/${k}`,
            );
      assert.deepEqual(nativeFrame.local, inputBefore.local, 'native locals changed');
      assert.deepEqual(nativeFrame.world, inputBefore.world, 'native world changed');
      assert.deepEqual(nativeFrame.palettes, inputBefore.palettes, 'native palettes changed');
      assert.deepEqual(root, rootBefore, 'root changed');
      stats.samples++;
    }
  } finally {
    oracle.close();
  }
  assert.deepEqual(initialRoot, initialBefore, 'initial root changed');
  assert.deepEqual(finalFrame.local, finalBefore.local, 'final locals changed');
  assert.deepEqual(finalFrame.world, finalBefore.world, 'final world changed');
  assert.deepEqual(finalFrame.palettes, finalBefore.palettes, 'final palettes changed');
  assert.ok(stats.nodeValues && stats.paletteValues);
  return stats;
}
