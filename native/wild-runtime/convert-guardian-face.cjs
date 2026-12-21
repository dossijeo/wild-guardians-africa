'use strict';
// Build the optional WGF1 expression and viseme bank. node ... --inputs root guardian.wga | root guardian.wga
// out.wgf
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'),
      {createRequire} = require('node:module'), {pathToFileURL} = require('node:url');
const args = process.argv.slice(2), inputsOnly = args[0] === '--inputs';
if (args.length !== 3) throw Error('Expected --inputs root guardian.wga | root guardian.wga output');
const root = path.resolve(args[inputsOnly ? 1 : 0]), wga = path.resolve(args[inputsOnly ? 2 : 1]),
      out = inputsOnly ? null : path.resolve(args[2]), pub = path.join(root, 'public');
const voicesFile = path.join(pub, 'content/guardian/voices.json'),
      glb = path.join(pub, 'content/guardian/guardian.glb'),
      voices = JSON.parse(fs.readFileSync(voicesFile, 'utf8'));
if (!Array.isArray(voices) || !voices.length) throw Error('Missing voice records');
const cues = voices.map(v => {
  if (typeof v.cues !== 'string' || !/^content\/guardian\/lipsync\/[a-zA-Z0-9._-]+\.json$/.test(v.cues))
    throw Error('Invalid cue path');
  return path.join(pub, v.cues);
});
const req = createRequire(path.join(root, 'package.json'));
if (inputsOnly) {
  for (const p of [glb, ...cues])
    if (!fs.statSync(p).isFile()) throw Error('Missing ' + p);
  console.log(JSON.stringify([...new Set([
    __filename, voicesFile, glb, wga, ...cues, req.resolve('three/addons/loaders/GLTFLoader.js'),
    req.resolve('three/addons/libs/meshopt_decoder.module.js')
  ])]));
  return;
}
(async () => {
  const {GLTFLoader} = await import(pathToFileURL(req.resolve('three/addons/loaders/GLTFLoader.js')).href),
        {MeshoptDecoder} =
            await import(pathToFileURL(req.resolve('three/addons/libs/meshopt_decoder.module.js')).href);
  const bytes = fs.readFileSync(glb), n = bytes.readUInt32LE(12), g = JSON.parse(bytes.subarray(20, 20 + n));
  for (const m of g.materials ?? []) {
    delete m.normalTexture;
    delete m.occlusionTexture;
    delete m.emissiveTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
    delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
    delete m.extensions;
  }
  const gltfJson = Buffer.from(JSON.stringify(g)), size = Math.ceil(gltfJson.length / 4) * 4,
        bin = bytes.subarray(20 + n), data = Buffer.alloc(20 + size + bin.length, 32);
  bytes.copy(data, 0, 0, 20);
  data.writeUInt32LE(data.length, 8);
  data.writeUInt32LE(size, 12);
  gltfJson.copy(data, 20);
  bin.copy(data, 20 + size);
  await MeshoptDecoder.ready;
  const asset = await new GLTFLoader()
                    .setMeshoptDecoder(MeshoptDecoder)
                    .parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), ''),
        source = fs.readFileSync(wga), sha = x => crypto.createHash('sha256').update(x).digest('hex');
  if (source.toString('ascii', 0, 4) !== 'WGA1' || source.readUInt32LE(4) !== 1) throw Error('Invalid WGA');
  const length = source.readUInt32LE(8), base = source.readUInt32LE(12);
  if (length > 16 * 1024 * 1024 || base < 16 + length || base > source.length)
    throw Error('Invalid WGA index');
  const metadata = JSON.parse(source.toString('utf8', 16, 16 + length));
  if (metadata.id !== 'guardian') throw Error('Wrong WGA actor');
  const meshes = [], parts = [];
  let offset = 0;
  function append(data) {
    const at = offset;
    parts.push(data);
    offset += data.length;
    return at;
  }
  asset.scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh || !mesh.morphTargetDictionary) return;
    const w = metadata.meshes.find(m => m.name === mesh.name);
    if (!w) throw Error('Missing WGA mesh ' + mesh.name);
    const geometry = mesh.geometry, p = geometry.attributes.position, n = geometry.attributes.normal,
          indices = geometry.index;
    if (!geometry.morphTargetsRelative || !p || !n || !indices || p.count !== w.vertexCount ||
        indices.count !== w.indexCount)
      throw Error('Morph geometry mismatch ' + mesh.name);
    if (base + w.vertexOffset + p.count * 60 > source.length ||
        base + w.indexOffset + indices.count * 4 > source.length)
      throw Error('WGA out of range');
    for (let i = 0; i < p.count; i++)
      for (let k = 0; k < 3; k++) {
        if (source.readFloatLE(base + w.vertexOffset + i * 60 + k * 4) !== p.getComponent(i, k) ||
            source.readFloatLE(base + w.vertexOffset + i * 60 + 12 + k * 4) !== n.getComponent(i, k))
          throw Error('WGA vertex order mismatch ' + mesh.name);
      }
    for (let i = 0; i < indices.count; i++)
      if (source.readUInt32LE(base + w.indexOffset + i * 4) !== indices.getX(i))
        throw Error('WGA index order mismatch ' + mesh.name);
    const targets = [];
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary).sort((a, b) => a[1] - b[1])) {
      const pos = geometry.morphAttributes.position?.[index],
            normal = geometry.morphAttributes.normal?.[index];
      if (!pos || !normal || pos.count !== p.count || normal.count !== p.count)
        throw Error('Missing morph data ' + mesh.name + '/' + name);
      const data = Buffer.alloc(p.count * 24);
      for (let i = 0; i < p.count; i++)
        for (let k = 0; k < 3; k++) {
          const a = pos.getComponent(i, k), b = normal.getComponent(i, k);
          if (!Number.isFinite(a) || !Number.isFinite(b)) throw Error('Invalid morph delta');
          data.writeFloatLE(a, i * 24 + k * 4);
          data.writeFloatLE(b, i * 24 + 12 + k * 4);
        }
      targets.push({name, offset: append(data), length: data.length});
    }
    meshes.push({name: mesh.name, vertexCount: p.count, indexCount: indices.count, targets});
  });
  if (meshes.length !== 4) throw Error('Expected four morph primitives');
  const seen = new Set(), records = voices.map((voice, i) => {
    if (seen.has(voice.id) || !['es', 'en'].includes(voice.language)) throw Error('Invalid voice');
    seen.add(voice.id);
    const c = JSON.parse(fs.readFileSync(cues[i], 'utf8'));
    if (c.id !== voice.id || c.audio !== voice.audio || c.language !== voice.language ||
        !Number.isFinite(c.duration) || !Array.isArray(c.mouthCues))
      throw Error('Voice cue mismatch ' + voice.id);
    return {
      id: c.id,
      language: c.language,
      audio: c.audio,
      sourceSha256: c.sourceSha256,
      duration: c.duration,
      mouthCues: c.mouthCues,
      pauses: c.pauses ?? [],
      gestures: (c.gestures ?? []).map(({start, end, clip, expression}) => ({start, end, clip, expression}))
    };
  });
  const header =
            {version: 1, sourceSha256: sha(fs.readFileSync(glb)), wgaSha256: sha(source), meshes, records},
        json = Buffer.from(JSON.stringify(header)), start = Math.ceil((16 + json.length) / 16) * 16,
        h = Buffer.alloc(start);
  h.write('WGF1');
  h.writeUInt32LE(1, 4);
  h.writeUInt32LE(json.length, 8);
  h.writeUInt32LE(start, 12);
  json.copy(h, 16);
  fs.writeFileSync(out, Buffer.concat([h, ...parts]));
  console.log(JSON.stringify({
    file: out,
    bytes: start + offset,
    payloadBytes: offset,
    meshes: meshes.length,
    voices: records.length
  }));
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
