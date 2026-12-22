// Evaluates the actorVS local position. WGA1 offsets refer to model.view's payload.
// palette contains one interpolated column-major matrix per bone, then attachment.
export function skinPoint(model, mesh, vertex, clip, palette, out) {
  if (
    !(model?.view instanceof DataView) ||
    !mesh ||
    !clip ||
    !Array.isArray(clip.bones) ||
    !Array.isArray(clip.attachments) ||
    !(palette instanceof Float32Array) ||
    !(out instanceof Float32Array) ||
    out.length < 3
  )
    throw new TypeError('Invalid actor skin arguments');
  const count = mesh.vertexCount,
    offset = mesh.vertexOffset;
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Number.isSafeInteger(vertex) ||
    vertex < 0 ||
    vertex >= count ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > model.view.byteLength ||
    count > Math.floor((model.view.byteLength - offset) / 60)
  )
    throw new RangeError('Actor vertex outside payload');
  const matrixCount = clip.bones.length + clip.attachments.length;
  if (palette.length < matrixCount * 16) throw new RangeError('Actor palette too short');
  const view = model.view,
    pos = offset + vertex * 60;
  const x = view.getFloat32(pos, true),
    y = view.getFloat32(pos + 4, true),
    z = view.getFloat32(pos + 8, true);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
    throw new RangeError('Invalid vertex position');
  let px = x,
    py = y,
    pz = z,
    pw = 1,
    attachment = -1;
  if (mesh.attachment != null) {
    if (typeof mesh.attachment !== 'string' || !mesh.attachment)
      throw new TypeError('Invalid attachment name');
    for (let i = 0; i < clip.attachments.length; i++) {
      if (clip.attachments[i]?.name === mesh.attachment) {
        attachment = i;
        break;
      }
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
  }
  let ox = 0,
    oy = 0,
    oz = 0;
  const n = attachment < 0 ? 4 : 1;
  for (let j = 0; j < n; j++) {
    const bone = attachment < 0 ? view.getUint16(pos + 32 + j * 2, true) : clip.bones.length + attachment;
    const weight = attachment < 0 ? view.getFloat32(pos + 40 + j * 4, true) : 1;
    if ((attachment < 0 && bone >= clip.bones.length) || !Number.isFinite(weight))
      throw new RangeError('Invalid actor skin influence');
    const i = bone * 16;
    for (let k = 0; k < 16; k++)
      if (!Number.isFinite(palette[i + k])) throw new RangeError('Invalid palette matrix');
    ox += weight * (palette[i] * px + palette[i + 4] * py + palette[i + 8] * pz + palette[i + 12] * pw);
    oy += weight * (palette[i + 1] * px + palette[i + 5] * py + palette[i + 9] * pz + palette[i + 13] * pw);
    oz += weight * (palette[i + 2] * px + palette[i + 6] * py + palette[i + 10] * pz + palette[i + 14] * pw);
  }
  out[0] = ox;
  out[1] = oy;
  out[2] = oz;
  return out;
}
