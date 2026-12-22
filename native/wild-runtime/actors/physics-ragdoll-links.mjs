export function buildRagdollLinks(asset, links, restWorld) {
  const sk = asset?.skeleton;
  if (
    !sk ||
    !Array.isArray(sk.nodes) ||
    !Array.isArray(sk.order) ||
    !Array.isArray(sk.skins) ||
    !Array.isArray(links) ||
    links.length !== 14 ||
    !Array.isArray(restWorld)
  )
    throw TypeError('Invalid ragdoll inputs');
  const set = new Set();
  for (const s of sk.skins) for (const id of s.joints) set.add(id);
  const bones = new Map();
  for (const id of sk.order)
    if (set.has(id)) {
      const name = sk.nodes[id].name.replace(/^mixamorig[:_]?/, '');
      bones.set(name, {id, point: null});
    }
  if (!bones.has('HeadTop_End') && bones.has('Head_top')) bones.set('HeadTop_End', bones.get('Head_top'));
  for (const side of ['Left', 'Right'])
    if (!bones.has(side + 'ToeBase')) {
      const foot = bones.get(side + 'Foot'),
        shin = bones.get(side + 'Leg');
      if (!foot || !shin) continue;
      const local = sk.nodes[foot.id].local,
        m = restWorld[foot.id],
        d = Math.max(0.08, Math.hypot(local[12], local[13], local[14]) * 0.45);
      if (!m || m.length !== 16) throw Error('Missing foot rest matrix');
      const a = m[0],
        b = m[4],
        c = m[8],
        e = m[1],
        f = m[5],
        g = m[9],
        h = m[2],
        i = m[6],
        j = m[10],
        det = a * (f * j - g * i) - b * (e * j - g * h) + c * (e * i - f * h);
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw Error('Invalid foot matrix');
      const point = new Float64Array([
        ((b * g - c * f) * d) / det,
        ((c * e - a * g) * d) / det,
        ((a * f - b * e) * d) / det,
      ]);
      bones.set(side + 'ToeBase', {id: foot.id, point});
    }
  const entries = links.map((pair) => {
    if (!Array.isArray(pair) || pair.length < 2) throw Error('Invalid ragdoll link');
    const bone = bones.get(pair[0]),
      tip = bones.get(pair[1]);
    if (!bone || !tip) throw Error('Missing ragdoll bone ' + pair[0]);
    return {bone, tip};
  });
  const owners = new Map(entries.map((e, i) => [e.bone.id, i]));
  if (owners.size !== entries.length) throw Error('Repeated ragdoll bone');
  const parents = entries.map((e) => {
    let p = sk.nodes[e.bone.id].parent,
      guard = 0;
    while (p !== -1 && !owners.has(p)) {
      if (!sk.nodes[p] || ++guard > sk.nodes.length) throw Error('Invalid ragdoll ancestors');
      p = sk.nodes[p].parent;
    }
    return p === -1 ? -1 : owners.get(p);
  });
  return {bones, entries, parents};
}
