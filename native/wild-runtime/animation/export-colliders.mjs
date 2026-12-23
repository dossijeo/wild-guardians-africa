import {readFileSync, writeFileSync, mkdirSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {openPhysicsAsset} from '../actors/index.mjs';
import {prepareAnimalBase} from '../actors/physics-base-source.mjs';
import {createPhysicsPlayer} from '../actors/physics-player.mjs';
import {createPhysicsPalette} from '../actors/physics-palette.mjs';
import {buildRagdollLinks} from '../actors/physics-ragdoll-links.mjs';
import {createRagdollCapture} from '../actors/physics-ragdoll-capture.mjs';
import {createColliderGroups} from '../actors/physics-collider-groups.mjs';
import {fitColliderGroup} from '../actors/physics-collider-shape.mjs';
if (process.argv.length !== 4) throw Error('Usage: node export-colliders.mjs <webroot> <outputDir>');
const root = realpathSync(process.argv[2]),
  out = resolve(process.argv[3]),
  requireRoot = createRequire(join(root, 'package.json'));
const decoder = requireRoot('meshoptimizer/decoder.cjs'),
  actions = JSON.parse(readFileSync(join(root, 'public/content/animal-actions.json'), 'utf8'));
const {ACTOR_CONTACT_MASKS: masks} = await import(
  pathToFileURL(join(root, 'src/rendering/actor-contact-masks.js')).href
);
const {RAGDOLL_LINKS: links} = await import(
  pathToFileURL(join(root, 'src/simulation/beast-ragdoll.js')).href
);
if (!actions.animals || !masks || !Array.isArray(links) || links.length !== 14)
  throw Error('Invalid source metadata');
mkdirSync(out, {recursive: true});
for (const species of ['warthog', 'hyena', 'buffalo', 'lion', 'rhino']) {
  const asset = await openPhysicsAsset(
      readFileSync(join(root, 'public/content/character-preview', species, 'preview.glb')),
      decoder,
    ),
    prepared = prepareAnimalBase(asset, species, actions.animals, masks);
  const player = createPhysicsPlayer(asset),
    world = player.sample(null, 0).map((m) => m.slice()),
    palettes = createPhysicsPalette(asset).update(world),
    binding = buildRagdollLinks(asset, links, world),
    pose = createRagdollCapture(asset, links, world).capture(world).pose;
  const frames = links.map(([first, last]) => {
    const a = pose[first],
      b = pose[last];
    if (!a || !b) throw Error('Missing endpoint');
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
  const collect = createColliderGroups(prepared, binding.entries),
    first = collect(frames, palettes, null, false),
    selected = asset.meshes.map(() => new Set());
  if (first.length !== 14) throw Error('Invalid collider groups');
  for (const group of first) fitColliderGroup(group, selected);
  const cached = selected.map((set) => [...set]),
    groups = collect(frames, palettes, cached, false);
  if (groups.length !== 14) throw Error('Invalid cached groups');
  const skins = asset.skeleton.skins,
    base = skins[0];
  if (!base || !Array.isArray(base.joints) || !base.joints.length || base.joints.length > 1024)
    throw Error('Invalid skin0');
  const lookup = new Map(base.joints.map((id, i) => [id, i]));
  if (lookup.size !== base.joints.length) throw Error('Duplicate skin0 joint');
  const maps = skins.map((skin) => {
    if (!Array.isArray(skin.joints) || skin.inverseBindMatrices.length !== skin.joints.length * 16)
      throw Error('Invalid skin');
    return skin.joints.map((id, i) => {
      const j = lookup.get(id);
      if (j === undefined) throw Error('Joint missing from skin0');
      for (let k = 0; k < 16; k++) {
        const a = skin.inverseBindMatrices[i * 16 + k],
          b = base.inverseBindMatrices[j * 16 + k];
        if (!Number.isFinite(a) || !Number.isFinite(b) || a !== b) throw Error('Incompatible inverse bind');
      }
      return j;
    });
  });
  const counts = groups.map((g) => g.count),
    total = counts.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total) || total < 1 || total > 4096) throw Error('Invalid total support points');
  const name = Buffer.from(species, 'ascii'),
    size = 72 + name.length + 36 * total,
    result = Buffer.allocUnsafe(size);
  result.write('WGC1', 0, 'ascii');
  result.writeUInt32LE(size, 4);
  result.writeUInt32LE(base.joints.length, 8);
  result.writeUInt32LE(name.length, 12);
  counts.forEach((v, i) => result.writeUInt32LE(v, 16 + 4 * i));
  name.copy(result, 72);
  let p = 72 + name.length;
  for (const group of groups)
    for (let i = 0; i < group.count; i++) {
      const mesh = asset.meshes[group.mesh[i]],
        index = group.index[i],
        map = maps[mesh?.skin];
      if (!mesh || !map || index >= mesh.positions.length / 3) throw Error('Invalid group sample');
      for (let k = 0; k < 3; k++) {
        const v = mesh.positions[index * 3 + k];
        if (!Number.isFinite(v)) throw Error('Nonfinite position');
        result.writeFloatLE(v, p);
        p += 4;
      }
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const j = map[mesh.joints[index * 4 + k]];
        if (!Number.isInteger(j) || j < 0 || j > 65535) throw Error('Invalid joint');
        result.writeUInt16LE(j, p);
        p += 2;
      }
      for (let k = 0; k < 4; k++) {
        const w = mesh.weights[index * 4 + k];
        if (!Number.isFinite(w) || w < 0) throw Error('Invalid weight');
        sum += w;
        result.writeFloatLE(w, p);
        p += 4;
      }
      if (Math.abs(sum - 1) > 0.01) throw Error('Invalid weight sum');
    }
  if (p !== size) throw Error('WGC1 size mismatch');
  writeFileSync(join(out, species + '.wgc1'), result);
  console.log(species, 'points', total, 'bytes', size);
}
