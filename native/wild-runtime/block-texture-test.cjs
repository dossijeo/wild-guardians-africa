'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {unpack} = require('./block-texture.cjs');

function fixture() {
  // 8 x 4, then 4 x 2, 2 x 1 and 1 x 1. KTX stores the smallest level first.
  const data = Buffer.alloc(272);
  data.write('ab4b5458203230bb0d0a1a0a', 0, 'hex');
  [146,1,8,4,0,0,1,4,0].forEach((value,i) => data.writeUInt32LE(value, 12 + i * 4));
  let end = data.length;
  for (let mip = 0; mip < 4; ++mip) {
    const bytes = mip ? 16 : 32;
    const header = 80 + mip * 24;
    data.writeBigUInt64LE(BigInt(end - bytes), header);
    data.writeBigUInt64LE(BigInt(bytes), header + 8);
    data.writeBigUInt64LE(BigInt(bytes), header + 16);
    data.fill(mip, end - bytes, end);
    end -= bytes;
  }
  return data;
}

test('repack BC7 mip chain and retain the complete last blocks', () => {
  const b = fixture();
  const levels = unpack(b, 8, 4, true);
  assert.deepEqual(levels, Buffer.concat([0,0,1,2,3].map(x => Buffer.alloc(16,x))));
  b.writeUInt32LE(145, 12);
  assert.deepEqual(unpack(b, 8, 4, false), levels);
});

test('reject incompatible, truncated, overlapping or oversized block payloads', () => {
  const b = fixture();
  assert.throws(() => unpack(b, 4, 8, true));
  assert.throws(() => unpack(b, 8, 4, false));
  assert.throws(() => unpack(b.subarray(0, -1), 8, 4, true));
  for (const [at,value] of [[0,0],[28,2],[36,6],[40,1],[44,1],[80,0],[104,240],[112,0],[120,17],[156,1]]) {
    const bad = Buffer.from(b);
    bad.writeUInt32LE(value, at);
    assert.throws(() => unpack(bad, 8, 4, true));
  }
});
