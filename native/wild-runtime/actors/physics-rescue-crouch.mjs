import {
  readRotation,
  multiplyRotation,
  blendRotation,
  setRotation,
  rotatePoint,
} from './physics-body-math.mjs';

// The caller resets the frame to standing before each application.
export function createRescueCrouch({
  ctx,
  bones,
  entries,
  asset,
  standing,
  fallen,
  standingWorld,
  fallenWorld,
  modelRoot,
}) {
  const nodes = asset?.skeleton?.nodes;
  if (
    !ctx?.frame ||
    !(bones instanceof Map) ||
    !Array.isArray(entries) ||
    entries.length !== 14 ||
    !Array.isArray(nodes) ||
    ![standing, fallen, standingWorld, fallenWorld].every(
      (v) => Array.isArray(v) && v.length === nodes.length,
    ) ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16
  )
    throw new TypeError('Invalid rescue crouch');
  const q1 = new Float64Array(4),
    q2 = new Float64Array(4),
    q3 = new Float64Array(4),
    q4 = new Float64Array(4),
    axis = new Float64Array(3);
  readRotation(modelRoot, q1);
  rotatePoint(q1, 1, 0, 0, axis);
  function axisAngle(x, y, z, angle, out) {
    const s = Math.sin(angle / 2);
    out[0] = x * s;
    out[1] = y * s;
    out[2] = z * s;
    out[3] = Math.cos(angle / 2);
  }
  function crouchRotation(id, name, angle, worldAxis) {
    const out = new Float64Array(4);
    readRotation(standing[id], out);
    if (!worldAxis) {
      axisAngle(name === 'z' ? 0 : 1, 0, name === 'z' ? 1 : 0, angle, q1);
      multiplyRotation(out, q1, q2);
      out.set(q2);
      return out;
    }
    const parent = nodes[id].parent;
    if (parent < 0) throw new Error('Missing crouch parent');
    readRotation(standingWorld[parent], q1);
    q2.set(q1);
    q2[0] *= -1;
    q2[1] *= -1;
    q2[2] *= -1;
    axisAngle(axis[0], axis[1], axis[2], angle, q3);
    multiplyRotation(q2, q3, q4);
    multiplyRotation(q4, q1, q2);
    multiplyRotation(q2, out, q4);
    out.set(q4);
    return out;
  }
  const moves = entries.map((entry, i) => {
    const id = entry.bone.id,
      name = nodes[id].name,
      standQ = new Float64Array(4),
      fallQ = new Float64Array(4);
    readRotation(standing[id], standQ);
    readRotation(fallen[id], fallQ);
    let crouchQ = standQ.slice();
    if (/UpLeg$/.test(name)) crouchQ = crouchRotation(id, 'x', -0.55, false);
    else if (/(?:Left|Right)Leg$/.test(name)) crouchQ = crouchRotation(id, 'x', 1.05, false);
    else if (/Spine$/.test(name)) crouchQ = crouchRotation(id, 'x', 1.3, true);
    else if (/ForeArm$/.test(name)) crouchQ = crouchRotation(id, 'x', -0.65, false);
    else if (/(?:Left|Right)Arm$/.test(name))
      crouchQ = crouchRotation(id, 'z', name.includes('Left') ? 0.3 : -0.3, false);
    const position = new Float64Array([standing[id][12], standing[id][13], standing[id][14]]);
    if (i === 0) position[1] -= Math.max(0.4, position[1]) * 0.6;
    return {id, standQ, fallQ, crouchQ, position};
  });
  const secondary = [];
  const seen = new Set();
  for (const [name, bone] of bones)
    if (/^ClothRear_.*_01$/.test(name) && !seen.has(bone.id)) {
      const id = bone.id,
        standQ = new Float64Array(4),
        fallWorldQ = new Float64Array(4);
      seen.add(id);
      readRotation(standing[id], standQ);
      readRotation(fallenWorld[id], fallWorldQ);
      secondary.push({
        id,
        standQ,
        fallWorldQ,
        crouchQ: crouchRotation(id, 'x', -1.2, true),
        crouchWorldQ: new Float64Array(4),
      });
    }
  const original = ctx.frame.local.map((m) => m.slice());
  try {
    for (const move of moves) {
      const m = ctx.frame.local[move.id];
      setRotation(m, move.crouchQ);
      for (let k = 0; k < 3; k++) m[12 + k] = move.position[k];
    }
    for (const item of secondary) setRotation(ctx.frame.local[item.id], item.crouchQ);
    ctx.refreshWorld();
    for (const item of secondary) readRotation(ctx.frame.world[item.id], item.crouchWorldQ);
  } finally {
    for (let i = 0; i < original.length; i++) ctx.frame.local[i].set(original[i]);
    ctx.refreshWorld();
  }
  return function applyCrouch(t, brace, rise) {
    if (![t, brace, rise].every(Number.isFinite)) throw new TypeError('Invalid crouch phase');
    for (const move of moves) {
      const m = ctx.frame.local[move.id],
        early = t < 0.42,
        blend = early ? brace : rise;
      blendRotation(early ? move.fallQ : move.crouchQ, early ? move.crouchQ : move.standQ, blend, q1);
      setRotation(m, q1);
      for (let k = 0; k < 3; k++) {
        const a = early ? fallen[move.id][12 + k] : move.position[k],
          b = early ? move.position[k] : standing[move.id][12 + k];
        m[12 + k] = a + (b - a) * blend;
      }
    }
    ctx.refreshWorld();
    for (const item of secondary) {
      if (t < 0.42) {
        blendRotation(item.fallWorldQ, item.crouchWorldQ, brace, q1);
        const parent = nodes[item.id].parent;
        if (parent < 0) throw new Error('Missing cloth parent');
        readRotation(ctx.frame.world[parent], q2);
        q2[0] *= -1;
        q2[1] *= -1;
        q2[2] *= -1;
        multiplyRotation(q2, q1, q3);
        setRotation(ctx.frame.local[item.id], q3);
      } else {
        blendRotation(item.standQ, item.crouchQ, 1 - rise, q1);
        setRotation(ctx.frame.local[item.id], q1);
      }
      ctx.refreshWorld(item.id);
    }
  };
}
