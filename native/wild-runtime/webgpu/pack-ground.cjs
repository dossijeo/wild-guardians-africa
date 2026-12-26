'use strict';
// Preserve the exact RGBA8 bytes of the SDL ground material.
const fs = require('node:fs');
const [src, dest] = process.argv.slice(2);
const data = fs.readFileSync(src), u = i => data.readUInt32LE(i);
const meshes = u(8), textures = u(12), table = 24 + 96 * meshes, end = table + 16 * textures;
if (data.toString('ascii', 0, 4) !== 'WGL1' || u(4) !== 1 || u(16) !== data.length || end > data.length)
  throw Error('Invalid WGL1 ' + src);
let index;
for (let pos = 24; pos < table; pos += 96) {
  if (data.toString('ascii', pos, pos + 7) !== 'ground\0') continue;
  if (index !== undefined) throw Error('Duplicate ground');
  index = u(pos + 48);
}
if (index === undefined || index >= textures) throw Error('Missing ground');
const t = table + index * 16, offset = u(t + 8), bytes = u(t + 12);
if (u(t) !== 1024 || u(t + 4) !== 1024 || bytes !== 4194304 || offset < end || offset + bytes > data.length)
  throw Error('Invalid texture');
fs.writeFileSync(dest, data.subarray(offset, offset + bytes));
