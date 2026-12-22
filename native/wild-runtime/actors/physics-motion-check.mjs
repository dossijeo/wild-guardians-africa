import {checkFall} from './physics-fall-check.mjs';
import {createFallOracle} from './physics-fall-oracle.mjs';
import {createBodySnapshot, createBodyBinding} from './index.mjs';
import {checkBody} from './physics-body-check.mjs';
import {createColliderFit} from './index.mjs';
import {checkColliders} from './physics-collider-check.mjs';
import {createRagdollCapture} from './index.mjs';
import {checkRagdoll} from './physics-ragdoll-check.mjs';
import {checkImpact} from './physics-impact-check.mjs';
import {createAnimalFall, prepareAnimalBase, createAnimalBase} from './index.mjs';
import {checkBase} from './physics-base-check.mjs';
import {createWalkPlayer} from './index.mjs';
import {checkWalk} from './physics-walk-check.mjs';
import {buildGroundSamples, createGrounding} from './index.mjs';
import {prepareGroundCheck} from './physics-ground-check.mjs';
import {buildSupportSamples, buildFootSamples, createTerrainSupport} from './index.mjs';
import {prepareSupportCheck} from './physics-support-check.mjs';
import {buildContactMask, buildContactIndices, createContactBounds} from './index.mjs';
import {prepareContactCheck} from './physics-contact-check.mjs';
import assert from 'node:assert/strict';

