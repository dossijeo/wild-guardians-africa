import {createGroundRows} from './physics-ground-rows.mjs';

// Palettes already include the actor/world root. parentInverse removes only the parent.
// This function returns a lift; it never modifies a pose, model or palette.
export function createGrounding(asset, samples) {
  if (
    !asset ||
    !Array.isArray(asset.meshes) ||
    !Array.isArray(asset.skeleton?.skins) ||
    !Array.isArray(samples) ||
    samples.length !== asset.meshes.length
  )
    throw new TypeError('Invalid grounding asset');
  let total = 0;
  for (let m = 0; m < asset.meshes.length; m++) {
    const mesh = asset.meshes[m],
      indices = samples[m];
    if (
      !mesh ||
      !(mesh.positions instanceof Float32Array) ||
      !(mesh.weights instanceof Float32Array) ||
      !(
        mesh.joints instanceof Uint8Array ||
        mesh.joints instanceof Uint16Array ||
        mesh.joints instanceof Uint32Array
      ) ||
      !(indices instanceof Uint32Array) ||
      !Number.isSafeInteger(mesh.skin) ||
      mesh.skin < 0 ||
      mesh.skin >= asset.skeleton.skins.length ||
      !Array.isArray(asset.skeleton.skins[mesh.skin]?.joints)
    )
      throw new TypeError('Invalid grounding mesh');
    const count = mesh.positions.length / 3,
      bones = asset.skeleton.skins[mesh.skin].joints.length;
    if (!Number.isSafeInteger(count) || mesh.weights.length !== count * 4 || mesh.joints.length !== count * 4)
      throw new RangeError('Invalid grounding buffer lengths');
    for (let i = 0; i < indices.length; i++) {
      const v = indices[i];
      if (v >= count) throw new RangeError('Ground sample outside mesh');
      for (let k = 0; k < 3; k++)
        if (!Number.isFinite(mesh.positions[v * 3 + k])) throw new RangeError('Nonfinite ground position');
      for (let k = 0; k < 4; k++)
        if (mesh.joints[v * 4 + k] >= bones || !Number.isFinite(mesh.weights[v * 4 + k]))
          throw new RangeError('Invalid ground influence');
    }
    total += indices.length;
  }
  const rowSampler = createGroundRows(asset);
  function lift(palettes, parentInverse, scaleY = 1) {
    if (!Number.isFinite(scaleY)) throw new RangeError('Invalid model scale');
    if (!total) return 0;
    const rows = rowSampler.update(palettes, parentInverse);
    let minimum = Infinity;
    for (let m = 0; m < asset.meshes.length; m++) {
      const mesh = asset.meshes[m],
        indices = samples[m],
        row = rows[mesh.skin];
      for (let i = 0; i < indices.length; i++) {
        const v = indices[i],
          p = v * 3,
          j = v * 4,
          x = mesh.positions[p],
          y = mesh.positions[p + 1],
          z = mesh.positions[p + 2];
        let height = parentInverse[13];
        for (let k = 0; k < 4; k++) {
          const weight = mesh.weights[j + k];
          if (weight === 0) continue;
          const r = mesh.joints[j + k] * 4;
          height += weight * (row[r] * x + row[r + 1] * y + row[r + 2] * z + row[r + 3]);
        }
        if (!Number.isFinite(height)) throw new RangeError('Nonfinite ground height');
        minimum = Math.min(minimum, height);
      }
    }
    const result = Math.max(0, 0.022 * scaleY - minimum);
    if (!Number.isFinite(result)) throw new RangeError('Nonfinite grounding lift');
    return result;
  }
  return {lift};
}
