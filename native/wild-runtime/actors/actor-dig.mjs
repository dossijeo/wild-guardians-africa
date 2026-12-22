// Standalone Dig track reader. Caller supplies preview GLB bytes and MeshoptDecoder.
// Output local TRS tracks; caller must compose skeleton globals and inverse binds.
export async function readDigTracks(bytes, decoder) {
  const fail = (m) => {
    throw Error(`Dig: ${m}`);
  };
  if (!(bytes instanceof Uint8Array) || bytes.length < 28) fail('invalid GLB');
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    d.getUint32(0, true) !== 0x46546c67 ||
    d.getUint32(4, true) !== 2 ||
    d.getUint32(8, true) !== bytes.length
  )
    fail('header');
  const jlen = d.getUint32(12, true),
    jend = 20 + jlen;
  if (
    jlen % 4 ||
    jend + 8 > bytes.length ||
    d.getUint32(16, true) !== 0x4e4f534a ||
    d.getUint32(jend + 4, true) !== 0x004e4942
  )
    fail('chunks');
  const size = d.getUint32(jend, true),
    base = jend + 8;
  if (base + size !== bytes.length) fail('binary size');
  let doc;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(20, jend)));
  } catch {
    fail('JSON');
  }
  const matches = (doc.animations ?? []).filter((a) => a.name === 'Dig');
  if (matches.length !== 1) fail('missing or ambiguous Dig');
  const animation = matches[0],
    cache = new Map();
  let total = 0;
  async function access(id) {
    if (!Number.isSafeInteger(id) || id < 0 || id >= doc.accessors.length) fail('accessor id');
    const a = doc.accessors[id],
      v = doc.bufferViews[a.bufferView];
    const width = {SCALAR: 1, VEC3: 3, VEC4: 4}[a.type];
    if (
      !width ||
      a.componentType !== 5126 ||
      !Number.isSafeInteger(a.count) ||
      a.count <= 0 ||
      a.sparse ||
      !v
    )
      fail('unsupported accessor');
    if (!cache.has(a.bufferView)) {
      const ext = v.extensions?.EXT_meshopt_compression,
        src = ext ?? v,
        offset = src.byteOffset ?? 0,
        len = src.byteLength;
      if (
        src.buffer !== 0 ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        offset + len > size
      )
        fail('view range');
      const n = ext ? ext.count * ext.byteStride : len;
      if (!Number.isSafeInteger(n) || n < 0 || n !== v.byteLength || (total += n) > 32 * 1024 * 1024)
        fail('decoded size');
      const out = new Uint8Array(n),
        data = bytes.subarray(base + offset, base + offset + len);
      if (ext) {
        if (!decoder?.supported || !decoder.ready || typeof decoder.decodeGltfBuffer !== 'function')
          fail('decoder unavailable');
        await decoder.ready;
        decoder.decodeGltfBuffer(out, ext.count, ext.byteStride, data, ext.mode, ext.filter ?? 'NONE');
      } else out.set(data);
      cache.set(a.bufferView, out);
    }
    const b = cache.get(a.bufferView),
      stride = v.byteStride ?? width * 4,
      offset = a.byteOffset ?? 0;
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      stride < width * 4 ||
      offset + (a.count - 1) * stride + width * 4 > b.length
    )
      fail('accessor range');
    if ((total += a.count * width * 4) > 32 * 1024 * 1024) fail('track budget');
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength),
      out = new Float32Array(a.count * width);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < width; k++) {
        let x = view.getFloat32(offset + i * stride + k * 4, true);
        if (!Number.isFinite(x)) fail('nonfinite track');
        out[i * width + k] = x;
      }
    return {values: out, count: a.count, width};
  }
  const tracks = [];
  let duration = 0;
  for (const c of animation.channels ?? []) {
    const node = c.target?.node,
      path = c.target?.path;
    if (
      !Number.isSafeInteger(node) ||
      node < 0 ||
      node >= doc.nodes.length ||
      !['translation', 'rotation', 'scale'].includes(path)
    )
      fail('unsupported channel');
    const s = animation.samplers?.[c.sampler];
    if (!s || !['LINEAR', 'STEP'].includes(s.interpolation ?? 'LINEAR')) fail('unsupported interpolation');
    const t = await access(s.input),
      v = await access(s.output),
      width = path === 'rotation' ? 4 : 3;
    if (t.width !== 1 || v.width !== width || t.count !== v.count) fail('track shape');
    for (let i = 0; i < t.count; i++)
      if (t.values[i] < 0 || (i && t.values[i] <= t.values[i - 1])) fail('invalid time');
    duration = Math.max(duration, t.values[t.count - 1]);
    tracks.push({
      node,
      path,
      interpolation: s.interpolation ?? 'LINEAR',
      times: t.values,
      values: v.values,
      width,
    });
  }
  if (!tracks.length || duration <= 0) fail('empty Dig');
  return {name: 'Dig', duration, tracks};
}
