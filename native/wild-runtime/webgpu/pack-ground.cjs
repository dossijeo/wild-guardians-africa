'use strict';
// Preserve the exact RGBA8 bytes of the SDL ground material.
const fs = require('node:fs');
const [src, dest, propDest] = process.argv.slice(2);
const {data, u, table, end, entries, subset} = require('./wgl.cjs').openPack(src);
const maps = entries.filter(m => m.name === 'ground');
if (maps.length !== 1) throw Error('Missing or duplicate ground');
const index = maps[0].texture;
const t = table + index * 16, offset = u(t + 8), bytes = u(t + 12);
if (u(t) !== 1024 || u(t + 4) !== 1024 || bytes !== 4194304 || offset < end || offset + bytes > data.length)
  throw Error('Invalid texture');
fs.writeFileSync(dest, data.subarray(offset, offset + bytes));

// Preserve WGL1 layout, omitting the ground (already delivered) and unrelated
// grass geometry. Images stay byte-identical to their desktop counterparts.
const props = entries.filter(m => m.name.startsWith('prop:'));
if (props.length !== 20) throw Error('Missing biome props');
// Emit consecutive slots together. A complete atlas and its geometry fit
// one staging reservation, irrespective of how many other atlases are used.
const fd = fs.openSync(propDest, 'w');
try {
  for (let first = 0; first < props.length;) {
    let last = first + 1;
    while (last < props.length && props[last].texture === props[first].texture) ++last;
    const page = subset(props.slice(first, last));
    if (page.length > 46 * 1024 * 1024) throw Error('Object page exceeds upload budget');
    fs.writeFileSync(fd, page);
    first = last;
  }
} finally {
  fs.closeSync(fd);
}
