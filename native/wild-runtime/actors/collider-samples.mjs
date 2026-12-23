import {prepareAnimalBase} from './physics-base-source.mjs';
import {createPhysicsPlayer} from './physics-player.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {createRagdollCapture} from './physics-ragdoll-capture.mjs';
import {createColliderGroups} from './physics-collider-groups.mjs';
import {createColliderFit} from './physics-collider-fit.mjs';
import {fitColliderGroup} from './physics-collider-shape.mjs';

// Offline reference generated from real physics meshes in identity rest pose.
export function colliderSamples(asset, species, config, ref) {
  const links = ref?.RAGDOLL_LINKS;
  if (
    !asset ||
    !config?.animals?.[species] ||
    !ref?.ACTOR_CONTACT_MASKS ||
    !Array.isArray(links) ||
    links.length !== 14
  )
    throw TypeError('Invalid collider sample inputs');
  const prepared = prepareAnimalBase(asset, species, config.animals, ref.ACTOR_CONTACT_MASKS),
    player = createPhysicsPlayer(asset),
    world = player.sample(null, 0).map((m) => m.slice());
  const palettes = createPhysicsPalette(asset).update(world),
    binding = buildRagdollLinks(asset, links, world),
    pose = createRagdollCapture(asset, links, world).capture(world).pose;
  const frames = links.map(([first, last]) => {
    const a = pose[first],
      b = pose[last];
    if (!a || !b) throw Error('Missing collider endpoint');
    let x = b.x - a.x,
      y = b.y - a.y,
      z = b.z - a.z;
    const len = Math.hypot(x, y, z);
    if (len > 0) {
      x /= len;
      y /= len;
      z /= len;
    }
    const w = 1 + y;
    let qx, qy, qz, qw;
    if (w < 1e-8) {
      qx = 0;
      qy = 0;
      qz = -1;
      qw = 0;
    } else {
      const inv = 1 / Math.hypot(z, x, w);
      qx = -z * inv;
      qy = 0;
      qz = x * inv;
      qw = w * inv;
    }
    return {x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5, qx, qy, qz, qw};
  });
  const groups = createColliderGroups(prepared, binding.entries)(frames, palettes, null, false);
  if (!Array.isArray(groups) || groups.length !== 14) throw Error('Invalid collider groups');
  return groups.map((group) => {
    const shape = fitColliderGroup(group, null);
    return {
      xyz: Array.from(group.xyz.subarray(0, group.count * 3)),
      fit:
        shape === null
          ? null
          : {
              radius: shape.radius,
              halfHeight: shape.halfHeight,
              offset: [shape.offset.x, shape.offset.y, shape.offset.z],
              hull: Array.from(shape.hull),
            },
    };
  });
}

// Cached selection follows the standing fit, then a clip with an independent root.
export function movingColliders(asset, species, config, ref) {
  const links = ref.RAGDOLL_LINKS;
  const prepared = prepareAnimalBase(asset, species, config.animals, ref.ACTOR_CONTACT_MASKS);
  const player = createPhysicsPlayer(asset),
    palette = createPhysicsPalette(asset);
  const rest = player.sample(null, 0).map((m) => m.slice());
  const fitter = createColliderFit(prepared, links, rest);
  fitter.fit(rest, palette.update(rest));
  const clip = asset.clips.find((c) => c.name === 'Running');
  if (!clip) throw Error('Missing Running');
  const root = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 2, -4, 1]);
  const world = player.sample(clip, 0.23, root);
  return fitter
    .fit(world, palette.update(world))
    .map((v) => v && {...v, offset: [v.offset.x, v.offset.y, v.offset.z]});
}
