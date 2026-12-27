'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const align = n => Math.ceil(n / 64) * 64;
function write(fd, bytes) {
  for (let i = 0; i < bytes.length;) {
    const n = fs.writeSync(fd, bytes, i, bytes.length - i);
    if (!n) throw Error('Short WRS write');
    i += n;
  }
}

// Entries are flat, case-sensitive logical names, never filesystem paths.
// The build owns the inputs. Publish a new pack only after all members arrive.
function pack(output, files) {
  if (!files.length || files.length > 65535) throw Error('Invalid WRS count');
  const seen = new Set();
  const entries = files.map(({name, file}) => {
    if (!/^[a-zA-Z0-9_][-a-zA-Z0-9_.]{0,126}$/.test(name) || seen.has(name.toLowerCase()))
      throw Error('Invalid or duplicate WRS key ' + name);
    seen.add(name.toLowerCase());
    const st = fs.lstatSync(file);
    if (!st.isFile() || !st.size) throw Error('Invalid WRS input ' + file);
    return {name, file, size:st.size};
  }).sort((a,b) => a.name < b.name ? -1 : 1);
  const end = entries.reduce((n, e) => n + 17 + e.name.length, 24);
  const index = Buffer.alloc(align(end));
  index.write('WRS1');
  index.writeUInt32LE(entries.length, 4);
  index.writeUInt32LE(end, 8);
  let length = index.length, pos = 24;
  for (const e of entries) {
    e.offset = align(length);
    length = e.offset + e.size;
    if (!Number.isSafeInteger(length)) throw Error('WRS too large');
    index.writeBigUInt64LE(BigInt(e.offset), pos);
    index.writeBigUInt64LE(BigInt(e.size), pos + 8);
    index[pos + 16] = e.name.length;
    index.write(e.name, pos + 17, 'ascii');
    pos += 17 + e.name.length;
  }
  index.writeBigUInt64LE(BigInt(length), 16);

  const tmp = output + '.' + randomUUID() + '.tmp';
  const scratch = Buffer.allocUnsafe(256 * 1024);
  const fd = fs.openSync(tmp, 'wx');
  try {
    try {
      write(fd, index);
      let cursor = index.length;
      for (const e of entries) {
        write(fd, Buffer.alloc(e.offset - cursor));
        const source = fs.openSync(e.file, 'r');
        try {
          let count = 0;
          for (;;) {
            const n = fs.readSync(source, scratch, 0, scratch.length, null);
            if (!n) break;
            count += n;
            if (count > e.size) break;
            write(fd, scratch.subarray(0, n));
          }
          if (count !== e.size) throw Error('WRS source size changed');
        } finally { fs.closeSync(source); }
        cursor = e.offset + e.size;
      }
    } finally { fs.closeSync(fd); }
    fs.linkSync(tmp, output); // exclusive publication in a fresh staging directory
  } finally { fs.unlinkSync(tmp); }
  return entries;
}
module.exports = {pack};

if (require.main === module) {
  const [out, ...files] = process.argv.slice(2);
  if (!out || !files.length) throw Error('Usage: node pack.cjs <output.wrs> <files...>');
  pack(out, files.map(file => ({name:path.basename(file), file})));
}
