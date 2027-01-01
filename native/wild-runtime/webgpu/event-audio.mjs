export async function decodeEffect(context, load, id, signal) {
  const response = await load(new URL('./effects/' + id + '.opus', import.meta.url), {signal});
  const limit = 4 * 1024 * 1024;
  if (!response.ok || +response.headers.get('Content-Length') > limit) throw Error('Invalid effect ' + id);
  const data = await response.arrayBuffer();
  if (signal.aborted) return;
  if (!data.byteLength || data.byteLength > limit) throw Error('Invalid effect ' + id);
  return context.decodeAudioData(data);
}

// Browser sink for confirmed one-shots. The guide owns the shared AudioContext.
// No audio promise is returned to the clock or to the command channel.
export function eventAudio(context, catalog, {gains, load = fetch, destination = context.destination, now = () => performance.now(), warn = console.warn} = {}) {
  const capacity = 16 * 1024 * 1024, deadline = 500, interval = 180;
  const decoded = new Map(), pending = new Map(), last = new Map(), voices = new Map();
  let bytes = 0, closed = false;
  const levels = new Map();
  function output(id) {
    const value = gains?.get(id);
    if (value === undefined) return destination;
    if (!levels.has(value)) {
      const node = context.createGain();
      node.gain.value = value;
      node.connect(destination);
      levels.set(value, node);
    }
    return levels.get(value);
  }

  function audible() {
    return !closed && context.state === 'running' && !globalThis.document?.hidden;
  }
  function stop(source) {
    voices.delete(source);
    source.onended = null;
    try { source.stop(); } catch {}
    source.disconnect();
  }
  function start(id, clip) {
    const rank = catalog.get(id);
    if (voices.size >= 4) {
      let victim, lowest = rank;
      for (const [source, priority] of voices) {
        if (priority < lowest) {
          victim = source;
          lowest = priority;
        }
      }
      if (!victim && id === 'game_farmer_hurt') victim = voices.keys().next().value;
      if (!victim) return;
      stop(victim);
    }
    const source = context.createBufferSource();
    source.buffer = clip;
    source.connect(output(id));
    source.onended = () => {
      voices.delete(source);
      source.disconnect();
    };
    try {
      source.start();
      voices.set(source, rank);
    } catch (error) {
      source.disconnect();
      throw error;
    }
  }
  function cache(id, clip) {
    const size = clip.length * clip.numberOfChannels * 4;
    if (size > capacity) return;
    while (bytes + size > capacity) {
      const oldest = decoded.keys().next().value;
      bytes -= decoded.get(oldest).size;
      decoded.delete(oldest);
    }
    bytes += size;
    decoded.set(id, {clip, size});
  }
  async function prepare(id, request) {
    const signal = request.controller.signal;
    const valid = () => !closed && pending.get(id) === request;
    const timer = setTimeout(() => request.controller.abort(), deadline);
    try {
      const clip = await decodeEffect(context, load, id, signal);
      if (!clip || !valid()) return;
      cache(id, clip);
      if (audible() && now() - request.time < deadline) start(id, clip);
    } catch (error) {
      if (valid() && !signal.aborted) warn('Effect unavailable', id, error);
    } finally {
      clearTimeout(timer);
      if (valid()) pending.delete(id);
    }
  }
  function cue(id, time) {
    if (!catalog.has(id) || time - last.get(id) < interval) return;
    const hit = decoded.get(id);
    if (hit) {
      decoded.delete(id);
      decoded.set(id, hit);
      last.set(id, time);
      start(id, hit.clip);
      return;
    }
    const previous = pending.get(id);
    if (previous) {
      // Share a cold decode, never play an older occurrence after the new one.
      previous.time = time;
    } else {
      if (pending.size >= 16) {
        let victim, lowest = catalog.get(id);
        for (const key of pending.keys()) {
          if (catalog.get(key) < lowest) {
            victim = key;
            lowest = catalog.get(key);
          }
        }
        if (!victim) return;
        pending.get(victim).controller.abort();
        pending.delete(victim);
      }
      const request = {time, controller: new AbortController()};
      pending.set(id, request);
      void prepare(id, request);
    }
    last.set(id, time);
  }
  function clear() {
    for (const request of pending.values()) request.controller.abort();
    pending.clear();
    for (const source of voices.keys()) stop(source);
    last.clear();
  }
  function visibility() {
    if (!audible()) clear();
  }
  globalThis.document?.addEventListener('visibilitychange', visibility);
  context.addEventListener('statechange', visibility);
  return {
    accept(ids) {
      if (!Array.isArray(ids) || !ids.length || !audible()) return;
      const time = now();
      for (const id of ids) {
        try { cue(id, time); } catch (error) { warn('Effect unavailable', id, error); }
      }
    },
    clear,
    close() {
      if (closed) return;
      closed = true;
      globalThis.document?.removeEventListener('visibilitychange', visibility);
      context.removeEventListener('statechange', visibility);
      clear();
      for (const node of levels.values()) node.disconnect();
      levels.clear();
      decoded.clear();
      bytes = 0;
    }
  };
}
