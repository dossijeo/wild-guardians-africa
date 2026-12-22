// Extract only inverse-bind matrix bytes and scene/skin metadata from a GLB.
// Decoder is injected; no Three, filesystem, or asset geometry retained.
export async function readAnimalRigData(bytes, decoder) {
  const fail = (m) => {
    throw new Error(`animal rig GLB: ${m}`);
  };
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 28) fail('invalid input');
  const input = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    input.getUint32(0, true) !== 0x46546c67 ||
    input.getUint32(4, true) !== 2 ||
    input.getUint32(8, true) !== bytes.byteLength
  )
    fail('invalid header');
  const jsonLength = input.getUint32(12, true),
    end = 20 + jsonLength;
  if (
    jsonLength % 4 ||
    end + 8 > bytes.byteLength ||
    input.getUint32(16, true) !== 0x4e4f534a ||
    input.getUint32(end + 4, true) !== 0x004e4942
  )
    fail('invalid chunks');
  const binLength = input.getUint32(end, true),
    base = end + 8;
  if (base + binLength !== bytes.byteLength) fail('invalid binary length');
  let original;
  try {
    original = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(20, end)));
  } catch {
    fail('invalid JSON');
  }
  const nodes = original.nodes,
    skins = original.skins,
    views = original.bufferViews,
    accessors = original.accessors;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(skins) ||
    !Array.isArray(views) ||
    !Array.isArray(accessors) ||
    !Array.isArray(original.scenes)
  )
    fail('missing tables');
  const number = (x, max, label) => {
    if (!Number.isSafeInteger(x) || x < 0 || x >= max) fail(label);
    return x;
  };
  const selected = new Map();
  for (const skin of skins) {
    if (!Array.isArray(skin.joints) || !skin.joints.length) fail('invalid joints');
    for (const j of skin.joints) number(j, nodes.length, 'invalid joint');
    const ai = number(skin.inverseBindMatrices, accessors.length, 'invalid inverse bind accessor');
    const a = accessors[ai];
    if (!a || a.componentType !== 5126 || a.type !== 'MAT4' || a.count !== skin.joints.length || a.sparse)
      fail('unsupported inverse bind accessor');
    number(a.bufferView, views.length, 'invalid inverse bind view');
    selected.set(ai, a);
  }
  const outAccessors = Array(accessors.length).fill(null),
    outViews = [],
    parts = [];
  let total = 0;
  const max = 64 * 1024 * 1024;
  for (const [ai, a] of selected) {
    const v = views[a.bufferView],
      ext = v?.extensions?.EXT_meshopt_compression,
      source = ext ?? v;
    if (!v || source.buffer !== 0) fail('unsupported buffer');
    const pos = source.byteOffset ?? 0,
      len = source.byteLength;
    if (
      !Number.isSafeInteger(pos) ||
      pos < 0 ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      pos + len > binLength
    )
      fail('invalid source range');
    const decoded = ext ? ext.count * ext.byteStride : len;
    if (!Number.isSafeInteger(decoded) || decoded < 0 || decoded !== v.byteLength || total + decoded > max)
      fail('invalid decoded range');
    const stride = v.byteStride ?? 64,
      off = a.byteOffset ?? 0;
    if (
      !Number.isSafeInteger(off) ||
      off < 0 ||
      !Number.isSafeInteger(stride) ||
      stride < 64 ||
      off + (a.count - 1) * stride + 64 > decoded
    )
      fail('invalid accessor range');
    let data = new Uint8Array(decoded);
    const compressed = bytes.subarray(base + pos, base + pos + len);
    if (ext) {
      if (!decoder?.supported || !decoder.ready || typeof decoder.decodeGltfBuffer !== 'function')
        fail('meshopt decoder unavailable');
      await decoder.ready;
      decoder.decodeGltfBuffer(data, ext.count, ext.byteStride, compressed, ext.mode, ext.filter ?? 'NONE');
    } else data.set(compressed);
    const next = outViews.length;
    outViews.push({
      buffer: 0,
      byteOffset: total,
      byteLength: decoded,
      ...(v.byteStride !== undefined ? {byteStride: v.byteStride} : {}),
    });
    outAccessors[ai] = {...a, bufferView: next};
    parts.push(data);
    total += decoded;
  }
  for (const node of nodes) {
    if (node.mesh !== undefined)
      number(
        node.mesh,
        Array.isArray(original.meshes) ? original.meshes.length : 0,
        'invalid mesh reference',
      );
    if (node.skin !== undefined) number(node.skin, skins.length, 'invalid skin reference');
  }
  const packed = parts.length === 1 ? parts[0] : new Uint8Array(total);
  if (parts.length !== 1) {
    let cursor = 0;
    for (const part of parts) {
      packed.set(part, cursor);
      cursor += part.byteLength;
    }
  }
  const document = {
    nodes,
    skins,
    scenes: original.scenes,
    scene: original.scene,
    accessors: outAccessors,
    bufferViews: outViews,
    buffers: [{byteLength: total}],
  };
  return {document, view: new DataView(packed.buffer), binOffset: 0};
}
