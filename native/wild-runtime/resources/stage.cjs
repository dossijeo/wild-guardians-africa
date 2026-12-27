'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {pack} = require('./pack.cjs');

// The common timeline, recovery data and laboratory remain shared.
function group(relative) {
  const name = path.posix.basename(relative);
  const sounds = /^(tutorial|defense|ambient|loading|media)\/[^/]+\.opus$/.exec(relative);
  if (sounds) return sounds[1] + '/audio.wrs';
  const cue = /^gameplay-music\/audio\/([AB])\/[^/]+\.opus$/.exec(relative);
  if (cue) return 'gameplay-music/audio/' + cue[1] + '.wrs';
  const stem = name.split('.')[0];
  if (/^world\/actors\/\w+\.wg[af]$/.test(relative) ||
      /^motion-packs\/\w+\.(wgm2|wgs1|wgc1|recovery\.wgs1)$/.test(relative))
    return 'world/actors/' + stem + '.wrs';
  if (/^world\/(?:(?:biome\d+|village\d+)\.wgl|geometry\/(?:biome\d+|village\d+)\.wvg)$/.test(relative))
    return 'world/' + stem + '.wrs';
  if (/^media\/(?:audio\/\d+-[a-z]+\.(?:wav|opus)|guides\/\d+\.png|images\/\d+-\d+\.png)$/.test(relative)) {
    const id = name.split(/[.-]/)[0];
    if (id.length !== 2 || +id < 1 || +id > 50) throw Error('Invalid cinematic ID ' + id);
    return 'media/act' + String(Math.ceil(+id / 5)).padStart(2, '0') + '.wrs';
  }
  return null;
}

function readMember(file, key) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    function read(pos, n) {
      const buf = Buffer.alloc(n);
      for (let i = 0; i < n;) {
        const got = fs.readSync(fd, buf, i, n - i, pos + i);
        if (!got) throw Error('Truncated WRS');
        i += got;
      }
      return buf;
    }
    const h = read(0, 24), count = h.readUInt32LE(4), end = h.readUInt32LE(8);
    if (h.readUInt32LE(0) !== 0x31535257 || h.readUInt32LE(12) || h.readBigUInt64LE(16) !== BigInt(size) ||
        !count || count > 65535 || end < 24 + count * 18 || end > 24 + count * 144 || end > size)
      throw Error('Invalid WRS header');
    const index = read(24, end - 24);
    let at = 0, last = end, previous = '', found;
    const seen = new Set();
    for (let i=0; i<count; i++) {
      const pos = Number(index.readBigUInt64LE(at)), n = Number(index.readBigUInt64LE(at+8));
      const len = index[at+16], name = index.toString('latin1', at+17, at+17+len);
      if (name.length !== len || !/^[a-zA-Z0-9_][-a-zA-Z0-9_.]{0,126}$/.test(name) ||
          name <= previous || seen.has(name.toLowerCase()) ||
          !n || pos !== Math.ceil(last/64)*64 || n > size-pos) throw Error('Invalid WRS directory');
      seen.add(name.toLowerCase());
      if (key === name) found = {pos, n};
      at += 17+len;
      previous = name;
      last = pos+n;
    }
    if (at !== index.length || last !== size || !found || found.n > 512*1024*1024)
      throw Error('Missing or invalid WRS member ' + key);
    return read(found.pos, found.n);
  } finally { fs.closeSync(fd); }
}

// Collect only assets that already passed the application's selection filter.
function planner(root, output) {
  const groups = new Map();
  function include(file) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    const dest = group(relative);
    if (/^gameplay-music\/[ab]\.wrs$/.test(relative) && fs.lstatSync(file).isFile()) return true;
    if (relative.endsWith('.wrs')) throw Error('Expected loose staging inputs');
    if (!dest) return true;
    if (!fs.lstatSync(file).isFile()) throw Error('Expected a regular asset');
    if (!groups.has(dest)) groups.set(dest, []);
    groups.get(dest).push({file, name:path.basename(file)});
    return false;
  }
  function finish() {
    for (const [dest, files] of groups) {
      const archive = path.join(output, dest);
      fs.mkdirSync(path.dirname(archive), {recursive:true});
      pack(archive, files);
      for (const {file, name} of files)
        if (!readMember(archive, name).equals(fs.readFileSync(file)))
          throw Error('WRS verification failed for ' + file);
    }
    return groups;
  }
  return {include, finish};
}
module.exports = {group, planner, readMember};
