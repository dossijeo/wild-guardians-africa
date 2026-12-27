// Offline conversion of the exact, uncompressed menu GLB into WGN2 v2.
// Usage: node convert-assets.cjs <repository-root> <output-file>
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');

async function main() {
  const [rootArg, output] = process.argv.slice(2);
  if (!rootArg || !output) throw Error('Expected repository root and output file');
  const root = path.resolve(rootArg);
  const sharp = createRequire(path.join(root, 'package.json'))('sharp');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/content/menu.json')));
  const relative = manifest.totem.replace(/^\/+/, '');
  if (!relative.startsWith('assets/') || relative.includes('..')) throw Error('Invalid totem path');
  const glb = fs.readFileSync(path.join(root, 'public', relative));
  if (glb.readUInt32LE(0) !== 0x46546c67 || glb.readUInt32LE(4) !== 2 || glb.readUInt32LE(8) !== glb.length) throw Error('Invalid GLB');
  const jsonLength = glb.readUInt32LE(12);
  if (glb.toString('ascii', 16, 20) !== 'JSON') throw Error('Missing GLB JSON');
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
  const binStart = 20 + jsonLength + 8;
  if (glb.toString('ascii', binStart - 4, binStart - 1) !== 'BIN') throw Error('Missing GLB BIN');
  const primitive = doc.meshes?.[0]?.primitives?.[0];
  if (!primitive || doc.meshes.length !== 1 || doc.meshes[0].primitives.length !== 1 || doc.nodes?.[0]?.mesh !== 0 || doc.nodes[0].matrix || doc.nodes[0].translation || doc.nodes[0].rotation || doc.nodes[0].scale) throw Error('Unsupported totem scene');
  function accessor(id, type, component, count) {
    const a = doc.accessors[id], view = doc.bufferViews[a?.bufferView];
    if (!a || !view || a.type !== type || a.componentType !== component || (count != null && a.count !== count) || a.sparse || view.buffer !== 0) throw Error(`Unsupported accessor ${id}`);
    const components = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1;
    const stride = view.byteStride || components * 4;
    const base = binStart + (view.byteOffset || 0) + (a.byteOffset || 0);
    if (stride < components * 4 || base + (a.count - 1) * stride + components * 4 > binStart + (view.byteOffset || 0) + view.byteLength || base + (a.count - 1) * stride + components * 4 > glb.length) throw Error('Invalid accessor bounds');
    return {a, components, stride, base};
  }
  const p = accessor(primitive.attributes.POSITION, 'VEC3', 5126);
  const n = accessor(primitive.attributes.NORMAL, 'VEC3', 5126, p.a.count);
  const uv = accessor(primitive.attributes.TEXCOORD_0, 'VEC2', 5126, p.a.count);
  const ix = accessor(primitive.indices, 'SCALAR', 5125);
  if (!p.a.min || !p.a.max || p.a.count > 2000000 || ix.a.count > 6000000 || ix.a.count % 3) throw Error('Invalid geometry size');
  const scale = 10 / (p.a.max[1] - p.a.min[1]);
  const cx = (p.a.max[0] + p.a.min[0]) / 2, cz = (p.a.max[2] + p.a.min[2]) / 2;
  const vertices = Buffer.alloc(p.a.count * 32);
  for (let i = 0; i < p.a.count; i++) {
    const vals = [glb.readFloatLE(p.base+i*p.stride)-cx, glb.readFloatLE(p.base+i*p.stride+4)-p.a.min[1], glb.readFloatLE(p.base+i*p.stride+8)-cz].map(v=>v*scale);
    for (let j=0;j<3;j++) vals.push(glb.readFloatLE(n.base+i*n.stride+j*4));
    for (let j=0;j<2;j++) vals.push(glb.readFloatLE(uv.base+i*uv.stride+j*4));
    vals.forEach((v,j)=>{if(!Number.isFinite(v)) throw Error('Nonfinite vertex'); vertices.writeFloatLE(v,i*32+j*4);});
  }
  const indices = Buffer.alloc(ix.a.count*4);
  for (let i=0;i<ix.a.count;i++){const value=glb.readUInt32LE(ix.base+i*ix.stride);if(value>=p.a.count)throw Error('Index out of range');indices.writeUInt32LE(value,i*4);}
  const material = doc.materials[primitive.material];
  function image(textureIndex) {
    const img = doc.images[doc.textures[textureIndex].source], view = doc.bufferViews[img.bufferView];
    if (!view || view.buffer !== 0 || binStart + (view.byteOffset||0) + view.byteLength > glb.length) throw Error('Invalid image');
    return glb.subarray(binStart+(view.byteOffset||0), binStart+(view.byteOffset||0)+view.byteLength);
  }
  const sources = [image(material.pbrMetallicRoughness.baseColorTexture.index), image(material.normalTexture.index), image(material.pbrMetallicRoughness.metallicRoughnessTexture.index), ...['sanctuary-ground-v1.webp','sanctuary-valley-v1.png','sanctuary-foreground-v1.png'].map(x=>path.join(root,'public/menu/art',x))];
  const textures = [];
  const codec = await require('./atlas-codec.cjs').codec(root);
  for (const source of sources) {
    const {data, info} = await sharp(source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if (info.channels !== 4 || !info.width || !info.height || info.width > 8192 || info.height > 8192 || data.length !== info.width*info.height*4) throw Error('Unsupported texture');
    textures.push({data:codec.encode(data),width:info.width,height:info.height});
  }
  // LE: magic/version/counts/stride/texture-count, then six width,height,bytes triples.
  const header = Buffer.alloc(24 + textures.length*12);
  header.write('WGN2',0,'ascii'); header.writeUInt32LE(2,4); header.writeUInt32LE(p.a.count,8); header.writeUInt32LE(ix.a.count,12); header.writeUInt32LE(32,16); header.writeUInt32LE(textures.length,20);
  textures.forEach((t,i)=>{header.writeUInt32LE(t.width,24+i*12);header.writeUInt32LE(t.height,28+i*12);header.writeUInt32LE(t.data.length,32+i*12);});
  fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});
  fs.writeFileSync(output, Buffer.concat([header,vertices,indices,...textures.map(t=>t.data)]));
  console.log(`WGN2 ${p.a.count} vertices ${ix.a.count} indices; textures ${textures.map(t=>`${t.width}x${t.height}`).join(', ')}`);
}
main().catch(e=>{console.error(e.stack || e);process.exitCode=1;});
