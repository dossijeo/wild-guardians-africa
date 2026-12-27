'use strict';
// Preserve authored sample positions while making each window independently decodable.
const fs = require('node:fs');
const path = require('node:path');
const {writeBank} = require('./audio/music-bank.cjs');
const {pathToFileURL} = require('node:url');

function validateWindows(track, frames, stride) {
  let next = 0;
  for (const w of track.windows) {
    const {startSample, endSample, firstSample, decodedSamples, startByte, endByte} = w;
    if (![startSample,endSample,firstSample,decodedSamples,startByte,endByte].every(Number.isSafeInteger) ||
        startSample !== next || endSample !== Math.min(next + stride, frames) || endSample <= next ||
        firstSample < 0 || firstSample > startSample || firstSample + decodedSamples < endSample ||
        startByte < 0 || endByte <= startByte || endByte > track.bytes)
      throw Error('Invalid music window ' + track.id + ' at ' + next);
    next = endSample;
  }
  if (next !== frames) throw Error('Incomplete music windows ' + track.id);
}

function loadPack(root, id, inputs) {
  const json = name => {
    const file = path.join(root, 'public/content', name + '-' + id + '.json');
    inputs.push(file);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const source = json('music'), ranges = json('music-windows');
  const frames = Math.round(source.duration * ranges.sampleRate);
  const stride = ranges.secondsPerWindow * ranges.sampleRate;
  if (!Number.isSafeInteger(frames) || frames <= 0 || !Number.isSafeInteger(stride) || stride <= 0 ||
      source.playbackRate !== 1 || !Number.isFinite(source.safetyGain) || !source.allStemsStartAtZero ||
      source.duration !== ranges.duration || ranges.version !== 2 || ranges.sampleRate !== 48000 ||
      source.tracks.length !== 10 || ranges.tracks.length !== source.tracks.length)
    throw Error('Invalid music manifest ' + id);

  const sections = new Set();
  let end = 0;
  for (const s of source.navigation.sections) {
    if (!s.id || sections.has(s.id) || !Number.isFinite(s.start) || !Number.isFinite(s.end) ||
        Math.abs(s.start - end) > 1e-5 || s.end <= s.start) throw Error('Invalid music section ' + id);
    sections.add(s.id);
    end = s.end;
  }
  if (Math.abs(end - source.duration) > 1e-5) throw Error('Incomplete music sections ' + id);
  for (const e of source.navigation.edges)
    if (!sections.has(e.source) || !sections.has(e.target)) throw Error('Unknown music edge ' + id);

  const tracks = source.tracks.map((t, i) => {
    const r = ranges.tracks[i];
    if (t.id !== 's' + i || t.id !== r.id || t.duration !== source.duration ||
        !Number.isSafeInteger(t.frames24) || t.frames24 * 2 !== frames ||
        !Number.isSafeInteger(t.bytes) || t.bytes !== r.bytes || !/^[a-f0-9]{64}$/.test(t.sha256) ||
        t.sha256 !== r.sha256 || t.data.url !== '/assets/' + t.sha256 + '.mp3' || t.data.url !== r.url)
      throw Error('Mismatched stem ' + id + '/' + i);
    validateWindows(r, frames, stride);
    inputs.push(path.join(root, 'public', r.url.slice(1)));
    return {id:t.id, file:id + '/' + t.id + '.mp3', frames, bytes:t.bytes, sha256:t.sha256, windows:r.windows};
  });
  const {tracks:ignored, ...timing} = ranges;
  return {source, timing, tracks};
}

async function convert(directory, output) {
  const root = path.resolve(directory);
  const policyFile = path.join(root,'src/audio/music-policy.js');
  const inputs = [__filename, policyFile];
  const packs = {a:loadPack(root,'a',inputs), b:loadPack(root,'b',inputs)};
  if (!output) return inputs;
  const {MUSIC_POLICIES, musicEventLevels} = await import(pathToFileURL(policyFile).href);
  for (const [id, pack] of Object.entries(packs)) {
    pack.policy = MUSIC_POLICIES[id];
    pack.eventLevels = {success:musicEventLevels(id,'success'), failure:musicEventLevels(id,'failure')};
    for (const levels of [...Object.values(pack.policy.levels), ...Object.values(pack.eventLevels)])
      if (!Array.isArray(levels) || levels.length !== pack.tracks.length || !levels.every(Number.isFinite))
        throw Error('Invalid music levels ' + id);
    fs.mkdirSync(output, {recursive:true});
    writeBank(root, output, id, pack.tracks);
    for (const track of pack.tracks)
      validateWindows(track, track.frames, pack.timing.secondsPerWindow * pack.timing.sampleRate);
  }
  const index = {version:1, codec:'opus-wrs', masterScale:.45, packs};
  const tmp = path.join(output,'index.'+process.pid+'.tmp');
  fs.writeFileSync(tmp, JSON.stringify(index));
  fs.renameSync(tmp, path.join(output,'index.json'));
  return index;
}

module.exports = {convert, validateWindows};
if (require.main === module) {
  const [a,b,...rest] = process.argv.slice(2);
  if (!a || !b || rest.length) throw Error('Expected --inputs ROOT | ROOT OUTPUT');
  const listing = a === '--inputs';
  convert(listing ? b : a, listing ? null : b).then(value => {
    if (listing) console.log(JSON.stringify(value));
  }).catch(error => {console.error(error);process.exitCode = 1;});
}
