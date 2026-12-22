import assert from 'node:assert/strict';
import {createGroundedRecovery} from './index.mjs';
import {createRecoveryOracle} from './physics-recovery-oracle.mjs';

// Each recovery owns a fixed surface and model root; ages are absolute.
export function checkGroundedRecovery({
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
}) {
  assert.ok(asset?.skeleton?.order && base && !base.parent && prepared && clip);
  assert.ok(modelRoot instanceof Float64Array && modelRoot.length === 16 && modelRoot.every(Number.isFinite));
  assert.ok(Array.isArray(standing) && Array.isArray(fallen));
  const savedStanding = standing.map((m) => m.slice()),
    savedFallen = fallen.map((m) => m.slice()),
    savedRoot = modelRoot.slice(),
    savedSnapshot = snapshot.slice();
  const surfaces = [
    ['flat', () => 0],
    ['slope', (x, z) => 1.4 + 0.025 * x - 0.035 * z],
  ];
  const stats = {
    species,
    surfaces: 0,
    samples: 0,
    nodeValues: 0,
    paletteValues: 0,
    maxWorld: 0,
    maxPalette: 0,
    maxLift: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const diff = Math.abs(a - b);
    stats[key] = Math.max(stats[key], diff);
    assert.ok(diff <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${diff}`);
  };
  for (const [name, surface] of surfaces) {
    const actual = createGroundedRecovery(prepared, clip, standing, fallen, surface);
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
    assert.equal(typeof actual?.sample, 'function');
    assert.equal(typeof oracle?.sample, 'function');
    assert.equal(typeof oracle?.close, 'function');
    try {
      assert.ok(Number.isFinite(actual.duration) && actual.duration > 0);
      near(actual.duration, oracle.duration, 'maxWorld', `${name}: duration`);
      for (const age of [0, 0.08, 0.15, 0.65, 1.3, 3.75, actual.duration, 2, 0]) {
        const expected = oracle.sample(age),
          result = actual.sample(age, modelRoot);
        assert.ok(
          result?.world && result?.palettes && expected?.world && expected?.palettes,
          `${name} ${age}: missing output`,
        );
        near(result.lift, expected.lift, 'maxLift', `${name} ${age}: lift`);
        for (const id of asset.skeleton.order) {
          assert.ok(
            result.world[id]?.length === 16 && expected.world[id]?.length === 16,
            `${name} ${age}: node ${id}`,
          );
          for (let k = 0; k < 16; k++)
            near(result.world[id][k], expected.world[id][k], 'maxWorld', `${name} ${age}: node ${id}/${k}`);
          stats.nodeValues += 16;
        }
        assert.equal(result.palettes.length, expected.palettes.length, `${name} ${age}: skin count`);
        for (let i = 0; i < result.palettes.length; i++) {
          const a = result.palettes[i],
            b = expected.palettes[i];
          assert.equal(a.length, b.length, `${name} ${age}: palette ${i}`);
          for (let k = 0; k < a.length; k++)
            near(a[k], b[k], 'maxPalette', `${name} ${age}: palette ${i}/${k}`);
          stats.paletteValues += a.length;
        }
        assert.deepEqual(standing, savedStanding, 'standing changed');
        assert.deepEqual(fallen, savedFallen, 'fallen changed');
        assert.deepEqual(modelRoot, savedRoot, 'modelRoot changed');
        assert.deepEqual(snapshot, savedSnapshot, 'snapshot changed');
        stats.samples++;
      }
      stats.surfaces++;
    } finally {
      oracle.close();
    }
  }
  assert.equal(stats.surfaces, 2);
  assert.ok(stats.nodeValues && stats.paletteValues);
  return stats;
}
