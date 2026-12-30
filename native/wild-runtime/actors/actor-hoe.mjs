import {multiply, localMatrix} from './actor-rig.mjs';
// Geometry under Prop_Hoe; `local` deliberately excludes the root transform.
export async function readHoe(bytes, decoder, compact) {
  const fail = (m) => {
    throw Error(`Hoe GLB: ${m}`);
  };
  if (!(bytes instanceof Uint8Array) || bytes.length < 28) fail('invalid input');
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    d.getUint32(0, true) !== 0x46546c67 ||
    d.getUint32(4, true) !== 2 ||
    d.getUint32(8, true) !== bytes.length
  )
    fail('invalid header');
  const size = d.getUint32(12, true),
    end = 20 + size;
  if (
    size % 4 ||
    end + 8 > bytes.length ||
    d.getUint32(16, true) !== 0x4e4f534a ||
    d.getUint32(end + 4, true) !== 0x004e4942
  )
    fail('invalid chunks');
  const length = d.getUint32(end, true),
    base = end + 8;
  if (base + length !== bytes.length) fail('invalid binary chunk');
  let g;
  try {
    g = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(20, end)));
  } catch {
    fail('invalid JSON');
  }
  if (
    !Array.isArray(g.nodes) ||
    !Array.isArray(g.meshes) ||
    !Array.isArray(g.accessors) ||
    !Array.isArray(g.bufferViews)
  )
    fail('missing tables');
  const roots = [];
  g.nodes.forEach((n, i) => {
    if (n.name === 'Prop_Hoe') roots.push(i);
  });
  if (roots.length !== 1) fail('missing or ambiguous Prop_Hoe');
  const cache = new Map();
  let total = 0;
  async function access(id, expected) {
    if (!Number.isSafeInteger(id) || id < 0 || id >= g.accessors.length) fail('invalid accessor');
    const a = g.accessors[id],
      v = g.bufferViews[a.bufferView];
    const components = {SCALAR: 1, VEC2: 2, VEC3: 3}[a.type],
      fmt = {
        5120: [1, 'getInt8'],
        5121: [1, 'getUint8'],
        5122: [2, 'getInt16'],
        5123: [2, 'getUint16'],
        5125: [4, 'getUint32'],
        5126: [4, 'getFloat32'],
      }[a.componentType];
    if (
      !v ||
      a.sparse ||
      !fmt ||
      components !== expected ||
      !Number.isSafeInteger(a.count) ||
      a.count <= 0 ||
      a.count > 6000000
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
        offset + len > length
      )
        fail('invalid buffer range');
      const n = ext ? ext.count * ext.byteStride : len;
      if (!Number.isSafeInteger(n) || n < 0 || n !== v.byteLength || (total += n) > 64 * 1024 * 1024)
        fail('decoded range');
      const out = new Uint8Array(n),
        compressed = bytes.subarray(base + offset, base + offset + len);
      if (ext) {
        if (!decoder?.supported || !decoder.ready || typeof decoder.decodeGltfBuffer !== 'function')
          fail('decoder unavailable');
        await decoder.ready;
        decoder.decodeGltfBuffer(out, ext.count, ext.byteStride, compressed, ext.mode, ext.filter ?? 'NONE');
      } else out.set(compressed);
      cache.set(a.bufferView, out);
    }
    const b = cache.get(a.bufferView),
      stride = v.byteStride ?? components * fmt[0],
      offset = a.byteOffset ?? 0;
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(stride) ||
      stride < components * fmt[0] ||
      offset + (a.count - 1) * stride + components * fmt[0] > b.length
    )
      fail('accessor range');
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength),
      out = expected === 1 ? new Uint32Array(a.count) : new Float32Array(a.count * components);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < components; k++) {
        let x = view[fmt[1]](offset + i * stride + k * fmt[0], true);
        if (a.normalized) {
          if (a.componentType === 5121) x /= 255;
          else if (a.componentType === 5123) x /= 65535;
          else if (a.componentType === 5120) x = Math.max(-1, x / 127);
          else if (a.componentType === 5122) x = Math.max(-1, x / 32767);
          else fail('invalid normalization');
        }
        if (!Number.isFinite(x) || (expected === 1 && (!Number.isInteger(x) || x < 0))) fail('invalid value');
        out[i * components + k] = x;
      }
    return out;
  }
  const identity = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    stack = [{id: roots[0], transform: identity, root: true}],
    seen = new Set(),
    result = [];
  while (stack.length) {
    const {id, transform, root} = stack.pop(),
      node = g.nodes[id];
    if (!Number.isSafeInteger(id) || !node || seen.has(id)) fail('invalid hierarchy');
    seen.add(id);
    let local = transform;
    if (!root) {
      local = new Float64Array(16);
      multiply(local, transform, localMatrix(node));
    }
    if (node.mesh !== undefined) {
      const mesh = g.meshes[node.mesh];
      if (!mesh || !Array.isArray(mesh.primitives)) fail('invalid mesh');
      for (const p of mesh.primitives) {
        if (p.mode !== undefined && p.mode !== 4) fail('unsupported primitive');
        if (
          p.indices === undefined ||
          p.attributes?.POSITION === undefined ||
          p.attributes?.NORMAL === undefined
        )
          fail('missing geometry');
        const positions = await access(p.attributes.POSITION, 3),
          normals = await access(p.attributes.NORMAL, 3),
          uv = p.attributes.TEXCOORD_0 === undefined ? null : await access(p.attributes.TEXCOORD_0, 2),
          indices = await access(p.indices, 1);
        if (
          normals.length !== positions.length ||
          (uv && uv.length !== (positions.length / 3) * 2) ||
          indices.length % 3
        )
          fail('geometry shape');
        for (const index of indices) if (index >= positions.length / 3) fail('index out of range');
        if (!Number.isSafeInteger(p.material) || p.material < 0 || p.material >= g.materials.length)
          fail('invalid material');
        result.push({
          name: node.name ?? mesh.name ?? '',
          positions,
          normals,
          uv,
          indices,
          material: p.material,
          local: Float32Array.from(local),
        });
      }
    }
    for (const child of [...(node.children ?? [])].reverse())
      stack.push({id: child, transform: local, root: false});
  }
  if (!result.length) fail('no hoe meshes');
  return compact ? result.map(compact) : result;
}
