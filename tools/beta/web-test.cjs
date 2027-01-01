'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {emit} = require('./web-pack.cjs');

const base = new URL('https://example.invalid/html/123/');
test('scoped loader streams original actor bytes and keeps Range requests intact', async () => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const bytes = Buffer.from('WGA1'.repeat(50000));
  const options = {signal: new AbortController().signal};
  const read = resourceReader({'actors/a.wga': ['actors/a.wga.bin', bytes.length],
                               'media/a.png': ['media/a.webp', 0]}, base, async (url, init) => {
    assert.equal(init, options);
    if (url.pathname.endsWith('.bin')) {
      assert.equal(url.href, base + 'actors/a.wga.bin');
      return new Response(zlib.deflateSync(bytes), {headers: {'Content-Length': '99'}});
    }
    if (url.pathname.endsWith('.webp')) return new Response(null, {status: 404});
    assert.equal(url.href, base + 'score/a.wrs');
    return new Response('range', {status: 206});
  });
  const actor = await read(new URL('actors/a.wga', base), options);
  assert.equal(+actor.headers.get('Content-Length'), bytes.length);
  assert.deepEqual(Buffer.from(await actor.arrayBuffer()), bytes);
  assert.equal((await read(new URL('media/a.png', base), options)).status, 404);
  assert.equal((await read(new URL('score/a.wrs', base), options)).status, 206);
});

test('reject truncated resource stream', async () => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const read = resourceReader({'a.wgl': ['a.bin', 3]}, base, async () => new Response('bad'));
  const r = await read(new URL('a.wgl', base));
  await assert.rejects(r.arrayBuffer());
});

test('only transform allowed release inputs and rewrite module imports including workers', async t => {
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wild-web-test-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  const dest = path.join(temp, 'site'), files = new Map();
  const source = path.join(temp, 'sample');
  fs.writeFileSync(source, 'import "./hud.mjs";\n');
  for (const name of ['hud.mjs', 'play.mjs', 'slot-menu.mjs', 'campaign-cinematic.mjs',
                       'actor-stream.mjs', 'placement-stream.mjs', 'engine/campaign-worker.mjs',
                       'ground0.wgl', 'effects/a.opus']) files.set(name, source);
  const page = path.join(temp, 'play.html');
  fs.writeFileSync(page, '<html><head></head><body></body></html>');
  files.set('index.html', page);
  assert.equal(await emit(files, dest), files.size + 1);
  const read = name => fs.readFileSync(path.join(dest, name));
  assert.deepEqual(zlib.inflateSync(read('ground0.wgl.bin')), fs.readFileSync(source));
  assert.deepEqual(read('effects/a.opus'), fs.readFileSync(source));
  const icon = read('index.html').toString().match(/href="data:image\/png;base64,([^"]+)"/);
  assert.ok(icon);
  const bytes = Buffer.from(icon[1], 'base64');
  assert.equal(bytes.readUInt32BE(16), 48);
  assert.equal(bytes.readUInt32BE(20), 48);
  assert.match(read('play.js').toString(), /readAsset as fetch/);
  assert.equal(read('engine/campaign-worker.js').toString(), 'import "./hud.js";\n');
  await assert.rejects(emit(files, dest), /EEXIST/);
});
