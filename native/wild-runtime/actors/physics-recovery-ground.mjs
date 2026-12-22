import {createAnimalRecovery} from './physics-recovery-player.mjs';
import {createRecoverySurface} from './physics-recovery-surface.mjs';
import {createRecoveryCloth} from './physics-recovery-cloth.mjs';
import {createSolidRecovery} from './physics-contact-driver.mjs';

const smooth = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
export function createGroundedRecovery(prepared, clip, standing, fallen, surface, contacts = null) {
  if (typeof surface !== 'function') throw TypeError('Recovery requires terrain');
  const player = createAnimalRecovery(prepared.asset, clip, standing, fallen),
    ctx = createRecoverySurface(prepared, surface),
    cloth = createRecoveryCloth(prepared, ctx);
  const rootCopy = new Float64Array(16),
    up = new Float64Array([0, 1, 0]),
    normal = new Float64Array(3);
  let bound = false,
    entryClearance = Infinity;
  if (
    contacts &&
    (!contacts.reference ||
      !Array.isArray(contacts.solids) ||
      (contacts.peers !== undefined && !Array.isArray(contacts.peers)))
  )
    throw TypeError('Invalid recovery contacts');
  const solid = contacts ? createSolidRecovery(prepared, contacts.reference) : null;
  const result = {
    world: null,
    local: null,
    palettes: null,
    lift: 0,
    horizontalCorrection: {x: 0, y: 0, z: 0},
    unresolved: 0,
  };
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
      let frame = player.sample(age, modelRoot);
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
      result.horizontalCorrection.x = result.horizontalCorrection.y = result.horizontalCorrection.z = 0;
      result.unresolved = 0;
      if (t > 0) {
        if (cloth.count) {
          const body = ctx.clearance(cloth.excluded);
          if (Number.isFinite(body)) ctx.lift((0.01 - body) * entry * (1 - exit));
          cloth.resolve(entry * (1 - exit));
        }
        const supportBlend = entryClearance < 0 ? smooth(t / Math.min(0.15, 0.65)) : entry;
        const target = Number.isFinite(entryClearance)
          ? entryClearance * (1 - supportBlend) + 0.01 * supportBlend
          : 0.01;
        // A pose above the other animal can overlap it after settling.
        // On slopes, measure again under the corrected horizontal position.
        const predicted = contacts?.peers?.length ? ctx.clearance() : NaN;
        if (solid) {
          const resolved = solid.apply(
            frame,
            modelRoot,
            contacts.solids,
            contacts.peers ?? null,
            Number.isFinite(predicted) ? target - predicted : 0,
          );
          frame = resolved.frame;
          result.horizontalCorrection.x = resolved.shift.x;
          result.horizontalCorrection.y = resolved.shift.y;
          result.horizontalCorrection.z = resolved.shift.z;
          result.unresolved = resolved.unresolved;
          ctx.bind(frame, modelRoot);
        }
        const clearance =
          Number.isFinite(predicted) && !result.horizontalCorrection.x && !result.horizontalCorrection.z
            ? predicted
            : ctx.clearance();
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
