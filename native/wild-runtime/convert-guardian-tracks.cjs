'use strict';
// First-stage CPU data; node convert-guardian-tracks.cjs <web-root> <output.json>.
const fs = require('node:fs'), path = require('node:path'), {createRequire} = require('node:module'),
      {pathToFileURL} = require('node:url');
const [rootArg, outArg] = process.argv.slice(2);
if (!rootArg || !outArg) throw Error('Expected web root and output JSON');
const root = path.resolve(rootArg), req = createRequire(path.join(root, 'package.json'));
(async () => {
  const [T, {GLTFLoader}, {MeshoptDecoder}] = await Promise.all([
    import(pathToFileURL(req.resolve('three')).href),
    import(pathToFileURL(req.resolve('three/addons/loaders/GLTFLoader.js')).href),
    import(pathToFileURL(req.resolve('three/addons/libs/meshopt_decoder.module.js')).href)
  ]);
  const source = fs.readFileSync(path.join(root, 'public/content/guardian/guardian.glb')),
        end = 20 + source.readUInt32LE(12), doc = JSON.parse(source.toString('utf8', 20, end)),
        binary = source.subarray(end + 8);
  delete doc.images;
  delete doc.textures;
  delete doc.materials;
  for (const m of doc.meshes)
    for (const p of m.primitives) delete p.material;
  const text = Buffer.from(JSON.stringify(doc)), pad = (text.length + 3) & ~3,
        glb = Buffer.alloc(28 + pad + binary.length, 32);
  source.copy(glb, 0, 0, 20);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(pad, 12);
  text.copy(glb, 20);
  source.copy(glb, 20 + pad, end);
  await MeshoptDecoder.ready;
  const asset = await new GLTFLoader()
                    .setMeshoptDecoder(MeshoptDecoder)
                    .parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  const nodes = [], lookup = new Map();
  asset.scene.traverse(node => {
    lookup.set(node, nodes.length);
    nodes.push(node);
  });
  const serializedNodes = nodes.map(node => ({
                                      name: node.name,
                                      parent: lookup.has(node.parent) ? lookup.get(node.parent) : -1,
                                      position: node.position.toArray(),
                                      quaternion: node.quaternion.toArray(),
                                      scale: node.scale.toArray()
                                    }));
  const names = ['Idle', 'Float', 'Mantle_Breeze', 'Explain', 'Warning', 'Enthusiasm'], clips = {},
        timeSets = [], timeIds = new Map();
  const internTimes = times => {
    const key = Buffer.from(times.buffer, times.byteOffset, times.byteLength).toString('base64');
    if (timeIds.has(key)) return timeIds.get(key);
    const id = timeSets.length;
    timeSets.push(Array.from(times));
    timeIds.set(key, id);
    return id;
  };
  for (const name of names) {
    const clip = T.AnimationClip.findByName(asset.animations, name);
    if (!clip) throw Error('Missing clip ' + name);
    clips[name] = {
      duration: clip.duration,
      tracks: clip.tracks.map(track => {
        const dot = track.name.lastIndexOf('.'), target = track.name.slice(0, dot),
              property = track.name.slice(dot + 1),
              matches = nodes.map((n, i) => n.name === target ? i : -1).filter(i => i >= 0);
        if (matches.length !== 1 || !['position', 'quaternion', 'scale'].includes(property) ||
            ![T.InterpolateLinear, T.InterpolateDiscrete].includes(track.getInterpolation()))
          throw Error(
              'Unsupported track ' + track.name + ' matches=' + matches.length +
              ' interpolation=' + track.getInterpolation());
        return {
          node: matches[0],
          property,
          interpolation: track.getInterpolation() === T.InterpolateDiscrete ? 'step' : 'linear',
          times: internTimes(track.times),
          values: Array.from(track.values)
        };
      })
    };
  }
  let skeleton;
  asset.scene.traverse(n => {
    if (n.isSkinnedMesh && !skeleton) skeleton = n.skeleton
  });
  if (!skeleton) throw Error('No guardian skeleton');
  const bones = skeleton.bones.map((bone, i) => {
    const index = lookup.get(bone);
    if (index === undefined) throw Error('Bone outside model');
    return {node: index, inverse: skeleton.boneInverses[i].toArray()};
  });
  const output =
      {version: 1, source: 'content/guardian/guardian.glb', nodes: serializedNodes, bones, timeSets, clips};
  fs.writeFileSync(outArg, JSON.stringify(output));
  console.log(JSON.stringify({
    file: outArg,
    bytes: fs.statSync(outArg).size,
    nodes: nodes.length,
    bones: bones.length,
    tracks: Object.values(clips).reduce((a, c) => a + c.tracks.length, 0)
  }));
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
