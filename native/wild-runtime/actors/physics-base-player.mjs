import {createAnimalRoot} from './physics-base-root.mjs';
import {createWalkPlayer} from './physics-walk-player.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {createGrounding} from './physics-ground-lift.mjs';
import {createTerrainSupport} from './physics-support-lift.mjs';
import {sampleImpactResponse} from './physics-impact-response.mjs';
import {createImpactMotion} from './physics-impact-motion.mjs';
import {multiply} from './actor-rig.mjs';

// One instance per animal. Supplying attack profiles enables non-knockdown reactions.
// Result and buffers are borrowed until the next sample on this instance.
export function createAnimalBase(prepared, {profiles} = {}) {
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
  const impact = profiles ? createImpactMotion(asset) : null;
  const impactLocal = profiles ? player.local.map(() => new Float64Array(16)) : null;
  const model = new Float64Array(16),
    modelRoot = new Float64Array(16);
  const response = {pitch: 0, roll: 0, yaw: 0, blend: 0};
  let capturedAt;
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
      !Number.isFinite(elapsed) ||
      elapsed < 0 ||
      typeof surface !== 'function'
    )
      throw new TypeError('Expected an ordinary active animal and terrain');
    if (animal.magicImpact && !profiles) throw new Error('Impact profiles required');
    const reaction = animal.magicImpact ? sampleImpactResponse(animal, elapsed, profiles, response) : null;
    const hitId = animal.magicImpact?.at ?? animal.magicImpact?.impactAt;
    if (reaction && capturedAt !== hitId) {
      // Capture the previous unmodified player pose before sampling this hit.
      impact.capture(player.local);
      capturedAt = hitId;
    }
    const pose = resolve(animal, elapsed, result.pose),
      clip = clips.get(pose?.name);
    if (!clip) throw new RangeError(`Missing animal clip: ${pose?.name}`);
    parent.update(animal, surface);
    const world = player.sample(clip, pose.time, parent.root);
    const palettes = skin.update(world);
    const groundLift = grounding.lift(palettes, parent.inverse, 1);
    if (reaction) {
      for (let i = 0; i < impactLocal.length; i++) impactLocal[i].set(player.local[i]);
      model.fill(0);
      model[0] = model[5] = model[10] = model[15] = 1;
      model[13] = groundLift;
      impact.apply(impactLocal, reaction, model);
      multiply(modelRoot, parent.root, model);
      for (const id of asset.skeleton.order) {
        const node = asset.skeleton.nodes[id];
        multiply(world[id], node.parent < 0 ? modelRoot : world[node.parent], impactLocal[id]);
      }
      skin.update(world);
      result.local = impactLocal;
    } else {
      elevate(world, palettes, groundLift);
      result.local = player.local;
    }
    const terrainLift = support.lift(palettes, surface);
    elevate(world, palettes, terrainLift);
    result.pose = pose;
    result.groundLift = groundLift;
    result.terrainLift = terrainLift;
    return result;
  }
  return {sample};
}
