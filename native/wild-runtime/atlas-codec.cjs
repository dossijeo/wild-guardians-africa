'use strict';
// A pixel is a four-byte record. Predict the channels independently and keep
// alpha exactly, including the transparent gutter between adjacent glyphs.
const {createRequire} = require('node:module');
const path = require('node:path');
async function codec(root) {
  const local = createRequire(path.resolve(root, 'package.json'));
  const {MeshoptEncoder: encoder, MeshoptDecoder: decoder} = local('meshoptimizer');
  await Promise.all([encoder.ready, decoder.ready]);
  function decode(data, count) {
    if (!Number.isSafeInteger(count) || count < 1 || count > 8192 * 8192)
      throw Error('Invalid atlas size');
    const rgba = Buffer.alloc(count * 4);
    decoder.decodeVertexBuffer(rgba, count, 4, data);
    return rgba;
  }
  function encode(rgba) {
    const data = Buffer.from(encoder.encodeVertexBuffer(rgba, rgba.length / 4, 4));
    if (!decode(data, rgba.length / 4).equals(rgba)) throw Error('Atlas round trip failed');
    return data;
  }
  function unpack(atlas) {
    if (atlas.length < 20 || atlas.toString('ascii', 0, 4) !== 'WGUI') throw Error('Invalid atlas');
    const version = atlas.readUInt32LE(4);
    const width = atlas.readUInt32LE(8), height = atlas.readUInt32LE(12), count = atlas.readUInt32LE(16);
    const offset = 20 + count * 64;
    if (!width || !height || width > 4096 || height > 4096 || count > 10000 || offset >= atlas.length)
      throw Error('Invalid atlas table');
    if (version === 1 && atlas.length === offset + width * height * 4) return atlas;
    if (version !== 2) throw Error('Invalid atlas version or size');
    const header = Buffer.from(atlas.subarray(0, offset));
    header.writeUInt32LE(1, 4);
    return Buffer.concat([header, decode(atlas.subarray(offset), width * height)]);
  }
  return {encode, unpack};
}
module.exports = {codec};
