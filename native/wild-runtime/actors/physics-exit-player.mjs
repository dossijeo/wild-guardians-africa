import {multiply} from './actor-rig.mjs';
import {readRotation, blendRotation, setRotation} from './physics-body-math.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {createExitHip} from './physics-exit-hip.mjs';

export function createRecoveryExit(asset, finalFrame, at, duration = 0.3) {
  const sk = asset?.skeleton,
    nodes = sk?.nodes;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(sk.order) ||
    !Array.isArray(sk.skins) ||
    !Array.isArray(finalFrame?.local) ||
    !Array.isArray(finalFrame?.world) ||
    !Number.isFinite(at) ||
    !Number.isFinite(duration) ||
    duration <= 0
  )
    throw TypeError('Invalid recovery exit');
  const bones = new Set(sk.skins.flatMap((s) => s.joints)),
    hip = sk.order.find((i) => bones.has(i) && /^(mixamorig[:_]?)?Hips$/.test(nodes[i].name));
  if (hip === undefined) throw Error('Recovery exit lacks Hips');
  const local = nodes.map(() => new Float64Array(16)),
    world = nodes.map(() => new Float64Array(16));
  // Save only quaternion and translation. Hips blend in world space below.
  const initial = nodes.map((_, i) => {
    if (!bones.has(i) || i === hip) return null;
    const m = finalFrame.local[i],
      pose = readRotation(m, new Float64Array(7));
    for (let k = 0; k < 3; k++) pose[k + 4] = m[k + 12];
    return pose;
  });
  const applyHip = createExitHip(finalFrame.world[hip]),
    palette = createPhysicsPalette(asset),
    q = new Float64Array(4),
    mixed = new Float64Array(4);
  const result = {local, world, palettes: palette.palettes, done: false};
  return {
    sample(now, nativeFrame, root) {
      if (
        !Number.isFinite(now) ||
        !Array.isArray(nativeFrame?.local) ||
        !Array.isArray(nativeFrame?.world) ||
        nativeFrame.local.length !== nodes.length ||
        nativeFrame.world.length !== nodes.length ||
        !(root instanceof Float64Array) ||
        root.length !== 16 ||
        !root.every(Number.isFinite)
      )
        throw TypeError('Invalid exit sample');
      const t = Math.max(0, Math.min(1, (now - at) / duration)),
        weight = t * t * (3 - 2 * t);
      result.done = t >= 1;
      for (let i = 0; i < nodes.length; i++) {
        local[i].set(nativeFrame.local[i]);
        if (!result.done && initial[i]) {
          readRotation(nativeFrame.local[i], q);
          blendRotation(initial[i], q, weight, mixed);
          setRotation(local[i], mixed);
          for (let k = 12; k < 15; k++)
            local[i][k] = initial[i][k - 8] + (nativeFrame.local[i][k] - initial[i][k - 8]) * weight;
        }
      }
      for (const id of sk.order) {
        const parent = nodes[id].parent,
          parentWorld = parent < 0 ? root : world[parent];
        if (id === hip && !result.done) applyHip(local[id], nativeFrame.world[id], parentWorld, weight);
        multiply(world[id], parentWorld, local[id]);
      }
      palette.update(world);
      return result;
    },
  };
}
