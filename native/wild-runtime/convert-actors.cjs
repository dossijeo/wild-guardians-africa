'use strict';

// WGA1 skeletal animation and texture converter.
// node convert-actors.cjs --inputs <repository-root>
// node convert-actors.cjs <repository-root> <world/actors-output-directory>
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {createRequire} = require('node:module');
const {pathToFileURL} = require('node:url');
const {workers, animals, clipPaths, readClip} = require('./actors-clips.cjs');

const args = process.argv.slice(2), inputsOnly = args[0] === '--inputs';
if (args.length !== 2) {
  throw Error('Usage: convert-actors.cjs (--inputs root | root output-directory)');
}
const root = path.resolve(args[inputsOnly ? 1 : 0]);
const output = inputsOnly ? null : path.resolve(args[1]);
const publicRoot = path.join(root, 'public');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const {bakeCavity} = require('./beast-cavity.cjs');
const bc = require('./block-texture.cjs');
const inputs = new Set([__filename, require.resolve('./block-texture.cjs'), require.resolve('./actors-clips.cjs'), require.resolve('./beast-cavity.cjs')]);
function add(file) { inputs.add(path.resolve(file)); return file; }
function local(base, name) {
  const file = path.resolve(base, name);
  if (!file.startsWith(path.resolve(base) + path.sep)) throw Error('Path outside package: ' + name);
  return file;
}
function plan(id) {
  const dir = path.join(publicRoot, 'content', 'character-preview', id);
  const pkg = json(add(path.join(dir, 'package.json')));
  if (pkg.id !== id || !pkg.preview?.path || !pkg.variants?.webp?.files) throw Error('Missing preview: ' + id);
  const glb = add(local(dir, pkg.preview.path));
  const base = path.join(dir, 'webp');
  const mapping = json(add(path.join(base, 'mapping.json')));
  const materialsFile = add(path.join(base, 'materials.gltf'));
  const materialDoc = json(materialsFile);
  for (const image of materialDoc.images ?? []) {
    if (typeof image.uri !== 'string' || /^(?:[a-z]+:|\/)/i.test(image.uri)) throw Error('Unsupported texture URI: ' + id);
    add(local(base, image.uri));
  }
  for (const f of pkg.variants.bc7?.files ?? [])
    if (f.path.endsWith('.ktx2')) add(local(dir, f.path));
  const clips = clipPaths(root, id);
  for (const clip of clips) { add(clip.json); add(clip.binary); }
  return {id, dir, base, pkg, glb, mapping, materialDoc, clips};
}
const plans = [...workers, ...animals].map(plan);
const encoderPath = add(path.join(root, 'tools/encode-native-texture.mjs'));
add(path.join(root, 'tools/experiments/pack_native_bc7.mjs'));
add(require.resolve('./bake-guardian.cjs'));
for (const name of ['guardian-pose','guardian-lap-pose','guardian-spell-wind'])
  add(path.join(root,'src/rendering',name+'.js'));
plans.push({id:'guardian',glb:add(path.join(publicRoot,'content/guardian/guardian.glb')),
  hands:add(path.join(root,'src/rendering/guardian-hand-emitters.js'))});
const actionsFile = add(path.join(publicRoot, 'content/worker-actions.json'));
for (const name of fs.readdirSync(path.join(__dirname, 'actors')))
  if (name.endsWith('.mjs')) add(path.join(__dirname, 'actors', name));
add(createRequire(path.join(root, 'package.json')).resolve('meshoptimizer/decoder.cjs'));
add(createRequire(path.join(root, 'package.json')).resolve('meshoptimizer/simplifier'));
if (inputsOnly) {
  process.stdout.write(JSON.stringify([...inputs]) + '\n');
} else {
  main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
}

