import assert from 'node:assert/strict';
import {createAnimalRescue, createBodyBinding} from './index.mjs';
import {createRecoveryOracle} from './physics-recovery-oracle.mjs';

// Procedural timeout recovery only. The caller retains the timed-out solver actor.
export function checkRescue({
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
  capturedRoot,
  standing,
  prepared,
  restWorld,
  captured,
}) {
  assert.ok(asset?.skeleton?.order && base && !base.parent && prepared);
  assert.ok(Array.isArray(ref?.RAGDOLL_LINKS) && ref.RAGDOLL_LINKS.length === 14);
  assert.ok(snapshot instanceof Float32Array && snapshot.length === 98 && snapshot.every(Number.isFinite));
  for (const [name, matrix] of [
    ['modelRoot', modelRoot],
    ['capturedRoot', capturedRoot],
  ])
    assert.ok(matrix instanceof Float64Array && matrix.length === 16 && matrix.every(Number.isFinite), name);
  assert.ok(Array.isArray(standing) && Array.isArray(restWorld));
  const snapBefore = snapshot.slice(),
    rootBefore = modelRoot.slice(),
    oldRootBefore = capturedRoot.slice(),
    standingBefore = standing.map((m) => m.slice()),
    restBefore = restWorld.map((m) => m.slice()),
    lengthsBefore = captured.lengths.slice(),
    offsetsBefore = captured.offsets.slice();
  const binding = createBodyBinding(asset, ref.RAGDOLL_LINKS, restWorld);
  binding.bind(standing, captured);
  const fallen = binding.apply(standing, modelRoot, snapshot, 1).local.map((m) => m.slice());
  const fallenBefore = fallen.map((m) => m.slice());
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
    const rescue = createAnimalRescue({
      prepared,
      links: ref.RAGDOLL_LINKS,
      restWorld,
      standing,
      fallen,
      modelRoot,
      surface,
    });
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
      capturedRoot,
      surface,
      rescue: true,
    });
    assert.equal(typeof rescue?.sample, 'function');
    assert.equal(typeof oracle?.sample, 'function');
    assert.equal(typeof oracle?.close, 'function');
    try {
      near(rescue.duration, 1.9, 'maxWorld', `${name}: duration`);
      near(rescue.duration, oracle.duration, 'maxWorld', `${name}: oracle duration`);
      for (const age of [0, 0.15, 0.65, 0.798, 0.9, 1.4, 1.9, 0.45, 0]) {
        const expected = oracle.sample(age),
          actual = rescue.sample(age, modelRoot);
        assert.ok(
          actual?.world && actual?.palettes && expected?.world && expected?.palettes,
          `${name} ${age}: missing output`,
        );
        near(actual.lift, expected.lift, 'maxLift', `${name} ${age}: lift`);
        for (const id of asset.skeleton.order) {
          assert.ok(
            actual.world[id]?.length === 16 && expected.world[id]?.length === 16,
            `${name} ${age}: node ${id}`,
          );
          for (let k = 0; k < 16; k++)
            near(actual.world[id][k], expected.world[id][k], 'maxWorld', `${name} ${age}: node ${id}/${k}`);
          stats.nodeValues += 16;
        }
        assert.equal(actual.palettes.length, expected.palettes.length, `${name} ${age}: skin count`);
        for (let i = 0; i < actual.palettes.length; i++) {
          const a = actual.palettes[i],
            b = expected.palettes[i];
          assert.equal(a.length, b.length, `${name} ${age}: palette ${i}`);
          for (let k = 0; k < a.length; k++)
            near(a[k], b[k], 'maxPalette', `${name} ${age}: palette ${i}/${k}`);
          stats.paletteValues += a.length;
        }
        assert.deepEqual(standing, standingBefore, 'standing changed');
        assert.deepEqual(fallen, fallenBefore, 'fallen changed');
        assert.deepEqual(restWorld, restBefore, 'rest world changed');
        assert.deepEqual(snapshot, snapBefore, 'snapshot changed');
        assert.deepEqual(modelRoot, rootBefore, 'root changed');
        assert.deepEqual(capturedRoot, oldRootBefore, 'capture root changed');
        assert.deepEqual(captured.lengths, lengthsBefore, 'captured lengths changed');
        assert.deepEqual(captured.offsets, offsetsBefore, 'captured offsets changed');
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
