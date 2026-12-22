import {samplePhysicsPoint} from './physics-points.mjs';

// Envelope of the prepared contact samples, in world space, without margin.
export function createContactEnvelope(prepared) {
  const meshes = prepared?.asset?.meshes,
    samples = prepared?.samples;
  if (!Array.isArray(meshes) || !Array.isArray(samples) || samples.length !== meshes.length)
    throw TypeError('Invalid contact samples');
  let count = 0;
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i],
      indices = samples[i];
    if (
      !mesh ||
      !(mesh.positions instanceof Float32Array) ||
      !(indices instanceof Uint32Array) ||
      !Number.isSafeInteger(mesh.skin) ||
      mesh.skin < 0
    )
      throw TypeError('Invalid contact mesh');
    for (const index of indices)
      if (index >= mesh.positions.length / 3) throw RangeError('Contact index outside mesh');
    count += indices.length;
  }
  if (!count) throw Error('Empty contact samples');
  const point = new Float64Array(3),
    result = {min: {x: 0, y: 0, z: 0}, max: {x: 0, y: 0, z: 0}};
  function sample(frame) {
    if (!Array.isArray(frame?.palettes)) throw TypeError('Invalid contact frame');
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;
    for (let m = 0; m < meshes.length; m++) {
      const mesh = meshes[m],
        palette = frame.palettes[mesh.skin];
      if (!(palette instanceof Float64Array)) throw TypeError('Missing skin palette');
      for (const index of samples[m]) {
        samplePhysicsPoint(mesh, palette, index, point);
        const x = point[0],
          y = point[1],
          z = point[2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
          throw RangeError('Nonfinite contact point');
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        minZ = Math.min(minZ, z);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        maxZ = Math.max(maxZ, z);
      }
    }
    result.min.x = minX;
    result.min.y = minY;
    result.min.z = minZ;
    result.max.x = maxX;
    result.max.y = maxY;
    result.max.z = maxZ;
    return result;
  }
  return {sample};
}
