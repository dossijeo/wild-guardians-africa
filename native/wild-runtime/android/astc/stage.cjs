'use strict';
// Repackage only the Android delivery tree. All shared inputs stay read-only.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createRequire} = require('node:module');
const {pack} = require('../../resources/pack.cjs');
const {encode, labs, uiAtlas} = require('./encode.cjs');
const [web, root, converted, dest, license] = process.argv.slice(2).map(p => path.resolve(p));
const sharp = createRequire(path.join(web, 'package.json'))('sharp');
sharp.concurrency(1);
const read = file => fs.readFileSync(path.join(root, file));
const put = (file, data) => fs.writeFileSync(path.join(dest, file), data, {flag: 'wx'});

function repack(name) {
  const bytes = read(name);
  if (bytes.toString('ascii', 0, 4) !== 'WRS1' || bytes.readBigUInt64LE(16) !== BigInt(bytes.length))
    throw Error('Invalid WRS ' + name);
  const entries = [];
  const scratch = fs.mkdtempSync(path.join(converted, 'pack-'));
  let p = 24, replaced = 0;
  let guardianHash, faceHash;
  try {
    for (let i = 0; i < bytes.readUInt32LE(4); ++i) {
      const offset = Number(bytes.readBigUInt64LE(p)), len = Number(bytes.readBigUInt64LE(p + 8));
      const key = bytes.toString('ascii', p + 17, p + 17 + bytes[p + 16]);
      p += 17 + bytes[p + 16];
      if (!/^[\w-][\w.-]*$/.test(key) || !len || offset + len > bytes.length) throw Error('Invalid WRS entry');
      const original = bytes.subarray(offset, offset + len);
      let file;
      if (/\.wg[al]$/.test(key)) {
        ++replaced;
        file = path.join(converted, key.endsWith('.wga') ? 'actors' : '', key);
        const data = fs.readFileSync(file);
        if (key.endsWith('.wgl')) {
          const table = 24 + 96 * data.readUInt32LE(8), count = data.readUInt32LE(12);
          const first = data.readUInt32LE(table + 8);
          if (!data.subarray(0, 16).equals(original.subarray(0, 16)) ||
              !data.subarray(20, table).equals(original.subarray(20, table)) ||
              !data.subarray(table + 16 * count, first).equals(original.subarray(table + 16 * count, first)))
            throw Error('Changed WVG source ' + key);
          for (let j = 0; j < count; ++j) {
            const row = table + 16 * j;
            const at = data.readUInt32LE(row + 8), old = original.readUInt32LE(row + 8);
            const bytes = original.readUInt32LE(row + 12);
            const raw = bytes === data.readUInt32LE(row) * data.readUInt32LE(row + 4) * 4;
            const hash = raw ? createHash('sha256').update(original.subarray(old, old + bytes)).digest() :
                original.subarray(old + 4, old + 36);
            if (!data.subarray(row, row + 8).equals(original.subarray(row, row + 8)) ||
                (!raw && original.toString('ascii', old, old + 4) !== 'BC7M') ||
                data.toString('ascii', at, at + 4) !== 'AS6M' || !hash.equals(data.subarray(at + 4, at + 36)))
              throw Error('Wrong source for ' + key + ' texture ' + j);
          }
        } else {
          const manifest = b => JSON.parse(b.toString('utf8', 16, 16 + b.readUInt32LE(8)));
          const a = manifest(original), b = manifest(data);
          const geometry = (file, doc) => file.subarray(file.readUInt32LE(12) +
              Math.max(...doc.textures.map(t => t.offset + t.length)));
          if (!geometry(original, a).equals(geometry(data, b)) || a.id !== b.id || a.textures.length !== b.textures.length ||
              b.textures.some(t => t.format !== 'astc5') ||
              a.meshes.length !== b.meshes.length || a.clips.length !== b.clips.length)
            throw Error('Incompatible WGA ' + key);
          if (key === 'guardian.wga') guardianHash = createHash('sha256').update(data).digest('hex');
        }
      } else if (key === 'guardian.wgf') {
        file = path.join(converted, 'actors', key);
        const face = fs.readFileSync(file);
        if (face.toString('ascii', 0, 4) !== 'WGF1' || face.readUInt32LE(4) !== 1)
          throw Error('Invalid guardian face bank');
        faceHash = JSON.parse(face.toString('utf8', 16, 16 + face.readUInt32LE(8))).wgaSha256;
      } else {
        file = path.join(scratch, key);
        fs.writeFileSync(file, original, {flag: 'wx'});
      }
      entries.push({name: key, file});
    }
    if (replaced !== 1) throw Error('Missing texture payload ' + name);
    if (path.basename(name) === 'guardian.wrs' && (!guardianHash || guardianHash !== faceHash))
      throw Error('Guardian face must match the Android model');
    pack(path.join(dest, name), entries);
  } finally {
    for (const n of fs.readdirSync(scratch)) fs.unlinkSync(path.join(scratch, n));
    fs.rmdirSync(scratch);
  }
}
async function stage() {
  fs.mkdirSync(dest);
  for (const dir of ['licenses','media','ambient','defense','tutorial','gameplay-music','motion-packs','loading','world']) {
    const source = path.join(root, dir);
    for (const name of fs.readdirSync(source, {recursive: true})) {
      const file = path.join(source, name), target = path.join(dest, dir, name);
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) { fs.mkdirSync(target, {recursive: true}); continue; }
      if (!stat.isFile()) throw Error('Non-file in stage ' + name);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      if (dir === 'world' && /^(?:biome\d|village\d|actors[\\/]\w+)\.wrs$/.test(name)) {
        repack(path.join(dir, name));
      } else if (dir === 'world' && name.endsWith('.rgba')) {
        const sky = name.startsWith('sky-'), slope = name === 'water-slope.rgba';
        const [w,h] = sky ? [2048,1024] : slope ? [256,256] : [256,128];
        put(path.join(dir,name), await encode(sharp, fs.readFileSync(file), w, h, 6, sky, !sky));
      } else {
        try { fs.linkSync(file, target); } catch { fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL); }
      }
    }
  }
  put('licenses/astcenc.txt', fs.readFileSync(license));
  const {unpack} = await require('../../atlas-codec.cjs').codec(web);
  put('wild-ui.wgu', await uiAtlas(sharp, unpack(read('wild-ui.wgu'))));
  const menu = read('wild-menu.wgn'), version = menu.readUInt32LE(4);
  if (version !== 1 && version !== 2) throw Error('Invalid menu source');
  const {MeshoptDecoder} = createRequire(path.join(web,'package.json'))('meshoptimizer');
  await MeshoptDecoder.ready;
  let cursor = 96 + 32 * menu.readUInt32LE(8) + 4 * menu.readUInt32LE(12);
  const parts = [menu.subarray(0, cursor)];
  menu.writeUInt32LE(3, 4);
  for (let i = 24; i < 96; i += 12) {
    const w = menu.readUInt32LE(i), h = menu.readUInt32LE(i+4), n = menu.readUInt32LE(i+8);
    const src = menu.subarray(cursor, cursor + n);
    cursor += n;
    const rgba = version === 1 ? src : Buffer.alloc(w * h * 4);
    if (version === 2) MeshoptDecoder.decodeVertexBuffer(rgba, w*h, 4, src);
    const blocks = await encode(sharp, rgba, w, h, 4, false, true);
    menu.writeUInt32LE(blocks.length, i+8);
    parts.push(blocks);
  }
  if (cursor !== menu.length) throw Error('Invalid WGN length');
  put('wild-menu.wgn', Buffer.concat(parts));
  put('wild-labs.wgl', await labs(sharp, read('wild-labs.wgl')));
  console.log('Android ASTC assets ready', dest);
}
stage().catch(e => { console.error(e); process.exitCode = 1; });