// Compare immutable physics asset against a fresh loadWorkerPhysicsRig and its
// prepared Three clips. This module is test-only; the player remains portable.
export function checkPhysicsMotion({
  asset,
  base,
  original,
  ref,
  species,
  createPhysicsPlayer,
  createPhysicsPalette,
  samplePhysicsPoint,
  scanPhysicsPoints,
}) {
  assert.ok(asset?.skeleton && asset?.meshes?.length && asset?.clips?.length, 'complete asset required');
  assert.ok(base && !base.parent, 'reference rig must have no parent');
  assert.ok(Array.isArray(original) && original.length, 'real reference clips required');
  for (const name of ['AnimationMixer', 'Group', 'Vector3', 'poseSkinSampler'])
    assert.equal(typeof ref?.[name], 'function', `reference ${name}`);
  for (const fn of [createPhysicsPlayer, createPhysicsPalette, samplePhysicsPoint, scanPhysicsPoints])
    assert.equal(typeof fn, 'function');
  const {skeleton, meshes, clips} = asset;
  const nodes = [];
  base.traverse((n) => {
    if (n !== base && !n.isSkinnedMesh) nodes.push(n);
  });
  assert.equal(nodes.length, skeleton.order.length, 'scene node count');
  const byIndex = new Map(nodes.map((n, i) => [skeleton.order[i], n]));
  const parts = new Map(),
    mapping = meshes.map((mesh) => {
      const parent = byIndex.get(mesh.node);
      assert.ok(parent, 'mesh scene node');
      const part = parts.get(mesh.node) ?? 0;
      parts.set(mesh.node, part + 1);
      const other = parent.children.filter((n) => n.isSkinnedMesh)[part];
      assert.ok(other, `mesh primitive ${mesh.node}/${part}`);
      assert.equal(other.geometry.attributes.position.count, mesh.positions.length / 3);
      return other;
    });
  const saved = [];
  base.traverse((n) =>
    saved.push({
      node: n,
      position: n.position.clone(),
      quaternion: n.quaternion.clone(),
      scale: n.scale.clone(),
      matrixAutoUpdate: n.matrixAutoUpdate,
    }),
  );
  const reset = () => {
    for (const s of saved) {
      s.node.position.copy(s.position);
      s.node.quaternion.copy(s.quaternion);
      s.node.scale.copy(s.scale);
      s.node.matrixAutoUpdate = s.matrixAutoUpdate;
      s.node.updateMatrix();
    }
  };
  const {checkContacts, counts, contacts} = prepareContactCheck({
    mapping,
    asset,
    base,
    ref,
    species,
    buildContactMask,
    buildContactIndices,
    createContactBounds,
  });
  const {checkSupport, counts: support} = prepareSupportCheck({
    asset,
    base,
    ref,
    species,
    contacts,
    mapping,
    buildSupportSamples,
    buildFootSamples,
    createTerrainSupport,
  });
  const {checkGround, counts: ground} = prepareGroundCheck({
    asset,
    base,
    ref,
    species,
    mapping,
    buildGroundSamples,
    createGrounding,
  });
  const root = new ref.Group();
  const player = createPhysicsPlayer(asset),
    otherPlayer = createPhysicsPlayer(asset);
  const palette = createPhysicsPalette(asset),
    otherPalette = createPhysicsPalette(asset);
  assert.notEqual(player, otherPlayer);
  assert.notEqual(palette, otherPalette);
  const tolerance = 1e-5;
  // Exercise an animated peer as well as a stationary one. Output storage is
  // instance-owned, including between clips and after a return to rest.
  const peerWorld = otherPlayer.sample(clips[0], clips[0].duration * 0.71);
  const peer = otherPalette.update(peerWorld);
  const savedPeer = peer.map((a) => a.slice());
  const matrixBuffers = player.world.map((m) => m.buffer);
  const paletteBuffers = palette.palettes.map((m) => m.buffer);
  const edgeCases = () => {
    assert.throws(() => player.sample({}, 0));
    assert.throws(() => player.sample(null, NaN));
    const broken = player.world.slice();
    broken[skeleton.skins[0].joints[0]] = new Float64Array(16).fill(NaN);
    assert.throws(() => palette.update(broken));
    const mesh = meshes[0],
      p = palette.palettes[mesh.skin];
    const out = new Float64Array(6).fill(-7);
    assert.throws(() => scanPhysicsPoints(mesh, p, Uint32Array.of(0, mesh.positions.length / 3), out));
    assert.ok(out.every((v) => v === -7));
    assert.throws(() => samplePhysicsPoint(mesh, p, 0, p));
    // Homogeneous division must occur before weighting, separately per joint.
    const manual = {
      positions: Float32Array.of(4, 8, 12),
      joints: Uint8Array.of(0, 1, 0, 0),
      weights: Float32Array.of(0.25, 0.75, 0, 0),
    };
    const matrices = new Float64Array(32);
    for (const i of [0, 16]) matrices[i] = matrices[i + 5] = matrices[i + 10] = 1;
    matrices[15] = 2;
    matrices[31] = 4;
    samplePhysicsPoint(manual, matrices, 0, out, 1);
    assert.deepEqual([...out], [-7, 1.25, 2.5, 3.75, -7, -7]);
  };
  edgeCases();
  const result = {
    species,
    clips: 0,
    samples: 0,
    nodeValues: 0,
    vertices: 0,
    scanned: 0,
    maxNode: 0,
    maxVertex: 0,
    maxScan: 0,
    maxBounds: 0,
    maxLift: 0,
    maxGround: 0,
    ground,
    support,
    counts,
    tolerance,
  };
  const near = (got, expected, key, label) => {
    assert.ok(Number.isFinite(got) && Number.isFinite(expected), `${label}: nonfinite`);
    const d = Math.abs(got - expected);
    result[key] = Math.max(result[key], d);
    assert.ok(d <= tolerance, `${label}: ${got} vs ${expected}, delta ${d}`);
  };
  let mixer;
  try {
    root.position.set(13.25, 2.1, -7.75);
    root.rotation.y = 0.73;
    root.add(base);
    root.updateMatrixWorld(true);
    const rootMatrix = Float64Array.from(root.matrixWorld.elements);
    const vec = new ref.Vector3();
    const check = (clip, time, label) => {
      root.updateMatrixWorld(true);
      const world = player.sample(clip, time, rootMatrix);
      assert.deepEqual(peer, savedPeer);
      const independent = otherPlayer.sample(null, 0);
      assert.notEqual(world, independent, 'player world buffers must be independent');
      const palettes = palette.update(world);
      result.maxBounds = Math.max(result.maxBounds, checkContacts(palettes, label));
      result.maxLift = Math.max(result.maxLift, checkSupport(palettes, label));
      result.maxGround = Math.max(result.maxGround, checkGround(palettes, label));
      const other = otherPalette.update(independent);
      for (let i = 0; i < world.length; i++) assert.equal(world[i].buffer, matrixBuffers[i]);
      for (let i = 0; i < palettes.length; i++) assert.equal(palettes[i].buffer, paletteBuffers[i]);
      assert.notEqual(palettes, other, 'palette buffers must be independent');
      for (let i = 0; i < palettes.length; i++) assert.notEqual(palettes[i].buffer, other[i].buffer);
      for (const id of skeleton.order) assert.notEqual(world[id].buffer, independent[id].buffer);
      for (const id of skeleton.order) {
        const node = byIndex.get(id),
          actual = world[id];
        assert.ok(actual && actual.length === 16, `${label}: world node ${id}`);
        for (let k = 0; k < 16; k++) {
          near(actual[k], node.matrixWorld.elements[k], 'maxNode', `${label} node ${id} [${k}]`);
          result.nodeValues++;
        }
      }
      for (let m = 0; m < meshes.length; m++) {
        const mesh = meshes[m],
          count = mesh.positions.length / 3,
          p = palettes[mesh.skin];
        assert.ok(p && count > 0, `${label}: skin palette`);
        const sample = ref.poseSkinSampler(mapping[m]);
        const indexList = [...new Set([0, Math.floor(count / 2), count - 1])];
        const indices = Uint32Array.from(indexList),
          scanned = new Float64Array(indices.length * 3);
        scanPhysicsPoints(mesh, p, indices, scanned);
        for (let j = 0; j < indices.length; j++) {
          const i = indices[j],
            point = new Float64Array(3);
          samplePhysicsPoint(mesh, p, i, point);
          sample(i, vec);
          const expected = [vec.x, vec.y, vec.z];
          for (let k = 0; k < 3; k++) {
            near(point[k], expected[k], 'maxVertex', `${label} mesh ${m} vertex ${i} [${k}]`);
            near(scanned[j * 3 + k], point[k], 'maxScan', `${label} scan ${m}/${i}/${k}`);
          }
          result.scanned++;
        }
        // Compare all vertices with the worker, including primitives with several skin influences.
        const all = new Float64Array(count * 3);
        scanPhysicsPoints(mesh, p, null, all);
        for (let i = 0; i < count; i++) {
          sample(i, vec);
          const offset = i * 3;
          const delta = Math.max(
            Math.abs(vec.x - all[offset]),
            Math.abs(vec.y - all[offset + 1]),
            Math.abs(vec.z - all[offset + 2]),
          );
          if (!(delta <= tolerance))
            assert.fail(species + ' ' + label + ' mesh ' + m + ' vertex ' + i + ' delta ' + delta);
          result.maxVertex = Math.max(result.maxVertex, delta);
        }
        result.vertices += count;
        for (let j = 0; j < indices.length; j++)
          for (let k = 0; k < 3; k++)
            near(all[indices[j] * 3 + k], scanned[j * 3 + k], 'maxScan', `${label} full scan`);
      }
      otherPalette.update(otherPlayer.sample(clips[0], clips[0].duration * 0.71));
      result.samples++;
    };
    reset();
    check(null, 0, 'rest');
    for (const clip of clips) {
      const match = original.filter((c) => c.name === clip.name);
      assert.equal(match.length, 1, `${clip.name}: original clip identity`);
      assert.ok(
        clip.duration > 0 && Math.abs(clip.duration - match[0].duration) < 1e-5,
        `${clip.name}: duration`,
      );
      reset();
      mixer = new ref.AnimationMixer(base);
      const action = mixer.clipAction(match[0]);
      action.setLoop(ref.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      for (const fraction of [0, 0.43, 0.87, 1]) {
        const time = clip.duration * fraction;
        mixer.setTime(time);
        check(clip, time, clip.name + ' @ ' + fraction);
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(base);
      mixer = null;
      result.clips++;
    }
    reset();
    check(null, 0, 'rest after animation');
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(base);
    }
    root.remove(base);
    reset();
    base.updateMatrixWorld(true);
  }
  assert.ok(result.clips && result.vertices && result.nodeValues, 'nonempty comparison');
  result.walk = checkWalk({asset, base, original, ref, species, mapping, createWalkPlayer});
  result.base = checkBase({asset, base, original, ref, species, prepareAnimalBase, createAnimalBase});
  result.impact = checkImpact({asset, base, original, ref, species, prepareAnimalBase, createAnimalBase});
  result.ragdoll = checkRagdoll({
    asset,
    base,
    original,
    ref,
    species,
    createPhysicsPlayer,
    createRagdollCapture,
  });
  result.colliders = checkColliders({
    asset,
    base,
    original,
    ref,
    species,
    createPhysicsPlayer,
    createPhysicsPalette,
    prepareAnimalBase,
    createColliderFit,
  });
  result.body = checkBody({
    asset,
    base,
    original,
    ref,
    species,
    createPhysicsPlayer,
    createRagdollCapture,
    createBodySnapshot,
    createBodyBinding,
  });
  result.fall = checkFall({
    prepared: prepareAnimalBase(asset, species, ref.ANIMAL_ACTIONS.animals, ref.ACTOR_CONTACT_MASKS),
    asset,
    base,
    original,
    ref,
    species,
    createPhysicsPlayer,
    createPhysicsPalette,
    createAnimalFall,
    createFallOracle,
  });
  return result;
}
