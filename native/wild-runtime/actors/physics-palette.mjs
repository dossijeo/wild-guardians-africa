import {multiply} from './actor-rig.mjs';

// One mutable palette set per player. Asset skeleton and inverse binds are read-only.
export function createPhysicsPalette(asset) {
  const skeleton = asset?.skeleton;
  if (
    !skeleton ||
    !Array.isArray(skeleton.nodes) ||
    !Array.isArray(skeleton.order) ||
    !Array.isArray(skeleton.skins)
  )
    throw new TypeError('Invalid physics skeleton');
  const count = skeleton.nodes.length,
    active = new Uint8Array(count);
  for (const node of skeleton.order) {
    if (!Number.isSafeInteger(node) || node < 0 || node >= count || active[node])
      throw new RangeError('Invalid scene node order');
    active[node] = 1;
  }
  const prepared = skeleton.skins.map((skin) => {
    if (
      !skin ||
      !Array.isArray(skin.joints) ||
      !skin.joints.length ||
      !(skin.inverseBindMatrices instanceof Float32Array) ||
      skin.inverseBindMatrices.length !== skin.joints.length * 16
    )
      throw new TypeError('Invalid physics skin');
    const seen = new Set(),
      inverse = [];
    for (let i = 0; i < skin.joints.length; i++) {
      const joint = skin.joints[i];
      if (!Number.isSafeInteger(joint) || joint < 0 || joint >= count || !active[joint] || seen.has(joint))
        throw new RangeError('Invalid physics skin joint');
      seen.add(joint);
      const matrix = skin.inverseBindMatrices.subarray(i * 16, (i + 1) * 16);
      for (let k = 0; k < 16; k++)
        if (!Number.isFinite(matrix[k])) throw new RangeError('Nonfinite inverse bind');
      inverse.push(matrix);
    }
    return {joints: skin.joints.slice(), inverse};
  });
  const palettes = prepared.map((s) => new Float64Array(s.joints.length * 16));
  function update(world) {
    if (!Array.isArray(world) || world.length !== count) throw new TypeError('Invalid world matrix array');
    // Validate all inputs before changing outputs; multiplication requires no alias.
    for (let s = 0; s < prepared.length; s++)
      for (let j = 0; j < prepared[s].joints.length; j++) {
        const m = world[prepared[s].joints[j]];
        if (!(m instanceof Float64Array) || m.length !== 16)
          throw new TypeError('Invalid joint world matrix');
        for (let p = 0; p < palettes.length; p++)
          if (m.buffer === palettes[p].buffer) throw new TypeError('World matrix aliases palette');
        for (let k = 0; k < 16; k++)
          if (!Number.isFinite(m[k])) throw new RangeError('Nonfinite joint world matrix');
      }
    for (let s = 0; s < prepared.length; s++) {
      const skin = prepared[s],
        out = palettes[s];
      for (let j = 0; j < skin.joints.length; j++)
        multiply(out, world[skin.joints[j]], skin.inverse[j], j * 16);
    }
    return palettes;
  }
  return {update, palettes};
}
