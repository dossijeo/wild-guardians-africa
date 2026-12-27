'use strict';
const fs = require('node:fs');

// Read timing without resampling or re-encoding an authored Ogg Opus file.
function inspect(bytes) {
  let pos = 0, skip = 0, serial = 0, channels = 0, granule = 0, sequence = 0, last = false;
  while (pos < bytes.length) {
    if (last || pos + 27 > bytes.length || bytes.toString('latin1', pos, pos+4) !== 'OggS' ||
        bytes[pos+4] !== 0 || bytes.readUInt32LE(pos+18) !== sequence++)
      throw Error('Invalid Ogg page');
    const flags = bytes[pos+5], n = bytes[pos+26], begin = pos + 27 + n;
    let end = begin;
    if (begin > bytes.length) throw Error('Truncated segment table');
    for (let i=0; i<n; i++) end += bytes[pos+27+i];
    if (end > bytes.length) throw Error('Truncated Opus payload');
    if (!pos) {
      if (!(flags & 2) || end < begin + 19 || bytes.toString('latin1', begin, begin+8) !== 'OpusHead')
        throw Error('Expected Opus identification header');
      channels = bytes[begin+9];
      skip = bytes.readUInt16LE(begin+10);
      serial = bytes.readUInt32LE(pos+14);
    }
    if (serial !== bytes.readUInt32LE(pos+14)) throw Error('Multiple Opus streams');
    granule = Number(bytes.readBigInt64LE(pos+6));
    last = Boolean(flags & 4);
    pos = end;
  }
  if (!last || ![1,2].includes(channels) || !Number.isSafeInteger(granule) || granule <= skip)
    throw Error('Invalid Opus duration or channels');
  return {channels, frames:granule-skip};
}

function publish(bytes, target) {
  const metadata = inspect(bytes);
  const tmp = target + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, bytes, {flag:'wx'});
  try { fs.renameSync(tmp, target); }
  finally { fs.rmSync(tmp, {force:true}); }
  return metadata;
}
module.exports = {inspect, publish};
