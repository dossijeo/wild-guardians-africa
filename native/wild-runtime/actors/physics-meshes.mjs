// CPU physics geometry from glTF metadata. No renderer or source mutation.
export function readPhysicsMeshes(source) {
  const fail = (m) => {
    throw Error(`physics mesh: ${m}`);
  };
  if (!source || typeof source.accessor !== 'function' || !source.document)
    throw TypeError('Expected glTF document and accessor');
  const g = source.document;
  if (!Array.isArray(g.nodes) || !Array.isArray(g.meshes) || !Array.isArray(g.skins)) fail('missing tables');
  const unsigned = (a) => a instanceof Uint8Array || a instanceof Uint16Array || a instanceof Uint32Array;
  const info = (id, width, label) => {
    if (!Number.isSafeInteger(id) || id < 0) fail(`invalid ${label} accessor`);
    const a = source.accessor(id);
    if (
      !a ||
      !ArrayBuffer.isView(a.array) ||
      a.array instanceof DataView ||
      a.itemSize !== width ||
      !Number.isSafeInteger(a.count) ||
      a.count <= 0 ||
      a.array.length !== a.count * width ||
      typeof a.normalized !== 'boolean'
    )
      fail(`invalid ${label} data`);
    return a;
  };
  const out = [];
  for (let node = 0; node < g.nodes.length; node++) {
    const n = g.nodes[node];
    if (!n || n.mesh === undefined || n.skin === undefined) continue;
    if (
      !Number.isSafeInteger(n.mesh) ||
      n.mesh < 0 ||
      n.mesh >= g.meshes.length ||
      !Number.isSafeInteger(n.skin) ||
      n.skin < 0 ||
      n.skin >= g.skins.length
    )
      fail('invalid mesh or skin');
    const mesh = g.meshes[n.mesh],
      skin = g.skins[n.skin];
    if (!Array.isArray(mesh?.primitives) || !Array.isArray(skin?.joints) || !skin.joints.length)
      fail('invalid mesh or joints');
    for (const p of mesh.primitives) {
      const a = p?.attributes;
      if (!a) fail('missing attributes');
      const pos = info(a.POSITION, 3, 'POSITION'),
        joints = info(a.JOINTS_0, 4, 'JOINTS_0'),
        weights = info(a.WEIGHTS_0, 4, 'WEIGHTS_0');
      if (
        !(pos.array instanceof Float32Array) ||
        pos.normalized ||
        !unsigned(joints.array) ||
        joints.normalized ||
        pos.count !== joints.count ||
        pos.count !== weights.count
      )
        fail('incompatible attributes');
      for (const v of pos.array) if (!Number.isFinite(v)) fail('nonfinite position');
      for (const j of joints.array) if (j >= skin.joints.length) fail('joint outside skin');
      let scale = 1;
      if (weights.array instanceof Float32Array) {
        if (weights.normalized) fail('normalized float weights');
      } else if (unsigned(weights.array) && weights.normalized) {
        scale =
          weights.array instanceof Uint8Array
            ? 1 / 255
            : weights.array instanceof Uint16Array
              ? 1 / 65535
              : 1 / 4294967295;
      } else fail('unsupported weights');
      // Three's SkinnedMesh.normalizeSkinWeights uses the L1 norm and replaces
      // a zero vector by (1,0,0,0). Never change the caller's storage.
      const w = new Float32Array(weights.array.length);
      for (let i = 0; i < weights.count; i++) {
        const o = i * 4;
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const v = weights.array[o + k] * scale;
          if (!Number.isFinite(v) || v < 0) fail('invalid weight');
          w[o + k] = v;
          sum += Math.abs(v);
        }
        if (sum === 0) {
          w[o] = 1;
          w[o + 1] = w[o + 2] = w[o + 3] = 0;
        } else for (let k = 0; k < 4; k++) w[o + k] /= sum;
      }
      out.push({node, skin: n.skin, positions: pos.array, joints: joints.array, weights: w});
    }
  }
  return out;
}
