// Cloth contact grouping is compiled once. ctx owns pose refresh and rotations.
export function createRecoveryCloth(prepared, ctx) {
  const asset = prepared?.asset,
    meshes = asset?.meshes,
    skeleton = asset?.skeleton,
    nodes = skeleton?.nodes,
    skins = skeleton?.skins,
    order = skeleton?.order,
    samples = prepared?.samples;
  if (
    !Array.isArray(meshes) ||
    !Array.isArray(nodes) ||
    !Array.isArray(skins) ||
    !Array.isArray(order) ||
    !Array.isArray(samples) ||
    samples.length !== meshes.length ||
    !ctx ||
    typeof ctx.point !== 'function' ||
    typeof ctx.rotate !== 'function' ||
    typeof ctx.surface !== 'function'
  )
    throw TypeError('Invalid recovery cloth context');
  const bones = new Set();
  for (const skin of skins) for (const id of skin.joints) bones.add(id);
  // Binding traverses bones into a Map keyed by normalized name; replacement
  // keeps the insertion position for repeated names, as Map.set does.
  const named = new Map();
  for (const id of order)
    if (bones.has(id)) {
      const name = nodes[id]?.name;
      if (typeof name !== 'string') throw Error('Invalid bone name');
      named.set(name.replace(/^mixamorig[:_]?/, ''), id);
    }
  const entries = [],
    byId = new Map();
  for (const [name, id] of named)
    if (/^ClothRear_.*_0[1-3]$/.test(name)) {
      const e = {id, samples: []};
      entries.push(e);
      byId.set(id, e);
    }
  const excluded = meshes.map(() => new Set());
  let count = 0;
  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m],
      indices = samples[m],
      skin = skins[mesh?.skin];
    if (
      !(indices instanceof Uint32Array) ||
      !skin ||
      !Array.isArray(skin.joints) ||
      !mesh.joints ||
      !mesh.weights ||
      !mesh.positions
    )
      throw TypeError('Invalid cloth mesh');
    for (let n = 0; n < indices.length; n++) {
      const index = indices[n],
        o = index * 4;
      if (index >= mesh.positions.length / 3 || o + 3 >= mesh.weights.length || o + 3 >= mesh.joints.length)
        throw RangeError('Cloth index outside mesh');
      let best = 0;
      for (let k = 1; k < 4; k++) if (mesh.weights[o + k] > mesh.weights[o + best]) best = k;
      const joint = mesh.joints[o + best];
      if (!Number.isSafeInteger(joint) || joint < 0 || joint >= skin.joints.length)
        throw RangeError('Invalid cloth joint');
      let bone = skin.joints[joint],
        steps = 0,
        belongs = false;
      while (bone >= 0 && bones.has(bone)) {
        if (++steps > nodes.length) throw Error('Cyclic bone hierarchy');
        const e = byId.get(bone);
        if (e) {
          e.samples.push({mesh: m, index});
          belongs = true;
        }
        bone = nodes[bone]?.parent ?? -1;
      }
      if (belongs && !excluded[m].has(index)) {
        excluded[m].add(index);
        count++;
      }
    }
  }
  const point = new Float64Array(3),
    lowest = new Float64Array(3),
    direction = new Float64Array(3),
    wanted = new Float64Array(3);
  function resolve(weight) {
    if (!Number.isFinite(weight)) throw TypeError('Invalid cloth weight');
    if (weight <= 0) return;
    for (let pass = 0; pass < 2; pass++)
      for (const entry of entries) {
        let penetration = 0;
        for (const sample of entry.samples) {
          ctx.point(sample.mesh, sample.index, point);
          const ground = ctx.surface(point[0], point[2]);
          if (!Number.isFinite(ground)) throw Error('Invalid terrain height');
          const depth = ground + 0.015 - point[1];
          if (depth > penetration) {
            penetration = depth;
            lowest.set(point);
          }
        }
        if (penetration <= 0) continue;
        const world = ctx.frame?.world?.[entry.id];
        if (!(world instanceof Float64Array) || world.length !== 16)
          throw Error('Missing cloth world matrix');
        direction[0] = lowest[0] - world[12];
        direction[1] = lowest[1] - world[13];
        direction[2] = lowest[2] - world[14];
        const length = Math.hypot(direction[0], direction[1], direction[2]);
        if (length < 1e-5) continue;
        const horizontal = Math.hypot(direction[0], direction[2]),
          vertical = Math.min(0.98, Math.max(-0.98, (direction[1] + penetration) / length)),
          radial = Math.sqrt(1 - vertical * vertical);
        wanted[0] = (horizontal > 1e-6 ? direction[0] / horizontal : 1) * radial;
        wanted[1] = vertical;
        wanted[2] = (horizontal > 1e-6 ? direction[2] / horizontal : 0) * radial;
        direction[0] /= length;
        direction[1] /= length;
        direction[2] /= length;
        ctx.rotate(entry.id, direction, wanted, weight, 0.6);
      }
  }
  return {count, excluded, resolve};
}
