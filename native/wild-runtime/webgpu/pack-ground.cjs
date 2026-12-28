'use strict';
// Preserve the exact RGBA8 bytes of the SDL ground material.
const fs = require('node:fs');
const [src, dest, propDest, geometry, indexFile] = process.argv.slice(2);
const {openPack, geometryWriter} = require('./wgl.cjs');
const pack = openPack(src), {data, u, table, end, entries} = pack;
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
const emit = geometryWriter(pack, geometry, indexFile);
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
