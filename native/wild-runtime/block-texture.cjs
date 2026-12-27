'use strict';
// Consume the offline bank only. Keep the GPU blocks, in descending mip size,
// without embedding a second copy, KTX metadata, or level alignment padding.
const crypto = require('node:crypto');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
function unpack(bytes, width, height, color) {
  const count = 1 + Math.floor(Math.log2(Math.max(width, height)));
  const u = off => bytes.readUInt32LE(off);
  const end = 80 + count * 24;
  if (bytes.length < end || bytes.toString('hex', 0, 12) !== 'ab4b5458203230bb0d0a1a0a' ||
      u(12) !== (color ? 146 : 145) || u(16) !== 1 || u(20) !== width || u(24) !== height ||
      u(28) || u(32) || u(36) !== 1 || u(40) !== count || u(44))
    throw Error('Invalid 2D BC7 KTX2 header');
  const levels = [];
  let next = bytes.length;
  for (let i = 0; i < count; ++i) {
    const header = 80 + i * 24;
    const start = Number(bytes.readBigUInt64LE(header));
    const size = Math.ceil(width / 4) * Math.ceil(height / 4) * 16;
    if (start < end || start % 16 || start + size > next ||
        bytes.readBigUInt64LE(header + 8) !== BigInt(size) ||
        bytes.readBigUInt64LE(header + 16) !== BigInt(size))
      throw Error('Invalid BC7 mip level ' + i);
    levels.push(bytes.subarray(start, start + size));
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
    next = start;
  }
  return Buffer.concat(levels);
}
module.exports = {hash, unpack};
