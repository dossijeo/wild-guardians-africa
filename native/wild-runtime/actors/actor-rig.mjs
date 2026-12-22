// All matrices are column-major. The output must be distinct from both inputs.
export function multiply(out, a, b, offset = 0) {
  for (let c = 0; c < 16; c += 4) {
    for (let r = 0; r < 4; ++r) {
      out[offset + c + r] = a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
    }
  }
}

export function compose(out, t, omitTranslation = false) {
  const x = t[3],
    y = t[4],
    z = t[5],
    w = t[6],
    sx = t[7],
    sy = t[8],
    sz = t[9];
  out[0] = (1 - 2 * (y * y + z * z)) * sx;
  out[1] = 2 * (x * y + w * z) * sx;
  out[2] = 2 * (x * z - w * y) * sx;
  out[3] = 0;
  out[4] = 2 * (x * y - w * z) * sy;
  out[5] = (1 - 2 * (x * x + z * z)) * sy;
  out[6] = 2 * (y * z + w * x) * sy;
  out[7] = 0;
  out[8] = 2 * (x * z + w * y) * sz;
  out[9] = 2 * (y * z - w * x) * sz;
  out[10] = (1 - 2 * (x * x + y * y)) * sz;
  out[11] = 0;
  out[12] = omitTranslation ? 0 : t[0];
  out[13] = omitTranslation ? 0 : t[1];
  out[14] = omitTranslation ? 0 : t[2];
  out[15] = 1;
}

function valid(t) {
  if (!Array.isArray(t) || t.length !== 10) return false;
  for (let i = 0; i < 10; ++i) if (!Number.isFinite(t[i])) return false;
  return true;
}

const matrix = () => new Float64Array(16);
export function localMatrix(n) {
  if (n.matrix) {
    if (n.matrix.length !== 16 || !n.matrix.every(Number.isFinite)) throw Error('Invalid node matrix');
    return Float64Array.from(n.matrix);
  }
  const t = [...(n.translation ?? [0, 0, 0]), ...(n.rotation ?? [0, 0, 0, 1]), ...(n.scale ?? [1, 1, 1])];
  if (!valid(t)) throw Error('Invalid node transform');
  const out = matrix();
  compose(out, t);
  return out;
}

// Compile traversal once. Authoritative poses follow scene traversal order,
// while the output palette follows the skin's joint order.
export function createAnimalRig({document: g, view, binOffset}) {
  const model = matrix(),
    root = matrix(),
    local = matrix();
  const joints = new Set(g.skins.flatMap((s) => s.joints));
  const order = [],
    bones = [],
    byId = new Map();
  let skin;
  const stack = g.scenes[g.scene ?? 0].nodes.map((id) => ({id, parent: model})).reverse();
  while (stack.length) {
    const {id, parent} = stack.pop();
    if (!Number.isSafeInteger(id) || !g.nodes[id] || byId.has(id)) throw Error('Invalid scene hierarchy');
    const n = g.nodes[id];
    const node = {name: n.name ?? '', parent, local: localMatrix(n), world: matrix()};
    order.push(node);
    byId.set(id, node);
    if (joints.has(id)) bones.push(node);
    if (n.mesh !== undefined && n.skin !== undefined) skin ??= g.skins[n.skin];
    const children = n.children ?? [];
    for (let i = children.length - 1; i >= 0; --i) stack.push({id: children[i], parent: node.world});
  }
  if (!skin) throw Error('Missing animal skeleton');
  const a = g.accessors[skin.inverseBindMatrices],
    v = g.bufferViews[a.bufferView];
  const palette = skin.joints.map((id, i) => {
    const node = byId.get(id);
    if (!node) throw Error('Joint outside scene');
    const inverse = matrix();
    const offset = binOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (v.byteStride ?? 64);
    for (let k = 0; k < 16; ++k) inverse[k] = view.getFloat32(offset + 4 * k, true);
    if (!inverse.every(Number.isFinite)) throw Error('Invalid inverse bind');
    return {name: node.name, world: node.world, inverse};
  });
  const auxiliary = new Map([
    ['LeftToeBase', 1],
    ['RightToeBase', 2],
  ]);
  for (const bone of bones) auxiliary.delete(bone.name);
  return {
    names: palette.map((entry) => entry.name),
    write(pose, out) {
      if (
        typeof pose?.actorId !== 'string' ||
        pose.active !== true ||
        !valid(pose.root) ||
        !valid(pose.model) ||
        !Array.isArray(pose.bones) ||
        !(out instanceof Float32Array) ||
        out.length < palette.length * 16
      )
        throw TypeError('Invalid confirmed animal pose');
      let next = 0,
        tips = 0;
      for (const b of pose.bones) {
        if (!valid(b?.transform)) throw Error('Invalid physics bone');
        const bit = auxiliary.get(b.name);
        if (bit) {
          if (tips & bit) throw Error('Duplicate auxiliary physics bone');
          tips |= bit;
          continue;
        }
        const bone = bones[next++];
        if (!bone || b.name !== bone.name) throw Error('Confirmed animal rig mismatch');
        compose(bone.local, b.transform);
      }
      if (next !== bones.length) throw Error('Incomplete animal pose');
      // The protocol sends root translation separately, once per actor.
      compose(root, pose.root, true);
      compose(local, pose.model);
      multiply(model, root, local);
      for (const node of order) multiply(node.world, node.parent, node.local);
      for (let i = 0; i < palette.length; ++i) {
        const joint = palette[i];
        multiply(out, joint.world, joint.inverse, 16 * i);
      }
      return out;
    },
  };
}
