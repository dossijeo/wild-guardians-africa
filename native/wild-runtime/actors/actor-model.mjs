// WGA1 parser. Payload views retain the caller's storage; no asset copies.
export function openActorModel(bytes, {allowAstc = false} = {}) {
  const fail = (message) => {
    throw new Error(`WGA1: ${message}`);
  };
  if (!(bytes instanceof Uint8Array)) fail('expected Uint8Array');
  if (bytes.byteLength < 16) fail('truncated header');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(0, true) !== 0x31414757 || header.getUint32(4, true) !== 1) fail('invalid header');
  const jsonLength = header.getUint32(8, true),
    start = header.getUint32(12, true);
  if (
    jsonLength > 16 * 1024 * 1024 ||
    16 + jsonLength > bytes.byteLength ||
    start !== Math.ceil((16 + jsonLength) / 16) * 16 ||
    start > bytes.byteLength
  )
    fail('invalid metadata range');
  let doc;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(16, 16 + jsonLength)));
  } catch {
    fail('invalid metadata');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start);
  const uint = (x, max, label) => {
    if (!Number.isSafeInteger(x) || x < 0 || x > max) fail(label);
    return x;
  };
  const name = (x, label) => {
    if (typeof x !== 'string' || !x.length || x.includes('\0')) fail(label);
    return x;
  };
  const table = (x, max, label, empty = false) => {
    if (!Array.isArray(x) || x.length > max || (!empty && !x.length)) fail(label);
    return x;
  };
  const ranges = Array.isArray(doc.meshes) && doc.meshes.some(m => m?.detail != null) ? [] : null;
  let previousDetailEnd = 0;
  const region = (offset, length, label, detail = false) => {
    uint(offset, view.byteLength, label);
    uint(length, view.byteLength, label);
    if (length > view.byteLength - offset) fail(label);
    if (ranges) ranges.push({start:offset, end:offset + length, detail});
  };
  const finite = (x, label) => {
    if (typeof x !== 'number' || !Number.isFinite(x)) fail(label);
    return x;
  };
  const unique = (set, x, label) => {
    name(x, label);
    if (set.has(x)) fail(label);
    set.add(x);
  };
  const matrix = (x) => {
    if (!Array.isArray(x) || x.length !== 16 || x.some((v) => typeof v !== 'number' || !Number.isFinite(v)))
      fail('invalid bind matrix');
  };
  if (!doc || typeof doc !== 'object') fail('invalid document');
  name(doc.id, 'invalid id');
  name(doc.kind, 'invalid kind');
  const textures = table(doc.textures, 512, 'invalid textures', true);
  for (const t of textures) {
    const w = uint(t.width, 4096, 'invalid texture width'),
      h = uint(t.height, 4096, 'invalid texture height');
    let size = w * h * 4;
    if (t.format === 'bc7' || (allowAstc === true && t.format === 'astc5')) {
      const block = t.format === 'astc5' ? 5 : 4;
      size = 0;
      for (let x = w, y = h; ; x = Math.max(1, x >> 1), y = Math.max(1, y >> 1)) {
        size += Math.ceil(x / block) * Math.ceil(y / block) * 16;
        if (x <= 1 && y <= 1) break;
      }
    } else if (t.format !== undefined && t.format !== 'rgba8') fail('invalid texture format');
    if (!w || !h || t.length !== size) fail('invalid texture size');
    region(t.offset, t.length, 'invalid texture range');
  }
  const materials = table(doc.materials, 1024, 'invalid materials');
  for (const m of materials) {
    if (
      !Array.isArray(m.baseColorFactor) ||
      m.baseColorFactor.length !== 4 ||
      m.baseColorFactor.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1)
    )
      fail('invalid material color');
    if (!['OPAQUE', 'MASK', 'BLEND'].includes(m.alphaMode) || typeof m.doubleSided !== 'boolean')
      fail('invalid material mode');
    for (const x of [m.metallic, m.roughness, m.alphaCutoff, m.normalScale ?? 1])
      finite(x, 'invalid material value');
    for (const x of [m.albedo, m.normal, m.metallicRoughness ?? -1])
      if (!Number.isInteger(x) || x < -1 || x >= textures.length) fail('invalid texture reference');
  }
  const meshes = table(doc.meshes, 1024, 'invalid meshes'),
    meshNames = new Set();
  for (const m of meshes) {
    unique(meshNames, m.name, 'invalid mesh name');
    const vc = uint(m.vertexCount, 2000000, 'invalid vertices'),
      ic = uint(m.indexCount, 6000000, 'invalid indices');
    if (
      !vc ||
      !ic ||
      ic % 3 ||
      !Number.isInteger(m.material) ||
      m.material < 0 ||
      m.material >= materials.length
    )
      fail('invalid mesh');
    if (m.channel != null) {
      name(m.channel, 'invalid channel');
      matrix(m.bindMatrix);
      matrix(m.bindMatrixInverse);
    } else name(m.attachment, 'invalid attachment');
    region(m.vertexOffset, vc * 60, 'invalid vertex range');
    region(m.indexOffset, ic * 4, 'invalid index range');
    for (let i = 0; i < ic; i++)
      if (view.getUint32(m.indexOffset + i * 4, true) >= vc) fail('index out of range');
    if (ranges) {
      if (Object.hasOwn(m, 'blinkOffset')) region(m.blinkOffset, vc * 96, 'invalid blink range');
      if (Object.hasOwn(m, 'mouthOffset')) region(m.mouthOffset, vc * 24, 'invalid mouth range');
    }
    if (Object.hasOwn(m, 'detail')) {
      let prior = ic, cost = 0;
      for (const cut of table(m.detail, 3, 'invalid detail')) {
        const n = uint(cut.indexCount, prior - 1, 'invalid detail indices');
        const error = Math.fround(finite(cut.error, 'invalid detail error'));
        if (!n || n % 3 || cut.indexOffset % 16 || cut.indexOffset < previousDetailEnd ||
            error <= cost || error > 1) fail('invalid detail cut');
        region(cut.indexOffset, n * 4, 'invalid detail range', true);
        previousDetailEnd = cut.indexOffset + n * 4;
        for (let i = 0; i < n; ++i)
          if (view.getUint32(cut.indexOffset + i * 4, true) >= vc) fail('detail index out of range');
        prior = n;
        cost = error;
      }
    }
    for (let i = 0; i < vc; i++)
      for (let j = 0; j < 8; j++)
        if (!Number.isFinite(view.getFloat32(m.vertexOffset + i * 60 + j * 4, true)))
          fail('nonfinite vertex');
  }
  const clips = new Map();
  for (const c of table(doc.clips, 1024, 'invalid clips')) {
    name(c.name, 'invalid clip name');
    if (clips.has(c.name)) fail('duplicate clip');
    const frames = uint(c.frames, 10000, 'invalid frames'),
      layers = uint(c.layers, 5, 'invalid layers');
    if (
      frames < 2 ||
      !layers ||
      finite(c.duration, 'invalid duration') <= 0 ||
      finite(c.sampleRate, 'invalid sample rate') <= 0
    )
      fail('invalid clip');
    const bones = table(c.bones, 1024, 'invalid bones'),
      attachments = table(c.attachments, 1024, 'invalid attachments', true);
    if (bones.length + attachments.length > 1024) fail('too many bones');
    const names = new Set();
    for (const b of bones) unique(names, b, 'invalid bone name');
    for (const a of attachments) {
      unique(names, a.name, 'invalid attachment name');
      name(a.parent, 'invalid attachment parent');
    }
    if (!Array.isArray(c.sampleTimes) || c.sampleTimes.length !== frames) fail('invalid sample times');
    let prev = -1;
    for (const t of c.sampleTimes) {
      finite(t, 'invalid time');
      if (t < 0 || t >= c.duration || t <= prev) fail('unordered time');
      prev = t;
    }
    const count = frames * layers * (bones.length + attachments.length);
    if (c.matrixCount !== count) fail('invalid matrix count');
    region(c.matricesOffset, count * 64, 'invalid matrix range');
    clips.set(c.name, c);
  }
  if (ranges) {
    // Base data may be shared. Cuts must stay separate from all other data.
    ranges.sort((a, b) => a.start - b.start);
    let end = 0, cutEnd = 0;
    for (const r of ranges) {
      if (r.start < (r.detail ? end : cutEnd)) fail('overlapping detail range');
      end = Math.max(end, r.end);
      if (r.detail) cutEnd = r.end;
    }
  }
  return {id: doc.id, kind: doc.kind, meshes, materials, textures, clips, view};
}
