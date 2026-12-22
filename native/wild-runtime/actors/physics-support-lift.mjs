import {scanPhysicsPoints} from './physics-points.mjs';

// The caller owns the current palettes and applies any returned world-up lift.
// surface(x,z) is a deterministic terrain height function in world coordinates.
export function createTerrainSupport(asset, feet) {
  if (
    !asset ||
    !Array.isArray(asset.meshes) ||
    !Array.isArray(asset.skeleton?.skins) ||
    !Array.isArray(feet) ||
    feet.length !== asset.meshes.length
  )
    throw new TypeError('Invalid terrain support asset');
  const buffers = [];
  for (let m = 0; m < asset.meshes.length; m++) {
    const mesh = asset.meshes[m],
      indices = feet[m];
    if (
      !mesh ||
      !(mesh.positions instanceof Float32Array) ||
      !(indices instanceof Uint32Array) ||
      !Number.isSafeInteger(mesh.skin) ||
      mesh.skin < 0 ||
      mesh.skin >= asset.skeleton.skins.length ||
      !Array.isArray(asset.skeleton.skins[mesh.skin]?.joints)
    )
      throw new TypeError('Invalid terrain support mesh');
    const count = mesh.positions.length / 3;
    if (!Number.isSafeInteger(count)) throw new RangeError('Invalid position buffer');
    for (let i = 0; i < indices.length; i++)
      if (indices[i] >= count) throw new RangeError('Foot index outside mesh');
    buffers.push(new Float64Array(indices.length * 3));
  }
  function lift(palettes, surface) {
    if (
      !Array.isArray(palettes) ||
      palettes.length !== asset.skeleton.skins.length ||
      typeof surface !== 'function'
    )
      throw new TypeError('Invalid terrain support inputs');
    let result = 0;
    for (let m = 0; m < asset.meshes.length; m++) {
      const mesh = asset.meshes[m],
        indices = feet[m],
        points = buffers[m],
        palette = palettes[mesh.skin];
      if (
        !(palette instanceof Float64Array) ||
        palette.length !== asset.skeleton.skins[mesh.skin].joints.length * 16
      )
        throw new RangeError('Invalid terrain support palette');
      if (!indices.length) continue;
      scanPhysicsPoints(mesh, palette, indices, points);
      for (let i = 0; i < points.length; i += 3) {
        const x = points[i],
          y = points[i + 1],
          z = points[i + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
          throw new RangeError('Nonfinite support point');
        const ground = surface(x, z);
        if (!Number.isFinite(ground)) throw new RangeError('Nonfinite terrain height');
        const clearance = 0.01 + ground - y;
        if (!Number.isFinite(clearance)) throw new RangeError('Nonfinite support clearance');
        result = Math.max(result, clearance);
      }
    }
    return result;
  }
  return {lift};
}
