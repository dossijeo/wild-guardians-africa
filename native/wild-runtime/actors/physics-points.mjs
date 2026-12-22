// CPU equivalent of poseSkinSampler for the worker's identity bind and attached mode.
// Palette matrices are column-major worldJoint × inverseBind, one per skin joint.
function validate(mesh, palette, out) {
  if (
    !mesh ||
    !(mesh.positions instanceof Float32Array) ||
    !(
      mesh.joints instanceof Uint8Array ||
      mesh.joints instanceof Uint16Array ||
      mesh.joints instanceof Uint32Array
    ) ||
    !(mesh.weights instanceof Float32Array) ||
    !(palette instanceof Float64Array) ||
    !(out instanceof Float64Array)
  )
    throw TypeError('Invalid physics point inputs');
  const count = mesh.positions.length / 3;
  if (
    !Number.isSafeInteger(count) ||
    mesh.joints.length !== count * 4 ||
    mesh.weights.length !== count * 4 ||
    palette.length % 16
  )
    throw RangeError('Invalid physics buffer lengths');
  if (
    out.buffer === palette.buffer ||
    out.buffer === mesh.positions.buffer ||
    out.buffer === mesh.joints.buffer ||
    out.buffer === mesh.weights.buffer
  )
    throw TypeError('Output must not share asset or palette storage');
  return count;
}
function write(mesh, palette, index, out, offset) {
  const p = index * 3,
    j = index * 4,
    x = mesh.positions[p],
    y = mesh.positions[p + 1],
    z = mesh.positions[p + 2];
  let sx = 0,
    sy = 0,
    sz = 0;
  for (let k = 0; k < 4; k++) {
    const w = mesh.weights[j + k];
    if (!w) continue;
    const o = mesh.joints[j + k] * 16;
    if (o + 15 >= palette.length) throw RangeError('Joint outside palette');
    const inv = 1 / (palette[o + 3] * x + palette[o + 7] * y + palette[o + 11] * z + palette[o + 15]);
    sx += (palette[o] * x + palette[o + 4] * y + palette[o + 8] * z + palette[o + 12]) * inv * w;
    sy += (palette[o + 1] * x + palette[o + 5] * y + palette[o + 9] * z + palette[o + 13]) * inv * w;
    sz += (palette[o + 2] * x + palette[o + 6] * y + palette[o + 10] * z + palette[o + 14]) * inv * w;
  }
  out[offset] = sx;
  out[offset + 1] = sy;
  out[offset + 2] = sz;
}
export function samplePhysicsPoint(mesh, palette, index, out, offset = 0) {
  const count = validate(mesh, palette, out);
  if (
    !Number.isSafeInteger(index) ||
    index < 0 ||
    index >= count ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset + 3 > out.length
  )
    throw RangeError('Physics point outside buffer');
  write(mesh, palette, index, out, offset);
  return out;
}
export function scanPhysicsPoints(mesh, palette, indices, out) {
  const count = validate(mesh, palette, out);
  if (indices !== null && !(indices instanceof Uint32Array)) throw TypeError('Expected Uint32Array or null');
  if (indices && out.buffer === indices.buffer) throw TypeError('Output must not share index storage');
  const n = indices === null ? count : indices.length;
  if (n > Math.floor(out.length / 3)) throw RangeError('Output too short');
  // Preflight so an invalid index does not leave a partially written scan.
  if (indices)
    for (let i = 0; i < n; i++) if (indices[i] >= count) throw RangeError('Physics index outside mesh');
  for (let i = 0; i < n; i++) write(mesh, palette, indices === null ? i : indices[i], out, i * 3);
  return out;
}
