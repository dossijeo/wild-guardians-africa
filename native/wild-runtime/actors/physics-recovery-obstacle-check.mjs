import assert from 'node:assert/strict';
import {createGroundedRecovery} from './index.mjs';
import {createRecoveryObstacle} from './physics-recovery-obstacle.mjs';
import {createRecoveryOracle} from './physics-recovery-oracle.mjs';

export function checkRecoveryObstacle(options) {
  const {asset, base, species, prepared, clip, standing, fallen, modelRoot, snapshot} = options;
  assert.ok(asset?.skeleton?.order && base && !base.parent && prepared && clip);
  const beforeRoot = modelRoot.slice(),
    beforeSnapshot = snapshot.slice(),
    beforeStanding = standing.map((m) => m.slice()),
    beforeFallen = fallen.map((m) => m.slice());
  const stats = {
    species,
    surfaces: 0,
    samples: 0,
    nodeValues: 0,
    paletteValues: 0,
    maxWorld: 0,
    maxPalette: 0,
    maxLift: 0,
    maxShift: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats[key] = Math.max(stats[key], d);
    assert.ok(d <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${d}`);
  };
  for (const [name, surface] of [
    ['flat', () => 0],
    ['slope', (x, z) => 1.4 + 0.025 * x - 0.035 * z],
  ]) {
    const contacts = createRecoveryObstacle(options);
    assert.ok(contacts?.reference && Array.isArray(contacts.solids) && contacts.solids.length);
    const actual = createGroundedRecovery(prepared, clip, standing, fallen, surface, contacts);
    const oracle = createRecoveryOracle({...options, surface, contacts});
    assert.equal(typeof oracle?.close, 'function');
    let finalShift = 0;
    try {
      for (const age of [0, 0.3, 0.65, 2, 3.8, 4.05]) {
        const expected = oracle.sample(age),
          result = actual.sample(age, modelRoot);
        assert.ok(result?.world && result?.palettes && expected?.world && expected?.palettes);
        near(result.lift, expected.lift, 'maxLift', `${name} ${age}: lift`);
        assert.equal(result.unresolved, 0, `${name} ${age}: unresolved`);
        assert.equal(expected.unresolved, 0, `${name} ${age}: oracle unresolved`);
        for (const axis of ['x', 'y', 'z'])
          near(
            result.horizontalCorrection[axis],
            expected.horizontalCorrection[axis],
            'maxShift',
            `${name} ${age}: shift ${axis}`,
          );
        const shift = Math.hypot(result.horizontalCorrection.x, result.horizontalCorrection.z);
        if (age === 0) assert.ok(shift <= 1e-8, `${name}: initial shift`);
        if (age === 4.05) finalShift = shift;
        for (const id of asset.skeleton.order) {
          assert.ok(result.world[id]?.length === 16 && expected.world[id]?.length === 16);
          for (let k = 0; k < 16; k++)
            near(result.world[id][k], expected.world[id][k], 'maxWorld', `${name} ${age}: node ${id}/${k}`);
          stats.nodeValues += 16;
        }
        assert.equal(result.palettes.length, expected.palettes.length);
        for (let i = 0; i < result.palettes.length; i++) {
          const a = result.palettes[i],
            b = expected.palettes[i];
          assert.equal(a.length, b.length);
          for (let k = 0; k < a.length; k++)
            near(a[k], b[k], 'maxPalette', `${name} ${age}: palette ${i}/${k}`);
          stats.paletteValues += a.length;
        }
        assert.deepEqual(modelRoot, beforeRoot);
        assert.deepEqual(snapshot, beforeSnapshot);
        assert.deepEqual(standing, beforeStanding);
        assert.deepEqual(fallen, beforeFallen);
        stats.samples++;
      }
      assert.ok(finalShift > 1e-5, `${name}: expected final obstacle shift`);
      stats.surfaces++;
    } finally {
      oracle.close();
    }
  }
  return stats;
}
