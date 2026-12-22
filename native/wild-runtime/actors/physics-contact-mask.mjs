export function buildContactMask(asset, mesh, masks) {
  const nodes = asset?.skeleton?.nodes,
    skins = asset?.skeleton?.skins,
    p = mesh?.positions,
    j = mesh?.joints,
    w = mesh?.weights;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(skins) ||
    !skins[mesh?.skin] ||
    !(p instanceof Float32Array) ||
    p.length % 3 ||
    !ArrayBuffer.isView(j) ||
    !(w instanceof Float32Array) ||
    j.length !== (p.length / 3) * 4 ||
    w.length !== j.length ||
    !masks
  )
    throw TypeError('Invalid contact mesh');
  const count = p.length / 3,
    flags = new Uint8Array(count),
    bones = new Set();
  for (const skin of skins) for (const id of skin.joints) bones.add(id);
  const joints = skins[mesh.skin].joints,
    tails = joints.map((id) => {
      for (let n = id; n !== -1 && bones.has(n); n = nodes[n]?.parent ?? -1)
        if (/^(?:mixamorig[:_]?)?tail(?:[_.\d]|$)/i.test(nodes[n].name)) return true;
      return false;
    });
  let hash = 2166136261;
  for (let i = 0; i < p.length; i++) {
    if (!Number.isFinite(p[i])) throw Error('Nonfinite position');
    hash = Math.imul(hash ^ Math.round(p[i] * 1e5), 16777619);
  }
  const authored = masks[count + ':' + (hash >>> 0)];
  if (authored) {
    if (!Array.isArray(authored.indices)) throw Error('Invalid authored mask');
    for (const i of authored.indices) {
      if (!Number.isInteger(i) || i < 0 || i >= count) throw RangeError('Invalid authored contact index');
      flags[i] = 1;
    }
  }
  for (let i = 0; i < count; i++) {
    let total = 0,
      tail = 0;
    for (let k = 0; k < 4; k++) {
      const n = i * 4 + k,
        weight = w[n],
        bone = j[n];
      if (!Number.isFinite(weight) || bone >= joints.length) throw Error('Invalid skin contact');
      total += weight;
      if (tails[bone]) tail += weight;
    }
    if (total > 0 && tail / total > 0.5) flags[i] = 1;
  }
  return flags;
}
