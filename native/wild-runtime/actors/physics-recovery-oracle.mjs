// Test oracle: a clone and its Three animation/physics binding, never the base rig.
export function createRecoveryOracle({
  base,
  ref,
  species,
  original,
  time,
  modelRoot,
  asset,
  manifest,
  bytes,
  snapshot,
  surface,
  rescue = false,
  capturedRoot = modelRoot,
}) {
  if (
    !base ||
    base.parent ||
    !ref ||
    !asset?.skeleton?.order ||
    !Array.isArray(asset.skeleton.nodes) ||
    !Array.isArray(asset.skeleton.skins) ||
    !Array.isArray(original) ||
    !Number.isFinite(time) ||
    time < 0 ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16
  )
    throw TypeError('Invalid fall oracle input');
  for (let i = 0; i < 16; i++) if (!Number.isFinite(modelRoot[i])) throw RangeError('Invalid root');
  if (
    typeof ref.decodeRecoveryClips !== 'function' ||
    typeof ref.AuthoredBeastRecovery !== 'function' ||
    !snapshot ||
    snapshot.length !== 98
  )
    throw TypeError('Invalid recovery inputs');
  const bankBytes =
    bytes instanceof ArrayBuffer
      ? bytes
      : bytes instanceof Uint8Array
        ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
        : null;
  if (!bankBytes) throw TypeError('Invalid recovery bytes');
  const clip = ref.decodeRecoveryClips(manifest, bankBytes).get(species);
  if (!clip) throw Error('Missing recovery clip');
  const clips = original.filter((c) => c.name === 'Running');
  if (clips.length !== 1) throw Error('Missing unique Running clip');
  for (const name of ['clone', 'Group', 'AnimationMixer', 'BeastRagdollBinding'])
    if (typeof ref[name] !== 'function') throw TypeError('Missing reference ' + name);
  const model = ref.clone(base),
    root = new ref.Group();
  if (!model || model === base || model.parent) throw Error('Clone is not isolated');
  // The reference binding may append virtual toes: map original nodes first.
  const traversed = [];
  model.traverse((n) => {
    if (n !== model && !n.isSkinnedMesh) traversed.push(n);
  });
  const order = asset.skeleton.order;
  if (traversed.length !== order.length) throw Error('Reference node mapping mismatch');
  const mapping = new Array(asset.skeleton.nodes.length),
    world = asset.skeleton.nodes.map(() => new Float64Array(16));
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (!Number.isSafeInteger(id) || id < 0 || id >= mapping.length || mapping[id])
      throw Error('Invalid node order');
    mapping[id] = traversed[i];
  }
  root.add(model);
  root.updateMatrixWorld(true);
  const binding = new ref.BeastRagdollBinding(model, {species}),
    mixer = new ref.AnimationMixer(model),
    action = mixer.clipAction(clips[0]);
  action.setLoop(ref.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(time);
  root.matrixAutoUpdate = false;
  root.matrix.fromArray(capturedRoot);
  root.matrixWorldNeedsUpdate = true;
  root.updateMatrixWorld(true);
  binding.capture();
  root.matrix.fromArray(modelRoot);
  root.matrixWorldNeedsUpdate = true;
  root.updateMatrixWorld(true);
  const recovery = rescue
    ? new ref.BeastRecovery(binding, snapshot, {surface})
    : new ref.AuthoredBeastRecovery(binding, snapshot, {clip, surface});
  const pose = new Float32Array(98);
  const palettes = asset.skeleton.skins.map((s) => new Float64Array(s.joints.length * 16));
  let closed = false;
  function sample(age) {
    if (closed) throw Error('Recovery oracle closed');
    if (!Number.isFinite(age) || age < 0) throw TypeError('Invalid recovery age');
    recovery.restore();
    recovery.age = 0;
    root.updateMatrixWorld(true);
    recovery.apply(age);
    root.updateMatrixWorld(true);
    for (const id of order) world[id].set(mapping[id].matrixWorld.elements);
    for (let s = 0; s < asset.skeleton.skins.length; s++) {
      const skin = asset.skeleton.skins[s],
        out = palettes[s],
        inv = skin.inverseBindMatrices;
      for (let j = 0; j < skin.joints.length; j++) {
        const a = world[skin.joints[j]],
          offset = j * 16;
        for (let c = 0; c < 16; c += 4)
          for (let r = 0; r < 4; r++)
            out[offset + c + r] =
              a[r] * inv[offset + c] +
              a[4 + r] * inv[offset + c + 1] +
              a[8 + r] * inv[offset + c + 2] +
              a[12 + r] * inv[offset + c + 3];
      }
    }
    return {world, palettes, lift: recovery.lift, pose: binding.physicalSnapshot(pose)};
  }
  function close() {
    if (closed) return;
    closed = true;
    recovery.restore();
    binding.restore();
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    root.remove(model);
  }
  return {duration: recovery.duration, sample, close};
}
