// Rebase each village draw range onto its authored footprint centre. Coordinates
// match villageLayout + buildWebGpuVillage. The WGL shares one atlas per culture.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const [arg, output] = process.argv.slice(2);
const list = arg === '--inputs';
const root = path.resolve(list ? output : arg);
const content = name => path.join(root, 'public/content', name + '.json');
const catalog = JSON.parse(fs.readFileSync(content('villages')));
const cultures = JSON.parse(fs.readFileSync(content('selector'))).cultures;
const asset = url => {
  assert.match(url, /^\/assets\/[a-f0-9]+\.(bin|webp)$/);
  return path.join(root, 'public', url);
};
const villages = cultures.map(({id}) => {
  const match = catalog.find(v => v.id === (id === 'saheliana' ? 'saheliano' : id));
  assert.ok(match, 'Missing village ' + id);
  return match;
});
if (list) {
  console.log(JSON.stringify([__filename, content('villages'), content('selector'),
    ...villages.flatMap(v => [asset(v.binary.url), asset(v.textures.color)])]));
  return;
}
const sharp = require(path.join(root, 'node_modules/sharp'));

function mesh(v, source, unit) {
  const {offset, count, key, min, max} = unit;
  assert.ok(count > 0 && count % 3 === 0 && offset >= 0 && offset + count <= v.indexCount);
  assert.match(key, /^[a-z0-9_-]{1,41}$/i);
  const local = new Map(), index = Buffer.alloc(count * 4);
  for (let i = 0; i < count; ++i) {
    const original = source.readUInt32LE(v.vertexBytes + (offset + i) * 4);
    assert.ok(original < v.vertexCount);
    if (!local.has(original)) local.set(original, local.size);
    index.writeUInt32LE(local.get(original), i * 4);
  }
  const pivot = [(min[0]+max[0])/2, min[1], (min[2]+max[2])/2];
  const vertices = Buffer.alloc(local.size * 32);
  const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
  for (const [original, dest] of local) {
    for (let j = 0; j < 8; ++j) {
      let x = source.readFloatLE(original * 32 + j * 4);
      if (j < 3) {
        x = (x - pivot[j]) * 16;
        lo[j] = Math.min(lo[j], x);
        hi[j] = Math.max(hi[j], x);
      }
      assert.ok(Number.isFinite(x));
      vertices.writeFloatLE(x, dest * 32 + j * 4);
    }
  }
  return {name:'unit:' + key, vertices, index, bounds:[...lo,...hi]};
}

async function convert(v, id) {
  const raw = fs.readFileSync(asset(v.binary.url));
  assert.equal(v.vertexBytes, v.vertexCount * 32);
  assert.equal(raw.length, v.vertexBytes + v.indexCount * 4);
  const units = v.units.map(unit => mesh(v, raw, unit));
  const {data:rgba, info} = await sharp(asset(v.textures.color))
    .resize(2048,2048,{fit:'inside',withoutEnlargement:true}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.equal(info.channels, 4);
  const data = process.env.WILD_ANDROID_ASTC ? await require('./android/astc/encode.cjs').world(sharp, rgba, info.width, info.height) : require('./world-atlas.cjs').encodeAtlas(rgba, info.width, info.height);
  const header = Buffer.alloc(24 + units.length * 96 + 16);
  header.write('WGL1');
  header.writeUInt32LE(1,4);
  header.writeUInt32LE(units.length,8);
  header.writeUInt32LE(1,12);
  const payload = [header];
  let at = header.length;
  for (const [i, m] of units.entries()) {
    const base = 24 + i * 96;
    header.write(m.name, base, 'ascii');
    header.writeUInt32LE(m.vertices.length/32, base+52);
    header.writeUInt32LE(m.index.length/4, base+56);
    header.writeUInt32LE(at, base+60);
    at += m.vertices.length;
    header.writeUInt32LE(at, base+64);
    at += m.index.length;
    m.bounds.forEach((v,j) => header.writeFloatLE(v,base+68+j*4));
    payload.push(m.vertices,m.index);
  }
  [info.width,info.height,at,data.length].forEach((v,i) => header.writeUInt32LE(v,header.length-16+i*4));
  header.writeUInt32LE(at + data.length,16);
  payload.push(data);
  require('./world-atlas.cjs').publish(path.join(output, 'village' + id + '.wgl'), Buffer.concat(payload));
  console.log(v.id, units.length, 'units', at+data.length, 'bytes');
}
async function main() {
  fs.mkdirSync(output, {recursive:true});
  for (const [i,v] of villages.entries()) await convert(v,i);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
