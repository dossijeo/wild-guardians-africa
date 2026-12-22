import assert from 'node:assert/strict';

// Test-only adapter; call checkSupport after reference matrixWorld and palettes
// represent the same pose. The reference model is restored after each surface.
export function prepareSupportCheck({
  asset,
  base,
  ref,
  species,
  contacts,
  mapping,
  buildSupportSamples,
  buildFootSamples,
  createTerrainSupport,
}) {
  assert.ok(asset?.skeleton?.order && asset?.meshes?.length && base, 'complete asset and rig required');
  assert.ok(
    Array.isArray(contacts) && contacts.length === asset.meshes.length,
    'contacts per primitive required',
  );
  assert.equal(typeof ref?.BeastRecovery?.contactSamples, 'function');
  assert.equal(typeof ref?.animalFootSamples, 'function');
  assert.equal(typeof ref?.supportAnimalOnTerrain, 'function');
  for (const fn of [buildSupportSamples, buildFootSamples, createTerrainSupport])
    assert.equal(typeof fn, 'function');
  const meshIndex = new Map(mapping.map((mesh, i) => [mesh, i]));
  assert.equal(meshIndex.size, asset.meshes.length, 'one reference primitive per mesh');
  const group = (entries, label) => {
    const grouped = asset.meshes.map(() => []);
    for (const entry of entries) {
      const i = meshIndex.get(entry.mesh);
      assert.notEqual(i, undefined, `${species}: ${label} references unknown mesh`);
      grouped[i].push(entry.index);
    }
    return grouped;
  };
  const samples = buildSupportSamples(asset, contacts);
  const feet = buildFootSamples(asset, samples);
  assert.ok(Array.isArray(samples) && samples.length === asset.meshes.length, 'support samples per mesh');
  assert.ok(Array.isArray(feet) && feet.length === asset.meshes.length, 'foot samples per mesh');
  const expectedSamples = group(ref.BeastRecovery.contactSamples(base), 'support');
  const expectedFeet = group(ref.animalFootSamples(base), 'feet');
  const counts = {meshes: asset.meshes.length, samples: 0, feet: 0};
  for (let i = 0; i < asset.meshes.length; i++) {
    assert.ok(
      samples[i] instanceof Uint32Array && feet[i] instanceof Uint32Array,
      `${species}: sample type ${i}`,
    );
    assert.deepEqual([...samples[i]], expectedSamples[i], `${species}: support indices mesh ${i}`);
    assert.deepEqual([...feet[i]], expectedFeet[i], `${species}: foot indices mesh ${i}`);
    counts.samples += samples[i].length;
    counts.feet += feet[i].length;
  }
  assert.ok(counts.samples > 0, `${species}: no support samples`);
  const support = createTerrainSupport(asset, feet);
  assert.equal(typeof support?.lift, 'function');
  const surfaces = [
    ['uneven', (x, z) => 2.25 + 0.17 * Math.sin(2 * x) * Math.cos(1.7 * z)],
    ['high', () => 50],
    ['low', () => -50],
    ['slope', (x, z) => 2 + 0.04 * x - 0.06 * z],
  ];
  function checkSupport(palettes, label = 'pose') {
    let worst = 0;
    if (label === 'rest') {
      if (counts.feet) assert.throws(() => support.lift(palettes, () => NaN), RangeError);
      const empty = createTerrainSupport(
        asset,
        feet.map(() => new Uint32Array(0)),
      );
      assert.equal(
        empty.lift(palettes, () => assert.fail('unexpected empty sample')),
        0,
      );
    }
    const inverses = mapping.map((mesh) => mesh.bindMatrixInverse.clone());
    for (const [name, surface] of surfaces) {
      const position = base.position.clone(),
        matrix = base.matrix.clone(),
        auto = base.matrixAutoUpdate;
      try {
        let calls = 0;
        const actual = support.lift(palettes, (x, z) => {
          calls++;
          return surface(x, z);
        });
        assert.equal(calls, counts.feet);
        if (name === 'low') assert.equal(actual, 0);
        if (name === 'high' && counts.feet) assert.ok(actual > 0);
        const expected = ref.supportAnimalOnTerrain({model: base}, surface);
        assert.ok(
          Number.isFinite(actual) && Number.isFinite(expected),
          `${species} ${label} ${name}: nonfinite lift`,
        );
        const d = Math.abs(actual - expected);
        worst = Math.max(worst, d);
        assert.ok(d <= 1e-5, `${species} ${label} ${name}: lift ${actual} vs ${expected}, delta ${d}`);
      } finally {
        base.position.copy(position);
        base.matrix.copy(matrix);
        base.matrixAutoUpdate = auto;
        // SkinnedMesh refreshes its attached inverse in updateMatrixWorld only.
        base.updateMatrixWorld(true);
        for (const [i, mesh] of mapping.entries())
          assert.ok(mesh.bindMatrixInverse.equals(inverses[i]), 'restored inverse');
      }
    }
    return worst;
  }
  return {checkSupport, counts};
}
