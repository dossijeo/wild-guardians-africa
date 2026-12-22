import {localMatrix} from './actor-rig.mjs';

// Read a glTF hierarchy without mutating its document or accessor storage.
// Node locals and inverse binds are independent arrays owned by the result.
export function readPhysicsSkeleton(source) {
  const g = source?.document;
  if (
    !g ||
    typeof source.accessor !== 'function' ||
    !Array.isArray(g.nodes) ||
    !Array.isArray(g.scenes) ||
    !Array.isArray(g.skins)
  )
    throw new TypeError('Invalid glTF skeleton document');
  const sceneIndex = g.scene ?? 0;
  if (
    !Number.isSafeInteger(sceneIndex) ||
    sceneIndex < 0 ||
    sceneIndex >= g.scenes.length ||
    !Array.isArray(g.scenes[sceneIndex]?.nodes)
  )
    throw new Error('Invalid glTF scene');
  const count = g.nodes.length;
  const index = (i, label) => {
    if (!Number.isSafeInteger(i) || i < 0 || i >= count) throw new RangeError(label);
    return i;
  };
  const nodes = g.nodes.map((node) => {
    if (
      !node ||
      typeof node !== 'object' ||
      Array.isArray(node) ||
      (node.name !== undefined && typeof node.name !== 'string')
    )
      throw new TypeError('Invalid glTF node');
    if (
      node.matrix !== undefined &&
      (node.translation !== undefined || node.rotation !== undefined || node.scale !== undefined)
    )
      throw new Error('Node mixes matrix and TRS');
    for (const [key, size] of [
      ['matrix', 16],
      ['translation', 3],
      ['rotation', 4],
      ['scale', 3],
    ]) {
      const value = node[key];
      if (
        value !== undefined &&
        (!Array.isArray(value) || value.length !== size || !value.every(Number.isFinite))
      )
        throw new Error(`Invalid node ${key}`);
    }
    if (node.children !== undefined && !Array.isArray(node.children))
      throw new TypeError('Invalid node children');
    // A clip may animate only one channel. Keep the unanimated components
    // directly from glTF, avoiding matrix decomposition and quaternion flips.
    const rest = node.matrix
      ? null
      : Float64Array.from([
          ...(node.translation ?? [0, 0, 0]),
          ...(node.rotation ?? [0, 0, 0, 1]),
          ...(node.scale ?? [1, 1, 1]),
        ]);
    return {name: node.name ?? '', parent: -1, local: localMatrix(node), rest};
  });
  // Validate parent uniqueness for every node, including nodes outside this scene.
  for (let parent = 0; parent < count; parent++)
    for (const child of g.nodes[parent].children ?? []) {
      index(child, 'Invalid child index');
      if (nodes[child].parent !== -1) throw new Error('Node has multiple parents');
      nodes[child].parent = parent;
    }
  // Detect even cycles outside the selected scene, without recursion limits.
  const done = new Uint8Array(count);
  for (let start = 0; start < count; start++) {
    let i = start;
    while (i !== -1 && done[i] === 0) {
      done[i] = 1;
      i = nodes[i].parent;
    }
    if (i !== -1 && done[i] === 1) throw new Error('Cycle in node hierarchy');
    i = start;
    while (i !== -1 && done[i] === 1) {
      done[i] = 2;
      i = nodes[i].parent;
    }
  }
  const order = [],
    seen = new Uint8Array(count),
    roots = g.scenes[sceneIndex].nodes;
  const stack = [];
  for (let i = roots.length - 1; i >= 0; i--)
    stack.push({id: index(roots[i], 'Invalid scene root'), parent: -1});
  while (stack.length) {
    const {id, parent} = stack.pop();
    if (seen[id] || nodes[id].parent !== parent) throw new Error('Repeated node or non-root in scene');
    seen[id] = 1;
    nodes[id].parent = parent;
    order.push(id);
    const children = g.nodes[id].children ?? [];
    for (let i = children.length - 1; i >= 0; i--) stack.push({id: children[i], parent: id});
  }
  const skins = g.skins.map((skin) => {
    if (!skin || !Array.isArray(skin.joints) || !skin.joints.length) throw new Error('Invalid skin joints');
    const unique = new Set(),
      joints = skin.joints.map((id) => {
        index(id, 'Invalid skin joint');
        if (!seen[id] || unique.has(id)) throw new Error('Joint outside scene or duplicate');
        unique.add(id);
        return id;
      });
    if (skin.skeleton !== undefined && !seen[index(skin.skeleton, 'Invalid skeleton root')])
      throw new Error('Skeleton root outside scene');
    const result = new Float32Array(joints.length * 16);
    if (skin.inverseBindMatrices === undefined) {
      for (let i = 0; i < joints.length; i++) for (let k = 0; k < 4; k++) result[i * 16 + k * 5] = 1;
    } else {
      if (!Number.isSafeInteger(skin.inverseBindMatrices) || skin.inverseBindMatrices < 0)
        throw new RangeError('Invalid inverse bind accessor');
      const data = source.accessor(skin.inverseBindMatrices);
      if (
        !data ||
        !(data.array instanceof Float32Array) ||
        data.itemSize !== 16 ||
        data.normalized ||
        data.count !== joints.length ||
        data.array.length !== result.length
      )
        throw new Error('Invalid inverse bind matrices');
      for (let i = 0; i < result.length; i++) {
        if (!Number.isFinite(data.array[i])) throw new Error('Nonfinite inverse bind');
        result[i] = data.array[i];
      }
    }
    return {joints, inverseBindMatrices: result};
  });
  return {nodes, order, skins};
}
