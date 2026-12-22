import {checkFollow} from './physics-recovery-follow-check.mjs';
import {checkGroundedRecovery} from './physics-recovery-ground-check.mjs';
import assert from 'node:assert/strict';
import {
  decodeAnimalRecoveries,
  createAnimalRecovery,
  createPhysicsPlayer,
  createBodyBinding,
  createRagdollCapture,
} from './index.mjs';
import {createRecoveryOracle} from './physics-recovery-oracle.mjs';

// Called after solver stepping; snapshots and modelRoot belong to the caller.
export function checkRecovery({
  solver,
  actor,
  id,
  prepared,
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
}) {
  assert.ok(asset?.skeleton?.order && base && !base.parent);
  assert.ok(bytes instanceof ArrayBuffer && bytes.byteLength > 0, 'recovery bank bytes');
  assert.ok(snapshot instanceof Float32Array && snapshot.length === 98 && snapshot.every(Number.isFinite));
  assert.ok(modelRoot instanceof Float64Array && modelRoot.length === 16 && modelRoot.every(Number.isFinite));
  assert.ok(Number.isFinite(time) && time >= 0 && Array.isArray(ref?.RAGDOLL_LINKS));
  const manifestBefore = JSON.stringify(manifest),
    bytesBefore = new Uint8Array(bytes).slice(),
    snapshotBefore = snapshot.slice(),
    rootBefore = modelRoot.slice();
  const decoded = decodeAnimalRecoveries(manifest, bytes);
  assert.ok(decoded instanceof Map && decoded.has(species), `${species}: recovery clip`);
  const clip = decoded.get(species),
    reference = ref.decodeRecoveryClips(manifest, bytes).get(species);
  assert.ok(reference && clip.name === reference.name && clip.duration === reference.duration);
  assert.equal(clip.tracks.length, reference.tracks.length);
  for (let i = 0; i < clip.tracks.length; i++) {
    const a = clip.tracks[i],
      b = reference.tracks[i];
    assert.equal(a.times.buffer, bytes);
    assert.equal(a.values.buffer, bytes);
    assert.equal(a.name, b.name, `track ${i} name`);
    assert.deepEqual([...a.times], [...b.times], `track ${i} times`);
    assert.deepEqual([...a.values], [...b.values], `track ${i} values`);
    assert.equal(a.step, false, `track ${i} interpolation`);
  }
  assert.throws(
    () => decodeAnimalRecoveries(manifest, bytes.slice(0, bytes.byteLength - 1)),
    undefined,
    'truncated bank must fail',
  );
  const corrupt = {...manifest, schema: 'not-a-recovery-bank'};
  assert.throws(() => decodeAnimalRecoveries(corrupt, bytes), undefined, 'bad schema must fail');
  const player = createPhysicsPlayer(asset),
    restWorld = player.sample(null, 0).map((m) => m.slice());
  const running = asset.clips.find((c) => c.name === 'Running');
  assert.ok(running, 'Running required');
  const animatedWorld = player.sample(running, time, modelRoot);
  const standing = player.local.map((m) => m.slice()),
    standingBefore = standing.map((m) => m.slice());
  const capture = createRagdollCapture(asset, ref.RAGDOLL_LINKS, restWorld);
  const binding = createBodyBinding(asset, ref.RAGDOLL_LINKS, restWorld);
  const frame = capture.capture(animatedWorld);
  binding.bind(standing, frame);
  const fallen = binding.apply(standing, modelRoot, snapshot, 1).local.map((m) => m.slice());
  const fallenBefore = fallen.map((m) => m.slice());
  const recovery = createAnimalRecovery(asset, clip, standing, fallen);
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
  });
  assert.equal(typeof recovery?.sample, 'function');
  assert.equal(typeof oracle?.sample, 'function');
  assert.equal(typeof oracle?.close, 'function');
  const stats = {
    species,
    samples: 0,
    nodeValues: 0,
    paletteValues: 0,
    maxWorld: 0,
    maxPalette: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats[key] = Math.max(stats[key], d);
    assert.ok(d <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${d}`);
  };
  try {
    assert.ok(Number.isFinite(recovery.duration) && recovery.duration > 0);
    near(recovery.duration, oracle.duration, 'maxWorld', 'duration');
    const duration = recovery.duration;
    // Include entry/play/exit boundaries and regress the absolute age after exit.
    const timeline = Array.from({length: Math.round(duration * 60)}, (_, i) => i / 60);
    for (const age of [...timeline, duration, duration + 1, 2, 0]) {
      const expected = oracle.sample(age),
        actual = recovery.sample(age, modelRoot);
      assert.ok(
        actual?.world && actual?.palettes && expected?.world && expected?.palettes,
        `age ${age}: missing output`,
      );
      for (const id of asset.skeleton.order) {
        assert.ok(
          actual.world[id]?.length === 16 && expected.world[id]?.length === 16,
          `age ${age}: node ${id}`,
        );
        for (let k = 0; k < 16; k++)
          near(actual.world[id][k], expected.world[id][k], 'maxWorld', `age ${age}: node ${id}/${k}`);
        stats.nodeValues += 16;
      }
      assert.equal(actual.palettes.length, expected.palettes.length, `age ${age}: skin count`);
      for (let i = 0; i < actual.palettes.length; i++) {
        const a = actual.palettes[i],
          b = expected.palettes[i];
        assert.equal(a.length, b.length, `age ${age}: palette ${i}`);
        for (let k = 0; k < a.length; k++) near(a[k], b[k], 'maxPalette', `age ${age}: palette ${i}/${k}`);
        stats.paletteValues += a.length;
      }
      assert.deepEqual(standing, standingBefore, 'standing input changed');
      assert.deepEqual(fallen, fallenBefore, 'fallen input changed');
      assert.deepEqual(snapshot, snapshotBefore, 'physics snapshot changed');
      assert.deepEqual(modelRoot, rootBefore, 'root changed');
      stats.samples++;
    }
  } finally {
    oracle.close();
  }
  assert.equal(JSON.stringify(manifest), manifestBefore, 'manifest changed');
  assert.deepEqual(new Uint8Array(bytes), bytesBefore, 'bank bytes changed');
  stats.ground = checkGroundedRecovery({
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
  });
  stats.follow = checkFollow({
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
    restWorld,
    captured: frame,
    solver,
    actor,
    id,
  });
  return stats;
}
