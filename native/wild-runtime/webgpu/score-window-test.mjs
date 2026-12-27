import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {decodeWindow} from './score-window.mjs';

const url = new URL('https://example.test/a.mp3');
const entry = {startByte: 10, endByte: 14, bytes: 30, firstSample: 0, decodedSamples: 480};
const context = (rate = 48000, length = 480, channels = 2) => ({
  sampleRate: rate, async decodeAudioData(data) {
    assert.equal(data.byteLength, 4);
    return {sampleRate: rate, numberOfChannels: channels, length};
  }
});
function response(data = [1,2,3,4], headers = {'Content-Range': 'bytes 10-13/30'}, status = 206) {
  return new Response(new Uint8Array(data), {status, headers});
}
test('bounded exclusive range and raw decoded buffer', async () => {
  let request;
  const result = await decodeWindow(context(), url, entry, undefined, async (u, options) => {
    request = options; assert.equal(u, url); return response();
  });
  assert.equal(request.headers.Range, 'bytes=10-13');
  assert.equal(result.length, 480);
});
test('rejects full file, wrong headers, truncated and excessive bodies', async () => {
  for (const r of [response([1,2,3,4], {}, 200), response([1,2,3,4], {'Content-Range':'bytes 10-14/30'}),
    response([1,2,3]), response([1,2,3,4,5]), response([1,2,3,4], {'Content-Range':'bytes 10-13/30','Content-Length':'9'})])
    await assert.rejects(decodeWindow(context(), url, entry, undefined, async () => r));
});
test('validates PCM format and source-rate rounding', async () => {
  const load = async () => response();
  await assert.rejects(decodeWindow(context(48000, 479), url, entry, undefined, load));
  await assert.rejects(decodeWindow(context(48000, 480, 1), url, entry, undefined, load));
  assert.equal((await decodeWindow(context(44100, 440), url, entry, undefined, load)).length, 440);
  await assert.rejects(decodeWindow(context(44100, 439), url, entry, undefined, load));
});
test('rejects invalid metadata and abort before and during decode', async () => {
  await assert.rejects(decodeWindow(context(), url, {...entry,endByte:31}, undefined, async () => response()));
  await assert.rejects(decodeWindow(context(44100), url, {...entry,firstSample:1}, undefined, async () => response()));
  const controller = new AbortController(); controller.abort();
  await assert.rejects(decodeWindow(context(), url, entry, controller.signal), {name:'AbortError'});
  const next = new AbortController();
  const c = {sampleRate:48000, async decodeAudioData() { next.abort(); return {length:480,sampleRate:48000,numberOfChannels:2}; }};
  await assert.rejects(decodeWindow(c, url, entry, next.signal, async () => response()), {name:'AbortError'});
});
test('real index windows fit their track files and bounded range', {skip: !process.env.WILD_WEB_MUSIC_DIR}, async () => {
  const dir = path.resolve(process.env.WILD_WEB_MUSIC_DIR);
  const index = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'));
  for (const pack of Object.values(index.packs)) {
    assert.equal(pack.source.sourceSampleRate, 48000);
    for (const track of pack.tracks) {
      assert.equal((await stat(path.join(dir, track.file))).size, track.bytes);
      for (const w of track.windows) {
        assert.ok(Number.isSafeInteger(w.startByte) && w.startByte >= 0 && w.endByte > w.startByte &&
          w.endByte <= track.bytes && w.endByte - w.startByte <= 4 * 1024 * 1024);
        assert.ok(w.firstSample <= w.startSample && w.endSample <= w.firstSample + w.decodedSamples);
        assert.ok(!w.recipe);
      }
    }
  }
});
