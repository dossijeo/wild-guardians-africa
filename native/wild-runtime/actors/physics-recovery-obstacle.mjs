import {multiply} from './actor-rig.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {createSolidEnvelope} from './physics-solid-envelope.mjs';

// Deterministic lateral obstacle for recovery comparisons only.
export function createRecoveryObstacle({asset, prepared, standing, modelRoot, entryHip}) {
  const sk = asset?.skeleton,
    nodes = sk?.nodes;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(sk.order) ||
    !Array.isArray(sk.skins) ||
    !Array.isArray(standing) ||
    standing.length !== nodes.length ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16 ||
    prepared?.asset !== asset
  )
    throw new TypeError('Invalid recovery obstacle input');
  for (let k = 0; k < 16; k++) if (!Number.isFinite(modelRoot[k])) throw new RangeError('Invalid root');
  const world = nodes.map(() => new Float64Array(16));
  for (const id of sk.order) {
    const m = standing[id];
    if (!(m instanceof Float64Array) || m.length !== 16) throw new TypeError('Invalid standing pose');
    for (let k = 0; k < 16; k++) if (!Number.isFinite(m[k])) throw new RangeError('Invalid standing pose');
    const parent = nodes[id].parent;
    multiply(world[id], parent < 0 ? modelRoot : world[parent], m);
  }
  const joints = new Set(sk.skins.flatMap((s) => s.joints));
  let hip = -1;
  for (const id of sk.order)
    if (joints.has(id) && nodes[id].name.replace(/^mixamorig[:_]?/, '') === 'Hips') hip = id;
  if (hip < 0) throw new Error('Recovery skeleton lacks Hips');
  const palette = createPhysicsPalette(asset),
    frame = {world, local: standing, palettes: palette.update(world)};
  const box = createSolidEnvelope(prepared).sample(frame, true),
    h = world[hip];
  const reference = entryHip ?? {x: h[12], y: h[13], z: h[14]};
  const right = box.max.x - reference.x >= reference.x - box.min.x;
  // Stay outside the reference even if the body is narrower than 30 cm.
  const far = right ? box.max.x : box.min.x;
  const penetration = Math.min(0.15, Math.abs(far - reference.x) * 0.5);
  if (!(penetration > 0)) throw new Error('Cannot place lateral recovery obstacle');
  const solid = {
    min: {x: right ? far - penetration : far - 1, y: box.min.y - 1, z: box.min.z - 1},
    max: {x: right ? far + 1 : far + penetration, y: box.max.y + 1, z: box.max.z + 1},
  };
  return {reference, solids: [solid]};
}
