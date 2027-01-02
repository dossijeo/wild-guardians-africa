// Generated relative URLs stay within the HTML game's subdirectory on the CDN.
// Do not intercept requests for WASM, video or seekable audio.
export function resourceReader(manifest, base, request = globalThis.fetch) {
  const assets = new Map(Object.entries(manifest).map(([name, data]) => [new URL(name, base).href, data]));
  // Keep compressed blobs only. Decode through the usual reader when the
  // selector, garden, labs or campaign actually needs an asset.
  const queue = menuQueue(assets, base, request);
  const decoder = backgroundDecoder(base);
  let atlas;
  function wallTexture(size, options) {
    // All materials of a placement stream share its abort signal.
    if (atlas && !atlas.signal?.aborted) return atlas.ready;
    const job = atlas = {signal:options?.signal};
    job.ready = (async () => {
      const r = await queue.get(new URL('wall-atlas.bin',base),options);
      if (!r.ok) throw Error('Wall texture HTTP ' + r.status);
      const pixels = await decoder.decode(await r.blob(),size,options?.signal);
      if (pixels.length !== size) throw Error('Incomplete wall texture');
      job.signal = undefined;
      return pixels;
    })();
    job.ready.catch(()=>{ if (atlas===job) atlas=undefined; });
    return job.ready;
  }
  const read = async function read(url, options) {
    const asset = assets.get(String(url));
    if (!asset) return queue.get(url, options);
    const [target, length] = asset;
    const texture = asset[4] && wallTexture(asset[4],options);
    const response = await queue.get(new URL(target, base), options);
    if (!response.ok || !length) return response;
    if (asset[2] === 'br') {
      const [bytes, pixels] = await Promise.all([
        decoder.decode(await response.blob(), length-(asset[4] ?? 0), options?.signal), texture
      ]);
      if (pixels) {
        const offset = asset[3];
        if (offset > bytes.length || pixels.length !== asset[4] || bytes.length+pixels.length !== length)
          throw Error('Invalid wall page');
        return new Response(new Blob([bytes.subarray(0,offset),pixels,bytes.subarray(offset)]),
                            {headers: {'Content-Length':String(length)}});
      }
      if (bytes.length !== length) throw Error('Incomplete model');
      return new Response(bytes, {headers: {'Content-Length': String(length)}});
    }
    if (asset[2] === 'preview') {
      const frame = await createImageBitmap(await response.blob());
      try {
        const context = new OffscreenCanvas(720,540).getContext('2d');
        context.drawImage(frame,0,0);
        return new Response(context.getImageData(0,0,720,540).data);
      } finally { frame.close(); }
    }
    const body = response.body.pipeThrough(new DecompressionStream('deflate'));
    // Use the *decoded* length so the actor and prop readers retain their
    // normal streaming/size checks, including the Guardian face SHA-256.
    return new Response(body, {headers: {'Content-Length': String(length)}});
  };
  read.preload = {...queue, clear() {
    atlas = undefined;
    queue.clear();
    decoder.close();
  }};
  return read;
}

// One decoder per game frame, released after loading. A blocked module worker
// falls back to the original decoder using the same Blob, without another GET.
function backgroundDecoder(base) {
  let worker, disabled = typeof Worker === 'undefined', serial = 0, idle;
  const pending = new Map();
  function close() {
    clearTimeout(idle);
    worker?.terminate();
    worker = undefined;
    for (const task of pending.values()) task.resolve(null);
    pending.clear();
  }
  function failed() {
    disabled = true;
    close();
  }
  function start() {
    worker = new Worker(new URL('brotli-worker.js', base), {type:'module'});
    worker.onerror = failed;
    worker.onmessageerror = failed;
    worker.onmessage = ({data}) => {
      const task = pending.get(data.id);
      if (!task) return;
      pending.delete(data.id);
      if (data.failed) failed();
      task.resolve(data.bytes);
    };
  }
  async function decode(blob, length, signal) {
    signal?.throwIfAborted();
    clearTimeout(idle);
    if (!disabled) {
      const id = ++serial;
      try {
        const packed = await blob.arrayBuffer();
        signal?.throwIfAborted();
        if (!worker) start();
        const bytes = await new Promise(resolve => {
          pending.set(id, {resolve});
          worker.postMessage({id, packed, length}, [packed]);
        });
        if (bytes) return bytes;
      } catch (error) {
        if (signal?.aborted) throw error;
        failed();
      } finally {
        if (!pending.size && worker) idle = setTimeout(close, 15000);
      }
    }
    signal?.throwIfAborted();
    const {default: ready} = await import('./decoder/index.js');
    return (await ready).decompress(new Uint8Array(await blob.arrayBuffer()));
  }
  return {decode, close};
}

const garden = ['selector.wgu', 'garden.bin', 'soil.webp', 'mesa.webp'];
const common = [...garden, 'sky-day.rgba', 'sky-night.rgba', 'placed0.wgl', 'placed1.wgl',
  'actors/guardian.wga', 'actors/guardian.wgf', 'actors/youngMale.wga',
  'actors/youngFemale.wga', 'actors/olderMale.wga', 'actors/olderFemale.wga'];

function menuQueue(assets, base, request) {
  const targets = common.map(name => {
    const url = new URL(name, base);
    const entry = assets.get(url.href);
    return entry ? new URL(entry[0], base).href : url.href;
  });
  const remaining = new Set(targets), pending = new Map();
  let timer, running = false, paused = true;

  function pause() {
    paused = true;
    clearTimeout(timer);
  }
  function clear() {
    pause();
    for (const item of pending.values()) item.controller.abort();
    pending.clear();
    remaining.clear();
  }

  async function fill() {
    if (running) return;
    running = true;
    try {
      for (const href of remaining) {
        const {connection, deviceMemory} = navigator;
        if (paused || document.hidden || !navigator.onLine || connection?.saveData ||
            connection?.type === 'cellular' || /2g|3g/.test(connection?.effectiveType)) break;
        if (deviceMemory && deviceMemory <= 2 && targets.indexOf(href) >= garden.length) break;
        remaining.delete(href);
        const controller = new AbortController();
        // One transfer at a time. Never hold the campaign behind a stuck
        // speculative request, even on a connection that has since changed.
        const timeout = setTimeout(() => controller.abort(), 20000);
        const blob = Promise.resolve().then(() => request(new URL(href),
            {priority:'low', signal:controller.signal})).then(r =>
            r.status === 200 ? r.blob() : null).catch(() => null);
        pending.set(href, {controller, blob});
        const data = await blob;
        clearTimeout(timeout);
        if (!data?.size) {
          pending.delete(href);
          break;
        }
      }
    } finally { running = false; }
  }

  function start() {
    if (!paused || !remaining.size) return;
    paused = false;
    timer = setTimeout(fill, 600);
  }

  async function get(url, options) {
    const href = String(url);
    if (!remaining.size && !pending.size || !targets.includes(href) ||
        (options?.method && options.method !== 'GET') || options?.headers)
      return request(url, options);
    remaining.delete(href);
    const item = pending.get(href);
    if (!item) return request(url, options);
    // Transfer ownership to the normal request, including cancellation.
    const signal = options?.signal;
    signal?.throwIfAborted();
    pending.delete(href);
    const abort = () => item.controller.abort();
    signal?.addEventListener('abort', abort, {once:true});
    try {
      const data = await item.blob;
      signal?.throwIfAborted();
      if (!data?.size) return request(url, options);
      return new Response(data, {headers:{'Content-Length':String(data.size)}});
    } finally { signal?.removeEventListener('abort', abort); }
  }
  return {start, pause, clear, get};
}
