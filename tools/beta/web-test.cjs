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

function menuNetwork(t, connection = {}) {
  const values = {navigator: {connection, onLine:true}, document: {hidden:false}};
  for (const [key, value] of Object.entries(values)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable:true, value});
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  t.mock.timers.enable({apis:['setTimeout']});
  return () => {
    t.mock.timers.tick(600);
    return new Promise(resolve => setImmediate(resolve));
  };
}

test('menu shares compressed selector and raw garden transfers with the foreground', async t => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const advance = menuNetwork(t);
  const bytes = Buffer.from('selector');
  const calls = [];
  let finish;
  const read = resourceReader({'selector.wgu':['pack.bin', bytes.length]}, base, (url, init) => {
    calls.push([String(url), init.priority]);
    if (calls.length === 1) return new Response(zlib.deflateSync(bytes));
    return new Promise(resolve => { finish = resolve; });
  });
  read.preload.start();
  read.preload.start();
  assert.equal(calls.length, 0);
  await advance();
  assert.deepEqual(calls, [[base+'pack.bin','low'], [base+'garden.bin','low']]);
  assert.equal(await (await read(new URL('selector.wgu',base))).text(), 'selector');
  const garden = read(new URL('garden.bin',base));
  read.preload.pause();
  finish(new Response('maize'));
  assert.equal(await (await garden).text(), 'maize');
  await advance();
  assert.equal(calls.length, 2);
});

test('skip speculative downloads on constrained connections and hidden pages', async t => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const advance = menuNetwork(t);
  for (const connection of [{saveData:true}, {effectiveType:'3g'}, {type:'cellular'}, {}]) {
    navigator.connection = connection;
    document.hidden = !Object.keys(connection).length;
    let calls = 0;
    const read = resourceReader({}, base, () => { calls++; return new Response('normal'); });
    read.preload.start();
    await advance();
    assert.equal(calls, 0);
    assert.equal(await (await read(new URL('selector.wgu',base))).text(), 'normal');
    assert.equal(calls, 1);
  }
});

test('a failed preload falls back to one normal fetch and a discarded request is aborted', async t => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const advance = menuNetwork(t);
  for (const action of ['foreground','clear','failure']) {
    let calls = 0, pending;
    const read = resourceReader({}, base, (url, options) => {
      calls++;
      if (!options?.priority) return new Response('normal');
      pending = options.signal;
      if (action === 'failure') return new Response(null, {status:503});
      return new Promise((resolve,reject) => pending.addEventListener('abort', () => reject(pending.reason)));
    });
    read.preload.start();
    await advance();
    const url = new URL('selector.wgu',base);
    if (action === 'foreground') {
      const controller = new AbortController();
      const work = read(url, {signal:controller.signal});
      controller.abort();
      await assert.rejects(work, {name:'AbortError'});
      assert.equal(calls, 1);
    } else {
      if (action === 'clear') read.preload.clear();
      assert.equal(await (await read(url)).text(), 'normal');
      assert.equal(calls, 2);
    }
    if (action !== 'failure') assert(pending.aborted);
  }
});

test('reserve eight seconds of opening before starting, yield below four or when buffering', async () => {
  const {canPreload} = await import('../../native/wild-runtime/webgpu/opening.mjs');
  const video = {currentTime: 9, duration: 42, readyState: 3};
  let until = 16.9;
  video.buffered = {length: 2, start: i => i ? 30 : 0, end: i => i ? 42 : until};
  assert(!canPreload(video, false)); // Ignore buffered portions beyond a gap.
  until = 17;
  assert(canPreload(video, false));
  until = 13;
  assert(canPreload(video, true));
  assert(!canPreload(video, false));
  until = 12.9;
  assert(!canPreload(video, true));
  video.currentTime = 41;
  assert(canPreload(video, false));
  for (const blocked of [{paused:true}, {seeking:true}, {ended:true}, {readyState:2}])
    assert(!canPreload({...video,...blocked}, true));
});

test('Brotli worker receives compressed data, verifies size and shuts down with the campaign', async t => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const orig = Object.getOwnPropertyDescriptor(globalThis,'Worker');
  let closed = 0, requests = 0;
  globalThis.Worker = class {
    constructor(url, options) {
      assert.equal(String(url), base+'brotli-worker.js');
      assert.equal(options.type,'module');
    }
    postMessage({id, packed}, transfers) {
      assert.equal(transfers[0], packed);
      const bytes = zlib.brotliDecompressSync(packed);
      queueMicrotask(() => this.onmessage({data:{id,bytes}}));
    }
    terminate() { ++closed; }
  };
  t.after(() => orig ? Object.defineProperty(globalThis,'Worker',orig) : delete globalThis.Worker);
  const bytes = Buffer.from('WGL'.repeat(10000));
  const read = resourceReader({'props.wgl':['x.bin',bytes.length,'br'],
    'bad.wgl':['x.bin',bytes.length-1,'br']},base,()=> {
    ++requests;
    return new Response(zlib.brotliCompressSync(bytes));
  });
  const result = await read(new URL('props.wgl',base));
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes);
  await assert.rejects(read(new URL('bad.wgl',base)),/Incomplete model/);
  read.preload.clear();
  assert.equal(closed, 1);
  assert.equal(requests, 2);
});

test('wall pages restore exact bytes with one texture across concurrent material choices', async t => {
  const {resourceReader} = await import('./web-fetch.mjs');
  const orig = Object.getOwnPropertyDescriptor(globalThis,'Worker');
  globalThis.Worker = class {
    postMessage({id,packed}) {
      const bytes = zlib.brotliDecompressSync(packed);
      queueMicrotask(()=>this.onmessage({data:{id,bytes}}));
    }
    terminate() {}
  };
  t.after(()=>orig ? Object.defineProperty(globalThis,'Worker',orig) : delete globalThis.Worker);
  const hits=[], blobs={'wall-atlas.bin':'rgba','a.bin':'AAaa','b.bin':'BBbb'};
  const read=resourceReader({'a.wgl':['a.bin',8,'br',2,4],'b.wgl':['b.bin',8,'br',2,4]},base,url=>{
    const name=url.pathname.split('/').pop();
    hits.push(name);
    return new Response(zlib.brotliCompressSync(Buffer.from(blobs[name])));
  });
  try {
    const pages = await Promise.all(['a','b'].map(async name=>(await read(new URL(name+'.wgl',base))).text()));
    assert.deepEqual(pages,['AArgbaaa','BBrgbabb']);
    assert.deepEqual(hits.sort(),Object.keys(blobs).sort());
  } finally { read.preload.clear(); }
});
