export async function openPhysicsSource(bytes, decoder) {
  const fail = (m) => {
    throw Error('physics source: ' + m);
  };
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 28) fail('invalid GLB');
  const glb = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    glb.getUint32(0, true) !== 0x46546c67 ||
    glb.getUint32(4, true) !== 2 ||
    glb.getUint32(8, true) !== bytes.byteLength
  )
    fail('invalid header');
  const jsonLength = glb.getUint32(12, true),
    end = 20 + jsonLength;
  if (
    jsonLength % 4 ||
    end + 8 > bytes.byteLength ||
    glb.getUint32(16, true) !== 0x4e4f534a ||
    glb.getUint32(end + 4, true) !== 0x004e4942
  )
    fail('invalid chunks');
  const length = glb.getUint32(end, true),
    base = end + 8;
  if (base + length !== bytes.byteLength) fail('invalid binary');
  const document = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(20, end)));
  const {nodes, meshes, skins, accessors, bufferViews} = document;
  if (![nodes, meshes, skins, accessors, bufferViews].every(Array.isArray)) fail('missing tables');
  const selected = new Set(),
    add = (i) => {
      if (!Number.isInteger(i) || i < 0 || i >= accessors.length) fail('invalid accessor');
      selected.add(i);
    };
  for (const n of nodes)
    if (n.skin !== undefined && n.mesh !== undefined) {
      if (!skins[n.skin] || !meshes[n.mesh] || !Array.isArray(meshes[n.mesh].primitives))
        fail('invalid skin mesh');
      for (const p of meshes[n.mesh].primitives)
        for (const key of ['POSITION', 'JOINTS_0', 'WEIGHTS_0']) add(p.attributes?.[key]);
    }
  for (const s of skins) if (s.inverseBindMatrices !== undefined) add(s.inverseBindMatrices);
  for (const animation of document.animations ?? [])
    for (const sampler of animation.samplers ?? []) {
      add(sampler.input);
      add(sampler.output);
    }
  const types = {
    5120: [Int8Array, 1, 'getInt8'],
    5121: [Uint8Array, 1, 'getUint8'],
    5122: [Int16Array, 2, 'getInt16'],
    5123: [Uint16Array, 2, 'getUint16'],
    5125: [Uint32Array, 4, 'getUint32'],
    5126: [Float32Array, 4, 'getFloat32'],
  };
  const sizes = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16},
    groups = new Map(),
    result = new Map();
  for (const i of selected) {
    const a = accessors[i];
    if (
      !a ||
      a.sparse ||
      !Number.isInteger(a.count) ||
      a.count < 1 ||
      !Object.hasOwn(types, a.componentType) ||
      !Object.hasOwn(sizes, a.type) ||
      !Number.isInteger(a.bufferView) ||
      !bufferViews[a.bufferView]
    )
      fail('unsupported accessor');
    if (!groups.has(a.bufferView)) groups.set(a.bufferView, []);
    groups.get(a.bufferView).push(i);
  }
  const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  let total = 0,
    packed = 0;
  for (const [index, list] of groups) {
    const v = bufferViews[index],
      ext = v.extensions?.EXT_meshopt_compression,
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
      fail('invalid view range');
    if (
      ext &&
      (!Number.isSafeInteger(ext.count) ||
        ext.count <= 0 ||
        !Number.isSafeInteger(ext.byteStride) ||
        ext.byteStride <= 0 ||
        ext.byteStride > 256 ||
        ext.byteStride % 4 ||
        ext.mode !== 'ATTRIBUTES')
    )
      fail('invalid meshopt attributes');
    const size = ext ? ext.count * ext.byteStride : len;
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size !== v.byteLength ||
      (total += size) > 128 * 1024 * 1024
    )
      fail('invalid decoded size');
    const input = bytes.subarray(base + offset, base + offset + len);
    const decoded = ext ? new Uint8Array(size) : input;
    if (ext) {
      if (!decoder?.supported || !decoder.ready || typeof decoder.decodeGltfBuffer !== 'function')
        fail('missing meshopt decoder');
      await decoder.ready;
      decoder.decodeGltfBuffer(decoded, ext.count, ext.byteStride, input, ext.mode, ext.filter ?? 'NONE');
    }
    const dv = new DataView(decoded.buffer, decoded.byteOffset, size);
    for (const i of list) {
      const a = accessors[i],
        [Type, width, read] = types[a.componentType],
        itemSize = sizes[a.type],
        stride = v.byteStride ?? width * itemSize,
        off = a.byteOffset ?? 0;
      if (
        !Number.isSafeInteger(stride) ||
        stride < width * itemSize ||
        stride % width ||
        !Number.isSafeInteger(off) ||
        off < 0 ||
        off % width ||
        off + (a.count - 1) * stride + width * itemSize > size
      )
        fail('invalid accessor range');
      const elements = a.count * itemSize,
        start = decoded.byteOffset + off;
      if ((packed += elements * width) > 128 * 1024 * 1024) fail('excessive accessor storage');
      let array;
      if (littleEndian && stride === width * itemSize && start % width === 0) {
        // Retain a whole decoded view only when every byte belongs to this accessor.
        const contiguous = new Type(decoded.buffer, start, elements);
        array = ext && size === elements * width ? contiguous : contiguous.slice();
      } else {
        array = new Type(elements);
        for (let n = 0; n < a.count; n++)
          for (let k = 0; k < itemSize; k++)
            array[n * itemSize + k] = dv[read](off + n * stride + k * width, true);
      }
      result.set(i, {array, itemSize, normalized: !!a.normalized, count: a.count});
    }
  }
  return {
    document,
    accessor(index) {
      if (!result.has(index)) fail('accessor not selected');
      return result.get(index);
    },
  };
}
