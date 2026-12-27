'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {pack} = require('../resources/pack.cjs');
const {inspect} = require('./opus.cjs');

// One decode of the authoring track. Each requested six-second range is
// independent, with 100 ms of preroll and 20 ms of tail for warm filters.
// Keep timing in 48 kHz samples. Browser and native discard the same margins.
function encodeTrack(source, dir, track) {
  const count = track.windows.length;
  const outputs = [], filters = [], files = [];
  if (!/^s[0-9]$/.test(track.id) || !count || count > 40) throw Error('Invalid music track');
  let graph = '[0:a:0]aresample=48000,asplit=' + count;
  track.windows.forEach(({startSample, endSample}, i) => {
    const name = track.id + '-' + String(i).padStart(3, '0') + '.opus';
    const firstSample = Math.max(0, startSample - 4800), end = Math.min(endSample + 960, track.frames);
    graph += '[a'+i+']';
    filters.push('[a'+i+']atrim=start_sample='+firstSample+':end_sample='+end+',asetpts=PTS-STARTPTS[o'+i+']');
    outputs.push('-map','[o'+i+']','-map_metadata','-1','-ac','2','-ar','48000','-c:a','libopus',
                 '-threads','1','-fflags','+bitexact','-application','audio','-vbr','on','-b:a','128k',name);
    files.push({name, file:path.join(dir,name), firstSample, decodedSamples:end-firstSample});
  });
  execFileSync(process.env.WG_FFMPEG || 'ffmpeg', [
    '-nostdin','-v','error','-threads','1','-i',source,'-filter_complex_threads','1',
    '-filter_complex',[graph,...filters].join(';'), ...outputs
  ], {cwd:dir, windowsHide:true});
  for (const window of files) {
    const metadata = inspect(fs.readFileSync(window.file));
    if (metadata.channels !== 2 || metadata.frames !== window.decodedSamples)
      throw Error('Opus frame count mismatch for ' + window.name);
  }
  return files;
}

function writeBank(root, destination, id, tracks) {
  if (!/^[ab]$/.test(id)) throw Error('Invalid score bank');
  const dir = fs.mkdtempSync(path.join(destination, '.score-'));
  try {
    const groups = tracks.map(track => {
      const file = path.join(root,'public/assets',track.sha256 + '.mp3');
      const bytes = fs.readFileSync(file);
      if (bytes.length !== track.bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== track.sha256)
        throw Error('Source mismatch ' + track.file);
      return encodeTrack(file, dir, track);
    });
    const name = id+'.wrs', target = path.join(dir,name);
    const entries = new Map(pack(target,groups.flat()).map(e => [e.name,e]));
    const bytes = fs.statSync(target).size;
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');
    tracks.forEach((track,t) => {
      track.sourceSha256 = track.sha256;
      track.file = name;
      track.bytes = bytes;
      track.sha256 = sha256;
      track.windows = groups[t].map((w,i) => {
        const {offset,size} = entries.get(w.name);
        return {...track.windows[i], firstSample:w.firstSample, decodedSamples:w.decodedSamples,
                startByte:offset, endByte:offset+size};
      });
    });
    fs.renameSync(target, path.join(destination,name));
  } finally { fs.rmSync(dir,{force:true,recursive:true}); }
}
module.exports = {writeBank};
