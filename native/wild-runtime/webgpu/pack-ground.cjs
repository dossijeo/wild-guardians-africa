'use strict';
// Preserve the exact RGBA8 bytes of the SDL ground material.
const fs = require('node:fs');
const [src, dest, propDest] = process.argv.slice(2);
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

// Preserve WGL1 layout, omitting the ground (already delivered) and unrelated
// grass geometry. Images stay byte-identical to their desktop counterparts.
const props = [], used = new Map();
for (let pos = 24; pos < table; pos += 96) {
  if (data.toString('ascii', pos, pos + 5) !== 'prop:') continue;
  const id = u(pos + 48);
  if (id >= textures) throw Error('Invalid prop atlas');
  if (!used.has(id)) used.set(id, used.size);
  props.push(pos);
}
if (props.length !== 20) throw Error('Missing biome props');
const header = Buffer.alloc(24 + props.length * 96 + used.size * 16);
data.copy(header, 0, 0, 24);
header.writeUInt32LE(props.length, 8);
header.writeUInt32LE(used.size, 12);
const blocks = [header];
let cursor = header.length;
function append(start, length, at) {
  if (!length || start < end || start + length > data.length) throw Error('Invalid WGL range');
  header.writeUInt32LE(cursor, at);
  blocks.push(data.subarray(start, start + length));
  cursor += length;
}
let p = 24;
for (const src of props) {
  data.copy(header, p, src, src + 96);
  header.writeUInt32LE(used.get(u(src + 48)), p + 48);
  append(u(src + 60), u(src + 52) * 32, p + 60);
  append(u(src + 64), u(src + 56) * 4, p + 64);
  p += 96;
}
for (const id of used.keys()) {
  const src = table + 16 * id;
  data.copy(header, p, src, src + 16);
  append(u(src + 8), u(src + 12), p + 8);
  p += 16;
}
header.writeUInt32LE(cursor, 16);
fs.writeFileSync(propDest, Buffer.concat(blocks, cursor));
