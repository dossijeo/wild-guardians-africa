// Once per asset: same ordered foot extrema as animalFootSamples, without Three.
export function buildFootSamples(asset, samples) {
  const meshes = asset?.meshes,
    nodes = asset?.skeleton?.nodes,
    skins = asset?.skeleton?.skins;
  if (
    !Array.isArray(meshes) ||
    !Array.isArray(nodes) ||
    !Array.isArray(skins) ||
    !Array.isArray(samples) ||
    samples.length !== meshes.length
  )
    throw TypeError('Invalid support asset or samples');
  const result = [];
  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m],
      candidates = samples[m],
      pos = mesh?.positions,
      joints = mesh?.joints,
      weights = mesh?.weights,
      skin = skins[mesh?.skin];
    if (
      !(candidates instanceof Uint32Array) ||
      !(pos instanceof Float32Array) ||
      !ArrayBuffer.isView(joints) ||
      !(weights instanceof Float32Array) ||
      pos.length % 3 ||
      joints.length !== (pos.length / 3) * 4 ||
      weights.length !== joints.length ||
      !Array.isArray(skin?.joints)
    )
      throw TypeError('Invalid foot mesh');
    const groups = new Map();
    for (let n = 0; n < candidates.length; n++) {
      const index = candidates[n];
      if (index >= pos.length / 3) throw RangeError('Foot sample outside mesh');
      const o = index * 4;
      let foot = 0,
        best = 0;
      for (let k = 0; k < 4; k++) {
        const j = joints[o + k],
          w = weights[o + k];
        if (!Number.isInteger(j) || j < 0 || j >= skin.joints.length || !Number.isFinite(w))
          throw Error('Invalid skin influence');
        const bone = nodes[skin.joints[j]];
        if (!bone || typeof bone.name !== 'string') throw Error('Invalid skin bone');
        if (/(?:Foot|ToeBase)$/.test(bone.name)) foot += w;
        if (k && w > weights[o + best]) best = k;
      }
      if (!(foot > 0.5)) continue;
      const bone = skin.joints[joints[o + best]];
      let extrema = groups.get(bone);
      if (!extrema) {
        extrema = Array.from({length: 9}, () => ({score: -Infinity, sample: -1}));
        groups.set(bone, extrema);
      }
      const px = pos[index * 3],
        py = pos[index * 3 + 1],
        pz = pos[index * 3 + 2];
      if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz))
        throw Error('Invalid position');
      let slot = 0;
      for (let x = -1; x <= 1; x++)
        for (let z = -1; z <= 1; z++) {
          const score = x * px - py + z * pz,
            e = extrema[slot++];
          if (score > e.score) {
            e.score = score;
            e.sample = n;
          }
        }
    }
    // Set of candidate identities mirrors Set<sample> in the original implementation.
    const chosen = new Set();
    for (const extrema of groups.values()) for (const e of extrema) if (e.sample >= 0) chosen.add(e.sample);
    result.push(Uint32Array.from(chosen, (n) => candidates[n]));
  }
  return result;
}
