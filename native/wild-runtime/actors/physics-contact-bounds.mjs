// SkinContactBounds for immutable meshes with identity bind and affine palettes.
// Output order: min x/y/z, max x/y/z. No per-frame vertex or matrix copies.
export function createContactBounds(asset, contacts) {
  if (
    !asset ||
    !Array.isArray(asset.meshes) ||
    !Array.isArray(asset.skeleton?.skins) ||
    !Array.isArray(contacts) ||
    contacts.length !== asset.meshes.length
  )
    throw new TypeError('Invalid contact bounds asset');
  const skins = asset.skeleton.skins;
  for (let m = 0; m < asset.meshes.length; m++) {
    const mesh = asset.meshes[m],
      contact = contacts[m];
    if (
      !mesh ||
      !(mesh.positions instanceof Float32Array) ||
      !(mesh.weights instanceof Float32Array) ||
      !(
        mesh.joints instanceof Uint8Array ||
        mesh.joints instanceof Uint16Array ||
        mesh.joints instanceof Uint32Array
      ) ||
      !Number.isSafeInteger(mesh.skin) ||
      mesh.skin < 0 ||
      mesh.skin >= skins.length ||
      !Array.isArray(skins[mesh.skin]?.joints) ||
      !contact ||
      !(contact.indices instanceof Uint32Array) ||
      !(contact.representatives instanceof Int32Array)
    )
      throw new TypeError('Invalid contact mesh');
    const n = mesh.positions.length / 3,
      bones = skins[mesh.skin].joints.length;
    if (
      !Number.isSafeInteger(n) ||
      mesh.joints.length !== n * 4 ||
      mesh.weights.length !== n * 4 ||
      contact.representatives.length !== n ||
      !bones
    )
      throw new RangeError('Invalid contact buffer dimensions');
    let last = -1;
    for (let i = 0; i < contact.indices.length; i++) {
      const index = contact.indices[i];
      if (index >= n || index <= last || contact.representatives[index] !== index)
        throw new RangeError('Invalid contact representative indices');
      last = index;
      for (let c = 0; c < 3; c++)
        if (!Number.isFinite(mesh.positions[index * 3 + c]))
          throw new RangeError('Nonfinite contact position');
      for (let k = 0; k < 4; k++) {
        const p = index * 4 + k,
          w = mesh.weights[p];
        if (!Number.isFinite(w) || w < 0 || mesh.joints[p] >= bones)
          throw new RangeError('Invalid contact influence');
      }
    }
    for (let i = 0; i < n; i++)
      if (contact.representatives[i] < -1 || contact.representatives[i] >= n)
        throw new RangeError('Invalid contact representative');
  }
  function expand(palettes, bounds) {
    if (
      !Array.isArray(palettes) ||
      palettes.length !== skins.length ||
      !(bounds instanceof Float64Array) ||
      bounds.length !== 6
    )
      throw new TypeError('Invalid contact bounds output');
    for (let k = 0; k < 6; k++) if (Number.isNaN(bounds[k])) throw new RangeError('NaN contact bounds');
    // Validate before writing so errors leave caller bounds untouched.
    for (let s = 0; s < skins.length; s++) {
      const p = palettes[s];
      if (
        !(p instanceof Float64Array) ||
        p.length !== skins[s].joints.length * 16 ||
        p.buffer === bounds.buffer
      )
        throw new TypeError('Invalid or aliased palette');
      for (let i = 0; i < p.length; i += 16) {
        for (let k = 0; k < 16; k++)
          if (!Number.isFinite(p[i + k])) throw new RangeError('Nonfinite palette');
        if (
          Math.abs(p[i + 3]) > 1e-10 ||
          Math.abs(p[i + 7]) > 1e-10 ||
          Math.abs(p[i + 11]) > 1e-10 ||
          Math.abs(p[i + 15] - 1) > 1e-10
        )
          throw new RangeError('Non-affine palette');
      }
    }
    let minX = bounds[0],
      minY = bounds[1],
      minZ = bounds[2],
      maxX = bounds[3],
      maxY = bounds[4],
      maxZ = bounds[5];
    for (let m = 0; m < asset.meshes.length; m++) {
      const mesh = asset.meshes[m],
        indices = contacts[m].indices,
        palette = palettes[mesh.skin];
      if (
        bounds.buffer === mesh.positions.buffer ||
        bounds.buffer === mesh.weights.buffer ||
        bounds.buffer === mesh.joints.buffer ||
        bounds.buffer === indices.buffer ||
        bounds.buffer === contacts[m].representatives.buffer
      )
        throw new TypeError('Bounds aliases asset');
      for (let i = 0; i < indices.length; i++) {
        const v = indices[i],
          p = v * 3,
          j = v * 4,
          x = mesh.positions[p],
          y = mesh.positions[p + 1],
          z = mesh.positions[p + 2];
        let sx = 0,
          sy = 0,
          sz = 0;
        for (let k = 0; k < 4; k++) {
          const weight = mesh.weights[j + k];
          if (!weight) continue;
          const o = mesh.joints[j + k] * 16;
          sx += weight * (palette[o] * x + palette[o + 4] * y + palette[o + 8] * z + palette[o + 12]);
          sy += weight * (palette[o + 1] * x + palette[o + 5] * y + palette[o + 9] * z + palette[o + 13]);
          sz += weight * (palette[o + 2] * x + palette[o + 6] * y + palette[o + 10] * z + palette[o + 14]);
        }
        minX = Math.min(minX, sx);
        minY = Math.min(minY, sy);
        minZ = Math.min(minZ, sz);
        maxX = Math.max(maxX, sx);
        maxY = Math.max(maxY, sy);
        maxZ = Math.max(maxZ, sz);
      }
    }
    bounds[0] = minX;
    bounds[1] = minY;
    bounds[2] = minZ;
    bounds[3] = maxX;
    bounds[4] = maxY;
    bounds[5] = maxZ;
    return bounds;
  }
  return {expand};
}