async function main() {
  const requireRoot = createRequire(path.join(root, 'package.json'));
  const {compactGrid} = await import('./actors/compact-grid.mjs');
  const {compactCrate} = await import('./actors/compact-crate.mjs');
  const {levelWarthogHooves} = await import('./actors/warthog-hooves.mjs');
  const repair = await import('./actors/validated-repair.mjs');
  const decoder = requireRoot('meshoptimizer/decoder.cjs');
  const actions = json(actionsFile);
  const sharp = requireRoot('sharp');
  sharp.concurrency(1);
  const load = spec => import(pathToFileURL(requireRoot.resolve(spec)).href);
  const {buildDetail} = await import('./actors/actor-detail.mjs');
  const {MeshoptSimplifier} = await load('meshoptimizer/simplifier');
  const [{GLTFLoader}, {MeshoptDecoder}] = await Promise.all([
    load('three/addons/loaders/GLTFLoader.js'), load('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const three = await load('three');
  await MeshoptDecoder.ready;
  fs.mkdirSync(output, {recursive: true});

  for (const p of plans) {
    const bytes = fs.readFileSync(p.glb);
    if (p.pkg && crypto.createHash('sha256').update(bytes).digest('hex') !== p.pkg.preview.sha256) throw Error('Preview hash mismatch: ' + p.id);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const array = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const {gltf,clips} = p.id==='guardian' ? await require('./bake-guardian.cjs')(p,bytes,loader,three)
      : {gltf:await loader.parseAsync(array,''),clips:p.clips.map(c=>readClip(p.id,c))};
    gltf.scene.updateMatrixWorld(true);
    const canonical = clips[0];
    const expectedSource = workers.includes(p.id) ? p.pkg.preview.sha256 : p.mapping.sourceSha256;
    if (!expectedSource || clips.some(clip => clip.sourceSha256 !== expectedSource)) throw Error('Clip source hash mismatch: ' + p.id);
    const canonicalBones = JSON.stringify(canonical.descriptor.bones);
    for (const clip of clips) {
      if (JSON.stringify(clip.descriptor.bones) !== canonicalBones ||
          JSON.stringify(clip.channels) !== JSON.stringify(canonical.channels)) {
        throw Error('Incompatible clip rig: ' + p.id + '/' + clip.descriptor.name);
      }
    }
    const channels = new Map(canonical.channels.map(c => [c.name, c]));
    const attachmentNames = new Set(clips.flatMap(c => c.descriptor.attachments.map(a => a.name)));
    const byPrimitive = new Map(p.mapping.primitives.map(a => [a.mesh + ':' + a.primitive, a]));
    // Preview COLOR_0 includes a baked approximation of the texture. Restore only
    // the authored accessor when binding the final materials, as in WebGL.
    const originalColors = new Map();
    const restoreColors = animals.includes(p.id) || workers.includes(p.id);
    if (restoreColors) for (const record of byPrimitive.values()) {
      if (record.colorAccessor != null)
        originalColors.set(record, await gltf.parser.getDependency('accessor', record.colorAccessor));
    }
    const parts = [], descriptors = {id:p.id, kind:p.id==='guardian'?'guardian':workers.includes(p.id) ? 'worker' : 'animal',
      aliases:animals.includes(p.id) ? {attack:'Charged_Upward_Slash'} : {}, meshes:[], materials:[], textures:[], clips:[]};
    let length = 0;
    function append(buffer) {
      const pad = (4 - (length % 4)) % 4;
      if (pad) { parts.push(Buffer.alloc(pad)); length += pad; }
      const offset = length; parts.push(buffer); length += buffer.length; return offset;
    }
    const textureIds = new Map();
    async function texture(index, usage) {
      if (index == null) return -1;
      const source = p.materialDoc.textures?.[index]?.source;
      const image = p.materialDoc.images?.[source];
      if (!image?.uri&&!p.embedded?.[source]) throw Error('Missing material texture: ' + p.id);
      const key = source + ':' + usage;
      if (textureIds.has(key)) return textureIds.get(key);
      const file = p.embedded?.[source]??local(p.base, image.uri);
      const input = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
      const {width, height} = await sharp(input).metadata();
      const prefix = 'bc7/' + bc.hash(input) + '-' + usage + '-';
      const record = p.pkg?.variants.bc7?.files?.find(f => f.path.startsWith(prefix) && f.path.endsWith('.ktx2'));
      const compressed = width >= 4 && height >= 4 && !(width % 4 || height % 4);
      let data;
      const android = !!process.env.WILD_ANDROID_ASTC;
      if (android) {
        const raw = await sharp(input).toColourspace('srgb').ensureAlpha().raw().toBuffer();
        data = await require('./android/astc/encode.cjs').encode(sharp, raw, width, height, 5, usage === 'color', true);
      } else if (record && compressed) {
        const ktx = fs.readFileSync(local(p.dir, record.path));
        if (bc.hash(ktx) !== record.sha256) throw Error('Corrupt actor texture ' + record.path);
        data = bc.unpack(ktx, width, height, usage === 'color');
      } else if (compressed) {
        const {encodeNativeTexture} = await import(pathToFileURL(encoderPath).href);
        const srgb = usage === 'color';
        const ktx = await encodeNativeTexture(input, {source:p.id, srgb, format:'bc7'});
        data = bc.unpack(Buffer.from(ktx.bytes), width, height, srgb);
      } else {
        data = await sharp(input).ensureAlpha().raw().toBuffer();
        if (data.length !== width * height * 4) throw Error('Invalid texture: ' + p.id);
      }
      const id = descriptors.textures.length;
      descriptors.textures.push({width,height,offset:append(data),length:data.length,
        ...(android ? {format:'astc5'} : compressed ? {format:'bc7'} : {})});
      textureIds.set(key, id); return id;
    }
    for (const material of p.materialDoc.materials ?? []) {
      const mr = material.pbrMetallicRoughness ?? {};
      // Match prepareWorkerMaterials: only the older male's body atlas.
      const matteWorkerBody = p.id === 'olderMale' && material.name === 'BakedMaterial';
      descriptors.materials.push({
        name:material.name ?? '', baseColorFactor:mr.baseColorFactor ?? [1,1,1,1],
        metallic:matteWorkerBody ? 0 : (mr.metallicFactor ?? 1), roughness:matteWorkerBody ? 0.88 : (mr.roughnessFactor ?? 1),
        alphaMode:material.alphaMode ?? 'OPAQUE', alphaCutoff:material.alphaCutoff ?? 0.5,
        doubleSided:!!material.doubleSided, albedo:await texture(mr.baseColorTexture?.index, 'color'),
        normal:await texture(material.normalTexture?.index, 'normal'), normalScale:material.normalTexture?.scale ?? 1,
        metallicRoughness:await texture(mr.metallicRoughnessTexture?.index, 'data'),
      });
    }
    const seen = new Set();
    gltf.scene.traverse(object => {
      if (!object.isMesh) return;
      const channel = channels.get(object.name);
      const rigid = attachmentNames.has(object.name);
      if (!channel && !rigid) return;
      if (!!channel !== !!object.isSkinnedMesh || seen.has(object.name)) throw Error('Ambiguous actor mesh: ' + p.id + '/' + object.name);
      const assoc = gltf.parser.associations.get(object);
      const record = byPrimitive.get(assoc?.meshes + ':' + (assoc?.primitives ?? 0));
      const material = record?.material;
      if (!Number.isInteger(material) || !descriptors.materials[material]) throw Error('Missing material mapping: ' + p.id + '/' + object.name);
      if (channel && JSON.stringify(object.skeleton.bones.map(b => b.name)) !== canonicalBones) throw Error('Bone order mismatch: ' + p.id + '/' + object.name);
      const a = object.geometry.attributes, position = a.position, normal = a.normal, uv = a.uv, joints = a.skinIndex, weights = a.skinWeight;
      const beast = animals.includes(p.id), color = restoreColors ? originalColors.get(record) : a.color;
      const fur = beast && descriptors.materials[material].alphaMode === 'OPAQUE' && a._fur_light;
      if ((color && color.count !== position.count) || (fur && fur.count !== position.count))
        throw Error('Invalid actor attribute count: ' + object.name);
      const idx = object.geometry.index;
      if (!position || !normal || !idx || (channel && (!joints || !weights)) || position.count !== normal.count) throw Error('Missing geometry: ' + p.id + '/' + object.name);
      const vertices = Buffer.alloc(position.count * 60), indices = Buffer.alloc(idx.count * 4);
      const component = (attribute, i, c, fallback) => attribute ? attribute.getComponent(i, c) : fallback;
      for (let i=0; i<position.count; i++) {
        const values = [position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i),component(uv,i,0,0),component(uv,i,1,0)];
        for (let k=0;k<8;k++) { if (!Number.isFinite(values[k])) throw Error('Nonfinite vertex'); vertices.writeFloatLE(values[k],i*60+k*4); }
        for (let k=0;k<4;k++) {
          const bone = component(joints,i,k,0), weight = component(weights,i,k,0);
          if (!Number.isInteger(bone) || bone < 0 || bone > 65535 || !Number.isFinite(weight)) throw Error('Invalid skin vertex');
          vertices.writeUInt16LE(bone,i*60+32+k*2); vertices.writeFloatLE(weight,i*60+40+k*4);
          // Opaque beast alpha is unused. Store inverse fur coverage (white = unmasked).
          const c = beast && k === 3 && descriptors.materials[material].alphaMode === 'OPAQUE'
            ? (fur ? 1-fur.getX(i) : 1) : color && k < color.itemSize ? component(color,i,k,1) : 1;
          vertices[i*60+56+k] = Math.round(Math.max(0,Math.min(1,c))*255);
        }
      }
      for (let i=0;i<idx.count;i++) { const value=idx.getX(i); if (!Number.isInteger(value) || value<0 || value>=position.count) throw Error('Invalid index'); indices.writeUInt32LE(value,i*4); }
      if (p.id === 'warthog' && channel && object.name === 'Mesh_0_1')
        levelWarthogHooves(p.pkg.preview.sha256, object.skeleton, vertices, clips, three);
      // Preserve the eyes, mouth, cloth and authored fur mask.
      if (beast && channel && (object.name === 'Mesh_0' || object.name === 'Mesh_0_1') &&
          descriptors.materials[material].alphaMode === 'OPAQUE') bakeCavity(vertices,indices);
      let mesh = {vertices,indices};
      if (rigid && workers.includes(p.id))
        mesh = object.name.startsWith('Prop_FruitCrate_')
          ? compactCrate(object.name,vertices,indices,descriptors.materials[material])
          : compactGrid(object.name,vertices,indices);
      const vertexOffset=append(mesh.vertices), indexOffset=append(mesh.indices);
      let blinkOffset, mouthOffset;
      const dict = object.morphTargetDictionary;
      if (workers.includes(p.id) && dict?.mouthOpen != null && channel) {
        const morph = object.geometry.morphAttributes;
        const mouth = Buffer.alloc(position.count*24);
        if (!object.geometry.morphTargetsRelative) throw Error('Invalid mouth rig: '+p.id);
        let active = false;
        for (const [attr,offset] of [[morph.position,0],[morph.normal,12]]) {
          if (!attr && offset) continue;
          for (let i=0;i<position.count;++i) for (let k=0;k<3;++k) {
            const delta = attr[dict.mouthOpen].getComponent(i,k);
            if (!Number.isFinite(delta)) throw Error('Invalid mouth delta: '+p.id);
            if (delta !== 0) active = true;
            mouth.writeFloatLE(delta,i*24+offset+k*4);
          }
        }
        if (active) mouthOffset = append(mouth);
      }
      if (workers.includes(p.id) && dict?.blinkL != null && dict.blinkR != null) {
        if (!channel || !object.geometry.morphTargetsRelative) throw Error('Invalid eyelid rig: '+p.id);
        const morph = object.geometry.morphAttributes;
        const lids = Buffer.alloc(position.count*4*24);
        // Pack both lids together at each authored quarter of a blink, vertex-major.
        for (const [step,suffix] of ['25','50','75',''].entries()) {
          const left = dict['blinkL'+suffix], right = dict['blinkR'+suffix];
          if (left == null || right == null) throw Error('Incomplete blink: '+p.id);
          for (const [attr,offset] of [[morph.position,0],[morph.normal,12]]) {
            if (!attr && offset) continue;
            for (let i=0; i<position.count; ++i) for (let k=0;k<3;++k) {
              const delta = attr[left].getComponent(i,k)+attr[right].getComponent(i,k);
              if (!Number.isFinite(delta)) throw Error('Invalid eyelid delta: '+p.id);
              lids.writeFloatLE(delta,(4*i+step)*24+offset+k*4);
            }
          }
        }
        blinkOffset = append(lids);
      }
      descriptors.meshes.push({name:object.name,vertexOffset,vertexCount:mesh.vertices.length/60,indexOffset,indexCount:mesh.indices.length/4,material,
        blinkOffset, mouthOffset,
        channel:channel?.name ?? null, bindMatrix:channel?.bindMatrix ?? null, bindMatrixInverse:channel?.bindMatrixInverse ?? null,
        attachment:rigid ? object.name : null});
      seen.add(object.name);
    });
    for (const name of [...channels.keys(), ...attachmentNames]) if (!seen.has(name)) throw Error('Missing required mesh: ' + p.id + '/' + name);
    for (const clip of clips) descriptors.clips.push({...clip.descriptor, matricesOffset:append(clip.matrices)});
    const metadata = Buffer.from(JSON.stringify(descriptors),'utf8');
    const start = Math.ceil((16 + metadata.length)/16)*16;
    const header = Buffer.alloc(start); header.write('WGA1',0,'ascii'); header.writeUInt32LE(1,4); header.writeUInt32LE(metadata.length,8); header.writeUInt32LE(start,12); metadata.copy(header,16);
    let result = Buffer.concat([header,...parts]);
    const includeHoe = workers.includes(p.id);
    if (includeHoe) result = await repair.validatedRepair(p.id, result, bytes, decoder, actions,
        {allowAstc: !!process.env.WILD_ANDROID_ASTC});
    result = await buildDetail(result, MeshoptSimplifier);
    // Staged games can hard-link the previous file. Replace the entry, never truncate it.
    const dest = path.join(output, p.id + '.wga');
    const tmp = dest + '.' + process.pid + '.tmp';
    const fd = fs.openSync(tmp, 'wx');
    try {
      try { fs.writeFileSync(fd, result); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, dest);
    } finally { fs.rmSync(tmp, {force:true}); }
    process.stdout.write(JSON.stringify({id:p.id,meshes:descriptors.meshes.length+(includeHoe?4:0),
      clips:clips.length+(includeHoe?1:0),bytes:result.length})+'\n');
  }
}
