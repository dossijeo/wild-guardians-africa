'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {encode} = require('./encode.cjs');
const [source, output] = process.argv.slice(2);
const index = JSON.parse(fs.readFileSync(path.join(source, 'cortes.json')));
if (index.formato !== 'WAV PCM16' || index.canales !== 2 || index.sample_rate !== 48000)
  throw Error('Unsupported cue source');
const written = new Set();
for (const bank of ['A','B']) {
  fs.mkdirSync(path.join(output, 'audio', bank), {recursive:true});
  for (const clip of index.cortes) {
    if (clip.id === 'WG_05') continue;
    const entry = clip.bancos[bank];
    const expected = 'audio/' + bank + '/' + clip.id + '.wav';
    if (!/^WG_[0-9]{2}_[a-z]+$/.test(clip.id) || expected !== entry.archivo ||
        !Number.isSafeInteger(entry.frames) || entry.frames < 1 || written.has(expected))
      throw Error('Invalid source cue ' + clip.id);
    written.add(expected);
    entry.archivo = expected.replace(/\.wav$/, '.opus');
    encode(path.join(source, expected), path.join(output, entry.archivo), 2, 128, entry.frames);
    // The source peak is not a measurement of the encoded clip.
    entry.pico_original_dBFS = entry.pico_dBFS;
    delete entry.pico_dBFS;
  }
}
if (written.size !== 44) throw Error('Missing audio cues');
index.formato = 'Ogg Opus';
const name = path.join(output, 'cortes.json');
fs.writeFileSync(name+'.tmp',JSON.stringify(index));
fs.renameSync(name+'.tmp',name);
