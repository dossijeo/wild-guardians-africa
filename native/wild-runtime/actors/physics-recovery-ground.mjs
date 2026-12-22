import {createAnimalRecovery} from './physics-recovery-player.mjs';
import {createRecoverySurface} from './physics-recovery-surface.mjs';
import {createRecoveryCloth} from './physics-recovery-cloth.mjs';

const smooth = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
export function createGroundedRecovery(prepared, clip, standing, fallen, surface) {
  if (typeof surface !== 'function') throw TypeError('Recovery requires terrain');
  const player = createAnimalRecovery(prepared.asset, clip, standing, fallen),
    ctx = createRecoverySurface(prepared, surface),
    cloth = createRecoveryCloth(prepared, ctx);
  const rootCopy = new Float64Array(16),
    up = new Float64Array([0, 1, 0]),
    normal = new Float64Array(3);
  let bound = false,
    entryClearance = Infinity;
  const result = {world: null, local: null, palettes: null, lift: 0};
  return {
    duration: player.duration,
    sample(age, modelRoot) {
      if (!Number.isFinite(age) || age < 0 || !(modelRoot instanceof Float64Array) || modelRoot.length !== 16)
        throw TypeError('Invalid grounded recovery sample');
      if (!bound) {
        rootCopy.set(modelRoot);
        ctx.bind(player.sample(0, modelRoot), modelRoot);
        entryClearance = ctx.clearance();
        bound = true;
      } else
        for (let i = 0; i < 16; i++) if (rootCopy[i] !== modelRoot[i]) throw Error('Recovery root changed');
      const frame = player.sample(age, modelRoot);
      ctx.bind(frame, modelRoot);
      const t = Math.min(age, player.duration),
        entry = smooth(t / 0.65),
        exit = smooth((t - 0.65 - 3.1) / 0.3),
        clipTime = Math.max(0, Math.min(1, (t - 0.65) / 3.1)) * clip.duration;
      const slopeWeight = entry * (1 - exit) * (1 - smooth((clipTime - 2) / 4));
      if (slopeWeight > 0) {
        const hip = frame.world[ctx.hip],
          x = hip[12],
          z = hip[14],
          r = 0.6,
          dx = (surface(x + r, z) - surface(x - r, z)) / (2 * r),
          dz = (surface(x, z + r) - surface(x, z - r)) / (2 * r),
          n = Math.hypot(dx, 1, dz);
        if (!Number.isFinite(n)) throw Error('Invalid terrain slope');
        normal[0] = -dx / n;
        normal[1] = 1 / n;
        normal[2] = -dz / n;
        ctx.rotate(ctx.hip, up, normal, slopeWeight, 0.35);
      }
      let correction = 0;
      if (t > 0) {
        if (cloth.count) {
          const body = ctx.clearance(cloth.excluded);
          if (Number.isFinite(body)) ctx.lift((0.01 - body) * entry * (1 - exit));
          cloth.resolve(entry * (1 - exit));
        }
        const clearance = ctx.clearance(),
          supportBlend = entryClearance < 0 ? smooth(t / Math.min(0.15, 0.65)) : entry;
        const target = Number.isFinite(entryClearance)
          ? entryClearance * (1 - supportBlend) + 0.01 * supportBlend
          : 0.01;
        if (Number.isFinite(clearance)) correction = target - clearance;
      }
      ctx.lift(correction);
      result.world = frame.world;
      result.local = frame.local;
      result.palettes = frame.palettes;
      result.lift = correction;
      return result;
    },
  };
}
