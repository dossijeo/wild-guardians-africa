'use strict';
// Preserve the exact RGBA8 bytes of the SDL ground material.
const fs = require('node:fs');
const [src, dest, propDest, geometry, indexFile] = process.argv.slice(2);
const {data, u, table, end, entries, subset} = require('./wgl.cjs').openPack(src);
const maps = entries.filter(m => m.name === 'ground');
if (maps.length !== 1) throw Error('Missing or duplicate ground');
const index = maps[0].texture;
const t = table + index * 16, offset = u(t + 8), bytes = u(t + 12);
if (u(t) !== 1024 || u(t + 4) !== 1024 || bytes !== 4194304 || offset < end || offset + bytes > data.length)
  throw Error('Invalid texture');
// All three cover meshes already share the ground atlas. Deliver that atlas once.
const cover = ['ground', 'tuft', 'verge'].map(name => entries.find(m => m.name === name));
if (cover.some(m => !m || m.texture !== index)) throw Error('Invalid meadow materials');
const props = entries.filter(m => m.name.startsWith('prop:'));
if (props.length !== 20) throw Error('Missing biome props');
// Emit consecutive slots together. A complete atlas and its geometry fit
// one staging reservation, irrespective of how many other atlases are used.
// The last header word points to the concatenated WVG records. Each
// record is copied verbatim; the common C++ reader verifies its source ID.
const wvg = fs.readFileSync(geometry);
const offsets = fs.readFileSync(indexFile, 'ascii').trim().split(/\s+/).map(Number);
if (offsets.length !== entries.length + 1 || offsets[0] !== 0 ||
    offsets.at(-1) !== wvg.length || offsets.some((v,i) => !Number.isSafeInteger(v) || (i && v <= offsets[i-1])))
  throw Error('Invalid geometry index');
function emit(fd, slots) {
  const page = subset(slots);
  const records = slots.map(mesh => {
    const j = entries.indexOf(mesh);
    return wvg.subarray(offsets[j],offsets[j+1]);
  });
  const length = records.reduce((n,r) => n+r.length, page.length);
  if (length > 46 * 1024 * 1024) throw Error('Object page exceeds upload budget');
  page.writeUInt32LE(length, 16);
  page.writeUInt32LE(page.length, 20);
  fs.writeFileSync(fd, page);
  for (const record of records) fs.writeFileSync(fd, record);
}
const ground = fs.openSync(dest, 'w');
try { emit(ground, cover); } finally { fs.closeSync(ground); }
const fd = fs.openSync(propDest, 'w');
try {
  for (let first = 0; first < props.length;) {
    let last = first + 1;
    while (last < props.length && props[last].texture === props[first].texture) ++last;
    const slots = props.slice(first, last);
    if (slots.some((m, i) => m.name !== 'prop:' + (first+i))) throw Error('Invalid slot order');
    emit(fd, slots);
    first = last;
  }
} finally {
  fs.closeSync(fd);
}
