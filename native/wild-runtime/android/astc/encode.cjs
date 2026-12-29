'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {execFileSync} = require('node:child_process');

// All inputs are original RGBA pixels, never a transcoded desktop block.
async function encode(sharp, rgba, width, height, block, srgb, mips) {
  const exe = process.env.WILD_ANDROID_ASTC;
  const cache = process.env.WILD_ANDROID_ASTC_CACHE;
  if (!exe || !cache || rgba.length !== width * height * 4 || ![4, 5, 6].includes(block))
    throw Error('Invalid ASTC build inputs');
  const args = [width, height, block, +srgb, +mips].map(String);
  const digest = createHash('sha256').update('v1:astcenc-5.7.1-fast:' + args.join(':')).update(rgba).digest('hex');
  fs.mkdirSync(cache, {recursive: true});
  const file = path.join(cache, digest + '.blocks');
  const sizes = [];
  let bytes = 0;
  for (let w = width, h = height;; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    sizes.push([w, h]);
    bytes += Math.ceil(w / block) * Math.ceil(h / block) * 16;
    if (!mips || (w === 1 && h === 1)) break;
  }
  if (fs.existsSync(file) && fs.statSync(file).size === bytes) return fs.readFileSync(file);
  const levels = [rgba];
  for (const [w, h] of sizes.slice(1)) {
    let image = sharp(rgba, {raw: {width, height, channels: 4}});
    if (srgb) image = image.gamma();
    levels.push(await image.resize(w, h, {fit: 'fill'}).raw().toBuffer());
  }
  const input = levels.length === 1 ? rgba : Buffer.concat(levels);
  const blocks = execFileSync(exe, args, {input, windowsHide: true, maxBuffer: bytes + 4096});
  if (blocks.length !== bytes) throw Error('Invalid ASTC output size');
  const tmp = file + '.' + randomUUID();
  fs.writeFileSync(tmp, blocks, {flag: 'wx'});
  fs.renameSync(tmp, file);
  return blocks;
}

async function world(sharp, rgba, w, h, block = 6) {
  const blocks = await encode(sharp, rgba, w, h, block, false, true);
  return Buffer.concat([Buffer.from('AS' + block + 'M'), createHash('sha256').update(rgba).digest(), blocks]);
}
// Sprite coordinates are pixel offsets. Pad the outer texture only, so the
// mobile block grid and the area reserved for save previews remain aligned.
async function uiAtlas(sharp, raw) {
  const offset = 20 + 64 * raw.readUInt32LE(16);
  const w = raw.readUInt32LE(8), h = raw.readUInt32LE(12);
  if (!w || !h || w > 4096 || h > 4096 || raw.readUInt32LE(4) !== 1 || raw.length !== offset + 4*w*h)
    throw Error('Invalid unpacked UI atlas');
  const width = (w+3) & ~3, height = (h+3) & ~3;
  const header = Buffer.from(raw.subarray(0, offset));
  header.writeUInt32LE(3, 4);
  header.writeUInt32LE(width, 8);
  header.writeUInt32LE(height, 12);
  let pixels = raw.subarray(offset);
  if (width !== w || height !== h) {
    pixels = Buffer.alloc(4*width*height);
    for (let y=0; y<h; y++) raw.copy(pixels, 4*y*width, offset+4*y*w, offset+4*(y+1)*w);
  }
  return Buffer.concat([header, await encode(sharp, pixels, width, height, 4, false, false)]);
}

// Rebuild only the texture directory and payload. The geometry bytes and
// offsets must still match the companion virtual geometry compiled from lab.
async function labs(sharp, lab) {
  if (lab.length < 24 || lab.toString('ascii', 0, 4) !== 'WGL1' ||
      lab.readUInt32LE(4) !== 1 || lab.readUInt32LE(16) !== lab.length)
    throw Error('Invalid labs WGL');
  const start = 24 + lab.readUInt32LE(8)*96, count = lab.readUInt32LE(12);
  if (!count || start + count*16 > lab.length) throw Error('Invalid labs texture table');
  let length = lab.readUInt32LE(start + 8);
  if (length < start + count*16 || length > lab.length) throw Error('Invalid labs geometry');
  const header = Buffer.from(lab.subarray(0, start + count*16));
  const output = [header, lab.subarray(header.length, length)];
  let cursor = length;
  for (let i = start; i < start + count*16; i += 16) {
    const w = lab.readUInt32LE(i), h = lab.readUInt32LE(i+4), offset = lab.readUInt32LE(i+8);
    const size = lab.readUInt32LE(i+12);
    if (!w || !h || offset !== cursor || size !== w*h*4 || size > lab.length-offset)
      throw Error('Expected contiguous original RGBA textures in labs');
    cursor += size;
    const bytes = await world(sharp, lab.subarray(offset, cursor), w, h, 4);
    const pad = (16 - (length + 36) % 16) % 16;
    output.push(Buffer.alloc(pad), bytes);
    header.writeUInt32LE(length + pad, i+8);
    header.writeUInt32LE(bytes.length, i+12);
    length += pad + bytes.length;
  }
  if (cursor !== lab.length) throw Error('Unexpected trailing labs data');
  header.writeUInt32LE(length, 16);
  return Buffer.concat(output, length);
}
module.exports = {encode, world, uiAtlas, labs};
