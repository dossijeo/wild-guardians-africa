// Browser transport only. WASM selects at most one phrase per confirmed
// publication. Never queue a late warning behind a network request.
export function musicAudio(module, context, {load = fetch, destination = context.destination, warn = console.warn, score} = {}) {
  const encoder = new TextEncoder(), ready = new Map();
  let tail;
  let active, pending, priming, paused = true, live = false, previous;
  async function decode(path, signal) {
    const limit = 7 * 1024 * 1024;
    const r = await load(new URL('./music/' + path, import.meta.url), {signal});
    if (signal.aborted) return;
    if (!r.ok || +r.headers.get('Content-Length') > limit) throw Error(path);
    const bytes = await r.arrayBuffer();
    if (signal.aborted) return;
    if (!bytes.byteLength || bytes.byteLength > limit) throw Error(path);
    const clip = await context.decodeAudioData(bytes);
    if (signal.aborted) return;
    if (clip.numberOfChannels > 2 || clip.duration > 36) throw Error(path);
    return clip;
  }
  async function prime(paths, signal) {
    let used = 0;
    for (const path of paths) {
      try {
        const clip = await decode(path, signal);
        if (!clip || signal.aborted) return;
        used += clip.length * clip.numberOfChannels * 4;
        if (used > 12 * 1024 * 1024) return;
        ready.set(path, clip);
      } catch (error) {
        if (signal.aborted) return;
        warn('Music warning unavailable', error);
      }
    }
  }
  function stop(replacing = false) {
    if (tail) {
      tail.source.onended = null;
      tail.source.disconnect();
      tail.gain.disconnect();
      tail = null;
    }
    if (!replacing) score?.duck(1);
    if (!active?.source) return;
    const {source, gain, time} = active;
    source.onended = null;
    active.offset += Math.max(0, context.currentTime - time);
    active.source = null;
    if (replacing) {
      // Match the native phrase tail. Keep at most one fading voice and
      // disconnect it immediately on pause, exit or another replacement.
      try {
        const now = context.currentTime;
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + .08);
        source.stop(now + .08);
        tail = {source, gain};
        source.onended = () => {
          source.disconnect();
          gain.disconnect();
          if (tail?.source === source) tail = null;
        };
        return;
      } catch {}
    }
    try { source.stop(); } catch {}
    source.disconnect();
    gain.disconnect();
  }
  function cancel() {
    pending?.abort();
    pending = null;
    stop();
    active = null;
  }
  function start() {
    if (!active || active.source || paused) return false;
    const {command, clip, offset} = active;
    if (offset >= clip.duration) { active = null; return false; }
    try {
      const source = context.createBufferSource(), gain = context.createGain();
      active.source = source;
      active.gain = gain;
      active.time = context.currentTime;
      gain.gain.value = command.gain * .55; // SDL profile default
      source.buffer = clip;
      source.connect(gain);
      gain.connect(destination);
      source.onended = () => {
        if (active?.source !== source) return;
        source.disconnect();
        gain.disconnect();
        active = null;
        score?.duck(1);
        if (!pending) select(0); // AwakeningReady may follow a completed dawn.
      };
      source.start(0, offset);
      score?.duck(command.duck);
      return true;
    } catch (error) {
      stop();
      active = null;
      warn('Music start failed', error);
      return false;
    }
  }
  function play(command, clip) {
    stop(true);
    active = {command, clip, offset: 0};
    return start();
  }
  async function cold(request, command) {
    try {
      const clip = await decode(command.path, request.signal);
      if (clip && pending === request) play(command, clip);
    } catch (error) {
      if (!request.signal.aborted) warn('Music phrase unavailable', error);
    } finally {
      if (pending === request) pending = null;
    }
  }
  function select(size) {
    const current = pending?.cue ?? active?.command.cue ?? 0;
    const ptr = module._wildMusicCue(size, current, performance.now(), +paused);
    if (!ptr) return;
    const command = JSON.parse(module.UTF8ToString(ptr));
    if (command.score) score?.update(command.score);
    if (command.prime) {
      priming?.abort();
      ready.clear();
      if (command.prime.length) {
        priming = new AbortController();
        void prime(command.prime, priming.signal);
      }
    }
    if (command.stop) cancel();
    if (!command.cue) return;
    pending?.abort();
    pending = null;
    if (command.urgent) {
      const clip = ready.get(command.path);
      if (clip && context.state === 'running' && !paused && play(command, clip))
        return command.replace;
    } else {
      pending = new AbortController();
      pending.cue = command.cue;
      void cold(pending, command);
    }
  }
  function clear() {
    score?.clear();
    live = false;
    paused = true;
    previous = undefined;
    cancel();
    priming?.abort();
    priming = null;
    ready.clear();
  }
  function accept({music, day, nights, time, raid, result, hiring}) {
    if (!music || !Array.isArray(music.facts)) return;
    if (music.starting) {
      clear();
      live = true;
    }
    if (!live) return;
    const late = time >= 270;
    // Keep ordinary, unchanged advance replies off the WASM boundary.
    if (!music.facts.length && previous && previous.day === day && previous.late === late &&
        previous.hiring === hiring && (previous.time >= 300) === (time >= 300) &&
        previous.raid === raid && previous.result === (result != null) &&
        previous.music.ready === music.ready && previous.music.act === music.act &&
        previous.music.postgame === music.postgame) return;
    previous = {music, day, nights, late, time, hiring, raid, result: result != null};
    const bytes = encoder.encode(JSON.stringify(previous));
    const base = module._wildPlacementBuffer(bytes.length);
    if (!base) return;
    module.HEAPU8.set(bytes, base);
    return select(bytes.length);
  }
  return {
    accept, clear,
    pause(value) {
      paused = value;
      score?.pause(value);
      if (paused) stop();
      else start();
    }
  };
}
