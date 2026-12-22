export function buildSupportSamples(asset, contacts) {
  if (!Array.isArray(asset?.meshes) || !Array.isArray(contacts) || contacts.length !== asset.meshes.length)
    throw TypeError('Invalid support inputs');
  const directions = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) directions.push([x, y, z]);
  const head = Array.from({length: 96}, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 96,
      r = Math.sqrt(1 - y * y),
      a = i * 2.399963229728653;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  return asset.meshes.map((mesh, m) => {
    const {positions: p, joints, weights, skin} = mesh,
      rep = contacts[m]?.representatives,
      s = asset.skeleton.skins[skin],
      count = p.length / 3;
    if (
      !(p instanceof Float32Array) ||
      !Number.isInteger(count) ||
      !ArrayBuffer.isView(joints) ||
      !(weights instanceof Float32Array) ||
      joints.length !== count * 4 ||
      weights.length !== count * 4 ||
      !(rep instanceof Int32Array) ||
      rep.length !== count ||
      !s
    )
      throw TypeError('Invalid support mesh');
    const groups = new Map(),
      chosen = new Set();
    for (let i = 0; i < count; i++) {
      if (rep[i] === -1) continue;
      let dominant = 0;
      for (let k = 1; k < 4; k++) if (weights[4 * i + k] > weights[4 * i + dominant]) dominant = k;
      const joint = joints[4 * i + dominant],
        node = s.joints[joint];
      if (!asset.skeleton.nodes[node]) throw RangeError('Invalid support joint');
      let group = groups.get(joint);
      if (!group) {
        const ds = /head|jaw/i.test(asset.skeleton.nodes[node].name) ? directions.concat(head) : directions;
        group = ds.map((d) => ({d, score: -Infinity, index: 0}));
        groups.set(joint, group);
      }
      for (const g of group) {
        const score = p[3 * i] * g.d[0] + p[3 * i + 1] * g.d[1] + p[3 * i + 2] * g.d[2];
        if (score > g.score) {
          g.score = score;
          g.index = i;
        }
      }
    }
    for (const group of groups.values()) for (const item of group) chosen.add(item.index);
    for (let i = 0; i < count; i += Math.max(1, Math.ceil(count / 240))) chosen.add(i);
    return Uint32Array.from([...chosen].filter((i) => rep[i] !== -1));
  });
}
