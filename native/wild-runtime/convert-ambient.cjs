'use strict';
// Reuse the bird and night loops from the garden.
const fs = require('node:fs'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const args = process.argv.slice(2), inputs = args[0] === '--inputs';
if (args.length !== 2) throw Error('Expected --inputs root | root outputDir');
const pub = path.resolve(args[inputs ? 1 : 0], 'public');
const manifest = path.join(pub, 'content/sfx.json');
const bank = JSON.parse(fs.readFileSync(manifest, 'utf8'));
const ids = ['amb_wind_soft', 'amb_insects', 'amb_river', 'amb_coast_mangrove'];
const clips = ids.map(id => {
  const cue = bank.items.find(v => v.id === id);
  if (!cue || !cue.loop || typeof cue.audio?.url !== 'string') throw Error('Missing ambient cue ' + id);
  const file = path.resolve(pub, cue.audio.url.replace(/^\/+/, ''));
  if (!file.startsWith(pub + path.sep) || !fs.statSync(file).isFile()) throw Error('Invalid cue ' + id);
  return {id, file};
});
if (inputs) {
  console.log(JSON.stringify([__filename, manifest, ...clips.map(c => c.file)]));
  return;
}
const dir = path.resolve(args[1]);
fs.mkdirSync(dir, {recursive: true});
for (const {id, file} of clips) {
  const r = spawnSync(process.env.WG_FFMPEG || 'ffmpeg',
      ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vn',
       '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', path.join(dir, id + '.wav')],
      {stdio: 'inherit', windowsHide: true});
  if (r.error || r.status) throw r.error || Error('ffmpeg failed ' + id);
}
