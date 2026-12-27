'use strict';
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');

// WGL1 keeps its geometry directory. The BC7M image span carries a digest of
// the authoring pixels so the HD-source check can still identify each atlas.
function encodeAtlas(pixels, width, height) {
  const encoder = process.env.WILD_ATLAS_ENCODER;
  if (!encoder || width !== height || width < 4 || width > 2048 || width & (width - 1)) return pixels;
  if (pixels.length !== width * height * 4) throw Error('Invalid RGBA world texture');
  let length = 0;
  for (let w = width; w; w >>= 1) length += Math.max(w, 4) ** 2;
  const blocks = execFileSync(encoder, [String(width)], {
    input:pixels, windowsHide:true, maxBuffer:length + 4096,
  });
  if (blocks.length !== length) throw Error('Invalid world BC7 chain');
  return Buffer.concat([Buffer.from('BC7M'), createHash('sha256').update(pixels).digest(), blocks]);
}
// A running validation package may still be linked to the preceding file.
function publish(file, bytes) {
  const fs = require('node:fs');
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, bytes, {flag:'wx'});
  try { fs.renameSync(temp, file); }
  finally { fs.rmSync(temp, {force:true}); }
}
module.exports = {encodeAtlas, publish};
