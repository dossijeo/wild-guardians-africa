import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {createRecoverySurface} from './physics-recovery-surface.mjs';
import {createRescueCrouch} from './physics-rescue-crouch.mjs';
import {createRescueLimbs} from './physics-rescue-limbs.mjs';

const smooth = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
export function createAnimalRescue({prepared, links, restWorld, standing, fallen, modelRoot, surface}) {
  const asset = prepared?.asset,
    nodes = asset?.skeleton?.nodes;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(standing) ||
    !Array.isArray(fallen) ||
    standing.length !== nodes.length ||
    fallen.length !== nodes.length ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16 ||
    typeof surface !== 'function'
  )
    throw TypeError('Invalid rescue input');
  const root = modelRoot.slice(),
    local = standing.map((m) => m.slice()),
    world = nodes.map(() => new Float64Array(16));
  const palettes = createPhysicsPalette(asset).palettes,
    frame = {local, world, palettes};
  const ctx = createRecoverySurface(prepared, surface);
  ctx.bind(frame, root);
  ctx.refreshWorld();
  const standingWorld = world.map((m) => m.slice());
  for (let i = 0; i < local.length; i++) local[i].set(fallen[i]);
  ctx.refreshWorld();
  const fallenWorld = world.map((m) => m.slice());
  for (let i = 0; i < local.length; i++) local[i].set(standing[i]);
  ctx.refreshWorld();
  const {bones, entries} = buildRagdollLinks(asset, links, restWorld);
  const crouch = createRescueCrouch({
    ctx,
    bones,
    entries,
    asset,
    standing,
    fallen,
    standingWorld,
    fallenWorld,
    modelRoot: root,
  });
  const limbs = createRescueLimbs({ctx, prepared, bones, modelRoot: root, standingWorld, fallenWorld});
  const result = {local, world, palettes, lift: 0};
  return {
    duration: 1.9,
    sample(age, sampleRoot = root) {
      if (
        !Number.isFinite(age) ||
        age < 0 ||
        !(sampleRoot instanceof Float64Array) ||
        sampleRoot.length !== 16
      )
        throw TypeError('Invalid rescue sample');
      for (let i = 0; i < 16; i++) if (root[i] !== sampleRoot[i]) throw Error('Rescue root changed');
      for (let i = 0; i < local.length; i++) local[i].set(standing[i]);
      const t = Math.min(1, age / 1.9),
        brace = smooth(t / 0.42),
        rise = smooth((t - 0.42) / 0.58);
      crouch(t, brace, rise);
      limbs(t, brace);
      ctx.refreshPalette();
      const clearance = ctx.clearance();
      result.lift = Number.isFinite(clearance) ? Math.max(0, 0.01 - clearance) : 0;
      if (result.lift > 0) ctx.lift(result.lift);
      return result;
    },
  };
}
