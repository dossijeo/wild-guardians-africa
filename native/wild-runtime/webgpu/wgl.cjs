'use strict';
const fs = require('node:fs');
// Rebase the mesh and atlas ranges. No decoding or recompression.
function openPack(src) {
  const data = fs.readFileSync(src), u = i => data.readUInt32LE(i);
  const meshes = u(8), textures = u(12), table = 24 + 96 * meshes, end = table + 16 * textures;
  if (data.toString('ascii', 0, 4) !== 'WGL1' || u(4) !== 1 || u(16) !== data.length || end > data.length)
    throw Error('Invalid WGL1 ' + src);
  const entries = [];
  for (let pos = 24; pos < table; pos += 96) {
    const at = data.indexOf(0, pos);
    if (at <= pos || at >= pos + 48 || u(pos + 48) >= textures) throw Error('Invalid WGL mesh');
    entries.push({name: data.toString('utf8', pos, at), pos, texture: u(pos + 48)});
  }
  function subset(entries) {
    const props = entries.map(e => e.pos), used = new Map();
    for (const e of entries)
      if (!used.has(e.texture)) used.set(e.texture, used.size);
    const header = Buffer.alloc(24 + props.length * 96 + used.size * 16);
    data.copy(header, 0, 0, 24);
    header.writeUInt32LE(props.length, 8);
    header.writeUInt32LE(0, 20);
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
    return Buffer.concat(blocks, cursor);
  }
  return {data, u, table, end, entries, subset};
}
function geometryWriter({entries, subset}, geometry, indexFile) {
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
  return emit;
}
module.exports = {openPack, geometryWriter};
