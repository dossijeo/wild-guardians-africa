'use strict';
const {execFileSync} = require('node:child_process');
const {publish, inspect} = require('./opus.cjs');

// Offline conversion only. Trim and channel count are checked again by the
// runtime before a sample enters a looping buffer.
function encode(source, target, channels, kbps, expectedFrames = 0, filter = '') {
  const bytes = execFileSync(process.env.WG_FFMPEG || 'ffmpeg', [
    '-nostdin', '-hide_banner', '-v', 'error', '-i', source, '-map', '0:a:0',
    '-map_metadata', '-1', '-vn', ...(filter ? ['-af', filter] : []), '-ac', String(channels), '-ar', '48000',
    '-c:a', 'libopus', '-b:a', kbps + 'k', '-application', 'audio', '-vbr', 'on',
    '-fflags', '+bitexact', '-f', 'opus', 'pipe:1'
  ], {windowsHide:true, maxBuffer:16*1024*1024});
  const meta = inspect(bytes);
  if (meta.channels !== channels || (expectedFrames && meta.frames !== expectedFrames))
    throw Error('Opus layout changed for ' + source);
  return publish(bytes, target);
}
module.exports = {encode};
