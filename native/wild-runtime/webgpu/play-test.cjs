'use strict';
// A separate browser harness serves a fresh static package, never the developer entry.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const [root, lib] = process.argv.slice(2);
const {chromium} = require(lib || 'playwright-core');
const types = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.wav': 'audio/wav',
  '.opus': 'audio/ogg',
  '.wrs': 'application/octet-stream',
  '.mp4': 'video/mp4'
};
// null means no Range header; false is malformed or unsatisfiable.
function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2]) || size <= 0) return false;
  let start, end;
  if (!m[1]) {
    const suffix = Number(m[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return false;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Number(m[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start)
      return false;
    end = Math.min(end, size - 1);
  }
  return {start, end};
}
const files = new Map();
function inspect(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory())
      inspect(p);
    else if (entry.isFile()) {
      const name = '/' + path.relative(root, p).split(path.sep).join('/');
      assert(!/\.(?:cjs|cpp|h)$|raid-motion|verify|test\.mjs/.test(name), name);
      files.set(name, p);
    }
  }
}
inspect(root);
const musicEnabled = fs.readFileSync(files.get('/event-catalog.mjs'), 'utf8').startsWith('export const musicEnabled = true;');
assert.equal([...files.keys()].filter(p => p.startsWith('/music/')).length, musicEnabled ? 44 : 0);
assert(!fs.readFileSync(files.get('/wild-webgpu.js'), 'utf8').includes('_wildProbe'));
const spatialRequests = new Set();
const server = http.createServer((req, res) => {
  if (req.url === '/engine/spatial-savanna.wasm' || req.url === '/engine/spatial-simd.wasm')
    spatialRequests.add(req.url);
  const file = files.get(req.url);
  if (!file || req.headers.host !== '127.0.0.1:' + server.address().port) {
    res.writeHead(req.url === '/favicon.ico' ? 204 : 404).end();
    return;
  }
  const size = fs.statSync(file).size;
  const range = parseRange(req.headers.range, size);
  if (range === false) {
    res.writeHead(416, {'Content-Range': `bytes */${size}`});
    res.end();
    return;
  }
  const headers = {
    'Content-Type': types[path.extname(file)] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Content-Length': range ? range.end - range.start + 1 : size
  };
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
  res.writeHead(range ? 206 : 200, headers);
  fs.createReadStream(file, range || undefined).pipe(res);
});
async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser, page;
  const errors = [], paths = [];
  const shots = process.env.WILD_HUD_PNG;
  const capture = async name => {
    if (shots) await page.screenshot({path: shots + '.' + name + '.png'});
  };
  try {
    browser = await chromium.launch({channel: 'msedge', headless: true, timeout: 20000});
    page = await browser.newPage({locale: 'es-ES', viewport: {width: 1280, height: 720}});

    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
      if (m.text().includes('Opening unavailable')) console.warn(m.text());
    });
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', req => paths.push(new URL(req.url()).pathname));
    await page.addInitScript(require('./observe-effects.cjs'));
    // Observe real Worker publications without issuing commands or altering replies.
    await page.addInitScript(() => {
      window.state = {};
      window.contacts = [];
      const events = window.lifecycle = {started: 0, closed: 0};
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          window.state = {};
          events.started++;
          this.addEventListener('message', ({data}) => {
            if (!data.frame) return;
            const size = new DataView(data.frame).getUint32(4, true);
            const s = JSON.parse(new TextDecoder().decode(new Uint8Array(data.frame, 12, size)));
            for (const list of [s.waterAudio, s.sowAudio, s.harvestAudio])
              for (const event of list ?? []) window.contacts.push(event);
            window.state = {
              day: s.day,
              time: s.elapsed,
              workers: s.workers,
              plants: s.placed?.plants?.length,
              hiring: s.hiring,
              reading: s.tutorial?.presentation?.id ?? '',
              guide: s.guide?.toolKind ?? '',
              note: s.note
            };
          });
        }
        terminate() {
          events.closed++;
          super.terminate();
        }
      };
    });
    const view = async name => {
      await page.waitForSelector('canvas[data-view="' + name + '"]', {timeout: 75000});
      await repaint();
    };
    const repaint = () => page.evaluate(
        () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const key = async k => {
      await page.keyboard.press(k);
      await repaint();
    };
    const click = async (x, y) => {
      await page.mouse.click(x, y);
      await repaint();
    };
    const wait = async fn => {
      await page.waitForFunction(fn, null, {timeout: 10000});
      await repaint();
    };
    async function dismiss(id) {
      // A reading may have multiple local pages before the Worker receives a dismissal.
      for (let i = 0; i < 8; i++) {
        if (await page.evaluate(() => state.reading) !== id) return;
        await key('Enter');
        await page.waitForTimeout(300);
      }
      throw Error('Reading still visible: ' + id);
    }
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await view('home');
    assert(!paths.some(p => /engine\/|hud.wgu|selector.wgu|sky-day|actors\//.test(p)));
    assert(!paths.includes('/intro.mp4'), 'Opening requested on home');
    assert(!paths.some(p => p.startsWith('/music/')), 'Gameplay music requested on home');
    assert(!paths.some(p => p.startsWith('/effects/')));
    await capture('home');
    await click(1215, 35);
    await wait(() => document.documentElement.lang === 'en');
    await click(35, 35);
    await wait(() => !JSON.parse(localStorage['wild.play.preferences']).sound);
    await click(35, 35);
    await page.setViewportSize({width: 390, height: 844});
    await repaint();
    await capture('portrait');
    await page.setViewportSize({width: 1280, height: 720});
    await repaint();
    await click(640, 495);
    await view('continue');
    await key('Escape');
    await view('home');
    await click(640, 410);
    await view('new');
    await key('Enter');
    await key('Enter');
    await page.waitForSelector('canvas[data-view="movie"]', {timeout: 10000});
    await page.waitForFunction(() => {
      const v = document.querySelector('video');
      return v && !v.paused && !v.muted && v.volume > 0 && v.readyState >= 2 && v.currentTime > .5;
    }, null, {timeout: 35000});
    await wait(() => lifecycle.started === 1);
    assert(paths.includes('/intro.mp4'), 'Opening video not requested');
    assert(
        !paths.some(p => p.startsWith('/tutorial/') && p.endsWith('.opus')),
        'Tutorial voice requested before opening ended');
    await capture('movie');
    const full = process.env.WILD_FULL_MOVIE === '1';
    await page.evaluate(() => {
      const v = document.querySelector('video');
      window.movie = {duration: v.duration, ended: false, seconds: v.currentTime};
      v.addEventListener('ended', () => {
        movie.ended = true;
        movie.seconds = v.currentTime;
      }, {capture: true});
      v.addEventListener('timeupdate', () => {
        movie.seconds = Math.max(v.currentTime, movie.seconds);
      });
    });
    if (!full) await page.locator('button#skip').click();
    await view('reveal');
    await page.waitForTimeout(260);
    await capture('reveal');
    const playback = await page.evaluate(() => window.movie);
    console.log('Opening', playback);
    assert.equal(playback.ended, full);
    assert(playback.duration > 41 && (full ? playback.seconds >= 41.7 : playback.seconds < 41));
    assert(!paths.some(p => p.startsWith('/tutorial/') && p.endsWith('.opus')));
    await page.waitForTimeout(460);
    await capture('descent');
    await view('game');
    assert.equal(await page.locator('video').count(), 0, 'Opening video was not released');
    await wait(() => state.reading === 'basic.introduction');
    assert(!paths.some(p => p.startsWith('/score/')), 'Score requested during opening');
    await page
        .waitForResponse(r => r.url().endsWith('guardian.wga') || r.url().endsWith('.opus'), {timeout: 3000})
        .catch(() => {});
    await capture('tutorial');
    assert(paths.some(p => p.endsWith('.opus')), 'Guide voice not requested');
    await dismiss('basic.introduction');
    await wait(() => state.reading === 'basic.center');
    await dismiss('basic.center');
    await wait(() => !state.reading);
    await key('b');
    await wait(() => state.guide === 'center');
    await key('n');
    await wait(() => state.reading === 'basic.plant');
    await dismiss('basic.plant');
    await wait(() => !state.reading);
    await key('c');
    await wait(() => state.guide === 'plant');
    // Frame the plot beyond the houses with the normal wheel input.
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, 350);
    await repaint();
    await click(1020, 555);
    await wait(() => state.hiring);
    await wait(() => playedEffects.includes('ui_buy'));
    assert.equal(await page.evaluate(() => playedEffects.filter(id => id === 'ui_buy').length), 1);
    for (const k of ['1', '2', '3', '4', 'Enter']) await key(k);
    await wait(() => state.reading === 'basic.work');
    await dismiss('basic.work');
    await wait(() => state.workers === 4 && state.time > 0);
    await capture('working');
    if (files.has('/score/index.json')) {
      await wait(() => playedScore.length >= 8);
      const played = await page.evaluate(() => [playedScore.slice(0,8), scoreRanges]);
      assert.equal(new Set(played[0].map(row => row[0])).size, 1, 'Stems started out of sync');
      assert(played[1].length >= 8 && played[1].every(([id,status,range])=>id === 'a' && status===206 && range));
      console.log('Score', played[0].length, 'synchronized stems', played[1].length, 'partial responses');
    }
    // Keep regular speed through the first action so the contact clock remains continuous.
    await page.waitForFunction(() => contacts.some(e => e.kind === 'soil'), null, {timeout: 45000});
    const rows = await page.evaluate(() => contacts);
    console.log('Work markers', rows.map(e => e.kind));
    for (const [start, marker] of [['plant-start','farm_sow'], ['plant-start','farm_seeds_drop'], ['can-start','soil']]) {
      const index = rows.findIndex(e => e.kind === marker);
      assert(index > 0 && rows.slice(0, index).some(e => e.kind === start &&
             e.workerId === rows[index].workerId && e.taskId === rows[index].taskId &&
             e.targetId === rows[index].targetId), 'Missing active task for ' + marker);
    }
    await wait(() => ['farm_sow','farm_seeds_drop','farm_watering_can','farm_water_soil']
        .every(id => playedEffects.includes(id)));
    await click(1218, 61);
    await click(640, 326);
    const preview = await page.evaluate(async () => {
      const store = (await import('./campaign-store.mjs')).campaignStore();
      try {
        // Wait for the IndexedDB commit itself. The input and PNG encoder
        // can both finish after the first paint following the click.
        const deadline = performance.now() + 10000;
        let rows = await store.list();
        while (!rows.length && performance.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 40));
          rows = await store.list();
        }
        if (rows.length !== 1) throw Error('Expected one committed save, found ' + rows.length);
        const png = await store.photo(rows[0].id);
        if (!png || png.type !== 'image/png') throw Error('Missing PNG on committed save');
        const bitmap = await createImageBitmap(png);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const colors = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
        return [canvas.width, canvas.height, new Set(colors).size];
      } finally {
        store.close();
      }
    });
    assert.deepEqual(preview.slice(0, 2), [256, 144]);
    assert(preview[2] > 128, 'Save preview is blank');
    async function leave() {
      await click(1170, 243);
      await click(809, 462);
      await view('home');
    }
    await leave();
    const openingRequests = paths.filter(p => p === '/intro.mp4').length;
    // Confirm that the real selector uploads the saved picture to its atlas.
    await page.evaluate(() => {
      const upload = GPUQueue.prototype.writeTexture;
      window.slotUploaded = false;
      GPUQueue.prototype.writeTexture = function(dest, data, layout, extent) {
        const result = upload.apply(this, arguments);
        if ((extent.width ?? extent[0]) === 256 && (extent.height ?? extent[1]) === 144 &&
            dest.texture.width >= 1024 && (dest.origin?.y ?? dest.origin?.[1]) === dest.texture.height - 144) {
          window.slotUploaded = true;
          GPUQueue.prototype.writeTexture = upload;
        }
        return result;
      };
    });
    await click(640, 495);
    await view('continue');
    await wait(() => window.slotUploaded);
    await capture('slots');
    await key('Enter');
    await view('game');
    assert.equal(await page.locator('video').count(), 0, 'Opening video appeared on continue');
    assert.equal(
        paths.filter(p => p === '/intro.mp4').length, openingRequests, 'Opening requested again on continue');
    await wait(() => lifecycle.started === 2 && state.time > 0 && state.workers === 4 && state.plants === 1);
    await capture('restored');
    const sounds = await page.evaluate(() => playedEffects);
    console.log('Event audio', sounds);
    assert.equal(sounds.filter(id => id === 'ui_buy').length, 1, 'Replayed purchase after restore');
    await leave();
    assert.equal(
        paths.filter(p => p === '/intro.mp4').length, openingRequests, 'Opening requested again on continue');
    const fixtures = process.env.WILD_HARVEST_FIXTURES;
    if (fixtures) {
      for (const late of [false, true]) {
        const name = late ? 'sabana714-mid-harvest' : 'sabana714-d3-before-paid-harvest';
        const snapshot = JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(fixtures,name+'.json.gz'))));
        await page.evaluate(async state => {
          const {campaignStore} = await import('./campaign-store.mjs');
          const store = campaignStore();
          try {
            state.slotId = crypto.randomUUID();
            await store.save(JSON.stringify(state));
          } finally {
            store.close();
          }
          window.contacts.length = 0;
          window.playedEffects.length = 0;
        }, snapshot);
        await click(640, 495);
        await view('continue');
        await key('Enter');
        await view('game');
        await wait(() => state.day === 3);
        if (!late) {
          await wait(() => state.hiring);
          await key('1');
          await key('Enter');
          await wait(() => !state.hiring && state.workers === 1);
        }
        await page.waitForFunction(() => contacts.some(e => e.kind === 'contact-stop'), null, {timeout: 60000});
        const result = await page.evaluate(() => ({markers:contacts.map(e=>e.kind), sounds:playedEffects}));
        console.log('Harvest', name, result);
        assert(result.markers.includes('contact-start'));
        for (const list of [result.markers, result.sounds]) {
          assert.equal(list.filter(id => id === 'farm_harvest_pick').length, late ? 0 : 1);
          assert(!list.includes('farm_plant_pull') && !list.includes('eco_item_pickup'));
        }
        await leave();
      }
    }
    // The Edge test client supports SIMD. Never download both planners.
    assert.deepEqual([...spatialRequests], ['/engine/spatial-simd.wasm']);
    const counts = await page.evaluate(() => lifecycle);
    const sessions = fixtures ? 4 : 2;
    assert.deepEqual(counts, {started: sessions, closed: sessions});
    assert.deepEqual(errors, []);
    const bytes = Array.from(files.values()).reduce((sum, p) => sum + fs.statSync(p).size, 0);
    console.log('Play', browser.version(), files.size, 'files', bytes, 'bytes', counts);
  } catch (e) {
    if (page) {
      console.error(errors);
      await capture('failure').catch(() => {});
      console.error(await page
                        .evaluate(
                            () =>
                                [document.querySelector('canvas').dataset.view,
                                 document.querySelector('output').textContent, state, lifecycle,
                                 contacts?.map(e=>e.kind),playedEffects])
                        .catch(() => null));
    }
    throw e;
  } finally {
    await browser?.close();
    server.close();
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
