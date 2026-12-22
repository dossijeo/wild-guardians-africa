import assert from 'node:assert/strict';

// Test-only adapter. base must be the same reference rig used by the motion
// comparison; call the returned function after updating its matrixWorld.
export function prepareContactCheck({
  asset,
  base,
  ref,
  species,
  buildContactMask,
  buildContactIndices,
  createContactBounds,
}) {
  assert.ok(asset?.skeleton?.order && asset?.meshes?.length && base, 'complete asset and rig required');
  for (const name of [
    'isTailContactVertex',
    'skinContactIndices',
    'skinContactRepresentatives',
    'SkinContactBounds',
    'Box3',
  ])
    assert.equal(typeof ref?.[name], 'function', `missing reference ${name}`);
  assert.ok(ref.ACTOR_CONTACT_MASKS, 'authored masks required');
  for (const fn of [buildContactMask, buildContactIndices, createContactBounds])
    assert.equal(typeof fn, 'function');
  const nodes = [];
  base.traverse((n) => {
    if (n !== base && !n.isSkinnedMesh) nodes.push(n);
  });
  assert.equal(nodes.length, asset.skeleton.order.length, `${species}: scene node count`);
  const byIndex = new Map(nodes.map((n, i) => [asset.skeleton.order[i], n]));
  const parts = new Map(),
    contacts = [];
  let excluded = 0,
    vertices = 0,
    representatives = 0;
  for (const mesh of asset.meshes) {
    const parent = byIndex.get(mesh.node),
      part = parts.get(mesh.node) ?? 0;
    assert.ok(parent, `${species}: missing mesh node ${mesh.node}`);
    parts.set(mesh.node, part + 1);
    const source = parent.children.filter((n) => n.isSkinnedMesh)[part];
    assert.ok(source, `${species}: missing mesh primitive ${mesh.node}/${part}`);
    const count = source.geometry.attributes.position.count;
    assert.equal(mesh.positions.length, count * 3, `${species}: vertex count`);
    const mask = buildContactMask(asset, mesh, ref.ACTOR_CONTACT_MASKS);
    assert.ok(mask instanceof Uint8Array && mask.length === count, `${species}: mask size`);
    // Calling the reference also installs any authored tail mask on the real mesh.
    for (let i = 0; i < count; i++) {
      const expected = ref.isTailContactVertex(source, i) ? 1 : 0;
      excluded += expected;
      assert.equal(mask[i], expected, `${species}: tail mask ${mesh.node}/${part}/${i}`);
    }
    const expectedIndices = ref.skinContactIndices(source);
    const expectedRepresentatives = ref.skinContactRepresentatives(source);
    const contact = buildContactIndices(mesh, mask);
    assert.ok(contact.indices instanceof Uint32Array, `${species}: index type`);
    assert.ok(contact.representatives instanceof Int32Array, `${species}: representative type`);
    assert.deepEqual([...contact.indices], [...expectedIndices], `${species}: indices ${mesh.node}/${part}`);
    assert.deepEqual(
      [...contact.representatives],
      [...expectedRepresentatives],
      `${species}: representatives ${mesh.node}/${part}`,
    );
    contacts.push(contact);
    vertices += count;
    representatives += contact.indices.length;
  }
  assert.ok(vertices > 0 && representatives > 0, `${species}: empty contact coverage`);
  const actual = createContactBounds(asset, contacts);
  const reference = new ref.SkinContactBounds(base);
  assert.equal(typeof actual?.expand, 'function');
  const eps = 1e-5;

  // Signed zero and seams must be merged, but distinct influences must survive.
  const positions = new Float32Array(15),
    joints = new Uint8Array(20),
    weights = new Float32Array(20);
  positions[3] = -0;
  for (let i = 0; i < 5; i++) weights[4 * i] = 1;
  joints[8] = 1;
  weights[12] = weights[13] = 0.5;
  const dedup = buildContactIndices({positions, joints, weights}, Uint8Array.of(0, 0, 0, 0, 1));
  assert.deepEqual([...dedup.indices], [0, 2, 3]);
  assert.deepEqual([...dedup.representatives], [0, 0, 2, 3, -1]);
  const checkContacts = (palettes, label = 'pose') => {
    let worst = 0;
    if (label === 'rest') {
      const invalid = palettes.map((p) => p.slice()),
        out = new Float64Array(6);
      invalid.at(-1)[0] = NaN;
      assert.throws(() => actual.expand(invalid, out), RangeError);
      assert.deepEqual([...out], [0, 0, 0, 0, 0, 0]);
      assert.throws(() => actual.expand(palettes, palettes[0].subarray(0, 6)), TypeError);
    }
    for (const initial of [null, [-123.25, -2.5, -17, 41, 12.75, 89]]) {
      const bounds = new Float64Array(
        initial ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
      );
      const expected = new ref.Box3();
      if (initial) {
        expected.min.set(initial[0], initial[1], initial[2]);
        expected.max.set(initial[3], initial[4], initial[5]);
      }
      actual.expand(palettes, bounds);
      reference.expand(expected);
      const values = [
        expected.min.x,
        expected.min.y,
        expected.min.z,
        expected.max.x,
        expected.max.y,
        expected.max.z,
      ];
      for (let i = 0; i < 6; i++) {
        assert.ok(
          Number.isFinite(bounds[i]) && Number.isFinite(values[i]),
          `${species} ${label}: nonfinite bound ${i}`,
        );
        const diff = Math.abs(bounds[i] - values[i]);
        worst = Math.max(worst, diff);
        assert.ok(diff <= eps, `${species} ${label}: bound ${i} differs by ${diff} (limit ${eps})`);
      }
    }
    return worst;
  };
  return {
    checkContacts,
    counts: {vertices, excluded, representatives, seams: vertices - excluded - representatives},
  };
}
