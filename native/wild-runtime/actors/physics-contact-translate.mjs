import {multiply} from './actor-rig.mjs';
import {inversePoint} from './physics-body-math.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';

// Instance owns its result; input frame and root stay untouched.
export function createHipTranslation(asset) {
  const sk = asset?.skeleton,
    nodes = sk?.nodes,
    order = sk?.order,
    skins = sk?.skins;
  if (!Array.isArray(nodes) || !Array.isArray(order) || !Array.isArray(skins))
    throw TypeError('Invalid physics skeleton');
  const jointSet = new Set();
  for (const skin of skins) for (const id of skin.joints) jointSet.add(id);
  const hips = order.filter(
    (id) => jointSet.has(id) && /^(mixamorig[:_]?)?Hips$/.test(nodes[id]?.name ?? ''),
  );
  if (hips.length !== 1) throw Error('Missing unique Hips');
  const hip = hips[0],
    local = nodes.map(() => new Float64Array(16)),
    world = nodes.map(() => new Float64Array(16)),
    palette = createPhysicsPalette(asset),
    point = new Float64Array(3),
    result = {local, world, palettes: palette.palettes};
  const owned = new Set([...local, ...world, ...palette.palettes].map((m) => m.buffer));
  function apply(frame, root, shift) {
    if (
      !Array.isArray(frame?.local) ||
      frame.local.length !== nodes.length ||
      !(root instanceof Float64Array) ||
      root.length !== 16 ||
      !shift ||
      !Number.isFinite(shift.x) ||
      !Number.isFinite(shift.y) ||
      !Number.isFinite(shift.z)
    )
      throw TypeError('Invalid hip translation');
    if (owned.has(root.buffer)) throw TypeError('Aliased output');
    for (let k = 0; k < 16; k++) if (!Number.isFinite(root[k])) throw RangeError('Nonfinite root');
    for (let i = 0; i < nodes.length; i++) {
      const m = frame.local[i];
      if (!(m instanceof Float64Array) || m.length !== 16) throw TypeError('Invalid local matrix');
      for (let k = 0; k < 16; k++) if (!Number.isFinite(m[k])) throw RangeError('Nonfinite local matrix');
      if (owned.has(m.buffer)) throw TypeError('Aliased output');
    }
    for (let i = 0; i < nodes.length; i++) local[i].set(frame.local[i]);
    for (const id of order) {
      const p = nodes[id].parent,
        parent = p < 0 ? root : world[p],
        current = world[id];
      multiply(current, parent, local[id]);
      if (id === hip && (shift.x || shift.y || shift.z)) {
        current[12] += shift.x;
        current[13] += shift.y;
        current[14] += shift.z;
        inversePoint(parent, current[12], current[13], current[14], point);
        local[id][12] = point[0];
        local[id][13] = point[1];
        local[id][14] = point[2];
      }
    }
    palette.update(world);
    return result;
  }
  return {apply};
}
