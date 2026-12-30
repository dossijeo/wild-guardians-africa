import {openActorModel, readHoe, openRepair} from './index.mjs';
import {multiply} from './actor-rig.mjs';

// Offline transformation; original WGA payload remains the exact prefix.
export async function packRepair(bytes, preview, decoder, options) {
  if (!(bytes instanceof Uint8Array) || !(preview instanceof Uint8Array))
    throw TypeError('Expected WGA and preview bytes');
  const model = openActorModel(bytes, options),
    header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = header.getUint32(12, true),
    metaLength = header.getUint32(8, true);
  const doc = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(16, 16 + metaLength)));
  if (model.clips.has('Dig')) throw Error('Dig already exists');
  const walk = model.clips.get('Walk_Skip');
  if (!walk || !Array.isArray(walk.bones) || !walk.bones.length) throw Error('Missing Walk_Skip bones');
  const pv = new DataView(preview.buffer, preview.byteOffset, preview.byteLength);
  if (preview.byteLength < 20 || pv.getUint32(0, true) !== 0x46546c67) throw Error('Invalid preview');
  const size = pv.getUint32(12, true);
  if (size > preview.byteLength - 20) throw Error('Invalid preview JSON');
  const source = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(preview.subarray(20, 20 + size)));
  const [parts, repair] = await Promise.all([
    readHoe(preview, decoder, options?.compactHoe),
    openRepair(preview, decoder, walk.bones),
  ]);
  if (parts.length !== 4 || !repair.hasHoe) throw Error('Expected four hoe pieces');
  const existing = new Set(doc.meshes.map((m) => m.name)),
    attachments = [],
    chunks = [bytes.subarray(start)];
  let length = bytes.length - start;
  const append = (data) => {
    const padding = (4 - (length % 4)) % 4;
    if (padding) {
      chunks.push(new Uint8Array(padding));
      length += padding;
    }
    const pos = length;
    chunks.push(data);
    length += data.length;
    return pos;
  };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i],
      materialName = source.materials?.[p.material]?.name;
    if (typeof materialName !== 'string') throw Error('Missing source hoe material');
    const matches = doc.materials.map((m, n) => (m.name === materialName ? n : -1)).filter((n) => n >= 0);
    if (matches.length !== 1) throw Error('Missing or ambiguous hoe material: ' + materialName);
    const name = 'Repair_Hoe_' + i;
    if (existing.has(name)) throw Error('Duplicate hoe mesh');
    existing.add(name);
    const count = p.positions.length / 3;
    if (
      !Number.isInteger(count) ||
      p.normals.length !== p.positions.length ||
      (p.uv && p.uv.length !== count * 2)
    )
      throw Error('Invalid hoe geometry');
    const vb = new Uint8Array(count * 60),
      v = new DataView(vb.buffer);
    for (let n = 0; n < count; n++) {
      for (let k = 0; k < 3; k++) {
        v.setFloat32(n * 60 + k * 4, p.positions[n * 3 + k], true);
        v.setFloat32(n * 60 + 12 + k * 4, p.normals[n * 3 + k], true);
      }
      for (let k = 0; k < 2; k++) v.setFloat32(n * 60 + 24 + k * 4, p.uv ? p.uv[n * 2 + k] : 0, true);
      for (let k = 0; k < 4; k++) vb[n * 60 + 56 + k] = 255;
    }
    const ib = new Uint8Array(p.indices.length * 4),
      iv = new DataView(ib.buffer);
    for (let n = 0; n < p.indices.length; n++) iv.setUint32(n * 4, p.indices[n], true);
    const vertexOffset = append(vb),
      indexOffset = append(ib);
    doc.meshes.push({
      name,
      vertexOffset,
      vertexCount: count,
      indexOffset,
      indexCount: p.indices.length,
      material: matches[0],
      channel: null,
      bindMatrix: null,
      bindMatrixInverse: null,
      attachment: name,
    });
    attachments.push({name, parent: 'Prop_Hoe'});
  }
  const duration = repair.duration,
    rate = 30,
    frames = Math.ceil(duration * rate) + 1;
  if (!Number.isFinite(duration) || duration <= 0 || frames > 10000) throw Error('Invalid Dig duration');
  const times = Array.from({length: frames}, (_, i) => Math.min(i / rate, duration - 1e-7));
  for (let i = 1; i < times.length; i++) if (times[i] <= times[i - 1]) throw Error('Invalid Dig timeline');
  const matrices = new Uint8Array(frames * (walk.bones.length + parts.length) * 64),
    out = new DataView(matrices.buffer),
    palette = new Float32Array(walk.bones.length * 16),
    tool = new Float32Array(16),
    combined = new Float64Array(16);
  let cursor = 0;
  for (const time of times) {
    repair.sample(time, true, palette, tool);
    for (const value of palette) {
      if (!Number.isFinite(value)) throw Error('Invalid bone matrix');
      out.setFloat32(cursor, value, true);
      cursor += 4;
    }
    for (const p of parts) {
      multiply(combined, tool, p.local);
      for (const value of combined) {
        if (!Number.isFinite(value)) throw Error('Invalid tool matrix');
        out.setFloat32(cursor, value, true);
        cursor += 4;
      }
    }
  }
  const matricesOffset = append(matrices);
  doc.clips.push({
    name: 'Dig',
    duration,
    sampleRate: rate,
    frames,
    layers: 1,
    playback: 'loop',
    sampleTimes: times,
    bones: walk.bones,
    attachments,
    matrixCount: frames * (walk.bones.length + parts.length),
    matricesOffset,
  });
  const meta = new TextEncoder().encode(JSON.stringify(doc)),
    payloadStart = Math.ceil((16 + meta.length) / 16) * 16;
  if (meta.length > 16 * 1024 * 1024 || payloadStart + length > 0xffffffff) throw Error('WGA too large');
  const result = new Uint8Array(payloadStart + length),
    h = new DataView(result.buffer);
  h.setUint32(0, 0x31414757, true);
  h.setUint32(4, 1, true);
  h.setUint32(8, meta.length, true);
  h.setUint32(12, payloadStart, true);
  result.set(meta, 16);
  let offset = payloadStart;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.length;
  }
  return result;
}
