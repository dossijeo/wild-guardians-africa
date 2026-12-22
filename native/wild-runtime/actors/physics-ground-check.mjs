import assert from 'node:assert/strict';

// Test-only adapter; palettes and reference rig must represent the same pose
// with base.position.y = 0. mapping follows asset.meshes order.
export function prepareGroundCheck({
  asset,
  base,
  ref,
  species,
  mapping,
  buildGroundSamples,
  createGrounding,
}) {
  assert.ok(asset?.meshes?.length && base, 'complete asset and rig required');
  assert.ok(Array.isArray(mapping) && mapping.length === asset.meshes.length, 'primitive mapping required');
  assert.equal(typeof ref?.animalGroundSamples, 'function');
  assert.equal(typeof ref?.groundAnimal, 'function');
  assert.equal(typeof buildGroundSamples, 'function');
  assert.equal(typeof createGrounding, 'function');
  const meshIndex = new Map();
  for (let i = 0; i < mapping.length; i++) {
    const mesh = mapping[i];
    assert.ok(mesh?.isSkinnedMesh && !meshIndex.has(mesh), `${species}: invalid primitive ${i}`);
    assert.equal(mesh.geometry.attributes.position.count * 3, asset.meshes[i].positions.length);
    meshIndex.set(mesh, i);
  }
  const originals = ref.animalGroundSamples(base),
    grouped = asset.meshes.map(() => []);
  for (const sample of originals) {
    const i = meshIndex.get(sample.mesh);
    assert.notEqual(i, undefined, `${species}: ground sample uses unknown primitive`);
    grouped[i].push(sample.index);
  }
  const samples = buildGroundSamples(asset);
  assert.ok(Array.isArray(samples) && samples.length === mapping.length, 'ground samples per primitive');
  const counts = {meshes: mapping.length, samples: 0, lifted: 0};
  for (let i = 0; i < samples.length; i++) {
    assert.ok(samples[i] instanceof Uint32Array, `${species}: ground sample type ${i}`);
    assert.deepEqual([...samples[i]], grouped[i], `${species}: ground indices ${i}`);
    counts.samples += samples[i].length;
  }
  assert.ok(counts.samples > 0, `${species}: no ground samples`);
  // A tilted parent maps world X to local Y. The point must not be pulled
  // down when it is already clear, even with nonzero parent translation.
  const single = {
    skeleton: {skins: [{joints: [0]}]},
    meshes: [
      {
        skin: 0,
        positions: Float32Array.of(0, 0, 0),
        weights: Float32Array.of(1, 0, 0, 0),
        joints: new Uint8Array(4),
      },
    ],
  };
  const one = createGrounding(single, [Uint32Array.of(0)]);
  const inverse = Float64Array.of(0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, -3, 0, 1 + Number.EPSILON);
  const pose = Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, -10, 0, 1);
  assert.equal(one.lift([pose], inverse), 0);
  pose[12] = 2;
  assert.equal(one.lift([pose], inverse, 2), 1.044);
  const grounding = createGrounding(asset, samples);
  assert.equal(typeof grounding?.lift, 'function');
  function checkGround(palettes, label = 'pose') {
    assert.ok(base.parent, `${species} ${label}: transformed parent required`);
    const position = base.position.clone(),
      matrix = base.matrix.clone(),
      auto = base.matrixAutoUpdate;
    let worst = 0;
    assert.equal(base.position.y, 0, 'ungrounded model required');
    try {
      base.position.y = 0;
      base.updateWorldMatrix(true, true);
      const parentInverse = Float64Array.from(base.parent.matrixWorld.clone().invert().elements);
      if (label === 'rest') {
        const bad = parentInverse.slice();
        bad[3] = 0.5;
        assert.throws(() => grounding.lift(palettes, bad), RangeError);
        const invalid = palettes.map((p) => p.slice());
        invalid.at(-1)[1] = Infinity;
        assert.throws(() => grounding.lift(invalid, parentInverse), RangeError);
        const empty = createGrounding(
          asset,
          samples.map(() => new Uint32Array(0)),
        );
        assert.equal(empty.lift(palettes, parentInverse), 0);
      }
      const actual = grounding.lift(palettes, parentInverse, base.scale.y);
      if (actual > 0) counts.lifted++;
      assert.ok(Number.isFinite(actual), `${species} ${label}: nonfinite lift`);
      for (const cached of [0, 2]) {
        base.position.y = 0;
        base.updateWorldMatrix(true, true);
        ref.groundAnimal({model: base, groundSamples: originals, cachedSkinning: cached});
        const expected = base.position.y;
        assert.ok(Number.isFinite(expected), `${species} ${label}: nonfinite reference`);
        const diff = Math.abs(actual - expected);
        worst = Math.max(worst, diff);
        assert.ok(
          diff <= 1e-5,
          `${species} ${label}: cached=${cached} lift ${actual} vs ${expected}, delta ${diff}`,
        );
      }
    } finally {
      base.position.copy(position);
      base.matrix.copy(matrix);
      base.matrixAutoUpdate = auto;
      base.updateMatrixWorld(true);
    }
    return worst;
  }
  return {checkGround, counts};
}
