// Development comparison against the real worker loaders, before any animation.
import assert from 'node:assert/strict';
import {checkPhysicsMotion} from './physics-motion-check.mjs';
import {
  createPhysicsPlayer,
  createPhysicsPalette,
  samplePhysicsPoint,
  scanPhysicsPoints,
  openPhysicsAsset,
  samplePhysicsTrack,
} from './index.mjs';
import {openPhysicsSource} from './physics-source.mjs';
import {readPhysicsSkeleton} from './physics-skeleton.mjs';

export async function checkPhysics({species, bytes, decoder, glb, base, ref}) {
  const {meshes, skeleton, clips} = await openPhysicsAsset(bytes, decoder);
  const original = await ref.loadWorkerPhysicsClips(species, glb);
  const nodes = [];
  base.traverse((n) => {
    if (n !== base && !n.isSkinnedMesh) nodes.push(n);
  });
  assert.equal(nodes.length, skeleton.order.length);
  const index = new Map(nodes.map((n, i) => [n, skeleton.order[i]]));
  let vertices = 0,
    tracks = 0,
    samples = 0,
    maxDelta = 0,
    maxWeight = 0;
  const buffers = new Set();
  const retain = (a) => buffers.add(a.buffer);
  for (const [i, n] of nodes.entries()) {
    const id = skeleton.order[i],
      node = skeleton.nodes[id];
    assert.equal(node.name, n.name);
    assert.equal(node.parent, n.parent === base ? -1 : index.get(n.parent));
    assert.ok(
      node.local.every((v, k) => Math.abs(v - n.matrix.elements[k]) < 1e-6),
      'local ' + node.name,
    );
    if (node.rest) {
      assert.deepEqual(
        [...node.rest],
        [...n.position.toArray(), ...n.quaternion.toArray(), ...n.scale.toArray()],
      );
      retain(node.rest);
    }
    retain(node.local);
  }
  const meshCount = new Map();
  for (const mesh of meshes) {
    const parent = nodes[skeleton.order.indexOf(mesh.node)];
    const part = meshCount.get(parent) ?? 0;
    meshCount.set(parent, part + 1);
    const other = parent.children.filter((n) => n.isSkinnedMesh)[part];
    const {position, skinWeight, skinIndex} = other.geometry.attributes;
    assert.deepEqual(mesh.positions, position.array);
    assert.deepEqual(mesh.joints, skinIndex.array);
    assert.equal(mesh.weights.length, skinWeight.count * 4);
    for (let j = 0; j < mesh.weights.length; j++) {
      const expected = skinWeight.getComponent(j >> 2, j % 4);
      maxWeight = Math.max(maxWeight, Math.abs(expected - mesh.weights[j]));
    }
    assert.ok(maxWeight < 1e-6, 'weight delta ' + maxWeight);
    vertices += position.count;
    const skin = skeleton.skins[mesh.skin];
    assert.deepEqual(
      skin.joints,
      other.skeleton.bones.map((b) => index.get(b)),
    );
    assert.deepEqual(
      skin.inverseBindMatrices,
      Float32Array.from(other.skeleton.boneInverses.flatMap((m) => m.elements)),
    );
    for (const a of [mesh.positions, mesh.weights, mesh.joints, skin.inverseBindMatrices]) retain(a);
  }
  for (const n of nodes)
    assert.equal(meshCount.get(n) ?? 0, n.children.filter((v) => v.isSkinnedMesh).length);
  assert.equal(clips.length, original.length);
  for (const [i, c] of clips.entries()) {
    const o = original[i];
    assert.equal(c.name, o.name);
    assert.equal(c.duration, o.duration);
    assert.equal(c.tracks.length, o.tracks.length);
    for (const [j, t] of c.tracks.entries()) {
      const expected = o.tracks[j],
        property = {translation: 'position', rotation: 'quaternion', scale: 'scale'}[t.path];
      assert.equal(
        expected.name,
        ref.PropertyBinding.sanitizeNodeName(skeleton.nodes[t.node].name) + '.' + property,
      );
      assert.deepEqual(t.times, expected.times);
      assert.deepEqual(t.values, expected.values);
      assert.equal(t.step, expected.getInterpolation() === ref.InterpolateDiscrete);
      retain(t.times);
      retain(t.values);
      tracks++;
      const reference = expected.createInterpolant(),
        out = new Float32Array(6).fill(-7);
      function compare(time) {
        const v = reference.evaluate(time);
        samplePhysicsTrack(t, time, out, 1);
        assert.equal(out[0], -7);
        assert.equal(out[1 + v.length], -7);
        for (let k = 0; k < v.length; k++) maxDelta = Math.max(maxDelta, Math.abs(out[k + 1] - v[k]));
        assert.ok(
          maxDelta < 1e-5,
          species + ' ' + c.name + ' ' + expected.name + ' @ ' + time + ' delta ' + maxDelta,
        );
        samples++;
      }
      compare(-1);
      for (let k = 1; k < t.times.length; k++) compare((t.times[k - 1] + t.times[k]) * 0.5);
      compare(c.duration + 1);
    }
  }
  assert(!buffers.has(bytes.buffer));
  const motion = checkPhysicsMotion({
    asset: {meshes, skeleton, clips},
    base,
    original,
    ref,
    species,
    createPhysicsPlayer,
    createPhysicsPalette,
    samplePhysicsPoint,
    scanPhysicsPoints,
  });
  console.log('motion', JSON.stringify(motion));
  const raw = await openPhysicsSource(bytes, decoder);
  const first = raw.document.skins[0].inverseBindMatrices;
  if (first !== undefined) assert.equal(raw.accessor(first), raw.accessor(first));
  assert.throws(() => raw.accessor(-1));
  const skin = raw.document.skins[0];
  const saved = skin.inverseBindMatrices;
  delete skin.inverseBindMatrices;
  const identities = readPhysicsSkeleton(raw).skins[0].inverseBindMatrices;
  assert.ok(identities.every((v, k) => v === ((k % 16) % 5 === 0 ? 1 : 0)));
  skin.inverseBindMatrices = saved;
  const root = raw.document.scenes[raw.document.scene ?? 0].nodes[0];
  raw.document.nodes[root].children = [root];
  assert.throws(() => readPhysicsSkeleton(raw));
  await assert.rejects(openPhysicsAsset(bytes.subarray(0, bytes.length - 1), decoder));
  console.log(
    'physics',
    JSON.stringify({
      species,
      meshes: meshes.length,
      vertices,
      clips: clips.length,
      tracks,
      samples,
      maxWeight,
      maxDelta,
      arrayBytes: [...buffers].reduce((n, a) => n + a.byteLength, 0),
    }),
  );
}
