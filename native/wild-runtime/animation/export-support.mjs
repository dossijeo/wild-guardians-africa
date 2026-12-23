// Offline WGS1 support-sample exporter; no Three or runtime Node dependency.
import {readFileSync, writeFileSync, mkdirSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {openPhysicsAsset} from '../actors/index.mjs';
import {prepareAnimalBase} from '../actors/physics-base-source.mjs';
if (process.argv.length !== 4) throw Error('Usage: node export-support.mjs <web-root> <output-dir>');
const root = realpathSync(process.argv[2]),
  out = resolve(process.argv[3]),
  requireRoot = createRequire(join(root, 'package.json'));
const decoder = requireRoot('meshoptimizer/decoder.cjs'),
  actions = JSON.parse(readFileSync(join(root, 'public/content/animal-actions.json'), 'utf8'));
const {ACTOR_CONTACT_MASKS: masks} = await import(
  pathToFileURL(join(root, 'src/rendering/actor-contact-masks.js')).href
);
if (!actions.animals || !masks) throw Error('Missing support metadata');
mkdirSync(out, {recursive: true});
for (const species of ['warthog', 'hyena', 'buffalo', 'lion', 'rhino']) {
  const asset = await openPhysicsAsset(
    readFileSync(join(root, 'public/content/character-preview', species, 'preview.glb')),
    decoder,
  );
  const prepared = prepareAnimalBase(asset, species, actions.animals, masks),
    skins = asset.skeleton.skins,
    base = skins[0];
  if (!base || !Array.isArray(base.joints) || !base.joints.length || base.joints.length > 1024)
    throw Error('Invalid skin0: ' + species);
  const lookup = new Map(base.joints.map((id, i) => [id, i]));
  if (lookup.size !== base.joints.length) throw Error('Duplicate skin0 joint');
  const maps = skins.map((skin) => {
    if (!Array.isArray(skin.joints) || skin.inverseBindMatrices.length !== skin.joints.length * 16)
      throw Error('Invalid skin');
    return skin.joints.map((id, i) => {
      const j = lookup.get(id);
      if (j === undefined) throw Error('Skin joint missing in skin0');
      for (let k = 0; k < 16; k++) {
        const a = skin.inverseBindMatrices[i * 16 + k],
          b = base.inverseBindMatrices[j * 16 + k];
        if (!Number.isFinite(a) || !Number.isFinite(b) || a !== b) throw Error('Incompatible inverse bind');
      }
      return j;
    });
  });
  function collect(lists) {
    if (!Array.isArray(lists) || lists.length !== asset.meshes.length) throw Error('Invalid support lists');
    const points = [];
    for (let m = 0; m < asset.meshes.length; m++) {
      const mesh = asset.meshes[m],
        indices = lists[m],
        map = maps[mesh.skin];
      if (!(indices instanceof Uint32Array) || !map) throw Error('Invalid support mesh');
      for (const i of indices) {
        if (i >= mesh.positions.length / 3) throw Error('Invalid support index');
        const xyz = Array.from(mesh.positions.subarray(i * 3, i * 3 + 3)),
          joints = [],
          weights = [];
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const raw = mesh.joints[i * 4 + k],
            j = map[raw],
            w = mesh.weights[i * 4 + k];
          if (!Number.isSafeInteger(j) || j < 0 || j > 65535 || !Number.isFinite(w) || w < 0)
            throw Error('Invalid support influence');
          joints.push(j);
          weights.push(w);
          sum += w;
        }
        if (xyz.some((v) => !Number.isFinite(v)) || Math.abs(sum - 1) > 0.01)
          throw Error('Invalid support vertex');
        points.push({xyz, joints, weights});
      }
    }
    return points;
  }
  const name = Buffer.from(species, 'ascii');
  function writeSupport(ground, feet, suffix) {
    if (!/^[a-z]{1,32}$/.test(species)) throw Error('Invalid species');
    const size = 24 + name.length + 36 * (ground.length + feet.length);
    if (!Number.isSafeInteger(size) || size > 8 * 1024 * 1024) throw Error('WGS1 exceeds 8 MiB');
    const result = Buffer.allocUnsafe(size);
    result.write('WGS1', 0, 'ascii');
    result.writeUInt32LE(size, 4);
    result.writeUInt32LE(base.joints.length, 8);
    result.writeUInt32LE(ground.length, 12);
    result.writeUInt32LE(feet.length, 16);
    result.writeUInt32LE(name.length, 20);
    name.copy(result, 24);
    let p = 24 + name.length;
    for (const row of [...ground, ...feet]) {
      for (const v of row.xyz) {
        result.writeFloatLE(v, p);
        p += 4;
      }
      for (const j of row.joints) {
        result.writeUInt16LE(j, p);
        p += 2;
      }
      for (const w of row.weights) {
        result.writeFloatLE(w, p);
        p += 4;
      }
    }
    if (p !== size) throw Error('WGS1 size mismatch');
    writeFileSync(join(out, species + suffix + '.wgs1'), result);
    console.log(species + suffix, 'ground', ground.length, 'feet', feet.length, 'bytes', size);
  }
  writeSupport(collect(prepared.ground), collect(prepared.feet), '');
  writeSupport(collect(prepared.samples), [], '.recovery');
  if (!Array.isArray(prepared.contacts) || prepared.contacts.length !== asset.meshes.length)
    throw Error('Invalid contact lists');
  const contactIndices = prepared.contacts.map((contact, m) => {
    const count = asset.meshes[m].positions.length / 3;
    if (!(contact?.indices instanceof Uint32Array) || !(contact.representatives instanceof Int32Array) ||
        contact.representatives.length !== count)
      throw Error('Invalid contact representatives');
    let last = -1;
    for (const index of contact.indices) {
      if (index >= count || index <= last || contact.representatives[index] !== index)
        throw Error('Invalid contact representative indices');
      last = index;
    }
    for (const representative of contact.representatives)
      if (representative < -1 || representative >= count) throw Error('Invalid contact representative');
    return contact.indices;
  });
  writeSupport(collect(contactIndices), [], '.contact');
}
