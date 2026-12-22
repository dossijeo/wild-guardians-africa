// Independent Three reference, used only by the combined exit control.
export function createExitOracle({asset, base, ref, finalFrame, initialRoot, at, duration = 0.3}) {
  const skeleton = asset?.skeleton,
    order = skeleton?.order,
    nodes = skeleton?.nodes,
    skins = skeleton?.skins;
  if (
    !base ||
    base.parent ||
    !Array.isArray(order) ||
    !Array.isArray(nodes) ||
    !Array.isArray(skins) ||
    !Array.isArray(finalFrame?.local) ||
    !(initialRoot instanceof Float64Array) ||
    initialRoot.length !== 16 ||
    !Number.isFinite(at) ||
    !Number.isFinite(duration) ||
    duration <= 0
  )
    throw TypeError('Invalid exit oracle');
  for (const name of ['clone', 'Group', 'Matrix4', 'BeastRecoveryExit'])
    if (typeof ref?.[name] !== 'function') throw TypeError('Missing reference ' + name);
  const model = ref.clone(base),
    parent = new ref.Group();
  if (!model || model === base || model.parent) throw Error('Clone is not isolated');
  const traversed = [];
  model.traverse((n) => {
    if (n !== model && !n.isSkinnedMesh) traversed.push(n);
  });
  if (traversed.length !== order.length) throw Error('Reference node mapping mismatch');
  const mapping = new Array(nodes.length),
    world = nodes.map(() => new Float64Array(16));
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (!Number.isSafeInteger(id) || id < 0 || id >= nodes.length || mapping[id])
      throw Error('Invalid node order');
    mapping[id] = traversed[i];
  }
  parent.add(model);
  parent.matrixAutoUpdate = false;
  const matrix = new ref.Matrix4();
  function assignRoot(root) {
    if (!(root instanceof Float64Array) || root.length !== 16) throw TypeError('Invalid root');
    for (let i = 0; i < 16; i++) if (!Number.isFinite(root[i])) throw RangeError('Nonfinite root');
    parent.matrix.fromArray(root);
    parent.matrixWorldNeedsUpdate = true;
  }
  function assignLocal(local) {
    if (!Array.isArray(local) || local.length !== nodes.length) throw TypeError('Invalid local frame');
    for (const id of order) {
      const value = local[id],
        n = mapping[id];
      if (!(value instanceof Float64Array) || value.length !== 16) throw TypeError('Invalid node matrix');
      for (let k = 0; k < 16; k++) if (!Number.isFinite(value[k])) throw RangeError('Nonfinite node matrix');
      matrix.fromArray(value);
      matrix.decompose(n.position, n.quaternion, n.scale);
      n.matrixAutoUpdate = true;
      n.updateMatrix();
    }
  }
  assignRoot(initialRoot);
  assignLocal(finalFrame.local);
  parent.updateMatrixWorld(true);
  const exit = new ref.BeastRecoveryExit(model, at, duration),
    palettes = skins.map((s) => new Float64Array(s.joints.length * 16));
  let closed = false;
  function sample(now, nativeFrame, root) {
    if (closed) throw Error('Exit oracle closed');
    if (!Number.isFinite(now)) throw TypeError('Invalid exit time');
    exit.restore();
    assignRoot(root);
    assignLocal(nativeFrame?.local);
    parent.updateMatrixWorld(true);
    const done = exit.apply(now);
    parent.updateMatrixWorld(true);
    for (const id of order) world[id].set(mapping[id].matrixWorld.elements);
    for (let s = 0; s < skins.length; s++) {
      const skin = skins[s],
        inv = skin.inverseBindMatrices,
        out = palettes[s];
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
    return {world, palettes, done};
  }
  function close() {
    if (closed) return;
    closed = true;
    exit.restore();
    parent.remove(model);
  }
  return {sample, close};
}
