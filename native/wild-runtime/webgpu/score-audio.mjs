import {decodeWindow} from './score-window.mjs';

const rate = 48000;

// WASM owns scene selection, mix levels, slice boundaries and the wrap.
// The audio clock advances independently of both rendering and game speed.
export function scoreAudio(module, context, {load = fetch, destination = context.destination, warn = console.warn} = {}) {
  let intent, bus, timer, request, indexed = false, paused = true, disabled = false;
  let cursor = 0, until = 0, duck = 1;
  const voices = new Set(), cache = new Map(), stems = new Map();

  function ramp(param, target, seconds) {
    const now = context.currentTime;
    const value = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
    param.linearRampToValueAtTime(target, now + seconds);
  }
  function detach(voice) {
    voices.delete(voice);
    voice.source.onended = null;
    voice.source.disconnect();
    voice.envelope.disconnect();
  }
  function halt(reset) {
    clearTimeout(timer);
    request?.abort();
    request = null;
    if (reset) cursor = 0;
    else if (until) cursor = Math.max(0, cursor - Math.round(Math.max(0, until - context.currentTime) * rate));
    until = 0;
    for (const voice of voices) {
      try { voice.source.stop(); } catch {}
      detach(voice);
    }
    cache.clear();
    for (const stem of stems.values()) stem.node.disconnect();
    stems.clear();
    bus?.disconnect();
    bus = null;
  }
  function fail(error) {
    disabled = true;
    halt(true);
    warn('Gameplay score unavailable', error);
  }
  async function plan(signal) {
    let size = 0;
    if (!indexed) {
      const r = await load(new URL('./score/index.json', import.meta.url), {signal});
      if (!r.ok || +r.headers.get('Content-Length') > 1024 * 1024) throw Error('Score index');
      const data = new Uint8Array(await r.arrayBuffer());
      if (signal.aborted) return;
      size = data.length;
      const ptr = size && size <= 1024 * 1024 && module._wildPlacementBuffer(size);
      if (!ptr) throw Error('Score staging');
      module.HEAPU8.set(data, ptr);
    }
    const p = module._wildScoreSlice(size, intent.pack, cursor);
    if (!p) throw Error('Score layout');
    indexed = true;
    return JSON.parse(module.UTF8ToString(p));
  }
  // Limit parallel decodes. Keep only the windows in this slice. Voices
  // scheduled previously hold their PCM until the audio clock retires them.
  async function prepare(decks, signal) {
    const needed = new Set(decks.map(d => d.window));
    for (const key of cache.keys()) if (!needed.has(key)) cache.delete(key);
    const jobs = [];
    for (const {window, rows} of decks) {
      if (cache.has(window)) continue;
      const buffers = [];
      cache.set(window, buffers);
      for (const row of rows) jobs.push({buffers, row});
    }
    const dir = intent.pack ? 'b' : 'a';
    async function worker() {
      while (jobs.length && !signal.aborted) {
        const {buffers, row} = jobs.pop();
        const url = new URL('./score/' + dir + '.wrs', import.meta.url);
        buffers[row.id] = await decodeWindow(context, url, row, signal, load);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }
  function schedule({decks, frames, fade, offset}) {
    const now = context.currentTime;
    // A cold start or network underrun delays all stems equally. Do not
    // skip samples or ask the campaign to slow down.
    const when = until >= now + .005 ? until : now + .035;
    const duration = frames / rate;
    for (const [head, deck] of decks.entries()) {
      for (const row of deck.rows) {
        let stem = stems.get(row.id);
        if (!stem) {
          const node = context.createGain();
          node.gain.value = row.levels[intent.scene];
          node.connect(bus);
          stems.set(row.id, stem = {node, levels: row.levels});
        }
        const source = context.createBufferSource(), envelope = context.createGain();
        source.buffer = cache.get(deck.window)[row.id];
        if (fade) {
          const level = pos => head ? pos / fade : 1 - pos / fade;
          envelope.gain.setValueAtTime(level(offset), when);
          envelope.gain.linearRampToValueAtTime(level(offset + frames), when + duration);
        }
        source.connect(envelope);
        envelope.connect(stem.node);
        const voice = {source, envelope};
        voices.add(voice);
        source.onended = () => detach(voice);
        source.start(when, row.offset / rate, duration);
      }
    }
    cursor += frames;
    until = when + duration;
    timer = setTimeout(pump, Math.max(0, (until - context.currentTime - 1.5) * 1000));
  }
  async function pump() {
    const {signal} = request;
    try {
      const slice = await plan(signal);
      if (signal.aborted) return;
      await prepare(slice.decks, signal);
      if (!signal.aborted) schedule(slice);
    } catch (error) {
      if (!signal.aborted) fail(error);
    }
  }
  function sync() {
    if (!intent || disabled) return;
    if (paused || intent.blocked) {
      if (request) halt(false);
      return;
    }
    if (request) return;
    request = new AbortController();
    bus = context.createGain();
    bus.gain.value = intent.gain * duck;
    bus.connect(destination);
    void pump();
  }
  return {
    update(next) {
      try {
        if (intent?.pack !== next.pack) halt(true);
        else if (intent.scene !== next.scene)
          for (const {node, levels} of stems.values()) ramp(node.gain, levels[next.scene], .5);
        intent = next;
        sync();
      } catch (error) { fail(error); }
    },
    pause(value) {
      paused = value;
      try { sync(); } catch (error) { fail(error); }
    },
    duck(level) {
      const seconds = level === 0 ? .3 : level < duck ? .035 : .35;
      duck = level;
      if (bus) ramp(bus.gain, intent.gain * level, seconds);
    },
    clear() {
      halt(true);
      paused = true;
      disabled = false;
      intent = null;
      duck = 1;
    }
  };
}
