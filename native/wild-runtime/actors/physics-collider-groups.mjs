import {samplePhysicsPoint} from './physics-points.mjs';

export function createColliderGroups(prepared, entries) {
  const {asset, contacts, species} = prepared,
    nodes = asset?.skeleton?.nodes,
    skins = asset?.skeleton?.skins;
  if (
    !Array.isArray(entries) ||
    entries.length !== 14 ||
    !Array.isArray(nodes) ||
    !Array.isArray(skins) ||
    contacts.length !== asset.meshes.length
  )
    throw TypeError('Invalid collider inputs');
  const owners = new Map(entries.map((e, i) => [e.bone.id, i]));
  const mappings = asset.meshes.map((mesh) =>
    skins[mesh.skin].joints.map((id) => {
      let p = id,
        guard = 0;
      while (p !== -1 && !owners.has(p)) {
        if (!nodes[p] || ++guard > nodes.length) throw Error('Invalid collider hierarchy');
        p = nodes[p].parent;
      }
      return owners.get(p);
    }),
  );
  const point = new Float64Array(3),
    stride = ['hyena', 'rhino', 'warthog'].includes(species) ? 1 : 2;
  return function collect(frames, palettes, cached, refit) {
    if (
      !Array.isArray(frames) ||
      frames.length !== 14 ||
      !Array.isArray(palettes) ||
      (cached !== null && !Array.isArray(cached))
    )
      throw TypeError('Invalid collider frame');

    // Count before allocating. A byte encodes the owner and any shared head/neck contact.
    const sizes = new Uint32Array(14);
    const plan = asset.meshes.map((mesh, m) => {
      const count = mesh.positions.length / 3,
        rep = contacts[m].representatives;
      const use = refit ? null : (cached?.[m] ?? null);
      const codes = new Uint8Array(use ? use.length : Math.ceil(count / stride));
      for (let p = 0; p < codes.length; p++) {
        const index = use ? use[p] : p * stride;
        if (!Number.isInteger(index) || index < 0 || index >= count)
          throw RangeError('Invalid collider sample');
        if (rep[index] < 0) continue;
        let best = 0;
        for (let k = 1; k < 4; k++)
          if (mesh.weights[index * 4 + k] > mesh.weights[index * 4 + best]) best = k;
        const primary = mappings[m][mesh.joints[index * 4 + best]];
        if (primary === undefined) continue;

        let secondary;
        if (primary === 2 || primary === 3)
          for (let k = 0; k < 4; k++) {
            const owner = mappings[m][mesh.joints[index * 4 + k]];
            if (owner !== primary && (owner === 2 || owner === 3) && mesh.weights[index * 4 + k] >= 0.25)
              secondary = owner;
          }

        codes[p] = primary + 1;
        sizes[primary]++;
        if (secondary !== undefined) {
          codes[p] |= (secondary + 1) << 4;
          sizes[secondary]++;
        }
      }
      return {codes, use};
    });
    const groups = Array.from(sizes, (n) => ({
      count: 0,
      xyz: new Float64Array(3 * n),
      mesh: new Uint32Array(n),
      index: new Uint32Array(n),
    }));
    function push(owner, world, m, index, prior) {
      const g = groups[owner],
        slot = g.count++,
        offset = slot * 3;
      g.mesh[slot] = m;
      g.index[slot] = index;
      if (prior >= 0) {
        // Repeated seams retain their statistical weight and the original traversal order.
        for (let k = 0; k < 3; k++) g.xyz[offset + k] = g.xyz[3 * prior + k];
        return slot;
      }
      const f = frames[owner],
        x = world[0] - f.x,
        y = world[1] - f.y,
        z = world[2] - f.z,
        qx = f.qx,
        qy = f.qy,
        qz = f.qz,
        qw = f.qw;
      const tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      g.xyz[offset] = x + qw * tx + qy * tz - qz * ty;
      g.xyz[offset + 1] = y + qw * ty + qz * tx - qx * tz;
      g.xyz[offset + 2] = z + qw * tz + qx * ty - qy * tx;
      return slot;
    }
    for (let m = 0; m < asset.meshes.length; m++) {
      const mesh = asset.meshes[m],
        {codes, use} = plan[m],
        rep = contacts[m].representatives;
      // The first sampled seam can differ from its representative when stride is two.
      const first = refit ? new Uint32Array(rep.length) : null;
      let shared = null;
      for (let p = 0; p < codes.length; p++) {
        const code = codes[p];
        if (!code) continue;
        const index = use ? use[p] : p * stride,
          r = rep[index];
        const prior = first ? first[r] - 1 : -1;
        if (prior < 0) samplePhysicsPoint(mesh, palettes[mesh.skin], index, point);
        const slot = push((code & 15) - 1, point, m, index, prior);
        if (first && prior < 0) first[r] = slot + 1;
        if (code >> 4) {
          if (refit && !shared) shared = new Uint32Array(rep.length);
          const other = push((code >> 4) - 1, point, m, index, shared ? shared[r] - 1 : -1);
          if (shared && prior < 0) shared[r] = other + 1;
        }
      }
    }
    return groups;
  };
}
