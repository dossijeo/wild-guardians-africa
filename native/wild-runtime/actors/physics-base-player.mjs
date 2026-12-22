import {createAnimalRoot} from './physics-base-root.mjs';
import {createWalkPlayer} from './physics-walk-player.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {createGrounding} from './physics-ground-lift.mjs';
import {createTerrainSupport} from './physics-support-lift.mjs';

// A reusable presentation instance for ordinary animals, not physical impacts.
// Result and buffers are borrowed until the next sample on this instance.
export function createAnimalBase(prepared) {
  const {asset, species, resolve, clips, ground, feet} = prepared ?? {};
  if (
    !asset ||
    typeof species !== 'string' ||
    !species ||
    typeof resolve !== 'function' ||
    !(clips instanceof Map) ||
    !Array.isArray(asset.skeleton?.order) ||
    !Array.isArray(ground) ||
    !Array.isArray(feet)
  )
    throw new TypeError('Invalid prepared animal base');
  const parent = createAnimalRoot();
  const player = createWalkPlayer(asset, species);
  const skin = createPhysicsPalette(asset);
  const grounding = createGrounding(asset, ground);
  const support = createTerrainSupport(asset, feet);
  const result = {
    pose: {},
    root: parent.root,
    world: player.world,
    local: player.local,
    palettes: skin.palettes,
    groundLift: 0,
    terrainLift: 0,
  };
  // Affine left multiplication by world-space Y translation. Root stays unchanged.
  function elevate(world, palettes, dy) {
    if (!Number.isFinite(dy)) throw new RangeError('Nonfinite animal lift');
    if (dy === 0) return;
    for (let i = 0; i < asset.skeleton.order.length; i++) world[asset.skeleton.order[i]][13] += dy;
    for (let s = 0; s < palettes.length; s++)
      for (let p = 13; p < palettes[s].length; p += 16) palettes[s][p] += dy;
  }
  function sample(animal, elapsed, surface) {
    if (
      !animal ||
      animal.species !== species ||
      animal.status === 'gone' ||
      animal.magicDown ||
      animal.fallRemaining > 0 ||
      animal.recovery ||
      animal.recoveryExitRemaining > 0 ||
      animal.magicImpact ||
      !Number.isFinite(elapsed) ||
      elapsed < 0 ||
      typeof surface !== 'function'
    )
      throw new TypeError('Expected an ordinary active animal and terrain');
    const pose = resolve(animal, elapsed, result.pose),
      clip = clips.get(pose?.name);
    if (!clip) throw new RangeError(`Missing animal clip: ${pose?.name}`);
    parent.update(animal, surface);
    const world = player.sample(clip, pose.time, parent.root);
    const palettes = skin.update(world);
    const groundLift = grounding.lift(palettes, parent.inverse, 1);
    elevate(world, palettes, groundLift);
    const terrainLift = support.lift(palettes, surface);
    elevate(world, palettes, terrainLift);
    result.pose = pose;
    result.groundLift = groundLift;
    result.terrainLift = terrainLift;
    return result;
  }
  return {sample};
}
