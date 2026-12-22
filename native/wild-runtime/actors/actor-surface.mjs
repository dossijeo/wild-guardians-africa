// CPU equivalent of speakingVS followed by actorVS, before world placement.
// weights is the Map<string, Float32Array> returned by createGuardianPlayer.
// out[0..2] is position and out[3..5] is the unnormalized actor-space normal.
export function sampleFaceVertex(model, mesh, vertex, clip, palette, face, weights, out) {
  if (
    !(model?.view instanceof DataView) ||
    !mesh ||
    !clip ||
    !Array.isArray(clip.bones) ||
    !Array.isArray(clip.attachments) ||
    !(palette instanceof Float32Array) ||
    face?.identityVerified !== true ||
    !(face.view instanceof DataView) ||
    !(face.meshes instanceof Map) ||
    !(weights instanceof Map) ||
    !(out instanceof Float32Array) ||
    out.length < 6
  )
    throw new TypeError('Invalid facial vertex arguments');
  if (
    !Number.isSafeInteger(mesh.vertexCount) ||
    mesh.vertexCount <= 0 ||
    !Number.isSafeInteger(vertex) ||
    vertex < 0 ||
    vertex >= mesh.vertexCount ||
    !Number.isSafeInteger(mesh.vertexOffset) ||
    mesh.vertexOffset < 0 ||
    mesh.vertexOffset > model.view.byteLength ||
    mesh.vertexCount > Math.floor((model.view.byteLength - mesh.vertexOffset) / 60)
  )
    throw new RangeError('Actor vertex outside payload');
  const matrices = clip.bones.length + clip.attachments.length;
  if (palette.length < matrices * 16) throw new RangeError('Actor palette too short');
  const base = mesh.vertexOffset + vertex * 60,
    view = model.view;
  let x = view.getFloat32(base, true),
    y = view.getFloat32(base + 4, true),
    z = view.getFloat32(base + 8, true);
  let nx = view.getFloat32(base + 12, true),
    ny = view.getFloat32(base + 16, true),
    nz = view.getFloat32(base + 20, true);
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z) ||
    !Number.isFinite(nx) ||
    !Number.isFinite(ny) ||
    !Number.isFinite(nz)
  )
    throw new RangeError('Nonfinite vertex');
  const part = face.meshes.get(mesh.name),
    selected = weights.get(mesh.name);
  if (part) {
    if (
      part.vertexCount !== mesh.vertexCount ||
      part.indexCount !== mesh.indexCount ||
      !Array.isArray(part.targets) ||
      !(selected instanceof Float32Array) ||
      selected.length < part.targets.length
    )
      throw new RangeError('Facial mesh or weights mismatch');
    let active = 0;
    for (let i = 0; i < part.targets.length; i++) {
      const w = selected[i],
        t = part.targets[i];
      if (!Number.isFinite(w) || w < 0 || w > 1) throw new RangeError('Invalid facial weight');
      if (w <= 0 || active >= 16) continue; // native renderer submits at most 16 positive targets
      if (
        !Number.isSafeInteger(t.offset) ||
        t.offset < 0 ||
        t.length !== mesh.vertexCount * 24 ||
        t.offset > face.view.byteLength ||
        t.length > face.view.byteLength - t.offset
      )
        throw new RangeError('Facial delta outside payload');
      const p = t.offset + vertex * 24;
      x = Math.fround(x + face.view.getFloat32(p, true) * w);
      y = Math.fround(y + face.view.getFloat32(p + 4, true) * w);
      z = Math.fround(z + face.view.getFloat32(p + 8, true) * w);
      nx = Math.fround(nx + face.view.getFloat32(p + 12, true) * w);
      ny = Math.fround(ny + face.view.getFloat32(p + 16, true) * w);
      nz = Math.fround(nz + face.view.getFloat32(p + 20, true) * w);
      active++;
    }
  } else if (selected !== undefined) throw new RangeError('Weights have no facial mesh');
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z) ||
    !Number.isFinite(nx) ||
    !Number.isFinite(ny) ||
    !Number.isFinite(nz)
  )
    throw new RangeError('Nonfinite morphed vertex');
  let px = x,
    py = y,
    pz = z,
    pw = 1,
    bx = nx,
    by = ny,
    bz = nz,
    bw = 0,
    attachment = -1;
  if (mesh.attachment != null) {
    if (typeof mesh.attachment !== 'string' || !mesh.attachment) throw new TypeError('Invalid attachment');
    for (let i = 0; i < clip.attachments.length; i++)
      if (clip.attachments[i]?.name === mesh.attachment) {
        attachment = i;
        break;
      }
    if (attachment < 0) throw new RangeError('Attachment not present in clip');
  } else {
    const b = mesh.bindMatrix;
    if (!Array.isArray(b) || b.length !== 16) throw new TypeError('Invalid bind matrix');
    for (let i = 0; i < 16; i++) if (!Number.isFinite(b[i])) throw new RangeError('Invalid bind matrix');
    px = b[0] * x + b[4] * y + b[8] * z + b[12];
    py = b[1] * x + b[5] * y + b[9] * z + b[13];
    pz = b[2] * x + b[6] * y + b[10] * z + b[14];
    pw = b[3] * x + b[7] * y + b[11] * z + b[15];
    bx = b[0] * nx + b[4] * ny + b[8] * nz;
    by = b[1] * nx + b[5] * ny + b[9] * nz;
    bz = b[2] * nx + b[6] * ny + b[10] * nz;
    bw = b[3] * nx + b[7] * ny + b[11] * nz;
  }
  let ox = 0,
    oy = 0,
    oz = 0,
    onx = 0,
    ony = 0,
    onz = 0;
  const influences = attachment < 0 ? 4 : 1;
  for (let i = 0; i < influences; i++) {
    const joint = attachment < 0 ? view.getUint16(base + 32 + i * 2, true) : clip.bones.length + attachment;
    const weight = attachment < 0 ? view.getFloat32(base + 40 + i * 4, true) : 1;
    if ((attachment < 0 && joint >= clip.bones.length) || !Number.isFinite(weight))
      throw new RangeError('Invalid skin influence');
    const p = joint * 16;
    for (let k = 0; k < 16; k++)
      if (!Number.isFinite(palette[p + k])) throw new RangeError('Invalid palette matrix');
    ox += weight * (palette[p] * px + palette[p + 4] * py + palette[p + 8] * pz + palette[p + 12] * pw);
    oy += weight * (palette[p + 1] * px + palette[p + 5] * py + palette[p + 9] * pz + palette[p + 13] * pw);
    oz += weight * (palette[p + 2] * px + palette[p + 6] * py + palette[p + 10] * pz + palette[p + 14] * pw);
    onx += weight * (palette[p] * bx + palette[p + 4] * by + palette[p + 8] * bz + palette[p + 12] * bw);
    ony += weight * (palette[p + 1] * bx + palette[p + 5] * by + palette[p + 9] * bz + palette[p + 13] * bw);
    onz += weight * (palette[p + 2] * bx + palette[p + 6] * by + palette[p + 10] * bz + palette[p + 14] * bw);
  }
  out[0] = ox;
  out[1] = oy;
  out[2] = oz;
  out[3] = onx;
  out[4] = ony;
  out[5] = onz;
  return out;
}
