export function buildGroundSamples(asset) {
  if (
    !Array.isArray(asset?.meshes) ||
    !Array.isArray(asset?.skeleton?.nodes) ||
    !Array.isArray(asset?.skeleton?.skins)
  )
    throw TypeError('Invalid physics asset');
  return asset.meshes.map((mesh) => {
    const {positions: p, joints, weights, skin} = mesh,
      selected = [],
      s = asset.skeleton.skins[skin];
    if (
      !(p instanceof Float32Array) ||
      p.length % 3 ||
      !ArrayBuffer.isView(joints) ||
      !(weights instanceof Float32Array) ||
      joints.length !== (p.length / 3) * 4 ||
      weights.length !== joints.length ||
      !s
    )
      throw TypeError('Invalid ground mesh');
    for (let i = 0; i < p.length / 3; i += 2) {
      if (p[i * 3 + 1] >= 0.45) continue;
      let flexible = false;
      for (let k = 0; k < 4; k++)
        if (weights[i * 4 + k] > 0.01) {
          const node = s.joints[joints[i * 4 + k]];
          if (!asset.skeleton.nodes[node]) throw RangeError('Invalid ground joint');
          if (/^(Tail_|ClothRear_)/.test(asset.skeleton.nodes[node].name)) {
            flexible = true;
            break;
          }
        }
      if (!flexible) selected.push(i);
    }
    return Uint32Array.from(selected);
  });
}
