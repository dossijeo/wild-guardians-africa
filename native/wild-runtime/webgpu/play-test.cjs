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
  '.png': 'image/png',
  '.webp': 'image/webp',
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
const ext = files.has('/event-catalog.mjs') ? 'mjs' : 'js';
const musicEnabled = fs.readFileSync(files.get('/event-catalog.' + ext), 'utf8').startsWith('export const musicEnabled = true;');
assert.equal([...files.keys()].filter(p => p.startsWith('/music/')).length, musicEnabled ? 44 : 0);
assert(!fs.readFileSync(files.get('/wild-webgpu.js'), 'utf8').includes('_wildProbe'));
async function storedSlots({expected, photo = false}) {
  const request = req => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const db = await request(indexedDB.open('wild-runtime-native-campaigns'));
  try {
    const deadline = performance.now() + 10000;
    for (;;) {
      const tx = db.transaction(['rows', 'saves'], 'readonly');
      const [rows, saves] = await Promise.all(['rows', 'saves'].map(n => request(tx.objectStore(n).getAll())));
      if (rows.length === expected && saves.length === expected) {
        for (const {key, row} of rows) {
          const j = JSON.parse(saves.find(r => r.key === key).text);
          if (j.slotId !== row.id || j.wildSession !== 1 || 'workerNativeAuthorityCheckpoint' in j)
            throw Error('Expected native slot matching the summary');
        }
        if (!photo) return rows.map(({row}) => row.id);
        const png = rows[0].preview;
        if (!png || png.type !== 'image/png') throw Error('Missing PNG on committed save');
        const bitmap = await createImageBitmap(png);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const colors = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
        return [canvas.width, canvas.height, new Set(colors).size];
      }
      if (performance.now() > deadline) throw Error('Unexpected slot counts ' + [rows.length, saves.length]);
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  } finally {
    db.close();
  }
}
const workerRequests = new Set();
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/engine/') && req.url.endsWith('.wasm')) workerRequests.add(req.url);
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
    const context = await browser.newContext({locale: 'es-ES', viewport: {width: 1280, height: 720}});
    const peer = await context.newPage();
    const origin = 'http://127.0.0.1:' + server.address().port;
    await peer.route(origin + '/storage', route => route.fulfill({contentType: 'text/html', body: '<title>QA</title>'}));
    await peer.goto(origin + '/storage');
    await peer.addScriptTag({url: '/wild-webgpu.js'});
    await peer.evaluate(async ext => {
      const {campaignStore} = await import('./campaign-store.' + ext);
      const module = await createWildGpu();
      const open = indexedDB.open.bind(indexedDB);
      for (const mode of ['abort', 'throw']) {
        let calls = 0;
        const store = campaignStore({native: true, module});
        indexedDB.open = (...args) => {
          if (++calls === 1 && mode === 'throw') throw new DOMException('Transient open failure');
          const req = open(...args);
          if (calls === 1) req.addEventListener('upgradeneeded', () => req.transaction.abort());
          return req;
        };
        try {
          const failed = await Promise.allSettled([store.list(), store.list()]);
          if (calls !== 1 || failed.some(r => r.status !== 'rejected')) throw Error('Open not shared');
          await Promise.all([store.list(), store.list()]);
          if (calls !== 2) throw Error('Open not retried');
          store.close();
          if (await store.list().then(() => true, () => false)) throw Error('Reopened closed store');
        } finally {
          delete indexedDB.open;
          store.close();
        }
      }
      window.peerStore = campaignStore({native: true, module});
    }, ext);
    page = await context.newPage();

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
      window.hudFacts = [];
      // A screenshot can take longer than the entire camera descent. Check the
      // request against the reveal boundary in the page, before sending it.
      let lessonPresented = false;
      const fetchResource = window.fetch;
      window.menuDownloads = [];
      window.fetch = function(input, ...args) {
        const path = new URL(input?.url ?? input, location.href).pathname;
        if (/selector\.wgu|sky-(day|night)|actors\/|placed\d+\.wgl|garden\.bin/.test(path))
          window.menuDownloads.push([path, document.querySelector('#wild')?.dataset.view, args[0]?.priority]);
        if (window.firstVoice === undefined &&
            /\/tutorial\/[^/]+\.opus$/.test(new URL(input?.url ?? input, location.href).pathname)) {
          window.firstVoice = {lessonPresented, openingVisible: !!document.querySelector('video')};
        }
        return fetchResource.call(this, input, ...args);
      };
      const events = window.lifecycle = {started: 0, closed: 0};
      const trials = window.trials = {started: 0, closed: 0};
      window.Worker = class extends Worker {
        postMessage(message, ...rest) {
          if (!this.trial && message.command?.action === 'tutorialPresent') lessonPresented = true;
          if (message.command?.action === 'start') {
            this.trial = !message.initialTerrain;
            if (this.trial) trials.started++;
            else {
              window.state = {};
              events.started++;
            }
          }
          super.postMessage(message, ...rest);
        }
        constructor(...args) {
          super(...args);
          this.addEventListener('message', ({data}) => {
            if (this.trial || !data.frame) return;
            const size = new DataView(data.frame).getUint32(4, true);
            const s = JSON.parse(new TextDecoder().decode(new Uint8Array(data.frame, 12, size)));
            if (s.hudFeedback) window.hudFacts.push(s.hudFeedback);
            for (const list of [s.waterAudio, s.sowAudio, s.harvestAudio])
              for (const event of list ?? []) window.contacts.push(event);
            window.state = {
              day: s.day,
              time: s.elapsed,
                waitingForCenter: s.waitingForCenter,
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
          (this.trial ? trials : events).closed++;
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
    assert(!paths.some(p => /engine\/|hud\.wgu|actors\/(hyena|buffalo|rhino|lion|warthog)/.test(p)));
    for (const [file, screen, priority] of await page.evaluate(() => menuDownloads)) {
      assert.equal(screen, 'home', 'Preload before the menu was ready: ' + file);
      assert.equal(priority, 'low', file);
    }
    assert(!paths.includes('/intro.mp4'), 'Opening requested on home');
    assert(!paths.some(p => p.startsWith('/music/')), 'Gameplay music requested on home');
    assert(!paths.some(p => p.startsWith('/effects/')));
    await capture('home');
    const rich=!!await page.locator('#wild-ui').count();
    const continueGame=()=>rich?click(650,228):click(640,495);
    if (rich) {
      await click(655,410);
      await page.waitForTimeout(2100);
      await click(450,240);
    } else await click(1215, 35);
    await wait(() => document.documentElement.lang === 'en');
    if (rich) {
      await click(830,240);
      await wait(() => !JSON.parse(localStorage['wild.play.preferences']).sound);
      await click(830,240);
      await key('Escape');
      await page.waitForTimeout(2100);
    } else {
      await click(35, 35);
      await wait(() => !JSON.parse(localStorage['wild.play.preferences']).sound);
      await click(35, 35);
    }
    await page.setViewportSize({width: 390, height: 844});
    await repaint();
    await capture('portrait');
    await page.setViewportSize({width: 1280, height: 720});
    await repaint();
    await continueGame();
    await view('continue');
    await key('Escape');
    await view('home');
    await click(640, rich ? 301 : 410);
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
    await page.waitForTimeout(460);
    await capture('descent');
    await view('game');
    assert.equal(await page.locator('video').count(), 0, 'Opening video was not released');
    await wait(() => state.reading === 'basic.introduction');
    assert(!paths.some(p => p.startsWith('/score/')), 'Score requested during opening');
    await page
        .waitForResponse(r => /guardian\.wga(?:\.bin)?$|\.opus$/.test(r.url()), {timeout: 3000})
        .catch(() => {});
    await capture('tutorial');
    const initialPages = paths.filter(p => /\/placed\d+\.wgl(?:\.bin)?$/.test(p));
    assert(initialPages.some(p => p.startsWith('/placed4.wgl')), 'First center missing during load');
    await wait(() => !!window.firstVoice);
    assert.deepEqual(await page.evaluate(() => window.firstVoice),
                     {lessonPresented: true, openingVisible: false}, 'Guide voice requested before reveal ended');
    assert(paths.some(p => p.startsWith('/tutorial/') && p.endsWith('.opus')), 'Guide voice not requested');
    await dismiss('basic.introduction');
    await wait(() => state.reading === 'basic.center');
    await dismiss('basic.center');
    await wait(() => !state.reading);
    await key('b');
    await wait(() => state.guide === 'center');
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => [state.time, state.waitingForCenter, state.hiring]),
      [0, true, false], 'The guide can point without starting the day or opening payroll');
    await key('n');
    await wait(() => state.reading === 'basic.plant');
    assert.equal(await page.evaluate(() => state.waitingForCenter), false);
    await dismiss('basic.plant');
    await wait(() => !state.reading);
    await key('c');
    await repaint();
    await key('1');
    await wait(() => state.guide === 'plant');
    // Frame the plot beyond the houses with the normal wheel input.
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, 350);
    await repaint();
    await click(1020, 555);
    await wait(() => state.plants === 1);
    await key('Escape');
    await wait(() => state.reading === 'basic.hiring');
    assert.deepEqual(await page.evaluate(() => [state.time,state.hiring]),[0,false]);
    await dismiss('basic.hiring');
    await wait(() => state.hiring);
    await wait(() => playedEffects.includes('ui_buy'));
    assert.equal(await page.evaluate(() => playedEffects.filter(id => id === 'ui_buy').length), 1);
    for (const k of ['1', '2', '3', '4', 'Enter']) await key(k);
    await wait(() => state.reading === 'basic.work' && state.time > 0 && state.workers === 4);
    await dismiss('basic.work');
    await wait(() => state.workers === 4 && state.time > 0);
    const feedback = await page.evaluate(() => window.hudFacts);
    const rings = feedback.filter(f => f.ring).map(f => f.ring);
    const debits = feedback.flatMap(f => f.payments ?? []).filter(amount => amount.startsWith('-'));
    assert.deepEqual(rings.map(p => p[3]), [false, true], 'Center and planting confirmations');
    assert(rings.every(p => p.slice(0,3).every(Number.isFinite)));
    assert.equal(debits.length, 3, 'One debit each for center, planting and hiring');
    console.log('Confirmed HUD facts', {rings, debits});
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
    const preview = await page.evaluate(storedSlots, {expected: 1, photo: true});
    assert.deepEqual(preview.slice(0, 2), [256, 144]);
    assert(preview[2] > 128, 'Save preview is blank');
    async function leave() {
      await click(1170, 243);
      await capture('exit-confirm');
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
    await continueGame();
    await view('continue');
    await wait(() => window.slotUploaded);
    await capture('slots');
    // Keep the first tab's confirmation open while the other tab replaces
    // the slot with the same bytes and UUID. The new copy must survive.
    await click(989, 344);
    const replacement = await peer.evaluate(async () => {
      const [old] = await peerStore.list();
      const text = await peerStore.load(old.id);
      if (!await peerStore.erase(old)) throw Error('Could not remove current row');
      const fresh = await peerStore.importSlot(text);
      if (!fresh.revision || fresh.revision === old.revision) throw Error('Reused insertion identity');
      return fresh;
    });
    await page.evaluate(() => {
      const read = IDBObjectStore.prototype.getAll;
      window.refreshedRows = false;
      IDBObjectStore.prototype.getAll = function(...args) {
        const req = read.apply(this, args);
        if (this.name === 'rows') {
          IDBObjectStore.prototype.getAll = read;
          req.addEventListener('success', () => { window.refreshedRows = true; });
        }
        return req;
      };
    });
    await page.bringToFront();
    await page.waitForTimeout(450);
    await click(810, 588);
    await wait(() => window.refreshedRows);
    assert.deepEqual(await peer.evaluate(() => peerStore.list()), [replacement]);
    await capture('stale-delete');
    await key('Escape');
    await key('Enter');
    await view('game');
    assert.equal(await page.locator('video').count(), 0, 'Opening video appeared on continue');
    assert.equal(
        paths.filter(p => p === '/intro.mp4').length, openingRequests, 'Opening requested again on continue');
    await wait(() => lifecycle.started === 2 && state.time > 0 && state.workers === 4 && state.plants === 1);
    await capture('restored');
    const prefs = () => page.evaluate(() => JSON.parse(localStorage['wild.play.preferences']));
    assert.equal((await prefs()).worldMode, 1, 'Default 3D resolution should be WSR');
    await click(1218, 61);
    await capture('pause-menu');
    await click(640, 396);
    await capture('options');
    await click(640, 240);
    await capture('resolution');
    await click(640, 225);
    assert.equal((await prefs()).worldMode, 0);
    await click(640, 340);
    assert.equal((await prefs()).sound, false);
    await click(640, 340);
    await click(640, 450);
    assert.equal((await prefs()).playMusic, false);
    await click(640, 450);
    await click(640, 555);
    await click(640, 312);
    await peer.waitForFunction(async rev => (await peerStore.list())[0]?.revision !== rev,
        replacement.revision, {timeout: 6000, polling: 100});
    const updated = await peer.evaluate(() => peerStore.list());
    assert.equal(updated.length, 1);
    assert.equal(updated[0].id, replacement.id);
    assert.equal(await page.evaluate(() => lifecycle.started), 2);
    assert.equal(await peer.evaluate(async old => {
      const text = await peerStore.load(old.id);
      try { await peerStore.save(text, null, old); } catch (e) { return e.message; }
      return '';
    }, replacement), 'Campaign changed in another tab');
    await peer.close();
    const sounds = await page.evaluate(() => playedEffects);
    console.log('Event audio', sounds);
    assert.equal(sounds.filter(id => id === 'ui_buy').length, 1, 'Replayed purchase after restore');
    await leave();
    assert.equal(
        paths.filter(p => p === '/intro.mp4').length, openingRequests, 'Opening requested again on continue');
    const fixtures = process.env.WILD_NATIVE_HARVEST;
    if (fixtures) {
      async function importSlot(snapshot, fromHome = true) {
        if (fromHome) {
          await continueGame();
          await view('continue');
        }
        const selecting = page.waitForEvent('filechooser', {timeout: 5000});
        await key('End'); // Import JSON is the final control on every page.
        await key('Enter');
        await (await selecting).setFiles({
          name: 'farm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot))
        });
      }
      let count = 1;
      for (const late of [false, true]) {
        const name = late ? 'after-pick' : 'before-pick';
        const snapshot = JSON.parse(fs.readFileSync(path.join(fixtures, name + '.json'), 'utf8'));
        await page.evaluate(() => {
          window.contacts.length = 0;
          window.playedEffects.length = 0;
        });
        await importSlot(snapshot);
        assert((await page.evaluate(storedSlots, {expected: ++count})).includes(snapshot.slotId));
        await repaint();
        await key('Enter');
        await view('game');
        await page.waitForFunction(() => contacts.some(e => e.kind === 'contact-stop'), null, {timeout: 15000});
        const result = await page.evaluate(() => ({markers:contacts.map(e=>e.kind), sounds:playedEffects}));
        console.log('Harvest', name, result);
        assert(result.markers.includes('contact-start'));
        for (const list of [result.markers, result.sounds]) {
          assert.equal(list.filter(id => id === 'farm_harvest_pick').length, late ? 0 : 1);
          assert(!list.includes('farm_plant_pull') && !list.includes('eco_item_pickup'));
        }
        // Both saves resume the harvest lesson. The guide owns input until
        // its final page has been acknowledged.
        await wait(() => state.reading === 'basic.harvest');
        await dismiss('basic.harvest');
        await wait(() => !state.reading);
        await leave();
      }
      const source = JSON.parse(fs.readFileSync(path.join(fixtures, 'before-pick.json'), 'utf8'));
      const before = await page.evaluate(storedSlots, {expected: count});
      for (const [i, gesture] of [
        null,
        {kind: 'growth', at: source.elapsed, origin: null},
        {kind: 'growth', at: source.elapsed - 50, origin: null, contact: {x: 1, y: 0, z: 1}}
      ].entries()) {
        const invalid = {...source, slotId: require('node:crypto').randomUUID()};
        if (gesture) invalid.activeGesture = gesture;
        else delete invalid.villages;
        const reason = gesture ? 'Invalid current cast' : 'Expected native campaign';
        const rejected = page.waitForEvent('console', {
          predicate: m => m.type() === 'warning' && m.text().includes(reason), timeout: 12000
        });
        await importSlot(invalid, i === 0);
        await rejected;
        assert.deepEqual(await page.evaluate(storedSlots, {expected: count}), before);
        await key('Enter'); // Dismiss the error and keep the selector open.
      }
      const trials = await page.evaluate(() => window.trials);
      assert.deepEqual(trials, {started: 4, closed: 4}); // Two good files and two invalid casts.
      console.log('Import trials', trials, 'slots preserved', count);
      assert.equal(paths.filter(p => p === '/intro.mp4').length, openingRequests);
    }
    assert.deepEqual([...workerRequests], ['/engine/wild-native-worker.wasm']);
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
