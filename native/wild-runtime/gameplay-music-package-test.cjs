'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {convert, validateWindows} = require('./convert-gameplay-music.cjs');

async function test(root, dir) {
  const inputs = await convert(root);
  assert.equal(new Set(inputs).size,26);
  for (const file of inputs) assert.ok(path.isAbsolute(file) && fs.statSync(file).isFile());
  await convert(root,dir);
  const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
  const index = read(path.join(dir,'index.json'));
  assert.equal(index.codec,'opus-wrs');
  assert.equal(index.masterScale,.45);
  const web = await import(pathToFileURL(path.join(root,'src/audio/music-policy.js')).href);
  let byteCount = 0, windowCount = 0;
  for (const id of ['a','b']) {
    const pack = index.packs[id];
    const manifest = read(path.join(root,'public/content/music-' + id + '.json'));
    const {tracks, ...timing} = read(path.join(root,'public/content/music-windows-' + id + '.json'));
    assert.deepEqual(pack.source,manifest);
    assert.deepEqual(pack.timing,timing);
    assert.deepEqual(pack.policy,web.MUSIC_POLICIES[id]);
    for (const event of ['success','failure'])
      assert.deepEqual(pack.eventLevels[event],web.musicEventLevels(id,event));
    assert.equal(pack.tracks.length,10);
    const data = fs.readFileSync(path.join(dir,id+'.wrs'));
    const digest = crypto.createHash('sha256').update(data).digest('hex');
    byteCount += data.length;
    for (const [i,t] of pack.tracks.entries()) {
      const expected = manifest.tracks[i];
      assert.equal(t.file,id + '.wrs');
      assert.equal(t.sourceSha256,expected.sha256);
      assert.equal(t.frames,expected.frames24 * 2);
      assert.equal(data.length,t.bytes);
      assert.equal(digest,t.sha256);
      assert.equal(t.windows.length,tracks[i].windows.length);
      for (const [j,w] of t.windows.entries()) {
        const original = tracks[i].windows[j];
        assert.equal(w.startSample, original.startSample);
        assert.equal(w.endSample, original.endSample);
        const info = require('./audio/opus.cjs').inspect(data.subarray(w.startByte,w.endByte));
        assert.equal(info.frames,w.decodedSamples);
        assert.equal(info.channels,2);
      }
      windowCount += t.windows.length;
    }
  }
  const track = index.packs.a.tracks[0];
  const stride = track.windows[0].endSample;
  for (const bad of [{startSample:1}, {endByte:track.bytes + 1}, {decodedSamples:0}]) {
    const windows = track.windows.slice();
    windows[0] = {...windows[0],...bad};
    assert.throws(() => validateWindows({...track,windows},track.frames,stride), /Invalid music window/);
  }
  assert.throws(() => validateWindows(track,track.frames + 1,stride), /music window/);
  console.log('20 stems verified, %d bytes, %d windows',byteCount,windowCount);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'wild-music-'));
test(path.resolve(process.argv[2]),dir).finally(() => fs.rmSync(dir,{recursive:true,force:true}));
